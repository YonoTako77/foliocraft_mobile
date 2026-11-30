/**
 * Shared integer-px brush size management for FolioCraft drawing canvases
 * (IdeaSketchModal & MangaNameStudio).
 *
 * Implements 管理案B (per-tool independent integer px, 1:1 WYSIWYG with no hidden multipliers),
 * Option 2 ergonomic stepping (`[` / `]`), Option 3 localStorage persistence,
 * and Option 4 per-tool quick presets.
 */

export type BrushToolKey = 'pen' | 'marker' | 'line' | 'eraser';
export type IdeaSketchBrushToolKey = 'pen' | 'marker' | 'eraser';
export type MangaNameBrushToolKey = 'pen' | 'marker' | 'line' | 'eraser';

export type IdeaSketchToolSizeMap = Record<IdeaSketchBrushToolKey, number>;
export type MangaNameToolSizeMap = Record<MangaNameBrushToolKey, number>;

export const BRUSH_SIZE_MIN_PX = 1;
export const BRUSH_SIZE_MAX_PX = 100;

export const IDEA_SKETCH_BRUSH_SIZES_STORAGE_KEY = 'foliocraft_idea_sketch_brush_sizes_v1';
export const MANGA_NAME_BRUSH_SIZES_STORAGE_KEY = 'foliocraft_manga_name_brush_sizes_v1';

export const DEFAULT_IDEA_SKETCH_TOOL_SIZES: IdeaSketchToolSizeMap = {
  pen: 4,
  marker: 16,
  eraser: 24,
};

export const DEFAULT_MANGA_NAME_TOOL_SIZES: MangaNameToolSizeMap = {
  pen: 3,
  marker: 18,
  line: 3,
  eraser: 24,
};

export const TOOL_BRUSH_PRESETS_PX: Record<BrushToolKey, readonly number[]> = {
  pen: [1, 2, 3, 5, 8, 14],
  line: [1, 2, 3, 4, 6, 10],
  marker: [6, 12, 18, 28, 44, 72],
  eraser: [6, 12, 24, 40, 64, 96],
};

export const IDEA_SKETCH_TOOL_LABELS: Record<IdeaSketchBrushToolKey, string> = {
  pen: 'ペン',
  marker: '薄アタリ',
  eraser: '消しゴム',
};

export const MANGA_NAME_TOOL_LABELS: Record<MangaNameBrushToolKey, string> = {
  pen: 'ペン',
  marker: 'トーン',
  line: '枠線',
  eraser: '消ゴム',
};

/**
 * Clamps any numeric input to a valid integer pixel value in [1, 100].
 */
export function clampBrushSizePx(value: number, fallback: number = 4): number {
  if (!Number.isFinite(value)) {
    return Math.max(BRUSH_SIZE_MIN_PX, Math.min(BRUSH_SIZE_MAX_PX, Math.round(fallback)));
  }
  return Math.max(BRUSH_SIZE_MIN_PX, Math.min(BRUSH_SIZE_MAX_PX, Math.round(value)));
}

/**
 * Ergonomic variable-step adjustment for `[` / `]` keyboard shortcuts.
 * Fine 1px steps at small sizes, wider steps at large eraser/tone sizes.
 */
export function stepBrushSizePx(currentPx: number, direction: 1 | -1): number {
  const cur = clampBrushSizePx(currentPx);
  if (direction === 1) {
    if (cur < 10) return clampBrushSizePx(cur + 1);
    if (cur < 24) return clampBrushSizePx(cur + 2);
    if (cur < 50) return clampBrushSizePx(cur + 5);
    return clampBrushSizePx(cur + 10);
  }
  if (cur <= 10) return clampBrushSizePx(cur - 1);
  if (cur <= 24) return clampBrushSizePx(cur - 2);
  if (cur <= 50) return clampBrushSizePx(cur - 5);
  return clampBrushSizePx(cur - 10);
}

/**
 * Non-linear slider curve mapping normalized slider position [0..100] <-> integer px [1..100].
 * Allocates ~40% of the slider track to the frequently used 1px–16px precision range.
 */
const SLIDER_CURVE_EXPONENT = 2.0;

export function sliderPositionToBrushPx(position: number): number {
  const t = Math.max(0, Math.min(1, position / 100));
  const raw = BRUSH_SIZE_MIN_PX + Math.pow(t, SLIDER_CURVE_EXPONENT) * (BRUSH_SIZE_MAX_PX - BRUSH_SIZE_MIN_PX);
  return clampBrushSizePx(raw);
}

export function brushPxToSliderPosition(px: number): number {
  const clamped = clampBrushSizePx(px);
  const ratio = (clamped - BRUSH_SIZE_MIN_PX) / (BRUSH_SIZE_MAX_PX - BRUSH_SIZE_MIN_PX);
  return Math.round(Math.pow(ratio, 1 / SLIDER_CURVE_EXPONENT) * 100);
}

/**
 * Option 3: Safely loads persisted per-tool integer px sizes from localStorage.
 */
export function loadPersistedToolSizes<T extends Record<string, number>>(
  storageKey: string,
  defaults: T
): T {
  const result: Record<string, number> = { ...defaults };
  if (typeof window === 'undefined') return result as T;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return result as T;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return result as T;
    for (const key of Object.keys(defaults)) {
      const candidate = parsed[key];
      if (typeof candidate === 'number' && Number.isFinite(candidate)) {
        result[key] = clampBrushSizePx(candidate, defaults[key]);
      }
    }
  } catch {
    // Ignore storage access or JSON parse errors
  }
  return result as T;
}

/**
 * Option 3: Persists per-tool integer px sizes to localStorage.
 */
export function savePersistedToolSizes<T extends Record<string, number>>(
  storageKey: string,
  sizes: T
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(sizes));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

/**
 * Detects `[` / `]` brush size shortcut keystrokes (including JIS keyboard physical codes).
 */
export function resolveBrushSizeShortcutDirection(e: KeyboardEvent): 1 | -1 | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.key === '[' || e.key === '「' || e.code === 'BracketLeft') return -1;
  if (e.key === ']' || e.key === '」' || e.code === 'BracketRight') return 1;
  return null;
}
