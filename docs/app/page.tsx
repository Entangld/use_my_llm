import NavLinks from "./components/NavLinks";
import Brand from "./components/Brand";
import HeroDiagram from "./components/HeroDiagram";
import { FiShield, FiActivity, FiKey, FiCheckCircle } from "react-icons/fi";
export default function Home() {
  return (
    <>
      <div className="wrap">
        <nav className="nav">
          <Brand />
          <NavLinks home />
        </nav>
        <header className="landing-hero">
          <div>
            <div className="eyebrow">Bring your own model</div>
            <h1>
              Your app. <span>Their model.</span>
            </h1>
            <p className="lead hero-introduction">
              We live in a world where AI integration has become central to
              software. But AI is expensive and it is pushing developers to also
              charge more for their applications. Gone are the days of the free
              Internet where so many websites were just free to use. UseMyLLM is
              an attempt to provide a solution to this problem. The idea is to
              allow users to securely connect their own models to any AI
              application. The application provides the harness and the
              interface, the users bring their own models. This way the
              developer can pass on much of the cost to the user and provide his
              applications for free. And the user is not bound to using
              expensive cloud hosted models. Instead he can choose to run his
              own local model and yet derive the benefits the application
              offers.
            </p>
          </div>
          <HeroDiagram />
        </header>
        <section className="section" id="how">
          <div className="eyebrow">A little more control</div>
          <h2>
            One endpoint.
            <br />
            Your rules.
          </h2>
          <p className="section-intro">
            Use My LLM sits between an application and your model, giving you a
            place to set boundaries and review activity.
          </p>
          <div className="grid">
            <div className="feature">
              <div className="iconbox">
                <FiKey />
              </div>
              <h3>Keys with a purpose</h3>
              <p>
                Create a separate endpoint and key for each application. Revoke
                access whenever you need to.
              </p>
            </div>
            <div className="feature">
              <div className="iconbox">
                <FiShield />
              </div>
              <h3>Terms you set</h3>
              <p>
                A separate model screens requests against your terms and flags
                suspicious activity or revokes a key for clear violations.
              </p>
            </div>
            <div className="feature">
              <div className="iconbox">
                <FiActivity />
              </div>
              <h3>See the activity</h3>
              <p>
                Review request logs in your private console and decide when an
                application should lose access.
              </p>
            </div>
          </div>
        </section>
        <section className="section">
          <div className="eyebrow">How it works</div>
          <h2>
            Set it up once.
            <br />
            Stay in control.
          </h2>
          <div className="steps">
            <div className="step">
              <b>01 / HOST</b>
              <h3>Run your server</h3>
              <p>
                Choose a model, configure the screening provider, and define
                your terms of use.
              </p>
            </div>
            <div className="step">
              <b>02 / CONNECT</b>
              <h3>Create a key</h3>
              <p>
                Create a dedicated endpoint for an application and share its
                base URL and key.
              </p>
            </div>
            <div className="step">
              <b>03 / REVIEW</b>
              <h3>Keep an eye on activity</h3>
              <p>
                Inspect requests, investigate suspicious use, and revoke access
                from your console.
              </p>
            </div>
          </div>
        </section>
        <section className="section" id="test">
          <div className="tester-callout">
            <div>
              <div className="eyebrow">Connection check</div>
              <h2>Ready to test your endpoint?</h2>
              <p>
                Check your connection, advertised capabilities, and usage terms
                with a dedicated test key.
              </p>
            </div>
            <a className="primary" href="/test">
              Open endpoint tester
            </a>
          </div>
        </section>
        <section className="section" id="docs">
          <div className="eyebrow">Get started</div>
          <h2>Run it your way.</h2>
          <p className="section-intro">
            The endpoint application includes a private console and a
            Responses-style endpoint. Start with the repository README for setup
            and configuration details.
          </p>
          <div className="docs">
            <h3>Start the server</h3>
            <code>
              {
                "cd use_my_llm_endpoint\ncp .env.example .env.local\n# Configure your database, admin email, guard and Ollama server\nnpm install\n# Follow the README to initialize the database and admin account\nnpm run dev"
              }
            </code>
            <p className="section-intro">
              <FiCheckCircle style={{ display: "inline" }} /> Open the console
              at localhost:3000 to create your first endpoint.
            </p>
            <p className="section-intro">
              The screening provider receives request content, including when
              your serving model runs locally. Choose a local guard if you want
              screening to stay on your Ollama server. Model screening can make
              mistakes; review your logs and protect your server with HTTPS when
              exposing it.
            </p>
          </div>
        </section>
        <footer className="foot">
          <span>© 2026 Entangld Technologies Private Limited</span>
          <span>Choose the model. Keep the control.</span>
        </footer>
      </div>
    </>
  );
}
