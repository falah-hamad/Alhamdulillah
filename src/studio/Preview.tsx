import PageReader from "./PageReader";
import {useInvoiceFonts} from "./InvoiceFontPicker";
import React,{useState} from "react";
import {Sheet} from "./Studio";
import {plan} from "./paint";
import type {Design,Doc} from "./model";
import type {SystemSettings} from "../types";
export default function Preview({design,doc,settings,throwOnError}:{throwOnError?:boolean;design:Design;doc:Doc;settings:SystemSettings}){
 useInvoiceFonts(design);
 const [page,set]=useState(0);
 try{
  const {pages,warnings}=plan(design,doc,settings),index=Math.min(page,Math.max(0,pages.length-1));
  return <div className="space-y-3 bg-slate-100 p-3">
   {warnings.map(w=><p key={w}>{w}</p>)}
   <PageReader count={pages.length} index={index} change={set}>
    {(i,near)=>{const p=pages[i];return <div className="ps-paper" style={{aspectRatio:p.width+"/"+p.height,maxWidth:Math.min(800,p.width*4)}}>{near&&<Sheet d={design} settings={settings} page={p} index={i} count={pages.length}/>}</div>}}
   </PageReader>
  </div>
 }catch(e){if(throwOnError)throw e;return <p role="alert">{String(e)}</p>}
}
