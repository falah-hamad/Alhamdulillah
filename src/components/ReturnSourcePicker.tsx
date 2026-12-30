import {useMemo,useState} from "react";
import {ChevronDown,ChevronUp,FileText,ListChecks,Plus,Search} from "lucide-react";
import type {Customer,Invoice,Product,SystemSettings} from "../types";
import {invoicePaper} from "../lib/invoicePaper";
import {getCustomerAccountingSheets} from "../lib/accountingSheets";
import {returnSourceLines,type ReturnSourceLine} from "../lib/returnSelection";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import InvoicePaper from "../studio/InvoicePaper";
import {preset,sale,sheetDoc} from "../studio/model";
import type {PaperReturnSelection} from "../studio/ReturnRowPicker";

type ListProps={key?:string;lines:ReturnSourceLine[];selection:PaperReturnSelection;currency:string};
const number=(x:number)=>x.toLocaleString("en-US",{maximumFractionDigits:8});
/** The compact accessible alternative works on narrow phones and on templates
 * with a hidden or custom goods table. It shares exactly the same row IDs. */
export function ReturnSourceList({lines,selection,currency}:ListProps){
 const [query,setQuery]=useState("");
 const visible=lines.filter(x=>x.name.toLowerCase().includes(query.trim().toLowerCase()));
 const selectable=visible.filter(x=>selection.eligible.has(x.id)&&!selection.added?.has(x.id));
 const all=selectable.length>0&&selectable.every(x=>selection.selected.has(x.id));
 return <div className="space-y-2">
  <label className="relative block"><Search size={15} className="absolute right-3 top-3.5 text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث عن بضاعة في الفاتورة" className="w-full rounded-xl border bg-white p-2.5 pr-9 text-sm" aria-label="بحث في بنود الفاتورة"/></label>
  <div className="overflow-x-auto rounded-xl border border-slate-200">
   <table className="w-full border-collapse text-right text-xs sm:text-sm">
    <thead className="bg-slate-100 text-slate-700"><tr>
     <th className="p-2"><input type="checkbox" aria-label="تحديد جميع البنود المعروضة" checked={all} disabled={!selectable.length||selection.disabled} onChange={()=>selectable.filter(x=>all?selection.selected.has(x.id):!selection.selected.has(x.id)).forEach(x=>selection.toggle(x.id))}/></th>
     <th className="p-2">البضاعة</th><th className="p-2 whitespace-nowrap">المباعة</th><th className="p-2 whitespace-nowrap">المتاح</th><th className="p-2 whitespace-nowrap">السعر</th>
    </tr></thead>
    <tbody>{visible.map((row)=><tr key={row.id} className={"border-t border-slate-100 "+(selection.selected.has(row.id)||selection.added?.has(row.id)?"bg-blue-50":"")}>
     <td className="p-2"><input type="checkbox" aria-label={"اختيار "+row.name+" · "+(lines.indexOf(row)+1)} checked={selection.selected.has(row.id)||!!selection.added?.has(row.id)} disabled={selection.disabled||!selection.eligible.has(row.id)||!!selection.added?.has(row.id)} onChange={()=>selection.toggle(row.id)}/></td>
     <td className="p-2 font-semibold"><span className="block break-words">{row.name}</span>{selection.added?.has(row.id)?<span className="text-[10px] text-blue-700">مضاف للمرتجع</span>:!selection.eligible.has(row.id)?<span className="text-[10px] text-slate-500">غير متاح للإرجاع</span>:row.returned>0?<span className="text-[10px] text-slate-500">مرتجع سابقاً: {number(row.returned)}</span>:null}</td>
     <td className="p-2 tabular-nums">{number(row.sold)}</td><td className="p-2 font-bold text-blue-700 tabular-nums">{number(row.available)}</td><td className="p-2 whitespace-nowrap tabular-nums">{number(row.unitPrice)}<span className="block text-[10px] text-slate-400">{currency}/{row.unit||"وحدة"}</span></td>
    </tr>)}</tbody>
   </table>
   {!visible.length&&<p className="p-4 text-center text-xs text-slate-500">لا توجد أصناف مطابقة.</p>}
  </div>
 </div>
}
export function ReturnSourcePicker({invoice,settings,customers,products,selection,add,collapsed,setCollapsed}:{key?:string;invoice:Invoice;settings:SystemSettings;customers?:Customer[];products?:Product[];selection:PaperReturnSelection;add:()=>void;collapsed:boolean;setCollapsed:(b:boolean)=>void}){
 const lines=useMemo(()=>returnSourceLines(invoice),[invoice]);
 const [mode,setMode]=useState<"paper"|"list">("paper");
 const source=useMemo(()=>{
  // For classic native invoices the stored pre-return rows are the authoritative
  // original paper after the net projection has removed fully returned items.
  const base=!invoice.embeddedSheetId&&!invoice.invoiceExtras?invoice.salesReturnBase:undefined;
  const original=base?{...invoice,items:base.items,grandTotal:base.total,paidAmount:base.paid,remainingAmount:Math.max(0,base.total-base.paid),installments:base.installments}:invoice;
  const customer=customers?.find(c=>c.id===invoice.customerId)??{id:invoice.customerId,name:invoice.customerName,phone:invoice.customerPhone,address:invoice.customerAddress,createdAt:invoice.createdAt};
  const sheet=invoice.embeddedSheetId?getCustomerAccountingSheets(customer).find(s=>s.id===invoice.embeddedSheetId):undefined;
  const doc=invoice.pos?sale(original,customer,products||[]):sheetDoc(customer,sheet||invoicePaper(original));
  let snapshot=invoice.printSnapshot;try{snapshot=captureKind(settings,invoice.documentMode==="openAccount"?"openAccount":invoice.pos?"pos":"sales")??snapshot}catch{/* recover locally from invalid settings */}
  if(!snapshot?.design?.blocks?.length)snapshot=null;
  const design=snapshot?.design??preset("sales");
  return {doc,design,settings:snapshot?invoicePrintSettings(snapshot,settings):settings,name:snapshot?.name||"تصميم الفاتورة الأساسي",historical:!!base};
 },[invoice,settings,customers,products]);
 const selectedCount=lines.filter(l=>selection.selected.has(l.id)&&selection.eligible.has(l.id)&&!selection.added?.has(l.id)).length;
 return <section className="rounded-2xl border border-blue-200 bg-white shadow-sm overflow-hidden" aria-label="اختيار البضائع من الفاتورة الأصلية">
   <button type="button" className="w-full flex items-center gap-2 bg-blue-50 p-3 text-right" onClick={()=>setCollapsed(!collapsed)} aria-expanded={!collapsed}>
    <FileText size={19} className="text-blue-700 shrink-0"/><span className="flex-1"><strong className="block text-sm text-blue-950">٢. الفاتورة الأصلية · اختيار البضائع</strong><small className="block text-xs text-slate-600">{invoice.invoiceNumber} · {source.name}</small></span><span className="rounded-full bg-white px-2 py-1 text-xs font-bold text-blue-700">{selectedCount?selectedCount+" محدد":selection.added?.size?selection.added.size+" مضاف":"0 محدد"}</span>{collapsed?<ChevronDown size={18}/>:<ChevronUp size={18}/>}
   </button>
   {!collapsed&&<div className="p-2 sm:p-4 space-y-3">
    <p className="text-xs text-slate-600">حدد السطر من الفاتورة نفسها، أو افتح قائمة البنود للاختيار السريع. لن تتغير الفاتورة الأصلية.</p>
    <div className="flex items-center justify-between gap-2 rounded-xl bg-blue-50 p-2">
      <span className="text-xs font-bold text-blue-900">{selectedCount?selectedCount+" صنف محدد":"اختر البضائع"}</span>
      <button type="button" className="rounded-xl bg-blue-700 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-40" disabled={!selectedCount||selection.disabled} onClick={add}><Plus className="inline ml-1" size={16}/>إضافة للمرتجع</button>
    </div>
    <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
     <button type="button" className={"flex-1 rounded-lg p-2 text-sm font-bold "+(mode==="paper"?"bg-white shadow text-blue-800":"text-slate-600")} onClick={()=>setMode("paper")}><FileText className="inline ml-1" size={15}/>الفاتورة</button>
     <button type="button" className={"flex-1 rounded-lg p-2 text-sm font-bold "+(mode==="list"?"bg-white shadow text-blue-800":"text-slate-600")} onClick={()=>setMode("list")}><ListChecks className="inline ml-1" size={15}/>قائمة البنود</button>
    </div>
    {mode==="paper"?<>
      {source.historical&&<p className="text-xs text-slate-500">الورقة المحفوظة قبل أول مرتجع؛ المتاح الحالي يظهر في قائمة البنود.</p>}
      <InvoicePaper key={invoice.id} design={source.design} doc={source.doc} settings={source.settings} editing={false}
       rows={[]} selected={-1} select={()=>{}} change={()=>{}} add={()=>{}} returnSelection={selection}/>
      <p className="text-xs text-slate-500">إذا كان قالبك يخفي بعض البنود، اخترها من قائمة البنود.</p>
    </>:<ReturnSourceList key={invoice.id} lines={lines} selection={selection} currency={settings.currency}/>}
   </div>}

 </section>
}
