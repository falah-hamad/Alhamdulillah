import test from "node:test";
import assert from "node:assert/strict";
import {returnPresets,returnPresetDesign,returnPresetKey,returnSample,readyReturnTemplate} from "../src/studio/returnPresets";
import {captureReturnPrint,captureKind,returnPrintChoices,savePrintDesign} from "../src/studio/invoiceDesign";
import {parseDesign,dimensions,preset} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import {defaultPrintTemplate} from "../src/lib/documentTemplates";
import {templateDocuments} from "../src/lib/templatePrintData";
import type {SystemSettings} from "../src/types";
const settings={companyName:"ماستر المحاسبي",currency:"د.ع"} as SystemSettings;
const ctx={font:"",measureText:(v:string)=>({width:v.length*1.4} as TextMetrics)};
test("ten editable return designs, distinct layouts with safe dimensions and correct return data",()=>{
 assert.equal(returnPresets.length,10);
 const unique=new Set<string>();
 for(const spec of returnPresets){
  const d=returnPresetDesign(spec.id),safe=parseDesign(JSON.stringify(d));
  assert.deepEqual(safe,d);
  unique.add(JSON.stringify({...d,blocks:d.blocks.map(({id,...b})=>b)}));
  const {pages}=layout(d,returnSample(2),settings,ctx);
  const expectedWidth=dimensions(d)[0];
  assert.ok(pages.length>0,spec.name);
  assert.equal(pages[0].width,expectedWidth,spec.name);
  const boxes=pages.flatMap(p=>p.boxes),text=boxes.flatMap(b=>b.lines).join(" ");
  assert.ok(text.includes("فاتورة مرتجعة"),spec.name);
  assert.ok(text.includes("RET-0001"),spec.name);
  assert.ok(text.includes("00009"),spec.name);
  assert.ok(text.includes("صبانة"),spec.name);
  assert.ok(text.includes("30,000"),spec.name);
  assert.ok(pages.every(p=>p.boxes.every(b=>b.x>=-.01&&b.x+b.w<=p.width+.01&&b.y>=-.01&&b.y+b.h<=p.height+.01)),spec.name);
  assert.equal(boxes.filter(b=>b.b.type==="table"&&!b.head&&b.index===0).length,2,spec.name);
 }
 assert.equal(unique.size,10);
 assert.equal(returnPresetDesign("thermal58").width,58);
 assert.equal(returnPresetDesign("thermal80").width,80);
 assert.ok(returnPresetDesign("wide").landscape);
});
test("return default, custom edits and all ten ready choices isolated from ordinary sales",()=>{
 const sales={...defaultPrintTemplate,id:"sale",documentKind:"sales" as const,isDefault:true,design:preset("sales")};
 const ret={...readyReturnTemplate("emerald"),id:"return-custom",isDefault:true};
 ret.design!.blocks.find(b=>b.text.includes("{{العنوان}}"))!.text="عنوان خاص {{العنوان}}";
 const print=savePrintDesign([sales],ret);
 const s={...settings,documentTemplates:{print}};
 assert.equal(captureReturnPrint(s).templateId,ret.id);
 assert.equal(captureReturnPrint(s).design.blocks.find(b=>b.text.includes("{{العنوان}}"))?.text,"عنوان خاص {{العنوان}}");
 assert.equal(captureKind(s,"sales")?.templateId,sales.id);
 assert.equal(returnPrintChoices(s).length,11);
 for(const spec of returnPresets)assert.equal(captureReturnPrint(s,returnPresetKey(spec.id)).design.paper,spec.paper);
 const replacement={...readyReturnTemplate("compact"),id:"second",isDefault:true};
 const next=savePrintDesign(print,replacement);
 assert.equal(next.find(t=>t.id===ret.id)?.isDefault,false);
 assert.equal(next.find(t=>t.id===sales.id)?.isDefault,true);
 assert.equal(captureReturnPrint({...s,documentTemplates:{print:next}}).templateId,"second");
});
test("legacy return documents retain recorded values in the same return columns",()=>{
 const docs=templateDocuments("salesReturns",{invoices:[],customers:[],products:[],receipts:[],suppliers:[],entries:[],accounts:[],appointments:[],records:[{id:"old",kind:"return",customerName:"أحمد",createdAt:"2026-12-29",items:[{id:"x",details:"صبانة",quantity:5,unitPrice:3000,total:15000}],amount:15000} as any]});
 assert.equal(docs[0].headers.length,6);
 assert.deepEqual(docs[0].rows[0],["صبانة",5,3000,"","",15000]);
});
