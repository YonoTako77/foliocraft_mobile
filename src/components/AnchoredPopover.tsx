import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface AnchoredPopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  /** Preferred horizontal alignment relative to anchor (always clamped inside viewport) */
  align?: 'left' | 'right';
  /** Preferred width in px (auto-clamped to viewport width - margins) */
  widthPx?: number;
  /** Vertical gap between anchor and popover in px */
  offsetPx?: number;
  /** Minimum clearance from all viewport edges in px */
  viewportMarginPx?: number;
  /** Extra classes for the floating panel container */
  className?: string;
  children: React.ReactNode;
}

interface PopoverCoords {
  left: number;
  top?: number;
  bottom?: number;
  width: number;
  maxHeight: number;
}

/**
 * Viewport-safe floating popover rendered via React Portal (`position: fixed`).
 * Automatically clamps horizontal position inside the viewport regardless of
 * `flex-wrap` button wrapping or parent `overflow-hidden`, and flips upward when
 * space below the trigger is insufficient.
 */
export const AnchoredPopover: React.FC<AnchoredPopoverProps> = ({
  open,
  anchorRef,
  onClose,
  align = 'left',
  widthPx = 256,
  offsetPx = 6,
  viewportMarginPx = 8,
  className = '',
  children,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;

    const rect = anchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const offsetLeft = vv ? vv.offsetLeft : 0;
    const offsetTop = vv ? vv.offsetTop : 0;

    const safeWidth = Math.max(140, Math.min(widthPx, Math.floor(vw - viewportMarginPx * 2)));

    // Preferred horizontal edge, then strictly clamped inside the visible viewport
    const preferredLeft = align === 'right' ? rect.right - safeWidth : rect.left;
    const minLeft = offsetLeft + viewportMarginPx;
    const maxLeft = Math.max(minLeft, offsetLeft + vw - viewportMarginPx - safeWidth);
    const clampedLeft = Math.round(Math.max(minLeft, Math.min(preferredLeft, maxLeft)));

    // Measure available vertical space below vs above the trigger
    const spaceBelow = offsetTop + vh - rect.bottom - offsetPx - viewportMarginPx;
    const spaceAbove = rect.top - offsetTop - offsetPx - viewportMarginPx;
    const measuredHeight = popoverRef.current?.scrollHeight ?? 240;
    const desiredHeight = Math.min(measuredHeight, 360);

    const openDownward = spaceBelow >= Math.min(desiredHeight, 200) || spaceBelow >= spaceAbove;

    if (openDownward) {
      setCoords({
        left: clampedLeft,
        top: Math.round(rect.bottom + offsetPx),
        width: safeWidth,
        maxHeight: Math.max(120, Math.floor(spaceBelow)),
      });
    } else {
      const bottomFromLayoutViewport = Math.round(window.innerHeight - rect.top + offsetPx);
      setCoords({
        left: clampedLeft,
        bottom: Math.max(viewportMarginPx, bottomFromLayoutViewport),
        width: safeWidth,
        maxHeight: Math.max(120, Math.floor(spaceAbove)),
      });
    }
  }, [anchorRef, align, widthPx, offsetPx, viewportMarginPx]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
    // Re-measure one frame later once portal children finish laying out
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (anchorRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    const handleReposition = () => {
      updatePosition();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.visualViewport?.addEventListener('resize', handleReposition);
    window.visualViewport?.addEventListener('scroll', handleReposition);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.visualViewport?.removeEventListener('resize', handleReposition);
      window.visualViewport?.removeEventListener('scroll', handleReposition);
    };
  }, [open, anchorRef, onClose, updatePosition]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popoverRef}
      data-anchored-popover="true"
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        left: `${coords?.left ?? viewportMarginPx}px`,
        width: `${coords?.width ?? widthPx}px`,
        top: coords?.top !== undefined ? `${coords.top}px` : undefined,
        bottom: coords?.bottom !== undefined ? `${coords.bottom}px` : undefined,
        maxHeight: coords ? `${coords.maxHeight}px` : '70vh',
        visibility: coords ? 'visible' : 'hidden',
      }}
      className={`z-[70] overflow-y-auto overscroll-contain ${className}`}
    >
      {children}
    </div>,
    document.body
  );
};
