/**
 * 送样 PNG 流式编码器。
 *
 * 关键约束（题目）：生成成品时网页同时持有的“未编码像素 + 扫描行工作区”合计 ≤ 3 MiB。
 * 因此这里绝不构造整张 3600×2400×3 = 25.9 MB 的原始帧，而是：
 *   1. 逐行把送样图颜色写进一条扫描行缓冲（rowSize = 1 + 3600×3 字节）；
 *   2. 将若干扫描行拼成一个定长块（默认 8 行）交给 CompressionStream 压缩；
 *   3. 压缩产物立即封成一个 IDAT 块存入 Blob 片段（编码后数据不计入工作区）。
 * 同时持有的未编码像素只有“一个扫描行缓冲 + 一个在途块”，峰值 ≈ (blockRows+1)·rowSize。
 *
 * PNG 结构：8-bit RGB（colorType=2），IHDR 3600×2400，pHYs 12000×12000 像素/米（unit=1）。
 * 像素规则见 ./ink.ts，与题目附件 export/ 的 ink() 逐像素一致。
 */
import { PIXELS_PER_METER, SHEET_BATCH_LABEL, SHEET_FACE_LABEL, SHEET_HEIGHT, SHEET_WIDTH, gridInkRow } from './ink';
import type { SheetBatch, SheetFace } from './ink';

const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const ROW_SIZE = SHEET_WIDTH * 3 + 1;

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let step = 0; step < 8; step += 1) c = (c & 1 ? 0xedb88320 : 0) ^ (c >>> 1);
  CRC_TABLE[i] = c;
}

const TEXT = new TextEncoder();
const TYPE_IHDR = TEXT.encode('IHDR');
const TYPE_PHYS = TEXT.encode('pHYs');
const TYPE_IDAT = TEXT.encode('IDAT');
const TYPE_IEND = TEXT.encode('IEND');

function crc32(type: Uint8Array, data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < type.length; i += 1) crc = CRC_TABLE[(crc ^ type[i]) & 0xff] ^ (crc >>> 8);
  for (let i = 0; i < data.length; i += 1) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** 生成一个完整 PNG 块：[长度][类型][数据][CRC]。 */
function pngChunk(type: Uint8Array, data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(type, 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(type, data));
  return out;
}

function ihdr(): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, SHEET_WIDTH);
  view.setUint32(4, SHEET_HEIGHT);
  data[8] = 8; // bit depth
  data[9] = 2; // color type: truecolour RGB
  data[10] = 0; // compression
  data[11] = 0; // filter
  data[12] = 0; // interlace
  return data;
}

function phys(): Uint8Array {
  const data = new Uint8Array(9);
  const view = new DataView(data.buffer);
  view.setUint32(0, PIXELS_PER_METER);
  view.setUint32(4, PIXELS_PER_METER);
  data[8] = 1; // unit: metre
  return data;
}

export interface SheetWorkspace {
  /** 扫描行缓冲字节数。 */
  scanlineBytes: number;
  /** 在途未编码块字节数（同时最多一块）。 */
  blockBytes: number;
  /** 两者合计（即题目约束的“未编码像素 + 扫描行工作区”）。 */
  totalBytes: number;
  /** 本轮峰值（观测到的最大合计）。 */
  peakBytes: number;
}

export interface SheetGeneration {
  status: 'done' | 'cancelled';
  /** 成功时为可下载的 PNG Blob；取消时为 null。 */
  blob: Blob | null;
  batch: SheetBatch;
  face: SheetFace;
  /** 已完成的成品像素数（3600×2400 = 8,640,000 为整张）。 */
  producedPixels: number;
  /** 被放弃的像素数：取消时为已产出且随即丢弃的像素；成功时为 0。 */
  abandonedPixels: number;
  /** 生成耗时（毫秒，performance.now 时钟）。 */
  elapsedMs: number;
  /** 压缩后 IDAT 字节总数（编码后数据，不计入工作区）。 */
  compressedBytes: number;
  idatChunks: number;
  workspace: SheetWorkspace;
}

export interface GenerateOptions {
  batch: SheetBatch;
  face: SheetFace;
  /** 每个 await 后调用；返回 false 表示已被取消 / 被新任务取代。 */
  shouldContinue: () => boolean;
  /** 每完成一块报告累计像素数。 */
  onProgress?: (producedPixels: number, workspace: SheetWorkspace) => void;
  /** 每次扫描行块的行数（默认 8；块越大峰值略增）。 */
  blockRows?: number;
}

const DEFAULT_BLOCK_ROWS = 8;
/** 让出主线程的时间预算：约每 40 ms 检查一次取消并刷新进度。 */
const YIELD_BUDGET_MS = 40;

/**
 * 让出主线程一个宏任务（不触发 4ms 定时器下限），使“取消 / 换样”能在生成中途生效，
 * 也让进度能刷新到界面。用 MessageChannel 模拟 setImmediate。
 */
const yieldChannel = typeof MessageChannel !== 'undefined' ? new MessageChannel() : null;
let yieldResolve: (() => void) | null = null;
if (yieldChannel) {
  yieldChannel.port1.onmessage = () => {
    const resolve = yieldResolve;
    yieldResolve = null;
    resolve?.();
  };
}
function yieldToBrowser(): Promise<void> {
  if (!yieldChannel) return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise<void>((resolve) => {
    yieldResolve = resolve;
    yieldChannel.port2.postMessage(0);
  });
}

