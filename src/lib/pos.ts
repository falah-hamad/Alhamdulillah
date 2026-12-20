import type {Invoice, InvoiceItem, Product} from "../types";
import {getInvoiceLedgerTotals} from "./debtLedgerSources";

export const posPages = {
  "pos-dashboard":"لوحة نقاط البيع", pos:"بدء البيع", "pos-held":"الفواتير المعلقة",
  "pos-history":"سجل عمليات البيع", "pos-returns":"المرتجعات والاستبدال",
  "pos-cash":"إدارة الصندوق", "pos-sessions":"الجلسات", "pos-shifts":"الورديات",
  "pos-devices":"الأجهزة", "pos-staff":"موظفو نقاط البيع والصلاحيات",
  "pos-reports":"تقارير نقاط البيع", "pos-settings":"إعدادات نقاط البيع",
} as const;
export type PosPage = keyof typeof posPages;
export type Stamp = {device:string; terminal:string; session:string; staff:string; operator:string; shift:string; at:string; day:string};
export type Ticket = Stamp & {paid:number; total:number; method:string; heldId?:string; cost:number; discount:number};
export type Adjustment = Stamp & {printSnapshot?:import("../studio/invoiceDesign").InvoicePrintSnapshot|null;id:string; returned:number; replacement:number; change:number; method:string; description:string; costChange:number};
export type Draft = {cart:InvoiceItem[]; customerId:string; discount:string; note:string; price:"retail"|"wholesale"; method:string; mode:"cash"|"credit"|"installments"; paid:string; date:string; count:string; frequency:"weekly"|"monthly"};
export type Rights = {sell:boolean; discount:boolean; credit:boolean; returns:boolean; drawer:boolean; reports:boolean};
export const ownerRights:Rights={sell:true,discount:true,credit:true,returns:true,drawer:true,reports:true};
export const defaultRules = {walkIn:true, credit:true, requireSession:false, maxDiscount:100, print:false};
type Base = {id:string; at:string};
export type Session = Base & {kind:"session";device:string; terminal:string; staff:string; operator:string; shift:string; opening:number; closed?:string; counted?:number; expected?:number};
export type Move = Base & {kind:"move";session:string; amount:number; reason:string};
export type Staff = Base & {kind:"staff";name:string;enabled:boolean;rights:Rights};
export type Terminal = Base & {kind:"device";name:string;enabled:boolean};
export type Shift = Base & {kind:"shift";name:string;staff:string;start:string;end:string;enabled:boolean};
export type Hold = Base & {kind:"hold";draft:Draft;device:string;operator:string;cancelled?:boolean};
export type Rules = Base & {kind:"rules"} & typeof defaultRules;
export type PosRecord = Session | Move | Staff | Terminal | Shift | Hold | Rules;
export const round = (v:number)=>Math.round(v*100)/100;
export const day = (d=new Date())=>d.toLocaleDateString("sv-SE");
export const uid = ()=>crypto.randomUUID();
export const now = ()=>new Date().toISOString();
export function activities(invoices:Invoice[]){
  return invoices.flatMap(i=>{
    const p=i.pos;
    if (!p || i.isDeleted) return [];
    const initial={...p,invoice:i,description:"بيع",sale:p.total,returned:0,received:p.paid,profit:round(p.total-p.cost),isSale:true};
    return [initial,...(i.posAdjustments||[]).map(a=>({...initial,...a,sale:a.replacement,
      received:a.change,profit:round(a.replacement-a.returned-a.costChange),isSale:false,discount:0}))];
  }).sort((a,b)=>b.at.localeCompare(a.at));
}
export function totals(rows:ReturnType<typeof activities>) {
  const sum=(f:(r:typeof rows[number])=>number)=>round(rows.reduce((s,r)=>s+f(r),0));
  return {count:rows.filter(r=>r.isSale).length, sales:sum(r=>r.sale), returns:sum(r=>r.returned),
    net:sum(r=>r.sale-r.returned), profit:sum(r=>r.profit), received:sum(r=>r.received),
    cash:sum(r=>r.method==="نقدي"?r.received:0), discount:sum(r=>r.discount)};
}
export function drawer(s:Session,rows:ReturnType<typeof activities>,moves:Move[]){
  const cash=totals(rows.filter(r=>r.session===s.id)).cash;
  const manual=round(moves.filter(m=>m.session===s.id).reduce((v,m)=>v+m.amount,0));
  return {cash,manual,expected:round(s.opening+cash+manual)};
}
export function availableHolds(holds:Hold[],invoices:Invoice[]){
  const issued=new Set(invoices.map(i=>i.pos?.heldId));
  return holds.filter(h=>!h.cancelled && !issued.has(h.id));
}
export function checkSale(amount:number,discount:number,credit:boolean,rights:Rights,limit:number){
  if (!rights.sell) throw Error("لا توجد صلاحية للبيع.");
  if (credit && !rights.credit) throw Error("البيع الآجل والتقسيط غير متاحين.");
  if (!Number.isFinite(amount) || !Number.isFinite(discount) || amount<=0 || discount<0 || amount<=discount)
    throw Error("تحقق من إجمالي الفاتورة والخصم.");
  if (discount>0 && (!rights.discount || discount*100>amount*limit+1e-7)) throw Error("الخصم يتجاوز الحد المسموح.");
}

