import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAssetData,
  IllustrationAssetStatus,
  IllustrationPurpose,
  ReferenceImage,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import { buildIllustrationBriefText, ILLUSTRATION_PURPOSE_META } from './ideaUtils';
import {
  ILLUSTRATION_ASSET_STATUS_META,
  buildIllustrationOrderSheetText,
  getVisibleIllustrationImages,
  getVisibilityLabel,
  isIllustrationVisibleInMode,
} from './illustrationUtils';
import { filterReferenceImagesForMode, isSafeImageDataUrl } from './imageUtils';
import { canUseFileSystemAccess, type FSDirectoryHandle } from './storageManager';

export type ImageExportFormat = 'original' | 'png' | 'jpeg';
export type ImageExportLayout = 'hierarchical' | 'flat';
export type ImageExportVisibilityScope = 'mode_default' | 'general_only' | 'adult_only';
export type ImageExportSourceSection = 'idea' | 'illustration';

export interface ExportableImageEntry {
  key: string;
  section: ImageExportSourceSection;
  parentId: string;
  parentTitle: string;
  folder?: string;
  status?: IllustrationAssetStatus;
  purpose?: IllustrationPurpose;
  characterIds?: string[];
  isMain?: boolean;
  imageIndex: number;
  image: ReferenceImage;
}

export interface CollectExportableImagesParams {
  ideas: IdeaNoteData[];
  illustrations: IllustrationAssetData[];
  activeMode: ActiveMode;
  visibilityScope: ImageExportVisibilityScope;
  includeIdeas: boolean;
  includeIllustrations: boolean;
  ideaIdFilter?: string;
  illustrationIdFilter?: string;
  folderFilter?: string; // '__all__' | '__root__' | folderName
  statusFilter?: 'all' | IllustrationAssetStatus;
  purposeFilter?: 'all' | IllustrationPurpose;
  characterFilter?: string; // '__all__' | charId
  mainOnly?: boolean;
}

export interface ImageExportOptions {
  format: ImageExportFormat;
  jpegQuality?: number;
  layout: ImageExportLayout;
  appendR18Suffix: boolean;
  includeDocs: boolean;
  includeContactSheet: boolean;
}

export interface ZipFileEntry {
  path: string;
  data: Uint8Array;
}

export interface ImageExportResult {
  exportedImageCount: number;
  exportedDocCount: number;
  includedContactSheet: boolean;
  mode: 'single' | 'zip' | 'directory';
  targetLabel: string;
  cancelled?: boolean;
}

/**
 * Sanitizes a single path segment (folder or filename stem) so it is safe across
 * ZIP archives, Windows Explorer, macOS Finder, and File System Access API.
 */
export function sanitizeExportPathSegment(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? '')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function getExtensionFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
  const raw = match?.[1]?.toLowerCase() ?? 'webp';
  if (raw === 'jpeg') return 'jpg';
  if (raw === 'svg+xml') return 'svg';
  return raw;
}

export function getTargetExtension(dataUrl: string, format: ImageExportFormat): string {
  if (format === 'png') return 'png';
  if (format === 'jpeg') return 'jpg';
  return getExtensionFromDataUrl(dataUrl);
}

/**
 * Option 1 & Option 5: Collects exportable images from ideas/ and illustrations/
 * while enforcing strict General-mode safety (never exposing adult_only images in general mode).
 */
