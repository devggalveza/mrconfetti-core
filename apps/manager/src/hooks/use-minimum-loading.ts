import { useEffect, useRef, useState } from "react";

export function useMinimumLoading(active: boolean, minimumMs: number): boolean {
  const [holding, setHolding] = useState(active);
  const startedAt = useRef<number | null>(active ? Date.now() : null);

  useEffect(() => {
    if (active) {
      if (startedAt.current === null) {
        startedAt.current = Date.now();
      }
      setHolding(true);
      return;
    }
    if (startedAt.current === null) {
      setHolding(false);
      return;
    }
    const remaining = Math.max(0, minimumMs - (Date.now() - startedAt.current));
    if (remaining === 0) {
      startedAt.current = null;
      setHolding(false);
      return;
    }
    const timer = setTimeout(() => {
      startedAt.current = null;
      setHolding(false);
    }, remaining);
    return () => {
      clearTimeout(timer);
    };
  }, [active, minimumMs]);

  return active || holding;
}