// One invoice update reconciles both stock deltas and the actual cash difference.
export function adjustSale(invoice:Invoice,lineId:string,qty:number,replacement:Product|undefined,
  units:number,method:string,stamp:Stamp):Invoice{
  const item=invoice.items.find(i=>i.id===lineId && i.productId && !i.isPaymentRow && !i.isSeparator);
  if (!invoice.pos || !item || !Number.isFinite(qty) || qty<=0 || qty>item.quantity) throw Error("تحقق من الصنف والكمية.");
  if (invoice.installments?.length) throw Error("لا يمكن تعديل فاتورة ذات جدول أقساط من هذه الشاشة.");
  if (replacement && (replacement.id===item.productId || replacement.isDeleted || !Number.isFinite(units) ||
    units<=0 || units>replacement.quantity || !Number.isFinite(replacement.salePrice) || replacement.salePrice<0))
    throw Error("تحقق من البضاعة البديلة والكمية المتاحة.");
  const old=getInvoiceLedgerTotals(invoice);
  const gross=round(item.total*qty/item.quantity);
  const subtotal=invoice.items.reduce((s,i)=>s+(i.productId && !i.isPaymentRow && !i.isSeparator?i.total:0),0);
  if (!Number.isFinite(gross) || gross<=0 || subtotal<=0) throw Error("قيمة البند غير صالحة.");
  let returned=gross;
  const items:InvoiceItem[]=invoice.items.flatMap(i=>{
    if(i.id===lineId) return qty===item.quantity ? [] : [{...i,quantity:i.quantity-qty,total:round(i.total-gross)}];
    if(!i.isDiscountRow)return [i];
    const share=round(Math.abs(i.total)*gross/subtotal);
    returned=round(returned-share);
    const left=round(i.total+share);
    return left?[{...i,total:left,unitPrice:left}]:[];
  });
  if(returned<=0 || returned>round(old.sales)) throw Error("المرتجع يتجاوز صافي الفاتورة. راجع الإشعارات الدائنة.");
  const value=replacement?round(replacement.salePrice*units):0;
  if(replacement) items.push({id:uid(),productId:replacement.id,details:replacement.name,quantity:units,
    unitPrice:replacement.salePrice,total:value,unitCost:replacement.purchasePrice});
  const total=round(old.sales-returned+value);
  // Reduce unpaid debt first. Collect any increase in full, preserving previous debt.
  const change=round(value>returned?value-returned:Math.min(0,total-old.paid));
  const description=(replacement?"استبدال":"مرتجع")+" · "+item.details+" × "+qty+
    (replacement?" ← "+replacement.name+" × "+units:"");
  if(change) items.push({id:uid(),details:change<0?"رد مبلغ مرتجع":"تحصيل فرق استبدال",isPaymentRow:true,
    isRefundRow:change<0,quantity:1,unitPrice:change,total:change,paidDate:stamp.day,paidNote:description+" · "+method,paymentMethod:method});
  const event:Adjustment={...stamp,id:uid(),returned,replacement:value,description,change,method,
    costChange:round((replacement?.purchasePrice||0)*units-(item.unitCost||0)*qty)};
  return {...invoice,items,grandTotal:total,paidAmount:round(old.paid+change),remainingAmount:round(total-old.paid-change),
    posAdjustments:[...(invoice.posAdjustments||[]),event]};
}
