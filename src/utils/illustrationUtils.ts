import type {
  ActiveMode,
  CharacterData,
  IllustrationAssetData,
  IllustrationAssetStatus,
  ReferenceImage,
  SceneData,
  VisibilityType,
  WorldSettingData,
} from '../types/scenario';
import {
  ILLUSTRATION_ASPECT_META,
  ILLUSTRATION_PURPOSE_META,
  normalizeIdeaTags,
  normalizeIllustrationAspectRatio,
  normalizeIllustrationPurpose,
  normalizeIllustrationSpec,
} from './ideaUtils';
import {
  MAX_ILLUSTRATION_IMAGES,
  filterReferenceImagesForMode,
  isReferenceImageVisibleInMode,
  normalizeReferenceImages,
} from './imageUtils';
import { resolveCharacterProfile } from './scenarioEngine';

export const ILLUSTRATION_ASSET_STATUS_ORDER: IllustrationAssetStatus[] = [
  'todo',
  'rough',
  'lineart',
  'coloring',
  'review',
  'done',
];

export const ILLUSTRATION_ASSET_STATUS_META: Record<
  IllustrationAssetStatus,
  { label: string; dotClass: string; badgeClass: string; progressWeight: number }
> = {
  todo: {
    label: '未着手',
    dotClass: 'bg-slate-400',
    badgeClass: 'border-slate-200 bg-slate-100 text-slate-700',
    progressWeight: 0,
  },
  rough: {
    label: 'ラフ',
    dotClass: 'bg-amber-400',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    progressWeight: 20,
  },
  lineart: {
    label: '線画',
    dotClass: 'bg-sky-400',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
    progressWeight: 45,
  },
  coloring: {
    label: '着彩',
    dotClass: 'bg-violet-500',
    badgeClass: 'border-violet-200 bg-violet-50 text-violet-800',
    progressWeight: 70,
  },
  review: {
    label: '確認中',
    dotClass: 'bg-indigo-500',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    progressWeight: 90,
  },
  done: {
    label: '完成',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    progressWeight: 100,
  },
};

export function normalizeIllustrationAssetStatus(raw: unknown): IllustrationAssetStatus {
  if (
    raw === 'todo' ||
    raw === 'rough' ||
    raw === 'lineart' ||
    raw === 'coloring' ||
    raw === 'review' ||
    raw === 'done'
  ) {
    return raw;
  }
  return 'todo';
}

export function normalizeIllustrationVisibility(raw: unknown): VisibilityType {
  if (raw === 'adult_only' || raw === 'general_alt') return raw;
  return 'common';
}

export function isIllustrationVisibleInMode(
  item: Pick<IllustrationAssetData, 'visibility'>,
  mode: ActiveMode
): boolean {
  return isReferenceImageVisibleInMode(item.visibility, mode);
}

export function getVisibleIllustrationImages(
  item: IllustrationAssetData | null | undefined,
  mode: ActiveMode
): ReferenceImage[] {
  if (!item || !isIllustrationVisibleInMode(item, mode)) return [];
  return filterReferenceImagesForMode(item.images, mode);
}

export function getIllustrationMainImage(
  item: IllustrationAssetData | null | undefined,
  mode: ActiveMode
): ReferenceImage | null {
  const visible = getVisibleIllustrationImages(item, mode);
  if (visible.length === 0) return null;
  if (item?.mainImageId) {
    const found = visible.find((img) => img.id === item.mainImageId);
    if (found) return found;
  }
  return visible[0];
}

function normalizeIdArray(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned = Array.from(
    new Set(
      raw
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter((v) => v.length > 0)
    )
  );
  return cleaned.length > 0 ? cleaned : undefined;
}

