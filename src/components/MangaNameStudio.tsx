import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Eraser,
  ExternalLink,
  FileImage,
  Grid,
  Hand,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Maximize2,
  MessageCircle,
  Minimize2,
  Minus,
  Move,
  Pencil,
  PenTool,
  Plus,
  Printer,
  Send,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ActiveMode,
  CharacterData,
  IdeaNoteData,
  IllustrationAssetData,
  MangaBindingDirection,
  MangaNameBubblePlacement,
  MangaNameBubbleShape,
  MangaNameGuideId,
  MangaNameLayerAsset,
  MangaNameLayerKind,
  MangaNamePageAsset,
  MangaNameTemplateBubble,
  MangaPage,
  MangaPanel,
  MangaSpeech,
  MangaTonePatternId,
  SceneData,
  WorldSettingData,
} from '../types/scenario';
import {
  buildMangaSpreads,
  compileMangaSpeechText,
  countPageStats,
  getMangaPageSideInfo,
} from '../utils/mangaEngine';
import {
  MANGA_NAME_CANVAS_HEIGHT,
  MANGA_NAME_CANVAS_WIDTH,
  MANGA_NAME_GUIDE_TEMPLATES,
  MANGA_NAME_ZOOM_MAX,
  MANGA_NAME_ZOOM_PRESETS,
  MANGA_SPREAD_ZOOM_MAX,
  MANGA_SPREAD_ZOOM_PRESETS,
  buildAutoBubblePlacements,
  buildMangaPageSummaryForIllustration,
  clampMangaNameZoom,
  composeMangaNamePageDataUrl,
  computeMangaNameFitScale,
  computeMangaNameFitWidthScale,
  computeMangaSpreadFitScale,
  computeScaledBubbleStyle,
  convertScriptSpeechesToTemplateBubbles,
  downloadMangaNameContactSheetPng,
  downloadMangaNamePagePng,
  drawMangaNameGuideOverlay,
  getMangaNameForPage,
  stepMangaNameZoom,
  upsertMangaNameForPage,
  type MangaNameZoomMode,
  type MangaSpreadZoomMode,
} from '../utils/mangaNameUtils';
import {
  MANGA_LAYER_KIND_META,
  MANGA_TONE_PATTERNS,
  MAX_MANGA_NAME_LAYERS,
  compositeMangaNameLayersToContext,
  createDefaultMangaNameLayers,
  createMangaNameLayer,
  createTemplateBubble,
  createToneCanvasPattern,
  hasAnyDraftContent,
  hitTestTemplateBubble,
  isCanvasCompletelyBlank,
  renderTemplateBubbleOnCanvas,
  reorderMangaNameLayers,
  resolvePageLayers,
  type ActiveLayerPreviewOverlay,
} from '../utils/mangaNameLayerEngine';
import {
  MangaNameRightSidebar,
  type BubbleDrawMode,
  type MangaNameRightTab,
} from './MangaNameRightSidebar';
import {
  HAND_BUBBLE_FILL_MODE_META,
  applyManualWhiteBucketErase,
  applyManualWhiteBucketFill,
  autoFillEnclosedRegionsOnCanvas,
  commitRealtimeBubbleStroke,
  renderRealtimeBubblePreview,
  type BubbleBucketToolMode,
  type BubbleFillOpacityPreset,
  type BubbleGapCloseLevel,
  type HandBubbleFillMode,
} from '../utils/mangaBubbleFillEngine';
import { compressImageFileToDataUrl, filterReferenceImagesForMode } from '../utils/imageUtils';
import { getVisibleIllustrationImages } from '../utils/illustrationUtils';
import {
  clampMarkerOpacity,
  clearCanvas2D,
  commitOverlayStrokeToMain,
  DEFAULT_MANGA_TONE_OPACITY,
  drawIncrementalSmoothSegment,
  finalizeIncrementalSmoothStroke,
  MARKER_OPACITY_MAX,
  MARKER_OPACITY_MIN,
  renderOverlayMarkerStroke,
  resolveSnappedLineEnd,
  shouldAppendStrokePoint,
  type StrokePoint,
} from '../utils/canvasStrokeEngine';
import {
  DEFAULT_MANGA_NAME_TOOL_SIZES,
  MANGA_NAME_BRUSH_SIZES_STORAGE_KEY,
  MANGA_NAME_TOOL_LABELS,
  clampBrushSizePx,
  loadPersistedToolSizes,
  resolveBrushSizeShortcutDirection,
  savePersistedToolSizes,
  stepBrushSizePx,
  type MangaNameBrushToolKey,
  type MangaNameToolSizeMap,
} from '../utils/brushSizeUtils';
import { BrushSizeControl, CanvasBrushCursorOverlay } from './BrushSizeControl';

export interface MangaNameRegisterPagePayload {
  pageIndex: number;
  pageNumber: number;
  dataUrl: string;
  summary: string;
  existingIllustrationId?: string;
}

interface MangaNameStudioProps {
  scene: SceneData;
  pages: MangaPage[];
  characters: CharacterData[];
  worldSettings: WorldSettingData[];
  ideas: IdeaNoteData[];
  illustrations: IllustrationAssetData[];
  activeMode: ActiveMode;
  binding: MangaBindingDirection;
  startPage: number;
  initialPageIndex?: number;
  initialJumpNonce?: number;
  onUpdateScene: (updated: SceneData) => void;
  onAddPage: (count?: number) => void;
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
  onRegisterNameToIllustrations: (
    scene: SceneData,
    payloads: MangaNameRegisterPagePayload[]
  ) => { createdCount: number; updatedCount: number; firstIllustrationId?: string };
  onOpenIllustration: (illustrationId: string) => void;
}

type StudioMode = 'draw' | 'spread';
type DrawTool = 'pen' | 'marker' | 'line' | 'eraser' | 'hand';

const ZOOM_SESSION_STORAGE_KEY = 'foliocraft_manga_name_zoom_v1';

interface PersistedZoomState {
  drawZoomMode: MangaNameZoomMode;
  drawCustomZoom: number;
  spreadZoomMode: MangaSpreadZoomMode;
  spreadCustomZoom: number;
}

