import type {
  ActiveMode,
  CharacterData,
  MangaBindingDirection,
  MangaNameBubblePlacement,
  MangaNameGuideId,
  MangaNamePageAsset,
  MangaNameTemplateBubble,
  MangaPage,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import { isSafeImageDataUrl } from './imageUtils';
import { compileMangaSpeechText, buildMangaSpreads } from './mangaEngine';
import {
  buildTemplateBubblesFromPlacements,
  compositeMangaNameLayersToContext,
  normalizeMangaNameLayers,
  normalizeMangaNameTemplateBubbles,
} from './mangaNameLayerEngine';

export const MAX_MANGA_NAME_PAGES = 64;
export const MANGA_NAME_CANVAS_WIDTH = 708;
export const MANGA_NAME_CANVAS_HEIGHT = 1000;

export interface GuidePanelRect {
  x: number; // 0..1 normalized within full canvas
  y: number;
  w: number;
  h: number;
}

export interface MangaNameGuideTemplate {
  id: MangaNameGuideId;
  label: string;
  shortLabel: string;
  description: string;
  panels: GuidePanelRect[];
}

// Standard B5 manga live area (内枠): x: 0.09..0.91, y: 0.08..0.92
export const MANGA_LIVE_AREA = {
  x: 0.09,
  y: 0.08,
  w: 0.82,
  h: 0.84,
};

export const MANGA_NAME_GUIDE_TEMPLATES: MangaNameGuideTemplate[] = [
  {
    id: 'none',
    label: '無地（内枠ガイドのみ）',
    shortLabel: '無地',
    description: '断ち切り・内枠目安だけを表示',
    panels: [],
  },
  {
    id: 'grid_4',
    label: '基本4コマ（王道ストーリー）',
    shortLabel: '4コマ',
    description: '3段構成＋中段2分割の基本レイアウト',
    panels: [
      { x: 0.09, y: 0.08, w: 0.82, h: 0.25 },
      { x: 0.515, y: 0.355, w: 0.395, h: 0.27 },
      { x: 0.09, y: 0.355, w: 0.395, h: 0.27 },
      { x: 0.09, y: 0.65, w: 0.82, h: 0.27 },
    ],
  },
  {
    id: 'grid_5',
    label: '標準5コマ（会話テンポ重視）',
    shortLabel: '5コマ',
    description: '上段1＋中段2＋下段2の標準的な5コマ割り',
    panels: [
      { x: 0.09, y: 0.08, w: 0.82, h: 0.24 },
      { x: 0.515, y: 0.345, w: 0.395, h: 0.27 },
      { x: 0.09, y: 0.345, w: 0.395, h: 0.27 },
      { x: 0.45, y: 0.64, w: 0.46, h: 0.28 },
      { x: 0.09, y: 0.64, w: 0.33, h: 0.28 },
    ],
  },
  {
    id: 'grid_6',
    label: '情報多め6コマ（3段×2列）',
    shortLabel: '6コマ',
    description: 'テンポよく掛け合いを刻む3段2列',
    panels: [
      { x: 0.515, y: 0.08, w: 0.395, h: 0.26 },
      { x: 0.09, y: 0.08, w: 0.395, h: 0.26 },
      { x: 0.515, y: 0.365, w: 0.395, h: 0.26 },
      { x: 0.09, y: 0.365, w: 0.395, h: 0.26 },
      { x: 0.515, y: 0.65, w: 0.395, h: 0.27 },
      { x: 0.09, y: 0.65, w: 0.395, h: 0.27 },
    ],
  },
  {
    id: 'wide_hero',
    label: '大ゴマ見せ場（上大ゴマ＋下2段）',
    shortLabel: '大ゴマ',
    description: 'めくりや決めシーン向けの上半分ブチ抜き寄り',
    panels: [
      { x: 0.09, y: 0.08, w: 0.82, h: 0.46 },
      { x: 0.515, y: 0.57, w: 0.395, h: 0.35 },
      { x: 0.09, y: 0.57, w: 0.395, h: 0.35 },
    ],
  },
  {
    id: 'four_koma',
    label: '4コマ縦割り（均等4段）',
    shortLabel: '4コマ縦',
    description: '起承転結の4コマ漫画レイアウト',
    panels: [
      { x: 0.14, y: 0.08, w: 0.72, h: 0.19 },
      { x: 0.14, y: 0.295, w: 0.72, h: 0.19 },
      { x: 0.14, y: 0.51, w: 0.72, h: 0.19 },
      { x: 0.14, y: 0.725, w: 0.72, h: 0.195 },
    ],
  },
  {
    id: 'spread_hero',
    label: '1ページ全面・見開きブチ抜き意識',
    shortLabel: '全面',
    description: '見開き大ゴマや扉絵用の全面＋右下余白',
    panels: [{ x: 0.04, y: 0.04, w: 0.92, h: 0.92 }],
  },
];

const VALID_GUIDE_IDS = new Set<MangaNameGuideId>(
  MANGA_NAME_GUIDE_TEMPLATES.map((t) => t.id)
);

export function normalizeMangaNameGuideId(raw: unknown): MangaNameGuideId {
  if (typeof raw === 'string' && VALID_GUIDE_IDS.has(raw as MangaNameGuideId)) {
    return raw as MangaNameGuideId;
  }
  return 'grid_5';
}

export function normalizeMangaNameBubbles(raw: unknown): MangaNameBubblePlacement[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: MangaNameBubblePlacement[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<MangaNameBubblePlacement>;
    const panelIndex =
      typeof obj.panelIndex === 'number' && Number.isFinite(obj.panelIndex) && obj.panelIndex >= 0
        ? Math.floor(obj.panelIndex)
        : -1;
    const speechIndex =
      typeof obj.speechIndex === 'number' && Number.isFinite(obj.speechIndex) && obj.speechIndex >= 0
        ? Math.floor(obj.speechIndex)
        : -1;
    if (panelIndex < 0 || speechIndex < 0) continue;
    const x =
      typeof obj.x === 'number' && Number.isFinite(obj.x)
        ? Math.max(0.04, Math.min(0.96, obj.x))
        : 0.5;
    const y =
      typeof obj.y === 'number' && Number.isFinite(obj.y)
        ? Math.max(0.04, Math.min(0.96, obj.y))
        : 0.5;
    const fontSize =
      typeof obj.fontSize === 'number' && Number.isFinite(obj.fontSize)
        ? Math.max(12, Math.min(36, Math.round(obj.fontSize)))
        : undefined;
    result.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `${panelIndex}_${speechIndex}`,
      panelIndex,
      speechIndex,
      x,
      y,
      ...(fontSize ? { fontSize } : {}),
    });
  }
  return result.length > 0 ? result : undefined;
}

