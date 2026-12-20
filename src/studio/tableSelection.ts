import type {Box} from "./layout";
import type {Region} from "./tableEditing";

export function selectCells(a:Box,b:Box,axis:string,first:number):Region{
 const across=axis==="صف"||axis==="جدول",down=axis==="عمود"||axis==="جدول";
 return {r:down?first:Math.min(a.row!,b.row!),t:down?-2:Math.max(a.endRow??a.row!,b.endRow??b.row!),
  c:across?0:Math.min(a.pos!,b.pos!),l:across?-2:Math.max(a.endPos??a.pos!,b.endPos??b.pos!)};
}
export function covers(s:Region,b:Box){
 return (b.endPos??b.pos!)>=s.c&&(s.l===-2||b.pos!<=s.l)&&(b.endRow??b.row!)>=s.r&&(s.t===-2||b.row!<=s.t)
}
export function nearest(cells:Box[],x:number,y:number,axis:string){
 let best=cells[0],distance=Infinity;
 for(const c of cells){
  const dx=axis==="صف"?0:Math.max(0,c.x-x,x-c.x-c.w);
  const dy=axis==="عمود"?0:Math.max(0,c.y-y,y-c.y-c.h);
  if(dx+dy<distance){distance=dx+dy;best=c;if(!distance)break}
 }
 return best
}
export function selectionKeys(cells:Box[],area:Region,scope:string){
 return Array.from(new Set(cells.filter(c=>covers(area,c)).map(c=>
  scope==="صف"?"row:"+c.row:scope==="عمود"?"col:"+c.index:"cell:"+c.row+":"+c.index)))
}
