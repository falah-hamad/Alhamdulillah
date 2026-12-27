import {captureMovementRollback,type MovementRollback} from "./movementCancellation";
import type {Stamp} from "./pos";
import {allocateReturnAgainstInstallments} from "./returnInstallments";
import type { AccountingInvoiceExtras, AccountingSheetRow, Customer, Invoice, InvoiceItem, Product, ProductStockMovement } from "../types";
import type { InvoicePrintSnapshot } from "../studio/invoiceDesign";
import { getInvoiceLedgerTotals } from "./debtLedgerSources";
import {sheetTotals} from "./sheetReferences";

export type ReturnDisposition = "restock" | "damaged" | "credit-only" | "legacy-untracked";
export type ReturnLineInput = { lineId: string; quantity: number; disposition: ReturnDisposition };
export type SalesReturnRequest = {
  id: string; at: string; reason: string; lines: ReturnLineInput[];
  refundAmount: number; method: string; expected: string; creditOnlyAmount?: number; posStamp?: Stamp;
  printSnapshot?: InvoicePrintSnapshot | null;
  captureRollback?:boolean;
  origin?:import("./invoiceMovements").MovementOrigin;
};
export type SalesReturnLine = ReturnLineInput & {
  productId: string; name: string; originalUnitPrice: number; unitCost?: number;
  gross: number; discount: number; amount: number;
  quantityBefore?:number; quantityAfter?:number;
};
export type SalesReturnRecord = {
  origin?:import("./invoiceMovements").MovementOrigin;
  id: string; kind?: "credit-note" | "return"; invoiceId: string; invoiceNumber: string; customerId: string; customerName: string;
  at: string; reason: string; lines: SalesReturnLine[];
  amount: number; gross: number; discount: number; before: number; debtApplied: number;
  after: number; refundAmount: number; creditAmount: number; method: string;
  requestKey: string; rollback?:MovementRollback; protectedReceiptIds?:string[]; posStamp?: Stamp; installmentAllocations?: {installmentId:string;amount:number}[]; creditSettlements?: ReturnCreditSettlement[]; printSnapshot?: InvoicePrintSnapshot | null;
};
export type ReturnBase = { capturedAt: string; items: InvoiceItem[]; total: number; paid: number; invoiceExtras?:Invoice["invoiceExtras"]; installments?:Invoice["installments"] };

