import {readyMovementTemplate,movementPresetKey,movementSample,movementPresets,movementPresetDesign} from "../studio/movementPresets";
import ReturnTemplateGallery from "./ReturnTemplateGallery";
import {readyReturnTemplate,returnPresetKey,returnSample,returnPresets} from "../studio/returnPresets";
import {returnPrintPreset,captureReturnPrint,captureMovementPrint,captureInvoicePrint,isInvoiceKind,savePrintDesign,defaultInvoicePrintTemplate} from "../studio/invoiceDesign";
import NewPrintTemplate from "./NewPrintTemplate";
import Studio from "../studio/Studio";
import Preview from "../studio/Preview";
import {output} from "../studio/paint";
import {preset} from "../studio/model";
import {useWorkOrders} from "./WorkOrdersView";
import React, { useEffect, useState } from "react";
import { ReceiptText, FileText, RotateCcw, ShoppingBag, Wallet, HandCoins, ArrowUpRight, Users,
  ClipboardList, Package, BookOpen, CalendarDays, Tags, Printer } from "lucide-react";
import { collection, onSnapshot } from "firebase/firestore";
import { db, uploadUserFile } from "../lib/firebase";
import { defaultPrintTemplate, expenseFields, renderExpenseTemplate, fillMessage, fromInvoice, messageFields, safeDocumentUrl, templatePages, type DocumentTemplateSettings, type ReadyInvoiceTemplate, type TextTemplate, type PrintTemplate } from "../lib/documentTemplates";
import { printKinds, templateDocuments, type PrintKind, type SalesPrintRecord } from "../lib/templatePrintData";
import { LEGACY_ENABLED_MODULES } from "../lib/businessSetup";
import { clientAllowed, phoneKey } from "../lib/clientAccounts";
import { printElement, exportElementToPDF } from "../utils/printUtils";
import type { ChartAccount, JournalEntry } from "../lib/generalLedger";
import type { Customer, Invoice, Payment, Product, Supplier, SystemSettings } from "../types";

type Page = keyof typeof templatePages;
interface Props {
  key?:string; page: Page; uid?: string; invoices: Invoice[]; receipts: Payment[]; customers: Customer[]; suppliers: Supplier[];
  products: Product[]; settings: SystemSettings; save: <K extends keyof DocumentTemplateSettings>(key:K,items:NonNullable<DocumentTemplateSettings[K]>)=>Promise<"local"|"synced"|"pending">;
  initialPrintKind?:PrintKind; navigate:(page:string)=>void; draft:(template:ReadyInvoiceTemplate)=>void;
}
const panel="space-y-4 rounded-2xl bg-white border border-slate-200 p-4 sm:p-5";
const field="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm";
const button="rounded-lg border bg-white px-3 py-2 text-sm font-bold disabled:opacity-50";
const primary="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const pretty=(v:string|number)=>typeof v==="number"?v.toLocaleString("en-US",{maximumFractionDigits:3}):v;
const safeName=(raw:string)=>raw.replace(/[\\/]/g,"_").slice(0,140);
const dateSpan=(raw?:string)=>raw?.slice(0,10)||"";
const previewId="master-template-preview";
const printIcons = {openAccount:BookOpen,pos:ReceiptText,orders:ClipboardList,statement:FileText,sheets:FileText,sales:ReceiptText,quotes:FileText,salesReturns:RotateCcw,invoiceMovements:ClipboardList,purchases:ShoppingBag,purchaseOrders:ClipboardList,purchaseReceipt:Package,purchaseReturns:RotateCcw,
  receipts:HandCoins,customerPayments:Wallet,supplierPayments:ArrowUpRight,expenses:Wallet,customers:Users,count:ClipboardList,
  stock:Package,journals:BookOpen,appointments:CalendarDays,workOrders:ClipboardList};
type PrintGroup={id:string;title:string;detail:string;kinds:PrintKind[]};
const printGroups:PrintGroup[]=[
  {id:"ledger",title:"الكشوف والقوائم الحسابية",detail:"تصاميم الحساب العمودي والقائمة الحسابية",kinds:["statement","sheets"]},
  {id:"sale",title:"عروض الأسعار والفواتير",detail:"تصاميم فواتير البيع والعروض والأوامر.",kinds:["sales","pos","quotes","orders"]},
  {id:"openAccount",title:"الحساب المفتوح",detail:"قوالب الحساب المفتوح ومواقع التسديدات والإجماليات.",kinds:["openAccount"]},
  {id:"invoiceMovement",title:"كشف الحركات",detail:"عشرة تصاميم لجميع حركات الفاتورة: الإضافة والترجيع والتصحيحات وتعديل السعر.",kinds:["invoiceMovements"]},
  {id:"saleReturns",title:"الفواتير المرتجعة",detail:"عشرة تصاميم مستقلة لمرتجعات المبيعات، قابلة للتحرير الكامل.",kinds:["salesReturns"]},
  {id:"purchase",title:"فواتير الشراء",detail:"تصاميم فواتير الشراء والأوامر والاستلام والمرتجعات.",kinds:["purchases","purchaseOrders","purchaseReceipt","purchaseReturns"]},
  {id:"expenses",title:"المصروفات",detail:"تصميم قسائم الصرف من قيود المصروف الفعلية.",kinds:["expenses"]},
  {id:"receipts",title:"سندات القبض",detail:"تصاميم السندات المحفوظة في سجل التحصيل.",kinds:["receipts"]},
  {id:"customerPayments",title:"مدفوعات العملاء",detail:"طباعة وصولات الدفع المسندة إلى الفواتير.",kinds:["customerPayments"]},
  {id:"supplierPayments",title:"مدفوعات الموردين",detail:"تصاميم إيصالات دفع فواتير الشراء.",kinds:["supplierPayments"]},
  {id:"work",title:"أوامر الشغل",detail:"قوالب تعليمات التنفيذ وأوامر الشغل المسجّلة.",kinds:["workOrders"]},
  {id:"stock",title:"الأذون المخزنية",detail:"معاينة وطباعة حركات المخزون المسجّلة.",kinds:["stock"]},
  {id:"count",title:"ورق الجرد",detail:"ورقة عدّ بأرصدة الأصناف الموجودة.",kinds:["count"]},
  {id:"appointments",title:"المواعيد",detail:"قوالب مواعيد العملاء والمتابعة.",kinds:["appointments"]},
  {id:"labels",title:"ملصقات المنتجات",detail:"ملصقات الأسعار والباركود للأصناف الحالية.",kinds:[]},
  {id:"customers",title:"العملاء",detail:"قوالب ملخصات أرصدة العملاء.",kinds:["customers"]},
  {id:"journals",title:"القيود اليومية",detail:"قوالب للقيود المرحّلة في سجل المحاسبة.",kinds:["journals"]},
];
const starterDesigns = [
  {...defaultPrintTemplate,name:"كلاسيكي"},
  {...defaultPrintTemplate,name:"مختصر",compact:true,color:"gray" as const},
  {...defaultPrintTemplate,name:"تجاري",color:"green" as const,contact:true},
];
const isPdfOrImage=(type:string)=>["application/pdf","image/jpeg","image/png","image/webp"].includes(type);

