import type { PrintTemplate } from "../lib/documentTemplates";
import type { PrintKind } from "../lib/templatePrintData";
import type { Invoice, SystemSettings } from "../types";
import { block, preset, type Design } from "./model";

type Branding = Pick<SystemSettings, "companyName" | "companyPhone" | "companyAddress" | "companyDescription" | "logoUrl" | "currency">;

export type InvoicePrintSnapshot = { templateId: string; name: string; design: Design; branding: Branding };

export function templateDesign(t:PrintTemplate,k:PrintKind){
 if(t.design)return {...t.design,blocks:t.design.blocks.map(a=>({...block(a.type),...a}))};
 const d=preset(k,t.color==="green"?"زمرد":t.color==="gray"?"كلاسيكي":"ماستر");
 if(t.title)d.blocks.find(b=>b.heading)!.text=t.title+" {{الرقم}}";
 if(t.footer)d.blocks.at(-1)!.text=t.footer;
 if(!t.contact)d.blocks=d.blocks.filter(b=>!b.text.includes("هاتف المؤسسة"));
 if(t.compact)d.blocks=d.blocks.map(b=>({...b,gap:1,row:6,pad:.5,size:Math.min(10,b.size)}));
 return d
}

export function defaultInvoicePrintTemplate(settings: SystemSettings, kind: PrintKind = "sales") {
  return settings.documentTemplates?.print?.find(t => t.documentKind === kind && t.isDefault && !t.archived) ?? (kind==="pos" ? settings.documentTemplates?.print?.find(t=>t.documentKind==="sales" && t.isDefault && !t.archived) : undefined);
}

export function invoicePrintSettings(snapshot: InvoicePrintSnapshot, settings: SystemSettings): SystemSettings {
  return { ...settings, ...snapshot.branding };
}

export function captureInvoicePrint(settings: SystemSettings, template = defaultInvoicePrintTemplate(settings)): InvoicePrintSnapshot | null {
  if (!template) return null;
  const { companyName, companyPhone, companyAddress, companyDescription, logoUrl, currency } = settings;
  const branding = { companyName: companyName ?? "", companyPhone: companyPhone ?? "", companyAddress: companyAddress ?? "", companyDescription: companyDescription ?? "", logoUrl: logoUrl ?? "", currency };
  // Invoice storage is JSON. Clone every nested style and position instead of keeping a reference to settings.
  return JSON.parse(JSON.stringify({ templateId: template.id, name: template.name, design: templateDesign(template, template.documentKind ?? "sales"), branding }));
}

export function resolvedInvoicePrint(invoice: Invoice | undefined, settings: SystemSettings, override = "") {
  if (!invoice || override === "builtin") return null;
  if (!override) return invoice.printSnapshot ?? null;
  const template = settings.documentTemplates?.print?.find(t => t.documentKind === "sales" && !t.archived && t.id === override);
  return template ? captureInvoicePrint(settings, template) : invoice.printSnapshot ?? null;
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
