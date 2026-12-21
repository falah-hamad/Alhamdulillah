import test from "node:test";
import assert from "node:assert/strict";
import {buildSync} from "esbuild";
import {createRequire} from "node:module";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {preset,sample,block,column} from "../src/studio/model";

test("ledger renders without a focused cell in view, edit and multi-select",()=>{
 const bundle=buildSync({entryPoints:["src/studio/InvoicePaper.tsx"],bundle:true,write:false,
   platform:"node",packages:"external",loader:{".css":"empty"},jsx:"automatic"});
 const mod={exports:{} as any};
 new Function("require","module","exports",bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
 const previous=globalThis.document;
 try {
   Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>({measureText:(s:string)=>({width:s.length*5})})})}});
   for(const [editing,multi] of [[false,false],[true,false],[true,true]]){
     const html=renderToStaticMarkup(React.createElement(mod.exports.default,{
       design:preset("sales"),doc:sample(),settings:{currency:"د.ع"},rows:[],selected:-1,editing,multi
     }));
     assert.match(html,/INV-1042/);
     assert.doesNotMatch(html,/<input/);
     assert.doesNotMatch(html,/التنقل بين الصفحات/);
   }
   const compact=preset("sales"),table=block("table");
   compact.blocks=[table];
   table.only="التسلسل";
   table.columns=Object.fromEntries([2,3,1,4,0].map((order,i)=>[i,{...column(),order,hidden:i===1||i===3}]));
   const markup=renderToStaticMarkup(React.createElement(mod.exports.default,{
     design:compact,doc:sample(),settings:{currency:"د.ع"},rows:[{id:"1"}],selected:0,editing:true
   }));
   assert.match(markup,/aria-label="التسلسل 1"/);
   assert.match(markup,/aria-label="سعر المفرد 1"/);
   assert.equal(markup.match(/aria-label="التفاصيل 1"/g)?.length,1);
   assert.doesNotMatch(markup,/aria-label="الكمية 1"/);
   const design=preset("sales");
   design.blocks.push(block("break"),block("text","ورقة ثانية"));
   const pages=renderToStaticMarkup(React.createElement(mod.exports.default,{
     design,doc:sample(),settings:{currency:"د.ع"},rows:[],selected:-1,editing:false
   }));
   assert.match(pages,/السابق/);
   assert.match(pages,/التالي/);
   assert.match(pages,/data-paper-page="2"/);
   assert.match(pages,/تبديل إلى التمرير العمودي/);
 } finally {
   if(previous)globalThis.document=previous;
   else Reflect.deleteProperty(globalThis,"document");
 }
});
