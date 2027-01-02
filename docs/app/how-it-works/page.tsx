import Brand from '../components/Brand';
import NavLinks from '../components/NavLinks';
import RequestFlow from '../components/RequestFlow';

export const metadata = { title: 'How it works | Use My LLM', description: 'Learn how Use My LLM endpoints, usage terms, guard models, and context files work together.' };

export default function HowItWorks() {
 return <div className="wrap">
  <nav className="nav"><Brand/><NavLinks how/></nav>
  <main>
   <RequestFlow/>
   <section id="file-maps" className="guide-step context-guide" aria-labelledby="context-files-title">
    <div className="eyebrow">Context files</div>
    <h2 id="context-files-title">Give your apps the context they need</h2>
    <p>Upload a PDF in the Context files section of your Use My LLM console. Your endpoint stores a copy and uploads it to your configured model providers. When creating an endpoint for a third-party app, you can enable file inputs and choose whether that app can access all your files or only selected files.</p>
    <p>The app can list the files you share and include their IDs in requests to your endpoint. The model provider receives the relevant file content to answer the request. Your guard checks the request text and file IDs; it does not inspect the contents of the PDF.</p>

    <div className="context-guide-section">
     <h3>Why large PDFs can cost more</h3>
     <p>Models process a PDF as input tokens. The more content sent with each question, the more input tokens a request can use—and the more it can cost. If an app repeatedly sends a long document, those costs can add up.</p>
     <h3>Use a file map to select relevant pages</h3>
     <p>A file map is an index of a PDF, organized into domains and topics with page ranges. Optionally select “Detailed map” to run a separate review for each domain, identifying key subtopics and off-topic information within each topic’s pages, along with their page ranges. When a map is enabled, a model compares the question with the index and selects relevant pages, including subtopics and off-topic findings where applicable. The endpoint then sends those pages with the original request instead of the entire document.</p>
     <figure className="context-map-figure">
      <img src="/console-guide/file-map-example.png" alt="An example file map showing a domain and its topics with page ranges" loading="lazy" />
      <figcaption>An example file map from an annual report, showing one domain and its topics.</figcaption>
     </figure>
     <p>Create a map for an uploaded file, or configure a default model to create maps automatically for new uploads. The initial mapping pass and any detailed domain reviews send the PDF to the selected model provider and incur charges. Page selection also uses a model and can incur charges.</p>
    </div>

    <div className="context-guide-section">
     <h3>Compare the cost of a question</h3>
     <p>In Talk to PDF, ask the same question with the whole file and with the map to compare the answers and estimated costs. For a fair comparison, use the same model and leave conversation history off.</p>
     <div className="context-cost-example" aria-label="Illustrative comparison for an Apple annual report">
      <div className="context-cost-example-heading"><strong>Apple Inc. annual report</strong><span>Illustrative example</span></div>
      <article className="context-cost-example-card">
       <strong>What was Apple’s revenue for the year?</strong>
       <p className="context-cost-meta">Example model · File map · <span>1.8% of pages used</span></p>
       <p>Apple reported <strong>[revenue]</strong> for the fiscal year covered in the report.</p>
       <p className="context-cost-total">Illustrative total: <strong>$0.04</strong></p>
      </article>
      <article className="context-cost-example-card">
       <strong>What was Apple’s revenue for the year?</strong>
       <p className="context-cost-meta">Example model · Whole file</p>
       <p>Apple reported <strong>[revenue]</strong> for the fiscal year covered in the report.</p>
       <p className="context-cost-total">Illustrative total: <strong>$1.95</strong></p>
      </article>
      <p className="context-cost-note">These figures and page percentages are illustrative, not measurements of an Apple report. Actual costs depend on the PDF, model, token usage and provider pricing; the one-time cost of creating a map is not included.</p>
     </div>
     <p>A map can miss relevant pages, and fewer pages do not guarantee the same answer or a lower cost. Compare with the whole file when accuracy matters. If page selection finds no pages, the whole file is used.</p>
    </div>

    <div className="context-guide-section">
     <h3>Reduce costs further with an override model</h3>
     <p>A file can use an override model instead of the endpoint’s execution model. For example, you might choose a less expensive model for a large PDF while keeping the endpoint’s regular model for other requests. Compare the models’ prices and suitability for your task before choosing.</p>
     <p>Optionally, set a threshold so the override is used only when the selected pages reach a chosen percentage of the PDF. Until an enabled map is ready, the whole file counts as 100% of pages. Default file map settings can apply the same override and threshold to newly uploaded files.</p>
    </div>
   </section>
  </main>
  <footer className="foot"><span>© 2026 Entangld Technologies Private Limited</span><span>Choose the model. Keep the control.</span></footer>
 </div>;
}
