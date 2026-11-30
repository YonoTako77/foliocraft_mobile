import type {
  ActiveMode,
  CharacterData,
  IllustrationAssetData,
  ReferenceImage,
  SavedSketchLayer,
  SceneData,
  VisibilityType,
  WorldSettingData,
} from '../types/scenario';

export const MAX_REFERENCE_IMAGES = 6;
export const MAX_CHARACTER_IMAGES = MAX_REFERENCE_IMAGES;
export const MAX_SCENE_IMAGES = 10;
export const MAX_IDEA_IMAGES = 10;
export const MAX_ILLUSTRATION_IMAGES = 12;
export const MAX_IMAGE_LONG_EDGE = 1200;
export const MAX_INPUT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const SAFE_DATA_URL_RE = /^data:image\/(?:webp|jpeg|png|gif);base64,[A-Za-z0-9+/=]+$/;

export function isSafeImageDataUrl(value: unknown): value is string {
  return typeof value === 'string' && SAFE_DATA_URL_RE.test(value);
}

export function isReferenceImageVisibleInMode(
  visibility: VisibilityType,
  mode: ActiveMode
): boolean {
  if (mode === 'general') {
    return visibility !== 'adult_only';
  }
  return visibility !== 'general_alt';
}

export const isCharacterImageVisibleInMode = isReferenceImageVisibleInMode;

export function filterReferenceImagesForMode(
  images: ReferenceImage[] | undefined,
  mode: ActiveMode
): ReferenceImage[] {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.filter((img) => isReferenceImageVisibleInMode(img.visibility, mode));
}

export const filterCharacterImagesForMode = filterReferenceImagesForMode;

export const MAX_SAVED_SKETCH_LAYERS = 6;

