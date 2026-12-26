import {invoiceInstallmentRemaining} from "./returnInstallments";
import type {Customer, Invoice, Payment, SystemSettings} from "../types";
import {customerSources, isStatementKey, statementPaid, sheetNet} from "./sheetReferences";
import {getCustomerAccountingSheets} from "./accountingSheets";
import {calendarDate} from "./calendarDate";
import {allocateInstallmentPayments, pinPayments} from "../components/AccountingInstallmentSchedule";
import {recordReceiptChanges} from "./receiptHistory";

export const clientPages:Record<string,string> = {
  "client-home":"لوحة العملاء", customers:"إدارة العملاء", "client-add":"إضافة عميل جديد",
  "client-groups":"تصنيفات ومجموعات العملاء", ledger:"حسابات العملاء وكشوف الحساب",
  "client-collections":"مدفوعات وتحصيلات العملاء", "client-plans":"أقساط العملاء",
  overdue:"المستحقات والمتأخرات", "client-calendar":"المواعيد والتذكيرات",
  "client-contact":"جهات الاتصال والتواصل", "client-crm":"إدارة علاقات العملاء",
  "client-rewards":"برامج الولاء والمكافآت", "client-reports":"تقارير وإحصائيات العملاء",
  "client-settings":"إعدادات العملاء"
};
export const optionalPages = Object.keys(clientPages).slice(8,12);
export function clientAllowed(page:string, settings:SystemSettings){
  const module = ["ledger","client-collections","client-plans","overdue"].includes(page)?"receivables":"customers";
  return (settings.businessSetup?.enabledModules?.includes(module) ?? true) &&
    !(optionalPages.includes(page) && settings.customerOptions?.hidden?.includes(page));
}
export type ClientOptions = {
  groups?:string[]; hidden?:string[]; requirePhone?:boolean; requireAddress?:boolean;
  uniquePhone?:boolean; numbering?:boolean; limit?:number; block?:boolean; rate?:number;
  goodDays?:number; alerts?:boolean; guarantor?:boolean; documents?:boolean;
}
export type ClientEvent = {id:string;type:string;note:string;date:string;amount:number;alert:string;status:string};
export const day=(d=new Date())=>d.toLocaleDateString("sv-SE");
export const phoneKey=(v:string)=>v.replace(/[٠-٩]/g,n=>String("٠١٢٣٤٥٦٧٨٩".indexOf(n))).replace(/\D/g,"").replace(/^00964/,"964").replace(/^0(?=7)/,"964");
export type Due = {
 id:string; partyId:string; name:string; document:string; documentId?:string; source:string;
 installment?:string; paidAmount?:number; returnCreditApplied?:number; amount:number; total:number; dueDate?:string;
};
const round=(v:number)=>Math.round(v*100)/100;
export function clientDues(c:Customer, invoices:Invoice[]):Due[]{
  if(c.isDeleted)return [];
  const byId=new Map(invoices.filter(i=>i.customerId===c.id&&!i.isDeleted).map(i=>[i.id,i]));
  const {sources,ownBalances}=customerSources(c,[...byId.values()]);
  const rows:Due[]=[];
  for(const s of sources){
    const inv=isStatementKey(s.id)?byId.get(s.id.slice(10)):undefined;
    const x=s.invoiceExtras, plan=x?.installmentAgreement;
    const parts=plan?allocateInstallmentPayments(plan,(x?.installmentPayments||[]).filter(p=>!p.cancelledAt)):
      (inv?.installments||[]).map(i=>({...i,remaining:invoiceInstallmentRemaining(i)}));
    const balance=ownBalances.get(s.id)||0;
    const base={partyId:c.id,name:c.name,source:s.id,documentId:inv?.id};
    const label=inv?.displayName||inv?.invoiceNumber||s.name;
    const key=JSON.stringify([c.id,s.id]);
    const scheduled=round(parts.reduce((n,p)=>n+p.remaining,0));
    // Never assign a linked payment or refund to a specific installment by guesswork.
    if(scheduled>balance){
      if(balance)rows.push({...base,id:key,document:label+" · راجع فروقات الأقساط",amount:balance,total:balance});
      continue;
    }
    parts.forEach((p,i)=>rows.push({...base,id:key+p.id,document:label+" · قسط "+(i+1),
      amount:p.remaining,total:p.amount,installment:p.id,dueDate:calendarDate(p.dueDate),...(inv?.installments?.find(row=>row.id===p.id)?{paidAmount:inv.installments.find(row=>row.id===p.id)!.paidAmount,returnCreditApplied:inv.installments.find(row=>row.id===p.id)!.returnCreditApplied}: {})}));
    if(balance>scheduled)rows.push({...base,id:key,document:label+(parts.length?" · غير مجدول":""),
      amount:round(balance-scheduled),total:round(balance-scheduled),dueDate:parts.length?undefined:calendarDate(inv?.dueDate||x?.dueDate)});
  }
  return rows;
}
type Receipt=Omit<Payment,"id"|"createdAt">;
export function postReceipt(c:Customer,invoices:Invoice[],target:string,p:Receipt,id:string,at:string){
  const due=clientDues(c,invoices).find(d=>d.id===target);
  if(!due||p.customerId!==c.id||!(p.amount>0&&p.amount<=due.amount)||!calendarDate(p.date))throw Error("راجع تاريخ السند والمبلغ المتبقي على المستند.");
  if(due.documentId){
    const inv=invoices.find(i=>i.id===due.documentId)!;
    if(inv.items.some(i=>i.id===id)) throw Error("السند مسجّل");
    const before=statementPaid(inv), paidAmount=round(before+p.amount);
    const items=[...inv.items];
    if(before>0&&!items.some(i=>i.isPaymentRow||i.isSeparator))items.push({id:"prior-"+inv.id,details:"تسديد سابق",quantity:1,unitPrice:before,total:before,isPaymentRow:true,paidDate:inv.date});
    items.push({id,details:"سند قبض",quantity:1,unitPrice:p.amount,total:p.amount,isPaymentRow:true,
      paidDate:p.date,paidNote:p.notes||due.document,paymentMethod:p.method,createdAt:at,...(due.installment?{installmentId:due.installment}:{})});
    const invoice:Invoice={...inv,items,paidAmount,remainingAmount:round(Math.max(0,inv.grandTotal-paidAmount))};
    if(inv.installments)invoice.installments=inv.installments.map(i=>{
      if(i.id!==due.installment)return i;
      const paidAmount=round(i.paidAmount+p.amount);
      return {...i,paidAmount,status:paidAmount>=i.amount?"paid":"partial"};
    });
    return {invoice,receiptId:"ledger-vertical-"+inv.id+"-"+id};
  }
  const accountingSheets=getCustomerAccountingSheets(c).map(s=>{
    if(s.id!==due.source)return s;
    const x=s.invoiceExtras||{},old=(x.installmentPayments||[]).filter(p=>!p.cancelledAt);
    if(old.some(i=>i.id===id))throw Error("السند مسجّل");
    const previous=x.installmentAgreement?pinPayments(x.installmentAgreement,old):old;
    const next=recordReceiptChanges(x,[...previous,{id,recordedAt:at,amount:p.amount,date:p.date,method:p.method,
      notes:p.notes||due.document,...(due.installment?{installmentId:due.installment}:{})}],at);
    return {...s,invoiceExtras:{...next,updatedAt:at}};
  });
  return {customer:{...c,accountingSheets},receiptId:"ledger-accounting-"+c.id+"-"+id};
}
export function approveCredit(c:Customer,invoices:Invoice[],settings:SystemSettings,increase:number,notify:(msg:string)=>void){
  const config=settings.customerOptions,limit=c.creditLimit??config?.limit;
  if(!limit||increase<=0)return true;
  const projected=round(customerSources(c,invoices).remaining+increase);
  if(projected<=limit)return true;
  const message="رصيد "+c.name+" بعد العملية "+projected+" يتجاوز الحد الائتماني "+limit;
  if(config?.block){notify(message);return false}
  return window.confirm(message+"، هل تريد المتابعة؟");
}
export function clientSales(c:Customer,invoices:Invoice[]){
  return [...invoices.filter(i=>i.customerId===c.id&&!i.isDeleted).flatMap(i=>
    [...(i.salesReturnBase?.items||i.items).filter(r=>!r.sheetReference&&!r.isSeparator&&!r.isPaymentRow&&!r.isRemainingRow&&!r.openingBalance)
      .map(r=>({id:i.id,date:(r.createdAt||i.date||i.createdAt).slice(0,10),amount:Number(r.total||r.unitPrice||0),cost:(r.unitCost||0)*r.quantity})),
      ...(i.salesReturns||[]).map(r=>({id:r.id,date:r.at.slice(0,10),amount:-r.amount,cost:-(r.lines.filter(l=>l.disposition==="restock").reduce((n,l)=>n+(l.unitCost||0)*l.quantity,0))||0}))]),
    ...getCustomerAccountingSheets(c).flatMap(s=>{
      const rows=s.rows.filter(r=>!r.sheetReference&&!r.isSeparator&&!r.isSalesReturnAdjustment);
      const raw=rows.reduce((n,r)=>n+Number(r.total||r.unitPrice*r.quantity||0),0);
      const returns=(s.salesReturns||[]).reduce((n,r)=>n+r.amount,0);
      const net=Math.max(0,sheetNet(s)+returns-s.rows.reduce((n,r)=>n+(r.sheetReference?.amount||0),0));
      return [...rows.map(r=>({id:s.id,date:(r.createdAt||s.createdAt).slice(0,10),amount:raw?net*Number(r.total||r.unitPrice*r.quantity||0)/raw:0,cost:(r.unitCost||0)*r.quantity})),
        ...(s.salesReturns||[]).map(r=>({id:r.id,date:r.at.slice(0,10),amount:-r.amount,cost:-(r.lines.filter(l=>l.disposition==="restock").reduce((n,l)=>n+(l.unitCost||0)*l.quantity,0))||0}))];
    })];
}
