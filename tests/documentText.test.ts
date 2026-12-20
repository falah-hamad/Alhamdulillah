import test from "node:test";
import assert from "node:assert/strict";
import {design,block,sample} from "../src/studio/model";
import {layout} from "../src/studio/layout";
import {documentHtml} from "../src/studio/printDocument";
import type {SystemSettings} from "../src/types";
test("print markup preserves searchable Arabic, invoice number, table cells, copies and page selection",async()=>{
 const d=design();
 d.blocks=[block("text","{{الرقم}} <script>bad()</script>"),block("table"),block("break"),block("text","تذييل")];
 const {pages}=layout(d,sample(),{currency:"د.ع"} as SystemSettings,{font:"",measureText:s=>({width:s.length*1.4} as TextMetrics)});
 const html=await documentHtml(d,pages,[0],2,async()=>({toDataURL:()=>"data:image/png;base64,AA=="} as HTMLCanvasElement));
 assert.match(html,/INV-1042/);assert.match(html,/مصباح سقفي/);assert.match(html,/24,000/);
 assert.match(html,/<table/);assert.match(html,/<td/);assert.match(html,/<th /);
 assert.equal(html.match(/<section/g)?.length,2);
 assert.doesNotMatch(html,/<script>|تذييل|<canvas/);assert.match(html,/&lt;script&gt;/)
});

import {spawnSync,execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const chrome=["google-chrome","chromium"].find(name=>spawnSync(name,["--version"]).status===0);
test("Chromium prints text with Unicode maps and extractable invoice number",{skip:!chrome},async()=>{
 const dir=mkdtempSync(join(tmpdir(),"master-pdf-"));
 try{
  const d=design();d.blocks=[block("text","INV-1042"),block("table")];
  const {pages}=layout(d,sample(),{currency:"د.ع"} as SystemSettings,{font:"",measureText:s=>({width:s.length*1.4} as TextMetrics)});
  const html=await documentHtml(d,pages,[0],1,async()=>({toDataURL:()=>"data:image/png;base64,AA=="} as HTMLCanvasElement));
  const input=join(dir,"sample.html"),pdf=join(dir,"sample.pdf");
  writeFileSync(input,html.replace(/@import[^)]*\);/,""));
  execFileSync(chrome!,["--headless","--disable-gpu","--no-pdf-header-footer","--user-data-dir="+dir,"--print-to-pdf="+pdf,pathToFileURL(input).href],{timeout:30000,stdio:"pipe"});
  assert.match(readFileSync(pdf,"latin1"),/\/ToUnicode/);
  const extracted=spawnSync("pdftotext",[pdf,"-"],{encoding:"utf8"});
  if(!extracted.error){assert.equal(extracted.status,0);assert.match(extracted.stdout,/1042/);assert.match(extracted.stdout,/24,000/)}
 }finally{rmSync(dir,{recursive:true,force:true})}
});
