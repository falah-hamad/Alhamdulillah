import test from "node:test";
import assert from "node:assert/strict";
import {layout, tableEnds} from "../src/studio/layout";
import {preset,sample,parseDesign} from "../src/studio/model";
import {defaultReceiptDesign,editReceiptText,normalizeReceiptDesign,reorderReceipt,toggleReceiptField,receiptModes,type ReceiptDesign} from "../src/studio/receiptDesign";
import {usedFonts} from "../src/studio/invoiceFonts";
import type {SystemSettings} from "../src/types";
const settings={currency:"د.ع",companyName:"متجر الاختبار"} as SystemSettings;
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.15} as TextMetrics)};
function example(){
 const d=preset("sheets");
 d.settlementDisplay=true;d.settlementFields="المتبقي قبل التسديد|المسدّد|المتبقي بعد التسديد";
 d.settlementDesign=defaultReceiptDesign(d);
 const doc=sample(4);
 doc.settlementTimeline={lines:[{index:0,amount:24000,at:"2026-12-01"},{index:1,amount:24000,at:"2026-12-02"},{index:2,amount:24000,at:"2026-12-04"},{index:3,amount:24000,at:"2026-12-05"}],
 receipts:[{id:"b",amount:20000,date:"2026-12-06",method:"نقداً"},{id:"a",amount:12000,date:"2026-12-03",method:"بطاقة"},{id:"void",amount:10,date:"2026-12-02",cancelledAt:"2026-12-04"}],net:96000,paid:32000,discount:0};
 doc.totals=[["الإجمالي",96000],["المسدّد",32000],["المتبقي",64000]];
 return {d,doc}
}
test("nested receipt design round trips; legacy layouts stay unchanged",()=>{
 const {d}=example();
 d.settlementDesign=editReceiptText(d.settlementDesign!,"المسدّد","value",{size:17,font:"Amiri",bold:false,color:"#123456"});
 assert.deepEqual(parseDesign(JSON.stringify(d)),d);
 assert.ok(usedFonts(d).includes("Amiri"));
 const legacy=JSON.parse(JSON.stringify(d));delete legacy.settlementDesign;
 assert.equal(parseDesign(JSON.stringify(legacy)).settlementDesign,null);
});
test("mode changes are presentation only; each receipt has real independently selectable values",()=>{
 const {d,doc}=example(),before=JSON.stringify(doc);
 for(const mode of receiptModes){
  d.settlementDesign={...d.settlementDesign!,mode};
  const result=layout(d,doc,settings,ctx),boxes=result.pages.flatMap(p=>p.boxes);
  const paid=boxes.filter(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value");
  assert.deepEqual(paid.map(q=>q.lines.join("")),["12,000 د.ع","20,000 د.ع"]);
  assert.deepEqual(boxes.filter(q=>q.receipt?.field==="المتبقي بعد التسديد"&&q.receipt.part==="value").map(q=>q.lines.join("")),["36,000 د.ع","64,000 د.ع"]);
  assert.deepEqual(boxes.filter(q=>q.b.type==="table"&&q.index===0&&!q.head).map(q=>q.row),[0,1,2,3]);
  assert.equal(JSON.stringify(doc),before);
  assert.ok(result.pages.every(p=>p.boxes.every(q=>q.x>=-.001&&q.x+q.w<=p.width+.001&&q.y+q.h<=p.height+.001)));
  assert.equal(boxes.filter(q=>q.b.type==="payments").length,0);
 }
});
test("reorder fields, add optional metadata and hide headings without deleting the receipt",()=>{
 const {d,doc}=example();let r=d.settlementDesign!;
 r=reorderReceipt(r,"المسدّد",-1);
 r=toggleReceiptField(r,"تاريخ التسديد",true,d);
 r=toggleReceiptField(r,"طريقة التسديد",true,d);
 r=toggleReceiptField(r,"الخصم",true,d);
 d.settlementDesign={...r,showLabels:false};
 const b=layout(d,doc,settings,ctx).pages.flatMap(p=>p.boxes);
 assert.equal(b.filter(q=>q.receipt?.part==="label").length,0);
 assert.equal(b.filter(q=>q.receipt?.part==="value")[0].receipt?.field,"المسدّد");
 assert.ok(b.some(q=>q.receipt?.field==="تاريخ التسديد"&&q.lines.join("").includes("2026-12-03")));
 assert.ok(b.some(q=>q.receipt?.field==="طريقة التسديد"&&q.lines.join("")==="بطاقة"));
 assert.ok(b.some(q=>q.receipt?.field==="الخصم"&&q.lines.join("").includes("0")));
});
test("vertical column widths, row height, each part's font/label and boundaries are independent",()=>{
 const {d,doc}=example();let r={...d.settlementDesign!,labelWidth:24,outer:false,horizontal:true,vertical:true};
 r=editReceiptText(r,"المسدّد","value",{size:16,font:"Amiri",color:"#aa0000",align:"left",bold:false});
 r.fields=r.fields.map(f=>f.key==="المسدّد"?{...f,label:"واصل",rowHeight:19}:f);
 d.settlementDesign=r;
 const b=layout(d,doc,settings,ctx).pages.flatMap(p=>p.boxes);
 const a=b.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="label")!,v=b.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value")!;
 assert.equal(a.lines.join(""),"واصل");
 assert.equal(v.b.font,"Amiri");assert.equal(v.b.size,16);assert.equal(v.b.bold,false);assert.equal(v.b.color,"#aa0000");assert.notEqual(a.b.size,16);
 assert.equal(v.h,19);assert.equal(a.h,19);assert.ok(Math.abs(a.w/(a.w+v.w)-.24)<.001);
 assert.ok(v.b.edges.includes("يمين"));assert.ok(v.b.edges.includes("أسفل"));
 assert.equal(b.find(q=>q.receipt?.part==="background")?.b.stroke,"#00000000");
});
test("free composition positions labels and values over repeatable image/shape and extends the table boundary",()=>{
 const {d,doc}=example();let r:ReceiptDesign={...d.settlementDesign!,mode:"تصميم حر" as const,image:"data:image/png;base64,AAAA",shape:"بيضاوي" as const,height:50};
 r=editReceiptText(r,"المسدّد","value",{x:20,y:30,w:35,h:12});
 d.settlementDesign=r;
 const pages=layout(d,doc,settings,ctx).pages,b=pages.flatMap(p=>p.boxes);
 const groups=b.filter(q=>q.receipt?.part==="background"&&q.b.type==="ellipse");
 assert.equal(groups.length,2);assert.equal(b.filter(q=>q.receipt&&q.b.type==="image").length,2);
 const v=b.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value")!,g=groups[0];
 assert.equal(v.y,g.y+r.padding+30);assert.ok(Math.abs(v.x-(g.x+r.padding+(g.w-2*r.padding)*.2))<.001);
 assert.equal(v.h,12);
 const ends=tableEnds(pages);
 const last=groups.at(-1)!;assert.ok(ends.get(last.b.id)!.bottom>=last.y+last.h);
});
test("horizontal weighted columns change only relative column geometry",()=>{
 const {d,doc}=example();const r={...d.settlementDesign!,mode:"جدول أفقي" as const,columns:3};
 r.fields=r.fields.map(f=>({...f,weight:f.key==="المسدّد"?3:1}));
 d.settlementDesign=r;
 const rows=layout(d,doc,settings,ctx).pages.flatMap(p=>p.boxes);
 const a=rows.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value")!;
 const b=rows.find(q=>q.receipt?.field==="المتبقي بعد التسديد"&&q.receipt.part==="value")!;
 assert.ok(Math.abs(a.w/b.w-3)<.001);assert.equal(a.y,b.y);
});
test("narrow thermal, long receipt notes, page boundaries and no duplicate source values",()=>{
 const {d,doc}=example();
 d.width=58;d.height=140;d.left=d.right=3;d.top=d.bottom=3;d.head=0;d.footer=2;
 d.blocks=d.blocks.filter(b=>b.type==="table");d.blocks[0].row=5;d.blocks[0].size=7;
 d.settlementDesign=toggleReceiptField(d.settlementDesign!,"ملاحظات التسديد",true,d);
 doc.settlementTimeline!.receipts[1].notes="ملاحظة طويلة ".repeat(180);
 for(const mode of ["جدول عمودي","جدول أفقي","بطاقات"] as const){
  d.settlementDesign={...d.settlementDesign!,mode,columns:5};
  const pages=layout(d,doc,settings,ctx).pages,b=pages.flatMap(p=>p.boxes);
  assert.ok(pages.length>1);
  assert.ok(pages.every(p=>p.boxes.every(q=>q.y+q.h<=p.height+.001&&q.x>=0&&q.x+q.w<=p.width+.001)));
  const note=b.filter(q=>q.receipt?.field==="ملاحظات التسديد"&&q.receipt.part==="value").map(q=>q.lines.join(" ")).join(" ");
  assert.equal(note.match(/ملاحظة/g)?.length,180);
  assert.equal(b.filter(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value").length,2)
 }
});
test("invalid imported data cannot create extra fields, remote URLs, or out of bounds values",()=>{
 const {d}=example(),r=d.settlementDesign!;
 const bad=normalizeReceiptDesign({...r,image:"https://example.com/a.png",labelWidth:500,fields:[{...r.fields[0],valueStyle:{...r.fields[0].valueStyle,x:-500,w:500,h:-1}},r.fields[0],{key:"unknown"}]},d)!;
 assert.equal(bad.fields.length,1);assert.equal(bad.image,"");assert.equal(bad.labelWidth,92);
 assert.equal(bad.fields[0].valueStyle.w,100);assert.equal(bad.fields[0].valueStyle.x,0);assert.equal(bad.fields[0].valueStyle.h,2)
});
test("reverse value and label columns, and configure individual edges instead of formatting the source table",()=>{
 const {d,doc}=example();
 let r={...d.settlementDesign!,valueFirst:true,vertical:true,horizontal:true};
 r=editReceiptText(r,"المسدّد","label",{edges:"بدون"});
 r=editReceiptText(r,"المسدّد","value",{edges:"أعلى"});
 const original=JSON.stringify(d.blocks);
 d.settlementDesign=r;
 const rows=layout(d,doc,settings,ctx).pages.flatMap(p=>p.boxes);
 const label=rows.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="label")!;
 const value=rows.find(q=>q.receipt?.field==="المسدّد"&&q.receipt.part==="value")!;
 assert.ok(value.x>label.x);
 assert.equal(label.b.stroke,"");assert.equal(value.b.edges,"أعلى");
 assert.equal(JSON.stringify(d.blocks),original);
});
test("hiding and restoring a field retains its position and independent styling",()=>{
 const {d}=example();let r=editReceiptText(d.settlementDesign!,"المسدّد","label",{font:"Amiri",size:18,color:"#0000ff",x:24,y:16});
 const initial=r.fields;
 r=toggleReceiptField(r,"المسدّد",false,d);
 assert.equal(r.fields.length,2);
 r=normalizeReceiptDesign(JSON.parse(JSON.stringify(r)),d)!;
 r=toggleReceiptField(r,"المسدّد",true,d);
 assert.deepEqual(r.fields,initial);
 assert.deepEqual(r.hiddenFields,[]);
});
