import { describe, expect, it } from 'vitest';
import { atSpendCap, costGBP, NIGHTLY_SPEND_CAP_GBP, PRICES_USD, USD_TO_GBP } from '../../src/ai/cost';

describe('costGBP', () => {
  it('uses the agreed prices', () => {
    expect(PRICES_USD).toEqual({ inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1, webSearch: 0.01 });
    expect(USD_TO_GBP).toBe(0.79);
  });

  it('prices input, output, cache reads and web searches', () => {
    expect(costGBP({ input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(1.58);
    expect(costGBP({ input_tokens: 0, output_tokens: 1_000_000 })).toBeCloseTo(7.9);
    expect(costGBP({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.079);
    expect(costGBP({ input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 3 } })).toBeCloseTo(0.0237);
  });

  it('treats null and missing extras as zero', () => {
    expect(costGBP({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: null, server_tool_use: null })).toBe(0);
    expect(costGBP({ input_tokens: 0, output_tokens: 0, server_tool_use: {} })).toBe(0);
  });
});

describe('atSpendCap', () => {
  it("is reached at 50p tonight, and another night's spend doesn't count", () => {
    expect(NIGHTLY_SPEND_CAP_GBP).toBe(0.5);
    expect(atSpendCap({ night: '2026-12-25', gbp: 0.5 }, '2026-12-25')).toBe(true);
    expect(atSpendCap({ night: '2026-12-25', gbp: 0.49 }, '2026-12-25')).toBe(false);
    expect(atSpendCap({ night: '2026-12-24', gbp: 3 }, '2026-12-25')).toBe(false);
    expect(atSpendCap(null, '2026-12-25')).toBe(false);
  });
});