export function normalizeMangaNamePages(raw: unknown): MangaNamePageAsset[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const byIndex = new Map<number, MangaNamePageAsset>();
  for (const item of raw) {
    if (byIndex.size >= MAX_MANGA_NAME_PAGES) break;
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<MangaNamePageAsset>;
    const pageIndex =
      typeof obj.pageIndex === 'number' && Number.isFinite(obj.pageIndex) && obj.pageIndex >= 0
        ? Math.floor(obj.pageIndex)
        : -1;
    if (pageIndex < 0 || pageIndex >= MAX_MANGA_NAME_PAGES) continue;
    const dataUrl = typeof obj.dataUrl === 'string' && isSafeImageDataUrl(obj.dataUrl) ? obj.dataUrl : '';
    const bubbles = normalizeMangaNameBubbles(obj.bubbles);
    const layers = normalizeMangaNameLayers(obj.layers);
    const validLayerIds = layers ? new Set(layers.map((l) => l.id)) : undefined;
    const defaultBubbleLayerId =
      layers?.find((l) => l.kind === 'bubble')?.id ?? layers?.[layers.length - 1]?.id ?? 'layer_bubble';
    const templateBubbles = normalizeMangaNameTemplateBubbles(
      obj.templateBubbles,
      validLayerIds,
      defaultBubbleLayerId
    );
    const linkedIllustrationId =
      typeof obj.linkedIllustrationId === 'string' && obj.linkedIllustrationId.trim()
        ? obj.linkedIllustrationId.trim()
        : undefined;
    if (!dataUrl && !bubbles && !layers && !templateBubbles && !linkedIllustrationId) continue;

    byIndex.set(pageIndex, {
      pageIndex,
      dataUrl,
      width: typeof obj.width === 'number' && obj.width > 0 ? Math.round(obj.width) : undefined,
      height: typeof obj.height === 'number' && obj.height > 0 ? Math.round(obj.height) : undefined,
      guideTemplate: obj.guideTemplate ? normalizeMangaNameGuideId(obj.guideTemplate) : undefined,
      ...(bubbles ? { bubbles } : {}),
      ...(layers ? { layers } : {}),
      ...(templateBubbles ? { templateBubbles } : {}),
      ...(linkedIllustrationId ? { linkedIllustrationId } : {}),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    });
  }
  const sorted = Array.from(byIndex.values()).sort((a, b) => a.pageIndex - b.pageIndex);
  return sorted.length > 0 ? sorted : undefined;
}

