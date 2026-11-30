import {
  DEFAULT_WORLD_FOLDERS,
  STANDARD_CHARACTER_CATEGORIES,
  type CharacterData,
  type CharacterRelation,
  type CustomCommonFieldTemplate,
  type DualProfileFieldDef,
  type HistorySnapshot,
  type HistorySnapshotReason,
  type IdeaNoteData,
  type IllustrationAssetData,
  type PlotData,
  type ProjectData,
  type ScenarioWorkspace,
  type SceneData,
  type StorageMode,
  type WorldCustomField,
  type WorldSettingData,
} from '../types/scenario';
import { INITIAL_WORKSPACE } from '../data/initialProject';
import {
  MAX_IDEA_IMAGES,
  MAX_ILLUSTRATION_IMAGES,
  MAX_SCENE_IMAGES,
  normalizeReferenceImages,
} from './imageUtils';
import { normalizeMangaNamePages } from './mangaNameUtils';
import {
  normalizeIdeaKind,
  normalizeIdeaStatus,
  normalizeIdeaTags,
  normalizeIllustrationSpec,
  parseIdeaMarkdown,
  serializeIdeaMarkdown,
} from './ideaUtils';
import { normalizeIllustrationAssetData } from './illustrationUtils';
import { parseSceneMarkdown, serializeSceneMarkdown } from './scenarioEngine';
import {
  blobToDataUrl,
  collectMediaRefsFromWorkspace,
  countWorkspaceMedia,
  dehydrateWorkspaceMedia,
  hydrateWorkspaceMedia,
  type StoredMediaBlobRecord,
} from './mediaBlobStore';

const DB_NAME = 'kotonoha-scenario-db';
const DB_VERSION = 2;
const STORE_NAME = 'workspace';
const META_STORE_NAME = 'app_meta';
const PROJECTS_STORE_NAME = 'projects';
const PROJECT_HISTORY_STORE_NAME = 'project_history';
const MEDIA_BLOBS_STORE_NAME = 'media_blobs';

const WORKSPACE_KEY = 'current_project';
const DIR_HANDLE_KEY = 'connected_directory_handle';
const HISTORY_KEY = 'history_snapshots';
const META_ACTIVE_PROJECT_KEY = 'active_project_id';
const META_MIGRATED_V2_KEY = 'migrated_v2';

const LS_FALLBACK_KEY = 'kotonoha_scenario_workspace_v1';
const LS_HISTORY_FALLBACK_KEY = 'kotonoha_scenario_history_v1';

export const HISTORY_DIR_NAME = 'history';
export const MAX_HISTORY_SNAPSHOTS = 5;
export const AUTO_SNAPSHOT_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

export interface LocalProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
  createdAt: string;
  sceneCount: number;
  characterCount: number;
  plotCount: number;
  ideaCount: number;
  illustrationCount: number;
  imageCount: number;
  mangaNamePageCount: number;
}

interface StoredLocalProjectRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  sceneCount: number;
  characterCount: number;
  plotCount: number;
  ideaCount: number;
  illustrationCount: number;
  imageCount: number;
  mangaNamePageCount: number;
  workspace: ScenarioWorkspace;
}

interface StoredProjectHistoryRecord {
  projectId: string;
  snapshots: HistorySnapshot[];
}

export interface StorageDiagnostics {
  usageBytes: number | null;
  quotaBytes: number | null;
  usageRatio: number | null;
  persisted: boolean | null;
  persistSupported: boolean;
  mediaBlobCount: number;
  mediaTotalBytes: number;
  projectCount: number;
}

export class StorageWriteError extends Error {
  readonly isQuotaExceeded: boolean;

  constructor(message: string, isQuotaExceeded = false, cause?: unknown) {
    super(message);
    this.name = 'StorageWriteError';
    this.isQuotaExceeded = isQuotaExceeded;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof StorageWriteError) return err.isQuotaExceeded;
  if (err instanceof DOMException) {
    return (
      err.name === 'QuotaExceededError' ||
      err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      err.code === 22 ||
      err.code === 1014
    );
  }
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: unknown }).name);
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  }
  return false;
}

export function formatStorageErrorMessage(err: unknown): string {
  if (err instanceof StorageWriteError) return err.message;
  if (isQuotaExceededError(err)) {
    return '端末の保存容量が不足しているため保存できませんでした。不要なプロジェクトや履歴・画像を整理するか、バックアップを書き出してください。';
  }
  const detail = err instanceof Error && err.message ? `（${err.message}）` : '';
  return `端末への保存に失敗しました${detail}。バックアップ書き出しをおすすめします。`;
}

export interface FSFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string | Blob | ArrayBuffer | ArrayBufferView): Promise<void>;
    close(): Promise<void>;
  }>;
}

export interface FSDirectoryHandle {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FSDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FSFileHandle>;
  removeEntry?(name: string, options?: { recursive?: boolean }): Promise<void>;
  values(): AsyncIterableIterator<FSFileHandle | FSDirectoryHandle>;
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FSDirectoryHandle>;
  }
}

export interface StorageLoadResult {
  workspace: ScenarioWorkspace;
  storageMode: StorageMode;
  activeProjectId: string;
  projects: LocalProjectSummary[];
  directoryName?: string;
  pendingReconnectDirectoryName?: string;
}

export interface DirectoryConnectResult {
  status: 'connected' | 'needs-init-choice' | 'cancelled' | 'fallback';
  handle?: FSDirectoryHandle;
  loadedWorkspace?: ScenarioWorkspace;
  message: string;
}

export interface ParentDirectoryPickResult {
  status: 'picked' | 'cancelled' | 'unsupported' | 'restricted';
  handle?: FSDirectoryHandle;
  message?: string;
}

const WINDOWS_RESERVED_NAME_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_SAFE_JSON_CHARS = 50 * 1024 * 1024; // 50MB safety ceiling
const DANGEROUS_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizePathSegment(raw?: string): string {
  const cleaned = (raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/^\.+/, '')
    .replace(/[. ]+$/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '..') return '';
  if (WINDOWS_RESERVED_NAME_RE.test(cleaned)) return '';
  return cleaned.slice(0, 120);
}

export function sanitizeFilename(
  raw: string | undefined,
  fallbackStem: string,
  extension: '.json' | '.md'
): string {
  const extLower = extension.toLowerCase();
  const safeFallbackStem = sanitizePathSegment(fallbackStem) || 'untitled';
  const trimmed = (raw ?? '').trim();
  const strippedExt = trimmed.toLowerCase().endsWith(extLower)
    ? trimmed.slice(0, -extension.length)
    : trimmed;
  const stem = sanitizePathSegment(strippedExt) || safeFallbackStem;
  return `${stem}${extension}`;
}

function safeJsonParse<T>(text: string): T | null {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_SAFE_JSON_CHARS) {
    return null;
  }
  try {
    return JSON.parse(text, (key, value) => {
      if (DANGEROUS_JSON_KEYS.has(key)) return undefined;
      return value;
    }) as T;
  } catch {
    return null;
  }
}

export function sanitizeProjectFolderName(name?: string): string {
  return sanitizePathSegment(name);
}

export function sanitizeCharacterFolderName(folder?: string): string {
  return sanitizePathSegment(folder);
}

export function getCharacterFilename(char: CharacterData): string {
  return sanitizeFilename(char.filename, char.id, '.json');
}

export function getCharacterRelativePath(char: CharacterData): string {
  const folder = sanitizeCharacterFolderName(char.folder);
  const fname = getCharacterFilename(char);
  return folder ? `${folder}/${fname}` : fname;
}

export function getPlotFilename(plot: PlotData): string {
  return sanitizeFilename(plot.filename, plot.plotId, '.json');
}

export function sanitizeSceneFolderName(folder?: string): string {
  return sanitizePathSegment(folder);
}

export function getSceneFilename(scene: SceneData): string {
  return sanitizeFilename(scene.filename, scene.sceneId, '.md');
}

export function getSceneImagesSidecarFilename(scene: SceneData): string {
  const mdName = getSceneFilename(scene);
  return mdName.replace(/\.md$/i, '.images.json');
}

export function getSceneRelativePath(scene: SceneData): string {
  const folder = sanitizeSceneFolderName(scene.folder);
  const fname = getSceneFilename(scene);
  return folder ? `${folder}/${fname}` : fname;
}

export function sanitizeWorldFolderName(folder?: string): string {
  return sanitizePathSegment(folder);
}

export function getWorldFilename(item: WorldSettingData): string {
  return sanitizeFilename(item.filename, item.id, '.json');
}

export function sanitizeIdeaFolderName(folder?: string): string {
  return sanitizePathSegment(folder);
}

export function getIdeaFilename(idea: IdeaNoteData): string {
  return sanitizeFilename(idea.filename, idea.id, '.md');
}

export function getIdeaImagesSidecarFilename(idea: IdeaNoteData): string {
  const mdName = getIdeaFilename(idea);
  return mdName.replace(/\.md$/i, '.images.json');
}

export function getIdeaRelativePath(idea: IdeaNoteData): string {
  const folder = sanitizeIdeaFolderName(idea.folder);
  const fname = getIdeaFilename(idea);
  return folder ? `${folder}/${fname}` : fname;
}

export function getWorldRelativePath(item: WorldSettingData): string {
  const folder = sanitizeWorldFolderName(item.folder);
  const fname = getWorldFilename(item);
  return folder ? `${folder}/${fname}` : fname;
}

export function sanitizeIllustrationFolderName(folder?: string): string {
  return sanitizePathSegment(folder);
}

export function getIllustrationFilename(item: Pick<IllustrationAssetData, 'id' | 'filename'>): string {
  const raw = sanitizeFilename(item.filename, item.id, '.json');
  if (raw.toLowerCase().endsWith('.images.json')) {
    return raw.replace(/\.images\.json$/i, '.json');
  }
  return raw;
}

export function getIllustrationImagesSidecarFilename(
  item: Pick<IllustrationAssetData, 'id' | 'filename'>
): string {
  const jsonName = getIllustrationFilename(item);
  return jsonName.replace(/\.json$/i, '.images.json');
}

export function getIllustrationRelativePath(item: IllustrationAssetData): string {
  const folder = sanitizeIllustrationFolderName(item.folder);
  const fname = getIllustrationFilename(item);
  return folder ? `${folder}/${fname}` : fname;
}

