import type { StrokePoint } from './canvasStrokeEngine';

export type HandBubbleFillMode = 'realtime_pen' | 'auto_enclose' | 'off';
export type BubbleGapCloseLevel = 0 | 4 | 8 | 14;
export type BubbleFillOpacityPreset = 1 | 0.85;
export type BubbleBucketToolMode = 'none' | 'fill_white' | 'erase_white';

export const BUBBLE_GAP_CLOSE_OPTIONS: ReadonlyArray<{
  px: BubbleGapCloseLevel;
  label: string;
}> = [
  { px: 0, label: 'なし' },
  { px: 4, label: '弱' },
  { px: 8, label: '中' },
  { px: 14, label: '強' },
];

export const HAND_BUBBLE_FILL_MODE_META: Record<
  HandBubbleFillMode,
  { label: string; shortLabel: string; description: string }
> = {
  realtime_pen: {
    label: '一筆白塗り',
    shortLabel: '一筆白塗り',
    description: '描くそばから輪郭の内側をリアルタイムに白下地で塗りつぶします',
  },
  auto_enclose: {
    label: '閉領域自動',
    shortLabel: '閉領域自動',
    description: '複数画や枠線で囲んだ内側を、ペンを離した瞬間に自動で白塗りします',
  },
  off: {
    label: '線のみ',
    shortLabel: '線のみ',
    description: '自動白塗りを行わず通常の線画として描画します（手描き文字・修正用）',
  },
};

function getMidpoint(a: StrokePoint, b: StrokePoint): StrokePoint {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * Traces a seamless closed quadratic-Bézier smoothed path around `points`.
 * Returns false if fewer than 3 distinct points exist (cannot form an area).
 */
export function traceClosedSmoothStrokePath(
  ctx: CanvasRenderingContext2D,
  points: readonly StrokePoint[]
): boolean {
  const n = points.length;
  if (n < 3) return false;

  const firstMid = getMidpoint(points[n - 1], points[0]);
  ctx.beginPath();
  ctx.moveTo(firstMid.x, firstMid.y);
  for (let i = 0; i < n; i++) {
    const curr = points[i];
    const next = points[(i + 1) % n];
    const mid = getMidpoint(curr, next);
    ctx.quadraticCurveTo(curr.x, curr.y, mid.x, mid.y);
  }
  ctx.closePath();
  return true;
}

function getPointsBoundingBox(
  points: readonly StrokePoint[],
  pad: number,
  width: number,
  height: number
): { x0: number; y0: number; x1: number; y1: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x0: Math.max(0, Math.floor(minX - pad)),
    y0: Math.max(0, Math.floor(minY - pad)),
    x1: Math.min(width - 1, Math.ceil(maxX + pad)),
    y1: Math.min(height - 1, Math.ceil(maxY + pad)),
  };
}

/**
 * Determines whether an RGBA pixel belongs to a white bubble interior fill
 * (vs transparent background or dark ink contour).
 */
export function isWhiteFillPixel(r: number, g: number, b: number, a: number): boolean {
  return a >= 100 && r >= 225 && g >= 225 && b >= 225;
}

/**
 * Live preview renderer for `realtime_pen` mode.
 * Draws the closed white-filled interior + crisp outer stroke onto `previewCanvas`.
 */
