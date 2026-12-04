import type { AppModule, BusinessSetup, SystemSettings } from "../types";

/** Screens that were already available before the business-setup wizard. */
export const LEGACY_ENABLED_MODULES: AppModule[] = [
  "sales", "customers", "receivables", "inventory", "suppliers", "finance",
  "reports", "activityLog", "assistant", "downloads", "notes",
];

export function createDefaultBusinessSetup(): BusinessSetup {
  return {
    version: 1,
    templateIds: [],
    deliveryModes: [],
    businessTypes: [],
    salesModes: [],
    salesChannels: [],
    workModels: [],
    premisesTypes: [],
    operationalNeeds: [],
    enabledModules: [...LEGACY_ENABLED_MODULES],
    location: {},
  };
}

/** Adds defaults for new fields without changing any saved business data. */
export function normalizeSystemSettings<T extends Partial<SystemSettings>>(value: T): SystemSettings {
  const setup = value.businessSetup;
  const defaults = createDefaultBusinessSetup();
  const legacyBusinessTypes = value.businessType ? ["goods"] : [];
  return {
    ...value,
    companyName: value.companyName || "",
    companyPhone: value.companyPhone || "",
    companyAddress: value.companyAddress || "",
    currency: value.currency || "د.ع",
    businessSetup: {
      ...defaults,
      ...(setup || {}),
      version: 1,
      templateIds: Array.isArray(setup?.templateIds) ? setup.templateIds : [],
      deliveryModes: Array.isArray(setup?.deliveryModes) ? setup.deliveryModes : [],
      businessTypes: Array.isArray(setup?.businessTypes) ? setup.businessTypes : legacyBusinessTypes,
      salesModes: Array.isArray(setup?.salesModes) ? setup.salesModes : defaults.salesModes,
      salesChannels: Array.isArray(setup?.salesChannels) ? setup.salesChannels : defaults.salesChannels,
      workModels: Array.isArray(setup?.workModels) ? setup.workModels : defaults.workModels,
      premisesTypes: Array.isArray(setup?.premisesTypes) ? setup.premisesTypes : defaults.premisesTypes,
      operationalNeeds: Array.isArray(setup?.operationalNeeds) ? setup.operationalNeeds : defaults.operationalNeeds,
      enabledModules: Array.isArray(setup?.enabledModules)
        ? setup.enabledModules.filter((module): module is AppModule => defaults.enabledModules.includes(module))
        : defaults.enabledModules,
      location: { ...defaults.location, ...(setup?.location || {}) },
    },
  } as SystemSettings;
}

export const WORKING_MODULES: ReadonlyArray<readonly [AppModule, string]> = [
  ["sales", "المبيعات والفواتير"], ["customers", "العملاء"], ["receivables", "الديون والتحصيلات"],
  ["inventory", "البضائع والمخزون"], ["suppliers", "الموردون"], ["finance", "الحسابات والمالية"],
  ["reports", "الإحصائيات"], ["activityLog", "سجل الحركات"], ["assistant", "المساعد الذكي"],
  ["downloads", "التنزيلات والنسخ الاحتياطية"], ["notes", "سجل الملاحظات"],
];

export const SETUP_STEPS = ["المنشأة والبلد", "الأنشطة والقوالب", "احتياجات التشغيل", "الوحدات والمراجعة"] as const;

