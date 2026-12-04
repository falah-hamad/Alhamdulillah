import { useEffect, useState } from "react";
import { Building2, Check, ChevronLeft, ChevronRight, Settings2, X } from "lucide-react";
import type { AppModule, BusinessSetup, SystemSettings } from "../types";
import { createDefaultBusinessSetup, normalizeSystemSettings } from "../lib/businessSetup";

interface Props {
  settings: SystemSettings;
  updateSettings: (settings: SystemSettings) => void | Promise<void>;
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
  ["shifts", "دوام أو ورديات"], ["payroll", "رواتب أو سلف أو عمولات"], ["delivery", "توصيل للطلبات"],
  ["branches", "عدة فروع"], ["warehouses", "عدة مخازن"], ["binLocations", "رفوف وخانات تخزين"],
  ["expiry", "تشغيلات وتواريخ صلاحية"], ["serialWarranty", "أرقام تسلسلية أو ضمان"],
  ["installments", "بيع آجل أو أقساط"], ["servicesBookings", "خدمات أو حجوزات أو عقود"],
  ["production", "تصنيع أو وصفات إنتاج"], ["onlineChannels", "قنوات بيع إضافية"],
];
const moduleChoices: Array<[AppModule, string]> = [
  ["sales", "المبيعات والفواتير"], ["customers", "العملاء"], ["receivables", "الديون والتحصيلات"], ["inventory", "البضائع والمخزون"],
  ["suppliers", "الموردون"], ["finance", "الحسابات والمالية"], ["reports", "الإحصائيات"],
  ["activityLog", "سجل الحركات"], ["assistant", "المساعد الذكي"], ["downloads", "التنزيلات والنسخ الاحتياطية"],
  ["notes", "سجل الملاحظات"],
];

const fieldClass = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

