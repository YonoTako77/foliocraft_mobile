import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAssetData,
  PlotData,
  ProjectData,
  ScenarioWorkspace,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import {
  MAX_IDEA_IMAGES,
  MAX_ILLUSTRATION_IMAGES,
  MAX_SCENE_IMAGES,
  normalizeReferenceImages,
} from './imageUtils';
import { parseIdeaMarkdown, serializeIdeaMarkdown } from './ideaUtils';
import { normalizeIllustrationAssetData } from './illustrationUtils';
import { normalizeMangaNamePages } from './mangaNameUtils';
import { parseSceneMarkdown, serializeSceneMarkdown } from './scenarioEngine';
import {
  getCharacterFilename,
  getCharacterRelativePath,
  getIdeaFilename,
  getIdeaImagesSidecarFilename,
  getIdeaRelativePath,
  getIllustrationFilename,
  getIllustrationImagesSidecarFilename,
  getIllustrationRelativePath,
  getPlotFilename,
  getSceneFilename,
  getSceneImagesSidecarFilename,
  getSceneRelativePath,
  getWorldFilename,
  getWorldRelativePath,
  normalizeWorkspace,
  sanitizeCharacterFolderName,
  sanitizeIdeaFolderName,
  sanitizeIllustrationFolderName,
  sanitizeProjectFolderName,
  sanitizeSceneFolderName,
  sanitizeWorldFolderName,
} from './storageManager';

export const BACKUP_JSON_FORMAT_ID = 'foliocraft-backup-v1';
export const BACKUP_ZIP_MANIFEST_NAME = 'foliocraft.backup.json';
export const BACKUP_ZIP_FORMAT_ID = 'foliocraft-zip-v1';

const MAX_BACKUP_FILE_BYTES = 150 * 1024 * 1024; // 150 MB input cap
const MAX_ZIP_ENTRIES = 5000;
const MAX_ZIP_UNCOMPRESSED_BYTES = 250 * 1024 * 1024; // 250 MB uncompressed safety cap
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type BackupDetectedFormat =
  | 'zip'
  | 'json-backup'
  | 'json-snapshot'
  | 'json-workspace';

export interface WorkspaceBackupCounts {
  scenes: number;
  characters: number;
  worldSettings: number;
  plots: number;
  ideas: number;
  illustrations: number;
  images: number;
  mangaNamePages: number;
}

export interface ParsedBackupPackage {
  format: BackupDetectedFormat;
  filename: string;
  fileSizeBytes: number;
  projectTitle: string;
  activeMode: ActiveMode;
  exportedAt?: string;
  sourceApp?: string;
  counts: WorkspaceBackupCounts;
  warnings: string[];
  workspace: ScenarioWorkspace;
}

export interface WorkspaceJsonBackupEnvelope {
  format: typeof BACKUP_JSON_FORMAT_ID;
  app: string;
  exportedAt: string;
  projectTitle: string;
  workspace: ScenarioWorkspace;
}

