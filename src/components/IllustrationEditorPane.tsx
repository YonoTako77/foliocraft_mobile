import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardCopy,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  Lightbulb,
  Maximize2,
  Palette,
  Plus,
  Star,
  Tag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAspectRatio,
  IllustrationAssetData,
  IllustrationAssetStatus,
  IllustrationColorSwatch,
  IllustrationPurpose,
  ReferenceImage,
  SceneData,
  VisibilityType,
  WorldSettingData,
} from '../types/scenario';
import {
  ILLUSTRATION_ASPECT_META,
  ILLUSTRATION_PALETTE_PRESETS,
  ILLUSTRATION_PURPOSE_META,
  ILLUSTRATION_QUICK_CHIPS,
  toggleChecklistLineInBody,
} from '../utils/ideaUtils';
import {
  ILLUSTRATION_ASSET_STATUS_META,
  ILLUSTRATION_ASSET_STATUS_ORDER,
  buildIllustrationOrderSheetText,
  getVisibilityLabel,
} from '../utils/illustrationUtils';
import {
  MAX_ILLUSTRATION_IMAGES,
  compressImageFileToDataUrl,
  deriveImageLabelFromFilename,
  filterReferenceImagesForMode,
  formatSceneImageTag,
} from '../utils/imageUtils';
import {
  downloadSingleImageWithFormat,
  type ImageExportFormat,
} from '../utils/imageExportEngine';
import { getIllustrationFilename, sanitizeFilename } from '../utils/storageManager';
import type { TagCloudItem } from '../utils/tagCloudUtils';
import { ImageLightboxModal } from './CharacterImageGallery';
import type { ImageExportModalPreset } from './ImageAssetExportModal';
import { TagEditorBar } from './TagEditorBar';

type DetailTab = 'spec' | 'links' | 'progress';

interface IllustrationEditorPaneProps {
  illustration: IllustrationAssetData;
  illustrationFolders: string[];
  activeMode: ActiveMode;
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  ideas: IdeaNoteData[];
  tagSuggestions?: TagCloudItem[];
  onFilterByTag?: (tag: string) => void;
  onChange: (updated: IllustrationAssetData) => void;
  onDelete: (id: string) => void;
  onOpenBoard: () => void;
  onOpenCharacter: (id: string) => void;
  onOpenWorld: (id: string) => void;
  onOpenScene: (sceneId: string) => void;
  onOpenIdea: (ideaId: string) => void;
  onOpenImageExport?: (preset: ImageExportModalPreset) => void;
}

const PURPOSE_KEYS: IllustrationPurpose[] = [
  'cover',
  'illustration',
  'stand',
  'still',
  'key_visual',
  'diff',
  'manga_name',
  'manga_page',
  'other',
];

const ASPECT_KEYS: IllustrationAspectRatio[] = [
  '16:9',
  '4:3',
  '3:4',
  '1:1',
  '9:16',
  'b5_portrait',
  'free',
];

const PROGRESS_CHECKLIST_SNIPPETS = [
  '- [ ] ラフ構図・ポーズ確認',
  '- [ ] キャラ髪型・衣装・小物整合チェック',
  '- [ ] 線画クリーンアップ確認',
  '- [ ] 配色・ライティング調整',
  '- [ ] 一般差替／R18差分の出力確認',
  '- [ ] 原本ファイル保存・バックアップ完了',
];

