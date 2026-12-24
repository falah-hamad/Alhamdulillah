import test from "node:test";
import assert from "node:assert/strict";
import {contexts,translate,resizeBox,bounds,units,handles} from "../src/studio/geometry";
import {layout} from "../src/studio/layout";
import {preset,sample,block,parseDesign,cellStyle} from "../src/studio/model";
import {officeTabs,labelOf} from "../src/studio/Commands";
import {tabs} from "../src/studio/tabs";
import type {SystemSettings} from "../src/types";

const ctx={font:"",measureText:(v:string)=>({width:v.length*1.5} as TextMetrics)};
const render=(d:ReturnType<typeof preset>)=>layout(d,sample(),{currency:"د.ع"} as SystemSettings,ctx).pages[0];
test("16 unique main tabs, contextual formats follow selection",()=>{
 assert.equal(new Set(officeTabs).size,16);
 assert.equal(officeTabs.reduce((n,t)=>n+tabs[t].length,0),119);
 assert.ok(tabs["التسديدات والأقساط"].includes("عرض التسديدات"));
 assert.ok(!officeTabs.map(labelOf).includes("التنسيق" as any));
 assert.deepEqual(contexts(undefined,0),[]);
 assert.deepEqual(contexts(block("text"),1),["تنسيق النص"]);
 assert.deepEqual(contexts(block("image"),2),["تنسيق العناصر المحددة"]);
 assert.ok(contexts(block("table"),1).includes("تنسيق الخلية"));
});
test("manual movement and numeric coordinates preserve locked and unselected items",()=>{
 const d=preset("sales","فارغ");
 const [a,b,c,e]=d.blocks=["a","b","c","d"].map(t=>({...block("text",t),w:35}));
 c.locked=true;
 const p=render(d),ids=[a.id,b.id,c.id];
 const before=bounds(p,[a.id])!;
 d.blocks=translate(d,p,ids,10,7).blocks;
 const q=render(parseDesign(JSON.stringify(d)));
 assert.equal(bounds(q,[a.id])!.x,before.x+10);
 assert.equal(bounds(q,[a.id])!.y,before.y+7);
 assert.equal(bounds(q,[b.id])!.y,bounds(p,[b.id])!.y+7);
 for(const x of [c,e])assert.deepEqual(bounds(q,[x.id]),bounds(p,[x.id]));
 assert.equal(translate(d,q,[a.id],2.3,3.7,2).blocks[0].x,12);
 assert.equal(units("%",210),2.1);assert.equal(units("cm",1),10);assert.equal(units("px",1)*96,25.4);
});
test("eight resize directions support aspect lock",()=>{
 const d=preset("sales","فارغ"),a={...block("image"),ratio:true,w:25,h:20};
 const rect={x:12,y:12,w:46.5,h:20};
 assert.equal(handles.length,8);
 for(const h of handles){
  const b=resizeBox(a,rect,d,h,3,4);
  assert.ok(Math.abs(b.w*1.86/b.h-rect.w/rect.h)<1e-7);assert.notEqual(b.w,a.w)
 }
});
test("cell formatting survives import, keeps row and column styles isolated",()=>{
 const d=preset("sales","فارغ"),t=block("table");d.blocks=[t];
 t.styles={"row:1":{...cellStyle(),color:"#334455"},"col:2":{...cellStyle(),size:15},"cell:1:2":{...cellStyle(),bg:"#00aa00"}};
 const p=render(parseDesign(JSON.stringify(d)));
 for(const q of p.boxes){
  assert.equal(q.b.color==="#334455",q.row===1);
  assert.equal(q.b.size===15,q.index===2);
  assert.equal(q.b.bg==="#00aa00",q.row===1&&q.index===2);
 }
 const moved=translate(d,p,[t.id],0,8);d.blocks=moved.blocks;
 assert.equal(bounds(render(d),[t.id])!.y,bounds(p,[t.id])!.y+8)
});
