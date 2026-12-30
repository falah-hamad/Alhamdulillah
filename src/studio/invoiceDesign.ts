import {normalizeMovementSummarySelection} from "../lib/movementPrintSummary";
import {movementPresets,movementPresetKey,movementPresetDesign,readyMovementTemplate} from "./movementPresets";
import {findReturnPreset,returnPresetDesign,returnPresetKey,readyReturnTemplate,returnPresets} from "./returnPresets";
import {normalizeReceiptDesign} from "./receiptDesign";
import {design as defaultsForSheet} from "./model";
import {defaultPrintTemplate,type PrintTemplate} from "../lib/documentTemplates";
import type { PrintKind } from "../lib/templatePrintData";
import type { Invoice, SystemSettings } from "../types";
import { block, preset, type Design } from "./model";

type Branding = Pick<SystemSettings, "companyName" | "companyPhone" | "companyAddress" | "companyDescription" | "logoUrl" | "currency">;

export type InvoicePrintSnapshot = { documentKind?:PrintKind; templateId: string; name: string; design: Design; branding: Branding };

export function templateDesign(t:PrintTemplate,k:PrintKind){
 if(t.design){
  const d={...defaultsForSheet(),...t.design,blocks:t.design.blocks.map(a=>({...block(a.type),...a}))};
  if(k==="invoiceMovements"){d.summaryMode="الأخيرة";d.blocks=d.blocks.map(b=>b.type==="totals"?{...b,only:normalizeMovementSummarySelection(b.only)}:b);}
  return {...d,settlementDesign:normalizeReceiptDesign(d.settlementDesign,d)}
 }
 const name=t.color==="green"?"زمرد":t.color==="gray"?"كلاسيكي":"ماستر";
 const d=k==="salesReturns"?returnPrintPreset(name):k==="invoiceMovements"?movementPresetDesign(findReturnPreset(name)?.id??"modern"):preset(k,name);
 if(t.title){const heading=d.blocks.find(b=>b.heading)||d.blocks.find(b=>b.text.includes("{{العنوان}}"));if(heading)heading.text=t.title+" {{الرقم}}";}
 if(t.footer)d.blocks.at(-1)!.text=t.footer;
 if(!t.contact)d.blocks=d.blocks.filter(b=>!b.text.includes("هاتف المؤسسة"));
 if(t.compact)d.blocks=d.blocks.map(b=>({...b,gap:1,row:6,pad:.5,size:Math.min(10,b.size)}));
 return d
}

// Keep legacy sales layouts available for older accounts.
const invoiceKinds:PrintKind[]=["sales","statement","sheets","pos"];
export function isInvoiceKind(kind?:PrintKind){
  return !!kind && invoiceKinds.includes(kind);
}
export function savePrintDesign(saved:PrintTemplate[], item:PrintTemplate){
  const others=saved.filter(t=>t.id!==item.id).map(t=>{
    const legacyLayouts=["statement","sheets"];
    const same=t.documentKind===item.documentKind || (legacyLayouts.includes(item.documentKind||"")&&legacyLayouts.includes(t.documentKind||""));
    return same && item.isDefault && !item.archived && t.isDefault ? {...t,isDefault:false} : t;
  });
  return [...others,item];
}

export function defaultInvoicePrintTemplate(settings:SystemSettings,kind:PrintKind="sales"){
  const active=settings.documentTemplates?.print?.filter(t=>t.isDefault&&!t.archived)??[];
  // An explicit selection always wins over the legacy shared invoice fallback.
  if(kind==="openAccount"){
    return active.find(t=>t.documentKind===kind) ?? basicOpenAccount();
  }
  return active.find(t=>t.documentKind===kind) ??
    (isInvoiceKind(kind)||kind==="purchases"||kind==="purchaseReturns"?invoiceKinds.map(k=>active.find(t=>t.documentKind===k)).find(Boolean):undefined);
}

function basicOpenAccount():PrintTemplate{
  return {...defaultPrintTemplate,id:"builtin-open-account",name:"الحساب المفتوح",documentKind:"openAccount",isDefault:true,design:preset("openAccount")};
}

