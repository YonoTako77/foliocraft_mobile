import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Check,
  ExternalLink,
  FileText,
  Filter,
  Image as ImageIcon,
  Lightbulb,
  Merge,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveMode, ScenarioWorkspace } from '../types/scenario';
import { normalizeTagString } from '../utils/tagCloudUtils';
import {
  ALL_TAG_SECTIONS,
  TAG_SECTION_LABELS,
  buildTagCatalog,
  detectTagVariantSuggestions,
  type TagCatalogEntry,
  type TagMutationSnapshot,
  type TagSectionKey,
  type TagUsageEntry,
} from '../utils/tagManagerUtils';

type ManagerViewTab = 'all' | 'singleton' | 'variants';
type TagSortOrder = 'count_desc' | 'count_asc' | 'name_asc';

interface TagManagerModalProps {
  isOpen: boolean;
  workspace: ScenarioWorkspace;
  activeMode: ActiveMode;
  undoSnapshot: TagMutationSnapshot | null;
  onClose: () => void;
  onReplaceTags: (
    sourceTags: string[],
    targetTag: string,
    scopes: TagSectionKey[]
  ) => void;
  onDeleteTags: (sourceTags: string[], scopes: TagSectionKey[]) => void;
  onUndo: () => void;
  onDismissUndo: () => void;
  onJumpToUsage: (usage: TagUsageEntry) => void;
  onFilterByTagInSidebar: (tag: string) => void;
}

const SECTION_BADGE_STYLES: Record<TagSectionKey, string> = {
  idea: 'border-amber-200 bg-amber-50 text-amber-800',
  world: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  scene: 'border-sky-200 bg-sky-50 text-sky-800',
  illustration: 'border-violet-200 bg-violet-50 text-violet-800',
};

function renderSectionIcon(section: TagSectionKey) {
  switch (section) {
    case 'idea':
      return <Lightbulb className="h-3 w-3 shrink-0 text-amber-600" />;
    case 'world':
      return <BookOpen className="h-3 w-3 shrink-0 text-emerald-600" />;
    case 'scene':
      return <FileText className="h-3 w-3 shrink-0 text-sky-600" />;
    case 'illustration':
      return <ImageIcon className="h-3 w-3 shrink-0 text-violet-600" />;
  }
}