export function canUseFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function normalizeWorkspace(raw: ScenarioWorkspace): ScenarioWorkspace {
  const seedById = new Map(INITIAL_WORKSPACE.characters.map((c) => [c.id, c]));
  const folderSet = new Set<string>();
  const orderedFolders: string[] = [];

  for (const f of raw.project?.characterFolders ?? []) {
    const clean = sanitizeCharacterFolderName(f);
    if (clean && !folderSet.has(clean)) {
      folderSet.add(clean);
      orderedFolders.push(clean);
    }
  }

  const normalizedCharactersRaw = (raw.characters ?? []).map((c) => {
    const seed = seedById.get(c.id);
    const gen = c.profiles?.general ?? {};
    const cleanFolder = sanitizeCharacterFolderName(c.folder);
    if (cleanFolder && !folderSet.has(cleanFolder)) {
      folderSet.add(cleanFolder);
      orderedFolders.push(cleanFolder);
    }

    const normalizedRelations: CharacterRelation[] = [];
    const seenTargetIds = new Set<string>();
    if (Array.isArray(c.relations)) {
      for (const rel of c.relations) {
        const tid = typeof rel?.targetCharacterId === 'string' ? rel.targetCharacterId.trim() : '';
        if (!tid || tid === c.id || seenTargetIds.has(tid)) continue;
        seenTargetIds.add(tid);
        normalizedRelations.push({
          targetCharacterId: tid,
          callPartner: typeof rel.callPartner === 'string' ? rel.callPartner : '',
          relationship: typeof rel.relationship === 'string' ? rel.relationship : '',
          ...(rel.enableAdultOverride ? { enableAdultOverride: true } : {}),
          ...(typeof rel.adultCallPartner === 'string' && rel.adultCallPartner !== ''
            ? { adultCallPartner: rel.adultCallPartner }
            : {}),
          ...(typeof rel.adultRelationship === 'string' && rel.adultRelationship !== ''
            ? { adultRelationship: rel.adultRelationship }
            : {}),
        });
      }
    }

    const normalizedCustomCommonFields = Array.isArray(c.customCommonFields)
      ? c.customCommonFields.map((f) => ({
          key: f.key,
          label: f.label,
          value: typeof f.value === 'string' ? f.value : '',
          multiline: Boolean(f.multiline),
          category:
            typeof f.category === 'string' && f.category.trim() ? f.category.trim() : undefined,
        }))
      : [];

    const normalizedImages = normalizeReferenceImages(c.images);

    return {
      ...c,
      filename: getCharacterFilename(c),
      folder: cleanFolder || undefined,
      images: normalizedImages,
      relations: normalizedRelations,
      customCommonFields: normalizedCustomCommonFields,
      commonFieldLabels: {},
      hiddenCommonFields: [],
      dualFields: Array.isArray(c.dualFields) ? c.dualFields : [],
      profiles: {
        general: c.profiles?.general ?? {},
        adult: c.profiles?.adult ?? {},
      },
      lockedFields: Array.isArray(c.lockedFields) ? c.lockedFields : [],
      common: {
        ...c.common,
        ageDisplay: c.common?.ageDisplay ?? gen.ageDisplay ?? seed?.common.ageDisplay ?? '',
        gender: c.common?.gender ?? gen.gender ?? seed?.common.gender ?? '',
        occupation: c.common?.occupation ?? gen.occupation ?? seed?.common.occupation ?? '',
        affiliation: c.common?.affiliation ?? gen.affiliation ?? seed?.common.affiliation ?? '',
        roleTitle: c.common?.roleTitle ?? gen.roleTitle ?? seed?.common.roleTitle ?? '',
        relationship: c.common?.relationship ?? gen.relationship ?? '',
        callPartner: c.common?.callPartner ?? gen.callPartner ?? '',
        secondPerson:
          c.common?.secondPerson ?? gen.secondPerson ?? seed?.common.secondPerson ?? '',
        speechStyle:
          c.common?.speechStyle ?? gen.speechStyle ?? seed?.common.speechStyle ?? '',
        costume:
          c.common?.costume ??
          c.common?.costumeId ??
          gen.costume ??
          gen.costumeId ??
          seed?.common.costume ??
          '',
        height: c.common?.height ?? seed?.common.height ?? '',
        weight: c.common?.weight ?? seed?.common.weight ?? '',
        bodyType: c.common?.bodyType ?? seed?.common.bodyType ?? '',
        hairstyle: c.common?.hairstyle ?? seed?.common.hairstyle ?? '',
        facialFeatures: c.common?.facialFeatures ?? seed?.common.facialFeatures ?? '',
        posture: c.common?.posture ?? seed?.common.posture ?? '',
        hobbies: c.common?.hobbies ?? seed?.common.hobbies ?? '',
        skills: c.common?.skills ?? seed?.common.skills ?? '',
        specialAbilities: c.common?.specialAbilities ?? seed?.common.specialAbilities ?? '',
        weaknesses: c.common?.weaknesses ?? seed?.common.weaknesses ?? '',
      },
    };
  });

  const rawCharacterOrder = Array.isArray(raw.project?.characterOrder)
    ? raw.project.characterOrder
    : [];
  const characterOrderMap = new Map<string, number>();
  rawCharacterOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !characterOrderMap.has(id)) {
      characterOrderMap.set(id, idx);
    }
  });

  const normalizedCharacters = [...normalizedCharactersRaw].sort((a, b) => {
    const idxA = characterOrderMap.get(a.id);
    const idxB = characterOrderMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedCharacterOrder = normalizedCharacters.map((c) => c.id);

  const sceneFolderSet = new Set<string>();
  const orderedSceneFolders: string[] = [];

  for (const f of raw.project?.sceneFolders ?? []) {
    const clean = sanitizeSceneFolderName(f);
    if (clean && !sceneFolderSet.has(clean)) {
      sceneFolderSet.add(clean);
      orderedSceneFolders.push(clean);
    }
  }

  const normalizedScenesRaw = (raw.scenes ?? []).map((s) => {
    const cleanFolder = sanitizeSceneFolderName(s.folder);
    if (cleanFolder && !sceneFolderSet.has(cleanFolder)) {
      sceneFolderSet.add(cleanFolder);
      orderedSceneFolders.push(cleanFolder);
    }
    const normalizedSceneTags = normalizeIdeaTags(s.tags);
    return {
      ...s,
      filename: getSceneFilename(s),
      folder: cleanFolder || undefined,
      characters: Array.isArray(s.characters) ? s.characters : [],
      tags: normalizedSceneTags.length > 0 ? normalizedSceneTags : undefined,
      images: normalizeReferenceImages(s.images, MAX_SCENE_IMAGES),
      mangaNamePages: normalizeMangaNamePages(s.mangaNamePages),
      format: s.format === 'manga' ? ('manga' as const) : undefined,
      mangaBinding:
        s.mangaBinding === 'ltr'
          ? ('ltr' as const)
          : s.mangaBinding === 'rtl'
            ? ('rtl' as const)
            : undefined,
      mangaStartPage:
        typeof s.mangaStartPage === 'number' && Number.isFinite(s.mangaStartPage) && s.mangaStartPage >= 1
          ? Math.floor(s.mangaStartPage)
          : undefined,
    };
  });

  const rawSceneOrder = Array.isArray(raw.project?.sceneOrder) ? raw.project.sceneOrder : [];
  const sceneOrderMap = new Map<string, number>();
  rawSceneOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !sceneOrderMap.has(id)) {
      sceneOrderMap.set(id, idx);
    }
  });

  const normalizedScenes = [...normalizedScenesRaw].sort((a, b) => {
    const idxA = sceneOrderMap.get(a.sceneId);
    const idxB = sceneOrderMap.get(b.sceneId);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedSceneOrder = normalizedScenes.map((s) => s.sceneId);

  const normalizedPlotsRaw = (raw.plots ?? []).map((p) => {
    const cleanLinkedFolder = sanitizeSceneFolderName(p.linkedSceneFolder);
    if (cleanLinkedFolder && !sceneFolderSet.has(cleanLinkedFolder)) {
      sceneFolderSet.add(cleanLinkedFolder);
      orderedSceneFolders.push(cleanLinkedFolder);
    }
    return {
      ...p,
      filename: getPlotFilename(p),
      scope: p.scope ?? (p.chapterId ? 'chapter' : 'subplot'),
      linkedSceneFolder: cleanLinkedFolder || undefined,
      cards: Array.isArray(p.cards) ? p.cards : [],
    };
  });

  const rawPlotOrder = Array.isArray(raw.project?.plotOrder) ? raw.project.plotOrder : [];
  const plotOrderMap = new Map<string, number>();
  rawPlotOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !plotOrderMap.has(id)) {
      plotOrderMap.set(id, idx);
    }
  });

  const normalizedPlots = [...normalizedPlotsRaw].sort((a, b) => {
    const idxA = plotOrderMap.get(a.plotId);
    const idxB = plotOrderMap.get(b.plotId);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedPlotOrder = normalizedPlots.map((p) => p.plotId);

  const normalizedDefaultCommonFields: CustomCommonFieldTemplate[] = [];
  const seenDefaultCommonKeys = new Set<string>();
  for (const item of raw.project?.defaultCustomCommonFields ?? []) {
    const key = typeof item?.key === 'string' ? item.key.trim() : '';
    const label = typeof item?.label === 'string' ? item.label.trim() : '';
    const category =
      typeof item?.category === 'string' && item.category.trim()
        ? item.category.trim()
        : undefined;
    if (key && label && !seenDefaultCommonKeys.has(key)) {
      seenDefaultCommonKeys.add(key);
      normalizedDefaultCommonFields.push({
        key,
        label,
        multiline: Boolean(item.multiline),
        category,
      });
    }
  }

  const normalizedDefaultDualFields: DualProfileFieldDef[] = [];
  const seenDefaultDualKeys = new Set<string>();
  for (const item of raw.project?.defaultDualFields ?? []) {
    const key = typeof item?.key === 'string' ? item.key.trim() : '';
    const label = typeof item?.label === 'string' ? item.label.trim() : '';
    if (key && label && !seenDefaultDualKeys.has(key)) {
      seenDefaultDualKeys.add(key);
      normalizedDefaultDualFields.push({
        key,
        label,
        multiline: Boolean(item.multiline),
      });
    }
  }

  const normalizedFieldMultiline: Record<string, boolean> = {};
  if (
    raw.project?.characterFieldMultiline &&
    typeof raw.project.characterFieldMultiline === 'object'
  ) {
    for (const [rawKey, rawVal] of Object.entries(raw.project.characterFieldMultiline)) {
      const key = rawKey.trim();
      if (key && typeof rawVal === 'boolean') {
        normalizedFieldMultiline[key] = rawVal;
      }
    }
  }

  const standardCategorySet = new Set<string>(STANDARD_CHARACTER_CATEGORIES);
  const customCategorySet = new Set<string>();
  const normalizedCustomCategories: string[] = [];
  const registerCustomCat = (rawCat?: string) => {
    const clean = typeof rawCat === 'string' ? rawCat.trim() : '';
    if (!clean || standardCategorySet.has(clean) || customCategorySet.has(clean)) return;
    customCategorySet.add(clean);
    normalizedCustomCategories.push(clean);
  };
  for (const cat of raw.project?.customCharacterCategories ?? []) {
    registerCustomCat(cat);
  }
  for (const tpl of normalizedDefaultCommonFields) {
    registerCustomCat(tpl.category);
  }
  for (const char of normalizedCharacters) {
    for (const cf of char.customCommonFields ?? []) {
      registerCustomCat(cf.category);
    }
  }

  // Normalize world settings & folders (default to 舞台設定 / アイテム設定 when project.worldFolders is unset)
  const worldFolderSet = new Set<string>();
  const orderedWorldFolders: string[] = [];
  const rawWorldFolders = Array.isArray(raw.project?.worldFolders)
    ? raw.project.worldFolders
    : [...DEFAULT_WORLD_FOLDERS];

  for (const f of rawWorldFolders) {
    const clean = sanitizeWorldFolderName(f);
    if (clean && !worldFolderSet.has(clean)) {
      worldFolderSet.add(clean);
      orderedWorldFolders.push(clean);
    }
  }

  const normalizedWorldRaw: WorldSettingData[] = (raw.worldSettings ?? []).map((w) => {
    const cleanFolder = sanitizeWorldFolderName(w.folder);
    if (cleanFolder && !worldFolderSet.has(cleanFolder)) {
      worldFolderSet.add(cleanFolder);
      orderedWorldFolders.push(cleanFolder);
    }

    const normalizedCustomFields: WorldCustomField[] = Array.isArray(w.customFields)
      ? w.customFields
          .filter((f) => typeof f?.key === 'string' && f.key.trim())
          .map((f) => ({
            key: f.key.trim(),
            label: typeof f.label === 'string' && f.label.trim() ? f.label.trim() : f.key.trim(),
            value: typeof f.value === 'string' ? f.value : '',
            multiline: Boolean(f.multiline),
          }))
      : [];

    const relatedCharacterIds = Array.isArray(w.relatedCharacterIds)
      ? Array.from(
          new Set(
            w.relatedCharacterIds
              .map((id) => (typeof id === 'string' ? id.trim() : ''))
              .filter(Boolean)
          )
        )
      : [];

    const adultNote = typeof w.adultNote === 'string' ? w.adultNote : '';
    const enableAdultNote = Boolean(w.enableAdultNote || adultNote.trim().length > 0);
    const normalizedImages = normalizeReferenceImages(w.images);
    const normalizedTags = normalizeIdeaTags(w.tags);

    return {
      id: w.id,
      filename: getWorldFilename(w),
      folder: cleanFolder || undefined,
      name: typeof w.name === 'string' ? w.name : w.id,
      ruby: typeof w.ruby === 'string' ? w.ruby : '',
      summary: typeof w.summary === 'string' ? w.summary : '',
      details: typeof w.details === 'string' ? w.details : '',
      images: normalizedImages,
      customFields: normalizedCustomFields,
      enableAdultNote,
      adultNote,
      relatedCharacterIds,
      ...(normalizedTags.length > 0 ? { tags: normalizedTags } : {}),
    };
  });

  const rawWorldOrder = Array.isArray(raw.project?.worldOrder) ? raw.project.worldOrder : [];
  const worldOrderMap = new Map<string, number>();
  rawWorldOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !worldOrderMap.has(id)) {
      worldOrderMap.set(id, idx);
    }
  });

  const normalizedWorldSettings = [...normalizedWorldRaw].sort((a, b) => {
    const idxA = worldOrderMap.get(a.id);
    const idxB = worldOrderMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedWorldOrder = normalizedWorldSettings.map((w) => w.id);

  // Normalize idea folders & idea notes
  const rawIdeaFolders = Array.isArray(raw.project?.ideaFolders) ? raw.project.ideaFolders : [];
  const rawIdeas = Array.isArray(raw.ideas) ? raw.ideas : [];

  const ideaFolderSet = new Set<string>();
  const orderedIdeaFolders: string[] = [];
  for (const f of rawIdeaFolders) {
    const clean = sanitizeIdeaFolderName(typeof f === 'string' ? f : '');
    if (clean && !ideaFolderSet.has(clean)) {
      ideaFolderSet.add(clean);
      orderedIdeaFolders.push(clean);
    }
  }

  const seenIdeaIds = new Set<string>();
  const normalizedIdeasRaw: IdeaNoteData[] = [];
  rawIdeas.forEach((idea, index) => {
    if (!idea || typeof idea !== 'object') return;
    const rawId = typeof idea.id === 'string' && idea.id.trim() ? idea.id.trim() : `idea_${String(index + 1).padStart(2, '0')}`;
    let id = rawId;
    let suffix = 2;
    while (seenIdeaIds.has(id)) {
      id = `${rawId}_${suffix}`;
      suffix += 1;
    }
    seenIdeaIds.add(id);

    const cleanFolder = sanitizeIdeaFolderName(idea.folder);
    if (cleanFolder && !ideaFolderSet.has(cleanFolder)) {
      ideaFolderSet.add(cleanFolder);
      orderedIdeaFolders.push(cleanFolder);
    }

    const normalizedIllustration = normalizeIllustrationSpec(idea.illustration);
    const normalizedIdeaImages = normalizeReferenceImages(idea.images, MAX_IDEA_IMAGES);

    normalizedIdeasRaw.push({
      id,
      filename: getIdeaFilename({ ...idea, id }),
      folder: cleanFolder || undefined,
      kind: normalizeIdeaKind(idea.kind),
      title: typeof idea.title === 'string' && idea.title.trim() ? idea.title : '無題のアイディア',
      status: normalizeIdeaStatus(idea.status),
      tags: normalizeIdeaTags(idea.tags),
      body: typeof idea.body === 'string' ? idea.body : '',
      ...(normalizedIllustration ? { illustration: normalizedIllustration } : {}),
      ...(normalizedIdeaImages ? { images: normalizedIdeaImages } : {}),
      updatedAt: typeof idea.updatedAt === 'string' && idea.updatedAt.trim() ? idea.updatedAt : undefined,
    });
  });

  const rawIdeaOrder = Array.isArray(raw.project?.ideaOrder) ? raw.project.ideaOrder : [];
  const ideaOrderMap = new Map<string, number>();
  rawIdeaOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !ideaOrderMap.has(id)) {
      ideaOrderMap.set(id, idx);
    }
  });

  const normalizedIdeas = [...normalizedIdeasRaw].sort((a, b) => {
    const idxA = ideaOrderMap.get(a.id);
    const idxB = ideaOrderMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedIdeaOrder = normalizedIdeas.map((item) => item.id);

  // Normalize illustration folders & managed illustration assets
  const rawIllustrationFolders = Array.isArray(raw.project?.illustrationFolders)
    ? raw.project.illustrationFolders
    : [];
  const rawIllustrations = Array.isArray(raw.illustrations) ? raw.illustrations : [];

  const illustFolderSet = new Set<string>();
  const orderedIllustFolders: string[] = [];
  for (const f of rawIllustrationFolders) {
    const clean = sanitizeIllustrationFolderName(typeof f === 'string' ? f : '');
    if (clean && !illustFolderSet.has(clean)) {
      illustFolderSet.add(clean);
      orderedIllustFolders.push(clean);
    }
  }

  const seenIllustIds = new Set<string>();
  const seenIllustFilesByFolder = new Map<string, Set<string>>();
  const normalizedIllustrationsRaw: IllustrationAssetData[] = [];

  rawIllustrations.forEach((rawItem, index) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const baseId =
      typeof rawItem.id === 'string' && rawItem.id.trim()
        ? rawItem.id.trim()
        : `illust_${String(index + 1).padStart(2, '0')}`;
    let id = baseId;
    let suffix = 2;
    while (seenIllustIds.has(id)) {
      id = `${baseId}_${suffix}`;
      suffix += 1;
    }
    seenIllustIds.add(id);

    const cleanFolder = sanitizeIllustrationFolderName(rawItem.folder);
    if (cleanFolder && !illustFolderSet.has(cleanFolder)) {
      illustFolderSet.add(cleanFolder);
      orderedIllustFolders.push(cleanFolder);
    }

    const folderKey = cleanFolder || '__root__';
    let folderFiles = seenIllustFilesByFolder.get(folderKey);
    if (!folderFiles) {
      folderFiles = new Set<string>();
      seenIllustFilesByFolder.set(folderKey, folderFiles);
    }
    let filename = getIllustrationFilename({ id, filename: rawItem.filename });
    const stem = filename.replace(/\.json$/i, '');
    let fnSuffix = 2;
    while (folderFiles.has(filename.toLowerCase())) {
      filename = `${stem}_${fnSuffix}.json`;
      fnSuffix += 1;
    }
    folderFiles.add(filename.toLowerCase());

    normalizedIllustrationsRaw.push(
      normalizeIllustrationAssetData({ ...rawItem, id }, id, filename, cleanFolder || undefined)
    );
  });

  const rawIllustOrder = Array.isArray(raw.project?.illustrationOrder)
    ? raw.project.illustrationOrder
    : [];
  const illustOrderMap = new Map<string, number>();
  rawIllustOrder.forEach((id, idx) => {
    if (typeof id === 'string' && id && !illustOrderMap.has(id)) {
      illustOrderMap.set(id, idx);
    }
  });

  const normalizedIllustrations = [...normalizedIllustrationsRaw].sort((a, b) => {
    const idxA = illustOrderMap.get(a.id);
    const idxB = illustOrderMap.get(b.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
  const normalizedIllustOrder = normalizedIllustrations.map((item) => item.id);

  return {
    ...raw,
    project: {
      ...raw.project,
      ideaFolders: orderedIdeaFolders,
      characterFolders: orderedFolders,
      worldFolders: orderedWorldFolders,
      sceneFolders: orderedSceneFolders,
      illustrationFolders: orderedIllustFolders,
      ideaOrder: normalizedIdeaOrder,
      characterOrder: normalizedCharacterOrder,
      worldOrder: normalizedWorldOrder,
      plotOrder: normalizedPlotOrder,
      sceneOrder: normalizedSceneOrder,
      illustrationOrder: normalizedIllustOrder,
      defaultCustomCommonFields: normalizedDefaultCommonFields,
      defaultDualFields: normalizedDefaultDualFields,
      characterFieldMultiline: normalizedFieldMultiline,
      customCharacterCategories: normalizedCustomCategories,
    },
    ideas: normalizedIdeas,
    characters: normalizedCharacters,
    worldSettings: normalizedWorldSettings,
    plots: normalizedPlots,
    scenes: normalizedScenes,
    illustrations: normalizedIllustrations,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(META_STORE_NAME)) {
        db.createObjectStore(META_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(PROJECTS_STORE_NAME)) {
        db.createObjectStore(PROJECTS_STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(PROJECT_HISTORY_STORE_NAME)) {
        db.createObjectStore(PROJECT_HISTORY_STORE_NAME, { keyPath: 'projectId' });
      }
      if (!db.objectStoreNames.contains(MEDIA_BLOBS_STORE_NAME)) {
        db.createObjectStore(MEDIA_BLOBS_STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB open error'));
  });
}

function createLocalProjectId(): string {
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function buildProjectRecord(
  id: string,
  dehydratedWorkspace: ScenarioWorkspace,
  createdAt?: string
): StoredLocalProjectRecord {
  const now = new Date().toISOString();
  const { imageCount, mangaNamePageCount } = countWorkspaceMedia(dehydratedWorkspace);
  return {
    id,
    title: dehydratedWorkspace.project.title?.trim() || '無題のプロジェクト',
    createdAt: createdAt || now,
    updatedAt: now,
    sceneCount: dehydratedWorkspace.scenes.length,
    characterCount: dehydratedWorkspace.characters.length,
    plotCount: dehydratedWorkspace.plots.length,
    ideaCount: (dehydratedWorkspace.ideas ?? []).length,
    illustrationCount: (dehydratedWorkspace.illustrations ?? []).length,
    imageCount,
    mangaNamePageCount,
    workspace: dehydratedWorkspace,
  };
}

function toProjectSummary(record: StoredLocalProjectRecord): LocalProjectSummary {
  return {
    id: record.id,
    title: record.title,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    sceneCount: record.sceneCount,
    characterCount: record.characterCount,
    plotCount: record.plotCount,
    ideaCount: record.ideaCount,
    illustrationCount: record.illustrationCount,
    imageCount: record.imageCount,
    mangaNamePageCount: record.mangaNamePageCount,
  };
}

function sortProjectSummaries(list: LocalProjectSummary[]): LocalProjectSummary[] {
  return [...list].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

async function idbGetFromStore<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openDatabase();
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbGetAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  try {
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[] | undefined) ?? []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function idbSetInStore<T>(storeName: string, value: T, key?: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = key !== undefined ? store.put(value, key) : store.put(value);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB write error'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction error'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  return idbGetFromStore<T>(STORE_NAME, key);
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  await idbSetInStore<T>(STORE_NAME, value, key);
}

async function idbDelete(key: string): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

async function hydrateWorkspaceFromIdb(rawWorkspace: ScenarioWorkspace): Promise<ScenarioWorkspace> {
  const refs = collectMediaRefsFromWorkspace(rawWorkspace);
  if (refs.size === 0) {
    return normalizeWorkspace(rawWorkspace);
  }

  const db = await openDatabase();
  const records: StoredMediaBlobRecord[] = [];
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_BLOBS_STORE_NAME, 'readonly');
      const store = tx.objectStore(MEDIA_BLOBS_STORE_NAME);
      for (const refId of refs) {
        const req = store.get(refId);
        req.onsuccess = () => {
          if (req.result) {
            records.push(req.result as StoredMediaBlobRecord);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to load media blobs'));
    });
  } finally {
    db.close();
  }

  const dataUrlById = new Map<string, string>();
  await Promise.all(
    records.map(async (rec) => {
      try {
        const dataUrl = await blobToDataUrl(rec.blob, rec.mime);
        dataUrlById.set(rec.id, dataUrl);
      } catch {
        // Keep ref intact if decoding fails
      }
    })
  );

  return normalizeWorkspace(hydrateWorkspaceMedia(rawWorkspace, dataUrlById));
}

async function saveProjectRecordWithBlobs(
  projectId: string,
  workspace: ScenarioWorkspace,
  createdAt?: string,
  setAsActive = false
): Promise<LocalProjectSummary> {
  const normalized = normalizeWorkspace(workspace);
  const { dehydrated, blobs } = dehydrateWorkspaceMedia(normalized);
  const record = buildProjectRecord(projectId, dehydrated, createdAt);

  const db = await openDatabase();
  try {
    const storeNames = setAsActive
      ? [PROJECTS_STORE_NAME, MEDIA_BLOBS_STORE_NAME, META_STORE_NAME]
      : [PROJECTS_STORE_NAME, MEDIA_BLOBS_STORE_NAME];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, 'readwrite');
      const mediaStore = tx.objectStore(MEDIA_BLOBS_STORE_NAME);
      for (const blobRec of blobs.values()) {
        mediaStore.put(blobRec);
      }
      const projectStore = tx.objectStore(PROJECTS_STORE_NAME);
      projectStore.put(record);
      if (setAsActive) {
        tx.objectStore(META_STORE_NAME).put(projectId, META_ACTIVE_PROJECT_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
    return toProjectSummary(record);
  } catch (err) {
    throw new StorageWriteError(
      formatStorageErrorMessage(err),
      isQuotaExceededError(err),
      err
    );
  } finally {
    db.close();
  }
}

async function saveProjectHistoryWithBlobs(
  projectId: string,
  snapshots: HistorySnapshot[]
): Promise<HistorySnapshot[]> {
  const rotated = rotateHistorySnapshots(snapshots);
  const allBlobs = new Map<string, StoredMediaBlobRecord>();
  const dehydratedSnapshots: HistorySnapshot[] = rotated.map((snap) => {
    const { dehydrated, blobs } = dehydrateWorkspaceMedia(snap.workspace);
    for (const [k, v] of blobs.entries()) {
      if (!allBlobs.has(k)) allBlobs.set(k, v);
    }
    return {
      ...snap,
      workspace: dehydrated,
    };
  });

  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PROJECT_HISTORY_STORE_NAME, MEDIA_BLOBS_STORE_NAME], 'readwrite');
      const mediaStore = tx.objectStore(MEDIA_BLOBS_STORE_NAME);
      for (const blobRec of allBlobs.values()) {
        mediaStore.put(blobRec);
      }
      const historyStore = tx.objectStore(PROJECT_HISTORY_STORE_NAME);
      const record: StoredProjectHistoryRecord = {
        projectId,
        snapshots: dehydratedSnapshots,
      };
      historyStore.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('History write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('History write aborted'));
    });
    return rotated;
  } catch (err) {
    throw new StorageWriteError(
      formatStorageErrorMessage(err),
      isQuotaExceededError(err),
      err
    );
  } finally {
    db.close();
  }
}

async function loadProjectHistoryFromIdb(projectId: string): Promise<HistorySnapshot[]> {
  const record = await idbGetFromStore<StoredProjectHistoryRecord>(
    PROJECT_HISTORY_STORE_NAME,
    projectId
  );
  if (!record || !Array.isArray(record.snapshots)) return [];

  const hydrated: HistorySnapshot[] = [];
  for (const snap of record.snapshots) {
    if (!snap || !snap.workspace) continue;
    try {
      const ws = await hydrateWorkspaceFromIdb(snap.workspace);
      const parsed = parseSnapshotObject({ ...snap, workspace: ws });
      if (parsed) hydrated.push(parsed);
    } catch {
      // Skip corrupted snapshot
    }
  }
  return rotateHistorySnapshots(hydrated);
}

export async function gcOrphanedMediaBlobs(): Promise<number> {
  try {
    const db = await openDatabase();
    try {
      const [projects, histories, allBlobKeys] = await new Promise<
        [StoredLocalProjectRecord[], StoredProjectHistoryRecord[], IDBValidKey[]]
      >((resolve, reject) => {
        const tx = db.transaction(
          [PROJECTS_STORE_NAME, PROJECT_HISTORY_STORE_NAME, MEDIA_BLOBS_STORE_NAME],
          'readonly'
        );
        const projReq = tx.objectStore(PROJECTS_STORE_NAME).getAll();
        const histReq = tx.objectStore(PROJECT_HISTORY_STORE_NAME).getAll();
        const blobKeysReq = tx.objectStore(MEDIA_BLOBS_STORE_NAME).getAllKeys();
        tx.oncomplete = () =>
          resolve([
            (projReq.result as StoredLocalProjectRecord[]) ?? [],
            (histReq.result as StoredProjectHistoryRecord[]) ?? [],
            (blobKeysReq.result as IDBValidKey[]) ?? [],
          ]);
        tx.onerror = () => reject(tx.error);
      });

      const activeRefs = new Set<string>();
      for (const proj of projects) {
        if (proj?.workspace) collectMediaRefsFromWorkspace(proj.workspace, activeRefs);
      }
      for (const hist of histories) {
        for (const snap of hist?.snapshots ?? []) {
          if (snap?.workspace) collectMediaRefsFromWorkspace(snap.workspace, activeRefs);
        }
      }

      const orphanKeys = allBlobKeys.filter(
        (key) => typeof key === 'string' && !activeRefs.has(key)
      );
      if (orphanKeys.length === 0) return 0;

      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(MEDIA_BLOBS_STORE_NAME, 'readwrite');
        const store = tx.objectStore(MEDIA_BLOBS_STORE_NAME);
        for (const key of orphanKeys) {
          store.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return orphanKeys.length;
    } finally {
      db.close();
    }
  } catch {
    return 0;
  }
}

async function ensureMigratedToMultiProject(): Promise<{
  activeProjectId: string;
  records: StoredLocalProjectRecord[];
}> {
  const existingProjects = await idbGetAllFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME);
  const migratedFlag = await idbGetFromStore<boolean>(META_STORE_NAME, META_MIGRATED_V2_KEY);

  if (existingProjects.length > 0) {
    let activeId = await idbGetFromStore<string>(META_STORE_NAME, META_ACTIVE_PROJECT_KEY);
    if (!activeId || !existingProjects.some((p) => p.id === activeId)) {
      const sorted = [...existingProjects].sort(
        (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      );
      activeId = sorted[0].id;
      await idbSetInStore(META_STORE_NAME, activeId, META_ACTIVE_PROJECT_KEY);
    }
    if (!migratedFlag) {
      await idbSetInStore(META_STORE_NAME, true, META_MIGRATED_V2_KEY);
    }
    return { activeProjectId: activeId, records: existingProjects };
  }

  // First-time v2 boot: migrate existing v1 IndexedDB or localStorage project without overwriting user data
  let seedWorkspace: ScenarioWorkspace | null = null;
  try {
    const legacyWs = await idbGet<ScenarioWorkspace>(WORKSPACE_KEY);
    if (legacyWs && legacyWs.project && Array.isArray(legacyWs.scenes)) {
      seedWorkspace = normalizeWorkspace(legacyWs);
    }
  } catch {
    // Ignore legacy read error
  }

  if (!seedWorkspace) {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = safeJsonParse<ScenarioWorkspace>(raw);
        if (parsed?.project && Array.isArray(parsed.scenes)) {
          seedWorkspace = normalizeWorkspace(parsed);
        }
      }
    } catch {
      // Ignore localStorage read error
    }
  }

  const initialWs = seedWorkspace ?? normalizeWorkspace(INITIAL_WORKSPACE);
  const projectId = createLocalProjectId();
  await saveProjectRecordWithBlobs(projectId, initialWs, undefined, true);

  // Migrate legacy history snapshots if present
  try {
    const legacyHist = await idbGet<unknown[]>(HISTORY_KEY);
    if (Array.isArray(legacyHist) && legacyHist.length > 0) {
      const parsed = legacyHist
        .map((item) => parseSnapshotObject(item))
        .filter((item): item is HistorySnapshot => item !== null);
      if (parsed.length > 0) {
        await saveProjectHistoryWithBlobs(projectId, parsed);
      }
    }
  } catch {
    // Non-fatal history migration error
  }

  await idbSetInStore(META_STORE_NAME, true, META_MIGRATED_V2_KEY);
  const records = await idbGetAllFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME);
  return { activeProjectId: projectId, records };
}

export async function requestPersistentStorage(): Promise<{
  persisted: boolean;
  supported: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { persisted: false, supported: false };
  }
  try {
    if (typeof navigator.storage.persisted === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return { persisted: true, supported: true };
    }
    if (typeof navigator.storage.persist === 'function') {
      const granted = await navigator.storage.persist();
      return { persisted: granted, supported: true };
    }
    return { persisted: false, supported: false };
  } catch {
    return { persisted: false, supported: false };
  }
}

