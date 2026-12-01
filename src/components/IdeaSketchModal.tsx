import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  CopyPlus,
  Eraser,
  Eye,
  EyeOff,
  Grid,
  GripVertical,
  Highlighter,
  Layers,
  Lock,
  Merge,
  Pencil,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  ActiveMode,
  IllustrationAspectRatio,
  ReferenceImage,
  SketchLayerBlendMode,
  VisibilityType,
} from '../types/scenario';
import { ILLUSTRATION_ASPECT_META } from '../utils/ideaUtils';
import {
  clampMarkerOpacity,
  clearCanvas2D,
  commitOverlayStrokeToMain,
  DEFAULT_IDEA_MARKER_OPACITY,
  drawIncrementalSmoothSegment,
  finalizeIncrementalSmoothStroke,
  MARKER_OPACITY_MAX,
  MARKER_OPACITY_MIN,
  renderOverlayMarkerStroke,
  shouldAppendStrokePoint,
  type StrokePoint,
} from '../utils/canvasStrokeEngine';
import {
  DEFAULT_IDEA_SKETCH_TOOL_SIZES,
  IDEA_SKETCH_BRUSH_SIZES_STORAGE_KEY,
  IDEA_SKETCH_TOOL_LABELS,
  clampBrushSizePx,
  loadPersistedToolSizes,
  resolveBrushSizeShortcutDirection,
  savePersistedToolSizes,
  stepBrushSizePx,
  type IdeaSketchToolSizeMap,
} from '../utils/brushSizeUtils';
import { BrushSizeControl, CanvasBrushCursorOverlay } from './BrushSizeControl';
import {
  buildDuplicateLayerName,
  buildDuplicateSketchLabel,
  canMergeLayerDown,
  clampLayerOpacity,
  computeContainFitRect,
  computeSketchDimensionsForAspect,
  computeSketchDimensionsFromSource,
  createSketchLayerMeta,
  detectClosestSketchAspect,
  getNextDefaultLayerName,
  isRoughSketchImage,
  LAYER_OPACITY_MAX,
  LAYER_OPACITY_MIN,
  MAX_SKETCH_LAYERS,
  moveLayerRelativeToTarget,
  reorderLayerList,
  resolveRestoredActiveLayerId,
  serializeSketchLayersForSave,
  shouldPersistSketchLayers,
  SKETCH_ASPECT_OPTIONS,
  type SketchAspectSelection,
  type SketchLayerMeta,
} from '../utils/ideaSketchUtils';

export type SketchSaveMode = 'create' | 'overwrite' | 'duplicate';

interface IdeaSketchModalProps {
  isOpen: boolean;
  initialAspectRatio?: IllustrationAspectRatio;
  activeMode: ActiveMode;
  defaultLabel: string;
  editingImage?: ReferenceImage | null;
  canDuplicate?: boolean;
  onClose: () => void;
  onSaveSketch: (image: ReferenceImage, mode: SketchSaveMode) => void;
}

type SketchTool = 'pen' | 'marker' | 'eraser';

type LayerUndoEntry =
  | {
      kind: 'layer_pixels';
      layerId: string;
      imageData: ImageData;
      layersMeta: SketchLayerMeta[];
      activeLayerId: string;
    }
  | {
      kind: 'full';
      layersMeta: SketchLayerMeta[];
      activeLayerId: string;
      pixelsByLayerId: Record<string, ImageData>;
    };

const MAX_UNDO_HISTORY = 20;

const SKETCH_COLORS = [
  { hex: '#1e293b', label: 'インク黒' },
  { hex: '#64748b', label: '鉛筆グレー' },
  { hex: '#e11d48', label: '赤アタリ' },
  { hex: '#2563eb', label: '青アタリ' },
  { hex: '#b45309', label: 'セピア' },
  { hex: '#16a34a', label: '緑メモ' },
];

