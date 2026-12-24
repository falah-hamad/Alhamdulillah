import {loadFonts,usedFonts} from "./invoiceFonts";
import {numberText} from "./zones";
import {drawBorders} from "./tableEditing";
import {brush} from "./colors";
import {Capacitor,registerPlugin} from "@capacitor/core";
import QRCode from "./qr.js";
import {pads,font,fontSize,layout,type Paper} from "./layout";
import {type Design,type Doc} from "./model";
import type {SystemSettings} from "../types";
const native=registerPlugin<{printHtml(o:{html:string;title:string}):Promise<void>;savePdfBase64(o:{base64:string;fileName:string}):Promise<unknown>}>("NativePrint");
const pool=new Map<string,Promise<HTMLImageElement>>();
async function image(src:string){
 if(!/^data:image\/(png|jpeg|webp);base64,/i.test(src)&&!src.startsWith("https://firebasestorage.googleapis.com/"))throw Error("اختر صورة محلية صالحة");
 if(!pool.has(src)){
  if(pool.size>32)pool.delete(pool.keys().next().value!);
  const i=new Image();i.crossOrigin="anonymous";i.src=src;
  pool.set(src,i.decode().then(()=>i).catch(()=>{pool.delete(src);throw Error("تعذّر فتح الصورة، أعد رفعها")}));
 }
 return pool.get(src)!;
}
export async function readImage(f:Blob,budget=125000){
 let img:ImageBitmap|HTMLImageElement;
 try{img=await createImageBitmap(f)}catch{
  const url=URL.createObjectURL(f);
  try{img=new Image();img.src=url;await img.decode()}
  catch{throw Error("تعذر قراءة الصورة على هذا الجهاز. جرّب نسخة PNG أو JPEG.")}
  finally{URL.revokeObjectURL(url)}
 }
 try{
  const c=document.createElement("canvas"),ctx=c.getContext("2d")!;
  for(let max=1400;max>=32;max*=.75){
   const scale=Math.min(1,max/Math.max(img.width,img.height));
   c.width=Math.max(1,Math.round(img.width*scale));c.height=Math.max(1,Math.round(img.height*scale));
   ctx.imageSmoothingQuality="high";ctx.drawImage(img,0,0,c.width,c.height);
   const src=c.toDataURL("image/webp",max>900?.86:.79);
   if(src.startsWith("data:image/")&&src.length<=budget)return src
  }
  throw Error("المساحة المتاحة للصور في القالب غير كافية")
 }finally{if("close" in img)img.close()}
}
// Re-encode only oversized embedded pictures when their combined size exceeds storage.
export async function compactPictures(d:Design,limit:number){
 const inline=[d.picture,d.waterImage,d.settlementDesign?.image||"",...d.blocks.map(b=>b.src)].filter(v=>v?.startsWith("data:image/"));
 const size=new Blob([JSON.stringify(d)]).size;
 if(size<=limit||!inline.length)return d;
 const room=limit-size+inline.reduce((n,s)=>n+s.length,0);
 if(room<inline.length*200)throw Error("لا توجد مساحة كافية لحفظ صور القالب");
 const cache=new Map<string,string>();
 let left=room;
 for(const [i,src] of inline.sort((a,b)=>a.length-b.length).entries()){
  const budget=Math.floor(left/(inline.length-i));
  if(!cache.has(src)){
   if(src.length<=budget)cache.set(src,src);
   else{
    const raw=atob(src.slice(src.indexOf(",")+1));
    const blob=new Blob([Uint8Array.from(raw,c=>c.charCodeAt(0))],{type:src.slice(5,src.indexOf(";"))});
    cache.set(src,await readImage(blob,budget))
   }
  }
  left-=cache.get(src)!.length
 }
 const reduce=(src:string)=>cache.get(src)||src;
 return {...d,picture:reduce(d.picture),waterImage:reduce(d.waterImage),settlementDesign:d.settlementDesign?{...d.settlementDesign,image:reduce(d.settlementDesign.image)}:null,blocks:d.blocks.map(b=>({...b,src:reduce(b.src)}))}
}
function code(ctx:CanvasRenderingContext2D,value:string,w:number,h:number,qr:boolean){
 ctx.fillStyle="white";ctx.fillRect(0,0,w,h);ctx.fillStyle="#000";
 if(qr){
  const q=new QRCode(0,0);
  if(!value||value.length>650)throw Error("راجع محتوى رمز QR");
  q.addData(String.fromCharCode(...new TextEncoder().encode(value)));q.make();
  const n=q.getModuleCount(),step=Math.min(w,h)/(n+8);
  const scale=ctx.getTransform().a,sz=Math.floor(scale*step);
  if(sz<1)throw Error("كبّر رمز QR");
  ctx.translate(w/2,h/2);ctx.scale(1/scale,1/scale);
  for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))ctx.fillRect((c-n/2)*sz,(r-n/2)*sz,sz+.12,sz+.12);
 }else{
  const alphabet="0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*";
  const codes=[52,289,97,352,49,304,112,37,292,100,265,73,328,25,280,88,13,268,76,28,259,67,322,19,274,82,7,262,70,22,385,193,448,145,400,208,133,388,196,168,162,138,42,148];
  if(!value||/[^0-9A-Z. $/+%\-]/.test(value))throw Error("باركود Code 39 يحتاج أرقاماً أو أحرفاً إنجليزية كبيرة");
  const unit=w/((value.length+2)*13+20);let x=10*unit;
  for(const ch of "*"+value+"*"){
   const bits=codes[alphabet.indexOf(ch)];
   for(let k=0;k<9;k++){const bar=unit*(bits&(256>>k)?2:1);if(k%2===0)ctx.fillRect(x,0,bar,h);x+=bar}
   x+=unit
  }
 }
}
export function plan(d:Design,doc:Doc,s:SystemSettings){
 return layout(d,doc,s,document.createElement("canvas").getContext("2d")!)
}
export async function paint(d:Design,p:Paper,s:SystemSettings,index:number,total:number,quality=4,artOnly=false){
 const {width:w,height:h}=p,c=document.createElement("canvas");
 const scale=Math.min(quality,8000/h,Math.sqrt(12000000/(w*h)));
 c.width=Math.round(w*scale);c.height=Math.round(h*scale);
 const ctx=c.getContext("2d",{willReadFrequently:d.gray})!;ctx.scale(scale,scale);ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
 async function draw(src:string,width:number,height:number,fit:string,align="center"){
   const i=await image(src);
   const m=Math.min(width/i.width,height/i.height);
   if(fit==="تكرار"){
    const size=width/4;
    for(let x=0;x<4;x++)for(let y=0;y<height;y+=size)ctx.drawImage(i,x*size,y,size,size)
   }else if(fit==="تمديد")ctx.drawImage(i,0,0,width,height);
   else ctx.drawImage(i,(width-i.width*m)*(align==="left"?0:align==="right"?1:.5),(height-i.height*m)/2,i.width*m,i.height*m)
 }
 if(!d.ink&&(!index||!d.firstBg)){
   ctx.save();ctx.fillStyle=brush(ctx,d.background,w,h);
   if(d.gradient&&!d.background.includes("gradient")){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,d.background);g.addColorStop(1,d.gradient);ctx.fillStyle=g}
   ctx.fillRect(0,0,w,h);ctx.globalAlpha=d.pictureAlpha;
   if(d.picture)await draw(d.picture,w,h,d.pictureFit);ctx.restore()
 }
 const water=async()=>{
   ctx.save();ctx.translate(w/2,h/2);ctx.rotate(d.waterAngle*Math.PI/180);ctx.globalAlpha=d.waterOpacity;
   if(d.waterImage){ctx.translate(-w*.35,-h*.25);await draw(d.waterImage,w*.7,h*.5,"احتواء")}
   else{ctx.fillStyle=d.waterColor||d.accent;ctx.font="bold "+d.waterSize*.353+'px "'+d.font+'"';ctx.textAlign="center";ctx.fillText(d.watermark,0,0,w*.9)}
   ctx.restore()
 };
 if(!d.waterFront)await water();
 if(d.frame!=="بدون"){
  ctx.save();ctx.strokeStyle=d.frameColor||d.accent;ctx.globalAlpha=d.frameOpacity;ctx.lineWidth=d.thick;
  if(d.frame==="منقط")ctx.setLineDash([.4,1]);if(d.frame==="متقطع")ctx.setLineDash([3,2]);
  for(let j=0;j<(d.frame==="ثلاثي"?3:d.frame==="مزدوج"?2:1);j++){
   const a=d.edge+j*(d.frameGap+d.thick);ctx.beginPath();
   if(d.sides.trim().split(/\s+/).length===4)ctx.roundRect(a,a,w-2*a,h-2*a,d.radius);
   else for(const [side,x,y,u,v] of [["يمين",w-a,a,w-a,h-a],["يسار",a,a,a,h-a],["أعلى",a,a,w-a,a],["أسفل",a,h-a,w-a,h-a]] as const){
    if(d.sides.includes(side)){ctx.moveTo(x,y);ctx.lineTo(u,v)}
   }
   ctx.stroke();
   if(d.frame==="مزخرف"||d.frame==="زوايا")for(const x of [a,w-a])for(const y of [a,h-a]){
    ctx.save();ctx.translate(x,y);ctx.scale(x===a?1:-1,y===a?1:-1);ctx.lineWidth=d.thick*3;
    ctx.beginPath();ctx.moveTo(0,12);ctx.lineTo(0,0);ctx.lineTo(12,0);ctx.stroke();
    if(d.frame==="مزخرف")ctx.strokeRect(1,1,3,3);ctx.restore()
   }
  }
  ctx.restore()
 }
 for(const {b,x,y,w:width,h:height,lines,index:col} of p.boxes){
   ctx.save();ctx.translate(x+width/2,y+height/2);ctx.rotate(b.angle*Math.PI/180);ctx.translate(-width/2,-height/2);
   ctx.globalAlpha=b.opacity;ctx.lineWidth=b.line||.2;ctx.strokeStyle=b.stroke||d.accent;
   if(b.shadow){ctx.shadowColor=b.shadowColor||"#0004";ctx.shadowOffsetY=scale;ctx.shadowBlur=scale}
   ctx.beginPath();
   if(b.type==="ellipse")ctx.ellipse(width/2,height/2,width/2,height/2,0,0,Math.PI*2);
   else ctx.roundRect(0,0,width,height,b.radius);
   if(!d.ink&&(b.bg||b.heading)){ctx.fillStyle=brush(ctx,b.heading?d.accent:b.bg,width,height);ctx.fill()}
   if(!d.ink&&b.type==="text"&&(b.customCSS==="master-orange"||b.customCSS==="master-green")){
     ctx.save();ctx.clip();
     const orange=b.customCSS==="master-orange";
     for(const side of [0,1]){
       ctx.save();if(side){ctx.translate(width,0);ctx.scale(-1,1)}
       const colors=orange?(side?["#fda023","#ff820f","#ea541c"]:["#104a96","#ef7725","#0b67b3"]):["#00826a","#0da76d","#a3e47f"];
       colors.forEach((color,j)=>{ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(29-j*9,0);ctx.lineTo(21-j*9,height);ctx.lineTo(0,height);ctx.closePath();ctx.fill()});
       ctx.restore();
     }
     ctx.restore();
   }
   if(b.borderStyle==="متقطع")ctx.setLineDash([2,1]);
   if(b.borderStyle==="منقط")ctx.setLineDash([.4,.8]);
   if(col===undefined&&(b.stroke||["rect","ellipse"].includes(b.type))&&!["line","arrow"].includes(b.type)){
    const gap=Math.max(1,ctx.lineWidth*1.6);
    const double=b.borderStyle==="مزدوج"&&Math.min(width,height)>gap*2;
    for(const i of double?[0,gap]:[0]){
     ctx.beginPath();
     const w=width-i,h=height-i;
     if(b.type==="ellipse")ctx.ellipse(width/2,height/2,width/2-i,height/2-i,0,0,Math.PI*2);
     else if(!b.edges||b.edges.split(" ").length===4)ctx.roundRect(i,i,w-i,h-i,Math.max(0,b.radius-i));
     else for(const [key,x1,y1,x2,y2] of [["يمين",w,i,w,h],["يسار",i,i,i,h],["أعلى",i,i,w,i],["أسفل",i,h,w,h]] as const){
      if(b.edges.includes(key)){ctx.moveTo(x1,y1);ctx.lineTo(x2,y2)}
     }
     ctx.stroke()
    }
   }
   if(["logo","image","signature","stamp"].includes(b.type)){
     const src=b.src||s.logoUrl;if(src)await draw(src,width,height,b.fit,b.type==="logo"?b.align:"center")
   }else if(b.type==="barcode"||b.type==="qr")code(ctx,lines[0],width,height,b.type==="qr");
   else if(b.type==="line"||b.type==="arrow"){
     ctx.beginPath();ctx.moveTo(0,height/2);ctx.lineTo(width,height/2);
     if(b.type==="arrow"){ctx.lineTo(width-3,height/2-2);ctx.moveTo(width,height/2);ctx.lineTo(width-3,height/2+2)}
     ctx.stroke();
     if(b.borderStyle==="مزدوج"){ctx.beginPath();ctx.moveTo(0,height/2+1);ctx.lineTo(width,height/2+1);ctx.stroke()}
   }else if(!artOnly&&!["ellipse","rect"].includes(b.type)){
     ctx.font=font(b,d);ctx.direction=b.dir==="ltr"?"ltr":"rtl";ctx.textBaseline="middle";
     const ink=d.ink?"#111":b.color||(b.heading?"white":"#17283a");
     const align=b.align==="justify"?"right":b.align;
     ctx.textAlign=align as CanvasTextAlign;
     if("letterSpacing" in ctx)ctx.letterSpacing=(b.tracking||0)+"px";
     const [pl,pr,pt,pb]=pads(b);
     const step=fontSize(b)*b.spacing+(b.paragraph||0),dx=align==="left"?pl:align==="center"?(pl+width-pr)/2:width-pr;
     const textH=lines.length*step-(b.paragraph||0);
     const start=b.vertical==="top"?pt:b.vertical==="bottom"?height-pb-textH:(height+pt-pb-textH)/2;
     lines.forEach((t,j)=>{
       const dy=start+step*j+fontSize(b)*b.spacing/2,max=Math.max(.1,width-pl-pr);
       const length=Math.min(max,ctx.measureText(t).width);
       const words=t.trim().split(/\s+/),justify=b.align==="justify"&&j<lines.length-1&&words.length>1;
       const span=justify?max:length;
       if(b.highlight){ctx.fillStyle=b.highlight;ctx.fillRect(dx-span*(align==="left"?0:align==="center"?.5:1),dy-fontSize(b)*.65,span,fontSize(b)*1.3)}
       ctx.fillStyle=ink;
       if(justify){
        const gap=(max-words.reduce((n,v)=>n+ctx.measureText(v).width,0))/(words.length-1);
        let at=dx;
        for(const word of b.dir==="ltr"?words.reverse():words){ctx.fillText(word,at,dy);at-=ctx.measureText(word).width+gap}
       }else ctx.fillText(t,dx,dy,max);
       if(b.strike||b.underline){const length=Math.min(max,ctx.measureText(t).width);ctx.fillRect(dx-length*(b.align==="left"?0:b.align==="center"?.5:1),dy+(b.strike?0:fontSize(b)*.55),length,.2)}
     })
   }
   ctx.restore()
 }
 drawBorders(ctx,p.boxes);
 if(d.waterFront)await water();
 if(!artOnly&&d.pageNumbers){ctx.font=(d.numberSize||9)*.353+"px Arial";ctx.textAlign=d.numberAlign==="right"?"right":d.numberAlign==="left"?"left":"center";ctx.fillStyle=d.numberColor||"#4e5966";ctx.fillText(numberText(d,index+1,total),ctx.textAlign==="right"?w-d.right:ctx.textAlign==="left"?d.left:(w+d.left-d.right)/2,h-d.bottom-1)}
 if(d.gray){
  const pixels=ctx.getImageData(0,0,c.width,c.height),a=pixels.data;
  for(let i=0;i<a.length;i+=4)a[i]=a[i+1]=a[i+2]=Math.round(.299*a[i]+.587*a[i+1]+.114*a[i+2]);
  ctx.putImageData(pixels,0,0)
 }
 return c
}
export function download(file:Blob,name:string){
 const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
export type Output="pdf"|"print"|"share"|"png";
export async function output(d:Design,doc:Doc,s:SystemSettings,mode:Output,range="",copies=1){
 await loadFonts(usedFonts(d));
 const {pages}=plan(d,doc,s);
 const ids=pages.map((_,i)=>i).filter(i=>!range||range.split(",").some(seg=>{
  const [start,end]=seg.split("-").map(Number);return i+1>=start&&i+1<=(end||start)
 }));
 if(!ids.length||!Number.isInteger(copies)||copies<1||copies>10)throw Error("راجع أرقام الصفحات والنسخ");
 const name=(doc.reference ? `${doc.title} ${doc.reference}` : doc.title).replace(/[^\p{L}0-9 _-]/gu,"").slice(0,80)||"Master";
 if(mode==="png"){
  for(const i of ids){
   const c=await paint(d,pages[i],s,i,pages.length,9);
   const blob=await new Promise<Blob|null>(res=>c.toBlob(res));
   if(blob)download(blob,name+"-"+(i+1)+".png");
   c.width=0
  }
  return
 }
 const {documentHtml}=await import("./printDocument");
 const html=await documentHtml(d,pages,ids,copies,(p,i)=>paint(d,p,s,i,pages.length,6,true));
 async function printText(){
  if(Capacitor.isNativePlatform())return native.printHtml({title:name,html});
  const f=document.createElement("iframe");f.style.cssText="position:fixed;bottom:0;width:1px;height:1px;border:0";
  f.onload=async()=>{await f.contentDocument?.fonts.ready;f.contentWindow?.print();setTimeout(()=>f.remove(),60000)};
  f.srcdoc=html;document.body.appendChild(f)
 }
 if(mode==="print")return printText();
 if(!navigator.onLine||html.length>3000000)return printText();
 const {getFunctions,httpsCallable}=await import("firebase/functions");
 const render=httpsCallable<{html:string;title:string;baseUrl:string},{base64:string}>(getFunctions(),"generatePdfFromHtml",{timeout:120000});
 const base64=await render({html,title:name,baseUrl:"https://gen-lang-client-0628217852.web.app"}).then(r=>r.data.base64).catch(()=>"");
 if(!base64?.startsWith("JVBER"))return printText();
 const fileName=name+".pdf",blob=new Blob([Uint8Array.from(atob(base64),v=>v.charCodeAt(0))],{type:"application/pdf"});
 const file=new File([blob],fileName,{type:"application/pdf"});
 if(mode==="share"&&navigator.canShare?.({files:[file]}))return navigator.share({files:[file]});
 if(Capacitor.isNativePlatform())await native.savePdfBase64({base64,fileName});
 else download(blob,fileName)
}