export function collectExportableImages(
  params: CollectExportableImagesParams
): ExportableImageEntry[] {
  const {
    ideas,
    illustrations,
    activeMode,
    visibilityScope,
    includeIdeas,
    includeIllustrations,
    ideaIdFilter,
    illustrationIdFilter,
    folderFilter,
    statusFilter,
    purposeFilter,
    characterFilter,
    mainOnly,
  } = params;

  // Hard safety invariant: general mode NEVER exports adult_only content
  const effectiveScope: ImageExportVisibilityScope =
    activeMode === 'general' ? 'general_only' : visibilityScope;

  const matchesVisibility = (img: ReferenceImage, parentVisibility?: string): boolean => {
    if (activeMode === 'general') {
      if (parentVisibility === 'adult_only' || img.visibility === 'adult_only') return false;
      return true;
    }
    if (effectiveScope === 'general_only') {
      if (parentVisibility === 'adult_only' || img.visibility === 'adult_only') return false;
      return true;
    }
    if (effectiveScope === 'adult_only') {
      return parentVisibility === 'adult_only' || img.visibility === 'adult_only';
    }
    return true;
  };

  const results: ExportableImageEntry[] = [];

  if (includeIdeas) {
    for (const idea of ideas) {
      if (ideaIdFilter && idea.id !== ideaIdFilter) continue;
      if (folderFilter && folderFilter !== '__all__') {
        if (folderFilter === '__root__' && idea.folder) continue;
        if (folderFilter !== '__root__' && idea.folder !== folderFilter) continue;
      }
      if (characterFilter && characterFilter !== '__all__') {
        const linked = idea.illustration?.characterIds ?? [];
        if (!linked.includes(characterFilter)) continue;
      }
      const modeVisible = filterReferenceImagesForMode(idea.images, activeMode);
      modeVisible.forEach((img, idx) => {
        if (!isSafeImageDataUrl(img.dataUrl)) return;
        if (!matchesVisibility(img)) return;
        if (mainOnly && idx > 0) return;
        results.push({
          key: `idea:${idea.id}:${img.id}`,
          section: 'idea',
          parentId: idea.id,
          parentTitle: idea.title?.trim() || idea.id,
          folder: idea.folder,
          purpose: idea.illustration?.purpose,
          characterIds: idea.illustration?.characterIds,
          isMain: idx === 0,
          imageIndex: idx,
          image: img,
        });
      });
    }
  }

  if (includeIllustrations) {
    for (const illust of illustrations) {
      if (illustrationIdFilter && illust.id !== illustrationIdFilter) continue;
      if (!isIllustrationVisibleInMode(illust, activeMode)) continue;
      if (folderFilter && folderFilter !== '__all__') {
        if (folderFilter === '__root__' && illust.folder) continue;
        if (folderFilter !== '__root__' && illust.folder !== folderFilter) continue;
      }
      if (statusFilter && statusFilter !== 'all' && illust.status !== statusFilter) continue;
      if (purposeFilter && purposeFilter !== 'all' && illust.purpose !== purposeFilter) continue;
      if (characterFilter && characterFilter !== '__all__') {
        if (!(illust.characterIds ?? []).includes(characterFilter)) continue;
      }

      const modeVisible = getVisibleIllustrationImages(illust, activeMode);
      modeVisible.forEach((img, idx) => {
        if (!isSafeImageDataUrl(img.dataUrl)) return;
        if (!matchesVisibility(img, illust.visibility)) return;
        const isMain = illust.mainImageId ? illust.mainImageId === img.id : idx === 0;
        if (mainOnly && !isMain) return;
        results.push({
          key: `illustration:${illust.id}:${img.id}`,
          section: 'illustration',
          parentId: illust.id,
          parentTitle: illust.title?.trim() || illust.id,
          folder: illust.folder,
          status: illust.status,
          purpose: illust.purpose,
          characterIds: illust.characterIds,
          isMain,
          imageIndex: idx,
          image: img,
        });
      });
    }
  }

  return results;
}

/**
 * Option 1 & Option 2: Computes relative export path for an image entry.
 */
export function buildExportEntryRelativePath(
  entry: ExportableImageEntry,
  globalIndex: number,
  ext: string,
  options: Pick<ImageExportOptions, 'layout' | 'appendR18Suffix'>
): string {
  const safeParent = sanitizeExportPathSegment(entry.parentTitle, entry.parentId);
  const safeLabel = sanitizeExportPathSegment(
    entry.image.label,
    `image_${String(entry.imageIndex + 1).padStart(2, '0')}`
  );
  const r18Suffix =
    options.appendR18Suffix && entry.image.visibility === 'adult_only' ? '_r18' : '';

  if (options.layout === 'flat') {
    const seq = String(globalIndex + 1).padStart(3, '0');
    const secPrefix = entry.section === 'idea' ? 'idea' : 'illust';
    return `${seq}_${secPrefix}_${safeParent}_${safeLabel}${r18Suffix}.${ext}`;
  }

  const rootDir = entry.section === 'idea' ? 'ideas' : 'illustrations';
  const subParts = [rootDir];
  if (entry.folder) {
    subParts.push(sanitizeExportPathSegment(entry.folder, 'folder'));
  }
  subParts.push(safeParent);
  const localSeq = String(entry.imageIndex + 1).padStart(2, '0');
  subParts.push(`${localSeq}_${safeLabel}${r18Suffix}.${ext}`);
  return subParts.join('/');
}

