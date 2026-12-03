import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../contexts/AuthContext";
import { ChartAccount, DEFAULT_ACCOUNTS, JournalEntry, JournalLine } from "../lib/generalLedger";

const GUEST_KEY = "master-general-ledger-guest-v1";
type LocalLedger = { accounts: ChartAccount[]; entries: JournalEntry[] };
const emptyLedger: LocalLedger = { accounts: [], entries: [] };

function readGuestLedger(): LocalLedger {
  try {
    const parsed = JSON.parse(localStorage.getItem(GUEST_KEY) || "null");
    if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.entries)) return parsed as LocalLedger;
  } catch { /* use defaults below */ }
  return emptyLedger;
}

function makeDefaultAccounts(): ChartAccount[] {
  const createdAt = new Date().toISOString();
  return DEFAULT_ACCOUNTS.map((account) => ({ ...account, createdAt }));
}

export function useGeneralLedger() {
  const { currentUser } = useAuth();
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seededFor = useRef("");
  const userId = currentUser?.uid;

  useEffect(() => {
    if (!userId) {
      const saved = readGuestLedger();
      setAccounts(saved.accounts.length ? saved.accounts : makeDefaultAccounts());
      setEntries(saved.entries);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    const accountRef = collection(db, "users", userId, "chartOfAccounts");
    const entryRef = collection(db, "users", userId, "journalEntries");
    const stopAccounts = onSnapshot(accountRef, (snapshot) => {
      if (snapshot.empty && seededFor.current !== userId) {
        seededFor.current = userId;
        const batch = writeBatch(db);
        makeDefaultAccounts().forEach((account) => batch.set(doc(accountRef, account.id), account));
        void batch.commit().catch((cause) => setError(cause instanceof Error ? cause.message : "تعذر إنشاء دليل الحسابات."));
        return;
      }
      setAccounts(snapshot.docs.map((item) => item.data() as ChartAccount).sort((a, b) => a.code.localeCompare(b.code)));
      setLoading(false);
    }, (cause) => { setError(cause.message || "تعذر تحميل دليل الحسابات."); setLoading(false); });
    const stopEntries = onSnapshot(entryRef, (snapshot) => {
      setEntries(snapshot.docs.map((item) => item.data() as JournalEntry).sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number));
      setLoading(false);
    }, (cause) => { setError(cause.message || "تعذر تحميل القيود اليومية."); setLoading(false); });
    return () => { stopAccounts(); stopEntries(); };
  }, [userId]);

  useEffect(() => {
    if (!userId && !loading && accounts.length) localStorage.setItem(GUEST_KEY, JSON.stringify({ accounts, entries }));
  }, [accounts, entries, loading, userId]);

  const saveAccount = useCallback(async (account: ChartAccount) => {
    if (userId) await setDoc(doc(db, "users", userId, "chartOfAccounts", account.id), account);
    else setAccounts((current) => [...current.filter((item) => item.id !== account.id), account].sort((a, b) => a.code.localeCompare(b.code)));
  }, [userId]);

  const postEntry = useCallback(async (input: Omit<JournalEntry, "id" | "number" | "createdAt">) => {
    const id = crypto.randomUUID();
    const number = Math.max(0, ...entries.map((entry) => entry.number)) + 1;
    const entry: JournalEntry = { ...input, id, number, createdAt: new Date().toISOString() };
    if (userId) await setDoc(doc(db, "users", userId, "journalEntries", id), entry);
    else setEntries((current) => [entry, ...current]);
    return entry;
  }, [entries, userId]);

  const reverseEntry = useCallback(async (source: JournalEntry) => {
    if (entries.some((entry) => entry.reversedEntryId === source.id)) throw new Error("هذا القيد تم عكسه مسبقاً.");
    const lines: JournalLine[] = source.lines.map((line) => ({ ...line, debit: line.credit, credit: line.debit }));
    const reversed = await postEntry({
      date: new Date().toISOString().slice(0, 10),
      reference: `عكس القيد ${source.number}`,
      description: `قيد عكسي للقيد رقم ${source.number}: ${source.description}`,
      lines,
      reversedEntryId: source.id,
    });
    return reversed;
  }, [entries, postEntry]);

  const orderedEntries = useMemo(() => [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.number - a.number), [entries]);
  return { accounts, entries: orderedEntries, loading, error, saveAccount, postEntry, reverseEntry };
}
