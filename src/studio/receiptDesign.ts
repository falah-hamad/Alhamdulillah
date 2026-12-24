import {settlementFields, selectedSettlementFields, type SettlementField} from "./settlementPresentation";

// All positions are relative to the repeated receipt band: x/w in % of band width,
// y/h in millimeters. They modify the presentation, not the movement records.
export const receiptModes=["جدول عمودي","جدول أفقي","بطاقات","تصميم حر"] as const;
export type ReceiptMode=typeof receiptModes[number];
export type ReceiptPart="label"|"value";
export type ReceiptText={font:string;size:number;color:string;bg:string;align:"right"|"center"|"left";bold:boolean;italic:boolean;underline:boolean;edges:string;x:number;y:number;w:number;h:number};
export type ReceiptFieldDesign={key:SettlementField;label:string;weight:number;rowHeight:number;labelHeight:number;labelStyle:ReceiptText;valueStyle:ReceiptText};
export type ReceiptDesign={
 mode:ReceiptMode;fields:ReceiptFieldDesign[];hiddenFields:{field:ReceiptFieldDesign;index:number}[];showLabels:boolean;valueFirst:boolean;labelWidth:number;rowHeight:number;columns:number;
 outer:boolean;horizontal:boolean;vertical:boolean;lineWidth:number;lineColor:string;bg:string;radius:number;gap:number;
 padding:number;width:number;align:"right"|"center"|"left";shape:"مستطيل"|"بيضاوي";image:string;imageFit:"احتواء"|"تمديد";height:number;
};
export type ReceiptSelection={part:ReceiptPart|"background";field?:SettlementField;instance?:string};
type Previous={settlementFields:string;settlementLayout:string;settlementBg:string;settlementColor:string;settlementBorder:string;settlementFont:string;settlementSize:number;settlementRadius:number;settlementGap:number;settlementBold:boolean};
const number=(v:unknown,min:number,max:number,fallback:number)=>typeof v==="number"&&Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
const bool=(v:unknown,fallback:boolean)=>typeof v==="boolean"?v:fallback;
const str=(v:unknown,fallback:string,max=120)=>typeof v==="string"?v.slice(0,max):fallback;
const color=(v:unknown,fallback:string)=>typeof v==="string"&&/^(#[0-9a-f]{3,8}|transparent|rgba?\([\d., %]+\)|)$/i.test(v)?v:fallback;
const choice=<T extends string>(v:unknown,choices:readonly T[],fallback:T)=>choices.includes(v as T)?v as T:fallback;
const aligns=["right","center","left"] as const;

export function receiptField(key:SettlementField,index:number,p:Previous):ReceiptFieldDesign{
 const style:ReceiptText={font:p.settlementFont,size:p.settlementSize,color:p.settlementColor,bg:"",align:"right",bold:p.settlementBold,
  italic:false,underline:false,edges:"تلقائي",x:55,y:index*9,w:45,h:8};
 return {key,label:key==="المسدّد"?"التسديد":key==="المتبقي بعد التسديد"?"المتبقي":key,weight:1,rowHeight:0,labelHeight:0,
  labelStyle:style,valueStyle:{...style,x:0,w:53,align:"left",color:key==="المسدّد"?"#04765d":style.color}};
}
export function defaultReceiptDesign(p:Previous):ReceiptDesign{
 const keys=selectedSettlementFields(p.settlementFields);
 return {mode:p.settlementLayout==="أفقي"?"جدول أفقي":"جدول عمودي",fields:keys.map((k,i)=>receiptField(k,i,p)),hiddenFields:[],
  showLabels:true,valueFirst:false,labelWidth:38,rowHeight:6,columns:3,outer:true,horizontal:false,vertical:false,lineWidth:.25,
  lineColor:p.settlementBorder,bg:p.settlementBg,radius:p.settlementRadius,gap:p.settlementGap,padding:1.5,
  width:100,align:"right",shape:"مستطيل",image:"",imageFit:"تمديد",height:Math.max(20,keys.length*9+3)};
}
// Validate nested styles when importing or opening a saved design. Legacy designs
// intentionally keep their former layout until the editor is activated.
export function normalizeReceiptDesign(raw:unknown,p:Previous):ReceiptDesign|null{
 if(!raw||typeof raw!=="object")return null;
 const r=raw as Partial<ReceiptDesign>,base=defaultReceiptDesign(p);
 const part=(v:Partial<ReceiptText>|undefined,f:ReceiptText):ReceiptText=>{
  const w=number(v?.w,4,100,f.w);
  return {font:str(v?.font,f.font,80),size:number(v?.size,4,40,f.size),color:color(v?.color,f.color),bg:color(v?.bg,f.bg),
   align:choice(v?.align,aligns,f.align),bold:bool(v?.bold,f.bold),italic:bool(v?.italic,f.italic),underline:bool(v?.underline,f.underline),edges:typeof v?.edges==="string"&&v.edges.split(" ").every(s=>["تلقائي","بدون","يمين","يسار","أعلى","أسفل"].includes(s))?v.edges:f.edges,
   x:number(v?.x,0,100-w,Math.min(f.x,100-w)),y:number(v?.y,0,250,f.y),w,h:number(v?.h,2,150,f.h)};
 };
 const fields:ReceiptFieldDesign[]=[],seen=new Set<SettlementField>();
 function readField(item:ReceiptFieldDesign,index:number):ReceiptFieldDesign|null{
  if(!item||!settlementFields.includes(item.key)||seen.has(item.key))return null;
  seen.add(item.key);const f=receiptField(item.key,index,p);
  return {key:item.key,label:str(item.label,f.label),weight:number(item.weight,.15,12,1),rowHeight:number(item.rowHeight,0,100,0),
   labelHeight:number(item.labelHeight,0,100,0),labelStyle:part(item.labelStyle,f.labelStyle),valueStyle:part(item.valueStyle,f.valueStyle)};
 }
 if(Array.isArray(r.fields))for(const item of r.fields.slice(0,settlementFields.length)){
  const field=readField(item,fields.length);if(field)fields.push(field);
 }
 if(!fields.length){fields.push(...base.fields);fields.forEach(f=>seen.add(f.key))}
 const hiddenFields:ReceiptDesign["hiddenFields"]=[];
 if(Array.isArray(r.hiddenFields))for(const item of r.hiddenFields.slice(0,settlementFields.length)){
  if(!item)continue;
  const index=Math.round(number(item.index,0,settlementFields.length-1,fields.length));
  const field=readField(item.field,index);if(field)hiddenFields.push({field,index});
 }
 return {mode:choice(r.mode,receiptModes,base.mode),fields,hiddenFields,showLabels:bool(r.showLabels,base.showLabels),valueFirst:bool(r.valueFirst,base.valueFirst),
  labelWidth:number(r.labelWidth,8,92,base.labelWidth),rowHeight:number(r.rowHeight,2,100,base.rowHeight),
  columns:Math.round(number(r.columns,1,6,base.columns)),outer:bool(r.outer,base.outer),horizontal:bool(r.horizontal,base.horizontal),
  vertical:bool(r.vertical,base.vertical),lineWidth:number(r.lineWidth,.1,3,base.lineWidth),lineColor:color(r.lineColor,base.lineColor),
  bg:color(r.bg,base.bg),radius:number(r.radius,0,15,base.radius),gap:number(r.gap,0,8,base.gap),padding:number(r.padding,0,8,base.padding),
  width:number(r.width,30,100,base.width),align:choice(r.align,aligns,base.align),shape:choice(r.shape,["مستطيل","بيضاوي"],base.shape),
  image:typeof r.image==="string"&&r.image.length<=180000&&/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(r.image)?r.image:"",
  imageFit:choice(r.imageFit,["احتواء","تمديد"],base.imageFit),height:number(r.height,5,250,base.height)};
}
export function reorderReceipt(r:ReceiptDesign,key:SettlementField,delta:number):ReceiptDesign{
 const fields=[...r.fields],at=fields.findIndex(f=>f.key===key),to=at+delta;
 if(at<0||to<0||to>=fields.length)return r;
 [fields[at],fields[to]]=[fields[to],fields[at]];return {...r,fields}
}
export function toggleReceiptField(r:ReceiptDesign,key:SettlementField,visible:boolean,p:Previous):ReceiptDesign{
 if(!visible){
  const index=r.fields.findIndex(f=>f.key===key);
  return r.fields.length>1&&index>=0?{...r,fields:r.fields.filter(f=>f.key!==key),hiddenFields:[...(r.hiddenFields||[]).filter(v=>v.field.key!==key),{field:r.fields[index],index}]}:r;
 }
 if(r.fields.some(f=>f.key===key))return r;
 const cached=r.hiddenFields?.find(v=>v.field.key===key);
 if(cached){
  const fields=[...r.fields];fields.splice(Math.min(cached.index,fields.length),0,cached.field);
  return {...r,fields,hiddenFields:r.hiddenFields.filter(v=>v!==cached)};
 }
 const maxY=Math.max(0,...r.fields.flatMap(f=>[f.labelStyle.y+f.labelStyle.h+1,f.valueStyle.y+f.valueStyle.h+1]));
 const field=receiptField(key,0,p);
 field.labelStyle.y=field.valueStyle.y=Math.min(maxY,250);
 return {...r,fields:[...r.fields,field]};
}
export function editReceiptText(r:ReceiptDesign,key:SettlementField,part:ReceiptPart,patch:Partial<ReceiptText>):ReceiptDesign{
 return {...r,fields:r.fields.map(f=>{
  if(f.key!==key)return f;
  const prop=part==="label"?"labelStyle":"valueStyle",v={...f[prop],...patch};
  v.w=number(v.w,4,100,f[prop].w);v.x=number(v.x,0,100-v.w,0);v.y=number(v.y,0,250,0);v.h=number(v.h,2,150,8);
  return {...f,[prop]:v};
 })};
}
