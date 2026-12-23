import type { ExpireOverdueOrdersResult } from "@mrconfetti-core/db/orders/orders";

export const ORDER_EXPIRY_INTERVAL_MS = 60_000;

export type OrderExpiryTimerOptions = {
  expireOverdueOrders: () => Promise<ExpireOverdueOrdersResult>;
  intervalMs?: number;
  logFailure?: (message: string) => void;
};

const ACTIVE_TIMER_STOP_KEY = Symbol.for("mrconfetti.orders.expiryTimer.stop");

type OrderExpiryGlobal = typeof globalThis & {
  [ACTIVE_TIMER_STOP_KEY]?: () => void;
};

const defaultLogFailure = (message: string): void => {
  console.error(message);
};

export function startOrderExpiryTimer(options: OrderExpiryTimerOptions): () => void {
  const {
    expireOverdueOrders,
    intervalMs = ORDER_EXPIRY_INTERVAL_MS,
    logFailure = defaultLogFailure,
  } = options;
  const scope = globalThis as OrderExpiryGlobal;
  scope[ACTIVE_TIMER_STOP_KEY]?.();
  let running = false;
  let stopped = false;

  const run = async (): Promise<void> => {
    if (running || stopped) {
      return;
    }
    running = true;
    try {
      const result = await expireOverdueOrders();
      if (result.failed.length > 0 && !stopped) {
        logFailure(`Order expiry sweep could not expire ${result.failed.length} order(s)`);
      }
    } catch {
      if (!stopped) {
        logFailure("Order expiry sweep failed");
      }
    } finally {
      running = false;
    }
  };

  void run();
  const timer = setInterval(() => {
    void run();
  }, intervalMs);
  const stop = (): void => {
    stopped = true;
    clearInterval(timer);
    if (scope[ACTIVE_TIMER_STOP_KEY] === stop) {
      delete scope[ACTIVE_TIMER_STOP_KEY];
    }
  };
  scope[ACTIVE_TIMER_STOP_KEY] = stop;
  return stop;
}
