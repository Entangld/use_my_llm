// Run with Node 22+: node --env-file=.env.local scripts/inspect-anthropic-search-json.mjs
const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
if (!apiKey) {
  console.error('Set ANTHROPIC_API_KEY in your environment or .env.local.');
  process.exit(1);
}

const request = {
  model: 'claude-opus-5-5',
  max_tokens: 4096,
  messages: [{ role: 'user', content: 'Use web search to find the latest available NASA Artemis mission update. Summarize one verifiable fact and provide the source name and the exact URL of the page supporting it.' }],
  tools: [{ type: 'web_search_20250305', name: 'web_search' }],
  output_config: {
    format: {
      type: 'json_schema',
      schema: {
        type: 'object',
        properties: { fact: { type: 'string' }, source_name: { type: 'string' }, source_url: { type: 'string' } },
        required: ['fact', 'source_name', 'source_url'],
        additionalProperties: false,
      },
    },
  },
};

try {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(120000),
    redirect: 'error',
  });
  const body = await response.text();
  let data;
  try { data = JSON.parse(body); }
  catch { console.error(`Anthropic returned HTTP ${response.status} with a non-JSON response.`); process.exitCode = 1; }
  if (data) {
    console.log(JSON.stringify({ http_status: response.status, response: data }, null, 2).split(apiKey).join('[REDACTED]'));
    if (!response.ok) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error && error.name === 'TimeoutError' ? 'Request timed out.' : 'Could not reach the Anthropic API. Check your connection.');
  process.exitCode = 1;
}
