import { useEffect, useState } from 'react';

/**
 * Detects whether a mobile/tablet virtual keyboard is visible using VisualViewport height
 * reduction combined with an active form element, and syncs `--app-height` on `:root` so
 * the fixed app shell shrinks cleanly above the keyboard without page push-up or zoom drift.
 */
export function useVirtualKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    let rafId: number | null = null;

    const evaluate = () => {
      const active = document.activeElement;
      const isFormFocused =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLSelectElement ||
        (active instanceof HTMLElement && active.isContentEditable);

      const heightDiff = window.innerHeight - vv.height;
      const isOpen = Boolean(isFormFocused && heightDiff > 140);
      setKeyboardOpen(isOpen);

      if (isOpen && vv.height > 180) {
        root.style.setProperty('--app-height', `${Math.round(vv.height)}px`);
        // Counteract iOS Safari pushing the visual viewport downward when focusing inputs
        if (window.scrollY !== 0 || vv.offsetTop > 0) {
          window.scrollTo(0, 0);
        }
      } else {
        root.style.removeProperty('--app-height');
        if (window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      }
    };

    const scheduleEvaluate = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        evaluate();
      });
    };

    const handleFocusOut = () => {
      // Wait briefly so focus transitions between inputs don't flicker layout
      window.setTimeout(scheduleEvaluate, 60);
    };

    vv.addEventListener('resize', scheduleEvaluate);
    vv.addEventListener('scroll', scheduleEvaluate);
    window.addEventListener('focusin', scheduleEvaluate);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('orientationchange', scheduleEvaluate);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      vv.removeEventListener('resize', scheduleEvaluate);
      vv.removeEventListener('scroll', scheduleEvaluate);
      window.removeEventListener('focusin', scheduleEvaluate);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('orientationchange', scheduleEvaluate);
      root.style.removeProperty('--app-height');
    };
  }, []);

  return keyboardOpen;
}
