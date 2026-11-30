import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  FileText,
  ImagePlus,
  ListChecks,
  Maximize2,
  Palette,
  PenTool,
  Plus,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAspectRatio,
  IllustrationColorSwatch,
  IllustrationPurpose,
  IllustrationSpec,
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
  buildIllustrationBriefText,
} from '../utils/ideaUtils';
import {
  MAX_IDEA_IMAGES,
  compressImageFileToDataUrl,
  deriveImageLabelFromFilename,
  filterReferenceImagesForMode,
} from '../utils/imageUtils';
import { downloadSingleImageWithFormat } from '../utils/imageExportEngine';
import type { ImageExportModalPreset } from './ImageAssetExportModal';
import { ImageLightboxModal } from './CharacterImageGallery';
import { IdeaSketchModal, type SketchSaveMode } from './IdeaSketchModal';
import { isRoughSketchImage } from '../utils/ideaSketchUtils';

export interface SendIdeaImageTarget {
  type: 'scene' | 'character' | 'world';
  id: string;
}

interface IdeaIllustrationPanelProps {
  idea: IdeaNoteData;
  activeMode: ActiveMode;
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  onChangeSpec: (nextSpec: IllustrationSpec) => void;
  onChangeImages: (nextImages: ReferenceImage[]) => void;
  onInsertBodyText: (text: string) => void;
  onSendImageToEntity: (
    image: ReferenceImage,
    target: SendIdeaImageTarget
  ) => { ok: boolean; message: string };
  onOpenImageExport?: (preset: ImageExportModalPreset) => void;
}

const PURPOSE_KEYS: IllustrationPurpose[] = [
  'cover',
  'illustration',
  'stand',
  'still',
  'key_visual',
  'diff',
  'other',
];

const ASPECT_KEYS: IllustrationAspectRatio[] = [
  '16:9',
  '4:3',
  '3:4',
  'b5_portrait',
  '1:1',
  '9:16',
  'free',
];

