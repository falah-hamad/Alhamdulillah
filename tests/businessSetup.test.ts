import assert from "node:assert/strict";
import test from "node:test";
import { applyBusinessTemplates, createDefaultBusinessSetup, LEGACY_ENABLED_MODULES, normalizeSystemSettings, pickBusinessSetupFields, prepareBusinessSetupSave, readBusinessSetupDraft, setupDraftKey } from "../src/lib/businessSetup";

test("legacy settings get the existing modules enabled without changing stored business fields", () => {
  const settings = normalizeSystemSettings({
    companyName: "متجر قائم",
    companyPhone: "07700000000",
    companyAddress: "بغداد",
    currency: "د.ع",
    businessCountry: "IQ",
    businessType: "general_trade",
  });

  assert.equal(settings.companyName, "متجر قائم");
  assert.equal(settings.businessCountry, "IQ");
  assert.deepEqual(settings.businessSetup?.enabledModules, LEGACY_ENABLED_MODULES);
  assert.deepEqual(settings.businessSetup?.businessTypes, ["goods"]);
  assert.equal(settings.businessSetup?.completed, undefined);
});

test("saved choices remain multiple, while an explicitly disabled module stays disabled", () => {
  const settings = normalizeSystemSettings({
    companyName: "مؤسسة متعددة النشاط",
    companyPhone: "",
    companyAddress: "",
    currency: "د.ع",
    businessSetup: {
      version: 1,
      completed: true,
      businessTypes: ["goods", "services"],
      salesModes: ["retail", "wholesale"],
      salesChannels: ["store", "online"],
      workModels: ["owner", "family"],
      premisesTypes: ["owned"],
      operationalNeeds: ["delivery"],
      enabledModules: ["customers", "inventory"],
      location: { region1: "بغداد", region2: "الكرخ" },
    },
  });

  assert.deepEqual(settings.businessSetup?.businessTypes, ["goods", "services"]);
  assert.deepEqual(settings.businessSetup?.salesModes, ["retail", "wholesale"]);
  assert.deepEqual(settings.businessSetup?.enabledModules, ["customers", "inventory"]);
  assert.equal(settings.businessSetup?.location?.region2, "الكرخ");
});

test("an intentionally empty module selection is not replaced with legacy defaults", () => {
  const settings = normalizeSystemSettings({
    companyName: "مؤسسة",
    companyPhone: "",
    companyAddress: "",
    currency: "د.ع",
    businessSetup: {
      version: 1,
      businessTypes: [],
      salesModes: [],
      salesChannels: [],
      workModels: [],
      premisesTypes: [],
      operationalNeeds: [],
      enabledModules: [],
    },
  });

  assert.deepEqual(settings.businessSetup?.enabledModules, []);
});

test("multiple presets are additive, idempotent and never alter enabled screens", () => {
  const initial = { ...createDefaultBusinessSetup(), templateIds: ["general", "wholesale", "electronics"], businessTypes: ["services"], enabledModules: [] };
  const result = applyBusinessTemplates(initial);
  assert.deepEqual(result.businessTypes, ["services", "goods"]);
  assert.deepEqual(result.salesModes, ["retail", "wholesale"]);
  assert.deepEqual(result.salesChannels, ["store", "representative"]);
  assert.deepEqual(result.operationalNeeds, ["serialWarranty"]);
  assert.deepEqual(result.enabledModules, []);
  assert.deepEqual(applyBusinessTemplates(result), result);
  assert.deepEqual(initial.businessTypes, ["services"]);
});

test("drafts preserve skipped steps and choices, with separate keys for each account", () => {
  const fields = pickBusinessSetupFields(normalizeSystemSettings({ companyName: "تجربة", currency: "د.ع" }));
  fields.businessSetup.deliveryModes = ["internal", "external"];
  assert.deepEqual(readBusinessSetupDraft(JSON.stringify({ step: 2, fields })), { step: 2, fields });
  assert.equal(readBusinessSetupDraft("{broken"), null);
  assert.equal(readBusinessSetupDraft(JSON.stringify({ step: 4, fields })), null);
  assert.notEqual(setupDraftKey("guest"), setupDraftKey());
  assert.notEqual(setupDraftKey("a"), setupDraftKey("b"));
});

test("saving against the latest settings preserves unrelated settings and locks historical currency", () => {
  const original = normalizeSystemSettings({ companyName: "قبل", currency: "د.ع", companyDescription: "وصف المستند", mainSectionsFontSize: 17 });
  const fields = pickBusinessSetupFields(original);
  fields.companyName = "بعد";
  fields.currency = "USD";
  fields.businessSetup = { ...fields.businessSetup, enabledModules: [], customActivity: "نشاط متعدد" };
  const latest = { ...original, logoUrl: "logo.png", mainSectionsFontSize: 15 };
  const saved = prepareBusinessSetupSave(latest, fields, true);
  assert.equal(saved.companyName, "بعد");
  assert.equal(saved.currency, "د.ع");
  assert.equal(saved.logoUrl, "logo.png");
  assert.equal(saved.mainSectionsFontSize, 15);
  assert.equal(saved.companyDescription, "وصف المستند");
  assert.equal(saved.businessSetup?.completed, true);
  assert.deepEqual(saved.businessSetup?.enabledModules, []);
  assert.equal(prepareBusinessSetupSave(latest, fields, false).currency, "USD");
});
