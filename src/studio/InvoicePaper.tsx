import PageReader from "./PageReader";
import ReturnRowPicker,{type PaperReturnSelection} from "./ReturnRowPicker";
import {useInvoiceFonts} from "./InvoiceFontPicker";
import React,{useState,useRef,useLayoutEffect} from "react";
import {Sheet} from "./Studio";
import {plan} from "./paint";
import {invoiceColumns,source,fontSize,pads,type Box} from "./layout";
import type {Design,Doc} from "./model";
import type {SystemSettings} from "../types";

type Field="details"|"quantity"|"unit"|"unitPrice"|"total";
type Line={id:string;details:string;quantity:number;unit?:string;unitPrice:number;total:number;singleUnitPrice?:number;sheetReference?:unknown;isDiscountRow?:boolean};
const labels={details:"التفاصيل",quantity:"الكمية",unit:"الوحدة",unitPrice:"سعر المفرد",total:"المبلغ"};
const clean=(value:string)=>value.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16)).replace(/٫/g,".").replace(/[,٬]/g,"");

export default function InvoicePaper({design,doc,settings,editing,rows,selected,select,change,add,allowAmount=false,inspect,multi,hold,release,checked,returnSelection}:{
 returnSelection?:PaperReturnSelection;multi?:boolean;hold?:(id:string)=>void;release?:()=>void;checked?:string[];key?:string;design:Design;doc:Doc;settings:SystemSettings;editing:boolean;rows:Line[];selected:number;
 select:(index:number)=>void;change:(index:number,field:Field,value:string)=>void;add:()=>void;
 allowAmount?:boolean;inspect?:(index:number)=>void
}){
 useInvoiceFonts(design);
 const [page,setPage]=useState(0);
 const [focus,focusCell]=useState<{id:string;field:Field;table?:string}|null>(null);
 const [draft,setDraft]=useState("");
 const pressed=useRef(false);
 const input=useRef<HTMLInputElement>(null);
 const oldIds=useRef(new Set(rows.map(r=>r.id)));
 const active=rows.findIndex(r=>r.id===focus?.id);
 const colDoc=invoiceColumns(design.invoiceSchema,doc);
 let result:ReturnType<typeof plan>|undefined,problem="";
 try{result=plan(design,doc,settings)}catch(e){problem=String(e)}
 const pages=result?.pages||[],index=Math.min(page,Math.max(0,pages.length-1)),p=pages[index];
 function open(i:number,field:Field,table?:string){
   const row=rows[i];if(!row)return;
   select(i);
   if(multi){focusCell(null);return}
   if(row.sheetReference||row.isDiscountRow){focusCell(null);inspect?.(i);return}
   if(field==="total"&&!allowAmount){focusCell(null);return}
   focusCell({id:row.id,field,table});
   setDraft(String((field==="unitPrice"?row.singleUnitPrice??row.unitPrice:row[field])??""));
   const dest=pages.findIndex(q=>q.boxes.some(b=>b.b.type==="table"&&(!table||table===b.b.id)&&b.row===i));
   if(dest>=0)setPage(dest);
 }
 useLayoutEffect(()=>{
   if(!editing){focusCell(null);setPage(0)}
   const idx=rows.findIndex(r=>!oldIds.current.has(r.id));
   oldIds.current=new Set(rows.map(r=>r.id));
   if(editing&&idx>=0)open(idx,"details");
 },[editing,rows.map(r=>r.id).join("|")]);

 const button="rounded-lg border bg-white px-3 py-2 text-sm font-bold text-blue-900";
 const field=focus?.field??"details";
 const numeric=field!=="details"&&field!=="unit";
 const fields:Field[]=allowAmount?["details","quantity","unit","unitPrice","total"]:["details","quantity","unit","unitPrice"];
 // Column indices refer to the underlying document even after reordering or hiding columns.
 function fieldFor(box:Box):Field|undefined{
   const j=box.index;
   if(j==null)return;
   if(j===0)return "details";
   if(j===1)return "quantity";
   if(j===colDoc.headers.length-1)return allowAmount?"total":undefined;
   if(j===colDoc.headers.length-2)return "unitPrice";
   if(source(box.b,colDoc).headers[j]==="الوحدة")return "unit";
 }
 const cell=editing&&!multi&&focus&&active>=0 ? p?.boxes.find(b=>
   b.b.type==="table"&&(!focus.table||b.b.id===focus.table)&&!b.head&&b.row===active&&fieldFor(b)===field
 ) : undefined;
 useLayoutEffect(()=>{
   const el=input.current;
   if(!el||!focus)return;
   el.focus();el.select();
 },[focus,page,!!cell]);
 const paperWidth=p?.width;
 useLayoutEffect(()=>{
   const el=input.current,paper=el?.parentElement;
   if(!el||!paper||!cell||!paperWidth)return;
   const resize=()=>el.style.setProperty("--paper-mm",paper.getBoundingClientRect().width/paperWidth+"px");
   resize();
   if(typeof ResizeObserver==="undefined")return;
   const observer=new ResizeObserver(resize);
   observer.observe(paper);
   return ()=>observer.disconnect()
 },[!!cell,paperWidth,page,focus]);
 function rect(box:Box,pageWidth:number,pageHeight:number){
   return {left:box.x/pageWidth*100+"%",top:box.y/pageHeight*100+"%",width:box.w/pageWidth*100+"%",height:box.h/pageHeight*100+"%"}
 }
 function inlineStyle(box:Box):React.CSSProperties{
   const b=box.b,[left,right,top,bottom]=pads(b);
   const mm=(v:number)=>"calc(var(--paper-mm) * "+v+")";
   const space=Math.max(0,box.h-fontSize(b)*b.spacing-top-bottom);
   return {...rect(box,p.width,p.height),position:"absolute",zIndex:20,boxSizing:"border-box",
     minWidth:0,minHeight:0,margin:0,border:0,borderRadius:0,outline:"none",appearance:"none",
     paddingLeft:mm(left),paddingRight:mm(right),paddingTop:mm(top+(b.vertical==="bottom"?space:0)),
     paddingBottom:mm(bottom+(b.vertical==="top"?space:0)),overflow:"hidden",
     fontFamily:(b.font||design.font)+", Noto Sans Arabic, sans-serif",fontSize:mm(fontSize(b)),
     fontWeight:b.bold?700:400,fontStyle:b.italic?"italic":"normal",lineHeight:"normal",
     letterSpacing:mm(b.tracking||0),textAlign:b.align==="left"?"left":b.align==="center"?"center":"right",
     color:b.color||"#17283a",backgroundColor:b.bg&&b.bg!=="transparent"?b.bg:"#fff",
     boxShadow:"inset 0 0 0 1px #2563eb"}
 }
 const editor=editing && !multi && focus && active>=0 && <input style={cell?inlineStyle(cell):{fontFamily:design.font}} ref={input} aria-label={labels[field]} inputMode={numeric?"decimal":"text"} value={draft} className={cell?"no-print":"min-w-0 flex-1 rounded-lg border bg-white p-2 text-base"} dir={numeric?"ltr":"rtl"}
      onChange={e=>{const v=numeric?clean(e.target.value):e.target.value;if(numeric&&(!/^\d*\.?\d*$/.test(v)||!Number.isFinite(Number(v||0))))return;setDraft(v);change(active,field,v)}}
      onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();const next=fields[fields.indexOf(field)+1];if(next)open(active,next,focus.table);else focusCell(null)}}}/>;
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
 {problem&&<p role="alert">{problem}</p>}
 {result?.warnings.map(w=><p key={w} role="alert">{w}</p>)}
 <PageReader count={pages.length} index={index} change={n=>{focusCell(null);setPage(n)}}>
 {(i,near)=>{const p=pages[i];return <div className="relative mx-auto w-full" style={{aspectRatio:p.width+"/"+p.height,maxWidth:900}}>
   {near&&<Sheet d={design} settings={settings} page={p} index={i} count={pages.length} inspect={editing?undefined:inspect}/>}
   {near&&returnSelection&&!editing&&<ReturnRowPicker page={p} doc={doc} selection={returnSelection}/>}
   {i===index&&cell&&editor}
   {editing&&i===index&&p.boxes.map((b,n)=>{
     if(b.b.type!=="table"||b.head||b.row==null||b.index==null||!rows[b.row])return null;
     const i=b.row,f=fieldFor(b);
     const label=f?labels[f]:source(b.b,colDoc).headers[b.index];
     return <button key={n} type="button" aria-label={label+" "+(i+1)} className="absolute no-print"
      style={{...rect(b,p.width,p.height),padding:0,minWidth:0,minHeight:0,border:0,
        background:(multi?checked?.includes(rows[i].id):i===selected)?"#2563eb16":"transparent"}}
      onPointerDown={e=>{pressed.current=!!multi;if(editing&&!multi&&e.button===0)hold?.(rows[i].id)}}
      onPointerUp={()=>release?.()} onPointerCancel={()=>release?.()} onPointerLeave={()=>release?.()}
      onClick={()=>{if(multi&&!pressed.current)return;if(f)open(i,f,b.b.id);else{focusCell(null);select(i)}}}/>;
   })}
 </div>}}
 </PageReader>
 {editing&&!multi&&active>=0&&focus&&<div className="sticky bottom-1 z-30 space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-2 shadow-lg no-print">
   <div className="flex flex-wrap gap-1">{fields.map(k=><button key={k} type="button" className="rounded-lg px-2 py-1 text-xs font-bold" style={{background:k===field?"#1e40af":"white",color:k===field?"white":"#172554"}} onClick={()=>open(active,k,focus.table)}>{labels[k]}</button>)}</div>
   <div className="flex items-center gap-2"><b>{active+1}</b>
    {!cell&&editor}
    <button className={button} type="button" onClick={()=>focusCell(null)}>تم</button>
   </div>
 </div>}
 </div>
}