export interface WorkspaceZipManifest {
  format: typeof BACKUP_ZIP_FORMAT_ID;
  app: string;
  exportedAt: string;
  projectTitle: string;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function safeParseJson<T>(text: string): T | null {
  if (typeof text !== 'string' || text.length === 0) return null;
  try {
    return JSON.parse(stripBom(text), (key, value) => {
      if (DANGEROUS_KEYS.has(key)) return undefined;
      return value;
    }) as T;
  } catch {
    return null;
  }
}

function formatBackupTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

export function buildBackupFilename(
  projectTitle: string,
  ext: 'zip' | 'foliocraft.json',
  date: Date = new Date()
): string {
  const safeBase = sanitizeProjectFolderName(projectTitle) || 'FolioCraft_Project';
  const stamp = formatBackupTimestamp(date);
  return `${safeBase}_${stamp}.${ext}`;
}

export function countWorkspaceAssets(workspace: ScenarioWorkspace): WorkspaceBackupCounts {
  let images = 0;
  let mangaNamePages = 0;

  for (const c of workspace.characters) {
    images += c.images?.length ?? 0;
  }
  for (const w of workspace.worldSettings ?? []) {
    images += w.images?.length ?? 0;
  }
  for (const idea of workspace.ideas ?? []) {
    images += idea.images?.length ?? 0;
  }
  for (const ill of workspace.illustrations ?? []) {
    images += ill.images?.length ?? 0;
  }
  for (const sc of workspace.scenes) {
    images += sc.images?.length ?? 0;
    mangaNamePages += sc.mangaNamePages?.length ?? 0;
  }

  return {
    scenes: workspace.scenes.length,
    characters: workspace.characters.length,
    worldSettings: (workspace.worldSettings ?? []).length,
    plots: workspace.plots.length,
    ideas: (workspace.ideas ?? []).length,
    illustrations: (workspace.illustrations ?? []).length,
    images,
    mangaNamePages,
  };
}

export function formatBackupByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatBackupFormatLabel(format: BackupDetectedFormat): string {
  switch (format) {
    case 'zip':
      return 'ZIP パッケージ（PCフォルダ互換）';
    case 'json-backup':
      return '共通バックアップ JSON';
    case 'json-snapshot':
      return '履歴スナップショット JSON';
    case 'json-workspace':
      return 'ワークスペース JSON';
  }
}

/**
 * Serialize a workspace into a PC-folder-compatible file map (relative path -> UTF-8 string).
 * Extracting the resulting ZIP on PC produces a directory that can be opened directly
 * via FolioCraft's File System Access API folder connection.
 */
export function buildWorkspaceFolderFileMap(
  workspace: ScenarioWorkspace,
  now: Date = new Date()
): Record<string, string> {
  const normalized = normalizeWorkspace(workspace);
  const files: Record<string, string> = {};

  const projectToWrite: ProjectData = {
    ...normalized.project,
    ideaOrder: (normalized.ideas ?? []).map((i) => i.id),
    characterOrder: normalized.characters.map((c) => c.id),
    worldOrder: (normalized.worldSettings ?? []).map((w) => w.id),
    plotOrder: normalized.plots.map((p) => p.plotId),
    sceneOrder: normalized.scenes.map((s) => s.sceneId),
    illustrationOrder: (normalized.illustrations ?? []).map((i) => i.id),
    defaultCustomCommonFields: normalized.project.defaultCustomCommonFields ?? [],
    defaultDualFields: normalized.project.defaultDualFields ?? [],
  };
  files['project.json'] = JSON.stringify(projectToWrite, null, 2);

  const manifest: WorkspaceZipManifest = {
    format: BACKUP_ZIP_FORMAT_ID,
    app: 'FolioCraft',
    exportedAt: now.toISOString(),
    projectTitle: normalized.project.title,
  };
  files[BACKUP_ZIP_MANIFEST_NAME] = JSON.stringify(manifest, null, 2);

  for (const char of normalized.characters) {
    const fname = getCharacterFilename(char);
    const folder = sanitizeCharacterFolderName(char.folder);
    const relPath = folder ? `characters/${folder}/${fname}` : `characters/${fname}`;
    files[relPath] = JSON.stringify(
      { ...char, folder: folder || undefined, filename: fname },
      null,
      2
    );
  }

  for (const worldItem of normalized.worldSettings ?? []) {
    const fname = getWorldFilename(worldItem);
    const folder = sanitizeWorldFolderName(worldItem.folder);
    const relPath = folder ? `world/${folder}/${fname}` : `world/${fname}`;
    files[relPath] = JSON.stringify(
      { ...worldItem, folder: folder || undefined, filename: fname },
      null,
      2
    );
  }

  for (const plot of normalized.plots) {
    const fname = getPlotFilename(plot);
    files[`plots/${fname}`] = JSON.stringify({ ...plot, filename: fname }, null, 2);
  }

  for (const scene of normalized.scenes) {
    const fname = getSceneFilename(scene);
    const sidecarName = getSceneImagesSidecarFilename(scene);
    const folder = sanitizeSceneFolderName(scene.folder);
    const dirPrefix = folder ? `scenes/${folder}` : 'scenes';
    files[`${dirPrefix}/${fname}`] = serializeSceneMarkdown(scene);

    const hasImages = Array.isArray(scene.images) && scene.images.length > 0;
    const hasNamePages =
      Array.isArray(scene.mangaNamePages) && scene.mangaNamePages.length > 0;
    if (hasImages || hasNamePages) {
      files[`${dirPrefix}/${sidecarName}`] = JSON.stringify(
        {
          sceneId: scene.sceneId,
          ...(hasImages ? { images: scene.images } : {}),
          ...(hasNamePages ? { mangaNamePages: scene.mangaNamePages } : {}),
        },
        null,
        2
      );
    }
  }

  for (const idea of normalized.ideas ?? []) {
    const folder = sanitizeIdeaFolderName(idea.folder);
    const fname = getIdeaFilename(idea);
    const sidecarName = getIdeaImagesSidecarFilename(idea);
    const dirPrefix = folder ? `ideas/${folder}` : 'ideas';
    files[`${dirPrefix}/${fname}`] = serializeIdeaMarkdown(idea);

    const ideaImages = normalizeReferenceImages(idea.images, MAX_IDEA_IMAGES);
    if (ideaImages && ideaImages.length > 0) {
      files[`${dirPrefix}/${sidecarName}`] = JSON.stringify({ images: ideaImages }, null, 2);
    }
  }

  for (const item of normalized.illustrations ?? []) {
    const folder = sanitizeIllustrationFolderName(item.folder);
    const fname = getIllustrationFilename(item);
    const sidecarName = getIllustrationImagesSidecarFilename(item);
    const dirPrefix = folder ? `illustrations/${folder}` : 'illustrations';
    const { images: rawImgs, ...metaOnly } = item;
    files[`${dirPrefix}/${fname}`] = JSON.stringify({ ...metaOnly, filename: fname }, null, 2);

    const normalizedImgs = normalizeReferenceImages(rawImgs, MAX_ILLUSTRATION_IMAGES);
    if (normalizedImgs && normalizedImgs.length > 0) {
      files[`${dirPrefix}/${sidecarName}`] = JSON.stringify({ images: normalizedImgs }, null, 2);
    }
  }

  return files;
}

export function exportWorkspaceToZipBytes(
  workspace: ScenarioWorkspace,
  now: Date = new Date()
): Uint8Array {
  const fileMap = buildWorkspaceFolderFileMap(workspace, now);
  const zipInput: Record<string, Uint8Array> = {};
  for (const [path, text] of Object.entries(fileMap)) {
    zipInput[path] = strToU8(text);
  }
  return zipSync(zipInput, { level: 6 });
}

export function createWorkspaceZipBlob(
  workspace: ScenarioWorkspace,
  now: Date = new Date()
): Blob {
  const bytes = exportWorkspaceToZipBytes(workspace, now);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/zip' });
}

export function exportWorkspaceToJsonString(
  workspace: ScenarioWorkspace,
  now: Date = new Date()
): string {
  const normalized = normalizeWorkspace(workspace);
  const envelope: WorkspaceJsonBackupEnvelope = {
    format: BACKUP_JSON_FORMAT_ID,
    app: 'FolioCraft',
    exportedAt: now.toISOString(),
    projectTitle: normalized.project.title,
    workspace: normalized,
  };
  return JSON.stringify(envelope, null, 2);
}

export function createWorkspaceJsonBackupBlob(
  workspace: ScenarioWorkspace,
  now: Date = new Date()
): Blob {
  const text = exportWorkspaceToJsonString(workspace, now);
  return new Blob([text], { type: 'application/json;charset=utf-8' });
}

function isZipMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function normalizeArchivePath(rawPath: string): string | null {
  const unified = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
  if (!unified || unified.endsWith('/')) return null;
  if (/[\x00-\x1f]/.test(unified)) return null;

  const segments = unified.split('/');
  if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
    return null;
  }

