import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckSquare,
  Download,
  FileImage,
  FolderOutput,
  Grid,
  Image as ImageIcon,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAssetData,
  IllustrationAssetStatus,
  IllustrationPurpose,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import { ILLUSTRATION_PURPOSE_META } from '../utils/ideaUtils';
import {
  ILLUSTRATION_ASSET_STATUS_META,
  ILLUSTRATION_ASSET_STATUS_ORDER,
} from '../utils/illustrationUtils';
import { canUseFileSystemAccess } from '../utils/storageManager';
import {
  buildExportEntryRelativePath,
  collectExportableImages,
  downloadImageContactSheetPng,
  exportImageAssetsAsZip,
  exportImageAssetsToLocalDirectory,
  getTargetExtension,
  type ImageExportFormat,
  type ImageExportLayout,
  type ImageExportResult,
  type ImageExportVisibilityScope,
} from '../utils/imageExportEngine';

export interface ImageExportModalPreset {
  scope: 'all' | 'idea' | 'illustration' | 'illustration-board';
  ideaId?: string;
  illustrationId?: string;
  folderFilter?: string;
  statusFilter?: 'all' | IllustrationAssetStatus;
  purposeFilter?: 'all' | IllustrationPurpose;
  characterFilter?: string;
}

interface ImageAssetExportModalProps {
  isOpen: boolean;
  preset?: ImageExportModalPreset;
  projectTitle: string;
  ideas: IdeaNoteData[];
  illustrations: IllustrationAssetData[];
  ideaFolders: string[];
  illustrationFolders: string[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  scenes: SceneData[];
  activeMode: ActiveMode;
  onClose: () => void;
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

export const ImageAssetExportModal: React.FC<ImageAssetExportModalProps> = ({
  isOpen,
  preset,
  projectTitle,
  ideas,
  illustrations,
  ideaFolders,
  illustrationFolders,
  characters,
  worldSettings,
  scenes,
  activeMode,
  onClose,
}) => {
  const isAdult = activeMode === 'adult';
  const supportsDirectoryExport = useMemo(() => canUseFileSystemAccess(), []);

  // Section & Filter states (Option 5)
  const [includeIdeas, setIncludeIdeas] = useState(true);
  const [includeIllustrations, setIncludeIllustrations] = useState(true);
  const [scopedIdeaId, setScopedIdeaId] = useState<string | undefined>(undefined);
  const [scopedIllustrationId, setScopedIllustrationId] = useState<string | undefined>(undefined);
  const [folderFilter, setFolderFilter] = useState<string>('__all__');
  const [statusFilter, setStatusFilter] = useState<'all' | IllustrationAssetStatus>('all');
  const [purposeFilter, setPurposeFilter] = useState<'all' | IllustrationPurpose>('all');
  const [characterFilter, setCharacterFilter] = useState<string>('__all__');
  const [mainOnly, setMainOnly] = useState(false);

  // Format, Layout, Options 1-4
  const [visibilityScope, setVisibilityScope] =
    useState<ImageExportVisibilityScope>('mode_default');
  const [appendR18Suffix, setAppendR18Suffix] = useState(true);
  const [format, setFormat] = useState<ImageExportFormat>('png');
  const [layout, setLayout] = useState<ImageExportLayout>('hierarchical');
  const [includeDocs, setIncludeDocs] = useState(true);
  const [includeContactSheet, setIncludeContactSheet] = useState(false);

  // Per-image exclusion set (Option 5: unchecked keys)
  const [uncheckedKeys, setUncheckedKeys] = useState<Set<string>>(() => new Set());

  // Export progress & feedback
  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null
  );
  const [resultNotice, setResultNotice] = useState<ImageExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync preset whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setResultNotice(null);
    setProgress(null);
    setUncheckedKeys(new Set());
    setVisibilityScope(isAdult ? 'mode_default' : 'general_only');

    const scope = preset?.scope ?? 'all';
    if (scope === 'idea') {
      setIncludeIdeas(true);
      setIncludeIllustrations(false);
      setScopedIdeaId(preset?.ideaId);
      setScopedIllustrationId(undefined);
      setFolderFilter('__all__');
      setStatusFilter('all');
      setPurposeFilter('all');
      setCharacterFilter('__all__');
      setMainOnly(false);
    } else if (scope === 'illustration') {
      setIncludeIdeas(false);
      setIncludeIllustrations(true);
      setScopedIdeaId(undefined);
      setScopedIllustrationId(preset?.illustrationId);
      setFolderFilter('__all__');
      setStatusFilter('all');
      setPurposeFilter('all');
      setCharacterFilter('__all__');
      setMainOnly(false);
    } else if (scope === 'illustration-board') {
      setIncludeIdeas(false);
      setIncludeIllustrations(true);
      setScopedIdeaId(undefined);
      setScopedIllustrationId(undefined);
      setFolderFilter(preset?.folderFilter ?? '__all__');
      setStatusFilter(preset?.statusFilter ?? 'all');
      setPurposeFilter(preset?.purposeFilter ?? 'all');
      setCharacterFilter(preset?.characterFilter ?? '__all__');
      setMainOnly(false);
    } else {
      setIncludeIdeas(true);
      setIncludeIllustrations(true);
      setScopedIdeaId(undefined);
      setScopedIllustrationId(undefined);
      setFolderFilter('__all__');
      setStatusFilter('all');
      setPurposeFilter('all');
      setCharacterFilter('__all__');
      setMainOnly(false);
    }
  }, [isOpen, preset, isAdult]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isExporting, onClose]);

  const availableFolders = useMemo(() => {
    const set = new Set<string>();
    if (includeIdeas) {
      ideaFolders.forEach((f) => set.add(f));
      ideas.forEach((i) => {
        if (i.folder) set.add(i.folder);
      });
    }
    if (includeIllustrations) {
      illustrationFolders.forEach((f) => set.add(f));
      illustrations.forEach((i) => {
        if (i.folder) set.add(i.folder);
      });
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [includeIdeas, includeIllustrations, ideaFolders, illustrationFolders, ideas, illustrations]);

  const filteredEntries = useMemo(
    () =>
      collectExportableImages({
        ideas,
        illustrations,
        activeMode,
        visibilityScope: isAdult ? visibilityScope : 'general_only',
        includeIdeas,
        includeIllustrations,
        ideaIdFilter: scopedIdeaId,
        illustrationIdFilter: scopedIllustrationId,
        folderFilter,
        statusFilter,
        purposeFilter,
        characterFilter,
        mainOnly,
      }),
    [
      ideas,
      illustrations,
      activeMode,
      isAdult,
      visibilityScope,
      includeIdeas,
      includeIllustrations,
      scopedIdeaId,
      scopedIllustrationId,
      folderFilter,
      statusFilter,
      purposeFilter,
      characterFilter,
      mainOnly,
    ]
  );

  const selectedEntries = useMemo(
    () => filteredEntries.filter((e) => !uncheckedKeys.has(e.key)),
    [filteredEntries, uncheckedKeys]
  );

  const samplePath = useMemo(() => {
    const first = selectedEntries[0] ?? filteredEntries[0];
    if (!first) return '';
    const ext = getTargetExtension(first.image.dataUrl, format);
    return buildExportEntryRelativePath(first, 0, ext, { layout, appendR18Suffix });
  }, [selectedEntries, filteredEntries, format, layout, appendR18Suffix]);

  const scopedTitleLabel = useMemo(() => {
    if (scopedIdeaId) {
      const target = ideas.find((i) => i.id === scopedIdeaId);
      return target ? `アイディア「${target.title || target.id}」` : undefined;
    }
    if (scopedIllustrationId) {
      const target = illustrations.find((i) => i.id === scopedIllustrationId);
      return target ? `イラスト「${target.title || target.id}」` : undefined;
    }
    return undefined;
  }, [scopedIdeaId, scopedIllustrationId, ideas, illustrations]);

  if (!isOpen) return null;

  const toggleEntry = (key: string) => {
    setUncheckedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setUncheckedKeys((prev) => {
      const next = new Set(prev);
      filteredEntries.forEach((e) => next.delete(e.key));
      return next;
    });
  };

  const deselectAllFiltered = () => {
    setUncheckedKeys((prev) => {
      const next = new Set(prev);
      filteredEntries.forEach((e) => next.add(e.key));
      return next;
    });
  };

  const exportTitle = scopedTitleLabel
    ? scopedTitleLabel.replace(/^.+?「|」$/g, '')
    : projectTitle || 'プロジェクト';

  const runBatchExport = async (mode: 'zip' | 'directory') => {
    if (selectedEntries.length === 0 || isExporting) return;
    setErrorMsg(null);
    setResultNotice(null);
    setIsExporting(true);
    try {
      const params = {
        projectTitle: exportTitle,
        entries: selectedEntries,
        options: {
          format,
          layout,
          appendR18Suffix,
          includeDocs,
          includeContactSheet,
        },
        ideas,
        illustrations,
        characters,
        worldSettings,
        scenes,
        activeMode,
        onProgress: (done: number, total: number, label: string) => {
          setProgress({ done, total, label });
        },
      };
      const res =
        mode === 'directory'
          ? await exportImageAssetsToLocalDirectory(params)
          : await exportImageAssetsAsZip(params);
      if (!res.cancelled) {
        setResultNotice(res);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '画像の書き出しに失敗しました。');
    } finally {
      setIsExporting(false);
      setProgress(null);
    }
  };

  const runStandaloneContactSheet = async () => {
    if (selectedEntries.length === 0 || isExporting) return;
    setErrorMsg(null);
    setResultNotice(null);
    setIsExporting(true);
    try {
      await downloadImageContactSheetPng({
        title: exportTitle,
        entries: selectedEntries,
        activeMode,
      });
      setResultNotice({
        exportedImageCount: selectedEntries.length,
        exportedDocCount: 0,
        includedContactSheet: true,
        mode: 'single',
        targetLabel: `${exportTitle}_一覧シート.png`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '一覧シートの生成に失敗しました。');
    } finally {
      setIsExporting(false);
    }
  };

  const isSingleDirectDownload =
    selectedEntries.length === 1 && !includeDocs && !includeContactSheet;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-3 sm:p-5 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="アイディア・イラスト画像の書き出し"
        className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-slate-600 shrink-0" />
              <h2 className="truncate text-sm font-bold text-slate-900">
                画像アセットを書き出し
                {scopedTitleLabel ? ` — ${scopedTitleLabel}` : ''}
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {isAdult ? 'R18モード基準' : '一般用モード基準（R18専用画像は自動除外）'}
              {' · '}
              ideas/・illustrations/ の画像を PNG / JPEG / 元の形式で出力
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {scopedTitleLabel && (
              <button
                type="button"
                onClick={() => {
                  setScopedIdeaId(undefined);
                  setScopedIllustrationId(undefined);
                  setIncludeIdeas(true);
                  setIncludeIllustrations(true);
                }}
                className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap"
              >
                全プロジェクト対象に切替
              </button>
            )}
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              aria-label="閉じる"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* Left Column: Export Options (5 cols) */}
          <div className="space-y-4 overflow-y-auto border-b border-slate-200 bg-slate-50/50 p-4 lg:col-span-5 lg:border-b-0 lg:border-r">
            {/* 1. Target Sections & Filters (Option 5) */}
            {!scopedTitleLabel && (
              <section className="space-y-2.5">
                <div className="text-xs font-bold text-slate-800">1. 対象セクション・絞り込み</div>
                <div className="flex flex-wrap gap-3 text-xs text-slate-700">
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeIdeas}
                      onChange={(e) => setIncludeIdeas(e.target.checked)}
                    />
                    <span>ideas/（アイディア）</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeIllustrations}
                      onChange={(e) => setIncludeIllustrations(e.target.checked)}
                    />
                    <span>illustrations/（イラスト管理）</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[11px] text-slate-600">
                    <span>フォルダ</span>
                    <select
                      value={folderFilter}
                      onChange={(e) => setFolderFilter(e.target.value)}
                      className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      <option value="__all__">すべてのフォルダ</option>
                      <option value="__root__">直下のみ</option>
                      {availableFolders.map((f) => (
                        <option key={f} value={f}>
                          {f}/
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 text-[11px] text-slate-600">
                    <span>登場キャラクター</span>
                    <select
                      value={characterFilter}
                      onChange={(e) => setCharacterFilter(e.target.value)}
                      className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      <option value="__all__">指定なし</option>
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.common.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {includeIllustrations && (
                    <>
                      <label className="space-y-1 text-[11px] text-slate-600">
                        <span>進行ステータス</span>
                        <select
                          value={statusFilter}
                          onChange={(e) =>
                            setStatusFilter(e.target.value as 'all' | IllustrationAssetStatus)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        >
                          <option value="all">すべて</option>
                          {ILLUSTRATION_ASSET_STATUS_ORDER.map((st) => (
                            <option key={st} value={st}>
                              {ILLUSTRATION_ASSET_STATUS_META[st].label}のみ
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="space-y-1 text-[11px] text-slate-600">
                        <span>用途カテゴリ</span>
                        <select
                          value={purposeFilter}
                          onChange={(e) =>
                            setPurposeFilter(e.target.value as 'all' | IllustrationPurpose)
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        >
                          <option value="all">すべて</option>
                          {PURPOSE_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {ILLUSTRATION_PURPOSE_META[key].label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </>
                  )}
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={mainOnly}
                    onChange={(e) => setMainOnly(e.target.checked)}
                  />
                  <span>メイン画像（1枚目）のみを書き出す</span>
                </label>
              </section>
            )}

            {/* 2. Visibility Safety (Option 1) */}
            <section className="space-y-2 border-t border-slate-200/80 pt-3.5 first:border-t-0 first:pt-0">
              <div className="text-xs font-bold text-slate-800">
                {scopedTitleLabel ? '1.' : '2.'} 公開区分・安全フィルタ
              </div>
              {!isAdult ? (
                <div className="flex items-start gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-600">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>
                    一般用モードのため、<strong>R18専用（adult_only）</strong>の項目・画像は自動で除外されます。
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-1 rounded-md border border-rose-200 bg-white p-0.5 text-[11px]">
                    {(
                      [
                        { id: 'mode_default', label: 'すべて' },
                        { id: 'general_only', label: '一般向けのみ' },
                        { id: 'adult_only', label: 'R18専用のみ' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisibilityScope(opt.id)}
                        className={`rounded py-1 font-medium transition-colors whitespace-nowrap ${
                          visibilityScope === opt.id
                            ? 'bg-rose-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={appendR18Suffix}
                      onChange={(e) => setAppendR18Suffix(e.target.checked)}
                    />
                    <span>R18専用画像のファイル名末尾に `_r18` を付与</span>
                  </label>
                </div>
              )}
            </section>

            {/* 3. Image Format (形式案A) */}
            <section className="space-y-2 border-t border-slate-200/80 pt-3.5">
              <div className="text-xs font-bold text-slate-800">
                {scopedTitleLabel ? '2.' : '3.'} 画像フォーマット
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-white p-0.5 text-[11px]">
                {(
                  [
                    { id: 'png', label: 'PNG（汎用）' },
                    { id: 'jpeg', label: 'JPEG（軽量）' },
                    { id: 'original', label: '元のまま' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`rounded py-1 font-medium transition-colors whitespace-nowrap ${
                      format === opt.id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-500">
                {format === 'png'
                  ? '透過を保持したまま汎用PNGへ変換します（クリスタ・入稿・共有向け）。'
                  : format === 'jpeg'
                    ? '白背景で軽量JPEGへ変換します（確認資料・モバイル共有向け）。'
                    : 'アプリ内部の保存形式（主にWebP）のまま無変換で高速出力します。'}
              </p>
            </section>

            {/* 4. Folder Structure & Companion Files (Options 2, 3, 4) */}
            <section className="space-y-2.5 border-t border-slate-200/80 pt-3.5">
              <div className="text-xs font-bold text-slate-800">
                {scopedTitleLabel ? '3.' : '4.'} フォルダ構造・同梱ファイル
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-white p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setLayout('hierarchical')}
                  className={`rounded py-1 font-medium transition-colors whitespace-nowrap ${
                    layout === 'hierarchical'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  フォルダ階層を保持
                </button>
                <button
                  type="button"
                  onClick={() => setLayout('flat')}
                  className={`rounded py-1 font-medium transition-colors whitespace-nowrap ${
                    layout === 'flat'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  1フォルダへフラット出力
                </button>
              </div>

              {samplePath && (
                <div className="rounded border border-slate-200 bg-white px-2.5 py-1.5 font-code text-[10px] text-slate-600 break-all">
                  出力例: {samplePath}
                </div>
              )}

              <div className="space-y-1.5 pt-1 text-xs text-slate-700">
                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={includeDocs}
                    onChange={(e) => setIncludeDocs(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium text-slate-800">
                      制作仕様書・メモ・INDEX.md を同梱
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      キャラ設定反映済みの仕様書と出力ファイル一覧を一緒に書き出します
                    </span>
                  </span>
                </label>

                <label className="flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={includeContactSheet}
                    onChange={(e) => setIncludeContactSheet(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium text-slate-800">
                      一覧シート（contact_sheet.png）も同梱
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      選択画像をラベル付きの1枚サムネイル一覧PNGにまとめて同梱します
                    </span>
                  </span>
                </label>
              </div>
            </section>
          </div>

          {/* Right Column: Preview & Per-Image Selection (7 cols) */}
          <div className="flex min-h-[260px] flex-col overflow-hidden bg-white lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-900 tabular-nums">
                  書き出し対象：{selectedEntries.length} / {filteredEntries.length} 枚
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-[11px] text-slate-500">
                  クリックで個別に選択／除外
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  disabled={filteredEntries.length === 0}
                  onClick={selectAllFiltered}
                  className="rounded border border-slate-200 px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  すべて選択
                </button>
                <button
                  type="button"
                  disabled={selectedEntries.length === 0}
                  onClick={deselectAllFiltered}
                  className="rounded border border-slate-200 px-2 py-0.5 font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  選択解除
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {filteredEntries.length === 0 ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center text-center text-xs text-slate-400">
                  <FileImage className="mb-2 h-8 w-8 text-slate-300" />
                  <p className="font-medium text-slate-600">該当する画像がありません</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    左側の対象セクションや絞り込み条件を変更してみてください。
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {filteredEntries.map((entry) => {
                    const checked = !uncheckedKeys.has(entry.key);
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => toggleEntry(entry.key)}
                        className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-all ${
                          checked
                            ? isAdult
                              ? 'border-rose-400 bg-rose-50/20 ring-1 ring-rose-200'
                              : 'border-slate-700 bg-slate-50/40 ring-1 ring-slate-200'
                            : 'border-slate-200 bg-white opacity-55 hover:opacity-85'
                        }`}
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                          <img
                            src={entry.image.dataUrl}
                            alt={entry.image.label || entry.parentTitle}
                            className="h-full w-full object-contain"
                          />
                          <span
                            className={`absolute left-1.5 top-1.5 rounded bg-white/95 p-0.5 shadow-2xs ${
                              checked
                                ? isAdult
                                  ? 'text-rose-700'
                                  : 'text-slate-900'
                                : 'text-slate-400'
                            }`}
                          >
                            {checked ? (
                              <CheckSquare className="h-3.5 w-3.5" />
                            ) : (
                              <Square className="h-3.5 w-3.5" />
                            )}
                          </span>
                          {entry.image.visibility === 'adult_only' && (
                            <span className="absolute right-1.5 top-1.5 rounded bg-rose-700 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                              R18
                            </span>
                          )}
                        </div>
                        <div className="space-y-0.5 p-2">
                          <div className="truncate text-[11px] font-semibold text-slate-800">
                            {entry.parentTitle}
                          </div>
                          <div className="truncate text-[10px] text-slate-500">
                            {entry.image.label || `画像 ${entry.imageIndex + 1}`}
                            {' · '}
                            {entry.section === 'idea' ? 'ideas/' : 'illustrations/'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Status / Progress / Feedback Strip */}
        {(progress || resultNotice || errorMsg) && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-2 text-xs">
            {progress && (
              <div className="flex items-center justify-between gap-3 text-slate-700">
                <span className="truncate">{progress.label}</span>
                <span className="font-code text-[11px] text-slate-500 tabular-nums shrink-0">
                  {progress.done} / {progress.total}
                </span>
              </div>
            )}
            {resultNotice && (
              <div className="flex items-center gap-2 font-medium text-emerald-800">
                <Check className="h-4 w-4 shrink-0 text-emerald-600" />
                <span className="truncate">
                  {resultNotice.mode === 'directory'
                    ? `フォルダ「${resultNotice.targetLabel}」へ ${resultNotice.exportedImageCount} 枚を書き出しました`
                    : resultNotice.mode === 'zip'
                      ? `ZIP「${resultNotice.targetLabel}」をダウンロードしました（画像 ${resultNotice.exportedImageCount} 枚${
                          resultNotice.exportedDocCount > 0
                            ? `・文書 ${resultNotice.exportedDocCount} 件`
                            : ''
                        }${resultNotice.includedContactSheet ? '・一覧シート付' : ''}）`
                      : `「${resultNotice.targetLabel}」をダウンロードしました`}
                </span>
              </div>
            )}
            {errorMsg && <div className="font-medium text-rose-700">{errorMsg}</div>}
          </div>
        )}

        {/* Footer Actions (方式案② + Option 4) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 py-3">
          <button
            type="button"
            disabled={selectedEntries.length === 0 || isExporting}
            onClick={() => void runStandaloneContactSheet()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Grid className="h-3.5 w-3.5 text-slate-500" />
            <span>一覧シートのみ PNG 保存</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {supportsDirectoryExport ? (
              <>
                <button
                  type="button"
                  disabled={selectedEntries.length === 0 || isExporting}
                  onClick={() => void runBatchExport('zip')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >
                  {isSingleDirectDownload ? (
                    <Download className="h-3.5 w-3.5" />
                  ) : (
                    <Archive className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {isSingleDirectDownload ? '画像ファイルを保存' : 'ZIPでダウンロード'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={selectedEntries.length === 0 || isExporting}
                  onClick={() => void runBatchExport('directory')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap ${
                    isAdult
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  <FolderOutput className="h-3.5 w-3.5" />
                  <span>
                    {isExporting
                      ? '書き出し中...'
                      : `PCフォルダへ直接書き出し (${selectedEntries.length}枚)`}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={selectedEntries.length === 0 || isExporting}
                onClick={() => void runBatchExport('zip')}
                className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-40 whitespace-nowrap ${
                  isAdult
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-slate-900 hover:bg-slate-800'
                }`}
              >
                {isSingleDirectDownload ? (
                  <Download className="h-3.5 w-3.5" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                <span>
                  {isExporting
                    ? '書き出し中...'
                    : isSingleDirectDownload
                      ? '画像ファイルを保存'
                      : `ZIPで一括ダウンロード (${selectedEntries.length}枚)`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