export function renderRealtimeBubblePreview(
  previewCanvas: HTMLCanvasElement | null,
  points: readonly StrokePoint[],
  options: {
    strokeColor: string;
    lineWidth: number;
    fillOpacity: number;
  }
): void {
  if (!previewCanvas) return;
  const ctx = previewCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  if (points.length === 0) return;

  const { strokeColor, lineWidth, fillOpacity } = options;

  if (points.length < 3) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, Math.max(0.5, lineWidth / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      ctx.lineTo(points[1].x, points[1].y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  // Draw outer border (2x width) then carve interior & paint uniform white fill
  // so inner half of border is hidden and semi-transparent fill (Option 3) never double-stacks.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth * 2;
  ctx.strokeStyle = strokeColor;
  traceClosedSmoothStrokePath(ctx, points);
  ctx.stroke();

  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000000';
  traceClosedSmoothStrokePath(ctx, points);
  ctx.fill();

  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.max(0.1, Math.min(1, fillOpacity));
  ctx.fillStyle = '#ffffff';
  traceClosedSmoothStrokePath(ctx, points);
  ctx.fill();
  ctx.restore();
}

/**
 * Commits a completed `realtime_pen` stroke onto the bubble layer offscreen canvas.
 * Supports Option 2 (`autoMerge: true`): seamlessly merges overlapping white interiors
 * and erases intersecting internal border lines (for tails and linked speech bubbles)
 * without disturbing strokes outside the new stroke's bounding box.
 */
export function commitRealtimeBubbleStroke(
  layerCanvas: HTMLCanvasElement,
  points: readonly StrokePoint[],
  options: {
    strokeColor: string;
    lineWidth: number;
    fillOpacity: number;
    autoMerge: boolean;
  }
): void {
  const ctx = layerCanvas.getContext('2d');
  if (!ctx || points.length === 0) return;

  const { strokeColor, lineWidth, fillOpacity, autoMerge } = options;
  const clampedOpacity = Math.max(0.1, Math.min(1, fillOpacity));

  // Very short tap / 2-point stroke -> draw as normal pen dot/line
  if (points.length < 3) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    if (points.length === 1) {
      ctx.beginPath();
      ctx.arc(points[0].x, points[0].y, Math.max(0.5, lineWidth / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      ctx.lineTo(points[1].x, points[1].y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const width = layerCanvas.width;
  const height = layerCanvas.height;

  // Build union mask canvas for interior clearing & uniform white painting
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) return;

  if (autoMerge) {
    // Extract existing white-fill interior pixels ONLY inside the new stroke's padded bounding box
    const box = getPointsBoundingBox(points, Math.ceil(lineWidth * 2) + 3, width, height);
    const bw = box.x1 - box.x0 + 1;
    const bh = box.y1 - box.y0 + 1;
    if (bw > 0 && bh > 0) {
      const existingData = ctx.getImageData(box.x0, box.y0, bw, bh);
      const maskImg = maskCtx.createImageData(bw, bh);
      const src = existingData.data;
      const dst = maskImg.data;
      let hasExistingWhite = false;
      for (let i = 0; i < src.length; i += 4) {
        if (isWhiteFillPixel(src[i], src[i + 1], src[i + 2], src[i + 3])) {
          dst[i] = 255;
          dst[i + 1] = 255;
          dst[i + 2] = 255;
          dst[i + 3] = 255;
          hasExistingWhite = true;
        }
      }
      if (hasExistingWhite) {
        maskCtx.putImageData(maskImg, box.x0, box.y0);
      }
    }
  }

  // Add the new stroke's closed interior to the union mask
  maskCtx.save();
  maskCtx.fillStyle = '#ffffff';
  traceClosedSmoothStrokePath(maskCtx, points);
  maskCtx.fill();
  maskCtx.restore();

  // Pass 1: Draw outer border of the new stroke (2x width so outer half remains exact lineWidth)
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineWidth * 2;
  ctx.strokeStyle = strokeColor;
  traceClosedSmoothStrokePath(ctx, points);
  ctx.stroke();

  // Pass 2: Carve out the entire interior union (removes inner border half + overlapping seam lines!)
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1;
  ctx.drawImage(maskCanvas, 0, 0);

  // Pass 3: Paint crisp uniform white interior at target opacity (zero double-alpha stacking)
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = clampedOpacity;
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.restore();
}

// ============================================================================
// PURE PIXEL MASK ALGORITHMS (OPTION 1 GAP-CLOSING + AUTO ENCLOSE + OPTION 4)
// ============================================================================

/**
 * O(W * H) separable 1D morphological dilation of a binary mask by radius `r` (Chebyshev ball).
 */
export function dilateBinaryMask(
  src: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  const n = width * height;
  if (radius <= 0) return new Uint8Array(src);

  const horiz = new Uint8Array(n);
  const INF = radius + 2;

  // Horizontal pass (left-to-right & right-to-left distance)
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let dist = INF;
    for (let x = 0; x < width; x++) {
      if (src[rowOff + x] !== 0) {
        dist = 0;
        horiz[rowOff + x] = 1;
      } else {
        dist++;
        if (dist <= radius) horiz[rowOff + x] = 1;
      }
    }
    dist = INF;
    for (let x = width - 1; x >= 0; x--) {
      if (src[rowOff + x] !== 0) {
        dist = 0;
      } else {
        dist++;
        if (dist <= radius) horiz[rowOff + x] = 1;
      }
    }
  }

  // Vertical pass
  const out = new Uint8Array(n);
  for (let x = 0; x < width; x++) {
    let dist = INF;
    for (let y = 0; y < height; y++) {
      const idx = y * width + x;
      if (horiz[idx] !== 0) {
        dist = 0;
        out[idx] = 1;
      } else {
        dist++;
        if (dist <= radius) out[idx] = 1;
      }
    }
    dist = INF;
    for (let y = height - 1; y >= 0; y--) {
      const idx = y * width + x;
      if (horiz[idx] !== 0) {
        dist = 0;
      } else {
        dist++;
        if (dist <= radius) out[idx] = 1;
      }
    }
  }

  return out;
}

/**
 * Pure algorithm: Given an RGBA buffer (width x height) representing a transparent bubble layer,
 * detects all transparent pixels enclosed by opaque strokes (with optional gap-closing tolerance).
 *
 * Returns a Uint8Array mask (1 = newly enclosed interior pixel to paint white) and the pixel count.
 */
export function computeAutoEnclosedFillMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  gapClosePx: number
): { mask: Uint8Array; filledPixels: number } {
  const n = width * height;
  const emptyMask = new Uint8Array(n);

  // 1. Locate bounding box of opaque content (alpha >= 48)
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (rgba[(rowOff + x) * 4 + 3] >= 48) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { mask: emptyMask, filledPixels: 0 };
  }

  const radius = Math.max(0, Math.ceil(gapClosePx / 2));
  const pad = radius + 2;
  const bx0 = Math.max(0, minX - pad);
  const by0 = Math.max(0, minY - pad);
  const bx1 = Math.min(width - 1, maxX + pad);
  const by1 = Math.min(height - 1, maxY + pad);
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  const bn = bw * bh;

  // 2. Build local original barrier mask inside padded box
  const origBarrier = new Uint8Array(bn);
  for (let ly = 0; ly < bh; ly++) {
    const gy = by0 + ly;
    const gRow = gy * width;
    const lRow = ly * bw;
    for (let lx = 0; lx < bw; lx++) {
      const a = rgba[(gRow + bx0 + lx) * 4 + 3];
      if (a >= 48) {
        origBarrier[lRow + lx] = 1;
      }
    }
  }

  // 3. Dilate barrier mask by `radius` to close gaps up to ~2*radius
  const closedBarrier = radius > 0 ? dilateBinaryMask(origBarrier, bw, bh, radius) : origBarrier;

  // 4. Exterior BFS from the 4 edges of the padded local box
  const exterior = new Uint8Array(bn);
  const queue = new Int32Array(bn);
  let head = 0;
  let tail = 0;

  const trySeed = (lx: number, ly: number) => {
    const idx = ly * bw + lx;
    if (exterior[idx] === 0 && closedBarrier[idx] === 0) {
      exterior[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let lx = 0; lx < bw; lx++) {
    trySeed(lx, 0);
    trySeed(lx, bh - 1);
  }
  for (let ly = 1; ly < bh - 1; ly++) {
    trySeed(0, ly);
    trySeed(bw - 1, ly);
  }

  while (head < tail) {
    const idx = queue[head++];
    const lx = idx % bw;
    const ly = (idx - lx) / bw;

    if (lx > 0) {
      const ni = idx - 1;
      if (exterior[ni] === 0 && closedBarrier[ni] === 0) {
        exterior[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (lx + 1 < bw) {
      const ni = idx + 1;
      if (exterior[ni] === 0 && closedBarrier[ni] === 0) {
        exterior[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (ly > 0) {
      const ni = idx - bw;
      if (exterior[ni] === 0 && closedBarrier[ni] === 0) {
        exterior[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (ly + 1 < bh) {
      const ni = idx + bw;
      if (exterior[ni] === 0 && closedBarrier[ni] === 0) {
        exterior[ni] = 1;
        queue[tail++] = ni;
      }
    }
  }

  // 5. Morphological closing rollback: expand `exterior` inward by `radius` steps
  // through `origBarrier === 0` so there is ZERO outer halo outside the real ink contour!
  if (radius > 0) {
    const distMap = new Int16Array(bn);
    distMap.fill(-1);
    head = 0;
    tail = 0;
    for (let i = 0; i < bn; i++) {
      if (exterior[i] === 1) {
        distMap[i] = 0;
        queue[tail++] = i;
      }
    }

    while (head < tail) {
      const idx = queue[head++];
      const d = distMap[idx];
      if (d >= radius) continue;
      const lx = idx % bw;
      const ly = (idx - lx) / bw;
      const nextD = d + 1;

      const tryStep = (ni: number) => {
        if (distMap[ni] === -1 && origBarrier[ni] === 0) {
          distMap[ni] = nextD;
          exterior[ni] = 1;
          queue[tail++] = ni;
        }
      };

      if (lx > 0) tryStep(idx - 1);
      if (lx + 1 < bw) tryStep(idx + 1);
      if (ly > 0) tryStep(idx - bw);
      if (ly + 1 < bh) tryStep(idx + bw);
    }
  }

  // 6. Collect newly enclosed transparent interior pixels
  let filledPixels = 0;
  for (let ly = 0; ly < bh; ly++) {
    const lRow = ly * bw;
    const gRow = (by0 + ly) * width + bx0;
    for (let lx = 0; lx < bw; lx++) {
      const lIdx = lRow + lx;
      if (exterior[lIdx] === 0 && origBarrier[lIdx] === 0) {
        emptyMask[gRow + lx] = 1;
        filledPixels++;
      }
    }
  }

  return { mask: emptyMask, filledPixels };
}

/**
 * Applies `computeAutoEnclosedFillMask` onto a bubble layer canvas using `destination-over`
 * (with a 1px under-ink expansion so anti-aliased outlines have zero hairline gaps).
 */
export function autoFillEnclosedRegionsOnCanvas(
  layerCanvas: HTMLCanvasElement,
  options: {
    gapClosePx: number;
    fillOpacity: number;
  }
): number {
  const ctx = layerCanvas.getContext('2d');
  if (!ctx) return 0;

  const width = layerCanvas.width;
  const height = layerCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height);
  const { mask, filledPixels } = computeAutoEnclosedFillMask(
    imgData.data,
    width,
    height,
    options.gapClosePx
  );
  if (filledPixels === 0) return 0;

  paintMaskBehindLayerStrokes(ctx, width, height, mask, imgData.data, options.fillOpacity);
  return filledPixels;
}

/**
 * Option 4: Pure manual white-bucket flood-fill starting from (startX, startY).
 * Respects `gapClosePx` (Option 1) and aborts if the region leaks to >82% of the entire canvas.
 */
export function computeManualBucketWhiteFillMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number,
  gapClosePx: number
): { mask: Uint8Array; filledPixels: number; abortedOpenArea: boolean } {
  const n = width * height;
  const mask = new Uint8Array(n);
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const startIdx = sy * width + sx;

  // Don't start on a dark ink stroke
  const sr = rgba[startIdx * 4];
  const sg = rgba[startIdx * 4 + 1];
  const sb = rgba[startIdx * 4 + 2];
  const sa = rgba[startIdx * 4 + 3];
  if (sa >= 48 && !isWhiteFillPixel(sr, sg, sb, sa)) {
    return { mask, filledPixels: 0, abortedOpenArea: false };
  }

  // Build dark-ink barrier (non-white opaque pixels)
  const inkBarrier = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = rgba[o + 3];
    if (a >= 48 && !isWhiteFillPixel(rgba[o], rgba[o + 1], rgba[o + 2], a)) {
      inkBarrier[i] = 1;
    }
  }

  const radius = Math.max(0, Math.ceil(gapClosePx / 2));
  const closedBarrier = radius > 0 ? dilateBinaryMask(inkBarrier, width, height, radius) : inkBarrier;

  // If click is right next to an ink stroke inside the dilated band, fall back to orig inkBarrier
  const activeBarrier = closedBarrier[startIdx] === 1 ? inkBarrier : closedBarrier;
  const usedClosing = activeBarrier === closedBarrier && radius > 0;

  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  visited[startIdx] = 1;
  queue[tail++] = startIdx;

  const maxAllowed = Math.floor(n * 0.7);
  let touchedTop = false;
  let touchedBottom = false;
  let touchedLeft = false;
  let touchedRight = false;

  while (head < tail) {
    if (tail > maxAllowed) {
      return { mask: new Uint8Array(n), filledPixels: 0, abortedOpenArea: true };
    }
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x === 0) touchedLeft = true;
    if (x === width - 1) touchedRight = true;
    if (y === 0) touchedTop = true;
    if (y === height - 1) touchedBottom = true;
    if (touchedTop && touchedBottom && touchedLeft && touchedRight) {
      return { mask: new Uint8Array(n), filledPixels: 0, abortedOpenArea: true };
    }

    if (x > 0) {
      const ni = idx - 1;
      if (visited[ni] === 0 && activeBarrier[ni] === 0) {
        visited[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (x + 1 < width) {
      const ni = idx + 1;
      if (visited[ni] === 0 && activeBarrier[ni] === 0) {
        visited[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (y > 0) {
      const ni = idx - width;
      if (visited[ni] === 0 && activeBarrier[ni] === 0) {
        visited[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (y + 1 < height) {
      const ni = idx + width;
      if (visited[ni] === 0 && activeBarrier[ni] === 0) {
        visited[ni] = 1;
        queue[tail++] = ni;
      }
    }
  }

  // If gap-closing was used, expand visited outward by `radius` steps inside `inkBarrier === 0`
  // so the fill reaches right up to the real crisp ink edge!
  if (usedClosing) {
    const distMap = new Int16Array(n);
    distMap.fill(-1);
    head = 0;
    tail = 0;
    for (let i = 0; i < n; i++) {
      if (visited[i] === 1) {
        distMap[i] = 0;
        queue[tail++] = i;
      }
    }
    while (head < tail) {
      const idx = queue[head++];
      const d = distMap[idx];
      if (d >= radius) continue;
      const x = idx % width;
      const y = (idx - x) / width;
      const nextD = d + 1;
      const tryStep = (ni: number) => {
        if (distMap[ni] === -1 && inkBarrier[ni] === 0) {
          distMap[ni] = nextD;
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      };
      if (x > 0) tryStep(idx - 1);
      if (x + 1 < width) tryStep(idx + 1);
      if (y > 0) tryStep(idx - width);
      if (y + 1 < height) tryStep(idx + width);
    }
  }

  let filledPixels = 0;
  for (let i = 0; i < n; i++) {
    if (visited[i] === 1 && inkBarrier[i] === 0) {
      mask[i] = 1;
      filledPixels++;
    }
  }

  return { mask, filledPixels, abortedOpenArea: false };
}

/**
 * Option 4: Pure manual white-erase flood-fill starting from (startX, startY).
 * Removes ONLY connected white-fill pixels while preserving dark hand-drawn contours.
 */
export function computeManualBucketWhiteEraseMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  startX: number,
  startY: number
): { mask: Uint8Array; erasedPixels: number } {
  const n = width * height;
  const mask = new Uint8Array(n);
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));
  const startIdx = sy * width + sx;

  const so = startIdx * 4;
  if (!isWhiteFillPixel(rgba[so], rgba[so + 1], rgba[so + 2], rgba[so + 3])) {
    return { mask, erasedPixels: 0 };
  }

  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  mask[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    const tryVisit = (ni: number) => {
      if (mask[ni] !== 0) return;
      const o = ni * 4;
      if (isWhiteFillPixel(rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3])) {
        mask[ni] = 1;
        queue[tail++] = ni;
      }
    };

    if (x > 0) tryVisit(idx - 1);
    if (x + 1 < width) tryVisit(idx + 1);
    if (y > 0) tryVisit(idx - width);
    if (y + 1 < height) tryVisit(idx + width);
  }

  return { mask, erasedPixels: tail };
}

/**
 * Helper: Paints a binary interior mask as crisp white behind strokes (`destination-over`),
 * expanding 1px into adjacent anti-aliased pixels so there is zero transparent halo.
 */
function paintMaskBehindLayerStrokes(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mask: Uint8Array,
  origRgba: Uint8ClampedArray,
  fillOpacity: number
): void {
  const fillCanvas = document.createElement('canvas');
  fillCanvas.width = width;
  fillCanvas.height = height;
  const fillCtx = fillCanvas.getContext('2d');
  if (!fillCtx) return;

  const outImg = fillCtx.createImageData(width, height);
  const dst = outImg.data;
  const n = width * height;

  for (let i = 0; i < n; i++) {
    let paint = mask[i] === 1;
    // 1px bleed strictly under existing anti-aliased stroke edge pixels
    if (!paint && origRgba[i * 4 + 3] > 0) {
      const x = i % width;
      const y = (i - x) / width;
      if (
        (x > 0 && mask[i - 1] === 1) ||
        (x + 1 < width && mask[i + 1] === 1) ||
        (y > 0 && mask[i - width] === 1) ||
        (y + 1 < height && mask[i + width] === 1)
      ) {
        paint = true;
      }
    }
    if (paint) {
      const o = i * 4;
      dst[o] = 255;
      dst[o + 1] = 255;
      dst[o + 2] = 255;
      dst[o + 3] = 255;
    }
  }

  fillCtx.putImageData(outImg, 0, 0);

  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.globalAlpha = Math.max(0.1, Math.min(1, fillOpacity));
  ctx.drawImage(fillCanvas, 0, 0);
  ctx.restore();
}

export function applyManualWhiteBucketFill(
  layerCanvas: HTMLCanvasElement,
  startX: number,
  startY: number,
  options: { gapClosePx: number; fillOpacity: number }
): { filledPixels: number; abortedOpenArea: boolean } {
  const ctx = layerCanvas.getContext('2d');
  if (!ctx) return { filledPixels: 0, abortedOpenArea: false };

  const width = layerCanvas.width;
  const height = layerCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height);
  const { mask, filledPixels, abortedOpenArea } = computeManualBucketWhiteFillMask(
    imgData.data,
    width,
    height,
    startX,
    startY,
    options.gapClosePx
  );
  if (abortedOpenArea || filledPixels === 0) {
    return { filledPixels: 0, abortedOpenArea };
  }

  // First clear any pre-existing semi-transparent white inside `mask` so Option 3 opacity stays uniform
  const data = imgData.data;
  for (let i = 0; i < width * height; i++) {
    if (mask[i] === 1) {
      const o = i * 4;
      if (isWhiteFillPixel(data[o], data[o + 1], data[o + 2], data[o + 3])) {
        data[o + 3] = 0;
      }
    }
  }
  ctx.putImageData(imgData, 0, 0);

  paintMaskBehindLayerStrokes(ctx, width, height, mask, imgData.data, options.fillOpacity);
  return { filledPixels, abortedOpenArea: false };
}

export function applyManualWhiteBucketErase(
  layerCanvas: HTMLCanvasElement,
  startX: number,
  startY: number
): number {
  const ctx = layerCanvas.getContext('2d');
  if (!ctx) return 0;

  const width = layerCanvas.width;
  const height = layerCanvas.height;
  const imgData = ctx.getImageData(0, 0, width, height);
  const { mask, erasedPixels } = computeManualBucketWhiteEraseMask(
    imgData.data,
    width,
    height,
    startX,
    startY
  );
  if (erasedPixels === 0) return 0;

  const data = imgData.data;
  for (let i = 0; i < width * height; i++) {
    if (mask[i] === 1) {
      data[i * 4 + 3] = 0;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  return erasedPixels;
}
