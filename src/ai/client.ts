// The browser talks to the Claude API directly, with the user's own key.

import Anthropic from '@anthropic-ai/sdk';

export function createClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
}
