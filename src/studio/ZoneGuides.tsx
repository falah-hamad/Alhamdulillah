import React from "react";
import {zones,type Zone} from "./zones";
import type {Paper} from "./layout";
import type {Design} from "./model";

export function zoneBounds(d:Design,p:Paper){
 return [0,p.headEnd??d.top+d.head,p.footStart??p.height-d.bottom-d.footer,p.height]
}
export function ZoneGuides({d,p,active,enter,resize}:{d:Design;p:Paper;active:Zone|null;enter:(z:Zone)=>void;resize:(v:Partial<Design>)=>void}){
 const edges=zoneBounds(d,p),pct=(n:number)=>n/p.height*100+"%";
 function start(e:React.PointerEvent<HTMLButtonElement>,top:boolean){
  e.stopPropagation();e.preventDefault();
  const el=e.currentTarget,rect=el.closest(".ps-paper")!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  let height:number|undefined;
  const line=el.parentElement!;
  const reset=()=>{el.onpointermove=el.onpointerup=el.onpointercancel=null;line.style.top=pct(edges[top?1:2]);el.textContent=top?"رأس الصفحة":"تذييل الصفحة"};
  el.onpointermove=ev=>{
   const y=(ev.clientY-rect.top)*p.height/rect.height;
   const max=top?edges[2]-d.top-25:p.height-d.bottom-edges[1]-25;
   height=Math.round(Math.max(0,Math.min(max,top?y-d.top:p.height-y-d.bottom)));
   line.style.top=pct(top?d.top+height:p.height-height-d.bottom);el.textContent=height+" mm"
  };
  el.onpointercancel=reset;
  el.onpointerup=()=>{reset();if(height!==undefined)resize(top?{head:height}:{footer:height})}
 }
 return <>
 {zones.map((z,i)=>active&&z!==active?<div key={z} style={{position:"absolute",zIndex:2,pointerEvents:"none",insetInline:0,top:pct(edges[i]),height:pct(edges[i+1]-edges[i]),background:"#ffffffaa"}}/>:null)}
 {[1,2].map(i=>{
  const z=i===1?zones[0]:zones[2];
  return <div key={z} style={{position:"absolute",pointerEvents:"none",zIndex:5,top:pct(edges[i]),left:0,right:0,borderTop:"1px dashed #21877e"}}>
   <button type="button" aria-label={"تغيير ارتفاع "+z} onClick={e=>e.stopPropagation()} onDoubleClick={()=>enter(z)} onPointerDown={e=>start(e,i===1)}
    style={{position:"absolute",pointerEvents:"auto",left:0,top:i===1?-21:1,touchAction:"none",cursor:"ns-resize",background:active===z?"#006b62":"#e0f4f2",color:active===z?"white":"#075b57",padding:"0 6px",height:20,minHeight:20,fontSize:10,borderRadius:4,border:0}}>{z}</button>
  </div>
 })}
 </>
}
