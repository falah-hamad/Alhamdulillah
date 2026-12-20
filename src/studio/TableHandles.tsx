import React from "react";
import type {Block} from "./model";
import type {Box,Paper} from "./layout";
import {resizeColumns,pattern,type Stroke} from "./tableEditing";

export default function TableHandles({b,paper,row,col,apply,pen,mode,hint,range}:{
 b:Block;paper:Paper;row:number;col:number;apply:(v:Partial<Block>)=>void;pen:Stroke;mode:string;
 hint:(v:string)=>void;range:(start:Box,end:Box)=>void
}){
 const cells=paper.boxes.filter(q=>q.b.id===b.id&&q.index!=null);
 if(!cells.length)return null;
 const focus=cells.find(q=>q.row===row&&q.index===col)||cells[0];
 const same=cells.filter(q=>q.row===focus.row);
 const columns=cells.filter(q=>q.row===cells[0].row);
 const left=Math.min(...cells.map(c=>c.x)),right=Math.max(...cells.map(c=>c.x+c.w));
 const top=cells[0].y,bottom=Math.max(...cells.map(c=>c.y+c.h));
 const px=(x:number)=>x*100/paper.width+"%",py=(y:number)=>y*100/paper.height+"%";
 function begin(e:React.PointerEvent<HTMLButtonElement>,kind:string){
  e.stopPropagation();e.preventDefault();
  const el=e.currentTarget,rect=el.closest(".ps-paper")!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  const ratio=paper.width/rect.width;
  let patch:Partial<Block>|undefined,start:Box|undefined;
  const touched=new Set<string>();
  const move=(ev:PointerEvent|React.PointerEvent)=>{
   const dx=(ev.clientX-e.clientX)*ratio,dy=(ev.clientY-e.clientY)*ratio;
   const x=(ev.clientX-rect.left)*ratio,y=(ev.clientY-rect.top)*ratio;
   if(kind==="رسم"||kind==="مسح"||kind==="نطاق"){
    const cell=cells.find(c=>x>=c.x&&x<=c.x+c.w&&y>=c.y&&y<=c.y+c.h);
    if(!cell)return;
    if(kind==="نطاق"){start??=cell;range(start,cell);return}
    const dist=[Math.abs(y-cell.y),Math.abs(y-cell.y-cell.h),Math.abs(x-cell.x-cell.w),Math.abs(x-cell.x)];
    const edge=["أعلى","أسفل","يمين","يسار"][dist.indexOf(Math.min(...dist))];
    const key=cell.row+":"+cell.pos+edge;
    if(touched.has(key))return;
    touched.add(key);
    patch=pattern({...b,...patch},{r:cell.row!,t:cell.row!,c:cell.pos!,l:cell.pos!},edge,pen,kind==="مسح");
    hint(kind+" · "+edge+" · "+touched.size);return
   }
   if(kind==="عمود"){
    const pos=same.indexOf(focus);
    const result=resizeColumns(b,same.map(c=>c.index!),pos,-dx,right-left);
    patch=result;
    if(result.columns)hint("عرض العمود "+((right-left)*result.columns[focus.index!].width/same.reduce((n,c)=>n+result.columns![c.index!].width,0)).toFixed(1)+" مم")
   }else if(kind==="صف"){
    const h=Math.min(150,Math.max(2,focus.h+dy));
    patch=focus.head?{headerHeight:h}:{rowSizes:{...b.rowSizes,[focus.row!]:h}};
    hint("ارتفاع الصف "+h.toFixed(1)+" مم")
   }else{
    const k=Math.max(.15,(bottom-top+dy)/(bottom-top)),scale=(h:number)=>Math.max(2,Math.min(150,h*k));
    patch={w:Math.max(5,Math.min(100,b.w*(1+dx/(right-left)))),row:scale(b.row),headerHeight:scale(b.headerHeight),
     rowSizes:Object.fromEntries(Object.entries(b.rowSizes||{}).map(([i,h])=>[i,scale(h)]))};
    hint("عرض الجدول "+patch.w!.toFixed(1)+"%")
   }
  };
  if(["رسم","مسح","نطاق"].includes(kind))move(e);
  const clear=()=>{el.onpointermove=el.onpointerup=el.onpointercancel=null;hint("")};
  el.onpointermove=move;el.onpointercancel=clear;el.onpointerup=()=>{clear();if(patch)apply(patch)}
 }
 function handle(key:string,x:number,y:number,glyph:string){
  return <button aria-label={"تغيير حجم "+key} style={{position:"absolute",zIndex:14,left:px(x),top:py(y),transform:"translate(-50%,-50%)",touchAction:"none",width:23,height:23,padding:0,minHeight:0,border:"2px solid white",borderRadius:12,background:"#075fc9",color:"white",boxShadow:"0 1px 4px #16345c55",fontSize:15,lineHeight:1}}
    onClick={e=>e.stopPropagation()} onPointerDown={e=>begin(e,key)}>{glyph}</button>
 }
 if(mode)return <button aria-label={mode+" على الجدول"} onClick={e=>e.stopPropagation()} style={{position:"absolute",zIndex:16,left:px(left),top:py(top),width:px(right-left),height:py(bottom-top),touchAction:"none",background:"#0d94880a",outline:"1px dashed #0d9488",cursor:"crosshair"}} onPointerDown={e=>begin(e,mode)}/>;
 return <>
 {same.indexOf(focus)<same.length-1&&same.length===columns.length&&handle("عمود",focus.x,focus.y+focus.h/2,"↔")}
 {handle("صف",focus.x+focus.w/2,focus.y+focus.h,"↕")}
 {handle("الجدول",right,bottom,"↘")}
 </>
}
