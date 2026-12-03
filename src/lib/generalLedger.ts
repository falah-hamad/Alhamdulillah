export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  isActive: boolean;
  createdAt: string;
}

export interface JournalLine {
  accountId: string;
  description: string;
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  number: number;
  date: string;
  reference: string;
  description: string;
  lines: JournalLine[];
  createdAt: string;
  reversedEntryId?: string;
}

export interface AccountMovement {
  accountId: string;
  debit: number;
  credit: number;
  balance: number;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset: "الأصول",
  liability: "الالتزامات",
  equity: "حقوق الملكية",
  revenue: "الإيرادات",
  expense: "المصروفات",
};

export const DEFAULT_ACCOUNTS: Omit<ChartAccount, "createdAt">[] = [
  { id: "1000", code: "1000", name: "الصندوق", type: "asset", isActive: true },
  { id: "1010", code: "1010", name: "الحسابات البنكية", type: "asset", isActive: true },
  { id: "1100", code: "1100", name: "العملاء والذمم المدينة", type: "asset", isActive: true },
  { id: "1200", code: "1200", name: "المخزون", type: "asset", isActive: true },
  { id: "2000", code: "2000", name: "الموردون والذمم الدائنة", type: "liability", isActive: true },
  { id: "2100", code: "2100", name: "قروض والتزامات أخرى", type: "liability", isActive: true },
  { id: "3000", code: "3000", name: "رأس المال", type: "equity", isActive: true },
  { id: "3100", code: "3100", name: "الأرباح المحتجزة", type: "equity", isActive: true },
  { id: "4000", code: "4000", name: "إيرادات المبيعات", type: "revenue", isActive: true },
  { id: "5000", code: "5000", name: "تكلفة البضاعة المباعة", type: "expense", isActive: true },
  { id: "6100", code: "6100", name: "الإيجار", type: "expense", isActive: true },
  { id: "6200", code: "6200", name: "الرواتب والأجور", type: "expense", isActive: true },
  { id: "6300", code: "6300", name: "النقل والتوصيل", type: "expense", isActive: true },
  { id: "6900", code: "6900", name: "مصروفات أخرى", type: "expense", isActive: true },
];

export function validateJournalEntry(lines: JournalLine[], accounts: ChartAccount[]): string | null {
  if (lines.length < 2) return "القيد يحتاج إلى سطرين على الأقل.";
  const activeIds = new Set(accounts.filter((account) => account.isActive).map((account) => account.id));
  for (const line of lines) {
    if (!activeIds.has(line.accountId)) return "اختر حساباً فعالاً لكل سطر.";
    if (!Number.isFinite(line.debit) || !Number.isFinite(line.credit) || line.debit < 0 || line.credit < 0) return "تحقق من المبالغ المدخلة.";
    if (line.debit > 0 && line.credit > 0) return "لا يمكن تسجيل مدين ودائن في السطر نفسه.";
  }
  const debit = lines.reduce((sum, line) => sum + line.debit, 0);
  const credit = lines.reduce((sum, line) => sum + line.credit, 0);
  if (debit <= 0 || credit <= 0) return "أدخل مبلغاً مديناً ومبلغاً دائناً.";
  if (Math.abs(debit - credit) > 0.0001) return "القيد غير متوازن: مجموع المدين يجب أن يساوي مجموع الدائن.";
  return null;
}

export function getAccountMovements(accounts: ChartAccount[], entries: JournalEntry[], from?: string, to?: string): AccountMovement[] {
  const selected = entries.filter((entry) => (!from || entry.date >= from) && (!to || entry.date <= to));
  return accounts.map((account) => {
    let debit = 0;
    let credit = 0;
    selected.forEach((entry) => entry.lines.forEach((line) => {
      if (line.accountId === account.id) { debit += line.debit; credit += line.credit; }
    }));
    const debitNormal = account.type === "asset" || account.type === "expense";
    return { accountId: account.id, debit, credit, balance: debitNormal ? debit - credit : credit - debit };
  });
}

export function getFinancialSummary(accounts: ChartAccount[], entries: JournalEntry[], from?: string, to?: string) {
  const movements = getAccountMovements(accounts, entries, from, to);
  const amountByType = (type: AccountType) => accounts.reduce((sum, account) => {
    if (account.type !== type) return sum;
    const movement = movements.find((item) => item.accountId === account.id);
    return sum + (movement?.balance || 0);
  }, 0);
  const revenue = amountByType("revenue");
  const expenses = amountByType("expense");
  const netIncome = revenue - expenses;
  const assets = amountByType("asset");
  const liabilities = amountByType("liability");
  const equity = amountByType("equity") + netIncome;
  return { movements, revenue, expenses, netIncome, assets, liabilities, equity, balanceDifference: assets - liabilities - equity };
}
