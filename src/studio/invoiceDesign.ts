import {normalizeReceiptDesign} from "./receiptDesign";
import {design as defaultsForSheet} from "./model";
import type { PrintTemplate } from "../lib/documentTemplates";
import type { PrintKind } from "../lib/templatePrintData";
import type { Invoice, SystemSettings } from "../types";
import { block, preset, type Design } from "./model";

type Branding = Pick<SystemSettings, "companyName" | "companyPhone" | "companyAddress" | "companyDescription" | "logoUrl" | "currency">;

export type InvoicePrintSnapshot = { templateId: string; name: string; design: Design; branding: Branding };

export function templateDesign(t:PrintTemplate,k:PrintKind){
 if(t.design){const d={...defaultsForSheet(),...t.design,blocks:t.design.blocks.map(a=>({...block(a.type),...a}))};return {...d,settlementDesign:normalizeReceiptDesign(d.settlementDesign,d)}}
 const d=preset(k,t.color==="green"?"زمرد":t.color==="gray"?"كلاسيكي":"ماستر");
 if(t.title)d.blocks.find(b=>b.heading)!.text=t.title+" {{الرقم}}";
 if(t.footer)d.blocks.at(-1)!.text=t.footer;
 if(!t.contact)d.blocks=d.blocks.filter(b=>!b.text.includes("هاتف المؤسسة"));
 if(t.compact)d.blocks=d.blocks.map(b=>({...b,gap:1,row:6,pad:.5,size:Math.min(10,b.size)}));
 return d
}

// All invoice screens share one default. Keep non-invoice documents independent.
const invoiceKinds:PrintKind[]=["sales","statement","sheets","pos","purchases","salesReturns","purchaseReturns"];
export function isInvoiceKind(kind?:PrintKind){
  return !!kind && invoiceKinds.includes(kind);
}
export function savePrintDesign(saved:PrintTemplate[], item:PrintTemplate){
  const others=saved.filter(t=>t.id!==item.id).map(t=>{
    const same=t.documentKind===item.documentKind ||
      (isInvoiceKind(item.documentKind)&&isInvoiceKind(t.documentKind));
    return same && item.isDefault && !item.archived && t.isDefault ? {...t,isDefault:false} : t;
  });
  return [...others,item];
}

export function defaultInvoicePrintTemplate(settings:SystemSettings,kind:PrintKind="sales"){
  const active=settings.documentTemplates?.print?.filter(t=>t.isDefault&&!t.archived)??[];
  // Older accounts can have different defaults per kind. Respect these until the next selection.
  return active.find(t=>t.documentKind===kind) ??
    (isInvoiceKind(kind)?invoiceKinds.map(k=>active.find(t=>t.documentKind===k)).find(Boolean):undefined);
}

export function invoicePrintSettings(snapshot: InvoicePrintSnapshot, settings: SystemSettings): SystemSettings {
  return { ...settings, ...snapshot.branding };
}

export function captureInvoicePrint(settings: SystemSettings, template = defaultInvoicePrintTemplate(settings)): InvoicePrintSnapshot | null {
  if (!template) return null;
  const { companyName, companyPhone, companyAddress, companyDescription, logoUrl, currency } = settings;
  const branding = { companyName: companyName ?? "", companyPhone: companyPhone ?? "", companyAddress: companyAddress ?? "", companyDescription: companyDescription ?? "", logoUrl: logoUrl ?? "", currency };
  // Invoice storage is JSON. Clone every nested style and position instead of keeping a reference to settings.
  const design:Design=templateDesign(template,template.documentKind??"sales");
  if(isInvoiceKind(template.documentKind)) design.invoiceSchema=template.documentKind==="sheets"?"sheet":"invoice";
  return JSON.parse(JSON.stringify({ templateId: template.id, name: template.name, design, branding }));
}

export function resolvedInvoicePrint(invoice: Invoice | undefined, settings: SystemSettings, override = "") {
  if (!invoice || override === "builtin") return null;
  if (override==="saved") return invoice.printSnapshot ?? null;
  const kind=invoice.pos?"pos":"sales";
  const template=override && settings.documentTemplates?.print?.find(t=>isInvoiceKind(t.documentKind)&&!t.archived&&t.id===override);
  return (template ? captureInvoicePrint(settings,template) : captureKind(settings,kind)) ?? invoice.printSnapshot ?? null;
}

export function captureKind(settings:SystemSettings,kind:PrintKind) {
  const template=defaultInvoicePrintTemplate(settings,kind);
  return template ? captureInvoicePrint(settings,template) : null;
}

// Keep a margin below Firestore's document limit for the owner field and storage metadata.
export function assertInvoicePrintFits(invoice: Omit<Invoice, "id" | "createdAt">) {
  if (!invoice.printSnapshot) return;
  if (new TextEncoder().encode(JSON.stringify(invoice)).byteLength > 880_000)
    throw Error("تصميم الطباعة مع بيانات الفاتورة أكبر من سعة الحفظ. قلّل حجم صور القالب ثم أعد المحاولة.");
}

// Keep recovery local to viewing. Never replace the stored invoice snapshot.
export function resolveInvoiceView(invoice: Invoice | undefined, settings: SystemSettings, override = "") {
  try {
    const snapshot = resolvedInvoicePrint(invoice, settings, override);
    if (!snapshot) return {snapshot:null, invalid:false};
    const blocks = snapshot.design?.blocks;
    if (Array.isArray(blocks) && blocks.length && blocks.every(b=>b && b.type)) {
      return {snapshot, invalid:false};
    }
  } catch {
    // Older templates may fail while constructing their blocks.
  }
  return {snapshot:null, invalid:true};
}
