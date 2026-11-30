import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search, SlidersHorizontal, Tag, X } from 'lucide-react';
import type { ActiveMode } from '../types/scenario';
import type { TagCloudItem, TagMatchMode } from '../utils/tagCloudUtils';

interface TagCloudProps {
  items: TagCloudItem[];
  selectedTags: string[];
  matchMode: TagMatchMode;
  onToggleTag: (tag: string) => void;
  onChangeMatchMode: (mode: TagMatchMode) => void;
  onClear: () => void;
  activeMode: ActiveMode;
  title?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  maxVisible?: number;
  compact?: boolean;
  totalMatchedCount?: number;
  emptyMessage?: string;
  onOpenTagManager?: () => void;
}

export const TagCloud: React.FC<TagCloudProps> = ({
  items,
  selectedTags,
  matchMode,
  onToggleTag,
  onChangeMatchMode,
  onClear,
  activeMode,
  title = 'タグ絞り込み',
  collapsible = true,
  defaultOpen = true,
  maxVisible = 12,
  compact = false,
  totalMatchedCount,
  emptyMessage,
  onOpenTagManager,
}) => {
  const isAdult = activeMode === 'adult';
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [showAll, setShowAll] = useState(false);
  const [tagSearch, setTagSearch] = useState('');

  const hasActiveFilter = selectedTags.length > 0;
  const effectiveOpen = !collapsible || isOpen || hasActiveFilter;

  const selectedSet = useMemo(() => new Set(selectedTags), [selectedTags]);

  const filteredItems = useMemo(() => {
    const q = tagSearch.trim().replace(/^[#＃]+/, '').toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) => selectedSet.has(item.tag) || item.tag.toLowerCase().includes(q)
    );
  }, [items, tagSearch, selectedSet]);

  const visibleItems = useMemo(() => {
    if (showAll || tagSearch.trim().length > 0 || filteredItems.length <= maxVisible) {
      return filteredItems;
    }
    const head = filteredItems.slice(0, maxVisible);
    const headSet = new Set(head.map((item) => item.tag));
    const extraSelected = filteredItems.filter(
      (item) => selectedSet.has(item.tag) && !headSet.has(item.tag)
    );
    return [...head, ...extraSelected];
  }, [filteredItems, maxVisible, showAll, tagSearch, selectedSet]);

  const hiddenCount = Math.max(0, filteredItems.length - visibleItems.length);

  // Include any selected tags that no longer appear in `items` so the user can always deselect them
  const orphanSelectedTags = useMemo(() => {
    const known = new Set(items.map((item) => item.tag));
    return selectedTags.filter((tag) => !known.has(tag));
  }, [items, selectedTags]);

  if (items.length === 0 && orphanSelectedTags.length === 0) {
    if (!emptyMessage) return null;
    return (
      <div className="border-b border-slate-200 px-3 py-2 text-[11px] text-slate-400">
        {emptyMessage}
      </div>
    );
  }

  const getTagButtonClass = (item: TagCloudItem, active: boolean): string => {
    if (active) {
      return isAdult
        ? 'border-rose-700 bg-rose-700 text-white font-medium'
        : 'border-slate-800 bg-slate-800 text-white font-medium';
    }
    if (item.weight === 3) {
      return isAdult
        ? 'border-rose-200/90 bg-rose-50/70 text-rose-900 font-semibold hover:border-rose-300 hover:bg-rose-100/70'
        : 'border-slate-300 bg-slate-100/90 text-slate-900 font-semibold hover:border-slate-400 hover:bg-slate-200/70';
    }
    if (item.weight === 2) {
      return 'border-slate-200 bg-white text-slate-800 font-medium hover:border-slate-300 hover:bg-slate-100/70';
    }
    return 'border-slate-200/80 bg-white/80 text-slate-600 font-normal hover:border-slate-300 hover:bg-slate-100/60 hover:text-slate-800';
  };

  return (
    <div
      className={
        compact
          ? 'space-y-1.5'
          : 'border-b border-slate-200 bg-white/75 px-2.5 py-2'
      }
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-1.5">
        {collapsible ? (
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            aria-expanded={effectiveOpen}
            className="flex min-w-0 items-center gap-1 text-left text-[11px] font-medium text-slate-600 hover:text-slate-900"
          >
            {effectiveOpen ? (
              <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
            )}
            <Tag className="h-3 w-3 shrink-0 text-slate-400" />
            <span className="truncate">{title}</span>
            <span className="font-code text-[10px] font-normal text-slate-400 tabular-nums">
              ({items.length})
            </span>
          </button>
        ) : (
          <div className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-slate-600">
            <Tag className="h-3 w-3 shrink-0 text-slate-400" />
            <span className="truncate">{title}</span>
            <span className="font-code text-[10px] font-normal text-slate-400 tabular-nums">
              ({items.length})
            </span>
          </div>
        )}

        {/* Option 1: AND/OR toggle + Clear when filtering + Optional Tag Manager trigger */}
        {(hasActiveFilter || onOpenTagManager) && (
          <div className="flex shrink-0 items-center gap-1">
            {hasActiveFilter && selectedTags.length >= 2 && (
              <div
                role="group"
                aria-label="複数タグの一致条件"
                className="inline-flex rounded border border-slate-200 bg-slate-100 p-0.5 text-[9px]"
              >
                <button
                  type="button"
                  onClick={() => onChangeMatchMode('and')}
                  title="選択したすべてのタグを含む項目を表示"
                  className={`rounded px-1 py-0.2 font-semibold transition-colors whitespace-nowrap ${
                    matchMode === 'and'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  AND
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMatchMode('or')}
                  title="選択したいずれかのタグを含む項目を表示"
                  className={`rounded px-1 py-0.2 font-semibold transition-colors whitespace-nowrap ${
                    matchMode === 'or'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  OR
                </button>
              </div>
            )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={onClear}
                title="タグ絞り込みをすべて解除"
                className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors whitespace-nowrap ${
                  isAdult
                    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <X className="h-2.5 w-2.5" />
                <span>解除</span>
              </button>
            )}
            {onOpenTagManager && (
              <button
                type="button"
                onClick={onOpenTagManager}
                title="タグ管理マネージャーを開く（検索・置換・表記ゆれ整理）"
                aria-label="タグ管理マネージャーを開く"
                className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
              >
                <SlidersHorizontal className="h-2.5 w-2.5" />
                <span>管理</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Active filter matched count summary */}
      {hasActiveFilter && typeof totalMatchedCount === 'number' && (
        <div
          className={`mt-1 flex items-center justify-between gap-2 rounded px-2 py-1 text-[10px] ${
            isAdult
              ? 'bg-rose-50 text-rose-800'
              : 'bg-slate-100 text-slate-700'
          }`}
        >
          <span className="truncate">
            {selectedTags.map((t) => `#${t}`).join(matchMode === 'and' ? ' ＋ ' : ' / ')}
          </span>
          <span className="font-code shrink-0 font-semibold tabular-nums">
            {totalMatchedCount}件
          </span>
        </div>
      )}

      {/* Tag Cloud Body */}
      {effectiveOpen && (
        <div className={compact ? 'space-y-1.5' : 'mt-1.5 space-y-1.5'}>
          {/* Option 2: Mini tag search when expanded or large tag catalog */}
          {items.length > maxVisible && showAll && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={tagSearch}
                onChange={(e) => setTagSearch(e.target.value)}
                placeholder="タグ名を絞り込み..."
                aria-label="タグ名を絞り込み"
                className="w-full rounded border border-slate-200 bg-slate-50 py-0.5 pr-6 pl-6 text-[10px] text-slate-700 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
              />
              {tagSearch && (
                <button
                  type="button"
                  onClick={() => setTagSearch('')}
                  aria-label="タグ検索をクリア"
                  className="absolute top-1/2 right-1.5 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          )}

          {/* Interactive Filter Tag Buttons */}
          <div className="flex flex-wrap items-center gap-1">
            {orphanSelectedTags.map((tag) => (
              <button
                key={`orphan:${tag}`}
                type="button"
                aria-pressed={true}
                onClick={() => onToggleTag(tag)}
                title={`「#${tag}」の絞り込みを解除`}
                className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-tight transition-colors whitespace-nowrap ${
                  isAdult
                    ? 'border-rose-700 bg-rose-700 text-white'
                    : 'border-slate-800 bg-slate-800 text-white'
                }`}
              >
                <span className="truncate max-w-[140px]">#{tag}</span>
                <span className="font-code text-[9px] opacity-80 tabular-nums">0</span>
              </button>
            ))}

            {visibleItems.map((item) => {
              const active = selectedSet.has(item.tag);
              return (
                <button
                  key={item.tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleTag(item.tag)}
                  title={
                    active
                      ? `「#${item.tag}」の絞り込みを解除`
                      : `「#${item.tag}」で絞り込み（${item.count}件）`
                  }
                  className={`inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-tight transition-colors whitespace-nowrap ${getTagButtonClass(
                    item,
                    active
                  )}`}
                >
                  <span className="truncate max-w-[140px]">#{item.tag}</span>
                  <span
                    className={`font-code text-[9px] tabular-nums ${
                      active ? 'opacity-80' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}

            {/* Option 2: Fold / Expand toggle for overflow tags */}
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 whitespace-nowrap"
              >
                他 {hiddenCount} 件を表示
              </button>
            )}
            {showAll && items.length > maxVisible && (
              <button
                type="button"
                onClick={() => {
                  setShowAll(false);
                  setTagSearch('');
                }}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 whitespace-nowrap"
              >
                折りたたむ
              </button>
            )}
          </div>

          {tagSearch.trim().length > 0 && visibleItems.length === 0 && (
            <p className="text-[10px] text-slate-400">一致するタグがありません</p>
          )}
        </div>
      )}
    </div>
  );
};