function cents(n: number): number {
  const v = Math.round(n * 100);
  if (!Number.isFinite(n) || !Number.isSafeInteger(v)) throw Error("المبلغ غير صالح.");
  return v;
}
const money = (n: number) => n / 100;
const isGoods = (i: InvoiceItem) => (!!i.productId||!!i.movementUntracked) && i.quantity > 0 && !i.isPaymentRow && !i.isSeparator && !i.isRemainingRow && !i.isDiscountRow && !i.sheetReference;
export function creditedQuantity(invoice: Invoice, lineId: string): number {
  return (invoice.salesReturns || []).flatMap(r=>r.lines).filter(l=>l.lineId===lineId&&l.disposition==="credit-only").reduce((n,l)=>n+l.quantity,0);
}
const usesLedgerRows=(i:Invoice)=>!!i.embeddedSheetId||!!i.invoiceExtras;
const ledgerPriorLines=(i:Invoice)=>{const records=i.salesReturns||[];const start=i.embeddedSheetId?0:i.salesReturnProjectionStart??records.length;return [...records.slice(0,start).flatMap(r=>r.lines).filter(l=>l.disposition==="credit-only"),...records.slice(start).flatMap(r=>r.lines)];};
const isEmbeddedGoods=(i:InvoiceItem)=>i.quantity>0&&!i.isSalesReturnAdjustment&&!i.isPaymentRow&&!i.isSeparator&&!i.isRemainingRow&&!i.isDiscountRow&&!i.sheetReference&&!!i.details?.trim()&&i.total>=0;
export const availableReturnQuantity = (invoice: Invoice,line: InvoiceItem) => Math.max(0,line.quantity-(usesLedgerRows(invoice)?ledgerPriorLines(invoice).filter(l=>l.lineId===line.id).reduce((n,l)=>n+l.quantity,0):creditedQuantity(invoice,line.id)));
export const returnGoods = (invoice: Invoice) => (invoice.items||[]).filter(i=>(usesLedgerRows(invoice)?isEmbeddedGoods(i):isGoods(i))&&availableReturnQuantity(invoice,i)>1e-8);
export function availableStockReturnQuantity(invoice:Invoice,line:InvoiceItem):number{
 if(!invoice.embeddedSheetId)return line.productId?availableReturnQuantity(invoice,line):0;
 if(!line.productId||line.stockPostedProductId!==line.productId)return 0;
 const prior=(invoice.salesReturns||[]).flatMap(r=>r.lines).filter(l=>l.lineId===line.id&&(l.disposition==="restock"||l.disposition==="damaged")).reduce((n,l)=>n+l.quantity,0);
 return Math.max(0,Math.min(availableReturnQuantity(invoice,line),(Number(line.stockPostedQuantity)||0)-prior));
}
export function returnUnavailable(invoice: Invoice,financialOnly=false,allowPos=false): string {
  if (invoice.isDeleted || invoice.invoiceExtras?.status === "draft") return "لا يمكن إرجاع فاتورة محذوفة أو مسودة.";
  if(invoice.embeddedReturnBlocked)return invoice.embeddedReturnBlocked;
  if (invoice.pos&&!allowPos) return "استخدم مرتجعات واستبدال نقاط البيع.";
  if ((invoice.items||[]).some(row => row.sheetReference)) return "هذه الفاتورة تستخدم كشفاً مرتبطاً أو تسديدات خاصة؛ يلزم تسويتها من مسارها المحاسبي.";
  if (!financialOnly&&!returnGoods(invoice).length) return "لا توجد بضاعة متاحة للإرجاع.";
  return "";
}
export function returnVersion(invoice: Invoice): string {
  return JSON.stringify({ id: invoice.id, items: invoice.items, extras: invoice.invoiceExtras, installments: invoice.installments, records: (invoice.salesReturns || []).map(r=>[r.id,(r.creditSettlements||[]).map(e=>e.id)]), movements:(invoice.invoiceMovements||[]).map(b=>[b.id,b.cancelled?.id,b.steps.filter(s=>s.cancelled).map(s=>[s.id,s.cancelled?.id])]) }, (_key,value)=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!=null).map(k=>[k,value[k]])):value);
}
export function hasIncomingInvoiceReference(invoiceId:string,invoices:Invoice[],customer?:Customer):boolean{
 const key="statement:"+invoiceId;
 const rows=[...invoices.filter(i=>i.id!==invoiceId&&!i.isDeleted).flatMap(i=>i.items||[]),
   ...(customer?.accountingSheets||[]).flatMap(s=>s.rows||[]),...(customer?.accountingSheetRows||[])];
 return rows.some(r=>r.sheetReference&&(r.sheetReference.id===key||r.sheetReference.id===invoiceId||(r.sheetReference.includedIds||[]).some(id=>id===key||id===invoiceId)));
}
export function returnedQuantity(invoice: Invoice, lineId: string): number {
  return (invoice.salesReturns || []).flatMap(r=>r.lines).filter(l=>l.lineId===lineId).reduce((n,l)=>n+l.quantity,0);
}
export function customerReturnCredit(invoices: Invoice[], customerId: string): number {
  return money(invoices.filter(i=>i.customerId===customerId&&!i.isDeleted).flatMap(i=>i.salesReturns||[]).reduce((n,r)=>n+cents(availableCredit(r)),0));
}

