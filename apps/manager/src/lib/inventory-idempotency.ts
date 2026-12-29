import { useRef } from "react";

export type InventoryPendingIntent<TBody> = {
  key: string;
  body: TBody;
};

export function useInventoryIdempotency<TBody>() {
  const keyRef = useRef<string | null>(null);
  const pendingRef = useRef<InventoryPendingIntent<TBody> | null>(null);
  const attemptGenerationRef = useRef(0);
  const inFlightRef = useRef(false);

  function currentKey(): string {
    if (keyRef.current === null) {
      keyRef.current = crypto.randomUUID();
    }
    return keyRef.current;
  }

  function clearKey() {
    keyRef.current = null;
  }

  function startNewIntent() {
    keyRef.current = null;
    pendingRef.current = null;
  }

  function rememberPending(key: string, body: TBody) {
    pendingRef.current = { key, body };
  }

  function pendingIntent(): InventoryPendingIntent<TBody> | null {
    return pendingRef.current;
  }

  function clearPending() {
    pendingRef.current = null;
  }

  function settleSuccess() {
    keyRef.current = null;
    pendingRef.current = null;
  }

  function beginAttempt() {
    attemptGenerationRef.current += 1;
    inFlightRef.current = true;
  }

  function endAttempt() {
    attemptGenerationRef.current += 1;
    inFlightRef.current = false;
  }

  function generation(): number {
    return attemptGenerationRef.current;
  }

  function isInFlight(): boolean {
    return inFlightRef.current;
  }

  return {
    currentKey,
    clearKey,
    startNewIntent,
    rememberPending,
    pendingIntent,
    clearPending,
    settleSuccess,
    beginAttempt,
    endAttempt,
    generation,
    isInFlight,
  };
}
