import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";

type Task = { id: string; title: string; due: string; created: string; done: boolean };
const day = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const className = "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

export default function StoreTasksView({ uid }: { key?: string; uid?: string }) {
  const key = uid ? `master-store-tasks:user:${uid}` : "master-store-tasks:guest";
  const [tasks, setTasks] = useState<Task[]>(() => {
    try { const cached = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(cached) ? cached : []; }
    catch { return []; }
  });
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [tab, setTab] = useState<"open" | "overdue" | "done">("open");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(collection(db, "users", uid, "storeTasks"), { includeMetadataChanges: true }, snap => {
      if (snap.metadata.hasPendingWrites) return;
      const rows = snap.docs.map(item => ({ ...item.data(), id: item.id } as Task));
      setTasks(rows);
      try { localStorage.setItem(key, JSON.stringify(rows)); } catch { /* Firestore is the primary store */ }
    }, () => setStatus("تعذّر تحميل المهام من السحابة."));
  }, [key, uid]);
  const saveGuest = (next: Task[]) => { localStorage.setItem(key, JSON.stringify(next)); setTasks(next); };
  const save = async (task: Task, isNew: boolean) => {
    setBusy(true); setStatus("");
    try {
      if (uid) {
        if (navigator.onLine === false) throw new Error("اتصل بالإنترنت لحفظ مهام هذا الحساب.");
        if (isNew) await setDoc(doc(db, "users", uid, "storeTasks", task.id), task);
        else await updateDoc(doc(db, "users", uid, "storeTasks", task.id), { done: task.done });
      } else saveGuest([task, ...tasks.filter(t => t.id !== task.id)]);
      if (isNew) { setTitle(""); setDue(""); setTab("open"); }
      setStatus(isNew ? "تم حفظ المهمة." : task.done ? "تم تسجيل إكمال المهمة." : "رجعت المهمة إلى المفتوحة.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "تعذّر حفظ المهمة."); }
    finally { setBusy(false); }
  };
  const view = tasks.filter(t => tab === "done" ? t.done : !t.done && (tab !== "overdue" || (t.due && t.due < day())))
    .sort((a,b) => (a.due || "9999").localeCompare(b.due || "9999") || b.created.localeCompare(a.created));
  return <section dir="rtl" className="space-y-4">
    <header className="rounded-xl bg-white p-4"><h2 className="text-lg font-extrabold">المهام</h2><p className="mt-2 text-sm text-slate-600">سجّل مهمة للمحل وموعدها، وتابع المتأخر أو المكتمل. الموعد للمتابعة هنا، وما يرسل إشعار تلقائي.</p></header>
    <form className="grid gap-3 rounded-xl bg-white p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end" onSubmit={e => {
      e.preventDefault();
      if (busy || !title.trim()) return;
      void save({ id: `task-${crypto.randomUUID()}`, title: title.trim(), due, created: new Date().toISOString(), done: false }, true);
    }}>
      <label className="grid gap-1 text-sm font-bold">اسم المهمة<input required maxLength={140} className={className} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <label className="grid gap-1 text-sm font-bold">موعد المهمة (اختياري)<input type="date" className={className} value={due} onChange={e => setDue(e.target.value)} /></label>
      <button type="submit" disabled={busy || !title.trim()} className="min-h-11 rounded-lg bg-blue-700 px-4 font-bold text-white disabled:opacity-50">حفظ المهمة</button>
    </form>
    <div className="flex flex-wrap gap-2">{([["open","مفتوحة"],["overdue","متأخرة"],["done","مكتملة"]] as const).map(([id,label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`min-h-10 rounded-lg border px-3 text-sm font-bold ${tab === id ? "bg-blue-700 text-white" : "bg-white"}`}>{label}</button>)}</div>
    {status && <p role="status" className="rounded-lg bg-blue-50 p-3 text-sm">{status}</p>}
    {!view.length && <p className="rounded-lg bg-white p-4 text-slate-600">لا توجد مهام في هذا العرض.</p>}
    <ul className="space-y-2">{view.map(task => <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3">
      <div><b>{task.title}</b><p className="text-sm text-slate-600">{task.due || "بلا موعد"}{!task.done && task.due && task.due < day() ? " · متأخرة" : ""}</p></div>
      <button type="button" disabled={busy} className="min-h-10 rounded-lg border px-3 text-sm font-bold" onClick={() => void save({ ...task, done: !task.done }, false)}>{task.done ? "إعادة فتح" : "إكمال"}</button>
    </li>)}</ul>
  </section>;
}
