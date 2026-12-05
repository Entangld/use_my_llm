# Use My LLM Endpoint

A self-hosted Next.js admin console and Responses-style gateway. Create an API key for each application, screen requests against your terms, review logs, and revoke access. The serving model runs on an Ollama server you configure.

## Endpoint setup

Use Python 3, Node.js 22 or later, and a persistent PostgreSQL database:

```sh
npm install
python3 setup.py --local
npm run dev
```

The setup prompts for an admin email, password, and PostgreSQL URL, initializes the database, and creates the admin account. It writes `.env.local` with a generated authentication secret, `BETTER_AUTH_URL=http://localhost:3000` and `OLLAMA_BASE_URL=http://localhost:11434`. Edit that file to provide `OPENAI_API_KEY` and your `USAGE_TERMS`; adjust the Ollama URL or app URL if needed. Then open http://localhost:3000.

Public registration is disabled. The administrator's email must match `ADMIN_EMAIL`; the password is not written to the environment file. The script refuses to overwrite an existing environment file or admin account. Use a separate database for local development and production.

Use `USAGE_TERMS` to specify the screening policy. The guard sends each request and the terms to OpenAI; errors block the request. Model screening can make mistakes, and a clear violation revokes the key. Ensure the terms allow the documentation site's test prompts if you want to use them. Requests are stored in PostgreSQL in full, so protect the database and backups.

## Connecting Ollama

Set `OLLAMA_BASE_URL` and `OLLAMA_MODEL` in the endpoint deployment. For local development, an example is `http://localhost:11434`. On Vercel, localhost refers to the Vercel runtime, not your computer. Your personal Ollama server must be reachable from Vercel through a suitably secured network endpoint. A private LAN address or an IP behind a home router is not automatically reachable. Use HTTPS and authenticated network access at a reverse proxy or a private networking solution; exposing an unauthenticated Ollama port publicly lets others use your model. An IP URL without TLS sends prompts in cleartext. This implementation does not yet supply credentials for an upstream Ollama proxy.

## Vercel deployment

Create a Vercel project with this repository as its root. On a trusted machine with Python 3, Node.js 22+, installed project dependencies, and network access to the production PostgreSQL database, run:

```sh
npm install
python3 setup.py
```

The script prompts for the admin email, password, PostgreSQL URL and production HTTPS origin. It generates a Better Auth secret, initializes the database and creates the admin account. It writes `.env.production` with restricted file permissions and does not save the admin password. It refuses to overwrite an existing production file; keep the generated secret stable across deployments. The database user needs schema-creation privileges. If admin creation fails after initialization, the file is retained and must not be overwritten; investigate the existing account before retrying.

Edit `.env.production` to set `OPENAI_API_KEY`, `OLLAMA_BASE_URL` and your `USAGE_TERMS`. In the Vercel project's **Settings → Environment Variables**, paste or import the file contents, select **Production**, and save. Then create a new production deployment, because environment changes do not apply to existing deployments. Set `BETTER_AUTH_URL` to the final public HTTPS origin. Treat the generated file as a secret and store or remove it securely after importing it. Do not deploy `ADMIN_PASSWORD`.

The setup script runs the database initialization and admin provisioning locally; these do not run automatically on Vercel deployments or application startup. The production app must use that same database and admin email.

The application tables use `CREATE TABLE IF NOT EXISTS`: rerunning the initializer does not replace existing tables or data, but it is not a versioned migration system for later changes to those tables. Review and run appropriate migrations deliberately when upgrading; back up production data and test schema changes on a separate database first.

Vercel Deployment Protection applies to the deployment, including its API. It cannot protect the admin path while allowing ordinary public API traffic through the same protected URL. Use Better Auth for the admin on a publicly reachable production deployment, or design a separate protected admin deployment and public API deployment backed by the same database. Deployment Protection bypass secrets are credentials and should not be shared with third-party clients. Protection availability and scope vary by Vercel plan.

The browser hostname in an endpoint is used for CORS, not to authenticate server-to-server clients. Anyone holding the key can use it. A localhost endpoint accepts browser origins on any localhost port. Keys are displayed once and stored as hashes. Separate public endpoints from admin access with suitable firewall, rate limits and production monitoring before use.

## API scope

This first Next.js endpoint implementation supports Ollama text input, optional instructions and Ollama JSON/JSON-schema output, with an OpenAI Responses-style result. It explicitly rejects streaming, conversations, tools, images and files. Capabilities are advertised accordingly. Provider-specific features and complete OpenAI Responses compatibility are not implemented. The guard is currently OpenAI only; other serving and guard providers and outbound revocation notifications from the Python implementation have not yet been ported. Revocation is visible in the console and logs.


## Creating an endpoint

Sign in to the console, enter the third-party application's hostname, and create an endpoint. Use `localhost` for local browser applications. Save the generated API key; it is shown only once. The console displays the base URL ending in `/v1`. Append `/responses` for the capability check or a request:

```sh
curl "$BASE_URL/responses" -H "Authorization: Bearer $API_KEY"

curl "$BASE_URL/responses" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"any","input":"Summarize my authorized financial data."}'
```

The configured Ollama model is used regardless of the request's model field. The capability GET is a Use My LLM extension, not an OpenAI API route. Revoke keys from the console when no longer needed.
