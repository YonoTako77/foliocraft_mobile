import type {
  ActiveMode,
  CharacterData,
  IdeaKind,
  IdeaNoteData,
  IdeaStatus,
  IllustrationAspectRatio,
  IllustrationColorSwatch,
  IllustrationPurpose,
  IllustrationSpec,
  WorldSettingData,
} from '../types/scenario';
import { resolveCharacterProfile } from './scenarioEngine';

export const IDEA_STATUS_META: Record<
  IdeaStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  spark: {
    label: '着想中',
    dotClass: 'bg-amber-400',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  drafting: {
    label: '整理中',
    dotClass: 'bg-sky-500',
    badgeClass: 'border-sky-200 bg-sky-50 text-sky-800',
  },
  adopted: {
    label: '採用済み',
    dotClass: 'bg-emerald-500',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
};

export const IDEA_KIND_META: Record<IdeaKind, { label: string; shortLabel: string }> = {
  note: { label: 'テキストメモ', shortLabel: 'メモ' },
  illustration: { label: 'イラスト案', shortLabel: 'イラスト' },
};

export const ILLUSTRATION_PURPOSE_META: Record<IllustrationPurpose, { label: string }> = {
  cover: { label: '表紙・カバー' },
  illustration: { label: '一枚絵・メインイラスト' },
  stand: { label: '立ち絵・キャラデザ' },
  still: { label: '挿絵・イベントスチル' },
  key_visual: { label: 'キービジュアル・告知絵' },
  diff: { label: '差分・表情／衣装案' },
  manga_name: { label: 'マンガネーム' },
  manga_page: { label: 'マンガ原稿' },
  other: { label: 'その他' },
};

export const ILLUSTRATION_ASPECT_META: Record<
  IllustrationAspectRatio,
  { label: string; ratioW: number; ratioH: number; hint: string }
> = {
  '16:9': { label: '16:9（横長・スチル）', ratioW: 16, ratioH: 9, hint: '例: 2560×1440px' },
  '4:3': { label: '4:3（横・標準）', ratioW: 4, ratioH: 3, hint: '例: 2400×1800px' },
  '3:4': { label: '3:4（縦・挿絵）', ratioW: 3, ratioH: 4, hint: '例: 1800×2400px' },
  b5_portrait: { label: 'B5縦（同人表紙）', ratioW: 182, ratioH: 257, hint: '例: 2508×3541px / 350dpi' },
  '1:1': { label: '1:1（正方形・アイコン）', ratioW: 1, ratioH: 1, hint: '例: 2048×2048px' },
  '9:16': { label: '9:16（縦長・スマホ壁紙）', ratioW: 9, ratioH: 16, hint: '例: 1440×2560px' },
  free: { label: '自由比率', ratioW: 4, ratioH: 3, hint: 'サイズを自由にメモ' },
};

export const ILLUSTRATION_QUICK_CHIPS = {
  composition: [
    'バストアップ',
    '全身',
    '俯瞰（ハイアングル）',
    '煽り（ローアングル）',
    '斜め後ろ・見返り',
    '引きのロング',
    'クローズアップ',
    '対角線構図',
    '三分割・余白多め',
    '見開き構図',
  ],
  lighting: [
    '逆光・リムライト',
    '夕焼け・西日',
    '木漏れ日',
    '月明かり・青白い光',
    '間接照明・暖色',
    'ネオン・反射光',
    'やわらかい自然光',
    '強いコントラスト・スポット光',
  ],
  mood: [
    '静謐・切ない',
    'ドラマチック',
    '甘め・親密',
    '爽やか・透明感',
    '緊張感・シリアス',
    'ノスタルジック',
    '退廃的・耽美',
    'エモーショナル',
  ],
} as const;

export const ILLUSTRATION_PALETTE_PRESETS: Array<{
  id: string;
  label: string;
  swatches: IllustrationColorSwatch[];
}> = [
  {
    id: 'sunset',
    label: '夕暮れ・ノスタルジー',
    swatches: [
      { hex: '#f97316', label: '西日' },
      { hex: '#fbbf24', label: 'ハイライト' },
      { hex: '#312e81', label: '影・空' },
      { hex: '#fef3c7', label: '空気感' },
    ],
  },
  {
    id: 'moonlight',
    label: '夜・月明かり',
    swatches: [
      { hex: '#0f172a', label: '夜空' },
      { hex: '#38bdf8', label: '月光' },
      { hex: '#e2e8f0', label: 'ハイライト' },
      { hex: '#f43f5e', label: 'アクセント' },
    ],
  },
  {
    id: 'pastel',
    label: '透明感・昼',
    swatches: [
      { hex: '#e0f2fe', label: 'ベース' },
      { hex: '#60a5fa', label: '空・主色' },
      { hex: '#fda4af', label: '差し色' },
      { hex: '#ffffff', label: '光' },
    ],
  },
  {
    id: 'dramatic',
    label: '深紅・シリアス',
    swatches: [
      { hex: '#18181b', label: '背景' },
      { hex: '#be123c', label: 'メイン' },
      { hex: '#d4af37', label: '装飾・光' },
      { hex: '#f8fafc', label: '肌・抜き' },
    ],
  },
];

export interface IdeaTemplateDef {
  id: string;
  label: string;
  description: string;
  category: 'story' | 'illustration';
  content: string;
}

export const IDEA_TEMPLATES: IdeaTemplateDef[] = [
  {
    id: 'concept',
    label: '企画の種（テーマ・あらすじ）',
    description: '核となるコンセプト・見どころ・流れを整理',
    category: 'story',
    content: `## テーマ・ひとことコンセプト
- 

## 見どころ・刺したい感情
- 

## あらすじの種（起・承・転・結の断片）
- 導入：
- 展開：
- 山場：
- 余韻：

## まだ決まっていない問い・保留メモ
- [ ] `,
  },
  {
    id: 'dialogue',
    label: '場面・セリフ断片',
    description: '浮かんだ掛け合い・印象的な情景を書き留める',
    category: 'story',
    content: `## 浮かんだ情景・空気感
- 

## セリフ断片
- 「」
- 「」

## この場面で動かしたい感情・関係性
- `,
  },
  {
    id: 'foreshadow',
    label: '伏線・展開アイデア',
    description: '違和感・秘密・回収のタイミングをメモ',
    category: 'story',
    content: `## 仕掛けたい秘密・伏線
- 

## 読者への見せ方（ヒント・ミスリード）
- 

## 回収タイミングと変化
- 

## 確認タスク
- [ ] `,
  },
  {
    id: 'character_seed',
    label: 'キャラ・関係性の種',
    description: '人物の核・ギャップ・他キャラとの化学反応',
    category: 'story',
    content: `## 仮名・第一印象
- 

## 表の顔と裏の顔（ギャップ）
- 表：
- 裏：

## 誰とどうぶつかるか（関係性の種）
- `,
  },
  // Option 1: Illustration-specific brainstorming templates
  {
    id: 'illust_cover',
    label: '一枚絵・表紙ラフ設計',
    description: '主役・視線誘導・タイトル余白・背景まで整理',
    category: 'illustration',
    content: `## 一番見せたい魅力（主役・焦点）
- 

## 構図・カメラ・視線誘導
- カメラ位置：
- 前景／中景（キャラ）／背景：
- タイトルロゴ・文字を置く余白：

## 表情・ポーズ・手の仕草
- 表情・視線：
- ポーズ・重心：
- 衣装のなびき・小物：

## 光源・色調・仕上げメモ
- 光源と影の方向：
- 仕上げの質感（空気感・ボケ・粒子等）：

## ラフ〜仕上げチェック
- [ ] シルエットだけで誰か・何をしているか伝わるか
- [ ] 顔・一番見せたい箇所にコントラストが集まっているか
- [ ] タイトル文字やトリミング位置と被らないか`,
  },
  {
    id: 'illust_stand',
    label: '立ち絵・衣装デザイン案',
    description: 'シルエット・配色比率・小物・表情差分を設計',
    category: 'illustration',
    content: `## デザインコンセプト・第一印象
- 

## シルエットと配色バランス（70:25:5）
- ベース色（70%）：
- メイン色（25%）：
- アクセント色（5%）：

## パーツ別ディテール
- 髪型・髪飾り：
- トップス・アウター：
- ボトムス・靴：
- 特徴的な小物・アクセサリー：

## 表情・ポーズ差分案
- 基本：
- 笑顔／照れ：
- シリアス／驚き：

## 作画メモ・注意点
- [ ] 背面や横から見たときの構造メモを残す
- [ ] キャラ設定の髪色・瞳・身長比と矛盾がないか確認`,
  },
  {
    id: 'illust_still',
    label: '挿絵・イベントスチル演出メモ',
    description: '物語の前後関係・距離感・感情のピークを設計',
    category: 'illustration',
    content: `## 該当シーン・前後の流れ
- 直前の出来事：
- この瞬間の感情ピーク：

## キャラクターの距離感・関係性表現
- 視線の交差：
- 触れ合い・仕草：

## 空間と演出要素
- 時間帯・天候：
- 物語を象徴する小物（画面内に映すもの）：
- 画面効果（光条・花びら・雨粒・ボケ等）：

## 確認タスク
- [ ] 本文の描写（時間帯・服装・持ち物）と一致しているか
- [ ] セリフなしでも状況が伝わる絵になっているか`,
  },
  {
    id: 'illust_r18_diff',
    label: 'R18差分・シチュエーション設計',
    description: '通常版との差異・衣装崩れ・段階差分を整理',
    category: 'illustration',
    content: `## シチュエーション・関係性の前提
- 場所・時間帯・照明：
- 二人の温度感・感情の流れ：

## 衣装状態・着崩しメモ
- ベース衣装：
- 差分での変化（脱衣・着崩し・乱れ）：

## 段階差分プラン
- 差分1（導入・雰囲気）：
- 差分2（接触・表情変化）：
- 差分3（ピーク・余韻）：

## 演出・表現チェック
- [ ] 表情（瞳・赤面・吐息・汗）の描き分け
- [ ] 一般用サンプル／修正版のトリミング範囲を想定`,
  },
];

export function normalizeIdeaStatus(raw: unknown): IdeaStatus {
  if (raw === 'drafting' || raw === 'adopted' || raw === 'spark') {
    return raw;
  }
  return 'spark';
}

export function normalizeIdeaKind(raw: unknown): IdeaKind {
  return raw === 'illustration' ? 'illustration' : 'note';
}

export function normalizeIllustrationPurpose(raw: unknown): IllustrationPurpose | undefined {
  if (
    raw === 'cover' ||
    raw === 'illustration' ||
    raw === 'stand' ||
    raw === 'still' ||
    raw === 'key_visual' ||
    raw === 'diff' ||
    raw === 'manga_name' ||
    raw === 'manga_page' ||
    raw === 'other'
  ) {
    return raw;
  }
  return undefined;
}

export function normalizeIllustrationAspectRatio(raw: unknown): IllustrationAspectRatio | undefined {
  if (
    raw === '16:9' ||
    raw === '4:3' ||
    raw === '3:4' ||
    raw === '1:1' ||
    raw === '9:16' ||
    raw === 'b5_portrait' ||
    raw === 'free'
  ) {
    return raw;
  }
  return undefined;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function normalizeIllustrationSpec(raw: unknown): IllustrationSpec | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Partial<IllustrationSpec>;
  const purpose = normalizeIllustrationPurpose(obj.purpose);
  const aspectRatio = normalizeIllustrationAspectRatio(obj.aspectRatio);
  const sizeMemo = typeof obj.sizeMemo === 'string' ? obj.sizeMemo.trim().slice(0, 80) : '';
  const composition = typeof obj.composition === 'string' ? obj.composition.trim().slice(0, 200) : '';
  const lighting = typeof obj.lighting === 'string' ? obj.lighting.trim().slice(0, 200) : '';
  const mood = typeof obj.mood === 'string' ? obj.mood.trim().slice(0, 200) : '';

  const characterIds = Array.isArray(obj.characterIds)
    ? Array.from(
        new Set(
          obj.characterIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )
    : [];

  const worldIds = Array.isArray(obj.worldIds)
    ? Array.from(
        new Set(
          obj.worldIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        )
      )
    : [];

  const colorPalette: IllustrationColorSwatch[] = [];
  if (Array.isArray(obj.colorPalette)) {
    for (const item of obj.colorPalette) {
      if (colorPalette.length >= 8) break;
      if (!item || typeof item !== 'object') continue;
      const rawHex = typeof item.hex === 'string' ? item.hex.trim() : '';
      if (!HEX_COLOR_RE.test(rawHex)) continue;
      const label = typeof item.label === 'string' ? item.label.trim().slice(0, 24) : '';
      colorPalette.push({
        hex: rawHex.toLowerCase(),
        ...(label ? { label } : {}),
      });
    }
  }

  const hasAny =
    Boolean(purpose) ||
    Boolean(aspectRatio) ||
    Boolean(sizeMemo) ||
    Boolean(composition) ||
    Boolean(lighting) ||
    Boolean(mood) ||
    characterIds.length > 0 ||
    worldIds.length > 0 ||
    colorPalette.length > 0;

  if (!hasAny) return undefined;

  return {
    ...(purpose ? { purpose } : {}),
    ...(aspectRatio ? { aspectRatio } : {}),
    ...(sizeMemo ? { sizeMemo } : {}),
    ...(characterIds.length > 0 ? { characterIds } : {}),
    ...(worldIds.length > 0 ? { worldIds } : {}),
    ...(composition ? { composition } : {}),
    ...(lighting ? { lighting } : {}),
    ...(mood ? { mood } : {}),
    ...(colorPalette.length > 0 ? { colorPalette } : {}),
  };
}

export function normalizeIdeaTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/^#+/, '').slice(0, 32);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
  }
  return out;
}

