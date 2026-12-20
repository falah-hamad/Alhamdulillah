import {useState} from "react";
import type {SystemSettings} from "../types";
import type {Doc} from "./model";
import {invoicePrintSettings,type InvoicePrintSnapshot} from "./invoiceDesign";
import {output} from "./paint";
import Preview from "./Preview";

export default function BoundDocument({snapshot,doc,settings,draft=false}:{
 key?:string;snapshot?:InvoicePrintSnapshot|null;doc?:Doc;settings:SystemSettings;draft?:boolean
}){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 if(!snapshot||!doc)return null;
 const current=invoicePrintSettings(snapshot,settings);
 const run=async(mode:"print"|"pdf")=>{
   setBusy(true);setError("");
   try{await output(snapshot.design,doc,current,mode)}
   catch(e){setError(e instanceof Error?e.message:"تعذّر إخراج المستند")}
   finally{setBusy(false)}
 };
 return <section className="space-y-2 rounded-xl bg-white p-2 no-print">
   <div className="flex flex-wrap items-center gap-2 text-sm">
     <b>{draft?"معاينة أثناء الإدخال":"التصميم المحفوظ"} · {snapshot.name}</b>
     {!draft&&(["print","pdf"] as const).map(m=><button type="button" key={m} disabled={busy}
       className="rounded-lg border px-3 py-2 text-blue-800" onClick={()=>void run(m)}>{m==="print"?"طباعة":"تنزيل PDF"}</button>)}
   </div>
   {error&&<p role="alert">{error}</p>}
   <Preview design={snapshot.design} settings={current} doc={doc}/>
 </section>
}
