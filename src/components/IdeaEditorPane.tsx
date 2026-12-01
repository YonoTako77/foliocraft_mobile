import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Columns2,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  LayoutList,
  Lightbulb,
  Palette,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaKind,
  IdeaNoteData,
  IdeaStatus,
  IllustrationSpec,
  ReferenceImage,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import {
  IDEA_KIND_META,
  IDEA_STATUS_META,
  IDEA_TEMPLATES,
  toggleChecklistLineInBody,
} from '../utils/ideaUtils';
import {
  MAX_IDEA_IMAGES,
  compressImageFileToDataUrl,
  deriveImageLabelFromFilename,
} from '../utils/imageUtils';
import { getIdeaFilename, sanitizeFilename } from '../utils/storageManager';
import { parseMangaMarkdown } from '../utils/mangaEngine';
import {
  IdeaIllustrationPanel,
  type SendIdeaImageTarget,
} from './IdeaIllustrationPanel';
import type { ImageExportModalPreset } from './ImageAssetExportModal';
import { TagEditorBar } from './TagEditorBar';
import type { TagCloudItem } from '../utils/tagCloudUtils';
import { AnchoredPopover } from './AnchoredPopover';

type IdeaViewMode = 'edit' | 'split' | 'preview';

export type IdeaPromoteTarget =
  | 'plot-card'
  | 'scene'
  | 'world'
  | 'character'
  | 'illustration'
  | 'manga-page';

export interface IdeaPromotePayload {
  title: string;
  content: string;
  isSelection: boolean;
  mangaSceneId?: string;
  mangaPageIndex?: number; // -1 means append a new page
}

interface IdeaEditorPaneProps {
  idea: IdeaNoteData;
  ideaFolders: string[];
  activeMode: ActiveMode;
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  onChange: (updated: IdeaNoteData) => void;
  onDelete: (ideaId: string) => void;
  onPromote: (target: IdeaPromoteTarget, payload: IdeaPromotePayload) => void;
  onSendImageToEntity: (
    image: ReferenceImage,
    target: SendIdeaImageTarget
  ) => { ok: boolean; message: string };
  onOpenImageExport?: (preset: ImageExportModalPreset) => void;
  tagSuggestions?: TagCloudItem[];
  onFilterByTag?: (tag: string) => void;
  keyboardCompact?: boolean;
}

const STATUS_ORDER: IdeaStatus[] = ['spark', 'drafting', 'adopted'];
const KIND_ORDER: IdeaKind[] = ['note', 'illustration'];