type SetupChoice = "businessTypes" | "salesModes" | "salesChannels" | "operationalNeeds";
type Template = { id: string; label: string; suggestions: Partial<Record<SetupChoice, string[]>> };
export const BUSINESS_TEMPLATES: readonly Template[] = [
  { id: "general", label: "متجر عام", suggestions: { businessTypes: ["goods"], salesModes: ["retail"], salesChannels: ["store"] } },
  { id: "perishables", label: "غذائيات سريعة التلف", suggestions: { businessTypes: ["goods"], operationalNeeds: ["expiry"] } },
  { id: "pharmacy", label: "صيدلية / منتجات تتطلب صلاحية", suggestions: { businessTypes: ["goods"], operationalNeeds: ["expiry"] } },
  { id: "clothing", label: "ملابس وأحذية", suggestions: { businessTypes: ["goods"], operationalNeeds: ["variants"] } },
  { id: "beauty", label: "عطور وتجميل", suggestions: { businessTypes: ["goods"], operationalNeeds: ["variants"] } },
  { id: "electronics", label: "إلكترونيات وأجهزة", suggestions: { businessTypes: ["goods"], operationalNeeds: ["serialWarranty"] } },
  { id: "restaurant", label: "مطعم أو مقهى", suggestions: { businessTypes: ["food", "goods"], operationalNeeds: ["production"] } },
  { id: "wholesale", label: "جملة وتوزيع", suggestions: { businessTypes: ["goods"], salesModes: ["wholesale"], salesChannels: ["representative"] } },
  { id: "services", label: "خدمات ومواعيد", suggestions: { businessTypes: ["services"], operationalNeeds: ["servicesBookings"] } },
  { id: "projects", label: "مقاولات ومشاريع", suggestions: { businessTypes: ["services"], operationalNeeds: ["projects"] } },
  { id: "manufacturing", label: "تصنيع أو ورشة", suggestions: { businessTypes: ["manufacturing"], operationalNeeds: ["production"] } },
  { id: "rental", label: "تأجير وصيانة", suggestions: { businessTypes: ["services"], operationalNeeds: ["rentalMaintenance"] } },
  { id: "ecommerce", label: "تجارة إلكترونية", suggestions: { businessTypes: ["goods", "ecommerce"], salesChannels: ["online"], operationalNeeds: ["onlineChannels"] } },
  { id: "custom", label: "نشاط مخصص", suggestions: { businessTypes: ["custom"] } },
];

/** Templates offer additive, editable suggestions; they never change navigation. */
export function applyBusinessTemplates(setup: BusinessSetup): BusinessSetup {
  const next = { ...setup };
  for (const template of BUSINESS_TEMPLATES) {
    if (!setup.templateIds?.includes(template.id)) continue;
    for (const key of Object.keys(template.suggestions) as SetupChoice[]) {
      next[key] = [...new Set([...next[key], ...(template.suggestions[key] ?? [])])];
    }
  }
  return next;
}

export type BusinessSetupFields = Pick<SystemSettings, "companyName" | "companyPhone" | "companyAddress" | "currency" | "businessCountry"> & { businessSetup: BusinessSetup };
export type BusinessSetupSaveResult = "local" | "synced" | "pending";

export function pickBusinessSetupFields(settings: SystemSettings): BusinessSetupFields {
  return {
    companyName: settings.companyName,
    companyPhone: settings.companyPhone,
    companyAddress: settings.companyAddress,
    currency: settings.currency,
    businessCountry: settings.businessCountry || "",
    businessSetup: settings.businessSetup ?? createDefaultBusinessSetup(),
  };
}

export function prepareBusinessSetupSave(settings: SystemSettings, fields: BusinessSetupFields, currencyLocked: boolean): SystemSettings {
  return normalizeSystemSettings({
    ...settings, ...fields,
    currency: currencyLocked ? settings.currency : fields.currency.trim() || settings.currency,
    businessSetup: { ...fields.businessSetup, completed: true, adaptiveOperations: true },
  });
}

export const setupDraftKey = (uid?: string | null) => `master-business-setup-draft-v1:${uid ? `user:${uid}` : "guest"}`;
export function readBusinessSetupDraft(raw: string | null): { step: number; fields: BusinessSetupFields } | null {
  if (!raw) return null;
  try {
    const { step, fields } = JSON.parse(raw);
    if (!Number.isInteger(step) || step < 0 || step >= SETUP_STEPS.length || fields?.businessSetup?.version !== 1) return null;
    if (!["companyName", "companyPhone", "companyAddress", "currency", "businessCountry"].every((key) => typeof fields[key] === "string")) return null;
    return { step, fields: pickBusinessSetupFields(normalizeSystemSettings(fields)) };
  } catch { return null; }
}
