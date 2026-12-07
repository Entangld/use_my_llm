import './globals.css';
import { Quicksand } from 'next/font/google';
const quicksand = Quicksand({ subsets: ['latin'], display: 'swap' });
export const metadata={title:'Use My LLM · Console',description:'Manage access to your model'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body className={quicksand.className}>{children}</body></html>}
