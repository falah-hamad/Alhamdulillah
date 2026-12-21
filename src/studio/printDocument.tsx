import {printFonts} from "./invoiceFonts";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {Design} from "./model";
import type {Paper} from "./layout";
import {DocumentText} from "./DocumentText";

export async function documentHtml(d:Design,pages:Paper[],ids:number[],copies:number,art:(p:Paper,i:number)=>Promise<HTMLCanvasElement>){
 const first=pages[ids[0]],rules:string[]=[],sections:string[]=[];
 const backgrounds=new Map<string,string>();
 for(const i of ids){
  const p=pages[i],c=await art(p,i);
  const png=c.toDataURL("image/png");
  const src=png.length>180000?c.toDataURL("image/jpeg",.94):png;
  c.width=0;
  if(!backgrounds.has(src)){
   const key="art"+i;backgrounds.set(src,key);
   rules.push("."+key+"{background-image:url("+src+")}")
  }
  const size=p.width+"mm "+p.height+"mm";
  rules.push("@page paper"+i+"{margin:0;size:"+size+"}");
  const text=renderToStaticMarkup(<DocumentText print d={d} page={p} index={i} count={pages.length}/>);
  const sheet='<section class="'+backgrounds.get(src)+'" style="page:paper'+i+';width:'+p.width+'mm;height:'+(p.height-.05)+'mm">'+text+'</section>';
  for(let j=0;j<copies;j++)sections.push(sheet)
 }
 return '<!DOCTYPE html><html lang="ar"><head><meta charset="utf-8"><style>'+
  '@import url("https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&family=Noto+Sans+Arabic:wght@400;700&display=swap");'+
  '@page{size:'+first.width+'mm '+first.height+'mm;margin:0}body{margin:0}section{position:relative;overflow:hidden;background-size:100% 100%;break-inside:avoid;break-after:page;print-color-adjust:exact;-webkit-print-color-adjust:exact}section:last-child{break-after:auto}'+
  await printFonts(d)+rules.join("")+'</style></head><body>'+sections.join("")+'</body></html>'
}
