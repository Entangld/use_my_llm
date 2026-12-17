import NavLinks from "./components/NavLinks";
import Brand from "./components/Brand";
import HeroDiagram from "./components/HeroDiagram";
export default function Home() {
  return (
    <>
      <div className="wrap">
        <nav className="nav">
          <Brand />
          <NavLinks />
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
        <section className="section" aria-labelledby="get-started-title">
          <div className="getting-started-panel">
            <div>
              <div className="eyebrow">Get started</div>
              <h2 id="get-started-title">Run your own endpoint service.</h2>
              <p>Start by making a copy of the Use My LLM Next.js project and cloning it to your computer. Follow the setup guide to connect a database and create your admin account.</p>
              <p>Deploy your copy to Vercel. That Vercel project hosts your private console and the endpoints you create for your apps. Each endpoint has its own URL and API key, so you can control access separately.</p>
              <div className="getting-started-actions"><a className="primary" href="/get-started">Get started</a><a className="secondary" href="/how-it-works">How it works</a></div>
            </div>
          </div>
        </section>
        <section className="section" aria-labelledby="build-with-use-my-llm-title">
          <div className="getting-started-panel">
            <div>
              <div className="eyebrow">For developers</div>
              <h2 id="build-with-use-my-llm-title">Build a free AI app with Use My LLM.</h2>
              <p>
                Let users connect their own endpoint and choose the model that
                powers your app. They pay for their model usage, helping you
                offer your application for free.
              </p>
              <p>
                Check out Visual Book to see how an app integrates with Use My
                LLM. Create your own endpoint and try it for yourself to
                understand the experience from a user’s perspective.
              </p>
              <div className="getting-started-actions">
                <a className="primary" href="https://visualbook.dev">Explore Visual Book</a>
                <a className="secondary" href="/get-started">Create an endpoint</a>
                <a className="secondary" href="/developers">Developer guide</a>
              </div>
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
        <footer className="foot">
          <span>© 2026 Entangld Technologies Private Limited</span>
          <span>Choose the model. Keep the control.</span>
        </footer>
      </div>
    </>
  );
}
