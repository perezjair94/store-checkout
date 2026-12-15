import { RefObject, useEffect } from 'react';

/** Locks page scroll, closes on Escape and moves focus into an overlay while it is open. */
export const useOverlay = (ref: RefObject<HTMLElement | null>, onClose: () => void): void => {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('input, button, select, [tabindex]')?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus?.();
    };
  }, [ref, onClose]);
};
