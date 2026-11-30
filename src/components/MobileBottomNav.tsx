import React from 'react';
import {
  Archive,
  BookOpen,
  FolderKanban,
  ListTree,
  PenLine,
} from 'lucide-react';
import type { ActiveMode } from '../types/scenario';

export type MobileActiveTab = 'tree' | 'editor' | 'inspector';

interface MobileBottomNavProps {
  activeTab: MobileActiveTab;
  activeMode: ActiveMode;
  hidden?: boolean;
  hasStorageWarning?: boolean;
  onSelectTab: (tab: MobileActiveTab) => void;
  onOpenBackup: () => void;
  onOpenProjects: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  activeMode,
  hidden = false,
  hasStorageWarning = false,
  onSelectTab,
  onOpenBackup,
  onOpenProjects,
}) => {
  if (hidden) return null;

  const isAdult = activeMode === 'adult';
  const activeColor = isAdult ? 'text-rose-700' : 'text-slate-900';
  const activeIndicator = isAdult ? 'bg-rose-600' : 'bg-slate-900';

  return (
    <nav
      aria-label="モバイルナビゲーション"
      className={`md:hidden fixed inset-x-0 bottom-0 z-30 border-t pb-safe backdrop-blur-md transition-colors ${
        isAdult
          ? 'border-rose-200/90 bg-rose-50/95'
          : 'border-slate-200 bg-white/95'
      }`}
    >
      <div className="grid grid-cols-5 h-14">
        <button
          type="button"
          onClick={() => onSelectTab('tree')}
          aria-current={activeTab === 'tree' ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeTab === 'tree' ? `${activeColor} font-semibold` : 'text-slate-500'
          }`}
        >
          {activeTab === 'tree' && (
            <span className={`absolute top-0 h-0.5 w-8 rounded-b ${activeIndicator}`} />
          )}
          <ListTree className="h-5 w-5" />
          <span>構成</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('editor')}
          aria-current={activeTab === 'editor' ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeTab === 'editor' ? `${activeColor} font-semibold` : 'text-slate-500'
          }`}
        >
          {activeTab === 'editor' && (
            <span className={`absolute top-0 h-0.5 w-8 rounded-b ${activeIndicator}`} />
          )}
          <PenLine className="h-5 w-5" />
          <span>執筆</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('inspector')}
          aria-current={activeTab === 'inspector' ? 'page' : undefined}
          className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeTab === 'inspector' ? `${activeColor} font-semibold` : 'text-slate-500'
          }`}
        >
          {activeTab === 'inspector' && (
            <span className={`absolute top-0 h-0.5 w-8 rounded-b ${activeIndicator}`} />
          )}
          <BookOpen className="h-5 w-5" />
          <span>参照</span>
        </button>

        <button
          type="button"
          onClick={onOpenBackup}
          className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-600 active:bg-slate-100/80 transition-colors"
        >
          <Archive className="h-5 w-5" />
          <span>移行</span>
        </button>

        <button
          type="button"
          onClick={onOpenProjects}
          className="relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-600 active:bg-slate-100/80 transition-colors"
        >
          <div className="relative">
            <FolderKanban className="h-5 w-5" />
            {hasStorageWarning && (
              <span
                className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amber-500"
                aria-label="保存に関する注意があります"
              />
            )}
          </div>
          <span>管理</span>
        </button>
      </div>
    </nav>
  );
};
