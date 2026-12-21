import React,{useLayoutEffect,useRef,useState} from "react";
import {Pencil,Move,Copy,CopyPlus,Trash2,MoreHorizontal,Unlock} from "lucide-react";
import type {Rect} from "./geometry";
import "./floatingTools.css";

type Action={label:string;run:()=>void;disabled?:boolean};
type Props={
 key?:string;
 surface:()=>HTMLElement|null;box:Rect;width:number;height:number;
 edit:Action;move:Action;copy:Action;duplicate:Action;remove:Action;more:Action[];
 drag:(e:React.PointerEvent<HTMLButtonElement>)=>void;locked:boolean;
};

export default function FloatingTools(props:Props){
 const ref=useRef<HTMLDivElement>(null);
 const [open,show]=useState(false);
 useLayoutEffect(()=>{
  const el=ref.current,sheet=props.surface(),stage=sheet?.closest(".ps-viewport");
  if(!el||!sheet||!stage)return;
  const host=el.offsetParent as HTMLElement;
  function position(){
   const page=sheet!.getBoundingClientRect(),clip=stage!.getBoundingClientRect(),base=host.getBoundingClientRect();
   const {x,y,w,h}=props.box;
   const left=page.left+page.width*x/props.width,right=left+page.width*w/props.width;
   const top=page.top+page.height*y/props.height,bottom=top+page.height*h/props.height;
   const a=Math.max(clip.left,0)+4,b=Math.min(clip.right,innerWidth)-4;
   const c=Math.max(clip.top,0)+3,d=Math.min(clip.bottom,innerHeight)-3;
   el!.style.visibility=bottom<c||top>d||left>b||right<a||d-c<44?"hidden":"visible";
   el!.style.maxWidth=Math.max(0,b-a)+"px";
   const bar=el!.querySelector<HTMLElement>("[role=toolbar]")!;
   const above=top-c,below=d-bottom;
   const up=above>=bar.offsetHeight+26||below<bar.offsetHeight+26&&above>below;
   const dest=up?top-26-bar.offsetHeight:bottom+24;
   const at=Math.max(c,Math.min(d-bar.offsetHeight,dest));
   el!.style.left=Math.max(a,Math.min(b-el!.offsetWidth,(left+right-el!.offsetWidth)/2))-base.left-host.clientLeft+"px";
   el!.style.top=at-base.top-host.clientTop+"px";
   const panel=el!.querySelector<HTMLElement>(".ps-cloud-menu");
   if(panel){
    const down=d-at-bar.offsetHeight>=at-c;
    panel.style.top=down?"calc(100% + 4px)":"auto";
    panel.style.bottom=down?"auto":"calc(100% + 4px)";
    panel.style.maxHeight=Math.max(46,(down?d-at-bar.offsetHeight:at-c)-5)+"px"
   }
  }
  position();
  const obs=typeof ResizeObserver!=="undefined"?new ResizeObserver(position):null;
  obs?.observe(sheet);obs?.observe(stage);
  const outside=(e:PointerEvent)=>{if(!el.contains(e.target as Node))show(false)};
  document.addEventListener("pointerdown",outside,true);
  window.addEventListener("scroll",position,true);window.addEventListener("resize",position);
  return ()=>{obs?.disconnect();document.removeEventListener("pointerdown",outside,true);window.removeEventListener("scroll",position,true);window.removeEventListener("resize",position)}
 });
 const actions=[props.edit,props.move,props.duplicate,props.copy,props.remove];
 const icons=[props.locked?Unlock:Pencil,Move,CopyPlus,Copy,Trash2];
 return <div className="ps-cloud no-print" ref={ref} dir="rtl" onKeyDown={e=>{if(e.key==="Escape"&&open){e.stopPropagation();show(false)}}}>
  <div role="toolbar" aria-label="أدوات العنصر">
   {actions.map(({label,run,disabled},i)=>{
    const Icon=icons[i];
    return <button key={label} type="button" title={label} aria-label={label} disabled={disabled}
      onPointerDown={i===1?props.drag:undefined} onClick={()=>{show(false);run()}}><Icon size={19}/></button>
   })}
   <button type="button" aria-label="المزيد من أدوات العنصر" title="المزيد" aria-expanded={open} onClick={()=>show(!open)}><MoreHorizontal size={21}/></button>
  </div>
  {open&&<div className="ps-cloud-menu">{props.more.map(a=><button type="button" key={a.label} disabled={a.disabled} onClick={()=>{show(false);a.run()}}>{a.label}</button>)}</div>}
 </div>
}
