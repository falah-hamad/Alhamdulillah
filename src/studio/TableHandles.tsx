import {resizeRail} from "./railResize";
import {Move} from "lucide-react";
import {covers,nearest} from "./tableSelection";
import type {Region} from "./tableEditing";
import React from "react";
import type {Block} from "./model";
import type {Box,Paper} from "./layout";
import {resizeColumns,pattern,type Stroke} from "./tableEditing";

export default function TableHandles({b,paper,row,col,apply,pen,mode,hint,range,move,region,scope,resizing,previewSize}:{
 b:Block;paper:Paper;row:number;col:number;apply:(v:Partial<Block>)=>void;pen:Stroke;mode:string;
 hint:(v:string)=>void;range:(start:Box,end:Box,axis:string)=>void;move:(e:React.PointerEvent<HTMLButtonElement>)=>void;region:Region;scope:string;resizing:boolean;previewSize:(value?:Partial<Block>)=>void
}){
 const cells=paper.boxes.filter(q=>q.b.id===b.id&&q.index!=null);
 if(!cells.length)return null;
 const focus=cells.find(q=>q.row===row&&q.index===col)||cells[0];
 const same=cells.filter(q=>q.row===focus.row);
 const byRow=new Map<number,Box[]>();
 for(const q of cells){
  if(!byRow.has(q.row!))byRow.set(q.row!,[]);
  byRow.get(q.row!)!.push(q)
 }
 const lines=Array.from(byRow.values());
 const columns=lines.reduce((a,b)=>a.length>=b.length?a:b);
 const left=Math.min(...cells.map(c=>c.x)),right=Math.max(...cells.map(c=>c.x+c.w));
 const top=cells[0].y,bottom=Math.max(...cells.map(c=>c.y+c.h));
 const px=(x:number)=>x*100/paper.width+"%",py=(y:number)=>y*100/paper.height+"%";
 function begin(e:React.PointerEvent<HTMLButtonElement>,kind:string){
  e.stopPropagation();e.preventDefault();
  const el=e.currentTarget,rect=el.closest(".ps-paper")!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  const ratio=paper.width/rect.width;
  let patch:Partial<Block>|undefined;
  const touched=new Set<string>();
  const move=(ev:PointerEvent|React.PointerEvent)=>{
   const dx=(ev.clientX-e.clientX)*ratio,dy=(ev.clientY-e.clientY)*ratio;
   const x=(ev.clientX-rect.left)*ratio,y=(ev.clientY-rect.top)*ratio;
   if(kind==="رسم"||kind==="مسح"){
    const cell=cells.find(c=>x>=c.x&&x<=c.x+c.w&&y>=c.y&&y<=c.y+c.h);
    if(!cell)return;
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
  if(["رسم","مسح"].includes(kind))move(e);
  const clear=()=>{el.onpointermove=el.onpointerup=el.onpointercancel=null;hint("")};
  el.onpointermove=move;el.onpointercancel=clear;el.onpointerup=()=>{clear();if(patch)apply(patch)}
 }
 function handle(key:string,x:number,y:number,glyph:string){
  return <button aria-label={"تغيير حجم "+key} style={{position:"absolute",zIndex:14,left:px(x),top:py(y),transform:"translate(-50%,-50%)",touchAction:"none",width:23,height:23,padding:0,minHeight:0,border:"2px solid white",borderRadius:12,background:"#075fc9",color:"white",boxShadow:"0 1px 4px #16345c55",fontSize:15,lineHeight:1}}
    onClick={e=>e.stopPropagation()} onPointerDown={e=>begin(e,key)}>{glyph}</button>
 }
 const rows=lines.map(arr=>arr.reduce((a,b)=>a.h<=b.h?a:b));
 const selected=cells.filter(c=>covers(region,c));
 const active=selected.length?selected:[focus];
 const x1=Math.min(...active.map(c=>c.x)),x2=Math.max(...active.map(c=>c.x+c.w));
 const y1=Math.min(...active.map(c=>c.y)),y2=Math.max(...active.map(c=>c.y+c.h));
 const blue="#216dc3";
 const base:React.CSSProperties={WebkitTouchCallout:"none",position:"absolute",touchAction:"none",padding:0,minHeight:0,minWidth:0,margin:0,zIndex:12,border:"1px solid #b5c4d5",borderRadius:2,boxSizing:"border-box",userSelect:"none",lineHeight:1};
 function stretch(e:React.PointerEvent<HTMLButtonElement>,axis:string,anchor:Box,initial?:Box){
  if(!e.isPrimary)return;
  e.stopPropagation();e.preventDefault();
  const el=e.currentTarget,rect=el.closest(".ps-paper")!.getBoundingClientRect();
  el.setPointerCapture(e.pointerId);
  if(initial)range(anchor,initial,axis);
  const pool=axis==="عمود"?columns:axis==="صف"?rows:cells;
  let prev:Box|undefined;
  el.onpointermove=ev=>{
   if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3&&!prev)return;
   const next=nearest(pool,(ev.clientX-rect.left)*paper.width/rect.width,(ev.clientY-rect.top)*paper.height/rect.height,axis);
   if(next!==prev){prev=next;range(anchor,next,axis)}
  };
  el.onpointercancel=el.onlostpointercapture=el.onpointerup=()=>{el.onpointermove=el.onpointerup=el.onpointercancel=el.onlostpointercapture=null}
 }
 function resizeFromStrip(e:React.PointerEvent<HTMLButtonElement>,axis:string,target:Box){
  if(!e.isPrimary||e.button!==0)return;
  e.preventDefault();e.stopPropagation();
  const surface=e.currentTarget.closest(".ps-paper") as HTMLElement;
  if(surface.hasPointerCapture(e.pointerId))return;
  const rect=surface.getBoundingClientRect(),vertical=axis==="صف";
  surface.setPointerCapture(e.pointerId);
  // A captured touch can dispatch its click to the paper instead of the strip.
  const guard=(ev:MouseEvent)=>{if(ev.target===surface){ev.preventDefault();ev.stopPropagation()}};
  surface.addEventListener("click",guard,true);
  range(target,target,axis);
  const line=byRow.get(target.row!)||[];
  const start=vertical?e.clientY:e.clientX;
  const scale=vertical?paper.height/rect.height:paper.width/rect.width;
  let frame=0,pending:Partial<Block>|undefined,moved=false;
  const change=(ev:PointerEvent)=>{
   if(ev.pointerId!==e.pointerId)return;
   const distance=(vertical?ev.clientY:ev.clientX)-start;
   if(!moved&&Math.abs(distance)<3)return;
   moved=true;
   const result=resizeRail(b,columns,line,target,axis,distance*scale,Math.min(150,paper.height*.7));
   if(!result)return;
   pending=Math.abs(distance)<1?undefined:result.patch;
   hint((vertical?"ارتفاع الصف ":"عرض العمود ")+result.mm.toFixed(1)+" مم");
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;previewSize(pending)});
  };
  const stop=(ev:PointerEvent)=>{
   if(ev.pointerId!==e.pointerId)return;
   if(ev.type==="pointerup")change(ev);
   surface.removeEventListener("pointermove",change);
   surface.removeEventListener("pointerup",stop);
   surface.removeEventListener("pointercancel",stop);
   surface.removeEventListener("lostpointercapture",stop);
   setTimeout(()=>surface.removeEventListener("click",guard,true),0);
   cancelAnimationFrame(frame);
   previewSize(undefined);hint("");
   if(ev.type==="pointerup"&&pending)apply(pending)
  };
  surface.addEventListener("pointermove",change);
  surface.addEventListener("pointerup",stop);
  surface.addEventListener("pointercancel",stop);
  surface.addEventListener("lostpointercapture",stop);
 }
 function divider(q:Box,vertical:boolean){
  const axis=vertical?"صف":"عمود";
  const label=vertical?q.head?"ارتفاع رأس الجدول":"ارتفاع الصف "+(q.row!+1):"عرض العمود "+(q.pos!+1);
  const on=scope===axis&&covers(region,q);
  const next=columns[columns.indexOf(q)+1];
  const lastSelected=!vertical&&!!next&&next===columns.at(-1)&&scope==="عمود"&&covers(region,next);
  const active=on||lastSelected;
  if(!vertical&&columns.length>1&&!next)return null;
  const w=next?Math.min(q.w,next.w):q.w;
  return <button type="button" key={label} aria-label={"سحب لتغيير "+label}
    style={{...base,zIndex:17,border:0,background:"transparent",display:"grid",placeItems:"center",cursor:vertical?"row-resize":"col-resize",
     ...(vertical?{left:px(left),top:py(q.y+q.h),transform:"translate(calc(-100% - 4px),-50%)",width:22,height:"min(14px,"+py(q.h*.48)+")"}:
       {left:px(q.x+(columns.length===1?q.w:0)),top:py(top),transform:"translate(-50%,calc(-100% - 4px))",width:"min(18px,"+px(w*.48)+")",height:22})}}
    onPointerDown={e=>resizeFromStrip(e,axis,lastSelected?next!:q)}
    onClick={e=>e.stopPropagation()}>
    <span style={{pointerEvents:"none",background:active?"#005aa7":"#6782a1",boxShadow:"0 0 0 1px white",borderRadius:4,width:vertical?15:3,height:vertical?3:15}}/>
  </button>
 }
 function strip(q:Box,axis:string){
  const vertical=axis==="صف",on=scope===axis&&covers(region,q);
  const label=vertical?q.head?"تحديد صف العناوين":"تحديد الصف "+(q.row!+1):"تحديد العمود "+(q.pos!+1);
  return <button type="button" key={label} aria-label={label} aria-pressed={on} style={{...base,cursor:on?(vertical?"row-resize":"col-resize"):"pointer",background:on?blue:"#f8fafc",color:on?"#fff":"#8496ab",
    ...(vertical?{left:px(left),transform:"translateX(calc(-100% - 4px))",top:py(q.y),width:22,height:py(q.h)}:
    {left:px(q.x),top:py(top),transform:"translateY(calc(-100% - 4px))",width:px(q.w),height:22})}}
    onPointerDown={e=>on?resizeFromStrip(e,axis,q):stretch(e,axis,q,q)} onClick={e=>{e.stopPropagation();if(e.detail===0)range(q,q,axis)}}>
    {on&&<span style={{pointerEvents:"none",fontSize:13,fontWeight:700}}>{vertical?"↕":"↔"}</span>}
  </button>
 }
 function drop(start:boolean){
  const axis=scope==="صف"||scope==="عمود"?scope:"خلية";
  const ref=nearest(active,start?x1:x2,start?y2:y1,axis);
  const x=axis==="صف"?(start?x1:x2):(start?x2:x1),y=start?y1:y2;
  const rowAxis=axis==="صف";
  return <button type="button" aria-label={start?"سحب بداية التحديد":"سحب نهاية التحديد"}
    style={{...base,zIndex:15,top:axis==="عمود"&&start?"calc("+py(y)+" - 22px)":py(y),left:px(x),width:23,height:23,border:0,background:"transparent",
     transform:"translate("+(rowAxis?(start?"-100%":"0"):(start?"0":"-100%"))+","+(start?"-100%":"0")+")"}}
    onPointerDown={e=>stretch(e,axis,ref)} onClick={e=>e.stopPropagation()}>
    <span style={{display:"block",position:"absolute",width:17,height:17,background:"#00679d",boxShadow:"0 1px 3px #0002",
     borderRadius:rowAxis?(start?"50% 50% 0 50%":"0 50% 50% 50%"):(start?"50% 50% 50% 0":"50% 0 50% 50%"),
     ...(start?{bottom:0}:{top:0}),...(rowAxis===start?{right:0}:{left:0})}}/>
  </button>
 }
 if(mode)return <button aria-label={mode+" على الجدول"} onClick={e=>e.stopPropagation()} style={{...base,zIndex:16,left:px(left),top:py(top),width:px(right-left),height:py(bottom-top),background:"#0d94880a",outline:"1px dashed #0d9488",cursor:"crosshair"}} onPointerDown={e=>begin(e,mode)}/>;
 return <>
 {columns.map(c=>strip(c,"عمود"))}
 {rows.map(c=>strip(c,"صف"))}
 {columns.map(c=>divider(c,false))}
 {rows.map(c=>divider(c,true))}
 <div style={{...base,zIndex:10,pointerEvents:"none",left:px(x1),top:py(y1),width:px(x2-x1),height:py(y2-y1),background:"#2385cf25",border:"1px solid #1173bb"}}/>
 {scope!=="جدول"&&!resizing&&<>{drop(true)}{drop(false)}</>}
 {resizing&&<>
 {same.indexOf(focus)<same.length-1&&same.length===columns.length&&handle("عمود",focus.x,focus.y+focus.h/2,"↔")}
 {handle("صف",focus.x+focus.w/2,focus.y+focus.h,"↕")}
 {handle("الجدول",right,bottom,"↘")}
 </>}
 <button type="button" data-grid-grip="true" aria-label="تحديد الجدول بالكامل واسحبه للنقل" title="اضغط للتحديد واسحب للنقل" aria-pressed={scope==="جدول"}
  style={{...base,zIndex:19,left:px(left),top:py(top),transform:"translate(calc(-100% - 3px),calc(-100% - 3px))",width:25,height:25,display:"grid",placeItems:"center",borderRadius:5,background:scope==="جدول"?blue:"white",color:scope==="جدول"?"white":"#15569b",cursor:"move",boxShadow:"0 1px 3px #0002"}}
  onPointerDown={e=>{if(e.isPrimary){range(focus,focus,"جدول");move(e)}}}
  onClick={e=>{e.stopPropagation();if(!e.detail)range(focus,focus,"جدول")}}><Move size={20} strokeWidth={2.4}/></button>
 </>
}