export async function getStorageDiagnostics(): Promise<StorageDiagnostics> {
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let usageRatio: number | null = null;
  let persisted: boolean | null = null;
  const persistSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage) &&
    typeof navigator.storage.persist === 'function';

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') usageBytes = est.usage;
        if (typeof est.quota === 'number' && est.quota > 0) {
          quotaBytes = est.quota;
          if (usageBytes !== null) {
            usageRatio = Math.min(1, usageBytes / quotaBytes);
          }
        }
      }
    } catch {
      // Ignore estimate errors
    }
    try {
      if (typeof navigator.storage.persisted === 'function') {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore persisted check errors
    }
  }

  let mediaBlobCount = 0;
  let mediaTotalBytes = 0;
  let projectCount = 0;

  try {
    const [projects, blobs] = await Promise.all([
      idbGetAllFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME),
      idbGetAllFromStore<StoredMediaBlobRecord>(MEDIA_BLOBS_STORE_NAME),
    ]);
    projectCount = projects.length;
    mediaBlobCount = blobs.length;
    for (const b of blobs) {
      mediaTotalBytes += typeof b.byteSize === 'number' ? b.byteSize : b.blob?.size ?? 0;
    }
  } catch {
    // Ignore IDB diagnostics error
  }

  return {
    usageBytes,
    quotaBytes,
    usageRatio,
    persisted,
    persistSupported,
    mediaBlobCount,
    mediaTotalBytes,
    projectCount,
  };
}

