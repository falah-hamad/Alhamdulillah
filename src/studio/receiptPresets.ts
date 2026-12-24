import type {ReceiptDesign,ReceiptText} from "./receiptDesign";

type Theme={
 id:string;name:string;description:string;
 layout:ReceiptDesign["mode"];bg:string;line:string;label:string;value:string;paid:string;
 labelBg?:string;valueBg?:string;lastBg?:string;radius:number;outer:boolean;horizontal:boolean;vertical:boolean;
 labelWidth:number;rowHeight:number;gap:number;columns:number;valueFirst?:boolean;separator:boolean;size:number;
};
export const receiptPresets:readonly Theme[]=[
 {id:"mint-ledger",name:"كشف زمردي",description:"ملخص عمودي مريح مع فاصل قبل المتبقي",layout:"جدول عمودي",bg:"#dff6ef",line:"#168776",label:"#164c47",value:"#173b46",paid:"#087950",radius:1.5,outer:false,horizontal:false,vertical:false,labelWidth:40,rowHeight:6,gap:1,columns:3,separator:true,size:12},
 {id:"navy-grid",name:"أزرق احترافي",description:"رؤوس زرقاء وقيم مستقلة في صف أفقي",layout:"جدول أفقي",bg:"#edf4ff",line:"#8db9ea",label:"#ffffff",value:"#153b70",paid:"#047857",labelBg:"#24579e",valueBg:"#ffffff",radius:1.4,outer:true,horizontal:true,vertical:true,labelWidth:40,rowHeight:7,gap:1.2,columns:3,separator:false,size:11},
 {id:"violet-cards",name:"بطاقات بنفسجية",description:"بطاقات منفصلة بخلفية بنفسجية ناعمة",layout:"بطاقات",bg:"#f1ecfb",line:"#b6a4df",label:"#67449a",value:"#3d276a",paid:"#08795a",labelBg:"#e8dff9",valueBg:"#faf8ff",radius:2.5,outer:true,horizontal:false,vertical:false,labelWidth:40,rowHeight:6,gap:1.8,columns:3,separator:false,size:11},
 {id:"gold",name:"كلاسيكي ذهبي",description:"مظهر رسمي دافئ وحدود ذهبية دقيقة",layout:"جدول عمودي",bg:"#fffbef",line:"#b89a55",label:"#795b23",value:"#4e3b20",paid:"#08734c",labelBg:"#f5ead2",radius:1.5,outer:true,horizontal:true,vertical:true,labelWidth:45,rowHeight:6,gap:1,columns:3,valueFirst:true,separator:false,size:12},
 {id:"ink",name:"اقتصادي للطباعة",description:"نص أسود واضح، دون تعبئة لونية",layout:"جدول عمودي",bg:"#ffffff",line:"#333333",label:"#111111",value:"#111111",paid:"#111111",radius:0,outer:false,horizontal:false,vertical:false,labelWidth:48,rowHeight:5,gap:.8,columns:2,valueFirst:true,separator:true,size:10},
 {id:"dark",name:"ليلي أنيق",description:"لوحة داكنة مع القيم البيضاء والواصل الأخضر",layout:"جدول أفقي",bg:"#203650",line:"#54718a",label:"#dbeafe",value:"#ffffff",paid:"#a7f3d0",radius:2.8,outer:false,horizontal:false,vertical:true,labelWidth:40,rowHeight:7,gap:1.4,columns:3,separator:false,size:12},
 {id:"rose",name:"وردي هادئ",description:"بطاقات رقيقة بألوان هادئة وواضحة",layout:"بطاقات",bg:"#fff1f4",line:"#e7b2c0",label:"#934159",value:"#683549",paid:"#08734c",labelBg:"#fce0e8",valueBg:"#ffffff",radius:3,outer:true,horizontal:false,vertical:false,labelWidth:45,rowHeight:6,gap:1.8,columns:3,separator:false,size:11},
 {id:"slate",name:"رصاصي حديث",description:"جدول نظيف بعناوين رمادية وقيم بارزة",layout:"جدول عمودي",bg:"#f5f7fa",line:"#cbd5e1",label:"#40546a",value:"#17283a",paid:"#08734c",labelBg:"#e8edf3",valueBg:"#ffffff",lastBg:"#e0eaf2",radius:1.5,outer:true,horizontal:true,vertical:true,labelWidth:39,rowHeight:6,gap:1,columns:3,separator:false,size:12}
];
// Presets change appearance only: retain field keys, order, labels, hidden-field
// cache and free-layout coordinates. Selecting a style is a single undo step.
export function applyReceiptPreset(r:ReceiptDesign,id:string):ReceiptDesign{
 const t=receiptPresets.find(p=>p.id===id);if(!t)return r;
 const vertical=t.layout==="جدول عمودي";
 const align:ReceiptText["align"]=vertical?"right":"center";
 return {...r,mode:t.layout,bg:t.bg,lineColor:t.line,radius:t.radius,outer:t.outer,horizontal:t.horizontal,vertical:t.vertical,
  labelWidth:t.labelWidth,rowHeight:t.rowHeight,gap:t.gap,columns:t.columns,width:100,padding:1.5,align:"right",lineWidth:.25,
  valueFirst:!!t.valueFirst,shape:"مستطيل",image:"",imageFit:"تمديد",
  fields:r.fields.map(f=>{
   const last=f.key==="المتبقي بعد التسديد";
   const edges=t.separator&&last&&vertical?"أعلى":"تلقائي";
   const labelStyle:ReceiptText={...f.labelStyle,font:"",size:t.size,color:t.label,bg:t.labelBg||"",align,
    bold:true,italic:false,underline:false,edges};
   const valueStyle:ReceiptText={...f.valueStyle,font:"",size:t.size+1,color:f.key==="المسدّد"?t.paid:t.value,
    bg:last&&t.lastBg?t.lastBg:t.valueBg||"",align:vertical?t.valueFirst?"right":"left":"center",
    bold:true,italic:false,underline:false,edges};
   return {...f,weight:1,rowHeight:0,labelHeight:0,labelStyle,valueStyle}
  })
 };
}