/**
 * Ensures unique relative paths across all files (case-insensitive) by appending _2, _3...
 */
export function deduplicateRelativePath(candidatePath: string, usedLowerPaths: Set<string>): string {
  if (!usedLowerPaths.has(candidatePath.toLowerCase())) {
    usedLowerPaths.add(candidatePath.toLowerCase());
    return candidatePath;
  }
  const slashIdx = candidatePath.lastIndexOf('/');
  const dir = slashIdx >= 0 ? candidatePath.slice(0, slashIdx + 1) : '';
  const file = slashIdx >= 0 ? candidatePath.slice(slashIdx + 1) : candidatePath;
  const dotIdx = file.lastIndexOf('.');
  const stem = dotIdx > 0 ? file.slice(0, dotIdx) : file;
  const ext = dotIdx > 0 ? file.slice(dotIdx) : '';

  let n = 2;
  let nextPath = `${dir}${stem}_${n}${ext}`;
  while (usedLowerPaths.has(nextPath.toLowerCase())) {
    n += 1;
    nextPath = `${dir}${stem}_${n}${ext}`;
  }
  usedLowerPaths.add(nextPath.toLowerCase());
  return nextPath;
}

/**
 * Option 3: Builds companion Markdown specs & INDEX.md for exported entries.
 */