export function normalizeIllustrationAssetData(
  raw: Partial<IllustrationAssetData> | null | undefined,
  fallbackId: string,
  fallbackFilename: string,
  cleanFolder?: string
): IllustrationAssetData {
  const id =
    typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId;
  const title =
    typeof raw?.title === 'string' && raw.title.trim()
      ? raw.title.trim()
      : '無題のイラスト';
  const purpose = normalizeIllustrationPurpose(raw?.purpose) ?? 'illustration';
  const status = normalizeIllustrationAssetStatus(raw?.status);
  const visibility = normalizeIllustrationVisibility(raw?.visibility);
  const aspectRatio = normalizeIllustrationAspectRatio(raw?.aspectRatio);
  const colorPalette = normalizeIllustrationSpec({ colorPalette: raw?.colorPalette })?.colorPalette;
  const images = normalizeReferenceImages(raw?.images, MAX_ILLUSTRATION_IMAGES);
  const mainImageId =
    typeof raw?.mainImageId === 'string' &&
    images?.some((img) => img.id === raw.mainImageId)
      ? raw.mainImageId
      : undefined;

  const trimOpt = (v: unknown, maxLen: number): string | undefined => {
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    return t ? t.slice(0, maxLen) : undefined;
  };

  return {
    id,
    filename: fallbackFilename,
    folder: cleanFolder || undefined,
    title,
    purpose,
    status,
    visibility,
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(trimOpt(raw?.sizeMemo, 120) ? { sizeMemo: trimOpt(raw?.sizeMemo, 120) } : {}),
    ...(trimOpt(raw?.sourceFileMemo, 240)
      ? { sourceFileMemo: trimOpt(raw?.sourceFileMemo, 240) }
      : {}),
    ...(trimOpt(raw?.assignee, 80) ? { assignee: trimOpt(raw?.assignee, 80) } : {}),
    ...(trimOpt(raw?.dueDate, 40) ? { dueDate: trimOpt(raw?.dueDate, 40) } : {}),
    ...(trimOpt(raw?.composition, 240) ? { composition: trimOpt(raw?.composition, 240) } : {}),
    ...(trimOpt(raw?.lighting, 240) ? { lighting: trimOpt(raw?.lighting, 240) } : {}),
    ...(trimOpt(raw?.mood, 240) ? { mood: trimOpt(raw?.mood, 240) } : {}),
    ...(colorPalette ? { colorPalette } : {}),
    ...(normalizeIdArray(raw?.characterIds) ? { characterIds: normalizeIdArray(raw?.characterIds) } : {}),
    ...(normalizeIdArray(raw?.worldIds) ? { worldIds: normalizeIdArray(raw?.worldIds) } : {}),
    ...(normalizeIdArray(raw?.sceneIds) ? { sceneIds: normalizeIdArray(raw?.sceneIds) } : {}),
    ...(trimOpt(raw?.sourceIdeaId, 120) ? { sourceIdeaId: trimOpt(raw?.sourceIdeaId, 120) } : {}),
    tags: normalizeIdeaTags(raw?.tags),
    ...(typeof raw?.summary === 'string' && raw.summary.trim()
      ? { summary: raw.summary }
      : {}),
    ...(typeof raw?.progressMemo === 'string' && raw.progressMemo.trim()
      ? { progressMemo: raw.progressMemo }
      : {}),
    ...(mainImageId ? { mainImageId } : {}),
    ...(images ? { images } : {}),
    ...(trimOpt(raw?.updatedAt, 60) ? { updatedAt: trimOpt(raw?.updatedAt, 60) } : {}),
  };
}

export function getVisibilityLabel(visibility: VisibilityType): string {
  if (visibility === 'adult_only') return 'R18専用';
  if (visibility === 'general_alt') return '一般差替';
  return '共通';
}

/**
 * Option 4: Generates a copyable specification / commission order sheet
 * resolving linked characters (General/R18-aware), worlds, scenes, palette, and production info.
 */
