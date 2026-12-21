const iso = (date: Date) => date.toISOString().slice(0, 10);

export function advance(start: string, every: number, unit: string) {
  const date = new Date(start + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  if (unit === "months" || unit === "years") {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + every * (unit === "years" ? 12 : 1));
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, last.getUTCDate()));
  } else date.setUTCDate(date.getUTCDate() + every * (unit === "weeks" ? 7 : 1));
  return Number.isFinite(date.getTime()) && date.getUTCFullYear() <= 9999 ? iso(date) : "";
}

export function periodBetween(base:string, end:string, preferred:string) {
  const start=new Date(base+"T00:00:00Z"), finish=new Date(end+"T00:00:00Z");
  const days=(finish.getTime()-start.getTime())/86400000;
  if(!Number.isFinite(days))return {every:"",unit:"days"};
  const months=(finish.getUTCFullYear()-start.getUTCFullYear())*12+finish.getUTCMonth()-start.getUTCMonth();
  const values:Record<string,number>={years:months/12,months,weeks:days/7,days};
  for(const unit of [preferred,"years","months","weeks"]){
    const n=values[unit];
    if(Number.isInteger(n)&&n>0&&advance(base,n,unit)===end)return {every:String(n),unit};
  }
  return {every:String(days),unit:"days"};
}

export type InstallmentDraftRow = {
  amount?: string;
  period?: { every: string; unit: string };
  fixedDate?: string;
};

export function buildUnifiedInstallments(draft: InstallmentDraftRow[], count: number, start: string, balance: number) {
  if (!Number.isInteger(count) || count < 1 || count > 60) return [];
  const rows = Array.from({ length: count }, (_, i) => draft[i] ?? {});
  const shared = rows[0].period ?? (rows[0].fixedDate ? periodBetween(start, rows[0].fixedDate, "months") : { every: "1", unit: "months" });
  const isManual = (row: InstallmentDraftRow) => row.amount !== undefined && row.amount !== "";
  const manual = rows.reduce((sum, row) => sum + (isManual(row) ? Math.round(Number(row.amount) * 100) : 0), 0);
  const automatic = rows.filter(row => !isManual(row)).length;
  const remaining = balance - manual;
  const unit = remaining % 100 === 0 && remaining >= automatic * 100 ? 100 : 1;
  const share = automatic ? Math.floor(remaining / (automatic * unit)) * unit : 0;
  let autoIndex = 0;
  let previous = start, anchor = start, offset = 0;
  return rows.map((row, i) => {
    const period = row.fixedDate ? periodBetween(previous, row.fixedDate, (row.period ?? shared).unit) : row.period ?? shared;
    const every = Number(period.every);
    let dueDate = "";
    if (row.fixedDate) {
      dueDate = row.fixedDate;
    } else if (period.every && Number.isInteger(every) && every >= 0) {
      if (row.period && i > 0) dueDate = advance(previous, every, period.unit);
      else {
        offset += every;
        dueDate = advance(anchor, offset, period.unit);
      }
    }
    const amount = isManual(row) ? Number(row.amount) : (++autoIndex === automatic ? remaining - share * (automatic - 1) : share) / 100;
    if (row.fixedDate || (row.period && i > 0)) { anchor = dueDate; offset = 0; }
    previous = dueDate;
    return { amount, dueDate, period, automatic: !isManual(row) };
  });
}

export function reopenUnifiedInstallments(
  rows: { amount: number; dueDate: string }[], balance: number, start: string,
  saved?: { amountAuto?: boolean; dateAuto?: boolean; amount: string; date: string; every: string; unit: string }[], preferred = "months", legacyShared = false,
): InstallmentDraftRow[] {
  const fair = buildUnifiedInstallments([], rows.length, start, balance);
  const allFair = rows.every((row, i) => fair[i]?.amount === row.amount);
  const matching = saved?.length === rows.length && rows.every((row, i) => Number(saved[i].amount) === row.amount && saved[i].date === row.dueDate);
  const draft = rows.map((row, i): InstallmentDraftRow => {
    const entry = matching ? saved?.[i] : undefined;
    const units = entry?.unit ?? preferred;
    const period = periodBetween(i ? rows[i - 1].dueDate : start, row.dueDate, units);
    return {
      amount: (entry?.amountAuto ?? allFair) ? undefined : String(row.amount),
      period,
      fixedDate: i ? row.dueDate : undefined,
    };
  });
  // Restore rules only when they reproduce the exact existing calendar.
  for (let i = 1; i < rows.length; i++) {
    if (!legacyShared && !(matching && saved?.[i]?.dateAuto)) continue;
    const old = draft[i];
    draft[i] = { amount: old.amount };
    if (buildUnifiedInstallments(draft, rows.length, start, balance)[i]?.dueDate !== rows[i].dueDate) draft[i] = old;
  }
  return draft;
}
