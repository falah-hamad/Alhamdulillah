import { useState } from "react";
import { Building2, Check, ChevronLeft, ChevronRight, Settings2, X } from "lucide-react";
import type { BusinessSetup, SystemSettings } from "../types";
import { applyBusinessTemplates, BUSINESS_TEMPLATES, normalizeSystemSettings, pickBusinessSetupFields, readBusinessSetupDraft, SETUP_STEPS, setupDraftKey, WORKING_MODULES, type BusinessSetupFields, type BusinessSetupSaveResult } from "../lib/businessSetup";

interface Props {
  key?: string;
  settings: SystemSettings;
  saveBusinessSetup: (fields: BusinessSetupFields) => Promise<BusinessSetupSaveResult>;
  uid?: string;
  currencyLocked: boolean;
}

const countries = [
  ["IQ", "العراق"], ["SA", "السعودية"], ["AE", "الإمارات"], ["JO", "الأردن"],
  ["KW", "الكويت"], ["BH", "البحرين"], ["QA", "قطر"], ["OM", "عُمان"],
  ["YE", "اليمن"], ["EG", "مصر"], ["LB", "لبنان"], ["PS", "فلسطين"],
  ["SY", "سوريا"], ["SD", "السودان"], ["LY", "ليبيا"], ["TN", "تونس"],
  ["DZ", "الجزائر"], ["MA", "المغرب"], ["MR", "موريتانيا"], ["SO", "الصومال"],
  ["DJ", "جيبوتي"], ["KM", "جزر القمر"], ["OTHER", "بلد آخر"],
];

const activityChoices: Array<[string, string]> = [
  ["goods", "تجارة بضائع"], ["services", "بيع خدمات"], ["manufacturing", "تصنيع أو تجميع"],
  ["food", "مطعم أو مقهى"], ["ecommerce", "متجر إلكتروني"], ["custom", "نشاط مخصص"],
];
const salesChoices: Array<[string, string]> = [["retail", "بيع مفرد"], ["wholesale", "بيع جملة"]];
const channelChoices: Array<[string, string]> = [["store", "من المحل"], ["representative", "من خلال مندوب"], ["online", "عبر الإنترنت"]];
const workChoices: Array<[string, string]> = [["owner", "صاحب المشروع وحده"], ["family", "مع أفراد العائلة"], ["employees", "لدي موظفون أو عمال"], ["contractors", "عمال مؤقتون أو متعاقدون"]];
const premisesChoices: Array<[string, string]> = [["owned", "مقر مملوك"], ["rented", "مقر مستأجر"], ["home", "من المنزل"], ["mobile", "موقع متنقل"], ["shared", "موقع مشترك"]];
const needChoices: Array<[string, string]> = [
  ["shifts", "حضور أو دوام أو ورديات"], ["payroll", "رواتب أو سلف أو عمولات"], ["recurringExpenses", "إيجار أو مرافق أو مصاريف دورية"],
  ["branches", "عدة فروع"], ["warehouses", "عدة مخازن"],
  ["expiry", "تشغيلات وتواريخ صلاحية"], ["serialWarranty", "أرقام تسلسلية أو ضمان"],
  ["servicesBookings", "خدمات أو حجوزات أو عقود"],
  ["production", "تصنيع أو وصفات إنتاج"], ["onlineChannels", "قنوات بيع إضافية"],
  ["variants", "مقاسات أو ألوان أو متغيرات"], ["projects", "عقود ومشاريع"], ["rentalMaintenance", "تأجير أو صيانة"],
];
const deliveryChoices: Array<[string, string]> = [["pickup", "استلام من الفرع"], ["internal", "توصيل داخلي"], ["external", "شركة توصيل"]];
const locationFields = [["region1", "المحافظة / الولاية"], ["region2", "المدينة / المنطقة"], ["region3", "الحي / مستوى عنوان إضافي"]] as const;

function localDraft(key: string) {
  try { return readBusinessSetupDraft(localStorage.getItem(key)); } catch { return null; }
}

const fieldClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

