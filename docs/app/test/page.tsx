import EndpointTester from '../components/EndpointTester';
import { FiBox, FiArrowLeft } from 'react-icons/fi';

export default function TestPage() {
 return <main className="test-page"><div className="test-shell"><nav className="nav"><a href="/" className="brand"><span className="brandmark"><FiBox/></span>use my llm<span style={{color:'#54966f'}}>.</span></a><a className="test-back" href="/"><FiArrowLeft aria-hidden="true"/> Back to home</a></nav><header className="test-heading"><div className="eyebrow">Endpoint tester</div><h1>Make sure your endpoint is ready.</h1><p>Check the connection, advertised capabilities, and how your guard applies your terms. The tests run directly from your browser.</p></header><EndpointTester/><footer className="foot"><span>© Use My LLM</span><span>Choose the model. Keep the control.</span></footer></div></main>;
}
