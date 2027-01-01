# Use My LLM Endpoint

A self-hosted Next.js admin console and Responses-style gateway. Create an API key for each application, screen requests against your terms, review logs, and revoke access. Choose a shared screening model and a separate execution model for each endpoint. OpenAI, Ollama, Anthropic, and Gemini are available when configured.

## Endpoint setup

Use Python 3, Node.js 22 or later, and a persistent PostgreSQL database:

```sh
npm install
python3 setup.py --local
npm run dev
```

The setup prompts for an admin email, password, and PostgreSQL URL, initializes the database, and creates the admin account. It writes `.env.local` with a generated authentication secret, `BETTER_AUTH_URL=http://localhost:3000` and `OLLAMA_BASE_URL=http://localhost:11434`. Edit that file to provide `OPENAI_API_KEY` if using OpenAI; adjust the Ollama URL or app URL if needed. Then open http://localhost:3000, sign in, and configure the guard model in Admin settings, then set usage terms and an execution model when creating each endpoint.

Public registration is disabled. The administrator's email must match `ADMIN_EMAIL`; the password is not written to the environment file. The script refuses to overwrite an existing environment file or admin account. Use a separate database for local development and production.

Set `ANTHROPIC_API_KEY` and/or `GEMINI_API_KEY` in the server environment to use Anthropic or Gemini. Choose the guard provider and model in Admin settings. Set and edit usage terms, execution provider, model, and capabilities separately for each endpoint. Saving changed terms creates a new version. The activity log records each request outcome and failure reason, the terms version, and model identifiers when calls are attempted. The request table hides the caller-supplied model field; the full request remains in the database. Older entries may not have this metadata. The guard sends each request and the terms to the selected provider; errors block the response. For `/responses`, the guard and execution provider are called in parallel. A violation or guard failure triggers an attempt to cancel execution, but the execution provider may already have received the request or charged for processing. Image requests are screened before execution. Model screening can make mistakes, and a clear violation pauses new endpoints by default; owners can choose to revoke the key instead. Existing endpoints retain their previous revoke-on-violation behavior. Paused endpoints return HTTP 503 until resumed in the console. Ensure the terms allow the documentation site's test prompts if you want to use them. Requests are stored in PostgreSQL in full, so protect the database and backups.

For text requests, the endpoint applies a 270-second budget from the start of the request and aborts the guard and execution provider calls when that budget expires. This reserves time within the configured 300-second Vercel function limit to record a failed status and return a timeout. File preparation and database operations can still be interrupted or stall outside the provider timeout; a process termination or database outage can prevent the final status from being saved. In those cases an activity entry may remain pending. Canceled provider requests may still incur charges.

## Model usage and cost estimates

The Activity tab shows estimated costs and reported token and search usage for each response or image request, including its guard call. It also shows internal model tests, model validation, pricing lookups and terms reviews. Totals for today, this week and this month use the browser’s local timezone, shown on the Activity tab; weeks start on Monday. Totals include the recorded costs of internal calls as well as endpoint requests.

Estimates use a snapshot of the model catalog prices when each call starts. Configure the relevant input, output, cached-input, cache-write, reasoning and search prices in the model catalog. Missing prices or usage are marked incomplete, and historical calls are not repriced when catalog prices change. Canceled requests and provider errors may still incur charges even if usage was not returned. Image modality pricing, cache storage, free allowances, taxes and tiered or provider-specific charges may not be reflected; consult provider invoices for actual charges. Existing installations must run `node scripts/migrate-model-usage.mjs` after the model pricing migrations, with `DATABASE_URL` configured, or use the update script. Earlier activity cannot be reconstructed automatically.

## Vercel deployment

Create a Vercel project with this repository as its root. On a trusted machine with Python 3, Node.js 22+, installed project dependencies, and network access to the production PostgreSQL database, run:

```sh
npm install
python3 setup.py
```