// Page index helpers so mangaNamePages stays 100% synced with page add/delete/reorder
export function getMangaNameForPage(
  scene: Pick<SceneData, 'mangaNamePages'>,
  pageIndex: number
): MangaNamePageAsset | undefined {
  return (scene.mangaNamePages ?? []).find((p) => p.pageIndex === pageIndex);
}

export function upsertMangaNameForPage(
  list: MangaNamePageAsset[] | undefined,
  asset: MangaNamePageAsset
): MangaNamePageAsset[] {
  const prev = list ?? [];
  const filtered = prev.filter((p) => p.pageIndex !== asset.pageIndex);
  return [...filtered, { ...asset, updatedAt: new Date().toISOString() }].sort(
    (a, b) => a.pageIndex - b.pageIndex
  );
}

export function removeMangaNameForPage(
  list: MangaNamePageAsset[] | undefined,
  pageIndex: number
): MangaNamePageAsset[] | undefined {
  const next = (list ?? []).filter((p) => p.pageIndex !== pageIndex);
  return next.length > 0 ? next : undefined;
}

export function shiftMangaNamePagesOnInsert(
  list: MangaNamePageAsset[] | undefined,
  insertIndex: number
): MangaNamePageAsset[] | undefined {
  if (!list || list.length === 0) return undefined;
  return list
    .map((p) => (p.pageIndex >= insertIndex ? { ...p, pageIndex: p.pageIndex + 1 } : p))
    .sort((a, b) => a.pageIndex - b.pageIndex);
}

export function shiftMangaNamePagesOnDelete(
  list: MangaNamePageAsset[] | undefined,
  deleteIndex: number
): MangaNamePageAsset[] | undefined {
  if (!list || list.length === 0) return undefined;
  const next = list
    .filter((p) => p.pageIndex !== deleteIndex)
    .map((p) => (p.pageIndex > deleteIndex ? { ...p, pageIndex: p.pageIndex - 1 } : p))
    .sort((a, b) => a.pageIndex - b.pageIndex);
  return next.length > 0 ? next : undefined;
}

export function reorderMangaNamePages(
  list: MangaNamePageAsset[] | undefined,
  fromIndex: number,
  toIndex: number
): MangaNamePageAsset[] | undefined {
  if (!list || list.length === 0 || fromIndex === toIndex) return list;
  const next = list
    .map((p) => {
      if (p.pageIndex === fromIndex) {
        return { ...p, pageIndex: toIndex };
      }
      if (fromIndex < toIndex && p.pageIndex > fromIndex && p.pageIndex <= toIndex) {
        return { ...p, pageIndex: p.pageIndex - 1 };
      }
      if (fromIndex > toIndex && p.pageIndex >= toIndex && p.pageIndex < fromIndex) {
        return { ...p, pageIndex: p.pageIndex + 1 };
      }
      return p;
    })
    .sort((a, b) => a.pageIndex - b.pageIndex);
  return next.length > 0 ? next : undefined;
}

/**
 * Draws B5 trim/live-area guidelines and panel template guides onto a canvas context.
 */