async function writeTextFile(dir: FSDirectoryHandle, filename: string, content: string): Promise<void> {
  const fileHandle = await dir.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function cleanupStaleFiles(
  dir: FSDirectoryHandle,
  extension: string,
  expectedNames: Set<string>
): Promise<void> {
  if (typeof dir.removeEntry !== 'function') return;
  for await (const entry of dir.values()) {
    if (entry.kind === 'file' && entry.name.endsWith(extension) && !expectedNames.has(entry.name)) {
      try {
        await dir.removeEntry(entry.name);
      } catch {
        // Ignore if permission or lock prevents deletion
      }
    }
  }
}

export async function verifyDirectoryPermission(
  handle: FSDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
  requestIfNeeded = false
): Promise<boolean> {
  try {
    if (typeof handle.queryPermission === 'function') {
      const status = await handle.queryPermission({ mode });
      if (status === 'granted') return true;
      if (requestIfNeeded && typeof handle.requestPermission === 'function') {
        return (await handle.requestPermission({ mode })) === 'granted';
      }
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadWorkspaceFromBrowser(): Promise<{
  workspace: ScenarioWorkspace;
  storageMode: StorageMode;
  activeProjectId: string;
  projects: LocalProjectSummary[];
}> {
  try {
    const { activeProjectId, records } = await ensureMigratedToMultiProject();
    const activeRecord = records.find((r) => r.id === activeProjectId) ?? records[0];
    const hydrated = activeRecord?.workspace
      ? await hydrateWorkspaceFromIdb(activeRecord.workspace)
      : normalizeWorkspace(INITIAL_WORKSPACE);
    return {
      workspace: hydrated,
      storageMode: 'indexeddb',
      activeProjectId: activeRecord?.id ?? activeProjectId,
      projects: sortProjectSummaries(records.map(toProjectSummary)),
    };
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const parsed = safeJsonParse<ScenarioWorkspace>(raw);
        if (parsed?.project && Array.isArray(parsed.scenes)) {
          const normalized = normalizeWorkspace(parsed);
          const fallbackRec = buildProjectRecord('local_fallback', normalized);
          return {
            workspace: normalized,
            storageMode: 'localstorage',
            activeProjectId: fallbackRec.id,
            projects: [toProjectSummary(fallbackRec)],
          };
        }
      }
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(INITIAL_WORKSPACE));
    } catch {
      // In-memory only if both IDB and localStorage are unavailable
    }
    const fallbackRec = buildProjectRecord('local_fallback', INITIAL_WORKSPACE);
    return {
      workspace: INITIAL_WORKSPACE,
      storageMode: 'localstorage',
      activeProjectId: fallbackRec.id,
      projects: [toProjectSummary(fallbackRec)],
    };
  }
}

export async function saveWorkspaceToBrowser(
  workspace: ScenarioWorkspace,
  projectId?: string
): Promise<{ storageMode: StorageMode; projectSummary?: LocalProjectSummary }> {
  try {
    let targetId = projectId;
    let existingCreatedAt: string | undefined;
    if (!targetId) {
      targetId =
        (await idbGetFromStore<string>(META_STORE_NAME, META_ACTIVE_PROJECT_KEY)) ?? undefined;
    }
    if (targetId) {
      const existing = await idbGetFromStore<StoredLocalProjectRecord>(
        PROJECTS_STORE_NAME,
        targetId
      );
      existingCreatedAt = existing?.createdAt;
    } else {
      targetId = createLocalProjectId();
    }

    const summary = await saveProjectRecordWithBlobs(targetId, workspace, existingCreatedAt, true);
    return { storageMode: 'indexeddb', projectSummary: summary };
  } catch (err) {
    // Only fallback to localStorage if IndexedDB itself is unavailable (not quota exceeded)
    if (typeof indexedDB === 'undefined') {
      try {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(workspace));
        return { storageMode: 'localstorage' };
      } catch (lsErr) {
        throw new StorageWriteError(
          formatStorageErrorMessage(lsErr),
          isQuotaExceededError(lsErr),
          lsErr
        );
      }
    }
    if (err instanceof StorageWriteError) throw err;
    throw new StorageWriteError(
      formatStorageErrorMessage(err),
      isQuotaExceededError(err),
      err
    );
  }
}