export function buildIllustrationOrderSheetText(
  item: IllustrationAssetData,
  characters: CharacterData[],
  worldSettings: WorldSettingData[],
  scenes: SceneData[],
  activeMode: ActiveMode
): string {
  const modeLabel = activeMode === 'adult' ? 'R18モード' : '一般モード';
  const purposeLabel = ILLUSTRATION_PURPOSE_META[item.purpose]?.label ?? 'その他';
  const statusLabel = ILLUSTRATION_ASSET_STATUS_META[item.status]?.label ?? '未着手';
  const aspectLabel = item.aspectRatio
    ? ILLUSTRATION_ASPECT_META[item.aspectRatio]?.label ?? item.aspectRatio
    : '未指定';

  const lines: string[] = [];
  lines.push(`# イラスト制作仕様書：${item.title}`);
  lines.push(`- ステータス：${statusLabel}（公開区分：${getVisibilityLabel(item.visibility)} / ${modeLabel}基準）`);
  lines.push(`- 用途：${purposeLabel}`);
  lines.push(`- 比率・サイズ：${aspectLabel}${item.sizeMemo ? ` / ${item.sizeMemo}` : ''}`);
  if (item.assignee) lines.push(`- 担当：${item.assignee}`);
  if (item.dueDate) lines.push(`- 納期目安：${item.dueDate}`);
  if (item.sourceFileMemo) lines.push(`- 原本ファイル：${item.sourceFileMemo}`);
  if (item.composition) lines.push(`- 構図・カメラ：${item.composition}`);
  if (item.lighting) lines.push(`- 光・時間帯：${item.lighting}`);
  if (item.mood) lines.push(`- 雰囲気・ムード：${item.mood}`);

  if ((item.colorPalette ?? []).length > 0) {
    const palette = (item.colorPalette ?? [])
      .map((c) => (c.label ? `${c.label}(${c.hex})` : c.hex))
      .join(' / ');
    lines.push(`- 配色パレット：${palette}`);
  }

  if (item.summary?.trim()) {
    lines.push('', '## 概要・演出ポイント', item.summary.trim());
  }

  const linkedChars = (item.characterIds ?? [])
    .map((id) => characters.find((c) => c.id === id))
    .filter((c): c is CharacterData => Boolean(c));
  if (linkedChars.length > 0) {
    lines.push('', `## 登場キャラクター（${modeLabel}）`);
    for (const ch of linkedChars) {
      const resolved = resolveCharacterProfile(ch, activeMode);
      const parts = [
        resolved.ageDisplay ? `年齢:${resolved.ageDisplay}` : '',
        ch.common.occupation ? `職業:${ch.common.occupation}` : '',
        ch.common.affiliation ? `所属:${ch.common.affiliation}` : '',
        ch.common.height ? `身長:${ch.common.height}` : '',
        ch.common.hairstyle ? `髪:${ch.common.hairstyle}` : '',
        ch.common.facialFeatures ? `顔立ち:${ch.common.facialFeatures}` : '',
        ch.common.bodyType ? `体格:${ch.common.bodyType}` : '',
        resolved.costume ? `衣装:${resolved.costume}` : '',
      ].filter(Boolean);
      lines.push(`- **${resolved.name}**${parts.length > 0 ? `：${parts.join(' / ')}` : ''}`);
      if (ch.common.personality) {
        lines.push(`  - 性格・雰囲気：${ch.common.personality.replace(/\r?\n/g, ' ')}`);
      }
    }
  }

  const linkedWorlds = (item.worldIds ?? [])
    .map((id) => worldSettings.find((w) => w.id === id))
    .filter((w): w is WorldSettingData => Boolean(w));
  if (linkedWorlds.length > 0) {
    lines.push('', '## 舞台・世界観・小物');
    for (const w of linkedWorlds) {
      lines.push(`- **${w.name}**${w.summary ? `：${w.summary}` : ''}`);
      if (activeMode === 'adult' && w.enableAdultNote && w.adultNote) {
        lines.push(`  - R18補足：${w.adultNote.replace(/\r?\n/g, ' ')}`);
      }
    }
  }

  const linkedScenes = (item.sceneIds ?? [])
    .map((id) => scenes.find((s) => s.sceneId === id))
    .filter((s): s is SceneData => Boolean(s));
  if (linkedScenes.length > 0) {
    lines.push('', '## 使用シーン');
    for (const sc of linkedScenes) {
      lines.push(`- ${sc.title}（${sc.sceneId}）`);
    }
  }

  const visibleImgs = getVisibleIllustrationImages(item, activeMode);
  if (visibleImgs.length > 0) {
    lines.push('', `## 登録済み画像・差分（${visibleImgs.length}枚）`);
    for (const img of visibleImgs) {
      const mainMark = item.mainImageId === img.id ? ' [メイン]' : '';
      lines.push(
        `- ${img.label || '無題'}${mainMark}（${getVisibilityLabel(img.visibility)}）`
      );
    }
  }

  if (item.progressMemo?.trim()) {
    lines.push('', '## 工程メモ・確認事項', item.progressMemo.trim());
  }

  return lines.join('\n');
}

/**
 * Option 5: Exports a Markdown progress table for all visible illustrations.
 */
