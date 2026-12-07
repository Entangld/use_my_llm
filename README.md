# Use My LLM

<img src="docs/public/logo-shared.png" alt="Use My LLM logo" width="260">

We live in a world where AI integration has become central to software. But AI is expensive and it is pushing developers to also charge more for their applications. Gone are the days of the free Internet where so many websites were just free to use. UseMyLLM is an attempt to provide a solution to this problem. The idea is to allow users to securely connect their own models to any AI application. The application provides the harness and the interface, the users bring their own models. This way the developer can pass on much of the cost to the user and provide his applications for free. And the user is not bound to using expensive cloud hosted models. Instead he can choose to run his own local model and yet derive the benefits the application offers.

[Visit usemyllm.dev](https://usemyllm.dev)

## Inspiration

Building a useful AI application is increasingly accessible. Keeping it free is much harder. Every prompt, document, and repeated interaction can add to a developer's LLM costs. As an application grows, those costs can become substantial—even when the developer would otherwise be happy to provide the software for free.

Use My LLM separates the application from the model it uses. Instead of requiring developers to fund a shared AI service, it lets users bring their own model endpoint. A user can choose a hosted provider or run a local model on a personal server. The developer provides the application; the user controls the AI resources behind it. Model-provider charges, hosting, and local compute costs still exist, but the application developer no longer has to absorb all of them.

Cost is only part of the motivation. An application that processes financial records, private documents, or other sensitive information should not have to decide on the user's behalf which model provider receives that information. BYOM gives users a choice about where their requests are processed.

## How it works

Use My LLM provides a gateway between third-party applications and the user's chosen models:

```mermaid
flowchart TD
    User[User] -->|Provides endpoint and API key| App[Third-party application]
    App -->|Makes a call| Endpoint[Use My LLM endpoint]
    Endpoint --> Check{Call violates the terms?}
    Terms[Usage terms] -.-> Check
    Check -->|Yes| Revoke[Revoke API key]
    Check -->|No| Model[Execution model]
    Model -->|Returns a response| App
```

1. **Share access.** The user provides the application with a dedicated endpoint and API key.
2. **Make a request.** The application sends a call to that endpoint using the key.
3. **Check the terms.** The endpoint screens the request against the user's usage terms.
4. **Revoke on violation.** If the request clearly violates the terms, the endpoint blocks it and revokes the API key.
5. **Return a response.** If the request does not violate the terms, the endpoint sends it to the execution model and returns its response to the application.

All incoming requests are logged for the user to review and access can be revoked anytime through the admin interface. 

## Project structure

This repository contains two independently deployable Next.js applications:

```text
.
├── endpoint/                 # Model gateway and private admin console
│   ├── app/                  # Admin UI, authentication and API routes
│   ├── lib/                  # Database, settings and provider helpers
│   ├── scripts/              # Database initialization and migrations
│   ├── setup.py              # Production setup; --local for development
│   └── README.md             # Endpoint setup and deployment guide
├── docs/                     # Public website and endpoint tester
│   ├── app/                  # Documentation pages and /test
│   └── README.md             # Website development and deployment guide
├── LICENSE
└── README.md
```

The endpoint uses TypeScript, Tailwind CSS, DaisyUI, React Icons, Better Auth, and PostgreSQL. Its admin account is provisioned during setup; public registration is disabled. The documentation website uses TypeScript, Tailwind CSS, DaisyUI, React Icons, and the OpenAI JavaScript SDK.

Start with the [endpoint guide](endpoint/README.md) to host your gateway, or the [documentation website guide](docs/README.md) to run the public site. On Vercel, configure separate projects with `endpoint` and `docs` as their respective root directories.

## License

Copyright © 2026 Entangld Technologies Private Limited.

Use My LLM is licensed under the [Apache License 2.0](LICENSE).
