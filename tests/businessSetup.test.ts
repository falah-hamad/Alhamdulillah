import assert from "node:assert/strict";
import test from "node:test";
import { LEGACY_ENABLED_MODULES, normalizeSystemSettings } from "../src/lib/businessSetup";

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