export async function writeWorkspaceToDirectory(
  rootDir: FSDirectoryHandle,
  workspace: ScenarioWorkspace
): Promise<void> {
  const projectToWrite: ProjectData = {
    ...workspace.project,
    characterOrder: workspace.characters.map((c) => c.id),
    worldOrder: (workspace.worldSettings ?? []).map((w) => w.id),
    plotOrder: workspace.plots.map((p) => p.plotId),
    sceneOrder: workspace.scenes.map((s) => s.sceneId),
    defaultCustomCommonFields: workspace.project.defaultCustomCommonFields ?? [],
    defaultDualFields: workspace.project.defaultDualFields ?? [],
  };
  await writeTextFile(rootDir, 'project.json', JSON.stringify(projectToWrite, null, 2));

  const charDir = await rootDir.getDirectoryHandle('characters', { create: true });
  const expectedRootCharFiles = new Set<string>();
  const expectedSubdirFiles = new Map<string, Set<string>>();

  // Ensure all defined character folders exist as real directories on disk
  for (const rawFolder of workspace.project.characterFolders ?? []) {
    const clean = sanitizeCharacterFolderName(rawFolder);
    if (clean && !expectedSubdirFiles.has(clean)) {
      expectedSubdirFiles.set(clean, new Set<string>());
    }
  }

  for (const char of workspace.characters) {
    const fname = getCharacterFilename(char);
    const folder = sanitizeCharacterFolderName(char.folder);
    const serialized = JSON.stringify(
      { ...char, folder: folder || undefined, filename: fname },
      null,
      2
    );

    if (folder) {
      let set = expectedSubdirFiles.get(folder);
      if (!set) {
        set = new Set<string>();
        expectedSubdirFiles.set(folder, set);
      }
      set.add(fname);
      const subDir = await charDir.getDirectoryHandle(folder, { create: true });
      await writeTextFile(subDir, fname, serialized);
    } else {
      expectedRootCharFiles.add(fname);
      await writeTextFile(charDir, fname, serialized);
    }
  }

  await cleanupStaleFiles(charDir, '.json', expectedRootCharFiles);

  // Clean up stale files inside active subdirectories and remove obsolete subdirectories
  for (const [folderName, expectedFiles] of expectedSubdirFiles.entries()) {
    const subDir = await charDir.getDirectoryHandle(folderName, { create: true });
    await cleanupStaleFiles(subDir, '.json', expectedFiles);
  }

  if (typeof charDir.removeEntry === 'function') {
    for await (const entry of charDir.values()) {
      if (entry.kind === 'directory' && !expectedSubdirFiles.has(entry.name)) {
        try {
          await charDir.removeEntry(entry.name, { recursive: true });
        } catch {
          // Ignore if permission or lock prevents removal
        }
      }
    }
  }

  const worldDir = await rootDir.getDirectoryHandle('world', { create: true });
  const expectedRootWorldFiles = new Set<string>();
  const expectedWorldSubdirFiles = new Map<string, Set<string>>();

  for (const rawFolder of workspace.project.worldFolders ?? []) {
    const clean = sanitizeWorldFolderName(rawFolder);
    if (clean && !expectedWorldSubdirFiles.has(clean)) {
      expectedWorldSubdirFiles.set(clean, new Set<string>());
    }
  }

  for (const worldItem of workspace.worldSettings ?? []) {
    const fname = getWorldFilename(worldItem);
    const folder = sanitizeWorldFolderName(worldItem.folder);
    const serialized = JSON.stringify(
      { ...worldItem, folder: folder || undefined, filename: fname },
      null,
      2
    );

    if (folder) {
      let set = expectedWorldSubdirFiles.get(folder);
      if (!set) {
        set = new Set<string>();
        expectedWorldSubdirFiles.set(folder, set);
      }
      set.add(fname);
      const subDir = await worldDir.getDirectoryHandle(folder, { create: true });
      await writeTextFile(subDir, fname, serialized);
    } else {
      expectedRootWorldFiles.add(fname);
      await writeTextFile(worldDir, fname, serialized);
    }
  }

  await cleanupStaleFiles(worldDir, '.json', expectedRootWorldFiles);

  for (const [folderName, expectedFiles] of expectedWorldSubdirFiles.entries()) {
    const subDir = await worldDir.getDirectoryHandle(folderName, { create: true });
    await cleanupStaleFiles(subDir, '.json', expectedFiles);
  }

  if (typeof worldDir.removeEntry === 'function') {
    for await (const entry of worldDir.values()) {
      if (entry.kind === 'directory' && !expectedWorldSubdirFiles.has(entry.name)) {
        try {
          await worldDir.removeEntry(entry.name, { recursive: true });
        } catch {
          // Ignore if permission or lock prevents removal
        }
      }
    }
  }

  const plotDir = await rootDir.getDirectoryHandle('plots', { create: true });
  const expectedPlotFiles = new Set<string>();
  for (const plot of workspace.plots) {
    const fname = getPlotFilename(plot);
    expectedPlotFiles.add(fname);
    await writeTextFile(plotDir, fname, JSON.stringify({ ...plot, filename: fname }, null, 2));
  }
  await cleanupStaleFiles(plotDir, '.json', expectedPlotFiles);

  const sceneDir = await rootDir.getDirectoryHandle('scenes', { create: true });
  const expectedRootSceneFiles = new Set<string>();
  const expectedRootSceneImageFiles = new Set<string>();
  const expectedSceneSubdirFiles = new Map<string, Set<string>>();
  const expectedSceneSubdirImageFiles = new Map<string, Set<string>>();

  // Ensure all defined scene folders exist as real directories on disk
  for (const rawFolder of workspace.project.sceneFolders ?? []) {
    const clean = sanitizeSceneFolderName(rawFolder);
    if (clean && !expectedSceneSubdirFiles.has(clean)) {
      expectedSceneSubdirFiles.set(clean, new Set<string>());
      expectedSceneSubdirImageFiles.set(clean, new Set<string>());
    }
  }

  for (const scene of workspace.scenes) {
    const fname = getSceneFilename(scene);
    const sidecarName = getSceneImagesSidecarFilename(scene);
    const folder = sanitizeSceneFolderName(scene.folder);
    const serialized = serializeSceneMarkdown(scene);
    const hasImages = Array.isArray(scene.images) && scene.images.length > 0;
    const hasNamePages =
      Array.isArray(scene.mangaNamePages) && scene.mangaNamePages.length > 0;
    const serializedImages =
      hasImages || hasNamePages
        ? JSON.stringify(
            {
              sceneId: scene.sceneId,
              ...(hasImages ? { images: scene.images } : {}),
              ...(hasNamePages ? { mangaNamePages: scene.mangaNamePages } : {}),
            },
            null,
            2
          )
        : null;

    if (folder) {
      let set = expectedSceneSubdirFiles.get(folder);
      if (!set) {
        set = new Set<string>();
        expectedSceneSubdirFiles.set(folder, set);
      }
      let imgSet = expectedSceneSubdirImageFiles.get(folder);
      if (!imgSet) {
        imgSet = new Set<string>();
        expectedSceneSubdirImageFiles.set(folder, imgSet);
      }
      set.add(fname);
      const subDir = await sceneDir.getDirectoryHandle(folder, { create: true });
      await writeTextFile(subDir, fname, serialized);
      if (serializedImages) {
        imgSet.add(sidecarName);
        await writeTextFile(subDir, sidecarName, serializedImages);
      }
    } else {
      expectedRootSceneFiles.add(fname);
      await writeTextFile(sceneDir, fname, serialized);
      if (serializedImages) {
        expectedRootSceneImageFiles.add(sidecarName);
        await writeTextFile(sceneDir, sidecarName, serializedImages);
      }
    }
  }

  await cleanupStaleFiles(sceneDir, '.md', expectedRootSceneFiles);
  await cleanupStaleFiles(sceneDir, '.images.json', expectedRootSceneImageFiles);

  // Clean up stale files inside active scene subdirectories and remove obsolete subdirectories
  for (const [folderName, expectedFiles] of expectedSceneSubdirFiles.entries()) {
    const subDir = await sceneDir.getDirectoryHandle(folderName, { create: true });
    await cleanupStaleFiles(subDir, '.md', expectedFiles);
    await cleanupStaleFiles(
      subDir,
      '.images.json',
      expectedSceneSubdirImageFiles.get(folderName) ?? new Set<string>()
    );
  }

  if (typeof sceneDir.removeEntry === 'function') {
    for await (const entry of sceneDir.values()) {
      if (entry.kind === 'directory' && !expectedSceneSubdirFiles.has(entry.name)) {
        try {
          await sceneDir.removeEntry(entry.name, { recursive: true });
        } catch {
          // Ignore if permission or lock prevents removal
        }
      }
    }
  }

  // Write ideas/*.md + optional *.images.json sidecar (with optional subfolders)
  const ideaDir = await rootDir.getDirectoryHandle('ideas', { create: true });
  const expectedRootIdeaFiles = new Set<string>();
  const expectedRootIdeaImageFiles = new Set<string>();
  const expectedIdeaSubdirFiles = new Map<string, Set<string>>();
  const expectedIdeaSubdirImageFiles = new Map<string, Set<string>>();

  for (const folder of workspace.project.ideaFolders ?? []) {
    const clean = sanitizeIdeaFolderName(folder);
    if (clean) {
      expectedIdeaSubdirFiles.set(clean, new Set<string>());
      expectedIdeaSubdirImageFiles.set(clean, new Set<string>());
      await ideaDir.getDirectoryHandle(clean, { create: true });
    }
  }

  for (const idea of workspace.ideas ?? []) {
    const folder = sanitizeIdeaFolderName(idea.folder);
    const fname = getIdeaFilename(idea);
    const sidecarName = getIdeaImagesSidecarFilename(idea);
    const serialized = serializeIdeaMarkdown(idea);
    const ideaImages = normalizeReferenceImages(idea.images, MAX_IDEA_IMAGES);
    const serializedImages =
      ideaImages && ideaImages.length > 0
        ? JSON.stringify({ images: ideaImages }, null, 2)
        : null;

    if (folder) {
      let set = expectedIdeaSubdirFiles.get(folder);
      if (!set) {
        set = new Set<string>();
        expectedIdeaSubdirFiles.set(folder, set);
      }
      let imgSet = expectedIdeaSubdirImageFiles.get(folder);
      if (!imgSet) {
        imgSet = new Set<string>();
        expectedIdeaSubdirImageFiles.set(folder, imgSet);
      }
      set.add(fname);
      const subDir = await ideaDir.getDirectoryHandle(folder, { create: true });
      await writeTextFile(subDir, fname, serialized);
      if (serializedImages) {
        imgSet.add(sidecarName);
        await writeTextFile(subDir, sidecarName, serializedImages);
      }
    } else {
      expectedRootIdeaFiles.add(fname);
      await writeTextFile(ideaDir, fname, serialized);
      if (serializedImages) {
        expectedRootIdeaImageFiles.add(sidecarName);
        await writeTextFile(ideaDir, sidecarName, serializedImages);
      }
    }
  }

  await cleanupStaleFiles(ideaDir, '.md', expectedRootIdeaFiles);
  await cleanupStaleFiles(ideaDir, '.images.json', expectedRootIdeaImageFiles);

  for (const [folderName, expectedFiles] of expectedIdeaSubdirFiles.entries()) {
    const subDir = await ideaDir.getDirectoryHandle(folderName, { create: true });
    await cleanupStaleFiles(subDir, '.md', expectedFiles);
    await cleanupStaleFiles(
      subDir,
      '.images.json',
      expectedIdeaSubdirImageFiles.get(folderName) ?? new Set<string>()
    );
  }

  if (typeof ideaDir.removeEntry === 'function') {
    for await (const entry of ideaDir.values()) {
      if (entry.kind === 'directory' && !expectedIdeaSubdirFiles.has(entry.name)) {
        try {
          await ideaDir.removeEntry(entry.name, { recursive: true });
        } catch {
          // Ignore if permission or lock prevents removal
        }
      }
    }
  }

  // Write illustrations/*.json (metadata without images) + optional *.images.json sidecar
  const illustDir = await rootDir.getDirectoryHandle('illustrations', { create: true });
  const expectedRootIllustFiles = new Set<string>();
  const expectedIllustSubdirFiles = new Map<string, Set<string>>();

  for (const folder of workspace.project.illustrationFolders ?? []) {
    const clean = sanitizeIllustrationFolderName(folder);
    if (clean) {
      expectedIllustSubdirFiles.set(clean, new Set<string>());
      await illustDir.getDirectoryHandle(clean, { create: true });
    }
  }

  for (const item of workspace.illustrations ?? []) {
    const folder = sanitizeIllustrationFolderName(item.folder);
    const fname = getIllustrationFilename(item);
    const sidecarName = getIllustrationImagesSidecarFilename(item);
    const { images: rawImgs, ...metaOnly } = item;
    const serializedMeta = JSON.stringify({ ...metaOnly, filename: fname }, null, 2);
    const normalizedImgs = normalizeReferenceImages(rawImgs, MAX_ILLUSTRATION_IMAGES);
    const serializedImages =
      normalizedImgs && normalizedImgs.length > 0
        ? JSON.stringify({ images: normalizedImgs }, null, 2)
        : null;

    if (folder) {
      let set = expectedIllustSubdirFiles.get(folder);
      if (!set) {
        set = new Set<string>();
        expectedIllustSubdirFiles.set(folder, set);
      }
      set.add(fname);
      const subDir = await illustDir.getDirectoryHandle(folder, { create: true });
      await writeTextFile(subDir, fname, serializedMeta);
      if (serializedImages) {
        set.add(sidecarName);
        await writeTextFile(subDir, sidecarName, serializedImages);
      }
    } else {
      expectedRootIllustFiles.add(fname);
      await writeTextFile(illustDir, fname, serializedMeta);
      if (serializedImages) {
        expectedRootIllustFiles.add(sidecarName);
        await writeTextFile(illustDir, sidecarName, serializedImages);
      }
    }
  }

  await cleanupStaleFiles(illustDir, '.json', expectedRootIllustFiles);

  for (const [folderName, expectedFiles] of expectedIllustSubdirFiles.entries()) {
    const subDir = await illustDir.getDirectoryHandle(folderName, { create: true });
    await cleanupStaleFiles(subDir, '.json', expectedFiles);
  }

  if (typeof illustDir.removeEntry === 'function') {
    for await (const entry of illustDir.values()) {
      if (entry.kind === 'directory' && !expectedIllustSubdirFiles.has(entry.name)) {
        try {
          await illustDir.removeEntry(entry.name, { recursive: true });
        } catch {
          // Ignore if permission or lock prevents removal
        }
      }
    }
  }
}