The script prompts for the admin email, password, PostgreSQL URL and production HTTPS origin. It generates a Better Auth secret, initializes the database and creates the admin account. It writes `.env.production` with restricted file permissions and does not save the admin password. It refuses to overwrite an existing production file; keep the generated secret stable across deployments. The database user needs schema-creation privileges. If admin creation fails after initialization, the file is retained and must not be overwritten; investigate the existing account before retrying.

Edit `.env.production` to set `OPENAI_API_KEY` and/or `OLLAMA_BASE_URL` for the providers you intend to use. In the Vercel project's **Settings → Environment Variables**, paste or import the file contents, select **Production**, and save. Then create a new production deployment, because environment changes do not apply to existing deployments. Set `BETTER_AUTH_URL` to the final public HTTPS origin. Treat the generated file as a secret and store or remove it securely after importing it. Do not deploy `ADMIN_PASSWORD`.

The setup script runs the database initialization and admin provisioning locally; these do not run automatically on Vercel deployments or application startup. The production app must use that same database and admin email.

### Upgrading an existing installation

To update a fork and its existing database together, run this from your local clone:

```sh
python3 endpoint/update.py
```

By default the script selects the latest published stable GitHub release. To choose a specific published release, including a pre-release, pass its tag:

```sh
python3 endpoint/update.py --version v1.0.0
```

The script compares the selected release with your fork's `origin/main` for migration, authentication schema, and Better Auth dependency changes. When it finds changes, it asks for the PostgreSQL URL of your existing endpoint database. Input is hidden. Alternatively, set `DATABASE_URL` in the environment or pass `--database-url`, noting that command-line arguments can be saved in shell history. Before running migrations, the script uses `pg_dump` to create a local PostgreSQL custom-format backup in `~/use-my-llm-backups`. Install the PostgreSQL client tools, including `pg_dump`, and make sure its major version is at least as new as the database server. If the backup fails, the update stops before applying migrations or pushing the fork. Backups contain sensitive information; keep them private. Use `--backup-dir` to select a different directory. Custom-format backups can be inspected or restored with `pg_restore`.

When no migration changes are detected, the script skips the backup and database migrations and does not need the database URL or `pg_dump`. This assumes the database already matches the fork's current `main` branch; the script cannot verify database state without connecting to it. If migrations may have been missed, use `python3 endpoint/update.py --force-migrations` to create a backup and run them. Check release notes for any manual migration or configuration steps.

The script fetches the selected release tag and your fork's `origin/main`, fast-forwards your local `main` to the release commit, and installs the updated endpoint dependencies. When migrations are needed, it runs the Better Auth and application migrations in order after the backup. It pushes `main` to your fork only after the required migrations succeed. A connected Vercel project can then deploy the updated commit. Selecting a version requires a published GitHub release, not just a Git tag. The optional `--upstream` argument changes the Git fetch source and should point to a mirror of the official repository; release metadata always comes from the official repository.

The checkout must be on `main` with no tracked changes, and the local and fork branches must be able to fast-forward to the selected release. The script does not downgrade, overwrite divergent commits, or force-push. If an update stops after changing the local checkout or applying some migrations, resolve the error and rerun it. Migrations run separately, so a failure can leave earlier migrations applied. Database changes are not rolled back if the final push or deployment fails. Check the Vercel deployment and any release instructions for environment variable changes. Git push access to the fork, GitHub release API access, and access to the database are required.

