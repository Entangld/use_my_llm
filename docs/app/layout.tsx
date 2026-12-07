import './globals.css';
import type { Metadata } from 'next';
import { Quicksand } from 'next/font/google';

const quicksand = Quicksand({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
 metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://www.usemyllm.dev'),
 title: 'Use My LLM',
 description: 'Bring your own model to the apps you use.',
 openGraph: { type: 'website', siteName: 'Use My LLM' },
 twitter: { card: 'summary_large_image' },
};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body className={quicksand.className}>{children}</body></html>}
