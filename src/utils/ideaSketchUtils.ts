import type {
  IllustrationAspectRatio,
  ReferenceImage,
  SavedSketchLayer,
  SketchLayerBlendMode,
} from '../types/scenario';
import { ILLUSTRATION_ASPECT_META } from './ideaUtils';

export const SKETCH_LONG_EDGE_MAX = 960;
export const SKETCH_MIN_COMFORTABLE_LONG_EDGE = 640;

export const SKETCH_ASPECT_OPTIONS: IllustrationAspectRatio[] = [
  '16:9',
  '4:3',
  '3:4',
  'b5_portrait',
  '1:1',
  '9:16',
];

export type SketchAspectSelection = IllustrationAspectRatio | 'original';

export function isRoughSketchImage(img: Pick<ReferenceImage, 'id'>): boolean {
  return img.id.startsWith('sketch_');
}

export function computeSketchDimensionsForAspect(
  aspect: IllustrationAspectRatio
): { width: number; height: number } {
  const meta = ILLUSTRATION_ASPECT_META[aspect] ?? ILLUSTRATION_ASPECT_META['4:3'];
  if (meta.ratioW >= meta.ratioH) {
    return {
      width: SKETCH_LONG_EDGE_MAX,
      height: Math.max(360, Math.round((SKETCH_LONG_EDGE_MAX * meta.ratioH) / meta.ratioW)),
    };
  }
  return {
    width: Math.max(360, Math.round((SKETCH_LONG_EDGE_MAX * meta.ratioW) / meta.ratioH)),
    height: SKETCH_LONG_EDGE_MAX,
  };
}

/**
 * Computes comfortable canvas dimensions preserving the exact aspect ratio
 * of an existing image (1:1 pixel match for saved sketches at 960px long edge).
 */
export function computeSketchDimensionsFromSource(
  naturalWidth: number,
  naturalHeight: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(naturalWidth || SKETCH_LONG_EDGE_MAX));
  const safeH = Math.max(1, Math.round(naturalHeight || 720));
  const maxEdge = Math.max(safeW, safeH);

  let scale = 1;
  if (maxEdge > SKETCH_LONG_EDGE_MAX) {
    scale = SKETCH_LONG_EDGE_MAX / maxEdge;
  } else if (maxEdge < SKETCH_MIN_COMFORTABLE_LONG_EDGE) {
    scale = SKETCH_MIN_COMFORTABLE_LONG_EDGE / maxEdge;
  }

  return {
    width: Math.max(240, Math.round(safeW * scale)),
    height: Math.max(240, Math.round(safeH * scale)),
  };
}

/**
 * Matches an image's width/height to a preset aspect ratio if within tolerance,
 * otherwise returns 'original' so non-standard ratios are preserved faithfully.
 */
export function detectClosestSketchAspect(
  width: number,
  height: number
): SketchAspectSelection {
  if (!width || !height) return '4:3';
  const ratio = width / height;
  for (const key of SKETCH_ASPECT_OPTIONS) {
    const meta = ILLUSTRATION_ASPECT_META[key];
    const presetRatio = meta.ratioW / meta.ratioH;
    if (Math.abs(ratio - presetRatio) / presetRatio <= 0.025) {
      return key;
    }
  }
  return 'original';
}

/**
 * Computes a centered contain-fit rectangle for drawing a source image onto a target canvas.
 */
export function computeContainFitRect(
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number
): { x: number; y: number; width: number; height: number } {
  const safeSrcW = Math.max(1, srcWidth);
  const safeSrcH = Math.max(1, srcHeight);
  const scale = Math.min(dstWidth / safeSrcW, dstHeight / safeSrcH);
  const width = safeSrcW * scale;
  const height = safeSrcH * scale;
  return {
    x: (dstWidth - width) / 2,
    y: (dstHeight - height) / 2,
    width,
    height,
  };
}

/**
 * Generates a readable duplicate label when saving an edited sketch as a variant.
 */
