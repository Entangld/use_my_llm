import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const alt = 'Use My LLM';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpenGraphImage() {
 const image = await readFile(join(process.cwd(), 'public', 'logo-shared.png'));
 const src = `data:image/png;base64,${image.toString('base64')}`;
 return new ImageResponse(
  <div style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',height:'100%',background:'#000'}}>
   {/* The supplied logo already has transparent padding. */}
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={src} alt="" width={1100} height={367} style={{objectFit:'contain'}} />
  </div>,
  size
 );
}
