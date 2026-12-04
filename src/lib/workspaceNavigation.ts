export const FINANCE_PAGES = {
  "finance-summary": ["summary", "الملخص المالي"],
  "finance": ["accounts", "دليل الحسابات"],
  "finance-journals": ["journals", "القيود اليومية"],
  "finance-ledger": ["ledger", "دفتر الأستاذ"],
  "finance-trial": ["trial", "ميزان المراجعة"],
  "finance-income": ["income", "الأرباح والخسائر"],
  "finance-balance": ["balance", "الميزانية العمومية"],
} as const;
export type FinanceTab = (typeof FINANCE_PAGES)[keyof typeof FINANCE_PAGES][0];
export const financePage = (route: string) => Object.hasOwn(FINANCE_PAGES, route) ? FINANCE_PAGES[route as keyof typeof FINANCE_PAGES] : undefined;

export const WORKSPACE_PAGES = {
  today: "ملخص اليوم",
  "supplier-purchases": "المشتريات المسجّلة",
  "supplier-payouts": "سندات الدفع المسجّلة",
  "stock-movements": "حركة المخزون",
} as const;
export type WorkspacePage = keyof typeof WORKSPACE_PAGES;