export async function readWorkspaceFromDirectory(
  rootDir: FSDirectoryHandle
): Promise<ScenarioWorkspace | null> {
  try {
    const projectHandle = await rootDir.getFileHandle('project.json');
    const projectFile = await projectHandle.getFile();
    const project = safeJsonParse<ProjectData>(await projectFile.text());
    if (!project || typeof project !== 'object') return null;

    const characters: CharacterData[] = [];
    const discoveredFolders: string[] = [];
    try {
      const charDir = await rootDir.getDirectoryHandle('characters');
      for await (const entry of charDir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<CharacterData>(await f.text());
            if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
              characters.push({ ...parsed, folder: undefined, filename: entry.name });
            }
          } catch {
            // Skip unreadable or malformed character file
          }
        } else if (entry.kind === 'directory') {
          const folderName = sanitizeCharacterFolderName(entry.name);
          if (folderName) {
            discoveredFolders.push(folderName);
            for await (const subEntry of entry.values()) {
              if (subEntry.kind === 'file' && subEntry.name.endsWith('.json')) {
                try {
                  const f = await subEntry.getFile();
                  const parsed = safeJsonParse<CharacterData>(await f.text());
                  if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
                    characters.push({
                      ...parsed,
                      folder: folderName,
                      filename: subEntry.name,
                    });
                  }
                } catch {
                  // Skip unreadable or malformed character file
                }
              }
            }
          }
        }
      }
      characters.sort((a, b) =>
        getCharacterRelativePath(a).localeCompare(getCharacterRelativePath(b), 'ja')
      );
    } catch {
      // Optional folder
    }

    const mergedFolders = Array.from(
      new Set([
        ...(project.characterFolders ?? []).map(sanitizeCharacterFolderName).filter(Boolean),
        ...discoveredFolders,
      ])
    );

    const worldSettings: WorldSettingData[] = [];
    const discoveredWorldFolders: string[] = [];
    try {
      const worldDir = await rootDir.getDirectoryHandle('world');
      for await (const entry of worldDir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<WorldSettingData>(await f.text());
            if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
              worldSettings.push({ ...parsed, folder: undefined, filename: entry.name });
            }
          } catch {
            // Skip unreadable or malformed world file
          }
        } else if (entry.kind === 'directory') {
          const folderName = sanitizeWorldFolderName(entry.name);
          if (folderName) {
            discoveredWorldFolders.push(folderName);
            for await (const subEntry of entry.values()) {
              if (subEntry.kind === 'file' && subEntry.name.endsWith('.json')) {
                try {
                  const f = await subEntry.getFile();
                  const parsed = safeJsonParse<WorldSettingData>(await f.text());
                  if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string') {
                    worldSettings.push({
                      ...parsed,
                      folder: folderName,
                      filename: subEntry.name,
                    });
                  }
                } catch {
                  // Skip unreadable or malformed world file
                }
              }
            }
          }
        }
      }
      worldSettings.sort((a, b) =>
        getWorldRelativePath(a).localeCompare(getWorldRelativePath(b), 'ja')
      );
    } catch {
      // Optional folder
    }

    const mergedWorldFolders =
      Array.isArray(project.worldFolders) || discoveredWorldFolders.length > 0
        ? Array.from(
            new Set([
              ...(project.worldFolders ?? []).map(sanitizeWorldFolderName).filter(Boolean),
              ...discoveredWorldFolders,
            ])
          )
        : undefined;

    const plots: PlotData[] = [];
    try {
      const plotDir = await rootDir.getDirectoryHandle('plots');
      for await (const entry of plotDir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<PlotData>(await f.text());
            if (parsed && typeof parsed === 'object' && typeof parsed.plotId === 'string') {
              plots.push({ ...parsed, filename: entry.name });
            }
          } catch {
            // Skip unreadable or malformed plot file
          }
        }
      }
      plots.sort((a, b) => getPlotFilename(a).localeCompare(getPlotFilename(b), 'ja'));
    } catch {
      // Optional folder
    }

    const scenes: SceneData[] = [];
    const discoveredSceneFolders: string[] = [];
    const readSceneFolderEntries = async (dir: FSDirectoryHandle, folderName?: string) => {
      const mdScenes: SceneData[] = [];
      const sidecarByMdName = new Map<
        string,
        { images?: unknown; mangaNamePages?: unknown }
      >();

      for await (const entry of dir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.md')) {
          try {
            const f = await entry.getFile();
            mdScenes.push({
              ...parseSceneMarkdown(entry.name, await f.text()),
              folder: folderName,
            });
          } catch {
            // Skip unreadable scene markdown
          }
        } else if (entry.kind === 'file' && entry.name.endsWith('.images.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<
              { sceneId?: string; images?: unknown; mangaNamePages?: unknown } | unknown[]
            >(await f.text());
            const expectedMdName = entry.name.replace(/\.images\.json$/i, '.md').toLowerCase();
            if (Array.isArray(parsed)) {
              sidecarByMdName.set(expectedMdName, { images: parsed });
            } else if (parsed && typeof parsed === 'object') {
              sidecarByMdName.set(expectedMdName, {
                images: parsed.images,
                mangaNamePages: parsed.mangaNamePages,
              });
            }
          } catch {
            // Skip malformed scene images sidecar
          }
        } else if (entry.kind === 'directory' && folderName === undefined) {
          const subFolderName = sanitizeSceneFolderName(entry.name);
          if (subFolderName) {
            discoveredSceneFolders.push(subFolderName);
            await readSceneFolderEntries(entry, subFolderName);
          }
        }
      }

      for (const sc of mdScenes) {
        const key = sc.filename.toLowerCase();
        const sidecar = sidecarByMdName.get(key);
        const normalizedImgs = normalizeReferenceImages(sidecar?.images, MAX_SCENE_IMAGES);
        const normalizedNames = normalizeMangaNamePages(sidecar?.mangaNamePages);
        scenes.push({
          ...sc,
          ...(normalizedImgs ? { images: normalizedImgs } : {}),
          ...(normalizedNames ? { mangaNamePages: normalizedNames } : {}),
        });
      }
    };

    try {
      const sceneDir = await rootDir.getDirectoryHandle('scenes');
      await readSceneFolderEntries(sceneDir, undefined);
      scenes.sort((a, b) => getSceneRelativePath(a).localeCompare(getSceneRelativePath(b), 'ja'));
    } catch {
      // Optional folder
    }

    const mergedSceneFolders = Array.from(
      new Set([
        ...(project.sceneFolders ?? []).map(sanitizeSceneFolderName).filter(Boolean),
        ...discoveredSceneFolders,
      ])
    );

    const ideas: IdeaNoteData[] = [];
    const discoveredIdeaFolders: string[] = [];

    const readIdeaFolderEntries = async (
      dirHandle: FSDirectoryHandle,
      folderName: string | undefined
    ) => {
      const mdIdeas: IdeaNoteData[] = [];
      const sidecarByMdName = new Map<string, unknown>();

      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.md')) {
          try {
            const f = await entry.getFile();
            const parsed = parseIdeaMarkdown(entry.name, await f.text());
            mdIdeas.push({ ...parsed, folder: folderName, filename: entry.name });
          } catch {
            // Skip unreadable idea file
          }
        } else if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.images.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<unknown>(await f.text());
            const rawImgs = Array.isArray(parsed)
              ? parsed
              : parsed && typeof parsed === 'object'
                ? (parsed as Record<string, unknown>).images
                : undefined;
            if (Array.isArray(rawImgs)) {
              const mdKey = entry.name.replace(/\.images\.json$/i, '.md').toLowerCase();
              sidecarByMdName.set(mdKey, rawImgs);
            }
          } catch {
            // Skip unreadable idea images sidecar
          }
        } else if (entry.kind === 'directory' && folderName === undefined) {
          const subFolderName = sanitizeIdeaFolderName(entry.name);
          if (subFolderName) {
            discoveredIdeaFolders.push(subFolderName);
            await readIdeaFolderEntries(entry, subFolderName);
          }
        }
      }

      for (const item of mdIdeas) {
        const key = (item.filename ?? '').toLowerCase();
        const rawImgs = sidecarByMdName.get(key);
        const normalizedImgs = normalizeReferenceImages(rawImgs, MAX_IDEA_IMAGES);
        ideas.push(normalizedImgs ? { ...item, images: normalizedImgs } : item);
      }
    };

    try {
      const ideaDir = await rootDir.getDirectoryHandle('ideas');
      await readIdeaFolderEntries(ideaDir, undefined);
      ideas.sort((a, b) =>
        getIdeaRelativePath(a).localeCompare(getIdeaRelativePath(b), 'ja')
      );
    } catch {
      // Optional folder
    }

    const mergedIdeaFolders = Array.from(
      new Set([
        ...(project.ideaFolders ?? []).map(sanitizeIdeaFolderName).filter(Boolean),
        ...discoveredIdeaFolders,
      ])
    );

    const illustrations: IllustrationAssetData[] = [];
    const discoveredIllustFolders: string[] = [];

    const readIllustFolderEntries = async (
      dirHandle: FSDirectoryHandle,
      folderName: string | undefined
    ) => {
      const metaEntries: Array<{ filename: string; data: Partial<IllustrationAssetData> }> = [];
      const sidecarByJsonName = new Map<string, unknown>();

      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.images.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<unknown>(await f.text());
            const rawImgs = Array.isArray(parsed)
              ? parsed
              : parsed && typeof parsed === 'object'
                ? (parsed as Record<string, unknown>).images
                : undefined;
            if (Array.isArray(rawImgs)) {
              const jsonKey = entry.name.replace(/\.images\.json$/i, '.json').toLowerCase();
              sidecarByJsonName.set(jsonKey, rawImgs);
            }
          } catch {
            // Skip unreadable sidecar
          }
        } else if (entry.kind === 'file' && entry.name.toLowerCase().endsWith('.json')) {
          try {
            const f = await entry.getFile();
            const parsed = safeJsonParse<Partial<IllustrationAssetData>>(await f.text());
            if (parsed && typeof parsed === 'object') {
              metaEntries.push({ filename: entry.name, data: parsed });
            }
          } catch {
            // Skip unreadable illustration metadata file
          }
        } else if (entry.kind === 'directory' && folderName === undefined) {
          const subFolderName = sanitizeIllustrationFolderName(entry.name);
          if (subFolderName) {
            discoveredIllustFolders.push(subFolderName);
            await readIllustFolderEntries(entry, subFolderName);
          }
        }
      }

      for (const { filename, data } of metaEntries) {
        const stem = filename.replace(/\.json$/i, '') || 'illust';
        const sidecarImgs = sidecarByJsonName.get(filename.toLowerCase());
        const combinedImages = sidecarImgs ?? data.images;
        illustrations.push(
          normalizeIllustrationAssetData(
            { ...data, images: combinedImages as IllustrationAssetData['images'] },
            stem,
            filename,
            folderName
          )
        );
      }
    };

    try {
      const illustDir = await rootDir.getDirectoryHandle('illustrations');
      await readIllustFolderEntries(illustDir, undefined);
      illustrations.sort((a, b) =>
        getIllustrationRelativePath(a).localeCompare(getIllustrationRelativePath(b), 'ja')
      );
    } catch {
      // Optional folder
    }

    const mergedIllustFolders = Array.from(
      new Set([
        ...(project.illustrationFolders ?? []).map(sanitizeIllustrationFolderName).filter(Boolean),
        ...discoveredIllustFolders,
      ])
    );

    if (!project || !project.title) return null;
    return normalizeWorkspace({
      project: {
        ...project,
        ideaFolders: mergedIdeaFolders,
        characterFolders: mergedFolders,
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
  } catch {
    return null;
  }
}

export async function connectLocalDirectory(
  _currentWorkspace?: ScenarioWorkspace
): Promise<DirectoryConnectResult> {
  if (!canUseFileSystemAccess()) {
    return {
      status: 'fallback',
      message:
        '現在のブラウザは File System Access API に非対応のため、IndexedDB への自動保存を継続します。',
    };
  }

  try {
    const handle = await window.showDirectoryPicker!({ mode: 'readwrite' });
    const existing = await readWorkspaceFromDirectory(handle);
    if (existing) {
      return {
        status: 'connected',
        handle,
        loadedWorkspace: existing,
        message: `ローカルフォルダ「${handle.name}」からプロジェクトを読み込みました。`,
      };
    }

    return {
      status: 'needs-init-choice',
      handle,
      message: `ローカルフォルダ「${handle.name}」の開始方法を選択してください。`,
    };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        status: 'cancelled',
        message: 'フォルダ選択がキャンセルされました。',
      };
    }
    return {
      status: 'fallback',
      message:
        'プレビュー（iframe）環境によりローカルフォルダ直接参照が制限されています。IndexedDB 自動保存で全機能がそのまま動作します。',
    };
  }
}

