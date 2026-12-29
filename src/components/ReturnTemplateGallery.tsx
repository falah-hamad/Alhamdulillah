import {readyMovementTemplate,movementSample,movementPresetKey} from "../studio/movementPresets";
import {useEffect,useMemo,useRef} from "react";
import type {SystemSettings} from "../types";
import type {PrintTemplate} from "../lib/documentTemplates";
import {readyReturnTemplate,returnPresets,returnSample,returnPresetKey,type ReturnPresetId} from "../studio/returnPresets";
import {paint,plan} from "../studio/paint";

function Thumbnail({id,settings,movement}:{id:ReturnPresetId;settings:SystemSettings;movement:boolean}){
 const ref=useRef<HTMLCanvasElement>(null);
 const design=useMemo(()=>(movement?readyMovementTemplate:readyReturnTemplate)(id).design!,[id,movement]);
 useEffect(()=>{
  let active=true;
  // Small, actual rendered paper preview: no real customer or invoice data.
  const example={...settings,companyName:"ماستر المحاسبي",companyAddress:"العراق",companyPhone:"",logoUrl:""};
  void document.fonts.ready.then(async()=>{
   if(!active)return;
   const {pages}=plan(design,movement?movementSample(2):returnSample(2),example);
   if(!pages[0])return;
   const image=await paint(design,pages[0],example,0,pages.length,1.5);
   const c=ref.current;
   if(!active||!c)return;
   c.width=image.width;c.height=image.height;c.getContext("2d")?.drawImage(image,0,0);
  }).catch(()=>{});
  return ()=>{active=false};
 },[design,settings,movement]);
 return <div className="flex h-44 items-center justify-center overflow-hidden rounded-lg bg-slate-100 p-2"><canvas ref={ref} aria-hidden="true" className="max-h-full max-w-full object-contain shadow-sm" /></div>
}
export default function ReturnTemplateGallery({settings,edit,makeDefault,busy,currentDefault,movement=false}:{movement?:boolean;settings:SystemSettings;edit:(p:PrintTemplate)=>void;makeDefault:(id:ReturnPresetId)=>void;busy:boolean;currentDefault?:PrintTemplate}){
 const ready=movement?readyMovementTemplate:readyReturnTemplate,keyFor=movement?movementPresetKey:returnPresetKey;
 return <section className="space-y-3" aria-label={movement?"قوالب كشف الحركات الجاهزة":"قوالب المرتجعات الجاهزة"}>
  <div><h3 className="font-bold text-slate-900">10 قوالب جاهزة قابلة للتعديل</h3><p className="text-xs text-slate-500">معاينات تجريبية. اختر قالباً وحرّر جميع عناصره، أو عيّنه افتراضياً مباشرةً.</p></div>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
   {returnPresets.map(p=><article key={p.id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
    <button type="button" className="text-start" aria-label={"تخصيص "+p.name} onClick={()=>edit(ready(p.id))}>
     <Thumbnail id={p.id} settings={settings} movement={movement}/>
     <h4 className="mt-2 text-sm font-bold text-slate-900">{p.name}</h4>
     <p className="mt-1 text-[11px] text-slate-500">{p.description}</p>
    </button>
    <div className="mt-auto flex flex-wrap gap-1">
     <button className="flex-1 rounded-md border px-1.5 py-1.5 text-xs font-semibold text-blue-800" onClick={()=>edit(ready(p.id))}>تخصيص</button>
     <button className="flex-1 rounded-md border px-1.5 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50" disabled={busy||currentDefault?.builtinKey===keyFor(p.id)} onClick={()=>makeDefault(p.id)}>{currentDefault?.builtinKey===keyFor(p.id)?"افتراضي":"تعيين افتراضي"}</button>
    </div>
   </article>)}
  </div>
 </section>
}
