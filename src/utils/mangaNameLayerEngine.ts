import type {
  MangaNameBubblePlacement,
  MangaNameBubbleShape,
  MangaNameLayerAsset,
  MangaNameLayerBlendMode,
  MangaNameLayerKind,
  MangaNamePageAsset,
  MangaNameTemplateBubble,
  MangaPage,
  MangaSpeechType,
  MangaTonePatternId,
} from '../types/scenario';

const BASE_CANVAS_WIDTH = 708;
const BASE_CANVAS_HEIGHT = 1000;

export const MAX_MANGA_NAME_LAYERS = 8;

export const MANGA_LAYER_KIND_META: Record<
  MangaNameLayerKind,
  {
    label: string;
    shortLabel: string;
    defaultName: string;
    defaultOpacity: number;
    defaultBlendMode: MangaNameLayerBlendMode;
    badgeClass: string;
  }
> = {
  draft: {
    label: '下書き',
    shortLabel: '下書',
    defaultName: '下書き',
    defaultOpacity: 0.65,
    defaultBlendMode: 'normal',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  tone: {
    label: 'トーン',
    shortLabel: 'トーン',
    defaultName: 'トーン',
    defaultOpacity: 1,
    defaultBlendMode: 'multiply',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  ink: {
    label: 'ペン入れ',
    shortLabel: '線画',
    defaultName: 'ペン入れ',
    defaultOpacity: 1,
    defaultBlendMode: 'normal',
    badgeClass: 'bg-zinc-100 text-zinc-800 border-zinc-300',
  },
  bubble: {
    label: 'フキダシ',
    shortLabel: '吹出',
    defaultName: 'フキダシ',
    defaultOpacity: 1,
    defaultBlendMode: 'normal',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  free: {
    label: 'フリー',
    shortLabel: '自由',
    defaultName: 'レイヤー',
    defaultOpacity: 1,
    defaultBlendMode: 'normal',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
};

export interface MangaTonePatternMeta {
  id: MangaTonePatternId;
  label: string;
  shortLabel: string;
  description: string;
}

export const MANGA_TONE_PATTERNS: readonly MangaTonePatternMeta[] = [
  { id: 'solid', label: 'ベタ塗りグレー', shortLabel: 'ベタ', description: '均一な半透明グレー' },
  { id: 'dot_light', label: '網点 15%（薄）', shortLabel: '網15%', description: '明るい影・肌用ドット' },
  { id: 'dot_medium', label: '網点 35%（中）', shortLabel: '網35%', description: '標準スクリーントーン' },
  { id: 'dot_dense', label: '網点 55%（濃）', shortLabel: '網55%', description: '濃い影・暗部用ドット' },
  { id: 'hatch', label: '斜線（カケアミ）', shortLabel: '斜線', description: '45° 平行斜線トーン' },
  { id: 'crosshatch', label: 'クロス網', shortLabel: 'クロス', description: '交差カケアミトーン' },
];

export interface MangaBubbleShapeMeta {
  id: MangaNameBubbleShape;
  label: string;
  shortLabel: string;
  defaultHasTail: boolean;
  defaultStrokeWidth: 'thin' | 'normal' | 'thick';
}

export const MANGA_BUBBLE_SHAPES: readonly MangaBubbleShapeMeta[] = [
  { id: 'oval', label: '通常（楕円）', shortLabel: '楕円', defaultHasTail: true, defaultStrokeWidth: 'normal' },
  { id: 'round_rect', label: '角丸', shortLabel: '角丸', defaultHasTail: true, defaultStrokeWidth: 'normal' },
  { id: 'shout', label: '叫び（トゲ）', shortLabel: '叫び', defaultHasTail: true, defaultStrokeWidth: 'thick' },
  { id: 'thought', label: '心の声（雲）', shortLabel: '心の声', defaultHasTail: true, defaultStrokeWidth: 'normal' },
  { id: 'narration', label: 'ナレーション', shortLabel: '四角', defaultHasTail: false, defaultStrokeWidth: 'normal' },
  { id: 'flash', label: 'フラッシュ', shortLabel: '閃光', defaultHasTail: false, defaultStrokeWidth: 'normal' },
];

export const MANGA_LAYER_BLEND_META: Record<
  MangaNameLayerBlendMode,
  { label: string; compositeOp: GlobalCompositeOperation }
> = {
  normal: { label: '通常', compositeOp: 'source-over' },
  multiply: { label: '乗算', compositeOp: 'multiply' },
  screen: { label: 'スクリーン', compositeOp: 'screen' },
};

const VALID_LAYER_KINDS = new Set<MangaNameLayerKind>(['draft', 'ink', 'tone', 'bubble', 'free']);
const VALID_BLEND_MODES = new Set<MangaNameLayerBlendMode>(['normal', 'multiply', 'screen']);
const VALID_BUBBLE_SHAPES = new Set<MangaNameBubbleShape>([
  'oval',
  'round_rect',
  'shout',
  'thought',
  'narration',
  'flash',
]);

export function clampMangaNameLayerOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 1;
  const clamped = Math.max(0.1, Math.min(1, opacity));
  return Math.round(clamped * 100) / 100;
}

export function blendModeToCompositeOp(mode: MangaNameLayerBlendMode): GlobalCompositeOperation {
  return MANGA_LAYER_BLEND_META[mode]?.compositeOp ?? 'source-over';
}

export function createMangaNameLayer(
  kind: MangaNameLayerKind,
  overrides?: Partial<MangaNameLayerAsset>
): MangaNameLayerAsset {
  const meta = MANGA_LAYER_KIND_META[kind];
  const uid = `mnl_${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: overrides?.id ?? uid,
    name: overrides?.name ?? meta.defaultName,
    kind,
    visible: overrides?.visible ?? true,
    locked: overrides?.locked ?? false,
    opacity: clampMangaNameLayerOpacity(overrides?.opacity ?? meta.defaultOpacity),
    blendMode:
      overrides?.blendMode && VALID_BLEND_MODES.has(overrides.blendMode)
        ? overrides.blendMode
        : meta.defaultBlendMode,
    dataUrl: typeof overrides?.dataUrl === 'string' ? overrides.dataUrl : '',
  };
}

/**
 * Default 4-layer stack (bottom -> top in array, displayed top -> bottom in UI):
 * 0: 下書き (draft, 65% opacity)
 * 1: トーン (tone, multiply)
 * 2: ペン入れ (ink, normal)
 * 3: フキダシ (bubble, normal)
 */
export function createDefaultMangaNameLayers(legacyDataUrl?: string): MangaNameLayerAsset[] {
  return [
    createMangaNameLayer('draft', { id: 'layer_draft', name: '下書き', opacity: 0.65, blendMode: 'normal' }),
    createMangaNameLayer('tone', { id: 'layer_tone', name: 'トーン', opacity: 1, blendMode: 'multiply' }),
    createMangaNameLayer('ink', {
      id: 'layer_ink',
      name: 'ペン入れ',
      opacity: 1,
      blendMode: 'normal',
      dataUrl: legacyDataUrl && legacyDataUrl.startsWith('data:image/') ? legacyDataUrl : '',
    }),
    createMangaNameLayer('bubble', { id: 'layer_bubble', name: 'フキダシ', opacity: 1, blendMode: 'normal' }),
  ];
}

export function normalizeMangaNameLayers(raw: unknown): MangaNameLayerAsset[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const seenIds = new Set<string>();
  const out: MangaNameLayerAsset[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<MangaNameLayerAsset>;
    const kind: MangaNameLayerKind =
      typeof obj.kind === 'string' && VALID_LAYER_KINDS.has(obj.kind as MangaNameLayerKind)
        ? (obj.kind as MangaNameLayerKind)
        : 'free';
    const meta = MANGA_LAYER_KIND_META[kind];
    let id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `layer_${kind}_${out.length + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${out.length + 1}`;
    }
    seenIds.add(id);

    const dataUrl =
      typeof obj.dataUrl === 'string' && obj.dataUrl.startsWith('data:image/')
        ? obj.dataUrl
        : '';

    out.push({
      id,
      name:
        typeof obj.name === 'string' && obj.name.trim()
          ? obj.name.trim().slice(0, 32)
          : meta.defaultName,
      kind,
      visible: typeof obj.visible === 'boolean' ? obj.visible : true,
      locked: typeof obj.locked === 'boolean' ? obj.locked : false,
      opacity: clampMangaNameLayerOpacity(typeof obj.opacity === 'number' ? obj.opacity : meta.defaultOpacity),
      blendMode:
        typeof obj.blendMode === 'string' && VALID_BLEND_MODES.has(obj.blendMode as MangaNameLayerBlendMode)
          ? (obj.blendMode as MangaNameLayerBlendMode)
          : meta.defaultBlendMode,
      dataUrl,
    });

    if (out.length >= MAX_MANGA_NAME_LAYERS) break;
  }

  return out.length > 0 ? out : undefined;
}

export function resolvePageLayers(asset?: MangaNamePageAsset): MangaNameLayerAsset[] {
  const normalized = normalizeMangaNameLayers(asset?.layers);
  if (normalized && normalized.length > 0) {
    return normalized;
  }
  return createDefaultMangaNameLayers(asset?.dataUrl);
}

export function normalizeMangaNameTemplateBubbles(
  raw: unknown,
  validLayerIds?: ReadonlySet<string>,
  fallbackLayerId: string = 'layer_bubble'
): MangaNameTemplateBubble[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const seenIds = new Set<string>();
  const out: MangaNameTemplateBubble[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Partial<MangaNameTemplateBubble>;
    const shape: MangaNameBubbleShape =
      typeof b.shape === 'string' && VALID_BUBBLE_SHAPES.has(b.shape as MangaNameBubbleShape)
        ? (b.shape as MangaNameBubbleShape)
        : 'oval';
    let id = typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `tb_${out.length + 1}`;
    while (seenIds.has(id)) {
      id = `${id}_${out.length + 1}`;
    }
    seenIds.add(id);

    const rawLayerId = typeof b.layerId === 'string' && b.layerId.trim() ? b.layerId.trim() : fallbackLayerId;
    const layerId = validLayerIds && !validLayerIds.has(rawLayerId) ? fallbackLayerId : rawLayerId;

    const w = clampNum(typeof b.w === 'number' ? b.w : 0.24, 0.08, 0.85);
    const h = clampNum(typeof b.h === 'number' ? b.h : 0.18, 0.06, 0.75);
    const x = clampNum(typeof b.x === 'number' ? b.x : 0.5, 0.04, 0.96);
    const y = clampNum(typeof b.y === 'number' ? b.y : 0.3, 0.04, 0.96);
    const tailX = clampNum(typeof b.tailX === 'number' ? b.tailX : Math.min(0.96, x + w * 0.45), 0.01, 0.99);
    const tailY = clampNum(typeof b.tailY === 'number' ? b.tailY : Math.min(0.96, y + h * 0.65), 0.01, 0.99);
    const strokeWidth: 'thin' | 'normal' | 'thick' =
      b.strokeWidth === 'thin' || b.strokeWidth === 'thick' ? b.strokeWidth : 'normal';
    const fontSize = Math.round(clampNum(typeof b.fontSize === 'number' ? b.fontSize : 18, 12, 32));

    out.push({
      id,
      layerId,
      shape,
      x,
      y,
      w,
      h,
      hasTail: typeof b.hasTail === 'boolean' ? b.hasTail : shape !== 'narration' && shape !== 'flash',
      tailX,
      tailY,
      strokeWidth,
      text: typeof b.text === 'string' ? b.text : '',
      fontSize,
      bold: Boolean(b.bold),
      ...(typeof b.sourceSpeechKey === 'string' && b.sourceSpeechKey.trim()
        ? { sourceSpeechKey: b.sourceSpeechKey.trim() }
        : {}),
    });
  }

  return out.length > 0 ? out : undefined;
}

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Reorders layers in bottom-to-top array order using UI top-to-bottom drop intent.
 * `dropPosition: 'above'` places source visually ABOVE target (higher array index).
 * `dropPosition: 'below'` places source visually BELOW target (lower array index).
 */
export function reorderMangaNameLayers(
  layers: readonly MangaNameLayerAsset[],
  sourceLayerId: string,
  targetLayerId: string,
  dropPosition: 'above' | 'below'
): MangaNameLayerAsset[] {
  if (sourceLayerId === targetLayerId) return [...layers];
  const sourceIdx = layers.findIndex((l) => l.id === sourceLayerId);
  const targetIdx = layers.findIndex((l) => l.id === targetLayerId);
  if (sourceIdx < 0 || targetIdx < 0) return [...layers];

  const next = [...layers];
  const [moved] = next.splice(sourceIdx, 1);
  const newTargetIdx = next.findIndex((l) => l.id === targetLayerId);
  if (newTargetIdx < 0) return [...layers];

  // Array is bottom-to-top, UI renders top-to-bottom:
  // visual "above" target => right after target in array (higher index).
  // visual "below" target => right before target in array (lower index).
  const insertAt = dropPosition === 'above' ? newTargetIdx + 1 : newTargetIdx;
  next.splice(insertAt, 0, moved);
  return next;
}

export function createTemplateBubble(params: {
  layerId: string;
  shape: MangaNameBubbleShape;
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  fontSize?: number;
  bold?: boolean;
  strokeWidth?: 'thin' | 'normal' | 'thick';
  hasTail?: boolean;
  sourceSpeechKey?: string;
}): MangaNameTemplateBubble {
  const meta = MANGA_BUBBLE_SHAPES.find((s) => s.id === params.shape) ?? MANGA_BUBBLE_SHAPES[0];
  const w = clampNum(params.w ?? 0.24, 0.08, 0.85);
  const h = clampNum(params.h ?? 0.2, 0.06, 0.75);
  const x = clampNum(params.x, 0.06, 0.94);
  const y = clampNum(params.y, 0.06, 0.94);
  const hasTail = params.hasTail ?? meta.defaultHasTail;
  // Aim tail slightly down-left or down-right toward center of page
  const tailDirX = x > 0.5 ? -1 : 1;
  const tailX = clampNum(x + tailDirX * (w * 0.42 + 0.04), 0.03, 0.97);
  const tailY = clampNum(y + h * 0.55 + 0.04, 0.03, 0.97);

  return {
    id: `tb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    layerId: params.layerId,
    shape: params.shape,
    x,
    y,
    w,
    h,
    hasTail,
    tailX,
    tailY,
    strokeWidth: params.strokeWidth ?? meta.defaultStrokeWidth,
    text: params.text ?? '',
    fontSize: Math.round(clampNum(params.fontSize ?? 18, 12, 32)),
    bold: params.bold ?? params.shape === 'shout',
    ...(params.sourceSpeechKey ? { sourceSpeechKey: params.sourceSpeechKey } : {}),
  };
}

// ============================================================================
// OPTION 1: SCREENTONE CANVAS PATTERN ENGINE
// ============================================================================

const toneTileCache = new Map<string, HTMLCanvasElement>();

export function createToneCanvasPattern(
  ctx: CanvasRenderingContext2D,
  patternId: MangaTonePatternId,
  color: string
): string | CanvasPattern {
  if (patternId === 'solid') return color;
  if (typeof document === 'undefined') return color;

  const cacheKey = `${patternId}__${color}`;
  let tile = toneTileCache.get(cacheKey);
  if (!tile) {
    tile = document.createElement('canvas');
    const tCtx = tile.getContext('2d');
    if (!tCtx) return color;

    if (patternId === 'dot_light' || patternId === 'dot_medium' || patternId === 'dot_dense') {
      const size = 12;
      tile.width = size;
      tile.height = size;
      const radius = patternId === 'dot_light' ? 1.55 : patternId === 'dot_medium' ? 2.45 : 3.25;
      tCtx.fillStyle = color;
      // 45-degree classic manga halftone grid (staggered dots)
      const pts: Array<[number, number]> = [
        [size * 0.25, size * 0.25],
        [size * 0.75, size * 0.75],
      ];
      for (const [px, py] of pts) {
        tCtx.beginPath();
        tCtx.arc(px, py, radius, 0, Math.PI * 2);
        tCtx.fill();
      }
    } else if (patternId === 'hatch' || patternId === 'crosshatch') {
      const size = 12;
      tile.width = size;
      tile.height = size;
      tCtx.strokeStyle = color;
      tCtx.lineWidth = patternId === 'hatch' ? 1.45 : 1.25;
      tCtx.beginPath();
      // Diagonal top-right to bottom-left lines wrapped across tile boundary
      tCtx.moveTo(-2, size + 2);
      tCtx.lineTo(size + 2, -2);
      tCtx.moveTo(-2, 2);
      tCtx.lineTo(2, -2);
      tCtx.moveTo(size - 2, size + 2);
      tCtx.lineTo(size + 2, size - 2);
      if (patternId === 'crosshatch') {
        tCtx.moveTo(-2, -2);
        tCtx.lineTo(size + 2, size + 2);
        tCtx.moveTo(size - 2, -2);
        tCtx.lineTo(size + 2, 2);
        tCtx.moveTo(-2, size - 2);
        tCtx.lineTo(2, size + 2);
      }
      tCtx.stroke();
    }

    toneTileCache.set(cacheKey, tile);
  }

  return ctx.createPattern(tile, 'repeat') ?? color;
}

// ============================================================================
// TEMPLATE BUBBLE CANVAS2D RENDERER (6 MANGA SHAPES + TAIL + VERTICAL TEXT)
// ============================================================================

function resolveStrokePx(strokeWidth: MangaNameTemplateBubble['strokeWidth'], scaleFactor: number): number {
  const base = strokeWidth === 'thin' ? 1.6 : strokeWidth === 'thick' ? 3.8 : 2.5;
  return base * scaleFactor;
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const cr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

function traceShoutStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
): void {
  const spikes = 18;
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i * Math.PI) / spikes - Math.PI / 2;
    const isOuter = i % 2 === 0;
    // Slight deterministic variation for organic manga shout look
    const wobble = isOuter ? 1.0 + ((i % 4 === 0 ? 0.08 : -0.04)) : 0.77 + ((i % 3) * 0.03);
    const px = cx + Math.cos(angle) * rx * wobble;
    const py = cy + Math.sin(angle) * ry * wobble;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function computeCloudPuffs(cx: number, cy: number, rx: number, ry: number): Array<{ x: number; y: number; r: number }> {
  const count = 12;
  const puffs: Array<{ x: number; y: number; r: number }> = [];
  const avgR = (rx + ry) * 0.5;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const puffR = avgR * (i % 2 === 0 ? 0.28 : 0.23);
    puffs.push({
      x: cx + Math.cos(angle) * (rx * 0.8),
      y: cy + Math.sin(angle) * (ry * 0.8),
      r: puffR,
    });
  }
  return puffs;
}

function tracePointedTail(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tx: number,
  ty: number
): boolean {
  const dx = tx - cx;
  const dy = ty - cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 6) return false;
  const ux = dx / dist;
  const uy = dy / dist;
  // Perpendicular vector for tail base width
  const px = -uy;
  const py = ux;
  const baseHalf = Math.max(7, Math.min(20, Math.min(rx, ry) * 0.24));
  // Anchor base slightly inside the body so the union fills cleanly
  const anchorX = cx + ux * (rx * 0.35);
  const anchorY = cy + uy * (ry * 0.35);

  ctx.beginPath();
  ctx.moveTo(anchorX + px * baseHalf, anchorY + py * baseHalf);
  ctx.lineTo(tx, ty);
  ctx.lineTo(anchorX - px * baseHalf, anchorY - py * baseHalf);
  ctx.closePath();
  return true;
}

const VERTICAL_ROTATED_CHARS = new Set(['ー', '―', '─', '〜', '～', '…', '‥', '（', '）', '(', ')', '「', '」', '『', '』', '【', '】', '《', '》', '〈', '〉', '－', '—']);
const VERTICAL_CORNER_PUNCT = new Set(['、', '。', '，', '．']);

function drawVerticalJapaneseTextInBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  maxBoxW: number,
  maxBoxH: number,
  fontSize: number,
  bold: boolean
): void {
  const trimmed = text.trim();
  if (!trimmed) return;

  const charStep = fontSize * 1.06;
  const colStep = fontSize * 1.28;
  const maxCharsPerCol = Math.max(2, Math.floor(maxBoxH / charStep));

  const columns: string[][] = [];
  const paragraphs = trimmed.split(/\r?\n/);
  for (const para of paragraphs) {
    const chars = Array.from(para);
    if (chars.length === 0) {
      columns.push([]);
      continue;
    }
    for (let i = 0; i < chars.length; i += maxCharsPerCol) {
      columns.push(chars.slice(i, i + maxCharsPerCol));
    }
  }

  if (columns.length === 0) return;

  // Shrink font proportionally if columns exceed available width
  const totalWidth = columns.length * colStep;
  const fitScale = totalWidth > maxBoxW ? Math.max(0.65, maxBoxW / totalWidth) : 1;
  const effFont = Math.max(10, Math.round(fontSize * fitScale));
  const effCharStep = effFont * 1.06;
  const effColStep = effFont * 1.28;
  const effTotalW = columns.length * effColStep;

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.font = `${bold ? '700 ' : '500 '}${effFont}px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Columns go right-to-left
  const startX = cx + effTotalW / 2 - effColStep / 2;

  columns.forEach((colChars, colIdx) => {
    const x = startX - colIdx * effColStep;
    const colHeight = colChars.length * effCharStep;
    const startY = cy - colHeight / 2 + effCharStep / 2;

    colChars.forEach((ch, rowIdx) => {
      const y = startY + rowIdx * effCharStep;
      if (VERTICAL_ROTATED_CHARS.has(ch)) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 2);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      } else if (VERTICAL_CORNER_PUNCT.has(ch)) {
        ctx.fillText(ch, x + effFont * 0.32, y - effFont * 0.28);
      } else {
        ctx.fillText(ch, x, y);
      }
    });
  });

  ctx.restore();
}

export function renderTemplateBubbleOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  bubble: MangaNameTemplateBubble
): void {
  const cx = bubble.x * canvasWidth;
  const cy = bubble.y * canvasHeight;
  const bw = bubble.w * canvasWidth;
  const bh = bubble.h * canvasHeight;
  const rx = bw / 2;
  const ry = bh / 2;
  const tx = bubble.tailX * canvasWidth;
  const ty = bubble.tailY * canvasHeight;
  const scaleFactor = canvasWidth / BASE_CANVAS_WIDTH;
  const sw = resolveStrokePx(bubble.strokeWidth, scaleFactor);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#111827';
  ctx.fillStyle = '#ffffff';

  if (bubble.shape === 'narration') {
    const left = cx - rx;
    const top = cy - ry;
    ctx.lineWidth = sw;
    ctx.fillRect(left, top, bw, bh);
    ctx.strokeRect(left, top, bw, bh);
  } else if (bubble.shape === 'flash') {
    // Classic manga flash: white oval center + crisp inward radial spikes
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
    ctx.fill();

    const rays = 36;
    ctx.strokeStyle = '#111827';
    for (let i = 0; i < rays; i++) {
      const angle = (i / rays) * Math.PI * 2;
      const outerMult = i % 3 === 0 ? 1.06 : 0.96;
      const innerMult = i % 2 === 0 ? 0.66 : 0.76;
      const ox = cx + Math.cos(angle) * rx * outerMult;
      const oy = cy + Math.sin(angle) * ry * outerMult;
      const ix = cx + Math.cos(angle) * rx * innerMult;
      const iy = cy + Math.sin(angle) * ry * innerMult;
      ctx.lineWidth = (i % 3 === 0 ? sw * 0.9 : sw * 0.55);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ix, iy);
      ctx.stroke();
    }
  } else if (bubble.shape === 'thought') {
    // Thought cloud: overlapping circles union (stroke 2*sw then fill white) + trailing dots tail
    const puffs = computeCloudPuffs(cx, cy, rx, ry);

    // Trailing thought dots (behind cloud or extending to tailX/tailY)
    if (bubble.hasTail) {
      const dx = tx - cx;
      const dy = ty - cy;
      const dotSteps = [0.68, 0.84, 0.97];
      const dotRadii = [8 * scaleFactor, 5.5 * scaleFactor, 3.5 * scaleFactor];
      dotSteps.forEach((t, idx) => {
        const px = cx + dx * t;
        const py = cy + dy * t;
        ctx.beginPath();
        ctx.arc(px, py, dotRadii[idx], 0, Math.PI * 2);
        ctx.lineWidth = sw;
        ctx.fill();
        ctx.stroke();
      });
    }

    // Pass 1: stroke outer contour (2x width so inner half is masked by white fill)
    ctx.lineWidth = sw * 2;
    for (const puff of puffs) {
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Pass 2: fill pure white interior seamlessly
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.82, ry * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const puff of puffs) {
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Union technique for oval / round_rect / shout (zero seam between tail and body!)
    const drawBody = () => {
      if (bubble.shape === 'oval') {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      } else if (bubble.shape === 'round_rect') {
        traceRoundedRect(ctx, cx - rx, cy - ry, bw, bh, Math.min(rx, ry) * 0.36);
      } else {
        traceShoutStarPath(ctx, cx, cy, rx, ry);
      }
    };

    ctx.lineWidth = sw * 2;
    if (bubble.hasTail && tracePointedTail(ctx, cx, cy, rx, ry, tx, ty)) {
      ctx.stroke();
    }
    drawBody();
    ctx.stroke();

    if (bubble.hasTail && tracePointedTail(ctx, cx, cy, rx, ry, tx, ty)) {
      ctx.fill();
    }
    drawBody();
    ctx.fill();
  }

  // Option 3: Render direct vertical Japanese text inside the template bubble
  if (bubble.text.trim()) {
    const innerPadRatio = bubble.shape === 'shout' || bubble.shape === 'flash' ? 0.62 : 0.74;
    drawVerticalJapaneseTextInBox(
      ctx,
      bubble.text,
      cx,
      cy,
      bw * innerPadRatio,
      bh * innerPadRatio,
      bubble.fontSize * scaleFactor,
      bubble.bold
    );
  }

  ctx.restore();
}

export function hitTestTemplateBubble(
  bubbles: readonly MangaNameTemplateBubble[],
  layerId: string,
  normX: number,
  normY: number
): MangaNameTemplateBubble | null {
  // Check top-most (last) bubble first
  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    if (b.layerId !== layerId) continue;
    const halfW = b.w / 2;
    const halfH = b.h / 2;
    if (
      normX >= b.x - halfW &&
      normX <= b.x + halfW &&
      normY >= b.y - halfH &&
      normY <= b.y + halfH
    ) {
      return b;
    }
  }
  return null;
}

// ============================================================================
// OPTION 5: IMPORT SCRIPT SPEECHES INTO EDITABLE TEMPLATE BUBBLES
// ============================================================================

function mapSpeechTypeToBubbleDefaults(type: MangaSpeechType): {
  shape: MangaNameBubbleShape;
  hasTail: boolean;
  strokeWidth: 'thin' | 'normal' | 'thick';
  bold: boolean;
} {
  switch (type) {
    case 'shout':
      return { shape: 'shout', hasTail: true, strokeWidth: 'thick', bold: true };
    case 'monologue':
      return { shape: 'thought', hasTail: false, strokeWidth: 'normal', bold: false };
    case 'narration':
      return { shape: 'narration', hasTail: false, strokeWidth: 'normal', bold: false };
    case 'whisper':
      return { shape: 'oval', hasTail: true, strokeWidth: 'thin', bold: false };
    case 'dialogue':
    default:
      return { shape: 'oval', hasTail: true, strokeWidth: 'normal', bold: false };
  }
}

export function buildTemplateBubblesFromPlacements(params: {
  page: MangaPage;
  placements: readonly MangaNameBubblePlacement[];
  targetLayerId: string;
  compileText: (raw: string) => string;
  existingTemplateBubbles?: readonly MangaNameTemplateBubble[];
}): {
  bubbles: MangaNameTemplateBubble[];
  addedCount: number;
  skippedCount: number;
} {
  const existing = [...(params.existingTemplateBubbles ?? [])];
  const existingKeys = new Set(
    existing.map((b) => b.sourceSpeechKey).filter((k): k is string => Boolean(k))
  );

  let addedCount = 0;
  let skippedCount = 0;

  for (const placement of params.placements) {
    const panel = params.page.panels[placement.panelIndex];
    const speech = panel?.speeches[placement.speechIndex];
    if (!panel || !speech) continue;
    const compiled = params.compileText(speech.text).trim();
    if (!compiled) continue;

    const sourceSpeechKey = `${panel.id}:${speech.id}`;
    if (existingKeys.has(sourceSpeechKey)) {
      skippedCount += 1;
      continue;
    }

    const defaults = mapSpeechTypeToBubbleDefaults(speech.type);
    // Estimate tidy vertical bubble proportions from text length
    const charLen = Array.from(compiled.replace(/\s+/g, '')).length;
    const fontSize = Math.round(clampNum(placement.fontSize ?? 17, 13, 24));
    const estCols = Math.max(1, Math.min(5, Math.ceil(charLen / 8)));
    const estRows = Math.max(3, Math.min(9, Math.ceil(charLen / estCols)));
    const w = clampNum((estCols * fontSize * 1.45 + 42) / BASE_CANVAS_WIDTH, 0.13, 0.36);
    const h = clampNum((estRows * fontSize * 1.2 + 44) / BASE_CANVAS_HEIGHT, 0.12, 0.36);

    const created = createTemplateBubble({
      layerId: params.targetLayerId,
      shape: defaults.shape,
      x: placement.x,
      y: placement.y,
      w,
      h,
      text: compiled,
      fontSize,
      bold: defaults.bold,
      strokeWidth: defaults.strokeWidth,
      hasTail: defaults.hasTail,
      sourceSpeechKey,
    });

    existing.push(created);
    existingKeys.add(sourceSpeechKey);
    addedCount += 1;
  }

  return {
    bubbles: existing,
    addedCount,
    skippedCount,
  };
}

// ============================================================================
// MULTI-LAYER COMPOSITING & BLANK CANVAS DETECTION
// ============================================================================

export function isCanvasCompletelyBlank(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return false;
  }
  return true;
}

export interface ActiveLayerPreviewOverlay {
  layerId: string;
  canvas: HTMLCanvasElement;
  opacity: number;
}

export function compositeMangaNameLayersToContext(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  layers: readonly MangaNameLayerAsset[];
  layerSources: ReadonlyMap<string, CanvasImageSource>;
  templateBubbles?: readonly MangaNameTemplateBubble[];
  excludeDraft?: boolean;
  fillWhiteBackground?: boolean;
  activePreview?: ActiveLayerPreviewOverlay | null;
}): void {
  const {
    ctx,
    width,
    height,
    layers,
    layerSources,
    templateBubbles = [],
    excludeDraft = false,
    fillWhiteBackground = false,
    activePreview = null,
  } = params;

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  if (fillWhiteBackground) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  for (const layer of layers) {
    if (!layer.visible) continue;
    if (excludeDraft && layer.kind === 'draft') continue;

    const compOp = blendModeToCompositeOp(layer.blendMode);
    const layerAlpha = clampMangaNameLayerOpacity(layer.opacity);

    // 1. Raster pixels on this layer
    const source = layerSources.get(layer.id);
    if (source) {
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      ctx.globalAlpha = layerAlpha;
      ctx.drawImage(source, 0, 0, width, height);
      ctx.restore();
    }

    // 2. Active stroke preview at the active layer's exact z-index
    if (activePreview && activePreview.layerId === layer.id) {
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      ctx.globalAlpha = layerAlpha * clampNum(activePreview.opacity, 0.05, 1);
      ctx.drawImage(activePreview.canvas, 0, 0, width, height);
      ctx.restore();
    }

    // 3. Template bubbles attached to this layer (rendered crisp on top of raster strokes)
    const ownedBubbles = templateBubbles.filter((b) => b.layerId === layer.id);
    if (ownedBubbles.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = compOp;
      ctx.globalAlpha = layerAlpha;
      for (const bubble of ownedBubbles) {
        renderTemplateBubbleOnCanvas(ctx, width, height, bubble);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

export function hasAnyDraftContent(asset?: MangaNamePageAsset): boolean {
  if (!asset?.layers || asset.layers.length === 0) return false;
  return asset.layers.some((l) => l.kind === 'draft' && l.visible && Boolean(l.dataUrl));
}
