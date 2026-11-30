import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eraser,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Highlighter,
  Layers,
  Lock,
  MessageCircle,
  Merge,
  PaintBucket,
  PenTool,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  MangaNameBubbleShape,
  MangaNameLayerAsset,
  MangaNameLayerBlendMode,
  MangaNameLayerKind,
  MangaNameTemplateBubble,
  MangaPage,
  MangaPanel,
  MangaSpeech,
  MangaTonePatternId,
} from '../types/scenario';
import {
  MANGA_BUBBLE_SHAPES,
  MANGA_LAYER_BLEND_META,
  MANGA_LAYER_KIND_META,
  MANGA_TONE_PATTERNS,
  MAX_MANGA_NAME_LAYERS,
  clampMangaNameLayerOpacity,
} from '../utils/mangaNameLayerEngine';
import {
  MARKER_OPACITY_MAX,
  MARKER_OPACITY_MIN,
  clampMarkerOpacity,
} from '../utils/canvasStrokeEngine';
import { MANGA_SPEECH_TYPE_META, countPageStats } from '../utils/mangaEngine';
import {
  BUBBLE_GAP_CLOSE_OPTIONS,
  HAND_BUBBLE_FILL_MODE_META,
  type BubbleBucketToolMode,
  type BubbleFillOpacityPreset,
  type BubbleGapCloseLevel,
  type HandBubbleFillMode,
} from '../utils/mangaBubbleFillEngine';
import {
  MANGA_NAME_TOOL_LABELS,
  type MangaNameBrushToolKey,
} from '../utils/brushSizeUtils';
import { BrushSizeInlineSlider } from './BrushSizeControl';

export type MangaNameRightTab = 'layers' | 'script';
export type BubbleDrawMode = 'hand' | 'template';

interface MangaNameRightSidebarProps {
  isAdult: boolean;
  activeTab: MangaNameRightTab;
  onChangeTab: (tab: MangaNameRightTab) => void;
  // Page / Script context
  currentPage: MangaPage;
  currentPageNumber: number;
  activePageIndex: number;
  onUpdatePageNote: (pageIndex: number, note: string) => void;
  onAddPanel: (pageIndex: number) => void;
  onUpdatePanel: (pageIndex: number, panelIndex: number, patch: Partial<MangaPanel>) => void;
  onAddSpeech: (pageIndex: number, panelIndex: number) => void;
  onUpdateSpeech: (
    pageIndex: number,
    panelIndex: number,
    speechIndex: number,
    patch: Partial<MangaSpeech>
  ) => void;
  // Layer state (bottom-to-top array)
  layers: MangaNameLayerAsset[];
  activeLayerId: string;
  onSelectLayer: (layerId: string) => void;
  onAddLayer: (kind: MangaNameLayerKind) => void;
  onDeleteLayer: (layerId: string) => void;
  onClearActiveLayer: () => void;
  onUpdateLayerMeta: (
    layerId: string,
    patch: Partial<Pick<MangaNameLayerAsset, 'name' | 'visible' | 'locked' | 'opacity' | 'blendMode'>>
  ) => void;
  onReorderLayer: (sourceId: string, targetId: string, dropPosition: 'above' | 'below') => void;
  // Drawing / Tone state (Option 1 + 管理案B / UI案③)
  tool: 'pen' | 'marker' | 'line' | 'eraser' | 'hand';
  activeDrawToolKey: MangaNameBrushToolKey;
  activeBrushSizePx: number;
  defaultBrushSizePx: number;
  onChangeBrushSizePx: (nextPx: number) => void;
  penColor: string;
  tonePattern: MangaTonePatternId;
  markerOpacity: number;
  onSelectTool: (tool: 'pen' | 'marker' | 'line' | 'eraser' | 'hand') => void;
  onSelectPenColor: (color: string) => void;
  onSelectTonePattern: (pattern: MangaTonePatternId) => void;
  onChangeMarkerOpacity: (opacity: number) => void;
  // Bubble mode + Template bubbles (フキダシ方式② + Options 3 & 5)
  bubbleDrawMode: BubbleDrawMode;
  onChangeBubbleDrawMode: (mode: BubbleDrawMode) => void;
  activeBubbleShape: MangaNameBubbleShape;
  onSelectBubbleShape: (shape: MangaNameBubbleShape) => void;
  templateBubbles: MangaNameTemplateBubble[];
  selectedTemplateBubbleId: string | null;
  onSelectTemplateBubble: (bubbleId: string | null) => void;
  onInsertTemplateBubbleAtCenter: (shape: MangaNameBubbleShape) => void;
  onUpdateTemplateBubble: (bubbleId: string, patch: Partial<MangaNameTemplateBubble>) => void;
  onDeleteTemplateBubble: (bubbleId: string) => void;
  onRasterizeTemplateBubble: (bubbleId: string) => void;
  onImportScriptSpeechesToTemplate: () => void;
  // Hand-drawn bubble auto-white-fill controls (方式案③ + Options 1-4)
  handBubbleFillMode: HandBubbleFillMode;
  onChangeHandBubbleFillMode: (mode: HandBubbleFillMode) => void;
  bubbleGapClosePx: BubbleGapCloseLevel;
  onChangeBubbleGapClosePx: (px: BubbleGapCloseLevel) => void;
  bubbleAutoMerge: boolean;
  onChangeBubbleAutoMerge: (merge: boolean) => void;
  bubbleFillOpacity: BubbleFillOpacityPreset;
  onChangeBubbleFillOpacity: (opacity: BubbleFillOpacityPreset) => void;
  bubbleBucketTool: BubbleBucketToolMode;
  onChangeBubbleBucketTool: (tool: BubbleBucketToolMode) => void;
  // Mobile/narrow close callback when rendered as drawer
  onCloseMobileDrawer?: () => void;
}

