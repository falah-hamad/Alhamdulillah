import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import type {PrintKind} from "../lib/templatePrintData";
import {templateDesign} from "./invoiceDesign";
import {sample,openAccountSample,values,type Design,type Doc} from "./model";
import {returnSample} from "./returnPresets";
import {movementSample} from "./movementPresets";
import type {SystemSettings} from "../types";

const supplier=["purchases","purchaseReturns","purchaseOrders","purchaseReceipt","supplierPayments"];
const regular=["sales","openAccount","statement","pos","quotes","orders","purchases","purchaseReturns","sheets"];
export function templateExample(kind:PrintKind):Doc{
 if(kind==="invoiceMovements")return movementSample();
 if(kind==="salesReturns")return returnSample();
 if(kind==="openAccount")return openAccountSample();
 const doc=sample();
 if(supplier.includes(kind))return {...doc,title:kind==="purchaseReturns"?"مرتجع مشتريات":"فاتورة شراء",settlementTimeline:undefined,payments:undefined,plan:undefined,fields:{"هاتف المورد":"","عنوان المورد":""}};
 return doc;
}

// Data table roles: description, quantity, price, amount. Preserve the
// matching column formats even if the receiving table has another order.
function roles(k:PrintKind){
 return k==="invoiceMovements"?[2,8,6,7]:k==="salesReturns"?[0,1,2,5]:k==="sheets"?[0,1,3,4]:[0,1,2,3];
}
export function importTemplate(source:PrintTemplate,target:PrintKind){
 const from=source.documentKind||"sales";
 const design:Design=JSON.parse(JSON.stringify(templateDesign(source,from)));
 const warnings=new Set<string>();
 const template:PrintTemplate={...defaultPrintTemplate,name:(source.name+" · نسخة").slice(0,90),documentKind:target,design,isDefault:false};
 if(from===target)return {template,warnings:[] as string[]};
 const destination=templateExample(target);
 const known=new Set([...Object.keys(values(destination,{} as SystemSettings)),"هاتف العميل","عنوان العميل","الشروط","الاستحقاق","دفعة مقدمة","طريقة الدفع","حالة السداد","نوع البيع","رقم العميل","الموظف"]);
 const rename=(name:string)=>{
   if(supplier.includes(target))name=name.replace(/^(هاتف|عنوان) العميل$/,"$1 المورد");
   else if(regular.includes(target))name=name.replace(/^(هاتف|عنوان) المورد$/,"$1 العميل");
   if(name==="سبب المرتجع"&&target==="invoiceMovements")name="سبب الحركة";
   if(name==="سبب الحركة"&&target==="salesReturns")name="سبب المرتجع";
   if(!known.has(name))warnings.add(name);
   return name;
 };
 const original=roles(design.invoiceSchema==="sheet"?"sheets":from),next=roles(target);
 delete design.invoiceSchema;
 for(const b of design.blocks){
   if(b.type==="field")b.text=rename(b.text);
   if(b.type==="text")b.text=b.text.replace(/\{\{([^{}]+)\}\}/g,(_,key)=>"{{"+rename(key)+"}}");
   if(b.type==="table"&&(original.join()!==next.join()||!regular.includes(from)||!regular.includes(target))){
     warnings.add("تختلف أعمدة الجدول، راجع عناوينها وتنسيقها");
     const prior=b.columns;
     b.columns={};
     original.forEach((index,i)=>{
       const c=prior[index];
       if(c)b.columns[next[i]]={...c,label:""};
     });
     if(from==="salesReturns"&&target==="invoiceMovements"&&prior[3])b.columns[9]=prior[3];
     if(from==="invoiceMovements"&&target==="salesReturns"&&prior[9])b.columns[3]=prior[9];
   }
   if(b.type==="totals"&&b.only){
     const supported=new Set(destination.totals?.map(([k])=>k));
     if(b.only.split("|").some(k=>!supported.has(k))){
       warnings.add("حقول الإجماليات المخصصة، ستظهر إجماليات النوع الجديد");
       b.only="";
     }
   }
   if((b.type==="payments"||b.type==="plan")&&!destination.settlementTimeline)
     warnings.add(b.type==="payments"?"جدول التسديدات":"جدول الأقساط");
 }
 return {template,warnings:[...warnings]};
}