export function previewSalesReturn(invoice: Invoice, inputs: ReturnLineInput[],creditOnlyAmount?:number,allowPos=false) {
  const financialOnly=creditOnlyAmount!==undefined;
  const unavailable = returnUnavailable(invoice,financialOnly,allowPos);
  if (unavailable) throw Error(unavailable);
  if (financialOnly){
    const amount=cents(creditOnlyAmount!);const ledger=getInvoiceLedgerTotals(invoice),sales=cents(ledger.sales),paid=cents(ledger.paid);
    if(inputs.length||amount<=0||money(amount)!==creditOnlyAmount||amount>sales||paid<0)throw Error("أدخل مبلغ إشعار دائن موجباً لا يتجاوز صافي البيع.");
    const before=Math.max(0,sales-paid),debtApplied=Math.min(amount,before);
    if(invoice.installments?.length)allocateReturnAgainstInstallments(invoice.installments,money(before),money(debtApplied));
    return {lines:[] as SalesReturnLine[],gross:money(amount),discount:0,amount:money(amount),before:money(before),debtApplied:money(debtApplied),after:money(before-debtApplied),entitlement:money(amount-debtApplied),net:money(sales-amount),paid:money(paid)};
  }
  if(inputs.length>100)throw Error("يمكن اعتماد 100 بند كحد أقصى في المستند الواحد؛ قسّم المرتجع الكبير إلى مستندات مستقلة.");
  if (!inputs.length || new Set(inputs.map(l=>l.lineId)).size!==inputs.length) throw Error("حدد أصنافاً مختلفة للإرجاع.");
  const goods = returnGoods(invoice);
  if(usesLedgerRows(invoice)){
    const original=invoice.items.filter(isEmbeddedGoods);
    const grossTotal=original.reduce((sum,row)=>sum+cents(row.total),0);
    const discountTotal=cents(sheetTotals(invoice.items as AccountingSheetRow[],invoice.invoiceExtras).discountAmount)+invoice.items.filter(r=>r.isDiscountRow).reduce((n,r)=>n+Math.max(0,-cents(r.total)),0);
    const shares=original.map((l,index)=>{const exact=grossTotal?discountTotal*cents(l.total)/grossTotal:0;return {id:l.id,index,value:Math.floor(exact),fraction:exact-Math.floor(exact)};});
    let residual=discountTotal-shares.reduce((sum,l)=>sum+l.value,0);
    for(const x of [...shares].sort((a,b)=>b.fraction-a.fraction||a.index-b.index))if(residual>0&&x.value<cents(original[x.index].total)){x.value++;residual--;}
    if(residual!==0)throw Error("تعذر توزيع الخصم على الأصناف الأصلية.");
    const discountByRow=new Map(shares.map(s=>[s.id,s.value]));
    const lines:SalesReturnLine[]=inputs.map(input=>{
      const line=goods.find(i=>i.id===input.lineId);
      if(!line||!Number.isFinite(input.quantity)||input.quantity<=0||Math.round(input.quantity*1e8)/1e8!==input.quantity||input.quantity>availableReturnQuantity(invoice,line)+1e-8||
      !["restock","damaged","legacy-untracked","credit-only"].includes(input.disposition))throw Error("راجع كمية وحالة البضاعة المرتجعة.");
      const availableStock=availableStockReturnQuantity(invoice,line);
      if((input.disposition==="restock"||input.disposition==="damaged")&&input.quantity>availableStock+1e-8)throw Error("لا يوجد صرف مخزني موثّق لهذه الكمية. اختر مرتجعاً قديماً دون تعديل المخزون أو أعد الكمية الموثّقة فقط.");
      if(input.disposition==="legacy-untracked"&&input.quantity>Math.max(0,availableReturnQuantity(invoice,line)-availableStock)+1e-8)throw Error("هذه الكمية لها صرف مخزني موثّق؛ اختر حالة المخزون المناسبة.");
      const previous=ledgerPriorLines(invoice).filter(l=>l.lineId===line.id);
      const remainingQty=availableReturnQuantity(invoice,line);
      const grossLeft=cents(line.total)-previous.reduce((n,l)=>n+cents(l.gross),0);
      const rowDiscount=discountByRow.get(line.id)||0;
      const discountLeft=Math.max(0,Math.min(grossLeft,rowDiscount-previous.reduce((n,l)=>n+cents(l.discount),0)));
      const full=input.quantity>=remainingQty-1e-8;
      const gross=full?grossLeft:Math.round(grossLeft*input.quantity/remainingQty);
      const discount=full?discountLeft:Math.min(gross,Math.round(discountLeft*input.quantity/remainingQty));
      if(gross<0||(gross===0&&input.disposition==="credit-only"))throw Error("قيمة التعويض غير صالحة.");
      return {...input,productId:line.productId||"",name:line.details,originalUnitPrice:line.unitPrice,...(line.unitCost===undefined?{}:{unitCost:line.unitCost}),gross:money(gross),discount:money(discount),amount:money(gross-discount)};
    });
    const gross=lines.reduce((n,l)=>n+cents(l.gross),0),discount=lines.reduce((n,l)=>n+cents(l.discount),0),amount=gross-discount;
    const ledger=getInvoiceLedgerTotals(invoice),sales=cents(ledger.sales),paid=cents(ledger.paid);
    if(amount<0||amount>sales||paid<0)throw Error("قيمة المرتجع تتجاوز صافي الفاتورة.");
    const before=Math.max(0,sales-paid),debtApplied=Math.min(before,amount);
    if(invoice.installments?.length)allocateReturnAgainstInstallments(invoice.installments,money(before),money(debtApplied));
    return {lines,gross:money(gross),discount:money(discount),amount:money(amount),before:money(before),debtApplied:money(debtApplied),after:money(before-debtApplied),entitlement:money(amount-debtApplied),net:money(sales-amount),paid:money(paid)};
  }
  const grossTotal = invoice.items.filter(isGoods).reduce((n,l)=>n+cents(l.total),0);
  const discounts = invoice.items.filter(l=>l.isDiscountRow);
  const discountTotal = discounts.reduce((n,l)=>n+Math.max(0,-cents(l.total)),0);
  if (grossTotal<0 || discountTotal>grossTotal) throw Error("إجمالي البضاعة أو الخصم غير صالح.");
  const lines = inputs.map(input=>{
    const l=goods.find(i=>i.id===input.lineId);
    if(!l || !Number.isFinite(input.quantity) || input.quantity<=0 || Math.round(input.quantity*1e8)/1e8!==input.quantity || input.quantity>availableReturnQuantity(invoice,l)+1e-8 ||
      !["restock","damaged","credit-only","legacy-untracked"].includes(input.disposition)||input.disposition==="legacy-untracked"&&!!l.productId||!l.productId&&(input.disposition==="restock"||input.disposition==="damaged")) throw Error("كمية أو حالة المرتجع غير صالحة.");
    const gross = input.quantity>=l.quantity-1e-8 ? cents(l.total) : Math.round(cents(l.total)*input.quantity/l.quantity);
    if(gross<0||(gross===0&&input.disposition==="credit-only")) throw Error("قيمة التعويض المالي يجب أن تكون موجبة؛ يسمح بإرجاع بضاعة مجانية للمخزون.");
    return {...input, productId:l.productId||"", name:l.details, originalUnitPrice:l.unitPrice, ...(l.unitCost===undefined?{}:{unitCost:l.unitCost}), gross:money(gross), discount:0, amount:0};
  });
  const gross=lines.reduce((n,l)=>n+cents(l.gross),0);
  const discount=gross===grossTotal ? discountTotal : grossTotal?Math.round(discountTotal*gross/grossTotal):0;
  // Distribute rounded cents without making a tiny line negative.
  const shares=lines.map((line,index)=>{const exact=gross?discount*cents(line.gross)/gross:0;return {index,value:Math.floor(exact),fraction:exact-Math.floor(exact)};});
  let residual=discount-shares.reduce((n,r)=>n+r.value,0);
  const ranked=[...shares].sort((a,b)=>b.fraction-a.fraction||a.index-b.index);
  for(const share of ranked)if(residual>0&&share.value<cents(lines[share.index].gross)){share.value++;residual--;}
  if(residual!==0)throw Error("تعذر توزيع التقريب على الأصناف.");
  lines.forEach((line,index)=>{line.discount=money(shares[index].value);line.amount=money(cents(line.gross)-shares[index].value);});
  const amount=gross-discount;
  const ledger=getInvoiceLedgerTotals(invoice);
  const sales=cents(ledger.sales), paid=cents(ledger.paid);
  if(amount<0 || amount>sales || paid<0) throw Error("قيمة المرتجع تتجاوز صافي الفاتورة أو أن السداد غير صالح.");
  const before=Math.max(0,sales-paid);
  const debtApplied=Math.min(amount,before);
  if(invoice.installments?.length)allocateReturnAgainstInstallments(invoice.installments,money(before),money(debtApplied));
  return {lines, gross:money(gross),discount:money(discount),amount:money(amount),
    before:money(before),debtApplied:money(debtApplied),after:money(before-debtApplied),
    entitlement:money(amount-debtApplied),net:money(sales-amount),paid:money(paid)};
}

