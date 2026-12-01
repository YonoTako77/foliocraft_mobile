import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Minus, Plus, RotateCcw } from 'lucide-react';
import {
  BRUSH_SIZE_MAX_PX,
  BRUSH_SIZE_MIN_PX,
  TOOL_BRUSH_PRESETS_PX,
  brushPxToSliderPosition,
  clampBrushSizePx,
  sliderPositionToBrushPx,
  type BrushToolKey,
} from '../utils/brushSizeUtils';

interface BrushSizeControlProps {
  toolKey: BrushToolKey;
  toolLabel: string;
  sizePx: number;
  defaultSizePx: number;
  onChangeSizePx: (nextPx: number) => void;
  disabled?: boolean;
  /** Optional color swatch for preview dot (ignored for eraser) */
  previewColor?: string;
  /** Accent variant for adult mode */
  isAdult?: boolean;
}

/**
 * UI案③（ハイブリッド型）: Compact inline stepper + direct integer px input +
 * popover with non-linear slider, live visual dot preview, Option 4 tool-specific quick presets,
 * and reset-to-default button.
 */
export const BrushSizeControl: React.FC<BrushSizeControlProps> = ({
  toolKey,
  toolLabel,
  sizePx,
  defaultSizePx,
  onChangeSizePx,
  disabled = false,
  previewColor = '#1e293b',
  isAdult = false,
}) => {
  const [open, setOpen] = useState(false);
  const [draftText, setDraftText] = useState<string>(String(sizePx));
  const [isEditingInput, setIsEditingInput] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isEditingInput) {
      setDraftText(String(sizePx));
    }
  }, [sizePx, isEditingInput]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const commitDraftText = () => {
    setIsEditingInput(false);
    const trimmed = draftText.trim();
    if (!trimmed) {
      setDraftText(String(sizePx));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraftText(String(sizePx));
      return;
    }
    const clamped = clampBrushSizePx(parsed, sizePx);
    onChangeSizePx(clamped);
    setDraftText(String(clamped));
  };

  const presets = TOOL_BRUSH_PRESETS_PX[toolKey];
  const sliderPos = brushPxToSliderPosition(sizePx);
  const isEraser = toolKey === 'eraser';
  const dotDiameter = Math.max(3, Math.min(12, Math.round(2 + Math.sqrt(sizePx) * 1.05)));
  const previewDiameter = Math.max(2, Math.min(48, sizePx));

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {/* Compact Inline Bar: [ - ] [ 4 px ] [ + ] [ ▾ ] */}
      <div
        className={`inline-flex items-center rounded-md border border-slate-200 bg-white text-[11px] transition-opacity ${
          disabled ? 'opacity-45 pointer-events-none' : ''
        }`}
      >
        <button
          type="button"
          disabled={disabled || sizePx <= BRUSH_SIZE_MIN_PX}
          onClick={() => onChangeSizePx(clampBrushSizePx(sizePx - 1))}
          title={`${toolLabel}を1px細く ([ キー)`}
          aria-label={`${toolLabel}を1px細く`}
          className="flex h-8 w-7 sm:h-7 sm:w-6 items-center justify-center rounded-l text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
        >
          <Minus className="h-3 w-3" />
        </button>

        <div className="flex items-center border-x border-slate-200 px-1.5">
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            disabled={disabled}
            aria-label={`${toolLabel}のサイズ (px)`}
            title={`${toolLabel}の太さ (${BRUSH_SIZE_MIN_PX}〜${BRUSH_SIZE_MAX_PX}px・直接入力可)`}
            value={draftText}
            onFocus={(e) => {
              setIsEditingInput(true);
              e.currentTarget.select();
            }}
            onChange={(e) => {
              const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
              setDraftText(digitsOnly);
              if (digitsOnly.length > 0) {
                const n = Number(digitsOnly);
                if (n >= BRUSH_SIZE_MIN_PX && n <= BRUSH_SIZE_MAX_PX) {
                  onChangeSizePx(n);
                }
              }
            }}
            onBlur={commitDraftText}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const next = clampBrushSizePx(sizePx + 1);
                onChangeSizePx(next);
                setDraftText(String(next));
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = clampBrushSizePx(sizePx - 1);
                onChangeSizePx(next);
                setDraftText(String(next));
              } else if (e.key === 'Escape') {
                setIsEditingInput(false);
                setDraftText(String(sizePx));
                e.currentTarget.blur();
              }
            }}
            className="font-code w-11 sm:w-8 bg-transparent py-1 text-right text-xs sm:text-[11px] font-semibold text-slate-900 tabular-nums focus:outline-none"
          />
          <span className="font-code ml-0.5 select-none text-[10px] text-slate-400">px</span>
        </div>

        <button
          type="button"
          disabled={disabled || sizePx >= BRUSH_SIZE_MAX_PX}
          onClick={() => onChangeSizePx(clampBrushSizePx(sizePx + 1))}
          title={`${toolLabel}を1px太く (] キー)`}
          aria-label={`${toolLabel}を1px太く`}
          className="flex h-8 w-7 sm:h-7 sm:w-6 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35"
        >
          <Plus className="h-3 w-3" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`${toolLabel}サイズパネルを開く`}
          title={`${toolLabel}のサイズスライダー・プリセットを開く`}
          className={`flex h-8 sm:h-7 items-center gap-1 rounded-r border-l border-slate-200 px-2 sm:px-1.5 transition-colors ${
            open
              ? 'bg-slate-100 text-slate-900'
              : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block rounded-full ${
              isEraser ? 'border border-slate-500 bg-white' : ''
            }`}
            style={{
              width: `${dotDiameter}px`,
              height: `${dotDiameter}px`,
              backgroundColor: isEraser ? '#ffffff' : previewColor,
            }}
          />
          <ChevronDown className={`h-3.5 w-3.5 sm:h-3 sm:w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* Expanded Hybrid Popover: Visual Preview + Non-linear Slider + Tool Presets */}
      {open && !disabled && (
        <div className="absolute left-0 top-full z-40 mt-1.5 w-64 rounded-lg border border-slate-200 bg-white p-3 shadow-xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <span className="text-[11px] font-semibold text-slate-800 whitespace-nowrap">
              {toolLabel}のサイズ
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-code text-xs font-bold text-slate-900 tabular-nums">
                {sizePx}px
              </span>
              {sizePx !== defaultSizePx && (
                <button
                  type="button"
                  onClick={() => onChangeSizePx(defaultSizePx)}
                  title={`既定値 (${defaultSizePx}px) に戻す`}
                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>既定</span>
                </button>
              )}
            </div>
          </div>

          {/* Live Proportional Visual Preview */}
          <div className="my-2.5 flex items-center gap-3">
            <div
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50"
              aria-hidden="true"
            >
              <span
                className={`rounded-full ${
                  isEraser ? 'border border-slate-600 bg-white shadow-2xs' : ''
                }`}
                style={{
                  width: `${previewDiameter}px`,
                  height: `${previewDiameter}px`,
                  backgroundColor: isEraser ? '#ffffff' : previewColor,
                  opacity: toolKey === 'marker' ? 0.5 : 1,
                }}
              />
            </div>

            <div className="flex flex-1 flex-col gap-1">
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={sliderPos}
                onChange={(e) => onChangeSizePx(sliderPositionToBrushPx(Number(e.target.value)))}
                aria-label={`${toolLabel}のサイズスライダー`}
                className={`w-full ${isAdult ? 'accent-rose-600' : 'accent-slate-900'}`}
              />
              <div className="font-code flex items-center justify-between text-[9px] text-slate-400 tabular-nums">
                <span>{BRUSH_SIZE_MIN_PX}px</span>
                <span>{sizePx > 48 ? `${sizePx}px (実寸縮小表示)` : '実寸目安'}</span>
                <span>{BRUSH_SIZE_MAX_PX}px</span>
              </div>
            </div>
          </div>

          {/* Option 4: Tool-Specific Quick Integer px Presets */}
          <div className="space-y-1">
            <div className="text-[10px] font-medium text-slate-500">クイック選択</div>
            <div className="grid grid-cols-6 gap-1">
              {presets.map((preset) => {
                const active = sizePx === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeSizePx(preset)}
                    className={`font-code min-h-[34px] rounded border py-1.5 text-xs sm:text-[10px] font-medium transition-colors tabular-nums ${
                      active
                        ? isAdult
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[10px] text-slate-400">
            <span>ショートカット</span>
            <span className="font-code text-slate-500">[ 細く / ] 太く</span>
          </div>
        </div>
      )}
    </div>
  );
};