function escapeYamlScalar(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (/[:#[\]{},&*!|>'"%@`]|^\s|\s$/.test(clean) || clean === '') {
    return JSON.stringify(clean);
  }
  return clean;
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    if (trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (typeof parsed === 'string') return parsed;
      } catch {
        // Fallback to manual strip
      }
    }
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseYamlStringArray(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
      }
    } catch {
      // Fallback to comma split
    }
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((t) => unquoteYamlScalar(t))
      .filter(Boolean);
  }
  return trimmed
    .split(',')
    .map((t) => unquoteYamlScalar(t))
    .filter(Boolean);
}

export function serializeIdeaMarkdown(idea: IdeaNoteData): string {
  const tags = normalizeIdeaTags(idea.tags);
  const status = normalizeIdeaStatus(idea.status);
  const kind = normalizeIdeaKind(idea.kind);
  const spec = normalizeIllustrationSpec(idea.illustration);

  const lines: string[] = [
    '---',
    `id: ${escapeYamlScalar(idea.id)}`,
    `kind: ${kind}`,
    `title: ${escapeYamlScalar(idea.title || idea.id)}`,
    `status: ${status}`,
    `tags: [${tags.map(escapeYamlScalar).join(', ')}]`,
  ];

  if (spec) {
    if (spec.purpose) lines.push(`illustPurpose: ${spec.purpose}`);
    if (spec.aspectRatio) lines.push(`illustAspectRatio: ${escapeYamlScalar(spec.aspectRatio)}`);
    if (spec.sizeMemo) lines.push(`illustSizeMemo: ${escapeYamlScalar(spec.sizeMemo)}`);
    if (spec.characterIds && spec.characterIds.length > 0) {
      lines.push(`illustCharacters: [${spec.characterIds.map(escapeYamlScalar).join(', ')}]`);
    }
    if (spec.worldIds && spec.worldIds.length > 0) {
      lines.push(`illustWorlds: [${spec.worldIds.map(escapeYamlScalar).join(', ')}]`);
    }
    if (spec.composition) lines.push(`illustComposition: ${escapeYamlScalar(spec.composition)}`);
    if (spec.lighting) lines.push(`illustLighting: ${escapeYamlScalar(spec.lighting)}`);
    if (spec.mood) lines.push(`illustMood: ${escapeYamlScalar(spec.mood)}`);
    if (spec.colorPalette && spec.colorPalette.length > 0) {
      lines.push(`illustPalette: ${JSON.stringify(spec.colorPalette)}`);
    }
  }

  if (idea.updatedAt) {
    lines.push(`updatedAt: ${escapeYamlScalar(idea.updatedAt)}`);
  }
  lines.push('---', '');

  const normalizedBody = (idea.body ?? '').replace(/\r\n/g, '\n');
  return `${lines.join('\n')}${normalizedBody}`;
}

