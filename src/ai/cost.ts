// Estimates what the API calls have cost.

export interface Usage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number } | null;
}

export const PRICES_USD = { inputPerM: 2, outputPerM: 10, cacheReadPerM: 0.1, webSearch: 0.01 };
export const USD_TO_GBP = 0.79;

export function costGBP(u: Usage): number {
  const tokens =
    u.input_tokens * PRICES_USD.inputPerM +
    u.output_tokens * PRICES_USD.outputPerM +
    (u.cache_read_input_tokens ?? 0) * PRICES_USD.cacheReadPerM;
  const searches = (u.server_tool_use?.web_search_requests ?? 0) * PRICES_USD.webSearch;
  return (tokens / 1_000_000 + searches) * USD_TO_GBP;
}