function loadPersistedZoomState(): PersistedZoomState {
  const fallback: PersistedZoomState = {
    drawZoomMode: 'fit',
    drawCustomZoom: 1.0,
    spreadZoomMode: 'fit',
    spreadCustomZoom: 1.0,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(ZOOM_SESSION_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedZoomState>;
    const drawZoomMode: MangaNameZoomMode =
      parsed.drawZoomMode === 'fit' ||
      parsed.drawZoomMode === 'fit-width' ||
      parsed.drawZoomMode === 'custom'
        ? parsed.drawZoomMode
        : 'fit';
    const spreadZoomMode: MangaSpreadZoomMode =
      parsed.spreadZoomMode === 'fit' || parsed.spreadZoomMode === 'custom'
        ? parsed.spreadZoomMode
        : 'fit';
    return {
      drawZoomMode,
      drawCustomZoom:
        typeof parsed.drawCustomZoom === 'number'
          ? clampMangaNameZoom(parsed.drawCustomZoom)
          : 1.0,
      spreadZoomMode,
      spreadCustomZoom:
        typeof parsed.spreadCustomZoom === 'number'
          ? clampMangaNameZoom(parsed.spreadCustomZoom, MANGA_SPREAD_ZOOM_MAX)
          : 1.0,
    };
  } catch {
    return fallback;
  }
}

interface UnderlayItem {
  id: string;
  group: 'idea' | 'illustration' | 'character';
  sourceTitle: string;
  label: string;
  dataUrl: string;
}

const PEN_COLORS = [
  { id: 'ink', label: 'インク黒', value: '#1e293b' },
  { id: 'pencil', label: '鉛筆グレー', value: '#64748b' },
  { id: 'red', label: '赤アタリ', value: '#e11d48' },
  { id: 'blue', label: '青アタリ', value: '#2563eb' },
  { id: 'green', label: '緑メモ', value: '#16a34a' },
] as const;

const MAX_UNDO_STEPS = 20;

export const MangaNameStudio: React.FC<MangaNameStudioProps> = ({
  scene,
  pages,
  characters,
  worldSettings,
  ideas,
  illustrations,
  activeMode,
  binding,
  startPage,
  initialPageIndex,
  initialJumpNonce,
  onUpdateScene,
  onAddPage,
  onUpdatePageNote,
  onAddPanel,
  onUpdatePanel,
  onAddSpeech,
  onUpdateSpeech,
  onRegisterNameToIllustrations,
  onOpenIllustration,
}) => {
  const isAdult = activeMode === 'adult';

  const [studioMode, setStudioMode] = useState<StudioMode>('draw');
  const [activePageIndex, setActivePageIndex] = useState<number>(() =>
    Math.max(0, Math.min(initialPageIndex ?? 0, Math.max(0, pages.length - 1)))
  );
  const [spreadCursor, setSpreadCursor] = useState<number>(0);

  // Drawing tool & multi-layer state (管理案B: per-tool independent integer px)
  const [tool, setTool] = useState<DrawTool>('pen');
  const [lastDrawTool, setLastDrawTool] = useState<MangaNameBrushToolKey>('pen');
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].value);
  const [toolSizes, setToolSizes] = useState<MangaNameToolSizeMap>(() =>
    loadPersistedToolSizes(MANGA_NAME_BRUSH_SIZES_STORAGE_KEY, DEFAULT_MANGA_NAME_TOOL_SIZES)
  );
  const [isCursorInsideCanvas, setIsCursorInsideCanvas] = useState<boolean>(false);
  const [markerOpacity, setMarkerOpacity] = useState<number>(DEFAULT_MANGA_TONE_OPACITY);

  useEffect(() => {
    if (tool !== 'hand') {
      setLastDrawTool(tool);
    }
  }, [tool]);

  const activeDrawToolKey: MangaNameBrushToolKey = tool === 'hand' ? lastDrawTool : tool;
  const currentBrushSizePx = toolSizes[activeDrawToolKey];

  const handleChangeActiveToolSizePx = useCallback(
    (nextPx: number) => {
      const clamped = clampBrushSizePx(nextPx, DEFAULT_MANGA_NAME_TOOL_SIZES[activeDrawToolKey]);
      setToolSizes((prev) => {
        if (prev[activeDrawToolKey] === clamped) return prev;
        const updated = { ...prev, [activeDrawToolKey]: clamped };
        savePersistedToolSizes(MANGA_NAME_BRUSH_SIZES_STORAGE_KEY, updated);
        return updated;
      });
    },
    [activeDrawToolKey]
  );
  const [tonePattern, setTonePattern] = useState<MangaTonePatternId>('dot_medium');
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [showBubbles, setShowBubbles] = useState<boolean>(true);
  const [bubbleMoveMode, setBubbleMoveMode] = useState<boolean>(false);
  const [selectedBubbleId, setSelectedBubbleId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [undoCount, setUndoCount] = useState<number>(0);

  // 配置案B + Option 2 + フキダシ方式② state
  const [rightTab, setRightTab] = useState<MangaNameRightTab>('layers');
  const [showMobileRightDrawer, setShowMobileRightDrawer] = useState<boolean>(false);
  const [layers, setLayers] = useState<MangaNameLayerAsset[]>(() => createDefaultMangaNameLayers());
  const [activeLayerId, setActiveLayerId] = useState<string>('layer_ink');
  const [templateBubbles, setTemplateBubbles] = useState<MangaNameTemplateBubble[]>([]);
  const [bubbleDrawMode, setBubbleDrawMode] = useState<BubbleDrawMode>('template');
  const [activeBubbleShape, setActiveBubbleShape] = useState<MangaNameBubbleShape>('oval');
  const [selectedTemplateBubbleId, setSelectedTemplateBubbleId] = useState<string | null>(null);
  const [draftTemplateRect, setDraftTemplateRect] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  // 方式案③（ハイブリッド）+ Options 1-4: Hand-drawn speech bubble white-fill state
  const [handBubbleFillMode, setHandBubbleFillMode] =
    useState<HandBubbleFillMode>('realtime_pen');
  const [bubbleGapClosePx, setBubbleGapClosePx] = useState<BubbleGapCloseLevel>(8);
  const [bubbleAutoMerge, setBubbleAutoMerge] = useState<boolean>(true);
  const [bubbleFillOpacity, setBubbleFillOpacity] = useState<BubbleFillOpacityPreset>(1);
  const [bubbleBucketTool, setBubbleBucketTool] = useState<BubbleBucketToolMode>('none');

  // Option 2: Tracing underlay state
  const [showUnderlayPicker, setShowUnderlayPicker] = useState<boolean>(false);
  const [underlayGroupFilter, setUnderlayGroupFilter] = useState<'all' | 'idea' | 'illustration' | 'character'>('all');
  const [underlay, setUnderlay] = useState<UnderlayItem | null>(null);
  const [underlayOpacity, setUnderlayOpacity] = useState<number>(35);

  // Menus & Modals (+ Option 4 draft exclusion)
  const [showRegisterMenu, setShowRegisterMenu] = useState<boolean>(false);
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [bakeBubblesOnOutput, setBakeBubblesOnOutput] = useState<boolean>(true);
  const [bakeGuideOnOutput, setBakeGuideOnOutput] = useState<boolean>(false);
  const [excludeDraftOnOutput, setExcludeDraftOnOutput] = useState<boolean>(false);
  const [excludeDraftInSpread, setExcludeDraftInSpread] = useState<boolean>(false);
  const [draftExcludedPageUrls, setDraftExcludedPageUrls] = useState<Record<number, string>>({});
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [printSheetOpen, setPrintSheetOpen] = useState<boolean>(false);
  const [printIncludeNotes, setPrintIncludeNotes] = useState<boolean>(true);
  const [isDraggingExternalImage, setIsDraggingExternalImage] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Zoom & Pan state (方式案① + Options 1-4)
  const initialZoomState = useMemo(() => loadPersistedZoomState(), []);
  const [drawZoomMode, setDrawZoomMode] = useState<MangaNameZoomMode>(
    initialZoomState.drawZoomMode
  );
  const [drawCustomZoom, setDrawCustomZoom] = useState<number>(
    initialZoomState.drawCustomZoom
  );
  const [spreadZoomMode, setSpreadZoomMode] = useState<MangaSpreadZoomMode>(
    initialZoomState.spreadZoomMode
  );
  const [spreadCustomZoom, setSpreadCustomZoom] = useState<number>(
    initialZoomState.spreadCustomZoom
  );
  const [drawViewportSize, setDrawViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [spreadViewportSize, setSpreadViewportSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [showDrawZoomMenu, setShowDrawZoomMenu] = useState<boolean>(false);
  const [showSpreadZoomMenu, setShowSpreadZoomMenu] = useState<boolean>(false);
  const [isSpacePanning, setIsSpacePanning] = useState<boolean>(false);
  const [isPanningDrag, setIsPanningDrag] = useState<boolean>(false);
  const [stylusOnlyMode, setStylusOnlyMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('foliocraft_stylus_only_mode') === '1';
    } catch {
      return false;
    }
  });
  const [isExpandedCanvas, setIsExpandedCanvas] = useState<boolean>(false);
  const pinchStateRef = useRef<{
    startDistance: number;
    startScale: number;
    startCenterX: number;
    startCenterY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);

  const toggleStylusOnlyMode = useCallback(() => {
    setStylusOnlyMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('foliocraft_stylus_only_mode', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Canvas & viewport refs
  const drawCanvasRef = useRef<HTMLCanvasElement>(null);
  const brushCursorRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement>(null);
  const canvasStageRef = useRef<HTMLDivElement>(null);
  const drawViewportRef = useRef<HTMLDivElement>(null);
  const spreadViewportRef = useRef<HTMLDivElement>(null);
  const imageUploadInputRef = useRef<HTMLInputElement>(null);
  const registerMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const underlayMenuRef = useRef<HTMLDivElement>(null);
  const drawZoomMenuRef = useRef<HTMLDivElement>(null);
  const spreadZoomMenuRef = useRef<HTMLDivElement>(null);

  // Multi-layer offscreen canvases & live refs
  const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const layersRef = useRef<MangaNameLayerAsset[]>(layers);
  const templateBubblesRef = useRef<MangaNameTemplateBubble[]>(templateBubbles);
  const activeLayerIdRef = useRef<string>(activeLayerId);
  layersRef.current = layers;
  templateBubblesRef.current = templateBubbles;
  activeLayerIdRef.current = activeLayerId;

  // Stroke / Undo / Pan / Template-Bubble drag refs
  const activeStrokeRef = useRef<{
    pointerId: number;
    layerId: string;
    tool: Exclude<DrawTool, 'hand'>;
    color: string;
    tonePattern: MangaTonePatternId;
    lineWidth: number;
    opacity: number;
    points: StrokePoint[];
    lineStart: StrokePoint | null;
    lastLineEnd: StrokePoint | null;
    bubbleFillMode?: HandBubbleFillMode;
    bubbleAutoMerge?: boolean;
    bubbleFillOpacity?: number;
    bubbleGapClosePx?: number;
  } | null>(null);
  const undoStackRef = useRef<
    Array<
      | { kind: 'raster'; layerId: string; imageData: ImageData }
      | { kind: 'bubbles'; templateBubbles: MangaNameTemplateBubble[] }
      | {
          kind: 'raster_and_bubbles';
          layerId: string;
          imageData: ImageData;
          templateBubbles: MangaNameTemplateBubble[];
        }
    >
  >([]);
  const lastLoadedDataUrlRef = useRef<string | null>(null);
  const panStateRef = useRef<{
    viewport: HTMLDivElement;
    pointerId: number;
    startX: number;
    startY: number;
    startScrollLeft: number;
    startScrollTop: number;
  } | null>(null);
  const draggingBubbleRef = useRef<{
    id: string;
    panelIndex: number;
    speechIndex: number;
    pointerId: number;
  } | null>(null);
  const templateDragRef = useRef<
    | {
        mode: 'create';
        pointerId: number;
        layerId: string;
        startX: number;
        startY: number;
        currX: number;
        currY: number;
      }
    | {
        mode: 'move';
        pointerId: number;
        bubbleId: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origTailX: number;
        origTailY: number;
        moved: boolean;
      }
    | {
        mode: 'resize';
        pointerId: number;
        bubbleId: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
      }
    | {
        mode: 'tail';
        pointerId: number;
        bubbleId: string;
      }
    | null
  >(null);

  // Persist zoom state in sessionStorage (Option 4)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload: PersistedZoomState = {
        drawZoomMode,
        drawCustomZoom,
        spreadZoomMode,
        spreadCustomZoom,
      };
      window.sessionStorage.setItem(ZOOM_SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [drawZoomMode, drawCustomZoom, spreadZoomMode, spreadCustomZoom]);

  // Measure viewports via ResizeObserver for accurate auto-fit (方式案①)
  useEffect(() => {
    const el = studioMode === 'draw' ? drawViewportRef.current : spreadViewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const next = { width: el.clientWidth, height: el.clientHeight };
      if (studioMode === 'draw') {
        setDrawViewportSize((prev) =>
          prev.width === next.width && prev.height === next.height ? prev : next
        );
      } else {
        setSpreadViewportSize((prev) =>
          prev.width === next.width && prev.height === next.height ? prev : next
        );
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }

    const observer = new ResizeObserver(() => updateSize());
    observer.observe(el);
    return () => observer.disconnect();
  }, [studioMode]);

  const drawEffectiveScale = useMemo(() => {
    if (drawZoomMode === 'fit') {
      return computeMangaNameFitScale(drawViewportSize.width, drawViewportSize.height);
    }
    if (drawZoomMode === 'fit-width') {
      return computeMangaNameFitWidthScale(drawViewportSize.width);
    }
    return clampMangaNameZoom(drawCustomZoom, MANGA_NAME_ZOOM_MAX);
  }, [drawZoomMode, drawCustomZoom, drawViewportSize.width, drawViewportSize.height]);

  const spreadEffectiveScale = useMemo(() => {
    if (spreadZoomMode === 'fit') {
      return computeMangaSpreadFitScale(spreadViewportSize.width, spreadViewportSize.height);
    }
    return clampMangaNameZoom(spreadCustomZoom, MANGA_SPREAD_ZOOM_MAX);
  }, [spreadZoomMode, spreadCustomZoom, spreadViewportSize.width, spreadViewportSize.height]);

  const drawZoomPercent = Math.round(drawEffectiveScale * 100);
  const spreadZoomPercent = Math.round(spreadEffectiveScale * 100);
  const paperWidthPx = Math.round(MANGA_NAME_CANVAS_WIDTH * drawEffectiveScale);
  const paperHeightPx = Math.round(MANGA_NAME_CANVAS_HEIGHT * drawEffectiveScale);
  const spreadPageWidthPx = Math.round(MANGA_NAME_CANVAS_WIDTH * spreadEffectiveScale);
  const spreadPageHeightPx = Math.round(MANGA_NAME_CANVAS_HEIGHT * spreadEffectiveScale);

  const isHandPanActive = studioMode === 'draw' && (tool === 'hand' || isSpacePanning);

  const applyDrawCustomZoom = useCallback(
    (nextScale: number, anchorClient?: { x: number; y: number }) => {
      const clamped = clampMangaNameZoom(nextScale, MANGA_NAME_ZOOM_MAX);
      const vp = drawViewportRef.current;
      const prevScale = drawEffectiveScale;

      if (vp && anchorClient && prevScale > 0) {
        const rect = vp.getBoundingClientRect();
        const offsetX = anchorClient.x - rect.left;
        const offsetY = anchorClient.y - rect.top;
        const contentX = vp.scrollLeft + offsetX;
        const contentY = vp.scrollTop + offsetY;
        const ratio = clamped / prevScale;
        setDrawZoomMode('custom');
        setDrawCustomZoom(clamped);
        requestAnimationFrame(() => {
          vp.scrollLeft = Math.max(0, contentX * ratio - offsetX);
          vp.scrollTop = Math.max(0, contentY * ratio - offsetY);
        });
      } else {
        setDrawZoomMode('custom');
        setDrawCustomZoom(clamped);
      }
    },
    [drawEffectiveScale]
  );

  const applySpreadCustomZoom = useCallback(
    (nextScale: number, anchorClient?: { x: number; y: number }) => {
      const clamped = clampMangaNameZoom(nextScale, MANGA_SPREAD_ZOOM_MAX);
      const vp = spreadViewportRef.current;
      const prevScale = spreadEffectiveScale;

      if (vp && anchorClient && prevScale > 0) {
        const rect = vp.getBoundingClientRect();
        const offsetX = anchorClient.x - rect.left;
        const offsetY = anchorClient.y - rect.top;
        const contentX = vp.scrollLeft + offsetX;
        const contentY = vp.scrollTop + offsetY;
        const ratio = clamped / prevScale;
        setSpreadZoomMode('custom');
        setSpreadCustomZoom(clamped);
        requestAnimationFrame(() => {
          vp.scrollLeft = Math.max(0, contentX * ratio - offsetX);
          vp.scrollTop = Math.max(0, contentY * ratio - offsetY);
        });
      } else {
        setSpreadZoomMode('custom');
        setSpreadCustomZoom(clamped);
      }
    },
    [spreadEffectiveScale]
  );

  const handleStepDrawZoom = useCallback(
    (dir: 1 | -1) => {
      const next = stepMangaNameZoom(drawEffectiveScale, dir, MANGA_NAME_ZOOM_PRESETS);
      applyDrawCustomZoom(next);
    },
    [drawEffectiveScale, applyDrawCustomZoom]
  );

  const handleStepSpreadZoom = useCallback(
    (dir: 1 | -1) => {
      const next = stepMangaNameZoom(spreadEffectiveScale, dir, MANGA_SPREAD_ZOOM_PRESETS);
      applySpreadCustomZoom(next);
    },
    [spreadEffectiveScale, applySpreadCustomZoom]
  );

  // Option 3: Ctrl/Cmd + Wheel smooth cursor-anchored zoom on active viewport
  useEffect(() => {
    const vp = studioMode === 'draw' ? drawViewportRef.current : spreadViewportRef.current;
    if (!vp) return;

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const dir: 1 | -1 = e.deltaY < 0 ? 1 : -1;
      const factor = dir === 1 ? 1.15 : 1 / 1.15;
      if (studioMode === 'draw') {
        applyDrawCustomZoom(drawEffectiveScale * factor, { x: e.clientX, y: e.clientY });
      } else {
        applySpreadCustomZoom(spreadEffectiveScale * factor, { x: e.clientX, y: e.clientY });
      }
    };

    vp.addEventListener('wheel', handleWheel, { passive: false });
    return () => vp.removeEventListener('wheel', handleWheel);
  }, [
    studioMode,
    drawEffectiveScale,
    spreadEffectiveScale,
    applyDrawCustomZoom,
    applySpreadCustomZoom,
  ]);

  // Option 2: Viewport hand-pan pointer handlers (draw & spread) + Touch 2-finger pinch zoom
  const handleViewportPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    allowPan: boolean
  ) => {
    // Allow pan via middle-mouse button anytime, left-click when hand tool / Space pan is active,
    // or 1-finger touch when Apple Pencil stylus-only palm-rejection mode is enabled.
    const isMiddleButton = e.button === 1;
    const isStylusTouchPan = stylusOnlyMode && e.pointerType === 'touch';
    const isPrimaryPan = e.button === 0 && (allowPan || isStylusTouchPan);
    if (!isMiddleButton && !isPrimaryPan) return;

    const vp = e.currentTarget;
    e.preventDefault();
    try {
      vp.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture error
    }
    panStateRef.current = {
      viewport: vp,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startScrollLeft: vp.scrollLeft,
      startScrollTop: vp.scrollTop,
    };
    setIsPanningDrag(true);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    pan.viewport.scrollLeft = pan.startScrollLeft - dx;
    pan.viewport.scrollTop = pan.startScrollTop - dy;
  };

  const handleViewportPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    if (pan.viewport.hasPointerCapture(e.pointerId)) {
      pan.viewport.releasePointerCapture(e.pointerId);
    }
    panStateRef.current = null;
    setIsPanningDrag(false);
  };

  const handleDrawViewportTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2) return;
    const vp = drawViewportRef.current;
    if (!vp) return;
    const [t1, t2] = [e.touches[0], e.touches[1]];
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    if (dist < 10) return;
    // Cancel single-finger pan when switching to 2-finger pinch
    panStateRef.current = null;
    setIsPanningDrag(false);
    pinchStateRef.current = {
      startDistance: dist,
      startScale: drawEffectiveScale,
      startCenterX: (t1.clientX + t2.clientX) / 2,
      startCenterY: (t1.clientY + t2.clientY) / 2,
      startScrollLeft: vp.scrollLeft,
      startScrollTop: vp.scrollTop,
    };
  };

  const handleDrawViewportTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const pinch = pinchStateRef.current;
    if (!pinch || e.touches.length !== 2) return;
    const [t1, t2] = [e.touches[0], e.touches[1]];
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    if (dist < 10) return;
    const centerX = (t1.clientX + t2.clientX) / 2;
    const centerY = (t1.clientY + t2.clientY) / 2;
    const nextScale = pinch.startScale * (dist / pinch.startDistance);
    applyDrawCustomZoom(nextScale, { x: centerX, y: centerY });
  };

  const handleDrawViewportTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStateRef.current = null;
    }
  };

  // Sync external jump requests (e.g., from Daiwari thumbnail or Idea promote)
  useEffect(() => {
    if (typeof initialPageIndex === 'number' && initialPageIndex >= 0) {
      setActivePageIndex(Math.min(initialPageIndex, Math.max(0, pages.length - 1)));
      setStudioMode('draw');
    }
  }, [initialPageIndex, initialJumpNonce, pages.length]);

  // Clamp activePageIndex if pages shrink
  useEffect(() => {
    if (activePageIndex >= pages.length) {
      setActivePageIndex(Math.max(0, pages.length - 1));
    }
  }, [activePageIndex, pages.length]);

  // Close menus on outside click
  useEffect(() => {
    if (
      !showRegisterMenu &&
      !showExportMenu &&
      !showUnderlayPicker &&
      !showDrawZoomMenu &&
      !showSpreadZoomMenu
    ) {
      return;
    }
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showRegisterMenu && registerMenuRef.current && !registerMenuRef.current.contains(target)) {
        setShowRegisterMenu(false);
      }
      if (showExportMenu && exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setShowExportMenu(false);
      }
      if (showUnderlayPicker && underlayMenuRef.current && !underlayMenuRef.current.contains(target)) {
        setShowUnderlayPicker(false);
      }
      if (showDrawZoomMenu && drawZoomMenuRef.current && !drawZoomMenuRef.current.contains(target)) {
        setShowDrawZoomMenu(false);
      }
      if (showSpreadZoomMenu && spreadZoomMenuRef.current && !spreadZoomMenuRef.current.contains(target)) {
        setShowSpreadZoomMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showRegisterMenu, showExportMenu, showUnderlayPicker, showDrawZoomMenu, showSpreadZoomMenu]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const currentPage = pages[activePageIndex] ?? pages[0];
  const currentPageNumber = startPage + activePageIndex;
  const currentSideInfo = useMemo(
    () => getMangaPageSideInfo(currentPageNumber, binding),
    [currentPageNumber, binding]
  );
  const currentNameAsset = useMemo(
    () => getMangaNameForPage(scene, activePageIndex),
    [scene, activePageIndex]
  );
  const currentGuideId: MangaNameGuideId = currentNameAsset?.guideTemplate ?? 'grid_5';

  const linkedIllustration = useMemo(() => {
    if (!currentNameAsset?.linkedIllustrationId) return undefined;
    return illustrations.find((it) => it.id === currentNameAsset.linkedIllustrationId);
  }, [currentNameAsset?.linkedIllustrationId, illustrations]);

  const spreads = useMemo(
    () => buildMangaSpreads(pages, startPage, binding),
    [pages, startPage, binding]
  );

  // Keep spreadCursor valid
  useEffect(() => {
    if (spreadCursor >= spreads.length) {
      setSpreadCursor(Math.max(0, spreads.length - 1));
    }
  }, [spreadCursor, spreads.length]);

  // Sync spreadCursor when switching into spread mode
  const openSpreadMode = () => {
    const idx = spreads.findIndex(
      (s) => s.left?.pageIndex === activePageIndex || s.right?.pageIndex === activePageIndex
    );
    if (idx >= 0) setSpreadCursor(idx);
    setStudioMode('spread');
  };

  // Option 3: Active page bubbles (auto-placed + manual overrides)
  const activeBubbles = useMemo(() => {
    if (!currentPage) return [];
    return buildAutoBubblePlacements(
      currentPage,
      binding,
      currentGuideId,
      currentNameAsset?.bubbles
    );
  }, [currentPage, binding, currentGuideId, currentNameAsset?.bubbles]);

  // Option 2: Available underlay images from ideas / illustrations / characters
  const underlayItems = useMemo<UnderlayItem[]>(() => {
    const list: UnderlayItem[] = [];
    for (const idea of ideas) {
      const imgs = filterReferenceImagesForMode(idea.images, activeMode);
      imgs.forEach((img) => {
        list.push({
          id: `idea_${idea.id}_${img.id}`,
          group: 'idea',
          sourceTitle: idea.title || '無題のアイディア',
          label: img.label || 'アイディア画像',
          dataUrl: img.dataUrl,
        });
      });
    }
    for (const it of illustrations) {
      const imgs = getVisibleIllustrationImages(it, activeMode);
      imgs.forEach((img) => {
        list.push({
          id: `illust_${it.id}_${img.id}`,
          group: 'illustration',
          sourceTitle: it.title || '無題のイラスト',
          label: img.label || 'イラスト画像',
          dataUrl: img.dataUrl,
        });
      });
    }
    for (const ch of characters) {
      const imgs = filterReferenceImagesForMode(ch.images, activeMode);
      imgs.forEach((img) => {
        list.push({
          id: `char_${ch.id}_${img.id}`,
          group: 'character',
          sourceTitle: ch.common.name || ch.shortName,
          label: img.label || '設定画',
          dataUrl: img.dataUrl,
        });
      });
    }
    return list;
  }, [ideas, illustrations, characters, activeMode]);

  const filteredUnderlayItems = useMemo(
    () =>
      underlayGroupFilter === 'all'
        ? underlayItems
        : underlayItems.filter((u) => u.group === underlayGroupFilter),
    [underlayItems, underlayGroupFilter]
  );

  // Count pages that have drawing data (flattened, layered, or template bubbles)
  const drawnPageCount = useMemo(
    () =>
      (scene.mangaNamePages ?? []).filter(
        (p) =>
          Boolean(p.dataUrl) ||
          Boolean(p.templateBubbles?.length) ||
          Boolean(p.layers?.some((l) => Boolean(l.dataUrl)))
      ).length,
    [scene.mangaNamePages]
  );

  // Active layer helper & template bubble interactive mode flag
  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? layers[layers.length - 1],
    [layers, activeLayerId]
  );

  const isTemplateBubbleInteractive =
    studioMode === 'draw' &&
    activeLayer?.kind === 'bubble' &&
    bubbleDrawMode === 'template' &&
    !bubbleMoveMode &&
    !isHandPanActive;

  const isBubbleHandMode =
    studioMode === 'draw' &&
    activeLayer?.kind === 'bubble' &&
    bubbleDrawMode === 'hand' &&
    !bubbleMoveMode &&
    !isHandPanActive;

  const activeBubbleBucketTool: BubbleBucketToolMode = isBubbleHandMode
    ? bubbleBucketTool
    : 'none';

  // Helper to commit partial changes to current page's MangaNamePageAsset
  const commitNameAssetPatch = useCallback(
    (patch: Partial<MangaNamePageAsset>, targetPageIndex = activePageIndex) => {
      const existing = getMangaNameForPage(scene, targetPageIndex);
      const nextAsset: MangaNamePageAsset = {
        pageIndex: targetPageIndex,
        dataUrl: existing?.dataUrl ?? '',
        width: existing?.width ?? MANGA_NAME_CANVAS_WIDTH,
        height: existing?.height ?? MANGA_NAME_CANVAS_HEIGHT,
        guideTemplate: existing?.guideTemplate ?? 'grid_5',
        bubbles: existing?.bubbles,
        layers: existing?.layers,
        templateBubbles: existing?.templateBubbles,
        linkedIllustrationId: existing?.linkedIllustrationId,
        ...patch,
      };
      const nextList = upsertMangaNameForPage(scene.mangaNamePages, nextAsset);
      onUpdateScene({
        ...scene,
        mangaNamePages: nextList,
      });
    },
    [scene, activePageIndex, onUpdateScene]
  );

  // Offscreen canvas helper per layer
  const ensureOffscreenLayerCanvas = useCallback((layerId: string): HTMLCanvasElement => {
    let c = layerCanvasesRef.current.get(layerId);
    if (!c) {
      c = document.createElement('canvas');
      c.width = MANGA_NAME_CANVAS_WIDTH;
      c.height = MANGA_NAME_CANVAS_HEIGHT;
      layerCanvasesRef.current.set(layerId, c);
    }
    return c;
  }, []);

  // Re-composite visible layers + template bubbles + optional live stroke preview onto display canvas
  const redrawCompositeCanvas = useCallback(
    (
      overrideLayers?: readonly MangaNameLayerAsset[],
      overrideBubbles?: readonly MangaNameTemplateBubble[],
      activePreview?: ActiveLayerPreviewOverlay | null
    ) => {
      const canvas = drawCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      compositeMangaNameLayersToContext({
        ctx,
        width: MANGA_NAME_CANVAS_WIDTH,
        height: MANGA_NAME_CANVAS_HEIGHT,
        layers: overrideLayers ?? layersRef.current,
        layerSources: layerCanvasesRef.current,
        templateBubbles: overrideBubbles ?? templateBubblesRef.current,
        excludeDraft: false,
        fillWhiteBackground: false,
        activePreview: activePreview ?? null,
      });
    },
    []
  );

  // Build asset fingerprint to detect external page changes without re-hydrating own saves
  const buildAssetLoadKey = useCallback(
    (sceneId: string, pageIdx: number, asset?: MangaNamePageAsset): string => {
      const d = asset?.dataUrl ?? '';
      const lSig = (asset?.layers ?? [])
        .map((l) => `${l.id}:${l.visible ? 1 : 0}:${l.opacity}:${l.blendMode}:${l.dataUrl.length}`)
        .join('|');
      const bSig = (asset?.templateBubbles ?? []).length;
      return `${sceneId}:${pageIdx}:${d.length}:${d.slice(-16)}:${lSig}:${bSig}`;
    },
    []
  );

  // Persist current multi-layer state + flattened composite to scene.mangaNamePages
  const persistLayeredPageToScene = useCallback(
    (opts?: {
      nextLayers?: MangaNameLayerAsset[];
      nextTemplateBubbles?: MangaNameTemplateBubble[];
      dirtyLayerIds?: string[];
    }) => {
      const baseLayers = opts?.nextLayers ?? layersRef.current;
      const baseBubbles = opts?.nextTemplateBubbles ?? templateBubblesRef.current;
      const dirtySet = new Set(opts?.dirtyLayerIds ?? []);

      const updatedLayers = baseLayers.map((layer) => {
        if (!dirtySet.has(layer.id)) return layer;
        const off = layerCanvasesRef.current.get(layer.id);
        if (!off || isCanvasCompletelyBlank(off)) {
          return { ...layer, dataUrl: '' };
        }
        return { ...layer, dataUrl: off.toDataURL('image/webp', 0.86) };
      });

      layersRef.current = updatedLayers;
      templateBubblesRef.current = baseBubbles;
      setLayers(updatedLayers);
      setTemplateBubbles(baseBubbles);

      redrawCompositeCanvas(updatedLayers, baseBubbles, null);

      const hasAnyVisibleContent =
        updatedLayers.some((l) => l.visible && Boolean(l.dataUrl)) ||
        baseBubbles.some((b) => updatedLayers.find((l) => l.id === b.layerId)?.visible);

      const displayCanvas = drawCanvasRef.current;
      const flattenedDataUrl =
        hasAnyVisibleContent && displayCanvas ? displayCanvas.toDataURL('image/webp', 0.86) : '';

      const nextPatch: Partial<MangaNamePageAsset> = {
        dataUrl: flattenedDataUrl,
        width: MANGA_NAME_CANVAS_WIDTH,
        height: MANGA_NAME_CANVAS_HEIGHT,
        layers: updatedLayers,
        templateBubbles: baseBubbles.length > 0 ? baseBubbles : undefined,
      };

      const simulatedAsset: MangaNamePageAsset = {
        pageIndex: activePageIndex,
        dataUrl: flattenedDataUrl,
        layers: updatedLayers,
        templateBubbles: baseBubbles.length > 0 ? baseBubbles : undefined,
      };
      lastLoadedDataUrlRef.current = buildAssetLoadKey(
        scene.sceneId,
        activePageIndex,
        simulatedAsset
      );

      commitNameAssetPatch(nextPatch);
    },
    [
      scene.sceneId,
      activePageIndex,
      buildAssetLoadKey,
      commitNameAssetPatch,
      redrawCompositeCanvas,
    ]
  );

  // Render guide overlay canvas
  useEffect(() => {
    const canvas = guideCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
    if (!showGuide) return;
    drawMangaNameGuideOverlay(
      ctx,
      MANGA_NAME_CANVAS_WIDTH,
      MANGA_NAME_CANVAS_HEIGHT,
      currentGuideId,
      binding
    );
  }, [showGuide, currentGuideId, binding, studioMode]);

  // Hydrate current page's multi-layer offscreen canvases when switching pages/scene/mode
  useEffect(() => {
    if (studioMode !== 'draw') return;
    const loadKey = buildAssetLoadKey(scene.sceneId, activePageIndex, currentNameAsset);
    if (lastLoadedDataUrlRef.current === loadKey) return;
    lastLoadedDataUrlRef.current = loadKey;

    activeStrokeRef.current = null;
    templateDragRef.current = null;
    clearCanvas2D(previewCanvasRef.current);
    undoStackRef.current = [];
    setUndoCount(0);
    setConfirmClear(false);
    setSelectedBubbleId(null);
    setSelectedTemplateBubbleId(null);
    setDraftTemplateRect(null);

    const hydratedLayers = resolvePageLayers(currentNameAsset);
    const hydratedBubbles = currentNameAsset?.templateBubbles ?? [];

    layersRef.current = hydratedLayers;
    templateBubblesRef.current = hydratedBubbles;
    setLayers(hydratedLayers);
    setTemplateBubbles(hydratedBubbles);

    // Keep currently active layer ID if present on the new page, else prefer ink layer
    const nextActiveId = hydratedLayers.some((l) => l.id === activeLayerIdRef.current)
      ? activeLayerIdRef.current
      : hydratedLayers.find((l) => l.kind === 'ink')?.id ??
        hydratedLayers[hydratedLayers.length - 1]?.id ??
        'layer_ink';
    activeLayerIdRef.current = nextActiveId;
    setActiveLayerId(nextActiveId);

    // Rebuild offscreen canvases for this page
    const nextMap = new Map<string, HTMLCanvasElement>();
    hydratedLayers.forEach((layer) => {
      const c = document.createElement('canvas');
      c.width = MANGA_NAME_CANVAS_WIDTH;
      c.height = MANGA_NAME_CANVAS_HEIGHT;
      nextMap.set(layer.id, c);
    });
    layerCanvasesRef.current = nextMap;

    // Immediately draw (handles blank layers + template bubbles synchronously)
    redrawCompositeCanvas(hydratedLayers, hydratedBubbles, null);

    let cancelled = false;
    const layersWithImages = hydratedLayers.filter((l) => Boolean(l.dataUrl));
    if (layersWithImages.length === 0) return;

    Promise.all(
      layersWithImages.map(
        (layer) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              if (cancelled) {
                resolve();
                return;
              }
              const off = nextMap.get(layer.id);
              const offCtx = off?.getContext('2d');
              if (offCtx) {
                offCtx.clearRect(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
                const scale = Math.min(
                  MANGA_NAME_CANVAS_WIDTH / img.naturalWidth,
                  MANGA_NAME_CANVAS_HEIGHT / img.naturalHeight
                );
                const drawW = img.naturalWidth * scale;
                const drawH = img.naturalHeight * scale;
                offCtx.drawImage(
                  img,
                  (MANGA_NAME_CANVAS_WIDTH - drawW) / 2,
                  (MANGA_NAME_CANVAS_HEIGHT - drawH) / 2,
                  drawW,
                  drawH
                );
              }
              resolve();
            };
            img.onerror = () => resolve();
            img.src = layer.dataUrl;
          })
      )
    ).then(() => {
      if (!cancelled) {
        redrawCompositeCanvas(hydratedLayers, hydratedBubbles, null);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    scene.sceneId,
    activePageIndex,
    currentNameAsset,
    studioMode,
    buildAssetLoadKey,
    redrawCompositeCanvas,
  ]);

  // Option 4: Compute cached draft-excluded page previews for Spread Reader & Print Sheet
  useEffect(() => {
    if (!excludeDraftInSpread || (studioMode !== 'spread' && !printSheetOpen)) return;
    let cancelled = false;

    const computeDraftFreePages = async () => {
      const nextUrls: Record<number, string> = {};
      for (let idx = 0; idx < pages.length; idx++) {
        const asset = getMangaNameForPage(scene, idx);
        if (!asset || !hasAnyDraftContent(asset)) continue;
        try {
          const composed = await composeMangaNamePageDataUrl(
            {
              page: pages[idx],
              pageNumber: startPage + idx,
              nameAsset: asset,
              binding,
              characters,
              worldSettings,
              activeMode,
              includeGuide: false,
              includeBubbles: false,
              excludeDraft: true,
              includePageNumber: false,
            },
            'image/webp'
          );
          if (!cancelled) {
            nextUrls[idx] = composed;
          }
        } catch {
          // Ignore failed page preview
        }
      }
      if (!cancelled) {
        setDraftExcludedPageUrls(nextUrls);
      }
    };

    void computeDraftFreePages();
    return () => {
      cancelled = true;
    };
  }, [
    excludeDraftInSpread,
    studioMode,
    printSheetOpen,
    pages,
    scene,
    startPage,
    binding,
    characters,
    worldSettings,
    activeMode,
  ]);

  // Unified Undo Snapshot Helpers
  const pushRasterUndoSnapshot = useCallback(
    (layerId: string) => {
      const off = ensureOffscreenLayerCanvas(layerId);
      const ctx = off.getContext('2d');
      if (!ctx) return;
      const snap = ctx.getImageData(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
      undoStackRef.current.push({ kind: 'raster', layerId, imageData: snap });
      if (undoStackRef.current.length > MAX_UNDO_STEPS) {
        undoStackRef.current.shift();
      }
      setUndoCount(undoStackRef.current.length);
    },
    [ensureOffscreenLayerCanvas]
  );

  const pushBubblesUndoSnapshot = useCallback(() => {
    undoStackRef.current.push({
      kind: 'bubbles',
      templateBubbles: templateBubblesRef.current.map((b) => ({ ...b })),
    });
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setUndoCount(undoStackRef.current.length);
  }, []);

  const pushRasterAndBubblesUndoSnapshot = useCallback(
    (layerId: string) => {
      const off = ensureOffscreenLayerCanvas(layerId);
      const ctx = off.getContext('2d');
      if (!ctx) return;
      const snap = ctx.getImageData(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
      undoStackRef.current.push({
        kind: 'raster_and_bubbles',
        layerId,
        imageData: snap,
        templateBubbles: templateBubblesRef.current.map((b) => ({ ...b })),
      });
      if (undoStackRef.current.length > MAX_UNDO_STEPS) {
        undoStackRef.current.shift();
      }
      setUndoCount(undoStackRef.current.length);
    },
    [ensureOffscreenLayerCanvas]
  );

  const handleUndo = useCallback(() => {
    activeStrokeRef.current = null;
    templateDragRef.current = null;
    clearCanvas2D(previewCanvasRef.current);
    if (undoStackRef.current.length === 0) return;

    const entry = undoStackRef.current.pop();
    if (!entry) return;
    setUndoCount(undoStackRef.current.length);

    if (entry.kind === 'raster') {
      const off = ensureOffscreenLayerCanvas(entry.layerId);
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.putImageData(entry.imageData, 0, 0);
      }
      persistLayeredPageToScene({ dirtyLayerIds: [entry.layerId] });
    } else if (entry.kind === 'bubbles') {
      persistLayeredPageToScene({ nextTemplateBubbles: entry.templateBubbles });
    } else {
      const off = ensureOffscreenLayerCanvas(entry.layerId);
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.putImageData(entry.imageData, 0, 0);
      }
      persistLayeredPageToScene({
        nextTemplateBubbles: entry.templateBubbles,
        dirtyLayerIds: [entry.layerId],
      });
    }
  }, [ensureOffscreenLayerCanvas, persistLayeredPageToScene]);

  // Guard helper to verify active layer is editable
  const ensureActiveLayerEditable = useCallback((): MangaNameLayerAsset | null => {
    const target =
      layersRef.current.find((l) => l.id === activeLayerIdRef.current) ??
      layersRef.current[layersRef.current.length - 1];
    if (!target) return null;
    if (target.locked) {
      showToast(`「${target.name}」はロックされています。右パネルでロックを解除してください。`);
      return null;
    }
    if (!target.visible) {
      showToast(`「${target.name}」は非表示です。目のアイコンで表示をオンにしてください。`);
      return null;
    }
    return target;
  }, [showToast]);

  // Layer Management Handlers (Option 2)
  const handleSelectLayer = useCallback((layerId: string) => {
    activeLayerIdRef.current = layerId;
    setActiveLayerId(layerId);
    setSelectedTemplateBubbleId(null);
    setBubbleBucketTool('none');
    const chosen = layersRef.current.find((l) => l.id === layerId);
    if (chosen?.kind === 'tone') {
      setTool('marker');
    } else if (chosen?.kind === 'draft' && tool === 'eraser') {
      setTool('pen');
    }
  }, [tool]);

  const handleAddLayer = useCallback(
    (kind: MangaNameLayerKind) => {
      if (layersRef.current.length >= MAX_MANGA_NAME_LAYERS) {
        showToast(`レイヤーは最大 ${MAX_MANGA_NAME_LAYERS} 枚まで追加できます。`);
        return;
      }
      const sameKindCount = layersRef.current.filter((l) => l.kind === kind).length;
      const baseName = MANGA_LAYER_KIND_META[kind].defaultName;
      const name = sameKindCount > 0 ? `${baseName} ${sameKindCount + 1}` : baseName;
      const created = createMangaNameLayer(kind, { name });
      ensureOffscreenLayerCanvas(created.id);

      // Insert right above the currently active layer
      const activeIdx = layersRef.current.findIndex((l) => l.id === activeLayerIdRef.current);
      const nextLayers = [...layersRef.current];
      const insertAt = activeIdx >= 0 ? activeIdx + 1 : nextLayers.length;
      nextLayers.splice(insertAt, 0, created);

      activeLayerIdRef.current = created.id;
      setActiveLayerId(created.id);
      if (kind === 'tone') setTool('marker');
      persistLayeredPageToScene({ nextLayers });
      showToast(`レイヤー「${created.name}」を追加しました。`);
    },
    [ensureOffscreenLayerCanvas, persistLayeredPageToScene, showToast]
  );

  const handleDeleteLayer = useCallback(
    (layerId: string) => {
      if (layersRef.current.length <= 1) {
        showToast('最後の1枚のレイヤーは削除できません。');
        return;
      }
      const target = layersRef.current.find((l) => l.id === layerId);
      const nextLayers = layersRef.current.filter((l) => l.id !== layerId);
      const nextBubbles = templateBubblesRef.current.filter((b) => b.layerId !== layerId);
      layerCanvasesRef.current.delete(layerId);

      if (activeLayerIdRef.current === layerId) {
        const fallbackId = nextLayers[nextLayers.length - 1].id;
        activeLayerIdRef.current = fallbackId;
        setActiveLayerId(fallbackId);
      }
      if (selectedTemplateBubbleId && !nextBubbles.some((b) => b.id === selectedTemplateBubbleId)) {
        setSelectedTemplateBubbleId(null);
      }

      persistLayeredPageToScene({ nextLayers, nextTemplateBubbles: nextBubbles });
      if (target) showToast(`レイヤー「${target.name}」を削除しました。`);
    },
    [persistLayeredPageToScene, selectedTemplateBubbleId, showToast]
  );

  const handleUpdateLayerMeta = useCallback(
    (
      layerId: string,
      patch: Partial<
        Pick<MangaNameLayerAsset, 'name' | 'visible' | 'locked' | 'opacity' | 'blendMode'>
      >
    ) => {
      const nextLayers = layersRef.current.map((l) =>
        l.id === layerId ? { ...l, ...patch } : l
      );
      persistLayeredPageToScene({ nextLayers });
    },
    [persistLayeredPageToScene]
  );

  const handleReorderLayer = useCallback(
    (sourceId: string, targetId: string, dropPosition: 'above' | 'below') => {
      const nextLayers = reorderMangaNameLayers(
        layersRef.current,
        sourceId,
        targetId,
        dropPosition
      );
      persistLayeredPageToScene({ nextLayers });
    },
    [persistLayeredPageToScene]
  );

  const handleClearCanvas = useCallback(() => {
    activeStrokeRef.current = null;
    clearCanvas2D(previewCanvasRef.current);
    const target = ensureActiveLayerEditable();
    if (!target) {
      setConfirmClear(false);
      return;
    }
    const off = ensureOffscreenLayerCanvas(target.id);
    const ctx = off.getContext('2d');
    if (!ctx) return;

    const hasOwnedBubbles = templateBubblesRef.current.some((b) => b.layerId === target.id);
    if (hasOwnedBubbles) {
      pushRasterAndBubblesUndoSnapshot(target.id);
    } else {
      pushRasterUndoSnapshot(target.id);
    }

    ctx.clearRect(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
    const nextBubbles = hasOwnedBubbles
      ? templateBubblesRef.current.filter((b) => b.layerId !== target.id)
      : templateBubblesRef.current;

    setConfirmClear(false);
    setSelectedTemplateBubbleId(null);
    persistLayeredPageToScene({
      nextTemplateBubbles: nextBubbles,
      dirtyLayerIds: [target.id],
    });
    showToast(`「${target.name}」レイヤーをクリアしました。`);
  }, [
    ensureActiveLayerEditable,
    ensureOffscreenLayerCanvas,
    pushRasterAndBubblesUndoSnapshot,
    pushRasterUndoSnapshot,
    persistLayeredPageToScene,
    showToast,
  ]);

  // Template Bubble Actions (フキダシ方式② + Options 3 & 5)
  const handleInsertTemplateBubbleAtCenter = useCallback(
    (shape: MangaNameBubbleShape) => {
      const target = ensureActiveLayerEditable();
      if (!target) return;
      pushBubblesUndoSnapshot();
      const offset = (templateBubblesRef.current.length % 5) * 0.025;
      const created = createTemplateBubble({
        layerId: target.id,
        shape,
        x: Math.min(0.82, 0.5 + offset),
        y: Math.min(0.82, 0.35 + offset),
      });
      const nextBubbles = [...templateBubblesRef.current, created];
      setSelectedTemplateBubbleId(created.id);
      persistLayeredPageToScene({ nextTemplateBubbles: nextBubbles });
    },
    [ensureActiveLayerEditable, pushBubblesUndoSnapshot, persistLayeredPageToScene]
  );

  const handleUpdateTemplateBubble = useCallback(
    (bubbleId: string, patch: Partial<MangaNameTemplateBubble>) => {
      const nextBubbles = templateBubblesRef.current.map((b) =>
        b.id === bubbleId ? { ...b, ...patch } : b
      );
      persistLayeredPageToScene({ nextTemplateBubbles: nextBubbles });
    },
    [persistLayeredPageToScene]
  );

  const handleDeleteTemplateBubble = useCallback(
    (bubbleId: string) => {
      const target = ensureActiveLayerEditable();
      if (!target) return;
      pushBubblesUndoSnapshot();
      const nextBubbles = templateBubblesRef.current.filter((b) => b.id !== bubbleId);
      if (selectedTemplateBubbleId === bubbleId) {
        setSelectedTemplateBubbleId(null);
      }
      persistLayeredPageToScene({ nextTemplateBubbles: nextBubbles });
    },
    [
      ensureActiveLayerEditable,
      pushBubblesUndoSnapshot,
      selectedTemplateBubbleId,
      persistLayeredPageToScene,
    ]
  );

  // Hybrid Rasterize: bake selected template bubble into bubble layer's raster canvas
  const handleRasterizeTemplateBubble = useCallback(
    (bubbleId: string) => {
      const bubble = templateBubblesRef.current.find((b) => b.id === bubbleId);
      if (!bubble) return;
      const target = ensureActiveLayerEditable();
      if (!target) return;

      const off = ensureOffscreenLayerCanvas(bubble.layerId);
      const ctx = off.getContext('2d');
      if (!ctx) return;

      pushRasterAndBubblesUndoSnapshot(bubble.layerId);
      renderTemplateBubbleOnCanvas(
        ctx,
        MANGA_NAME_CANVAS_WIDTH,
        MANGA_NAME_CANVAS_HEIGHT,
        bubble
      );
      const nextBubbles = templateBubblesRef.current.filter((b) => b.id !== bubbleId);
      setSelectedTemplateBubbleId(null);
      persistLayeredPageToScene({
        nextTemplateBubbles: nextBubbles,
        dirtyLayerIds: [bubble.layerId],
      });
      showToast('テンプレートフキダシを手書き層へ統合しました（消しゴム・ペンで加工できます）。');
    },
    [
      ensureActiveLayerEditable,
      ensureOffscreenLayerCanvas,
      pushRasterAndBubblesUndoSnapshot,
      persistLayeredPageToScene,
      showToast,
    ]
  );

  // Option 5: Import current page's script speeches into editable template bubbles
  const handleImportScriptSpeechesToTemplate = useCallback(() => {
    if (!currentPage) return;
    const target = ensureActiveLayerEditable();
    if (!target) return;
    const res = convertScriptSpeechesToTemplateBubbles({
      page: currentPage,
      binding,
      guideId: currentGuideId,
      targetLayerId: target.id,
      characters,
      worldSettings,
      activeMode,
      existingPlacements: currentNameAsset?.bubbles,
      existingTemplateBubbles: templateBubblesRef.current,
    });

    if (res.addedCount === 0) {
      showToast(
        res.skippedCount > 0
          ? 'このページの脚本セリフはすべて取り込み済みです。'
          : '取り込めるセリフがありません。'
      );
      return;
    }

    pushBubblesUndoSnapshot();
    const lastAdded = res.bubbles[res.bubbles.length - 1];
    if (lastAdded) setSelectedTemplateBubbleId(lastAdded.id);
    persistLayeredPageToScene({ nextTemplateBubbles: res.bubbles });
    showToast(
      `脚本セリフ ${res.addedCount}件をテンプレートフキダシに取り込みました${
        res.skippedCount > 0 ? `（重複 ${res.skippedCount}件スキップ）` : ''
      }。`
    );
  }, [
    currentPage,
    ensureActiveLayerEditable,
    binding,
    currentGuideId,
    characters,
    worldSettings,
    activeMode,
    currentNameAsset?.bubbles,
    pushBubblesUndoSnapshot,
    persistLayeredPageToScene,
    showToast,
  ]);

  // Stamp panel guide template directly onto active layer as ink lines
  const handleStampGuideToCanvas = () => {
    const target = ensureActiveLayerEditable();
    if (!target) return;
    const off = ensureOffscreenLayerCanvas(target.id);
    const ctx = off.getContext('2d');
    if (!ctx) return;
    const tpl = MANGA_NAME_GUIDE_TEMPLATES.find((t) => t.id === currentGuideId);
    if (!tpl || tpl.panels.length === 0) {
      showToast('無地以外のコマ割りテンプレートを選択すると枠線を転写できます。');
      return;
    }
    pushRasterUndoSnapshot(target.id);
    ctx.save();
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([]);
    tpl.panels.forEach((rect) => {
      const rx = binding === 'ltr' ? 1 - rect.x - rect.w : rect.x;
      ctx.strokeRect(
        Math.round(rx * MANGA_NAME_CANVAS_WIDTH),
        Math.round(rect.y * MANGA_NAME_CANVAS_HEIGHT),
        Math.round(rect.w * MANGA_NAME_CANVAS_WIDTH),
        Math.round(rect.h * MANGA_NAME_CANVAS_HEIGHT)
      );
    });
    ctx.restore();
    persistLayeredPageToScene({ dirtyLayerIds: [target.id] });
    showToast(`「${tpl.shortLabel}」のコマ枠を「${target.name}」へ転写しました。`);
  };

  // Draw an external image (upload / drop / paste / underlay bake) onto the active layer
  const drawDataUrlOntoCanvas = useCallback(
    (dataUrl: string, notice?: string) => {
      const target = ensureActiveLayerEditable();
      if (!target) return;
      const off = ensureOffscreenLayerCanvas(target.id);
      const ctx = off.getContext('2d');
      if (!ctx) return;
      const img = new Image();
      img.onload = () => {
        pushRasterUndoSnapshot(target.id);
        const scale = Math.min(
          MANGA_NAME_CANVAS_WIDTH / img.naturalWidth,
          MANGA_NAME_CANVAS_HEIGHT / img.naturalHeight
        );
        const drawW = img.naturalWidth * scale;
        const drawH = img.naturalHeight * scale;
        ctx.drawImage(
          img,
          (MANGA_NAME_CANVAS_WIDTH - drawW) / 2,
          (MANGA_NAME_CANVAS_HEIGHT - drawH) / 2,
          drawW,
          drawH
        );
        persistLayeredPageToScene({ dirtyLayerIds: [target.id] });
        if (notice) showToast(notice);
      };
      img.src = dataUrl;
    },
    [
      ensureActiveLayerEditable,
      ensureOffscreenLayerCanvas,
      pushRasterUndoSnapshot,
      persistLayeredPageToScene,
      showToast,
    ]
  );

  const handleImportImageFile = useCallback(
    async (file: File) => {
      try {
        const compressed = await compressImageFileToDataUrl(file);
        drawDataUrlOntoCanvas(
          compressed.dataUrl,
          `P${currentPageNumber} のレイヤーに画像を取り込みました。`
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : '画像の読み込みに失敗しました。');
      }
    },
    [currentPageNumber, drawDataUrlOntoCanvas, showToast]
  );

  // Keyboard shortcuts: Ctrl/Cmd+Z undo, Delete selected template bubble, Arrow keys in spread mode, Ctrl+V paste image
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement | null)?.isContentEditable;
      if (isEditingText) return;

      if (
        studioMode === 'draw' &&
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedTemplateBubbleId &&
        isTemplateBubbleInteractive
      ) {
        e.preventDefault();
        handleDeleteTemplateBubble(selectedTemplateBubbleId);
        return;
      }

      if (studioMode === 'draw' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (undoStackRef.current.length > 0) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }

      // Option 2: Hold Space for temporary hand-pan mode (ignore while actively drawing)
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (activeStrokeRef.current) return;
        e.preventDefault();
        if (!e.repeat) {
          setIsSpacePanning(true);
        }
        return;
      }

      // Option 3: Zoom shortcuts (Ctrl/Cmd + 0 / 1 / + / -)
      if (e.ctrlKey || e.metaKey) {
        if (e.key === '0') {
          e.preventDefault();
          if (studioMode === 'draw') setDrawZoomMode('fit');
          else setSpreadZoomMode('fit');
          return;
        }
        if (e.key === '1') {
          e.preventDefault();
          if (studioMode === 'draw') applyDrawCustomZoom(1.0);
          else applySpreadCustomZoom(1.0);
          return;
        }
        if (e.key === '+' || e.key === '=' || e.key === ';') {
          e.preventDefault();
          if (studioMode === 'draw') handleStepDrawZoom(1);
          else handleStepSpreadZoom(1);
          return;
        }
        if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          if (studioMode === 'draw') handleStepDrawZoom(-1);
          else handleStepSpreadZoom(-1);
          return;
        }
      }

      // Option 2: `[` / `]` brush size shortcut in draw mode
      if (studioMode === 'draw') {
        const sizeStepDir = resolveBrushSizeShortcutDirection(e);
        if (sizeStepDir !== null) {
          e.preventDefault();
          setToolSizes((prev) => {
            const nextVal = stepBrushSizePx(prev[activeDrawToolKey], sizeStepDir);
            if (prev[activeDrawToolKey] === nextVal) return prev;
            const updated = { ...prev, [activeDrawToolKey]: nextVal };
            savePersistedToolSizes(MANGA_NAME_BRUSH_SIZES_STORAGE_KEY, updated);
            return updated;
          });
          return;
        }
      }

      if (studioMode === 'spread') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setSpreadCursor((prev) =>
            binding === 'rtl'
              ? Math.min(spreads.length - 1, prev + 1)
              : Math.max(0, prev - 1)
          );
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setSpreadCursor((prev) =>
            binding === 'rtl'
              ? Math.max(0, prev - 1)
              : Math.min(spreads.length - 1, prev + 1)
          );
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePanning(false);
      }
    };

    const handleWindowBlur = () => {
      setIsSpacePanning(false);
      setIsCursorInsideCanvas(false);
      panStateRef.current = null;
      setIsPanningDrag(false);
      if (activeStrokeRef.current) {
        finalizeActiveCanvasStroke();
      }
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (studioMode !== 'draw') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      const file = imgItem?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void handleImportImageFile(file);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('paste', handlePaste);
    };
  }, [
    studioMode,
    binding,
    spreads.length,
    activeDrawToolKey,
    selectedTemplateBubbleId,
    isTemplateBubbleInteractive,
    handleDeleteTemplateBubble,
    handleUndo,
    handleImportImageFile,
    applyDrawCustomZoom,
    applySpreadCustomZoom,
    handleStepDrawZoom,
    handleStepSpreadZoom,
  ]);

  // Pointer drawing handlers (multi-layer offscreen canvas + screentone CanvasPattern)
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * MANGA_NAME_CANVAS_WIDTH,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * MANGA_NAME_CANVAS_HEIGHT,
    };
  };

  const resolveMarkerStrokePaint = (
    ctx: CanvasRenderingContext2D,
    patternId: MangaTonePatternId,
    color: string
  ): string | CanvasPattern => createToneCanvasPattern(ctx, patternId, color);

  const finalizeActiveCanvasStroke = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    if (e && e.pointerId !== stroke.pointerId) return;

    activeStrokeRef.current = null;
    if (e) {
      try {
        if (drawCanvasRef.current?.hasPointerCapture?.(e.pointerId)) {
          drawCanvasRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture already released
      }
    }

    const off = ensureOffscreenLayerCanvas(stroke.layerId);
    const offCtx = off.getContext('2d');

    if (stroke.tool === 'pen' && stroke.bubbleFillMode === 'realtime_pen') {
      clearCanvas2D(previewCanvasRef.current);
      commitRealtimeBubbleStroke(off, stroke.points, {
        strokeColor: stroke.color,
        lineWidth: stroke.lineWidth,
        fillOpacity: stroke.bubbleFillOpacity ?? 1,
        autoMerge: stroke.bubbleAutoMerge ?? true,
      });
    } else if (stroke.tool === 'line' && stroke.lineStart) {
      const target = e
        ? resolveSnappedLineEnd(stroke.lineStart, getCanvasPoint(e), e.shiftKey)
        : (stroke.lastLineEnd ?? stroke.lineStart);
      clearCanvas2D(previewCanvasRef.current);

      if (offCtx) {
        offCtx.save();
        offCtx.strokeStyle = stroke.color;
        offCtx.lineWidth = stroke.lineWidth;
        offCtx.lineCap = 'round';
        offCtx.beginPath();
        offCtx.moveTo(stroke.lineStart.x, stroke.lineStart.y);
        offCtx.lineTo(target.x, target.y);
        offCtx.stroke();
        offCtx.restore();
      }
      if (stroke.bubbleFillMode === 'auto_enclose') {
        autoFillEnclosedRegionsOnCanvas(off, {
          gapClosePx: stroke.bubbleGapClosePx ?? 8,
          fillOpacity: stroke.bubbleFillOpacity ?? 1,
        });
      }
    } else if (stroke.tool === 'marker') {
      commitOverlayStrokeToMain(off, previewCanvasRef.current, stroke.opacity, true);
    } else if (offCtx) {
      finalizeIncrementalSmoothStroke(offCtx, stroke.points, {
        color: stroke.color,
        lineWidth: stroke.lineWidth,
        compositeOperation: stroke.tool === 'eraser' ? 'destination-out' : 'source-over',
        alpha: 1,
      });
      if (stroke.tool === 'pen' && stroke.bubbleFillMode === 'auto_enclose') {
        autoFillEnclosedRegionsOnCanvas(off, {
          gapClosePx: stroke.bubbleGapClosePx ?? 8,
          fillOpacity: stroke.bubbleFillOpacity ?? 1,
        });
      }
    }

    persistLayeredPageToScene({ dirtyLayerIds: [stroke.layerId] });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stylusOnlyMode && e.pointerType === 'touch') return;
    if (bubbleMoveMode || isHandPanActive || tool === 'hand' || isTemplateBubbleInteractive) return;
    if (e.button !== 0 || activeStrokeRef.current) return;
    const targetLayer = ensureActiveLayerEditable();
    if (!targetLayer) return;

    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const pt = getCanvasPoint(e);

    // Option 4: Manual White-Fill / White-Erase Bucket Tools on Hand-Drawn Bubble Layer
    if (
      targetLayer.kind === 'bubble' &&
      bubbleDrawMode === 'hand' &&
      bubbleBucketTool !== 'none'
    ) {
      const off = ensureOffscreenLayerCanvas(targetLayer.id);
      pushRasterUndoSnapshot(targetLayer.id);

      if (bubbleBucketTool === 'fill_white') {
        const res = applyManualWhiteBucketFill(off, pt.x, pt.y, {
          gapClosePx: bubbleGapClosePx,
          fillOpacity: bubbleFillOpacity,
        });
        if (res.abortedOpenArea) {
          undoStackRef.current.pop();
          setUndoCount(undoStackRef.current.length);
          showToast(
            '輪郭が開いているため白塗りを中止しました。隙間閉じを強めるか輪郭を閉じてお試しください。'
          );
          return;
        }
        if (res.filledPixels === 0) {
          undoStackRef.current.pop();
          setUndoCount(undoStackRef.current.length);
          showToast('白塗りできる領域が見つかりませんでした（輪郭の内側をクリックしてください）。');
          return;
        }
        persistLayeredPageToScene({ dirtyLayerIds: [targetLayer.id] });
        return;
      }

      if (bubbleBucketTool === 'erase_white') {
        const erased = applyManualWhiteBucketErase(off, pt.x, pt.y);
        if (erased === 0) {
          undoStackRef.current.pop();
          setUndoCount(undoStackRef.current.length);
          showToast('白下地が見つかりませんでした（白く塗られた内側をクリックしてください）。');
          return;
        }
        persistLayeredPageToScene({ dirtyLayerIds: [targetLayer.id] });
        return;
      }
    }

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error on synthetic events
    }

    pushRasterUndoSnapshot(targetLayer.id);

    const lineWidth = toolSizes[tool];
    const strokeColor = tool === 'eraser' ? '#000000' : penColor;
    const opacity = clampMarkerOpacity(markerOpacity);
    const effectiveBubbleFillMode: HandBubbleFillMode | undefined =
      targetLayer.kind === 'bubble' && bubbleDrawMode === 'hand'
        ? handBubbleFillMode
        : undefined;

    activeStrokeRef.current = {
      pointerId: e.pointerId,
      layerId: targetLayer.id,
      tool,
      color: strokeColor,
      tonePattern,
      lineWidth,
      opacity,
      points: [pt],
      lineStart: tool === 'line' ? pt : null,
      lastLineEnd: tool === 'line' ? pt : null,
      bubbleFillMode: effectiveBubbleFillMode,
      bubbleAutoMerge,
      bubbleFillOpacity,
      bubbleGapClosePx,
    };

    if (tool === 'line') {
      return;
    }

    if (tool === 'pen' && effectiveBubbleFillMode === 'realtime_pen') {
      const pCanvas = previewCanvasRef.current;
      if (pCanvas) {
        renderRealtimeBubblePreview(pCanvas, [pt], {
          strokeColor,
          lineWidth,
          fillOpacity: bubbleFillOpacity,
        });
        redrawCompositeCanvas(undefined, undefined, {
          layerId: targetLayer.id,
          canvas: pCanvas,
          opacity: 1,
        });
      }
      return;
    }

    if (tool === 'marker') {
      const pCanvas = previewCanvasRef.current;
      const pCtx = pCanvas?.getContext('2d');
      if (pCanvas && pCtx) {
        const paint = resolveMarkerStrokePaint(pCtx, tonePattern, strokeColor);
        renderOverlayMarkerStroke(pCanvas, [pt], {
          color: paint,
          lineWidth,
        });
        redrawCompositeCanvas(undefined, undefined, {
          layerId: targetLayer.id,
          canvas: pCanvas,
          opacity,
        });
      }
      return;
    }

    const off = ensureOffscreenLayerCanvas(targetLayer.id);
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    drawIncrementalSmoothSegment(offCtx, [pt], {
      color: strokeColor,
      lineWidth,
      compositeOperation: tool === 'eraser' ? 'destination-out' : 'source-over',
      alpha: 1,
    });
    redrawCompositeCanvas();
  };

  const updateBrushCursorPosition = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      if (isCursorInsideCanvas) setIsCursorInsideCanvas(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0 && brushCursorRef.current) {
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      brushCursorRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    }
    if (!isCursorInsideCanvas) {
      setIsCursorInsideCanvas(true);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    updateBrushCursorPosition(e);
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== e.pointerId || bubbleMoveMode) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      finalizeActiveCanvasStroke(e);
      return;
    }

    const pt = getCanvasPoint(e);

    if (stroke.tool === 'line' && stroke.lineStart) {
      const pCanvas = previewCanvasRef.current;
      const pCtx = pCanvas?.getContext('2d');
      if (pCanvas && pCtx) {
        pCtx.clearRect(0, 0, MANGA_NAME_CANVAS_WIDTH, MANGA_NAME_CANVAS_HEIGHT);
        const target = resolveSnappedLineEnd(stroke.lineStart, pt, e.shiftKey);
        stroke.lastLineEnd = target;
        pCtx.save();
        pCtx.strokeStyle = stroke.color;
        pCtx.lineWidth = stroke.lineWidth;
        pCtx.lineCap = 'round';
        pCtx.beginPath();
        pCtx.moveTo(stroke.lineStart.x, stroke.lineStart.y);
        pCtx.lineTo(target.x, target.y);
        pCtx.stroke();
        pCtx.restore();
        redrawCompositeCanvas(undefined, undefined, {
          layerId: stroke.layerId,
          canvas: pCanvas,
          opacity: 1,
        });
      }
      return;
    }

    if (!shouldAppendStrokePoint(stroke.points, pt)) return;
    stroke.points.push(pt);

    if (stroke.tool === 'pen' && stroke.bubbleFillMode === 'realtime_pen') {
      const pCanvas = previewCanvasRef.current;
      if (pCanvas) {
        renderRealtimeBubblePreview(pCanvas, stroke.points, {
          strokeColor: stroke.color,
          lineWidth: stroke.lineWidth,
          fillOpacity: stroke.bubbleFillOpacity ?? 1,
        });
        redrawCompositeCanvas(undefined, undefined, {
          layerId: stroke.layerId,
          canvas: pCanvas,
          opacity: 1,
        });
      }
      return;
    }

    if (stroke.tool === 'marker') {
      const pCanvas = previewCanvasRef.current;
      const pCtx = pCanvas?.getContext('2d');
      if (pCanvas && pCtx) {
        const paint = resolveMarkerStrokePaint(pCtx, stroke.tonePattern, stroke.color);
        renderOverlayMarkerStroke(pCanvas, stroke.points, {
          color: paint,
          lineWidth: stroke.lineWidth,
        });
        redrawCompositeCanvas(undefined, undefined, {
          layerId: stroke.layerId,
          canvas: pCanvas,
          opacity: stroke.opacity,
        });
      }
      return;
    }

    const off = ensureOffscreenLayerCanvas(stroke.layerId);
    const offCtx = off.getContext('2d');
    if (!offCtx) return;
    drawIncrementalSmoothSegment(offCtx, stroke.points, {
      color: stroke.color,
      lineWidth: stroke.lineWidth,
      compositeOperation: stroke.tool === 'eraser' ? 'destination-out' : 'source-over',
      alpha: 1,
    });
    redrawCompositeCanvas();
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    finalizeActiveCanvasStroke(e);
  };

  // フキダシ方式②: Interactive Template Bubble Overlay Handlers (create / move / resize / tail aim)
  const getNormalizedStagePoint = (e: React.PointerEvent<HTMLElement>): { nx: number; ny: number } => {
    const stage = canvasStageRef.current;
    if (!stage) return { nx: 0.5, ny: 0.5 };
    const rect = stage.getBoundingClientRect();
    return {
      nx: Math.max(0.01, Math.min(0.99, (e.clientX - rect.left) / Math.max(1, rect.width))),
      ny: Math.max(0.01, Math.min(0.99, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleTemplateStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stylusOnlyMode && e.pointerType === 'touch') return;
    if (!isTemplateBubbleInteractive || e.button !== 0) return;
    const targetLayer = ensureActiveLayerEditable();
    if (!targetLayer) return;

    const { nx, ny } = getNormalizedStagePoint(e);
    const hit = hitTestTemplateBubble(templateBubblesRef.current, targetLayer.id, nx, ny);

    e.currentTarget.setPointerCapture(e.pointerId);

    if (hit) {
      setSelectedTemplateBubbleId(hit.id);
      pushBubblesUndoSnapshot();
      templateDragRef.current = {
        mode: 'move',
        pointerId: e.pointerId,
        bubbleId: hit.id,
        startX: nx,
        startY: ny,
        origX: hit.x,
        origY: hit.y,
        origTailX: hit.tailX,
        origTailY: hit.tailY,
        moved: false,
      };
      return;
    }

    // Empty area -> drag to place new template bubble
    setSelectedTemplateBubbleId(null);
    templateDragRef.current = {
      mode: 'create',
      pointerId: e.pointerId,
      layerId: targetLayer.id,
      startX: nx,
      startY: ny,
      currX: nx,
      currY: ny,
    };
    setDraftTemplateRect({ x: nx, y: ny, w: 0, h: 0 });
  };

  const handleTemplateResizePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    bubble: MangaNameTemplateBubble
  ) => {
    e.stopPropagation();
    if (!ensureActiveLayerEditable()) return;
    pushBubblesUndoSnapshot();
    const { nx, ny } = getNormalizedStagePoint(e);
    e.currentTarget.setPointerCapture(e.pointerId);
    templateDragRef.current = {
      mode: 'resize',
      pointerId: e.pointerId,
      bubbleId: bubble.id,
      startX: nx,
      startY: ny,
      origW: bubble.w,
      origH: bubble.h,
    };
  };

  const handleTemplateTailPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    bubble: MangaNameTemplateBubble
  ) => {
    e.stopPropagation();
    if (!ensureActiveLayerEditable()) return;
    pushBubblesUndoSnapshot();
    e.currentTarget.setPointerCapture(e.pointerId);
    templateDragRef.current = {
      mode: 'tail',
      pointerId: e.pointerId,
      bubbleId: bubble.id,
    };
  };

  const handleTemplateStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = templateDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const { nx, ny } = getNormalizedStagePoint(e);

    if (drag.mode === 'create') {
      drag.currX = nx;
      drag.currY = ny;
      setDraftTemplateRect({
        x: Math.min(drag.startX, nx),
        y: Math.min(drag.startY, ny),
        w: Math.abs(nx - drag.startX),
        h: Math.abs(ny - drag.startY),
      });
      return;
    }

    if (drag.mode === 'move') {
      const dx = nx - drag.startX;
      const dy = ny - drag.startY;
      if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) drag.moved = true;
      const nextX = Math.max(0.05, Math.min(0.95, drag.origX + dx));
      const nextY = Math.max(0.05, Math.min(0.95, drag.origY + dy));
      const appliedDx = nextX - drag.origX;
      const appliedDy = nextY - drag.origY;
      const nextBubbles = templateBubblesRef.current.map((b) =>
        b.id === drag.bubbleId
          ? {
              ...b,
              x: nextX,
              y: nextY,
              tailX: Math.max(0.02, Math.min(0.98, drag.origTailX + appliedDx)),
              tailY: Math.max(0.02, Math.min(0.98, drag.origTailY + appliedDy)),
            }
          : b
      );
      templateBubblesRef.current = nextBubbles;
      setTemplateBubbles(nextBubbles);
      redrawCompositeCanvas(undefined, nextBubbles, null);
      return;
    }

    if (drag.mode === 'resize') {
      const dx = nx - drag.startX;
      const dy = ny - drag.startY;
      const nextW = Math.max(0.08, Math.min(0.85, drag.origW + dx * 2));
      const nextH = Math.max(0.06, Math.min(0.75, drag.origH + dy * 2));
      const nextBubbles = templateBubblesRef.current.map((b) =>
        b.id === drag.bubbleId ? { ...b, w: nextW, h: nextH } : b
      );
      templateBubblesRef.current = nextBubbles;
      setTemplateBubbles(nextBubbles);
      redrawCompositeCanvas(undefined, nextBubbles, null);
      return;
    }

    if (drag.mode === 'tail') {
      const nextBubbles = templateBubblesRef.current.map((b) =>
        b.id === drag.bubbleId ? { ...b, tailX: nx, tailY: ny } : b
      );
      templateBubblesRef.current = nextBubbles;
      setTemplateBubbles(nextBubbles);
      redrawCompositeCanvas(undefined, nextBubbles, null);
    }
  };

  const handleTemplateStagePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const drag = templateDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    templateDragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    if (drag.mode === 'create') {
      setDraftTemplateRect(null);
      const rawW = Math.abs(drag.currX - drag.startX);
      const rawH = Math.abs(drag.currY - drag.startY);
      const isClickOnly = rawW < 0.03 && rawH < 0.03;
      const cx = isClickOnly ? drag.startX : (drag.startX + drag.currX) / 2;
      const cy = isClickOnly ? drag.startY : (drag.startY + drag.currY) / 2;
      const w = isClickOnly ? 0.24 : Math.max(0.1, Math.min(0.85, rawW));
      const h = isClickOnly ? 0.2 : Math.max(0.08, Math.min(0.75, rawH));

      pushBubblesUndoSnapshot();
      const created = createTemplateBubble({
        layerId: drag.layerId,
        shape: activeBubbleShape,
        x: cx,
        y: cy,
        w,
        h,
      });
      const nextBubbles = [...templateBubblesRef.current, created];
      setSelectedTemplateBubbleId(created.id);
      persistLayeredPageToScene({ nextTemplateBubbles: nextBubbles });
      return;
    }

    if (drag.mode === 'move' && !drag.moved) {
      // Clicked without moving -> pop unused undo snapshot
      undoStackRef.current.pop();
      setUndoCount(undoStackRef.current.length);
      return;
    }

    persistLayeredPageToScene({ nextTemplateBubbles: templateBubblesRef.current });
  };

  // Option 3: Draggable script speech bubble handlers (legacy auto-bubble overlay)
  const handleBubblePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    bubble: MangaNameBubblePlacement
  ) => {
    if (!bubbleMoveMode) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedBubbleId(bubble.id);
    draggingBubbleRef.current = {
      id: bubble.id,
      panelIndex: bubble.panelIndex,
      speechIndex: bubble.speechIndex,
      pointerId: e.pointerId,
    };
  };

  const handleBubblePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const active = draggingBubbleRef.current;
    if (!active || !bubbleMoveMode) return;
    const stage = canvasStageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const nx = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.06, Math.min(0.94, (e.clientY - rect.top) / rect.height));

    const nextBubbles = activeBubbles.map((b) =>
      b.id === active.id ? { ...b, x: nx, y: ny } : b
    );
    commitNameAssetPatch({ bubbles: nextBubbles });
  };

  const handleBubblePointerUp = () => {
    draggingBubbleRef.current = null;
  };

  const handleResetBubblePositions = () => {
    if (!currentPage) return;
    const auto = buildAutoBubblePlacements(currentPage, binding, currentGuideId);
    commitNameAssetPatch({ bubbles: auto });
    showToast('フキダシをコマ割り目安に沿って自動整列しました。');
  };

  const handleAdjustSelectedBubbleFont = (delta: number) => {
    if (!selectedBubbleId) return;
    const nextBubbles = activeBubbles.map((b) =>
      b.id === selectedBubbleId
        ? { ...b, fontSize: Math.max(12, Math.min(28, (b.fontSize ?? 16) + delta)) }
        : b
    );
    commitNameAssetPatch({ bubbles: nextBubbles });
  };

  // 保存案A + Option 4: Register current page or all drawn pages to illustrations/
  const handleRegisterCurrentPage = async () => {
    if (!currentPage) return;
    setShowRegisterMenu(false);
    setIsExporting(true);
    try {
      const composed = await composeMangaNamePageDataUrl(
        {
          page: currentPage,
          pageNumber: currentPageNumber,
          nameAsset: currentNameAsset,
          binding,
          characters,
          worldSettings,
          activeMode,
          includeGuide: bakeGuideOnOutput,
          includeBubbles: bakeBubblesOnOutput,
          excludeDraft: excludeDraftOnOutput,
          includePageNumber: false,
        },
        'image/webp'
      );
      const res = onRegisterNameToIllustrations(scene, [
        {
          pageIndex: activePageIndex,
          pageNumber: currentPageNumber,
          dataUrl: composed,
          summary: buildMangaPageSummaryForIllustration(currentPage, currentPageNumber),
          existingIllustrationId: currentNameAsset?.linkedIllustrationId,
        },
      ]);
      showToast(
        res.updatedCount > 0
          ? `P${currentPageNumber} のネーム原稿をイラスト管理へ更新しました。`
          : `P${currentPageNumber} をイラスト管理（原稿）へ登録しました。`
      );
    } catch {
      showToast('原稿の登録中にエラーが発生しました。');
    } finally {
      setIsExporting(false);
    }
  };

  const handleRegisterAllDrawnPages = async () => {
    setShowRegisterMenu(false);
    const targets = pages
      .map((page, pageIndex) => ({
        page,
        pageIndex,
        pageNumber: startPage + pageIndex,
        nameAsset: getMangaNameForPage(scene, pageIndex),
      }))
      .filter(
        (t) =>
          Boolean(t.nameAsset?.dataUrl) ||
          Boolean(t.nameAsset?.templateBubbles?.length) ||
          Boolean(t.nameAsset?.layers?.some((l) => Boolean(l.dataUrl)))
      );

    if (targets.length === 0) {
      showToast('作画済みのネームページがありません。');
      return;
    }

    setIsExporting(true);
    try {
      const payloads: MangaNameRegisterPagePayload[] = [];
      for (const item of targets) {
        const composed = await composeMangaNamePageDataUrl(
          {
            page: item.page,
            pageNumber: item.pageNumber,
            nameAsset: item.nameAsset,
            binding,
            characters,
            worldSettings,
            activeMode,
            includeGuide: bakeGuideOnOutput,
            includeBubbles: bakeBubblesOnOutput,
            excludeDraft: excludeDraftOnOutput,
            includePageNumber: false,
          },
          'image/webp'
        );
        payloads.push({
          pageIndex: item.pageIndex,
          pageNumber: item.pageNumber,
          dataUrl: composed,
          summary: buildMangaPageSummaryForIllustration(item.page, item.pageNumber),
          existingIllustrationId: item.nameAsset?.linkedIllustrationId,
        });
      }
      const res = onRegisterNameToIllustrations(scene, payloads);
      showToast(
        `全${targets.length}ページをイラスト管理へ反映しました（新規 ${res.createdCount}件 / 更新 ${res.updatedCount}件）。`
      );
    } catch {
      showToast('一括登録中にエラーが発生しました。');
    } finally {
      setIsExporting(false);
    }
  };

  // Option 5 + Option 4: Export PNG / Contact Sheet PNG / Print Sheet
  const handleDownloadCurrentPng = async () => {
    if (!currentPage) return;
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      await downloadMangaNamePagePng(scene.title, {
        page: currentPage,
        pageNumber: currentPageNumber,
        nameAsset: currentNameAsset,
        binding,
        characters,
        worldSettings,
        activeMode,
        includeGuide: bakeGuideOnOutput,
        includeBubbles: bakeBubblesOnOutput,
        excludeDraft: excludeDraftOnOutput,
        includePageNumber: true,
      });
      showToast(`P${currentPageNumber} のネームをPNG保存しました。`);
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadContactSheet = async () => {
    setShowExportMenu(false);
    setIsExporting(true);
    try {
      await downloadMangaNameContactSheetPng({
        scene,
        pages,
        characters,
        worldSettings,
        activeMode,
        includeBubbles: bakeBubblesOnOutput,
        includeGuide: bakeGuideOnOutput,
        excludeDraft: excludeDraftOnOutput,
      });
      showToast('見開き一覧シート（PNG）を保存しました。');
    } finally {
      setIsExporting(false);
    }
  };

  // Helper to render vertical Japanese speech bubble overlays on any B5 page container (Option 5 proportional scaling)
  const renderSpeechBubbleLayer = (
    page: MangaPage,
    bubbles: MangaNameBubblePlacement[],
    interactive: boolean,
    effectiveScale: number
  ) => {
    return (
      <div
        className={`absolute inset-0 overflow-hidden ${
          interactive ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {bubbles.map((bubble) => {
          const panel = page.panels[bubble.panelIndex];
          const speech = panel?.speeches[bubble.speechIndex];
          if (!speech || !speech.text.trim()) return null;
          const compiled = compileMangaSpeechText(
            speech.text,
            characters,
            worldSettings,
            activeMode
          ).trim();
          if (!compiled) return null;

          const isSelected = interactive && selectedBubbleId === bubble.id;
          const scaled = computeScaledBubbleStyle(bubble.fontSize, effectiveScale);
          const bubbleStyleClass =
            speech.type === 'narration'
              ? 'rounded-xs border border-slate-700 bg-white/95'
              : speech.type === 'monologue'
                ? 'rounded-2xl border border-dashed border-slate-500 bg-white/92'
                : speech.type === 'shout'
                  ? 'rounded-[45%] border-2 border-slate-900 bg-white/96 font-bold'
                  : speech.type === 'whisper'
                    ? 'bg-white/70 text-slate-700'
                    : 'rounded-[48%] border border-slate-700 bg-white/95';

          return (
            <div
              key={bubble.id}
              onPointerDown={(e) => handleBubblePointerDown(e, bubble)}
              onPointerMove={handleBubblePointerMove}
              onPointerUp={handleBubblePointerUp}
              style={{
                left: `${bubble.x * 100}%`,
                top: `${bubble.y * 100}%`,
                transform: 'translate(-50%, -50%)',
                fontSize: `${scaled.fontPx}px`,
                paddingLeft: `${scaled.padX}px`,
                paddingRight: `${scaled.padX}px`,
                paddingTop: `${scaled.padY}px`,
                paddingBottom: `${scaled.padY}px`,
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
              title={
                interactive
                  ? 'ドラッグでフキダシ位置を移動'
                  : `${speech.speaker ? `${speech.speaker}: ` : ''}${compiled}`
              }
              className={`absolute max-h-[44%] select-none leading-tight text-slate-900 shadow-2xs transition-shadow ${bubbleStyleClass} ${
                interactive ? 'cursor-grab active:cursor-grabbing' : ''
              } ${
                isSelected
                  ? isAdult
                    ? 'ring-2 ring-rose-500 z-20'
                    : 'ring-2 ring-sky-500 z-20'
                  : 'z-10'
              }`}
            >
              <span className="whitespace-pre-wrap break-words">{compiled}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const activeSpread = spreads[spreadCursor] ?? spreads[0];

  return (
    <div
      className={
        isExpandedCanvas
          ? 'fixed inset-0 z-40 flex flex-col bg-slate-100 pt-safe pb-safe'
          : 'flex min-h-0 flex-1 flex-col bg-slate-100/70'
      }
    >
      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Toggle: Draw / Spread Flip-Through (Option 1) */}
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setStudioMode('draw')}
              className={`flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                studioMode === 'draw'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="h-3 w-3" />
              <span>作画・編集</span>
            </button>
            <button
              type="button"
              onClick={openSpreadMode}
              className={`flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                studioMode === 'spread'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>見開き通し読み</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
            作画済み {drawnPageCount}/{pages.length}P
          </span>

          {studioMode === 'draw' && linkedIllustration && (
            <button
              type="button"
              onClick={() => onOpenIllustration(linkedIllustration.id)}
              title="このページに紐付くイラスト管理アセットを開く"
              className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
            >
              <Check className="h-3 w-3" />
              <span>原稿連携済</span>
              <ExternalLink className="h-3 w-3 opacity-70" />
            </button>
          )}
        </div>

        {/* Right Actions: Register to Illustrations (保存案A) + Export/Print (Option 5) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Save to Illustrations Dropdown */}
          <div ref={registerMenuRef} className="relative">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                setShowRegisterMenu((v) => !v);
                setShowExportMenu(false);
              }}
              className={`inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                isAdult
                  ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <Send className="h-3 w-3" />
              <span>原稿管理へ登録</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            {showRegisterMenu && (
              <div className="absolute right-0 z-30 mt-1 w-68 rounded-lg border border-slate-200 bg-white p-2 shadow-lg space-y-1.5">
                <div className="px-1.5 text-[10px] font-semibold text-slate-500">
                  illustrations/ へ清書・進行管理用として登録
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={bakeBubblesOnOutput}
                    onChange={(e) => setBakeBubblesOnOutput(e.target.checked)}
                  />
                  <span>フキダシ（セリフ）を画像に合成する</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={bakeGuideOnOutput}
                    onChange={(e) => setBakeGuideOnOutput(e.target.checked)}
                  />
                  <span>コマ割りガイドを含める</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={excludeDraftOnOutput}
                    onChange={(e) => setExcludeDraftOnOutput(e.target.checked)}
                  />
                  <span>下書きレイヤーを除外する</span>
                </label>
                <div className="border-t border-slate-100 pt-1.5 space-y-1">
                  <button
                    type="button"
                    onClick={() => void handleRegisterCurrentPage()}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100"
                  >
                    <span>
                      P{currentPageNumber} を{linkedIllustration ? '上書き更新' : '新規登録'}
                    </span>
                    <span className="font-code text-[10px] text-slate-400">1P</span>
                  </button>
                  <button
                    type="button"
                    disabled={drawnPageCount === 0}
                    onClick={() => void handleRegisterAllDrawnPages()}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-45"
                  >
                    <span>作画済みの全ページを一括登録</span>
                    <span className="font-code text-[10px] text-slate-400">{drawnPageCount}P</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Option 5: Export / Print Dropdown */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                setShowExportMenu((v) => !v);
                setShowRegisterMenu(false);
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap disabled:opacity-50"
            >
              <Download className="h-3 w-3" />
              <span>ネーム書き出し</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            {showExportMenu && (
              <div className="absolute right-0 z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg space-y-1">
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={bakeBubblesOnOutput}
                    onChange={(e) => setBakeBubblesOnOutput(e.target.checked)}
                  />
                  <span>フキダシを含めて書き出す</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={bakeGuideOnOutput}
                    onChange={(e) => setBakeGuideOnOutput(e.target.checked)}
                  />
                  <span>コマ割りガイドを含める</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={excludeDraftOnOutput}
                    onChange={(e) => setExcludeDraftOnOutput(e.target.checked)}
                  />
                  <span>下書きレイヤーを除外する</span>
                </label>
                <div className="border-t border-slate-100 pt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => void handleDownloadCurrentPng()}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100"
                  >
                    <FileImage className="h-3.5 w-3.5 text-slate-500" />
                    <span>P{currentPageNumber} をPNG保存</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadContactSheet()}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100"
                  >
                    <Grid className="h-3.5 w-3.5 text-slate-500" />
                    <span>見開き一覧シート（PNG）を保存</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      setPrintSheetOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-slate-800 hover:bg-slate-100"
                  >
                    <Printer className="h-3.5 w-3.5 text-slate-500" />
                    <span>印刷・PDF用ネームシートを開く</span>
                  </button>
                </div>
              </div>
            )}
          </div>
          {/* Tablet/Mobile Wide Canvas Fullscreen Toggle */}
          <button
            type="button"
            onClick={() => setIsExpandedCanvas((v) => !v)}
            title={isExpandedCanvas ? '広画面モードを終了' : 'キャンバスを画面いっぱいに広げる（タブレット作画向け）'}
            className={`inline-flex min-h-[32px] items-center gap-1 rounded border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              isExpandedCanvas
                ? 'border-teal-600 bg-teal-600 text-white hover:bg-teal-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isExpandedCanvas ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            <span>{isExpandedCanvas ? '通常表示' : '広画面'}</span>
          </button>
        </div>
      </div>

      {/* Transient Toast Banner */}
      {toastMessage && (
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-800 px-4 py-1.5 text-[11px] text-white">
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="rounded p-0.5 text-slate-300 hover:text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 1: DRAW & EDIT WORKSPACE                                     */}
      {/* ================================================================= */}
      {studioMode === 'draw' && currentPage && (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Rail: Page Thumbnails */}
          <aside className="hidden @xl:flex w-36 shrink-0 flex-col border-r border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-100 px-2.5 py-2">
              <span className="text-[11px] font-semibold text-slate-700">ページ ({pages.length})</span>
              <button
                type="button"
                onClick={() => onAddPage(1)}
                title="ページを追加"
                className="rounded border border-slate-200 p-0.5 text-slate-600 hover:bg-slate-100"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-2">
              {pages.map((p, idx) => {
                const pNum = startPage + idx;
                const side = getMangaPageSideInfo(pNum, binding);
                const asset = getMangaNameForPage(scene, idx);
                const isActive = idx === activePageIndex;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setActivePageIndex(idx)}
                    className={`group w-full rounded-lg border p-1.5 text-left transition-all ${
                      isActive
                        ? isAdult
                          ? 'border-rose-500 bg-rose-50/40 ring-1 ring-rose-300'
                          : 'border-slate-800 bg-slate-50 ring-1 ring-slate-300'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="relative aspect-[708/1000] w-full overflow-hidden rounded border border-slate-200/80 bg-white">
                      {asset?.dataUrl ? (
                        <img
                          src={asset.dataUrl}
                          alt={`P${pNum} ネーム`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-300">
                          未作画
                        </div>
                      )}
                      {asset?.linkedIllustrationId && (
                        <span
                          title="イラスト管理へ登録済み"
                          className="absolute right-1 top-1 h-2 w-2 rounded-full bg-emerald-500"
                        />
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="font-code font-bold text-slate-800">P{pNum}</span>
                      <span
                        className={`truncate ${
                          side.isTurnPage ? 'font-medium text-amber-700' : 'text-slate-400'
                        }`}
                      >
                        {side.isTurnPage ? 'めくり' : side.side === 'right' ? '右' : '左'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Center Column: Drawing Toolbar + B5 Canvas Stage */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Drawing Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Mobile / Compact Page Switcher */}
                <div className="flex @xl:hidden items-center gap-1">
                  <select
                    value={activePageIndex}
                    aria-label="編集ページ選択"
                    onChange={(e) => setActivePageIndex(Number(e.target.value))}
                    className="rounded border border-slate-200 bg-slate-50 px-1.5 py-1 font-code text-[11px] font-semibold text-slate-800"
                  >
                    {pages.map((p, idx) => (
                      <option key={p.id} value={idx}>
                        P{startPage + idx}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Drawing Tools + Option 2 Hand Pan Tool */}
                <div className="inline-flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
                  {(
                    [
                      { id: 'pen', label: 'ペン', icon: PenTool },
                      { id: 'marker', label: 'トーン', icon: Highlighter },
                      { id: 'line', label: '枠線', icon: Minus },
                      { id: 'eraser', label: '消ゴム', icon: Eraser },
                      { id: 'hand', label: '移動', icon: Hand },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.id === 'hand'
                        ? isHandPanActive && !bubbleMoveMode
                        : !bubbleMoveMode &&
                          !isSpacePanning &&
                          activeBubbleBucketTool === 'none' &&
                          tool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setBubbleMoveMode(false);
                          setBubbleBucketTool('none');
                          setTool(item.id);
                        }}
                        title={
                          item.id === 'line'
                            ? '直線（コマ枠線・Shiftで水平/垂直スナップ）'
                            : item.id === 'hand'
                              ? '手のひら（ドラッグで表示位置を移動・Space長押しでも一時切替）'
                              : item.label
                        }
                        className={`flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded px-2.5 sm:px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                        <span className="hidden sm:inline">{item.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Apple Pencil / Stylus-Only Palm Rejection Toggle */}
                <button
                  type="button"
                  onClick={toggleStylusOnlyMode}
                  aria-pressed={stylusOnlyMode}
                  title="Apple Pencil等のペン入力のみで描画（ON時：指ドラッグはキャンバス移動になり、誤タッチを防ぎます）"
                  className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    stylusOnlyMode
                      ? 'border-teal-600 bg-teal-600 text-white shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                  <span>ペン専用</span>
                </button>

                {/* Colors */}
                <div className="flex items-center gap-1.5 sm:gap-1 rounded border border-slate-200 bg-white px-2 sm:px-1.5 py-1.5 sm:py-1">
                  {PEN_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        setBubbleMoveMode(false);
                        setBubbleBucketTool('none');
                        if (tool === 'eraser' || tool === 'hand') setTool('pen');
                        setPenColor(c.value);
                      }}
                      className={`h-5 w-5 sm:h-4 sm:w-4 rounded-full border transition-transform ${
                        penColor === c.value && tool !== 'eraser' && tool !== 'hand' && !bubbleMoveMode
                          ? 'scale-110 ring-2 ring-slate-400 ring-offset-1 border-white'
                          : 'border-slate-300 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.value }}
                    />
                  ))}
                </div>

                {/* Hybrid Integer-px Brush Size Control (管理案B + UI案③ + Options 2-4) */}
                <BrushSizeControl
                  toolKey={activeDrawToolKey}
                  toolLabel={MANGA_NAME_TOOL_LABELS[activeDrawToolKey]}
                  sizePx={currentBrushSizePx}
                  defaultSizePx={DEFAULT_MANGA_NAME_TOOL_SIZES[activeDrawToolKey]}
                  onChangeSizePx={handleChangeActiveToolSizePx}
                  disabled={
                    tool === 'hand' ||
                    isTemplateBubbleInteractive ||
                    activeBubbleBucketTool !== 'none'
                  }
                  previewColor={penColor}
                  isAdult={isAdult}
                />

                {/* Option 1 + 2: Screentone Pattern & Opacity Control */}
                {tool === 'marker' && (
                  <div className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 whitespace-nowrap">
                    <select
                      value={tonePattern}
                      aria-label="スクリーントーン種別"
                      onChange={(e) => setTonePattern(e.target.value as MangaTonePatternId)}
                      className="bg-transparent text-[10px] font-semibold text-slate-800 focus:outline-none"
                    >
                      {MANGA_TONE_PATTERNS.map((tp) => (
                        <option key={tp.id} value={tp.id}>
                          {tp.shortLabel}
                        </option>
                      ))}
                    </select>
                    <span className="text-slate-300">|</span>
                    <label
                      title="トーンの濃さ（不透明度 10%〜60%）"
                      className="inline-flex items-center gap-1"
                    >
                      <span>濃さ</span>
                      <input
                        type="range"
                        min={Math.round(MARKER_OPACITY_MIN * 100)}
                        max={Math.round(MARKER_OPACITY_MAX * 100)}
                        step={1}
                        value={Math.round(markerOpacity * 100)}
                        onChange={(e) =>
                          setMarkerOpacity(clampMarkerOpacity(Number(e.target.value) / 100))
                        }
                        aria-label="トーンの濃さ"
                        className="w-14 accent-slate-800"
                      />
                      <span className="font-code w-7 text-right font-medium text-slate-800 tabular-nums">
                        {Math.round(markerOpacity * 100)}%
                      </span>
                    </label>
                  </div>
                )}

                {/* Undo & Clear Active Layer */}
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={handleUndo}
                  title="1つ戻す (Ctrl/⌘+Z)"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Undo2 className="h-3 w-3" />
                  <span className="hidden md:inline">戻す</span>
                </button>

                {confirmClear ? (
                  <div className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px]">
                    <span className="text-rose-700 whitespace-nowrap">
                      {activeLayer?.name ?? '層'}を消去？
                    </span>
                    <button
                      type="button"
                      onClick={handleClearCanvas}
                      className="rounded bg-rose-600 px-1.5 py-0.5 font-semibold text-white hover:bg-rose-700"
                    >
                      はい
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="rounded px-1 py-0.5 text-slate-600 hover:bg-white"
                    >
                      中止
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    title={`選択中レイヤー（${activeLayer?.name ?? ''}）の描画をクリア`}
                    className="rounded border border-slate-200 bg-white p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Right Controls: Guide Template, Underlay (Opt 2), Bubbles (Opt 3), External Image */}
              <div className="flex flex-wrap items-center gap-1.5">
                {/* Panel Guide Selector */}
                <div className="flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    title="コマ割り・内枠ガイドの表示切替"
                    className={`rounded p-0.5 ${
                      showGuide ? 'text-sky-600 bg-sky-50' : 'text-slate-400'
                    }`}
                  >
                    <Grid className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={currentGuideId}
                    aria-label="コマ割りガイドテンプレート"
                    onChange={(e) => {
                      const nextGuide = e.target.value as MangaNameGuideId;
                      commitNameAssetPatch({ guideTemplate: nextGuide });
                    }}
                    className="bg-transparent text-[11px] text-slate-700 focus:outline-none"
                  >
                    {MANGA_NAME_GUIDE_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.shortLabel}
                      </option>
                    ))}
                  </select>
                  {currentGuideId !== 'none' && (
                    <button
                      type="button"
                      onClick={handleStampGuideToCanvas}
                      title="現在のコマ割りガイドを線画としてキャンバスに転写"
                      className="rounded px-1 py-0.5 text-[10px] font-medium text-sky-700 hover:bg-sky-50 whitespace-nowrap"
                    >
                      枠転写
                    </button>
                  )}
                </div>

                {/* Option 2: Underlay (ideas / illustrations / characters) */}
                <div ref={underlayMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setShowUnderlayPicker((v) => !v)}
                    title="ideas/・イラスト管理・キャラ設定画を半透明の下敷き（トレスガイド）として表示"
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      underlay
                        ? 'border-violet-300 bg-violet-50 text-violet-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    <span>下敷き</span>
                  </button>

                  {showUnderlayPicker && (
                    <div className="absolute right-0 z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-slate-200 bg-white p-2.5 shadow-xl">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <span className="text-xs font-semibold text-slate-800">
                          下敷き（トレス参照画像）を選択
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowUnderlayPicker(false)}
                          className="rounded p-0.5 text-slate-400 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="mt-2 flex items-center gap-1 text-[10px]">
                        {(
                          [
                            { id: 'all', label: 'すべて' },
                            { id: 'idea', label: 'ideas/' },
                            { id: 'illustration', label: 'イラスト管理' },
                            { id: 'character', label: 'キャラ' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setUnderlayGroupFilter(tab.id)}
                            className={`rounded px-2 py-0.5 font-medium ${
                              underlayGroupFilter === tab.id
                                ? 'bg-slate-800 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <div className="mt-2 max-h-60 overflow-y-auto">
                        {filteredUnderlayItems.length === 0 ? (
                          <div className="py-6 text-center text-[11px] text-slate-400">
                            参照できる画像がありません。ideas/（イラスト案）やイラスト管理に画像を追加すると下敷きに使えます。
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            {filteredUnderlayItems.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setUnderlay(item);
                                  setShowUnderlayPicker(false);
                                }}
                                className={`overflow-hidden rounded-md border text-left transition-colors ${
                                  underlay?.id === item.id
                                    ? 'border-violet-500 ring-1 ring-violet-300'
                                    : 'border-slate-200 hover:border-slate-400'
                                }`}
                              >
                                <div className="aspect-[4/3] w-full bg-slate-50">
                                  <img
                                    src={item.dataUrl}
                                    alt={item.label}
                                    className="h-full w-full object-contain"
                                  />
                                </div>
                                <div className="p-1.5">
                                  <div className="truncate text-[10px] font-semibold text-slate-800">
                                    {item.sourceTitle}
                                  </div>
                                  <div className="truncate text-[9px] text-slate-400">
                                    {item.label}
                                  </div>
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Option 3: Speech Bubble Controls */}
                <div className="inline-flex items-center rounded border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    onClick={() => setShowBubbles((v) => !v)}
                    title="脚本セリフの縦書きフキダシ表示"
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                      showBubbles
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <MessageCircle className="h-3 w-3" />
                    <span>フキダシ</span>
                  </button>
                  {showBubbles && (
                    <>
                      <button
                        type="button"
                        onClick={() => setBubbleMoveMode((v) => !v)}
                        title="フキダシをドラッグして配置調整"
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                          bubbleMoveMode
                            ? isAdult
                              ? 'bg-rose-600 text-white'
                              : 'bg-sky-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Move className="h-3 w-3" />
                        <span>配置移動</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleResetBubblePositions}
                        title="フキダシをコマ割り目安に自動整列"
                        className="rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 whitespace-nowrap"
                      >
                        自動整列
                      </button>
                    </>
                  )}
                </div>

                {/* External Image Picker */}
                <input
                  ref={imageUploadInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportImageFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageUploadInputRef.current?.click()}
                  title="PCからラフ画像を取り込み（キャンバスへのドラッグ＆ドロップや Ctrl+V 貼付にも対応）"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                >
                  <ImagePlus className="h-3 w-3" />
                  <span className="hidden sm:inline">画像読込</span>
                </button>
              </div>
            </div>

            {/* Active Mode / Underlay Helper Bar */}
            {(underlay || bubbleMoveMode) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1 text-[11px]">
                {bubbleMoveMode ? (
                  <div className="flex flex-wrap items-center gap-2 text-sky-800">
                    <span className="font-semibold">フキダシ配置モード:</span>
                    <span className="text-slate-600">
                      フキダシをドラッグして位置を調整（描画に戻るには「配置移動」をOFF）
                    </span>
                    {selectedBubbleId && (
                      <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-700">
                        <span>文字サイズ</span>
                        <button
                          type="button"
                          onClick={() => handleAdjustSelectedBubbleFont(-2)}
                          className="rounded px-1 hover:bg-slate-100"
                        >
                          小
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustSelectedBubbleFont(2)}
                          className="rounded px-1 hover:bg-slate-100"
                        >
                          大
                        </button>
                      </span>
                    )}
                  </div>
                ) : (
                  <div />
                )}

                {underlay && (
                  <div className="flex flex-wrap items-center gap-2 text-violet-800">
                    <span className="truncate max-w-[180px] font-medium">
                      下敷き: {underlay.sourceTitle}
                    </span>
                    <label className="flex items-center gap-1 text-[10px] text-slate-600">
                      <span>濃さ {underlayOpacity}%</span>
                      <input
                        type="range"
                        min={10}
                        max={80}
                        value={underlayOpacity}
                        onChange={(e) => setUnderlayOpacity(Number(e.target.value))}
                        className="w-20 accent-violet-600"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        drawDataUrlOntoCanvas(
                          underlay.dataUrl,
                          '下敷き画像をキャンバスに転写しました。'
                        )
                      }
                      className="rounded border border-violet-200 bg-white px-2 py-0.5 text-[10px] font-medium text-violet-700 hover:bg-violet-50"
                    >
                      そのまま転写
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnderlay(null)}
                      className="rounded px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-200/70"
                    >
                      解除
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* 配置案A（固定サブバー配置）: Page Caption + Zoom Controls (方式案① + Options 2-4) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/90 bg-slate-50/95 px-3 py-1.5 text-[11px] text-slate-600">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-code font-bold text-slate-900 whitespace-nowrap">
                  P{currentPageNumber}
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span
                  className={`whitespace-nowrap ${
                    currentSideInfo.isTurnPage ? 'font-semibold text-amber-700' : 'text-slate-500'
                  }`}
                >
                  {currentSideInfo.shortLabel}
                </span>
                <div className="inline-flex items-center gap-1 ml-1">
                  <button
                    type="button"
                    disabled={activePageIndex === 0}
                    onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-35 whitespace-nowrap"
                  >
                    前P
                  </button>
                  <button
                    type="button"
                    disabled={activePageIndex >= pages.length - 1}
                    onClick={() => setActivePageIndex((i) => Math.min(pages.length - 1, i + 1))}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-35 whitespace-nowrap"
                  >
                    次P
                  </button>
                </div>
                {activeLayer && (
                  <span
                    className={`hidden sm:inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                      MANGA_LAYER_KIND_META[activeLayer.kind].badgeClass
                    }`}
                  >
                    <span>編集層: {activeLayer.name}</span>
                    {activeLayer.kind === 'bubble' && (
                      <span className="opacity-75">
                        (
                        {bubbleDrawMode === 'template'
                          ? 'テンプレ'
                          : activeBubbleBucketTool === 'fill_white'
                            ? '手書き · 白塗りバケツ'
                            : activeBubbleBucketTool === 'erase_white'
                              ? '手書き · 白抜き消し'
                              : `手書き · ${HAND_BUBBLE_FILL_MODE_META[handBubbleFillMode].shortLabel}`}
                        )
                      </span>
                    )}
                    {activeLayer.locked && <span className="text-amber-700">· ロック中</span>}
                  </span>
                )}
              </div>

              {/* Zoom Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="inline-flex items-center rounded border border-slate-200 bg-white">
                  <button
                    type="button"
                    disabled={drawEffectiveScale <= MANGA_NAME_ZOOM_PRESETS[0] - 0.01 && drawZoomMode === 'custom'}
                    onClick={() => handleStepDrawZoom(-1)}
                    title="縮小 (Ctrl/⌘ + -)"
                    aria-label="縮小"
                    className="rounded-l px-1.5 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>

                  <div ref={drawZoomMenuRef} className="relative border-x border-slate-200">
                    <button
                      type="button"
                      onClick={() => setShowDrawZoomMenu((v) => !v)}
                      title="表示倍率を選択（Ctrl/⌘+ホイールでも拡大縮小可）"
                      className="inline-flex items-center gap-1 px-2 py-1 font-code text-[11px] font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap tabular-nums"
                    >
                      <span>
                        {drawZoomMode === 'fit'
                          ? `全体 ${drawZoomPercent}%`
                          : drawZoomMode === 'fit-width'
                            ? `幅合わせ ${drawZoomPercent}%`
                            : `${drawZoomPercent}%`}
                      </span>
                      <ChevronDown className="h-3 w-3 text-slate-400" />
                    </button>

                    {showDrawZoomMenu && (
                      <div className="absolute right-0 z-40 mt-1 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setDrawZoomMode('fit');
                            setShowDrawZoomMenu(false);
                          }}
                          className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                            drawZoomMode === 'fit'
                              ? 'bg-slate-100 font-semibold text-slate-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Maximize2 className="h-3 w-3 text-slate-500" />
                            <span>原稿全体を表示</span>
                          </span>
                          <span className="font-code text-[10px] text-slate-400">⌘0</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDrawZoomMode('fit-width');
                            setShowDrawZoomMenu(false);
                          }}
                          className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                            drawZoomMode === 'fit-width'
                              ? 'bg-slate-100 font-semibold text-slate-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>幅に合わせる</span>
                          {drawZoomMode === 'fit-width' && <Check className="h-3 w-3 text-slate-700" />}
                        </button>
                        <div className="my-1 border-t border-slate-100" />
                        {MANGA_NAME_ZOOM_PRESETS.map((preset) => {
                          const pct = Math.round(preset * 100);
                          const isSelected =
                            drawZoomMode === 'custom' && Math.abs(drawCustomZoom - preset) < 0.01;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                applyDrawCustomZoom(preset);
                                setShowDrawZoomMenu(false);
                              }}
                              className={`flex w-full items-center justify-between rounded px-2.5 py-1 text-left text-xs tabular-nums ${
                                isSelected
                                  ? 'bg-slate-100 font-semibold text-slate-900'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span>
                                {pct}%{pct === 100 ? '（原寸）' : ''}
                              </span>
                              <span className="font-code text-[10px] text-slate-400">
                                {pct === 100 ? '⌘1' : isSelected ? '●' : ''}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={drawEffectiveScale >= MANGA_NAME_ZOOM_MAX - 0.01}
                    onClick={() => handleStepDrawZoom(1)}
                    title="拡大 (Ctrl/⌘ + +)"
                    aria-label="拡大"
                    className="rounded-r px-1.5 py-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>

                {drawZoomMode !== 'fit' && (
                  <button
                    type="button"
                    onClick={() => setDrawZoomMode('fit')}
                    title="原稿全体を表示 (Ctrl/⌘ + 0)"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    <Maximize2 className="h-3 w-3 text-slate-500" />
                    <span>全体表示</span>
                  </button>
                )}

                {/* Narrow Screen Right Panel Drawer Toggle */}
                <button
                  type="button"
                  onClick={() => setShowMobileRightDrawer((v) => !v)}
                  className="inline-flex @3xl:hidden items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                >
                  <Layers className="h-3 w-3" />
                  <span>レイヤー / 脚本</span>
                </button>
              </div>
            </div>

            {/* Drafting Board Stage (方式案① m-auto scroll-safe centering + Option 2 Pan) */}
            <div
              ref={drawViewportRef}
              onPointerDown={(e) => handleViewportPointerDown(e, isHandPanActive)}
              onPointerMove={handleViewportPointerMove}
              onPointerUp={handleViewportPointerUp}
              onPointerCancel={handleViewportPointerUp}
              onTouchStart={handleDrawViewportTouchStart}
              onTouchMove={handleDrawViewportTouchMove}
              onTouchEnd={handleDrawViewportTouchEnd}
              onTouchCancel={handleDrawViewportTouchEnd}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('Files')) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                if (!isDraggingExternalImage) setIsDraggingExternalImage(true);
              }}
              onDragLeave={(e) => {
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setIsDraggingExternalImage(false);
              }}
              onDrop={(e) => {
                const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
                  f.type.startsWith('image/')
                );
                if (files.length === 0) return;
                e.preventDefault();
                setIsDraggingExternalImage(false);
                void handleImportImageFile(files[0]);
              }}
              className={`relative flex-1 overflow-auto p-4 sm:p-5 transition-colors ${
                isDraggingExternalImage ? 'bg-sky-50/80 ring-2 ring-inset ring-sky-400' : 'bg-[#eef2f6]'
              } ${
                isPanningDrag
                  ? 'cursor-grabbing select-none'
                  : isHandPanActive
                    ? 'cursor-grab select-none'
                    : ''
              }`}
            >
              <div className="flex min-h-full min-w-full">
                <div className="m-auto flex shrink-0 flex-col items-center gap-2">
                  {/* B5 Paper Stack (Exact Scaled Dimensions) */}
                  <div
                    ref={canvasStageRef}
                    style={{
                      width: `${paperWidthPx}px`,
                      height: `${paperHeightPx}px`,
                    }}
                    className="relative shrink-0 select-none overflow-hidden rounded-sm border border-slate-300 bg-white shadow-md"
                  >
                    {/* Layer 1: Option 2 Tracing Underlay */}
                    {underlay && (
                      <img
                        src={underlay.dataUrl}
                        alt={underlay.label}
                        style={{ opacity: underlayOpacity / 100 }}
                        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      />
                    )}

                    {/* Layer 2: Guide Overlay (Non-destructive) */}
                    <canvas
                      ref={guideCanvasRef}
                      width={MANGA_NAME_CANVAS_WIDTH}
                      height={MANGA_NAME_CANVAS_HEIGHT}
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    />

                    {/* Layer 3: Multi-Layer Composite Display Canvas */}
                    {(() => {
                      const showLiveBrushCursor =
                        isCursorInsideCanvas &&
                        !bubbleMoveMode &&
                        !isHandPanActive &&
                        !isTemplateBubbleInteractive &&
                        activeBubbleBucketTool === 'none' &&
                        tool !== 'hand' &&
                        Boolean(activeLayer && !activeLayer.locked && activeLayer.visible);
                      return (
                        <>
                          <canvas
                            ref={drawCanvasRef}
                            width={MANGA_NAME_CANVAS_WIDTH}
                            height={MANGA_NAME_CANVAS_HEIGHT}
                            onPointerEnter={updateBrushCursorPosition}
                            onPointerDown={(e) => {
                              updateBrushCursorPosition(e);
                              handleCanvasPointerDown(e);
                            }}
                            onPointerMove={handleCanvasPointerMove}
                            onPointerUp={handleCanvasPointerUp}
                            onPointerCancel={handleCanvasPointerUp}
                            onPointerLeave={() => setIsCursorInsideCanvas(false)}
                            onLostPointerCapture={handleCanvasPointerUp}
                            className={`absolute inset-0 h-full w-full touch-none ${
                              bubbleMoveMode || isHandPanActive || isTemplateBubbleInteractive
                                ? 'pointer-events-none'
                                : activeBubbleBucketTool === 'fill_white'
                                  ? 'cursor-pointer'
                                  : activeBubbleBucketTool === 'erase_white'
                                    ? 'cursor-cell'
                                    : showLiveBrushCursor
                                      ? 'cursor-none'
                                      : tool === 'eraser'
                                        ? 'cursor-cell'
                                        : 'cursor-crosshair'
                            }`}
                          />
                          {/* Option 1: Real-Scale Circular Brush Cursor Overlay */}
                          <CanvasBrushCursorOverlay
                            cursorRef={brushCursorRef}
                            visible={showLiveBrushCursor}
                            diameterCssPx={currentBrushSizePx * drawEffectiveScale}
                            isEraser={tool === 'eraser'}
                          />
                        </>
                      );
                    })()}

                    {/* Hidden Scratch Buffer for Tone / Line Live Preview (composited at active layer z-index) */}
                    <canvas
                      ref={previewCanvasRef}
                      width={MANGA_NAME_CANVAS_WIDTH}
                      height={MANGA_NAME_CANVAS_HEIGHT}
                      className="hidden"
                    />

                    {/* Layer 4: フキダシ方式② Interactive Template Bubble Stage Overlay */}
                    {isTemplateBubbleInteractive && (
                      <div
                        onPointerDown={handleTemplateStagePointerDown}
                        onPointerMove={handleTemplateStagePointerMove}
                        onPointerUp={handleTemplateStagePointerUp}
                        onPointerCancel={handleTemplateStagePointerUp}
                        className="absolute inset-0 z-20 touch-none cursor-crosshair"
                      >
                        {/* Live Drag-to-Create Preview Box */}
                        {draftTemplateRect && (
                          <div
                            style={{
                              left: `${draftTemplateRect.x * 100}%`,
                              top: `${draftTemplateRect.y * 100}%`,
                              width: `${draftTemplateRect.w * 100}%`,
                              height: `${draftTemplateRect.h * 100}%`,
                            }}
                            className="pointer-events-none absolute rounded-xl border-2 border-dashed border-sky-500 bg-sky-200/15"
                          />
                        )}

                        {/* Active Selection Box + Resize + Tail Tip Handles */}
                        {(() => {
                          const sel = selectedTemplateBubbleId
                            ? templateBubbles.find(
                                (b) => b.id === selectedTemplateBubbleId && b.layerId === activeLayer?.id
                              )
                            : undefined;
                          if (!sel) return null;
                          const canTail =
                            sel.hasTail && sel.shape !== 'narration' && sel.shape !== 'flash';
                          return (
                            <>
                              {canTail && (
                                <svg
                                  viewBox="0 0 100 100"
                                  preserveAspectRatio="none"
                                  className="pointer-events-none absolute inset-0 h-full w-full"
                                >
                                  <line
                                    x1={sel.x * 100}
                                    y1={sel.y * 100}
                                    x2={sel.tailX * 100}
                                    y2={sel.tailY * 100}
                                    stroke="#f59e0b"
                                    strokeWidth="0.4"
                                    strokeDasharray="1.2 1.2"
                                  />
                                </svg>
                              )}
                              <div
                                style={{
                                  left: `${(sel.x - sel.w / 2) * 100}%`,
                                  top: `${(sel.y - sel.h / 2) * 100}%`,
                                  width: `${sel.w * 100}%`,
                                  height: `${sel.h * 100}%`,
                                }}
                                className="pointer-events-none absolute rounded border border-dashed border-sky-500 ring-1 ring-sky-400/40"
                              >
                                <button
                                  type="button"
                                  aria-label="フキダシのサイズを変更"
                                  title="ドラッグでサイズ変更"
                                  onPointerDown={(e) => handleTemplateResizePointerDown(e, sel)}
                                  onPointerMove={handleTemplateStagePointerMove}
                                  onPointerUp={handleTemplateStagePointerUp}
                                  className="pointer-events-auto absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-xs border-2 border-white bg-sky-600 shadow-sm"
                                />
                              </div>
                              {canTail && (
                                <button
                                  type="button"
                                  aria-label="しっぽの向きを調整"
                                  title="ドラッグでしっぽの先端位置を調整"
                                  onPointerDown={(e) => handleTemplateTailPointerDown(e, sel)}
                                  onPointerMove={handleTemplateStagePointerMove}
                                  onPointerUp={handleTemplateStagePointerUp}
                                  style={{
                                    left: `${sel.tailX * 100}%`,
                                    top: `${sel.tailY * 100}%`,
                                    transform: 'translate(-50%, -50%) rotate(45deg)',
                                  }}
                                  className="pointer-events-auto absolute h-3.5 w-3.5 cursor-move border-2 border-white bg-amber-500 shadow-sm"
                                />
                              )}
                            </>
                          );
                        })()}
                      </div>
                    )}

                    {/* Layer 5: Option 3 & Option 5 Proportional Vertical Speech Bubbles */}
                    {showBubbles &&
                      renderSpeechBubbleLayer(
                        currentPage,
                        activeBubbles,
                        bubbleMoveMode && !isHandPanActive,
                        drawEffectiveScale
                      )}
                  </div>

                  <div className="text-[10px] text-slate-400 whitespace-nowrap">
                    {isTemplateBubbleInteractive
                      ? 'ドラッグでフキダシ作成 · 選択して移動 / 右下角でサイズ / 黄色ダイヤでしっぽ調整 · Deleteで削除'
                      : activeBubbleBucketTool === 'fill_white'
                        ? '白塗りバケツ: 閉領域や断ち切りフキダシの内側をクリックして白下地を充填'
                        : activeBubbleBucketTool === 'erase_white'
                          ? '白抜き消し: 白下地をクリックすると線画を残したまま白塗りだけ削除できます'
                          : isBubbleHandMode && handBubbleFillMode === 'realtime_pen'
                            ? '一筆白塗り: 輪郭を描くと内側がリアルタイムに白塗り · 重ね描きでしっぽも自動結合'
                            : isBubbleHandMode && handBubbleFillMode === 'auto_enclose'
                              ? '閉領域自動: ペンや枠線で囲んで離すと内側が自動で白塗りされます（隙間閉じ対応）'
                              : 'Ctrl/⌘+ホイールで拡大縮小 · Space+ドラッグで移動 · 画像ドロップ/Ctrl+V貼付対応'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Panel: 配置案B (2 Tabs: レイヤー / 脚本確認) */}
          <aside className="hidden @3xl:flex w-76 @5xl:w-84 shrink-0 flex-col border-l border-slate-200 bg-white">
            <MangaNameRightSidebar
              isAdult={isAdult}
              activeTab={rightTab}
              onChangeTab={setRightTab}
              currentPage={currentPage}
              currentPageNumber={currentPageNumber}
              activePageIndex={activePageIndex}
              onUpdatePageNote={onUpdatePageNote}
              onAddPanel={onAddPanel}
              onUpdatePanel={onUpdatePanel}
              onAddSpeech={onAddSpeech}
              onUpdateSpeech={onUpdateSpeech}
              layers={layers}
              activeLayerId={activeLayerId}
              onSelectLayer={handleSelectLayer}
              onAddLayer={handleAddLayer}
              onDeleteLayer={handleDeleteLayer}
              onClearActiveLayer={handleClearCanvas}
              onUpdateLayerMeta={handleUpdateLayerMeta}
              onReorderLayer={handleReorderLayer}
              tool={tool}
              activeDrawToolKey={activeDrawToolKey}
              activeBrushSizePx={currentBrushSizePx}
              defaultBrushSizePx={DEFAULT_MANGA_NAME_TOOL_SIZES[activeDrawToolKey]}
              onChangeBrushSizePx={handleChangeActiveToolSizePx}
              penColor={penColor}
              tonePattern={tonePattern}
              markerOpacity={markerOpacity}
              onSelectTool={(nextTool) => {
                setBubbleMoveMode(false);
                setBubbleBucketTool('none');
                setTool(nextTool);
              }}
              onSelectPenColor={setPenColor}
              onSelectTonePattern={setTonePattern}
              onChangeMarkerOpacity={setMarkerOpacity}
              bubbleDrawMode={bubbleDrawMode}
              onChangeBubbleDrawMode={(mode) => {
                setBubbleMoveMode(false);
                setBubbleBucketTool('none');
                setBubbleDrawMode(mode);
              }}
              handBubbleFillMode={handBubbleFillMode}
              onChangeHandBubbleFillMode={(mode) => {
                setBubbleMoveMode(false);
                setBubbleBucketTool('none');
                if (tool === 'hand' || tool === 'eraser') setTool('pen');
                setHandBubbleFillMode(mode);
              }}
              bubbleGapClosePx={bubbleGapClosePx}
              onChangeBubbleGapClosePx={setBubbleGapClosePx}
              bubbleAutoMerge={bubbleAutoMerge}
              onChangeBubbleAutoMerge={setBubbleAutoMerge}
              bubbleFillOpacity={bubbleFillOpacity}
              onChangeBubbleFillOpacity={setBubbleFillOpacity}
              bubbleBucketTool={bubbleBucketTool}
              onChangeBubbleBucketTool={(nextBucket) => {
                setBubbleMoveMode(false);
                if (nextBucket !== 'none' && tool === 'hand') setTool('pen');
                setBubbleBucketTool(nextBucket);
              }}
              activeBubbleShape={activeBubbleShape}
              onSelectBubbleShape={setActiveBubbleShape}
              templateBubbles={templateBubbles}
              selectedTemplateBubbleId={selectedTemplateBubbleId}
              onSelectTemplateBubble={setSelectedTemplateBubbleId}
              onInsertTemplateBubbleAtCenter={handleInsertTemplateBubbleAtCenter}
              onUpdateTemplateBubble={handleUpdateTemplateBubble}
              onDeleteTemplateBubble={handleDeleteTemplateBubble}
              onRasterizeTemplateBubble={handleRasterizeTemplateBubble}
              onImportScriptSpeechesToTemplate={handleImportScriptSpeechesToTemplate}
            />
          </aside>

          {/* Narrow Screen Drawer for Right Panel */}
          {showMobileRightDrawer && (
            <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/35 @3xl:hidden">
              <div
                className="flex-1"
                onClick={() => setShowMobileRightDrawer(false)}
              />
              <div className="h-full w-80 max-w-[90vw] border-l border-slate-200 bg-white shadow-2xl">
                <MangaNameRightSidebar
                  isAdult={isAdult}
                  activeTab={rightTab}
                  onChangeTab={setRightTab}
                  currentPage={currentPage}
                  currentPageNumber={currentPageNumber}
                  activePageIndex={activePageIndex}
                  onUpdatePageNote={onUpdatePageNote}
                  onAddPanel={onAddPanel}
                  onUpdatePanel={onUpdatePanel}
                  onAddSpeech={onAddSpeech}
                  onUpdateSpeech={onUpdateSpeech}
                  layers={layers}
                  activeLayerId={activeLayerId}
                  onSelectLayer={handleSelectLayer}
                  onAddLayer={handleAddLayer}
                  onDeleteLayer={handleDeleteLayer}
                  onClearActiveLayer={handleClearCanvas}
                  onUpdateLayerMeta={handleUpdateLayerMeta}
                  onReorderLayer={handleReorderLayer}
                  tool={tool}
                  activeDrawToolKey={activeDrawToolKey}
                  activeBrushSizePx={currentBrushSizePx}
                  defaultBrushSizePx={DEFAULT_MANGA_NAME_TOOL_SIZES[activeDrawToolKey]}
                  onChangeBrushSizePx={handleChangeActiveToolSizePx}
                  penColor={penColor}
                  tonePattern={tonePattern}
                  markerOpacity={markerOpacity}
                  onSelectTool={(nextTool) => {
                    setBubbleMoveMode(false);
                    setBubbleBucketTool('none');
                    setTool(nextTool);
                  }}
                  onSelectPenColor={setPenColor}
                  onSelectTonePattern={setTonePattern}
                  onChangeMarkerOpacity={setMarkerOpacity}
                  bubbleDrawMode={bubbleDrawMode}
                  onChangeBubbleDrawMode={(mode) => {
                    setBubbleMoveMode(false);
                    setBubbleBucketTool('none');
                    setBubbleDrawMode(mode);
                  }}
                  handBubbleFillMode={handBubbleFillMode}
                  onChangeHandBubbleFillMode={(mode) => {
                    setBubbleMoveMode(false);
                    setBubbleBucketTool('none');
                    if (tool === 'hand' || tool === 'eraser') setTool('pen');
                    setHandBubbleFillMode(mode);
                  }}
                  bubbleGapClosePx={bubbleGapClosePx}
                  onChangeBubbleGapClosePx={setBubbleGapClosePx}
                  bubbleAutoMerge={bubbleAutoMerge}
                  onChangeBubbleAutoMerge={setBubbleAutoMerge}
                  bubbleFillOpacity={bubbleFillOpacity}
                  onChangeBubbleFillOpacity={setBubbleFillOpacity}
                  bubbleBucketTool={bubbleBucketTool}
                  onChangeBubbleBucketTool={(nextBucket) => {
                    setBubbleMoveMode(false);
                    if (nextBucket !== 'none' && tool === 'hand') setTool('pen');
                    setBubbleBucketTool(nextBucket);
                  }}
                  activeBubbleShape={activeBubbleShape}
                  onSelectBubbleShape={setActiveBubbleShape}
                  templateBubbles={templateBubbles}
                  selectedTemplateBubbleId={selectedTemplateBubbleId}
                  onSelectTemplateBubble={setSelectedTemplateBubbleId}
                  onInsertTemplateBubbleAtCenter={handleInsertTemplateBubbleAtCenter}
                  onUpdateTemplateBubble={handleUpdateTemplateBubble}
                  onDeleteTemplateBubble={handleDeleteTemplateBubble}
                  onRasterizeTemplateBubble={handleRasterizeTemplateBubble}
                  onImportScriptSpeechesToTemplate={handleImportScriptSpeechesToTemplate}
                  onCloseMobileDrawer={() => setShowMobileRightDrawer(false)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: OPTION 1 — SPREAD FLIP-THROUGH READER                     */}
      {/* ================================================================= */}
      {studioMode === 'spread' && activeSpread && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-900/95 text-slate-100">
          {/* Reader Top Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 bg-slate-900 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">見開き通し読み</span>
              <span className="text-slate-400">·</span>
              <span className="text-[11px] text-slate-300">
                {binding === 'rtl' ? '右綴じ（←キーで次へ進む）' : '左綴じ（→キーで次へ進む）'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={excludeDraftInSpread}
                  onChange={(e) => setExcludeDraftInSpread(e.target.checked)}
                />
                <span>下書き非表示</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showBubbles}
                  onChange={(e) => setShowBubbles(e.target.checked)}
                />
                <span>フキダシ表示</span>
              </label>

              {/* Option 1: Spread Zoom Controls */}
              <div className="inline-flex items-center rounded border border-slate-700 bg-slate-800">
                <button
                  type="button"
                  disabled={
                    spreadEffectiveScale <= MANGA_SPREAD_ZOOM_PRESETS[0] - 0.01 &&
                    spreadZoomMode === 'custom'
                  }
                  onClick={() => handleStepSpreadZoom(-1)}
                  title="縮小 (Ctrl/⌘ + -)"
                  aria-label="見開きを縮小"
                  className="rounded-l px-1.5 py-1 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-35"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>

                <div ref={spreadZoomMenuRef} className="relative border-x border-slate-700">
                  <button
                    type="button"
                    onClick={() => setShowSpreadZoomMenu((v) => !v)}
                    title="見開き表示倍率を選択"
                    className="inline-flex items-center gap-1 px-2 py-1 font-code text-[11px] font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap tabular-nums"
                  >
                    <span>
                      {spreadZoomMode === 'fit'
                        ? `見開き全体 ${spreadZoomPercent}%`
                        : `${spreadZoomPercent}%`}
                    </span>
                    <ChevronDown className="h-3 w-3 text-slate-400" />
                  </button>

                  {showSpreadZoomMenu && (
                    <div className="absolute right-0 z-40 mt-1 w-44 rounded-lg border border-slate-700 bg-slate-800 p-1 text-slate-100 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setSpreadZoomMode('fit');
                          setShowSpreadZoomMenu(false);
                        }}
                        className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                          spreadZoomMode === 'fit'
                            ? 'bg-slate-700 font-semibold text-white'
                            : 'text-slate-200 hover:bg-slate-700/70'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Maximize2 className="h-3 w-3 text-slate-300" />
                          <span>見開き全体を表示</span>
                        </span>
                        <span className="font-code text-[10px] text-slate-400">⌘0</span>
                      </button>
                      <div className="my-1 border-t border-slate-700" />
                      {MANGA_SPREAD_ZOOM_PRESETS.map((preset) => {
                        const pct = Math.round(preset * 100);
                        const isSelected =
                          spreadZoomMode === 'custom' &&
                          Math.abs(spreadCustomZoom - preset) < 0.01;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              applySpreadCustomZoom(preset);
                              setShowSpreadZoomMenu(false);
                            }}
                            className={`flex w-full items-center justify-between rounded px-2.5 py-1 text-left text-xs tabular-nums ${
                              isSelected
                                ? 'bg-slate-700 font-semibold text-white'
                                : 'text-slate-200 hover:bg-slate-700/70'
                            }`}
                          >
                            <span>
                              {pct}%{pct === 100 ? '（原寸）' : ''}
                            </span>
                            <span className="font-code text-[10px] text-slate-400">
                              {pct === 100 ? '⌘1' : isSelected ? '●' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={spreadEffectiveScale >= MANGA_SPREAD_ZOOM_MAX - 0.01}
                  onClick={() => handleStepSpreadZoom(1)}
                  title="拡大 (Ctrl/⌘ + +)"
                  aria-label="見開きを拡大"
                  className="rounded-r px-1.5 py-1 text-slate-300 hover:bg-slate-700 hover:text-white disabled:opacity-35"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>

              {spreadZoomMode !== 'fit' && (
                <button
                  type="button"
                  onClick={() => setSpreadZoomMode('fit')}
                  title="見開き全体を表示 (Ctrl/⌘ + 0)"
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                >
                  <Maximize2 className="h-3 w-3 text-slate-300" />
                  <span>全体</span>
                </button>
              )}

              <select
                value={spreadCursor}
                aria-label="見開きジャンプ"
                onChange={(e) => setSpreadCursor(Number(e.target.value))}
                className="rounded border border-slate-700 bg-slate-800 px-2 py-1 font-code text-[11px] text-slate-100"
              >
                {spreads.map((sp, idx) => {
                  const labels = [sp.right?.info.pageNumber, sp.left?.info.pageNumber]
                    .filter((n): n is number => typeof n === 'number')
                    .sort((a, b) => a - b)
                    .map((n) => `P${n}`)
                    .join('–');
                  return (
                    <option key={sp.spreadIndex} value={idx}>
                      見開き {idx + 1} ({labels})
                    </option>
                  );
                })}
              </select>

              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  disabled={binding === 'rtl' ? spreadCursor >= spreads.length - 1 : spreadCursor <= 0}
                  onClick={() =>
                    setSpreadCursor((prev) =>
                      binding === 'rtl'
                        ? Math.min(spreads.length - 1, prev + 1)
                        : Math.max(0, prev - 1)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>{binding === 'rtl' ? '次の見開き' : '前の見開き'}</span>
                </button>
                <button
                  type="button"
                  disabled={binding === 'rtl' ? spreadCursor <= 0 : spreadCursor >= spreads.length - 1}
                  onClick={() =>
                    setSpreadCursor((prev) =>
                      binding === 'rtl'
                        ? Math.max(0, prev - 1)
                        : Math.min(spreads.length - 1, prev + 1)
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 disabled:opacity-35"
                >
                  <span>{binding === 'rtl' ? '前の見開き' : '次の見開き'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Spread Book Viewport (Scroll-safe m-auto + Space pan) */}
          <div
            ref={spreadViewportRef}
            onPointerDown={(e) => handleViewportPointerDown(e, isSpacePanning)}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerUp}
            className={`flex-1 overflow-auto p-4 sm:p-6 ${
              isPanningDrag
                ? 'cursor-grabbing select-none'
                : isSpacePanning
                  ? 'cursor-grab select-none'
                  : ''
            }`}
          >
            <div className="flex min-h-full min-w-full">
              <div className="m-auto flex shrink-0 items-start gap-1.5 sm:gap-2">
                {[
                  { slot: activeSpread.left, sideLabel: '左ページ' },
                  { slot: activeSpread.right, sideLabel: '右ページ' },
                ].map(({ slot, sideLabel }, colIdx) => {
                  if (!slot) {
                    return (
                      <div
                        key={colIdx}
                        style={{
                          width: `${spreadPageWidthPx}px`,
                          height: `${spreadPageHeightPx}px`,
                        }}
                        className="flex shrink-0 flex-col items-center justify-center rounded-sm border border-dashed border-slate-700 bg-slate-800/40 text-xs text-slate-500"
                      >
                        <span>{sideLabel}（表紙裏／余白）</span>
                      </div>
                    );
                  }

                  const asset = getMangaNameForPage(scene, slot.pageIndex);
                  const bubbles = buildAutoBubblePlacements(
                    slot.page,
                    binding,
                    asset?.guideTemplate ?? 'grid_5',
                    asset?.bubbles
                  );
                  const stats = countPageStats(slot.page);

                  return (
                    <div
                      key={slot.page.id}
                      style={{ width: `${spreadPageWidthPx}px` }}
                      className="flex shrink-0 flex-col items-center gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isSpacePanning) return;
                          setActivePageIndex(slot.pageIndex);
                          setStudioMode('draw');
                        }}
                        style={{
                          width: `${spreadPageWidthPx}px`,
                          height: `${spreadPageHeightPx}px`,
                        }}
                        title="クリックしてこのページのネームを作画・編集"
                        className={`group relative shrink-0 overflow-hidden rounded-sm bg-white shadow-2xl ring-1 ring-white/10 transition-shadow hover:ring-2 hover:ring-sky-400 ${
                          isSpacePanning ? 'pointer-events-none' : ''
                        }`}
                      >
                        {(() => {
                          const displaySrc =
                            excludeDraftInSpread && draftExcludedPageUrls[slot.pageIndex]
                              ? draftExcludedPageUrls[slot.pageIndex]
                              : asset?.dataUrl;
                          return displaySrc ? (
                            <img
                              src={displaySrc}
                              alt={`P${slot.info.pageNumber}`}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-slate-400">
                              <ImageIcon className="h-8 w-8 opacity-30" />
                              <span className="text-xs">P{slot.info.pageNumber} ネーム未作画</span>
                              <span className="text-[10px] text-slate-400">
                                クリックして作画を開始
                              </span>
                            </div>
                          );
                        })()}
                        {showBubbles &&
                          renderSpeechBubbleLayer(slot.page, bubbles, false, spreadEffectiveScale)}

                        {/* Subtle Hover Edit Prompt */}
                        <span className="pointer-events-none absolute bottom-2 right-2 rounded bg-slate-900/80 px-2 py-0.5 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                          クリックで編集
                        </span>
                      </button>

                      <div className="flex w-full items-center justify-between px-1 text-[11px] text-slate-300">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-code font-bold text-white">
                            P{slot.info.pageNumber}
                          </span>
                          {slot.info.isTurnPage && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              めくり
                            </span>
                          )}
                          {slot.page.note.trim() && (
                            <span className="truncate text-[10px] text-slate-400">
                              {slot.page.note.trim()}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-code text-[10px] text-slate-400 tabular-nums">
                          {stats.panelCount}コマ · {stats.totalChars}字
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* OPTION 5: IN-APP PRINT / PDF PREVIEW SHEET MODAL                  */}
      {/* ================================================================= */}
      {printSheetOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/75 backdrop-blur-xs">
          {/* Modal Toolbar (Hidden in Print) */}
          <div className="manga-name-no-print flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 bg-slate-900 px-4 py-2.5 text-white">
            <div className="flex items-center gap-2">
              <Printer className="h-4 w-4 text-slate-300" />
              <span className="text-sm font-semibold">印刷・PDF用 ネームシート</span>
              <span className="text-xs text-slate-400">
                （{scene.title} · 全{pages.length}P）
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-200 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={excludeDraftInSpread}
                  onChange={(e) => setExcludeDraftInSpread(e.target.checked)}
                />
                <span>下書き非表示</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-200 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={showBubbles}
                  onChange={(e) => setShowBubbles(e.target.checked)}
                />
                <span>フキダシ表示</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-200 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={printIncludeNotes}
                  onChange={(e) => setPrintIncludeNotes(e.target.checked)}
                />
                <span>狙いメモを表示</span>
              </label>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>印刷 / PDFとして保存</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintSheetOpen(false)}
                className="rounded border border-slate-600 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
              >
                閉じる
              </button>
            </div>
          </div>

          {/* Printable Sheet Body */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="manga-name-print-sheet mx-auto max-w-5xl rounded-lg bg-white p-6 shadow-xl space-y-6">
              <div className="flex items-baseline justify-between border-b border-slate-300 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {scene.title || 'マンガ脚本'} — ネームシート
                  </h2>
                  <p className="text-xs text-slate-500">
                    全{pages.length}ページ · {binding === 'rtl' ? '右綴じ' : '左綴じ'} ·{' '}
                    {isAdult ? 'R18モード' : '一般用モード'}
                  </p>
                </div>
                <span className="font-code text-xs text-slate-400">
                  {new Date().toLocaleDateString('ja-JP')}
                </span>
              </div>

              <div className="space-y-6">
                {spreads.map((sp) => (
                  <div
                    key={sp.spreadIndex}
                    className="break-inside-avoid grid grid-cols-2 gap-3 border-b border-slate-200 pb-5 last:border-b-0"
                  >
                    {[sp.left, sp.right].map((slot, sIdx) => {
                      if (!slot) {
                        return (
                          <div
                            key={sIdx}
                            className="flex aspect-[708/1000] items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400"
                          >
                            余白
                          </div>
                        );
                      }
                      const asset = getMangaNameForPage(scene, slot.pageIndex);
                      const bubbles = buildAutoBubblePlacements(
                        slot.page,
                        binding,
                        asset?.guideTemplate ?? 'grid_5',
                        asset?.bubbles
                      );
                      return (
                        <div key={slot.page.id} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-code font-bold text-slate-900">
                              P{slot.info.pageNumber}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {slot.info.shortLabel}
                            </span>
                          </div>
                          <div className="relative aspect-[708/1000] w-full overflow-hidden rounded border border-slate-300 bg-white">
                            {(() => {
                              const printSrc =
                                excludeDraftInSpread && draftExcludedPageUrls[slot.pageIndex]
                                  ? draftExcludedPageUrls[slot.pageIndex]
                                  : asset?.dataUrl;
                              return printSrc ? (
                                <img
                                  src={printSrc}
                                  alt={`P${slot.info.pageNumber}`}
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-xs text-slate-300">
                                  （未作画）
                                </div>
                              );
                            })()}
                            {showBubbles && renderSpeechBubbleLayer(slot.page, bubbles, false, 0.62)}
                          </div>
                          {printIncludeNotes && slot.page.note.trim() && (
                            <p className="text-[11px] text-slate-600">
                              狙い: {slot.page.note.trim()}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
