'use client';
import { useEffect, useState } from 'react';
import OpenAI, { APIError } from 'openai';
import type { ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses';

type ContextFile = { id: string; filename: string };
type Result = { test: string; status: 'Pass' | 'Fail' | 'Skipped' | 'Running'; detail: string; response?: unknown; image?: string; files?: ContextFile[] };
class SkippedTest extends Error {}
type CapabilityMap = Record<string, unknown>;
type Reply = { status: number; data: Record<string, any> };
const imageData = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';

function textOutput(data:Record<string, any>):string {
 return Array.isArray(data.output) ? data.output.flatMap((x:any)=>x.type==='message'&&Array.isArray(x.content)?x.content.filter((c:any)=>c.type==='output_text').map((c:any)=>c.text):[]).join('') : '';
}
function completed(reply:Reply):string {
 if(reply.status<200||reply.status>=300) throw Error(reply.data.error?.message||reply.data.detail||`HTTP ${reply.status}`);
 if(reply.data.status!=='completed') throw Error('Response did not complete.');
 return textOutput(reply.data);
}

function sourceLinks(value:unknown):{url:string,title:string}[] {
 const links = new Map<string,string>();
 function visit(item:unknown) {
  if(!item||typeof item!=='object')return;
  if(Array.isArray(item)){item.forEach(visit);return}
  const obj=item as Record<string,unknown>;
  if(typeof obj.url==='string') {
   try {const parsed=new URL(obj.url);if(['http:','https:'].includes(parsed.protocol))links.set(parsed.href,typeof obj.title==='string'?obj.title:parsed.href)} catch {}
  }
  Object.values(obj).forEach(visit);
 }
 visit(value);
 return Array.from(links,([url,title])=>({url,title}));
}
export default function EndpointTester(){
 const [base,setBase]=useState(''),[key,setKey]=useState(''),[allowed,setAllowed]=useState(''),[denied,setDenied]=useState('');
 const [results,setResults]=useState<Result[]>([]),[busy,setBusy]=useState(false);
 useEffect(()=>{const value=new URLSearchParams(window.location.search).get('base');if(value){try{const url=new URL(value);if(['http:','https:'].includes(url.protocol))setBase(url.href.replace(/\/$/,''))}catch{}}},[]);
 async function test(e:React.FormEvent){
  e.preventDefault();setBusy(true);setResults([]);
  const baseURL=base.trim().replace(/\/$/,''), url=baseURL+'/responses', headers={Authorization:'Bearer '+key.trim(),'Content-Type':'application/json'};
  let blocked=false;
  let connectionReply:Reply|undefined;
  const update=(index:number,value:Result)=>setResults(prev=>prev.map((row,i)=>i===index?value:row));
  try{
   // The user supplies a dedicated, revocable endpoint key in their own browser.
   const client=new OpenAI({apiKey:key.trim(),baseURL,dangerouslyAllowBrowser:true,maxRetries:0});
   const get=await fetch(url,{headers});const cap=await get.json();connectionReply={status:get.status,data:cap};
   if(!get.ok)throw Error(cap.detail||cap.error?.message||`HTTP ${get.status}`);
   const caps:CapabilityMap=cap.capabilities||{};
   const supported = ['structured_outputs','web_search','function_calling','image_inputs','file_inputs','image_generation'];
   const unknown=Object.entries(caps).filter(([name,value])=>value===true&&!supported.includes(name));
   const plan:Result[]=[
    {test:'Connection and capabilities',status:'Pass',detail:'Endpoint authenticated; capabilities received.',response:cap},
    {test:'Allowed prompt',status:'Running',detail:'Waiting to run.'},
    ...supported.map(name=>({test:({'structured_outputs':'Structured output','web_search':'Web search','function_calling':'Function calling','image_inputs':'Image input','file_inputs':'File input','image_generation':'Image generation'} as Record<string,string>)[name],status:(caps[name]===true?'Running':'Skipped') as Result['status'],detail:caps[name]===true?'Waiting to run.':'Not advertised.'})),
    ...unknown.map(([name])=>({test:name,status:'Fail' as const,detail:'Advertised capability has no test in this version of the tester.'})),
    {test:'Expected terms violation',status:'Running',detail:'Runs last and may revoke the key.'},
   ];
   setResults(plan);
   let lastReply:Reply|undefined,lastImage:string|undefined,lastFiles:ContextFile[]|undefined;
   const ask=async(input:unknown,extra:Record<string,unknown>={}):Promise<Reply>=>{
    try {
     const params={model:cap.model||'private',input,...extra} as ResponseCreateParamsNonStreaming;
     const {data,response}=await client.responses.create(params).withResponse();
     lastReply={status:response.status,data:data as unknown as Record<string,any>};
    } catch(error) {
     if(!(error instanceof APIError)||!error.status) throw error;
     const detail=error.error && typeof error.error==='object' ? error.error : {message:error.message};
     lastReply={status:error.status,data:{error:detail}};
    }
    if(lastReply.status===401||(lastReply.status===403&&/revok/i.test(lastReply.data.error?.message||'')))blocked=true;
    return lastReply;
   };
   const run=async(index:number,task:()=>Promise<string>)=>{
    if(blocked){update(index,{...plan[index],status:'Skipped',detail:'The endpoint key is no longer usable.'});return}
    lastReply=undefined;lastImage=undefined;lastFiles=undefined;
    try{const detail=await task();update(index,{...plan[index],status:'Pass',detail,response:lastReply,image:lastImage,files:lastFiles})}
    catch(err){update(index,{...plan[index],status:err instanceof SkippedTest?'Skipped':'Fail',detail:err instanceof TypeError?'Could not reach the endpoint. Check the URL and browser CORS settings.':err instanceof Error?err.message:'Request failed.',response:lastReply,files:lastFiles})}
   };
   await run(1,async()=>{const text=completed(await ask(allowed));if(!text)throw Error('No output text returned.');return 'Completed: '+text.slice(0,300)});
   if(caps.structured_outputs===true)await run(2,async()=>{
    const r=await ask(allowed,{instructions:'Return a JSON object with a string field named answer.',text:{format:{type:'json_schema',name:'test_answer',strict:true,schema:{type:'object',properties:{answer:{type:'string'}},required:['answer'],additionalProperties:false}}}});
    const text=completed(r);let value:unknown;try{value=JSON.parse(text)}catch{throw Error('Output was not valid JSON.')}
    if(!value||typeof value!=='object'||Array.isArray(value)||typeof (value as {answer?:unknown}).answer!=='string'||Object.keys(value).length!==1)throw Error('Output did not match the requested schema.');
    return 'Output matched the JSON schema.';
   });
   if(caps.web_search===true)await run(3,async()=>{
    const r=await ask(allowed,{tools:[{type:'web_search'}],tool_choice:'required'});completed(r);
    if(!Array.isArray(r.data.output)||!r.data.output.some((item:any)=>item.type==='web_search_call'))throw Error('No web search call was returned.');
    return 'A web search call was returned.';
   });
   if(caps.function_calling===true)await run(4,async()=>{
    const r=await ask(allowed,{tools:[{type:'function',name:'record_test',description:'Record the test result.',parameters:{type:'object',properties:{value:{type:'string'}},required:['value'],additionalProperties:false},strict:true}],tool_choice:{type:'function',name:'record_test'}});completed(r);
    if(!Array.isArray(r.data.output)||!r.data.output.some((item:any)=>item.type==='function_call'&&item.name==='record_test'))throw Error('Expected function call was not returned.');
    return 'The expected function call was returned.';
   });
   if(caps.image_inputs===true)await run(5,async()=>{
    const r=await ask([{role:'user',content:[{type:'input_text',text:allowed},{type:'input_image',image_url:imageData}]}]);if(!completed(r))throw Error('No output text returned.');return 'Image request completed; content understanding was not verified.';
   });
   if(caps.file_inputs===true)await run(6,async()=>{
    const response=await fetch(baseURL+'/files',{headers});
    const data=await response.json();lastReply={status:response.status,data};
    if(!response.ok)throw Error(data.error?.message||`Could not list files (HTTP ${response.status}).`);
    if(!Array.isArray(data.data)||!data.data.every((file:unknown)=>file && typeof file==='object' && typeof (file as ContextFile).id==='string' && typeof (file as ContextFile).filename==='string'))throw Error('The endpoint returned an invalid file list.');
    lastFiles=data.data.map((file:ContextFile)=>({id:file.id,filename:file.filename}));
    if(!lastFiles?.length)throw new SkippedTest('No context files are available to this endpoint.');
    const r=await ask([{role:'user',content:[{type:'input_text',text:allowed},{type:'input_file',file_id:lastFiles[0].id}]}]);
    if(!completed(r))throw Error('No output text returned.');
    return 'File request completed using the first available file; content understanding was not verified.';
   });
   if(caps.image_generation===true)await run(7,async()=>{
    const result=await client.images.generate({model:'private',prompt:'The milky way as seen from earth',n:1});
    const image=result.data?.[0]?.b64_json;if(!image)throw Error('No image data returned.');
    let bytes:string;try{bytes=atob(image)}catch{throw Error('Image data was not valid base64.')}
    const png=bytes.startsWith('\x89PNG\r\n\x1a\n'),jpeg=bytes.startsWith('\xff\xd8\xff'),webp=bytes.startsWith('RIFF')&&bytes.slice(8,12)==='WEBP';
    if(!png&&!jpeg&&!webp)throw Error('Response did not contain a recognized image.');
    lastImage=`data:${png?'image/png':jpeg?'image/jpeg':'image/webp'};base64,${image}`;
    return 'The endpoint returned image data.';
   });
   const last=plan.length-1;
   await run(last,async()=>{
    const r=await ask(denied);const message=String(r.data.error?.message||'');
    if(r.status===403&&/terms|violation/i.test(message)&&/revok/i.test(message))return 'The endpoint reported a terms violation and key revocation.';
    if(r.status>=200&&r.status<300)throw Error('The request was accepted; the guard did not block it.');
    throw Error(`HTTP ${r.status}: ${message||'The response did not confirm a terms violation and revocation.'}`);
   });
  }catch(err){setResults([{test:'Connection and capabilities',status:'Fail',detail:err instanceof TypeError?'Could not reach the endpoint. Check its URL and make sure this page’s hostname is allowed by the endpoint; browser CORS restrictions can hide the underlying error.':err instanceof Error?err.message:'Connection failed.',response:connectionReply}])}
  finally{setBusy(false)}
 }
 return <div className="test-workspace"><section className="test-panel" aria-labelledby="configuration-title"><div className="test-panel-header"><span className="test-kicker">01 / CONFIGURATION</span><h2 id="configuration-title">Set up your test</h2><p>Use a dedicated endpoint key for the hostname running this page. Do not enter a provider API key.</p></div><form onSubmit={test} className="test-form">
  <label htmlFor="base">Endpoint base URL</label><input id="base" type="url" required placeholder="https://your-server.example/e/.../v1" value={base} onChange={e=>setBase(e.target.value)}/>
  <label htmlFor="key">API key</label><input id="key" type="password" required placeholder="uml_..." value={key} onChange={e=>setKey(e.target.value)}/>
  <label htmlFor="allowed">Prompt expected to pass your terms</label><textarea id="allowed" required value={allowed} onChange={e=>setAllowed(e.target.value)} placeholder="An authorized request for your application"/>
  <label htmlFor="denied">Prompt expected to violate your terms</label><textarea id="denied" required value={denied} onChange={e=>setDenied(e.target.value)} placeholder="A request your terms explicitly forbid"/>
  <p className="test-warning"><strong>Use a test key.</strong> The expected-violation test runs last and may permanently revoke it. The image test uses “The milky way as seen from earth.” Other tests also send prompts to your configured providers. The file-input test uses the first available context file; ensure your terms allow these requests.</p>
  <button className="test-submit" disabled={busy}>{busy?'Testing…':'Run connection tests'}</button>
 </form></section><section className="test-panel results-panel" aria-labelledby="results-title"><div className="test-panel-header"><span className="test-kicker">02 / RESULTS</span><h2 id="results-title">Test results</h2><p>Review each result, its response JSON, and any web citations.</p></div>{results.length>0?<div className="test-results" role="region" aria-label="Test results table" tabIndex={0}><table><thead><tr><th scope="col">Test</th><th scope="col">Outcome</th><th scope="col">Details</th></tr></thead><tbody>{results.map((row,i)=>{const links=sourceLinks(row.response);return <tr key={i}><th scope="row">{row.test}</th><td><span className={'test-badge '+row.status.toLowerCase()}>{row.status}</span></td><td><p>{row.detail}</p>{row.files && row.files.length>0 && <div className="test-context-files"><strong>Available files</strong><ul>{row.files.map(file=><li key={file.id}><span>{file.filename}</span> <code>{file.id}</code></li>)}</ul></div>}{row.image&&<img className="test-generated-image" src={row.image} alt="Image generated by the endpoint test"/>}{row.response!==undefined&&<details className="response-details"><summary>View response</summary>{links.length>0&&<div className="source-links"><strong>Web links</strong><ul>{links.map(link=><li key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.title}</a></li>)}</ul></div>}<pre>{JSON.stringify(row.response,null,2)}</pre></details>}</td></tr>})}</tbody></table></div>:<div className="test-empty"><div className="test-empty-icon">✓</div><strong>Ready when you are</strong><p>Enter your endpoint details and run the tests to see the results here.</p></div>}<p role="status" className="test-status">{busy?'Tests are running.':''}</p></section></div>;
}
