import { useEffect, useState } from 'react';

/**
 * Detects whether a mobile virtual keyboard is likely visible using VisualViewport height reduction
 * combined with an active text-input element. Used to hide fixed bottom chrome while typing.
 */
export function useVirtualKeyboardOpen(): boolean {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const evaluate = () => {
      const active = document.activeElement;
      const isTextFocused =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);

      const heightDiff = window.innerHeight - vv.height;
      // Only treat as keyboard when viewport shrinks significantly (> 140px) while an input is focused
      setKeyboardOpen(Boolean(isTextFocused && heightDiff > 140));
    };

    vv.addEventListener('resize', evaluate);
    window.addEventListener('focusin', evaluate);
    window.addEventListener('focusout', evaluate);

    return () => {
      vv.removeEventListener('resize', evaluate);
      window.removeEventListener('focusin', evaluate);
      window.removeEventListener('focusout', evaluate);
    };
  }, []);

  return keyboardOpen;
}
