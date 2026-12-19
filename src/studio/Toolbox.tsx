import React,{useState} from "react";
import {Search,ChevronLeft,X,Files,FileText,Frame,Palette,Table2,Wallet,PenLine,Receipt,Layers,SlidersHorizontal,Printer,Eye,Type,Plus,Landmark,User} from "lucide-react";
import {sections,searchTools} from "./navigation";
import {tabs,type Tab} from "./tabs";

const icons:Record<Tab,typeof Files>={
 "ملف":Files,"إعداد الصفحة":FileText,"الإطارات والخلفيات":Frame,"التصميم والسمات":Palette,
 "رأس المستند":Landmark,"بيانات المستند":User,"الجداول":Table2,"الإجماليات":Receipt,
 "التسديدات والأقساط":Wallet,"التذييل والتواقيع":PenLine,"إدراج":Plus,"التنسيق":Type,
 "الترتيب والطبقات":Layers,"الخصائص المتقدمة":SlidersHorizontal,"العرض والمعاينة":Eye,"الطباعة والتصدير":Printer
};
export default function Toolbox({go,query,search}:{go:(t:Tab,s:string)=>void;query:string;search:(q:string)=>void}){
 const [expanded,toggle]=useState<Tab|null>(null);
 const results=query.trim()?searchTools(query):null;
 const link=(t:Tab,s:string)=><button key={t+s} onClick={()=>go(t,s)}>{s}{results&&<small>{t}</small>}</button>;
 return <div className="ps-library">
  <label className="ps-search"><Search/><input aria-label="بحث في الأدوات" value={query} placeholder="ابحث عن شعار، خصم، باركود…" onChange={e=>search(e.target.value)}/>
  {query&&<button aria-label="مسح البحث" onClick={()=>search("")}><X/></button>}</label>
  {results?<div className="ps-options">{results.map(({tab,sub})=>link(tab,sub))}{!results.length&&<p>ما لقينا أداة بهذا الاسم. جرّب كلمة أقصر.</p>}</div>:
   sections.map(group=><section key={group.title}><h4>{group.title}</h4><div className="ps-options">
   {group.items.map(tab=>{
    const Icon=icons[tab],on=tab===expanded;
    return <React.Fragment key={tab}>
     <button aria-expanded={on} onClick={e=>{
       toggle(on?null:tab);
       const node=e.currentTarget;
       if(!on)requestAnimationFrame(()=>node.scrollIntoView({block:"nearest"}))
     }}><Icon/>{tab}<ChevronLeft/></button>
     {on&&<div className="ps-options ps-branches">{tabs[tab].map(s=>link(tab,s))}</div>}
    </React.Fragment>
   })}
   </div></section>)}
 </div>
}