export function drawMangaNameGuideOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  guideId: MangaNameGuideId,
  binding: MangaBindingDirection = 'rtl'
): void {
  ctx.save();

  // Outer trim margin guide (断ち切り目安)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
  ctx.lineWidth = 1;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(
    Math.round(width * 0.04) + 0.5,
    Math.round(height * 0.04) + 0.5,
    Math.round(width * 0.92),
    Math.round(height * 0.92)
  );

  // Inner live area guide (内枠 / 基本枠)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(
    Math.round(width * MANGA_LIVE_AREA.x) + 0.5,
    Math.round(height * MANGA_LIVE_AREA.y) + 0.5,
    Math.round(width * MANGA_LIVE_AREA.w),
    Math.round(height * MANGA_LIVE_AREA.h)
  );

  // Center crosshairs (トンボ中心目安)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 6);
  ctx.lineTo(width / 2, 20);
  ctx.moveTo(width / 2, height - 20);
  ctx.lineTo(width / 2, height - 6);
  ctx.moveTo(6, height / 2);
  ctx.lineTo(20, height / 2);
  ctx.moveTo(width - 20, height / 2);
  ctx.lineTo(width - 6, height / 2);
  ctx.stroke();

  // Panel template guide rectangles
  const template = MANGA_NAME_GUIDE_TEMPLATES.find((t) => t.id === guideId);
  if (template && template.panels.length > 0) {
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 4]);
    template.panels.forEach((rect, idx) => {
      const rx = binding === 'ltr' ? 1 - rect.x - rect.w : rect.x;
      const px = Math.round(rx * width) + 0.5;
      const py = Math.round(rect.y * height) + 0.5;
      const pw = Math.round(rect.w * width);
      const ph = Math.round(rect.h * height);
      ctx.strokeRect(px, py, pw, ph);

      // Subtle panel number corner marker
      ctx.save();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(59, 130, 246, 0.55)';
      ctx.font = '600 13px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = binding === 'rtl' ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(idx + 1), binding === 'rtl' ? px + pw - 6 : px + 6, py + 5);
      ctx.restore();
    });
  }

  ctx.restore();
}

/**
 * Option 3: Computes natural Japanese manga speech bubble coordinates for every speech on a page,
 * preserving existing manual placements where present.
 */
export function buildAutoBubblePlacements(
  page: MangaPage,
  binding: MangaBindingDirection,
  guideId: MangaNameGuideId = 'grid_5',
  existingBubbles?: MangaNameBubblePlacement[]
): MangaNameBubblePlacement[] {
  const existingMap = new Map<string, MangaNameBubblePlacement>();
  for (const b of existingBubbles ?? []) {
    existingMap.set(`${b.panelIndex}_${b.speechIndex}`, b);
  }

  const template = MANGA_NAME_GUIDE_TEMPLATES.find((t) => t.id === guideId);
  const templatePanels = template?.panels ?? [];
  const totalPanels = Math.max(1, page.panels.length);

  const placements: MangaNameBubblePlacement[] = [];

  page.panels.forEach((panel, pIdx) => {
    // Determine target rectangle for this panel
    let rect: GuidePanelRect;
    if (templatePanels[pIdx]) {
      const raw = templatePanels[pIdx];
      rect = {
        ...raw,
        x: binding === 'ltr' ? 1 - raw.x - raw.w : raw.x,
      };
    } else {
      const rows = Math.max(1, Math.min(4, Math.ceil(totalPanels / 2)));
      const row = Math.min(rows - 1, Math.floor((pIdx / totalPanels) * rows));
      const rowH = MANGA_LIVE_AREA.h / rows;
      rect = {
        x: MANGA_LIVE_AREA.x,
        y: MANGA_LIVE_AREA.y + row * rowH,
        w: MANGA_LIVE_AREA.w,
        h: rowH,
      };
    }

    const nonEmptySpeeches = panel.speeches
      .map((sp, sIdx) => ({ sp, sIdx }))
      .filter(({ sp }) => sp.text.trim().length > 0);

    nonEmptySpeeches.forEach(({ sIdx }, localIdx) => {
      const key = `${pIdx}_${sIdx}`;
      const existing = existingMap.get(key);
      if (existing) {
        placements.push(existing);
        return;
      }

      const count = nonEmptySpeeches.length;
      const frac = count === 1 ? 0.22 : 0.16 + (localIdx / Math.max(1, count - 1)) * 0.68;
      // Japanese manga reads right-to-left inside each panel when RTL
      const relX = binding === 'rtl' ? 1 - frac : frac;
      const x = Math.max(0.11, Math.min(0.89, rect.x + rect.w * relX));
      const y = Math.max(0.12, Math.min(0.88, rect.y + rect.h * (0.34 + (localIdx % 2) * 0.2)));

      placements.push({
        id: key,
        panelIndex: pIdx,
        speechIndex: sIdx,
        x,
        y,
        fontSize: 16,
      });
    });
  });

  return placements;
}

/**
 * Draws vertical Japanese speech bubbles onto a canvas context (for Option 3 / Option 5 compositing).
 */