const TONE_PREVIEW_STYLE: Record<MangaTonePatternId, React.CSSProperties> = {
  solid: { backgroundColor: '#94a3b8' },
  dot_light: {
    backgroundColor: '#ffffff',
    backgroundImage:
      'radial-gradient(#334155 1.1px, transparent 1.1px), radial-gradient(#334155 1.1px, transparent 1.1px)',
    backgroundSize: '8px 8px',
    backgroundPosition: '0 0, 4px 4px',
  },
  dot_medium: {
    backgroundColor: '#ffffff',
    backgroundImage:
      'radial-gradient(#1e293b 1.7px, transparent 1.7px), radial-gradient(#1e293b 1.7px, transparent 1.7px)',
    backgroundSize: '8px 8px',
    backgroundPosition: '0 0, 4px 4px',
  },
  dot_dense: {
    backgroundColor: '#ffffff',
    backgroundImage:
      'radial-gradient(#0f172a 2.3px, transparent 2.3px), radial-gradient(#0f172a 2.3px, transparent 2.3px)',
    backgroundSize: '8px 8px',
    backgroundPosition: '0 0, 4px 4px',
  },
  hatch: {
    backgroundColor: '#ffffff',
    backgroundImage:
      'repeating-linear-gradient(-45deg, #334155 0px, #334155 1.2px, transparent 1.2px, transparent 5px)',
  },
  crosshatch: {
    backgroundColor: '#ffffff',
    backgroundImage:
      'repeating-linear-gradient(-45deg, #334155 0px, #334155 1px, transparent 1px, transparent 5px), repeating-linear-gradient(45deg, #334155 0px, #334155 1px, transparent 1px, transparent 5px)',
  },
};

function BubbleShapeIcon({ shape }: { shape: MangaNameBubbleShape }) {
  switch (shape) {
    case 'oval':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <ellipse cx="18" cy="11.5" rx="13" ry="8.5" fill="white" stroke="currentColor" strokeWidth="1.6" />
          <path d="M13 18.5 L9 24 L17 19.5" fill="white" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M12.5 18 L17.5 19" stroke="white" strokeWidth="2.4" />
        </svg>
      );
    case 'round_rect':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <rect x="4" y="3" width="28" height="17" rx="5" fill="white" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 19.5 L10 24.5 L18 19.8" fill="white" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M13.5 19.4 L18.5 19.4" stroke="white" strokeWidth="2.4" />
        </svg>
      );
    case 'shout':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <polygon
            points="18,1 21,6 28,3 26,9 34,11 28,15 32,21 24,19 22,25 17,20 11,24 12,18 4,19 8,14 2,10 10,8 8,2 15,6"
            fill="white"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'thought':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <path
            d="M11 18 C7 18 5 15 6.5 12 C5.5 9 8 6 11.5 6.5 C13 3.5 18 3 20.5 5.5 C24 4.5 28 6.5 28 10 C31 11 31 16 27 17.5 C26 19.5 22 20 19.5 18.5 C17 20 13 19.5 11 18 Z"
            fill="white"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="11" cy="21.5" r="1.8" fill="white" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="8" cy="24" r="1.1" fill="white" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'narration':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <rect x="4" y="4" width="28" height="18" fill="white" stroke="currentColor" strokeWidth="1.6" />
          <line x1="25" y1="8" x2="25" y2="18" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
          <line x1="20" y1="8" x2="20" y2="18" stroke="currentColor" strokeWidth="1.2" opacity="0.5" />
        </svg>
      );
    case 'flash':
      return (
        <svg viewBox="0 0 36 26" className="h-5 w-7" aria-hidden="true">
          <ellipse cx="18" cy="13" rx="11" ry="8" fill="white" />
          {Array.from({ length: 16 }).map((_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const x1 = 18 + Math.cos(a) * 15;
            const y1 = 13 + Math.sin(a) * 11;
            const x2 = 18 + Math.cos(a) * 9.5;
            const y2 = 13 + Math.sin(a) * 6.5;
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="currentColor"
                strokeWidth={i % 2 === 0 ? '1.3' : '0.9'}
              />
            );
          })}
        </svg>
      );
  }
}

