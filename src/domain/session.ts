export const SESSION_GAP_MS = 600_000;
export const PIT_STOP_MS = 1_800_000;

export type SessionState = { startedAt: number; lastActiveAt: number; pitStopShown: boolean };

function isLive(s: SessionState, now: number): boolean {
  return now - s.lastActiveAt <= SESSION_GAP_MS;
}

/** Records activity, starting a new session after a long enough gap. */
export function touchSession(s: SessionState | null, now: number): SessionState {
  if (s && isLive(s, now)) return { ...s, lastActiveAt: now };
  return { startedAt: now, lastActiveAt: now, pitStopShown: false };
}

export function shouldPitStop(s: SessionState, now: number): boolean {
  return !s.pitStopShown && isLive(s, now) && now - s.startedAt >= PIT_STOP_MS;
}

export function markPitStopShown(s: SessionState): SessionState {
  return { ...s, pitStopShown: true };
}

export function sessionMinutes(s: SessionState, now: number): number {
  return Math.floor((now - s.startedAt) / 60_000);
}
