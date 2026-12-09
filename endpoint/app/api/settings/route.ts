import { isAdmin } from '../../../lib/auth';
import { pool } from '../../../lib/db';
import { getSettings } from '../../../lib/settings';
import { additionalProviderCredentials, providerAvailability, type Provider } from '../../../lib/providers';
import { modelExists } from '../../../lib/models';

export async function GET(req: Request) {
  if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  return Response.json({ ...await getSettings(), availability: providerAvailability(), additionalCredentials: additionalProviderCredentials() });
}

export async function PUT(req: Request) {
  if (!await isAdmin(req.headers)) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: 'Expected a JSON object' }, { status: 400 }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return Response.json({ error: 'Expected a JSON object' }, { status: 400 });
  const { terms, guardModel, executionModel, guardProvider, executionProvider, structuredOutputs, webSearch } = body as Record<string, unknown>;
  if (typeof webSearch !== 'boolean' || typeof structuredOutputs !== 'boolean' || !['openai', 'ollama', 'anthropic', 'gemini'].includes(guardProvider as string) || !['openai', 'ollama', 'anthropic', 'gemini'].includes(executionProvider as string) || typeof terms !== 'string' || terms.length > 20000 ||
      typeof guardModel !== 'string' || !guardModel.trim() || guardModel.length > 200 ||
      typeof executionModel !== 'string' || !executionModel.trim() || executionModel.length > 200 ||
      /[\r\n]/.test(guardModel) || /[\r\n]/.test(executionModel)) {
    return Response.json({ error: 'Enter terms and valid guard and execution model identifiers.' }, { status: 400 });
  }
  if (webSearch && executionProvider !== 'openai') return Response.json({ error: 'Web search requires an OpenAI execution model.' }, { status: 400 });
  const availability = providerAvailability();
  if (!availability[guardProvider as Provider]) return Response.json({ error: 'Configure the selected provider in the server environment before saving.' }, { status: 400 });
  if (!await modelExists(guardProvider as Provider, guardModel.trim())) return Response.json({ error: 'Add and test this guard model before selecting it.' }, { status: 400 });
  const settings = { terms, guardModel: guardModel.trim(), executionModel: executionModel.trim(), guardProvider: guardProvider as Provider, executionProvider: executionProvider as Provider, structuredOutputs, webSearch };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // The table lock also serializes first-time writes when no settings row exists.
    await client.query('LOCK TABLE uml_settings IN EXCLUSIVE MODE');
    const current = await client.query('SELECT terms, terms_version FROM uml_settings WHERE id = 1');
    let version: number | null = current.rows[0]?.terms_version ?? null;
    if (settings.terms.trim() && (!version || current.rows[0].terms !== settings.terms)) {
      const created = await client.query('INSERT INTO uml_terms_versions(terms) VALUES ($1) RETURNING version', [settings.terms]);
      version = created.rows[0].version;
    }
    await client.query(`INSERT INTO uml_settings(id, terms, guard_model, execution_model, terms_version, guard_provider, execution_provider, structured_outputs, web_search) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (id) DO UPDATE SET terms = EXCLUDED.terms, guard_model = EXCLUDED.guard_model, execution_model = EXCLUDED.execution_model, terms_version = EXCLUDED.terms_version, guard_provider = EXCLUDED.guard_provider, execution_provider = EXCLUDED.execution_provider, structured_outputs = EXCLUDED.structured_outputs, web_search = EXCLUDED.web_search`,
      [settings.terms, settings.guardModel, settings.executionModel, version, settings.guardProvider, settings.executionProvider, settings.structuredOutputs, settings.webSearch]);
    await client.query('COMMIT');
    return Response.json({ ...settings, termsVersion: version, availability, additionalCredentials: additionalProviderCredentials() });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