export function triggerDownload(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Delayed revoke (30s) so iOS / iPadOS Safari does not abort the download stream prematurely
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 30_000);
}

export async function shareOrDownloadTextFile(
  filename: string,
  content: string,
  mime = 'text/plain;charset=utf-8',
  preferShare = false
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = new Blob([content], { type: mime });
  if (
    preferShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    try {
      const file = new File([blob], filename, { type: mime });
      const canShare =
        typeof navigator.canShare === 'function'
          ? navigator.canShare({ files: [file] })
          : true;
      if (canShare) {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  triggerDownload(filename, content, mime);
  return 'downloaded';
}

function formatSnapshotTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function computeUtf8ByteSize(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

function parseSnapshotObject(
  raw: unknown,
  fallbackFilename?: string,
  rawByteSize?: number
): HistorySnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<HistorySnapshot> & { workspace?: ScenarioWorkspace };
  if (!obj.workspace || !obj.workspace.project || !Array.isArray(obj.workspace.scenes)) {
    return null;
  }
  const normalizedWs = normalizeWorkspace(obj.workspace);
  const createdAt =
    typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt))
      ? obj.createdAt
      : new Date().toISOString();
  const filename =
    typeof obj.filename === 'string' && obj.filename.trim()
      ? obj.filename.trim()
      : fallbackFilename || `snapshot_${formatSnapshotTimestamp(new Date(createdAt))}.json`;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : filename;
  const reason: HistorySnapshotReason = obj.reason === 'manual' ? 'manual' : 'auto';
  const byteSize =
    typeof obj.byteSize === 'number' && obj.byteSize > 0
      ? obj.byteSize
      : rawByteSize ?? computeUtf8ByteSize(JSON.stringify(normalizedWs));

  return {
    id,
    filename,
    createdAt,
    reason,
    projectTitle:
      typeof obj.projectTitle === 'string' && obj.projectTitle.trim()
        ? obj.projectTitle
        : normalizedWs.project.title,
    sceneCount: normalizedWs.scenes.length,
    characterCount: normalizedWs.characters.length,
    plotCount: normalizedWs.plots.length,
    byteSize,
    workspace: normalizedWs,
  };
}

function rotateHistorySnapshots(
  snapshots: HistorySnapshot[],
  maxCount = MAX_HISTORY_SNAPSHOTS
): HistorySnapshot[] {
  const sorted = [...snapshots].sort((a, b) => {
    const timeDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (timeDiff !== 0) return timeDiff;
    return b.filename.localeCompare(a.filename);
  });

  const seen = new Set<string>();
  const deduped: HistorySnapshot[] = [];
  for (const snap of sorted) {
    const key = snap.filename || snap.id;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(snap);
    }
    if (deduped.length >= maxCount) break;
  }
  return deduped;
}

function createHistorySnapshotRecord(
  workspace: ScenarioWorkspace,
  reason: HistorySnapshotReason,
  existingFilenames: Set<string>
): HistorySnapshot {
  const now = new Date();
  const createdAt = now.toISOString();
  const stamp = formatSnapshotTimestamp(now);
  let filename = `snapshot_${stamp}.json`;
  let suffix = 2;
  while (existingFilenames.has(filename)) {
    filename = `snapshot_${stamp}_${suffix}.json`;
    suffix++;
  }

  const clonedWorkspace = normalizeWorkspace(
    JSON.parse(JSON.stringify(workspace)) as ScenarioWorkspace
  );
  const baseRecord: HistorySnapshot = {
    id: `${stamp}_${Math.random().toString(36).slice(2, 7)}`,
    filename,
    createdAt,
    reason,
    projectTitle: clonedWorkspace.project.title,
    sceneCount: clonedWorkspace.scenes.length,
    characterCount: clonedWorkspace.characters.length,
    plotCount: clonedWorkspace.plots.length,
    byteSize: 0,
    workspace: clonedWorkspace,
  };
  baseRecord.byteSize = computeUtf8ByteSize(JSON.stringify(baseRecord));
  return baseRecord;
}

async function loadHistoryFromBrowser(): Promise<HistorySnapshot[]> {
  try {
    const stored = await idbGet<unknown[]>(HISTORY_KEY);
    if (Array.isArray(stored)) {
      const parsed = stored
        .map((item) => parseSnapshotObject(item))
        .filter((item): item is HistorySnapshot => item !== null);
      return rotateHistorySnapshots(parsed);
    }
    return [];
  } catch {
    try {
      const raw = localStorage.getItem(LS_HISTORY_FALLBACK_KEY);
      if (!raw) return [];
      const parsedArr = safeJsonParse<unknown[]>(raw);
      if (!Array.isArray(parsedArr)) return [];
      const parsed = parsedArr
        .map((item) => parseSnapshotObject(item))
        .filter((item): item is HistorySnapshot => item !== null);
      return rotateHistorySnapshots(parsed);
    } catch {
      return [];
    }
  }
}

async function saveHistoryToBrowser(snapshots: HistorySnapshot[]): Promise<HistorySnapshot[]> {
  const rotated = rotateHistorySnapshots(snapshots);
  try {
    await idbSet(HISTORY_KEY, rotated);
    return rotated;
  } catch {
    // Respect localStorage quota by trimming oldest snapshots if needed
    let trimmed = [...rotated];
    while (trimmed.length > 0) {
      try {
        localStorage.setItem(LS_HISTORY_FALLBACK_KEY, JSON.stringify(trimmed));
        return trimmed;
      } catch {
        trimmed = trimmed.slice(0, -1);
      }
    }
    try {
      localStorage.removeItem(LS_HISTORY_FALLBACK_KEY);
    } catch {
      // Ignore storage cleanup error
    }
    return [];
  }
}

async function readHistoryFromDirectory(
  rootDir: FSDirectoryHandle
): Promise<HistorySnapshot[]> {
  try {
    const historyDir = await rootDir.getDirectoryHandle(HISTORY_DIR_NAME, { create: false });
    const loaded: HistorySnapshot[] = [];
    for await (const entry of historyDir.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) {
        try {
          const file = await entry.getFile();
          const text = await file.text();
          const parsed = parseSnapshotObject(
            safeJsonParse<unknown>(text),
            entry.name,
            computeUtf8ByteSize(text)
          );
          if (parsed) loaded.push(parsed);
        } catch {
          // Skip unreadable or non-snapshot JSON files
        }
      }
    }
    return rotateHistorySnapshots(loaded);
  } catch {
    return [];
  }
}

async function writeAndRotateHistoryInDirectory(
  rootDir: FSDirectoryHandle,
  snapshot: HistorySnapshot
): Promise<HistorySnapshot[]> {
  const historyDir = await rootDir.getDirectoryHandle(HISTORY_DIR_NAME, { create: true });
  const serialized = JSON.stringify(snapshot, null, 2);
  await writeTextFile(historyDir, snapshot.filename, serialized);

  // Scan all snapshot files in history/ and rotate down to MAX_HISTORY_SNAPSHOTS
  const allEntries: Array<{ filename: string; snapshot: HistorySnapshot }> = [];
  for await (const entry of historyDir.values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.json')) {
      try {
        const file = await entry.getFile();
        const text = await file.text();
        const parsed = parseSnapshotObject(
          safeJsonParse<unknown>(text),
          entry.name,
          computeUtf8ByteSize(text)
        );
        if (parsed) {
          allEntries.push({ filename: entry.name, snapshot: parsed });
        }
      } catch {
        // Leave unrelated non-snapshot JSON files untouched
      }
    }
  }

  const kept = rotateHistorySnapshots(
    allEntries.map((e) => e.snapshot),
    MAX_HISTORY_SNAPSHOTS
  );
  const keptFilenames = new Set(kept.map((s) => s.filename));

  if (typeof historyDir.removeEntry === 'function') {
    for (const entry of allEntries) {
      if (!keptFilenames.has(entry.filename)) {
        try {
          await historyDir.removeEntry(entry.filename);
        } catch {
          // Ignore file removal lock errors
        }
      }
    }
  }

  return kept;
}

async function deleteHistoryFileFromDirectory(
  rootDir: FSDirectoryHandle,
  filename: string
): Promise<void> {
  try {
    const historyDir = await rootDir.getDirectoryHandle(HISTORY_DIR_NAME, { create: false });
    if (typeof historyDir.removeEntry === 'function') {
      await historyDir.removeEntry(filename);
    }
  } catch {
    // Ignore if history/ folder or file does not exist
  }
}

/**
 * IndexedDB-first multi-project persistence manager with deduplicated binary media blobs.
 * Maintains 100% schema compatibility with PC FolioCraft for lossless local file transfer.
 */
export class StorageManager {
  private directoryHandle: FSDirectoryHandle | null = null;
  private activeProjectId: string | null = null;
  private saveCountSinceGc = 0;

  getConnectedDirectory(): FSDirectoryHandle | null {
    return this.directoryHandle;
  }

  setConnectedDirectory(handle: FSDirectoryHandle | null): void {
    this.directoryHandle = handle;
  }

  getActiveProjectIdSync(): string | null {
    return this.activeProjectId;
  }

  async load(): Promise<StorageLoadResult> {
    const browser = await loadWorkspaceFromBrowser();
    this.activeProjectId = browser.activeProjectId;
    return {
      workspace: browser.workspace,
      storageMode: browser.storageMode,
      activeProjectId: browser.activeProjectId,
      projects: browser.projects,
    };
  }