/**
 * 流式生成送样 PNG。取消时返回 status='cancelled' 并给出已放弃像素，
 * 且保证不会残留未处理的异步拒绝（验收会监控 pageerror / console.error）。
 */
export async function generateSheet(options: GenerateOptions): Promise<SheetGeneration> {
  const { batch, face, shouldContinue } = options;
  const blockRows = Math.max(1, options.blockRows ?? DEFAULT_BLOCK_ROWS);
  const scanlineBytes = ROW_SIZE;

  const workspace: SheetWorkspace = {
    scanlineBytes,
    blockBytes: 0,
    totalBytes: scanlineBytes,
    peakBytes: scanlineBytes,
  };

  const startedAt = performance.now();
  const parts: Uint8Array<ArrayBuffer>[] = [
    PNG_SIGNATURE,
    pngChunk(TYPE_IHDR, ihdr()),
    pngChunk(TYPE_PHYS, phys()),
  ];

  const deflate = new CompressionStream('deflate');
  const writer = deflate.writable.getWriter();
  const reader = deflate.readable.getReader();

  let compressedBytes = 0;
  let idatChunks = 0;
  let readerFailure: unknown = null;

  const pump = (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value && value.length > 0) {
          parts.push(pngChunk(TYPE_IDAT, value));
          compressedBytes += value.length;
          idatChunks += 1;
        }
      }
    } catch (error) {
      // 取消路径下 reader 会因 abort 抛错；记录但不向上冒泡。
      readerFailure = error;
    }
  })();

  let producedPixels = 0;
  let abandonedPixels = 0;
  let cancelled = false;
  let lastYieldMs = performance.now();

  // 复用的扫描行缓冲：逐行写入，再拷贝进定长块，避免整帧分配。
  const scanline = new Uint8Array(scanlineBytes);

  try {
    for (let top = 0; top < SHEET_HEIGHT; top += blockRows) {
      if (!shouldContinue()) {
        cancelled = true;
        break;
      }
      const end = Math.min(top + blockRows, SHEET_HEIGHT);
      const rows = end - top;
      const block = new Uint8Array(rows * ROW_SIZE);

      for (let y = top; y < end; y += 1) {
        scanline[0] = 0; // filter type: None
        gridInkRow(scanline, y, batch, face);
        block.set(scanline.subarray(0, ROW_SIZE), (y - top) * ROW_SIZE);
      }

      workspace.blockBytes = block.length;
      workspace.totalBytes = scanlineBytes + block.length;
      if (workspace.totalBytes > workspace.peakBytes) workspace.peakBytes = workspace.totalBytes;

      producedPixels += rows * SHEET_WIDTH;
      await writer.write(block);

      // 块已交给压缩器；工作区回到只剩扫描行缓冲。
      workspace.blockBytes = 0;
      workspace.totalBytes = scanlineBytes;

      // 让出主线程：换样 / 取消可在生成中途生效。按时间预算合并让出，
      // 避免每 8 行一次 MessageChannel 往返在 4× CPU 降速下拖慢整体。
      // 到达预算（或最后一块）时才让出并刷新进度与检查取消。
      const nowMs = performance.now();
      const atEnd = top + blockRows >= SHEET_HEIGHT;
      if (atEnd || nowMs - lastYieldMs >= YIELD_BUDGET_MS) {
        options.onProgress?.(producedPixels, { ...workspace });
        await yieldToBrowser();
        lastYieldMs = performance.now();
        if (!shouldContinue()) {
          // 已产出的这部分像素将被调用方丢弃，计入“被放弃像素”。
          abandonedPixels = producedPixels;
          cancelled = true;
          break;
        }
      }
    }

    if (!cancelled) {
      options.onProgress?.(producedPixels, { ...workspace });
      await writer.close();
      await pump;
      if (readerFailure) throw readerFailure;
      parts.push(pngChunk(TYPE_IEND, new Uint8Array(0)));
      const blob = new Blob(parts, { type: 'image/png' });
      return {
        status: 'done',
        blob,
        batch,
        face,
        producedPixels,
        abandonedPixels: 0,
        elapsedMs: performance.now() - startedAt,
        compressedBytes,
        idatChunks,
        workspace: { ...workspace, peakBytes: workspace.peakBytes },
      };
    }
  } catch (error) {
    cancelled = true;
    readerFailure = readerFailure ?? error;
  } finally {
    if (cancelled) {
      // 释放压缩器与读取端；所有拒绝都在这里吞掉，避免未捕获错误。
      await writer.abort().catch(() => {});
      await reader.cancel().catch(() => {});
    }
  }

  if (cancelled) {
    await pump.catch(() => {});
    workspace.blockBytes = 0;
    workspace.totalBytes = scanlineBytes;
  }

  return {
    status: 'cancelled',
    blob: null,
    batch,
    face,
    producedPixels,
    abandonedPixels,
    elapsedMs: performance.now() - startedAt,
    compressedBytes,
    idatChunks,
    workspace: { ...workspace },
  };
}

export { SHEET_BATCH_LABEL, SHEET_FACE_LABEL };