export function normalizeSavedSketchLayers(
  rawLayers: unknown
): SavedSketchLayer[] | undefined {
  if (!Array.isArray(rawLayers) || rawLayers.length === 0) return undefined;

  const normalized: SavedSketchLayer[] = [];
  const seenLayerIds = new Set<string>();

  for (let idx = 0; idx < rawLayers.length && normalized.length < MAX_SAVED_SKETCH_LAYERS; idx++) {
    const raw = rawLayers[idx] as Partial<SavedSketchLayer> | null | undefined;
    if (!raw || typeof raw !== 'object') continue;

    // Blank layers omit dataUrl (or pass ''); non-empty dataUrl MUST pass image safety check
    let safeDataUrl: string | undefined;
    if (typeof raw.dataUrl === 'string' && raw.dataUrl.trim() !== '') {
      if (!isSafeImageDataUrl(raw.dataUrl)) {
        continue;
      }
      safeDataUrl = raw.dataUrl;
    }

    const baseId =
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim().slice(0, 80)
        : `layer_${idx + 1}`;
    let uniqueId = baseId;
    let suffix = 2;
    while (seenLayerIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffix++}`;
    }
    seenLayerIds.add(uniqueId);

    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 40)
        : `レイヤー ${normalized.length + 1}`;
    const visible = typeof raw.visible === 'boolean' ? raw.visible : true;
    const locked = typeof raw.locked === 'boolean' ? raw.locked : false;
    const rawOpacity = typeof raw.opacity === 'number' && Number.isFinite(raw.opacity)
      ? raw.opacity
      : 1;
    const opacity = Math.round(Math.max(0.1, Math.min(1, rawOpacity)) * 100) / 100;

    const entry: SavedSketchLayer = {
      id: uniqueId,
      name,
      visible,
      locked,
      opacity,
    };
    if (raw.blendMode === 'multiply') {
      entry.blendMode = 'multiply';
    }
    if (raw.isSourceLayer === true) {
      entry.isSourceLayer = true;
    }
    if (safeDataUrl) {
      entry.dataUrl = safeDataUrl;
    }

    normalized.push(entry);
  }

  return normalized.length > 0 ? normalized : undefined;
}

export function normalizeReferenceImages(
  rawImages: unknown,
  maxCount = MAX_REFERENCE_IMAGES
): ReferenceImage[] | undefined {
  if (!Array.isArray(rawImages) || rawImages.length === 0) return undefined;

  const normalized: ReferenceImage[] = [];
  const seenIds = new Set<string>();

  for (let idx = 0; idx < rawImages.length && normalized.length < maxCount; idx++) {
    const rawImg = rawImages[idx] as Partial<ReferenceImage> | null | undefined;
    if (!rawImg || typeof rawImg !== 'object' || !isSafeImageDataUrl(rawImg.dataUrl)) {
      continue;
    }

    const baseId =
      typeof rawImg.id === 'string' && rawImg.id.trim()
        ? rawImg.id.trim().slice(0, 80)
        : `img_${idx + 1}`;
    let uniqueId = baseId;
    let suffix = 2;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${baseId}_${suffix++}`;
    }
    seenIds.add(uniqueId);

    const visibility: VisibilityType =
      rawImg.visibility === 'adult_only' || rawImg.visibility === 'general_alt'
        ? rawImg.visibility
        : 'common';
    const label = typeof rawImg.label === 'string' ? rawImg.label.trim().slice(0, 60) : '';
    const width =
      typeof rawImg.width === 'number' && Number.isFinite(rawImg.width) && rawImg.width > 0
        ? Math.round(rawImg.width)
        : undefined;
    const height =
      typeof rawImg.height === 'number' && Number.isFinite(rawImg.height) && rawImg.height > 0
        ? Math.round(rawImg.height)
        : undefined;
    const createdAt =
      typeof rawImg.createdAt === 'string' && rawImg.createdAt.trim()
        ? rawImg.createdAt.trim()
        : undefined;

    const sketchLayers = normalizeSavedSketchLayers(rawImg.sketchLayers);
    const sketchActiveLayerId =
      sketchLayers &&
      typeof rawImg.sketchActiveLayerId === 'string' &&
      sketchLayers.some((l) => l.id === rawImg.sketchActiveLayerId)
        ? rawImg.sketchActiveLayerId
        : undefined;

    const item: ReferenceImage = {
      id: uniqueId,
      dataUrl: rawImg.dataUrl,
      label,
      visibility,
      width,
      height,
      createdAt,
    };
    if (sketchLayers) {
      item.sketchLayers = sketchLayers;
      if (sketchActiveLayerId) {
        item.sketchActiveLayerId = sketchActiveLayerId;
      }
    }

    normalized.push(item);
  }

  return normalized.length > 0 ? normalized : undefined;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function deriveImageLabelFromFilename(filename: string, fallbackIndex: number): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '').trim();
  if (!withoutExt) return `設定画像 ${fallbackIndex}`;
  return withoutExt.slice(0, 24);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('画像の読み込みに失敗しました。'));
    img.src = src;
  });
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, width, height).data;
    // Sample every 16th pixel for fast alpha detection
    for (let i = 3; i < data.length; i += 64) {
      if (data[i] < 250) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface CompressedImageResult {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Validates and compresses a local raster image file (PNG/JPEG/WebP/GIF)
 * into a compact Data URL (WebP preferred, preserving transparency; JPEG/PNG fallback).
 * SVG is intentionally rejected to prevent script injection risks.
 */
export async function compressImageFileToDataUrl(file: File): Promise<CompressedImageResult> {
  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
    throw new Error('SVG画像は安全のため登録できません。PNG / JPEG / WebP / GIF を選択してください。');
  }
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error('対応形式は PNG / JPEG / WebP / GIF のみです。');
  }
  if (file.size > MAX_INPUT_IMAGE_BYTES) {
    throw new Error('ファイルサイズが大きすぎます（15MB以下の画像を選択してください）。');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('画像のサイズを取得できませんでした。');
    }

    const longEdge = Math.max(naturalW, naturalH);
    const scale = longEdge > MAX_IMAGE_LONG_EDGE ? MAX_IMAGE_LONG_EDGE / longEdge : 1;
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('画像処理用の描画コンテキストを取得できませんでした。');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP (supports transparency and offers high compression)
    let dataUrl = canvas.toDataURL('image/webp', 0.84);
    if (!dataUrl.startsWith('data:image/webp')) {
      // Fallback for browsers without WebP encoding
      const hasAlpha = canvasHasTransparency(ctx, targetW, targetH);
      if (hasAlpha) {
        dataUrl = canvas.toDataURL('image/png');
      } else {
        // Composite onto white background before JPEG encoding
        const jpegCanvas = document.createElement('canvas');
        jpegCanvas.width = targetW;
        jpegCanvas.height = targetH;
        const jCtx = jpegCanvas.getContext('2d');
        if (jCtx) {
          jCtx.fillStyle = '#ffffff';
          jCtx.fillRect(0, 0, targetW, targetH);
          jCtx.drawImage(canvas, 0, 0);
          dataUrl = jpegCanvas.toDataURL('image/jpeg', 0.85);
        } else {
          dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        }
      }
    }

    // If still very large (> 350KB) try a slightly tighter WebP/JPEG pass
    if (estimateDataUrlBytes(dataUrl) > 350 * 1024) {
      const tighter = dataUrl.startsWith('data:image/webp')
        ? canvas.toDataURL('image/webp', 0.72)
        : dataUrl.startsWith('data:image/jpeg')
          ? canvas.toDataURL('image/jpeg', 0.72)
          : dataUrl;
      if (tighter.startsWith('data:image/')) {
        dataUrl = tighter;
      }
    }

    if (!isSafeImageDataUrl(dataUrl)) {
      throw new Error('画像の変換結果が不正な形式でした。');
    }

    return {
      dataUrl,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const SCENE_IMAGE_TAG_PATTERN =
  /\[IMG:\s*([a-zA-Z0-9_:-]+)(?:\s*\|\s*([^\]]*))?\s*\]/g;

export interface ParsedSceneImageTag {
  raw: string;
  ref: string;
  caption: string;
  index: number;
}

export function formatSceneImageTag(ref: string, caption?: string): string {
  const cleanRef = ref.trim().replace(/[^a-zA-Z0-9_:-]/g, '');
  const cleanCaption = (caption ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[\[\]]/g, '')
    .trim()
    .slice(0, 60);
  return cleanCaption ? `[IMG: ${cleanRef} | ${cleanCaption}]` : `[IMG: ${cleanRef}]`;
}

export function extractSceneImageTags(text: string): ParsedSceneImageTag[] {
  if (!text || !text.includes('[IMG:')) return [];
  const results: ParsedSceneImageTag[] = [];
  const re = new RegExp(SCENE_IMAGE_TAG_PATTERN.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    results.push({
      raw: m[0],
      ref: m[1].trim(),
      caption: (m[2] ?? '').trim(),
      index: m.index,
    });
  }
  return results;
}

/**
 * Strips [IMG: ...] tags from text (used for plain .txt export, CSP typesetting, and char counts).
 */
export function stripSceneImageTags(text: string): string {
  if (!text || !text.includes('[IMG:')) return text;
  // Remove standalone image tag lines completely (including their line break)
  let cleaned = text.replace(
    /^[ \t]*\[IMG:\s*[a-zA-Z0-9_:-]+(?:\s*\|\s*[^\]]*)?\s*\][ \t]*(?:\r?\n|$)/gm,
    ''
  );
  // Remove any remaining inline tags inside a sentence
  cleaned = cleaned.replace(new RegExp(SCENE_IMAGE_TAG_PATTERN.source, 'g'), '');
  return cleaned;
}