  async save(workspace: ScenarioWorkspace): Promise<{
    storageMode: StorageMode;
    directoryName?: string;
    projectSummary?: LocalProjectSummary;
  }> {
    const result = await saveWorkspaceToBrowser(workspace, this.activeProjectId ?? undefined);
    if (result.projectSummary) {
      this.activeProjectId = result.projectSummary.id;
    }

    this.saveCountSinceGc++;
    if (this.saveCountSinceGc >= 12) {
      this.saveCountSinceGc = 0;
      void gcOrphanedMediaBlobs();
    }

    if (this.directoryHandle) {
      await writeWorkspaceToDirectory(this.directoryHandle, workspace);
      return {
        storageMode: 'filesystem',
        directoryName: this.directoryHandle.name,
        projectSummary: result.projectSummary,
      };
    }

    return {
      storageMode: result.storageMode,
      projectSummary: result.projectSummary,
    };
  }

  async listProjects(): Promise<LocalProjectSummary[]> {
    try {
      const records = await idbGetAllFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME);
      return sortProjectSummaries(records.map(toProjectSummary));
    } catch {
      return [];
    }
  }

  async switchProject(projectId: string): Promise<{
    workspace: ScenarioWorkspace;
    activeProjectId: string;
    projects: LocalProjectSummary[];
  }> {
    const record = await idbGetFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME, projectId);
    if (!record || !record.workspace) {
      throw new Error('指定されたプロジェクトが見つかりませんでした。');
    }
    await idbSetInStore(META_STORE_NAME, projectId, META_ACTIVE_PROJECT_KEY);
    this.activeProjectId = projectId;
    const workspace = await hydrateWorkspaceFromIdb(record.workspace);
    const projects = await this.listProjects();
    return { workspace, activeProjectId: projectId, projects };
  }

  async createLocalProject(workspace: ScenarioWorkspace): Promise<{
    projectId: string;
    workspace: ScenarioWorkspace;
    projects: LocalProjectSummary[];
  }> {
    const normalized = normalizeWorkspace(workspace);
    const projectId = createLocalProjectId();
    await saveProjectRecordWithBlobs(projectId, normalized, undefined, true);
    this.activeProjectId = projectId;
    const projects = await this.listProjects();
    return { projectId, workspace: normalized, projects };
  }

  async importAsNewProject(workspace: ScenarioWorkspace): Promise<{
    projectId: string;
    workspace: ScenarioWorkspace;
    projects: LocalProjectSummary[];
  }> {
    return this.createLocalProject(workspace);
  }

  async duplicateProject(projectId: string): Promise<{
    projectId: string;
    workspace: ScenarioWorkspace;
    projects: LocalProjectSummary[];
  }> {
    const record = await idbGetFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME, projectId);
    if (!record || !record.workspace) {
      throw new Error('複製元のプロジェクトが見つかりませんでした。');
    }
    const hydrated = await hydrateWorkspaceFromIdb(record.workspace);
    const cloned: ScenarioWorkspace = normalizeWorkspace({
      ...JSON.parse(JSON.stringify(hydrated)),
      project: {
        ...hydrated.project,
        title: `${hydrated.project.title || '無題のプロジェクト'} (コピー)`,
      },
    });
    return this.createLocalProject(cloned);
  }

  async renameProject(projectId: string, newTitle: string): Promise<LocalProjectSummary[]> {
    const trimmed = newTitle.trim();
    if (!trimmed) return this.listProjects();
    const record = await idbGetFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME, projectId);
    if (!record) return this.listProjects();
    const updated: StoredLocalProjectRecord = {
      ...record,
      title: trimmed,
      updatedAt: new Date().toISOString(),
      workspace: {
        ...record.workspace,
        project: {
          ...record.workspace.project,
          title: trimmed,
        },
      },
    };
    await idbSetInStore(PROJECTS_STORE_NAME, updated);
    return this.listProjects();
  }

  async deleteLocalProject(projectId: string): Promise<{
    activeProjectId: string;
    workspace: ScenarioWorkspace;
    projects: LocalProjectSummary[];
  }> {
    const allBefore = await idbGetAllFromStore<StoredLocalProjectRecord>(PROJECTS_STORE_NAME);
    if (allBefore.length <= 1) {
      throw new Error('最後の1件のプロジェクトは削除できません。新規プロジェクトを作成してから削除してください。');
    }

    const db = await openDatabase();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([PROJECTS_STORE_NAME, PROJECT_HISTORY_STORE_NAME], 'readwrite');
        tx.objectStore(PROJECTS_STORE_NAME).delete(projectId);
        tx.objectStore(PROJECT_HISTORY_STORE_NAME).delete(projectId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('プロジェクト削除に失敗しました'));
      });
    } finally {
      db.close();
    }

    void gcOrphanedMediaBlobs();

    const remaining = sortProjectSummaries(
      allBefore.filter((p) => p.id !== projectId).map(toProjectSummary)
    );
    const nextActiveId =
      this.activeProjectId && this.activeProjectId !== projectId
        ? this.activeProjectId
        : remaining[0].id;

    return this.switchProject(nextActiveId);
  }

  async requestPersistentStorage(): Promise<{ persisted: boolean; supported: boolean }> {
    return requestPersistentStorage();
  }

  async getStorageDiagnostics(): Promise<StorageDiagnostics> {
    return getStorageDiagnostics();
  }

  async gcOrphanedMediaBlobs(): Promise<number> {
    return gcOrphanedMediaBlobs();
  }

  async connectDirectory(currentWorkspace?: ScenarioWorkspace): Promise<DirectoryConnectResult> {
    const result = await connectLocalDirectory(currentWorkspace);
    if (result.status === 'connected' && result.handle) {
      this.directoryHandle = result.handle;
      if (result.loadedWorkspace) {
        await saveWorkspaceToBrowser(result.loadedWorkspace, this.activeProjectId ?? undefined);
      }
      try {
        await idbSet(DIR_HANDLE_KEY, result.handle);
      } catch {
        // Ignore if handle serialization in IndexedDB is unsupported
      }
    }
    return result;
  }

  async initializeDirectory(
    handle: FSDirectoryHandle,
    workspace: ScenarioWorkspace
  ): Promise<void> {
    await writeWorkspaceToDirectory(handle, workspace);
    this.directoryHandle = handle;
    await saveWorkspaceToBrowser(workspace, this.activeProjectId ?? undefined);
    try {
      await idbSet(DIR_HANDLE_KEY, handle);
    } catch {
      // Ignore if handle serialization in IndexedDB is unsupported
    }
  }

  async reconnectStoredDirectory(): Promise<DirectoryConnectResult> {
    if (!canUseFileSystemAccess()) {
      return {
        status: 'fallback',
        message: '現在のブラウザでは端末内（IndexedDB）保存を使用します。',
      };
    }

    try {
      const storedHandle = await idbGet<FSDirectoryHandle>(DIR_HANDLE_KEY);
      if (!storedHandle) {
        return {
          status: 'cancelled',
          message: '再接続できる前回のフォルダ記録が見つかりませんでした。',
        };
      }

      const granted = await verifyDirectoryPermission(storedHandle, 'readwrite', true);
      if (!granted) {
        return {
          status: 'cancelled',
          message: `フォルダ「${storedHandle.name}」へのアクセス許可が得られませんでした。`,
        };
      }

      const existing = await readWorkspaceFromDirectory(storedHandle);
      if (existing) {
        this.directoryHandle = storedHandle;
        await saveWorkspaceToBrowser(existing, this.activeProjectId ?? undefined);
        return {
          status: 'connected',
          handle: storedHandle,
          loadedWorkspace: existing,
          message: `フォルダ「${storedHandle.name}」へ再接続しました。`,
        };
      }

      return {
        status: 'needs-init-choice',
        handle: storedHandle,
        message: `フォルダ「${storedHandle.name}」の開始方法を選択してください。`,
      };
    } catch {
      return {
        status: 'fallback',
        message: 'フォルダの再接続に失敗しました。',
      };
    }
  }

  async disconnectDirectory(): Promise<void> {
    this.directoryHandle = null;
    try {
      await idbDelete(DIR_HANDLE_KEY);
    } catch {
      // Ignore cleanup errors
    }
  }

  async resetToBrowserWorkspace(newWorkspace: ScenarioWorkspace): Promise<StorageMode> {
    await this.disconnectDirectory();
    const res = await saveWorkspaceToBrowser(newWorkspace, this.activeProjectId ?? undefined);
    return res.storageMode;
  }

  async pickParentDirectoryForNewProject(): Promise<ParentDirectoryPickResult> {
    if (!canUseFileSystemAccess()) {
      return {
        status: 'unsupported',
        message: 'モバイル・タブレット版では端末内（IndexedDB）に複数プロジェクトを直接作成・管理できます。',
      };
    }

    try {
      const handle = await window.showDirectoryPicker!({ mode: 'readwrite' });
      return { status: 'picked', handle };
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled' };
      }
      return {
        status: 'restricted',
        message: '現在の環境ではフォルダ直接参照が制限されています。端末内プロジェクト管理をご利用ください。',
      };
    }
  }

  async checkSubdirectoryExists(
    parentDir: FSDirectoryHandle,
    folderName: string
  ): Promise<boolean> {
    try {
      await parentDir.getDirectoryHandle(folderName, { create: false });
      return true;
    } catch {
      return false;
    }
  }

  async createProjectInNewSubdirectory(
    parentDir: FSDirectoryHandle,
    folderName: string,
    workspace: ScenarioWorkspace
  ): Promise<FSDirectoryHandle> {
    const subDir = await parentDir.getDirectoryHandle(folderName, { create: true });
    await this.initializeDirectory(subDir, workspace);
    return subDir;
  }

  async listHistory(): Promise<HistorySnapshot[]> {
    if (this.directoryHandle) {
      const fromDisk = await readHistoryFromDirectory(this.directoryHandle);
      if (this.activeProjectId) {
        try {
          await saveProjectHistoryWithBlobs(this.activeProjectId, fromDisk);
        } catch {
          // Ignore mirror failure
        }
      }
      return fromDisk;
    }
    if (this.activeProjectId) {
      try {
        return await loadProjectHistoryFromIdb(this.activeProjectId);
      } catch {
        // Fallback to legacy browser history if IDB unavailable
      }
    }
    return loadHistoryFromBrowser();
  }

  async saveHistorySnapshot(
    workspace: ScenarioWorkspace,
    reason: HistorySnapshotReason
  ): Promise<{
    snapshot: HistorySnapshot;
    snapshots: HistorySnapshot[];
    savedToDirectory: boolean;
  }> {
    const currentList = await this.listHistory();
    const existingNames = new Set(currentList.map((s) => s.filename));
    const snapshot = createHistorySnapshotRecord(workspace, reason, existingNames);

    if (this.directoryHandle) {
      const rotatedFromDisk = await writeAndRotateHistoryInDirectory(
        this.directoryHandle,
        snapshot
      );
      if (this.activeProjectId) {
        await saveProjectHistoryWithBlobs(this.activeProjectId, rotatedFromDisk);
      }
      return {
        snapshot,
        snapshots: rotatedFromDisk,
        savedToDirectory: true,
      };
    }

    if (this.activeProjectId) {
      const rotated = await saveProjectHistoryWithBlobs(this.activeProjectId, [
        snapshot,
        ...currentList,
      ]);
      void gcOrphanedMediaBlobs();
      return {
        snapshot,
        snapshots: rotated,
        savedToDirectory: false,
      };
    }

    const rotatedInBrowser = await saveHistoryToBrowser([snapshot, ...currentList]);
    return {
      snapshot,
      snapshots: rotatedInBrowser,
      savedToDirectory: false,
    };
  }

  async deleteHistorySnapshot(snapshotId: string): Promise<HistorySnapshot[]> {
    const currentList = await this.listHistory();
    const target = currentList.find((s) => s.id === snapshotId || s.filename === snapshotId);
    if (target && this.directoryHandle) {
      await deleteHistoryFileFromDirectory(this.directoryHandle, target.filename);
    }
    const nextList = currentList.filter(
      (s) => s.id !== snapshotId && s.filename !== snapshotId
    );
    if (this.activeProjectId) {
      const saved = await saveProjectHistoryWithBlobs(this.activeProjectId, nextList);
      void gcOrphanedMediaBlobs();
      return saved;
    }
    return saveHistoryToBrowser(nextList);
  }
}

export const storageManager = new StorageManager();
