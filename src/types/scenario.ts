export type ActiveMode = 'general' | 'adult';

export type VisibilityType = 'common' | 'adult_only' | 'general_alt';

export interface CharacterCommon {
  name: string;
  ruby: string;
  firstPerson: string;
  ageDisplay: string;
  gender?: string;
  occupation?: string;
  affiliation?: string;
  roleTitle?: string;
  relationship: string;
  callPartner: string;
  secondPerson: string;
  speechStyle: string;
  costume: string;
  costumeId?: string; // legacy alias compatibility
  personality: string;
  height?: string;
  weight?: string;
  bodyType?: string;
  hairstyle?: string;
  facialFeatures?: string;
  posture?: string;
  hobbies?: string;
  skills?: string;
  specialAbilities?: string;
  weaknesses?: string;
}

export interface CharacterRelation {
  targetCharacterId: string;
  callPartner: string;
  relationship: string;
  enableAdultOverride?: boolean;
  adultCallPartner?: string;
  adultRelationship?: string;
}

export interface ResolvedCharacterRelation {
  targetCharacterId: string;
  callPartner: string;
  relationship: string;
  isAdultOverridden?: boolean;
}

export const STANDARD_CHARACTER_CATEGORIES = [
  '基本情報',
  '職業・所属',
  '話し方・セリフ',
  '対人・呼び方・関係性',
  '外見・体格',
  '性格・パーソナリティ',
  '能力・スキル',
] as const;

export type StandardCharacterCategory = (typeof STANDARD_CHARACTER_CATEGORIES)[number];

export interface CustomCommonField {
  key: string;
  label: string;
  value: string;
  multiline?: boolean;
  category?: string;
}

export interface CustomCommonFieldTemplate {
  key: string;
  label: string;
  multiline?: boolean;
  category?: string;
}

export interface DualProfileFieldDef {
  key: string;
  label: string;
  multiline?: boolean;
}

export type BulkFieldAddScope = 'current' | 'same_folder' | 'all';

export interface BulkFieldAddResult {
  addedCount: number;
  skippedCount: number;
  registeredTemplate: boolean;
}

export type CharacterProfile = Record<string, string>;

export type LockableCharacterField = string;

export type SketchLayerBlendMode = 'normal' | 'multiply';

export interface SavedSketchLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  blendMode?: SketchLayerBlendMode;
  isSourceLayer?: boolean;
  /** Transparent WebP/PNG data URL; omitted when the layer is completely blank */
  dataUrl?: string;
}

export interface ReferenceImage {
  id: string;
  dataUrl: string;
  label: string;
  visibility: VisibilityType;
  width?: number;
  height?: number;
  createdAt?: string;
  /** Optional preserved layer stack for re-editable idea sketches */
  sketchLayers?: SavedSketchLayer[];
  sketchActiveLayerId?: string;
}

export type CharacterImage = ReferenceImage;

export interface CharacterData {
  id: string;
  filename?: string; // JSON filename in characters/, e.g. "ren.json"
  folder?: string; // Subfolder name under characters/, e.g. "メイン"
  shortName: string; // Dialogue prefix name, e.g. "蓮" or "栞"
  common: CharacterCommon;
  images?: ReferenceImage[];
  relations?: CharacterRelation[];
  customCommonFields?: CustomCommonField[];
  commonFieldLabels?: Record<string, string>;
  hiddenCommonFields?: string[];
  dualFields?: DualProfileFieldDef[];
  profiles: {
    general: CharacterProfile;
    adult: CharacterProfile;
  };
  lockedFields: LockableCharacterField[];
}

export interface ResolvedCharacter {
  id: string;
  shortName: string;
  name: string;
  ruby: string;
  personality: string;
  height: string;
  weight: string;
  bodyType: string;
  hairstyle: string;
  facialFeatures: string;
  posture: string;
  hobbies: string;
  skills: string;
  specialAbilities: string;
  weaknesses: string;
  firstPerson: string;
  ageDisplay: string;
  gender: string;
  occupation: string;
  affiliation: string;
  roleTitle: string;
  relationship: string;
  callPartner: string;
  secondPerson: string;
  speechStyle: string;
  costume: string;
  relations: ResolvedCharacterRelation[];
  hiddenCommonFields: string[];
  extraCommonFields: Array<{ key: string; label: string; value: string; category?: string }>;
  customFields: Array<{ key: string; label: string; value: string; locked: boolean }>;
  allFields: Record<string, string>;
  lockedFields: LockableCharacterField[];
}

export type PlotCardStatus = 'todo' | 'draft' | 'writing' | 'review' | 'done';

export interface PlotCardPosition {
  x: number;
  y: number;
}

export interface PlotCardConnection {
  targetCardId: string;
  label?: string;
}