export function renderMangaBubblesOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  page: MangaPage,
  bubbles: MangaNameBubblePlacement[],
  characters: CharacterData[],
  worldSettings: WorldSettingData[],
  activeMode: ActiveMode
): void {
  const scale = width / MANGA_NAME_CANVAS_WIDTH;
  ctx.save();

  for (const bubble of bubbles) {
    const panel = page.panels[bubble.panelIndex];
    const speech = panel?.speeches[bubble.speechIndex];
    if (!speech || !speech.text.trim()) continue;

    const compiled = compileMangaSpeechText(
      speech.text,
      characters,
      worldSettings,
      activeMode
    ).trim();
    if (!compiled) continue;

    const fontSize = Math.round((bubble.fontSize ?? 16) * scale);
    const charStep = fontSize * 1.08;
    const colStep = fontSize * 1.32;
    const maxCharsPerCol = 10;

    // Split text into vertical columns (respecting explicit newlines)
    const rawLines = compiled.split(/\r?\n/);
    const cols: string[] = [];
    for (const line of rawLines) {
      const chars = Array.from(line);
      if (chars.length === 0) continue;
      for (let i = 0; i < chars.length; i += maxCharsPerCol) {
        cols.push(chars.slice(i, i + maxCharsPerCol).join(''));
      }
    }
    if (cols.length === 0) continue;

    const maxColLen = Math.max(...cols.map((c) => Array.from(c).length));
    const padX = Math.round(14 * scale);
    const padY = Math.round(16 * scale);
    const boxW = Math.max(Math.round(38 * scale), cols.length * colStep + padX * 2);
    const boxH = Math.max(Math.round(52 * scale), maxColLen * charStep + padY * 2);

    const cx = bubble.x * width;
    const cy = bubble.y * height;

    // Draw bubble shape based on speech.type
    ctx.save();
    if (speech.type !== 'whisper') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = speech.type === 'shout' ? '#0f172a' : '#334155';
      ctx.lineWidth = speech.type === 'shout' ? 2.4 * scale : 1.4 * scale;
      if (speech.type === 'monologue') {
        ctx.setLineDash([4 * scale, 3 * scale]);
      } else {
        ctx.setLineDash([]);
      }

      if (speech.type === 'narration') {
        ctx.fillRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
        ctx.strokeRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH);
      } else {
        ctx.beginPath();
        ctx.ellipse(cx, cy, boxW / 2, boxH / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Draw vertical Japanese glyphs (right-to-left columns)
    ctx.setLineDash([]);
    ctx.fillStyle = '#0f172a';
    ctx.font = `${speech.type === 'shout' ? '700' : '500'} ${fontSize}px "Noto Sans JP", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const startX = cx + ((cols.length - 1) * colStep) / 2;
    cols.forEach((colStr, colIdx) => {
      const colX = startX - colIdx * colStep;
      const chars = Array.from(colStr);
      const startY = cy - ((chars.length - 1) * charStep) / 2;
      chars.forEach((ch, rowIdx) => {
        const y = startY + rowIdx * charStep;
        // Rotate horizontal dashes/brackets for vertical reading feel
        if (/[ー〜―…（）「」『』]/.test(ch)) {
          ctx.save();
          ctx.translate(colX, y);
          ctx.rotate(Math.PI / 2);
          ctx.fillText(ch, 0, 0);
          ctx.restore();
        } else {
          ctx.fillText(ch, colX, y);
        }
      });
    });

    ctx.restore();
  }

  ctx.restore();
}

function loadImageAsync(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('画像の読み込みに失敗しました'));
    img.src = src;
  });
}

export interface ComposeMangaNamePageOptions {
  page: MangaPage;
  pageNumber: number;
  nameAsset?: MangaNamePageAsset;
  binding: MangaBindingDirection;
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  activeMode: ActiveMode;
  includeGuide?: boolean;
  includeBubbles?: boolean;
  excludeDraft?: boolean;
  includePageNumber?: boolean;
  width?: number;
  height?: number;
}

/**
 * Option 5 + Option 4: Composites a single manga name page (white paper + multi-layer stack or legacy image + optional guide/bubbles/page number)
 * into a crisp PNG or WebP data URL, optionally excluding draft layers.
 */
export async function composeMangaNamePageDataUrl(
  options: ComposeMangaNamePageOptions,
  format: 'image/png' | 'image/webp' = 'image/png'
): Promise<string> {
  const width = options.width ?? MANGA_NAME_CANVAS_WIDTH;
  const height = options.height ?? MANGA_NAME_CANVAS_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('描画コンテキストを初期化できませんでした');

  // Crisp paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (options.includeGuide) {
    drawMangaNameGuideOverlay(
      ctx,
      width,
      height,
      options.nameAsset?.guideTemplate ?? 'grid_5',
      options.binding
    );
  }

  const assetLayers = options.nameAsset?.layers;
  if (assetLayers && assetLayers.length > 0) {
    // Load visible raster layers (skipping draft when excludeDraft is true)
    const layerSources = new Map<string, CanvasImageSource>();
    await Promise.all(
      assetLayers.map(async (layer) => {
        if (!layer.visible) return;
        if (options.excludeDraft && layer.kind === 'draft') return;
        if (!layer.dataUrl) return;
        try {
          const img = await loadImageAsync(layer.dataUrl);
          layerSources.set(layer.id, img);
        } catch {
          // Skip undecodable layer safely
        }
      })
    );

    const layerCanvas = document.createElement('canvas');
    layerCanvas.width = width;
    layerCanvas.height = height;
    const layerCtx = layerCanvas.getContext('2d');
    if (layerCtx) {
      compositeMangaNameLayersToContext({
        ctx: layerCtx,
        width,
        height,
        layers: assetLayers,
        layerSources,
        templateBubbles: options.nameAsset?.templateBubbles ?? [],
        excludeDraft: Boolean(options.excludeDraft),
        fillWhiteBackground: false,
      });
      ctx.drawImage(layerCanvas, 0, 0, width, height);
    }
  } else if (options.nameAsset?.dataUrl) {
    try {
      const img = await loadImageAsync(options.nameAsset.dataUrl);
      const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    } catch {
      // Continue with blank paper if image cannot decode
    }
  }

  if (options.includeBubbles) {
    const bubbles = buildAutoBubblePlacements(
      options.page,
      options.binding,
      options.nameAsset?.guideTemplate ?? 'grid_5',
      options.nameAsset?.bubbles
    );
    renderMangaBubblesOnCanvas(
      ctx,
      width,
      height,
      options.page,
      bubbles,
      options.characters,
      options.worldSettings,
      options.activeMode
    );
  }

  if (options.includePageNumber) {
    ctx.save();
    ctx.fillStyle = '#64748b';
    ctx.font = `600 ${Math.round(14 * (width / MANGA_NAME_CANVAS_WIDTH))}px ui-monospace, SFMono-Regular, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`- ${options.pageNumber} -`, width / 2, height - Math.round(12 * (height / MANGA_NAME_CANVAS_HEIGHT)));
    ctx.restore();
  }

  return format === 'image/webp' ? canvas.toDataURL('image/webp', 0.86) : canvas.toDataURL('image/png');
}