const LAYER_THUMB_WIDTH = 48;
const LAYER_THUMB_HEIGHT = 36;
const LAYER_DRAG_THRESHOLD_PX = 4;

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function renderLayerThumbnailDataUrl(
  sourceCanvas: HTMLCanvasElement | undefined,
  thumbCanvas: HTMLCanvasElement
): string {
  const ctx = thumbCanvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, thumbCanvas.width, thumbCanvas.height);
  if (!sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) {
    return '';
  }
  const rect = computeContainFitRect(
    sourceCanvas.width,
    sourceCanvas.height,
    thumbCanvas.width,
    thumbCanvas.height
  );
  ctx.drawImage(sourceCanvas, rect.x, rect.y, rect.width, rect.height);
  try {
    return thumbCanvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

interface LoadedSavedLayer {
  meta: SketchLayerMeta;
  img: HTMLImageElement | null;
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export const IdeaSketchModal: React.FC<IdeaSketchModalProps> = ({
  isOpen,
  initialAspectRatio = '4:3',
  activeMode,
  defaultLabel,
  editingImage = null,
  canDuplicate = true,
  onClose,
  onSaveSketch,
}) => {
  const isAdult = activeMode === 'adult';
  const isEditMode = Boolean(editingImage);
  const isEditingRoughSketch = editingImage ? isRoughSketchImage(editingImage) : false;

  // Visible composite display canvas + offscreen per-layer pixel buffers + isolated marker stroke buffer
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const brushCursorRef = useRef<HTMLDivElement>(null);
  const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const markerBufferCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Layer D&D refs (Pointer-event based for mouse / trackpad / pen / touch / iframe safety)
  const layerRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const layerDragRef = useRef<{
    pointerId: number;
    sourceId: string;
    startY: number;
    active: boolean;
  } | null>(null);
  const dropIndicatorRef = useRef<{
    targetId: string;
    position: 'above' | 'below';
  } | null>(null);

  const activeStrokeRef = useRef<{
    pointerId: number;
    layerId: string;
    tool: SketchTool;
    color: string;
    lineWidth: number;
    opacity: number;
    points: StrokePoint[];
  } | null>(null);
  const undoStackRef = useRef<LayerUndoEntry[]>([]);
  const pendingResizeLayersRef = useRef<{
    layersMeta: SketchLayerMeta[];
    activeLayerId: string;
    canvases: Map<string, HTMLCanvasElement>;
  } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const [aspect, setAspect] = useState<SketchAspectSelection>(
    initialAspectRatio === 'free' ? '4:3' : initialAspectRatio
  );
  const [sourceDims, setSourceDims] = useState<{ width: number; height: number } | null>(null);
  const [loadedSourceImg, setLoadedSourceImg] = useState<HTMLImageElement | null>(null);
  const [loadedSavedLayers, setLoadedSavedLayers] = useState<{
    layers: LoadedSavedLayer[];
    activeLayerId?: string;
  } | null>(null);
  const [isLoadingSource, setIsLoadingSource] = useState(false);
  const [sessionNonce, setSessionNonce] = useState(0);

  // Layer stack state (stored bottom-to-top; displayed top-to-bottom in panel)
  const [layers, setLayers] = useState<SketchLayerMeta[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string>('');
  const [showLayerPanel, setShowLayerPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [stylusOnlyMode, setStylusOnlyMode] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('foliocraft_stylus_only_mode') === '1';
    } catch {
      return false;
    }
  });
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
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const [layerNotice, setLayerNotice] = useState<string | null>(null);
  const [layerThumbnails, setLayerThumbnails] = useState<Record<string, string>>({});
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    targetId: string;
    position: 'above' | 'below';
  } | null>(null);

  // Sync refs so compositing & pointer handlers always read latest layer stack synchronously
  const layersRef = useRef<SketchLayerMeta[]>(layers);
  const activeLayerIdRef = useRef<string>(activeLayerId);
  layersRef.current = layers;
  activeLayerIdRef.current = activeLayerId;

  const [tool, setTool] = useState<SketchTool>('pen');
  const [color, setColor] = useState('#1e293b');
  const [toolSizes, setToolSizes] = useState<IdeaSketchToolSizeMap>(() =>
    loadPersistedToolSizes(IDEA_SKETCH_BRUSH_SIZES_STORAGE_KEY, DEFAULT_IDEA_SKETCH_TOOL_SIZES)
  );
  const [isCursorInsideCanvas, setIsCursorInsideCanvas] = useState(false);
  const [canvasDisplayScale, setCanvasDisplayScale] = useState<number>(1);
  const [markerOpacity, setMarkerOpacity] = useState<number>(DEFAULT_IDEA_MARKER_OPACITY);

  const currentBrushSizePx = toolSizes[tool];

  const handleChangeCurrentToolSizePx = useCallback(
    (nextPx: number) => {
      const clamped = clampBrushSizePx(nextPx, DEFAULT_IDEA_SKETCH_TOOL_SIZES[tool]);
      setToolSizes((prev) => {
        if (prev[tool] === clamped) return prev;
        const updated = { ...prev, [tool]: clamped };
        savePersistedToolSizes(IDEA_SKETCH_BRUSH_SIZES_STORAGE_KEY, updated);
        return updated;
      });
    },
    [tool]
  );
  const [showGrid, setShowGrid] = useState(true);
  const [includeGridOnSave, setIncludeGridOnSave] = useState(false);
  const [keepLayersOnSave, setKeepLayersOnSave] = useState<boolean>(true);
  const [label, setLabel] = useState(defaultLabel);
  const [visibility, setVisibility] = useState<VisibilityType>(
    isAdult ? 'adult_only' : 'common'
  );
  const [canUndo, setCanUndo] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const dims = useMemo(() => {
    if (aspect === 'original' && sourceDims) {
      return sourceDims;
    }
    const preset: IllustrationAspectRatio = aspect === 'original' ? '4:3' : aspect;
    return computeSketchDimensionsForAspect(preset);
  }, [aspect, sourceDims]);

  const activeLayer = useMemo(
    () => layers.find((l) => l.id === activeLayerId) ?? layers[layers.length - 1] ?? null,
    [layers, activeLayerId]
  );

  const showTransientNotice = useCallback((msg: string) => {
    setLayerNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setLayerNotice((cur) => (cur === msg ? null : cur));
      noticeTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const ensureMarkerBuffer = useCallback((width: number, height: number): HTMLCanvasElement => {
    const cur = markerBufferCanvasRef.current;
    if (cur && cur.width === width && cur.height === height) {
      return cur;
    }
    const next = createOffscreenCanvas(width, height);
    markerBufferCanvasRef.current = next;
    return next;
  }, []);

  const ensureThumbCanvas = useCallback((): HTMLCanvasElement => {
    if (!thumbCanvasRef.current) {
      thumbCanvasRef.current = createOffscreenCanvas(LAYER_THUMB_WIDTH, LAYER_THUMB_HEIGHT);
    }
    return thumbCanvasRef.current;
  }, []);

  // Option 4: Refresh a single layer's mini thumbnail (only on discrete commits, never during pointermove)
  const refreshLayerThumbnail = useCallback(
    (layerId: string) => {
      const thumbCanvas = ensureThumbCanvas();
      const src = layerCanvasesRef.current.get(layerId);
      const url = renderLayerThumbnailDataUrl(src, thumbCanvas);
      setLayerThumbnails((prev) => (prev[layerId] === url ? prev : { ...prev, [layerId]: url }));
    },
    [ensureThumbCanvas]
  );

  // Option 4: Refresh all layer mini thumbnails (on load, restore, undo-full, merge, resize)
  const refreshAllLayerThumbnails = useCallback(
    (list: readonly SketchLayerMeta[]) => {
      const thumbCanvas = ensureThumbCanvas();
      const next: Record<string, string> = {};
      for (const layer of list) {
        const src = layerCanvasesRef.current.get(layer.id);
        next[layer.id] = renderLayerThumbnailDataUrl(src, thumbCanvas);
      }
      setLayerThumbnails(next);
    },
    [ensureThumbCanvas]
  );

  /**
   * Composites all visible layers bottom-to-top onto the visible display canvas,
   * applying each layer's blend mode (normal / multiply) & opacity and injecting
   * the in-progress semi-transparent marker buffer at the exact Z-index of the active layer.
   */
  const compositeLayersToDisplay = useCallback(
    (overrideLayers?: readonly SketchLayerMeta[]) => {
      const displayCanvas = displayCanvasRef.current;
      if (!displayCanvas) return;
      const ctx = displayCanvas.getContext('2d');
      if (!ctx) return;

      const list = overrideLayers ?? layersRef.current;
      const activeStroke = activeStrokeRef.current;
      const markerBuf = markerBufferCanvasRef.current;

      ctx.save();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, displayCanvas.width, displayCanvas.height);

      for (const layer of list) {
        if (!layer.visible) continue;
        const compositeOp: GlobalCompositeOperation =
          layer.blendMode === 'multiply' ? 'multiply' : 'source-over';
        const layerCanvas = layerCanvasesRef.current.get(layer.id);
        if (layerCanvas) {
          ctx.globalCompositeOperation = compositeOp;
          ctx.globalAlpha = clampLayerOpacity(layer.opacity);
          ctx.drawImage(layerCanvas, 0, 0);
        }
        // Live Z-ordered preview for isolated semi-transparent marker stroke
        if (
          activeStroke &&
          activeStroke.tool === 'marker' &&
          activeStroke.layerId === layer.id &&
          markerBuf
        ) {
          ctx.globalCompositeOperation = compositeOp;
          ctx.globalAlpha = clampLayerOpacity(layer.opacity) * activeStroke.opacity;
          ctx.drawImage(markerBuf, 0, 0);
        }
      }

      ctx.restore();
    },
    []
  );

  /**
   * Builds the initial layer stack for either a new blank canvas or a loaded source image.
   */
  const initializeLayerStack = useCallback(
    (width: number, height: number, sourceImg: HTMLImageElement | null, isRoughSource: boolean) => {
      activeStrokeRef.current = null;
      const markerBuf = ensureMarkerBuffer(width, height);
      clearCanvas2D(markerBuf);

      const nextMap = new Map<string, HTMLCanvasElement>();
      let nextLayers: SketchLayerMeta[];
      let nextActiveId: string;

      if (sourceImg) {
        const rect = computeContainFitRect(
          sourceImg.naturalWidth || sourceImg.width,
          sourceImg.naturalHeight || sourceImg.height,
          width,
          height
        );

        if (isRoughSource) {
          // Saved rough sketch: start with editable base rough layer
          const baseMeta = createSketchLayerMeta('元ラフ', {
            locked: false,
            isSourceLayer: true,
          });
          const baseCanvas = createOffscreenCanvas(width, height);
          const bCtx = baseCanvas.getContext('2d');
          if (bCtx) {
            bCtx.drawImage(sourceImg, rect.x, rect.y, rect.width, rect.height);
          }
          nextMap.set(baseMeta.id, baseCanvas);
          nextLayers = [baseMeta];
          nextActiveId = baseMeta.id;
        } else {
          // Uploaded reference image: lock source image on bottom + fresh editable overlay on top
          const srcMeta = createSketchLayerMeta('元画像', {
            locked: true,
            isSourceLayer: true,
          });
          const srcCanvas = createOffscreenCanvas(width, height);
          const sCtx = srcCanvas.getContext('2d');
          if (sCtx) {
            sCtx.drawImage(sourceImg, rect.x, rect.y, rect.width, rect.height);
          }

          const drawMeta = createSketchLayerMeta('赤入れ・加筆', {
            locked: false,
          });
          const drawCanvas = createOffscreenCanvas(width, height);

          nextMap.set(srcMeta.id, srcCanvas);
          nextMap.set(drawMeta.id, drawCanvas);
          nextLayers = [srcMeta, drawMeta];
          nextActiveId = drawMeta.id;
        }
      } else {
        // New blank sketch
        const baseMeta = createSketchLayerMeta('レイヤー 1');
        const baseCanvas = createOffscreenCanvas(width, height);
        nextMap.set(baseMeta.id, baseCanvas);
        nextLayers = [baseMeta];
        nextActiveId = baseMeta.id;
      }

      layerCanvasesRef.current = nextMap;
      layersRef.current = nextLayers;
      activeLayerIdRef.current = nextActiveId;
      setLayers(nextLayers);
      setActiveLayerId(nextActiveId);
      setRenamingLayerId(null);
      compositeLayersToDisplay(nextLayers);
      refreshAllLayerThumbnails(nextLayers);
    },
    [ensureMarkerBuffer, compositeLayersToDisplay, refreshAllLayerThumbnails]
  );

  const restoreSavedLayersStack = useCallback(
    (
      width: number,
      height: number,
      saved: { layers: LoadedSavedLayer[]; activeLayerId?: string }
    ) => {
      activeStrokeRef.current = null;
      const markerBuf = ensureMarkerBuffer(width, height);
      clearCanvas2D(markerBuf);

      const nextMap = new Map<string, HTMLCanvasElement>();
      const nextLayers: SketchLayerMeta[] = [];

      for (const entry of saved.layers) {
        const metaCopy: SketchLayerMeta = { ...entry.meta };
        const layerCanvas = createOffscreenCanvas(width, height);
        if (entry.img) {
          const rect = computeContainFitRect(
            entry.img.naturalWidth || entry.img.width,
            entry.img.naturalHeight || entry.img.height,
            width,
            height
          );
          const ctx = layerCanvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(entry.img, rect.x, rect.y, rect.width, rect.height);
          }
        }
        nextMap.set(metaCopy.id, layerCanvas);
        nextLayers.push(metaCopy);
      }

      const nextActiveId = resolveRestoredActiveLayerId(nextLayers, saved.activeLayerId);
      layerCanvasesRef.current = nextMap;
      layersRef.current = nextLayers;
      activeLayerIdRef.current = nextActiveId;
      setLayers(nextLayers);
      setActiveLayerId(nextActiveId);
      setRenamingLayerId(null);
      compositeLayersToDisplay(nextLayers);
      refreshAllLayerThumbnails(nextLayers);
    },
    [ensureMarkerBuffer, compositeLayersToDisplay, refreshAllLayerThumbnails]
  );

  // Initialize session metadata whenever modal opens or editingImage changes
  useEffect(() => {
    if (!isOpen) return;

    activeStrokeRef.current = null;
    layerDragRef.current = null;
    dropIndicatorRef.current = null;
    pendingResizeLayersRef.current = null;
    undoStackRef.current = [];
    setCanUndo(false);
    setHasUnsavedChanges(false);
    setConfirmDiscard(false);
    setIncludeGridOnSave(false);
    setKeepLayersOnSave(true);
    setRenamingLayerId(null);
    setLayerNotice(null);
    setDraggingLayerId(null);
    setDropIndicator(null);

    if (editingImage) {
      const rough = isRoughSketchImage(editingImage);
      const hasSavedLayers =
        Array.isArray(editingImage.sketchLayers) && editingImage.sketchLayers.length > 0;
      setLabel(editingImage.label || defaultLabel);
      setVisibility(editingImage.visibility);
      // Reference images default to red annotation pen; rough sketches default to ink black
      setColor(rough ? '#1e293b' : '#e11d48');
      setTool('pen');

      if (editingImage.width && editingImage.height) {
        const approxDims = computeSketchDimensionsFromSource(
          editingImage.width,
          editingImage.height
        );
        setSourceDims(approxDims);
        setAspect(detectClosestSketchAspect(approxDims.width, approxDims.height));
      } else {
        setSourceDims(null);
        setAspect('4:3');
      }

      setLoadedSourceImg(null);
      setLoadedSavedLayers(null);
      setIsLoadingSource(true);

      let cancelled = false;

      if (hasSavedLayers && editingImage.sketchLayers) {
        const rawSavedLayers = editingImage.sketchLayers;
        void (async () => {
          const loadedEntries: LoadedSavedLayer[] = await Promise.all(
            rawSavedLayers.map(async (layer) => ({
              meta: {
                id: layer.id,
                name: layer.name,
                visible: layer.visible,
                locked: layer.locked,
                opacity: clampLayerOpacity(layer.opacity),
                blendMode: layer.blendMode === 'multiply' ? 'multiply' : 'normal',
                isSourceLayer: layer.isSourceLayer,
              },
              img: layer.dataUrl ? await loadImageElement(layer.dataUrl) : null,
            }))
          );
          if (cancelled) return;

          // Determine canonical dimensions from metadata, first loaded layer, or flattened image
          let natW = editingImage.width ?? 0;
          let natH = editingImage.height ?? 0;
          if (!natW || !natH) {
            const firstImg = loadedEntries.find((e) => e.img)?.img;
            if (firstImg) {
              natW = firstImg.naturalWidth;
              natH = firstImg.naturalHeight;
            } else {
              const flatImg = await loadImageElement(editingImage.dataUrl);
              if (cancelled) return;
              if (flatImg) {
                natW = flatImg.naturalWidth;
                natH = flatImg.naturalHeight;
              }
            }
          }

          if (natW > 0 && natH > 0) {
            const exactDims = computeSketchDimensionsFromSource(natW, natH);
            setSourceDims(exactDims);
            setAspect(detectClosestSketchAspect(exactDims.width, exactDims.height));
          }

          setLoadedSavedLayers({
            layers: loadedEntries,
            activeLayerId: editingImage.sketchActiveLayerId,
          });
          setIsLoadingSource(false);
          setSessionNonce((n) => n + 1);
        })();

        return () => {
          cancelled = true;
        };
      }

      // Flat legacy sketch or external reference image
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        const exactDims = computeSketchDimensionsFromSource(img.naturalWidth, img.naturalHeight);
        setSourceDims(exactDims);
        setAspect(detectClosestSketchAspect(exactDims.width, exactDims.height));
        setLoadedSourceImg(img);
        setIsLoadingSource(false);
        setSessionNonce((n) => n + 1);
      };
      img.onerror = () => {
        if (cancelled) return;
        setLoadedSourceImg(null);
        setIsLoadingSource(false);
        setSessionNonce((n) => n + 1);
      };
      img.src = editingImage.dataUrl;

      return () => {
        cancelled = true;
      };
    }

    // New blank sketch
    setSourceDims(null);
    setLoadedSourceImg(null);
    setLoadedSavedLayers(null);
    setIsLoadingSource(false);
    setAspect(initialAspectRatio === 'free' ? '4:3' : initialAspectRatio);
    setLabel(defaultLabel);
    setVisibility(isAdult ? 'adult_only' : 'common');
    setColor('#1e293b');
    setTool('pen');
    setSessionNonce((n) => n + 1);
  }, [isOpen, editingImage, initialAspectRatio, defaultLabel, isAdult]);

  // Apply layer stack initialization or aspect-ratio migration after displayCanvas dims commit
  useEffect(() => {
    if (!isOpen) return;
    if (!displayCanvasRef.current) return;

    // Case 1: User manually changed aspect ratio -> migrate every layer centered
    const pending = pendingResizeLayersRef.current;
    if (pending) {
      pendingResizeLayersRef.current = null;
      activeStrokeRef.current = null;
      const markerBuf = ensureMarkerBuffer(dims.width, dims.height);
      clearCanvas2D(markerBuf);

      const resizedMap = new Map<string, HTMLCanvasElement>();
      for (const layer of pending.layersMeta) {
        const oldCanvas = pending.canvases.get(layer.id);
        const nextCanvas = createOffscreenCanvas(dims.width, dims.height);
        if (oldCanvas) {
          const rect = computeContainFitRect(
            oldCanvas.width,
            oldCanvas.height,
            dims.width,
            dims.height
          );
          const nCtx = nextCanvas.getContext('2d');
          if (nCtx) {
            nCtx.drawImage(oldCanvas, rect.x, rect.y, rect.width, rect.height);
          }
        }
        resizedMap.set(layer.id, nextCanvas);
      }

      layerCanvasesRef.current = resizedMap;
      layersRef.current = pending.layersMeta;
      activeLayerIdRef.current = pending.activeLayerId;
      setLayers(pending.layersMeta);
      setActiveLayerId(pending.activeLayerId);
      undoStackRef.current = [];
      setCanUndo(false);
      compositeLayersToDisplay(pending.layersMeta);
      refreshAllLayerThumbnails(pending.layersMeta);
      return;
    }

    // Case 2: Edit mode source load (multi-layer restore OR flat source image)
    if (editingImage) {
      if (loadedSavedLayers) {
        restoreSavedLayersStack(dims.width, dims.height, loadedSavedLayers);
      } else if (loadedSourceImg) {
        initializeLayerStack(dims.width, dims.height, loadedSourceImg, isEditingRoughSketch);
      } else {
        // Clear display to white while source loads
        const ctx = displayCanvasRef.current.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, dims.width, dims.height);
        }
      }
      undoStackRef.current = [];
      setCanUndo(false);
      return;
    }

    // Case 3: New blank sketch
    initializeLayerStack(dims.width, dims.height, null, false);
    undoStackRef.current = [];
    setCanUndo(false);
  }, [
    isOpen,
    dims.width,
    dims.height,
    sessionNonce,
    editingImage,
    loadedSavedLayers,
    loadedSourceImg,
    isEditingRoughSketch,
    ensureMarkerBuffer,
    restoreSavedLayersStack,
    initializeLayerStack,
    compositeLayersToDisplay,
    refreshAllLayerThumbnails,
  ]);

  // Re-composite whenever layer metadata (visibility / opacity / order) updates
  useEffect(() => {
    if (!isOpen) return;
    compositeLayersToDisplay(layers);
  }, [isOpen, layers, compositeLayersToDisplay]);

  // Undo snapshot helpers
  const pushLayerPixelsUndo = useCallback((layerId: string) => {
    const canvas = layerCanvasesRef.current.get(layerId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      const entry: LayerUndoEntry = {
        kind: 'layer_pixels',
        layerId,
        imageData: ctx.getImageData(0, 0, canvas.width, canvas.height),
        layersMeta: layersRef.current.map((l) => ({ ...l })),
        activeLayerId: activeLayerIdRef.current,
      };
      undoStackRef.current.push(entry);
      if (undoStackRef.current.length > MAX_UNDO_HISTORY) {
        undoStackRef.current.shift();
      }
      setCanUndo(true);
    } catch {
      // Ignore memory error on snapshot
    }
  }, []);

  const pushFullLayersUndo = useCallback(() => {
    try {
      const pixelsByLayerId: Record<string, ImageData> = {};
      for (const layer of layersRef.current) {
        const canvas = layerCanvasesRef.current.get(layer.id);
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          pixelsByLayerId[layer.id] = ctx.getImageData(0, 0, canvas.width, canvas.height);
        }
      }
      const entry: LayerUndoEntry = {
        kind: 'full',
        layersMeta: layersRef.current.map((l) => ({ ...l })),
        activeLayerId: activeLayerIdRef.current,
        pixelsByLayerId,
      };
      undoStackRef.current.push(entry);
      if (undoStackRef.current.length > MAX_UNDO_HISTORY) {
        undoStackRef.current.shift();
      }
      setCanUndo(true);
    } catch {
      // Ignore memory error on snapshot
    }
  }, []);

  const handleUndo = useCallback(() => {
    activeStrokeRef.current = null;
    clearCanvas2D(markerBufferCanvasRef.current);
    if (undoStackRef.current.length === 0) return;

    const entry = undoStackRef.current.pop();
    if (!entry) return;

    if (entry.kind === 'layer_pixels') {
      const canvas = layerCanvasesRef.current.get(entry.layerId);
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.putImageData(entry.imageData, 0, 0);
      }
      layersRef.current = entry.layersMeta;
      activeLayerIdRef.current = entry.activeLayerId;
      setLayers(entry.layersMeta);
      setActiveLayerId(entry.activeLayerId);
      compositeLayersToDisplay(entry.layersMeta);
      refreshLayerThumbnail(entry.layerId);
    } else {
      const restoredMap = new Map<string, HTMLCanvasElement>();
      for (const layer of entry.layersMeta) {
        const c = createOffscreenCanvas(dims.width, dims.height);
        const snap = entry.pixelsByLayerId[layer.id];
        if (snap) {
          const ctx = c.getContext('2d');
          ctx?.putImageData(snap, 0, 0);
        }
        restoredMap.set(layer.id, c);
      }
      layerCanvasesRef.current = restoredMap;
      layersRef.current = entry.layersMeta;
      activeLayerIdRef.current = entry.activeLayerId;
      setLayers(entry.layersMeta);
      setActiveLayerId(entry.activeLayerId);
      compositeLayersToDisplay(entry.layersMeta);
      refreshAllLayerThumbnails(entry.layersMeta);
    }

    setCanUndo(undoStackRef.current.length > 0);
  }, [
    dims.width,
    dims.height,
    compositeLayersToDisplay,
    refreshLayerThumbnail,
    refreshAllLayerThumbnails,
  ]);

  // ============================================================
  // Layer Management Operations (方向性B + 操作案② + Options 1-4)
  // ============================================================

  const handleAddLayer = () => {
    if (layers.length >= MAX_SKETCH_LAYERS) {
      showTransientNotice(`レイヤーは最大${MAX_SKETCH_LAYERS}枚まで追加できます。`);
      return;
    }
    pushFullLayersUndo();
    const newMeta = createSketchLayerMeta(getNextDefaultLayerName(layers));
    const newCanvas = createOffscreenCanvas(dims.width, dims.height);
    layerCanvasesRef.current.set(newMeta.id, newCanvas);

    // Insert right above the currently active layer
    const activeIdx = layers.findIndex((l) => l.id === activeLayerId);
    const nextLayers = [...layers];
    if (activeIdx >= 0) {
      nextLayers.splice(activeIdx + 1, 0, newMeta);
    } else {
      nextLayers.push(newMeta);
    }

    layersRef.current = nextLayers;
    activeLayerIdRef.current = newMeta.id;
    setLayers(nextLayers);
    setActiveLayerId(newMeta.id);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
    refreshLayerThumbnail(newMeta.id);
  };

  const handleDuplicateLayer = () => {
    if (!activeLayer) return;
    if (layers.length >= MAX_SKETCH_LAYERS) {
      showTransientNotice(`上限（${MAX_SKETCH_LAYERS}枚）のため複製できません。`);
      return;
    }
    pushFullLayersUndo();
    const sourceCanvas = layerCanvasesRef.current.get(activeLayer.id);
    const dupMeta = createSketchLayerMeta(buildDuplicateLayerName(activeLayer.name), {
      visible: activeLayer.visible,
      locked: false,
      opacity: activeLayer.opacity,
      blendMode: activeLayer.blendMode,
    });
    const dupCanvas = createOffscreenCanvas(dims.width, dims.height);
    if (sourceCanvas) {
      const dCtx = dupCanvas.getContext('2d');
      dCtx?.drawImage(sourceCanvas, 0, 0);
    }
    layerCanvasesRef.current.set(dupMeta.id, dupCanvas);

    const activeIdx = layers.findIndex((l) => l.id === activeLayer.id);
    const nextLayers = [...layers];
    nextLayers.splice(activeIdx >= 0 ? activeIdx + 1 : nextLayers.length, 0, dupMeta);

    layersRef.current = nextLayers;
    activeLayerIdRef.current = dupMeta.id;
    setLayers(nextLayers);
    setActiveLayerId(dupMeta.id);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
    refreshLayerThumbnail(dupMeta.id);
  };

  const handleDeleteLayer = (targetId: string) => {
    if (layers.length <= 1) {
      showTransientNotice('最後の1枚は削除できません（消去を使うと白紙に戻せます）。');
      return;
    }
    const target = layers.find((l) => l.id === targetId);
    if (!target) return;
    if (target.locked) {
      showTransientNotice(`「${target.name}」はロック中のため削除できません。`);
      return;
    }
    pushFullLayersUndo();
    const idx = layers.findIndex((l) => l.id === targetId);
    const nextLayers = layers.filter((l) => l.id !== targetId);
    layerCanvasesRef.current.delete(targetId);

    const nextActiveId =
      activeLayerId === targetId
        ? (nextLayers[Math.max(0, idx - 1)]?.id ?? nextLayers[0].id)
        : activeLayerId;

    layersRef.current = nextLayers;
    activeLayerIdRef.current = nextActiveId;
    setLayers(nextLayers);
    setActiveLayerId(nextActiveId);
    setLayerThumbnails((prev) => {
      if (!(targetId in prev)) return prev;
      const next = { ...prev };
      delete next[targetId];
      return next;
    });
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    const nextLayers = layers.map((l) =>
      l.id === layerId ? { ...l, visible: !l.visible } : l
    );
    layersRef.current = nextLayers;
    setLayers(nextLayers);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
  };

  const handleToggleLayerLock = (layerId: string) => {
    const nextLayers = layers.map((l) =>
      l.id === layerId ? { ...l, locked: !l.locked } : l
    );
    layersRef.current = nextLayers;
    setLayers(nextLayers);
  };

  const handleChangeLayerOpacity = (layerId: string, nextOpacity: number) => {
    const clamped = clampLayerOpacity(nextOpacity);
    const nextLayers = layers.map((l) =>
      l.id === layerId ? { ...l, opacity: clamped } : l
    );
    layersRef.current = nextLayers;
    setLayers(nextLayers);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
  };

  // Option 3: Toggle Normal / Multiply (White Transparent) blend mode
  const handleChangeLayerBlendMode = (layerId: string, nextBlendMode: SketchLayerBlendMode) => {
    const current = layersRef.current.find((l) => l.id === layerId);
    if (!current || current.blendMode === nextBlendMode) return;
    pushFullLayersUndo();
    const nextLayers = layersRef.current.map((l) =>
      l.id === layerId ? { ...l, blendMode: nextBlendMode } : l
    );
    layersRef.current = nextLayers;
    setLayers(nextLayers);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
  };

  const handleReorderActiveLayer = useCallback(
    (direction: 'up' | 'down') => {
      const currentLayers = layersRef.current;
      const currentActive =
        currentLayers.find((l) => l.id === activeLayerIdRef.current) ??
        currentLayers[currentLayers.length - 1];
      if (!currentActive) return;

      const nextLayers = reorderLayerList(currentLayers, currentActive.id, direction);
      const changed = nextLayers.some((l, i) => l.id !== currentLayers[i]?.id);
      if (!changed) return;

      pushFullLayersUndo();
      layersRef.current = nextLayers;
      setLayers(nextLayers);
      setHasUnsavedChanges(true);
      setConfirmDiscard(false);
      compositeLayersToDisplay(nextLayers);
    },
    [pushFullLayersUndo, compositeLayersToDisplay]
  );

  // 操作案② + Option 1: Pointer-based Drag & Drop reordering with insertion line
  const computeLayerDropTarget = useCallback(
    (clientY: number, sourceId: string): { targetId: string; position: 'above' | 'below' } | null => {
      const currentLayers = layersRef.current;
      if (currentLayers.length <= 1) return null;

      // Panel renders top-to-bottom (reverse of bottom-to-top layers array)
      const displayed = [...currentLayers].reverse();
      const rowEntries: Array<{ id: string; rect: DOMRect }> = [];
      for (const layer of displayed) {
        const el = layerRowRefs.current.get(layer.id);
        if (el) {
          rowEntries.push({ id: layer.id, rect: el.getBoundingClientRect() });
        }
      }
      if (rowEntries.length === 0) return null;

      let targetId: string;
      let position: 'above' | 'below';

      if (clientY <= rowEntries[0].rect.top) {
        targetId = rowEntries[0].id;
        position = 'above';
      } else if (clientY >= rowEntries[rowEntries.length - 1].rect.bottom) {
        targetId = rowEntries[rowEntries.length - 1].id;
        position = 'below';
      } else {
        let matched: { id: string; rect: DOMRect } | null = null;
        let closestDist = Infinity;
        for (const entry of rowEntries) {
          if (clientY >= entry.rect.top && clientY <= entry.rect.bottom) {
            matched = entry;
            break;
          }
          const centerY = entry.rect.top + entry.rect.height / 2;
          const dist = Math.abs(clientY - centerY);
          if (dist < closestDist) {
            closestDist = dist;
            matched = entry;
          }
        }
        if (!matched) return null;
        targetId = matched.id;
        position = clientY < matched.rect.top + matched.rect.height / 2 ? 'above' : 'below';
      }

      if (targetId === sourceId) return null;

      // Hide insertion indicator when the drop would result in no order change
      const previewOrder = moveLayerRelativeToTarget(currentLayers, sourceId, targetId, position);
      const changed = previewOrder.some((l, i) => l.id !== currentLayers[i]?.id);
      if (!changed) return null;

      return { targetId, position };
    },
    []
  );

  const handleLayerDragStart = (
    e: React.PointerEvent<HTMLButtonElement>,
    layerId: string
  ) => {
    if (e.button !== 0 || layersRef.current.length <= 1 || renamingLayerId) return;
    e.stopPropagation();
    e.preventDefault();

    setActiveLayerId(layerId);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error on synthetic pointer events
    }

    layerDragRef.current = {
      pointerId: e.pointerId,
      sourceId: layerId,
      startY: e.clientY,
      active: false,
    };
  };

  const handleLayerDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    if (!drag.active) {
      if (Math.abs(e.clientY - drag.startY) < LAYER_DRAG_THRESHOLD_PX) return;
      drag.active = true;
      setDraggingLayerId(drag.sourceId);
    }

    const nextTarget = computeLayerDropTarget(e.clientY, drag.sourceId);
    const prevTarget = dropIndicatorRef.current;
    if (
      prevTarget?.targetId !== nextTarget?.targetId ||
      prevTarget?.position !== nextTarget?.position
    ) {
      dropIndicatorRef.current = nextTarget;
      setDropIndicator(nextTarget);
    }
  };

  const finishLayerDrag = useCallback(
    (e?: React.PointerEvent<HTMLButtonElement>, cancelled = false) => {
      const drag = layerDragRef.current;
      if (!drag) return;
      if (e && drag.pointerId !== e.pointerId) return;

      layerDragRef.current = null;
      if (e) {
        e.stopPropagation();
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore if capture already released
        }
      }

      const indicator = dropIndicatorRef.current;
      dropIndicatorRef.current = null;
      setDropIndicator(null);
      setDraggingLayerId(null);

      if (!cancelled && drag.active && indicator) {
        const currentLayers = layersRef.current;
        const nextLayers = moveLayerRelativeToTarget(
          currentLayers,
          drag.sourceId,
          indicator.targetId,
          indicator.position
        );
        const changed = nextLayers.some((l, i) => l.id !== currentLayers[i]?.id);
        if (changed) {
          pushFullLayersUndo();
          layersRef.current = nextLayers;
          setLayers(nextLayers);
          setHasUnsavedChanges(true);
          setConfirmDiscard(false);
          compositeLayersToDisplay(nextLayers);
        }
      }
    },
    [pushFullLayersUndo, compositeLayersToDisplay]
  );

  const handleMergeActiveLayerDown = () => {
    if (!activeLayer) return;
    const check = canMergeLayerDown(layers, activeLayer.id);
    if (!check.ok) {
      if (check.reason) showTransientNotice(check.reason);
      return;
    }

    const source = layers[check.sourceIndex];
    const target = layers[check.targetIndex];
    const sourceCanvas = layerCanvasesRef.current.get(source.id);
    const targetCanvas = layerCanvasesRef.current.get(target.id);
    if (!sourceCanvas || !targetCanvas) return;

    pushFullLayersUndo();

    const tCtx = targetCanvas.getContext('2d');
    if (tCtx) {
      tCtx.save();
      tCtx.globalCompositeOperation =
        source.blendMode === 'multiply' ? 'multiply' : 'source-over';
      tCtx.globalAlpha = clampLayerOpacity(source.opacity);
      tCtx.drawImage(sourceCanvas, 0, 0);
      tCtx.restore();
    }

    layerCanvasesRef.current.delete(source.id);
    const nextLayers = layers.filter((l) => l.id !== source.id);
    layersRef.current = nextLayers;
    activeLayerIdRef.current = target.id;
    setLayers(nextLayers);
    setActiveLayerId(target.id);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay(nextLayers);
    refreshAllLayerThumbnails(nextLayers);
    showTransientNotice(`「${source.name}」を「${target.name}」に統合しました。`);
  };

  const startRenameLayer = (layer: SketchLayerMeta) => {
    setRenamingLayerId(layer.id);
    setRenameDraft(layer.name);
  };

  const commitRenameLayer = () => {
    if (!renamingLayerId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      const nextLayers = layers.map((l) =>
        l.id === renamingLayerId ? { ...l, name: trimmed } : l
      );
      layersRef.current = nextLayers;
      setLayers(nextLayers);
    }
    setRenamingLayerId(null);
  };

  // Option 4: Reset back to initial source state (preserving saved layer stack if present)
  const handleResetToOriginal = () => {
    if (!loadedSavedLayers && !loadedSourceImg) return;
    pushFullLayersUndo();
    if (loadedSavedLayers) {
      restoreSavedLayersStack(dims.width, dims.height, loadedSavedLayers);
    } else if (loadedSourceImg) {
      initializeLayerStack(dims.width, dims.height, loadedSourceImg, isEditingRoughSketch);
    }
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    showTransientNotice('編集開始前の状態に戻しました（Ctrl/⌘+Zで取消可）。');
  };

  const handleClearActiveLayer = () => {
    if (!activeLayer) return;
    if (activeLayer.locked) {
      showTransientNotice(`「${activeLayer.name}」はロック中のため消去できません。`);
      return;
    }
    pushLayerPixelsUndo(activeLayer.id);
    activeStrokeRef.current = null;
    clearCanvas2D(markerBufferCanvasRef.current);
    clearCanvas2D(layerCanvasesRef.current.get(activeLayer.id) ?? null);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);
    compositeLayersToDisplay();
    refreshLayerThumbnail(activeLayer.id);
  };

  const handleAspectChange = (nextAspect: SketchAspectSelection) => {
    if (nextAspect === aspect) return;
    if (layersRef.current.length > 0 && (isEditMode || hasUnsavedChanges)) {
      const snapshotCanvases = new Map<string, HTMLCanvasElement>();
      for (const layer of layersRef.current) {
        const src = layerCanvasesRef.current.get(layer.id);
        if (src) {
          const copy = createOffscreenCanvas(src.width, src.height);
          copy.getContext('2d')?.drawImage(src, 0, 0);
          snapshotCanvases.set(layer.id, copy);
        }
      }
      pendingResizeLayersRef.current = {
        layersMeta: layersRef.current.map((l) => ({ ...l })),
        activeLayerId: activeLayerIdRef.current,
        canvases: snapshotCanvases,
      };
    }
    setAspect(nextAspect);
    if (isEditMode || hasUnsavedChanges) {
      setHasUnsavedChanges(true);
    }
  };

  // ============================================================
  // Pointer Drawing Handlers (Unified Smooth Engine on Active Layer)
  // ============================================================

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = displayCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const finalizeActiveStroke = useCallback(
    (e?: React.PointerEvent<HTMLCanvasElement>) => {
      const stroke = activeStrokeRef.current;
      if (!stroke) return;
      if (e && e.pointerId !== stroke.pointerId) return;

      activeStrokeRef.current = null;
      if (e) {
        try {
          if (displayCanvasRef.current?.hasPointerCapture?.(e.pointerId)) {
            displayCanvasRef.current.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore if pointer capture already released
        }
      }

      const targetLayerCanvas = layerCanvasesRef.current.get(stroke.layerId) ?? null;

      if (stroke.tool === 'marker') {
        commitOverlayStrokeToMain(
          targetLayerCanvas,
          markerBufferCanvasRef.current,
          stroke.opacity,
          true
        );
      } else {
        const ctx = targetLayerCanvas?.getContext('2d');
        if (ctx) {
          finalizeIncrementalSmoothStroke(ctx, stroke.points, {
            color: stroke.color,
            lineWidth: stroke.lineWidth,
            compositeOperation: stroke.tool === 'eraser' ? 'destination-out' : 'source-over',
            alpha: 1,
          });
        }
      }

      compositeLayersToDisplay();
      refreshLayerThumbnail(stroke.layerId);
    },
    [compositeLayersToDisplay, refreshLayerThumbnail]
  );

  const requestClose = useCallback(() => {
    if (activeStrokeRef.current) {
      finalizeActiveStroke();
    }
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [finalizeActiveStroke, hasUnsavedChanges, confirmDiscard, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (e.key === 'Escape') {
        if (renamingLayerId) return;
        e.preventDefault();
        requestClose();
      } else if (!isEditingInput && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if (
        !isEditingInput &&
        !renamingLayerId &&
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown')
      ) {
        // Option 2: Alt/Option + Up/Down to reorder active layer
        e.preventDefault();
        handleReorderActiveLayer(e.key === 'ArrowUp' ? 'up' : 'down');
      } else if (!isEditingInput && !renamingLayerId) {
        const sizeStepDir = resolveBrushSizeShortcutDirection(e);
        if (sizeStepDir !== null) {
          e.preventDefault();
          setToolSizes((prev) => {
            const nextVal = stepBrushSizePx(prev[tool], sizeStepDir);
            if (prev[tool] === nextVal) return prev;
            const updated = { ...prev, [tool]: nextVal };
            savePersistedToolSizes(IDEA_SKETCH_BRUSH_SIZES_STORAGE_KEY, updated);
            return updated;
          });
        }
      }
    };
    const onWindowBlur = () => {
      setIsCursorInsideCanvas(false);
      if (activeStrokeRef.current) {
        finalizeActiveStroke();
      }
      if (layerDragRef.current) {
        finishLayerDrag(undefined, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [
    isOpen,
    renamingLayerId,
    tool,
    requestClose,
    handleUndo,
    handleReorderActiveLayer,
    finalizeActiveStroke,
    finishLayerDrag,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stylusOnlyMode && e.pointerType === 'touch') return;
    if (e.button !== 0 || activeStrokeRef.current || isLoadingSource) return;
    const displayCanvas = displayCanvasRef.current;
    if (!displayCanvas) return;

    const targetLayer =
      layersRef.current.find((l) => l.id === activeLayerIdRef.current) ??
      layersRef.current[layersRef.current.length - 1];
    if (!targetLayer) return;

    if (targetLayer.locked) {
      showTransientNotice(
        `「${targetLayer.name}」はロック中です。鍵を解除するか別レイヤーを選択してください。`
      );
      return;
    }
    if (!targetLayer.visible) {
      showTransientNotice(
        `「${targetLayer.name}」は非表示です。目のアイコンで表示するか別レイヤーを選択してください。`
      );
      return;
    }

    const layerCanvas = layerCanvasesRef.current.get(targetLayer.id);
    if (!layerCanvas) return;

    e.preventDefault();
    try {
      displayCanvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error on synthetic events
    }

    pushLayerPixelsUndo(targetLayer.id);
    setHasUnsavedChanges(true);
    setConfirmDiscard(false);

    const updateBrushCursorFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === 'touch') {
        if (isCursorInsideCanvas) setIsCursorInsideCanvas(false);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const nextScale = rect.width / Math.max(1, dims.width);
      if (Math.abs(nextScale - canvasDisplayScale) > 0.005) {
        setCanvasDisplayScale(nextScale);
      }
      if (brushCursorRef.current) {
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        brushCursorRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      }
      if (!isCursorInsideCanvas) {
        setIsCursorInsideCanvas(true);
      }
    };

    const pt = getCanvasPoint(e);
    updateBrushCursorFromEvent(e);
    const lineWidth = currentBrushSizePx;
    const strokeColor = tool === 'eraser' ? '#000000' : color;
    const opacity = clampMarkerOpacity(markerOpacity);

    activeStrokeRef.current = {
      pointerId: e.pointerId,
      layerId: targetLayer.id,
      tool,
      color: strokeColor,
      lineWidth,
      opacity,
      points: [pt],
    };

    if (tool === 'marker') {
      const markerBuf = ensureMarkerBuffer(dims.width, dims.height);
      renderOverlayMarkerStroke(markerBuf, [pt], {
        color: strokeColor,
        lineWidth,
      });
    } else {
      const ctx = layerCanvas.getContext('2d');
      if (ctx) {
        drawIncrementalSmoothSegment(ctx, [pt], {
          color: strokeColor,
          lineWidth,
          compositeOperation: tool === 'eraser' ? 'destination-out' : 'source-over',
          alpha: 1,
        });
      }
    }

    compositeLayersToDisplay();
  };

  const handleCanvasHoverMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      if (isCursorInsideCanvas) setIsCursorInsideCanvas(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width > 0) {
      const nextScale = rect.width / Math.max(1, dims.width);
      if (Math.abs(nextScale - canvasDisplayScale) > 0.005) {
        setCanvasDisplayScale(nextScale);
      }
      if (brushCursorRef.current) {
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        brushCursorRef.current.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      }
      if (!isCursorInsideCanvas) {
        setIsCursorInsideCanvas(true);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    handleCanvasHoverMove(e);
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== e.pointerId) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      finalizeActiveStroke(e);
      return;
    }

    e.preventDefault();
    const pt = getCanvasPoint(e);
    if (!shouldAppendStrokePoint(stroke.points, pt)) return;
    stroke.points.push(pt);

    if (stroke.tool === 'marker') {
      const markerBuf = ensureMarkerBuffer(dims.width, dims.height);
      renderOverlayMarkerStroke(markerBuf, stroke.points, {
        color: stroke.color,
        lineWidth: stroke.lineWidth,
      });
    } else {
      const layerCanvas = layerCanvasesRef.current.get(stroke.layerId);
      const ctx = layerCanvas?.getContext('2d');
      if (ctx) {
        drawIncrementalSmoothSegment(ctx, stroke.points, {
          color: stroke.color,
          lineWidth: stroke.lineWidth,
          compositeOperation: stroke.tool === 'eraser' ? 'destination-out' : 'source-over',
          alpha: 1,
        });
      }
    }

    compositeLayersToDisplay();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    finalizeActiveStroke(e);
  };

  const handleSave = (mode: SketchSaveMode) => {
    if (activeStrokeRef.current) {
      finalizeActiveStroke();
    }

    const exportCanvas = createOffscreenCanvas(dims.width, dims.height);
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

    // Composite ONLY visible layers bottom-to-top respecting each layer's blend mode & opacity
    for (const layer of layersRef.current) {
      if (!layer.visible) continue;
      const layerCanvas = layerCanvasesRef.current.get(layer.id);
      if (!layerCanvas) continue;
      ctx.save();
      ctx.globalAlpha = clampLayerOpacity(layer.opacity);
      ctx.globalCompositeOperation =
        layer.blendMode === 'multiply' ? 'multiply' : 'source-over';
      ctx.drawImage(layerCanvas, 0, 0);
      ctx.restore();
    }

    if (includeGridOnSave) {
      ctx.save();
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      for (const ratio of [1 / 3, 2 / 3]) {
        const x = Math.round(exportCanvas.width * ratio);
        const y = Math.round(exportCanvas.height * ratio);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, exportCanvas.height);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(exportCanvas.width, y);
        ctx.stroke();
      }
      ctx.restore();
    }

    let dataUrl = exportCanvas.toDataURL('image/webp', 0.85);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = exportCanvas.toDataURL('image/png');
    }

    const nowIso = new Date().toISOString();
    const trimmedLabel = label.trim() || '構図ラフ';

    // Option 2 & 3: Persist layers when enabled and non-trivial (0-byte overhead for plain single-layer)
    const shouldSaveLayers = shouldPersistSketchLayers(layersRef.current, keepLayersOnSave);
    const persistedLayerPayload = shouldSaveLayers
      ? serializeSketchLayersForSave(
          layersRef.current,
          layerCanvasesRef.current,
          activeLayerIdRef.current,
          mode === 'duplicate'
        )
      : null;

    if (mode === 'overwrite' && editingImage) {
      const { sketchLayers: _oldLayers, sketchActiveLayerId: _oldActive, ...restEditing } =
        editingImage;
      const updatedImg: ReferenceImage = {
        ...restEditing,
        dataUrl,
        label: trimmedLabel,
        visibility,
        width: exportCanvas.width,
        height: exportCanvas.height,
        createdAt: editingImage.createdAt ?? nowIso,
        ...(persistedLayerPayload ?? {}),
      };
      onSaveSketch(updatedImg, 'overwrite');
      setHasUnsavedChanges(false);
      setConfirmDiscard(false);
      onClose();
      return;
    }

    const finalLabel =
      mode === 'duplicate' && editingImage && trimmedLabel === (editingImage.label || '').trim()
        ? buildDuplicateSketchLabel(trimmedLabel)
        : trimmedLabel;

    const newImg: ReferenceImage = {
      id: `sketch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      dataUrl,
      label: finalLabel,
      visibility,
      width: exportCanvas.width,
      height: exportCanvas.height,
      createdAt: nowIso,
      ...(persistedLayerPayload ?? {}),
    };
    onSaveSketch(newImg, mode);
    setHasUnsavedChanges(false);
    setConfirmDiscard(false);
    onClose();
  };

  if (!isOpen) return null;

  const activeLayerIndex = activeLayer ? layers.findIndex((l) => l.id === activeLayer.id) : -1;
  const canMoveUp = activeLayerIndex >= 0 && activeLayerIndex < layers.length - 1;
  const canMoveDown = activeLayerIndex > 0;
  const mergeCheck = activeLayer
    ? canMergeLayerDown(layers, activeLayer.id)
    : { ok: false, reason: '統合できるレイヤーがありません' };
  const isCanvasDrawBlocked = !activeLayer || activeLayer.locked || !activeLayer.visible;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditMode ? 'ラフスケッチ・画像編集パッド' : '構図アタリ・ラフスケッチパッド'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-1 sm:p-3 pt-safe-offset pb-safe-offset px-safe backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div className="flex h-full max-h-[96dvh] sm:h-[93vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <PenTool className="h-4 w-4 shrink-0 text-violet-600" />
            <h3 className="truncate text-sm font-semibold text-slate-900">
              {isEditMode
                ? isEditingRoughSketch
                  ? 'ラフスケッチを再編集'
                  : '画像に加筆・赤入れ編集'
                : '構図アタリ・ラフスケッチ'}
            </h3>
            <span className="font-code text-[11px] text-slate-400 tabular-nums">
              {dims.width}×{dims.height}
            </span>
            {hasUnsavedChanges && (
              <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                未保存
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <select
              value={aspect}
              onChange={(e) => handleAspectChange(e.target.value as SketchAspectSelection)}
              aria-label="キャンバス比率"
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:outline-none"
            >
              {isEditMode && sourceDims && (
                <option value="original">
                  元画像比率（{sourceDims.width}×{sourceDims.height}）
                </option>
              )}
              {SKETCH_ASPECT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {ILLUSTRATION_ASPECT_META[opt].label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={requestClose}
              aria-label="閉じる"
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Inline Unsaved Changes Discard Confirmation Bar */}
        {confirmDiscard && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <div className="inline-flex items-center gap-1.5 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>未保存の編集内容があります。破棄して閉じますか？</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                編集を続ける
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
              >
                破棄して閉じる
              </button>
            </div>
          </div>
        )}

        {/* Drawing Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2 text-xs">
          {/* Tools */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setTool('pen')}
                className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded px-2.5 sm:px-2 py-1 text-[11px] font-medium ${
                  tool === 'pen' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenTool className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                <span>ペン</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('marker')}
                className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded px-2.5 sm:px-2 py-1 text-[11px] font-medium ${
                  tool === 'marker'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Highlighter className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                <span>薄アタリ</span>
              </button>
              <button
                type="button"
                onClick={() => setTool('eraser')}
                className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded px-2.5 sm:px-2 py-1 text-[11px] font-medium ${
                  tool === 'eraser'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eraser className="h-3.5 w-3.5 sm:h-3 sm:w-3" />
                <span>消しゴム</span>
              </button>
            </div>

            {/* Color Swatches */}
            <div className="flex items-center gap-1.5 sm:gap-1">
              {SKETCH_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  aria-label={c.label}
                  onClick={() => {
                    setColor(c.hex);
                    if (tool === 'eraser') setTool('pen');
                  }}
                  className={`h-7 w-7 sm:h-6 sm:w-6 rounded-full border transition-transform ${
                    color === c.hex && tool !== 'eraser'
                      ? 'scale-110 border-slate-900 ring-2 ring-slate-900/20'
                      : 'border-slate-300 hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>

            {/* Hybrid Integer-px Brush Size Control (管理案B + UI案③ + Options 2-4) */}
            <BrushSizeControl
              toolKey={tool}
              toolLabel={IDEA_SKETCH_TOOL_LABELS[tool]}
              sizePx={currentBrushSizePx}
              defaultSizePx={DEFAULT_IDEA_SKETCH_TOOL_SIZES[tool]}
              onChangeSizePx={handleChangeCurrentToolSizePx}
              previewColor={color}
              isAdult={isAdult}
            />

            {/* Marker Opacity Control */}
            {tool === 'marker' && (
              <label
                title="薄アタリの濃さ（不透明度 10%〜60%）"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 whitespace-nowrap"
              >
                <span>濃さ</span>
                <input
                  type="range"
                  min={Math.round(MARKER_OPACITY_MIN * 100)}
                  max={Math.round(MARKER_OPACITY_MAX * 100)}
                  step={1}
                  value={Math.round(markerOpacity * 100)}
                  onChange={(e) => setMarkerOpacity(clampMarkerOpacity(Number(e.target.value) / 100))}
                  aria-label="薄アタリの濃さ"
                  className="w-16 accent-slate-900"
                />
                <span className="font-code w-7 text-right font-medium text-slate-800 tabular-nums">
                  {Math.round(markerOpacity * 100)}%
                </span>
              </label>
            )}
          </div>

          {/* Right Utilities: Stylus-Only / Grid / Undo / Reset / Clear Layer / Layer Panel Toggle */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={toggleStylusOnlyMode}
              aria-pressed={stylusOnlyMode}
              title="Apple Pencil等のペン入力のみで描画（指の誤タッチを防止）"
              className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                stylusOnlyMode
                  ? 'border-teal-600 bg-teal-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>ペン専用</span>
            </button>
            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              className={`inline-flex min-h-[34px] sm:min-h-[30px] items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
                showGrid
                  ? 'border-violet-300 bg-violet-50 text-violet-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Grid className="h-3 w-3" />
              <span>三分割線</span>
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={!canUndo}
              title="ひとつ戻す (Ctrl/⌘+Z)"
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40"
            >
              <Undo2 className="h-3 w-3" />
              <span>戻す</span>
            </button>
            {isEditMode && (loadedSavedLayers || loadedSourceImg) && (
              <button
                type="button"
                onClick={handleResetToOriginal}
                title="編集開始時点の元画像・レイヤー構成に戻す"
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
              >
                <RotateCcw className="h-3 w-3" />
                <span>編集前に戻す</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClearActiveLayer}
              disabled={!activeLayer || activeLayer.locked}
              title={
                activeLayer
                  ? `選択中のレイヤー「${activeLayer.name}」の描画を消去`
                  : '選択中レイヤーを消去'
              }
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
            >
              <Trash2 className="h-3 w-3" />
              <span>層を消去</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLayerPanel((v) => !v)}
              title="右側のレイヤーパネルを表示／折り畳み"
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                showLayerPanel
                  ? 'border-slate-800 bg-slate-800 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>レイヤー ({layers.length})</span>
            </button>
          </div>
        </div>

        {/* Main Workspace: Canvas Viewport + Right Side Layer Panel (配置案①) */}
        <div className="flex min-h-[280px] flex-1 overflow-hidden">
          {/* Left: Canvas Viewport */}
          <div className="flex flex-1 flex-col items-center justify-center gap-2 overflow-auto bg-slate-100 p-3 sm:p-5">
            {layerNotice && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-medium text-amber-800 shadow-2xs">
                {layerNotice}
              </div>
            )}

            <div
              className="relative max-h-[66dvh] sm:max-h-[62vh] max-w-full overflow-hidden shadow-md ring-1 ring-slate-300 bg-white"
              style={{ aspectRatio: `${dims.width} / ${dims.height}` }}
            >
              {/* Single Composite Display Canvas (real-time Z-ordered multi-layer rendering) */}
              <canvas
                ref={displayCanvasRef}
                width={dims.width}
                height={dims.height}
                onPointerEnter={handleCanvasHoverMove}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerLeave={() => setIsCursorInsideCanvas(false)}
                onLostPointerCapture={handlePointerUp}
                className={`block h-full w-full touch-none ${
                  isCanvasDrawBlocked
                    ? 'cursor-not-allowed'
                    : isCursorInsideCanvas && !isLoadingSource
                      ? 'cursor-none'
                      : tool === 'eraser'
                        ? 'cursor-cell'
                        : 'cursor-crosshair'
                }`}
              />
              {/* Option 1: Real-Scale Circular Brush Cursor Overlay */}
              <CanvasBrushCursorOverlay
                cursorRef={brushCursorRef}
                visible={isCursorInsideCanvas && !isCanvasDrawBlocked && !isLoadingSource}
                diameterCssPx={currentBrushSizePx * canvasDisplayScale}
                isEraser={tool === 'eraser'}
              />
              {/* Non-destructive Thirds Guide */}
              {showGrid && (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  <div className="absolute inset-y-0 left-1/3 border-l border-dashed border-slate-400/50" />
                  <div className="absolute inset-y-0 left-2/3 border-l border-dashed border-slate-400/50" />
                  <div className="absolute inset-x-0 top-1/3 border-t border-dashed border-slate-400/50" />
                  <div className="absolute inset-x-0 top-2/3 border-t border-dashed border-slate-400/50" />
                  <div className="absolute inset-y-0 left-1/2 border-l border-dotted border-violet-400/35" />
                  <div className="absolute inset-x-0 top-1/2 border-t border-dotted border-violet-400/35" />
                </div>
              )}
              {isLoadingSource && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-xs font-medium text-slate-600">
                  元画像を読み込み中...
                </div>
              )}
            </div>

            {activeLayer && (
              <p className="text-[10px] text-slate-500 text-center">
                描画先：<span className="font-semibold text-slate-700">{activeLayer.name}</span>
                {activeLayer.locked
                  ? '（ロック中 — 右パネルの鍵解除か別レイヤー選択で描画可）'
                  : !activeLayer.visible
                    ? '（非表示 — 目のアイコンONで表示）'
                    : ' · 保存時は表示中（目ON）のレイヤーを1枚に統合して書き出します'}
              </p>
            )}
          </div>

          {/* Right: Collapsible Multi-Layer Panel (配置案① + 操作案② + Options 1-4) */}
          {showLayerPanel && (
            <aside className="flex w-64 shrink-0 flex-col border-l border-slate-200 bg-white">
              {/* Layer Panel Header */}
              <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Layers className="h-3.5 w-3.5 text-violet-600" />
                  <span>レイヤー</span>
                  <span className="font-code text-[10px] font-normal text-slate-400 tabular-nums">
                    {layers.length}/{MAX_SKETCH_LAYERS}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={layers.length >= MAX_SKETCH_LAYERS}
                  onClick={handleAddLayer}
                  title="新しい透明レイヤーを上に追加"
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-800 disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  <span>追加</span>
                </button>
              </div>

              {/* Active Layer Opacity Slider + Option 3: Blend Mode Switch */}
              {activeLayer && (
                <div className="space-y-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                  <div>
                    <div className="flex items-center justify-between text-[10px] text-slate-600">
                      <span className="truncate font-medium">
                        不透明度（{activeLayer.name}）
                      </span>
                      <span className="font-code font-semibold text-slate-800 tabular-nums">
                        {Math.round(activeLayer.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={Math.round(LAYER_OPACITY_MIN * 100)}
                      max={Math.round(LAYER_OPACITY_MAX * 100)}
                      step={5}
                      value={Math.round(activeLayer.opacity * 100)}
                      onChange={(e) =>
                        handleChangeLayerOpacity(activeLayer.id, Number(e.target.value) / 100)
                      }
                      aria-label="選択中レイヤーの不透明度"
                      className="mt-1 w-full accent-violet-600"
                    />
                  </div>

                  {/* Option 3: Blend Mode (通常 / 乗算(白透過)) */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      title="乗算にすると白い背景部分が透過され、線画やスキャン元画像の下に色を塗りやすくなります"
                      className="text-[10px] font-medium text-slate-600"
                    >
                      合成モード
                    </span>
                    <div className="inline-flex rounded border border-slate-200 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => handleChangeLayerBlendMode(activeLayer.id, 'normal')}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                          activeLayer.blendMode === 'normal'
                            ? 'bg-slate-800 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        通常
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeLayerBlendMode(activeLayer.id, 'multiply')}
                        title="白を透過して下のレイヤーと重ねます（線画・元ラフに最適）"
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                          activeLayer.blendMode === 'multiply'
                            ? isAdult
                              ? 'bg-rose-700 text-white'
                              : 'bg-violet-700 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        乗算(白透過)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Layer Stack List (Top-to-Bottom display with Pointer D&D + Thumbnails) */}
              <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
                {[...layers].reverse().map((layer) => {
                  const isSelected = layer.id === activeLayer?.id;
                  const isRenaming = renamingLayerId === layer.id;
                  const isDragging = draggingLayerId === layer.id;
                  const showDropAbove =
                    dropIndicator?.targetId === layer.id && dropIndicator.position === 'above';
                  const showDropBelow =
                    dropIndicator?.targetId === layer.id && dropIndicator.position === 'below';
                  const thumbUrl = layerThumbnails[layer.id];

                  return (
                    <div
                      key={layer.id}
                      ref={(el) => {
                        if (el) {
                          layerRowRefs.current.set(layer.id, el);
                        } else {
                          layerRowRefs.current.delete(layer.id);
                        }
                      }}
                      onClick={() => {
                        if (!isRenaming && !draggingLayerId) setActiveLayerId(layer.id);
                      }}
                      className={`group relative flex items-center gap-1 rounded-md border px-1 py-1 text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? isAdult
                            ? 'border-rose-300 bg-rose-50/80 text-rose-950'
                            : 'border-violet-300 bg-violet-50/80 text-violet-950'
                          : 'border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      } ${
                        isDragging
                          ? isAdult
                            ? 'opacity-45 ring-1 ring-rose-400 select-none'
                            : 'opacity-45 ring-1 ring-violet-400 select-none'
                          : ''
                      }`}
                    >
                      {/* Option 1: Drop Insertion Line Indicator (Above / Below) */}
                      {showDropAbove && (
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none absolute -top-[4px] left-1 right-1 z-20 flex items-center ${
                            isAdult ? 'text-rose-600' : 'text-violet-600'
                          }`}
                        >
                          <span className="h-2 w-2 -ml-0.5 rounded-full bg-current" />
                          <span className="h-0.5 flex-1 rounded-full bg-current" />
                        </div>
                      )}
                      {showDropBelow && (
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none absolute -bottom-[4px] left-1 right-1 z-20 flex items-center ${
                            isAdult ? 'text-rose-600' : 'text-violet-600'
                          }`}
                        >
                          <span className="h-2 w-2 -ml-0.5 rounded-full bg-current" />
                          <span className="h-0.5 flex-1 rounded-full bg-current" />
                        </div>
                      )}

                      {/* 操作案②: Pointer Drag Handle */}
                      <button
                        type="button"
                        disabled={layers.length <= 1 || isRenaming}
                        onPointerDown={(e) => handleLayerDragStart(e, layer.id)}
                        onPointerMove={handleLayerDragMove}
                        onPointerUp={(e) => finishLayerDrag(e, false)}
                        onPointerCancel={(e) => finishLayerDrag(e, true)}
                        onLostPointerCapture={(e) => finishLayerDrag(e, false)}
                        onClick={(e) => e.stopPropagation()}
                        title={
                          layers.length > 1
                            ? 'ドラッグしてレイヤーの重なり順を変更'
                            : 'レイヤーが2枚以上あると並び替えできます'
                        }
                        aria-label={`${layer.name}をドラッグして並び替え`}
                        className="shrink-0 touch-none rounded p-0.5 text-slate-300 transition-colors hover:bg-white hover:text-slate-600 cursor-grab active:cursor-grabbing disabled:cursor-default disabled:opacity-25"
                      >
                        <GripVertical className="h-3.5 w-3.5" />
                      </button>

                      {/* Visibility Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleLayerVisibility(layer.id);
                        }}
                        title={layer.visible ? 'このレイヤーを非表示にする' : 'このレイヤーを表示する'}
                        aria-label={`${layer.name}の表示切替`}
                        className={`shrink-0 rounded p-0.5 transition-colors ${
                          layer.visible
                            ? 'text-slate-600 hover:bg-white hover:text-slate-900'
                            : 'text-slate-300 hover:bg-white hover:text-slate-600'
                        }`}
                      >
                        {layer.visible ? (
                          <Eye className="h-3.5 w-3.5" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {/* Option 4: Checkerboard Mini Preview Thumbnail */}
                      <div
                        className={`relative h-7 w-9 shrink-0 overflow-hidden rounded border border-slate-200 bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:8px_8px] ${
                          !layer.visible ? 'opacity-40' : ''
                        }`}
                      >
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt=""
                            draggable={false}
                            className="h-full w-full object-contain select-none pointer-events-none"
                          />
                        )}
                      </div>

                      {/* Layer Name / Inline Rename */}
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={commitRenameLayer}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                e.stopPropagation();
                                commitRenameLayer();
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setRenamingLayerId(null);
                              }
                            }}
                            aria-label="レイヤー名を入力"
                            className="w-full rounded border border-violet-400 bg-white px-1 py-0.5 text-[11px] text-slate-900 focus:outline-none"
                          />
                        ) : (
                          <div
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              startRenameLayer(layer);
                            }}
                            title="ダブルクリックでレイヤー名を変更"
                            className="min-w-0"
                          >
                            <div className="flex items-center gap-1">
                              <span
                                className={`truncate text-[11px] font-medium ${
                                  !layer.visible ? 'line-through opacity-50' : ''
                                }`}
                              >
                                {layer.name}
                              </span>
                            </div>
                            {(layer.blendMode === 'multiply' || layer.opacity < 1) && (
                              <div className="mt-0.5 flex items-center gap-1">
                                {layer.blendMode === 'multiply' && (
                                  <span
                                    className={`rounded px-1 text-[9px] font-semibold leading-tight ${
                                      isAdult
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-violet-100 text-violet-700'
                                    }`}
                                  >
                                    乗算
                                  </span>
                                )}
                                {layer.opacity < 1 && (
                                  <span className="font-code text-[9px] text-slate-400 tabular-nums leading-tight">
                                    {Math.round(layer.opacity * 100)}%
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Quick Rename Pencil Button */}
                      {!isRenaming && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startRenameLayer(layer);
                          }}
                          title="レイヤー名を変更"
                          aria-label={`${layer.name}の名前を変更`}
                          className="shrink-0 rounded p-0.5 text-slate-400 opacity-0 transition-opacity hover:bg-white hover:text-slate-700 group-hover:opacity-100 focus:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}

                      {/* Layer Lock Toggle */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleLayerLock(layer.id);
                        }}
                        title={
                          layer.locked
                            ? 'ロック解除（描画・消去を許可）'
                            : 'レイヤーをロック（誤編集を防止）'
                        }
                        aria-label={`${layer.name}のロック切替`}
                        className={`shrink-0 rounded p-0.5 transition-colors ${
                          layer.locked
                            ? 'bg-amber-100 text-amber-700 hover:bg-amber-200'
                            : 'text-slate-400 hover:bg-white hover:text-slate-700'
                        }`}
                      >
                        {layer.locked ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Active Layer Operations Footer Bar (with Alt+↑/↓ hints) */}
              <div className="flex items-center justify-between gap-1 border-t border-slate-200 bg-slate-50 px-2 py-1.5">
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={!canMoveUp}
                    onClick={() => handleReorderActiveLayer('up')}
                    title="選択レイヤーを1つ上へ移動 (Alt+↑)"
                    aria-label="上へ移動"
                    className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canMoveDown}
                    onClick={() => handleReorderActiveLayer('down')}
                    title="選択レイヤーを1つ下へ移動 (Alt+↓)"
                    aria-label="下へ移動"
                    className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!activeLayer || layers.length >= MAX_SKETCH_LAYERS}
                    onClick={handleDuplicateLayer}
                    title="選択レイヤーを複製"
                    aria-label="レイヤーを複製"
                    className="rounded p-1 text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-30"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!mergeCheck.ok}
                    onClick={handleMergeActiveLayerDown}
                    title={
                      mergeCheck.ok
                        ? '選択レイヤーを1つ下のレイヤーと統合'
                        : (mergeCheck.reason ?? '下のレイヤーと統合できません')
                    }
                    aria-label="下のレイヤーと統合"
                    className="rounded p-1 text-slate-600 hover:bg-white hover:text-violet-700 disabled:opacity-30"
                  >
                    <Merge className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!activeLayer || layers.length <= 1 || activeLayer.locked}
                  onClick={() => activeLayer && handleDeleteLayer(activeLayer.id)}
                  title={
                    !activeLayer || layers.length <= 1
                      ? '最後の1枚は削除できません'
                      : activeLayer.locked
                        ? 'ロック中のレイヤーは削除できません'
                        : `選択レイヤー「${activeLayer.name}」を削除`
                  }
                  aria-label="選択レイヤーを削除"
                  className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </aside>
          )}
        </div>

        {/* Footer Save Controls (保存案①: Overwrite + Duplicate in Edit Mode) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                if (isEditMode) setHasUnsavedChanges(true);
              }}
              placeholder="ラフ名（例: 表紙構図ラフA）"
              aria-label="保存するラフのラベル"
              className="w-44 rounded border border-slate-200 px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
            <select
              value={visibility}
              onChange={(e) => {
                setVisibility(e.target.value as VisibilityType);
                if (isEditMode) setHasUnsavedChanges(true);
              }}
              aria-label="公開区分"
              className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:outline-none"
            >
              <option value="common">共通</option>
              <option value="adult_only">R18専用</option>
              <option value="general_alt">一般用のみ</option>
            </select>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={includeGridOnSave}
                onChange={(e) => setIncludeGridOnSave(e.target.checked)}
                className="rounded border-slate-300 text-violet-600"
              />
              <span>三分割線も画像に含める</span>
            </label>
            <label
              title="ONにすると次回の再編集でもレイヤー構成（非表示・ロック・不透明度・名前）を復元できます。OFFにすると1枚絵に統合して軽量保存します"
              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600"
            >
              <input
                type="checkbox"
                checked={keepLayersOnSave}
                onChange={(e) => {
                  setKeepLayersOnSave(e.target.checked);
                  if (isEditMode) setHasUnsavedChanges(true);
                }}
                className="rounded border-slate-300 text-violet-600"
              />
              <span>レイヤー構成を保持</span>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestClose}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              キャンセル
            </button>
            {isEditMode ? (
              <>
                <button
                  type="button"
                  disabled={!canDuplicate || isLoadingSource}
                  onClick={() => handleSave('duplicate')}
                  title={
                    canDuplicate
                      ? '元の画像を残したまま、表示中のレイヤーを統合して別案として追加保存'
                      : '参考画像の上限枚数に達しているため複製追加できません（上書き保存は可能です）'
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <CopyPlus className="h-3.5 w-3.5 text-violet-600" />
                  <span>別案として追加</span>
                </button>
                <button
                  type="button"
                  disabled={isLoadingSource}
                  onClick={() => handleSave('overwrite')}
                  className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 ${
                    isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-violet-700 hover:bg-violet-800'
                  }`}
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>上書き保存</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleSave('create')}
                className={`inline-flex items-center gap-1 rounded-md px-3.5 py-1.5 text-xs font-semibold text-white ${
                  isAdult ? 'bg-rose-700 hover:bg-rose-800' : 'bg-violet-700 hover:bg-violet-800'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>参考ボードに保存</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
