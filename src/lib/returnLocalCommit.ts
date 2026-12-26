import type {Invoice,Product} from "../types";

/** Small write-ahead record so a guest return can be retried after a browser closes between writes. */
export const GUEST_RETURN_PENDING="acc_guest_return_pending_v1";
type Pending={invoice:Invoice;products:Product[]};
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
const invoiceKey="acc_guest_invoices", productKey="acc_guest_products";
function read<T>(store:Store,key:string):T[]{return JSON.parse(store.getItem(key)||"[]")}
export function recoverGuestReturn(store:Store){
 const raw=store.getItem(GUEST_RETURN_PENDING);
 if(!raw)return false;
 const pending:Pending=JSON.parse(raw);
 if(!pending.invoice?.id||!Array.isArray(pending.products))throw Error("بيانات استرجاع المرتجع غير صالحة.");
 const invoices=read<Invoice>(store,invoiceKey),products=read<Product>(store,productKey);
 const prior=invoices.find(i=>i.id===pending.invoice.id);
 if(!prior)throw Error("تعذر استعادة الفاتورة المرتبطة بالمرتجع.");
 const updates=new Map(pending.products.map(p=>[p.id,p]));
 if([...updates.keys()].some(id=>!products.some(p=>p.id===id)))throw Error("تعذر استعادة الصنف المرتبط بالمرتجع.");
 const id=pending.invoice.salesReturns?.at(-1)?.id;
 if(!id)throw Error("مرجع المرتجع المعلّق غير صالح.");
 const recorded=prior.salesReturns?.some(r=>r.id===id);
 const nextInvoices=recorded?invoices:invoices.map(i=>i.id===pending.invoice.id?pending.invoice:i);
 const nextProducts=products.map(p=>{
   const next=updates.get(p.id);if(!next)return p;
   const moves=(next.stockMovements||[]).filter(m=>m.referenceId===id);
   if(moves.every(m=>p.stockMovements?.some(x=>x.id===m.id)))return p;
   const missing=moves.filter(m=>!p.stockMovements?.some(x=>x.id===m.id));
   return {...p,quantity:Math.round((p.quantity+missing.reduce((s,m)=>s+m.quantity,0))*1e8)/1e8,
     stockMovements:[...missing,...(p.stockMovements||[])].slice(0,250)};
 });
 store.setItem(invoiceKey,JSON.stringify(nextInvoices));store.setItem(productKey,JSON.stringify(nextProducts));store.removeItem(GUEST_RETURN_PENDING);
 return true;
}
export function commitGuestReturn(store:Store,pending:Pending,nextInvoices:Invoice[],nextProducts:Product[]){
 if(store.getItem(GUEST_RETURN_PENDING))throw Error("هناك مرتجع بانتظار الاستعادة؛ أعد فتح التطبيق أولاً.");
 const oldInvoices=store.getItem(invoiceKey),oldProducts=store.getItem(productKey);
 store.setItem(GUEST_RETURN_PENDING,JSON.stringify(pending));
 try{
   store.setItem(invoiceKey,JSON.stringify(nextInvoices));
   if(pending.products.length)store.setItem(productKey,JSON.stringify(nextProducts));
   store.removeItem(GUEST_RETURN_PENDING);
 }catch(error){
   try{
     if(oldInvoices===null)store.removeItem(invoiceKey);else store.setItem(invoiceKey,oldInvoices);
     if(oldProducts===null)store.removeItem(productKey);else store.setItem(productKey,oldProducts);
     store.removeItem(GUEST_RETURN_PENDING);
   }catch{throw Error("تعذّر إكمال الحفظ المحلي. أعد فتح التطبيق لاستعادة المرتجع المعلّق قبل تكرار العملية.")}
   throw error;
 }
}