function triggerDataUrlDownload(dataUrl: string, filename: string): void {
  const safeName = filename.replace(/[\\/:*?"<>|]/g, '_');
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx > 0) {
      const header = dataUrl.slice(0, commaIdx);
      const body = dataUrl.slice(commaIdx + 1);
      const mimeMatch = /^data:([^;]+)/i.exec(header);
      const mime = mimeMatch?.[1] || 'image/png';
      const bin = atob(body);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = safeName;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      return;
    }
  } catch {
    // Fallback to direct data URL link if Blob conversion fails
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = safeName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadMangaNamePagePng(
  sceneTitle: string,
  options: ComposeMangaNamePageOptions
): Promise<void> {
  const dataUrl = await composeMangaNamePageDataUrl(options, 'image/png');
  const safeTitle = (sceneTitle || 'manga').replace(/\s+/g, '_').slice(0, 40);
  const pStr = String(options.pageNumber).padStart(2, '0');
  triggerDataUrlDownload(dataUrl, `${safeTitle}_name_P${pStr}.png`);
}

/**
 * Option 5: Exports a multi-page spread contact sheet PNG of all pages in reading order.
 */
export async function downloadMangaNameContactSheetPng(params: {
  scene: SceneData;
  pages: MangaPage[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  activeMode: ActiveMode;
  includeBubbles: boolean;
  includeGuide: boolean;
  excludeDraft?: boolean;
}): Promise<void> {
  const {
    scene,
    pages,
    characters,
    worldSettings,
    activeMode,
    includeBubbles,
    includeGuide,
    excludeDraft = false,
  } = params;
  const binding: MangaBindingDirection = scene.mangaBinding ?? 'rtl';
  const startPage = Math.max(1, scene.mangaStartPage ?? 1);
  const spreads = buildMangaSpreads(pages, startPage, binding);

  const pageW = 354;
  const pageH = 500;
  const spreadGap = 6;
  const marginX = 36;
  const marginY = 44;
  const headerH = 56;
  const rowGap = 32;

  const spreadW = pageW * 2 + spreadGap;
  const colsPerRow = spreads.length >= 4 ? 2 : 1;
  const colGap = 40;
  const rows = Math.max(1, Math.ceil(spreads.length / colsPerRow));

  const totalW = marginX * 2 + colsPerRow * spreadW + (colsPerRow - 1) * colGap;
  const totalH = marginY * 2 + headerH + rows * pageH + (rows - 1) * rowGap;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('一覧シートの生成に失敗しました');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, totalW, totalH);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px "Noto Sans JP", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(`${scene.title || 'マンガ脚本'} — ネーム一覧（全${pages.length}P）`, marginX, marginY);
  ctx.fillStyle = '#64748b';
  ctx.font = '500 13px "Noto Sans JP", sans-serif';
  ctx.fillText(
    `${binding === 'rtl' ? '右綴じ（日本標準）' : '左綴じ'} · ${activeMode === 'adult' ? 'R18モード' : '一般モード'}${excludeDraft ? ' · 下書き除外' : ''}`,
    marginX,
    marginY + 30
  );

  for (let sIdx = 0; sIdx < spreads.length; sIdx++) {
    const spread = spreads[sIdx];
    const row = Math.floor(sIdx / colsPerRow);
    const col = sIdx % colsPerRow;
    const baseX = marginX + col * (spreadW + colGap);
    const baseY = marginY + headerH + row * (pageH + rowGap);

    const slots = [
      { slot: spread.left, x: baseX },
      { slot: spread.right, x: baseX + pageW + spreadGap },
    ];

    for (const { slot, x } of slots) {
      if (!slot) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(x, baseY, pageW, pageH);
        continue;
      }
      const pIdx = slot.pageIndex;
      const page = pages[pIdx];
      const nameAsset = getMangaNameForPage(scene, pIdx);
      const composed = await composeMangaNamePageDataUrl(
        {
          page,
          pageNumber: slot.info.pageNumber,
          nameAsset,
          binding,
          characters,
          worldSettings,
          activeMode,
          includeGuide,
          includeBubbles,
          excludeDraft,
          includePageNumber: true,
          width: pageW,
          height: pageH,
        },
        'image/png'
      );
      const img = await loadImageAsync(composed);
      ctx.drawImage(img, x, baseY, pageW, pageH);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, baseY + 0.5, pageW - 1, pageH - 1);
    }
  }

  const safeTitle = (scene.title || 'manga').replace(/\s+/g, '_').slice(0, 40);
  triggerDataUrlDownload(canvas.toDataURL('image/png'), `${safeTitle}_name_sheet.png`);
}