export const IdeaIllustrationPanel: React.FC<IdeaIllustrationPanelProps> = ({
  idea,
  activeMode,
  characters,
  worldSettings,
  scenes,
  onChangeSpec,
  onChangeImages,
  onInsertBodyText,
  onSendImageToEntity,
  onOpenImageExport,
}) => {
  const isAdult = activeMode === 'adult';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'spec' | 'visual' | 'board'>('spec');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);
  const [briefNotice, setBriefNotice] = useState<string | null>(null);

  const [isSketchOpen, setIsSketchOpen] = useState(false);
  const [editingSketchImage, setEditingSketchImage] = useState<ReferenceImage | null>(null);
  const [lightboxImages, setLightboxImages] = useState<ReferenceImage[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxEditable, setLightboxEditable] = useState(false);

  // Per-image "Send to main" popover state (Option 5)
  const [sendingImageId, setSendingImageId] = useState<string | null>(null);
  const [sendTargetType, setSendTargetType] = useState<'scene' | 'character' | 'world'>('scene');
  const [sendTargetId, setSendTargetId] = useState<string>('');

  const spec = idea.illustration ?? {};
  const images = idea.images ?? [];
  const palette = spec.colorPalette ?? [];
  const linkedCharIds = spec.characterIds ?? [];
  const linkedWorldIds = spec.worldIds ?? [];

  const updateSpec = (patch: Partial<IllustrationSpec>) => {
    onChangeSpec({ ...spec, ...patch });
  };

  // Visible images for current mode (hide adult_only in general mode)
  const displayedEntries = useMemo(() => {
    return images
      .map((img, originalIndex) => ({ img, originalIndex }))
      .filter(({ img }) => isAdult || img.visibility !== 'adult_only');
  }, [images, isAdult]);

  const hiddenAdultCount = useMemo(
    () => (isAdult ? 0 : images.filter((img) => img.visibility === 'adult_only').length),
    [images, isAdult]
  );

  // Option 5: Reference images from linked characters & world settings
  const linkedEntityImages = useMemo(() => {
    const out: Array<{ key: string; ownerLabel: string; image: ReferenceImage }> = [];
    for (const cid of linkedCharIds) {
      const ch = characters.find((c) => c.id === cid);
      if (!ch) continue;
      const visImgs = filterReferenceImagesForMode(ch.images, activeMode);
      for (const img of visImgs) {
        out.push({ key: `char:${ch.id}:${img.id}`, ownerLabel: ch.common.name, image: img });
      }
    }
    for (const wid of linkedWorldIds) {
      const w = worldSettings.find((item) => item.id === wid);
      if (!w) continue;
      const visImgs = filterReferenceImagesForMode(w.images, activeMode);
      for (const img of visImgs) {
        out.push({ key: `world:${w.id}:${img.id}`, ownerLabel: w.name, image: img });
      }
    }
    return out;
  }, [linkedCharIds, linkedWorldIds, characters, worldSettings, activeMode]);

  const toggleLinkedChar = (charId: string) => {
    const exists = linkedCharIds.includes(charId);
    const next = exists
      ? linkedCharIds.filter((id) => id !== charId)
      : [...linkedCharIds, charId];
    updateSpec({ characterIds: next });
  };

  const toggleLinkedWorld = (worldId: string) => {
    const exists = linkedWorldIds.includes(worldId);
    const next = exists
      ? linkedWorldIds.filter((id) => id !== worldId)
      : [...linkedWorldIds, worldId];
    updateSpec({ worldIds: next });
  };

  const appendChipToField = (
    field: 'composition' | 'lighting' | 'mood',
    chip: string
  ) => {
    const current = (spec[field] ?? '').trim();
    if (!current) {
      updateSpec({ [field]: chip });
      return;
    }
    const tokens = current.split(/[・、,／/]\s*|\s+/).filter(Boolean);
    if (tokens.includes(chip)) return;
    updateSpec({ [field]: `${current} / ${chip}` });
  };

  const handleAddSwatch = () => {
    if (palette.length >= 8) return;
    const defaults = ['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#6366f1', '#1e293b'];
    const nextHex = defaults[palette.length % defaults.length];
    const labels = ['メイン', 'サブ', 'アクセント', '光・環境', '影', '差し色'];
    const next: IllustrationColorSwatch[] = [
      ...palette,
      { hex: nextHex, label: labels[palette.length] ?? '' },
    ];
    updateSpec({ colorPalette: next });
  };

  const handleUpdateSwatch = (idx: number, patch: Partial<IllustrationColorSwatch>) => {
    const next = palette.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    updateSpec({ colorPalette: next });
  };

  const handleRemoveSwatch = (idx: number) => {
    updateSpec({ colorPalette: palette.filter((_, i) => i !== idx) });
  };

  // Option 2: Brief / Checklist actions
  const showBriefFeedback = (msg: string) => {
    setBriefNotice(msg);
    window.setTimeout(() => {
      setBriefNotice((cur) => (cur === msg ? null : cur));
    }, 2000);
  };

  const handleInsertBrief = (format: 'brief' | 'checklist') => {
    const text = buildIllustrationBriefText(idea, characters, worldSettings, activeMode, format);
    onInsertBodyText(text);
    showBriefFeedback(
      format === 'brief' ? '制作仕様メモを本文に挿入しました' : '作画チェックリストを本文に挿入しました'
    );
  };

  const handleCopyBrief = async () => {
    const text = buildIllustrationBriefText(idea, characters, worldSettings, activeMode, 'brief');
    try {
      await navigator.clipboard.writeText(text);
      showBriefFeedback('発注・制作仕様メモをコピーしました');
    } catch {
      showBriefFeedback('コピーに失敗しました');
    }
  };

  // Reference image upload / drag-and-drop
  const handleProcessImageFiles = async (fileList: File[] | FileList) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;

    setBoardError(null);
    if (images.length >= MAX_IDEA_IMAGES) {
      setBoardError(`参考画像は1アイディアにつき最大${MAX_IDEA_IMAGES}枚まで登録できます。`);
      return;
    }

    const slots = MAX_IDEA_IMAGES - images.length;
    const toProcess = files.slice(0, slots);
    setIsProcessing(true);
    try {
      const created: ReferenceImage[] = [];
      const errors: string[] = [];
      for (const file of toProcess) {
        try {
          const compressed = await compressImageFileToDataUrl(file);
          created.push({
            id: `img_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            dataUrl: compressed.dataUrl,
            label: deriveImageLabelFromFilename(file.name, images.length + created.length + 1),
            visibility: isAdult ? 'adult_only' : 'common',
            width: compressed.width,
            height: compressed.height,
            createdAt: new Date().toISOString(),
          });
        } catch (err) {
          errors.push(err instanceof Error ? err.message : '画像の読み込みに失敗しました。');
        }
      }
      if (created.length > 0) {
        onChangeImages([...images, ...created]);
      }
      if (errors.length > 0) {
        setBoardError(errors[0]);
      } else if (files.length > slots) {
        setBoardError(`上限（${MAX_IDEA_IMAGES}枚）に達したため一部の画像をスキップしました。`);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleMoveImage = (originalIndex: number, dir: -1 | 1) => {
    const target = originalIndex + dir;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    const [moved] = next.splice(originalIndex, 1);
    next.splice(target, 0, moved);
    onChangeImages(next);
  };

  const handleUpdateImage = (originalIndex: number, patch: Partial<ReferenceImage>) => {
    onChangeImages(images.map((img, i) => (i === originalIndex ? { ...img, ...patch } : img)));
  };

  const handleDeleteImage = (originalIndex: number) => {
    onChangeImages(images.filter((_, i) => i !== originalIndex));
  };

  const showBoardNotice = (msg: string) => {
    setBoardNotice(msg);
    setBoardError(null);
    window.setTimeout(() => {
      setBoardNotice((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  const handleOpenNewSketch = () => {
    setEditingSketchImage(null);
    setIsSketchOpen(true);
  };

  const handleOpenEditSketch = (img: ReferenceImage) => {
    setEditingSketchImage(img);
    setIsSketchOpen(true);
  };

  const handleSaveSketch = (sketchImg: ReferenceImage, mode: SketchSaveMode) => {
    if (mode === 'overwrite') {
      const exists = images.some((item) => item.id === sketchImg.id);
      const next = exists
        ? images.map((item) => (item.id === sketchImg.id ? sketchImg : item))
        : [...images, sketchImg];
      onChangeImages(next);
      showBoardNotice(`「${sketchImg.label || '画像'}」を上書き保存しました`);
    } else if (mode === 'duplicate') {
      if (images.length >= MAX_IDEA_IMAGES) {
        setBoardError(`上限（${MAX_IDEA_IMAGES}枚）に達しているため別案として追加できません。`);
        return;
      }
      const sourceIdx = editingSketchImage
        ? images.findIndex((item) => item.id === editingSketchImage.id)
        : -1;
      const next = [...images];
      if (sourceIdx >= 0) {
        next.splice(sourceIdx + 1, 0, sketchImg);
      } else {
        next.push(sketchImg);
      }
      onChangeImages(next);
      showBoardNotice(`「${sketchImg.label || '構図ラフ'}」を別案として追加しました`);
    } else {
      if (images.length >= MAX_IDEA_IMAGES) {
        setBoardError(`上限（${MAX_IDEA_IMAGES}枚）に達しているため追加できません。`);
        return;
      }
      onChangeImages([...images, sketchImg]);
      showBoardNotice(`「${sketchImg.label || '構図ラフ'}」を参考ボードに保存しました`);
    }
    setActiveSubTab('board');
    setCollapsed(false);
    setEditingSketchImage(null);
  };

  const handleQuickDownloadImage = async (img: ReferenceImage) => {
    try {
      await downloadSingleImageWithFormat(img, idea.title || idea.id, 'png', true);
      const label = img.label?.trim() || '画像';
      showBoardNotice(`「${label}」をPNGでダウンロードしました`);
    } catch {
      setBoardError('画像の書き出しに失敗しました。');
    }
  };

  const handleOpenSendPopover = (imageId: string) => {
    if (sendingImageId === imageId) {
      setSendingImageId(null);
      return;
    }
    setSendingImageId(imageId);
    if (scenes.length > 0) {
      setSendTargetType('scene');
      setSendTargetId(scenes[0].sceneId);
    } else if (characters.length > 0) {
      setSendTargetType('character');
      setSendTargetId(characters[0].id);
    } else if (worldSettings.length > 0) {
      setSendTargetType('world');
      setSendTargetId(worldSettings[0].id);
    }
  };

  const handleChangeSendType = (nextType: 'scene' | 'character' | 'world') => {
    setSendTargetType(nextType);
    if (nextType === 'scene') setSendTargetId(scenes[0]?.sceneId ?? '');
    else if (nextType === 'character') setSendTargetId(characters[0]?.id ?? '');
    else setSendTargetId(worldSettings[0]?.id ?? '');
  };

  const handleExecuteSendImage = (img: ReferenceImage) => {
    if (!sendTargetId) return;
    const res = onSendImageToEntity(img, { type: sendTargetType, id: sendTargetId });
    setSendingImageId(null);
    if (res.ok) {
      setBoardNotice(res.message);
      setBoardError(null);
      window.setTimeout(() => {
        setBoardNotice((cur) => (cur === res.message ? null : cur));
      }, 2600);
    } else {
      setBoardError(res.message);
    }
  };

  // Concise 1-line summary for collapsed header
  const collapsedSummary = useMemo(() => {
    const parts: string[] = [];
    if (spec.purpose) parts.push(ILLUSTRATION_PURPOSE_META[spec.purpose].label);
    if (spec.aspectRatio) parts.push(ILLUSTRATION_ASPECT_META[spec.aspectRatio].label.split('（')[0]);
    if (linkedCharIds.length > 0) parts.push(`キャラ${linkedCharIds.length}`);
    if (linkedWorldIds.length > 0) parts.push(`世界観${linkedWorldIds.length}`);
    if (images.length > 0) parts.push(`画像${images.length}枚`);
    return parts.join(' · ') || '用途・構図・配色・参考画像を設定';
  }, [spec.purpose, spec.aspectRatio, linkedCharIds.length, linkedWorldIds.length, images.length]);

  return (
    <div className="shrink-0 border-b border-slate-200 bg-white">
      {/* Compact Collapsible Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex min-w-0 items-center gap-2 text-left text-xs font-semibold text-slate-800 hover:text-violet-700"
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          <Palette className="h-3.5 w-3.5 shrink-0 text-violet-600" />
          <span>イラスト企画ボード</span>
          <span className="truncate text-[11px] font-normal text-slate-500">
            {collapsedSummary}
          </span>
        </button>

        {!collapsed && (
          <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveSubTab('spec')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                activeSubTab === 'spec'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              仕様・キャラ
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('visual')}
              className={`rounded px-2.5 py-1 font-medium transition-colors ${
                activeSubTab === 'visual'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              構図・配色
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('board')}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors ${
                activeSubTab === 'board'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>参考画像・ラフ</span>
              <span className="font-code text-[10px] text-slate-400 tabular-nums">
                {images.length}/{MAX_IDEA_IMAGES}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Expanded Sub-Panels */}
      {!collapsed && (
        <div className="border-t border-slate-100 bg-slate-50/40 px-4 py-3 sm:px-6 max-h-[44vh] overflow-y-auto">
          {/* SUB-TAB 1: Spec, Characters & World + Option 2 Brief Generator */}
          {activeSubTab === 'spec' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500">用途</span>
                  <select
                    value={spec.purpose ?? ''}
                    onChange={(e) =>
                      updateSpec({
                        purpose: (e.target.value || undefined) as IllustrationPurpose | undefined,
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                  >
                    <option value="">未指定</option>
                    {PURPOSE_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {ILLUSTRATION_PURPOSE_META[k].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500">
                    アスペクト比
                  </span>
                  <select
                    value={spec.aspectRatio ?? ''}
                    onChange={(e) =>
                      updateSpec({
                        aspectRatio: (e.target.value || undefined) as
                          | IllustrationAspectRatio
                          | undefined,
                      })
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-violet-400 focus:outline-none"
                  >
                    <option value="">未指定</option>
                    {ASPECT_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {ILLUSTRATION_ASPECT_META[k].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500">
                    解像度・サイズ目安
                  </span>
                  <input
                    type="text"
                    value={spec.sizeMemo ?? ''}
                    onChange={(e) => updateSpec({ sizeMemo: e.target.value })}
                    placeholder={
                      spec.aspectRatio
                        ? ILLUSTRATION_ASPECT_META[spec.aspectRatio].hint
                        : '例: 2560×1440 / 350dpi'
                    }
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                  />
                </label>
              </div>

              {/* Linked Characters & World Settings */}
              <div className="grid grid-cols-1 gap-3 border-t border-slate-200/70 pt-2.5 md:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                    <User className="h-3 w-3 text-slate-400" />
                    <span>登場キャラクター（クリックで紐付け）</span>
                  </div>
                  {characters.length === 0 ? (
                    <p className="text-[11px] text-slate-400">登録済みキャラクターがありません</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {characters.map((ch) => {
                        const selected = linkedCharIds.includes(ch.id);
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => toggleLinkedChar(ch.id)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                              selected
                                ? isAdult
                                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                                  : 'border-violet-300 bg-violet-50 text-violet-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {selected && <Check className="h-3 w-3 shrink-0" />}
                            <span>{ch.common.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                    <BookOpen className="h-3 w-3 text-slate-400" />
                    <span>舞台・小物（世界観から紐付け）</span>
                  </div>
                  {worldSettings.length === 0 ? (
                    <p className="text-[11px] text-slate-400">登録済み世界観設定がありません</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {worldSettings.map((w) => {
                        const selected = linkedWorldIds.includes(w.id);
                        return (
                          <button
                            key={w.id}
                            type="button"
                            onClick={() => toggleLinkedWorld(w.id)}
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                              selected
                                ? isAdult
                                  ? 'border-rose-300 bg-rose-50 text-rose-800'
                                  : 'border-sky-300 bg-sky-50 text-sky-900'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {selected && <Check className="h-3 w-3 shrink-0" />}
                            <span>{w.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Option 2: Auto-generate Brief / Checklist from Linked Profiles */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInsertBrief('brief')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900"
                  >
                    <ClipboardList className="h-3 w-3 text-violet-600" />
                    <span>仕様書を本文へ展開</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertBrief('checklist')}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900"
                  >
                    <ListChecks className="h-3 w-3 text-violet-600" />
                    <span>作画チェックリストを挿入</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyBrief()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3 text-slate-500" />
                    <span>発注メモをコピー</span>
                  </button>
                </div>
                {briefNotice ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <Check className="h-3 w-3" />
                    {briefNotice}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    ※ 紐付けたキャラの見た目・衣装（{isAdult ? 'R18' : '一般用'}モード連動）を自動引用
                  </span>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 2: Composition / Lighting / Mood Chips + Color Palette (Option 3) */}
          {activeSubTab === 'visual' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {(
                  [
                    {
                      key: 'composition',
                      label: '構図・カメラ',
                      placeholder: '例: バストアップ / 斜め後ろから',
                      chips: ILLUSTRATION_QUICK_CHIPS.composition,
                    },
                    {
                      key: 'lighting',
                      label: 'ライティング・時間帯',
                      placeholder: '例: 逆光・夕焼けの西日',
                      chips: ILLUSTRATION_QUICK_CHIPS.lighting,
                    },
                    {
                      key: 'mood',
                      label: '雰囲気・演出ムード',
                      placeholder: '例: 静謐・少し切ない余韻',
                      chips: ILLUSTRATION_QUICK_CHIPS.mood,
                    },
                  ] as const
                ).map((group) => (
                  <div key={group.key} className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-600">
                      {group.label}
                    </label>
                    <input
                      type="text"
                      value={spec[group.key] ?? ''}
                      onChange={(e) => updateSpec({ [group.key]: e.target.value })}
                      placeholder={group.placeholder}
                      className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1">
                      {group.chips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => appendChipToField(group.key, chip)}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-900 transition-colors"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Color Palette Swatch Editor */}
              <div className="border-t border-slate-200/70 pt-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      カラーパレット（配色設計）
                    </span>
                    <span className="text-[10px] text-slate-400">{palette.length}/8色</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-400">プリセット:</span>
                    {ILLUSTRATION_PALETTE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => updateSpec({ colorPalette: preset.swatches })}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-violet-300 hover:bg-violet-50"
                      >
                        <span className="inline-flex -space-x-0.5">
                          {preset.swatches.slice(0, 3).map((sw, idx) => (
                            <span
                              key={idx}
                              className="h-2.5 w-2.5 rounded-full border border-white"
                              style={{ backgroundColor: sw.hex }}
                            />
                          ))}
                        </span>
                        <span>{preset.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {palette.map((sw, idx) => (
                    <div
                      key={`${sw.hex}_${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-1.5 py-1"
                    >
                      <input
                        type="color"
                        value={sw.hex}
                        onChange={(e) => handleUpdateSwatch(idx, { hex: e.target.value })}
                        aria-label={`配色 ${idx + 1}`}
                        className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      <div className="flex flex-col">
                        <input
                          type="text"
                          value={sw.label ?? ''}
                          onChange={(e) => handleUpdateSwatch(idx, { label: e.target.value })}
                          placeholder="役割"
                          className="w-16 text-[11px] font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none"
                        />
                        <span className="font-code text-[9px] uppercase text-slate-400">
                          {sw.hex}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSwatch(idx)}
                        aria-label="この色を削除"
                        className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}

                  {palette.length < 8 && (
                    <button
                      type="button"
                      onClick={handleAddSwatch}
                      className="inline-flex items-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-600 hover:border-violet-400 hover:text-violet-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>色を追加</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 3: Reference Images Moodboard + Rough Sketch Pad + Linked Entity Refs (Options 4 & 5) */}
          {activeSubTab === 'board' && (
            <div className="space-y-3">
              {/* Upload / Sketch Toolbar */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  if (e.dataTransfer.files?.length) {
                    void handleProcessImageFiles(e.dataTransfer.files);
                  }
                }}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-3 py-2 transition-colors ${
                  isDraggingOver
                    ? 'border-violet-400 bg-violet-50'
                    : 'border-slate-300 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        void handleProcessImageFiles(e.target.files);
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={isProcessing || images.length >= MAX_IDEA_IMAGES}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
                    <span>{isProcessing ? '圧縮中...' : '参考画像を追加'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={images.length >= MAX_IDEA_IMAGES}
                    onClick={handleOpenNewSketch}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                      isAdult
                        ? 'bg-rose-700 hover:bg-rose-800'
                        : 'bg-violet-700 hover:bg-violet-800'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    <span>構図アタリを描く</span>
                  </button>
                  {onOpenImageExport && (
                    <button
                      type="button"
                      disabled={displayedEntries.length === 0}
                      onClick={() =>
                        onOpenImageExport({
                          scope: 'idea',
                          ideaId: idea.id,
                        })
                      }
                      title="このアイディアの画像を形式変換・一括書き出し"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5 text-slate-500" />
                      <span>画像を書き出し</span>
                    </button>
                  )}
                  <span className="text-[11px] text-slate-400">
                    ドロップ・Ctrl+V貼り付け対応（最大{MAX_IDEA_IMAGES}枚・WebP自動圧縮）
                  </span>
                </div>

                {hiddenAdultCount > 0 && (
                  <span className="text-[11px] text-rose-600">
                    R18専用画像 {hiddenAdultCount}件を非表示中
                  </span>
                )}
              </div>

              {boardError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                  {boardError}
                </div>
              )}
              {boardNotice && (
                <div className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-medium text-emerald-800">
                  <Check className="h-3.5 w-3.5" />
                  <span>{boardNotice}</span>
                </div>
              )}

              {/* Idea's Own Moodboard / Sketch Grid */}
              {displayedEntries.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                  {displayedEntries.map(({ img, originalIndex }, displayIdx) => {
                    const isSendOpen = sendingImageId === img.id;
                    const isSketch = isRoughSketchImage(img);
                    return (
                      <div
                        key={img.id}
                        className="relative flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white"
                      >
                        <div className="group relative aspect-[4/3] w-full overflow-hidden bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#ffffff_0%_50%)] bg-[length:12px_12px]">
                          <button
                            type="button"
                            onClick={() => {
                              setLightboxImages(displayedEntries.map((e) => e.img));
                              setLightboxIndex(displayIdx);
                              setLightboxEditable(true);
                            }}
                            aria-label={`${img.label || '参考画像'}を拡大表示`}
                            className="block h-full w-full focus:outline-none"
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.label || '参考画像'}
                              className="h-full w-full object-contain transition-transform group-hover:scale-[1.02]"
                            />
                          </button>

                          {/* Hover Quick Actions (配置案A: 編集 + 拡大) */}
                          <div className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                            <button
                              type="button"
                              onClick={() => handleOpenEditSketch(img)}
                              title={
                                isSketch
                                  ? 'このラフスケッチを編集画面で開く'
                                  : 'この画像をスケッチ画面で加筆・赤入れ編集'
                              }
                              className="inline-flex items-center gap-0.5 rounded bg-violet-700/90 px-1.5 py-0.5 text-[10px] font-medium text-white shadow-xs hover:bg-violet-800"
                            >
                              <PenTool className="h-2.5 w-2.5" />
                              <span>編集</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLightboxImages(displayedEntries.map((e) => e.img));
                                setLightboxIndex(displayIdx);
                                setLightboxEditable(true);
                              }}
                              className="inline-flex items-center gap-0.5 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] text-white shadow-xs hover:bg-slate-900"
                            >
                              <Maximize2 className="h-2.5 w-2.5" />
                              <span>拡大</span>
                            </button>
                          </div>

                          {img.visibility === 'adult_only' && (
                            <span className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                              R18
                            </span>
                          )}
                          {isSketch && (
                            <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-slate-900/70 px-1.5 py-0.5 text-[9px] font-medium text-white">
                              ラフ
                            </span>
                          )}
                        </div>

                        <div className="space-y-1.5 p-2">
                          <input
                            type="text"
                            value={img.label}
                            onChange={(e) =>
                              handleUpdateImage(originalIndex, { label: e.target.value })
                            }
                            placeholder="ラベル（例: ラフ案A）"
                            className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-800 focus:border-violet-400 focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-1">
                            <select
                              value={img.visibility}
                              onChange={(e) =>
                                handleUpdateImage(originalIndex, {
                                  visibility: e.target.value as VisibilityType,
                                })
                              }
                              aria-label="公開区分"
                              className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 text-[10px] text-slate-600 focus:outline-none"
                            >
                              <option value="common">共通</option>
                              <option value="adult_only">R18専用</option>
                              <option value="general_alt">一般のみ</option>
                            </select>

                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditSketch(img)}
                                title={
                                  isSketch
                                    ? 'このラフスケッチをスケッチ画面で再編集'
                                    : 'この画像をスケッチ画面で加筆・赤入れ編集'
                                }
                                className="rounded p-1 text-slate-500 hover:bg-violet-50 hover:text-violet-700 transition-colors"
                              >
                                <PenTool className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleQuickDownloadImage(img)}
                                title="この画像をPNGでダウンロード"
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                              >
                                <Download className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenSendPopover(img.id)}
                                title="この画像をシーン・キャラ・世界観へ送る"
                                className={`rounded p-1 transition-colors ${
                                  isSendOpen
                                    ? 'bg-violet-100 text-violet-800'
                                    : 'text-slate-400 hover:bg-violet-50 hover:text-violet-700'
                                }`}
                              >
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={originalIndex === 0}
                                onClick={() => handleMoveImage(originalIndex, -1)}
                                title="左へ移動"
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              >
                                <ArrowLeft className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={originalIndex === images.length - 1}
                                onClick={() => handleMoveImage(originalIndex, 1)}
                                title="右へ移動"
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteImage(originalIndex)}
                                title="削除"
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          {/* Option 5: Inline Send Image to Scene/Character/World */}
                          {isSendOpen && (
                            <div className="mt-1 space-y-1.5 rounded border border-violet-200 bg-violet-50/70 p-2 text-[11px]">
                              <div className="flex items-center justify-between font-medium text-violet-900">
                                <span>本編の設定画像へ登録</span>
                                <button
                                  type="button"
                                  onClick={() => setSendingImageId(null)}
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="flex gap-1">
                                {(
                                  [
                                    { id: 'scene', label: 'シーン', icon: FileText },
                                    { id: 'character', label: 'キャラ', icon: User },
                                    { id: 'world', label: '世界観', icon: BookOpen },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => handleChangeSendType(opt.id)}
                                    className={`flex-1 rounded px-1 py-0.5 text-[10px] font-medium ${
                                      sendTargetType === opt.id
                                        ? 'bg-violet-700 text-white'
                                        : 'bg-white text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                              <select
                                value={sendTargetId}
                                onChange={(e) => setSendTargetId(e.target.value)}
                                className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-800 focus:outline-none"
                              >
                                {sendTargetType === 'scene' &&
                                  scenes.map((sc) => (
                                    <option key={sc.sceneId} value={sc.sceneId}>
                                      {sc.title}
                                    </option>
                                  ))}
                                {sendTargetType === 'character' &&
                                  characters.map((ch) => (
                                    <option key={ch.id} value={ch.id}>
                                      {ch.common.name}
                                    </option>
                                  ))}
                                {sendTargetType === 'world' &&
                                  worldSettings.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.name}
                                    </option>
                                  ))}
                              </select>
                              <button
                                type="button"
                                disabled={!sendTargetId}
                                onClick={() => handleExecuteSendImage(img)}
                                className="w-full rounded bg-violet-700 py-1 text-[11px] font-semibold text-white hover:bg-violet-800 disabled:opacity-40"
                              >
                                この対象へ登録する
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-3 text-center text-xs text-slate-400">
                  まだ参考画像・ラフはありません。「参考画像を追加」または「構図アタリを描く」から追加できます。
                </div>
              )}

              {/* Option 5: Cross-referenced images from linked Characters & World Settings */}
              {linkedEntityImages.length > 0 && (
                <div className="border-t border-slate-200/70 pt-2.5 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-600">
                    紐付けたキャラ・世界観の登録画像（クリックで拡大参照）
                  </div>
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {linkedEntityImages.map((entry, idx) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => {
                          setLightboxImages(linkedEntityImages.map((e) => e.image));
                          setLightboxIndex(idx);
                          setLightboxEditable(false);
                        }}
                        className="group relative flex w-24 shrink-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white text-left hover:border-violet-400"
                      >
                        <div className="h-16 w-full overflow-hidden bg-slate-100">
                          <img
                            src={entry.image.dataUrl}
                            alt={entry.image.label || entry.ownerLabel}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="truncate px-1.5 py-1 text-[10px] text-slate-600">
                          {entry.ownerLabel}
                          {entry.image.label ? `・${entry.image.label}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Sketch Pad Modal (Create & Re-edit saved sketches / reference images) */}
      <IdeaSketchModal
        isOpen={isSketchOpen}
        initialAspectRatio={spec.aspectRatio}
        activeMode={activeMode}
        defaultLabel={`構図ラフ ${images.length + 1}`}
        editingImage={editingSketchImage}
        canDuplicate={images.length < MAX_IDEA_IMAGES}
        onClose={() => {
          setIsSketchOpen(false);
          setEditingSketchImage(null);
        }}
        onSaveSketch={handleSaveSketch}
      />

      {/* Lightbox Modal (Option 3: Direct edit action for board images) */}
      <ImageLightboxModal
        images={lightboxImages}
        activeIndex={lightboxIndex}
        onChangeIndex={(idx) => setLightboxIndex(idx)}
        onClose={() => setLightboxIndex(null)}
        altFallback="参考画像"
        onEditImage={lightboxEditable ? handleOpenEditSketch : undefined}
        editActionLabel="スケッチ編集"
      />
    </div>
  );
};
