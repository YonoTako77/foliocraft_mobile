import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Grid,
  Image as ImageIcon,
  ImagePlus,
  LayoutGrid,
  List,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IllustrationAssetData,
  IllustrationAssetStatus,
  IllustrationPurpose,
  SceneData,
} from '../types/scenario';
import { ILLUSTRATION_ASPECT_META, ILLUSTRATION_PURPOSE_META } from '../utils/ideaUtils';
import {
  ILLUSTRATION_ASSET_STATUS_META,
  ILLUSTRATION_ASSET_STATUS_ORDER,
  buildIllustrationProgressCsv,
  buildIllustrationProgressMarkdown,
  getIllustrationMainImage,
  getVisibleIllustrationImages,
  getVisibilityLabel,
  isIllustrationVisibleInMode,
} from '../utils/illustrationUtils';
import {
  collectExportableImages,
  downloadImageContactSheetPng,
} from '../utils/imageExportEngine';
import { triggerDownload } from '../utils/storageManager';
import type { ImageExportModalPreset } from './ImageAssetExportModal';
import {
  buildTagCloudItems,
  matchesSelectedTags,
  toggleTagInSelection,
  type TagMatchMode,
} from '../utils/tagCloudUtils';
import { TagCloud } from './TagCloud';

type BoardViewMode = 'grid' | 'table';

interface IllustrationGalleryBoardProps {
  illustrations: IllustrationAssetData[];
  illustrationFolders: string[];
  characters: CharacterData[];
  scenes: SceneData[];
  activeMode: ActiveMode;
  projectTitle: string;
  onSelectIllustration: (id: string) => void;
  onAddIllustration: (folder?: string) => void;
  onQuickStatusChange: (id: string, status: IllustrationAssetStatus) => void;
  onImportFiles: (files: File[], targetFolder?: string) => void;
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

export const IllustrationGalleryBoard: React.FC<IllustrationGalleryBoardProps> = ({
  illustrations,
  illustrationFolders,
  characters,
  scenes,
  activeMode,
  projectTitle,
  onSelectIllustration,
  onAddIllustration,
  onQuickStatusChange,
  onImportFiles,
  onOpenImageExport,
}) => {
  const isAdult = activeMode === 'adult';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<BoardViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('__all__');
  const [statusFilter, setStatusFilter] = useState<'all' | IllustrationAssetStatus>('all');
  const [purposeFilter, setPurposeFilter] = useState<'all' | IllustrationPurpose>('all');
  const [characterFilter, setCharacterFilter] = useState<string>('__all__');
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<TagMatchMode>('and');
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExportingSheet, setIsExportingSheet] = useState(false);