/**
 * Option 5: Converts a page's script speeches into editable template bubbles on the active bubble layer.
 */
export function convertScriptSpeechesToTemplateBubbles(params: {
  page: MangaPage;
  binding: MangaBindingDirection;
  guideId: MangaNameGuideId;
  targetLayerId: string;
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  activeMode: ActiveMode;
  existingPlacements?: MangaNameBubblePlacement[];
  existingTemplateBubbles?: readonly MangaNameTemplateBubble[];
}): {
  bubbles: MangaNameTemplateBubble[];
  addedCount: number;
  skippedCount: number;
} {
  const placements = buildAutoBubblePlacements(
    params.page,
    params.binding,
    params.guideId,
    params.existingPlacements
  );
  return buildTemplateBubblesFromPlacements({
    page: params.page,
    placements,
    targetLayerId: params.targetLayerId,
    compileText: (raw) =>
      compileMangaSpeechText(raw, params.characters, params.worldSettings, params.activeMode),
    existingTemplateBubbles: params.existingTemplateBubbles,
  });
}

/**
 * Helper to summarize a manga page's script content for IllustrationAssetData.summary (保存案A).
 */
export function buildMangaPageSummaryForIllustration(
  page: MangaPage,
  pageNumber: number
): string {
  const lines: string[] = [`P${pageNumber} ネーム・脚本要約`];
  if (page.note.trim()) {
    lines.push(`狙い: ${page.note.trim()}`);
  }
  page.panels.forEach((pn, idx) => {
    const parts: string[] = [];
    if (pn.visual.trim()) parts.push(pn.visual.trim());
    const speeches = pn.speeches
      .filter((sp) => sp.text.trim())
      .map((sp) => `${sp.speaker ? `${sp.speaker}「` : '「'}${sp.text.trim()}」`);
    if (speeches.length > 0) parts.push(speeches.join(' / '));
    if (parts.length > 0) {
      lines.push(`[コマ${idx + 1}] ${parts.join(' — ')}`);
    }
  });
  return lines.join('\n').slice(0, 1200);
}

