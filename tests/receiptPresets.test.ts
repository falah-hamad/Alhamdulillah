import test from "node:test";
import assert from "node:assert/strict";
import {applyReceiptPreset,receiptPresets} from "../src/studio/receiptPresets";
import {defaultReceiptDesign,editReceiptText,toggleReceiptField} from "../src/studio/receiptDesign";
import {preset,parseDesign,sample} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import type {SystemSettings} from "../src/types";
const settings={currency:"د.ع",companyName:"اختبار"} as SystemSettings;
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.1} as TextMetrics)};
test("eight distinct ready-made receipt styles preserve actual field selection and saved free positions",()=>{
 const d=preset("sheets");d.settlementFields="المسدّد|المتبقي بعد التسديد|تاريخ التسديد|المتبقي قبل التسديد";
 let r=defaultReceiptDesign(d);
 r=editReceiptText(r,"المسدّد","value",{x:15,y:31,w:35,h:9,size:15});
 r=toggleReceiptField(r,"تاريخ التسديد",false,d);r.showLabels=false;
 const initial=JSON.stringify(r),keys=r.fields.map(f=>f.key),labels=r.fields.map(f=>f.label);
 const signatures=new Set<string>();
 for(const style of receiptPresets){
  const applied=applyReceiptPreset(r,style.id);
  assert.deepEqual(applied.fields.map(f=>f.key),keys);assert.deepEqual(applied.fields.map(f=>f.label),labels);
  assert.deepEqual(applied.hiddenFields,r.hiddenFields);assert.equal(applied.showLabels,false);
  const v=applied.fields.find(f=>f.key==="المسدّد")!.valueStyle;
  assert.deepEqual([v.x,v.y,v.w,v.h],[15,31,35,9]);
  assert.equal(applyReceiptPreset(r,"invalid"),r);
  signatures.add([applied.bg,applied.mode,applied.lineColor,applied.radius,v.color].join("|"));
  const reloaded=parseDesign(JSON.stringify({...d,settlementDisplay:true,settlementDesign:applied}));
  assert.deepEqual(reloaded.settlementDesign,applied);
 }
 assert.equal(signatures.size,8);assert.equal(JSON.stringify(r),initial);
});
test("all presets render selectable receipt amounts at the recorded position on A4 and narrow paper",()=>{
 for(const width of [210,58])for(const style of receiptPresets){
  const d=preset("sheets");d.width=width;d.left=d.right=3;d.settlementDisplay=true;d.settlementFields="المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد";
  d.blocks=d.blocks.filter(b=>b.type==="table");d.blocks[0].size=8;
  d.settlementDesign=applyReceiptPreset(defaultReceiptDesign(d),style.id);
  const doc=sample(3);doc.settlementTimeline={lines:[{index:0,id:"a",amount:100000},{index:1,id:"b",amount:30000},{index:2,id:"c",amount:500}],receipts:[{id:"p1",amount:50000,ledgerAfterRowId:"a"},{id:"p2",amount:20000,ledgerAfterRowId:"b"}],net:130500,paid:70000,discount:0};
  const before=JSON.stringify(doc),pages=layout(d,doc,settings,ctx).pages;
  const boxes=pages.flatMap(p=>p.boxes);
  const order=boxes.filter(q=>q.b.type==="table"&&q.index===0&&!q.head||q.receipt?.field==="المسدّد"&&q.receipt.part==="value").map(q=>q.receipt?q.lines.join("").replace(/\s/g,""):q.row);
  assert.deepEqual(order,[0,"50,000د.ع",1,"20,000د.ع",2],style.id);
  assert.ok(pages.every(p=>p.boxes.every(q=>q.x+q.w<=p.width+.01&&q.y+q.h<=p.height+.01)));
  assert.equal(JSON.stringify(doc),before);
 }
});