export const IllustrationEditorPane: React.FC<IllustrationEditorPaneProps> = ({
  illustration,
  illustrationFolders,
  activeMode,
  characters,
  worldSettings,
  scenes,
  ideas,
  tagSuggestions = [],
  onFilterByTag,
  onChange,
  onDelete,
  onOpenBoard,
  onOpenCharacter,
  onOpenWorld,
  onOpenScene,
  onOpenIdea,
  onOpenImageExport,
}) => {
  const isAdult = activeMode === 'adult';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveFormatMenuRef = useRef<HTMLDivElement>(null);

  const [detailTab, setDetailTab] = useState<DetailTab>('spec');
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [isEditingFilename, setIsEditingFilename] = useState(false);
  const [filenameDraft, setFilenameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newSwatchHex, setNewSwatchHex] = useState('#6366f1');
  const [newSwatchLabel, setNewSwatchLabel] = useState('');
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewProgressChecklist, setPreviewProgressChecklist] = useState(false);
  const [showSaveFormatMenu, setShowSaveFormatMenu] = useState(false);

  const allImages = illustration.images ?? [];
  const visibleImages = useMemo(
    () => filterReferenceImagesForMode(allImages, activeMode),
    [allImages, activeMode]
  );

  useEffect(() => {
    setIsEditingFilename(false);
    setConfirmDelete(false);
    setLightboxIndex(null);
    setShowSaveFormatMenu(false);
    const mainIdx = visibleImages.findIndex((img) => img.id === illustration.mainImageId);
    setSelectedImageIdx(mainIdx >= 0 ? mainIdx : 0);
  }, [illustration.id]);

  useEffect(() => {
    if (!showSaveFormatMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (saveFormatMenuRef.current && !saveFormatMenuRef.current.contains(e.target as Node)) {
        setShowSaveFormatMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showSaveFormatMenu]);

  useEffect(() => {
    if (visibleImages.length === 0) {
      setSelectedImageIdx(0);
      setLightboxIndex(null);
    } else if (selectedImageIdx >= visibleImages.length) {
      setSelectedImageIdx(visibleImages.length - 1);
    }
  }, [visibleImages.length, selectedImageIdx]);

  const activeImage = visibleImages[selectedImageIdx] ?? null;

  const sourceIdea = useMemo(
    () => (illustration.sourceIdeaId ? ideas.find((i) => i.id === illustration.sourceIdeaId) : null),
    [illustration.sourceIdeaId, ideas]
  );

  const showToast = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleDownloadActiveImage = async (format: ImageExportFormat) => {
    if (!activeImage) return;
    setShowSaveFormatMenu(false);
    try {
      await downloadSingleImageWithFormat(
        activeImage,
        illustration.title || illustration.id,
        format,
        true
      );
      const formatLabel =
        format === 'png' ? 'PNG' : format === 'jpeg' ? 'JPEG' : '元の形式';
      showToast(`「${activeImage.label || '画像'}」を${formatLabel}で保存しました`);
    } catch {
      showToast('画像の保存に失敗しました');
    }
  };

  const touchUpdate = (patch: Partial<IllustrationAssetData>) => {
    onChange({
      ...illustration,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const currentFilename = getIllustrationFilename(illustration);

  const handleCommitFilename = () => {
    const nextFilename = sanitizeFilename(filenameDraft, illustration.id, '.json');
    touchUpdate({ filename: nextFilename });
    setIsEditingFilename(false);
  };

  const handleAddImageFiles = async (files: File[]) => {
    const imageFiles = files.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name)
    );
    if (imageFiles.length === 0) return;

    const remaining = MAX_ILLUSTRATION_IMAGES - allImages.length;
    if (remaining <= 0) {
      showToast(`画像は最大${MAX_ILLUSTRATION_IMAGES}枚まで登録できます`);
      return;
    }

    const targets = imageFiles.slice(0, remaining);
    const added: ReferenceImage[] = [];
    for (let idx = 0; idx < targets.length; idx += 1) {
      const file = targets[idx];
      try {
        const compressed = await compressImageFileToDataUrl(file);
        added.push({
          id: `img_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          label: deriveImageLabelFromFilename(file.name, allImages.length + idx + 1),
          visibility:
            illustration.visibility === 'adult_only' || isAdult ? 'adult_only' : 'common',
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Skip invalid image
      }
    }

    if (added.length > 0) {
      const nextImages = [...allImages, ...added];
      touchUpdate({
        images: nextImages,
        mainImageId: illustration.mainImageId ?? added[0].id,
      });
      showToast(`画像を${added.length}枚追加しました`);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const files = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (files.length === 0) return;
    e.preventDefault();
    await handleAddImageFiles(files);
  };

  const handleUpdateImage = (imageId: string, patch: Partial<ReferenceImage>) => {
    touchUpdate({
      images: allImages.map((img) => (img.id === imageId ? { ...img, ...patch } : img)),
    });
  };

  const handleDeleteImage = (imageId: string) => {
    const nextImages = allImages.filter((img) => img.id !== imageId);
    const nextMain =
      illustration.mainImageId === imageId ? nextImages[0]?.id : illustration.mainImageId;
    touchUpdate({
      images: nextImages.length > 0 ? nextImages : undefined,
      mainImageId: nextMain,
    });
  };

  const handleMoveImage = (imageId: string, dir: -1 | 1) => {
    const idx = allImages.findIndex((img) => img.id === imageId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= allImages.length) return;
    const copy = [...allImages];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    touchUpdate({ images: copy });
  };

  const handleCopyImageTag = async (img: ReferenceImage) => {
    const tag = formatSceneImageTag(`illust:${illustration.id}:${img.id}`, img.label || illustration.title);
    try {
      await navigator.clipboard.writeText(tag);
      showToast('シーン引用タグ [IMG: ...] をコピーしました');
    } catch {
      showToast('クリップボードへのコピーに失敗しました');
    }
  };

  const handleCopyOrderSheet = async () => {
    const text = buildIllustrationOrderSheetText(
      illustration,
      characters,
      worldSettings,
      scenes,
      activeMode
    );
    try {
      await navigator.clipboard.writeText(text);
      showToast('制作仕様・発注メモをコピーしました');
    } catch {
      showToast('クリップボードへのコピーに失敗しました');
    }
  };

  const toggleIdInList = (
    key: 'characterIds' | 'worldIds' | 'sceneIds',
    targetId: string
  ) => {
    const prev = illustration[key] ?? [];
    const next = prev.includes(targetId)
      ? prev.filter((id) => id !== targetId)
      : [...prev, targetId];
    touchUpdate({ [key]: next.length > 0 ? next : undefined });
  };

  const appendChipToField = (field: 'composition' | 'lighting' | 'mood', chip: string) => {
    const current = illustration[field] ?? '';
    if (current.includes(chip)) return;
    const next = current.trim() ? `${current.trim()} / ${chip}` : chip;
    touchUpdate({ [field]: next });
  };

  const handleAddSwatch = () => {
    const prev = illustration.colorPalette ?? [];
    if (prev.length >= 8) return;
    const swatch: IllustrationColorSwatch = {
      hex: newSwatchHex,
      label: newSwatchLabel.trim() || undefined,
    };
    touchUpdate({ colorPalette: [...prev, swatch] });
    setNewSwatchLabel('');
  };

  const statusMeta = ILLUSTRATION_ASSET_STATUS_META[illustration.status];

  return (
    <div onPaste={handlePaste} className="flex h-full flex-col bg-slate-50/50">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) void handleAddImageFiles(files);
          e.target.value = '';
        }}
      />

      {/* Top Header */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenBoard}
                title="一覧・進行ボードへ戻る"
                className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <LayoutGrid className="h-3 w-3 text-violet-600" />
                <span className="hidden sm:inline">進行ボード</span>
              </button>

              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-violet-200 bg-violet-50 text-violet-600">
                <ImageIcon className="h-3.5 w-3.5" />
              </span>

              <input
                type="text"
                value={illustration.title}
                onChange={(e) => touchUpdate({ title: e.target.value })}
                placeholder="イラスト名（例: 第1巻表紙・栞 立ち絵）"
                aria-label="イラストタイトル"
                className="min-w-0 flex-1 bg-transparent text-base font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-lg"
              />
            </div>

            {/* Meta Row: Folder, Filename, Status, Visibility */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <div className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                <FolderOpen className="h-3 w-3 text-slate-400" />
                <select
                  value={illustration.folder ?? ''}
                  onChange={(e) => touchUpdate({ folder: e.target.value || undefined })}
                  aria-label="所属フォルダ"
                  className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                >
                  <option value="">illustrations/（直下）</option>
                  {illustrationFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      illustrations/{folder}/
                    </option>
                  ))}
                </select>
              </div>

              {isEditingFilename ? (
                <div className="inline-flex items-center gap-1 rounded border border-violet-300 bg-white px-1.5 py-0.5">
                  <input
                    type="text"
                    value={filenameDraft}
                    onChange={(e) => setFilenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCommitFilename();
                      if (e.key === 'Escape') setIsEditingFilename(false);
                    }}
                    autoFocus
                    className="w-36 font-code text-[11px] text-slate-800 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCommitFilename}
                    className="rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-violet-700"
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingFilename(false)}
                    className="px-1 text-[10px] text-slate-400 hover:text-slate-700"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFilenameDraft(currentFilename);
                    setIsEditingFilename(true);
                  }}
                  title="クリックしてファイル名を変更"
                  className="inline-flex items-center gap-1 rounded border border-transparent px-1.5 py-0.5 font-code text-[11px] text-slate-400 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700"
                >
                  <FileCode2 className="h-3 w-3" />
                  <span>{currentFilename}</span>
                </button>
              )}

              {/* Status Select */}
              <div className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-0.5">
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                <select
                  value={illustration.status}
                  onChange={(e) =>
                    touchUpdate({ status: e.target.value as IllustrationAssetStatus })
                  }
                  aria-label="制作ステータス"
                  className="bg-transparent text-[11px] font-semibold text-slate-800 focus:outline-none"
                >
                  {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {ILLUSTRATION_ASSET_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Visibility Select */}
              <select
                value={illustration.visibility}
                onChange={(e) =>
                  touchUpdate({ visibility: e.target.value as VisibilityType })
                }
                aria-label="公開区分"
                className={`rounded border px-2 py-0.5 text-[11px] font-medium focus:outline-none ${
                  illustration.visibility === 'adult_only'
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : illustration.visibility === 'general_alt'
                      ? 'border-sky-200 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <option value="common">共通（一般・R18両方）</option>
                <option value="general_alt">一般差替（一般モード用）</option>
                <option value="adult_only">R18専用</option>
              </select>
            </div>
          </div>

          {/* Right Header Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyOrderSheet}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ClipboardCopy className="h-3.5 w-3.5 text-violet-600" />
              <span>仕様・発注書をコピー</span>
            </button>

            {confirmDelete ? (
              <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px]">
                <span className="font-medium text-rose-700">削除しますか？</span>
                <button
                  type="button"
                  onClick={() => onDelete(illustration.id)}
                  className="rounded bg-rose-600 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-700"
                >
                  削除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-1 text-slate-500 hover:text-slate-800"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title="このイラスト項目を削除"
                aria-label="このイラスト項目を削除"
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div className="mt-2 inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
            <Check className="h-3 w-3" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* Main Split Workspace */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-12">
          {/* LEFT: Visual Preview & Diff Gallery (7 cols on lg) */}
          <div className="space-y-3 lg:col-span-7">
            <div
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  setIsDraggingImage(true);
                }
              }}
              onDragLeave={() => setIsDraggingImage(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingImage(false);
                const files = Array.from(e.dataTransfer.files ?? []);
                if (files.length > 0) void handleAddImageFiles(files);
              }}
              className={`rounded-lg border bg-white p-3.5 transition-colors ${
                isDraggingImage ? 'border-violet-400 bg-violet-50/40' : 'border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold text-slate-800">
                    画像・差分ギャラリー（{allImages.length}/{MAX_ILLUSTRATION_IMAGES}）
                  </h3>
                  {visibleImages.length < allImages.length && (
                    <span className="text-[10px] text-slate-400">
                      ※現在モード非表示 {allImages.length - visibleImages.length}枚
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {onOpenImageExport && (
                    <button
                      type="button"
                      disabled={visibleImages.length === 0}
                      onClick={() =>
                        onOpenImageExport({
                          scope: 'illustration',
                          illustrationId: illustration.id,
                        })
                      }
                      title="このイラストの全差分を形式変換・フォルダ/ZIPで一括書き出し"
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                      <span>全差分を書き出し</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={allImages.length >= MAX_ILLUSTRATION_IMAGES}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-40"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>画像・差分を追加</span>
                  </button>
                </div>
              </div>

              {/* Large Stage Preview */}
              {activeImage ? (
                <div className="space-y-2">
                  <div className="group relative flex min-h-[260px] max-h-[420px] items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-100/80">
                    <img
                      src={activeImage.dataUrl}
                      alt={activeImage.label || illustration.title}
                      onClick={() => setLightboxIndex(selectedImageIdx)}
                      className="max-h-[420px] w-full cursor-zoom-in object-contain"
                    />
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(selectedImageIdx)}
                        title="拡大表示"
                        className="rounded bg-slate-900/70 p-1.5 text-white hover:bg-slate-900"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {illustration.mainImageId === activeImage.id && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded bg-amber-500/95 px-2 py-0.5 text-[10px] font-semibold text-white">
                        <Star className="h-2.5 w-2.5 fill-current" />
                        メイン画像
                      </span>
                    )}
                  </div>

                  {/* Active image action bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className="font-semibold text-slate-800">
                        {activeImage.label || '無題'}
                      </span>
                      {activeImage.width && activeImage.height && (
                        <span className="font-code text-[10px] text-slate-400">
                          {activeImage.width}×{activeImage.height}px
                        </span>
                      )}
                      <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px]">
                        {getVisibilityLabel(activeImage.visibility)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyImageTag(activeImage)}
                        title="シーン本文に貼れる [IMG: illust:...] タグをコピー"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Copy className="h-3 w-3 text-violet-600" />
                        <span>[IMG]タグコピー</span>
                      </button>
                      <div ref={saveFormatMenuRef} className="relative">
                        <button
                          type="button"
                          onClick={() => setShowSaveFormatMenu((v) => !v)}
                          title="形式を選んでこの画像を保存"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Download className="h-3 w-3 text-slate-500" />
                          <span>画像保存</span>
                          <ChevronDown className="h-3 w-3 text-slate-400" />
                        </button>
                        {showSaveFormatMenu && (
                          <div className="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                            <button
                              type="button"
                              onClick={() => void handleDownloadActiveImage('png')}
                              className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                            >
                              <span className="font-medium">PNG で保存</span>
                              <span className="font-code text-[10px] text-slate-400">.png</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadActiveImage('jpeg')}
                              className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                            >
                              <span className="font-medium">JPEG で保存（白背景）</span>
                              <span className="font-code text-[10px] text-slate-400">.jpg</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDownloadActiveImage('original')}
                              className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                            >
                              <span>元の形式のまま</span>
                              <span className="font-code text-[10px] text-slate-400">WebP等</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[220px] w-full flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center hover:border-violet-400 hover:bg-violet-50/30"
                >
                  <ImagePlus className="h-7 w-7 text-slate-300" />
                  <p className="mt-2 text-xs font-semibold text-slate-600">
                    クリックして画像を追加、またはここにドラッグ＆ドロップ
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    画面上で Ctrl+V（⌘+V）してクリップボード画像を貼り付けることもできます（最大{MAX_ILLUSTRATION_IMAGES}枚・WebP自動最適化）
                  </p>
                </button>
              )}

              {/* Diffs / Versions Strip */}
              {allImages.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <div className="text-[11px] font-medium text-slate-500">
                    登録済みの画像・差分一覧（クリックでプレビュー切替）
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {allImages.map((img, idx) => {
                      const visIdx = visibleImages.findIndex((v) => v.id === img.id);
                      const isSelected = activeImage?.id === img.id;
                      const isMain = illustration.mainImageId === img.id;
                      const hiddenInCurrentMode = visIdx === -1;

                      return (
                        <div
                          key={img.id}
                          className={`flex items-start gap-2 rounded-md border p-2 transition-colors ${
                            isSelected
                              ? 'border-violet-400 bg-violet-50/40'
                              : 'border-slate-200 bg-white'
                          } ${hiddenInCurrentMode ? 'opacity-60' : ''}`}
                        >
                          <button
                            type="button"
                            disabled={hiddenInCurrentMode}
                            onClick={() => {
                              if (visIdx >= 0) setSelectedImageIdx(visIdx);
                            }}
                            className="relative h-14 w-14 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-100"
                          >
                            {hiddenInCurrentMode ? (
                              <div className="flex h-full w-full items-center justify-center bg-slate-200 text-[9px] font-semibold text-slate-500">
                                非表示
                              </div>
                            ) : (
                              <img
                                src={img.dataUrl}
                                alt={img.label}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-1">
                            <input
                              type="text"
                              value={img.label}
                              onChange={(e) =>
                                handleUpdateImage(img.id, { label: e.target.value })
                              }
                              placeholder="差分名（例: 完成版・笑顔差分）"
                              className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-800 focus:border-violet-400 focus:outline-none"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <select
                                value={img.visibility}
                                onChange={(e) =>
                                  handleUpdateImage(img.id, {
                                    visibility: e.target.value as VisibilityType,
                                  })
                                }
                                className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 focus:outline-none"
                              >
                                <option value="common">共通</option>
                                <option value="general_alt">一般差替</option>
                                <option value="adult_only">R18専用</option>
                              </select>

                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => touchUpdate({ mainImageId: img.id })}
                                  title="一覧サムネイルのメイン画像に設定"
                                  className={`rounded p-1 ${
                                    isMain
                                      ? 'text-amber-500'
                                      : 'text-slate-300 hover:text-amber-500'
                                  }`}
                                >
                                  <Star className={`h-3 w-3 ${isMain ? 'fill-current' : ''}`} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveImage(img.id, -1)}
                                  title="前へ移動"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                                >
                                  <ArrowLeft className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === allImages.length - 1}
                                  onClick={() => handleMoveImage(img.id, 1)}
                                  title="後ろへ移動"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                                >
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteImage(img.id)}
                                  title="この画像を削除"
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Structured Specs, Links & Progress Memo (5 cols on lg) */}
          <div className="space-y-3 lg:col-span-5">
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              {/* Sub-tab Switcher */}
              <div className="flex border-b border-slate-200 bg-slate-50/80 text-xs font-medium">
                {(
                  [
                    { id: 'spec', label: '制作・仕様' },
                    { id: 'links', label: '紐付け・構図' },
                    { id: 'progress', label: '工程メモ' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id)}
                    className={`flex-1 py-2 text-center transition-colors ${
                      detailTab === tab.id
                        ? 'border-b-2 border-violet-600 bg-white font-semibold text-violet-700'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="p-4">
                {detailTab === 'spec' && (
                  <div className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">用途</span>
                        <select
                          value={illustration.purpose}
                          onChange={(e) =>
                            touchUpdate({ purpose: e.target.value as IllustrationPurpose })
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                        >
                          {PURPOSE_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {ILLUSTRATION_PURPOSE_META[key].label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">アスペクト比</span>
                        <select
                          value={illustration.aspectRatio ?? '16:9'}
                          onChange={(e) =>
                            touchUpdate({
                              aspectRatio: e.target.value as IllustrationAspectRatio,
                            })
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                        >
                          {ASPECT_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {ILLUSTRATION_ASPECT_META[key].label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        サイズ・解像度・印刷仕様
                      </span>
                      <input
                        type="text"
                        value={illustration.sizeMemo ?? ''}
                        onChange={(e) => touchUpdate({ sizeMemo: e.target.value || undefined })}
                        placeholder="例: 1920×1080px / A5 350dpi 塗り足し3mm"
                        className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">担当・絵師名</span>
                        <input
                          type="text"
                          value={illustration.assignee ?? ''}
                          onChange={(e) => touchUpdate({ assignee: e.target.value || undefined })}
                          placeholder="例: 自分 / 〇〇様"
                          className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">納期・目標日</span>
                        <input
                          type="date"
                          value={illustration.dueDate ?? ''}
                          onChange={(e) => touchUpdate({ dueDate: e.target.value || undefined })}
                          className="w-full rounded border border-slate-200 px-2 py-1.5 font-code text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        原本ファイル名・保存先メモ（.clip / .psd 等）
                      </span>
                      <input
                        type="text"
                        value={illustration.sourceFileMemo ?? ''}
                        onChange={(e) =>
                          touchUpdate({ sourceFileMemo: e.target.value || undefined })
                        }
                        placeholder="例: raw_art/cover_vol1_v3.clip"
                        className="w-full rounded border border-slate-200 px-2.5 py-1.5 font-code text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-600">
                        概要・演出ポイント
                      </span>
                      <textarea
                        rows={4}
                        value={illustration.summary ?? ''}
                        onChange={(e) => touchUpdate({ summary: e.target.value })}
                        placeholder="このイラストの狙い、表情・ポーズの指定、背景や小物のこだわり等"
                        className="w-full resize-y rounded border border-slate-200 px-2.5 py-1.5 text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                      />
                    </label>

                    {/* Tags (Options 3 & 4) */}
                    <div className="space-y-1.5 pt-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                        <Tag className="h-3 w-3 text-slate-400" />
                        タグ
                      </span>
                      <TagEditorBar
                        tags={illustration.tags}
                        onChangeTags={(nextTags) => touchUpdate({ tags: nextTags })}
                        suggestions={tagSuggestions}
                        onFilterByTag={onFilterByTag}
                        accent={isAdult ? 'rose' : 'violet'}
                        placeholder="タグを追加..."
                      />
                    </div>
                  </div>
                )}

                {detailTab === 'links' && (
                  <div className="space-y-4 text-xs">
                    {/* Originating Idea Link */}
                    {sourceIdea && (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-2">
                        <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-amber-900">
                          <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span className="truncate">
                            元イラスト案: <strong>{sourceIdea.title}</strong>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenIdea(sourceIdea.id)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <ExternalLink className="h-2.5 w-2.5" />
                          <span>開く</span>
                        </button>
                      </div>
                    )}

                    {/* Characters */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                        <User className="h-3 w-3 text-slate-400" />
                        <span>登場キャラクター</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {characters.map((ch) => {
                          const selected = (illustration.characterIds ?? []).includes(ch.id);
                          return (
                            <div key={ch.id} className="inline-flex items-center">
                              <button
                                type="button"
                                onClick={() => toggleIdInList('characterIds', ch.id)}
                                className={`rounded-l border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? 'border-violet-400 bg-violet-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                } ${selected ? '' : 'rounded-r'}`}
                              >
                                {ch.common.name}
                              </button>
                              {selected && (
                                <button
                                  type="button"
                                  onClick={() => onOpenCharacter(ch.id)}
                                  title={`${ch.common.name}の設定を開く`}
                                  className="rounded-r border border-l-0 border-violet-400 bg-violet-50 px-1 py-0.5 text-violet-700 hover:bg-violet-100"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* World Settings */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                        <BookOpen className="h-3 w-3 text-slate-400" />
                        <span>関連する世界観・舞台・小物</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {worldSettings.map((w) => {
                          const selected = (illustration.worldIds ?? []).includes(w.id);
                          return (
                            <div key={w.id} className="inline-flex items-center">
                              <button
                                type="button"
                                onClick={() => toggleIdInList('worldIds', w.id)}
                                className={`rounded-l border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? 'border-sky-500 bg-sky-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                } ${selected ? '' : 'rounded-r'}`}
                              >
                                {w.name}
                              </button>
                              {selected && (
                                <button
                                  type="button"
                                  onClick={() => onOpenWorld(w.id)}
                                  title={`${w.name}を開く`}
                                  className="rounded-r border border-l-0 border-sky-500 bg-sky-50 px-1 py-0.5 text-sky-700 hover:bg-sky-100"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Linked Scenes */}
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                        <FileText className="h-3 w-3 text-slate-400" />
                        <span>使用シーン</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {scenes.map((sc) => {
                          const selected = (illustration.sceneIds ?? []).includes(sc.sceneId);
                          return (
                            <div key={sc.sceneId} className="inline-flex items-center">
                              <button
                                type="button"
                                onClick={() => toggleIdInList('sceneIds', sc.sceneId)}
                                className={`rounded-l border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                  selected
                                    ? 'border-emerald-500 bg-emerald-600 text-white'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                } ${selected ? '' : 'rounded-r'}`}
                              >
                                {sc.title}
                              </button>
                              {selected && (
                                <button
                                  type="button"
                                  onClick={() => onOpenScene(sc.sceneId)}
                                  title={`${sc.title}を開く`}
                                  className="rounded-r border border-l-0 border-emerald-500 bg-emerald-50 px-1 py-0.5 text-emerald-700 hover:bg-emerald-100"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Composition / Lighting / Mood */}
                    <div className="space-y-2.5 border-t border-slate-100 pt-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">構図・カメラ</span>
                        <input
                          type="text"
                          value={illustration.composition ?? ''}
                          onChange={(e) =>
                            touchUpdate({ composition: e.target.value || undefined })
                          }
                          placeholder="例: ローアングル / 対角線構図"
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs focus:border-violet-400 focus:outline-none"
                        />
                        <div className="flex flex-wrap gap-1">
                          {ILLUSTRATION_QUICK_CHIPS.composition.slice(0, 6).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => appendChipToField('composition', chip)}
                              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-violet-300 hover:bg-violet-50"
                            >
                              + {chip}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">光・時間帯</span>
                        <input
                          type="text"
                          value={illustration.lighting ?? ''}
                          onChange={(e) =>
                            touchUpdate({ lighting: e.target.value || undefined })
                          }
                          placeholder="例: 逆光 / 夕焼け"
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs focus:border-violet-400 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] font-medium text-slate-600">雰囲気・ムード</span>
                        <input
                          type="text"
                          value={illustration.mood ?? ''}
                          onChange={(e) => touchUpdate({ mood: e.target.value || undefined })}
                          placeholder="例: 静謐 / 切ない"
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs focus:border-violet-400 focus:outline-none"
                        />
                      </div>

                      {/* Color Palette */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                            <Palette className="h-3 w-3 text-violet-500" />
                            配色パレット
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {ILLUSTRATION_PALETTE_PRESETS.slice(0, 2).map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => touchUpdate({ colorPalette: preset.swatches })}
                                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-violet-50"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(illustration.colorPalette ?? []).map((sw, idx) => (
                            <span
                              key={`${sw.hex}_${idx}`}
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-700"
                            >
                              <span
                                className="h-3 w-3 rounded-xs border border-slate-300"
                                style={{ backgroundColor: sw.hex }}
                              />
                              <span>{sw.label || sw.hex}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  touchUpdate({
                                    colorPalette: (illustration.colorPalette ?? []).filter(
                                      (_, i) => i !== idx
                                    ),
                                  })
                                }
                                className="text-slate-400 hover:text-rose-600"
                              >
                                <X className="h-2.5 w-2.5" />
                              </button>
                            </span>
                          ))}
                        </div>

                        {(illustration.colorPalette ?? []).length < 8 && (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={newSwatchHex}
                              onChange={(e) => setNewSwatchHex(e.target.value)}
                              className="h-6 w-7 cursor-pointer rounded border border-slate-200 p-0.5"
                            />
                            <input
                              type="text"
                              value={newSwatchLabel}
                              onChange={(e) => setNewSwatchLabel(e.target.value)}
                              placeholder="役割（例: 主調・差し色）"
                              className="min-w-0 flex-1 rounded border border-slate-200 px-2 py-1 text-[11px] focus:border-violet-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleAddSwatch}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                            >
                              <Plus className="h-3 w-3" />
                              追加
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {detailTab === 'progress' && (
                  <div className="space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        工程メモ・リテイク履歴・チェックリスト
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewProgressChecklist((v) => !v)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <CheckSquare className="h-3 w-3 text-violet-600" />
                        <span>{previewProgressChecklist ? 'テキスト編集' : 'チェック操作'}</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const current = illustration.progressMemo ?? '';
                          const sep = current.trim() ? '\n\n' : '';
                          touchUpdate({
                            progressMemo: `${current}${sep}${PROGRESS_CHECKLIST_SNIPPETS.join('\n')}`,
                          });
                        }}
                        className="rounded border border-violet-200 bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-800 hover:bg-violet-100"
                      >
                        + 標準チェックリストを挿入
                      </button>
                    </div>

                    {previewProgressChecklist ? (
                      <div className="min-h-[220px] space-y-1.5 rounded border border-slate-200 bg-slate-50/60 p-3">
                        {(illustration.progressMemo ?? '').trim() ? (
                          (illustration.progressMemo ?? '').split(/\r?\n/).map((line, idx) => {
                            const m = line.match(/^(\s*)[-*]\s+\[([ xX])\]\s*(.*)$/);
                            if (m) {
                              const checked = m[2].toLowerCase() === 'x';
                              return (
                                <label
                                  key={idx}
                                  className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-white"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      touchUpdate({
                                        progressMemo: toggleChecklistLineInBody(
                                          illustration.progressMemo ?? '',
                                          idx
                                        ),
                                      })
                                    }
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-violet-600"
                                  />
                                  <span
                                    className={
                                      checked ? 'text-slate-400 line-through' : 'text-slate-800'
                                    }
                                  >
                                    {m[3]}
                                  </span>
                                </label>
                              );
                            }
                            return (
                              <p
                                key={idx}
                                className="whitespace-pre-wrap text-slate-700"
                              >
                                {line || '\u00A0'}
                              </p>
                            );
                          })
                        ) : (
                          <p className="text-slate-400">
                            まだ工程メモはありません。「標準チェックリストを挿入」またはテキスト編集から記入してください。
                          </p>
                        )}
                      </div>
                    ) : (
                      <textarea
                        rows={11}
                        value={illustration.progressMemo ?? ''}
                        onChange={(e) => touchUpdate({ progressMemo: e.target.value })}
                        placeholder={`例:\n- [x] ラフ確認OK（2026/12/01）\n- [ ] 右手の小物デザインを世界観設定に合わせて修正\n- [ ] 衣装のハイライト調整`}
                        className="w-full resize-y rounded border border-slate-200 px-2.5 py-2 font-sans text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Status Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-1.5 text-[11px] text-slate-500 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
            {statusMeta.label}
          </span>
          <span className="font-code tabular-nums">
            画像 {allImages.length}/{MAX_ILLUSTRATION_IMAGES}
          </span>
          <span className="font-code text-slate-400">
            引用記法: [IMG: illust:{illustration.id}:&lt;画像ID&gt;]
          </span>
        </div>
        <div className="text-[10px] text-slate-400">
          illustrations/ に .json＋.images.json で保存（本編書き出し対象外 / Ctrl+V 画像貼付可）
        </div>
      </div>

      <ImageLightboxModal
        images={visibleImages}
        activeIndex={lightboxIndex}
        onChangeIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
        altFallback={`${illustration.title}の画像`}
      />
    </div>
  );
};
