import { describe, expect, it } from 'vitest';
import { addNights, monthKey, nightKey, nightLabel, nightsBetween } from '../../src/domain/night';

// Date constructors here are local time on purpose: a night is a local-time idea.
describe('test timezone', () => {
  // Without this the clock-change cases below would pass vacuously on a UTC machine.
  it('is pinned to Europe/London', () => {
    expect(new Date(2026, 2, 29, 12).getTimezoneOffset()).toBe(-60);
    expect(new Date(2026, 2, 28, 12).getTimezoneOffset()).toBe(0);
  });
});

describe('nightKey', () => {
  it('counts the small hours as the previous night', () => {
    expect(nightKey(new Date(2026, 11, 24, 1, 30))).toBe('2026-12-23');
    expect(nightKey(new Date(2026, 11, 24, 3, 59))).toBe('2026-12-23');
  });

  it('starts a new night at 4am', () => {
    expect(nightKey(new Date(2026, 11, 24, 4, 0))).toBe('2026-12-24');
    expect(nightKey(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24');
  });

  it('rolls back over a year boundary', () => {
    expect(nightKey(new Date(2027, 0, 1, 0, 30))).toBe('2026-12-31');
  });

  it('keeps the 4am boundary on UK clock-change nights', () => {
    expect(nightKey(new Date(2026, 2, 29, 3, 59))).toBe('2026-03-28');
    expect(nightKey(new Date(2026, 2, 29, 4, 0))).toBe('2026-03-29');
    expect(nightKey(new Date(2026, 9, 25, 3, 59))).toBe('2026-10-24');
    expect(nightKey(new Date(2026, 9, 25, 4, 0))).toBe('2026-10-25');
  });
});

describe('addNights', () => {
  it('moves forwards and backwards across boundaries', () => {
    expect(addNights('2026-12-31', 1)).toBe('2027-01-01');
    expect(addNights('2027-01-01', -1)).toBe('2026-12-31');
    expect(addNights('2026-03-28', 2)).toBe('2026-03-30');
    expect(addNights('2026-10-24', 2)).toBe('2026-10-26');
  });
});

describe('nightsBetween', () => {
  it('returns b minus a, including across UK clock changes', () => {
    expect(nightsBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(nightsBetween('2026-10-24', '2026-10-26')).toBe(2);
    expect(nightsBetween('2026-12-24', '2026-12-23')).toBe(-1);
  });
});

describe('nightLabel', () => {
  it('names recent nights', () => {
    expect(nightLabel('2026-12-24', '2026-12-24')).toBe('Tonight');
    expect(nightLabel('2026-12-23', '2026-12-24')).toBe('Last night');
    expect(nightLabel('2026-12-21', '2026-12-24')).toBe('Monday');
    expect(nightLabel('2026-12-18', '2026-12-24')).toBe('Friday');
  });

  it('uses a date from a week ago, so weekday names are never ambiguous', () => {
    expect(nightLabel('2026-12-17', '2026-12-24')).toBe('17 Dec');
    expect(nightLabel('2026-12-01', '2026-12-24')).toBe('1 Dec');
  });
});

describe('monthKey', () => {
  it('takes the year and month', () => {
    expect(monthKey('2026-12-24')).toBe('2026-12');
  });
});
