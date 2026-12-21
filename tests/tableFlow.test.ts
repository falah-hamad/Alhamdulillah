import test from "node:test";
import assert from "node:assert/strict";
import {block,design,parseDesign,sample} from "../src/studio/model";
import {layout,tableEnds,attachBelow} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
const ctx={font:"",measureText:(s:string)=>({width:s.length*1.4} as TextMetrics)};
const render=(d:ReturnType<typeof design>,n:number)=>layout(d,sample(n),{} as SystemSettings,ctx).pages;
for(const sections of [false,true])test("old free totals and notes follow row count and wrap together, sections="+sections,()=>{
 const d=design(),table=block("table");d.sections=sections;d.blocks=[table];
 const y=tableEnds(render(d,3)).get(table.id)!.bottom-d.top+4;
 const sum={...block("totals","","free"),w:35,y};
 const note={...block("text","شروط البيع","free"),x:90,w:45,y,repeat:"محددة"};
 const img={...block("image","","free"),src:"data:image/png;base64,AA==",x:90,w:30,h:10,y:y+13};
 d.blocks=[note,table,img,sum];
 const saved=parseDesign(JSON.stringify(d));
 for(const n of [1,3,4,25,29,76,100,2]){
   const pages=render(saved,n),last=pages.at(-1)!;
   const end=tableEnds(pages).get(table.id)!;
   const first=(id:string)=>last.boxes.find(q=>q.b.id===id)!;
   const a=first(sum.id),b=first(note.id);
   assert.equal(a.y,b.y);assert.equal(first(img.id).y,b.y+13);
   assert.equal(pages.flatMap(p=>p.boxes).filter(q=>q.b.id===note.id).length,1);
   if(end.page===pages.length)assert.ok(Math.abs(a.y-end.bottom-4)<.01);
   for(const q of last.boxes)assert.ok(q.y+q.h<=last.footStart!+.001);
 }
});
test("explicit attachment measured on a live invoice, with a separate pinned caption",()=>{
 const d=design(),table=block("table");d.blocks=[table];
 const ends=tableEnds(render(d,6));
 const line=attachBelow(block("line","","free"),ends.get(table.id)!.bottom+5,1,ends);
 const fixed={...block("text","ثابت","free"),tableAnchor:"pinned",repeat:"محددة",y:180};
 d.blocks.push(line,fixed);
 for(const n of [1,6,80]){
  const pages=render(parseDesign(JSON.stringify(d)),n);
  assert.equal(pages[0].boxes.find(q=>q.b.id===fixed.id)!.y,192);
  const end=tableEnds(pages).get(table.id)!;
  assert.equal(pages[end.page-1].boxes.find(q=>q.b.id===line.id)!.y,end.bottom+5)
 }
});
test("long row text pushes an image, pinned elements and header stay in place",()=>{
 const d=design(),table=block("table");d.sections=true;
 const logo={...block("image","","free"),src:"data:image/png;base64,AA==",tableAnchor:table.id,tableOffset:3,h:10};
 const header={...block("text","header"),zone:"رأس الصفحة"};
 d.blocks=[header,table,logo];
 const doc=sample(2);doc.rows[0][0]="اسم الصنف ".repeat(50);
 const pages=layout(d,doc,{} as SystemSettings,ctx).pages;
 const end=tableEnds(pages).get(table.id)!;
 assert.ok(end.bottom>tableEnds(render(d,2)).get(table.id)!.bottom);
 assert.equal(pages[0].boxes.find(q=>q.b.id===logo.id)!.y,end.bottom+3);
 assert.equal(pages[0].boxes.find(q=>q.b.id===header.id)!.y,d.top);
});