export function applySalesReturn(invoice: Invoice, products: Product[], request: SalesReturnRequest) {
  const reason=request.reason.trim();
  const requestKey=JSON.stringify({lines:request.lines,creditOnlyAmount:request.creditOnlyAmount,session:request.posStamp?.session,device:request.posStamp?.device,reason,refundAmount:request.refundAmount,method:request.method});
  const existing=invoice.salesReturns?.find(r=>r.id===request.id);
  if(existing){
    if(existing.requestKey!==requestKey) throw Error("رقم العملية مستخدم ببيانات مختلفة.");
    return {invoice, products:[] as Product[], record:existing, duplicate:true};
  }
  if(!reason || !request.id || !Number.isFinite(Date.parse(request.at))) throw Error("حدد سبباً وتاريخاً صالحين للمرتجع.");
  if(request.expected!==returnVersion(invoice)) throw Error("تغيرت الفاتورة أو التسديدات. راجع المعاينة قبل الاعتماد.");
  if(!!invoice.pos!==!!request.posStamp)throw Error("مرتجعات نقاط البيع تحتاج سياق نقطة البيع الفعلية.");
  const p=previewSalesReturn(invoice,request.lines,request.creditOnlyAmount,!!request.posStamp);
  const refund=cents(request.refundAmount);
  if(refund<0||refund>cents(p.entitlement)||request.refundAmount!==money(refund)||(refund>0&&!request.method.trim())) throw Error("المبلغ المردود يجب ألا يتجاوز حق العميل. حدد طريقة الرد.");
  const record: SalesReturnRecord={...(request.origin?{origin:request.origin}:{}),id:request.id,kind:request.creditOnlyAmount!==undefined?"credit-note":"return",invoiceId:invoice.id,invoiceNumber:invoice.invoiceNumber,
    customerId:invoice.customerId,customerName:invoice.customerName,at:request.at,reason,lines:p.lines.map(l=>{
      const original=invoice.items.find(r=>r.id===l.lineId);
      if(!original||l.disposition==="credit-only")return l;
      const quantityBefore=availableReturnQuantity(invoice,original);
      return {...l,quantityBefore,quantityAfter:Math.round((quantityBefore-l.quantity)*1e8)/1e8};
    }),
    amount:p.amount,gross:p.gross,discount:p.discount,before:p.before,debtApplied:p.debtApplied,after:p.after,
    refundAmount:money(refund),creditAmount:money(cents(p.entitlement)-refund),method:refund?request.method:"",
    requestKey,protectedReceiptIds:invoice.invoiceExtras?(invoice.invoiceExtras.installmentPayments||[]).filter(r=>!r.cancelledAt&&!r.returnSettlement&&r.amount>0).map(r=>r.id):invoice.items.filter(r=>(r.isPaymentRow||r.isSeparator)&&!r.isRefundRow&&!r.isReturnCreditTransfer&&Number(r.isSeparator?r.paidAmount:r.total)>0).map(r=>r.id),...(request.posStamp?{posStamp:request.posStamp}:{}),...(request.printSnapshot?{printSnapshot:request.printSnapshot}:{})};
  const installmentPlan=invoice.installments?.length?allocateReturnAgainstInstallments(invoice.installments,p.before,p.debtApplied):undefined;
  if(installmentPlan)record.installmentAllocations=installmentPlan.flatMap((row,index)=>{
    const amount=money(cents(row.returnCreditApplied||0)-cents(invoice.installments![index].returnCreditApplied||0));
    return amount>0?[{installmentId:row.id,amount}]:[];
  });
  const lineMap=new Map(p.lines.map(l=>[l.lineId,l]));
  let discountLeft=p.lines.filter(l=>l.disposition!=="credit-only").reduce((n,l)=>n+cents(l.discount),0);
  let items:InvoiceItem[]=invoice.items.flatMap(i=>{
    const l=lineMap.get(i.id);
    if(l&&l.disposition!=="credit-only"){
      const qty=Math.max(0,Math.round((i.quantity-l.quantity)*1e8)/1e8);
      const total=money(cents(i.total)-cents(l.gross));
      return qty>0?[{...i,quantity:qty,total,...(total===0?{unitPrice:0}:{})}]:[];
    }
    if(i.isDiscountRow){
      const share=Math.min(discountLeft,Math.max(0,-cents(i.total)));
      discountLeft-=share;
      const left=cents(i.total)+share;
      return left?[{...i,total:money(left),unitPrice:money(left)}]:[];
    }
    return [i];
  });
  if(request.creditOnlyAmount!==undefined)items.push({id:request.id+"-credit",details:"إشعار دائن · "+reason,quantity:0,unitPrice:-p.amount,total:-p.amount,createdAt:request.at,creditNoteAt:request.at,salesReturnId:request.id});
  for(const l of p.lines.filter(l=>l.disposition==="credit-only"))items.push({id:request.id+"-credit-"+l.lineId,details:"تعويض مالي · "+l.name,quantity:0,unitPrice:-l.amount,total:-l.amount,createdAt:request.at,creditNoteAt:request.at,salesReturnId:request.id});
  if(refund) items.push({id:request.id+"-refund",isPaymentRow:true,isRefundRow:true,salesReturnId:request.id,
    details:"رد مبلغ مرتجع",quantity:1,total:-money(refund),unitPrice:-money(refund),
    paidDate:request.at.slice(0,10),createdAt:request.at,paymentMethod:request.method,paidNote:reason});

  let embeddedExtras:AccountingInvoiceExtras|undefined;
  if(usesLedgerRows(invoice)){
    items=[...invoice.items,{id:request.id+"-adjustment",details:(record.kind==="credit-note"?"إشعار دائن":"مرتجع بضاعة")+" · "+reason,quantity:0,unit:"",unitPrice:-p.amount,total:-p.amount,isSalesReturnAdjustment:true,salesReturnId:request.id,createdAt:request.at}];
    embeddedExtras={...invoice.invoiceExtras,status:"saved"};
    if(refund&&!invoice.embeddedSheetId)items.push({id:request.id+"-refund",details:"رد مبلغ مرتجع",quantity:1,unitPrice:-money(refund),total:-money(refund),isPaymentRow:true,isRefundRow:true,salesReturnId:request.id,paidDate:request.at.slice(0,10),createdAt:request.at,paymentMethod:request.method});
    if(refund)embeddedExtras.installmentPayments=[...(embeddedExtras.installmentPayments||[]),{id:request.id+"-refund",amount:-money(refund),date:request.at.slice(0,10),recordedAt:request.at,method:request.method,notes:"رد مبلغ مرتجع · "+reason,returnSettlement:true,salesReturnId:request.id,ledgerAfterRowId:request.id+"-adjustment"}];
    if(embeddedExtras.installmentAgreement&&installmentPlan)embeddedExtras.installmentAgreement={...embeddedExtras.installmentAgreement,installments:embeddedExtras.installmentAgreement.installments.map(row=>({...row,returnCreditApplied:installmentPlan.find(i=>i.id===row.id)?.returnCreditApplied||0}))};
  }
  // The active lines remain compatible with all current ledger views. The exact pre-return
  // document is kept separately, with an immutable operation history. Never reconstruct older returns.
  const updated:Invoice={...invoice,items,...(embeddedExtras?{invoiceExtras:embeddedExtras}:{}),...(!invoice.embeddedSheetId&&usesLedgerRows(invoice)?{salesReturnProjectionStart:invoice.salesReturnProjectionStart??(invoice.salesReturns?.length||0)}:{}),grandTotal:p.net,paidAmount:money(cents(p.paid)-refund),
    remainingAmount:p.after,salesReturnBase:invoice.salesReturnBase||{capturedAt:request.at,items:invoice.items,total:money(cents(p.net)+cents(p.amount)),paid:p.paid,...(invoice.invoiceExtras?{invoiceExtras:invoice.invoiceExtras}:{}),...(invoice.installments?{installments:invoice.installments}:{})},
    salesReturns:[...(invoice.salesReturns||[]),record],...(installmentPlan?{installments:installmentPlan}:{})};
  if(request.posStamp){
    const costChange=-p.lines.filter(l=>l.disposition==="restock").reduce((n,l)=>n+(l.unitCost||0)*l.quantity,0);
    updated.posAdjustments=[...(invoice.posAdjustments||[]),{...request.posStamp,id:record.id,at:record.at,returned:record.amount,replacement:0,change:-record.refundAmount,method:record.method||"رصيد دائن",description:"مرتجع · "+reason,costChange:Math.round(costChange*100)/100,...(record.printSnapshot?{printSnapshot:record.printSnapshot}:{})}];
  }
  const updates=new Map<string,Product>();
  for(const l of p.lines){
    if(l.disposition==="credit-only"||l.disposition==="legacy-untracked")continue;
    const product=updates.get(l.productId)||products.find(x=>x.id===l.productId);
    if(!product||product.isDeleted)throw Error("الصنف "+l.name+" غير موجود بالمخزون. لا تعتمد المرتجع حتى تراجع ارتباطه.");
    const base={createdAt:request.at,referenceId:request.id,customerName:invoice.customerName,...(l.unitCost===undefined?{}:{unitCost:l.unitCost})};
    const received:ProductStockMovement={...base,id:request.id+"-"+l.lineId+"-in",type:request.origin==="correction"?"adjustment":"return",quantity:l.quantity,note:(request.origin==="correction"?"تصحيح صرف خاطئ ":"مرتجع ")+invoice.invoiceNumber+" · "+reason};
    const moves:ProductStockMovement[]=l.disposition==="damaged"?[{...base,id:request.id+"-"+l.lineId+"-damaged",type:"damaged",quantity:-l.quantity,note:"إتلاف مرتجع "+invoice.invoiceNumber},received]:[received];
    updates.set(product.id,{...product,quantity:Math.round((product.quantity+(l.disposition==="restock"?l.quantity:0))*1e8)/1e8,stockMovements:[...moves,...(product.stockMovements||[])].slice(0,250)});
  }
  if(request.captureRollback!==false&&!request.posStamp){
    record.rollback={...captureMovementRollback(invoice,updated),returns:[]};
  }
  return {invoice:updated,products:[...updates.values()],record,duplicate:false};
}

