import {test} from "node:test";
import assert from "node:assert/strict";
import {block,preset,sample} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import {resizeRail} from "../src/studio/railResize";
import type {SystemSettings} from "../src/types";
const design=preset("sales"),b=block("table");
design.blocks=[b];
const render=()=>layout(design,sample(3),{} as SystemSettings,{font:"",measureText:v=>({width:v.length} as TextMetrics)}).pages[0].boxes;
const cells=render(),cols=cells.filter(c=>c.head),line=cells.filter(c=>c.row===1);
test("top rail grows RTL column to the left while keeping table width",()=>{
 const result=resizeRail(b,cols,cols,cols[1],"عمود",-7,100)!;
 assert.ok(Math.abs(result.mm-(cols[1].w+7))<1e-8);
 const weights=Object.values(result.patch.columns!).map(c=>c.width);
 assert.equal(weights[0],weights[3]);assert.equal(weights.reduce((a,c)=>a+c,0),4);
 assert.deepEqual(b.columns,{});
});
test("last column expands from its inner edge and cannot invert",()=>{
 const q=cols.at(-1)!;
 assert.ok(Math.abs(resizeRail(b,cols,cols,q,"عمود",6,100)!.mm-(q.w+6))<1e-8);
 assert.ok(resizeRail(b,cols,cols,q,"عمود",-300,100)!.mm>=3.99)
});
test("row height affects only its row, with a floor for wrapped text",()=>{
 const r=resizeRail(b,cols,line,line[0],"صف",9,100)!;
 assert.deepEqual(r.patch.rowSizes,{"1":line[0].h+9});
 const h=resizeRail(b,cols,line,line[0],"صف",-300,100)!.mm;
 assert.ok(h>2&&h<=line[0].h)
});
test("header and single column use their own dimensions",()=>{
 assert.deepEqual(resizeRail(b,cols,cols,cols[0],"صف",4,100)!.patch,{headerHeight:cols[0].h+4});
 assert.equal(resizeRail(b,[cols[0]],cols,cols[0],"عمود",-cols[0].w/2,100)!.patch.w,50)
});
