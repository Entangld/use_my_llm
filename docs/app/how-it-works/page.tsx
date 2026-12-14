import Brand from '../components/Brand';
import NavLinks from '../components/NavLinks';
import RequestFlow from '../components/RequestFlow';

export const metadata = { title: 'How it works | Use My LLM', description: 'Learn how Use My LLM endpoints, usage terms, and guard models work together.' };

export default function HowItWorks() {
 return <div className="wrap"><nav className="nav"><Brand/><NavLinks how/></nav><main><RequestFlow/></main><footer className="foot"><span>© 2026 Entangld Technologies Private Limited</span><span>Choose the model. Keep the control.</span></footer></div>;
}
