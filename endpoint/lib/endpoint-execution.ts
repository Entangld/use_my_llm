import { available, type Provider } from './providers';

export type EndpointExecution = { executionProvider: Provider; executionModel: string; structuredOutputs: boolean; webSearch: boolean };
export function validateExecution(value: unknown): EndpointExecution | null {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
 const v = value as Record<string, unknown>;
 if ((v.executionProvider !== 'openai' && v.executionProvider !== 'ollama' && v.executionProvider !== 'anthropic' && v.executionProvider !== 'gemini') || typeof v.executionModel !== 'string' || !v.executionModel.trim() || v.executionModel.length > 200 || /[\r\n\0]/.test(v.executionModel) || typeof v.structuredOutputs !== 'boolean' || typeof v.webSearch !== 'boolean' || (v.webSearch && v.executionProvider === 'ollama') || !available(v.executionProvider)) return null;
 return { executionProvider: v.executionProvider, executionModel: v.executionModel.trim(), structuredOutputs: v.structuredOutputs, webSearch: v.webSearch };
}
