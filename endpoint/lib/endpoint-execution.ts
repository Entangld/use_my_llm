import { available, type Provider } from './providers';

export type EndpointExecution = { executionProvider: Provider; executionModel: string; structuredOutputs: boolean; webSearch: boolean; imageProvider:'openai'|'gemini'|null; imageModel:string|null };
export function validateExecution(value: unknown): EndpointExecution | null {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
 const v = value as Record<string, unknown>;
 if ((v.executionProvider !== 'openai' && v.executionProvider !== 'ollama' && v.executionProvider !== 'anthropic' && v.executionProvider !== 'gemini') || typeof v.executionModel !== 'string' || !v.executionModel.trim() || v.executionModel.length > 200 || /[\r\n\0]/.test(v.executionModel) || typeof v.structuredOutputs !== 'boolean' || typeof v.webSearch !== 'boolean' || (v.webSearch && v.executionProvider === 'ollama') || !available(v.executionProvider)) return null;
 const imageProvider=v.imageProvider??null,imageModel=v.imageModel??null;
 if((imageProvider!==null||imageModel!==null)&&(!['openai','gemini'].includes(imageProvider as string)||typeof imageModel!=='string'||!imageModel.trim()||imageModel.length>200||/[\r\n\0]/.test(imageModel)||!available(imageProvider as Provider)))return null;
 return { executionProvider: v.executionProvider, executionModel: v.executionModel.trim(), structuredOutputs: v.structuredOutputs, webSearch: v.webSearch, imageProvider:imageProvider as 'openai'|'gemini'|null, imageModel:typeof imageModel==='string'?imageModel.trim():null };
}