export const MangaNameRightSidebar: React.FC<MangaNameRightSidebarProps> = ({
  isAdult,
  activeTab,
  onChangeTab,
  currentPage,
  currentPageNumber,
  activePageIndex,
  onUpdatePageNote,
  onAddPanel,
  onUpdatePanel,
  onAddSpeech,
  onUpdateSpeech,
  layers,
  activeLayerId,
  onSelectLayer,
  onAddLayer,
  onDeleteLayer,
  onClearActiveLayer,
  onUpdateLayerMeta,
  onReorderLayer,
  tool,
  activeDrawToolKey,
  activeBrushSizePx,
  defaultBrushSizePx,
  onChangeBrushSizePx,
  penColor,
  tonePattern,
  markerOpacity,
  onSelectTool,
  onSelectPenColor,
  onSelectTonePattern,
  onChangeMarkerOpacity,
  bubbleDrawMode,
  onChangeBubbleDrawMode,
  activeBubbleShape,
  onSelectBubbleShape,
  templateBubbles,
  selectedTemplateBubbleId,
  onSelectTemplateBubble,
  onInsertTemplateBubbleAtCenter,
  onUpdateTemplateBubble,
  onDeleteTemplateBubble,
  onRasterizeTemplateBubble,
  onImportScriptSpeechesToTemplate,
  handBubbleFillMode,
  onChangeHandBubbleFillMode,
  bubbleGapClosePx,
  onChangeBubbleGapClosePx,
  bubbleAutoMerge,
  onChangeBubbleAutoMerge,
  bubbleFillOpacity,
  onChangeBubbleFillOpacity,
  bubbleBucketTool,
  onChangeBubbleBucketTool,
  onCloseMobileDrawer,
}) => {
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmClearLayer, setConfirmClearLayer] = useState(false);
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'above' | 'below';
  } | null>(null);

  const addMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showAddMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setShowAddMenu(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [showAddMenu]);

  useEffect(() => {
    setConfirmClearLayer(false);
  }, [activeLayerId, activePageIndex]);

  // Display layers top-to-bottom (highest z-index at top of list)
  const layersTopDown = [...layers].reverse();
  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? layers[layers.length - 1];
  const activeLayerIndex = activeLayer ? layers.findIndex((l) => l.id === activeLayer.id) : -1;

  const activeLayerTemplateBubbles = activeLayer
    ? templateBubbles.filter((b) => b.layerId === activeLayer.id)
    : [];
  const selectedTemplateBubble =
    selectedTemplateBubbleId
      ? templateBubbles.find((b) => b.id === selectedTemplateBubbleId) ?? null
      : null;

  const pageStats = countPageStats(currentPage);
  const scriptSpeechCount = currentPage.panels.reduce(
    (sum, p) => sum + p.speeches.filter((s) => s.text.trim().length > 0).length,
    0
  );

  const commitRename = () => {
    if (!renamingLayerId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onUpdateLayerMeta(renamingLayerId, { name: trimmed.slice(0, 32) });
    }
    setRenamingLayerId(null);
  };

  const accentTabActive = isAdult
    ? 'border-rose-600 text-rose-700 bg-rose-50/40'
    : 'border-slate-900 text-slate-900 bg-slate-50/60';

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* 配置案B: Top 2-Tab Switcher (レイヤー / 脚本確認) */}
      <div className="flex items-center border-b border-slate-200 bg-slate-50/70">
        <button
          type="button"
          onClick={() => onChangeTab('layers')}
          className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'layers'
              ? accentTabActive
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>レイヤー</span>
          <span className="font-code text-[10px] font-medium text-slate-400 tabular-nums">
            {layers.length}/{MAX_MANGA_NAME_LAYERS}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('script')}
          className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            activeTab === 'script'
              ? accentTabActive
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>脚本確認</span>
          <span className="font-code text-[10px] font-medium text-slate-400 tabular-nums">
            {currentPage.panels.length}コマ
          </span>
        </button>
        {onCloseMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            aria-label="サイドバーを閉じる"
            className="mr-1.5 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: レイヤー管理 ＋ レイヤー別編集パネル                           */}
      {/* =================================================================== */}
      {activeTab === 'layers' && activeLayer && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {/* Section A: Layer Stack Header */}
          <div className="flex items-center justify-between gap-1.5 border-b border-slate-100 px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-700 whitespace-nowrap">
              P{currentPageNumber} レイヤー構成
            </span>
            <div className="flex items-center gap-1">
              {/* Add Layer Preset Menu (Option 2) */}
              <div ref={addMenuRef} className="relative">
                <button
                  type="button"
                  disabled={layers.length >= MAX_MANGA_NAME_LAYERS}
                  onClick={() => setShowAddMenu((v) => !v)}
                  title={
                    layers.length >= MAX_MANGA_NAME_LAYERS
                      ? `最大 ${MAX_MANGA_NAME_LAYERS} レイヤーまで追加できます`
                      : '新しいレイヤーを追加'
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                >
                  <Plus className="h-3 w-3" />
                  <span>追加</span>
                </button>
                {showAddMenu && (
                  <div className="absolute right-0 z-30 mt-1 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
                    {(
                      ['free', 'draft', 'tone', 'ink', 'bubble'] as MangaNameLayerKind[]
                    ).map((kind) => {
                      const meta = MANGA_LAYER_KIND_META[kind];
                      return (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => {
                            onAddLayer(kind);
                            setShowAddMenu(false);
                          }}
                          className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[11px] text-slate-700 hover:bg-slate-100"
                        >
                          <span className="font-medium">{meta.label}</span>
                          <span
                            className={`rounded border px-1 py-0.2 text-[9px] font-medium ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Clear Active Layer */}
              {confirmClearLayer ? (
                <div className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      onClearActiveLayer();
                      setConfirmClearLayer(false);
                    }}
                    className="rounded bg-rose-600 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-700"
                  >
                    消去
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearLayer(false)}
                    className="text-slate-600 hover:text-slate-900"
                  >
                    中止
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={activeLayer.locked}
                  onClick={() => setConfirmClearLayer(true)}
                  title="選択中レイヤーの描画内容をクリア"
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 whitespace-nowrap"
                >
                  クリア
                </button>
              )}
            </div>
          </div>

          {/* Layer Stack List (Top-to-Bottom, D&D Reorderable — Option 2) */}
          <div className="space-y-1 border-b border-slate-200 bg-slate-50/40 p-2">
            {layersTopDown.map((layer) => {
              const isActive = layer.id === activeLayer.id;
              const kindMeta = MANGA_LAYER_KIND_META[layer.kind];
              const ownedBubbleCount = templateBubbles.filter((b) => b.layerId === layer.id).length;
              const isDropAbove =
                dropIndicator?.targetId === layer.id && dropIndicator.position === 'above';
              const isDropBelow =
                dropIndicator?.targetId === layer.id && dropIndicator.position === 'below';

              return (
                <div
                  key={layer.id}
                  draggable={renamingLayerId !== layer.id}
                  onDragStart={(e) => {
                    setDraggingLayerId(layer.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', layer.id);
                  }}
                  onDragOver={(e) => {
                    if (!draggingLayerId || draggingLayerId === layer.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos: 'above' | 'below' =
                      e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
                    if (
                      dropIndicator?.targetId !== layer.id ||
                      dropIndicator.position !== pos
                    ) {
                      setDropIndicator({ targetId: layer.id, position: pos });
                    }
                  }}
                  onDragLeave={() => {
                    setDropIndicator((prev) => (prev?.targetId === layer.id ? null : prev));
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const srcId = draggingLayerId || e.dataTransfer.getData('text/plain');
                    const pos = dropIndicator?.position ?? 'above';
                    setDraggingLayerId(null);
                    setDropIndicator(null);
                    if (srcId && srcId !== layer.id) {
                      onReorderLayer(srcId, layer.id, pos);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggingLayerId(null);
                    setDropIndicator(null);
                  }}
                  onClick={() => onSelectLayer(layer.id)}
                  className={`group relative flex cursor-pointer items-center gap-1.5 rounded-md border px-1.5 py-1.5 transition-colors ${
                    isActive
                      ? isAdult
                        ? 'border-rose-400 bg-rose-50/50 ring-1 ring-rose-200'
                        : 'border-slate-700 bg-white ring-1 ring-slate-300 shadow-2xs'
                      : 'border-slate-200/80 bg-white/90 hover:border-slate-300'
                  } ${!layer.visible ? 'opacity-55' : ''}`}
                >
                  {isDropAbove && (
                    <div className="pointer-events-none absolute -top-1 left-1 right-1 h-0.5 rounded bg-sky-500" />
                  )}
                  {isDropBelow && (
                    <div className="pointer-events-none absolute -bottom-1 left-1 right-1 h-0.5 rounded bg-sky-500" />
                  )}

                  {/* Drag Grip */}
                  <span
                    title="ドラッグして重ね順を変更"
                    className="cursor-grab text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                  >
                    <GripVertical className="h-3.5 w-3.5" />
                  </span>

                  {/* Mini B5 Layer Thumbnail (Option 2) */}
                  <div className="relative flex h-8 w-6 shrink-0 items-center justify-center overflow-hidden rounded-xs border border-slate-200 bg-white">
                    {layer.dataUrl ? (
                      <img
                        src={layer.dataUrl}
                        alt={layer.name}
                        className="h-full w-full object-contain"
                      />
                    ) : ownedBubbleCount > 0 ? (
                      <MessageCircle className="h-3 w-3 text-amber-500" />
                    ) : (
                      <span className="text-[8px] text-slate-300">空</span>
                    )}
                  </div>

                  {/* Layer Name & Badges */}
                  <div className="min-w-0 flex-1">
                    {renamingLayerId === layer.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setRenamingLayerId(null);
                        }}
                        className="w-full rounded border border-sky-400 bg-white px-1 py-0.5 text-[11px] font-medium text-slate-900 focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRenamingLayerId(layer.id);
                            setRenameDraft(layer.name);
                          }}
                          title="ダブルクリックでレイヤー名を変更"
                          className="truncate text-[11px] font-semibold text-slate-800"
                        >
                          {layer.name}
                        </span>
                        <span
                          className={`shrink-0 rounded border px-1 py-0 text-[9px] font-medium ${kindMeta.badgeClass}`}
                        >
                          {kindMeta.shortLabel}
                        </span>
                      </div>
                    )}
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9px] text-slate-400 tabular-nums">
                      <span>{Math.round(layer.opacity * 100)}%</span>
                      <span>·</span>
                      <span>{MANGA_LAYER_BLEND_META[layer.blendMode].label}</span>
                      {ownedBubbleCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-amber-700">
                            吹出{ownedBubbleCount}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Layer Quick Controls */}
                  <div
                    className="flex shrink-0 items-center gap-0.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="名前を変更"
                      onClick={() => {
                        setRenamingLayerId(layer.id);
                        setRenameDraft(layer.name);
                      }}
                      className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 focus:opacity-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={layer.visible ? '非表示にする' : '表示する'}
                      onClick={() => onUpdateLayerMeta(layer.id, { visible: !layer.visible })}
                      className={`rounded p-1 ${
                        layer.visible
                          ? 'text-slate-600 hover:bg-slate-100'
                          : 'text-slate-300 hover:bg-slate-100 hover:text-slate-600'
                      }`}
                    >
                      {layer.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      title={layer.locked ? 'ロック解除' : 'レイヤーをロック'}
                      onClick={() => onUpdateLayerMeta(layer.id, { locked: !layer.locked })}
                      className={`rounded p-1 ${
                        layer.locked
                          ? 'text-amber-600 bg-amber-50 hover:bg-amber-100'
                          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                      }`}
                    >
                      {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    {layers.length > 1 && (
                      <button
                        type="button"
                        title="このレイヤーを削除"
                        onClick={() => onDeleteLayer(layer.id)}
                        className="rounded p-1 text-slate-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Layer Opacity / Blend Mode / Order Nudge */}
          <div className="space-y-2 border-b border-slate-200 bg-white px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex flex-1 items-center gap-2 text-[10px] text-slate-600">
                <span className="shrink-0 font-medium">不透明度</span>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(activeLayer.opacity * 100)}
                  onChange={(e) =>
                    onUpdateLayerMeta(activeLayer.id, {
                      opacity: clampMangaNameLayerOpacity(Number(e.target.value) / 100),
                    })
                  }
                  className="w-full accent-slate-800"
                />
                <span className="font-code w-8 text-right font-semibold text-slate-800 tabular-nums">
                  {Math.round(activeLayer.opacity * 100)}%
                </span>
              </label>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[10px] text-slate-600">
                <span className="font-medium whitespace-nowrap">合成</span>
                <select
                  value={activeLayer.blendMode}
                  aria-label="レイヤー合成モード"
                  onChange={(e) =>
                    onUpdateLayerMeta(activeLayer.id, {
                      blendMode: e.target.value as MangaNameLayerBlendMode,
                    })
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-800"
                >
                  {(Object.keys(MANGA_LAYER_BLEND_META) as MangaNameLayerBlendMode[]).map((bm) => (
                    <option key={bm} value={bm}>
                      {MANGA_LAYER_BLEND_META[bm].label}
                    </option>
                  ))}
                </select>
              </label>

              {/* Accessible Up/Down Reorder Buttons */}
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={activeLayerIndex >= layers.length - 1}
                  title="1つ上へ移動"
                  onClick={() => {
                    const upper = layers[activeLayerIndex + 1];
                    if (upper) onReorderLayer(activeLayer.id, upper.id, 'above');
                  }}
                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronUp className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={activeLayerIndex <= 0}
                  title="1つ下へ移動"
                  onClick={() => {
                    const lower = layers[activeLayerIndex - 1];
                    if (lower) onReorderLayer(activeLayer.id, lower.id, 'below');
                  }}
                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>

          {/* =============================================================== */}
          {/* Section B: Contextual Layer Controls                            */}
          {/* =============================================================== */}
          <div className="flex-1 space-y-3 p-3">
            {/* UI案③: Synced Brush Size Slider in Right Bar (shown whenever drawing strokes) */}
            {!(activeLayer.kind === 'bubble' && bubbleDrawMode === 'template') &&
              !(activeLayer.kind === 'bubble' && bubbleBucketTool !== 'none') && (
                <BrushSizeInlineSlider
                  toolKey={activeDrawToolKey}
                  toolLabel={MANGA_NAME_TOOL_LABELS[activeDrawToolKey]}
                  sizePx={activeBrushSizePx}
                  defaultSizePx={defaultBrushSizePx}
                  onChangeSizePx={onChangeBrushSizePx}
                  isAdult={isAdult}
                />
              )}

            {/* 1. BUBBLE LAYER PANEL (フキダシ方式② + Options 3 & 5) */}
            {activeLayer.kind === 'bubble' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                    <MessageCircle className="h-3.5 w-3.5 text-amber-600" />
                    <span>フキダシ編集</span>
                  </span>
                  <span className="text-[10px] text-slate-400">手書き / テンプレ併用</span>
                </div>

                {/* Hand-drawn vs Template Switcher */}
                <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onChangeBubbleDrawMode('hand')}
                    className={`flex items-center justify-center gap-1 rounded py-1 font-semibold transition-colors whitespace-nowrap ${
                      bubbleDrawMode === 'hand'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <PenTool className="h-3 w-3" />
                    <span>手書き描画</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeBubbleDrawMode('template')}
                    className={`flex items-center justify-center gap-1 rounded py-1 font-semibold transition-colors whitespace-nowrap ${
                      bubbleDrawMode === 'template'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>テンプレート</span>
                  </button>
                </div>

                {bubbleDrawMode === 'hand' ? (
                  <div className="space-y-2.5">
                    {/* 方式案③: White Base Auto-Fill Mode Selector */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-slate-600">
                        白下地オート塗りモード
                      </span>
                      <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[10px]">
                        {(
                          ['realtime_pen', 'auto_enclose', 'off'] as HandBubbleFillMode[]
                        ).map((mode) => {
                          const meta = HAND_BUBBLE_FILL_MODE_META[mode];
                          const active = handBubbleFillMode === mode && bubbleBucketTool === 'none';
                          return (
                            <button
                              key={mode}
                              type="button"
                              title={meta.description}
                              onClick={() => {
                                onChangeBubbleBucketTool('none');
                                onChangeHandBubbleFillMode(mode);
                                if (mode === 'realtime_pen' && tool !== 'pen') {
                                  onSelectTool('pen');
                                }
                              }}
                              className={`rounded py-1 font-semibold transition-colors whitespace-nowrap ${
                                active
                                  ? isAdult
                                    ? 'bg-rose-600 text-white shadow-2xs'
                                    : 'bg-slate-900 text-white shadow-2xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {meta.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] leading-snug text-slate-500">
                        {HAND_BUBBLE_FILL_MODE_META[handBubbleFillMode].description}
                      </p>
                    </div>

                    {/* Option 2: Auto-Merge Overlapping Bubbles (for realtime_pen) */}
                    {handBubbleFillMode === 'realtime_pen' && (
                      <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-[10px] text-slate-700 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={bubbleAutoMerge}
                          onChange={(e) => onChangeBubbleAutoMerge(e.target.checked)}
                          className="mt-0.5"
                        />
                        <span className="leading-snug">
                          <span className="font-semibold text-slate-800">
                            重なりを自動結合（つなぎ目消し）
                          </span>
                          <span className="block text-[9px] text-slate-500">
                            しっぽや連結フキダシを重ね描きした際、内部線を自動で消去します
                          </span>
                        </span>
                      </label>
                    )}

                    {/* Option 1: Gap Closing Tolerance (for auto_enclose & fill_white bucket) */}
                    {(handBubbleFillMode === 'auto_enclose' ||
                      bubbleBucketTool === 'fill_white') && (
                      <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50/60 p-2">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-slate-700">隙間閉じ（ギャップ許容）</span>
                          <span className="font-code text-[9px] text-slate-500 tabular-nums">
                            {bubbleGapClosePx}px
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-1 text-[10px]">
                          {BUBBLE_GAP_CLOSE_OPTIONS.map((opt) => (
                            <button
                              key={opt.px}
                              type="button"
                              onClick={() => onChangeBubbleGapClosePx(opt.px)}
                              className={`rounded border py-1 font-medium transition-colors whitespace-nowrap ${
                                bubbleGapClosePx === opt.px
                                  ? 'border-slate-800 bg-slate-800 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Option 3: White Fill Opacity Preset (100% / 85%) */}
                    {(handBubbleFillMode !== 'off' || bubbleBucketTool === 'fill_white') && (
                      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-[10px]">
                        <span className="font-semibold text-slate-700 whitespace-nowrap">
                          白下地の濃さ
                        </span>
                        <div className="inline-flex items-center rounded border border-slate-200 bg-white p-0.5">
                          {(
                            [
                              { value: 1, label: '100% 不透明' },
                              { value: 0.85, label: '85% 半透明' },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.value}
                              type="button"
                              onClick={() => onChangeBubbleFillOpacity(preset.value)}
                              className={`rounded px-1.5 py-0.5 font-medium transition-colors whitespace-nowrap tabular-nums ${
                                bubbleFillOpacity === preset.value
                                  ? 'bg-slate-800 text-white'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Option 4: Manual White Bucket Fill / Erase Aux Tools */}
                    <div className="space-y-1.5 border-t border-slate-200 pt-2">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-slate-600">
                          手動バケツ補助（断ち切り・修正用）
                        </span>
                        {bubbleBucketTool !== 'none' && (
                          <button
                            type="button"
                            onClick={() => onChangeBubbleBucketTool('none')}
                            className="text-[10px] font-medium text-sky-600 hover:text-sky-800"
                          >
                            ペンに戻る
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={activeLayer.locked}
                          onClick={() =>
                            onChangeBubbleBucketTool(
                              bubbleBucketTool === 'fill_white' ? 'none' : 'fill_white'
                            )
                          }
                          title="クリックした囲み領域を白下地で塗りつぶします（断ち切りフキダシ対応）"
                          className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                            bubbleBucketTool === 'fill_white'
                              ? 'border-sky-600 bg-sky-600 text-white shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <PaintBucket className="h-3 w-3" />
                          <span>白塗りバケツ</span>
                        </button>
                        <button
                          type="button"
                          disabled={activeLayer.locked}
                          onClick={() =>
                            onChangeBubbleBucketTool(
                              bubbleBucketTool === 'erase_white' ? 'none' : 'erase_white'
                            )
                          }
                          title="輪郭線を残したまま、クリックした白下地だけを透明に戻します"
                          className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[10px] font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
                            bubbleBucketTool === 'erase_white'
                              ? 'border-amber-600 bg-amber-600 text-white shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Eraser className="h-3 w-3" />
                          <span>白抜き消し</span>
                        </button>
                      </div>
                      {bubbleBucketTool !== 'none' && (
                        <div className="rounded border border-sky-200 bg-sky-50/70 px-2 py-1 text-[10px] text-sky-900">
                          {bubbleBucketTool === 'fill_white'
                            ? 'キャンバス内の塗りたいフキダシ内側をクリックしてください。'
                            : '白下地を消したいフキダシ内側をクリックしてください（黒線は残ります）。'}
                        </div>
                      )}
                    </div>

                    {/* Quick Pen Shortcut */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onChangeBubbleBucketTool('none');
                          onSelectTool('pen');
                          onSelectPenColor('#1e293b');
                        }}
                        className="rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        黒ペンで描く
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeBubbleBucketTool('none');
                          onChangeBubbleDrawMode('template');
                        }}
                        className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        テンプレート配置へ切替
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* 6 Manga Bubble Shape Selector */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-slate-600">
                          フキダシ形状（ドラッグで配置）
                        </span>
                        <button
                          type="button"
                          disabled={activeLayer.locked}
                          onClick={() => onInsertTemplateBubbleAtCenter(activeBubbleShape)}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
                        >
                          + 中央に配置
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {MANGA_BUBBLE_SHAPES.map((s) => {
                          const selected = activeBubbleShape === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              title={s.label}
                              onClick={() => {
                                onSelectBubbleShape(s.id);
                                if (selectedTemplateBubble) {
                                  onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                    shape: s.id,
                                    hasTail: s.defaultHasTail,
                                  });
                                }
                              }}
                              className={`flex flex-col items-center gap-0.5 rounded-md border px-1.5 py-1.5 text-[10px] font-medium transition-colors ${
                                selected
                                  ? isAdult
                                    ? 'border-rose-500 bg-rose-50/60 text-rose-800'
                                    : 'border-slate-800 bg-slate-900 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <BubbleShapeIcon shape={s.id} />
                              <span className="whitespace-nowrap">{s.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Option 5: Import Script Speeches */}
                    <button
                      type="button"
                      disabled={activeLayer.locked || scriptSpeechCount === 0}
                      onClick={onImportScriptSpeechesToTemplate}
                      title="現在のページの脚本セリフを、編集可能なテンプレートフキダシとして一括取り込みします"
                      className="flex w-full items-center justify-between rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100/80 disabled:opacity-45"
                    >
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                        <span>脚本セリフを取り込む</span>
                      </span>
                      <span className="font-code text-[10px] text-amber-700 tabular-nums">
                        {scriptSpeechCount}件
                      </span>
                    </button>

                    {/* Selected Template Bubble Properties + Option 3 Direct Vertical Text */}
                    {selectedTemplateBubble ? (
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-800">
                            選択中のフキダシ
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectTemplateBubble(null)}
                            className="text-[10px] text-slate-400 hover:text-slate-700"
                          >
                            選択解除
                          </button>
                        </div>

                        {/* Option 3: Direct Vertical Text Input */}
                        <label className="block space-y-1">
                          <span className="text-[10px] font-medium text-slate-600">
                            フキダシ内の縦書きセリフ
                          </span>
                          <textarea
                            rows={3}
                            value={selectedTemplateBubble.text}
                            onChange={(e) =>
                              onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                text: e.target.value,
                              })
                            }
                            placeholder="セリフを直接入力（改行で列区切り）..."
                            className="w-full resize-none rounded border border-slate-200 bg-white px-2 py-1.5 text-xs leading-snug text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                          />
                        </label>

                        {/* Font Size + Bold */}
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex flex-1 items-center gap-1.5 text-[10px] text-slate-600">
                            <span className="whitespace-nowrap">文字</span>
                            <input
                              type="range"
                              min={12}
                              max={32}
                              step={1}
                              value={selectedTemplateBubble.fontSize}
                              onChange={(e) =>
                                onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                  fontSize: Number(e.target.value),
                                })
                              }
                              className="w-full accent-slate-800"
                            />
                            <span className="font-code w-7 text-right font-semibold text-slate-800 tabular-nums">
                              {selectedTemplateBubble.fontSize}
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                bold: !selectedTemplateBubble.bold,
                              })
                            }
                            className={`rounded border px-2 py-0.5 text-[10px] font-bold transition-colors whitespace-nowrap ${
                              selectedTemplateBubble.bold
                                ? 'border-slate-800 bg-slate-800 text-white'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            太字
                          </button>
                        </div>

                        {/* Line Thickness + Tail Toggle */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center rounded border border-slate-200 bg-white p-0.5 text-[10px]">
                            {(
                              [
                                { id: 'thin', label: '細線' },
                                { id: 'normal', label: '標準' },
                                { id: 'thick', label: '太線' },
                              ] as const
                            ).map((sw) => (
                              <button
                                key={sw.id}
                                type="button"
                                onClick={() =>
                                  onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                    strokeWidth: sw.id,
                                  })
                                }
                                className={`rounded px-1.5 py-0.5 font-medium whitespace-nowrap ${
                                  selectedTemplateBubble.strokeWidth === sw.id
                                    ? 'bg-slate-800 text-white'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {sw.label}
                              </button>
                            ))}
                          </div>

                          {selectedTemplateBubble.shape !== 'narration' &&
                            selectedTemplateBubble.shape !== 'flash' && (
                              <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-slate-700 whitespace-nowrap">
                                <input
                                  type="checkbox"
                                  checked={selectedTemplateBubble.hasTail}
                                  onChange={(e) =>
                                    onUpdateTemplateBubble(selectedTemplateBubble.id, {
                                      hasTail: e.target.checked,
                                    })
                                  }
                                />
                                <span>しっぽ</span>
                              </label>
                            )}
                        </div>

                        {/* Rasterize (Hybrid) & Delete Actions */}
                        <div className="flex items-center gap-1.5 border-t border-slate-200 pt-2">
                          <button
                            type="button"
                            disabled={activeLayer.locked}
                            onClick={() => onRasterizeTemplateBubble(selectedTemplateBubble.id)}
                            title="このテンプレートフキダシを手書きレイヤー画像に焼き込み、消しゴムやペンで自由に加工できるようにします"
                            className="flex flex-1 items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Merge className="h-3 w-3" />
                            <span>手書き層へ統合</span>
                          </button>
                          <button
                            type="button"
                            disabled={activeLayer.locked}
                            onClick={() => onDeleteTemplateBubble(selectedTemplateBubble.id)}
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 whitespace-nowrap"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>削除</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-md border border-dashed border-slate-200 bg-slate-50/50 p-2 text-[10px] leading-relaxed text-slate-500">
                        キャンバス上をドラッグしてフキダシを新規作成できます。配置済みのフキダシをクリックすると、移動・リサイズ・しっぽ向き・縦書きセリフ入力ができます。
                      </div>
                    )}

                    {/* Compact Placed Bubbles List on This Layer */}
                    {activeLayerTemplateBubbles.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold text-slate-500">
                          配置済みテンプレート ({activeLayerTemplateBubbles.length})
                        </div>
                        <div className="max-h-32 space-y-1 overflow-y-auto">
                          {activeLayerTemplateBubbles.map((b, idx) => {
                            const shapeMeta = MANGA_BUBBLE_SHAPES.find((s) => s.id === b.shape);
                            const isSel = b.id === selectedTemplateBubbleId;
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => onSelectTemplateBubble(b.id)}
                                className={`flex w-full items-center justify-between gap-2 rounded border px-2 py-1 text-left text-[10px] transition-colors ${
                                  isSel
                                    ? 'border-sky-400 bg-sky-50 font-semibold text-sky-900'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <span className="truncate">
                                  #{idx + 1} {b.text.trim() || `（${shapeMeta?.shortLabel ?? b.shape}）`}
                                </span>
                                <span className="shrink-0 text-[9px] text-slate-400">
                                  {shapeMeta?.shortLabel}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 2. TONE LAYER / MARKER PATTERN PANEL (Option 1) */}
            {(activeLayer.kind === 'tone' || (activeLayer.kind !== 'bubble' && tool === 'marker')) && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                    <Highlighter className="h-3.5 w-3.5 text-slate-600" />
                    <span>スクリーントーンブラシ</span>
                  </span>
                  <span className="text-[10px] text-slate-400">網点・斜線</span>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {MANGA_TONE_PATTERNS.map((p) => {
                    const selected = tonePattern === p.id && tool === 'marker';
                    return (
                      <button
                        key={p.id}
                        type="button"
                        title={p.description}
                        onClick={() => {
                          onSelectTonePattern(p.id);
                          onSelectTool('marker');
                        }}
                        className={`flex items-center gap-2 rounded-md border p-1.5 text-left transition-colors ${
                          selected
                            ? isAdult
                              ? 'border-rose-500 bg-rose-50/50 ring-1 ring-rose-200'
                              : 'border-slate-800 bg-slate-50 ring-1 ring-slate-300'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span
                          style={TONE_PREVIEW_STYLE[p.id]}
                          className="h-6 w-6 shrink-0 rounded-xs border border-slate-300"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-[10px] font-semibold text-slate-800">
                            {p.shortLabel}
                          </div>
                          <div className="truncate text-[9px] text-slate-400">
                            {p.id === 'solid' ? 'グレー' : p.id.startsWith('dot') ? '網点' : '線トーン'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-[10px] text-slate-600">
                  <span className="shrink-0 font-medium">トーン濃さ</span>
                  <input
                    type="range"
                    min={Math.round(MARKER_OPACITY_MIN * 100)}
                    max={Math.round(MARKER_OPACITY_MAX * 100)}
                    step={1}
                    value={Math.round(markerOpacity * 100)}
                    onChange={(e) => {
                      onChangeMarkerOpacity(clampMarkerOpacity(Number(e.target.value) / 100));
                      if (tool !== 'marker') onSelectTool('marker');
                    }}
                    className="w-full accent-slate-800"
                  />
                  <span className="font-code w-8 text-right font-semibold text-slate-800 tabular-nums">
                    {Math.round(markerOpacity * 100)}%
                  </span>
                </label>
              </div>
            )}

            {/* 3. DRAFT LAYER QUICK PRESETS */}
            {activeLayer.kind === 'draft' && (
              <div className="space-y-2 rounded-lg border border-sky-200/80 bg-sky-50/40 p-2.5">
                <div className="text-[11px] font-bold text-sky-900">下書きレイヤー設定</div>
                <p className="text-[10px] leading-relaxed text-sky-800/80">
                  アタリや構図ラフ用です。書き出し・原稿登録・見開き通し読みでは「下書き除外」で一括非表示にできます。
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {[
                    { label: '水色アタリ', color: '#2563eb' },
                    { label: '赤ラフ', color: '#dc2626' },
                    { label: 'グレー鉛筆', color: '#64748b' },
                  ].map((preset) => (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => {
                        onSelectTool('pen');
                        onSelectPenColor(preset.color);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-medium transition-colors ${
                        penColor === preset.color && tool === 'pen'
                          ? 'border-sky-500 bg-white text-sky-900 shadow-2xs'
                          : 'border-sky-200 bg-white/80 text-slate-700 hover:bg-white'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: preset.color }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 4. INK / FREE LAYER QUICK SHORTCUTS */}
            {(activeLayer.kind === 'ink' || activeLayer.kind === 'free') && tool !== 'marker' && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
                <div className="text-[11px] font-bold text-slate-800">
                  {activeLayer.kind === 'ink' ? 'ペン入れ・枠線クイック切替' : 'フリーレイヤー'}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTool('pen');
                      onSelectPenColor('#111827');
                    }}
                    className={`rounded border px-2 py-1 text-[10px] font-medium ${
                      tool === 'pen' && penColor === '#111827'
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    黒ペン
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTool('line');
                      onSelectPenColor('#111827');
                    }}
                    className={`rounded border px-2 py-1 text-[10px] font-medium ${
                      tool === 'line'
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    コマ枠線
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectTool('eraser')}
                    className={`rounded border px-2 py-1 text-[10px] font-medium ${
                      tool === 'eraser'
                        ? 'border-slate-800 bg-slate-800 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    消しゴム
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: 脚本確認（既存のライブ脚本・コマ・セリフ編集パネル）             */}
      {/* =================================================================== */}
      {activeTab === 'script' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-800">
                P{currentPageNumber} 脚本・セリフ連動
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                {currentPage.panels.length}コマ · セリフ {pageStats.totalChars}字
              </div>
            </div>
            <button
              type="button"
              onClick={() => onAddPanel(activePageIndex)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              <Plus className="h-3 w-3" />
              <span>コマ追加</span>
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            {/* Page Note */}
            <label className="block space-y-1">
              <span className="text-[10px] font-medium text-slate-500">
                ページの狙い・めくりメモ
              </span>
              <input
                type="text"
                value={currentPage.note}
                onChange={(e) => onUpdatePageNote(activePageIndex, e.target.value)}
                placeholder="例: 見開きで感情が爆発する引き..."
                className="w-full rounded border border-slate-200 bg-slate-50/70 px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none"
              />
            </label>

            {/* Panels List */}
            {currentPage.panels.map((panel, pIdx) => (
              <div
                key={panel.id}
                className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/40 p-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-code text-[11px] font-bold text-slate-700">
                    コマ {pIdx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => onAddSpeech(activePageIndex, pIdx)}
                    className="text-[10px] font-medium text-slate-500 hover:text-slate-900"
                  >
                    + セリフ
                  </button>
                </div>

                <textarea
                  rows={2}
                  value={panel.visual}
                  onChange={(e) =>
                    onUpdatePanel(activePageIndex, pIdx, { visual: e.target.value })
                  }
                  placeholder="構図・表情・ト書き..."
                  className="w-full resize-none rounded border border-slate-200 bg-white px-2 py-1 text-[11px] leading-snug text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                />

                {panel.speeches.length > 0 && (
                  <div className="space-y-1.5">
                    {panel.speeches.map((sp, sIdx) => (
                      <div
                        key={sp.id}
                        className="space-y-1 rounded border border-slate-200/80 bg-white p-1.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="truncate font-semibold text-slate-700">
                            {sp.speaker || '話者未指定'}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] text-slate-500">
                            {MANGA_SPEECH_TYPE_META[sp.type].label}
                          </span>
                        </div>
                        <textarea
                          rows={2}
                          value={sp.text}
                          onChange={(e) =>
                            onUpdateSpeech(activePageIndex, pIdx, sIdx, {
                              text: e.target.value,
                            })
                          }
                          placeholder="セリフ..."
                          className="w-full resize-none rounded border border-slate-100 bg-slate-50/50 px-1.5 py-1 text-[11px] leading-snug text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {panel.sfx.trim() && (
                  <div className="text-[10px] text-slate-500">
                    <span className="font-semibold text-slate-600">擬音:</span> {panel.sfx}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