interface BrushSizeInlineSliderProps {
  toolKey: BrushToolKey;
  toolLabel: string;
  sizePx: number;
  defaultSizePx: number;
  onChangeSizePx: (nextPx: number) => void;
  isAdult?: boolean;
}

/**
 * Synced compact brush size panel for MangaNameRightSidebar (UI案③ right-bar integration).
 */
export const BrushSizeInlineSlider: React.FC<BrushSizeInlineSliderProps> = ({
  toolKey,
  toolLabel,
  sizePx,
  defaultSizePx,
  onChangeSizePx,
  isAdult = false,
}) => {
  const presets = TOOL_BRUSH_PRESETS_PX[toolKey];
  const sliderPos = brushPxToSliderPosition(sizePx);

  return (
    <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50/60 p-2">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="font-semibold text-slate-700 whitespace-nowrap">
          {toolLabel}の太さ
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-code text-[11px] font-bold text-slate-900 tabular-nums">
            {sizePx}px
          </span>
          {sizePx !== defaultSizePx && (
            <button
              type="button"
              onClick={() => onChangeSizePx(defaultSizePx)}
              title={`既定値 (${defaultSizePx}px) に戻す`}
              className="rounded px-1 py-0.5 text-[9px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
            >
              既定
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={sizePx <= BRUSH_SIZE_MIN_PX}
          onClick={() => onChangeSizePx(clampBrushSizePx(sizePx - 1))}
          aria-label={`${toolLabel}を1px細く`}
          className="flex h-7 w-7 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35"
        >
          <Minus className="h-3 w-3" />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={sliderPos}
          onChange={(e) => onChangeSizePx(sliderPositionToBrushPx(Number(e.target.value)))}
          aria-label={`${toolLabel}の太さ (px)`}
          className={`w-full ${isAdult ? 'accent-rose-600' : 'accent-slate-900'}`}
        />
        <button
          type="button"
          disabled={sizePx >= BRUSH_SIZE_MAX_PX}
          onClick={() => onChangeSizePx(clampBrushSizePx(sizePx + 1))}
          aria-label={`${toolLabel}を1px太く`}
          className="flex h-7 w-7 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>

      <div className="grid grid-cols-6 gap-1">
        {presets.map((preset) => {
          const active = sizePx === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onChangeSizePx(preset)}
              className={`font-code rounded border py-1.5 sm:py-1 text-[10px] font-medium transition-colors tabular-nums ${
                active
                  ? isAdult
                    ? 'border-rose-600 bg-rose-600 text-white'
                    : 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {preset}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface CanvasBrushCursorOverlayProps {
  cursorRef: React.RefObject<HTMLDivElement | null>;
  visible: boolean;
  /** Exact diameter in CSS pixels on screen (already multiplied by display scale) */
  diameterCssPx: number;
  isEraser: boolean;
}

/**
 * Option 1: Real-scale circular brush cursor rendered inside the canvas stage.
 * Position is updated imperatively via `cursorRef.current.style.transform` on pointermove
 * to keep 60fps compositor-only motion with zero React re-renders per frame.
 */
export const CanvasBrushCursorOverlay: React.FC<CanvasBrushCursorOverlayProps> = ({
  cursorRef,
  visible,
  diameterCssPx,
  isEraser,
}) => {
  const safeDiameter = Math.max(4, Math.round(diameterCssPx * 10) / 10);
  const showCenterDot = safeDiameter >= 14;

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="pointer-events-none absolute left-0 top-0 z-30 will-change-transform"
      style={{
        display: visible ? 'block' : 'none',
        width: `${safeDiameter}px`,
        height: `${safeDiameter}px`,
        marginLeft: `${-safeDiameter / 2}px`,
        marginTop: `${-safeDiameter / 2}px`,
      }}
    >
      <div
        className={`relative h-full w-full rounded-full ${
          isEraser
            ? 'border border-slate-800 bg-white/20 shadow-[0_0_0_1px_rgba(255,255,255,0.9)]'
            : 'border border-slate-900/85 shadow-[0_0_0_1px_rgba(255,255,255,0.85)]'
        }`}
      >
        {showCenterDot && (
          <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-900/75 ring-1 ring-white/80" />
        )}
      </div>
    </div>
  );
};
