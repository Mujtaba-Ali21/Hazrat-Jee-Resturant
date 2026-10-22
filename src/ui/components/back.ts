/**
 * Android's back button.
 *
 * Sheets and pages register "what to do on back" while they're open. The
 * newest one wins, so back first closes the sheet on top, then the page,
 * then goes to the Order tab, and finally puts the app in the background.
 */
import { useEffect, useRef } from 'react';

type Handler = () => void;
const handlers: { id: number; fn: Handler }[] = [];
let counter = 0;

/** While `active`, the back button calls `fn` (instead of anything opened earlier). */
export function useBackHandler(active: boolean, fn: Handler): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const id = ++counter;
    handlers.push({ id, fn: () => ref.current() });
    return () => {
      const i = handlers.findIndex((h) => h.id === id);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, [active]);
}

/** Run the newest handler. Returns false when nothing was open. */
export function runBackHandler(): boolean {
  const h = handlers[handlers.length - 1];
  if (!h) return false;
  h.fn();
  return true;
}
