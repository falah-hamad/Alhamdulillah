import type { Customer, Invoice } from "../types";
import { calendarDate } from "./calendarDate";

export const workStatus = {open:"مفتوح", inProgress:"قيد التنفيذ", done:"مكتمل", cancelled:"ملغى"} as const;
export type WorkStatus=keyof typeof workStatus;
export interface WorkOrder {
  id:string; title:string; details:string; customerId:string; customerName:string; invoiceId:string;
  invoiceNumber:string; dueDate:string; date:string; status:WorkStatus;
  history:{status:WorkStatus;at:string}[];
}
export function makeWorkOrder(params:{title:string;details:string;customerId:string;invoiceId:string;dueDate:string},
  customers:Customer[],invoices:Invoice[],id:string,at:string):WorkOrder {
  const c=customers.find(c=>c.id===params.customerId&&!c.isDeleted&&!c.posWalkIn);
  const invoice=invoices.find(i=>i.id===params.invoiceId&&i.customerId===c?.id&&!i.isDeleted);
  const title=params.title.trim(),details=params.details.trim();
  if(!c)throw Error("اختر عميلاً متاحاً.");
  if(params.invoiceId&&!invoice)throw Error("الفاتورة لا تخص هذا العميل.");
  if(!title||title.length>120||details.length>2000)throw Error("راجع عنوان وتفاصيل أمر الشغل.");
  if(params.dueDate&&!calendarDate(params.dueDate))throw Error("اختر موعداً صالحاً.");
  return {id,title,details,customerId:c.id,customerName:c.name,invoiceId:invoice?.id||"",invoiceNumber:invoice?.invoiceNumber||"",
    dueDate:params.dueDate,date:at,status:"open",history:[{status:"open",at}]};
}
const transitions:Record<WorkStatus,WorkStatus[]>={open:["inProgress","cancelled"],inProgress:["done","cancelled"],done:[],cancelled:[]};
export function changeWorkStatus(order:WorkOrder,next:WorkStatus,at:string) {
  if(!transitions[order.status].includes(next))throw Error("هذا الانتقال غير مسموح لأمر الشغل.");
  return {...order,status:next,history:[...order.history,{status:next,at}]};
}