// =========================================================================
// Zoom & Viewport Fit Math (方式案① + Options 1 & 5)
// =========================================================================

export type MangaNameZoomMode = 'fit' | 'fit-width' | 'custom';
export type MangaSpreadZoomMode = 'fit' | 'custom';

export const MANGA_NAME_ZOOM_MIN = 0.25;
export const MANGA_NAME_ZOOM_MAX = 3.0;
export const MANGA_SPREAD_ZOOM_MAX = 2.0;

export const MANGA_NAME_ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0] as const;
export const MANGA_SPREAD_ZOOM_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0] as const;

export function clampMangaNameZoom(
  scale: number,
  maxScale = MANGA_NAME_ZOOM_MAX
): number {
  if (!Number.isFinite(scale) || scale <= 0) return 1.0;
  return Math.max(MANGA_NAME_ZOOM_MIN, Math.min(maxScale, scale));
}

/**
 * Computes the scale so the entire B5 page (708x1000) fits cleanly inside the stage viewport.
 */
export function computeMangaNameFitScale(
  viewportWidth: number,
  viewportHeight: number,
  paddingX = 40,
  paddingY = 52
): number {
  if (viewportWidth <= 0 || viewportHeight <= 0) return 0.65;
  const availW = Math.max(120, viewportWidth - paddingX);
  const availH = Math.max(160, viewportHeight - paddingY);
  const raw = Math.min(availW / MANGA_NAME_CANVAS_WIDTH, availH / MANGA_NAME_CANVAS_HEIGHT);
  return clampMangaNameZoom(raw);
}

/**
 * Computes the scale so the B5 page width fills the stage viewport width cleanly.
 */
export function computeMangaNameFitWidthScale(
  viewportWidth: number,
  paddingX = 44
): number {
  if (viewportWidth <= 0) return 0.85;
  const availW = Math.max(160, viewportWidth - paddingX);
  return clampMangaNameZoom(availW / MANGA_NAME_CANVAS_WIDTH);
}

/**
 * Computes the scale so a 2-page spread fits cleanly inside the spread reader viewport.
 */
export function computeMangaSpreadFitScale(
  viewportWidth: number,
  viewportHeight: number,
  gapPx = 8,
  paddingX = 48,
  paddingY = 76
): number {
  if (viewportWidth <= 0 || viewportHeight <= 0) return 0.55;
  const availW = Math.max(240, viewportWidth - paddingX - gapPx);
  const availH = Math.max(180, viewportHeight - paddingY);
  const raw = Math.min(
    availW / (MANGA_NAME_CANVAS_WIDTH * 2),
    availH / MANGA_NAME_CANVAS_HEIGHT
  );
  return clampMangaNameZoom(raw, MANGA_SPREAD_ZOOM_MAX);
}

/**
 * Steps smoothly to the next preset above (+1) or below (-1) the current effective scale.
 */
export function stepMangaNameZoom(
  currentEffectiveScale: number,
  direction: 1 | -1,
  presets: readonly number[] = MANGA_NAME_ZOOM_PRESETS
): number {
  const eps = 0.025;
  if (direction === 1) {
    const next = presets.find((p) => p > currentEffectiveScale + eps);
    return next ?? presets[presets.length - 1];
  }
  for (let i = presets.length - 1; i >= 0; i -= 1) {
    if (presets[i] < currentEffectiveScale - eps) {
      return presets[i];
    }
  }
  return presets[0];
}

/**
 * Option 5: Proportional vertical speech bubble font & padding scaling matching 708x1000 PNG export.
 */
export function computeScaledBubbleStyle(
  baseFontSize: number | undefined,
  effectiveScale: number
): { fontPx: number; padX: number; padY: number } {
  const safeScale = Math.max(0.2, effectiveScale);
  const base = baseFontSize ?? 16;
  return {
    fontPx: Math.max(7, Math.round(base * safeScale)),
    padX: Math.max(4, Math.round(9 * safeScale)),
    padY: Math.max(4, Math.round(11 * safeScale)),
  };
}

