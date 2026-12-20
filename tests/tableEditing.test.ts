import test from "node:test";
import assert from "node:assert/strict";
import {pattern,strokeFor,resizeColumns,styles,drawBorders} from "../src/studio/tableEditing";
import {block,preset,sample,parseDesign} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
const pen={style:"مزدوج",color:"#e04028",size:.45};
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
test("individual RTL dividers erase from both sides and restore with a new pen",()=>{
 const b=block("table"),region={c:0,l:0,r:1,t:1};
 Object.assign(b,pattern(b,region,"يسار",pen,true));
 assert.equal(strokeFor(b,1,0,"يسار",6,3),null);
 assert.equal(strokeFor(b,1,1,"يمين",6,3),null);
 assert.ok(strokeFor(b,2,1,"يمين",6,3));
 Object.assign(b,pattern(b,region,"يسار",pen));
 assert.equal(strokeFor(b,1,1,"يمين",6,3)?.color,pen.color);
});
test("outline follows dynamic rows, without internal lines",()=>{
 const b=block("table"),area={c:0,l:-2,r:-1,t:-2};
 Object.assign(b,pattern(b,area,"بلا حدود",pen));
 Object.assign(b,pattern(b,area,"الخارجية",pen));
 for(const n of [1,48]){
  assert.equal(strokeFor(b,n,2,"أسفل",n,3)?.size,.45);
  assert.equal(strokeFor(b,n,2,"أعلى",n,3),null);
  assert.equal(strokeFor(b,n,2,"يمين",n,3),null);
 }
});
test("column drag keeps total width, does not change adjacent data, styles round trip",()=>{
 const b=block("table"),d=preset("sales");d.blocks=[b];
 const weights=resizeColumns(b,[0,1,2,3],1,10,160).columns!;
 assert.deepEqual(Object.values(weights).map(v=>v.width),[1,1.25,.75,1]);
 Object.assign(b,{columns:weights,rowSizes:{"1":23}},pattern(b,{c:1,l:1,r:1,t:1},"قطري نازل",pen));
 const design=parseDesign(JSON.stringify(d)),doc=sample(4),raw=JSON.stringify(doc);
 const cells=layout(design,doc,{} as SystemSettings,ctx).pages[0].boxes;
 assert.equal(cells.find(c=>c.row===1)?.h,23);
 assert.equal(strokeFor(design.blocks[0],1,1,"قطري نازل",3,3)?.size,.45);
 assert.equal(JSON.stringify(doc),raw);assert.equal(styles.length,30)
});
test("custom rectangular merge can be reversed without losing values",()=>{
 const d=preset("sales"),b=block("custom","A|B|C\na|b|c\nd|e|f");d.blocks=[b];b.merge="1,1,2,2";
 const render=()=>layout(d,sample(),{} as SystemSettings,ctx).pages[0].boxes;
 const merged=render();assert.equal(merged.length,6);assert.equal(merged[3].lines.join(" "),"a b d e");
 b.merge="";assert.equal(render().length,9);
});
test("a two by two grid draws twelve unique segments and no guides",()=>{
 const d=preset("sales"),b=block("custom","A|B\na|b");d.blocks=[b];
 let strokes=0;const canvas=new Proxy({stroke:()=>strokes++},{get:(o,k)=>o[k as keyof typeof o]||(()=>{})}) as unknown as CanvasRenderingContext2D;
 const render=()=>drawBorders(canvas,layout(d,sample(),{} as SystemSettings,ctx).pages[0].boxes);
 render();assert.equal(strokes,12);b.rules="بدون";render();assert.equal(strokes,12)
});
