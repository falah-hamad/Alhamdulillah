import type {Box} from "./layout";
import type {Block} from "./model";
import {resizeColumns} from "./tableEditing";

export function resizeRail(b:Block,columns:Box[],line:Box[],target:Box,axis:string,delta:number,maxHeight:number):{patch:Partial<Block>;mm:number;edge:number}|undefined{
 if(axis==="صف"){
  const minimum=Math.max(2,...line.filter(c=>c.endRow==null||c.endRow===c.row).map(c=>
    c.lines.length*c.b.size*25.4/72*c.b.spacing+2*c.b.pad));
  const h=Math.max(minimum,Math.min(maxHeight,target.h+delta));
  const patch:Partial<Block>=target.head?{headerHeight:h}:{rowSizes:{...b.rowSizes,[target.row!]:h}};
  return {patch,mm:h,edge:target.y+h};
 }
 const width=columns.reduce((n,c)=>n+c.w,0);
 const pos=columns.indexOf(target);
 if(pos<0||width<=0)return;
 if(columns.length===1){
  const w=Math.min(100,Math.max(5,b.w*(width+delta)/width));
  const mm=w*width/b.w;
  return {patch:{w},mm,edge:target.x+mm};
 }
 // RTL columns grow to the left, except the last column which shares its right edge.
 const last=pos===columns.length-1;
 const patch=resizeColumns(b,columns.map(c=>c.index!),last?pos-1:pos,-delta,width);
 const weights=patch.columns;
 if(!weights)return;
 const mm=width*weights[target.index!].width/columns.reduce((n,c)=>n+weights[c.index!].width,0);
 return {patch,mm,edge:last?target.x+mm:target.x+target.w-mm};
}
