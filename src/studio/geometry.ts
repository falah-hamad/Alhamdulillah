import {areaOf,numberSpace,zones} from "./zones";
import type {Block,Design} from "./model";
import type {Paper} from "./layout";

export type Rect={angle?:number;x:number;y:number;w:number;h:number};
export const handles=["nw","n","ne","e","se","s","sw","w"] as const;
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
export const axes=(r:Rect)=>[[r.x,r.x+r.w/2,r.x+r.w],[r.y,r.y+r.h/2,r.y+r.h]];
export function bounds(page:Paper,ids:string[]):Rect|undefined{
 const cells=page.boxes.filter(q=>ids.includes(q.b.id));
 if(!cells.length)return;
 let x=Infinity,y=Infinity,r=0,b=0;
 for(const c of cells){x=Math.min(c.x,x);y=Math.min(c.y,y);r=Math.max(r,c.x+c.w);b=Math.max(b,c.y+c.h)}
 return {x,y,w:r-x,h:b-y}
}
export function translate(d:Design,page:Paper,ids:string[],dx:number,dy:number,grid=0,smart=0){
 const active=d.blocks.filter(a=>ids.includes(a.id)&&!a.locked).map(a=>a.id);
 const box=bounds(page,active),guides:number[]=[];
 if(!box)return {blocks:d.blocks,guides};
 const points=axes(box);
 const candidates=axes({x:d.left,y:d.top,w:page.width-d.left-d.right,h:page.height-d.top-d.bottom});
 if(smart){
  for(const c of page.boxes){
   if(active.includes(c.b.id))continue;
   axes(c).forEach((v,i)=>candidates[i].push(...v))
  }
 }
 const delta=[dx,dy].map((v,i)=>{
  const start=points[i][0];
  if(grid&&v)v=Math.round((start+v)/grid)*grid-start;
  let best=smart,shift=0;
  if(smart&&v)for(const p of points[i])for(const q of candidates[i]){
   const dist=q-p-v;
   if(Math.abs(dist)<best){guides[i]=q;best=Math.abs(dist);shift=dist}
  }
  return clamp(v+shift,-start,(i?page.height:page.width)-points[i][2])
 });
 const blocks=d.blocks.map(a=>{
  if(!active.includes(a.id))return a;
  const r=bounds(page,[a.id]);if(!r)return a;
  const x=a.x+delta[0];
  if(!delta[1])return {...a,x};
  if(d.sections&&areaOf(a)===zones[2])return {...a,x,y:Math.max(0,page.height-d.bottom-numberSpace(d)-r.y-r.h-delta[1]),placement:"footer"};
  if(a.placement==="footer")return {...a,x,y:a.y-delta[1]};
  return {...a,x,y:r.y+delta[1]-d.top,placement:a.placement==="fixed"?"fixed":"free"}
 });
 return {blocks,guides}
}
export function resizeBox(b:Block,box:Rect,d:Design,handle:string,dx:number,dy:number,pageHeight=d.landscape?d.width:d.height){
 const radians=b.angle*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
 const hx=handle.includes("w")?-1:handle.includes("e")?1:0;
 const hy=handle.includes("n")?-1:handle.includes("s")?1:0;
 const width=(d.landscape?d.height:d.width)-d.left-d.right;
 let w=clamp(box.w+hx*(dx*c+dy*s),width/100,width),h=clamp(box.h+hy*(dy*c-dx*s),1,1500);
 if(b.ratio){
  const k=clamp(!hx||hy&&Math.abs(h/box.h-1)>Math.abs(w/box.w-1)?h/box.h:w/box.w,
   Math.max(width/100/box.w,1/box.h),Math.min(width/box.w,1500/box.h));
  w=box.w*k;h=box.h*k
 }
 const mx=(w-box.w)*hx/2,my=(h-box.h)*hy/2;
 const x=b.x+mx*c-my*s-(w-box.w)/2,y=box.y+my*c+mx*s-(h-box.h)/2;
 if(d.sections&&areaOf(b)===zones[2])return {...b,x,w:clamp(100*w/width,1,100),h,
  placement:"footer",y:Math.max(0,pageHeight-d.bottom-numberSpace(d)-y-h)};
 const footer=b.placement==="footer";
 return {...b,x,w:clamp(100*w/width,1,100),h,
  y:footer?b.y+box.y-y+box.h-h:y-d.top,
  placement:b.placement==="flow"&&Math.abs(y-box.y)>.001?"free":b.placement}
}
export function units(unit:string,total:number){
 return ({mm:1,cm:10,inch:25.4,px:25.4/96,"%":total/100} as Record<string,number>)[unit]||1
}
export function contexts(b:Block|undefined,count:number){
 if(!b)return [];
 if(count>1)return ["تنسيق العناصر المحددة"];
 const names:Record<string,string>={text:"النص",field:"الحقل",image:"الصورة",logo:"الشعار",stamp:"الختم",signature:"التوقيع",line:"الخط",arrow:"السهم",ellipse:"الشكل",rect:"الشكل",qr:"رمز QR",barcode:"الباركود",break:"فاصل الصفحة"};
 if(names[b.type])return ["تنسيق "+names[b.type]];
 return [...(b.type==="totals"?["تنسيق الإجماليات"]:[]),"تصميم الجدول","تخطيط الجدول","تنسيق الخلية","تنسيق الصف","تنسيق العمود"]
}
