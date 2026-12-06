import EndpointTester from '../components/EndpointTester';
import Brand from '../components/Brand';
import { FiArrowLeft } from 'react-icons/fi';

export default function TestPage() {
 return <main className="test-page"><div className="test-shell"><nav className="nav"><Brand/><a className="test-back" href="/"><FiArrowLeft aria-hidden="true"/> Back to home</a></nav><header className="test-heading"><div className="eyebrow">Endpoint tester</div><h1>Make sure your endpoint is ready.</h1><p>Check the connection, advertised capabilities, and how your guard applies your terms. The tests run directly from your browser.</p></header><EndpointTester/><footer className="foot"><span>© 2026 Entangld Technologies Private Limited</span><span>Choose the model. Keep the control.</span></footer></div></main>;
}
