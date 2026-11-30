import React, { useState, useRef, useEffect } from 'react';
import {
  Archive,
  ChevronDown,
  Database,
  Download,
  FolderKanban,
  History,
  Image as ImageIcon,
  PanelLeft,
  PanelRight,
  ShieldAlert,
  Tag,
} from 'lucide-react';
import type { ActiveMode, SaveStatus } from '../types/scenario';
import { MAX_HISTORY_SNAPSHOTS } from '../utils/storageManager';
import { PWAInstallButton } from './PWAInstallButton';
import { SaveStatusIndicator } from './SaveStatusIndicator';

interface HeaderBarProps {
  projectTitle: string;
  projectCount: number;
  onChangeProjectTitle: (title: string) => void;
  activeMode: ActiveMode;
  onToggleMode: (mode: ActiveMode) => void;
  saveStatus: SaveStatus;
  onSaveNow: () => void;
  onOpenLocalProjects: (tab?: 'projects' | 'storage') => void;
  onExportCurrentScene: () => void;
  onExportAllScenes: () => void;
  hasActiveScene: boolean;
  hasMangaScenes: boolean;
  isActiveMangaScene: boolean;
  onOpenMangaExport: (tab: 'csp' | 'script', scope: 'current' | 'all') => void;
  exportableImageCount?: number;
  onOpenImageExport?: () => void;
  historyCount: number;
  onOpenHistory: () => void;
  onOpenBackupTransfer: (tab: 'export' | 'import') => void;
  tagCount?: number;
  onOpenTagManager?: () => void;
  leftPaneOpen: boolean;
  rightPaneOpen: boolean;
  onToggleLeftPane: () => void;
  onToggleRightPane: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  projectTitle,
  projectCount,
  onChangeProjectTitle,
  activeMode,
  onToggleMode,
  saveStatus,
  onSaveNow,
  onOpenLocalProjects,
  onExportCurrentScene,
  onExportAllScenes,
  hasActiveScene,
  hasMangaScenes,
  isActiveMangaScene,
  onOpenMangaExport,
  exportableImageCount = 0,
  onOpenImageExport,
  historyCount,
  onOpenHistory,
  onOpenBackupTransfer,
  tagCount = 0,
  onOpenTagManager,
  leftPaneOpen,
  rightPaneOpen,
  onToggleLeftPane,
  onToggleRightPane,
}) => {
  const [exportOpen, setExportOpen] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(projectTitle);
  const [isCompactHeader, setIsCompactHeader] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTitleDraft(projectTitle);
  }, [projectTitle]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsCompactHeader(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const isAdult = activeMode === 'adult';
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
  const shortcutLabel = isMac ? '⌘⇧M' : 'Ctrl+Shift+M';

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== projectTitle) {
      onChangeProjectTitle(trimmed);
    } else {
      setTitleDraft(projectTitle);
    }
    setEditingTitle(false);
  };

  const renderLeftPaneToggle = () => (
    <button
      type="button"
      onClick={onToggleLeftPane}
      aria-pressed={leftPaneOpen}
      aria-label="左パネル（プロジェクト構成）を開閉"
      title={leftPaneOpen ? '左パネルを閉じる' : '左パネル（プロジェクト構成）を開く'}
      className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md border transition-colors shrink-0 ${
        leftPaneOpen
          ? isAdult
            ? 'border-rose-300 bg-rose-100/80 text-rose-800'
            : 'border-slate-300 bg-slate-100 text-slate-900'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      <PanelLeft className="h-4 w-4" />
    </button>
  );

  const renderRightPaneToggle = () => (
    <button
      type="button"
      onClick={onToggleRightPane}
      aria-pressed={rightPaneOpen}
      aria-label="右パネル（設定参照・校正・使い方）を開閉"
      title={rightPaneOpen ? '右パネルを閉じる' : '右パネル（設定参照・校正・使い方）を開く'}
      className={`flex min-h-[38px] min-w-[38px] items-center justify-center rounded-md border transition-colors shrink-0 ${
        rightPaneOpen
          ? isAdult
            ? 'border-rose-300 bg-rose-100/80 text-rose-800'
            : 'border-slate-300 bg-slate-100 text-slate-900'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
      }`}
    >
      <PanelRight className="h-4 w-4" />
    </button>
  );

  const renderModeSwitch = (mobileCompact = false) => (
    <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
      <div
        role="group"
        aria-label="執筆モード一括切替"
        className={`flex items-center rounded-md border p-0.5 ${
          isAdult
            ? 'border-rose-200 bg-rose-100/70'
            : 'border-slate-200 bg-slate-100'
        }`}
      >
        <button
          type="button"
          onClick={() => onToggleMode('general')}
          className={`rounded font-medium transition-colors whitespace-nowrap shrink-0 ${
            mobileCompact
              ? 'min-h-[32px] px-2 text-[11px]'
              : 'min-h-[32px] px-2.5 xl:px-3 text-xs'
          } ${
            !isAdult
              ? 'bg-slate-800 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <span className={mobileCompact ? 'hidden' : 'hidden xl:inline'}>一般用 (Normal)</span>
          <span className={mobileCompact ? 'inline' : 'xl:hidden'}>一般</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleMode('adult')}
          className={`rounded font-medium transition-colors whitespace-nowrap shrink-0 ${
            mobileCompact
              ? 'min-h-[32px] px-2 text-[11px]'
              : 'min-h-[32px] px-2.5 xl:px-3 text-xs'
          } ${
            isAdult
              ? 'bg-rose-700 text-white shadow-xs'
              : 'text-slate-600 hover:text-rose-700'
          }`}
        >
          <span className={mobileCompact ? 'hidden' : 'hidden xl:inline'}>R18 (Adult)</span>
          <span className={mobileCompact ? 'inline' : 'xl:hidden'}>R18</span>
        </button>
      </div>

      {!mobileCompact && isAdult && (
        <span className="flex items-center gap-1 rounded border border-rose-300 bg-rose-700 px-1.5 xl:px-2 py-0.5 text-[10px] xl:text-[11px] font-semibold tracking-wider text-white whitespace-nowrap shrink-0">
          <ShieldAlert className="h-3 w-3" />
          <span className="hidden xl:inline">R18 EDIT</span>
          <span className="xl:hidden">R18</span>
        </span>
      )}

      {!mobileCompact && (
        <span
          className="hidden 2xl:inline font-code text-[11px] text-slate-400 whitespace-nowrap shrink-0"
          title="モード一括切替ショートカット"
        >
          {shortcutLabel}
        </span>
      )}
    </div>
  );

  const renderExportMenu = (iconOnly = false) => (
    <div className="relative" ref={exportRef}>
      <button
        type="button"
        onClick={() => setExportOpen((v) => !v)}
        aria-label="書き出しメニュー"
        className={`flex items-center justify-center gap-1 xl:gap-1.5 rounded-md font-medium text-white transition-colors whitespace-nowrap shrink-0 ${
          iconOnly
            ? 'min-h-[36px] min-w-[36px] px-2 text-xs'
            : 'min-h-[38px] px-2.5 xl:px-3 text-xs'
        } ${
          isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-slate-800 hover:bg-slate-900'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        {!iconOnly && (
          <>
            <span className="hidden xl:inline">書き出し ({isAdult ? '_r18' : '_normal'})</span>
            <span className="xl:hidden">書き出し</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-80" />
          </>
        )}
      </button>

      {exportOpen && (
        <div className="absolute right-0 mt-1.5 w-68 max-w-[calc(100vw-1rem)] rounded-lg border border-slate-200 bg-white py-1 shadow-xl z-50">
          <div className="px-3 py-1.5 text-[11px] text-slate-500 border-b border-slate-100">
            現在のモード（{isAdult ? 'R18 / _r18' : '一般用 / _normal'}）で出力
          </div>
          <button
            type="button"
            disabled={!hasActiveScene}
            onClick={() => {
              onExportCurrentScene();
              setExportOpen(false);
            }}
            className="flex min-h-[42px] w-full items-center justify-between px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <span>現在のシーンを書き出し</span>
            <span className="font-code text-[11px] text-slate-400">
              {isAdult ? '_r18.txt' : '_normal.txt'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onExportAllScenes();
              setExportOpen(false);
            }}
            className="flex min-h-[42px] w-full items-center justify-between px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
          >
            <span>全シーン一括書き出し</span>
            <span className="font-code text-[11px] text-slate-400">
              {isAdult ? '_r18.txt' : '_normal.txt'}
            </span>
          </button>

          {hasMangaScenes && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <div className="px-3 py-1 text-[10px] font-medium text-slate-400">
                マンガ脚本・写植書き出し
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenMangaExport('csp', isActiveMangaScene ? 'current' : 'all');
                  setExportOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-between px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                <span>クリスタ写植用テキスト</span>
                <span className="font-code text-[11px] text-slate-400">
                  {isAdult ? '_csp_r18.txt' : '_csp_normal.txt'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenMangaExport('script', isActiveMangaScene ? 'current' : 'all');
                  setExportOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-between px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                <span>作画・ネーム共有用脚本</span>
                <span className="font-code text-[11px] text-slate-400">.txt / .md</span>
              </button>
            </>
          )}

          {onOpenImageExport && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                onClick={() => {
                  onOpenImageExport();
                  setExportOpen(false);
                }}
                className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-1.5">
                  <ImageIcon className="h-3.5 w-3.5 text-violet-600" />
                  <span>画像アセット一括書き出し...</span>
                </span>
                <span className="shrink-0 font-code text-[11px] text-slate-400">
                  {exportableImageCount}枚
                </span>
              </button>
            </>
          )}

          {onOpenTagManager && (
            <button
              type="button"
              onClick={() => {
                onOpenTagManager();
                setExportOpen(false);
              }}
              className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
            >
              <span className="inline-flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-slate-500" />
                <span>タグ一括管理...</span>
              </span>
              <span className="shrink-0 font-code text-[11px] text-slate-400">{tagCount}</span>
            </button>
          )}

          <div className="my-1 border-t border-slate-100" />
          <div className="px-3 py-1 text-[10px] font-medium text-slate-400">
            PC版 ⇄ モバイル ローカルデータ移行
          </div>
          <button
            type="button"
            onClick={() => {
              onOpenBackupTransfer('export');
              setExportOpen(false);
            }}
            className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-1.5">
              <Archive className="h-3.5 w-3.5 text-slate-600" />
              <span>バックアップ書き出し...</span>
            </span>
            <span className="shrink-0 font-code text-[11px] text-slate-400">.zip / .json</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenBackupTransfer('import');
              setExportOpen(false);
            }}
            className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
          >
            <span className="inline-flex items-center gap-1.5">
              <Archive className="h-3.5 w-3.5 text-slate-500" />
              <span>バックアップ読み込み...</span>
            </span>
            <span className="shrink-0 font-code text-[11px] text-slate-400">復元・追加</span>
          </button>
        </div>
      )}
    </div>
  );

  // Mobile Portrait 1-Row Compact Header (< 768px): keeps vertical chrome slim; navigation lives in MobileBottomNav
  if (isCompactHeader) {
    return (
      <header
        className={`shrink-0 border-b pt-safe transition-colors duration-150 ${
          isAdult
            ? 'border-rose-200 bg-rose-50/85 text-slate-900'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        <div className="flex h-12 items-center justify-between gap-1.5 px-2.5">
          <button
            type="button"
            onClick={() => onOpenLocalProjects('projects')}
            className="flex min-h-[40px] min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 text-left active:bg-slate-100"
            title="ローカルプロジェクト一覧を開く"
          >
            <FolderKanban
              className={`h-4 w-4 shrink-0 ${isAdult ? 'text-rose-700' : 'text-teal-700'}`}
            />
            <span className="truncate text-sm font-semibold text-slate-900">
              {projectTitle}
            </span>
            {projectCount > 1 && (
              <span className="font-code text-[10px] text-slate-400 shrink-0">
                ({projectCount})
              </span>
            )}
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {renderModeSwitch(true)}
            <SaveStatusIndicator
              saveStatus={saveStatus}
              activeMode={activeMode}
              onSaveNow={onSaveNow}
              compact
            />
            {renderExportMenu(true)}
          </div>
        </div>
      </header>
    );
  }

  // Tablet & Desktop 1-Row Header (>= 768px)
  return (
    <header
      className={`flex min-h-[52px] shrink-0 items-center justify-between gap-2 lg:gap-3 border-b px-3 lg:px-4 pt-safe transition-colors duration-150 ${
        isAdult
          ? 'border-rose-200 bg-rose-50/60 text-slate-900'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      {/* Left Zone: Panel Toggle, Brand, Project Title & Local Project Switcher */}
      <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-2.5">
        {renderLeftPaneToggle()}

        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`hidden md:inline text-xs font-semibold tracking-tight whitespace-nowrap shrink-0 ${
              isAdult ? 'text-rose-700' : 'text-teal-800'
            }`}
          >
            FolioCraft M
          </span>
          <span className="hidden md:inline text-slate-300 select-none" aria-hidden="true">
            /
          </span>
          {editingTitle ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(projectTitle);
                  setEditingTitle(false);
                }
              }}
              autoFocus
              className="w-36 sm:w-44 xl:w-56 rounded border border-slate-300 bg-white px-2 py-1 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingTitle(true)}
              title="タップしてプロジェクト名を編集"
              className="truncate max-w-[140px] lg:max-w-[200px] xl:max-w-[250px] text-sm font-semibold text-slate-900 hover:underline text-left"
            >
              {projectTitle}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenLocalProjects('projects')}
          title="端末内のローカルプロジェクト一覧・容量管理を開く"
          className="flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Database className="h-3.5 w-3.5 text-teal-700" />
          <span className="hidden lg:inline">プロジェクト</span>
          <span className="font-code text-[11px] text-slate-500 tabular-nums">{projectCount}</span>
        </button>
      </div>

      {/* Center Zone: General <-> R18 Master Mode Switch */}
      {renderModeSwitch(false)}

      {/* Right Zone: Save Status, Local Transfer, History, PWA Install, Export & Right Panel Toggle */}
      <div className="flex flex-1 items-center justify-end gap-1.5 lg:gap-2 shrink-0">
        <SaveStatusIndicator
          saveStatus={saveStatus}
          activeMode={activeMode}
          onSaveNow={onSaveNow}
        />

        <button
          type="button"
          onClick={() => onOpenBackupTransfer('export')}
          title="PC版 ⇄ モバイル ローカル移行・バックアップ（.zip / .json）"
          className="flex min-h-[36px] items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Archive className="h-3.5 w-3.5 text-slate-600" />
          <span className="hidden lg:inline">移行</span>
        </button>

        <button
          type="button"
          onClick={onOpenHistory}
          title={`スナップショット履歴（1時間ごと自動保存・最大${MAX_HISTORY_SNAPSHOTS}件）`}
          className="flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <History className="h-3.5 w-3.5 text-slate-500" />
          <span className="hidden xl:inline">履歴</span>
          <span className="font-code text-[10px] text-slate-400 tabular-nums">
            {historyCount}/{MAX_HISTORY_SNAPSHOTS}
          </span>
        </button>

        <PWAInstallButton
          isAdult={isAdult}
          onOpenBackupExport={() => onOpenBackupTransfer('export')}
        />
        {renderExportMenu(false)}
        {renderRightPaneToggle()}
      </div>
    </header>
  );
};