export function buildExportCompanionDocs(params: {
  projectTitle: string;
  entriesWithPaths: Array<{ entry: ExportableImageEntry; relativePath: string }>;
  ideas: IdeaNoteData[];
  illustrations: IllustrationAssetData[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  activeMode: ActiveMode;
  layout: ImageExportLayout;
}): Array<{ path: string; content: string }> {
  const {
    projectTitle,
    entriesWithPaths,
    ideas,
    illustrations,
    characters,
    worldSettings,
    scenes,
    activeMode,
    layout,
  } = params;

  const docs: Array<{ path: string; content: string }> = [];
  const usedDocPaths = new Set<string>();

  // 1. Master INDEX.md
  const indexLines: string[] = [
    `# 画像アセット書き出し一覧：${projectTitle || 'プロジェクト'}`,
    '',
    `- 書き出し日時：${new Date().toLocaleString('ja-JP')}`,
    `- 執筆モード：${activeMode === 'adult' ? 'R18モード' : '一般用モード'}`,
    `- 書き出し枚数：${entriesWithPaths.length} 枚`,
    '',
    '| # | セクション | タイトル | ラベル | 区分 | サイズ | ファイルパス |',
    '| ---: | :--- | :--- | :--- | :--- | :--- | :--- |',
  ];

  const esc = (s?: string) => (s ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim();
  entriesWithPaths.forEach(({ entry, relativePath }, idx) => {
    const dim =
      entry.image.width && entry.image.height
        ? `${entry.image.width}×${entry.image.height}`
        : '-';
    indexLines.push(
      `| ${idx + 1} | ${entry.section === 'idea' ? 'アイディア' : 'イラスト管理'} | ${esc(entry.parentTitle)} | ${esc(entry.image.label || '無題')} | ${getVisibilityLabel(entry.image.visibility)} | ${dim} | \`${relativePath}\` |`
    );
  });

  docs.push({ path: 'INDEX.md', content: indexLines.join('\n') + '\n' });
  usedDocPaths.add('index.md');

  // 2. Per-parent spec / memo files
  const seenParents = new Set<string>();
  const ideaMap = new Map(ideas.map((i) => [i.id, i]));
  const illustMap = new Map(illustrations.map((i) => [i.id, i]));

  for (const { entry } of entriesWithPaths) {
    const parentKey = `${entry.section}:${entry.parentId}`;
    if (seenParents.has(parentKey)) continue;
    seenParents.add(parentKey);

    const safeParent = sanitizeExportPathSegment(entry.parentTitle, entry.parentId);
    if (entry.section === 'idea') {
      const idea = ideaMap.get(entry.parentId);
      if (!idea) continue;
      const docPathRaw =
        layout === 'flat'
          ? `docs/idea_${safeParent}.md`
          : [
              'ideas',
              ...(idea.folder ? [sanitizeExportPathSegment(idea.folder, 'folder')] : []),
              safeParent,
              'メモ・仕様.md',
            ].join('/');
      const docPath = deduplicateRelativePath(docPathRaw, usedDocPaths);
      const parts: string[] = [`# ${idea.title || '無題のアイディア'}`];
      if (idea.kind === 'illustration') {
        parts.push('', buildIllustrationBriefText(idea, characters, worldSettings, activeMode, 'brief'));
      }
      if (idea.body?.trim()) {
        parts.push('', '## 本文メモ', idea.body.trim());
      }
      docs.push({ path: docPath, content: parts.join('\n') + '\n' });
    } else {
      const illust = illustMap.get(entry.parentId);
      if (!illust) continue;
      const docPathRaw =
        layout === 'flat'
          ? `docs/illust_${safeParent}_仕様書.md`
          : [
              'illustrations',
              ...(illust.folder ? [sanitizeExportPathSegment(illust.folder, 'folder')] : []),
              safeParent,
              '仕様書.md',
            ].join('/');
      const docPath = deduplicateRelativePath(docPathRaw, usedDocPaths);
      const specText = buildIllustrationOrderSheetText(
        illust,
        characters,
        worldSettings,
        scenes,
        activeMode
      );
      docs.push({ path: docPath, content: specText + '\n' });
    }
  }

  return docs;
}

// =========================================================================
// Zero-Dependency Standard ZIP Builder (STORE method + UTF-8 flag + CRC-32)
// =========================================================================

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a valid standard ZIP archive (PKZIP 2.0, UTF-8 filenames, STORE method)
 * with zero external dependencies. Works reliably across Windows, macOS, and Linux.
 */
export function buildZipBytes(entries: ZipFileEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanPath = entry.path.replace(/^\/+/, '');
    const nameBytes = encoder.encode(cleanPath);
    const data = entry.data;
    const crc = computeCrc32(data);
    const size = data.length;

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // General purpose bit flag: UTF-8 filename
    lv.setUint16(8, 0, true); // Compression method: 0 (STORE)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central file header signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed to extract
    cv.setUint16(8, 0x0800, true); // UTF-8 filename flag
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal file attributes
    cv.setUint32(38, 0, true); // External file attributes
    cv.setUint32(42, offset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  const centralDirSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); // End of central dir signature
  ev.setUint16(4, 0, true); // Disk number
  ev.setUint16(6, 0, true); // Start disk
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralDirSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true); // Comment length

  const totalLength = offset + centralDirSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);
  return output;
}

export function createZipBlob(entries: ZipFileEntry[]): Blob {
  const bytes = buildZipBytes(entries);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

// =========================================================================
// Client-Side Image Conversion (形式案A: Original / PNG / JPEG)
// =========================================================================

export function decodeBase64DataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('画像データの形式が不正です。');
  }
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mime };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('画像の読み込みに失敗しました。'));
    img.src = src;
  });
}

