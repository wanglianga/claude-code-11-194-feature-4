import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  MARK_SIZE,
  SHEET_BATCH_LABEL,
  SHEET_FACE_LABEL,
  SHEET_HEIGHT,
  SHEET_SHADES,
  SHEET_WIDTH,
  sheetInk,
} from './ink';
import type { SheetBatch, SheetFace } from './ink';
import { generateSheet } from './generator';
import type { SheetGeneration } from './generator';
import { sheetMetrics } from './metrics';
import './export.css';

const BATCHES: SheetBatch[] = ['A', 'B'];
const FACES: SheetFace[] = ['front', 'back'];

function faceText(face: SheetFace): string {
  return face === 'front' ? '正面' : '反面';
}

/**
 * 送样底图预览：在较小画布上按同样的 ink 规则缩放绘制（仅用于屏上确认，
 * 不计入成品生成工作区，也不被下载文件使用）。
 */
function SheetPreview({ batch, face }: { batch: SheetBatch; face: SheetFace }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const w = canvas.width;
    const h = canvas.height;
    // 缩略图逐像素采样送样图（每个缩略像素代表成品上的多像素）。
    const image = context.createImageData(w, h);
    for (let y = 0; y < h; y += 1) {
      const sy = Math.floor((y / h) * SHEET_HEIGHT);
      for (let x = 0; x < w; x += 1) {
        const sx = Math.floor((x / w) * SHEET_WIDTH);
        const [r, g, b] = sheetInk(sx, sy, batch, face);
        const o = (y * w + x) * 4;
        image.data[o] = r;
        image.data[o + 1] = g;
        image.data[o + 2] = b;
        image.data[o + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    // 标记框（示意左右两端识别标记范围）。
    context.strokeStyle = 'rgba(255,255,255,0.55)';
    context.lineWidth = 1;
    const markW = (MARK_SIZE / SHEET_WIDTH) * w;
    const markH = (MARK_SIZE / SHEET_HEIGHT) * h;
    context.strokeRect(0.5, 0.5, Math.max(3, markW), Math.max(3, markH));
    context.strokeRect(w - Math.max(3, markW) - 0.5, 0.5, Math.max(3, markW), Math.max(3, markH));
  }, [batch, face]);

  return (
    <div className="sheet-preview">
      <canvas ref={canvasRef} width={300} height={200} aria-label="送样底图缩略预览" />
      <div className="preview-marks" aria-hidden="true">
        <span className="preview-mark preview-mark-left" data-preview-mark="batch">
          {SHEET_BATCH_LABEL[batch]}
        </span>
        <span className="preview-mark preview-mark-right" data-preview-mark="face">
          {SHEET_FACE_LABEL[face]}
        </span>
      </div>
    </div>
  );
}

/** 从 URL 读取初始批次 / 布面（由校样台入口带入），非法值回退 A / 正面。 */
function initialSelection(): { batch: SheetBatch; face: SheetFace; sample: number } {
  const params = new URLSearchParams(window.location.search);
  const batch = params.get('batch');
  const face = params.get('face');
  const sample = Number(params.get('sample'));
  return {
    batch: batch === 'B' ? 'B' : 'A',
    face: face === 'back' ? 'back' : 'front',
    sample: Number.isInteger(sample) && sample >= 1 && sample <= 12 ? sample : 1,
  };
}

function ExportDesk() {
  const [initial] = useState(initialSelection);
  const [batch, setBatch] = useState<SheetBatch>(initial.batch);
  const [face, setFace] = useState<SheetFace>(initial.face);
  const [status, setStatus] = useState<'idle' | 'generating' | 'ready'>('idle');
  const [message, setMessage] = useState('');
  const [waitMs, setWaitMs] = useState<number | null>(null);
  const [abandoned, setAbandoned] = useState(0);
  const [peak, setPeak] = useState(0);
  const [asset, setAsset] = useState<{ blob: Blob; filename: string; waitMs: number } | null>(null);

  /** 生成代次：换样 / 取消 / 重新制作都会 +1，旧任务据此自停并作废旧下载入口。 */
  const generationRef = useRef(0);
  /** 当前是否有生成在途（用 ref 而非 state，避免连续点击时读到旧值而漏记放弃量）。 */
  const generatingRef = useRef(false);
  /** 当前下载入口的 ObjectURL（换样 / 取消时立即回收，杜绝上一张还能下载）。 */
  const urlRef = useRef<{ url: string; generation: number } | null>(null);
  /** 当前正在生成的任务是否已产出像素（用于统计被放弃像素）。 */
  const producedRef = useRef(0);

  function revokeUrl(): void {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current.url);
      urlRef.current = null;
    }
  }

  /** 令当前下载入口失效：换样 / 取消 / 重新制作时都要走这一步。 */
  function invalidateAsset(): void {
    revokeUrl();
    setAsset(null);
    setStatus('idle');
    setWaitMs(null);
  }

  function stopActive(reason: 'cancel' | 'reselect' | 'remake'): void {
    const wasGenerating = generatingRef.current;
    generatingRef.current = false;
    generationRef.current += 1;
    if (wasGenerating) {
      sheetMetrics.recordAbandon(reason, producedRef.current);
      setAbandoned(sheetMetrics.snapshot().abandonedPixels);
    }
    producedRef.current = 0;
    invalidateAsset();
    sheetMetrics.clearAsset();
  }

  function changeBatch(next: SheetBatch): void {
    if (next === batch) return;
    stopActive('reselect');
    setBatch(next);
    setMessage('');
    sheetMetrics.setSelection(next, face);
    // 切换后不再保留任何上一张成品的下载入口。
  }

  function changeFace(next: SheetFace): void {
    if (next === face) return;
    stopActive('reselect');
    setFace(next);
    setMessage('');
    sheetMetrics.setSelection(batch, next);
  }

  function cancel(): void {
    stopActive('cancel');
    setMessage('已取消制作；上一张成品的下载入口已移除。');
  }

  async function make(): Promise<void> {
    // 重新制作同样先废弃可能存在的旧成品，避免“上一张”仍可下载。
    stopActive('remake');
    const generation = generationRef.current;
    producedRef.current = 0;
    generatingRef.current = true;
    setStatus('generating');
    sheetMetrics.setStatus('generating');
    setMessage(`正在制作送样图：${batch} 批 · ${faceText(face)}…`);
    const beganAt = performance.now();

    const result: SheetGeneration = await generateSheet({
      batch,
      face,
      shouldContinue: () => generation === generationRef.current,
      onProgress: (producedPixels, workspace) => {
        producedRef.current = producedPixels;
        setPeak(workspace.peakBytes);
      },
    });

    if (generation !== generationRef.current) {
      // 已被换样 / 取消 / 重做取代：仅登记运行记录，放弃像素已由 stopActive 记入。
      sheetMetrics.recordRun({
        batch: result.batch,
        face: result.face,
        status: 'cancelled',
        waitMs: result.elapsedMs,
        producedPixels: result.producedPixels,
        abandonedPixels: result.abandonedPixels,
        workspacePeakBytes: result.workspace.peakBytes,
        scanlineBytes: result.workspace.scanlineBytes,
      });
      return;
    }

    if (result.status !== 'done' || !result.blob) {
      // 未被取代却自行中断（如异常）：也要登记为放弃，且不保留任何下载入口。
      sheetMetrics.recordAbandon('cancel', result.abandonedPixels || producedRef.current);
      setAbandoned(sheetMetrics.snapshot().abandonedPixels);
      sheetMetrics.recordRun({
        batch: result.batch,
        face: result.face,
        status: 'cancelled',
        waitMs: result.elapsedMs,
        producedPixels: result.producedPixels,
        abandonedPixels: result.abandonedPixels,
        workspacePeakBytes: result.workspace.peakBytes,
        scanlineBytes: result.workspace.scanlineBytes,
      });
      invalidateAsset();
      sheetMetrics.setStatus('idle');
      setMessage('制作已中断。');
      return;
    }

    const wait = performance.now() - beganAt;
    generatingRef.current = false;
    // 文件名用“试织-正/反.png”，与附件 export/ 的下载名一致。
    const filename = `试织-${SHEET_FACE_LABEL[face]}.png`;
    const url = URL.createObjectURL(result.blob);
    urlRef.current = { url, generation };
    producedRef.current = result.producedPixels;
    sheetMetrics.recordRun({
      batch: result.batch,
      face: result.face,
      status: 'done',
      waitMs: wait,
      producedPixels: result.producedPixels,
      abandonedPixels: 0,
      workspacePeakBytes: result.workspace.peakBytes,
      scanlineBytes: result.workspace.scanlineBytes,
    });
    sheetMetrics.recordAsset(
      { batch: result.batch, face: result.face, bytes: result.blob.size, filename },
      wait,
    );
    setPeak(result.workspace.peakBytes);
    setWaitMs(wait);
    setStatus('ready');
    setAsset({ blob: result.blob, filename, waitMs: wait });
    setMessage(`可下载：${batch} 批 · ${faceText(face)}（${(result.blob.size / 1024).toFixed(0)} KiB，等待 ${Math.round(wait)} ms）`);
  }

  // 页面卸载时回收 ObjectURL（清理动作，不影响业务）。
  useEffect(() => () => revokeUrl(), []);

  const generating = status === 'generating';

  return (
    <main className="export-desk">
      <header className="export-header">
        <h1>送样标签底图</h1>
        <p className="export-subtitle">
          按校样台确认的批次与布面生成送样 PNG：固定 {SHEET_WIDTH}×{SHEET_HEIGHT} 原生像素，
          分辨率 12000 像素/米；左上角标记批次（1=A / 2=B），右上角标记布面（1=正 / 2=反）。
        </p>
      </header>

      <div className="export-controls">
        <label className="field">
          <span className="field-label">织样批次</span>
          <select
            id="batch"
            value={batch}
            onChange={(event) => changeBatch(event.target.value as SheetBatch)}
            aria-label="选择试织批次"
          >
            {BATCHES.map((item) => (
              <option key={item} value={item}>
                {item}（{SHEET_BATCH_LABEL[item]}）
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span className="field-label">布面</span>
          <select
            id="face"
            value={face}
            onChange={(event) => changeFace(event.target.value as SheetFace)}
            aria-label="选择布面朝向（正 / 反）"
          >
            {FACES.map((item) => (
              <option key={item} value={item}>
                {faceText(item)}（{SHEET_FACE_LABEL[item]}）
              </option>
            ))}
          </select>
        </label>

        <button id="make" type="button" className="btn btn-primary" onClick={() => void make()}>
          {generating ? '制作中…（将重做）' : '制作送样 PNG'}
        </button>
        <button id="stop" type="button" className="btn btn-secondary" onClick={cancel}>
          取消制作
        </button>
      </div>

      <div className="export-download">
        {asset ? (
          <a
            id="download"
            className="btn btn-download"
            href={urlRef.current?.url}
            download={asset.filename}
            data-ready="true"
          >
            下载送样底图
          </a>
        ) : (
          <span className="download-placeholder" id="download-placeholder">
            {generating ? '正在生成…' : '尚未生成可下载的底图'}
          </span>
        )}
      </div>

      <output id="status" role="status" aria-live="polite">
        {message || (!generating && status === 'idle' ? '选择批次与布面后点“制作送样 PNG”。' : '')}
      </output>

      <SheetPreview batch={batch} face={face} />

      <section className="export-metrics" aria-label="送样台运行指标">
        <dl>
          <div>
            <dt>成品等待</dt>
            <dd data-export="wait">{waitMs === null ? '—' : `${Math.round(waitMs)} ms`}</dd>
          </div>
          <div>
            <dt>被放弃像素</dt>
            <dd data-export="abandoned">{abandoned.toLocaleString()}</dd>
          </div>
          <div>
            <dt>工作区峰值</dt>
            <dd data-export="peak">
              {peak ? `${(peak / 1024).toFixed(1)} KiB` : '—'}
            </dd>
          </div>
        </dl>
      </section>

      <footer className="export-footer">
        色板：{SHEET_SHADES.length} 色纱；成品像素与参考附件 export/ 的 ink 规则逐像素一致。
        生成采用流式扫描行压缩，同时持有的未编码像素 + 扫描行工作区远低于 3 MiB。
      </footer>
    </main>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 挂载节点');
createRoot(container).render(<ExportDesk />);