export interface PlotCard {
  cardId: string;
  order: number;
  visibility: VisibilityType;
  title: string;
  memo: string;
  linkedSceneId: string;
  // シーン舞台・登場人物
  characters?: string[];
  povCharacterId?: string;
  location?: string;
  timeOfDay?: string;
  // 物語構成・演出の役割
  goal?: string;
  mood?: string;
  foreshadowing?: string;
  branchCondition?: string;
  // 進捗管理・ボリューム感
  status?: PlotCardStatus;
  targetLength?: number;
  targetPages?: number;
  assetNotes?: string;
  // タイムラインチャート（フリーキャンバス）用メタデータ
  chartPos?: PlotCardPosition;
  connections?: PlotCardConnection[];
  inStaging?: boolean;
}

export type PlotScope = 'chapter' | 'route' | 'character' | 'subplot';

export interface PlotData {
  plotId: string;
  filename?: string;
  chapterId?: string;
  scope?: PlotScope;
  linkedSceneFolder?: string;
  title: string;
  cards: PlotCard[];
}

export type SceneFormat = 'prose' | 'manga';

export type MangaBindingDirection = 'rtl' | 'ltr';

export type MangaSpeechType = 'dialogue' | 'monologue' | 'narration' | 'shout' | 'whisper';

export interface MangaSpeech {
  id: string;
  speaker: string;
  type: MangaSpeechType;
  text: string;
}

export interface MangaPanel {
  id: string;
  visual: string;
  speeches: MangaSpeech[];
  sfx: string;
}

export interface MangaPage {
  id: string;
  note: string;
  panels: MangaPanel[];
}

export interface MangaExportOptions {
  includeMonologue: boolean;
  includeNarration: boolean;
  includeSfx: boolean;
  includeSpeakerComment: boolean;
  pageSeparator: 'double_blank' | 'page_header';
}

export type MangaNameGuideId =
  | 'none'
  | 'grid_4'
  | 'grid_5'
  | 'grid_6'
  | 'wide_hero'
  | 'four_koma'
  | 'spread_hero';

export interface MangaNameBubblePlacement {
  id: string;
  panelIndex: number;
  speechIndex: number;
  x: number; // 0..1 normalized horizontal center
  y: number; // 0..1 normalized vertical center
  fontSize?: number; // px relative to 708px canvas width
}

export type MangaNameLayerKind = 'draft' | 'ink' | 'tone' | 'bubble' | 'free';

export type MangaNameLayerBlendMode = 'normal' | 'multiply' | 'screen';

export type MangaTonePatternId =
  | 'solid'
  | 'dot_light'
  | 'dot_medium'
  | 'dot_dense'
  | 'hatch'
  | 'crosshatch';

export type MangaNameBubbleShape =
  | 'oval'
  | 'round_rect'
  | 'shout'
  | 'thought'
  | 'narration'
  | 'flash';

export interface MangaNameLayerAsset {
  id: string;
  name: string;
  kind: MangaNameLayerKind;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0.1..1.0
  blendMode: MangaNameLayerBlendMode;
  dataUrl: string; // '' when blank to save storage
}

export interface MangaNameTemplateBubble {
  id: string;
  layerId: string;
  shape: MangaNameBubbleShape;
  x: number; // 0..1 normalized center X
  y: number; // 0..1 normalized center Y
  w: number; // 0.08..0.85 normalized width
  h: number; // 0.06..0.75 normalized height
  hasTail: boolean;
  tailX: number; // 0..1 normalized tail tip X
  tailY: number; // 0..1 normalized tail tip Y
  strokeWidth: 'thin' | 'normal' | 'thick';
  text: string;
  fontSize: number; // px relative to 708px canvas width (12..32)
  bold: boolean;
  sourceSpeechKey?: string;
}

export interface MangaNamePageAsset {
  pageIndex: number;
  dataUrl: string;
  width?: number;
  height?: number;
  guideTemplate?: MangaNameGuideId;
  bubbles?: MangaNameBubblePlacement[];
  layers?: MangaNameLayerAsset[];
  templateBubbles?: MangaNameTemplateBubble[];
  linkedIllustrationId?: string;
  updatedAt?: string;
}

export interface SceneData {
  sceneId: string;
  filename: string;
  folder?: string;
  title: string;
  visibility: VisibilityType;
  characters: string[];
  body: string;
  tags?: string[];
  images?: ReferenceImage[];
  mangaNamePages?: MangaNamePageAsset[];
  format?: SceneFormat;
  mangaBinding?: MangaBindingDirection;
  mangaStartPage?: number;
}

export interface ChapterConfig {
  chapterId: string;
  title: string;
  plotId: string;
  sceneIds: string[];
}

export const DEFAULT_WORLD_FOLDERS = ['舞台設定', 'アイテム設定'] as const;

export interface WorldCustomField {
  key: string;
  label: string;
  value: string;
  multiline?: boolean;
}

export interface WorldSettingData {
  id: string;
  filename?: string; // JSON filename in world/, e.g. "old_library.json"
  folder?: string; // Subfolder name under world/, e.g. "舞台設定"
  name: string;
  ruby?: string;
  summary: string;
  details: string;
  images?: ReferenceImage[];
  customFields?: WorldCustomField[];
  enableAdultNote?: boolean;
  adultNote?: string;
  relatedCharacterIds?: string[];
  tags?: string[];
}

