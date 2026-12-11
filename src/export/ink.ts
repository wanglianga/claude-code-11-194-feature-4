/**
 * 送样底图纹样模型（与本题复现附件 export/ 的 ink 规则逐像素一致）。
 *
 * 送样图固定 3600×2400 原生像素，分辨率 12000 像素/米（pHYs，1 m 单位）。
 * 图内标记：
 *  - 左上角 44×44 方块：批次，A→1（深蓝），B→2（铁红）；
 *  - 右上角 44×44 方块：布面，正面→1（深蓝），反面→2（铁红）。
 * 主纹样依照样布逐格放大：每格 6×6 像素；正面按记录方向排列，
 * 反面从右边翻过后取横向镜像并切换到反面色（记录字节高四位）。
 *
 * 该文件刻意不引用 DOM，仅做纯整数计算，便于验收脚本独立复算。
 */

export const SHEET_WIDTH = 3600;
export const SHEET_HEIGHT = 2400;
export const PIXELS_PER_METER = 12000;
export const CELL_PIXELS = 6;
/** 校样标记边长（像素）。 */
export const MARK_SIZE = 44;
/** 主纹样在记录坐标中的格数（与屏上织样一致）。 */
export const GRID_COLS = SHEET_WIDTH / CELL_PIXELS; // 600
export const GRID_ROWS = SHEET_HEIGHT / CELL_PIXELS; // 400

export type SheetBatch = 'A' | 'B';
export type SheetFace = 'front' | 'back';

export const SHEET_BATCH_LABEL: Record<SheetBatch, '1' | '2'> = { A: '1', B: '2' };
export const SHEET_FACE_LABEL: Record<SheetFace, '正' | '反'> = { front: '正', back: '反' };

/** 8 个纱线色（附件 export/app.js 的 shades 表，顺序一致）。 */
export const SHEET_SHADES: readonly (readonly [number, number, number])[] = [
  [75, 99, 116],
  [184, 135, 85],
  [211, 159, 133],
  [214, 199, 158],
  [108, 83, 123],
  [106, 139, 118],
  [112, 86, 62],
  [43, 66, 75],
];

const MARK_A: readonly [number, number, number] = [21, 44, 65]; // 1
const MARK_B: readonly [number, number, number] = [204, 50, 65]; // 2

/**
 * 单个像素颜色（对照/校验用；生成热路径用 gridInkRow）。
 * 与附件 export/app.js 的 ink() 完全一致。
 */
export function sheetInk(
  x: number,
  y: number,
  batch: SheetBatch,
  face: SheetFace,
): readonly [number, number, number] {
  if (y < MARK_SIZE && x < MARK_SIZE) return batch === 'A' ? MARK_A : MARK_B;
  if (y < MARK_SIZE && x >= SHEET_WIDTH - MARK_SIZE) return face === 'front' ? MARK_A : MARK_B;

  const px = Math.floor((face === 'front' ? x : SHEET_WIDTH - 1 - x) / CELL_PIXELS);
  const py = Math.floor(y / CELL_PIXELS);
  const warp = (px * 17 + (px >> 4) + (batch === 'B' ? px % 17 : 0)) % 8;
  const weft = (py * 3 + (py >> 3) + (batch === 'B' ? py % 19 : 0)) % 8;
  const pickFront = ((px + py + ((px >> 3) ^ (py >> 5))) % 7 < 3) === (face === 'front');
  return SHEET_SHADES[pickFront ? warp : weft];
}

/**
 * 把第 y 行扫描线的 RGB 数据写入 out（从 out[1] 开始，out[0] 为 PNG 过滤字节）。
 * 逐格计算颜色后一次性写满 6 像素，最后覆盖左右两端的识别标记。
 */
export function gridInkRow(
  out: Uint8Array,
  y: number,
  batch: SheetBatch,
  face: SheetFace,
): void {
  const front = face === 'front';
  const batchB = batch === 'B';
  const py = (y / CELL_PIXELS) | 0;
  const weft = (py * 3 + (py >> 3) + (batchB ? py % 19 : 0)) & 7;
  const pyShift = py >> 5;

  let offset = 1;
  for (let cell = 0; cell < GRID_COLS; cell += 1) {
    const px = front ? cell : GRID_COLS - 1 - cell;
    const warp = (px * 17 + (px >> 4) + (batchB ? px % 17 : 0)) & 7;
    const pickFront = (px + py + ((px >> 3) ^ pyShift)) % 7 < 3;
    const shade = SHEET_SHADES[pickFront === front ? warp : weft];
    const r = shade[0];
    const g = shade[1];
    const b = shade[2];
    for (let k = 0; k < CELL_PIXELS; k += 1) {
      out[offset++] = r;
      out[offset++] = g;
      out[offset++] = b;
    }
  }

  // 识别标记：仅在顶部 44 行，覆盖左右两端各 44 像素。
  if (y < MARK_SIZE) {
    const left = batch === 'A' ? MARK_A : MARK_B;
    const right = face === 'front' ? MARK_A : MARK_B;
    for (let x = 0; x < MARK_SIZE; x += 1) {
      const o = 1 + x * 3;
      out[o] = left[0];
      out[o + 1] = left[1];
      out[o + 2] = left[2];
    }
    for (let x = SHEET_WIDTH - MARK_SIZE; x < SHEET_WIDTH; x += 1) {
      const o = 1 + x * 3;
      out[o] = right[0];
      out[o + 1] = right[1];
      out[o + 2] = right[2];
    }
  }
}

/** 送样图标记色（供验收核对识别标记）。 */
export function markColor(kind: 'batch' | 'face', batch: SheetBatch, face: SheetFace) {
  if (kind === 'batch') return batch === 'A' ? MARK_A : MARK_B;
  return face === 'front' ? MARK_A : MARK_B;
}