// Materialize the independent copy in the same write as the next template change.
// A persisted marker prevents recreating a template intentionally deleted by its owner.
export function withOpenAccountTemplate(settings:SystemSettings):SystemSettings{
  const store=settings.documentTemplates, print=store?.print??[];
  if(store?.openAccountInitialized||print.some(t=>t.documentKind==="openAccount"))return settings;
  const source=defaultInvoicePrintTemplate(settings,"sales");
  const item=basicOpenAccount();
  if(source&&(!source.design||Array.isArray(source.design.blocks)&&source.design.blocks.every(b=>b?.type))){
    item.design=JSON.parse(JSON.stringify(templateDesign(source,source.documentKind??"sales")));
    item.design!.invoiceSchema=source.documentKind==="sheets"?"sheet":"invoice";
    item.name=("الحساب المفتوح · "+source.name).slice(0,90);
  }
  return {...settings,documentTemplates:{...store,openAccountInitialized:true,print:[...print,item]}};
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
  if(template.documentKind==="openAccount") design.invoiceSchema??="invoice";
  if(isInvoiceKind(template.documentKind)) design.invoiceSchema=template.documentKind==="sheets"?"sheet":"invoice";
  return JSON.parse(JSON.stringify({ documentKind:template.documentKind,templateId: template.id, name: template.name, design, branding }));
}

export function resolvedInvoicePrint(invoice: Invoice | undefined, settings: SystemSettings, override = "") {
  if (!invoice || override === "builtin") return null;
  if (override==="saved") return invoice.printSnapshot ?? null;
  const kind=invoice.documentMode==="openAccount"?"openAccount":invoice.pos?"pos":"sales";
  const template=override && settings.documentTemplates?.print?.find(t=>(kind==="openAccount"?t.documentKind==="openAccount":isInvoiceKind(t.documentKind))&&!t.archived&&t.id===override);
  return (template ? captureInvoicePrint(settings,template) : captureKind(settings,kind)) ?? (invoice.printSnapshot?.documentKind==="openAccount"?null:invoice.printSnapshot) ?? null;
}

/** Return documents must not be printed under a hard-coded sales-invoice
 * heading or with columns from an unrelated document. Preserve the configured
 * return design; otherwise use a dedicated safe form with the active branding. */
export function returnPrintPreset(name="ماستر"):Design{
 return returnPresetDesign(name);
}
export function returnPrintChoices(settings:SystemSettings){
 return [...(settings.documentTemplates?.print||[]).filter(t=>t.documentKind==="salesReturns"&&!t.archived).map(t=>({id:t.id,name:t.name})),...returnPresets.map(p=>({id:returnPresetKey(p.id),name:p.name+" · جاهز"}))];
}
export function captureReturnPrint(settings:SystemSettings,chosenId?:string):InvoicePrintSnapshot {
 const returns=settings.documentTemplates?.print?.filter(t=>t.documentKind==="salesReturns"&&!t.archived)??[];
 const builtIn=chosenId?findReturnPreset(chosenId.startsWith("builtin-sales-return")?chosenId:""):undefined;
 const chosen=returns.find(t=>t.id===chosenId)??(builtIn?{...readyReturnTemplate(builtIn.id),id:returnPresetKey(builtIn.id)}:returns.find(t=>t.isDefault));
 if(chosen){try{const stored=captureInvoicePrint(settings,chosen);if(stored?.design.blocks?.length)return stored;}catch{/* retain user settings; use the safe return form for this operation */}}
 const {companyName,companyPhone,companyAddress,companyDescription,logoUrl,currency}=settings;
 const design=returnPrintPreset();
 return {templateId:"builtin-sales-return",name:"قالب المرتجع الأساسي",design,branding:{companyName:companyName??"",companyPhone:companyPhone??"",companyAddress:companyAddress??"",companyDescription:companyDescription??"",logoUrl:logoUrl??"",currency:currency??""}};
}

export function movementPrintChoices(settings:SystemSettings){
 return [...(settings.documentTemplates?.print||[]).filter(t=>t.documentKind==="invoiceMovements"&&!t.archived).map(t=>({id:t.id,name:t.name})),...movementPresets.map(p=>({id:movementPresetKey(p.id),name:p.name+" · جاهز"}))];
}
export function captureMovementPrint(settings:SystemSettings,chosenId?:string):InvoicePrintSnapshot{
 const saved=settings.documentTemplates?.print?.filter(t=>t.documentKind==="invoiceMovements"&&!t.archived)??[];
 const ready=movementPresets.find(p=>movementPresetKey(p.id)===chosenId);
 const chosen=saved.find(t=>t.id===chosenId)??(ready?{...readyMovementTemplate(ready.id),id:movementPresetKey(ready.id)}:saved.find(t=>t.isDefault));
 if(chosen){try{const captured=captureInvoicePrint(settings,chosen);if(captured?.design.blocks?.length)return captured;}catch{/* safe default below */}}
 return captureInvoicePrint(settings,{...readyMovementTemplate("modern"),id:movementPresetKey("modern")})!;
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