export type ReturnCreditSettlement = {id:string;at:string;kind:"apply"|"refund"|"offset";amount:number;targetInvoiceId?:string;targetInvoiceNumber?:string;method?:string};
export type ReturnCreditRequest = {id:string;at:string;returnId:string;kind:"apply"|"refund";amount:number;targetInvoiceId?:string;method?:string;posStamp?:Stamp};
export function availableCredit(record:SalesReturnRecord):number{
 return money(Math.max(0,cents(record.creditAmount)-(record.creditSettlements||[]).reduce((s,e)=>s+cents(e.amount),0)));
}
export function canApplyCredit(source:Invoice,target:Invoice):boolean{
 return target.id!==source.id&&target.customerId===source.customerId&&!target.isDeleted&&!target.embeddedReturnBlocked&&!target.items.some(r=>r.sheetReference)&&getInvoiceLedgerTotals(target).remaining>0;
}
export function settleReturnCredit(source:Invoice,target:Invoice|undefined,request:ReturnCreditRequest){
 const record=source.salesReturns?.find(r=>r.id===request.returnId);
 if(!record||source.isDeleted)throw Error("المرتجع غير متاح.");
 const existing=record.creditSettlements?.find(e=>e.id===request.id);
 if(existing){
   if(existing.amount!==request.amount||existing.kind!==request.kind||(existing.targetInvoiceId||"")!==(request.targetInvoiceId||"")||(existing.method||"")!==(request.method||""))throw Error("رقم تسوية مستخدم ببيانات مختلفة.");
   return {source,target,settlement:existing,duplicate:true};
 }
 const amount=cents(request.amount);
 if(!["apply","refund"].includes(request.kind)||!request.id||!Number.isFinite(Date.parse(request.at))||amount<=0||money(amount)!==request.amount||amount>cents(availableCredit(record)))throw Error("المبلغ يتجاوز الرصيد الدائن المتاح.");
 if(request.kind==="apply"&&(!target||target.id!==request.targetInvoiceId||!canApplyCredit(source,target)||amount>cents(getInvoiceLedgerTotals(target).remaining)))throw Error("اختر فاتورة للعميل نفسه ومبلغاً لا يتجاوز دينها.");
 if(request.kind==="refund"&&!request.method?.trim())throw Error("حدد طريقة الرد الفعلي.");
 const paid=cents(getInvoiceLedgerTotals(source).paid);
 if(amount>paid)throw Error("الرصيد الحالي لا يكفي للتسوية.");
 const settlement:ReturnCreditSettlement={id:request.id,at:request.at,kind:request.kind,amount:money(amount),...(target&&request.kind==="apply"?{targetInvoiceId:target.id,targetInvoiceNumber:target.invoiceNumber}:{}),...(request.kind==="refund"?{method:request.method}: {})};
 const out:InvoiceItem={id:request.id+"-out",details:request.kind==="refund"?"رد مبلغ من رصيد مرتجع":"استخدام رصيد مرتجع لفاتورة أخرى",quantity:1,unitPrice:-money(amount),total:-money(amount),isPaymentRow:true,
   ...(request.kind==="refund"?{isRefundRow:true,paymentMethod:request.method}:{isReturnCreditTransfer:true}),salesReturnId:record.id,returnCreditSettlementId:request.id,paidDate:request.at.slice(0,10),createdAt:request.at};
 const updatedSource:Invoice={...source,items:[...source.items,out],paidAmount:money(paid-amount),remainingAmount:Math.max(0,money(cents(getInvoiceLedgerTotals(source).sales)-paid+amount)),salesReturns:source.salesReturns!.map(r=>r.id===record.id?{...r,creditSettlements:[...(r.creditSettlements||[]),settlement]}:r)};
 if(usesLedgerRows(source)){
   if(source.embeddedSheetId)updatedSource.items=source.items;
   updatedSource.invoiceExtras={...source.invoiceExtras,installmentPayments:[...(source.invoiceExtras?.installmentPayments||[]),{id:out.id,amount:-money(amount),date:request.at.slice(0,10),recordedAt:request.at,method:request.method||"رصيد دائن",notes:out.details,returnSettlement:true,returnCreditTransfer:request.kind==="apply",salesReturnId:record.id}]};
 }
 if(source.pos&&request.kind==="refund"&&request.posStamp)updatedSource.posAdjustments=[...(source.posAdjustments||[]),{...request.posStamp,id:request.id,at:request.at,returned:0,replacement:0,change:-money(amount),method:request.method!,description:"رد رصيد مرتجع "+record.id,costChange:0}];
 let updatedTarget=target;
 if(target&&request.kind==="apply"){
  const t=getInvoiceLedgerTotals(target);
  const into:InvoiceItem={id:request.id+"-in",details:"تسوية برصيد دائن من "+source.invoiceNumber,quantity:1,unitPrice:money(amount),total:money(amount),isPaymentRow:true,isReturnCreditTransfer:true,salesReturnId:record.id,returnCreditSettlementId:request.id,paidDate:request.at.slice(0,10),createdAt:request.at,paymentMethod:"رصيد دائن"};
  updatedTarget={...target,items:[...target.items,into],paidAmount:money(cents(t.paid)+amount),remainingAmount:money(cents(t.remaining)-amount),...(target.installments?.length?{installments:allocateReturnAgainstInstallments(target.installments,t.remaining,money(amount))}:{})};
  if(usesLedgerRows(target)){
    if(target.embeddedSheetId)updatedTarget.items=target.items;
    updatedTarget.invoiceExtras={...target.invoiceExtras,installmentPayments:[...(target.invoiceExtras?.installmentPayments||[]),{id:into.id,amount:money(amount),date:request.at.slice(0,10),recordedAt:request.at,method:"رصيد دائن",notes:into.details,returnSettlement:true,returnCreditTransfer:true,salesReturnId:record.id}]};
    if(updatedTarget.invoiceExtras.installmentAgreement&&updatedTarget.installments)updatedTarget.invoiceExtras.installmentAgreement={...updatedTarget.invoiceExtras.installmentAgreement,installments:updatedTarget.invoiceExtras.installmentAgreement.installments.map(row=>({...row,returnCreditApplied:updatedTarget!.installments!.find(i=>i.id===row.id)?.returnCreditApplied||0}))};
  }
 }
 return {source:updatedSource,target:updatedTarget,settlement,duplicate:false};
}
