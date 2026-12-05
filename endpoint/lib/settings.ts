import { pool } from './db';
import type { Provider } from './providers';

export type Settings = { terms: string; guardModel: string; executionModel: string; termsVersion: number | null; guardProvider: Provider; executionProvider: Provider; structuredOutputs: boolean; webSearch: boolean };
export async function getSettings(): Promise<Settings> {
  const { rows } = await pool.query('SELECT terms, guard_model, execution_model, terms_version, guard_provider, execution_provider, structured_outputs, web_search FROM uml_settings WHERE id = 1');
  return rows[0] ? { terms: rows[0].terms, guardModel: rows[0].guard_model, executionModel: rows[0].execution_model, termsVersion: rows[0].terms_version, guardProvider: rows[0].guard_provider, executionProvider: rows[0].execution_provider, structuredOutputs: rows[0].structured_outputs, webSearch: rows[0].web_search } : {
    terms: '',
    structuredOutputs: false,
    webSearch: false,
    guardProvider: 'openai',
    executionProvider: 'ollama',
    termsVersion: null,
    guardModel: process.env.GUARD_MODEL || 'gpt-6.1-sol',
    executionModel: process.env.OLLAMA_MODEL || 'qwen3:0.6b',
  };
}