export const TagManagerModal: React.FC<TagManagerModalProps> = ({
  isOpen,
  workspace,
  activeMode,
  undoSnapshot,
  onClose,
  onReplaceTags,
  onDeleteTags,
  onUndo,
  onDismissUndo,
  onJumpToUsage,
  onFilterByTagInSidebar,
}) => {
  const isAdult = activeMode === 'adult';

  const [viewTab, setViewTab] = useState<ManagerViewTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<TagSortOrder>('count_desc');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [checkedTags, setCheckedTags] = useState<string[]>([]);
  const [replaceDraft, setReplaceDraft] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<TagSectionKey[]>([...ALL_TAG_SECTIONS]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [flippedVariantIds, setFlippedVariantIds] = useState<Record<string, boolean>>({});

  const catalog = useMemo(() => buildTagCatalog(workspace), [workspace]);
  const catalogMap = useMemo(
    () => new Map<string, TagCatalogEntry>(catalog.map((e) => [e.tag, e])),
    [catalog]
  );

  const variantSuggestions = useMemo(
    () => detectTagVariantSuggestions(catalog),
    [catalog]
  );

  const singletonCount = useMemo(
    () => catalog.filter((entry) => entry.totalCount === 1).length,
    [catalog]
  );

  const totalUsageCount = useMemo(
    () => catalog.reduce((sum, entry) => sum + entry.totalCount, 0),
    [catalog]
  );

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Keep checkedTags & activeTag valid as catalog changes
  useEffect(() => {
    if (!isOpen) return;
    setCheckedTags((prev) => prev.filter((t) => catalogMap.has(t)));
    if (activeTag && !catalogMap.has(activeTag)) {
      setActiveTag(catalog[0]?.tag ?? null);
    } else if (!activeTag && catalog.length > 0) {
      setActiveTag(catalog[0].tag);
    }
  }, [isOpen, catalog, catalogMap, activeTag]);

  // Filtered and sorted tag list for Left Pane
  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().replace(/^[#＃]+/, '').toLowerCase();
    const base = catalog.filter((entry) => {
      if (viewTab === 'singleton' && entry.totalCount !== 1) return false;
      if (q && !entry.tag.toLowerCase().includes(q)) return false;
      return true;
    });

    const copy = [...base];
    if (sortOrder === 'count_asc') {
      copy.sort((a, b) => {
        if (a.totalCount !== b.totalCount) return a.totalCount - b.totalCount;
        return a.tag.localeCompare(b.tag, 'ja');
      });
    } else if (sortOrder === 'name_asc') {
      copy.sort((a, b) => a.tag.localeCompare(b.tag, 'ja'));
    } else {
      copy.sort((a, b) => {
        if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
        return a.tag.localeCompare(b.tag, 'ja');
      });
    }
    return copy;
  }, [catalog, viewTab, searchQuery, sortOrder]);

  // Determine active working target tags (multi-select checked overrides single activeTag)
  const isBatchMode = checkedTags.length > 0;
  const workingSourceTags = useMemo(() => {
    if (checkedTags.length > 0) return checkedTags;
    return activeTag && catalogMap.has(activeTag) ? [activeTag] : [];
  }, [checkedTags, activeTag, catalogMap]);

  // Sync replaceDraft when switching single selected tag
  useEffect(() => {
    setConfirmDelete(false);
    if (checkedTags.length === 0 && activeTag) {
      setReplaceDraft(activeTag);
    } else if (checkedTags.length > 0) {
      // Suggest highest-frequency checked tag as default representative target
      const best = [...checkedTags].sort((a, b) => {
        const ca = catalogMap.get(a)?.totalCount ?? 0;
        const cb = catalogMap.get(b)?.totalCount ?? 0;
        if (cb !== ca) return cb - ca;
        return a.localeCompare(b, 'ja');
      })[0];
      setReplaceDraft(best ?? '');
    } else {
      setReplaceDraft('');
    }
  }, [activeTag, checkedTags, catalogMap]);

  // Deduplicated usage items across workingSourceTags
  const workingUsages = useMemo(() => {
    const seen = new Set<string>();
    const list: TagUsageEntry[] = [];
    for (const tag of workingSourceTags) {
      const entry = catalogMap.get(tag);
      if (!entry) continue;
      for (const usage of entry.usages) {
        const key = `${usage.section}:${usage.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(usage);
      }
    }
    return list;
  }, [workingSourceTags, catalogMap]);

  const workingSectionCounts = useMemo(() => {
    const counts: Record<TagSectionKey, number> = {
      idea: 0,
      world: 0,
      scene: 0,
      illustration: 0,
    };
    for (const u of workingUsages) {
      counts[u.section] += 1;
    }
    return counts;
  }, [workingUsages]);

  const scopeSet = useMemo(() => new Set(selectedScopes), [selectedScopes]);

  const scopedUsages = useMemo(
    () => workingUsages.filter((u) => scopeSet.has(u.section)),
    [workingUsages, scopeSet]
  );

  const normalizedDraft = normalizeTagString(replaceDraft);
  const isNoOpReplace =
    !normalizedDraft ||
    workingSourceTags.length === 0 ||
    scopedUsages.length === 0 ||
    (workingSourceTags.length === 1 && workingSourceTags[0] === normalizedDraft);

  const isMergeOperation =
    !isNoOpReplace &&
    (workingSourceTags.length > 1 ||
      (catalogMap.has(normalizedDraft) && !workingSourceTags.includes(normalizedDraft)));

  // Existing tag suggestions for merge destination
  const targetSuggestions = useMemo(() => {
    const q = normalizedDraft.toLowerCase();
    return catalog
      .filter((entry) => {
        if (workingSourceTags.length === 1 && entry.tag === workingSourceTags[0]) return false;
        if (q && !entry.tag.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, 8);
  }, [catalog, normalizedDraft, workingSourceTags]);

  if (!isOpen) return null;

  const toggleCheckTag = (tag: string) => {
    setCheckedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const toggleScope = (section: TagSectionKey) => {
    setSelectedScopes((prev) =>
      prev.includes(section) ? prev.filter((s) => s !== section) : [...prev, section]
    );
  };

  const handleExecuteReplace = (e: React.FormEvent) => {
    e.preventDefault();
    if (isNoOpReplace) return;
    const nextTarget = normalizedDraft;
    onReplaceTags(workingSourceTags, nextTarget, selectedScopes);
    setCheckedTags([]);
    setActiveTag(nextTarget);
    setConfirmDelete(false);
  };

  const handleExecuteDelete = () => {
    if (workingSourceTags.length === 0 || scopedUsages.length === 0) return;
    onDeleteTags(workingSourceTags, selectedScopes);
    setCheckedTags([]);
    setConfirmDelete(false);
  };

  const handleMergeVariant = (sourceTag: string, targetTag: string) => {
    onReplaceTags([sourceTag], targetTag, [...ALL_TAG_SECTIONS]);
    setActiveTag(targetTag);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="tag-manager-title"
    >
      <div className="flex h-[min(86dvh,720px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${
                isAdult
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="tag-manager-title"
                className="truncate text-sm font-semibold text-slate-900"
              >
                タグ管理マネージャー
              </h2>
              <p className="text-[11px] text-slate-500 tabular-nums">
                全 {catalog.length} 種類のタグ ／ 延べ {totalUsageCount} 件の紐付け（アイディア・世界観・シーン・イラスト）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Tabs (All / Singleton / Variants) */}
            <div
              role="tablist"
              aria-label="タグ管理表示切替"
              className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'all'}
                onClick={() => setViewTab('all')}
                className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  viewTab === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                すべて <span className="font-code text-[10px] opacity-70 tabular-nums">{catalog.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'singleton'}
                onClick={() => setViewTab('singleton')}
                title="1件のみ使用されている孤立タグを表示（誤字チェックに便利）"
                className={`rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  viewTab === 'singleton'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                孤立タグ <span className="font-code text-[10px] opacity-70 tabular-nums">{singletonCount}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewTab === 'variants'}
                onClick={() => setViewTab('variants')}
                title="表記ゆれ・誤字の可能性がある類似タグペアを自動検出"
                className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  viewTab === 'variants'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles
                  className={`h-3 w-3 ${
                    variantSuggestions.length > 0 ? 'text-amber-500' : 'text-slate-400'
                  }`}
                />
                <span>表記ゆれ候補</span>
                <span
                  className={`font-code text-[10px] tabular-nums ${
                    variantSuggestions.length > 0
                      ? 'rounded bg-amber-100 px-1 text-amber-800 font-semibold'
                      : 'opacity-70'
                  }`}
                >
                  {variantSuggestions.length}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="タグ管理マネージャーを閉じる"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Option 3: Inline Undo Banner */}
        {undoSnapshot && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50/90 px-4 py-2 text-xs text-emerald-900"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="truncate font-medium">{undoSnapshot.description}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onUndo}
                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" />
                <span>元に戻す</span>
              </button>
              <button
                type="button"
                onClick={onDismissUndo}
                aria-label="Undo通知を閉じる"
                className="rounded p-1 text-emerald-700/70 hover:bg-emerald-100 hover:text-emerald-900"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Modal Body */}
        {catalog.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Tag className="h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              登録されているタグがまだありません
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
              アイディア・世界観・シーン・イラストの各編集画面でタグを追加すると、ここから一括検索・置換・表記ゆれ整理ができるようになります。
            </p>
          </div>
        ) : viewTab === 'variants' ? (
          /* Option 1: Auto-detected Typo & Orthographical Variant Pairs View */
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-slate-800">
                  自動検出された誤字・表記ゆれ候補
                </h3>
                <p className="text-[11px] text-slate-500">
                  全角/半角・大小文字・かな/カナ・記号差・1〜2文字違いの類似タグを自動抽出しています。方向を入れ替えてワンクリック統合できます。
                </p>
              </div>
              <span className="font-code text-[11px] text-slate-500 tabular-nums">
                {variantSuggestions.length} ペア検出
              </span>
            </div>

            {variantSuggestions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <Check className="mx-auto h-7 w-7 text-emerald-500" />
                <p className="mt-2.5 text-sm font-semibold text-slate-800">
                  誤字・表記ゆれ候補は見つかりませんでした
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  現在のプロジェクト内のタグはきれいに統一されています。「孤立タグ」タブで1件のみのタグを確認することもできます。
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {variantSuggestions.map((pair) => {
                  const flipped = Boolean(flippedVariantIds[pair.id]);
                  const sourceTag = flipped ? pair.primaryTag : pair.variantTag;
                  const sourceCount = flipped ? pair.primaryCount : pair.variantCount;
                  const targetTag = flipped ? pair.variantTag : pair.primaryTag;
                  const targetCount = flipped ? pair.variantCount : pair.primaryCount;

                  return (
                    <div
                      key={pair.id}
                      className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                              pair.reason === 'normalized'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-sky-200 bg-sky-50 text-sky-800'
                            }`}
                          >
                            {pair.reasonLabel}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setCheckedTags([]);
                              setActiveTag(sourceTag);
                              setViewTab('all');
                            }}
                            title="詳細画面でこのタグの使用箇所を確認"
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50/70 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-100"
                          >
                            <span>#{sourceTag}</span>
                            <span className="font-code text-[10px] opacity-75 tabular-nums">
                              {sourceCount}件
                            </span>
                          </button>

                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />

                          <button
                            type="button"
                            onClick={() => {
                              setCheckedTags([]);
                              setActiveTag(targetTag);
                              setViewTab('all');
                            }}
                            title="詳細画面でこのタグの使用箇所を確認"
                            className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 font-semibold text-emerald-900 hover:bg-emerald-100"
                          >
                            <span>#{targetTag}</span>
                            <span className="font-code text-[10px] opacity-75 tabular-nums">
                              {targetCount}件
                            </span>
                          </button>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setFlippedVariantIds((prev) => ({
                              ...prev,
                              [pair.id]: !prev[pair.id],
                            }))
                          }
                          title="統合元と統合先を入れ替え"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          <span>入替</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMergeVariant(sourceTag, targetTag)}
                          className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[11px] font-semibold text-white transition-colors whitespace-nowrap ${
                            isAdult
                              ? 'bg-rose-700 hover:bg-rose-800'
                              : 'bg-slate-800 hover:bg-slate-900'
                          }`}
                        >
                          <Merge className="h-3 w-3" />
                          <span>統合する</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Method ②: 2-Pane Tag Catalog (Left) + Replace/Delete/Usages Inspector (Right) */
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            {/* Left Pane: Search, Sort, Multi-select Catalog */}
            <div className="flex max-h-[38%] md:max-h-none w-full md:w-72 lg:w-80 shrink-0 flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/60">
              <div className="space-y-2 border-b border-slate-200 p-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="タグ名で検索..."
                    aria-label="タグ名で検索"
                    className="w-full rounded-md border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="検索をクリア"
                      className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as TagSortOrder)}
                    aria-label="タグの並び替え"
                    className="min-w-0 flex-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 focus:border-slate-400 focus:outline-none"
                  >
                    <option value="count_desc">使用数が多い順</option>
                    <option value="count_asc">使用数が少ない順（誤字確認）</option>
                    <option value="name_asc">タグ名（五十音順）</option>
                  </select>

                  {checkedTags.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckedTags([])}
                      className="shrink-0 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                    >
                      選択解除 ({checkedTags.length})
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
                {filteredCatalog.length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs text-slate-400">
                    {viewTab === 'singleton'
                      ? '1件のみ使用されている孤立タグはありません'
                      : '条件に一致するタグがありません'}
                  </div>
                ) : (
                  filteredCatalog.map((entry) => {
                    const isChecked = checkedTags.includes(entry.tag);
                    const isActive = !isBatchMode && activeTag === entry.tag;
                    return (
                      <div
                        key={entry.tag}
                        className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors ${
                          isChecked || isActive
                            ? isAdult
                              ? 'bg-rose-100/80 text-rose-950'
                              : 'bg-slate-200/80 text-slate-900'
                            : 'text-slate-700 hover:bg-slate-200/45'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCheckTag(entry.tag)}
                          aria-label={`タグ「${entry.tag}」を一括操作対象に選択`}
                          className="h-3.5 w-3.5 shrink-0 rounded border-slate-300 text-slate-800 focus:ring-0"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setCheckedTags([]);
                            setActiveTag(entry.tag);
                          }}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium" title={`#${entry.tag}`}>
                              #{entry.tag}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 tabular-nums">
                              {ALL_TAG_SECTIONS.map((sec) =>
                                entry.sectionCounts[sec] > 0 ? (
                                  <span key={sec}>
                                    {TAG_SECTION_LABELS[sec].slice(0, 2)}:{entry.sectionCounts[sec]}
                                  </span>
                                ) : null
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 font-code text-[11px] font-semibold text-slate-700 tabular-nums border border-slate-200/80">
                            {entry.totalCount}
                          </span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Pane: Inspection, Replace/Merge, Scoped Delete, Usage Jump */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-white">
              {workingSourceTags.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-12 text-center text-xs text-slate-400">
                  左のリストからタグを選択してください
                </div>
              ) : (
                <>
                  {/* Selected Tag(s) Header */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isBatchMode ? (
                          <>
                            <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              複数選択中 ({workingSourceTags.length}件)
                            </span>
                            {workingSourceTags.map((t) => (
                              <span
                                key={t}
                                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-800"
                              >
                                #{t}
                                <button
                                  type="button"
                                  onClick={() => toggleCheckTag(t)}
                                  aria-label={`「${t}」の選択を外す`}
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </>
                        ) : (
                          <h3 className="text-base font-semibold text-slate-900 break-all">
                            #{workingSourceTags[0]}
                          </h3>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        該当ファイル合計 {workingUsages.length} 件（選択中スコープ対象: {scopedUsages.length} 件）
                      </p>
                    </div>

                    {!isBatchMode && workingSourceTags[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByTagInSidebar(workingSourceTags[0]);
                          onClose();
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
                      >
                        <Filter className="h-3 w-3 text-slate-500" />
                        <span>左ツリーで絞り込む</span>
                      </button>
                    )}
                  </div>

                  {/* Option 2: Target Section Scope Checkboxes */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        適用対象セクション（置換・削除のスコープ）
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedScopes(
                            selectedScopes.length === ALL_TAG_SECTIONS.length
                              ? []
                              : [...ALL_TAG_SECTIONS]
                          )
                        }
                        className="text-[10px] font-medium text-slate-500 hover:text-slate-800"
                      >
                        {selectedScopes.length === ALL_TAG_SECTIONS.length
                          ? 'すべて解除'
                          : 'すべて選択'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ALL_TAG_SECTIONS.map((sec) => {
                        const count = workingSectionCounts[sec];
                        const checked = scopeSet.has(sec);
                        return (
                          <label
                            key={sec}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                              checked
                                ? 'border-slate-300 bg-white text-slate-800 font-medium'
                                : 'border-slate-200/80 bg-slate-100/70 text-slate-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleScope(sec)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-slate-800"
                            />
                            {renderSectionIcon(sec)}
                            <span>{TAG_SECTION_LABELS[sec]}</span>
                            <span className="font-code text-[10px] text-slate-500 tabular-nums">
                              ({count})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Replace / Merge Form */}
                  <form
                    onSubmit={handleExecuteReplace}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="tag-replace-input"
                        className="text-xs font-semibold text-slate-800"
                      >
                        {isBatchMode
                          ? `${workingSourceTags.length} 個のタグを1つのタグへ一括統合`
                          : 'タグ名を置換（リネーム ／ 既存タグへ統合）'}
                      </label>
                      {!isNoOpReplace && (
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap ${
                            isMergeOperation
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-sky-200 bg-sky-50 text-sky-800'
                          }`}
                        >
                          {isMergeOperation ? '既存タグへ統合（重複自動整理）' : 'リネーム'}
                        </span>
                      )}
                    </div>

                    {isBatchMode && (
                      <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                        <span>代表タグから選ぶ:</span>
                        {workingSourceTags.map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setReplaceDraft(t)}
                            className={`rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                              normalizedDraft === t
                                ? 'border-slate-700 bg-slate-800 text-white font-medium'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            #{t}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <div className="relative flex-1">
                        <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-code text-xs text-slate-400">
                          #
                        </span>
                        <input
                          id="tag-replace-input"
                          type="text"
                          value={replaceDraft}
                          onChange={(e) => setReplaceDraft(e.target.value)}
                          placeholder="新しいタグ名または統合先の既存タグ..."
                          className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-3 pl-6 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isNoOpReplace}
                        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
                          isAdult
                            ? 'bg-rose-700 hover:bg-rose-800'
                            : 'bg-slate-900 hover:bg-slate-800'
                        }`}
                      >
                        <Merge className="h-3.5 w-3.5" />
                        <span>
                          {isMergeOperation
                            ? `統合を実行 (${scopedUsages.length}件)`
                            : `置換を実行 (${scopedUsages.length}件)`}
                        </span>
                      </button>
                    </div>

                    {/* Quick pick existing tags as merge targets */}
                    {targetSuggestions.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] text-slate-400">
                          既存のタグを統合先として選択:
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {targetSuggestions.map((item) => (
                            <button
                              key={item.tag}
                              type="button"
                              onClick={() => setReplaceDraft(item.tag)}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
                                normalizedDraft === item.tag
                                  ? 'border-slate-700 bg-slate-800 text-white font-medium'
                                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900'
                              }`}
                            >
                              <span>#{item.tag}</span>
                              <span className="font-code text-[9px] opacity-70 tabular-nums">
                                {item.totalCount}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </form>

                  {/* Delete Tag Section (2-step inline confirmation) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200/80 bg-rose-50/40 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-rose-900">
                        選択中のタグを対象セクションから一括削除
                      </div>
                      <div className="text-[11px] text-rose-700/80">
                        ファイル本体は削除されず、タグの紐付けのみが除去されます（直後ならUndo可能）。
                      </div>
                    </div>

                    {confirmDelete ? (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleExecuteDelete}
                          disabled={scopedUsages.length === 0}
                          className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>削除を確定 ({scopedUsages.length}件)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                        >
                          キャンセル
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        disabled={scopedUsages.length === 0}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>タグを削除...</span>
                      </button>
                    )}
                  </div>

                  {/* Option 4: Usage List with Direct Jump */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-800">
                        使用箇所一覧（クリックして直接開く）
                      </h4>
                      <span className="font-code text-[11px] text-slate-400 tabular-nums">
                        {scopedUsages.length} / {workingUsages.length} 件表示
                      </span>
                    </div>

                    {scopedUsages.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-200 px-4 py-6 text-center text-xs text-slate-400">
                        選択中の適用対象セクション内に該当ファイルはありません
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                        {scopedUsages.map((usage) => (
                          <button
                            key={`${usage.section}:${usage.id}`}
                            type="button"
                            onClick={() => {
                              onJumpToUsage(usage);
                              onClose();
                            }}
                            className="group flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-slate-50"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${SECTION_BADGE_STYLES[usage.section]}`}
                              >
                                {renderSectionIcon(usage.section)}
                                <span>{TAG_SECTION_LABELS[usage.section]}</span>
                              </span>
                              {usage.folder && (
                                <span className="shrink-0 font-code text-[10px] text-slate-400">
                                  {usage.folder}/
                                </span>
                              )}
                              <span className="truncate text-xs font-medium text-slate-800 group-hover:text-slate-950">
                                {usage.title}
                              </span>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-medium text-slate-400 group-hover:text-slate-700">
                              <span>開く</span>
                              <ExternalLink className="h-3 w-3" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