export async function convertDataUrlToBytes(
  dataUrl: string,
  format: ImageExportFormat,
  jpegQuality = 0.92
): Promise<{ bytes: Uint8Array; mime: string; ext: string }> {
  if (format === 'original') {
    const { bytes, mime } = decodeBase64DataUrlToBytes(dataUrl);
    return { bytes, mime, ext: getExtensionFromDataUrl(dataUrl) };
  }

  const img = await loadImageElement(dataUrl);
  const width = Math.max(1, img.naturalWidth || img.width);
  const height = Math.max(1, img.naturalHeight || img.height);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像変換用コンテキストを作成できませんでした。');

  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);

  const targetMime = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('画像変換に失敗しました。'));
      },
      targetMime,
      format === 'jpeg' ? jpegQuality : undefined
    );
  });

  const buffer = await blob.arrayBuffer();
  return {
    bytes: new Uint8Array(buffer),
    mime: targetMime,
    ext: format === 'png' ? 'png' : 'jpg',
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.replace(/[\\/:*?"<>|]/g, '_');
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/**
 * 形式案A: Downloads a single ReferenceImage in Original / PNG / JPEG format.
 */
export async function downloadSingleImageWithFormat(
  image: ReferenceImage,
  baseTitle: string,
  format: ImageExportFormat = 'png',
  appendR18Suffix = true
): Promise<void> {
  const { bytes, mime, ext } = await convertDataUrlToBytes(image.dataUrl, format);
  const safeBase = sanitizeExportPathSegment(baseTitle, 'image');
  const safeLabel = sanitizeExportPathSegment(image.label, '');
  const r18Suffix = appendR18Suffix && image.visibility === 'adult_only' ? '_r18' : '';
  const namePart = safeLabel && safeLabel !== safeBase ? `${safeBase}_${safeLabel}` : safeBase;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBlobDownload(new Blob([copy.buffer], { type: mime }), `${namePart}${r18Suffix}.${ext}`);
}

// =========================================================================
// Option 4: Contact Sheet PNG Generator
// =========================================================================

export async function renderImageContactSheetBytes(params: {
  title: string;
  entries: ExportableImageEntry[];
  activeMode: ActiveMode;
}): Promise<Uint8Array> {
  const { title, entries, activeMode } = params;
  const safeEntries = entries.slice(0, 60); // Guard against massive canvas allocation

  const cols = safeEntries.length <= 2 ? Math.max(1, safeEntries.length) : safeEntries.length <= 6 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(safeEntries.length / cols));

  const cellW = 340;
  const thumbH = 240;
  const captionH = 64;
  const cellH = thumbH + captionH;
  const gap = 20;
  const marginX = 36;
  const marginY = 36;
  const headerH = 66;

  const totalW = marginX * 2 + cols * cellW + (cols - 1) * gap;
  const totalH = marginY * 2 + headerH + rows * cellH + (rows - 1) * gap;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('一覧シートの生成に失敗しました。');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, totalW, totalH);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 22px "Noto Sans JP", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(`${title || '画像アセット'} — 一覧シート（${safeEntries.length}枚）`, marginX, marginY);

  ctx.fillStyle = '#64748b';
  ctx.font = '500 13px "Noto Sans JP", sans-serif';
  const subText = [
    activeMode === 'adult' ? 'R18モード' : '一般用モード',
    new Date().toLocaleDateString('ja-JP'),
    entries.length > 60 ? `※先頭60枚を表示（全${entries.length}枚）` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  ctx.fillText(subText, marginX, marginY + 32);

  for (let i = 0; i < safeEntries.length; i++) {
    const entry = safeEntries[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const x = marginX + col * (cellW + gap);
    const y = marginY + headerH + row * (cellH + gap);

    // Card shell
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, cellW, cellH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cellW - 1, cellH - 1);

    // Image stage background
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(x + 1, y + 1, cellW - 2, thumbH - 1);

    try {
      const img = await loadImageElement(entry.image.dataUrl);
      const pad = 10;
      const maxW = cellW - pad * 2;
      const maxH = thumbH - pad * 2;
      const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, x + (cellW - dw) / 2, y + (thumbH - dh) / 2, dw, dh);
    } catch {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12px "Noto Sans JP", sans-serif';
      ctx.fillText('読み込み不可', x + 16, y + thumbH / 2);
    }

    // Divider line
    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(x, y + thumbH + 0.5);
    ctx.lineTo(x + cellW, y + thumbH + 0.5);
    ctx.stroke();

    // Caption line 1: index + title
    ctx.save();
    ctx.beginPath();
    ctx.rect(x + 10, y + thumbH + 6, cellW - 20, captionH - 10);
    ctx.clip();

    ctx.fillStyle = '#0f172a';
    ctx.font = '700 13px "Noto Sans JP", sans-serif';
    ctx.fillText(
      `${String(i + 1).padStart(2, '0')}. ${entry.parentTitle}`,
      x + 12,
      y + thumbH + 10
    );

    // Caption line 2: label + metadata
    const metaParts: string[] = [];
    if (entry.image.label) metaParts.push(entry.image.label);
    if (entry.purpose && ILLUSTRATION_PURPOSE_META[entry.purpose]) {
      metaParts.push(ILLUSTRATION_PURPOSE_META[entry.purpose].label);
    }
    if (entry.status && ILLUSTRATION_ASSET_STATUS_META[entry.status]) {
      metaParts.push(ILLUSTRATION_ASSET_STATUS_META[entry.status].label);
    }
    if (entry.image.visibility === 'adult_only') metaParts.push('R18専用');
    ctx.fillStyle = '#64748b';
    ctx.font = '500 11px "Noto Sans JP", sans-serif';
    ctx.fillText(metaParts.join(' · ') || '画像', x + 12, y + thumbH + 34);
    ctx.restore();
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('一覧シートPNGの変換に失敗しました。'));
    }, 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

export async function downloadImageContactSheetPng(params: {
  title: string;
  entries: ExportableImageEntry[];
  activeMode: ActiveMode;
}): Promise<void> {
  const bytes = await renderImageContactSheetBytes(params);
  const safeTitle = sanitizeExportPathSegment(params.title, 'images');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBlobDownload(new Blob([copy.buffer], { type: 'image/png' }), `${safeTitle}_一覧シート.png`);
}

// =========================================================================
// 方式案②: Batch Export Engine (Local Directory Direct OR ZIP Download)
// =========================================================================

interface BatchExportParams {
  projectTitle: string;
  entries: ExportableImageEntry[];
  options: ImageExportOptions;
  ideas: IdeaNoteData[];
  illustrations: IllustrationAssetData[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  activeMode: ActiveMode;
  onProgress?: (completed: number, total: number, currentLabel: string) => void;
}

async function prepareExportFiles(
  params: BatchExportParams
): Promise<{
  files: ZipFileEntry[];
  imageCount: number;
  docCount: number;
  includedContactSheet: boolean;
}> {
  const {
    projectTitle,
    entries,
    options,
    ideas,
    illustrations,
    characters,
    worldSettings,
    scenes,
    activeMode,
    onProgress,
  } = params;

  const files: ZipFileEntry[] = [];
  const usedPaths = new Set<string>();
  const entriesWithPaths: Array<{ entry: ExportableImageEntry; relativePath: string }> = [];

  const totalSteps =
    entries.length + (options.includeContactSheet ? 1 : 0) + (options.includeDocs ? 1 : 0);
  let completed = 0;

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    onProgress?.(completed, totalSteps, `${entry.parentTitle} / ${entry.image.label || '画像'}`);
    const converted = await convertDataUrlToBytes(
      entry.image.dataUrl,
      options.format,
      options.jpegQuality ?? 0.92
    );
    const rawPath = buildExportEntryRelativePath(entry, idx, converted.ext, options);
    const uniquePath = deduplicateRelativePath(rawPath, usedPaths);
    files.push({ path: uniquePath, data: converted.bytes });
    entriesWithPaths.push({ entry, relativePath: uniquePath });
    completed += 1;
    onProgress?.(completed, totalSteps, `${entry.parentTitle} / ${entry.image.label || '画像'}`);
  }

  let docCount = 0;
  if (options.includeDocs) {
    onProgress?.(completed, totalSteps, '仕様書・一覧インデックス生成中...');
    const docs = buildExportCompanionDocs({
      projectTitle,
      entriesWithPaths,
      ideas,
      illustrations,
      characters,
      worldSettings,
      scenes,
      activeMode,
      layout: options.layout,
    });
    const encoder = new TextEncoder();
    for (const d of docs) {
      const uniquePath = deduplicateRelativePath(d.path, usedPaths);
      files.push({ path: uniquePath, data: encoder.encode(d.content) });
      docCount += 1;
    }
    completed += 1;
    onProgress?.(completed, totalSteps, '仕様書・一覧インデックス完了');
  }

  let includedContactSheet = false;
  if (options.includeContactSheet && entries.length > 0) {
    onProgress?.(completed, totalSteps, '一覧シート（PNG）を生成中...');
    const sheetBytes = await renderImageContactSheetBytes({
      title: projectTitle || '画像アセット',
      entries,
      activeMode,
    });
    const sheetPath = deduplicateRelativePath('contact_sheet.png', usedPaths);
    files.push({ path: sheetPath, data: sheetBytes });
    includedContactSheet = true;
    completed += 1;
    onProgress?.(completed, totalSteps, '一覧シート生成完了');
  }

  return {
    files,
    imageCount: entries.length,
    docCount,
    includedContactSheet,
  };
}

/**
 * 方式案① / 方式案②(ZIP): Exports 1 image directly (when no docs/sheet) or bundles into a UTF-8 ZIP.
 */
export async function exportImageAssetsAsZip(
  params: BatchExportParams
): Promise<ImageExportResult> {
  const { projectTitle, entries, options, activeMode } = params;
  if (entries.length === 0) {
    throw new Error('書き出し対象の画像が選択されていません。');
  }

  // Fast path: 1 image with no companion docs or contact sheet -> direct image file download
  if (entries.length === 1 && !options.includeDocs && !options.includeContactSheet) {
    const entry = entries[0];
    await downloadSingleImageWithFormat(
      entry.image,
      entry.parentTitle,
      options.format,
      options.appendR18Suffix
    );
    return {
      exportedImageCount: 1,
      exportedDocCount: 0,
      includedContactSheet: false,
      mode: 'single',
      targetLabel: `${entry.parentTitle}`,
    };
  }

  const prepared = await prepareExportFiles(params);
  const zipBlob = createZipBlob(prepared.files);
  const safeProj = sanitizeExportPathSegment(projectTitle, 'foliocraft');
  const modeSuffix = activeMode === 'adult' ? '_r18' : '_normal';
  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const zipFilename = `${safeProj}_images${modeSuffix}_${dateStamp}.zip`;
  triggerBlobDownload(zipBlob, zipFilename);

  return {
    exportedImageCount: prepared.imageCount,
    exportedDocCount: prepared.docCount,
    includedContactSheet: prepared.includedContactSheet,
    mode: 'zip',
    targetLabel: zipFilename,
  };
}

async function writeFileToNestedDirectory(
  rootHandle: FSDirectoryHandle,
  relativePath: string,
  bytes: Uint8Array
): Promise<void> {
  const segments = relativePath.split('/').filter(Boolean);
  if (segments.length === 0) return;

  let currentDir = rootHandle;
  for (let i = 0; i < segments.length - 1; i++) {
    currentDir = await currentDir.getDirectoryHandle(segments[i], { create: true });
  }

  const filename = segments[segments.length - 1];
  const fileHandle = await currentDir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await writable.write(new Blob([copy.buffer]));
  await writable.close();
}

/**
 * 方式案②: Writes images + optional docs + contact sheet directly into a user-selected PC folder
 * via File System Access API (Chrome / Edge), with automatic ZIP fallback if unsupported.
 */
export async function exportImageAssetsToLocalDirectory(
  params: BatchExportParams
): Promise<ImageExportResult> {
  if (!canUseFileSystemAccess() || !window.showDirectoryPicker) {
    return exportImageAssetsAsZip(params);
  }
  if (params.entries.length === 0) {
    throw new Error('書き出し対象の画像が選択されていません。');
  }

  let pickedDir: FSDirectoryHandle;
  try {
    pickedDir = await window.showDirectoryPicker({ mode: 'readwrite' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        exportedImageCount: 0,
        exportedDocCount: 0,
        includedContactSheet: false,
        mode: 'directory',
        targetLabel: '',
        cancelled: true,
      };
    }
    throw err;
  }

  const prepared = await prepareExportFiles(params);
  const safeProj = sanitizeExportPathSegment(params.projectTitle, 'foliocraft');
  const dateStamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const bundleFolderName = `${safeProj}_images_${dateStamp}`;
  const targetDir = await pickedDir.getDirectoryHandle(bundleFolderName, { create: true });

  const totalWrites = prepared.files.length;
  for (let i = 0; i < prepared.files.length; i++) {
    const file = prepared.files[i];
    params.onProgress?.(i + 1, totalWrites, `保存中: ${file.path}`);
    await writeFileToNestedDirectory(targetDir, file.path, file.data);
  }

  return {
    exportedImageCount: prepared.imageCount,
    exportedDocCount: prepared.docCount,
    includedContactSheet: prepared.includedContactSheet,
    mode: 'directory',
    targetLabel: `${pickedDir.name}/${bundleFolderName}`,
  };
}
