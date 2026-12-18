/** Make common Arabic spelling variants, vowel marks, and keyboard styles searchable. */
export function normalizeNavigationSearch(value: string): string {
  return value.normalize("NFKC")
    .replace(/[\u0640\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export const NAVIGATION_ALIASES: Readonly<Record<string, string>> = {
  home: "الرئيسية داشبورد dashboard", today: "اليوم اليومي ملخص day summary",
  "pos-held":"فواتير معلقة مؤجلة سلة محفوظة",
  "pos-sessions":"فتح إغلاق جلسة الكاشير",
  "pos-cash":"درج النقدية إيداع سحب",
  "pos-staff":"صلاحيات البائعين كاشير الموظفين",
  pos: "نقطة البيع السريعة كاشير كاشير سريع مبيعات الكاشير POS",
  "create-invoice": "فاتورة جديدة إصدار فاتورة new invoice",
  "credit-notes": "اشعار دائن credit note",
  "recurring-invoices": "فاتورة متكررة recurring",
  "customer-payments": "تسديدات العملاء دفعات قبض",
  returns: "مرتجعات المبيعات إرجاع",
  invoices: "فواتير البيع مبيعات فاتورة فاتوره sales invoice invoices",
  quotes: "تسعير عرض سعر quotation quote", orders: "طلبيات زبائن طلب زبون order اداره الطلبيات",
  payments: "تسديد سداد مقبوضات قبض استلام فلوس receipt collection payment",
  installments: "تقسيط قسط أقساط آجلة آجال", ledger: "ديون سجل الديون كشف الزبون حساب عميل مديونية",
  customers: "الزبائن زبون عميل customers", suppliers: "المجهز مجهزين مورد موردين vendors suppliers",
  "purchase-requests-quotes": "مقارنة الأسعار عروض أسعار الشراء عروض الموردين طلب عرض سعر RFQ supplier quotes",
  "purchase-orders": "طلب توريد شراء PO purchase order",
  "purchase-invoices": "فاتورة مورد bills purchase invoice",
  "purchase-receipts": "استلام مخزني توريد وصول goods receipt",
  "purchase-returns": "إرجاع للمورد رد مشتريات purchase return",
  "purchase-payments": "سند صرف تسديد مورد دفع مبلغ supplier payment",
  products: "أصناف اصناف منتج البضاعه كتالوج inventory items stock",
  "stock-count": "اداره الجرد تسويه كمية عد الاصناف فرق المخزون stock count inventory adjustment",
  "sales-report": "تقرير البيع تقارير الفواتير sales report",
  "purchases-report": "تقرير الشراء تقرير الموردين purchase report",
  "inventory-report": "تقرير البضاعة قيمة المخزون stock valuation inventory report",
  "finance-new-journal": "اضافه قيد ترحيل قيد جديد journal entry",
  "account-profile": "الملف الشخصي بيانات الحساب profile",
  "stock-movements": "ادخال اخراج حركة بضاعة حركات مخزنية stock movement",
  "stock-locations": "موقع بضاعة موقع الصنف رف خانة موقع التخزين shelf bin",
  "stock-replenishment": "نقص المخزون حد أدنى اعادة التوريد replenishment low stock",
  "wholesale-prices": "سعر جملة اسعار الجمله wholesale",
  "receivable-aging": "أعمار الذمم المدينة ديون الزبائن استحقاق التحصيل accounts receivable ar aging",
  "payable-aging": "أعمار الذمم الدائنة ديون الموردين المجهزين استحقاق الدفع accounts payable ap aging",
  "finance-ledger": "الأستاذ العام الدفتر العام general ledger",
  "finance-journals": "قيد محاسبي قيد يومي journal",
  "finance-trial": "ميزان trial balance",
  "business-setup": "تهيئة النشاط عمل المنشأة الفروع هوية المحل إعداد المحل",
  "product-trash": "المهملات استعادة حذف recycle bin",
  backups: "استرجاع استرداد مزامنة backup restore",
};

export function searchNavigation<T extends { id: string; label: string; groupLabel: string }>(entries: readonly T[], query: string): T[] {
  const key = normalizeNavigationSearch(query);
  if (!key) return [];
  const terms = key.split(" ");
  return entries.map((entry, index) => {
    const label = normalizeNavigationSearch(entry.label);
    const aliases = normalizeNavigationSearch(NAVIGATION_ALIASES[entry.id] || "");
    const group = normalizeNavigationSearch(entry.groupLabel);
    const haystack = `${label} ${aliases} ${group}`;
    const score = label === key ? 100 : label.startsWith(key) ? 80 : label.includes(key) ? 65
      : terms.every(term => label.includes(term)) ? 60 : aliases.includes(key) ? 50
      : terms.every(term => haystack.includes(term)) ? 30 : 0;
    return { entry, index, score };
  }).filter(({ score }) => score > 0).sort((a,b) => b.score - a.score || a.index - b.index).map(r => r.entry);
}

export function recordNavigationVisit(ids: readonly string[], id: string): string[] {
  return [id, ...ids.filter(item => item !== id)].slice(0, 12);
}
