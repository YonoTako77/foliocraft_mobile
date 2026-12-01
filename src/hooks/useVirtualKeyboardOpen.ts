import { useEffect, useState } from 'react';

function isFormElement(el: Element | null): el is HTMLElement {
  if (!el) return false;
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

/**
 * Scrolls ONLY the nearest scrollable ancestor container (never `window`) so a focused
 * input/textarea inside a form pane (Character, World, Illustration, Manga Script, Modals)
 * stays clearly visible above the virtual keyboard without triggering iOS Safari page push-up.
 */
function scrollFocusedElementIntoContainer(el: HTMLElement) {
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      parent.scrollHeight > parent.clientHeight + 4
    ) {
      const parentRect = parent.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const topMargin = 20;
      const bottomMargin = 28;

      if (elRect.top < parentRect.top + topMargin) {
        parent.scrollTo({
          top: Math.max(0, parent.scrollTop + (elRect.top - parentRect.top - topMargin)),
          behavior: 'smooth',
        });
      } else if (elRect.bottom > parentRect.bottom - bottomMargin) {
        const delta =
          elRect.height > parentRect.height * 0.65
            ? elRect.top - parentRect.top - topMargin
            : elRect.bottom - parentRect.bottom + bottomMargin;
        parent.scrollTo({
          top: Math.max(0, parent.scrollTop + delta),
          behavior: 'smooth',
        });
      }
      return;
    }
    parent = parent.parentElement;
  }
}

/**
 * Detects whether a mobile/tablet virtual keyboard is visible across iOS/iPadOS Safari
 * AND Android Chrome (including `interactive-widget=resizes-content`, where `window.innerHeight`
 * also shrinks with `visualViewport.height`). Syncs `--app-height` on `:root` and keeps
 * focused form fields scrolled cleanly into view above the keyboard.
 */
export function useVirtualKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const root = document.documentElement;
    let rafId: number | null = null;
    let scrollTimerId: number | null = null;
    let wasOpen = false;
    let baselineHeight = Math.max(window.innerHeight, vv.height);
    let lastWidth = Math.round(vv.width);

    const isTouchCapable = () =>
      window.matchMedia('(any-pointer: coarse), (hover: none)').matches ||
      navigator.maxTouchPoints > 0;

    const scheduleEnsureVisible = () => {
      if (scrollTimerId !== null) window.clearTimeout(scrollTimerId);
      scrollTimerId = window.setTimeout(() => {
        scrollTimerId = null;
        const active = document.activeElement;
        if (isFormElement(active)) {
          scrollFocusedElementIntoContainer(active);
        }
      }, 130);
    };

    const evaluate = () => {
      const currentWidth = Math.round(vv.width);
      // Orientation change or split-screen width change -> reset baseline height
      if (Math.abs(currentWidth - lastWidth) > 80) {
        lastWidth = currentWidth;
        baselineHeight = Math.max(window.innerHeight, vv.height);
      }

      const active = document.activeElement;
      const isFormFocused = isFormElement(active);

      if (!isFormFocused) {
        // Track natural full viewport height while keyboard is dismissed
        baselineHeight = Math.max(window.innerHeight, vv.height);
      } else if (vv.height > baselineHeight) {
        baselineHeight = vv.height;
      }

      // Compare against both baseline height (Android resizes-content) and window.innerHeight (iOS Safari)
      const heightDrop = Math.max(baselineHeight - vv.height, window.innerHeight - vv.height);
      const isOpen = Boolean(isTouchCapable() && isFormFocused && heightDrop > 130);
      setKeyboardOpen(isOpen);

      if (isOpen && vv.height > 180) {
        root.style.setProperty('--app-height', `${Math.round(vv.height)}px`);
        // Counteract iOS Safari pushing the visual viewport downward when focusing inputs
        if (window.scrollY !== 0 || vv.offsetTop > 0) {
          window.scrollTo(0, 0);
        }
        if (!wasOpen) {
          scheduleEnsureVisible();
        }
      } else {
        root.style.removeProperty('--app-height');
        if (window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      }
      wasOpen = isOpen;
    };

    const scheduleEvaluate = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        evaluate();
      });
    };

    const handleFocusIn = () => {
      scheduleEvaluate();
      if (wasOpen) {
        scheduleEnsureVisible();
      }
    };

    const handleFocusOut = () => {
      // Wait briefly so focus transitions between inputs don't flicker layout
      window.setTimeout(scheduleEvaluate, 80);
    };

    const handleOrientationChange = () => {
      window.setTimeout(() => {
        lastWidth = Math.round(vv.width);
        baselineHeight = Math.max(window.innerHeight, vv.height);
        scheduleEvaluate();
      }, 150);
    };

    vv.addEventListener('resize', scheduleEvaluate);
    vv.addEventListener('scroll', scheduleEvaluate);
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (scrollTimerId !== null) window.clearTimeout(scrollTimerId);
      vv.removeEventListener('resize', scheduleEvaluate);
      vv.removeEventListener('scroll', scheduleEvaluate);
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('orientationchange', handleOrientationChange);
      root.style.removeProperty('--app-height');
    };
  }, []);

  return keyboardOpen;
}
