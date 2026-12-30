import React,{useEffect,useMemo,useRef,useState} from "react";
import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import {printKinds,type PrintKind} from "../lib/templatePrintData";
import {preset} from "../studio/model";
import {readyReturnTemplate,returnPresets} from "../studio/returnPresets";
import {readyMovementTemplate} from "../studio/movementPresets";
import {importTemplate,templateExample} from "../studio/templateImport";
import {templateDesign} from "../studio/invoiceDesign";
import {paint,plan} from "../studio/paint";
import type {SystemSettings} from "../types";

function Thumbnail({item,settings}:{item:PrintTemplate;settings:SystemSettings}){
 const ref=useRef<HTMLCanvasElement>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
   let alive=true;
   void document.fonts.ready.then(async()=>{
     if(!alive)return;
     const kind=item.documentKind||"sales",d=templateDesign(item,kind);
     const pages=plan(d,templateExample(kind),settings).pages;
     if(!pages[0])throw Error();
     const pic=await paint(d,pages[0],settings,0,pages.length,1);
     const canvas=ref.current;
     if(alive&&canvas){
       canvas.width=pic.width;canvas.height=pic.height;
       canvas.getContext("2d")?.drawImage(pic,0,0);
     }
   }).catch(()=>{if(alive)setFailed(true)});
   return ()=>{alive=false};
 },[item,settings]);
 return failed?<small>المعاينة غير متاحة</small>:<canvas ref={ref} aria-hidden className="mx-auto h-32 max-w-full object-contain"/>;
}

export default function NewPrintTemplate({kind,allowed,settings,onOpen,close}:{
 kind:PrintKind;allowed:PrintKind[];settings:SystemSettings;onOpen:(t:PrintTemplate)=>void;close:()=>void;
}){
 const [step,setStep]=useState<"new"|"ready"|"import">("new");
 const [query,search]=useState("");
 const [problem,error]=useState("");
 const [pending,review]=useState<ReturnType<typeof importTemplate>>();
 const list=useMemo(()=>{
   if(step==="import")return (settings.documentTemplates?.print||[]).filter(t=>!t.archived&&allowed.includes(t.documentKind||"sales"));
   if(step!=="ready")return [];
   if(kind==="invoiceMovements"||kind==="salesReturns")return returnPresets.map(p=>(kind==="invoiceMovements"?readyMovementTemplate:readyReturnTemplate)(p.id));
   return ["ماستر","زمرد","كلاسيكي","كشف الحساب","القائمة الحسابية"].map(name=>({...defaultPrintTemplate,name,documentKind:kind,design:preset(kind,name)}));
 },[kind,settings,step,allowed.join()]);
 const shown=list.filter(t=>(t.name+" "+printKinds[t.documentKind||"sales"][0]).includes(query.trim()));
 const btn="w-full rounded-xl border border-slate-200 bg-white p-3 text-start text-sm font-bold hover:bg-blue-50";
 function select(t:PrintTemplate){
   if(step==="ready"){onOpen(t);return}
   try{
     const result=importTemplate(t,kind);
     if(result.warnings.length)review(result);else onOpen(result.template);
   }catch{error("تعذّر قراءة القالب. اختر تصميماً آخر.")}
 }
 return <dialog dir="rtl" ref={node=>{if(node&&!node.open)node.showModal()}} onCancel={close}
   className="fixed inset-0 m-auto max-h-[85dvh] w-[94vw] max-w-lg overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-900 backdrop:bg-black/40">
   <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-black">إنشاء قالب · {printKinds[kind][0]}</h2>
   <button type="button" className="p-2 text-blue-700" onClick={close}>إلغاء</button></div>
   {problem&&<p role="alert">{problem}</p>}
   {pending?<div className="space-y-3">
     <p className="font-bold">راجع التوافق قبل الاستيراد</p>
     <p className="rounded-xl bg-amber-50 p-3 text-sm">{pending.warnings.join("، ")}</p>
     <p className="text-sm">تبقى العناصر غير المدعومة في النسخة وقد تظهر بلا بيانات. يمكنك تعديلها قبل الحفظ. لن يتغير الأصل.</p>
     <button type="button" className={btn} onClick={()=>onOpen(pending.template)}>متابعة إلى المحرر</button>
     <button type="button" className={btn} onClick={()=>review(undefined)}>اختيار قالب آخر</button>
   </div>:step==="new"?<div className="space-y-2">
     <button type="button" className={btn} onClick={()=>onOpen({...defaultPrintTemplate,name:"تصميم فارغ",documentKind:kind,design:preset(kind,"فارغ")})}>قالب فارغ</button>
     <button type="button" className={btn} onClick={()=>setStep("ready")}>استخدام قالب جاهز</button>
     <button type="button" className={btn} onClick={()=>setStep("import")}>استيراد من قالب موجود</button>
   </div>:<>
     <button type="button" className="mb-2 text-sm text-blue-700" onClick={()=>{search("");error("");setStep("new")}}>رجوع</button>
     <input type="search" className="mb-3 w-full rounded-xl border p-3" placeholder="ابحث باسم القالب أو نوع المستند" value={query} onChange={e=>search(e.target.value)}/>
     {!shown.length&&<p>لا توجد قوالب مطابقة.</p>}
     <div className="grid grid-cols-2 gap-2">{shown.map(t=><button className={btn} type="button" key={t.id||t.name} onClick={()=>select(t)}>
       <Thumbnail item={t} settings={settings}/><span className="block break-words">{t.name}</span>
       <small className="text-slate-500">{printKinds[t.documentKind||"sales"][0]}</small>
     </button>)}</div>
   </>}
 </dialog>;
}
