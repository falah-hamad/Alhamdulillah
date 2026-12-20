import {words} from "./tabs";
import type { Payment,Product,Invoice, Customer, AccountingSheet, SystemSettings } from "../types";
import type { PrintableDocument, PrintKind } from "../lib/templatePrintData";
import {getInvoiceLedgerTotals} from "../lib/debtLedgerSources";
import {sheetTotals, sourcePaid, statementPaid,statementAmount} from "../lib/sheetReferences";
import {allocateInstallmentPayments} from "../components/AccountingInstallmentSchedule";

export type Cell=string|number;
export type DataTable={headers:string[];rows:Cell[][]};
export type Doc=PrintableDocument & {extra?:DataTable;fields?:Record<string,Cell>;payments?:DataTable;plan?:DataTable};
export const papers:Record<string,number[]>={A3:[297,420],A4:[210,297],A5:[148,210],A6:[105,148],B4:[250,353],B5:[176,250],Letter:[216,279],Legal:[216,356],"حراري 80":[80,300],"حراري 58":[58,300]};
export const palettes:Record<string,string>={"ماستر":"#1954ac","زمرد":"#04765d","كلاسيكي":"#28344a","عنابي":"#92204b","بنفسجي":"#6641ad","ذهبي":"#896128","اقتصادي":"#111111"};
export const fonts=["Noto Sans Arabic","Cairo","Arial","Tahoma","serif","monospace"];
export const kinds={text:"نص",field:"حقل",table:"جدول البنود",custom:"جدول مخصص",totals:"الإجماليات",payments:"التسديدات",plan:"الأقساط",image:"صورة",logo:"الشعار",stamp:"ختم",signature:"توقيع",rect:"مستطيل",ellipse:"دائرة",line:"خط",arrow:"سهم",qr:"QR",barcode:"باركود",break:"فاصل صفحة"};
export type ElementKind=keyof typeof kinds;
export const uid=()=>crypto.randomUUID();
export const column=()=>({order:-1,label:"",width:1,hidden:false,align:"center",color:"",fill:"",bold:false,size:0});
export const cellStyle=()=>({bg:"",color:"",align:"",size:0,bold:false});
export function block(type:ElementKind,text="",placement="flow"){
 return {id:uid(),type,text,placement,ratio:false,borderStyle:"متصل",edges:"يمين يسار أعلى أسفل",tracking:0,paragraph:0,highlight:"",
 padLeft:-1,padRight:-1,padTop:-1,padBottom:-1,styles:{} as Record<string,ReturnType<typeof cellStyle>>,x:0,y:0,w:100,h:10,angle:0,gap:2,align:"right",vertical:"middle",size:11,font:"",bold:false,italic:false,underline:false,strike:false,dir:"rtl",color:"",bg:"",stroke:"",line:0.3,radius:0,pad:1,spacing:1.45,opacity:1,shadow:false,src:"",locked:false,hidden:false,group:"",condition:"دائماً",hideBlank:true,repeat:"الأولى",page:1,columns:{} as Record<string,ReturnType<typeof column>>,header:true,repeatHeader:true,stripes:true,headColor:"",stripeColor:"#f1f5fb",rules:"كاملة",row:8,headerHeight:9,minimum:0,layout:"عمودي",only:"",merge:"",customCSS:"",html:"",fit:"احتواء",prefix:"",suffix:"",wrap:true,heading:false};
}
export type Block=ReturnType<typeof block>;
export function design(){
 return {version:1,paper:"A4",width:210,height:297,landscape:false,auto:false,top:12,bottom:12,right:12,left:12,
  frame:"بدون",edge:5,thick:.35,radius:2,frameColor:"",sides:"يمين يسار أعلى أسفل",frameOpacity:1,frameGap:1,
  background:"#ffffff",gradient:"",picture:"",pictureFit:"احتواء",pictureAlpha:1,firstBg:false,ink:false,
  watermark:"",waterImage:"",waterAngle:-30,waterOpacity:.11,waterSize:46,waterFront:false,
  accent:palettes["ماستر"],font:fonts[0],currency:true,currencyFirst:false,digits:false,decimals:2,separator:true,hideZero:false,
  pageNumbers:true,footer:9,head:0,carry:false,gray:false,blocks:[] as Block[]};
}
export type Design=ReturnType<typeof design> & { invoiceSchema?:"sheet"|"invoice" };
export function preset(kind:PrintKind,name="ماستر"){
 const d=design(),thermal=name.startsWith("حراري");
 if(thermal){d.paper=name;[d.width,d.height]=papers[name];d.auto=true;d.left=d.right=d.top=d.bottom=3;d.pageNumbers=false;d.footer=2}
 d.accent=palettes[name]|| (thermal?"#111111":d.accent);
 if(name==="كلاسيكي"||name==="ذهبي")d.frame="مزدوج";
 if(name==="عنابي"||name==="زمرد")d.frame="مفرد";
 if(name==="فارغ")return d;
 const put=(type:ElementKind,text:string,opts:Partial<Block>={})=>{
  const b={...block(type,text),...(thermal?{size:8,h:5,gap:1,pad:.6,row:6,headerHeight:6}:{}),...opts};d.blocks.push(b);return b
 };
 put("logo","",{h:thermal?12:18,align:"center"});
 put("field","المؤسسة",{align:"center",size:thermal?11:19,bold:true,color:d.accent});
 put("text","{{عنوان المؤسسة}}   {{هاتف المؤسسة}}",{align:"center",size:thermal?8:10,h:6});
 put("text","{{العنوان}}   {{الرقم}}",{align:"center",bold:true,size:thermal?10:15,heading:true,radius:1});
 put("text","{{الطرف}}      {{التاريخ}}",{bold:true});
 put("table","",{stripes:name!=="اقتصادي",rules:thermal?"أفقية":"كاملة"});
 put("totals","",{bold:true,w:thermal?100:55,align:"right"});
 if(kind==="sales"||kind==="pos"){put("payments","");put("plan","")}
 put("field","ملاحظات");put("text","شكراً لتعاملكم معنا",{align:"center",size:thermal?8:10});
 if(name==="كشف الحساب"||name==="القائمة الحسابية"){
  const vertical=name==="كشف الحساب", table=d.blocks.find(b=>b.type==="table")!;
  d.background=vertical?"#fcfbf5":"#ffffff";
  d.accent=vertical?"#554433":"#1954ac";
  d.blocks.find(b=>b.type==="field")!.color=d.accent;
  table.only="التسلسل"+(!vertical&&["sales","pos","statement"].includes(kind)?"|الوحدة":"");
  table.rules=vertical?"أفقية":"كاملة";
  table.stripes=false;
  const sheet=kind==="sheets";
  const indices=vertical?(sheet?[5,4,0,3,1]:[4,3,0,2,1]):sheet?[5,0,1,2,3,4]:[4,0,1,5,2,3];
  const labels=vertical?["ت","المبلغ","التفاصيل والبيان","سعر المفرد","الكمية"]:["ت","التفاصيل","الكمية","الوحدة","السعر","المبلغ الكلي"];
  indices.forEach((idx,i)=>table.columns[idx]={...column(),order:i,label:labels[i],width:idx===0?3:i===0?.55:1.4,align:idx===0?"right":"center"});
  if(vertical&&sheet)table.columns[2]={...column(),hidden:true};
 }
 return d;
}
export const dimensions=(d:Design)=>d.landscape?[d.height,d.width]:[d.width,d.height];
export function resize(d:Design,key:string):Design{
 const thermal=key.startsWith("حراري");
 const [width,height]=papers[key]||[d.width,d.height];
 const margin=thermal?3:12;
 return {...d,paper:key,width,height,landscape:false,auto:thermal,top:margin,bottom:margin,left:margin,right:margin,edge:thermal?1.5:5,
 blocks:d.blocks.map(b=>thermal?{...b,size:Math.min(b.size,8),pad:.6,row:6,h:Math.min(10,b.h)}:b)};
}
export const paymentHeaders=["التاريخ","الطريقة","المبلغ","البيان"];
export const planHeaders=["القسط","الاستحقاق","المبلغ","المسدّد","المتبقي","الحالة"];
function part(n:number,date:string,total:number,remaining:number){
 const today=new Date().toLocaleDateString("sv-SE");
 return [n,date,total,total-remaining,remaining,remaining===0?"مسدّد":date<today?"متأخر":remaining<total?"جزئي":"مستحق"]
}
export function receiptDoc(p:Payment):Doc{
 return {id:p.id,title:"سند قبض",label:p.customerName+" · "+p.date.slice(0,10)+" · "+p.id.slice(-6),party:p.customerName,date:p.date,headers:["الطريقة","المبلغ"],rows:[[p.method||"غير محدد",p.amount]],note:p.notes,fields:{"طريقة الدفع":p.method||"","المسدّد":p.amount,"تفقيط المسدّد":words(p.amount)}};
}
export function sale(i:Invoice,c?:Customer,products:Product[]|Map<string,Product>=[],statement=false):Doc{
 const items=(i.items||[]).filter(x=>!x.isSeparator&&!x.isRemainingRow&&!x.isPaymentRow&&(statement||!x.sheetReference));
 const amount=getInvoiceLedgerTotals(i);
 if(statement){
  amount.sales=items.reduce((n,x)=>n+statementAmount(x),0);
  amount.paid=statementPaid(i);amount.remaining=Math.max(0,amount.sales-amount.paid);
 }
 const discount=items.filter(r=>r.isDiscountRow).reduce((v,r)=>v+Math.abs(r.total),0);
 const paid=(i.items||[]).filter(x=>x.isPaymentRow||x.isSeparator&&x.paidAmount);
 const remaining=amount.remaining;
 return {id:i.id,label:i.invoiceNumber+" · "+i.customerName,title:"فاتورة بيع",party:i.customerName,date:i.date,note:i.notes,reference:i.invoiceNumber,
 extra:{headers:["الوحدة","الباركود","التصنيف","تاريخ التسليم"],rows:items.map(x=>{const product=Array.isArray(products)?products.find(p=>p.id===x.productId):products.get(x.productId||"");return [x.unit||"",product?.barcode||"",product?.category||"",x.deliveryDate||""]})},
 headers:["البيان","الكمية","سعر الوحدة","المبلغ"],rows:items.map(x=>[x.details,x.isDiscountRow||x.sheetReference?"":x.quantity,x.isDiscountRow||x.sheetReference?"":x.unitPrice,statementAmount(x)]),
 totals:[["الإجمالي",amount.sales],["المسدّد",amount.paid],["المتبقي",remaining]],
 fields:{"هاتف العميل":i.customerPhone||c?.phone||"","عنوان العميل":i.customerAddress||c?.address||"","رقم العميل":c?.clientCode||i.customerId,"الكفيل":c?.profile?.guarantorName||"","الموظف":i.employeeName||"","الاستحقاق":i.dueDate||"","طريقة الدفع":i.initialPaymentMethod||"","حالة السداد":remaining?amount.paid?"جزئي":"غير مسدّد":"مسدّد","نوع البيع":i.installments?.length?"أقساط":remaining?"آجل":"مسدّد","نقطة البيع":i.pos?.terminal||"","قبل الخصم":amount.sales+discount,"الخصم":discount,"الصافي":amount.sales,"عدد البنود":items.filter(x=>!x.isDiscountRow).length,"الكمية":amount.quantity,"عدد الأقساط":i.installments?.length||0},
 payments:{headers:paymentHeaders,rows:paid.map(x=>[x.paidDate||i.date,x.paymentMethod||x.method||"",x.isSeparator?x.paidAmount||0:statementAmount(x),x.paidNote||x.details||""])},
 plan:{headers:planHeaders,rows:(i.installments||[]).map((p,j)=>part(j+1,p.dueDate,p.amount,Math.max(0,p.amount-p.paidAmount)))}};
}
export function sheetDoc(c:Customer,s:AccountingSheet):Doc{
 const x=s.invoiceExtras,t=sheetTotals(s.rows,x),paid=sourcePaid(s),a=x?.installmentAgreement,ps=(x?.installmentPayments||[]).filter(p=>!p.cancelledAt);
 return {id:s.id,title:"قائمة حسابية",label:c.name+" · "+s.name,reference:s.name,party:c.name,date:s.createdAt,note:x?.notes,
 headers:["البيان","الكمية","الوحدة","السعر","المبلغ"],rows:s.rows.filter(r=>!r.isSeparator).map(r=>[r.details,r.quantity,r.unit||"",r.unitPrice,r.sheetReference?.amount??r.total]),
 fields:{"الخصم":t.discountAmount,"قبل الخصم":t.total,"الصافي":t.netTotal,"هاتف العميل":c.phone,"عنوان العميل":c.address||"","الشروط":x?.terms||"","الاستحقاق":x?.dueDate||"","دفعة مقدمة":a?.downPayment||0},
 totals:[["الإجمالي",t.netTotal],["المسدّد",paid],["المتبقي",Math.max(0,t.netTotal-paid)]],
 payments:{headers:paymentHeaders,rows:[...(a?.downPayment?[[a.createdAt.slice(0,10),"دفعة مقدمة",a.downPayment,""]]:[]),...ps.map(p=>[p.date,p.method||"",p.amount,p.notes||""])]},
 plan:{headers:planHeaders,rows:a?allocateInstallmentPayments(a,ps).map((r,j)=>part(j+1,r.dueDate,r.amount,r.remaining)):[]}};
}
export function sample(n=3):Doc{
 const total=n*24000;
 return {id:"demo",label:"معاينة تجريبية",title:"فاتورة تجريبية",reference:"INV-1042",party:"أحمد علي",date:"2026-12-19",headers:["البيان","الكمية","السعر","المبلغ"],
 extra:{headers:["الوحدة","الباركود","التصنيف","تاريخ التسليم"],rows:Array.from({length:n},(_,i)=>["قطعة",String(1000+i),"كهربائيات","2026-12-20"])},
 rows:Array.from({length:n},(_,i)=>[["مصباح سقفي","جهاز حماية كهربائي","وصلة كهربائية"][i%3],2,12000,24000]),
 totals:[["الإجمالي",total],["المسدّد",12000],["المتبقي",total-12000]],fields:{"الكمية":2*n,"عدد البنود":n,"الخصم":0,"الصافي":total,"الاستحقاق":"2027-01-19"},
 payments:{headers:paymentHeaders,rows:[["2026-12-19","نقدي",12000,"دفعة"]]},plan:{headers:planHeaders,rows:[part(1,"2027-01-19",total-12000,total-12000)]}};
}
export const values=(doc:Doc,s:SystemSettings)=>({
 "المؤسسة":s.companyName||"","هاتف المؤسسة":s.companyPhone||"","عنوان المؤسسة":s.companyAddress||"","وصف النشاط":s.companyDescription||"",
 "تفقيط الإجمالي":words(Number(doc.totals?.[0]?.[1])),"تفقيط المتبقي":words(Number(doc.totals?.find(r=>r[0]==="المتبقي")?.[1])),
 "العنوان":doc.title,"الرقم":doc.reference||doc.id,"التاريخ":doc.date?.slice(0,10)||"","الطرف":doc.party||"","ملاحظات":doc.note||"","العملة":s.currency||"",
 "وقت الطباعة":new Date().toLocaleTimeString("en-GB"),"تاريخ الطباعة":new Date().toLocaleDateString("sv-SE"),
 ...Object.fromEntries(doc.totals||[]),...doc.fields
} as Record<string,Cell>);
export function parseDesign(raw:string):Design{
 if(raw.length>700000)throw Error("حجم التصميم كبير");
 const data=JSON.parse(raw);
 if(data?.version!==1||!Array.isArray(data.blocks)||data.blocks.length>150)throw Error("ملف تصميم غير صالح");
 function read<T extends object>(base:T,src:any){
   for(const key of Object.keys(base) as (keyof T)[]){
    const v=src?.[key];
    if(typeof v===typeof base[key]&&typeof v!=="object"){
     if(typeof v==="number"&&(!Number.isFinite(v)||Math.abs(v)>5000))throw Error("قيمة خارج النطاق");
     base[key]=v;
    }
   }return base;
 }
 const d=read(design(),data);
 const ids=new Set<string>();
 d.blocks=data.blocks.map((r:any)=>{
   if(!r||!Object.hasOwn(kinds,r.type)||!r.id||typeof r.id!=="string"||ids.has(r.id))throw Error("عنصر غير صالح");
   ids.add(r.id);const b=read(block(r.type),r);
   for(const k of Object.keys(r.columns||{}))if(/^\d{1,3}$/.test(k))b.columns[k]=read(column(),r.columns[k]);
   for(const k of Object.keys(r.styles||{}))if(/^(row|col|cell):-?\d{1,6}(:\d{1,4})?$/.test(k)){
    const a=read(cellStyle(),r.styles[k]);if(a.size<0||a.size>100)throw Error("راجع حجم الخط");b.styles[k]=a;
   }
   if(b.size<4||b.spacing<.8||b.row<1||b.h<0||b.pad<0||b.minimum>200||b.w<1||b.w>100||b.line<0||b.radius<0)throw Error("راجع أبعاد العنصر");
   return b
 });
 if(d.width<40||d.height<40||d.width>500||d.height>1500||d.decimals<0||d.decimals>4||d.thick<0||d.radius<0)throw Error("راجع أبعاد الصفحة");
 return d;
}
