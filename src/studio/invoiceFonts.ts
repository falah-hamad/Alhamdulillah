import type {Design} from "./model";

export const arabicFonts:Record<string,string>={
 "Aref Ruqaa":"عارف رقعة","Reem Kufi":"ريم الكوفي","Noto Kufi Arabic":"نوتو كوفي",
 "Noto Naskh Arabic":"نوتو نسخ","Amiri":"أميري","Lateef":"لطيف",
 "Rakkas":"رقّاص","Lalezar":"لاله زار","El Messiri":"المسيري",
 "Mirza":"ميرزا","Lemonada":"ليمونادة","Marhey":"مرحي"
};
export const fontNames:Record<string,string>={"Noto Sans Arabic":"نوتو سانس عربي",Cairo:"القاهرة",...arabicFonts};
const faces=Object.keys(arabicFonts).flatMap(family=>
 (["Rakkas","Lalezar"].includes(family)?[400]:[400,700]).flatMap(weight=>
 ["arabic","latin"].map(script=>({
  family,weight,script,
  path:"/invoice-fonts/"+family.toLowerCase().replaceAll(" ","-")+"-"+script+"-"+weight+"-normal.woff2"
 }))));
type Face=typeof faces[number];
function rule(f:Face,url:string){
 const range=f.script==="latin"?"U+0000-00FF,U+2000-200B,U+2012-2027,U+20AC":"U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200F,U+FB50-FDFF,U+FE70-FEFF";
 return '@font-face{font-family:"'+f.family+'";font-weight:'+f.weight+';font-style:normal;font-display:swap;src:url("'+url+'") format("woff2");unicode-range:'+range+'}'
}
if(typeof document!=="undefined"&&document.head&&!document.getElementById("master-invoice-fonts")){
 const css=document.createElement("style");css.id="master-invoice-fonts";
 css.textContent=faces.map(f=>rule(f,f.path)).join("");document.head.appendChild(css)
}
export function usedFonts(d:Design){
 const names=new Set([d.font]);
 if(d.settlementDisplay&&d.settlementFont)names.add(d.settlementFont);
 if(d.settlementDisplay)for(const f of d.settlementDesign?.fields||[])for(const style of [f.labelStyle,f.valueStyle])if(style.font)names.add(style.font);
 for(const b of d.blocks){
  if(b.hidden)continue;
  if(b.font)names.add(b.font);
  for(const style of Object.values(b.styles||{}))if(style?.font)names.add(style.font)
 }
 return [...names].filter(n=>Object.prototype.hasOwnProperty.call(fontNames,n)).sort()
}
export async function loadFonts(names:string[]){
 if(typeof document==="undefined"||!document.fonts?.load)return;
 await Promise.all(names.flatMap(n=>[400,700].map(w=>document.fonts.load(w+' 16px "'+n+'"',"السعر 123").catch(()=>[]))));
 await document.fonts.ready
}
export async function printFonts(d:Design){
 const used=usedFonts(d);
 return (await Promise.all(faces.filter(f=>used.includes(f.family)).map(async f=>{
  try{
   const res=await fetch(f.path);
   if(!res.ok)throw Error();
   const bytes=new Uint8Array(await res.arrayBuffer());
   if(String.fromCharCode(...bytes.subarray(0,4))!=="wOF2")throw Error();
   let bin="";for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
   return rule(f,"data:font/woff2;base64,"+btoa(bin))
  }catch{return rule(f,"https://gen-lang-client-0628217852.web.app"+f.path)}
 }))).join("")
}
