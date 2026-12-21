import "./pageReader.css";
import React,{useLayoutEffect,useRef,useState} from "react";
import {ArrowLeftRight,ArrowUpDown} from "lucide-react";

const key="master.invoice.scrollAxis";
type Props={
 count:number; index:number; change:(index:number)=>void;
 children:(page:number,near:boolean)=>React.ReactNode;
 studio?:boolean; area?:React.MutableRefObject<HTMLDivElement|null>;
 zoom?:number; touch?:React.TouchEventHandler; endTouch?:()=>void; dismiss?:()=>void;
};

export default function PageReader({count,index,change,children,studio,area,zoom=100,touch,endTouch,dismiss}:Props){
 const [horizontal,setHorizontal]=useState(()=>{
   try{return localStorage.getItem(key)!=="vertical"}catch{return true}
 });
 const own=useRef<HTMLDivElement>(null),ref=area||own;
 const multi=count>1,x=multi&&horizontal;
 const current=useRef(-1);
 function align(n:number){
   const el=ref.current,child=el?.children[n];
   if(!el||!child)return;
   const box=el.getBoundingClientRect(),page=child.getBoundingClientRect();
   if(x)el.scrollLeft+=page.right-box.right;
   el.scrollTop=x?0:el.scrollTop+page.top-box.top;
   current.current=n;
 }
 useLayoutEffect(()=>{
   if(!multi){current.current=-1;return}
   align(index);
   const el=ref.current;
   if(!el||typeof ResizeObserver==="undefined")return;
   let width=el.clientWidth;
   const observer=new ResizeObserver(()=>{
     if(el.clientWidth!==width){width=el.clientWidth;align(current.current)}
   });
   observer.observe(el);
   return ()=>observer.disconnect();
 },[horizontal,multi]);
 useLayoutEffect(()=>{
   if(multi&&current.current!==index)align(index);
 },[index,multi]);
 function track(){
   const el=ref.current;
   if(!el||!multi)return;
   const box=el.getBoundingClientRect();
   const mid=x?box.left+box.width/2:box.top+box.height/2;
   let lo=0,hi=count-1;
   while(lo<hi){
     const i=(lo+hi)>>1,r=el.children[i].getBoundingClientRect();
     if(x?r.left>mid:r.bottom<mid)lo=i+1;
     else hi=i;
   }
   if(!x&&el.scrollTop+el.clientHeight>=el.scrollHeight-1)lo=count-1;
   if(lo!==current.current){current.current=lo;change(lo)}
 }
 function toggle(){
   try{localStorage.setItem(key,horizontal?"vertical":"horizontal")}catch{}
   setHorizontal(!horizontal)
 }
 const label=horizontal?"تبديل إلى التمرير العمودي":"تبديل إلى التمرير الأفقي";
 const style={padding:"5px 9px",border:"1px solid #c7d6ec",borderRadius:9,background:"white",color:"#153765",fontWeight:700,minHeight:35};
 return <>
 {multi&&<div dir="rtl" role="group" aria-label="التنقل بين الصفحات" className="no-print" style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,padding:"5px 0",flexShrink:0,fontSize:13}}>
  <button type="button" style={{...style,opacity:index?1:.45}} disabled={!index} onClick={()=>change(index-1)}>السابق</button>
  <span aria-live="polite" style={{whiteSpace:"nowrap",color:"#18345a"}}>{index+1} من {count}</span>
  <button type="button" style={{...style,opacity:index+1<count?1:.45}} disabled={index+1>=count} onClick={()=>change(index+1)}>التالي</button>
  <button type="button" style={style} aria-label={label} title={label} onClick={toggle}>{horizontal?<ArrowLeftRight size={18}/>:<ArrowUpDown size={18}/>}</button>
 </div>}
 <div ref={ref} className={studio?"ps-viewport":undefined} dir="rtl" onScroll={track}
   onTouchMove={touch} onTouchEnd={endTouch} onClick={e=>{if(e.target===e.currentTarget)dismiss?.()}}
   style={{direction:"rtl",display:x?"flex":"block",alignItems:"flex-start",minWidth:0,
    ...(multi?{overflow:"auto",padding:0,maxHeight:studio?undefined:"76vh",scrollSnapType:x?"x mandatory":"none",overflowAnchor:"none"}:studio?{paddingInline:"max(30px,3vw)",direction:"ltr"}:{})}}>
 {Array.from({length:count},(_,i)=><div key={i} data-paper-page={i+1}
    className={multi && !horizontal ? "invoice-vertical-page" : undefined}
    onClick={e=>{if(e.target===e.currentTarget)dismiss?.()}}
    style={{flex:"0 0 100%",minWidth:0,boxSizing:"border-box",scrollSnapAlign:x?"start":"none",
      padding:multi?(studio?"40px max(30px,3vw) 52px":"6px 3px"):0,
      direction:studio?"ltr":"rtl",overflowX:x&&zoom>100?"auto":undefined}}>
    {children(i,Math.abs(index-i)<=2)}
 </div>)}
 </div>
 </>
}