function MultiChoice({ title, options, selected, onToggle }: {
  title: string;
  options: ReadonlyArray<readonly [string, string]>;
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return <fieldset>
    <legend className="mb-2 text-sm font-extrabold text-slate-800">{title}</legend>
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map(([value, label]) => {
        const active = selected.includes(value);
        return <button key={value} type="button" aria-pressed={active} onClick={() => onToggle(value)} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-right text-sm font-semibold transition-colors ${active ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${active ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>{active && <Check className="h-3 w-3" />}</span>
          {label}
        </button>;
      })}
    </div>
  </fieldset>;
}

export default function BusinessSetupPanel({ settings, saveBusinessSetup, uid, currencyLocked }: Props) {
  const key = setupDraftKey(uid);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [hasDraft, setHasDraft] = useState(() => Boolean(localDraft(key)));
  const [notice, setNotice] = useState("");
  const [editLabels, setEditLabels] = useState(false);
  const current = pickBusinessSetupFields(normalizeSystemSettings(settings));
  const [draft, setDraft] = useState<BusinessSetupFields>(() => current);
  const setup = draft.businessSetup;

  const start = () => {
    const previous = localDraft(key);
    const startFields = previous?.fields ?? current;
    const startSetup = startFields.businessSetup;
    setDraft(startSetup.adaptiveOperations || previous ? startFields : {
      ...startFields,
      businessSetup: { ...startSetup, operationalNeeds: [...new Set([...startSetup.operationalNeeds, "installments"])] },
    });
    setStep(previous?.step ?? 0);
    setNotice("");
    setEditLabels(false);
    setOpen(true);
  };
  const remember = (next: BusinessSetupFields, nextStep = step) => {
    try {
      localStorage.setItem(key, JSON.stringify({ step: nextStep, fields: next }));
      setHasDraft(true);
      return true;
    } catch {
      setNotice("تعذّر حفظ المسودة على هذا الجهاز. يمكنك إكمال التهيئة أو المحاولة مجدداً.");
      return false;
    }
  };
  const change = (fields: Partial<BusinessSetupFields>) => {
    const next = { ...draft, ...fields };
    setNotice("");
    setDraft(next);
    remember(next);
  };
  const updateSetup = (changes: Partial<BusinessSetup>) => change({ businessSetup: { ...setup, ...changes } });
  const toggle = (key: "businessTypes" | "salesModes" | "salesChannels" | "workModels" | "premisesTypes" | "operationalNeeds" | "enabledModules" | "templateIds" | "deliveryModes", value: string) => {
    const list = (setup[key] ?? []) as string[];
    updateSetup({ [key]: list.includes(value) ? list.filter((item) => item !== value) : [...list, value] });
  };
  const updateLocation = (field: keyof NonNullable<BusinessSetup["location"]>, value: string) =>
    updateSetup({ location: { ...setup.location, [field]: value } });
  const navigate = (nextStep: number) => {
    setStep(nextStep);
    remember(draft, nextStep);
  };
  const pause = () => {
    if (!busy && remember(draft)) { setOpen(false); setNotice("حُفظت المسودة على هذا الجهاز. تقدر تستكملها لاحقاً."); }
  };
  const clearDraft = () => {
    try { localStorage.removeItem(key); } catch { /* storage may be disabled */ }
    setHasDraft(false);
  };
  const save = async () => {
    setBusy(true);
    setNotice("");
    const suggestedName = setup.customActivity ?? (setup.businessTypes.includes("custom") ? settings.companyDescription || "" : "");
    if (setup.businessTypes.includes("custom") && !suggestedName.trim()) {
      setStep(1); setBusy(false); setNotice("اكتب اسم النشاط المخصص أو ألغِ اختياره."); return;
    }
    try {
      const result = await saveBusinessSetup({ ...draft, businessSetup: { ...setup, customActivity: suggestedName.trim() } });
      if (result === "pending") {
        remember(draft);
        setNotice("حُفظت التهيئة على هذا الجهاز. لم يؤكّد Firebase المزامنة بعد؛ احتفظنا بالمسودة.");
      } else {
        clearDraft();
        setNotice(result === "synced" ? "حُفظت التهيئة وتزامنت." : "حُفظت التهيئة على هذا الجهاز.");
      }
      setOpen(false);
    } catch {
      setNotice("تعذّر تأكيد الحفظ. لم نمسح المسودة؛ جرّب مرة أخرى عند توفر الاتصال أو مساحة التخزين.");
    } finally {
      setBusy(false);
    }
  };

  return <>
    <section className="rounded-2xl border border-blue-100 bg-white p-4 shadow-sm sm:p-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Building2 className="h-5 w-5" /></span>
          <div><h2 className="font-extrabold text-slate-900">إعداد نشاط المنشأة</h2><p className="mt-1 text-xs leading-5 text-slate-500">اختر أنشطة واحتياجات متعددة، ثم أظهر وحدات التطبيق التي تستخدمها.</p></div>
        </div>
        <button type="button" onClick={start} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800"><Settings2 className="h-4 w-4" />{hasDraft ? "استكمال التهيئة" : current.businessSetup.completed ? "تعديل التهيئة" : "بدء التهيئة"}</button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-slate-100 px-3 py-1.5 font-bold text-slate-700">{countries.find(([code]) => code === current.businessCountry)?.[1] || "البلد غير محدد"}</span>
        {current.businessSetup.businessTypes.map((value) => <span key={value} className="rounded-full bg-blue-50 px-3 py-1.5 font-bold text-blue-700">{activityChoices.find(([id]) => id === value)?.[1] || value}</span>)}
        <span className="rounded-full bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700">{current.businessSetup.enabledModules.length} وحدات مفعّلة</span>
      </div>
      {!open && notice && <p role="status" className="mt-3 text-sm text-slate-700">{notice}</p>}
    </section>

    {open && <div className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="business-setup-title" dir="rtl">
      <div className="flex max-h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-slate-50 shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:p-5">
          <div><p className="text-xs font-bold text-blue-700">الخطوة {step + 1} من {SETUP_STEPS.length}</p><h2 id="business-setup-title" className="mt-1 text-lg font-extrabold text-slate-900">تهيئة نشاط المنشأة</h2><div className="mt-3 flex gap-1.5">{SETUP_STEPS.map((_, index) => <span key={index} className={`h-1.5 flex-1 rounded-full ${index <= step ? "bg-blue-600" : "bg-slate-200"}`} />)}</div></div>
          <button type="button" onClick={pause} disabled={busy} aria-label="احفظ المسودة وأغلق التهيئة" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {step === 0 && <>
            <div><h3 className="font-extrabold text-slate-900">المنشأة والبلد</h3><p className="mt-1 text-xs leading-5 text-slate-500">حقول المكان اختيارية وتُحفظ كما أدخلتها؛ تختلف مستويات العنوان والمتطلبات النظامية من بلد لآخر.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">اسم المنشأة<input className={`${fieldClass} mt-1`} value={draft.companyName} onChange={(event) => change({ companyName: event.target.value })} /></label>
              <label className="text-xs font-bold text-slate-700">رقم التواصل<input className={`${fieldClass} mt-1`} value={draft.companyPhone} onChange={(event) => change({ companyPhone: event.target.value })} /></label>
              <label className="text-xs font-bold text-slate-700">البلد<select className={`${fieldClass} mt-1`} value={draft.businessCountry || ""} onChange={(event) => change({ businessCountry: event.target.value })}><option value="">اختر البلد</option>{countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-700">العملة الرئيسية<input className={`${fieldClass} mt-1`} value={currencyLocked ? current.currency : draft.currency} disabled={currencyLocked} onChange={(event) => change({ currency: event.target.value })} placeholder="مثال: د.ع" /></label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">العنوان<input className={`${fieldClass} mt-1`} value={draft.companyAddress} onChange={(event) => change({ companyAddress: event.target.value })} placeholder="العنوان الذي يظهر في المستندات" /></label>
              {draft.businessCountry === "OTHER" && <label className="text-xs font-bold text-slate-700">اسم البلد<input className={`${fieldClass} mt-1`} value={setup.location?.countryName || ""} onChange={(event) => updateLocation("countryName", event.target.value)} /></label>}
              {locationFields.map(([field, label]) => <label key={field} className="text-xs font-bold text-slate-700">{setup.location?.regionLabels?.[field] || label}<input className={`${fieldClass} mt-1`} value={setup.location?.[field] || ""} onChange={(event) => updateLocation(field, event.target.value)} /></label>)}
              <label className="text-xs font-bold text-slate-700">الرمز البريدي (إن كان مستخدماً)<input className={`${fieldClass} mt-1`} value={setup.location?.postalCode || ""} onChange={(event) => updateLocation("postalCode", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">رقم نظامي (اختياري)<input className={`${fieldClass} mt-1`} value={setup.location?.registrationNumber || ""} onChange={(event) => updateLocation("registrationNumber", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">الرقم الضريبي (اختياري)<input className={`${fieldClass} mt-1`} value={setup.taxNumber || ""} onChange={(event) => updateSetup({ taxNumber: event.target.value })} /></label>
              <label className="text-xs font-bold text-slate-700">البريد الإلكتروني<input type="email" className={`${fieldClass} mt-1`} value={setup.contactEmail || ""} onChange={(event) => updateSetup({ contactEmail: event.target.value })} /></label>
            </div>
            <button type="button" aria-expanded={editLabels} className="text-sm font-bold text-blue-800" onClick={() => setEditLabels(!editLabels)}>تخصيص أسماء مستويات العنوان</button>
            {editLabels && <div className="grid gap-2 sm:grid-cols-3">{locationFields.map(([field, label]) => <label key={field} className="text-xs font-bold text-slate-700">{label}<input className={`${fieldClass} mt-1`} value={setup.location?.regionLabels?.[field] || ""} onChange={(event) => updateLocation("regionLabels", { region1: "", region2: "", region3: "", ...setup.location?.regionLabels, [field]: event.target.value })} /></label>)}</div>}
            {currencyLocked && <p className="text-xs text-slate-600">العملة الحالية ثابتة لحماية مبالغ الفواتير والأرصدة المسجلة.</p>}
            <fieldset className="grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-extrabold">تفضيلات تنسيق المنشأة</legend>
              <p className="sm:col-span-2 text-xs text-slate-500">تُحفظ كتفضيلات للمنشأة. واجهة التطبيق الحالية تبقى بالعربية ولا تتغيّر تنسيقات المستندات السابقة.</p>
              <label className="text-xs font-bold">اللغة<select className={`${fieldClass} mt-1`} value={setup.language || "ar"} onChange={(e) => updateSetup({ language: e.target.value })}><option value="ar">العربية</option><option value="en">الإنجليزية</option></select></label>
              <label className="text-xs font-bold">اتجاه العرض<select className={`${fieldClass} mt-1`} value={setup.textDirection || "rtl"} onChange={(e) => updateSetup({ textDirection: e.target.value === "ltr" ? "ltr" : "rtl" })}><option value="rtl">يمين إلى يسار</option><option value="ltr">يسار إلى يمين</option></select></label>
              <label className="text-xs font-bold">تنسيق التاريخ<select className={`${fieldClass} mt-1`} value={setup.dateFormat || "YYYY-MM-DD"} onChange={(e) => updateSetup({ dateFormat: e.target.value })}><option>YYYY-MM-DD</option><option>DD/MM/YYYY</option><option>MM/DD/YYYY</option></select></label>
              <label className="text-xs font-bold">شكل الأرقام<select className={`${fieldClass} mt-1`} value={setup.numberStyle || "western"} onChange={(e) => updateSetup({ numberStyle: e.target.value === "arabic" ? "arabic" : "western" })}><option value="western">123</option><option value="arabic">١٢٣</option></select></label>
            </fieldset>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">إدخال الرقم هنا لا يفعّل حساب ضريبة أو امتثال قانوني. إعداد الضرائب والفواتير النظامية يحتاج مصادر رسمية ومراجعة مختص محلي.</p>
          </>}

          {step === 1 && <>
            <div><h3 className="font-extrabold text-slate-900">طبيعة العمل والبيع</h3><p className="mt-1 text-xs leading-5 text-slate-500">يمكن اختيار أكثر من نوع؛ لا يمنع اختيار نشاط من إضافة نشاط آخر.</p></div>
            <MultiChoice title="قوالب البداية (اختيارية)" options={BUSINESS_TEMPLATES.map(({ id, label }) => [id, label] as const)} selected={setup.templateIds ?? []} onToggle={(value) => toggle("templateIds", value)} />
            <button type="button" disabled={!setup.templateIds?.length} className="rounded-lg border border-blue-300 px-3 py-2 text-sm font-bold text-blue-800 disabled:opacity-50" onClick={() => updateSetup(applyBusinessTemplates(setup))}>إضافة اقتراحات القوالب المحددة</button>
            <MultiChoice title="الأنشطة" options={activityChoices} selected={setup.businessTypes} onToggle={(value) => toggle("businessTypes", value)} />
            {setup.businessTypes.includes("custom") && <label className="block text-xs font-bold text-slate-700">اكتب النشاط المخصص<input className={`${fieldClass} mt-1`} value={setup.customActivity ?? settings.companyDescription ?? ""} onChange={(event) => updateSetup({ customActivity: event.target.value })} /></label>}
            <MultiChoice title="طريقة البيع" options={salesChoices} selected={setup.salesModes} onToggle={(value) => toggle("salesModes", value)} />
            <MultiChoice title="قنوات البيع" options={channelChoices} selected={setup.salesChannels} onToggle={(value) => toggle("salesChannels", value)} />
          </>}

          {step === 2 && <>
            <div><h3 className="font-extrabold text-slate-900">احتياجات التشغيل</h3><p className="mt-1 text-xs leading-5 text-slate-500">تُحفظ اختيارات التشغيل كملف للمنشأة. الوحدات أدناه فقط تتحكم في ظهور الشاشات الموجودة فعلياً.</p></div>
            <MultiChoice title="فريق العمل" options={workChoices} selected={setup.workModels} onToggle={(value) => toggle("workModels", value)} />
            <MultiChoice title="مقر العمل" options={premisesChoices} selected={setup.premisesTypes} onToggle={(value) => toggle("premisesTypes", value)} />
            <MultiChoice title="خيارات تغيّر الشاشات فعلياً" options={[["binLocations", "رفوف وخانات تخزين"], ["replenishment", "متابعة نقص المخزون والتوريد"], ["installments", "بيع آجل أو أقساط"]]} selected={setup.operationalNeeds} onToggle={(value) => toggle("operationalNeeds", value)} />
            <p className="text-xs text-slate-600">الرفوف والتوريد يظهران تحت المخزون إذا كانت وحدته مفعّلة. تفعيل الجملة يضيف شاشة الأسعار ويغيّر التسعير في البيع. إيقاف الآجل والأقساط يمنع إنشاءها من نقطة البيع، ولا يمس الفواتير السابقة.</p>
            <MultiChoice title="احتياجات قد تضاف في مراحل لاحقة" options={needChoices} selected={setup.operationalNeeds} onToggle={(value) => toggle("operationalNeeds", value)} />
            <MultiChoice title="طرق التوصيل (اتركها فارغة إذا لا تحتاجها)" options={deliveryChoices} selected={setup.deliveryModes ?? []} onToggle={(value) => toggle("deliveryModes", value)} />
          </>}
          {step === 3 && <>
            <h3 className="font-extrabold text-slate-900">الوحدات والمراجعة</h3>
            <MultiChoice title="الوحدات العاملة الآن" options={WORKING_MODULES} selected={setup.enabledModules} onToggle={(value) => toggle("enabledModules", value)} />
            <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-900">إيقاف وحدة يخفي رابطها من القائمة الجانبية فقط؛ لا يحذف سجلاتها. إعادة تفعيلها تعيد الوصول إلى بياناتها السابقة.</p>
          </>}
          {notice && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white p-3 sm:p-4">
          <button type="button" disabled={busy} onClick={() => step === 0 ? pause() : navigate(step - 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700">{step === 0 ? <X className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{step === 0 ? "إكمال لاحقاً" : "السابق"}</button>
          {step < SETUP_STEPS.length - 1 ? <button type="button" onClick={() => navigate(step + 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white">التالي<ChevronLeft className="h-4 w-4" /></button> : <button type="button" disabled={busy} onClick={() => void save()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-60">{busy ? "جارٍ الحفظ…" : "حفظ التهيئة"}<Check className="h-4 w-4" /></button>}
          <button type="button" disabled={busy} className="min-h-10 px-2 text-xs text-slate-600" onClick={() => { clearDraft(); setOpen(false); setNotice(""); }}>تجاهل المسودة</button>
        </footer>
      </div>
    </div>}
  </>;
}