function MultiChoice({ title, options, selected, onToggle }: {
  title: string;
  options: Array<[string, string]>;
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

export default function BusinessSetupPanel({ settings, updateSettings }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<SystemSettings>(() => normalizeSystemSettings(settings));
  const setup = draft.businessSetup || createDefaultBusinessSetup();

  useEffect(() => {
    if (open) {
      const normalized = normalizeSystemSettings(settings);
      setDraft(normalized);
      setStep(0);
    }
  }, [open, settings]);

  const updateSetup = (changes: Partial<BusinessSetup>) => setDraft((current) => ({
    ...current,
    businessSetup: { ...createDefaultBusinessSetup(), ...current.businessSetup, ...changes, version: 1 },
  }));

  const toggle = (key: "businessTypes" | "salesModes" | "salesChannels" | "workModels" | "premisesTypes" | "operationalNeeds" | "enabledModules", value: string) => {
    const current = setup[key] as string[];
    const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    updateSetup({ [key]: next } as Partial<BusinessSetup>);
  };

  const updateLocation = (key: "region1" | "region2" | "region3" | "postalCode" | "registrationNumber", value: string) => {
    updateSetup({ location: { ...setup.location, [key]: value } });
  };

  const save = async () => {
    setBusy(true);
    try {
      const finalSettings = normalizeSystemSettings({
        ...draft,
        businessSetup: {
          ...setup,
          completed: true,
        },
      });
      await updateSettings(finalSettings);
      setDraft(finalSettings);
      setOpen(false);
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
        <button type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800"><Settings2 className="h-4 w-4" />{setup.completed ? "تعديل التهيئة" : "بدء التهيئة"}</button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-slate-100 px-3 py-1.5 font-bold text-slate-700">{countries.find(([code]) => code === draft.businessCountry)?.[1] || "البلد غير محدد"}</span>
        {setup.businessTypes.map((value) => <span key={value} className="rounded-full bg-blue-50 px-3 py-1.5 font-bold text-blue-700">{activityChoices.find(([id]) => id === value)?.[1] || value}</span>)}
        <span className="rounded-full bg-emerald-50 px-3 py-1.5 font-bold text-emerald-700">{setup.enabledModules.length} وحدات مفعّلة</span>
      </div>
    </section>

    {open && <div className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-950/55 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="business-setup-title" dir="rtl">
      <div className="flex max-h-[96dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-slate-50 shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white p-4 sm:p-5">
          <div><p className="text-xs font-bold text-blue-700">الخطوة {step + 1} من 3</p><h2 id="business-setup-title" className="mt-1 text-lg font-extrabold text-slate-900">تهيئة نشاط المنشأة</h2><div className="mt-3 flex gap-1.5">{[0, 1, 2].map((index) => <span key={index} className={`h-1.5 flex-1 rounded-full ${index <= step ? "bg-blue-600" : "bg-slate-200"}`} />)}</div></div>
          <button type="button" onClick={() => setOpen(false)} aria-label="إغلاق التهيئة" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
          {step === 0 && <>
            <div><h3 className="font-extrabold text-slate-900">المنشأة والبلد</h3><p className="mt-1 text-xs leading-5 text-slate-500">حقول المكان اختيارية وتُحفظ كما أدخلتها؛ تختلف مستويات العنوان والمتطلبات النظامية من بلد لآخر.</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">اسم المنشأة<input className={`${fieldClass} mt-1`} value={draft.companyName} onChange={(event) => setDraft((current) => ({ ...current, companyName: event.target.value }))} /></label>
              <label className="text-xs font-bold text-slate-700">رقم التواصل<input className={`${fieldClass} mt-1`} value={draft.companyPhone} onChange={(event) => setDraft((current) => ({ ...current, companyPhone: event.target.value }))} /></label>
              <label className="text-xs font-bold text-slate-700">البلد<select className={`${fieldClass} mt-1`} value={draft.businessCountry || ""} onChange={(event) => setDraft((current) => ({ ...current, businessCountry: event.target.value }))}><option value="">اختر البلد</option>{countries.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-700">العملة الرئيسية<input className={`${fieldClass} mt-1`} value={draft.currency} onChange={(event) => setDraft((current) => ({ ...current, currency: event.target.value }))} placeholder="مثال: د.ع" /></label>
              <label className="text-xs font-bold text-slate-700 sm:col-span-2">العنوان<input className={`${fieldClass} mt-1`} value={draft.companyAddress} onChange={(event) => setDraft((current) => ({ ...current, companyAddress: event.target.value }))} placeholder="العنوان الذي يظهر في المستندات" /></label>
              <label className="text-xs font-bold text-slate-700">المحافظة / الولاية<input className={`${fieldClass} mt-1`} value={setup.location?.region1 || ""} onChange={(event) => updateLocation("region1", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">المدينة / المنطقة<input className={`${fieldClass} mt-1`} value={setup.location?.region2 || ""} onChange={(event) => updateLocation("region2", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">الحي / مستوى عنوان إضافي<input className={`${fieldClass} mt-1`} value={setup.location?.region3 || ""} onChange={(event) => updateLocation("region3", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">الرمز البريدي (إن كان مستخدماً)<input className={`${fieldClass} mt-1`} value={setup.location?.postalCode || ""} onChange={(event) => updateLocation("postalCode", event.target.value)} /></label>
              <label className="text-xs font-bold text-slate-700">رقم ضريبي أو نظامي (اختياري)<input className={`${fieldClass} mt-1`} value={setup.location?.registrationNumber || ""} onChange={(event) => updateLocation("registrationNumber", event.target.value)} /></label>
            </div>
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">إدخال الرقم هنا لا يفعّل حساب ضريبة أو امتثال قانوني. إعداد الضرائب والفواتير النظامية يحتاج مصادر رسمية ومراجعة مختص محلي.</p>
          </>}

          {step === 1 && <>
            <div><h3 className="font-extrabold text-slate-900">طبيعة العمل والبيع</h3><p className="mt-1 text-xs leading-5 text-slate-500">يمكن اختيار أكثر من نوع؛ لا يمنع اختيار نشاط من إضافة نشاط آخر.</p></div>
            <MultiChoice title="الأنشطة" options={activityChoices} selected={setup.businessTypes} onToggle={(value) => toggle("businessTypes", value)} />
            {setup.businessTypes.includes("custom") && <label className="block text-xs font-bold text-slate-700">اكتب النشاط المخصص<input className={`${fieldClass} mt-1`} value={draft.companyDescription || ""} onChange={(event) => setDraft((current) => ({ ...current, companyDescription: event.target.value }))} /></label>}
            <MultiChoice title="طريقة البيع" options={salesChoices} selected={setup.salesModes} onToggle={(value) => toggle("salesModes", value)} />
            <MultiChoice title="قنوات البيع" options={channelChoices} selected={setup.salesChannels} onToggle={(value) => toggle("salesChannels", value)} />
          </>}

          {step === 2 && <>
            <div><h3 className="font-extrabold text-slate-900">الاحتياجات والوحدات المستخدمة</h3><p className="mt-1 text-xs leading-5 text-slate-500">تُحفظ اختيارات التشغيل كملف للمنشأة. الوحدات أدناه فقط تتحكم في ظهور الشاشات الموجودة فعلياً.</p></div>
            <MultiChoice title="فريق العمل" options={workChoices} selected={setup.workModels} onToggle={(value) => toggle("workModels", value)} />
            <MultiChoice title="مقر العمل" options={premisesChoices} selected={setup.premisesTypes} onToggle={(value) => toggle("premisesTypes", value)} />
            <MultiChoice title="احتياجات قد تضاف في مراحل لاحقة" options={needChoices} selected={setup.operationalNeeds} onToggle={(value) => toggle("operationalNeeds", value)} />
            <MultiChoice title="الوحدات العاملة الآن" options={moduleChoices} selected={setup.enabledModules} onToggle={(value) => toggle("enabledModules", value)} />
            <p className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-900">إيقاف وحدة يخفي رابطها من القائمة الجانبية فقط؛ لا يحذف سجلاتها. إعادة تفعيلها تعيد الوصول إلى بياناتها السابقة.</p>
          </>}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white p-3 sm:p-4">
          <button type="button" onClick={() => step === 0 ? setOpen(false) : setStep((current) => current - 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700">{step === 0 ? <X className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}{step === 0 ? "إلغاء" : "السابق"}</button>
          {step < 2 ? <button type="button" onClick={() => setStep((current) => current + 1)} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white">التالي<ChevronLeft className="h-4 w-4" /></button> : <button type="button" disabled={busy} onClick={() => void save()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white disabled:opacity-60">{busy ? "جارٍ الحفظ…" : "حفظ التهيئة"}<Check className="h-4 w-4" /></button>}
        </footer>
      </div>
    </div>}
  </>;
}
