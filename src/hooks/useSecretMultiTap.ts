import { useRef, useEffect, useCallback } from 'react';

/**
 * Reusable stealth multi-tap trigger hook (e.g. secret 5-click owner trigger).
 * Uses refs + clearTimeout on each tap so consecutive clicks within `resetWindowMs`
 * are reliably counted without premature resets or unnecessary re-renders.
 */
export function useSecretMultiTap(
  onTrigger: () => void,
  requiredTaps: number = 5,
  resetWindowMs: number = 2500
): () => void {
  const tapCountRef = useRef<number>(0);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTriggerRef = useRef(onTrigger);

  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    const nextCount = tapCountRef.current + 1;
    if (nextCount >= requiredTaps) {
      tapCountRef.current = 0;
      onTriggerRef.current();
    } else {
      tapCountRef.current = nextCount;
      timeoutRef.current = setTimeout(() => {
        tapCountRef.current = 0;
        timeoutRef.current = null;
      }, resetWindowMs);
    }
  }, [requiredTaps, resetWindowMs]);
}
