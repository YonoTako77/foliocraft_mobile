import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Tag, X } from 'lucide-react';
import {
  getTagSuggestions,
  normalizeTagList,
  normalizeTagString,
  type TagCloudItem,
} from '../utils/tagCloudUtils';

interface TagEditorBarProps {
  tags: string[] | undefined;
  onChangeTags: (nextTags: string[]) => void;
  suggestions?: TagCloudItem[];
  onFilterByTag?: (tag: string) => void;
  placeholder?: string;
  accent?: 'slate' | 'amber' | 'violet' | 'rose';
  compact?: boolean;
  rightSlot?: React.ReactNode;
}

export const TagEditorBar: React.FC<TagEditorBarProps> = ({
  tags,
  onChangeTags,
  suggestions = [],
  onFilterByTag,
  placeholder = 'タグを追加...',
  accent = 'slate',
  compact = false,
  rightSlot,
}) => {
  const [draft, setDraft] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const normalizedTags = useMemo(() => normalizeTagList(tags), [tags]);

  const filteredSuggestions = useMemo(
    () => getTagSuggestions(suggestions, normalizedTags, draft, 8),
    [suggestions, normalizedTags, draft]
  );

  useEffect(() => {
    setHighlightedIdx(0);
  }, [draft, filteredSuggestions.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const commitTag = (raw: string) => {
    const pieces = raw
      .split(/[,、]/)
      .map((part) => normalizeTagString(part))
      .filter(Boolean);
    if (pieces.length === 0) return;

    const next = Array.from(new Set([...normalizedTags, ...pieces]));
    if (next.length !== normalizedTags.length) {
      onChangeTags(next);
    }
    setDraft('');
  };

  const removeTag = (tag: string) => {
    onChangeTags(normalizedTags.filter((t) => t !== tag));
  };

  const focusBorderClass =
    accent === 'amber'
      ? 'focus:border-amber-400'
      : accent === 'violet'
        ? 'focus:border-violet-400'
        : accent === 'rose'
          ? 'focus:border-rose-400'
          : 'focus:border-slate-400';

  return (
    <div
      ref={containerRef}
      className={`flex flex-wrap items-center gap-1.5 ${compact ? 'text-[11px]' : 'text-xs'}`}
    >
      <Tag className="h-3 w-3 shrink-0 text-slate-400" />

      {normalizedTags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700"
        >
          {onFilterByTag ? (
            <button
              type="button"
              onClick={() => onFilterByTag(tag)}
              title={`クリックで左サイドバーを「#${tag}」で絞り込み`}
              className="hover:text-slate-950 hover:underline focus:outline-none"
            >
              #{tag}
            </button>
          ) : (
            <span>#{tag}</span>
          )}
          <button
            type="button"
            onClick={() => removeTag(tag)}
            aria-label={`タグ「${tag}」を削除`}
            className="ml-0.5 rounded text-slate-400 hover:text-rose-600"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ))}

      {/* Option 3: Tag input with existing-tag auto-suggestion popover */}
      <div className="relative inline-flex items-center gap-1">
        <input
          type="text"
          value={draft}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setDraft(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'ArrowDown' && filteredSuggestions.length > 0) {
              e.preventDefault();
              setIsOpen(true);
              setHighlightedIdx((prev) => (prev + 1) % filteredSuggestions.length);
            } else if (e.key === 'ArrowUp' && filteredSuggestions.length > 0) {
              e.preventDefault();
              setIsOpen(true);
              setHighlightedIdx(
                (prev) => (prev - 1 + filteredSuggestions.length) % filteredSuggestions.length
              );
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const cleanDraft = normalizeTagString(draft);
              if (!cleanDraft && isOpen && filteredSuggestions[highlightedIdx]) {
                commitTag(filteredSuggestions[highlightedIdx].tag);
              } else if (cleanDraft) {
                commitTag(cleanDraft);
              }
            } else if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          placeholder={placeholder}
          aria-label="タグを追加"
          className={`w-36 sm:w-28 rounded border border-dashed border-slate-300 bg-transparent px-1.5 py-0.5 text-[11px] text-slate-700 placeholder:text-slate-400 focus:bg-white focus:outline-none ${focusBorderClass}`}
        />
        {draft.trim() && (
          <button
            type="button"
            onClick={() => commitTag(draft)}
            className="inline-flex items-center rounded border border-slate-200 bg-slate-100 p-0.5 text-slate-600 hover:bg-slate-200"
            title="タグを追加"
            aria-label="入力したタグを追加"
          >
            <Plus className="h-3 w-3" />
          </button>
        )}

        {isOpen && filteredSuggestions.length > 0 && (
          <div
            role="listbox"
            aria-label="既存タグの候補"
            className="absolute top-full left-0 z-30 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white py-1 shadow-lg"
          >
            <div className="px-2 py-0.5 text-[10px] font-medium text-slate-400">
              使用中のタグ候補
            </div>
            <div className="max-h-44 overflow-y-auto">
              {filteredSuggestions.map((item, idx) => (
                <button
                  key={item.tag}
                  type="button"
                  role="option"
                  aria-selected={idx === highlightedIdx}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitTag(item.tag);
                  }}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={`flex w-full items-center justify-between gap-2 px-2 py-1 text-left text-[11px] transition-colors ${
                    idx === highlightedIdx
                      ? 'bg-slate-100 font-medium text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">#{item.tag}</span>
                  <span className="font-code shrink-0 text-[10px] text-slate-400 tabular-nums">
                    {item.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {rightSlot}
    </div>
  );
};
