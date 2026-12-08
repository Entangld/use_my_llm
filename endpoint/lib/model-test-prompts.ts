export function defaultModelTestPrompt(webSearch: boolean): string {
 const prompt = 'Explain the planets in the solar system in about 100 words.';
 return webSearch ? `${prompt} Search the web and include a source URL.` : prompt;
}
