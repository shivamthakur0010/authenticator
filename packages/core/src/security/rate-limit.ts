import type { RateLimitStore } from "../types/config.js";

const MAX_KEYS = 50_000;

/**
 * Fixed-window counters kept in this process. Each instance counts separately, so use a
 * shared store when you run more than one.
 */
export function memoryRateLimitStore(): RateLimitStore {
  const windows = new Map<string, { count: number; resetAt: number }>();
  let nextSweep = 0;

  return {
    async hit(key, windowSeconds) {
      const now = Date.now();
      if (now >= nextSweep || windows.size >= MAX_KEYS) {
        for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
        nextSweep = now + 60_000;
      }
      let entry = windows.get(key);
      if (!entry || entry.resetAt <= now) {
        // Still full after a sweep: drop the oldest key to bound memory.
        if (!entry && windows.size >= MAX_KEYS) {
          windows.delete(windows.keys().next().value as string);
        }
        entry = { count: 0, resetAt: now + windowSeconds * 1000 };
        windows.set(key, entry);
      }
      entry.count++;
      return { count: entry.count, resetAt: new Date(entry.resetAt) };
    },
  };
}
