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

export type AgreementSchedule = { firstDate: string; period: { every: string; unit: string } };

export function installmentsByAmount(balance: number, amount: number): InstallmentDraftRow[] {
  const per = Math.round(amount * 100);
  if (!Number.isSafeInteger(balance) || balance <= 0 || !Number.isSafeInteger(per) || per <= 0) return [];
  const count = Math.ceil(balance / per);
  if (count > 60 || count < 1) return [];
  return Array.from({ length: count }, (_, i) => ({ amount: String(Math.min(per, balance - i * per) / 100) }));
}

export function buildUnifiedInstallments(draft: InstallmentDraftRow[], count: number, start: string, balance: number, schedule?: AgreementSchedule) {
  if (!Number.isInteger(count) || count < 1 || count > 60) return [];
  const rows = Array.from({ length: count }, (_, i) => draft[i] ?? {});
  const shared = schedule?.period ?? rows[0].period ?? (rows[0].fixedDate ? periodBetween(start, rows[0].fixedDate, "months") : { every: "1", unit: "months" });
  const isManual = (row: InstallmentDraftRow) => row.amount !== undefined && row.amount !== "";
  const manual = rows.reduce((sum, row) => sum + (isManual(row) ? Math.round(Number(row.amount) * 100) : 0), 0);
  const automatic = rows.filter(row => !isManual(row)).length;
  const remaining = balance - manual;
  const unit = remaining % 100 === 0 && remaining >= automatic * 100 ? 100 : 1;
  const share = automatic ? Math.floor(remaining / (automatic * unit)) * unit : 0;
  let autoIndex = 0;
  let previous = start, anchor = start, offset = 0;
  return rows.map((row, i) => {
    const fixed = row.fixedDate ?? (i === 0 && schedule && !row.period ? schedule.firstDate : undefined);
    const period = fixed !== undefined ? periodBetween(previous, fixed, (row.period ?? shared).unit) : row.period ?? shared;
    const every = Number(period.every);
    let dueDate = "";
    if (fixed !== undefined) {
      dueDate = fixed;
    } else if (period.every && Number.isInteger(every) && every >= 0) {
      if (row.period && i > 0) dueDate = advance(previous, every, period.unit);
      else {
        offset += every;
        dueDate = advance(anchor, offset, period.unit);
      }
    }
    const amount = isManual(row) ? Number(row.amount) : (++autoIndex === automatic ? remaining - share * (automatic - 1) : share) / 100;
    if (fixed !== undefined || (row.period && (i > 0 || schedule))) { anchor = dueDate; offset = 0; }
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

export function installmentCadence(dates: string[], start?: string) {
  if (!dates.length || dates.some((date, index) => !date || (index > 0 && date < dates[index - 1]))) return { kind: "unknown" } as const;
  if (dates.length === 1) return { kind: "single" } as const;
  if (dates.every(date => date === dates[0])) return { kind: "same-day" } as const;
  const lastOfMonth = (date: string) => advance(date, 1, "days").slice(0, 7) !== date.slice(0, 7);
  for (const unit of ["years", "months", "weeks", "days"] as const) {
    for (const [anchor, offset] of [[start, 1], [dates[0], 0]] as const) {
      if (!anchor) continue;
      const target = dates[offset ? 0 : 1];
      const elapsed = periodBetween(anchor, target, unit);
      const months = (Number(target.slice(0, 4)) - Number(anchor.slice(0, 4))) * 12
        + Number(target.slice(5, 7)) - Number(anchor.slice(5, 7));
      const every = unit === "years" ? months / 12
        : unit === "months" ? months
        : elapsed.unit === unit ? Number(elapsed.every) : 0;
      if (!Number.isInteger(every) || every <= 0) continue;
      const monthEnd = (unit === "months" || unit === "years") && dates.every(lastOfMonth) && lastOfMonth(anchor);
      const matches = dates.every((date, index) => {
        const expected = advance(anchor, every * (index + offset), unit);
        return date === expected || (monthEnd && expected.slice(0, 7) === date.slice(0, 7));
      });
      if (matches) return { kind: "regular", every, unit } as const;
    }
  }
  return { kind: "mixed" } as const;
}