export type IdeaStatus = 'spark' | 'drafting' | 'adopted';

export type IdeaKind = 'note' | 'illustration';

export type IllustrationPurpose =
  | 'cover'
  | 'illustration'
  | 'stand'
  | 'still'
  | 'key_visual'
  | 'diff'
  | 'manga_name'
  | 'manga_page'
  | 'other';

export type IllustrationAspectRatio =
  | '16:9'
  | '4:3'
  | '3:4'
  | '1:1'
  | '9:16'
  | 'b5_portrait'
  | 'free';

export interface IllustrationColorSwatch {
  hex: string;
  label?: string;
}

export interface IllustrationSpec {
  purpose?: IllustrationPurpose;
  aspectRatio?: IllustrationAspectRatio;
  sizeMemo?: string;
  characterIds?: string[];
  worldIds?: string[];
  composition?: string;
  lighting?: string;
  mood?: string;
  colorPalette?: IllustrationColorSwatch[];
}

export interface IdeaNoteData {
  id: string;
  filename?: string; // Markdown filename in ideas/, e.g. "idea_01.md"
  folder?: string; // Subfolder name under ideas/
  kind?: IdeaKind;
  title: string;
  status?: IdeaStatus;
  tags?: string[];
  body: string;
  illustration?: IllustrationSpec;
  images?: ReferenceImage[];
  updatedAt?: string;
}

export type IllustrationAssetStatus =
  | 'todo'
  | 'rough'
  | 'lineart'
  | 'coloring'
  | 'review'
  | 'done';

export interface IllustrationAssetData {
  id: string;
  filename?: string; // JSON filename in illustrations/, e.g. "illust_01.json"
  folder?: string; // Subfolder name under illustrations/, e.g. "表紙", "立ち絵", "スチル"
  title: string;
  purpose: IllustrationPurpose;
  status: IllustrationAssetStatus;
  visibility: VisibilityType;
  aspectRatio?: IllustrationAspectRatio;
  sizeMemo?: string;
  sourceFileMemo?: string; // Original working file path/name memo, e.g. "PSD/cover_v3.clip"
  assignee?: string;
  dueDate?: string;
  composition?: string;
  lighting?: string;
  mood?: string;
  colorPalette?: IllustrationColorSwatch[];
  characterIds?: string[];
  worldIds?: string[];
  sceneIds?: string[];
  sourceIdeaId?: string;
  tags?: string[];
  summary?: string;
  progressMemo?: string;
  mainImageId?: string;
  images?: ReferenceImage[];
  updatedAt?: string;
}

export interface ProjectData {
  title: string;
  activeMode: ActiveMode;
  defaultSceneFormat?: SceneFormat;
  chapters: ChapterConfig[];
  ideaFolders?: string[];
  characterFolders?: string[];
  worldFolders?: string[];
  sceneFolders?: string[];
  illustrationFolders?: string[];
  ideaOrder?: string[];
  characterOrder?: string[];
  worldOrder?: string[];
  plotOrder?: string[];
  sceneOrder?: string[];
  illustrationOrder?: string[];
  defaultCustomCommonFields?: CustomCommonFieldTemplate[];
  defaultDualFields?: DualProfileFieldDef[];
  characterFieldMultiline?: Record<string, boolean>;
  customCharacterCategories?: string[];
}

export interface ScenarioWorkspace {
  project: ProjectData;
  ideas?: IdeaNoteData[];
  characters: CharacterData[];
  worldSettings?: WorldSettingData[];
  plots: PlotData[];
  scenes: SceneData[];
  illustrations?: IllustrationAssetData[];
}

export type SelectedItem =
  | { type: 'idea'; id: string }
  | { type: 'scene'; id: string }
  | { type: 'character'; id: string }
  | { type: 'world'; id: string }
  | { type: 'plot'; id: string }
  | { type: 'illustration'; id: string }
  | { type: 'illustration-board' };

export interface ProofreadIssue {
  id: string;
  line: number;
  column: number;
  severity: 'warning' | 'error';
  category: 'firstPerson' | 'brackets' | 'syntax' | 'manga';
  message: string;
  snippet: string;
}

export type StorageMode = 'indexeddb' | 'filesystem' | 'localstorage';

export interface SaveStatus {
  state: 'saved' | 'saving' | 'error';
  storageMode: StorageMode;
  directoryName?: string;
  lastSavedAt?: string;
  nextAutoSaveAt?: number;
  hasPendingChanges?: boolean;
  notice?: string;
  errorMessage?: string;
}

export type HistorySnapshotReason = 'auto' | 'manual';

export interface HistorySnapshot {
  id: string;
  filename: string;
  createdAt: string;
  reason: HistorySnapshotReason;
  projectTitle: string;
  sceneCount: number;
  characterCount: number;
  plotCount: number;
  byteSize: number;
  workspace: ScenarioWorkspace;
}
