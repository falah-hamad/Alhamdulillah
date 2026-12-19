import React,{useState,useRef,useLayoutEffect} from "react";
import {Search,ChevronLeft,ChevronRight,X,Files,FileText,Frame,Palette,Table2,Wallet,PenLine,Receipt,Layers,SlidersHorizontal,Printer,Eye,Type,Plus,Landmark,User} from "lucide-react";
import {searchTools} from "./navigation";
import {type Tab} from "./tabs";

export const icons:Record<Tab,typeof Files>={
 "ملف":Files,"إعداد الصفحة":FileText,"الإطارات والخلفيات":Frame,"التصميم والسمات":Palette,
 "رأس المستند":Landmark,"بيانات المستند":User,"الجداول":Table2,"الإجماليات":Receipt,
 "التسديدات والأقساط":Wallet,"التذييل والتواقيع":PenLine,"إدراج":Plus,"التنسيق":Type,
 "الترتيب والطبقات":Layers,"الخصائص المتقدمة":SlidersHorizontal,"العرض والمعاينة":Eye,"الطباعة والتصدير":Printer
};
// RTL rails use physical scroll offsets. The start is the right edge.
export function Rail({label,variant,active,children}:{
 key?:string;label:string;variant:string;active?:string;children:React.ReactNode
}){
 const track=useRef<HTMLDivElement>(null);
 const [edges,set]=useState({left:false,right:false});
 function measure(){
  const node=track.current;
  if(!node)return;
  const offset=Math.abs(node.scrollLeft);
  const left=offset+node.clientWidth<node.scrollWidth-2,right=offset>2;
  set(prev=>prev.left===left&&prev.right===right?prev:{left,right})
 }
 useLayoutEffect(()=>{
  const el=track.current;
  if(!el)return;
  const chosen=el.querySelector?.<HTMLElement>('[aria-pressed=true]');
  if(chosen&&active){
   const box=el.getBoundingClientRect(),target=chosen.getBoundingClientRect();
   if(target.right>box.right||target.left<box.left)
    el.scrollLeft+=(target.left+target.right-box.left-box.right)/2;
  }
  measure()
 },[active]);
 useLayoutEffect(()=>{
  const node=track.current;
  if(!node||typeof ResizeObserver==="undefined")return;
  const observer=new ResizeObserver(measure);
  observer.observe(node);
  if(node.firstElementChild)observer.observe(node.firstElementChild);
  return ()=>observer.disconnect()
 },[]);
 function move(direction:number){
  const node=track.current;
  node?.scrollBy({left:direction*node.clientWidth*.72,behavior:"smooth"})
 }
 return <div className={"ps-rail "+variant} role="group" aria-label={label}>
  {edges.right&&<button className="ps-arrow" aria-label={label+" نحو اليمين"} onClick={()=>move(1)}><ChevronRight/></button>}
  <div className="ps-track" ref={track} onScroll={measure} tabIndex={0}><div className="ps-row">{children}</div></div>
  {edges.left&&<button className="ps-arrow" aria-label={label+" نحو اليسار"} onClick={()=>move(-1)}><ChevronLeft/></button>}
 </div>
}

export default function Toolbox({go,query,search}:{go:(t:Tab,s:string)=>void;query:string;search:(q:string)=>void}){
 const results=query.trim()?searchTools(query):null;
 return <>
  <label className="ps-search"><Search/><input autoFocus aria-label="بحث في الأدوات" value={query} placeholder="شعار، خصم، باركود…" onChange={e=>search(e.target.value)}/>
  {query&&<button aria-label="مسح البحث" onClick={()=>search("")}><X/></button>}</label>
  {results?results.map(({tab,sub})=><button key={tab+sub} onClick={()=>go(tab,sub)}>{sub}<small>{tab}</small></button>):<span>اكتب اسم الأداة للوصول إليها</span>}
  {results?.length===0&&<span>جرّب كلمة أقصر</span>}
 </>
}
