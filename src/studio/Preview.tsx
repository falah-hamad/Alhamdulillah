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
  const {pages,warnings}=plan(design,doc,settings),index=Math.min(page,pages.length-1),p=pages[index];
  return <div className="space-y-3 bg-slate-100 p-3">
   {warnings.map(w=><p key={w}>{w}</p>)}
   {pages.length>1&&<div className="flex justify-center gap-3"><button type="button" disabled={!index} onClick={()=>set(index-1)}>السابق</button>{index+1} / {pages.length}<button type="button" disabled={index===pages.length-1} onClick={()=>set(index+1)}>التالي</button></div>}
   <div className="ps-paper" style={{aspectRatio:p.width+"/"+p.height,maxWidth:Math.min(800,p.width*4)}}><Sheet d={design} settings={settings} page={p} index={index} count={pages.length}/></div>
  </div>
 }catch(e){if(throwOnError)throw e;return <p role="alert">{String(e)}</p>}
}