export type ScenePreviewSegment =
  | { type: 'text'; text: string }
  | { type: 'image'; raw: string; ref: string; caption: string };

export function splitTextWithSceneImages(text: string): ScenePreviewSegment[] {
  if (!text) return [];
  if (!text.includes('[IMG:')) {
    return [{ type: 'text', text }];
  }

  const segments: ScenePreviewSegment[] = [];
  const re = new RegExp(SCENE_IMAGE_TAG_PATTERN.source, 'g');
  let lastIdx = 0;
  let m: RegExpExecArray | null;

  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIdx) {
      let chunk = text.slice(lastIdx, m.index);
      // Trim single trailing newline before a standalone block image to prevent double gaps
      if (chunk.endsWith('\n')) {
        chunk = chunk.slice(0, -1);
      }
      if (chunk.length > 0) {
        segments.push({ type: 'text', text: chunk });
      }
    }

    segments.push({
      type: 'image',
      raw: m[0],
      ref: m[1].trim(),
      caption: (m[2] ?? '').trim(),
    });

    lastIdx = m.index + m[0].length;
    // Skip a single newline immediately after a standalone image tag
    if (text[lastIdx] === '\r' && text[lastIdx + 1] === '\n') {
      lastIdx += 2;
    } else if (text[lastIdx] === '\n') {
      lastIdx += 1;
    }
  }

  if (lastIdx < text.length) {
    const rest = text.slice(lastIdx);
    if (rest.length > 0) {
      segments.push({ type: 'text', text: rest });
    }
  }

  return segments;
}