export default function TemplatesWorkspace(p:Props) {
  const store=p.settings.documentTemplates||{};
  const modules=p.settings.businessSetup?.enabledModules??LEGACY_ENABLED_MODULES;
  const [error, setError]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  const pending=React.useRef(false);
  async function run(task:()=>Promise<void>,success="") {
    if(busy)return;setBusy(true);setError("");setNotice("");pending.current=false;
    try{await task();setNotice(pending.current?"حُفظ على هذا الجهاز، والمزامنة بعد الاتصال.":success);}catch(e){setError(e instanceof Error?e.message:"تعذّر إكمال العملية.");}finally{setBusy(false);}
  }
  async function persist<K extends keyof DocumentTemplateSettings>(key:K,next:NonNullable<DocumentTemplateSettings[K]>) {
    if(Array.isArray(next)&&next.length>30)throw Error("يمكنك حفظ 30 عنصراً في هذا القسم.");
    pending.current=(await p.save(key,next))==="pending";
  }
  const [readySource,setReadySource]=useState(""),[readyName,setReadyName]=useState(""),[editingReady,setEditingReady]=useState<string|null>(null);
  const [readyLines,setReadyLines]=useState<{rowId:string;productId:string;quantity:string;price:string}[]>([]);
  const [readyDiscount,setReadyDiscount]=useState("0"),[readyNote,setReadyNote]=useState("");
  const loadReady=(t:ReadyInvoiceTemplate)=>{
    setReadyName(t.name);setReadyDiscount(String(t.discount));setReadyNote(t.note||"");
    setReadyLines(t.lines.map(l=>({rowId:crypto.randomUUID(),productId:l.productId,quantity:String(l.quantity),price:String(l.price)})));
  };
  const clearReady=()=>{setReadySource("");setReadyName("");setEditingReady(null);setReadyLines([]);setReadyDiscount("0");setReadyNote("");};
  const readyStock=p.products.filter(p=>!p.isDeleted);
  const readyGross=readyLines.reduce((n,l)=>n+(Number(l.quantity)*Number(l.price)||0),0);
  const [print,setPrint]=useState<PrintTemplate>(defaultPrintTemplate);
  const [kind,setKind]=useState<PrintKind>(p.initialPrintKind);
  const [newTemplate,showNewTemplate]=useState(false);
  const [studio,openStudio]=useState<PrintTemplate|null>(null);
  const [archive,showArchive]=useState(false);
  const [printEditor,setPrintEditor]=useState(false);
  const [docId,setDocId]=useState("");
  const [filter,setFilter]=useState("");
  const [records,setRecords]=useState<SalesPrintRecord[]>([]),[entries,setEntries]=useState<JournalEntry[]>([]),[accounts,setAccounts]=useState<ChartAccount[]>([]);
  useEffect(()=>{
    if(p.page!=="template-print")return;
    if(p.uid){
      const read=<T,>(key:string,receive:(data:T[])=>void)=>onSnapshot(collection(db,"users",p.uid!,key),
        s=>receive(s.docs.map(r=>r.data() as T)),
        ()=>setError("تعذر تحميل بعض المستندات من السحابة."));
      const stop:(()=>void)[]=[];
      if(modules.includes("sales"))stop.push(read("salesOperations",setRecords));
      if(modules.includes("finance"))stop.push(read("journalEntries",setEntries),read("chartOfAccounts",setAccounts));
      return ()=>stop.forEach(fn=>fn());
    }
    try{
      if(modules.includes("sales"))setRecords(JSON.parse(localStorage.getItem("master-sales-records-guest")||"[]"));
      if(modules.includes("finance")){
        const j=JSON.parse(localStorage.getItem("master-general-ledger-guest-v1")||"{}");
        setEntries(j.entries||[]);setAccounts(j.accounts||[]);
      }
    }catch{setError("تعذّر قراءة بعض المستندات المحلية.");}
  },[p.uid,p.page,modules]);
  const kinds=(Object.keys(printKinds) as PrintKind[]).filter(k=>(printKinds[k][1].every(x=>modules.includes(x)) || (k==="salesReturns"||k==="invoiceMovements"||k==="openAccount")&&modules.includes("receivables")) &&
    (k!=="appointments"||clientAllowed("client-calendar",p.settings)));
  const selectedKind=kind&&kinds.includes(kind)?kind:kinds[0];
  const work=useWorkOrders(p.uid,p.page==="template-print"&&kinds.includes("workOrders"));
  const group=printGroups.find(g=>selectedKind&&g.kinds.includes(selectedKind));
  const movementKind=selectedKind==="invoiceMovements",specialKind=selectedKind==="salesReturns"||movementKind;
  const designs=(store.print||[]).filter(t=>t.documentKind===selectedKind||(selectedKind==="sales"&&!t.documentKind));
  const currentDefault=selectedKind?defaultInvoicePrintTemplate(p.settings,selectedKind):undefined;
  const returnPreview=React.useMemo(()=>selectedKind==="salesReturns"?captureReturnPrint(p.settings,print.id||undefined):selectedKind==="invoiceMovements"?captureMovementPrint(p.settings,print.id||undefined):null,[selectedKind,p.settings,print.id]);
  const previewDesign=returnPreview?.design??(print.id&&(isInvoiceKind(print.documentKind)||print.documentKind==="openAccount")?captureInvoicePrint(p.settings,print)?.design:print.design);
  const compatible=designs.filter(t=>!t.archived);
  const chooseKind=(next:PrintKind)=>{
    setKind(next);setDocId("");setFilter("");setPrintEditor(false);
    setPrint(defaultInvoicePrintTemplate(p.settings,next)||defaultPrintTemplate);
  };
  const documents=p.page==="template-print"&&selectedKind?templateDocuments(selectedKind,{
    invoices:p.invoices,receipts:p.receipts,customers:p.customers,suppliers:p.suppliers,products:p.products,records,entries,accounts,workOrders:work.rows,
    appointments:p.customers.flatMap(c=>(c.clientEvents||[]).filter(e=>e.type==="موعد"||e.type==="تذكير").map(e=>({
      customer:c.name,entry:{id:c.id+"-"+e.id,title:e.type,date:e.date,notes:e.note,time:e.alert?.split("T")[1]}}))),
  }):[];
  const doc=documents.find(d=>d.id===docId)??(specialKind&&docId==="demo"?(movementKind?movementSample():returnSample()):undefined);
  let expensePreview="";
  if(doc&&selectedKind==="expenses"&&print.expenseText)try{
    const r=doc.rows[0];
    expensePreview=renderExpenseTemplate(print.expenseText,{
      المؤسسة:p.settings.companyName, رقم_القيد:doc.reference||"", التاريخ:dateSpan(doc.date),
      الحساب:String(r?.[0]||""), البيان:String(r?.[1]||""), المبلغ:pretty(r?.[2]??0), العملة:p.settings.currency,
    });
  }catch { /* validation in editor; show original table on unusable saved text */ }
  const textKind=p.page==="template-email"?"email":p.page==="template-sms"?"sms":"terms";
  const [edit,setEdit]=useState<TextTemplate>({id:"",name:"",body:"",subject:""});
  const [invoiceId,setInvoiceId]=useState(""),[email,setEmail]=useState("");
  const invoice=p.invoices.find(i=>i.id===invoiceId);
  const customer=p.customers.find(c=>c.id===invoice?.customerId);
  let rendered:{ subject:string;body:string }|null=null;
  let previewError="";
  if(invoice&&customer&&textKind!=="terms")try{
    const data={العميل:customer.name,المؤسسة:p.settings.companyName,رقم_الفاتورة:invoice.invoiceNumber,
      المتبقي:pretty(invoice.remainingAmount)+" "+p.settings.currency,الاستحقاق:dateSpan(invoice.dueDate)};
    rendered={subject:fillMessage(edit.subject||edit.name,data),body:fillMessage(edit.body,data)};
  }catch(e){previewError=(e as Error).message;}
  const phone=customer?phoneKey(customer.phone||""):"";
  const emailOk=/^[^\s?&,;@]+@[^\s?&,;@]+\.[^\s?&,;@]+$/.test(email.trim());
  const draftText=rendered?(textKind==="email"?"العنوان: "+rendered.subject+"\n\n":"")+rendered.body:"";
  const draftLink=rendered&&(textKind==="email"?emailOk:textKind==="sms"&&/^\d{7,15}$/.test(phone))
    ? textKind==="email"?`mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(rendered.subject)}&body=${encodeURIComponent(rendered.body)}`
      :`sms:+${phone}?body=${encodeURIComponent(rendered.body)}`:null;
  const color={blue:"#1d4ed8",green:"#047857",gray:"#334155"}[print.color]||"#334155";
  const [chosenFile,setChosenFile]=useState<File>();
  if(studio&&selectedKind&&p.page==="template-print")return <Studio settings={p.settings} account={p.uid} kind={selectedKind} initial={studio}
    documents={documents} docId={docId} close={()=>{openStudio(null);setPrint(defaultPrintTemplate);setPrintEditor(false)}} save={next=>p.save("print",next)}/>;
  return <div className="mx-auto max-w-5xl space-y-4" dir="rtl">
    <header className={panel}><h1 className="text-xl font-black">{templatePages[p.page]}</h1></header>
    {error&&<p className="rounded-xl bg-rose-50 p-3 text-rose-900" role="alert">{error}</p>}
    {notice&&<p className="rounded-xl bg-emerald-50 p-3 text-emerald-800" role="status">{notice}</p>}
    {p.page==="template-print"&&<>
      {!kind && <section className={panel}>
        <h2 className="text-base font-black">نوع المستند</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {printGroups.map(g=>{const groupKind=g.kinds.find(k=>kinds.includes(k)); const isLabels=g.id==="labels";
            if(isLabels?!modules.includes("inventory"):!groupKind)return null;
            const Icon=groupKind?printIcons[groupKind]||Printer:Tags;
            return <button key={g.id} type="button" className="flex min-h-28 flex-col items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 text-start shadow-sm transition hover:border-blue-600 hover:bg-blue-50 sm:min-h-36 sm:p-5"
              onClick={()=>{if(isLabels)p.navigate("product-labels");else if(groupKind)chooseKind(groupKind);}}>
              <Icon size={24} className="shrink-0 text-blue-800" aria-hidden/>
              <strong className="text-sm sm:text-base">{g.title}</strong><span className="text-xs text-slate-600 sm:text-sm">{g.detail}</span>
            </button>;
          })}
        </div>
      </section>}
      {kind && selectedKind && <>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><button type="button" className={button} onClick={()=>{setKind(undefined);setDocId("");setPrintEditor(false);}}>الرجوع إلى قوالب الطباعة</button>
          <h2 className="mt-2 text-lg font-black">تصاميم {printKinds[selectedKind][0]}</h2></div>
          <button type="button" className={primary} onClick={()=>showNewTemplate(true)}>إنشاء قالب جديد</button>
          {newTemplate&&<NewPrintTemplate kind={selectedKind} settings={p.settings} allowed={kinds}
            close={()=>showNewTemplate(false)} onOpen={t=>{setDocId("");showNewTemplate(false);openStudio(t)}}/>}
        </div>
        {!!group&&group.kinds.length>1&&<div className="flex flex-wrap gap-2" aria-label={group.title}>
          {group.kinds.filter(k=>kinds.includes(k)).map(k=><button type="button" aria-pressed={k===selectedKind}
            key={k} className={k===selectedKind?primary:button} onClick={()=>chooseKind(k)}>{printKinds[k][0]}</button>)}
        </div>}
        {specialKind&&<>
          <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">القالب الافتراضي {movementKind?"لكشف الحركات":"للمرتجعات"}: <b>{currentDefault?.name||"ماستر الأزرق العصري"}</b> · مستقل عن فواتير البيع.</p>
          <ReturnTemplateGallery movement={movementKind} settings={p.settings} edit={openStudio} busy={busy} currentDefault={currentDefault} makeDefault={id=>void run(async()=>{
            const key=(movementKind?movementPresetKey:returnPresetKey)(id);
            const existing=(store.print||[]).find(t=>t.documentKind===selectedKind&&t.builtinKey===key&&!t.archived);
            const next={...(existing??{...(movementKind?readyMovementTemplate:readyReturnTemplate)(id),id:crypto.randomUUID()}),isDefault:true};
            await persist("print",savePrintDesign(store.print||[],next));setPrint(next);
          },movementKind?"تم تعيين القالب الافتراضي لكشف الحركات.":"تم تعيين القالب الافتراضي للمرتجعات.")}/>
        </>}
        {["sales","openAccount","pos","quotes","orders","purchases","purchaseOrders","purchaseReturns","sheets","statement"].includes(selectedKind)&&
          <section className="rounded-xl bg-blue-50 p-3"><h3 className="mb-2 font-bold">قوالب جاهزة قابلة للتعديل</h3>
            {["كشف الحساب","القائمة الحسابية"].map(name=><div key={name} className="mb-2 flex flex-wrap gap-2"><button type="button" className={button}
              onClick={()=>openStudio({...defaultPrintTemplate,name,documentKind:selectedKind,design:preset(selectedKind,name)})}>
                <span aria-hidden="true" style={{color:name==="كشف الحساب"?"#006455":"#e51e61"}}>● </span>{name} · تخصيص</button>
                {(isInvoiceKind(selectedKind)||["openAccount","purchases","purchaseReturns"].includes(selectedKind))&&<button type="button" disabled={busy} className={button} onClick={()=>void run(async()=>{
                  const id="builtin-"+selectedKind+"-"+(name==="كشف الحساب"?"green":"orange");
                  const next={...defaultPrintTemplate,id:crypto.randomUUID(),name,documentKind:selectedKind,design:preset(selectedKind,name),isDefault:true,builtinKey:id};
                  const original=(store.print||[]).find(x=>x.builtinKey===id);
                  if(original&&!original.archived){const selected={...original,isDefault:true};await persist("print",savePrintDesign(store.print||[],selected));setPrint(selected);return;}
                  await persist("print",savePrintDesign(store.print||[],next));
                  setPrint(next);
                },"تم تطبيق القالب على الفواتير")}>تعيين افتراضي</button>}
              </div>)}
          </section>}
        <div className="flex flex-wrap gap-2"><button className={button} onClick={()=>openStudio({...defaultPrintTemplate,name:"تصميم فارغ",documentKind:selectedKind,design:preset(selectedKind,"فارغ")})}>ورقة فارغة</button>
        <button className={button} onClick={()=>showArchive(!archive)}>{archive?"القوالب النشطة":"الأرشيف"}</button>
        <button className={button} onClick={()=>{setPrint({...defaultPrintTemplate,name:""});setPrintEditor(true)}}>المحرر المبسط</button></div>
        {currentDefault&&currentDefault.documentKind===selectedKind&&<p className="rounded-xl bg-green-50 p-3 text-green-900">القالب الافتراضي لهذا النوع · {currentDefault.name}</p>}
        {!currentDefault&&!designs.length && <p className="text-sm text-slate-600">ماكو تصاميم مخصصة لهذا النوع بعد. تگدر تستخدم التصميم الأساسي مباشرةً.</p>}
        {!!designs.length && <ul className="divide-y rounded-xl border border-slate-200">
          {designs.filter(t=>!!t.archived===archive).sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite)).map(t=><li className="flex flex-wrap items-center justify-between gap-2 p-3" key={t.id}>
            <b>{t.favorite?"★ ":""}{t.name}{t.isDefault&&<span className="mr-2 rounded-full bg-blue-50 px-2 py-1 text-xs text-blue-800">افتراضي</span>}</b>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} onClick={()=>{setPrint(t);setPrintEditor(false);document.querySelector("#template-document-picker")?.scrollIntoView({block:"start"});}}>معاينة</button>
              <button type="button" className={button} onClick={()=>openStudio(t)}>تعديل</button>
              <button type="button" className={button} onClick={()=>openStudio({...t,id:"",name:(t.name+" - نسخة").slice(0,90),isDefault:false,...(specialKind?{builtinKey:undefined}:{})})}>نسخ</button>
              {!t.archived&&!t.isDefault&&<button type="button" className={button} disabled={busy} onClick={()=>void run(async()=>{
                const next={...t,isDefault:true};
                await persist("print",savePrintDesign(store.print||[],next));
                setPrint(next);
              },"تم تعيين التصميم الافتراضي.")}>تعيين افتراضي</button>}
              <button type="button" className={button} disabled={busy} onClick={()=>{
                if(!window.confirm("حذف هذا التصميم فقط؟ لن تُحذف المستندات."))return;
                void run(async()=>{await persist("print",(store.print||[]).filter(x=>x.id!==t.id));
                  if(print.id===t.id){setPrint(defaultPrintTemplate);setPrintEditor(false);}
                },"تم حذف التصميم.");
              }}>حذف</button>
            </div>
          </li>)}
        </ul>}
      </section>
      {printEditor&&<section className={panel}>
        <p className="text-sm text-slate-600">اختيار التصميم يغيّر شكل الطباعة فقط؛ لا يغيّر المستند أو حساباته. الأرقام المالية تبقى كما هي في المستند.</p>
        <label className="block">تصميم محفوظ<select className={field} value={print.id} onChange={e=>setPrint(designs.find(x=>x.id===e.target.value)||defaultPrintTemplate)}><option value="">التصميم الأساسي</option>{compatible.filter(x=>!x.design).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <div className="flex flex-wrap gap-2"><span className="self-center text-sm font-semibold">ابدأ من تصميم:</span>
          {starterDesigns.map(t=><button key={t.name} type="button" className={button} onClick={()=>setPrint(t)}>{t.name}</button>)}</div>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();void run(async()=>{
          if(!print.name.trim())throw Error("اكتب اسم التصميم.");
          if(!selectedKind)throw Error("لا توجد وحدة مستندات مفعّلة.");
          if(selectedKind==="expenses"&&print.expenseText)renderExpenseTemplate(print.expenseText,{
            المؤسسة:"",رقم_القيد:"",التاريخ:"",الحساب:"",البيان:"",المبلغ:"",العملة:"",
          });
          const x={...print,name:print.name.trim(),id:print.id||crypto.randomUUID(),documentKind:selectedKind};
          const nextDesigns=savePrintDesign(store.print||[],x);
          await persist("print",nextDesigns);setPrint(x);setPrintEditor(false);
        },"تم حفظ تصميم الطباعة.");}}>
          <label>اسم التصميم<input className={field} value={print.name} required maxLength={90} onChange={e=>setPrint({...print,name:e.target.value})}/></label>
          <label>عنوان مخصص (اختياري)<input className={field} value={print.title} maxLength={120} onChange={e=>setPrint({...print,title:e.target.value})}/></label>
          <label>اللون<select className={field} value={print.color} onChange={e=>setPrint({...print,color:e.target.value as PrintTemplate["color"]})}><option value="blue">أزرق</option><option value="green">أخضر</option><option value="gray">رمادي</option></select></label>
          <label>تذييل التصميم<input className={field} value={print.footer} maxLength={260} onChange={e=>setPrint({...print,footer:e.target.value})}/></label>
          <label><input type="checkbox" checked={print.compact} onChange={e=>setPrint({...print,compact:e.target.checked})}/> جدول مضغوط</label>
          <label><input type="checkbox" checked={print.contact} onChange={e=>setPrint({...print,contact:e.target.checked})}/> إظهار عنوان ورقم المؤسسة</label>
          <label><input type="checkbox" checked={!!print.isDefault} onChange={e=>setPrint({...print,isDefault:e.target.checked})}/> افتراضي لهذا النوع</label>
          {selectedKind==="expenses"&&<div className="space-y-2 sm:col-span-2">
            <label className="block">نص قسيمة المصروف (اختياري)<textarea rows={5} maxLength={1600} className={field}
              value={print.expenseText||""} onChange={e=>setPrint({...print,expenseText:e.target.value})}/></label>
            <div className="flex flex-wrap gap-2">{expenseFields.map(key=><button type="button" key={key} className={button}
              onClick={()=>setPrint({...print,expenseText:((print.expenseText||"")+" {{"+key+"}}").slice(0,1600)})}>{key.replaceAll("_"," ")}</button>)}</div>
          </div>}
          <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>حفظ تصميم</button>
            <button className={button} type="button" onClick={()=>{setPrint(defaultInvoicePrintTemplate(p.settings,selectedKind)||defaultPrintTemplate);setPrintEditor(false);}}>إلغاء التعديل</button>
          </div>
        </form>
      </section>}
      <section className={panel} id="template-document-picker">
        <h2 className="font-black">معاينة {printKinds[selectedKind][0]}</h2>
        {selectedKind==="workOrders"&&<button type="button" className={button} onClick={()=>p.navigate("work-orders")}>إدارة أوامر الشغل</button>}
        <label className="block">تصميم المستند<select className={field} value={print.id} onChange={e=>{const id=e.target.value;const ready=specialKind?returnPresets.find(p=>(movementKind?movementPresetKey:returnPresetKey)(p.id)===id):undefined;setPrint(compatible.find(t=>t.id===id)??(ready?{...(movementKind?readyMovementTemplate:readyReturnTemplate)(ready.id),id}:defaultPrintTemplate));setPrintEditor(false);}}>
          <option value="">{movementKind?"القالب الافتراضي لكشف الحركات":selectedKind==="salesReturns"?"القالب الافتراضي للمرتجعات":"التصميم الأساسي"}</option>{compatible.filter(t=>!t.archived).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}{specialKind&&returnPresets.map(p=><option key={p.id} value={(movementKind?movementPresetKey:returnPresetKey)(p.id)}>{p.name} · جاهز</option>)}
        </select></label>
        {!kinds.length||(!documents.length&&!specialKind)?<p className="text-sm text-slate-600">لا توجد مستندات مسجّلة من هذا النوع.</p>:<>
          <label className="block">بحث عن مستند<input className={field} value={filter} onChange={e=>setFilter(e.target.value)}/></label>
          <label className="block">المستند<select value={docId} className={field} onChange={e=>setDocId(e.target.value)}><option value="">اختر مستنداً</option>{specialKind&&<option value="demo">{movementKind?"مثال توضيحي لكشف الحركات":"مثال توضيحي للمرتجع"}</option>}
            {documents.filter(d=>d.id===docId||d.label.toLowerCase().includes(filter.trim().toLowerCase())).slice(0,150).map(d=><option key={d.id} value={d.id}>{d.label}</option>)}</select></label>
        </>}
        {doc&&<>
          <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy} onClick={()=>void run(()=>(previewDesign?output(previewDesign,doc,p.settings,"print"):printElement(previewId,{title:doc.title})).then(()=>undefined))}>طباعة المستند</button>
            <button className={button} disabled={busy} onClick={()=>void run(()=>(previewDesign?output(previewDesign,doc,p.settings,"pdf"):exportElementToPDF(previewId,{filename:doc.title+".pdf", title:doc.title})).then(()=>undefined))}>تنزيل PDF</button></div>
          {previewDesign?<Preview design={previewDesign} doc={doc} settings={p.settings}/>:<article id={previewId} className="bg-white p-3 text-slate-950 sm:p-5" dir="rtl">
            <header className="space-y-1 border-b-4 pb-3" style={{borderColor:color}}>
              <p className="font-bold">{p.settings.companyName||"المؤسسة"}</p>
              {print.contact&&<p className="text-sm">{[p.settings.companyAddress,p.settings.companyPhone].filter(Boolean).join(" · ")}</p>}
              <h2 className="text-lg font-black" style={{color}}>{print.title||doc.title}</h2>
              <p>{doc.label}</p>{doc.date&&<p>التاريخ: <bdi>{dateSpan(doc.date)}</bdi></p>}
              <p className="text-xs">عملة المبالغ: {p.settings.currency}</p>
            </header>
            {expensePreview&&<p className="mt-3 whitespace-pre-wrap break-words rounded-lg border p-3">{expensePreview}</p>}
            <table className="my-3 w-full table-fixed border-collapse text-xs sm:text-sm">
              <thead><tr style={{backgroundColor:color,color:"white"}}>{doc.headers.map(h=><th key={h} className="break-words border px-1 py-2">{h}</th>)}</tr></thead>
              <tbody>{doc.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} className={"break-words border text-center "+(print.compact?"p-1":"px-1 py-2")}>{pretty(v)}</td>)}</tr>)}</tbody>
            </table>
            {doc.totals?.map(([key,value])=><p className="font-bold" key={key}>{key}: {pretty(value)} {p.settings.currency}</p>)}
            {doc.note&&<p className="mt-2 whitespace-pre-wrap break-words">{doc.note}</p>}
            {print.footer&&<p className="mt-3 whitespace-pre-wrap border-t pt-2">{print.footer}</p>}
          </article>}
        </>}
      </section>
      </>}
    </>}
    {p.page==="template-ready"&&<>
      <form className={panel} onSubmit={e=>{e.preventDefault();void run(async()=>{
        const name=readyName.trim();
        if(!name)throw Error("اكتب اسم القالب.");
        if(!readyLines.length||readyLines.length>50)throw Error("أضف من بند واحد إلى 50 بنداً.");
        const lines=readyLines.map(l=>{
          const quantity=Number(l.quantity),price=Number(l.price);
          if(!readyStock.some(p=>p.id===l.productId)||!Number.isFinite(quantity)||quantity<=0||quantity>1_000_000||
            !l.price.trim()||!Number.isFinite(price)||price<0||price*quantity>1e12)throw Error("راجع الصنف والكمية والسعر في كل بند.");
          return {productId:l.productId,quantity,price};
        });
        const discount=Number(readyDiscount);
        if(!readyDiscount.trim()||!Number.isFinite(discount)||discount<0||discount>readyGross)throw Error("الخصم لا يمكن أن يكون أكبر من المجموع.");
        const id=editingReady||crypto.randomUUID();
        const next:ReadyInvoiceTemplate={id,name,lines,discount,note:readyNote.trim()};
        await persist("ready",[...(store.ready||[]).filter(x=>x.id!==id),next]);clearReady();
      },"تم حفظ قالب الفاتورة.");}}>
        <p className="text-sm text-slate-600">ابنِ القالب من المخزون، أو خذ البنود من فاتورة موجودة وعدّلها. لا يُنسخ العميل أو التسديد ولا تتغيّر الأرصدة.</p>
        <label className="block">اسم قالب الفاتورة<input required maxLength={90} className={field} value={readyName} onChange={e=>setReadyName(e.target.value)}/></label>
        <label className="block">فاتورة المصدر (اختياري)<select className={field} value={readySource} onChange={e=>{
          const id=e.target.value;setReadySource(id);setError("");
          const source=p.invoices.find(i=>i.id===id);
          if(source)try{loadReady({...fromInvoice(source,readyName,editingReady||""),note:readyNote});}
          catch(err){setReadySource("");setError(err instanceof Error?err.message:"تعذّر استيراد البنود.");}
        }}>
          <option value="">ابدأ ببنود تختارها أنت</option>{p.invoices.filter(x=>x.items?.some(r=>r.productId&&!r.isRefundRow)).slice(0,200).map(x=><option key={x.id} value={x.id}>{x.invoiceNumber} · {x.customerName}</option>)}</select></label>
        <h2 className="font-bold">بنود القالب</h2>
        {readyLines.map((l,i)=><div key={l.rowId} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
          <label className="col-span-2 sm:col-span-1">الصنف {i+1}<select required className={field} value={l.productId} onChange={e=>{
            const product=readyStock.find(p=>p.id===e.target.value);
            setReadyLines(all=>all.map(r=>r.rowId===l.rowId?{...r,productId:e.target.value,price:product?String(product.salePrice||0):""}:r));
          }}><option value="">اختر صنفاً</option>
            {l.productId&&!readyStock.some(p=>p.id===l.productId)&&<option value={l.productId}>صنف لم يعد متاحاً</option>}
            {readyStock.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>الكمية {i+1}<input className={field} required type="number" min="0.001" step="any" value={l.quantity}
             onChange={e=>setReadyLines(all=>all.map(r=>r.rowId===l.rowId?{...r,quantity:e.target.value}:r))}/></label>
          <label>سعر الوحدة {i+1}<input className={field} required type="number" min="0" step="any" value={l.price}
             onChange={e=>setReadyLines(all=>all.map(r=>r.rowId===l.rowId?{...r,price:e.target.value}:r))}/></label>
          <button type="button" className={button+" self-end"} onClick={()=>setReadyLines(all=>all.filter(r=>r.rowId!==l.rowId))}>حذف البند</button>
        </div>)}
        <button type="button" disabled={readyLines.length>=50} className={button} onClick={()=>setReadyLines(all=>[...all,{rowId:crypto.randomUUID(),productId:"",quantity:"1",price:""}])}>إضافة بند</button>
        <label className="block">الخصم<input type="number" min="0" step="any" required className={field} value={readyDiscount} onChange={e=>setReadyDiscount(e.target.value)}/></label>
        <label className="block">ملاحظات القالب<textarea className={field} maxLength={500} rows={2} value={readyNote} onChange={e=>setReadyNote(e.target.value)}/></label>
        <p className="font-bold">الصافي: <bdi>{pretty(Math.max(0,readyGross-Number(readyDiscount||0)))} {p.settings.currency}</bdi></p>
        <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>حفظ قالب الفاتورة</button><button type="button" className={button} onClick={clearReady}>قالب جديد</button></div>
      </form>
      {(store.ready||[]).map(t=><section className={panel} key={t.id}><h2 className="font-bold">{t.name} · {t.lines.length} بنود</h2>
        <div className="flex flex-wrap gap-2">
          <button className={primary} onClick={()=>p.draft(t)}>استخدام في فاتورة جديدة</button>
          <button className={button} onClick={()=>{loadReady(t);setReadySource("");setEditingReady(t.id);window.scrollTo({top:0});}}>تعديل</button>
          <button className={button} onClick={()=>{loadReady({...t,name:(t.name+" - نسخة").slice(0,90)});setReadySource("");setEditingReady(null);window.scrollTo({top:0});}}>نسخ القالب</button>
          <button className={button} disabled={busy} onClick={()=>{if(window.confirm("حذف القالب فقط؟ لا تتغير الفواتير."))void run(()=>persist("ready",(store.ready||[]).filter(x=>x.id!==t.id)),"تم حذف القالب.");}}>حذف</button>
        </div>
      </section>)}
    </>}
    {["template-email","template-sms","template-terms"].includes(p.page)&&<>
      <form className={panel} onSubmit={e=>{e.preventDefault();void run(async()=>{
        if(!edit.name.trim()||!edit.body.trim())throw Error("اكتب اسم القالب ونصه.");
        const next={...edit,name:edit.name.trim(),id:edit.id||crypto.randomUUID()};
        await persist(textKind,[...(store[textKind]||[]).filter(x=>x.id!==next.id),next]);setEdit(next);
      },"تم حفظ القالب.");}}>
        <label className="block">اسم القالب<input className={field} value={edit.name} maxLength={90} required onChange={e=>setEdit({...edit,name:e.target.value})}/></label>
        {textKind==="email"&&<label className="block">عنوان البريد<input className={field} value={edit.subject||""} maxLength={180} onChange={e=>setEdit({...edit,subject:e.target.value})}/></label>}
        <label className="block">النص<textarea rows={5} className={field} value={edit.body} maxLength={textKind==="sms"?500:2000} required onChange={e=>setEdit({...edit,body:e.target.value})}/></label>
        {textKind!=="terms"&&<div className="flex flex-wrap gap-2">{messageFields.map(f=><button type="button" className={button} key={f} onClick={()=>setEdit({...edit,body:(edit.body+" {{"+f+"}}").slice(0,textKind==="sms"?500:2000)})}>{f.replaceAll("_"," ")}</button>)}</div>}
        {textKind==="terms"&&<p className="text-sm text-slate-600">أدرج النص من «القائمة الحسابية ← الملاحظات والشروط». لا يتغير نص أي فاتورة سابقة تلقائياً.</p>}
        <div className="flex gap-2"><button className={primary} disabled={busy}>حفظ القالب</button><button type="button" className={button} onClick={()=>setEdit({id:"",name:"",body:"",subject:""})}>قالب جديد</button></div>
      </form>
      {(store[textKind]||[]).map(t=><section className={panel} key={t.id}><b>{t.name}</b><div className="flex gap-2">
        <button className={button} onClick={()=>{setEdit(t);window.scrollTo({top:0});}}>فتح القالب</button>
        <button className={button} disabled={busy} onClick={()=>void run(()=>persist(textKind,(store[textKind]||[]).filter(x=>x.id!==t.id)),"تم حذف القالب.")}>حذف</button>
      </div></section>)}
      {textKind!=="terms"&&<section className={panel}>
        <h2 className="font-bold">مسودة رسالة لفاتورة</h2>
        <p className="text-sm text-slate-600">ماستر يجهّز المسودة بدون مزوّد. راجعها، وبعدها إنت تضغط إرسال من تطبيق البريد أو الرسائل.</p>
        <label className="block">الفاتورة<select value={invoiceId} className={field} onChange={e=>{setInvoiceId(e.target.value);setEmail("");}}>
          <option value="">اختر فاتورة</option>{p.invoices.filter(x=>p.customers.some(c=>c.id===x.customerId)).slice(0,200).map(i=><option key={i.id} value={i.id}>{i.invoiceNumber} · {i.customerName}</option>)}</select></label>
        {textKind==="email"&&<label className="block">بريد المستلم<input type="email" className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
        {textKind==="sms"&&customer&&<p>رقم المستلم: <bdi>{customer.phone||"غير مسجل"}</bdi></p>}
        {previewError&&<p className="text-rose-700">{previewError}</p>}
        {rendered&&edit.body.trim()&&<><pre className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3 font-sans">{textKind==="email"?rendered.subject+"\n\n":""}{rendered.body}</pre>
          <div className="flex flex-wrap gap-2">{draftLink&&<a className={primary} href={draftLink}>فتح مسودة {textKind==="email"?"البريد":"الرسالة"}</a>}
            <button className={button} onClick={()=>void run(()=>navigator.clipboard.writeText(draftText),"تم نسخ المسودة.")}>نسخ المسودة</button></div></>}
      </section>}
    </>}
    {p.page==="template-files"&&<section className={panel}>
      <p className="text-sm text-slate-600">مستندات المؤسسة قابلة للاختيار من «القائمة الحسابية ← المرفقات». إزالتها من المكتبة لا تحذف المرفقات من الفواتير السابقة.</p>
      {p.uid?<form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(async()=>{
        if(!chosenFile||!p.uid)return;
        if((store.files||[]).length>=30)throw Error("المكتبة ممتلئة.");
        if(!isPdfOrImage(chosenFile.type)||chosenFile.size>10*1024*1024||!chosenFile.size)throw Error("اختر PDF أو صورة JPG أو PNG أو WebP حتى 10 ميغابايت.");
        const id=crypto.randomUUID(),name=safeName(chosenFile.name);
        const url=await uploadUserFile(p.uid,"document-templates/"+id,name,chosenFile);
        if(!safeDocumentUrl(url))throw Error("رابط التخزين غير صالح.");
        await persist("files",[...(store.files||[]),{id,name,url,size:chosenFile.size,contentType:chosenFile.type,uploadedAt:new Date().toISOString()}]);setChosenFile(undefined);
      },"تمت إضافة المستند للمكتبة.");}}>
        <label className="block">مستند من الجهاز<input type="file" className={field} accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>{setChosenFile(e.target.files?.[0]);}}/></label>
        <button disabled={busy||!chosenFile} className={primary}>رفع المستند</button>
      </form>:<p>سجّل الدخول لحفظ الملفات في مكتبة حسابك السحابية.</p>}
      {(store.files||[]).filter(f=>safeDocumentUrl(f.url)).map(f=><div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3" key={f.id}>
        <a className="break-all text-blue-800 underline" href={f.url} target="_blank" rel="noreferrer">{f.name}</a>
        <button className={button} disabled={busy} onClick={()=>void run(()=>persist("files",(store.files||[]).filter(x=>x.id!==f.id)),"أُزيل من المكتبة فقط.")}>إزالة من المكتبة</button>
      </div>)}
    </section>}
  </div>;
}
