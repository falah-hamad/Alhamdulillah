import {column,type Block} from "./model";
import type {Box} from "./layout";
export type Region={r:number;t:number;c:number;l:number};
export type Stroke={color:string;size:number;style:string};
export type Rule=Region & Stroke & {edge:string;off:boolean};
export const edges=["الكل","بلا حدود","الخارجية","الداخلية","أفقية داخلية","عمودية داخلية","أعلى","أسفل","يمين","يسار","قطري صاعد","قطري نازل"];
export function pattern(b:Block,area:Region,edge:string,pen:Stroke,off=false){
 const rule={...area,...pen,edge,off:off||edge==="بلا حدود"};
 const history=(b.linesGrid||[]).filter(q=>!(q.r===area.r&&q.t===area.t&&q.c===area.c&&q.l===area.l&&(q.edge===edge||(edge==="الكل"&&!q.edge.startsWith("قطري")&&q.edge!=="بلا حدود")||edge==="بلا حدود")));
 return {linesGrid:[...history,rule]}
}
export function strokeFor(b:Block,row:number,pos:number,side:string,last:number,lastCol:number):Stroke|null{
 const horizontal=side==="أعلى"||side==="أسفل",diag=side.startsWith("قطري");
 const y=row+Number(side==="أسفل"),x=pos+Number(side==="يسار");
 for(let i=(b.linesGrid?.length||0)-1;i>=0;i--){
  const q=b.linesGrid[i],t=q.t===-2?last:q.t,l=q.l===-2?lastCol:q.l;
  if(y<q.r||y>t+Number(horizontal)||x<q.c||x>l+Number(!horizontal&&!diag))continue;
  const outer=horizontal?y===q.r||y===t+1:x===q.c||x===l+1;
  const which=horizontal?(y===q.r?"أعلى":"أسفل"):(x===q.c?"يمين":"يسار");
  const hit=diag?q.edge===side:q.edge==="الكل"||(outer?(q.edge==="الخارجية"||q.edge===which):
    q.edge==="الداخلية"||q.edge===(horizontal?"أفقية داخلية":"عمودية داخلية"));
  if(hit||q.edge==="بلا حدود")return q.off?null:q
 }
 if(diag||b.rules==="بدون"||b.rules==="أفقية"&&!horizontal||b.rules==="عمودية"&&horizontal)return null;
 return {color:b.stroke||"#bac6d3",size:b.line||.2,style:b.borderStyle}
}
export function drawBorders(ctx:CanvasRenderingContext2D,boxes:Box[]){
 const seen=new Set<string>();
 for(const z of boxes){
  if(z.index==null||z.row==null)continue;
  const {x,y,w,h,b,row}=z;
  const segments:[string,number,number,number,number][]=[
    ["أعلى",x,y,x+w,y],["أسفل",x,y+h,x+w,y+h],["يمين",x+w,y,x+w,y+h],["يسار",x,y,x,y+h],
    ["قطري صاعد",x,y+h,x+w,y],["قطري نازل",x,y,x+w,y+h]];
  for(const [side,x1,y1,x2,y2] of segments){
   const key=b.id+":"+[x1,y1,x2,y2].map(n=>n.toFixed(3)).join(":");
   if(seen.has(key))continue;
   const pen=strokeFor(b,side==="أسفل"?z.endRow??row:row,side==="يسار"?z.endPos??z.pos??z.index:z.pos??z.index,side,z.last??row,z.lastCol??z.index);
   if(!pen)continue;
   seen.add(key);ctx.save();ctx.globalAlpha=b.opacity;ctx.strokeStyle=pen.color;
   ctx.lineWidth=pen.style==="مزدوج"?pen.size/2:pen.size;
   ctx.setLineDash(pen.style==="متقطع"?[2,1]:pen.style==="منقط"?[.4,.8]:[]);
   const angle=Math.atan2(y2-y1,x2-x1);
   for(const d of pen.style==="مزدوج"?[-pen.size,pen.size]:[0]){
    const dx=-Math.sin(angle)*d,dy=Math.cos(angle)*d;
    ctx.beginPath();ctx.moveTo(x1+dx,y1+dy);ctx.lineTo(x2+dx,y2+dy);ctx.stroke()
   }
   ctx.restore()
  }
 }
}
export function resizeColumns(b:Block,ids:number[],pos:number,delta:number,width:number){
 const columns={...b.columns},weights=ids.map(i=>Math.max(.1,columns[i]?.width||1));
 const sum=weights.reduce((a,c)=>a+c,0),j=pos+1;
 if(!weights[j]||width<=0)return {};
 const minimum=Math.min(sum*4/width,(weights[pos]+weights[j])/2);
 const shift=Math.max(minimum-weights[pos],Math.min(weights[j]-minimum,delta*sum/width));
 weights[pos]+=shift;weights[j]-=shift;
 const factor=Math.max(1,.1/Math.min(...weights));
 ids.forEach((id,i)=>columns[id]={...column(),...columns[id],width:weights[i]*factor});
 return {columns}
}
export const styles=["#1e40af","#00685e","#374151","#9f1239","#6b21a8","#92400e"].flatMap((tone,i)=>
 ["بسيط","مخطط","ملون","محاسبي","داكن"].map((name,j)=>({
  name:name+" "+["أزرق","أخضر","رمادي","وردي","بنفسجي","ذهبي"][i],
  patch:{headColor:j===0?"#ffffff":tone,headTextColor:j===0?tone:"#ffffff",color:j===4?"#ffffff":"#17283a",
   bg:j===4?"#1e293b":"",stroke:tone,line:j===3?.45:.2,rules:["أفقية","بدون","كاملة","أفقية","كاملة"][j],
   stripes:j===1||j===2,stripeColor:tone+"18",borderStyle:"متصل",linesGrid:[] as Rule[]}
 })));
