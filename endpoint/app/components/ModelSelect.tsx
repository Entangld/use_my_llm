'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { compareModelPrices } from '../../lib/model-pricing';
type SelectableModel = {provider:string;model:string;kind:'text'|'image';inputPrice:number;outputPrice:number};
import PriceBadge from './PriceBadge';

const names:Record<string,string>={openai:'OpenAI',anthropic:'Anthropic',gemini:'Gemini',ollama:'Ollama'};
export default function ModelSelect<T extends SelectableModel>({label,models,availability,provider,model,onChange,kind='text',disabled=false}:{label:string;models:T[];availability:Record<string,boolean>;provider:string;model:string;onChange:(entry:T)=>void;kind?:'text'|'image';disabled?:boolean}) {
 const [open,setOpen]=useState(false),[active,setActive]=useState(0);
 const root=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 const id=useId(), options=models.filter(m=>availability[m.provider]&&m.kind===kind).sort(compareModelPrices);
 const selected=options.find(m=>m.provider===provider&&m.model===model);
 const selectedIndex=options.findIndex(m=>m.provider===provider&&m.model===model);
 useEffect(()=>{if(!open)return;function close(event:PointerEvent){if(!root.current?.contains(event.target as Node))setOpen(false)}document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[open]);
 useEffect(()=>{if(open)document.getElementById(`${id}-option-${active}`)?.scrollIntoView({block:'nearest'})},[open,active,id]);
 function choose(index:number){const entry=options[index];if(entry){onChange(entry);setOpen(false);button.current?.focus()}}
 function keys(event:React.KeyboardEvent<HTMLButtonElement>) {
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!open){setActive(selectedIndex>=0?selectedIndex:0);setOpen(true)}else setActive(i=>Math.max(0,Math.min(options.length-1,i+(event.key==='ArrowDown'?1:-1))))}
  else if(open&&(event.key==='Home'||event.key==='End')){event.preventDefault();setActive(event.key==='Home'?0:options.length-1)}
  else if(open&&(event.key==='Enter'||event.key===' ')){event.preventDefault();choose(active)}
  else if(event.key==='Escape'){setOpen(false)}
  else if(event.key==='Tab'){setOpen(false)}
 }
 return <div className="model-select" ref={root}>
  <span id={`${id}-label`} className="model-select-label">{label}</span>
  <button ref={button} type="button" className="model-select-trigger" disabled={disabled} role="combobox" aria-labelledby={`${id}-label ${id}-value`} aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open&&options[active]?`${id}-option-${active}`:undefined} aria-haspopup="listbox" onKeyDown={keys} onClick={()=>{if(!open)setActive(selectedIndex>=0?selectedIndex:0);setOpen(!open)}}>
   <span id={`${id}-value`} className="model-select-value">{selected?<><span>{names[selected.provider]||selected.provider} · {selected.model}</span><PriceBadge model={selected}/></>:model?`${names[provider]||provider} · ${model} (add this model to save)`:'Select an added model'}</span><FiChevronDown aria-hidden="true"/>
  </button>
  {open&&<div id={`${id}-list`} className="model-select-options" role="listbox" aria-labelledby={`${id}-label`}>{options.length?options.map((entry,index)=><div key={`${entry.provider}\0${entry.model}`} id={`${id}-option-${index}`} role="option" aria-selected={selected===entry} className={`model-select-option${index===active?' is-active':''}`} onMouseMove={()=>setActive(index)} onClick={()=>choose(index)}><span>{names[entry.provider]||entry.provider} · {entry.model}</span><PriceBadge model={entry}/></div>):<p className="model-select-empty">No models available. Add a model first.</p>}</div>}
  {selected&&<p className="model-selected-price">${selected.inputPrice} input / ${selected.outputPrice} output per million tokens</p>}
 </div>;
}