For a GitHub fork, the script checks for GitHub CLI (`gh`) before accessing the fork. If it is missing, the script downloads and checks the official release for your operating system and installs the executable under `~/.local/share/use-my-llm/bin` without changing your system PATH. macOS, Linux and Windows on x86-64 or ARM64 are supported. If you are not signed in, follow the browser login instructions and use an account with push access to your fork. The updater uses the GitHub CLI session for its HTTPS Git commands without changing your Git configuration. SSH remotes still require working SSH authentication. Installation or login failures stop the update before database changes. If your system is unsupported, install GitHub CLI using its [official instructions](https://cli.github.com/) and rerun the script.

The Update page in the admin console checks the latest stable release on GitHub each time you open it. It shows the installed package version and, when Vercel supplies `VERCEL_GIT_COMMIT_SHA`, compares that commit with the release. If the commit cannot be compared, a newer version number is reported as a version-only comparison. The notice links to release notes and the [update guide](https://usemyllm.dev/update); it does not update or migrate the deployment automatically. Deployments made between releases can have the same package version with additional commits.

For maintainers, update the version in `endpoint/package.json` and `endpoint/package-lock.json` as part of each release. Publish a GitHub release with the matching `v`-prefixed tag (for example, `v1.0.0`) on the intended commit. Until the first stable release is published, the console reports that no published release was found.

### Admin announcements

To show a message in the admin console, edit `announcement.json` in the root of the official repository's `main` branch. For example:

```json
{
  "minVersion": "1.0.0",
  "maxVersion": "1.2.0",
  "message": "Please review the upgrade instructions before updating."
}
```

Both bounds are inclusive. Set either bound to `null` to leave that end open, or set both to `null` to target all supported versions. Versions use `major.minor.patch` format, optionally prefixed with `v`; pre-release versions are not matched. Set `message` to an empty string to remove the announcement. Publish the file to the official repository's `main` branch. Signed-in admins see matching messages on console pages, with the endpoint fetching the file directly from the official repository. Responses are cached for five minutes, and GitHub's own caching can add delay. An unavailable or invalid file is ignored and does not prevent use of the console. The message is displayed as plain text.

When running locally, the endpoint reads `announcement.json` from the local repository instead, so changes appear when you reload the console. This applies in development mode and to non-Vercel deployments configured with a localhost `BETTER_AUTH_URL`. Vercel deployments always read the upstream file.

The ordered list of application and authentication migrations is in `scripts/migrate-all.mjs`. When adding a migration, add it there in dependency order. The runner stops if a migration file is missing from the list.

Existing databases need the settings, execution capability, provider choices, terms versioning and activity log outcome migration before deploying this version. Rerun it when upgrading even if an earlier version of this script has already been run. The migration preserves configured terms as the first revision and leaves older activity metadata unknown. From a trusted machine with the production `DATABASE_URL` set, run:

```sh
node scripts/migrate-versions.mjs
```

For a local environment file, use `node --env-file=.env.local scripts/migrate-versions.mjs`. After deployment, sign in and set terms on each endpoint. Existing `USAGE_TERMS` environment values are not imported automatically; copy them to the panel before using endpoints. Existing `GUARD_MODEL` and `OLLAMA_MODEL` values populate the form until you save the settings. Keep your production database and credentials separate from local development.

The application tables use `CREATE TABLE IF NOT EXISTS`: rerunning the initializer does not replace existing tables or data, but it is not a versioned migration system for later changes to those tables. Review and run appropriate migrations deliberately when upgrading; back up production data and test schema changes on a separate database first.

Existing installations must run `node --env-file=.env.local scripts/migrate-model-catalog.mjs` from the endpoint directory before deploying the model catalog (or set `DATABASE_URL` for the target database and omit `--env-file`). Existing guard and endpoint settings remain in place and continue to run; add and test a model in the catalog before selecting it when saving settings. Catalog prices are informational and do not change provider billing. The catalog records input, output and optional reasoning token prices per million tokens, and optional web-search rates per 1,000 calls or queries. Reasoning can be marked as included in output pricing; unknown capabilities and prices remain unknown. Model-generated lookup and refresh results require verification against the provider, including units, free allowances and additional token charges. The catalog also stores optional cached-input read rates and provider-specific cache-write rates per million tokens, including a five-minute cache-write rate for Gemini models when applicable. Leave unknown rates blank; cache storage fees and modality-specific rates may require separate accounting. Existing installations must run `node scripts/migrate-model-pricing.mjs` and `node scripts/migrate-model-cache-pricing.mjs` with `DATABASE_URL` set (or use the update script). Model-generated pricing suggestions must be checked against the provider's published pricing.

For image generation, run `node --env-file=.env.local scripts/migrate-image-generation.mjs` before deploying (run the model catalog migration first if needed). Add an OpenAI or Gemini image model on the Models page, then enable and select it in an endpoint's execution settings. Image model tests make real provider requests and may incur charges; image input and output token prices can be entered and edited in the catalog; actual charges depend on the provider’s pricing rules. The gateway advertises `image_generation` only when an image model is selected and supports the OpenAI SDK `images.generate` operation at `/v1/images/generations` with a prompt and one image. It returns base64 image data. Streaming, image editing, image inputs, and optional image parameters such as size and quality are not supported. Requests pass through the same guard, key revocation, and activity logging as text requests.

### Context PDFs

Existing installations need `node scripts/migrate-context.mjs` followed by `node scripts/migrate-context-access.mjs` with `DATABASE_URL` set before deploying the context library. The update script runs this migration when required. On the console's **Context** page, upload a PDF smaller than 50 MB. The browser sends binary data in 1 MiB chunks; the server stores the chunks in PostgreSQL and uploads the complete PDF to each configured OpenAI, Anthropic and Gemini account. The database retains the PDF and each provider's file ID. Endpoint owners can allow all PDFs (including future uploads), selected PDFs, or no files when creating an endpoint. Connected apps can list permitted PDFs with `GET /files` and reference their IDs as `input_file` parts in `/responses`. File authorization runs in parallel with execution: an unauthorized file can be sent to the execution provider before the check completes, although the response is withheld and cancellation is attempted. The guard screens the request text and file IDs, not the PDF contents. Use a PDF-capable execution model.

The page reports each provider copy and allows retrying uploads for providers configured later or after an upload fails. Gemini file references expire; use **Upload to configured providers** to refresh an expired copy. Deleting a PDF requests deletion of its provider copies using the currently configured credentials, then removes its stored database chunks. A provider's not-found response is treated as already removed; if you changed provider accounts, check the original account for any remaining copy. If a provider cannot delete its copy, the local PDF is retained so deletion can be retried. Failed or interrupted uploads can be removed separately. These files and database backups can contain sensitive information. Provider file storage and retention policies apply, and database storage usage grows with each uploaded PDF.

Vercel Deployment Protection applies to the deployment, including its API. It cannot protect the admin path while allowing ordinary public API traffic through the same protected URL. Use Better Auth for the admin on a publicly reachable production deployment, or design a separate protected admin deployment and public API deployment backed by the same database. Deployment Protection bypass secrets are credentials and should not be shared with third-party clients. Protection availability and scope vary by Vercel plan.

The browser hostname in an endpoint is used for CORS, not to authenticate server-to-server clients. Anyone holding the key can use it. A localhost endpoint accepts browser origins on any localhost port. Keys are displayed once and stored as hashes. Separate public endpoints from admin access with suitable firewall, rate limits and production monitoring before use.

## API scope

The Next.js endpoint supports OpenAI, Ollama, Anthropic, and Gemini for screening and execution. Anthropic requires a model supporting structured outputs for screening; JSON object mode is not supported for Anthropic execution (use a JSON schema). Execution accepts text input, optional instructions and JSON/JSON-schema output, with an OpenAI Responses-style result. Provider availability shows whether credentials or a URL are configured; it does not verify connectivity or model support. It supports the Responses-style web search tool when enabled, mapping it to the chosen provider; it supports Responses-style streaming and rejects conversations, other tools and image inputs. Streaming output is withheld until the guard and file-access checks pass; client disconnects or provider errors can leave usage incomplete. Authorized PDF file inputs are supported on OpenAI, Anthropic and Gemini. Capabilities are advertised accordingly. For each endpoint, advertise structured outputs only if its selected execution model supports them. Web search is available for supported OpenAI, Anthropic and Gemini execution models; Anthropic and Gemini support auto or none tool choice through this gateway. Structured web search uses each provider’s native API; citation behavior varies by provider and model; function calling and image inputs cannot be advertised because the gateway does not implement them. Provider-specific features and complete OpenAI Responses compatibility are not implemented. Other serving and guard providers and outbound revocation notifications from the Python implementation have not yet been ported. Revocation is visible in the console and logs.

## Migrating endpoint terms

Before deploying this version, back up the database and run `node --env-file=.env.local scripts/migrate-endpoint-terms.mjs` from the endpoint directory (or set `DATABASE_URL` for the target database and omit `--env-file`). This copies the existing shared terms to endpoints that do not already have their own terms. The migration does not overwrite endpoint-specific terms and can be rerun. Endpoints without valid terms block requests until configured.

## Migrating endpoint execution settings

Before deploying, back up the database and run `node --env-file=.env.local scripts/migrate-endpoint-execution.mjs` from the endpoint directory, or set `DATABASE_URL` for the target database and omit `--env-file`. Run the endpoint terms migration first if upgrading from a version before per-endpoint terms. Existing endpoints inherit the prior shared execution model and capabilities; configured endpoint values are not overwritten. Endpoints without execution settings reject requests until configured.

## Creating an endpoint

Sign in to the console, enter the third-party application's hostname, usage terms, execution provider, model and capabilities, and create an endpoint. Edit each endpoint's terms from the Endpoints list. Use `localhost` for local browser applications. Save the generated API key; it is shown only once. The console displays the base URL ending in `/v1`. Append `/responses` for the capability check or a request:

```sh
curl "$BASE_URL/responses" -H "Authorization: Bearer $API_KEY"

curl "$BASE_URL/responses" \
  -H "Authorization: Bearer $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"any","input":"Summarize my authorized financial data."}'
```

The public capability and response model field is `private`. The configured Ollama model is used regardless of the request's model field. The capability GET is a Use My LLM extension, not an OpenAI API route. Revoke keys from the console when no longer needed.

## License

Copyright © 2026 Entangld Technologies Private Limited.

Licensed under the [Apache License 2.0](../LICENSE).

## Request timeouts

Text and image generation routes set Vercel `maxDuration` to 300 seconds. Execution-provider requests also have a 300-second timeout; guard screening retains its 30-second timeout. The deployed route limit includes screening, database work, and execution, so the full provider timeout may not be available after screening. Redeploy the endpoint to apply these settings. Hosting-plan duration limits still apply.

Endpoint capabilities (structured outputs, web search, and image generation) are fixed at creation. To change capabilities, create a new endpoint. Existing endpoints allow compatible text and image model changes; endpoints with missing legacy capability settings need to be recreated.

### Gateway errors for applications

Gateway failures use an OpenAI-style JSON `error` object. Execution failures include `message`, `type`, `code`, and `request_id` (the gateway activity log ID). A schema that exceeds a provider's complexity limit returns `code: schema_too_complex` and guidance to reduce enums, optional fields, or alternatives. Other execution errors report a safe category and, when available, an upstream HTTP status or request ID. The gateway intentionally does not return raw provider messages, credentials, or private model identifiers. Image and request-validation failures return their existing error messages. Clients should inspect the response body on non-2xx responses.

### File-specific execution models

After updating an existing database, run `node scripts/migrate-context-file-model.mjs` from the `endpoint` directory (or run the complete `node scripts/migrate-all.mjs`). New installations include this table in `scripts/init-db.mjs`.

In Context files, choose an available text model for a file, or leave it set to the endpoint execution model. The threshold defaults to 20% for newly selected file models. When the percentage of pages used from a file meets or exceeds its threshold, that file model handles the entire request, including other files with no override. Without an enabled map (or if page selection falls back to the whole file), usage is 100%. Page selection itself uses the endpoint execution model. When multiple files trigger overrides, the first applicable file in request order chooses the model for the whole request. The model must support the request's required capabilities. Prices and file-input estimates are informational; actual charges may also include output, guard, search, or file-map calls.

Talk to PDF stores completed questions, answers, model settings, selected-page details and estimated costs in PostgreSQL per file. Signed-in administrators can restore or clear the conversation; deleting the file also deletes its conversation. Interrupted answers are not saved. Clearing a conversation does not delete request activity or provider usage records.
