import {
  FiArrowDown,
  FiArrowRight,
  FiBox,
  FiCheckCircle,
  FiKey,
  FiShield,
  FiList,
  FiFileText,
} from "react-icons/fi";
import { RiAiGenerate2Line } from "react-icons/ri";

const steps = [
  {
    label: "AI application",
    description: "Sends a request using its endpoint URL and key.",
    Icon: FiBox,
  },
  {
    label: "Your endpoint",
    description: "Checks the key and receives the request.",
    Icon: FiKey,
  },
  {
    label: "Guard model",
    description: "Checks the request against your usage terms.",
    Icon: FiShield,
  },
  {
    label: "Execution model",
    description: "Performs the task and returns a response when the guard permits it.",
    Icon: RiAiGenerate2Line,
  },
];
const definitions = [
  {
    label: "The endpoint",
    description: "A connection for one app, with its own URL, API key, usage terms, and execution model. The app uses it to send requests to your AI service.",
    Icon: FiKey,
  },
  {
    label: "The terms",
    description: "The rules you write for an endpoint, describing how its app is allowed to use your AI service.",
    Icon: FiFileText,
  },
  {
    label: "The guard model",
    description: "The model that checks requests against the endpoint's terms. You choose one guard for your service, shared by all endpoints.",
    Icon: FiShield,
  },
  {
    label: "The execution model",
    description: "The model that performs the app's AI task. Text execution runs alongside the guard; its response is withheld until approved. You choose it separately for each endpoint.",
    Icon: RiAiGenerate2Line,
  },
];

function Screenshot({ name, alt }: { name: string; alt: string }) {
  return (
    <picture className="request-flow-screenshot">
      <source
        media="(prefers-color-scheme: dark)"
        srcSet={`/console-guide/${name}-dark.png`}
      />
      <img src={`/console-guide/${name}-light.png`} alt={alt} loading="lazy" />
    </picture>
  );
}

export default function RequestFlow() {
  return (
    <section
      className="section request-flow-section"
      id="how"
      aria-labelledby="request-flow-title"
    >
      <div className="request-flow-panel">
        <div className="eyebrow">How it works</div>
        <h2 id="request-flow-title">Your endpoint. Your rules.</h2>
        <p className="request-flow-intro">
          Choose your models, set the terms for an app, and connect it to your
          own AI endpoint.
        </p>
        <h3 className="request-flow-phase">01 / Definitions</h3>
        <p className="request-flow-intro">
          These are the parts you configure to connect an app to your AI service.
        </p>
        <dl className="request-flow-definitions">
          {definitions.map(({ label, description, Icon }) => (
            <div className="request-flow-definition" key={label}>
              <span className="request-flow-icon"><Icon aria-hidden="true" /></span>
              <dt>{label}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
        <h3 className="request-flow-phase">
          02 / When the app sends a request
        </h3>
        <p className="request-flow-intro">
          Once connected, the app sends requests to your endpoint. The guard
          checks each request against the terms, and the execution model performs
          the task. The app receives the result only when the request is permitted.
        </p>
        <ol className="request-flow-steps">
          {steps.map(({ label, description, Icon }, index) => (
            <li className="request-flow-step" key={label}>
              {index > 0 && (
                <span className="request-flow-arrow" aria-hidden="true">
                  <FiArrowRight className="request-flow-arrow-wide" />
                  <FiArrowDown className="request-flow-arrow-narrow" />
                </span>
              )}
              <div className="request-flow-card">
                <span className="request-flow-icon">
                  <Icon aria-hidden="true" />
                </span>
                <span className="request-flow-number">0{index + 1}</span>
                <h3>{label}</h3>
                <p>{description}</p>
                {index === 2 && (
                  <span className="request-flow-allowed">
                    <FiCheckCircle aria-hidden="true" /> Allowed or flagged:
                    continue
                  </span>
                )}
              </div>
              {index === 2 && (
                <p className="request-flow-blocked">
                  <strong>Clear violation?</strong> The request is blocked and the endpoint is paused by default. You can choose to revoke the key instead.
                </p>
              )}
            </li>
          ))}
        </ol>
        <aside className="request-flow-note">
          <strong>Note</strong>
          <p>For text requests, the guard and execution models run in parallel.
          The response is withheld if the guard does not allow the request.</p>
        </aside>
        <h3 className="request-flow-phase">03 / Review activity</h3>
        <article className="request-flow-activity">
          <div>
            <span className="request-flow-icon"><FiList aria-hidden="true" /></span>
            <h4>See what happened</h4>
            <p>Open an activity entry to review the request, guard verdict, outcome,
            models, and terms version. The example shows a request that violated
            the terms and caused its key to be revoked.</p>
          </div>
          <Screenshot name="activity" alt="Expanded activity entry showing the request, guard verdict, and failed outcome" />
        </article>
        <div className="request-flow-details">
          <article className="request-flow-detail">
            <div>
              <span className="request-flow-detail-number">
                01 / SET YOUR TERMS
              </span>
              <h3>Create an endpoint for each app.</h3>
              <p>
                Enter the app’s hostname and describe what its requests are
                allowed to do. Choose an execution model and enable supported
                capabilities such as structured output, web search, or image
                generation.
              </p>
              <p>
                The endpoint creates a URL and a dedicated API key. Save the key
                when it appears and share it only with the app you trust.
                Creating another endpoint for the same hostname revokes its
                existing key.
              </p>
            </div>
            <Screenshot
              name="endpoint"
              alt="Create an endpoint form with an application hostname, usage terms, execution model, and capability options"
            />
          </article>
          <article className="request-flow-detail">
            <div>
              <span className="request-flow-detail-number">
                02 / SCREEN REQUESTS
              </span>
              <h3>Let a guard check the rules.</h3>
              <p>
                Choose a guard model for your endpoint service. It checks each
                request against that app’s terms. If the guard finds a violation,
                the endpoint withholds the response and pauses the endpoint by default. You can choose to revoke its key instead.
              </p>
              <p>
                The guard is an AI model and can make mistakes. Check your
                activity when you need to understand a decision.
              </p>
            </div>
            <Screenshot
              name="guard"
              alt="Guard settings showing the selected guard model"
            />
          </article>
          <article className="request-flow-detail">
            <div>
              <span className="request-flow-detail-number">
                03 / CONTROL ACCESS
              </span>
              <h3>Manage each app separately.</h3>
              <p>
                See your active, paused and revoked endpoints, update an endpoint’s
                terms or execution settings, pause or resume it, and revoke a key when an app should
                no longer have access.
              </p>
              <p>
                Each endpoint has its own terms and execution model; your guard
                setting is shared across endpoints.
              </p>
            </div>
            <Screenshot
              name="endpoints"
              alt="Endpoints list showing active and revoked app keys, settings, and a revoke button"
            />
          </article>
        </div>
        <a className="request-flow-guide-link" href="/get-started">
          <FiList aria-hidden="true" /> Follow the setup guide{" "}
          <FiArrowRight aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
