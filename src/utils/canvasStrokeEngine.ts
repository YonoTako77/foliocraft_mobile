/**
 * Shared HTML5 Canvas 2D stroke rendering engine for FolioCraft
 * (used by both MangaNameStudio and IdeaSketchModal).
 *
 * Key guarantees:
 * 1. Semi-transparent strokes (トーン / 薄アタリ) render onto an isolated temporary
 *    overlay canvas as a single opaque smooth path, displayed with CSS opacity,
 *    and composited once onto the main canvas on pointer release.
 *    -> Eliminates evenly-spaced overlapping round-cap dots & self-intersection darkening.
 * 2. Quadratic Bézier midpoint smoothing produces fluid curves on pen, marker, and eraser.
 * 3. Consistent stroke sizing, point jitter filtering, and safe overlay commit/clear helpers.
 */

export interface StrokePoint {
  x: number;
  y: number;
}

export interface StrokeRenderStyle {
  color: string | CanvasPattern;
  lineWidth: number;
  compositeOperation?: GlobalCompositeOperation;
  alpha?: number;
}

export const MARKER_OPACITY_MIN = 0.1;
export const MARKER_OPACITY_MAX = 0.6;
export const DEFAULT_MANGA_TONE_OPACITY = 0.28;
export const DEFAULT_IDEA_MARKER_OPACITY = 0.25;
export const MARKER_WIDTH_MULTIPLIER = 2.4;
export const ERASER_WIDTH_MULTIPLIER = 3.2;
export const MIN_STROKE_POINT_DISTANCE = 0.75;

export function clampMarkerOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) return DEFAULT_IDEA_MARKER_OPACITY;
  const clamped = Math.max(MARKER_OPACITY_MIN, Math.min(MARKER_OPACITY_MAX, opacity));
  return Math.round(clamped * 100) / 100;
}

export function getMidpoint(a: StrokePoint, b: StrokePoint): StrokePoint {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function shouldAppendStrokePoint(
  points: readonly StrokePoint[],
  next: StrokePoint,
  minDistance: number = MIN_STROKE_POINT_DISTANCE
): boolean {
  if (points.length === 0) return true;
  const last = points[points.length - 1];
  return Math.hypot(next.x - last.x, next.y - last.y) >= minDistance;
}

export function clearCanvas2D(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/**
 * Renders an entire stroke point list as ONE continuous smoothed path
 * using quadratic Bézier midpoint interpolation.
 * Intended to be drawn at alpha = 1 onto a clean temporary overlay canvas
 * for semi-transparent tools (marker / tone).
 */
export function drawSmoothStrokePath(
  ctx: CanvasRenderingContext2D,
  points: readonly StrokePoint[],
  style: StrokeRenderStyle
): void {
  if (points.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = style.compositeOperation ?? 'source-over';
  ctx.globalAlpha = style.alpha ?? 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = style.lineWidth;
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;

  if (points.length === 1) {
    const p0 = points[0];
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, Math.max(0.5, style.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
  } else {
    const firstMid = getMidpoint(points[0], points[1]);
    ctx.lineTo(firstMid.x, firstMid.y);

    for (let i = 1; i < points.length - 1; i++) {
      const mid = getMidpoint(points[i], points[i + 1]);
      ctx.quadraticCurveTo(points[i].x, points[i].y, mid.x, mid.y);
    }

    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  ctx.stroke();
  ctx.restore();
}

/**
 * Clears an overlay canvas and renders the full opaque marker stroke onto it.
 * The overlay DOM element itself applies CSS `opacity` during the drag,
 * ensuring completely uniform tone/marker rendering with zero self-overlap dots.
 */
export function renderOverlayMarkerStroke(
  overlayCanvas: HTMLCanvasElement | null,
  points: readonly StrokePoint[],
  style: Pick<StrokeRenderStyle, 'color' | 'lineWidth'>
): void {
  if (!overlayCanvas) return;
  const ctx = overlayCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  drawSmoothStrokePath(ctx, points, {
    color: style.color,
    lineWidth: style.lineWidth,
    compositeOperation: 'source-over',
    alpha: 1,
  });
}

/**
 * Composites the completed opaque overlay stroke onto the main canvas ONCE
 * at the target semi-transparent opacity, then clears the overlay canvas.
 */
export function commitOverlayStrokeToMain(
  mainCanvas: HTMLCanvasElement | null,
  overlayCanvas: HTMLCanvasElement | null,
  opacity: number,
  clearOverlay: boolean = true
): boolean {
  if (!mainCanvas || !overlayCanvas) return false;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) return false;

  mainCtx.save();
  mainCtx.globalCompositeOperation = 'source-over';
  mainCtx.globalAlpha = clampMarkerOpacity(opacity);
  mainCtx.drawImage(overlayCanvas, 0, 0);
  mainCtx.restore();

  if (clearOverlay) {
    clearCanvas2D(overlayCanvas);
  }
  return true;
}

/**
 * Renders the newest incremental smoothed Bézier segment for opaque tools
 * (pen / eraser) directly onto the main canvas in O(1) time per pointer event.
 */
export function drawIncrementalSmoothSegment(
  ctx: CanvasRenderingContext2D,
  points: readonly StrokePoint[],
  style: StrokeRenderStyle
): void {
  const n = points.length;
  if (n === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = style.compositeOperation ?? 'source-over';
  ctx.globalAlpha = style.alpha ?? 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = style.lineWidth;
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;

  if (n === 1) {
    const p0 = points[0];
    ctx.beginPath();
    ctx.arc(p0.x, p0.y, Math.max(0.5, style.lineWidth / 2), 0, Math.PI * 2);
    ctx.fill();
  } else if (n === 2) {
    const mid01 = getMidpoint(points[0], points[1]);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(mid01.x, mid01.y);
    ctx.stroke();
  } else {
    const prevMid = getMidpoint(points[n - 3], points[n - 2]);
    const currMid = getMidpoint(points[n - 2], points[n - 1]);
    ctx.beginPath();
    ctx.moveTo(prevMid.x, prevMid.y);
    ctx.quadraticCurveTo(points[n - 2].x, points[n - 2].y, currMid.x, currMid.y);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Completes the final tail segment (last midpoint -> exact release point)
 * for incremental opaque strokes (pen / eraser).
 */
export function finalizeIncrementalSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: readonly StrokePoint[],
  style: StrokeRenderStyle
): void {
  const n = points.length;
  if (n < 2) return;

  const lastMid = getMidpoint(points[n - 2], points[n - 1]);
  const last = points[n - 1];

  ctx.save();
  ctx.globalCompositeOperation = style.compositeOperation ?? 'source-over';
  ctx.globalAlpha = style.alpha ?? 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = style.lineWidth;
  ctx.strokeStyle = style.color;
  ctx.beginPath();
  ctx.moveTo(lastMid.x, lastMid.y);
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders a straight rubber-band or committed line with optional Shift snap.
 */
export function resolveSnappedLineEnd(
  start: StrokePoint,
  end: StrokePoint,
  shiftSnap: boolean
): StrokePoint {
  if (!shiftSnap) return end;
  const dx = Math.abs(end.x - start.x);
  const dy = Math.abs(end.y - start.y);
  return dx >= dy ? { x: end.x, y: start.y } : { x: start.x, y: end.y };
}
