export type Provider = 'openai' | 'ollama' | 'anthropic' | 'gemini';
export function providerAvailability(): Record<Provider, boolean> {
  return { openai: !!process.env.OPENAI_API_KEY?.trim(), ollama: !!process.env.OLLAMA_BASE_URL?.trim(), anthropic: !!process.env.ANTHROPIC_API_KEY?.trim(), gemini: !!process.env.GEMINI_API_KEY?.trim() };
}
export function additionalProviderCredentials() {
  return { anthropic: !!process.env.ANTHROPIC_API_KEY?.trim(), gemini: !!process.env.GEMINI_API_KEY?.trim() };
}
export function ollamaChatUrl(): string {
  const base = process.env.OLLAMA_BASE_URL;
  if (!base) throw new Error('Ollama server is not configured');
  const url = new URL(base);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid Ollama server URL');
  return url.toString().replace(/\/$/, '') + '/api/chat';
}
export function available(provider: Provider): boolean { return providerAvailability()[provider]; }
