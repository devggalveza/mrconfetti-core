import { afterEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/src/app";
import { startOrderExpiryTimer } from "../../server/src/lib/order-expiry";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe("order expiry timer starter", () => {
  it("runs once at start, sweeps every 60 seconds and stops", async () => {
    vi.useFakeTimers();
    const calls: number[] = [];
    const stop = startOrderExpiryTimer({
      expireOverdueOrders: async () => {
        calls.push(Date.now());
        return { expired: [], failed: [] };
      },
    });

    await flushMicrotasks();
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toHaveLength(3);

    stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(3);
  });

  it("never overlaps a sweep that is still running", async () => {
    vi.useFakeTimers();
    const pending: Array<() => void> = [];
    let calls = 0;
    const stop = startOrderExpiryTimer({
      expireOverdueOrders: async () => {
        calls += 1;
        await new Promise<void>((resolve) => pending.push(resolve));
        return { expired: [], failed: [] };
      },
    });

    await flushMicrotasks();
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(calls).toBe(1);
    pending.shift()?.();
    await flushMicrotasks();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
    while (pending.length > 0) pending.shift()?.();
    await flushMicrotasks();
    stop();
  });

  it("survives failures and logs without customer data", async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let calls = 0;
    const stop = startOrderExpiryTimer({
      expireOverdueOrders: async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error("Cliente Secreto 7777-8888 falló");
        }
        return { expired: [], failed: ["order-without-customer-data"] };
      },
    });

    await flushMicrotasks();
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
    const logged = errorSpy.mock.calls.flat().map(String).join(" ");
    expect(logged.length).toBeGreaterThan(0);
    expect(logged).not.toContain("Cliente Secreto");
    expect(logged).not.toContain("7777-8888");
    expect(logged).not.toContain("order-without-customer-data");

    stop();
  });

  it("replaces a previous timer so reloads never stack", async () => {
    vi.useFakeTimers();
    const firstCalls: number[] = [];
    const secondCalls: number[] = [];
    const stopFirst = startOrderExpiryTimer({
      expireOverdueOrders: async () => {
        firstCalls.push(Date.now());
        return { expired: [], failed: [] };
      },
    });

    await flushMicrotasks();
    expect(firstCalls).toHaveLength(1);
    const stopSecond = startOrderExpiryTimer({
      expireOverdueOrders: async () => {
        secondCalls.push(Date.now());
        return { expired: [], failed: [] };
      },
    });
    await flushMicrotasks();
    expect(firstCalls).toHaveLength(1);
    expect(secondCalls).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(firstCalls).toHaveLength(1);
    expect(secondCalls).toHaveLength(2);

    stopFirst();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(secondCalls).toHaveLength(3);
    stopSecond();
  });

  it("does not start from createApp", () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: async () => null,
      },
    });
    expect(setIntervalSpy).not.toHaveBeenCalled();
  });
});
