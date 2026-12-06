# Use My LLM Documentation

The public Next.js documentation and endpoint-testing site for Use My LLM. The tester checks an endpoint’s advertised capabilities and displays a table of test outcomes. It also tests user-supplied prompts expected to pass and violate the endpoint terms.

## Run locally

Requires Node.js 22 or later and npm:

```sh
npm install
npm run dev
```

Open http://localhost:3000/test for the tester. Run `npm run build` for a production build and `npm start` to serve it.

## Deploy to Vercel

Create a Vercel project with this directory as its project root and deploy it as a Next.js app. The site does not require its own application environment variables. The tester instructions currently name `www.usemyllm.dev`; update that copy if deploying under a different hostname.

## Test an endpoint

In the endpoint's admin console, create a key for the hostname running the tester. For the production site, use `www.usemyllm.dev`; for local development use `localhost` without a port. Enter the endpoint's base URL ending in `/v1` and its key.

The tester is at `/test`. The browser sends the key and test requests directly to the endpoint using the OpenAI JavaScript SDK for Responses API calls. The capability check is a separate Use My LLM extension and uses `fetch`. The SDK runs in the browser with retries disabled; only enter a dedicated, revocable Use My LLM endpoint key, never an OpenAI provider API key. Passing these tests verifies the exercised requests, not full Responses API compatibility. Expand a result to see response JSON and web citations. Use a dedicated key and revoke it after testing. The endpoint must permit the tester's origin and be reachable from the browser. A public HTTPS website may be unable to reach a private or localhost server because of browser network restrictions or certificate trust.

Enter a prompt that should pass the terms and one that should violate them. The violation test runs last and can permanently revoke the key. Capability tests may send the allowed prompt with additional instructions or sample image/PDF files, so ensure the terms permit those tests. Image and file tests verify request completion, not the accuracy of content interpretation. Unsupported advertised capabilities are shown as failures; unadvertised capabilities are skipped. The current Next.js endpoint can advertise structured outputs; it can also advertise OpenAI web search; it does not advertise function calling, image or file inputs.

## License

Copyright © 2026 Entangld Technologies Private Limited.

Licensed under the [Apache License 2.0](../LICENSE).
