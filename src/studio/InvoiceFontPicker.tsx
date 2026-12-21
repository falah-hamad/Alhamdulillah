import React,{useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Type,Check,X} from "lucide-react";
import {fonts,type Design} from "./model";
import {fontNames,loadFonts,usedFonts} from "./invoiceFonts";
export function useInvoiceFonts(d:Design){
 const key=usedFonts(d).join("|");
 const [ready,setReady]=useState(0);
 useEffect(()=>{
  let active=true;
  loadFonts(key.split("|").filter(Boolean)).then(()=>{if(active)setReady(v=>v+1)});
  return ()=>{active=false}
 },[key]);
 return ready
}
export function InvoiceFontPicker({title,value,change,inherit=true}:{title:string;value?:string;change:(s:string)=>void;inherit?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [open,setOpen]=useState(false);
 useEffect(()=>{if(open)dialog.current?.showModal()},[open]);
 return <>
  <button type="button" aria-haspopup="dialog" aria-label={title+" · "+(fontNames[value||""]||value||"تلقائي")} onClick={()=>setOpen(true)}>
   <Type/>{title}<small>{fontNames[value||""]||value||"تلقائي"}</small>
  </button>
  {open&&createPortal(<dialog dir="rtl" className="invoice-font-dialog" aria-label={title} ref={dialog} onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}>
   <header><strong>{title}</strong><button type="button" aria-label="إغلاق" onClick={()=>dialog.current?.close()}><X size={20}/></button></header>
   <div>{(inherit?["",...fonts]:fonts).map(f=><button type="button" key={f} aria-pressed={f===(value||"")} onClick={()=>{change(f);dialog.current?.close()}}>
    <span>{fontNames[f]||f||"تلقائي"}</span>
    <b style={{fontFamily:f||"inherit"}}>{f?"السعر 12,500":"وراثة الخط"}</b>
    {f===(value||"")&&<Check size={17}/>}
   </button>)}</div>
  </dialog>,document.body)}
 </>
}
