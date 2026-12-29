// Return-specific paper designs: all elements remain native editable Studio blocks.
import {block,column,design,resize,type Design,type Block,type Doc} from "./model";
import type {PrintTemplate} from "../lib/documentTemplates";
import {defaultPrintTemplate} from "../lib/documentTemplates";

export const returnPresets = [
 {id:"modern",name:"ماستر الأزرق العصري",description:"رأس أزرق وتفاصيل متناسقة",paper:"A4",accent:"#1d4ed8"},
 {id:"classic",name:"الكلاسيكي الرسمي",description:"إطار مزدوج وعناوين رسمية",paper:"A4",accent:"#334155"},
 {id:"emerald",name:"الزمردي الأنيق",description:"ألوان هادئة وإجماليات مميزة",paper:"A4",accent:"#047857"},
 {id:"accounting",name:"المحاسبي التفصيلي",description:"جدول واضح وتسوية مالية موسعة",paper:"A4",accent:"#374a63"},
 {id:"minimal",name:"البسيط بدون حدود",description:"مساحات بيضاء وخطوط رقيقة",paper:"A4",accent:"#475569"},
 {id:"business",name:"التجاري بشعار المؤسسة",description:"هوية تجارية وشعار بارز",paper:"A4",accent:"#9a3412"},
 {id:"wide",name:"الأفقي الواسع",description:"مساحة إضافية للأصناف والأوصاف",paper:"A4",accent:"#155e75"},
 {id:"compact",name:"المختصر الأنيق",description:"ورقة صغيرة مناسبة للطباعة اليومية",paper:"A5",accent:"#6d28d9"},
 {id:"thermal80",name:"الحراري 80 ملم",description:"وصل رول 80 ملم بطول تلقائي",paper:"حراري 80",accent:"#111827"},
 {id:"thermal58",name:"الحراري 58 ملم",description:"وصل رول 58 ملم بطول تلقائي",paper:"حراري 58",accent:"#111827"},
] as const;
export type ReturnPresetId=typeof returnPresets[number]["id"];
export const returnPresetKey=(id:ReturnPresetId)=>"builtin-sales-return-"+id;
const aliases:Record<string,ReturnPresetId>={"ماستر":"modern","كلاسيكي":"classic","زمرد":"emerald","حراري 80":"thermal80","حراري 58":"thermal58","builtin-sales-return":"modern"};
export function findReturnPreset(name:string){
 return returnPresets.find(p=>p.id===name||p.name===name||returnPresetKey(p.id)===name||aliases[name]===p.id);
}
export function returnPresetDesign(name="modern"):Design{
 if(name==="فارغ")return design();
 const spec=findReturnPreset(name)??returnPresets[0], id=spec.id;
 const thermal=id==="thermal80"||id==="thermal58", compact=id==="compact"||thermal;
 const d=resize(design(),spec.paper);
 d.accent=spec.accent;d.digits=false;d.decimals=2;d.landscape=id==="wide";
 d.pageNumbers=!thermal;d.footer=thermal?2:8;
 d.top=d.bottom=thermal?2:compact?7:12;d.right=d.left=thermal?2:compact?7:12;
 if(id==="classic"){d.frame="مزدوج";d.frameColor=spec.accent;d.edge=5}
 if(id==="emerald"){d.frame="مفرد";d.frameColor="#b6d8cd";d.edge=4}
 const put=(type:Block["type"],text="",opts:Partial<Block>={})=>{
   const b={...block(type,text),size:thermal?7.5:compact?9:11,gap:thermal?.8:2,pad:thermal?.45:compact?.8:1.2,row:thermal?5:compact?7:9,...opts};
   d.blocks.push(b);return b;
 };
 const banner=thermal||["modern","business","wide","compact"].includes(id);
 const title=()=>put("text","{{العنوان}}",{heading:banner,bold:true,align:id==="minimal"?"right":"center",size:thermal?10:compact?14:18,h:thermal?7:compact?10:13,color:banner?"#ffffff":spec.accent,bg:banner?spec.accent:id==="emerald"?"#e6f5ef":"",radius:thermal?0:2});

 if(id==="business"||id==="modern")title();
 put("logo","",{h:thermal?10:compact?13:id==="business"?26:18,align:id==="minimal"?"right":"center"});
 put("field","المؤسسة",{align:id==="minimal"?"right":"center",bold:true,size:thermal?10:compact?14:19,color:spec.accent});
 put("text",thermal?"{{هاتف المؤسسة}}":"{{عنوان المؤسسة}}    {{هاتف المؤسسة}}",{align:id==="minimal"?"right":"center",size:thermal?7:9,color:"#64748b",h:thermal?4:6});
 if(id!=="business"&&id!=="modern")title();
 const metaBg=id==="emerald"?"#ecf7f2":id==="modern"?"#eff6ff":id==="accounting"?"#f1f5f9":"";
 put("text",thermal?"رقم: {{الرقم}}":"رقم المرتجع: {{الرقم}}    |    التاريخ: {{التاريخ}}",{bold:true,bg:metaBg,radius:1,size:thermal?7.5:compact?9:10,h:thermal?5:8});
 put("text",thermal?"التاريخ: {{التاريخ}}":"العميل: {{الطرف}}",{bold:true,bg:metaBg,radius:1,h:thermal?5:8});
 if(thermal)put("text","العميل: {{الطرف}}",{h:5,bold:true});
 put("text",thermal?"الفاتورة: {{رقم الفاتورة الأصلية}}":"الفاتورة الأصلية: {{رقم الفاتورة الأصلية}}",{size:thermal?7.5:10,h:thermal?5:7,color:spec.accent,bold:true});
 const columns:Record<string,ReturnType<typeof column>>={
   0:{...column(),width:id==="wide"?3.6:2.8,align:"right"},1:{...column(),width:.85},2:{...column(),width:1.35,label:"سعر الوحدة"},
   3:{...column(),width:1},4:{...column(),width:1.5},5:{...column(),width:1.4,label:"قيمة المرتجع",bold:true,color:spec.accent},
 };
 // Compact receipts keep the core commercial quantities and values readable.
 // All source fields exist in the editor and can be shown again.
 if(thermal){
   columns[3]={...columns[3],hidden:true};columns[4]={...columns[4],hidden:true};
   columns[2]={...columns[2],label:"السعر",width:1.1,hidden:id==="thermal58"};
   columns[5]={...columns[5],label:"المبلغ",width:1.3};
 }
 if(id==="compact")columns[4]={...columns[4],hidden:true};
 put("table","",{columns,headerHeight:thermal?6:compact?8:10,stripes:!thermal&&id!=="minimal"&&id!=="classic",stripeColor:id==="emerald"?"#f0f8f4":"#f3f6fa",
  rules:id==="accounting"||id==="classic"?"كاملة":"أفقية",stroke:id==="minimal"?"#e2e8f0":id==="emerald"?"#c4e0d3":"#d0d8e3",
  headColor:id==="minimal"?"#f1f5f9":spec.accent,headTextColor:id==="minimal"?"#334155":"#ffffff",size:thermal?7:compact?8.5:10,
  row:thermal?5.5:compact?7:9});
 if(id==="accounting")put("text","التسوية المالية",{size:13,bold:true,color:spec.accent,h:9,bg:"#eef2f6"});
 put("totals","",{w:thermal||id==="accounting"||id==="compact"||id==="wide"?100:63,align:"right",bold:true,layout:id==="wide"?"أفقي":"عمودي",headColor:spec.accent,headTextColor:"#ffffff",
  row:thermal?5.2:compact?7:8,stroke:id==="emerald"?"#c4e0d3":"#d9e1ea",bg:id==="emerald"?"#ecf7f2":id==="modern"?"#eff6ff":"",rules:id==="minimal"?"بدون":"أفقية",
  columns:id==="wide"?{}:{0:{...column(),width:2,align:"right"},1:{...column(),width:1,align:"left",color:spec.accent}}});
 put("field","سبب المرتجع",{prefix:"سبب المرتجع: ",size:thermal?7:9,h:thermal?5:8,color:"#475569"});
 put("field","طريقة رد المبلغ",{prefix:"طريقة رد المبلغ: ",size:thermal?7:9,h:thermal?5:7,color:"#475569"});
 if(!thermal)put("text",id==="classic"?"توقيع المستلم: __________    توقيع المسؤول: __________":"شكراً لتعاملكم معنا",{size:9,h:10,align:"center",color:"#64748b"});
 return d;
}
export function readyReturnTemplate(id:ReturnPresetId):PrintTemplate{
 const spec=returnPresets.find(x=>x.id===id)!;
 return {...defaultPrintTemplate,id:"",name:spec.name,documentKind:"salesReturns",builtinKey:returnPresetKey(id),design:returnPresetDesign(id)};
}
export function returnSample(n=3):Doc{
 const rows=Array.from({length:n},(_,i)=>["صبانة حجم "+(20+i%4),5,3000,0,"سليمة",15000]);
 const amount=n*15000;
 return {id:"demo",reference:"RET-0001",title:"فاتورة مرتجعة",label:"مثال توضيحي للمرتجع",party:"أحمد علي",date:"2026-12-29",headers:["البيان","الكمية","سعر الوحدة الأصلي","الخصم","حالة البضاعة","الصافي"],rows,totals:[["قيمة المرتجع",amount],["الدين قبل المرتجع",330000+Math.max(0,amount-330000)],["الخصم من الدين",amount],["الدين بعد المرتجع",Math.max(0,330000-amount)],["المردود فعلياً",0],["رصيد دائن ناشئ",0]],fields:{"رقم الفاتورة الأصلية":"00009","رقم المرتجع":"RET-0001","سبب المرتجع":"إرجاع بضاعة سليمة","طريقة رد المبلغ":""}};
}
