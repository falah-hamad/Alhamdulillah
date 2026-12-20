import test from "node:test";
import assert from "node:assert/strict";
import {block,design,parseDesign,sample} from "../src/studio/model";
import {place,fitSheet} from "../src/studio/insertion";
import {layout} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
const render=(d:ReturnType<typeof design>)=>layout(d,sample(),{companyPhone:"07749882422"} as SystemSettings,ctx);
test("old offsets and wide tables fit before and after save",()=>{
 const d=design();d.blocks=[{...block("table"),x:18},{...block("text","x"),x:-70}];
 for(const v of [d,parseDesign(JSON.stringify(fitSheet(d)))]){
  const r=render(v);assert.deepEqual(r.warnings,[]);
  assert.ok(r.pages[0].boxes.every(b=>b.x>=-.001&&b.x+b.w<=210.001))
 }
});
test("insert phone on current full sheet without moving invoice flow",()=>{
 const d=design();d.blocks=[{...block("rect"),h:263},block("break"),block("text","second")];
 const initial=render(d);
 for(const index of [0,1]){
  const b=place(d,initial.pages[index],index,{...block("field","هاتف المؤسسة"),w:65});
  d.blocks.push(b);
  const r=render(parseDesign(JSON.stringify(d)));assert.equal(r.pages.length,2);
  assert.equal(r.pages[index].boxes.find(q=>q.b.id===b.id)?.lines[0],"07749882422");
  assert.ok(!r.pages[1-index].boxes.some(q=>q.b.id===b.id))
 }
});
test("pasted image stays inside thermal page and uses free space",()=>{
 const d=design();d.width=58;d.height=100;d.auto=true;d.blocks=[block("text","top")];
 const first=render(d).pages[0];
 const image=place(d,first,0,{...block("image"),src:"data:image/png;base64,AA==",w:35,h:25});
 d.blocks.push(image);
 const r=render(d);assert.equal(r.pages.length,1);assert.deepEqual(r.warnings,[]);
 const q=r.pages[0].boxes.at(-1)!;assert.ok(q.y>=d.top+10&&q.y+q.h<=r.pages[0].height);
});
test("large portrait and panorama images resize without zero canvas dimensions",async()=>{
 const {readImage}=await import("../src/studio/paint");
 const canvas={width:0,height:0,getContext:()=>({drawImage(){}}),toDataURL:()=>"data:image/webp;base64,AAAA"};
 const old=Object.getOwnPropertyDescriptors(globalThis);
 try{
  Object.assign(globalThis,{document:{createElement:()=>canvas}});
  for(const [width,height] of [[1,6000],[6000,1],[8,9],[8000,6000]]){
   Object.assign(globalThis,{createImageBitmap:async()=>({width,height,close(){}})});
   await readImage(new Blob([new Uint8Array(8000001)]));
   assert.ok(canvas.width>=1&&canvas.height>=1&&Math.max(canvas.width,canvas.height)<=1400)
  }
 }finally{
  for(const k of ["document","createImageBitmap"])if(old[k])Object.defineProperty(globalThis,k,old[k]);else Reflect.deleteProperty(globalThis,k)
 }
});
