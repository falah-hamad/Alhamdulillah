import {test} from "node:test";
import assert from "node:assert/strict";
import {selectCells,covers,nearest,selectionKeys} from "../src/studio/tableSelection";
import {layout} from "../src/studio/layout";
import {block,preset,sample} from "../src/studio/model";
import {translate} from "../src/studio/geometry";
import type {SystemSettings} from "../src/types";
const d=preset("sales"),b=block("table");
b.w=70;d.blocks=[b];
const page=layout(d,sample(3),{} as SystemSettings,{font:"",measureText:t=>({width:t.length} as TextMetrics)}).pages[0];
const cells=page.boxes;
test("row strip selects one entire row or consecutive rows",()=>{
 const s=selectCells(cells[4],cells[8],"صف",-1);
 assert.equal(cells.filter(z=>covers(s,z)).length,8);
 assert.deepEqual(selectionKeys(cells,s,"صف"),["row:0","row:1"]);
 assert.equal(nearest(cells,0,cells[8].y+1,"صف").row,1)
});
test("column strip selects right-to-left data columns including header",()=>{
 const s=selectCells(cells[2],cells[1],"عمود",-1);
 assert.deepEqual(selectionKeys(cells,s,"عمود"),["col:1","col:2"]);
 assert.equal(cells.filter(z=>covers(s,z)).length,8);
 assert.equal(nearest(cells,cells[2].x+1,0,"عمود").index,2)
});
test("selection ends can cross and include only cells inside rectangle",()=>{
 const s=selectCells(cells[10],cells[5],"خلية",-1);
 assert.deepEqual(selectionKeys(cells,s,"نطاق"),["cell:0:1","cell:0:2","cell:1:1","cell:1:2"]);
 assert.deepEqual(s,selectCells(cells[5],cells[10],"خلية",-1))
});
test("corner grip covers the entire table and translates it without resizing",()=>{
 const all=selectCells(cells[3],cells[3],"جدول",-1);
 assert.ok(cells.every(z=>covers(all,z)));
 const moved=translate(d,page,[b.id],7,10).blocks[0];
 assert.equal(moved.w,b.w);assert.equal(moved.x,b.x+7);assert.equal(moved.y,cells[0].y-d.top+10);
 assert.equal(moved.placement,"free");assert.equal(b.placement,"flow")
});
