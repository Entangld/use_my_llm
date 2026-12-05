import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = {title:'Use My LLM',description:'Bring your own model to the apps you use.'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
