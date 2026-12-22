import type {AccountingInvoiceInstallmentAgreement as Plan, InstallmentInfo} from "../types";

export function recordPlanChanges(previous:Plan|undefined, next:Plan, at:string, by:string):Plan {
  if(!previous || previous.id!==next.id)return next;
  const info=[...(next.info??previous.info??[])];
  for(const row of next.installments){
    const original=previous.installments.find(r=>r.id===row.id);
    if(!original)continue;
    const before=previous.info?.find(i=>i.id===row.id);
    const index=info.findIndex(i=>i.id===row.id);
    const current:InstallmentInfo=info[index]??{id:row.id};
    const events:string[]=[];
    if(original.amount!==row.amount)events.push("مبلغ القسط من "+original.amount.toLocaleString("en-US")+" إلى "+row.amount.toLocaleString("en-US")+" د.ع");
    if(original.dueDate!==row.dueDate)events.push("موعد الاستحقاق من "+original.dueDate+" إلى "+row.dueDate);
    if((before?.note||"")!==(current.note||""))events.push(current.note?"تعديل الملاحظة":"حذف الملاحظة");
    if((before?.reminder||"")!==(current.reminder||""))events.push(current.reminder?"تحديد تذكير "+current.reminder.replace("T"," "):"إلغاء التذكير");
    for(const f of current.files||[])if(!before?.files?.some(x=>x.id===f.id))events.push("إضافة مرفق "+f.name);
    for(const f of before?.files||[])if(!current.files?.some(x=>x.id===f.id))events.push("إزالة مرفق "+f.name);
    if(events.length)info[index<0?info.length:index]={...current,changes:[...events.map(text=>({at,by,text})),...(before?.changes||[])]};
  }
  return {...next,info};
}
