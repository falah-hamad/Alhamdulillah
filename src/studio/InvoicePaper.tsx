import {useInvoiceFonts} from "./InvoiceFontPicker";
import React,{useState,useRef,useLayoutEffect} from "react";
import {Sheet} from "./Studio";
import {plan} from "./paint";
import {invoiceColumns,source} from "./layout";
import type {Design,Doc} from "./model";
import type {SystemSettings} from "../types";

type Field="details"|"quantity"|"unit"|"unitPrice"|"total";
type Line={id:string;details:string;quantity:number;unit?:string;unitPrice:number;total:number;singleUnitPrice?:number;sheetReference?:unknown;isDiscountRow?:boolean};
const labels={details:"التفاصيل",quantity:"الكمية",unit:"الوحدة",unitPrice:"سعر المفرد",total:"المبلغ"};
const clean=(value:string)=>value.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/٫/g,".").replace(/[,٬]/g,"");

export default function InvoicePaper({design,doc,settings,editing,rows,selected,select,change,add,allowAmount=false,inspect,multi,hold,release,checked}:{
 multi?:boolean;hold?:(id:string)=>void;release?:()=>void;checked?:string[];key?:string;design:Design;doc:Doc;settings:SystemSettings;editing:boolean;rows:Line[];selected:number;
 select:(index:number)=>void;change:(index:number,field:Field,value:string)=>void;add:()=>void;
 allowAmount?:boolean;inspect?:(index:number)=>void
}){
 useInvoiceFonts(design);
 const [page,setPage]=useState(0);
 const [focus,focusCell]=useState<{id:string;field:Field}|null>(null);
 const [draft,setDraft]=useState("");
 const pressed=useRef(false);
 const input=useRef<HTMLInputElement>(null);
 const oldIds=useRef(new Set(rows.map(r=>r.id)));
 const active=rows.findIndex(r=>r.id===focus?.id);
 const colDoc=invoiceColumns(design.invoiceSchema,doc);
 let result:ReturnType<typeof plan>|undefined,problem="";
 try{result=plan(design,doc,settings)}catch(e){problem=String(e)}
 const pages=result?.pages||[],index=Math.min(page,Math.max(0,pages.length-1)),p=pages[index];
 function open(i:number,field:Field){
   const row=rows[i];if(!row)return;
   select(i);
   if(multi){focusCell(null);return}
   if(row.sheetReference||row.isDiscountRow){focusCell(null);inspect?.(i);return}
   if(field==="total"&&!allowAmount)field="unitPrice";
   focusCell({id:row.id,field});
   setDraft(String((field==="unitPrice"?row.singleUnitPrice??row.unitPrice:row[field])??""));
   const dest=pages.findIndex(q=>q.boxes.some(b=>b.b.type==="table"&&b.row===i));
   if(dest>=0)setPage(dest);
 }
 useLayoutEffect(()=>{
   if(!editing){focusCell(null);setPage(0)}
   const idx=rows.findIndex(r=>!oldIds.current.has(r.id));
   oldIds.current=new Set(rows.map(r=>r.id));
   if(editing&&idx>=0)open(idx,"details");
 },[editing,rows.map(r=>r.id).join("|")]);
 useLayoutEffect(()=>{if(focus){input.current?.focus();input.current?.select()}},[focus,page]);
 const button="rounded-lg border bg-white px-3 py-2 text-sm font-bold text-blue-900";
 const field=focus?.field??"details";
 const numeric=field!=="details"&&field!=="unit";
 const fields:Field[]=allowAmount?["details","quantity","unit","unitPrice","total"]:["details","quantity","unit","unitPrice"];
 const cell=editing&&!multi&&focus ? p?.boxes.find(b=>b.b.type==="table"&&!b.head&&b.row===active&&b.index!=null&&fieldFor(b.index,source(b.b,colDoc).headers[b.index])===field) : undefined;
 function fieldFor(j:number,label:string):Field|undefined{
  return j===0?"details":j===1?"quantity":j===colDoc.headers.length-1?"total":j===colDoc.headers.length-2?"unitPrice":label==="الوحدة"?"unit":undefined
 }
 const editor=editing && !multi && focus && <input style={{fontFamily:cell?.b.font||design.font}} ref={input} aria-label={labels[field]} inputMode={numeric?"decimal":"text"} value={draft} className="min-w-0 flex-1 rounded-lg border bg-white p-2 text-base" dir={numeric?"ltr":"rtl"}
      onChange={e=>{const v=numeric?clean(e.target.value):e.target.value;if(numeric&&(!/^\d*\.?\d*$/.test(v)||!Number.isFinite(Number(v||0))))return;setDraft(v);change(active,field,v)}}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const next=fields[fields.indexOf(field)+1];if(next)open(active,next);else focusCell(null)}}}/>;
 return <div dir="rtl" className="space-y-2 rounded-xl bg-white p-2 shadow-sm">
 {editing&&<div className="flex flex-wrap items-center gap-2 no-print">
   <button type="button" disabled={multi} className={button} onClick={add}>＋ بند</button>
   {rows.length>0&&<select aria-label="تعديل بند" className="min-w-0 flex-1 rounded-lg border p-2 text-sm" value={selected<0?"":selected}
    onChange={e=>open(Number(e.target.value),"details")}>
    <option value="" disabled>اختر بنداً</option>
    {rows.map((r,i)=><option key={r.id} value={i}>{i+1} · {r.details||"بند جديد"}</option>)}
   </select>}
   {selected>=0&&rows[selected]&&<button type="button" className={button} onClick={()=>open(selected,"details")}>تحرير البند</button>}
 </div>}
 {pages.length>1&&<div className="flex items-center justify-center gap-3 no-print">
   <button type="button" className={button} disabled={!index} onClick={()=>{focusCell(null);setPage(index-1)}}>السابق</button>
   <bdi>{index+1} / {pages.length}</bdi>
   <button type="button" className={button} disabled={index===pages.length-1} onClick={()=>{focusCell(null);setPage(index+1)}}>التالي</button>
 </div>}
 {problem&&<p role="alert">{problem}</p>}
 {result?.warnings.map(w=><p key={w} role="alert">{w}</p>)}
 {p&&<div className="relative mx-auto w-full" style={{aspectRatio:p.width+"/"+p.height,maxWidth:900}}>
   <Sheet d={design} settings={settings} page={p} index={index} count={pages.length} inspect={editing?undefined:inspect}/>
   {cell&&<div className="absolute z-20 flex no-print" style={{left:Math.min(68,cell.x/p.width*100)+"%",top:cell.y/p.height*100+"%",width:Math.max(32,cell.w/p.width*100)+"%",minHeight:38,height:cell.h/p.height*100+"%"}}>{editor}</div>}
   {editing&&p.boxes.map((b,n)=>{
     if(b.b.type!=="table"||b.head||b.row==null||b.index==null||!rows[b.row])return null;
     const i=b.row,j=b.index;
     const f=fieldFor(j,source(b.b,colDoc).headers[j])??"details";
     return <button key={n} type="button" aria-label={labels[f]+" "+(i+1)} className="absolute no-print"
      style={{left:b.x/p.width*100+"%",top:b.y/p.height*100+"%",width:b.w/p.width*100+"%",height:b.h/p.height*100+"%",
        background:editing&&(multi?checked?.includes(rows[i].id):i===selected)?"#2563eb16":"transparent",boxShadow:editing&&i===active&&f===field?"inset 0 0 0 2px #2563eb":undefined}}
      onPointerDown={e=>{pressed.current=!!multi;if(editing&&!multi&&e.button===0)hold?.(rows[i].id)}}
      onPointerUp={()=>release?.()} onPointerCancel={()=>release?.()} onPointerLeave={()=>release?.()}
      onClick={()=>{if(!multi||pressed.current)editing?open(i,f):inspect?.(i)}}/>;
   })}
 </div>}
 {editing&&!multi&&active>=0&&focus&&<div className="sticky bottom-1 z-30 space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-2 shadow-lg no-print">
   <div className="flex flex-wrap gap-1">{fields.map(k=><button key={k} type="button" className="rounded-lg px-2 py-1 text-xs font-bold" style={{background:k===field?"#1e40af":"white",color:k===field?"white":"#172554"}} onClick={()=>open(active,k)}>{labels[k]}</button>)}</div>
   <div className="flex items-center gap-2"><b>{active+1}</b>
    {!cell&&editor}
    <button className={button} type="button" onClick={()=>focusCell(null)}>تم</button>
   </div>
 </div>}
 </div>
}
