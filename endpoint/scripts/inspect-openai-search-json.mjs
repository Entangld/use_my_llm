// Run with Node 22+: node --env-file=.env.local scripts/inspect-openai-search-json.mjs
const apiKey = process.env.OPENAI_API_KEY?.trim();
if (!apiKey) {
  console.error('Set OPENAI_API_KEY in your environment or .env.local.');
  process.exit(1);
}

const model = process.env.TEST_OPENAI_MODEL?.trim() || 'gpt-6.1-terra';
const request = {
  model,
  input: 'Use web search to find the latest available NASA Artemis mission update. Summarize one verifiable fact and provide the source name and the exact URL of the page supporting it.',
  tools: [{ type: 'web_search' }],
  tool_choice: 'required',
  text: {
    format: {
      type: 'json_schema',
      name: 'mission_update',
      strict: true,
      schema: {
        type: 'object',
        properties: { fact: { type: 'string' }, source_name: { type: 'string' }, source_url: { type: 'string' } },
        required: ['fact', 'source_name', 'source_url'],
        additionalProperties: false,
      },
    },
  },
  store: false,
};

try {
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(120000),
    redirect: 'error',
  });
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); }
  catch { console.error(`OpenAI returned HTTP ${response.status} with a non-JSON response.`); process.exitCode = 1; }
  if (data) {
    // API error bodies can echo input. Redact the credential before anything is printed.
    const output = JSON.stringify({ http_status: response.status, response: data }, null, 2).split(apiKey).join('[REDACTED]');
    console.log(output);
    if (!response.ok) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error && error.name === 'TimeoutError' ? 'Request timed out.' : 'Could not reach the OpenAI API. Check your connection.');
  process.exitCode = 1;
}