export interface ResolvedSceneImage {
  ref: string;
  caption: string;
  source: 'scene' | 'character' | 'world' | 'illustration';
  sourceName: string;
  image: ReferenceImage;
  visibleInMode: boolean;
}

export function resolveSceneImageRef(
  ref: string,
  caption: string,
  scene: SceneData | null | undefined,
  characters: CharacterData[],
  worldSettings: WorldSettingData[],
  mode: ActiveMode,
  illustrations: IllustrationAssetData[] = []
): ResolvedSceneImage | null {
  const trimmed = ref.trim();
  if (!trimmed) return null;

  // 1. Character reference image: char:<charId>:<imgId>
  if (trimmed.startsWith('char:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 3) {
      const charId = parts[1];
      const imgId = parts.slice(2).join(':');
      const char = characters.find((c) => c.id === charId);
      const img = char?.images?.find((i) => i.id === imgId);
      if (char && img) {
        return {
          ref: trimmed,
          caption: caption || img.label || char.common.name,
          source: 'character',
          sourceName: char.common.name,
          image: img,
          visibleInMode: isReferenceImageVisibleInMode(img.visibility, mode),
        };
      }
    }
    return null;
  }

  // 2. World reference image: world:<worldId>:<imgId>
  if (trimmed.startsWith('world:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 3) {
      const worldId = parts[1];
      const imgId = parts.slice(2).join(':');
      const worldItem = worldSettings.find((w) => w.id === worldId);
      const img = worldItem?.images?.find((i) => i.id === imgId);
      if (worldItem && img) {
        return {
          ref: trimmed,
          caption: caption || img.label || worldItem.name,
          source: 'world',
          sourceName: worldItem.name,
          image: img,
          visibleInMode: isReferenceImageVisibleInMode(img.visibility, mode),
        };
      }
    }
    return null;
  }

  // 3. Managed Illustration image: illust:<illustId>:<imgId>
  if (trimmed.startsWith('illust:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 3) {
      const illustId = parts[1];
      const imgId = parts.slice(2).join(':');
      const illustItem = illustrations.find((it) => it.id === illustId);
      const img = illustItem?.images?.find((i) => i.id === imgId);
      if (illustItem && img) {
        const visibleInMode =
          isReferenceImageVisibleInMode(illustItem.visibility, mode) &&
          isReferenceImageVisibleInMode(img.visibility, mode);
        return {
          ref: trimmed,
          caption: caption || img.label || illustItem.title,
          source: 'illustration',
          sourceName: illustItem.title,
          image: img,
          visibleInMode,
        };
      }
    }
    return null;
  }

  // 4. Scene-local image: <imgId> or scene:<imgId>
  const localId = trimmed.startsWith('scene:') ? trimmed.slice('scene:'.length) : trimmed;
  const localImg = scene?.images?.find((i) => i.id === localId);
  if (localImg) {
    return {
      ref: trimmed,
      caption: caption || localImg.label || 'シーン画像',
      source: 'scene',
      sourceName: scene?.title || 'シーン画像',
      image: localImg,
      visibleInMode: isReferenceImageVisibleInMode(localImg.visibility, mode),
    };
  }

  return null;
}
