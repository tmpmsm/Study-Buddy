import { describe, expect, it } from 'vitest';
import {
  PIT_STOP_MS,
  SESSION_GAP_MS,
  markPitStopShown,
  sessionMinutes,
  shouldPitStop,
  touchSession,
} from '../../src/domain/session';

const MIN = 60_000;

/** A session touched often enough to stay continuous up to `until`. */
function readingUntil(until: number) {
  let s = touchSession(null, 0);
  for (let now = 5 * MIN; now < until; now += 5 * MIN) s = touchSession(s, now);
  return touchSession(s, until);
}

describe('pit stop session', () => {
  it('uses a 10 minute gap and a 30 minute pit stop', () => {
    expect(SESSION_GAP_MS).toBe(600_000);
    expect(PIT_STOP_MS).toBe(1_800_000);
  });

  it('is due after 30 minutes of continuous use, once', () => {
    let s = readingUntil(29 * MIN);
    expect(shouldPitStop(s, 29 * MIN)).toBe(false);
    s = touchSession(s, 30 * MIN);
    expect(shouldPitStop(s, 30 * MIN)).toBe(true);
    expect(shouldPitStop(markPitStopShown(s), 40 * MIN)).toBe(false);
  });

  it('is not due once the session has gone quiet', () => {
    const s = readingUntil(30 * MIN);
    expect(shouldPitStop(s, 40 * MIN - 1)).toBe(true);
    expect(shouldPitStop(s, 40 * MIN)).toBe(false);
  });

  it('resets the timer after a gap of 10 minutes or more', () => {
    const s = markPitStopShown(readingUntil(30 * MIN));
    expect(touchSession(s, 40 * MIN - 1)).toEqual({ startedAt: 0, lastActiveAt: 40 * MIN - 1, pitStopShown: true });
    const later = 40 * MIN;
    expect(touchSession(s, later)).toEqual({ startedAt: later, lastActiveAt: later, pitStopShown: false });
  });

  it('counts whole minutes', () => {
    expect(sessionMinutes(touchSession(null, 0), 31 * MIN + 59_999)).toBe(31);
  });
});
