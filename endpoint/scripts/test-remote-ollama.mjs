import { parseArgs } from 'node:util';

const usage = `Test an Ollama server from this computer (Node.js 22+):
  node scripts/test-remote-ollama.mjs --host 192.168.1.20 --port 11434 --model llama3.2 --prompt "Hello"

Options:
  --host    IP address or hostname (default: 127.0.0.1)
  --port    Server port (default: 11434)
  --model   Installed Ollama model identifier (required)
  --prompt  Message to send (required)
  --https   Use HTTPS (default: HTTP)
  --help    Show this help

An IPv6 address can be supplied with or without brackets.`;

let values;
try {
  ({ values } = parseArgs({ options: { host: {type:'string'}, port: {type:'string'}, model: {type:'string'}, prompt: {type:'string'}, https: {type:'boolean'}, help: {type:'boolean'} }, strict:true }));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid arguments');
  console.error(usage);
  process.exit(1);
}
if (values.help) { console.log(usage); process.exit(0); }
const host = values.host || '127.0.0.1';
const port = values.port || '11434';
if (!values.model?.trim() || !values.prompt?.trim() || !/^\d+$/.test(port) || Number(port)<1 || Number(port)>65535 || /[\s/@?#]/.test(host)) {
  console.error('Provide a valid host, port, model, and prompt.');
  console.error(usage);
  process.exit(1);
}
const bracketedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
let url;
try {
  url = new URL(`${values.https ? 'https' : 'http'}://${bracketedHost}:${port}/api/chat`);
  if (!url.hostname || url.username || url.password) throw new Error();
} catch {
  console.error('Invalid host or port. Supply an IP address or hostname, without http:// or a path.');
  process.exit(1);
}

try {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: values.model, stream: false, messages: [{ role:'user', content:values.prompt }] }),
    signal: AbortSignal.timeout(120000),
    redirect: 'error',
  });
  let data;
  try { data = await response.json(); } catch { throw new Error(`Server returned HTTP ${response.status} without a valid JSON response.`); }
  if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}: ${typeof data.error === 'string' ? data.error : 'Request failed'}`);
  if (data.done !== true || typeof data.message?.content !== 'string') throw new Error('Ollama returned an incomplete response.');
  console.log(JSON.stringify({ server: url.origin, model: data.model, response: data.message.content, prompt_tokens: data.prompt_eval_count ?? null, output_tokens: data.eval_count ?? null }, null, 2));
} catch (error) {
  const message = error instanceof Error && error.name === 'TimeoutError' ? 'Timed out. Check that the host is reachable and allow time for the model to load.' : error instanceof TypeError ? 'Could not connect. Check the IP, port, network, and whether Ollama is listening on that interface.' : error instanceof Error ? error.message : 'Request failed.';
  console.error(message);
  process.exitCode = 1;
}