export function buildIllustrationProgressMarkdown(
  items: IllustrationAssetData[],
  characters: CharacterData[],
  scenes: SceneData[],
  activeMode: ActiveMode
): string {
  const visibleItems = items.filter((it) => isIllustrationVisibleInMode(it, activeMode));
  const doneCount = visibleItems.filter((it) => it.status === 'done').length;
  const charMap = new Map(characters.map((c) => [c.id, c.common.name]));
  const sceneMap = new Map(scenes.map((s) => [s.sceneId, s.title]));

  const esc = (s?: string) => (s ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ').trim();

  const lines: string[] = [
    `# イラスト制作進行表（${activeMode === 'adult' ? 'R18モード' : '一般モード'}）`,
    '',
    `- 完成状況：${doneCount} / ${visibleItems.length} 件`,
    '',
    '| タイトル | フォルダ | 用途 | ステータス | 公開区分 | 登場キャラ | 使用シーン | 担当 | 納期 | 画像数 | 原本ファイル |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | ---: | :--- |',
  ];

  for (const it of visibleItems) {
    const chars = (it.characterIds ?? []).map((id) => charMap.get(id)).filter(Boolean).join('・');
    const scs = (it.sceneIds ?? []).map((id) => sceneMap.get(id)).filter(Boolean).join('・');
    const imgCount = getVisibleIllustrationImages(it, activeMode).length;
    lines.push(
      `| ${esc(it.title)} | ${esc(it.folder || '直下')} | ${esc(ILLUSTRATION_PURPOSE_META[it.purpose]?.label)} | ${esc(ILLUSTRATION_ASSET_STATUS_META[it.status]?.label)} | ${esc(getVisibilityLabel(it.visibility))} | ${esc(chars)} | ${esc(scs)} | ${esc(it.assignee)} | ${esc(it.dueDate)} | ${imgCount} | ${esc(it.sourceFileMemo)} |`
    );
  }

  return lines.join('\n') + '\n';
}

/**
 * Option 5: Exports a UTF-8 BOM CSV progress table for Excel / Google Sheets.
 */
export function buildIllustrationProgressCsv(
  items: IllustrationAssetData[],
  characters: CharacterData[],
  scenes: SceneData[],
  activeMode: ActiveMode
): string {
  const visibleItems = items.filter((it) => isIllustrationVisibleInMode(it, activeMode));
  const charMap = new Map(characters.map((c) => [c.id, c.common.name]));
  const sceneMap = new Map(scenes.map((s) => [s.sceneId, s.title]));

  const csvCell = (val?: string | number) => {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = [
    'ID',
    'タイトル',
    'フォルダ',
    '用途',
    'ステータス',
    '公開区分',
    '比率',
    'サイズ・DPI',
    '登場キャラ',
    '使用シーン',
    '担当',
    '納期',
    '画像枚数',
    '原本ファイル',
    '概要',
  ];

  const rows = [header.map(csvCell).join(',')];
  for (const it of visibleItems) {
    const chars = (it.characterIds ?? []).map((id) => charMap.get(id)).filter(Boolean).join(' / ');
    const scs = (it.sceneIds ?? []).map((id) => sceneMap.get(id)).filter(Boolean).join(' / ');
    const imgCount = getVisibleIllustrationImages(it, activeMode).length;
    rows.push(
      [
        it.id,
        it.title,
        it.folder || '',
        ILLUSTRATION_PURPOSE_META[it.purpose]?.label ?? '',
        ILLUSTRATION_ASSET_STATUS_META[it.status]?.label ?? '',
        getVisibilityLabel(it.visibility),
        it.aspectRatio ? ILLUSTRATION_ASPECT_META[it.aspectRatio]?.label ?? it.aspectRatio : '',
        it.sizeMemo ?? '',
        chars,
        scs,
        it.assignee ?? '',
        it.dueDate ?? '',
        imgCount,
        it.sourceFileMemo ?? '',
        it.summary ?? '',
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return '\uFEFF' + rows.join('\r\n') + '\r\n';
}

/**
 * Option 5: Triggers a browser download for a single ReferenceImage dataUrl.
 */
export function downloadReferenceImage(image: ReferenceImage, baseTitle: string): void {
  const mimeMatch = image.dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,/);
  const rawExt = mimeMatch?.[1]?.toLowerCase() ?? 'webp';
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const safeBase = `${baseTitle}_${image.label || image.id}`
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 80);

  const link = document.createElement('a');
  link.href = image.dataUrl;
  link.download = `${safeBase || 'illustration'}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
