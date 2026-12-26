import type {Doc} from "./model";
import type {Paper} from "./layout";

export type PaperReturnSelection={eligible:ReadonlySet<string>;selected:ReadonlySet<string>;added?:ReadonlySet<string>;toggle:(id:string)=>void;disabled?:boolean;label?:string;tones?:ReadonlyMap<string,"green"|"red"|"purple">};
/** Real table cells from the active print layout. An overlay is never written to
 * the document model or the printed PDF; it only acts on the stable line id. */
export default function ReturnRowPicker({page,doc,selection}:{page:Paper;doc:Doc;selection:PaperReturnSelection}){
 const rows=new Map<string,{id:string;index:number;x:number;y:number;right:number;bottom:number}>();
 for(const cell of page.boxes){
  if(cell.b.type!=="table"||cell.head||cell.row==null||cell.row<0||cell.receipt)continue;
  const id=doc.lineStyles?.[cell.row]?.id;if(!id||!selection.eligible.has(id)&&!selection.tones?.has(id))continue;
  const key=cell.b.id+":"+cell.row+":"+cell.y;
  const row=rows.get(key);
  if(row){row.x=Math.min(row.x,cell.x);row.right=Math.max(row.right,cell.x+cell.w);row.bottom=Math.max(row.bottom,cell.y+cell.h)}
  else rows.set(key,{id,index:cell.row,x:cell.x,y:cell.y,right:cell.x+cell.w,bottom:cell.y+cell.h});
 }
 return <>{[...rows.entries()].map(([key,row])=>{
  const checked=selection.selected.has(row.id),added=selection.added?.has(row.id),enabled=selection.eligible.has(row.id),disabled=selection.disabled||!!added||!enabled;
  const tone=selection.tones?.get(row.id),shade=tone==="green"?"#059669":tone==="red"?"#dc2626":tone==="purple"?"#7c3aed":"#2563eb";
  const name=String(doc.rows[row.index]?.[0]??"");
  return <button type="button" key={key} aria-label={(selection.label||"تحديد للمرتجع")+" "+name+" · بند "+(row.index+1)}
   aria-pressed={checked||!!added} disabled={disabled} className="absolute z-10 no-print focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
   style={{left:row.x/page.width*100+"%",top:row.y/page.height*100+"%",width:(row.right-row.x)/page.width*100+"%",height:(row.bottom-row.y)/page.height*100+"%",border:checked||added||tone?"1.5px solid "+shade:"1px dashed #2563eb66",background:checked||added||tone?shade+"22":"transparent",pointerEvents:enabled?"auto":"none",borderRadius:2,padding:0,minHeight:0,minWidth:0}}
   onClick={()=>selection.toggle(row.id)}>{enabled&&<span aria-hidden="true" className="absolute right-0 top-0 grid h-4 w-4 place-items-center rounded-sm border border-blue-600 bg-white text-[10px] font-bold text-blue-700">{checked||added?"✓":""}</span>}</button>
 })}</>
}
