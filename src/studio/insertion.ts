import {dimensions,type Design,type Block} from "./model";
import {tables,type Paper} from "./layout";

export function fitSheet(d:Design){
 const [width,height]=dimensions(d),inner=width-d.left-d.right;
 if(inner<=0)return d;
 return {...d,blocks:d.blocks.map(b=>{
  const w=Math.min(100,Math.max(1,b.w));
  const x=Math.max(-d.left,Math.min(b.x,width-d.left-inner*w/100));
  const h=["image","signature","logo","stamp"].includes(b.type)?Math.min(b.h,Math.max(1,height-d.top-d.bottom-d.head-Math.max(d.footer,d.pageNumbers?6:0))):b.h;
  return x===b.x&&w===b.w&&h===b.h?b:{...b,x,w,h}
 })};
}

// Absolute inserts belong to the visible sheet and must not advance the invoice cursor.
export function place(d:Design,p:Paper|undefined,index:number,b:Block){
 if(!p||tables.includes(b.type)||b.type==="break")return b;
 const [width,height]=dimensions(d),inner=width-d.left-d.right;
 const start=d.top+d.head,end=height-d.bottom-Math.max(d.footer,d.pageNumbers?6:0);
 const w=inner*b.w/100,h=Math.min(end-start,Math.max(b.h,b.type==="field"||b.type==="text"?b.size*.52+2*b.pad:0));
 const ys=[start,...new Set(p.boxes.map(q=>q.y+q.h+1))].sort((a,b)=>a-b);
 const xs=[width-d.right-w,d.left+(inner-w)/2,d.left,...p.boxes.map(q=>q.x-w-1)];
 const put=(x:number,y:number)=>({...b,x:x-d.left,y:y-d.top,placement:"free",repeat:"محددة",page:index+1});
 for(const y of ys)if(y>=start&&y+h<=end)for(const x of xs){
  if(x<d.left-.001||x+w>width-d.right+.001)continue;
  if(!p.boxes.some(q=>q.x<x+w&&q.x+q.w>x&&q.y<y+h&&q.y+q.h>y))return put(x,y)
 }
 return put(d.left+(inner-w)/2,Math.max(start,end-h))
}
