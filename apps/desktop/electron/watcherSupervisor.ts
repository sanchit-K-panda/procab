export type WatcherStatus = "idle" | "starting" | "running" | "restarting" | "stopped" | "failed";

export interface WatcherHealth {
  readonly status: WatcherStatus;
  readonly restartCount: number;
  readonly lastError: string | null;
  readonly lastReadyAt: string | null;
}

export interface WatcherBackoffPolicy {
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly maxRestarts: number;
}

export const DEFAULT_WATCHER_POLICY: WatcherBackoffPolicy = {
  baseDelayMs: 1000,
  maxDelayMs: 30_000,
  maxRestarts: 5,
};

/**
 * Pure exponential backoff calculator for self-healing background helpers.
 * Returns null once maxRestarts consecutive failures are reached so the app
 * surfaces a clean manual-restart state instead of looping forever.
 */
export function computeWatcherRestartDelay(
  consecutiveFailures: number,
  policy: WatcherBackoffPolicy = DEFAULT_WATCHER_POLICY,
): number | null {
  if (consecutiveFailures <= 0) return policy.baseDelayMs;
  if (consecutiveFailures > policy.maxRestarts) return null;
  const delay = policy.baseDelayMs * Math.pow(2, consecutiveFailures - 1);
  return Math.min(policy.maxDelayMs, Math.round(delay));
}

export function createInitialWatcherHealth(): WatcherHealth {
  return {
    status: "idle",
    restartCount: 0,
    lastError: null,
    lastReadyAt: null,
  };
}