export function parseIdeaMarkdown(filename: string, rawContent: string): IdeaNoteData {
  const stem = filename.replace(/\.(md|txt)$/i, '') || 'idea';
  const normalized = rawContent.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/);

  if (!fmMatch) {
    const bodyText = normalized.replace(/^\n+/, '');
    const h1Match = bodyText.match(/^#\s+(.+?)(?:\n|$)/);
    return {
      id: stem,
      filename: filename.toLowerCase().endsWith('.md') ? filename : `${stem}.md`,
      kind: 'note',
      title: h1Match ? h1Match[1].trim() || stem : stem,
      status: 'spark',
      tags: [],
      body: bodyText,
    };
  }

  const fmText = fmMatch[1];
  const body = (fmMatch[2] ?? '').replace(/^\n/, '');
  const meta: Record<string, string> = {};

  for (const line of fmText.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    meta[key] = val;
  }

  const parsedTags = parseYamlStringArray(meta.tags ?? '');
  const id = unquoteYamlScalar(meta.id ?? '') || stem;
  const kind = normalizeIdeaKind(unquoteYamlScalar(meta.kind ?? ''));
  const title = unquoteYamlScalar(meta.title ?? '') || stem;
  const status = normalizeIdeaStatus(unquoteYamlScalar(meta.status ?? ''));
  const updatedAt = unquoteYamlScalar(meta.updatedAt ?? '') || undefined;

  let parsedPalette: IllustrationColorSwatch[] | undefined;
  if (meta.illustPalette) {
    try {
      const json = JSON.parse(meta.illustPalette);
      if (Array.isArray(json)) parsedPalette = json as IllustrationColorSwatch[];
    } catch {
      // Ignore malformed palette
    }
  }

  const illustration = normalizeIllustrationSpec({
    purpose: unquoteYamlScalar(meta.illustPurpose ?? ''),
    aspectRatio: unquoteYamlScalar(meta.illustAspectRatio ?? ''),
    sizeMemo: unquoteYamlScalar(meta.illustSizeMemo ?? ''),
    characterIds: parseYamlStringArray(meta.illustCharacters ?? ''),
    worldIds: parseYamlStringArray(meta.illustWorlds ?? ''),
    composition: unquoteYamlScalar(meta.illustComposition ?? ''),
    lighting: unquoteYamlScalar(meta.illustLighting ?? ''),
    mood: unquoteYamlScalar(meta.illustMood ?? ''),
    colorPalette: parsedPalette,
  });

  return {
    id,
    filename: filename.toLowerCase().endsWith('.md') ? filename : `${stem}.md`,
    kind,
    title,
    status,
    tags: normalizeIdeaTags(parsedTags),
    body,
    ...(illustration ? { illustration } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function toggleChecklistLineInBody(body: string, lineIndex: number): string {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return body;
  const line = lines[lineIndex];
  const uncheckedMatch = line.match(/^(\s*[-*]\s+)\[ \](.*)$/);
  if (uncheckedMatch) {
    lines[lineIndex] = `${uncheckedMatch[1]}[x]${uncheckedMatch[2]}`;
    return lines.join('\n');
  }
  const checkedMatch = line.match(/^(\s*[-*]\s+)\[[xX]\](.*)$/);
  if (checkedMatch) {
    lines[lineIndex] = `${checkedMatch[1]}[ ]${checkedMatch[2]}`;
    return lines.join('\n');
  }
  return body;
}

/**
 * Option 2: Generate a structured illustration specification / commission brief
 * or drawing checklist from the idea's illustration spec + linked character & world profiles.
 */
export function buildIllustrationBriefText(
  idea: IdeaNoteData,
  characters: CharacterData[],
  worldSettings: WorldSettingData[],
  activeMode: ActiveMode,
  format: 'brief' | 'checklist'
): string {
  const spec = idea.illustration ?? {};
  const purposeLabel = spec.purpose ? ILLUSTRATION_PURPOSE_META[spec.purpose].label : '未指定';
  const aspectLabel = spec.aspectRatio ? ILLUSTRATION_ASPECT_META[spec.aspectRatio].label : '未指定';
  const modeLabel = activeMode === 'adult' ? 'R18モード参照' : '一般用モード参照';

  const linkedChars = (spec.characterIds ?? [])
    .map((id) => characters.find((c) => c.id === id))
    .filter((c): c is CharacterData => Boolean(c));

  const linkedWorlds = (spec.worldIds ?? [])
    .map((id) => worldSettings.find((w) => w.id === id))
    .filter((w): w is WorldSettingData => Boolean(w));

  const lines: string[] = [];

  if (format === 'brief') {
    lines.push(`## イラスト制作仕様メモ（${idea.title || '無題'}）`);
    lines.push(`- 用途：${purposeLabel}`);
    lines.push(
      `- 比率・サイズ：${aspectLabel}${spec.sizeMemo ? ` / ${spec.sizeMemo}` : ''}`
    );
    if (spec.composition) lines.push(`- 構図・カメラ：${spec.composition}`);
    if (spec.lighting) lines.push(`- ライティング：${spec.lighting}`);
    if (spec.mood) lines.push(`- 雰囲気・ムード：${spec.mood}`);
    if ((spec.colorPalette ?? []).length > 0) {
      const paletteStr = (spec.colorPalette ?? [])
        .map((c) => (c.label ? `${c.label}(${c.hex})` : c.hex))
        .join(' / ');
      lines.push(`- 配色パレット：${paletteStr}`);
    }

    if (linkedChars.length > 0) {
      lines.push('', `### 登場キャラクター（${modeLabel}）`);
      for (const ch of linkedChars) {
        const resolved = resolveCharacterProfile(ch, activeMode);
        const parts: string[] = [];
        if (resolved.ageDisplay) parts.push(`年齢目安:${resolved.ageDisplay}`);
        if (ch.common.occupation) parts.push(`職業:${ch.common.occupation}`);
        if (ch.common.affiliation) parts.push(`所属:${ch.common.affiliation}`);
        if (ch.common.height) parts.push(`身長:${ch.common.height}`);
        if (ch.common.hairstyle) parts.push(`髪:${ch.common.hairstyle}`);
        if (ch.common.facialFeatures) parts.push(`顔立ち:${ch.common.facialFeatures}`);
        if (ch.common.bodyType) parts.push(`体格:${ch.common.bodyType}`);
        if (resolved.costume) parts.push(`服装:${resolved.costume}`);
        if (ch.common.posture) parts.push(`所作:${ch.common.posture}`);
        lines.push(`- **${resolved.name}**${parts.length > 0 ? `：${parts.join(' / ')}` : ''}`);
        if (ch.common.personality) {
          lines.push(`  - 性格・雰囲気：${ch.common.personality.replace(/\r?\n/g, ' ')}`);
        }
      }
    }

    if (linkedWorlds.length > 0) {
      lines.push('', '### 舞台・世界観・小物');
      for (const w of linkedWorlds) {
        lines.push(`- **${w.name}**${w.summary ? `：${w.summary}` : ''}`);
        if (activeMode === 'adult' && w.enableAdultNote && w.adultNote) {
          lines.push(`  - R18補足：${w.adultNote.replace(/\r?\n/g, ' ')}`);
        }
      }
    }

    return lines.join('\n');
  }

  // format === 'checklist'
  lines.push(`## 作画チェックリスト（${idea.title || '無題'}）`);
  lines.push(`- [ ] 構図・比率（${aspectLabel}${spec.sizeMemo ? ` / ${spec.sizeMemo}` : ''}）の確認`);
  if (spec.composition) lines.push(`- [ ] 構図指定「${spec.composition}」の反映`);
  if (spec.lighting) lines.push(`- [ ] ライティング「${spec.lighting}」の光源統一`);
  if ((spec.colorPalette ?? []).length > 0) {
    const paletteStr = (spec.colorPalette ?? [])
      .map((c) => (c.label ? `${c.label}(${c.hex})` : c.hex))
      .join(' / ');
    lines.push(`- [ ] 配色バランス（${paletteStr}）`);
  }
  for (const ch of linkedChars) {
    const resolved = resolveCharacterProfile(ch, activeMode);
    const visualDetails = [
      ch.common.hairstyle ? `髪:${ch.common.hairstyle}` : '',
      ch.common.facialFeatures ? `顔立ち:${ch.common.facialFeatures}` : '',
      resolved.costume ? `衣装:${resolved.costume}` : '',
      ch.common.bodyType ? `体格:${ch.common.bodyType}` : '',
    ].filter(Boolean);
    lines.push(
      `- [ ] ${resolved.name} の外見・衣装確認${visualDetails.length > 0 ? `（${visualDetails.join(' / ')}）` : ''}`
    );
  }
  for (const w of linkedWorlds) {
    lines.push(`- [ ] 背景・小物「${w.name}」の整合性確認`);
  }
  return lines.join('\n');
}