  // Skip macOS / Windows archive metadata noise
  if (segments[0] === '__MACOSX') return null;
  const baseName = segments[segments.length - 1];
  if (baseName === '.DS_Store' || baseName === 'Thumbs.db' || baseName.startsWith('._')) {
    return null;
  }

  return segments.join('/');
}

export function parseWorkspaceFromZipBytes(
  zipBytes: Uint8Array,
  filename = 'backup.zip'
): ParsedBackupPackage {
  if (zipBytes.byteLength === 0) {
    throw new Error('ZIP ファイルが空です。');
  }
  if (zipBytes.byteLength > MAX_BACKUP_FILE_BYTES) {
    throw new Error('ファイルサイズが上限（150 MB）を超えています。');
  }

  let unzipped: Record<string, Uint8Array>;
  try {
    unzipped = unzipSync(zipBytes);
  } catch {
    throw new Error('ZIP ファイルを展開できませんでした。破損しているか非対応の圧縮形式です。');
  }

  const rawEntries = Object.entries(unzipped);
  if (rawEntries.length > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP 内のファイル数が上限（${MAX_ZIP_ENTRIES}件）を超えています。`);
  }

  let totalUncompressedBytes = 0;
  const cleanEntries = new Map<string, Uint8Array>();

  for (const [rawPath, content] of rawEntries) {
    totalUncompressedBytes += content.byteLength;
    if (totalUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
      throw new Error('展開後のデータサイズが上限（250 MB）を超えています。');
    }
    const normalizedPath = normalizeArchivePath(rawPath);
    if (!normalizedPath) continue;
    cleanEntries.set(normalizedPath, content);
  }

  // Detect root prefix: either `project.json` at root or `<singleFolder>/project.json`
  let rootPrefix = '';
  if (!cleanEntries.has('project.json')) {
    const candidateRoots = Array.from(cleanEntries.keys()).filter((p) => {
      const parts = p.split('/');
      return parts.length === 2 && parts[1] === 'project.json';
    });
    if (candidateRoots.length === 1) {
      rootPrefix = `${candidateRoots[0].split('/')[0]}/`;
    } else if (candidateRoots.length > 1) {
      throw new Error(
        'ZIP 内に複数の project.json が見つかりました。1つのプロジェクトフォルダのみを含む ZIP を選択してください。'
      );
    } else {
      throw new Error(
        'ZIP 内に project.json が見つかりませんでした。FolioCraft のバックアップ ZIP、またはプロジェクトフォルダを圧縮した ZIP を選択してください。'
      );
    }
  }

  const relativeFiles = new Map<string, Uint8Array>();
  for (const [path, bytes] of cleanEntries.entries()) {
    if (rootPrefix) {
      if (!path.startsWith(rootPrefix)) continue;
      relativeFiles.set(path.slice(rootPrefix.length), bytes);
    } else {
      relativeFiles.set(path, bytes);
    }
  }

  const readText = (relPath: string): string | null => {
    const bytes = relativeFiles.get(relPath);
    if (!bytes) return null;
    return strFromU8(bytes);
  };

  const projectText = readText('project.json');
  const project = projectText ? safeParseJson<ProjectData>(projectText) : null;
  if (!project || typeof project !== 'object' || typeof project.title !== 'string') {
    throw new Error('ZIP 内の project.json の形式が正しくありません。');
  }

  const warnings: string[] = [];

  // Optional backup manifest metadata
  let exportedAt: string | undefined;
  let sourceApp: string | undefined;
  const manifestText = readText(BACKUP_ZIP_MANIFEST_NAME);
  if (manifestText) {
    const manifest = safeParseJson<Partial<WorkspaceZipManifest>>(manifestText);
    if (manifest && typeof manifest === 'object') {
      if (typeof manifest.exportedAt === 'string') exportedAt = manifest.exportedAt;
      if (typeof manifest.app === 'string') sourceApp = manifest.app;
    }
  }

  // 1. Characters
  const characters: CharacterData[] = [];
  const discoveredCharFolders: string[] = [];

  // 2. World settings
  const worldSettings: WorldSettingData[] = [];
  const discoveredWorldFolders: string[] = [];

  // 3. Plots
  const plots: PlotData[] = [];

  // 4. Scenes (.md + .images.json)
  const sceneMdList: Array<{ folder?: string; filename: string; text: string }> = [];
  const sceneSidecarMap = new Map<string, { images?: unknown; mangaNamePages?: unknown }>();
  const discoveredSceneFolders: string[] = [];

  // 5. Ideas (.md + .images.json)
  const ideaMdList: Array<{ folder?: string; filename: string; text: string }> = [];
  const ideaSidecarMap = new Map<string, unknown>();
  const discoveredIdeaFolders: string[] = [];

  // 6. Illustrations (.json + .images.json)
  const illustMetaList: Array<{
    folder?: string;
    filename: string;
    data: Partial<IllustrationAssetData>;
  }> = [];
  const illustSidecarMap = new Map<string, unknown>();
  const discoveredIllustFolders: string[] = [];

  const folderKey = (folder: string | undefined, fileName: string) =>
    `${(folder ?? '').toLowerCase()}::${fileName.toLowerCase()}`;

  for (const [relPath, bytes] of relativeFiles.entries()) {
    const parts = relPath.split('/');
    if (parts.length < 2 || parts.length > 3) continue;

    const topDir = parts[0];
    const subFolderRaw = parts.length === 3 ? parts[1] : undefined;
    const fileName = parts[parts.length - 1];
    const lowerName = fileName.toLowerCase();

    if (topDir === 'characters') {
      if (!lowerName.endsWith('.json')) continue;
      const folder = subFolderRaw ? sanitizeCharacterFolderName(subFolderRaw) : undefined;
      if (subFolderRaw && !folder) continue;
      if (folder) discoveredCharFolders.push(folder);

      const parsed = safeParseJson<CharacterData>(strFromU8(bytes));
      if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
        characters.push({ ...parsed, folder, filename: fileName });
      } else {
        warnings.push(`読み込みスキップ: ${relPath}`);
      }
      continue;
    }

    if (topDir === 'world') {
      if (!lowerName.endsWith('.json')) continue;
      const folder = subFolderRaw ? sanitizeWorldFolderName(subFolderRaw) : undefined;
      if (subFolderRaw && !folder) continue;
      if (folder) discoveredWorldFolders.push(folder);

      const parsed = safeParseJson<WorldSettingData>(strFromU8(bytes));
      if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
        worldSettings.push({ ...parsed, folder, filename: fileName });
      } else {
        warnings.push(`読み込みスキップ: ${relPath}`);
      }
      continue;
    }

    if (topDir === 'plots') {
      if (parts.length !== 2 || !lowerName.endsWith('.json')) continue;
      const parsed = safeParseJson<PlotData>(strFromU8(bytes));
      if (parsed && typeof parsed === 'object' && typeof parsed.plotId === 'string') {
        plots.push({ ...parsed, filename: fileName });
      } else {
        warnings.push(`読み込みスキップ: ${relPath}`);
      }
      continue;
    }

    if (topDir === 'scenes') {
      const folder = subFolderRaw ? sanitizeSceneFolderName(subFolderRaw) : undefined;
      if (subFolderRaw && !folder) continue;
      if (folder) discoveredSceneFolders.push(folder);

      if (lowerName.endsWith('.md')) {
        sceneMdList.push({ folder, filename: fileName, text: strFromU8(bytes) });
      } else if (lowerName.endsWith('.images.json')) {
        const parsed = safeParseJson<
          { sceneId?: string; images?: unknown; mangaNamePages?: unknown } | unknown[]
        >(strFromU8(bytes));
        const expectedMdName = fileName.replace(/\.images\.json$/i, '.md');
        if (Array.isArray(parsed)) {
          sceneSidecarMap.set(folderKey(folder, expectedMdName), { images: parsed });
        } else if (parsed && typeof parsed === 'object') {
          sceneSidecarMap.set(folderKey(folder, expectedMdName), {
            images: parsed.images,
            mangaNamePages: parsed.mangaNamePages,
          });
        } else {
          warnings.push(`画像データの読み込みスキップ: ${relPath}`);
        }
      }
      continue;
    }

    if (topDir === 'ideas') {
      const folder = subFolderRaw ? sanitizeIdeaFolderName(subFolderRaw) : undefined;
      if (subFolderRaw && !folder) continue;
      if (folder) discoveredIdeaFolders.push(folder);

      if (lowerName.endsWith('.md')) {
        ideaMdList.push({ folder, filename: fileName, text: strFromU8(bytes) });
      } else if (lowerName.endsWith('.images.json')) {
        const parsed = safeParseJson<unknown>(strFromU8(bytes));
        const rawImgs = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object'
            ? (parsed as Record<string, unknown>).images
            : undefined;
        if (Array.isArray(rawImgs)) {
          const expectedMdName = fileName.replace(/\.images\.json$/i, '.md');
          ideaSidecarMap.set(folderKey(folder, expectedMdName), rawImgs);
        } else {
          warnings.push(`アイディア画像の読み込みスキップ: ${relPath}`);
        }
      }
      continue;
    }

    if (topDir === 'illustrations') {
      const folder = subFolderRaw ? sanitizeIllustrationFolderName(subFolderRaw) : undefined;
      if (subFolderRaw && !folder) continue;
      if (folder) discoveredIllustFolders.push(folder);

      if (lowerName.endsWith('.images.json')) {
        const parsed = safeParseJson<unknown>(strFromU8(bytes));
        const rawImgs = Array.isArray(parsed)
          ? parsed
          : parsed && typeof parsed === 'object'
            ? (parsed as Record<string, unknown>).images
            : undefined;
        if (Array.isArray(rawImgs)) {
          const expectedJsonName = fileName.replace(/\.images\.json$/i, '.json');
          illustSidecarMap.set(folderKey(folder, expectedJsonName), rawImgs);
        } else {
          warnings.push(`イラスト画像の読み込みスキップ: ${relPath}`);
        }
      } else if (lowerName.endsWith('.json')) {
        const parsed = safeParseJson<Partial<IllustrationAssetData>>(strFromU8(bytes));
        if (parsed && typeof parsed === 'object') {
          illustMetaList.push({ folder, filename: fileName, data: parsed });
        } else {
          warnings.push(`読み込みスキップ: ${relPath}`);
        }
      }
    }
  }

  characters.sort((a, b) =>
    getCharacterRelativePath(a).localeCompare(getCharacterRelativePath(b), 'ja')
  );
  worldSettings.sort((a, b) =>
    getWorldRelativePath(a).localeCompare(getWorldRelativePath(b), 'ja')
  );
  plots.sort((a, b) => getPlotFilename(a).localeCompare(getPlotFilename(b), 'ja'));

  const scenes: SceneData[] = [];
  for (const item of sceneMdList) {
    try {
      const parsedScene = parseSceneMarkdown(item.filename, item.text);
      const sidecar = sceneSidecarMap.get(folderKey(item.folder, item.filename));
      const normalizedImgs = normalizeReferenceImages(sidecar?.images, MAX_SCENE_IMAGES);
      const normalizedNames = normalizeMangaNamePages(sidecar?.mangaNamePages);
      scenes.push({
        ...parsedScene,
        folder: item.folder,
        ...(normalizedImgs ? { images: normalizedImgs } : {}),
        ...(normalizedNames ? { mangaNamePages: normalizedNames } : {}),
      });
    } catch {
      warnings.push(
        `シーン読み込みスキップ: scenes/${item.folder ? `${item.folder}/` : ''}${item.filename}`
      );
    }
  }
  scenes.sort((a, b) => getSceneRelativePath(a).localeCompare(getSceneRelativePath(b), 'ja'));

  const ideas: IdeaNoteData[] = [];
  for (const item of ideaMdList) {
    try {
      const parsedIdea = parseIdeaMarkdown(item.filename, item.text);
      const rawImgs = ideaSidecarMap.get(folderKey(item.folder, item.filename));
      const normalizedImgs = normalizeReferenceImages(rawImgs, MAX_IDEA_IMAGES);
      ideas.push({
        ...parsedIdea,
        folder: item.folder,
        filename: item.filename,
        ...(normalizedImgs ? { images: normalizedImgs } : {}),
      });
    } catch {
      warnings.push(
        `アイディア読み込みスキップ: ideas/${item.folder ? `${item.folder}/` : ''}${item.filename}`
      );
    }
  }
  ideas.sort((a, b) => getIdeaRelativePath(a).localeCompare(getIdeaRelativePath(b), 'ja'));

  const illustrations: IllustrationAssetData[] = [];
  for (const item of illustMetaList) {
    const stem = item.filename.replace(/\.json$/i, '') || 'illust';
    const sidecarImgs = illustSidecarMap.get(folderKey(item.folder, item.filename));
    const combinedImages = sidecarImgs ?? item.data.images;
    illustrations.push(
      normalizeIllustrationAssetData(
        { ...item.data, images: combinedImages as IllustrationAssetData['images'] },
        stem,
        item.filename,
        item.folder
      )
    );
  }
  illustrations.sort((a, b) =>
    getIllustrationRelativePath(a).localeCompare(getIllustrationRelativePath(b), 'ja')
  );

  const mergedCharFolders = Array.from(
    new Set([
      ...(project.characterFolders ?? []).map(sanitizeCharacterFolderName).filter(Boolean),
      ...discoveredCharFolders,
    ])
  );
  const mergedWorldFolders =
    Array.isArray(project.worldFolders) || discoveredWorldFolders.length > 0
      ? Array.from(
          new Set([
            ...(project.worldFolders ?? []).map(sanitizeWorldFolderName).filter(Boolean),
            ...discoveredWorldFolders,
          ])
        )
      : undefined;
  const mergedSceneFolders = Array.from(
    new Set([
      ...(project.sceneFolders ?? []).map(sanitizeSceneFolderName).filter(Boolean),
      ...discoveredSceneFolders,
    ])
  );
  const mergedIdeaFolders = Array.from(
    new Set([
      ...(project.ideaFolders ?? []).map(sanitizeIdeaFolderName).filter(Boolean),
      ...discoveredIdeaFolders,
    ])
  );
  const mergedIllustFolders = Array.from(
    new Set([
      ...(project.illustrationFolders ?? []).map(sanitizeIllustrationFolderName).filter(Boolean),
      ...discoveredIllustFolders,
    ])
  );

  const workspace = normalizeWorkspace({
    project: {
      ...project,
      ideaFolders: mergedIdeaFolders,
      characterFolders: mergedCharFolders,
      ...(mergedWorldFolders !== undefined ? { worldFolders: mergedWorldFolders } : {}),
      sceneFolders: mergedSceneFolders,
      illustrationFolders: mergedIllustFolders,
    },
    ideas,
    characters,
    worldSettings,
    plots,
    scenes,
    illustrations,
  });

  return {
    format: 'zip',
    filename,
    fileSizeBytes: zipBytes.byteLength,
    projectTitle: workspace.project.title,
    activeMode: workspace.project.activeMode,
    exportedAt,
    sourceApp,
    counts: countWorkspaceAssets(workspace),
    warnings,
    workspace,
  };
}

function isLikelyWorkspaceObject(value: unknown): value is ScenarioWorkspace {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (!obj.project || typeof obj.project !== 'object' || Array.isArray(obj.project)) {
    return false;
  }
  const proj = obj.project as Record<string, unknown>;
  const hasTitle = typeof proj.title === 'string' && proj.title.trim().length > 0;
  const hasCollections =
    Array.isArray(obj.scenes) ||
    Array.isArray(obj.characters) ||
    Array.isArray(obj.plots) ||
    Array.isArray(obj.ideas);
  return hasTitle && hasCollections;
}

export function parseWorkspaceFromJsonText(
  text: string,
  filename = 'backup.json',
  fileSizeBytes?: number
): ParsedBackupPackage {
  const byteSize = fileSizeBytes ?? strToU8(text).byteLength;
  if (byteSize > MAX_BACKUP_FILE_BYTES) {
    throw new Error('ファイルサイズが上限（150 MB）を超えています。');
  }

  const parsed = safeParseJson<Record<string, unknown>>(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('JSON として読み込めませんでした。ファイル形式を確認してください。');
  }

  let rawWorkspace: ScenarioWorkspace | null = null;
  let format: BackupDetectedFormat = 'json-workspace';
  let exportedAt: string | undefined;
  let sourceApp: string | undefined;

  if (parsed.workspace && isLikelyWorkspaceObject(parsed.workspace)) {
    rawWorkspace = parsed.workspace;
    if (parsed.format === BACKUP_JSON_FORMAT_ID) {
      format = 'json-backup';
      if (typeof parsed.exportedAt === 'string') exportedAt = parsed.exportedAt;
      if (typeof parsed.app === 'string') sourceApp = parsed.app;
    } else {
      format = 'json-snapshot';
      if (typeof parsed.createdAt === 'string') exportedAt = parsed.createdAt;
      else if (typeof parsed.exportedAt === 'string') exportedAt = parsed.exportedAt;
      if (typeof parsed.app === 'string') sourceApp = parsed.app;
    }
  } else if (isLikelyWorkspaceObject(parsed)) {
    rawWorkspace = parsed;
    format = 'json-workspace';
  } else {
    if (Array.isArray(parsed.chapters) && typeof parsed.title === 'string') {
      throw new Error(
        'project.json 単体ファイルです。プロジェクト丸ごとを読み込む場合は、フォルダ全体を圧縮した .zip または .foliocraft.json / snapshot_*.json を選択してください。'
      );
    }
    throw new Error(
      'FolioCraft のバックアップ JSON 形式として認識できませんでした。.zip / .foliocraft.json / snapshot_*.json を選択してください。'
    );
  }

  const workspace = normalizeWorkspace(rawWorkspace);

  return {
    format,
    filename,
    fileSizeBytes: byteSize,
    projectTitle: workspace.project.title,
    activeMode: workspace.project.activeMode,
    exportedAt,
    sourceApp,
    counts: countWorkspaceAssets(workspace),
    warnings: [],
    workspace,
  };
}

export async function parseWorkspaceBackupFile(file: {
  name: string;
  size?: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}): Promise<ParsedBackupPackage> {
  if (typeof file.size === 'number' && file.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('ファイルサイズが上限（150 MB）を超えています。');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    throw new Error('選択されたファイルが空です。');
  }

  const lowerName = file.name.toLowerCase();
  const looksLikeZip = isZipMagicHeader(bytes) || lowerName.endsWith('.zip');
  if (looksLikeZip) {
    return parseWorkspaceFromZipBytes(bytes, file.name);
  }

  const text = strFromU8(bytes);
  return parseWorkspaceFromJsonText(text, file.name, bytes.byteLength);
}

/**
 * Triggers a browser file download with delayed ObjectURL revocation
 * so iOS / iPadOS Safari does not abort large Blob downloads prematurely.
 */
export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);
}

export function canShareBackupFiles(): boolean {
  if (typeof navigator === 'undefined') return false;
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

export async function shareBackupBlob(
  filename: string,
  blob: Blob,
  title: string
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareBackupFiles()) return 'unsupported';
  try {
    const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    if (!navigator.canShare({ files: [file] })) {
      return 'unsupported';
    }
    await navigator.share({
      title,
      files: [file],
    });
    return 'shared';
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}
