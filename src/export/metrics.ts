/**
 * 送样台指标单例（挂到 window.__SHEET_EXPORT__，供端到端验收读取）。
 *
 * 记录题目要求的三类数据：
 *  - 每张成品等待时间（按下“制作”到可下载）；
 *  - 取消 / 换样期间被放弃的像素量（已产出却因取消或换样被丢弃）；
 *  - 每轮“未编码像素 + 扫描行工作区”峰值（须 ≤ 3 MiB）。
 */
import type { SheetBatch, SheetFace } from './ink';

export const WORKSPACE_LIMIT_BYTES = 3 * 1024 * 1024; // 3 MiB

export type ExportStatus = 'idle' | 'generating' | 'ready';

export interface AbandonEvent {
  reason: 'cancel' | 'reselect' | 'remake';
  pixels: number;
  batch: SheetBatch;
  face: SheetFace;
}

export interface RunRecord {
  seq: number;
  batch: SheetBatch;
  face: SheetFace;
  status: 'done' | 'cancelled';
  waitMs: number;
  producedPixels: number;
  abandonedPixels: number;
  workspacePeakBytes: number;
  scanlineBytes: number;
}

export interface SheetAsset {
  batch: SheetBatch;
  face: SheetFace;
  bytes: number;
  filename: string;
}

export interface SheetSnapshot {
  status: ExportStatus;
  batch: SheetBatch;
  face: SheetFace;
  asset: SheetAsset | null;
  lastWaitMs: number | null;
  abandonedPixels: number;
  abandonedEvents: AbandonEvent[];
  workspacePeakBytes: number;
  runs: RunRecord[];
}

class SheetMetricsImpl {
  readonly app = 'weave-sheet-export' as const;
  readonly version = '1.0.0';
  readonly workspaceLimitBytes = WORKSPACE_LIMIT_BYTES;

  status: ExportStatus = 'idle';
  batch: SheetBatch = 'A';
  face: SheetFace = 'front';
  asset: SheetAsset | null = null;
  lastWaitMs: number | null = null;
  abandonedPixels = 0;
  abandonedEvents: AbandonEvent[] = [];
  workspacePeakBytes = 0;
  runs: RunRecord[] = [];

  versionCounter = 0;
  private seq = 0;
  private listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.versionCounter;

  private emit(): void {
    this.versionCounter += 1;
    this.listeners.forEach((listener) => listener());
  }

  setSelection(batch: SheetBatch, face: SheetFace): void {
    this.batch = batch;
    this.face = face;
    this.emit();
  }

  setStatus(status: ExportStatus): void {
    this.status = status;
    this.emit();
  }

  /** 记录一次取消/换样造成的放弃像素（0 也记录，便于核对“无残留入口”）。 */
  recordAbandon(reason: AbandonEvent['reason'], pixels: number): void {
    this.abandonedPixels += Math.max(0, pixels);
    this.abandonedEvents.push({ reason, pixels: Math.max(0, pixels), batch: this.batch, face: this.face });
    this.emit();
  }

  recordRun(run: Omit<RunRecord, 'seq'>): RunRecord {
    const entry: RunRecord = { ...run, seq: (this.seq += 1) };
    this.runs.push(entry);
    if (entry.workspacePeakBytes > this.workspacePeakBytes) {
      this.workspacePeakBytes = entry.workspacePeakBytes;
    }
    this.emit();
    return entry;
  }

  recordAsset(asset: SheetAsset, waitMs: number): void {
    this.asset = asset;
    this.lastWaitMs = waitMs;
    this.status = 'ready';
    this.emit();
  }

  clearAsset(): void {
    this.asset = null;
    this.emit();
  }

  snapshot(): SheetSnapshot {
    return {
      status: this.status,
      batch: this.batch,
      face: this.face,
      asset: this.asset ? { ...this.asset } : null,
      lastWaitMs: this.lastWaitMs,
      abandonedPixels: this.abandonedPixels,
      abandonedEvents: this.abandonedEvents.slice(),
      workspacePeakBytes: this.workspacePeakBytes,
      runs: this.runs.slice(),
    };
  }
}

export const sheetMetrics = new SheetMetricsImpl();

declare global {
  interface Window {
    __SHEET_EXPORT__?: SheetMetricsImpl;
  }
}

if (typeof window !== 'undefined') {
  window.__SHEET_EXPORT__ = sheetMetrics;
}
