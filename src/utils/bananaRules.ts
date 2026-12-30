export const COOLDOWN_HOURS = 24;
export const COOLDOWN_MS = COOLDOWN_HOURS * 60 * 60 * 1000;
export const USER_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export interface CooldownStatus {
  canClick: boolean;
  remainingMs: number;
  progress: number; // 0 (just clicked) -> 1 (ready)
  nextClickAtMs: number | null;
}

export interface SpringState {
  value: number;
  velocity: number;
}

/**
 * Evaluates whether a user may click the global banana again based on their
 * last server-verified click timestamp.
 */
export function getCooldownStatus(
  lastClickAtMs: number | null | undefined,
  nowMs: number,
  cooldownMs: number = COOLDOWN_MS,
): CooldownStatus {
  if (lastClickAtMs === null || lastClickAtMs === undefined || !Number.isFinite(lastClickAtMs)) {
    return {
      canClick: true,
      remainingMs: 0,
      progress: 1,
      nextClickAtMs: null,
    };
  }

  const nextClickAtMs = lastClickAtMs + cooldownMs;
  const elapsedMs = nowMs - lastClickAtMs;

  if (elapsedMs >= cooldownMs) {
    return {
      canClick: true,
      remainingMs: 0,
      progress: 1,
      nextClickAtMs,
    };
  }

  // Clamp if client clock slightly lags behind server timestamp.
  const remainingMs = Math.min(cooldownMs, Math.max(0, nextClickAtMs - nowMs));
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / cooldownMs));

  return {
    canClick: false,
    remainingMs,
    progress,
    nextClickAtMs,
  };
}

/**
 * Formats remaining cooldown milliseconds as zero-padded HH:MM:SS.
 * Rounds up to the next whole second so "00:00:00" only displays when ready.
 */
export function formatCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return '00:00:00';
  }

  const totalSeconds = Math.ceil(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formats the global banana dollar count cleanly with grouping separators.
 */
export function formatCurrency(count: number): string {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(safeCount);
}

/**
 * Validates that a Firestore document user ID matches the blueprint constraints.
 */
export function isValidUserId(uid: string): boolean {
  return typeof uid === 'string' && USER_ID_PATTERN.test(uid);
}

/**
 * Computes the next integer global count strictly incrementing by +1.
 */
export function computeNextCount(currentCount: number | null | undefined): number {
  if (typeof currentCount !== 'number' || !Number.isFinite(currentCount) || currentCount < 0) {
    return 1;
  }
  return Math.floor(currentCount) + 1;
}

/**
 * Advances a 1D second-order damped harmonic spring toward `target`.
 */
export function stepSpring(
  state: SpringState,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): SpringState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const force = (target - state.value) * stiffness;
  const accel = force - state.velocity * damping;
  const velocity = state.velocity + accel * clampedDt;
  const value = state.value + velocity * clampedDt;

  if (Math.abs(target - value) < 0.0005 && Math.abs(velocity) < 0.0005) {
    return { value: target, velocity: 0 };
  }
  return { value, velocity };
}