  useEffect(() => {
    if (!showExportMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showExportMenu]);

  const visibleItems = useMemo(
    () => illustrations.filter((item) => isIllustrationVisibleInMode(item, activeMode)),
    [illustrations, activeMode]
  );

  const hiddenCount = illustrations.length - visibleItems.length;

  const progressStats = useMemo(() => {
    const counts: Record<IllustrationAssetStatus, number> = {
      todo: 0,
      rough: 0,
      lineart: 0,
      coloring: 0,
      review: 0,
      done: 0,
    };
    let weightSum = 0;
    for (const item of visibleItems) {
      counts[item.status] = (counts[item.status] ?? 0) + 1;
      weightSum += ILLUSTRATION_ASSET_STATUS_META[item.status].progressWeight;
    }
    const total = visibleItems.length;
    const avgProgress = total > 0 ? Math.round(weightSum / total) : 0;
    return {
      total,
      done: counts.done,
      counts,
      avgProgress,
    };
  }, [visibleItems]);

  const charNameMap = useMemo(
    () => new Map(characters.map((c) => [c.id, c.common.name])),
    [characters]
  );

  const illustTagItems = useMemo(
    () => buildTagCloudItems(visibleItems.map((item) => item.tags)),
    [visibleItems]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visibleItems.filter((item) => {
      if (folderFilter === '__root__' && item.folder) return false;
      if (
        folderFilter !== '__all__' &&
        folderFilter !== '__root__' &&
        item.folder !== folderFilter
      ) {
        return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (onlyIncomplete && item.status === 'done') return false;
      if (purposeFilter !== 'all' && item.purpose !== purposeFilter) return false;
      if (
        characterFilter !== '__all__' &&
        !(item.characterIds ?? []).includes(characterFilter)
      ) {
        return false;
      }
      if (!matchesSelectedTags(item.tags, selectedTags, tagMatchMode)) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.summary ?? '').toLowerCase().includes(q) ||
        (item.assignee ?? '').toLowerCase().includes(q) ||
        (item.sourceFileMemo ?? '').toLowerCase().includes(q) ||
        (item.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [
    visibleItems,
    folderFilter,
    statusFilter,
    onlyIncomplete,
    purposeFilter,
    characterFilter,
    selectedTags,
    tagMatchMode,
    searchQuery,
  ]);

  const activeTargetFolder =
    folderFilter !== '__all__' && folderFilter !== '__root__' ? folderFilter : undefined;

  const handleDropFiles = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      onImportFiles(files, activeTargetFolder);
    }
  };

  const handleExportMarkdown = () => {
    const md = buildIllustrationProgressMarkdown(illustrations, characters, scenes, activeMode);
    const safeTitle = (projectTitle || 'project').replace(/[\\/:*?"<>|]/g, '_');
    triggerDownload(`${safeTitle}_イラスト進行表.md`, md, 'text/markdown;charset=utf-8');
    setShowExportMenu(false);
  };

  const handleExportCsv = () => {
    const csv = buildIllustrationProgressCsv(illustrations, characters, scenes, activeMode);
    const safeTitle = (projectTitle || 'project').replace(/[\\/:*?"<>|]/g, '_');
    triggerDownload(`${safeTitle}_イラスト進行表.csv`, csv, 'text/csv;charset=utf-8');
    setShowExportMenu(false);
  };

  const filteredExportableImages = useMemo(
    () =>
      collectExportableImages({
        ideas: [],
        illustrations: filteredItems,
        activeMode,
        visibilityScope: 'mode_default',
        includeIdeas: false,
        includeIllustrations: true,
      }),
    [filteredItems, activeMode]
  );

  const handleExportContactSheet = async () => {
    if (filteredExportableImages.length === 0 || isExportingSheet) return;
    setShowExportMenu(false);
    setIsExportingSheet(true);
    try {
      await downloadImageContactSheetPng({
        title: `${projectTitle || 'プロジェクト'}_イラスト一覧`,
        entries: filteredExportableImages,
        activeMode,
      });
    } finally {
      setIsExportingSheet(false);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          if (!isDraggingFiles) setIsDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsDraggingFiles(false);
        }
      }}
      onDrop={handleDropFiles}
      className="relative flex h-full flex-col bg-slate-50/50"
    >
      {/* Drag-Drop Full-Board Overlay */}
      {isDraggingFiles && (
        <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-violet-400 bg-violet-50/90 text-violet-900">
          <Upload className="h-8 w-8 text-violet-600" />
          <p className="mt-2 text-sm font-semibold">
            ここに画像ファイル（.png / .jpg / .webp）をドロップして一括登録
          </p>
          <p className="mt-1 text-xs text-violet-700">
            {activeTargetFolder
              ? `フォルダ「${activeTargetFolder}」に追加されます`
              : 'illustrations/ 直下に追加されます'}
          </p>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,.json"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) {
            onImportFiles(files, activeTargetFolder);
          }
          e.target.value = '';
        }}
      />

      {/* Header & Progress Summary */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3.5 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-violet-200 bg-violet-50 text-violet-600">
              <ImageIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">イラスト管理・進行ボード</h2>
              <p className="text-[11px] text-slate-500">
                表紙・立ち絵・スチル・挿絵の制作進行と差分を一元管理
                {hiddenCount > 0 && (
                  <span className="ml-2 text-slate-400">
                    （現在のモードでは {hiddenCount} 件を非表示中）
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
              <span>画像から一括追加</span>
            </button>

            <div ref={exportMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setShowExportMenu((v) => !v)}
                disabled={visibleItems.length === 0 || isExportingSheet}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                <span>{isExportingSheet ? 'シート生成中...' : '書き出し'}</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>
              {showExportMenu && (
                <div className="absolute right-0 z-30 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                  {onOpenImageExport && (
                    <>
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">
                        画像アセット書き出し
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowExportMenu(false);
                          onOpenImageExport({
                            scope: 'illustration-board',
                            folderFilter,
                            statusFilter,
                            purposeFilter,
                            characterFilter,
                          });
                        }}
                        className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-violet-50/70"
                      >
                        <span className="inline-flex items-center gap-2 font-medium">
                          <ImageIcon className="h-3.5 w-3.5 text-violet-600" />
                          <span>画像を一括書き出し...</span>
                        </span>
                        <span className="font-code text-[10px] text-slate-400">
                          {filteredExportableImages.length}枚
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={filteredExportableImages.length === 0}
                        onClick={() => void handleExportContactSheet()}
                        className="flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Grid className="h-3.5 w-3.5 text-slate-500" />
                          <span>一覧シート（PNG）を書き出し</span>
                        </span>
                        <span className="font-code text-[10px] text-slate-400">.png</span>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                    </>
                  )}
                  <div className="px-2.5 py-1 text-[10px] font-semibold text-slate-400">
                    制作進行表
                  </div>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-slate-500" />
                    <span>進行表 Markdown (.md)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                    <span>進行表スプレッドシート CSV</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onAddIllustration(activeTargetFolder)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-white transition-colors ${
                isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-violet-700 hover:bg-violet-800'
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>イラストを追加</span>
            </button>
          </div>
        </div>

        {/* Progress Bar & Status Breakdown */}
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-slate-800 tabular-nums">
                完成 {progressStats.done} / {progressStats.total} 件
              </span>
              <span className="font-code text-[11px] text-slate-500 tabular-nums">
                全体進捗 {progressStats.avgProgress}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  statusFilter === 'all'
                    ? 'border-slate-800 bg-slate-800 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                全件 ({progressStats.total})
              </button>
              {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => {
                const meta = ILLUSTRATION_ASSET_STATUS_META[st];
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(active ? 'all' : st)}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    <span>{meta.label}</span>
                    <span className="font-code text-[10px] opacity-80 tabular-nums">
                      {progressStats.counts[st]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full transition-all duration-300 ${
                isAdult ? 'bg-rose-600' : 'bg-violet-600'
              }`}
              style={{ width: `${progressStats.avgProgress}%` }}
            />
          </div>
        </div>

        {/* Filter & View Controls */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="タイトル・担当・原本・タグで検索..."
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1 pr-2.5 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-violet-400 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            aria-label="フォルダ絞り込み"
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none"
          >
            <option value="__all__">すべてのフォルダ</option>
            <option value="__root__">illustrations/（直下）</option>
            {illustrationFolders.map((folder) => (
              <option key={folder} value={folder}>
                {folder}/
              </option>
            ))}
          </select>

          <select
            value={purposeFilter}
            onChange={(e) => setPurposeFilter(e.target.value as 'all' | IllustrationPurpose)}
            aria-label="用途絞り込み"
            className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none"
          >
            <option value="all">すべての用途</option>
            {PURPOSE_KEYS.map((key) => (
              <option key={key} value={key}>
                {ILLUSTRATION_PURPOSE_META[key].label}
              </option>
            ))}
          </select>

          {characters.length > 0 && (
            <select
              value={characterFilter}
              onChange={(e) => setCharacterFilter(e.target.value)}
              aria-label="キャラクター絞り込み"
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none"
            >
              <option value="__all__">すべてのキャラ</option>
              {characters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.common.name}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600"
            />
            <span>未完成のみ</span>
          </label>

          <div className="ml-auto inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>グリッド</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <List className="h-3 w-3" />
              <span>進行表</span>
            </button>
          </div>
        </div>

        {/* Compact Tag Cloud Bar (Placement Option C) */}
        {(illustTagItems.length > 0 || selectedTags.length > 0) && (
          <div className="mt-2.5 border-t border-slate-100 pt-2">
            <TagCloud
              items={illustTagItems}
              selectedTags={selectedTags}
              matchMode={tagMatchMode}
              onToggleTag={(tag) => setSelectedTags((prev) => toggleTagInSelection(prev, tag))}
              onChangeMatchMode={setTagMatchMode}
              onClear={() => setSelectedTags([])}
              activeMode={activeMode}
              title="主要タグ"
              compact
              maxVisible={10}
              collapsible={false}
              totalMatchedCount={filteredItems.length}
            />
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        {filteredItems.length === 0 ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <ImageIcon className="h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              {visibleItems.length === 0
                ? 'イラストがまだ登録されていません'
                : '条件に一致するイラストがありません'}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {visibleItems.length === 0
                ? '「イラストを追加」から新規作成するか、PCから画像ファイルをここにドラッグ＆ドロップして一括登録できます。ideas/ のイラスト案から昇格することも可能です。'
                : '検索キーワードやフィルタ条件を変更してお試しください。'}
            </p>
            {visibleItems.length === 0 && (
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => onAddIllustration(activeTargetFolder)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>最初のイラストを追加</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-violet-600" />
                  <span>画像から一括追加</span>
                </button>
              </div>
            )}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filteredItems.map((item) => {
              const mainImg = getIllustrationMainImage(item, activeMode);
              const visibleImgs = getVisibleIllustrationImages(item, activeMode);
              const statusMeta = ILLUSTRATION_ASSET_STATUS_META[item.status];
              const purposeMeta = ILLUSTRATION_PURPOSE_META[item.purpose];
              const linkedCharNames = (item.characterIds ?? [])
                .map((id) => charNameMap.get(id))
                .filter(Boolean);

              return (
                <div
                  key={item.id}
                  className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white transition-shadow hover:border-violet-300 hover:shadow-sm"
                >
                  {/* Thumbnail clickable area */}
                  <button
                    type="button"
                    onClick={() => onSelectIllustration(item.id)}
                    className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100 text-left"
                  >
                    {mainImg ? (
                      <img
                        src={mainImg.dataUrl}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center text-slate-300">
                        <ImageIcon className="h-8 w-8" />
                        <span className="mt-1 text-[10px] text-slate-400">画像未登録</span>
                      </div>
                    )}

                    <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                        {purposeMeta.label}
                      </span>
                      {item.visibility !== 'common' && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            item.visibility === 'adult_only'
                              ? 'bg-rose-700/90 text-white'
                              : 'bg-sky-700/90 text-white'
                          }`}
                        >
                          {getVisibilityLabel(item.visibility)}
                        </span>
                      )}
                    </div>

                    {visibleImgs.length > 0 && (
                      <span className="absolute right-2 bottom-2 rounded bg-slate-900/70 px-1.5 py-0.5 font-code text-[10px] text-white tabular-nums">
                        {visibleImgs.length}枚
                      </span>
                    )}
                  </button>

                  {/* Card Body */}
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="min-w-0">
                      {item.folder && (
                        <div className="truncate font-code text-[10px] text-slate-400">
                          {item.folder}/
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectIllustration(item.id)}
                        className="mt-0.5 block w-full truncate text-left text-sm font-semibold text-slate-900 hover:text-violet-700"
                      >
                        {item.title}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                      {item.aspectRatio && (
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-code">
                          {ILLUSTRATION_ASPECT_META[item.aspectRatio].label}
                        </span>
                      )}
                      {item.dueDate && (
                        <span className="font-code text-slate-500">納期: {item.dueDate}</span>
                      )}
                      {item.assignee && <span className="truncate">担当: {item.assignee}</span>}
                    </div>

                    {linkedCharNames.length > 0 && (
                      <div className="truncate text-[11px] text-slate-500">
                        キャラ: {linkedCharNames.join('・')}
                      </div>
                    )}

                    {(item.tags ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {(item.tags ?? []).slice(0, 4).map((tag) => {
                          const isSelectedTag = selectedTags.includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() =>
                                setSelectedTags((prev) => toggleTagInSelection(prev, tag))
                              }
                              title={`タグ「#${tag}」で絞り込みを切替`}
                              className={`rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                                isSelectedTag
                                  ? isAdult
                                    ? 'border-rose-600 bg-rose-600 text-white font-medium'
                                    : 'border-slate-800 bg-slate-800 text-white font-medium'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                              }`}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                        {(item.tags ?? []).length > 4 && (
                          <span className="self-center font-code text-[10px] text-slate-400 tabular-nums">
                            +{(item.tags ?? []).length - 4}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Quick Status Dropdown */}
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex items-center gap-1.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${statusMeta.dotClass}`} />
                        <select
                          value={item.status}
                          onChange={(e) =>
                            onQuickStatusChange(
                              item.id,
                              e.target.value as IllustrationAssetStatus
                            )
                          }
                          aria-label={`${item.title}のステータス`}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 focus:border-violet-400 focus:outline-none"
                        >
                          {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => (
                            <option key={st} value={st}>
                              {ILLUSTRATION_ASSET_STATUS_META[st].label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectIllustration(item.id)}
                        className="text-[11px] font-medium text-violet-700 hover:underline"
                      >
                        詳細を開く
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Table / Progress Sheet View */
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="px-3 py-2">イラスト</th>
                  <th className="px-3 py-2">フォルダ</th>
                  <th className="px-3 py-2">用途</th>
                  <th className="px-3 py-2">ステータス</th>
                  <th className="px-3 py-2">公開区分</th>
                  <th className="px-3 py-2">担当 / 納期</th>
                  <th className="px-3 py-2">原本ファイル</th>
                  <th className="px-3 py-2 text-right">画像</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const mainImg = getIllustrationMainImage(item, activeMode);
                  const visibleImgs = getVisibleIllustrationImages(item, activeMode);
                  const statusMeta = ILLUSTRATION_ASSET_STATUS_META[item.status];
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectIllustration(item.id)}
                          className="flex items-center gap-2.5 text-left"
                        >
                          <div className="h-9 w-12 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-100">
                            {mainImg ? (
                              <img
                                src={mainImg.dataUrl}
                                alt={item.title}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-300">
                                <ImageIcon className="h-3.5 w-3.5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <span className="block font-semibold text-slate-900 hover:text-violet-700">
                              {item.title}
                            </span>
                            {(item.tags ?? []).length > 0 && (
                              <div className="mt-0.5 flex flex-wrap gap-1">
                                {(item.tags ?? []).slice(0, 3).map((tag) => {
                                  const isSelectedTag = selectedTags.includes(tag);
                                  return (
                                    <span
                                      key={tag}
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedTags((prev) =>
                                          toggleTagInSelection(prev, tag)
                                        );
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          setSelectedTags((prev) =>
                                            toggleTagInSelection(prev, tag)
                                          );
                                        }
                                      }}
                                      title={`タグ「#${tag}」で絞り込みを切替`}
                                      className={`rounded border px-1 py-0.2 text-[10px] transition-colors ${
                                        isSelectedTag
                                          ? isAdult
                                            ? 'border-rose-600 bg-rose-600 text-white font-medium'
                                            : 'border-slate-800 bg-slate-800 text-white font-medium'
                                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-slate-300 hover:text-slate-900'
                                      }`}
                                    >
                                      #{tag}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-2 font-code text-[11px] text-slate-500">
                        {item.folder ? `${item.folder}/` : '直下'}
                      </td>
                      <td className="px-3 py-2 text-slate-700">
                        {ILLUSTRATION_PURPOSE_META[item.purpose].label}
                      </td>
                      <td className="px-3 py-2">
                        <div className="inline-flex items-center gap-1.5">
                          <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                          <select
                            value={item.status}
                            onChange={(e) =>
                              onQuickStatusChange(
                                item.id,
                                e.target.value as IllustrationAssetStatus
                              )
                            }
                            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {ILLUSTRATION_ASSET_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            item.visibility === 'adult_only'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : item.visibility === 'general_alt'
                                ? 'border-sky-200 bg-sky-50 text-sky-700'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                          }`}
                        >
                          {getVisibilityLabel(item.visibility)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-600">
                        <div>{item.assignee || '—'}</div>
                        {item.dueDate && (
                          <div className="font-code text-[10px] text-slate-400">
                            {item.dueDate}
                          </div>
                        )}
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-2 font-code text-[11px] text-slate-500">
                        {item.sourceFileMemo || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-code text-[11px] text-slate-600 tabular-nums">
                        {visibleImgs.length}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