export function buildDuplicateSketchLabel(baseLabel: string): string {
  const trimmed = baseLabel.trim();
  if (!trimmed) return '構図ラフ (改)';
  const numbered = trimmed.match(/^(.*)\s*\(改(\d+)\)$/);
  if (numbered) {
    const prefix = numbered[1].trim();
    const nextNum = Number(numbered[2]) + 1;
    return `${prefix} (改${nextNum})`;
  }
  const plain = trimmed.match(/^(.*)\s*\(改\)$/);
  if (plain) {
    return `${plain[1].trim()} (改2)`;
  }
  return `${trimmed} (改)`;
}

// ============================================================
// Multi-Layer Sketch Pad Helpers (方向性B + Options 1-4)
// ============================================================

export const MAX_SKETCH_LAYERS = 6;
export const LAYER_OPACITY_MIN = 0.1;
export const LAYER_OPACITY_MAX = 1.0;

export interface SketchLayerMeta {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode: SketchLayerBlendMode;
  isSourceLayer?: boolean;
}

export function clampLayerOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return 1;
  const clamped = Math.max(LAYER_OPACITY_MIN, Math.min(LAYER_OPACITY_MAX, opacity));
  return Math.round(clamped * 100) / 100;
}

export function createSketchLayerMeta(
  name: string,
  overrides: Partial<SketchLayerMeta> = {}
): SketchLayerMeta {
  return {
    id: `layer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    visible: true,
    locked: false,
    opacity: 1,
    blendMode: 'normal',
    ...overrides,
  };
}

export function getNextDefaultLayerName(layers: readonly SketchLayerMeta[]): string {
  const existing = new Set(layers.map((l) => l.name.trim()));
  for (let i = 1; i <= 99; i++) {
    const candidate = `レイヤー ${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `レイヤー ${layers.length + 1}`;
}

export function buildDuplicateLayerName(baseName: string): string {
  const trimmed = baseName.trim() || 'レイヤー';
  const numbered = trimmed.match(/^(.*)\s+コピー(\d+)$/);
  if (numbered) {
    return `${numbered[1].trim()} コピー${Number(numbered[2]) + 1}`;
  }
  const plain = trimmed.match(/^(.*)\s+コピー$/);
  if (plain) {
    return `${plain[1].trim()} コピー2`;
  }
  return `${trimmed} コピー`;
}

/**
 * Layers are stored bottom-to-top (index 0 = bottom, last index = top).
 * direction 'up' moves a layer closer to the top (index + 1).
 * direction 'down' moves a layer closer to the bottom (index - 1).
 */
export function reorderLayerList(
  layers: readonly SketchLayerMeta[],
  layerId: string,
  direction: 'up' | 'down'
): SketchLayerMeta[] {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx < 0) return [...layers];
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= layers.length) return [...layers];
  const next = [...layers];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

/**
 * Moves `sourceId` to visually 'above' (higher Z-index) or 'below' (lower Z-index)
 * relative to `targetId` in the bottom-to-top `layers` array.
 */
export function moveLayerRelativeToTarget(
  layers: readonly SketchLayerMeta[],
  sourceId: string,
  targetId: string,
  position: 'above' | 'below'
): SketchLayerMeta[] {
  if (sourceId === targetId) return [...layers];
  const sourceIdx = layers.findIndex((l) => l.id === sourceId);
  if (sourceIdx < 0) return [...layers];

  const remaining = layers.filter((l) => l.id !== sourceId);
  const targetIdx = remaining.findIndex((l) => l.id === targetId);
  if (targetIdx < 0) return [...layers];

  const insertIdx = position === 'above' ? targetIdx + 1 : targetIdx;
  const next = [...remaining];
  next.splice(insertIdx, 0, layers[sourceIdx]);
  return next;
}

export function canMergeLayerDown(
  layers: readonly SketchLayerMeta[],
  layerId: string
): { ok: boolean; sourceIndex: number; targetIndex: number; reason?: string } {
  const sourceIndex = layers.findIndex((l) => l.id === layerId);
  if (sourceIndex <= 0) {
    return {
      ok: false,
      sourceIndex,
      targetIndex: -1,
      reason: '一番下のレイヤーは統合できません',
    };
  }
  const source = layers[sourceIndex];
  const targetIndex = sourceIndex - 1;
  const target = layers[targetIndex];
  if (source.locked) {
    return {
      ok: false,
      sourceIndex,
      targetIndex,
      reason: 'ロック中のレイヤーは統合できません',
    };
  }
  if (target.locked) {
    return {
      ok: false,
      sourceIndex,
      targetIndex,
      reason: '下のレイヤーがロックされているため統合できません',
    };
  }
  if (!source.visible || !target.visible) {
    return {
      ok: false,
      sourceIndex,
      targetIndex,
      reason: '統合するには両方のレイヤーを表示状態にしてください',
    };
  }
  return { ok: true, sourceIndex, targetIndex };
}

// ============================================================
// Layer Persistence Optimization Helpers (保存方式案A + Options 2-4)
// ============================================================

const DEFAULT_SINGLE_LAYER_NAMES = new Set(['レイヤー 1', '元ラフ']);

/**
 * Option 3: Determines whether sketchLayers metadata should be persisted.
 * Omits layer data when saving a plain default 1-layer sketch (0-byte overhead).
 */
export function shouldPersistSketchLayers(
  layers: readonly SketchLayerMeta[],
  keepLayersEnabled: boolean
): boolean {
  if (!keepLayersEnabled || layers.length === 0) return false;
  if (layers.length > 1) return true;
  const sole = layers[0];
  if (
    !sole.visible ||
    sole.locked ||
    clampLayerOpacity(sole.opacity) < 1 ||
    sole.blendMode === 'multiply'
  ) {
    return true;
  }
  if (!DEFAULT_SINGLE_LAYER_NAMES.has(sole.name.trim())) {
    return true;
  }
  return false;
}

/**
 * Option 3: Returns true if every pixel in the canvas has alpha === 0 (completely blank).
 */
export function isCanvasCompletelyTransparent(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return true;
  try {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Option 3: Encodes a layer canvas as a transparent WebP (with PNG fallback),
 * or returns undefined if the layer is completely transparent/blank.
 */
export function serializeLayerCanvasToTransparentDataUrl(
  canvas: HTMLCanvasElement | undefined
): string | undefined {
  if (!canvas || isCanvasCompletelyTransparent(canvas)) {
    return undefined;
  }
  const webp = canvas.toDataURL('image/webp', 0.88);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/png');
}

/**
 * Builds SavedSketchLayer[] from runtime layers + canvases.
 * When generateFreshIds is true (e.g. duplicate save), creates independent IDs
 * and remaps activeLayerId accordingly.
 */
export function serializeSketchLayersForSave(
  layers: readonly SketchLayerMeta[],
  layerCanvases: ReadonlyMap<string, HTMLCanvasElement>,
  activeLayerId: string,
  generateFreshIds: boolean
): { sketchLayers: SavedSketchLayer[]; sketchActiveLayerId: string } {
  const idMap = new Map<string, string>();
  const sketchLayers: SavedSketchLayer[] = layers.map((layer, idx) => {
    const nextId = generateFreshIds
      ? `layer_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`
      : layer.id;
    idMap.set(layer.id, nextId);

    const dataUrl = serializeLayerCanvasToTransparentDataUrl(layerCanvases.get(layer.id));
    const entry: SavedSketchLayer = {
      id: nextId,
      name: layer.name,
      visible: layer.visible,
      locked: layer.locked,
      opacity: clampLayerOpacity(layer.opacity),
    };
    if (layer.blendMode === 'multiply') {
      entry.blendMode = 'multiply';
    }
    if (layer.isSourceLayer) {
      entry.isSourceLayer = true;
    }
    if (dataUrl) {
      entry.dataUrl = dataUrl;
    }
    return entry;
  });

  const mappedActiveId =
    idMap.get(activeLayerId) ?? sketchLayers[sketchLayers.length - 1]?.id ?? '';
  return { sketchLayers, sketchActiveLayerId: mappedActiveId };
}

/**
 * Picks the best active layer ID when restoring saved layers.
 */
export function resolveRestoredActiveLayerId(
  layers: readonly SketchLayerMeta[],
  savedActiveLayerId?: string
): string {
  if (savedActiveLayerId && layers.some((l) => l.id === savedActiveLayerId)) {
    return savedActiveLayerId;
  }
  for (let i = layers.length - 1; i >= 0; i--) {
    if (!layers[i].locked && layers[i].visible) {
      return layers[i].id;
    }
  }
  return layers[layers.length - 1]?.id ?? '';
}