/** Safe React-only inline Markdown renderer (bold, inline code) without raw HTML injection. */
function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b_${keyIdx++}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c_${keyIdx++}`}
          className="rounded bg-slate-100 px-1 py-0.5 font-code text-[0.9em] text-slate-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export const IdeaEditorPane: React.FC<IdeaEditorPaneProps> = ({
  idea,
  ideaFolders,
  activeMode,
  characters,
  worldSettings,
  scenes,
  onChange,
  onDelete,
  onPromote,
  onSendImageToEntity,
  onOpenImageExport,
  tagSuggestions = [],
  onFilterByTag,
  keyboardCompact = false,
}) => {
  const isAdult = activeMode === 'adult';
  const kind: IdeaKind = idea.kind === 'illustration' ? 'illustration' : 'note';
  const isIllustration = kind === 'illustration';
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const templateMenuRef = useRef<HTMLDivElement>(null);
  const promoteMenuRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<IdeaViewMode>('edit');
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [headerHasFocus, setHeaderHasFocus] = useState(false);
  const [illustrationPanelHasFocus, setIllustrationPanelHasFocus] = useState(false);
  const [isEditingFilename, setIsEditingFilename] = useState(false);
  const [filenameDraft, setFilenameDraft] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showTemplateMenu, setShowTemplateMenu] = useState(false);
  const [showPromoteMenu, setShowPromoteMenu] = useState(false);
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const [promoteFeedback, setPromoteFeedback] = useState<string | null>(null);

  const mangaScenes = useMemo(
    () => scenes.filter((s) => s.format === 'manga'),
    [scenes]
  );
  const [targetMangaSceneId, setTargetMangaSceneId] = useState<string>(
    () => mangaScenes[0]?.sceneId ?? ''
  );
  const [targetMangaPageIndex, setTargetMangaPageIndex] = useState<number>(0);

  useEffect(() => {
    if (!mangaScenes.some((s) => s.sceneId === targetMangaSceneId)) {
      setTargetMangaSceneId(mangaScenes[0]?.sceneId ?? '');
      setTargetMangaPageIndex(0);
    }
  }, [mangaScenes, targetMangaSceneId]);

  const selectedMangaScene = useMemo(
    () => mangaScenes.find((s) => s.sceneId === targetMangaSceneId),
    [mangaScenes, targetMangaSceneId]
  );
  const selectedMangaPages = useMemo(
    () => (selectedMangaScene ? parseMangaMarkdown(selectedMangaScene.body) : []),
    [selectedMangaScene]
  );

  useEffect(() => {
    setIsEditingFilename(false);
    setConfirmDelete(false);
    setShowTemplateMenu(false);
    setShowPromoteMenu(false);
    setSelectionRange({ start: 0, end: 0 });
  }, [idea.id]);

  const touchUpdate = (patch: Partial<IdeaNoteData>) => {
    onChange({
      ...idea,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const showTransientFeedback = (message: string) => {
    setPromoteFeedback(message);
    window.setTimeout(() => {
      setPromoteFeedback((prev) => (prev === message ? null : prev));
    }, 2400);
  };

  const handleChangeKind = (nextKind: IdeaKind) => {
    if (nextKind === kind) return;
    if (nextKind === 'illustration') {
      touchUpdate({
        kind: 'illustration',
        illustration: idea.illustration ?? {
          purpose: 'illustration',
          aspectRatio: '16:9',
        },
      });
    } else {
      touchUpdate({ kind: 'note' });
    }
  };

  const handleChangeIllustrationSpec = (nextSpec: IllustrationSpec) => {
    touchUpdate({
      kind: 'illustration',
      illustration: nextSpec,
    });
  };

  const handleChangeIdeaImages = (nextImages: ReferenceImage[]) => {
    touchUpdate({
      images: nextImages.length > 0 ? nextImages : undefined,
    });
  };

  const handlePasteImage = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (!isIllustration) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length === 0) return;

    e.preventDefault();
    const currentImages = idea.images ?? [];
    const remaining = MAX_IDEA_IMAGES - currentImages.length;
    if (remaining <= 0) {
      showTransientFeedback(`参考画像は最大${MAX_IDEA_IMAGES}枚まで登録できます`);
      return;
    }

    const targets = imageFiles.slice(0, remaining);
    const added: ReferenceImage[] = [];
    for (let idx = 0; idx < targets.length; idx += 1) {
      try {
        const file = targets[idx];
        const compressed = await compressImageFileToDataUrl(file);
        added.push({
          id: `idea_img_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          label: file.name
            ? deriveImageLabelFromFilename(file.name, currentImages.length + idx + 1)
            : `貼り付け参考画像 ${currentImages.length + idx + 1}`,
          visibility: isAdult ? 'adult_only' : 'common',
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          createdAt: new Date().toISOString(),
        });
      } catch {
        // Skip invalid clipboard image
      }
    }

    if (added.length > 0) {
      handleChangeIdeaImages([...currentImages, ...added]);
      showTransientFeedback(`クリップボードの画像を${added.length}枚追加しました`);
    }
  };

  const templateGroups = useMemo(() => {
    const illustrationTemplates = IDEA_TEMPLATES.filter((t) => t.category === 'illustration');
    const storyTemplates = IDEA_TEMPLATES.filter((t) => t.category !== 'illustration');
    return isIllustration
      ? [
          { key: 'illustration', label: 'イラスト制作テンプレート', items: illustrationTemplates },
          { key: 'story', label: '物語・着想テンプレート', items: storyTemplates },
        ]
      : [
          { key: 'story', label: '物語・着想テンプレート', items: storyTemplates },
          { key: 'illustration', label: 'イラスト制作テンプレート', items: illustrationTemplates },
        ];
  }, [isIllustration]);

  const currentFilename = getIdeaFilename(idea);

  const stats = useMemo(() => {
    const body = idea.body ?? '';
    const charCount = body.replace(/\r?\n/g, '').length;
    const lineCount = body.length === 0 ? 0 : body.split(/\r?\n/).length;
    const checklistMatches = body.match(/^\s*-\s+\[([ xX])\]/gm) ?? [];
    const doneMatches = body.match(/^\s*-\s+\[[xX]\]/gm) ?? [];
    return {
      charCount,
      lineCount,
      todoTotal: checklistMatches.length,
      todoDone: doneMatches.length,
    };
  }, [idea.body]);

  const selectedText = useMemo(() => {
    if (selectionRange.end <= selectionRange.start) return '';
    return (idea.body ?? '').slice(selectionRange.start, selectionRange.end).trim();
  }, [idea.body, selectionRange]);

  const syncSelection = () => {
    const el = textareaRef.current;
    if (!el) return;
    setSelectionRange({ start: el.selectionStart, end: el.selectionEnd });
  };

  const handleCommitFilename = () => {
    const nextFilename = sanitizeFilename(filenameDraft, idea.id, '.md');
    touchUpdate({ filename: nextFilename });
    setIsEditingFilename(false);
  };

  const handleInsertTemplate = (templateBody: string) => {
    const el = textareaRef.current;
    const current = idea.body ?? '';
    let nextBody: string;
    let nextCaret: number;

    if (el && viewMode !== 'preview') {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const before = current.slice(0, start);
      const after = current.slice(end);
      const prefix = before.length > 0 && !before.endsWith('\n\n')
        ? before.endsWith('\n')
          ? '\n'
          : '\n\n'
        : '';
      const suffix = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '';
      nextBody = `${before}${prefix}${templateBody}${suffix}${after}`;
      nextCaret = before.length + prefix.length + templateBody.length;
    } else {
      const sep = current.trim().length > 0 ? '\n\n' : '';
      nextBody = `${current}${sep}${templateBody}`;
      nextCaret = nextBody.length;
    }

    touchUpdate({ body: nextBody });
    setShowTemplateMenu(false);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleTriggerPromote = (
    target: IdeaPromoteTarget,
    extra?: { mangaSceneId?: string; mangaPageIndex?: number }
  ) => {
    const isSelection = selectedText.length > 0;
    const content = isSelection ? selectedText : (idea.body ?? '').trim();
    const firstLine = content
      .split(/\r?\n/)
      .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s*(\[[ xX]\]\s*)?/, '').trim())
      .find(Boolean);
    const derivedTitle = isSelection
      ? (firstLine || idea.title || '無題のアイディア').slice(0, 36)
      : (idea.title || firstLine || '無題のアイディア').trim();

    onPromote(target, {
      title: derivedTitle,
      content,
      isSelection,
      ...extra,
    });
    setShowPromoteMenu(false);

    const labelMap: Record<IdeaPromoteTarget, string> = {
      'plot-card': 'プロットカードに追加しました',
      scene: '新規シーンを作成しました',
      world: '新規世界観設定を作成しました',
      character: '新規キャラクターを作成しました',
      illustration: 'イラスト管理へ登録しました',
      'manga-page': 'マンガ脚本の指定ページへ反映しました',
    };
    showTransientFeedback(labelMap[target]);
  };

  const handleToggleChecklist = (lineIndex: number) => {
    const nextBody = toggleChecklistLineInBody(idea.body ?? '', lineIndex);
    if (nextBody !== idea.body) {
      touchUpdate({ body: nextBody });
    }
  };

  const statusMeta = IDEA_STATUS_META[idea.status ?? 'spark'];

  const renderMarkdownPreview = () => {
    const rawBody = idea.body ?? '';
    if (!rawBody.trim()) {
      return (
        <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center text-xs text-slate-400">
          <Lightbulb className="mb-2 h-6 w-6 text-amber-300" />
          <p>まだ本文が書かれていません。</p>
          <p className="mt-1 text-[11px] text-slate-400">
            思いついた言葉や箇条書き、チェックリスト（- [ ]）を自由に書き連ねてみてください。
          </p>
        </div>
      );
    }

    const lines = rawBody.split(/\r?\n/);
    return (
      <div className="space-y-1.5 text-[14px] leading-relaxed text-slate-800">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (!trimmed) {
            return <div key={idx} className="h-2.5" />;
          }

          if (/^---+$/.test(trimmed)) {
            return <hr key={idx} className="my-3 border-slate-200" />;
          }

          const h1 = line.match(/^#\s+(.+)/);
          if (h1) {
            return (
              <h1
                key={idx}
                className="mt-4 mb-1.5 border-b border-slate-200 pb-1 text-lg font-bold text-slate-900"
              >
                {renderInlineMarkdown(h1[1])}
              </h1>
            );
          }

          const h2 = line.match(/^##\s+(.+)/);
          if (h2) {
            return (
              <h2 key={idx} className="mt-3.5 mb-1 text-base font-bold text-slate-900">
                {renderInlineMarkdown(h2[1])}
              </h2>
            );
          }

          const h3 = line.match(/^###\s+(.+)/);
          if (h3) {
            return (
              <h3 key={idx} className="mt-2.5 mb-0.5 text-sm font-semibold text-slate-800">
                {renderInlineMarkdown(h3[1])}
              </h3>
            );
          }

          const checklist = line.match(/^(\s*)-\s+\[([ xX])\]\s*(.*)$/);
          if (checklist) {
            const isChecked = checklist[2].toLowerCase() === 'x';
            const indent = Math.min(3, Math.floor(checklist[1].length / 2));
            return (
              <label
                key={idx}
                style={{ paddingLeft: `${indent * 16}px` }}
                className="flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-amber-50/60"
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => handleToggleChecklist(idx)}
                  className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-amber-600 focus:ring-amber-400"
                />
                <span className={isChecked ? 'text-slate-400 line-through' : 'text-slate-800'}>
                  {renderInlineMarkdown(checklist[3])}
                </span>
              </label>
            );
          }

          const quote = line.match(/^>\s?(.*)$/);
          if (quote) {
            return (
              <blockquote
                key={idx}
                className="border-l-2 border-amber-300 bg-amber-50/40 py-1 pl-3 pr-2 text-slate-700"
              >
                {renderInlineMarkdown(quote[1])}
              </blockquote>
            );
          }

          const bullet = line.match(/^(\s*)[-*]\s+(.*)$/);
          if (bullet) {
            const indent = Math.min(3, Math.floor(bullet[1].length / 2));
            return (
              <div
                key={idx}
                style={{ paddingLeft: `${indent * 16}px` }}
                className="flex items-start gap-2"
              >
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span>{renderInlineMarkdown(bullet[2])}</span>
              </div>
            );
          }

          const ordered = line.match(/^(\s*)(\d+)\.\s+(.*)$/);
          if (ordered) {
            const indent = Math.min(3, Math.floor(ordered[1].length / 2));
            return (
              <div
                key={idx}
                style={{ paddingLeft: `${indent * 16}px` }}
                className="flex items-start gap-2"
              >
                <span className="shrink-0 font-code text-xs font-semibold text-amber-700 mt-0.5">
                  {ordered[2]}.
                </span>
                <span>{renderInlineMarkdown(ordered[3])}</span>
              </div>
            );
          }

          return (
            <p key={idx} className="whitespace-pre-wrap break-words">
              {renderInlineMarkdown(line)}
            </p>
          );
        })}
      </div>
    );
  };

  const hideAllChromeForKeyboard = Boolean(
    keyboardCompact && !headerHasFocus && !illustrationPanelHasFocus
  );

  return (
    <div onPaste={handlePasteImage} className="flex h-full flex-col bg-slate-50/50">
      {/* Header & Compact Organizing Toolbar */}
      <div
        onFocusCapture={() => setHeaderHasFocus(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHeaderHasFocus(false);
          }
        }}
        className={
          hideAllChromeForKeyboard
            ? 'hidden'
            : `shrink-0 border-b border-slate-200 bg-white px-3 sm:px-6 ${
                headerCollapsed ? 'py-2' : 'py-2.5 sm:py-3'
              }`
        }
      >
        <div className="flex flex-wrap items-start justify-between gap-2.5 sm:gap-3">
          {/* Title + File Metadata */}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                  isIllustration
                    ? 'border-violet-200 bg-violet-50 text-violet-600'
                    : 'border-amber-200 bg-amber-50 text-amber-600'
                }`}
              >
                {isIllustration ? (
                  <Palette className="h-3.5 w-3.5" />
                ) : (
                  <Lightbulb className="h-3.5 w-3.5" />
                )}
              </span>
              <input
                type="text"
                value={idea.title}
                onChange={(e) => touchUpdate({ title: e.target.value })}
                placeholder={
                  isIllustration
                    ? 'イラスト案のタイトルを入力（例: 表紙ラフ案・〇〇立ち絵）...'
                    : 'アイディアのタイトルを入力...'
                }
                aria-label="アイディアのタイトル"
                className="min-w-0 flex-1 bg-transparent text-base font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-lg"
              />
              <button
                type="button"
                onClick={() => setHeaderCollapsed((v) => !v)}
                aria-expanded={!headerCollapsed}
                title={headerCollapsed ? 'メタ情報・ツールを表示' : 'ツールを折りたたんで本文欄を広くする'}
                className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  headerCollapsed
                    ? isAdult
                      ? 'border-rose-200 bg-rose-50 text-rose-700'
                      : 'border-teal-200 bg-teal-50 text-teal-800'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                }`}
              >
                {headerCollapsed ? (
                  <SlidersHorizontal className="h-3 w-3" />
                ) : (
                  <ChevronUp className="h-3 w-3" />
                )}
                <span className="hidden sm:inline">{headerCollapsed ? 'ツール表示' : '畳む'}</span>
              </button>
            </div>

            {/* Secondary meta row: kind, folder, filename, status */}
            <div
              className={
                headerCollapsed
                  ? 'hidden'
                  : 'flex flex-wrap items-center gap-2 text-[11px] text-slate-500'
              }
            >
              {/* Format Option A: Note Kind Switcher */}
              <div
                role="radiogroup"
                aria-label="ノートの種別"
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5"
              >
                {KIND_ORDER.map((k) => {
                  const meta = IDEA_KIND_META[k];
                  const active = kind === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleChangeKind(k)}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        active
                          ? k === 'illustration'
                            ? 'bg-violet-600 text-white shadow-2xs'
                            : 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {k === 'illustration' ? (
                        <Palette className="h-2.5 w-2.5" />
                      ) : (
                        <Lightbulb className="h-2.5 w-2.5" />
                      )}
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
              {/* Folder select */}
              <div className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">
                <FolderOpen className="h-3 w-3 text-slate-400" />
                <select
                  value={idea.folder ?? ''}
                  onChange={(e) => touchUpdate({ folder: e.target.value || undefined })}
                  aria-label="所属フォルダ"
                  className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                >
                  <option value="">ideas/（直下）</option>
                  {ideaFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      ideas/{folder}/
                    </option>
                  ))}
                </select>
              </div>

              {/* Filename inline edit */}
              {isEditingFilename ? (
                <div className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5">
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
                    className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-amber-700"
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingFilename(false)}
                    className="rounded px-1 text-[10px] text-slate-400 hover:text-slate-700"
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
                  <FileText className="h-3 w-3" />
                  <span>{currentFilename}</span>
                </button>
              )}

              {/* Status Switcher */}
              <div
                role="radiogroup"
                aria-label="アイディアのステータス"
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/70 p-0.5"
              >
                {STATUS_ORDER.map((st) => {
                  const meta = IDEA_STATUS_META[st];
                  const active = idea.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => touchUpdate({ status: st })}
                      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      <span>{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Action Controls: Template Insert, Promote to Main, View Mode, Delete */}
          <div className={headerCollapsed ? 'hidden' : 'flex flex-wrap items-center gap-1.5'}>
            {/* Option 4: Template Insert Dropdown */}
            <div ref={templateMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowTemplateMenu((prev) => !prev);
                  setShowPromoteMenu(false);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>テンプレート挿入</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>

              <AnchoredPopover
                open={showTemplateMenu}
                anchorRef={templateMenuRef}
                onClose={() => setShowTemplateMenu(false)}
                align="right"
                widthPx={288}
                className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
              >
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-400">
                    カーソル位置に骨子を挿入（任意）
                  </div>
                  {templateGroups.map((group, groupIdx) => (
                    <div
                      key={group.key}
                      className={groupIdx > 0 ? 'mt-1.5 border-t border-slate-100 pt-1.5' : ''}
                    >
                      <div
                        className={`px-2 py-1 text-[10px] font-semibold ${
                          group.key === 'illustration' ? 'text-violet-600' : 'text-amber-700'
                        }`}
                      >
                        {group.label}
                      </div>
                      {group.items.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleInsertTemplate(tpl.content)}
                          className={`flex w-full flex-col rounded-md px-2.5 py-2 text-left ${
                            group.key === 'illustration'
                              ? 'hover:bg-violet-50/80'
                              : 'hover:bg-amber-50/70'
                          }`}
                        >
                          <span className="text-xs font-semibold text-slate-800">{tpl.label}</span>
                          <span className="mt-0.5 text-[10px] text-slate-500">
                            {tpl.description}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
              </AnchoredPopover>
            </div>

            {/* Option 1: Promote to Main Content Dropdown */}
            <div ref={promoteMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowPromoteMenu((prev) => !prev);
                  setShowTemplateMenu(false);
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-white transition-colors ${
                  isAdult
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>本編へ送る</span>
                <ChevronDown className="h-3 w-3 opacity-80" />
              </button>

              <AnchoredPopover
                open={showPromoteMenu}
                anchorRef={promoteMenuRef}
                onClose={() => setShowPromoteMenu(false)}
                align="right"
                widthPx={268}
                className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl"
              >
                  <div className="border-b border-slate-100 px-2.5 py-1.5 text-[10px] text-slate-500">
                    {selectedText ? (
                      <span className="font-medium text-amber-700">
                        選択中の {selectedText.length} 文字を使って作成
                      </span>
                    ) : (
                      <span>このメモ全体を使って作成</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTriggerPromote('illustration')}
                    className={`mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs ${
                      isIllustration
                        ? 'bg-violet-50/70 text-violet-900 hover:bg-violet-100/70'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-violet-600" />
                    <div>
                      <div className="font-semibold text-slate-900">イラスト管理へ登録</div>
                      <div className="text-[10px] text-slate-500">
                        仕様・配色・キャラ紐付け・画像を本番管理へ昇格
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerPromote('plot-card')}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <LayoutList className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                    <div>
                      <div className="font-medium text-slate-800">プロットカードに追加</div>
                      <div className="text-[10px] text-slate-400">プロットの末尾にカードを追加</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerPromote('scene')}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <FilePlus2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <div>
                      <div className="font-medium text-slate-800">新規シーンを作成</div>
                      <div className="text-[10px] text-slate-400">本文を初期内容にしたシーンを起こす</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerPromote('world')}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <BookOpen className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    <div>
                      <div className="font-medium text-slate-800">新規世界観設定に起こす</div>
                      <div className="text-[10px] text-slate-400">詳細メモに転記して世界観を作成</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerPromote('character')}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <UserPlus className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <div>
                      <div className="font-medium text-slate-800">新規キャラクターに起こす</div>
                      <div className="text-[10px] text-slate-400">性格・設定メモに転記して作成</div>
                    </div>
                  </button>

                  {mangaScenes.length > 0 && (
                    <div className="mt-1.5 border-t border-slate-100 pt-2 px-2 pb-1 space-y-1.5">
                      <div className="text-[10px] font-semibold text-slate-700">
                        マンガ脚本の指定ページ（ネーム）へ送る
                      </div>
                      <select
                        value={targetMangaSceneId}
                        aria-label="送り先マンガ脚本"
                        onChange={(e) => {
                          setTargetMangaSceneId(e.target.value);
                          setTargetMangaPageIndex(0);
                        }}
                        className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                      >
                        {mangaScenes.map((s) => (
                          <option key={s.sceneId} value={s.sceneId}>
                            {s.title || s.sceneId}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1.5">
                        <select
                          value={targetMangaPageIndex}
                          aria-label="送り先ページ"
                          onChange={(e) => setTargetMangaPageIndex(Number(e.target.value))}
                          className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-code text-[11px] text-slate-800 focus:border-slate-400 focus:outline-none"
                        >
                          {selectedMangaPages.map((p, idx) => (
                            <option key={p.id} value={idx}>
                              P{(selectedMangaScene?.mangaStartPage ?? 1) + idx}
                            </option>
                          ))}
                          <option value={-1}>
                            + 新規ページ (P{(selectedMangaScene?.mangaStartPage ?? 1) + selectedMangaPages.length})
                          </option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handleTriggerPromote('manga-page', {
                              mangaSceneId: targetMangaSceneId,
                              mangaPageIndex: targetMangaPageIndex,
                            })
                          }
                          className="shrink-0 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                        >
                          ネームへ送る
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        本文をページ狙い・構図へ転記し、画像があればネーム下絵にも反映します
                      </div>
                    </div>
                  )}
              </AnchoredPopover>
            </div>

            {/* View mode switcher */}
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                title="編集モード"
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
                  viewMode === 'edit'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <PenLine className="h-3 w-3" />
                <span className="hidden sm:inline">書く</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                title="左右分割プレビュー"
                className={`hidden md:inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
                  viewMode === 'split'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Columns2 className="h-3 w-3" />
                <span>分割</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                title="プレビュー（チェックボックス操作可）"
                className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition-colors ${
                  viewMode === 'preview'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span className="hidden sm:inline">確認</span>
              </button>
            </div>

            {/* 2-step inline Delete */}
            {confirmDelete ? (
              <div className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px]">
                <span className="font-medium text-rose-700">削除しますか？</span>
                <button
                  type="button"
                  onClick={() => onDelete(idea.id)}
                  className="rounded bg-rose-600 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-700"
                >
                  削除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded px-1 text-slate-500 hover:text-slate-800"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                title="このアイディアメモを削除"
                aria-label="このアイディアメモを削除"
                className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Tags row */}
        <div className={headerCollapsed ? 'hidden' : 'mt-2.5'}>
          <TagEditorBar
            tags={idea.tags}
            onChangeTags={(nextTags) =>
              touchUpdate({ tags: nextTags.length > 0 ? nextTags : undefined })
            }
            suggestions={tagSuggestions}
            onFilterByTag={onFilterByTag}
            accent={isAdult ? 'rose' : 'amber'}
            rightSlot={
              promoteFeedback ? (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  <Check className="h-3 w-3" />
                  {promoteFeedback}
                </span>
              ) : undefined
            }
          />
        </div>
      </div>

      {/* Editor Option ①: Collapsible Illustration Planning Board (shown when kind === 'illustration') */}
      {isIllustration && (
        <div
          onFocusCapture={() => setIllustrationPanelHasFocus(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIllustrationPanelHasFocus(false);
            }
          }}
          className={
            hideAllChromeForKeyboard
              ? 'hidden'
              : 'shrink-0 max-h-[42vh] overflow-y-auto'
          }
        >
          <IdeaIllustrationPanel
            idea={idea}
            activeMode={activeMode}
            characters={characters}
            worldSettings={worldSettings}
            scenes={scenes}
            onChangeSpec={handleChangeIllustrationSpec}
            onChangeImages={handleChangeIdeaImages}
            onInsertBodyText={handleInsertTemplate}
            onSendImageToEntity={onSendImageToEntity}
            onOpenImageExport={onOpenImageExport}
          />
        </div>
      )}

      {/* Main Freeform Writing Canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Editor Pane */}
        {(viewMode === 'edit' || viewMode === 'split') && (
          <div
            className={`flex min-h-[140px] flex-1 flex-col ${
              viewMode === 'split' ? 'border-r border-slate-200' : ''
            }`}
          >
            <div
              className={`mx-auto flex h-full w-full max-w-4xl flex-1 flex-col ${
                hideAllChromeForKeyboard
                  ? 'px-3 py-2.5 sm:px-6 sm:py-4'
                  : 'px-3.5 py-3 sm:px-8 sm:py-5'
              }`}
            >
              <textarea
                ref={textareaRef}
                value={idea.body}
                onChange={(e) => touchUpdate({ body: e.target.value })}
                onSelect={syncSelection}
                onKeyUp={syncSelection}
                onMouseUp={syncSelection}
                placeholder={
                  isIllustration
                    ? `イラストの構図メモ、表情・ポーズの細かい演出、小物や背景のディテール、絵師さんへの伝達事項などを自由に書き出しましょう。\n\n・上の「イラスト企画ボード」で用途・比率・登場キャラ・配色・参考画像やラフスケッチを管理できます。\n・「仕様書を本文へ展開」「作画チェックリストを挿入」でキャラ設定を自動反映した骨子を挿入できます。\n・画面上で Ctrl+V（⌘+V）すると、クリップボードの画像をそのまま参考画像ボードに追加できます。`
                    : `思いついた設定、セリフの断片、物語のフック、疑問点などを自由に書き出しましょう。\n\n・Markdown 見出し（# / ##）や箇条書き（- ）、チェックリスト（- [ ]）もそのまま使えます。\n・右上の「テンプレート挿入」から骨子を呼び出すこともできます。\n・まとまった部分を選択して「本編へ送る」を押すと、プロットやシーン・キャラ・世界観へそのまま起こせます。`
                }
                aria-label="アイディア本文エディタ"
                className="h-full w-full flex-1 resize-none bg-transparent text-[15px] leading-[1.85] text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Preview Pane */}
        {(viewMode === 'preview' || viewMode === 'split') && (
          <div className="min-h-0 flex-1 overflow-y-auto bg-white">
            <div className="mx-auto max-w-3xl px-5 py-5 sm:px-8 sm:py-6">
              {renderMarkdownPreview()}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Status Bar */}
      <div
        className={
          keyboardCompact
            ? 'hidden'
            : 'flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-1.5 text-[11px] text-slate-500 sm:px-6'
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          {isIllustration && (
            <span className="inline-flex items-center gap-1 rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
              <Palette className="h-2.5 w-2.5" />
              イラスト案
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
            {statusMeta.label}
          </span>
          <span className="font-code tabular-nums">{stats.charCount.toLocaleString()} 文字</span>
          <span className="font-code tabular-nums">{stats.lineCount.toLocaleString()} 行</span>
          {stats.todoTotal > 0 && (
            <span className="inline-flex items-center gap-1 font-code text-amber-700 tabular-nums">
              <CheckSquare className="h-3 w-3" />
              {stats.todoDone}/{stats.todoTotal}
            </span>
          )}
          {isIllustration && (idea.images?.length ?? 0) > 0 && (
            <span className="font-code text-violet-700 tabular-nums">
              画像 {(idea.images ?? []).length}/{MAX_IDEA_IMAGES}
            </span>
          )}
          {selectedText && (
            <span className="font-medium text-amber-700">
              選択中: {selectedText.length.toLocaleString()} 文字
            </span>
          )}
        </div>
        <div className="text-[10px] text-slate-400">
          {isIllustration
            ? '本編書き出し対象外（ideas/ に .md＋.images.json で保存 / Ctrl+V 画像貼付可）'
            : '本編のテキスト／マンガ書き出しには含まれません（ideas/ に Markdown 保存）'}
        </div>
      </div>
    </div>
  );
};
