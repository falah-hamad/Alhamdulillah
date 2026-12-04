import type { AppModule, BusinessSetup, SystemSettings } from "../types";

/** Screens that were already available before the business-setup wizard. */
export const LEGACY_ENABLED_MODULES: AppModule[] = [
  "sales", "customers", "receivables", "inventory", "suppliers", "finance",
  "reports", "activityLog", "assistant", "downloads", "notes",
];

export function createDefaultBusinessSetup(): BusinessSetup {
  return {
    version: 1,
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
