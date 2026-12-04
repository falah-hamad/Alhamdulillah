import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Building2,
  ChevronDown,
  Cloud,
  Download,
  DollarSign,
  Home,
  LogOut,
  Package,
  Settings,
  Scale,
  Sparkles,
  Star,
  StickyNote,
  Truck,
  Users,
  Bell,
  FileText,
  ShoppingCart,
  ClipboardList,
  RotateCcw,
  CalendarClock,
  X,
  type LucideIcon,
} from "lucide-react";
import { AppModule, SystemSettings } from "../types";
import { LEGACY_ENABLED_MODULES } from "../lib/businessSetup";
import { useAuth } from "../contexts/AuthContext";

interface SidebarEntry {
  id: string;
  label: string;
  icon: LucideIcon;
  action?: "notifications" | "backups";
  module?: AppModule;
}

interface SidebarGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  entries: SidebarEntry[];
}

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  settings: SystemSettings;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  overdueInvoicesCount?: number;
  onOpenAccountModal?: () => void;
  onOpenAuthModal?: () => void;
  onOpenNotifications?: () => void;
  onOpenBackupSettings?: () => void;
}

const FAVORITES_STORAGE_KEY = "master-sidebar-favorites-v1";
const EXPANDED_STORAGE_KEY = "master-sidebar-expanded-v1";

const sidebarGroups: SidebarGroup[] = [
  {
    id: "home",
    label: "الرئيسية",
    icon: Home,
    entries: [
      { id: "home", label: "لوحة التحكم وملخص اليوم", icon: Home },
      { id: "notifications", label: "التنبيهات", icon: Bell, action: "notifications" },
    ],
  },
  {
    id: "sales",
    label: "المبيعات",
    icon: DollarSign,
    entries: [
      { id: "pos", label: "نقطة البيع السريعة", icon: ShoppingCart, module: "sales" },
      { id: "invoices", label: "فواتير البيع", icon: BookOpen, module: "sales" },
      { id: "quotes", label: "عروض الأسعار", icon: FileText, module: "sales" },
      { id: "orders", label: "طلبات العملاء", icon: ClipboardList, module: "sales" },
      { id: "returns", label: "مرتجعات المبيعات", icon: RotateCcw, module: "sales" },
      { id: "installments", label: "البيع الآجل والأقساط", icon: CalendarClock, module: "sales" },
      { id: "payments", label: "سندات القبض والتحصيل", icon: DollarSign, module: "sales" },
    ],
  },
  // Product management already includes category management, stock movement,
  // low-stock thresholds, and the inventory trash actions.
  {
    id: "inventory",
    label: "المخزون والبضائع",
    icon: Package,
    entries: [{ id: "products", label: "قائمة البضائع والتصنيفات والمخزون", icon: Package, module: "inventory" }],
  },
  {
    id: "customers",
    label: "العملاء",
    icon: Users,
    entries: [
      { id: "customers", label: "بيانات العملاء", icon: Users, module: "customers" },
      { id: "ledger", label: "الحسابات وكشوف الحساب", icon: BookOpen, module: "receivables" },
      { id: "overdue", label: "المتأخرون", icon: AlertTriangle, module: "receivables" },
    ],
  },
  {
    id: "suppliers",
    label: "الموردون",
    icon: Truck,
    entries: [{ id: "suppliers", label: "قائمة الموردين وكشوف حسابهم", icon: Truck, module: "suppliers" }],
  },
  {
    id: "finance",
    label: "الحسابات والمالية",
    icon: Scale,
    entries: [{ id: "finance", label: "دليل الحسابات والتقارير", icon: Scale, module: "finance" }],
  },
  {
    id: "reports",
    label: "التقارير",
    icon: BarChart3,
    entries: [{ id: "stats", label: "الإحصائيات", icon: BarChart3, module: "reports" }],
  },
  {
    id: "activity",
    label: "سجل الحركات",
    icon: Activity,
    entries: [{ id: "activityLog", label: "سجل الحركات", icon: Activity, module: "activityLog" }],
  },
  {
    id: "assistant",
    label: "المساعد الذكي",
    icon: Sparkles,
    entries: [{ id: "ai", label: "المساعد الذكي", icon: Sparkles, module: "assistant" }],
  },
  {
    id: "downloads",
    label: "التنزيلات والنسخ الاحتياطية",
    icon: Download,
    entries: [
      { id: "downloads", label: "الملفات والتقارير المنزّلة", icon: Download, module: "downloads" },
      { id: "backups", label: "النسخ الاحتياطية والمزامنة", icon: Cloud, action: "backups", module: "downloads" },
    ],
  },
  {
    id: "notes",
    label: "سجل الملاحظات",
    icon: StickyNote,
    entries: [{ id: "notes", label: "سجل الملاحظات", icon: StickyNote, module: "notes" }],
  },
  {
    id: "settings",
    label: "الإعدادات",
    icon: Settings,
    entries: [{ id: "settings", label: "إعدادات النظام وبيانات المؤسسة", icon: Settings }],
  },
];

// Empty groups are intentionally omitted: they represent workflows that do not
// yet exist in this build and must not look like working destinations.
const visibleSidebarGroups = sidebarGroups.filter((group) => group.entries.length > 0);
const allEntries = visibleSidebarGroups.flatMap((group) => group.entries);

function readStoredList(key: string, fallback: string[] = []): string[] {
  try {
    const stored = window.localStorage.getItem(key);
    const parsed = stored ? JSON.parse(stored) : fallback;
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : fallback;
  } catch {
    return fallback;
  }
}

export default function Sidebar({
  currentTab,
  setCurrentTab,
  settings,
  sidebarOpen,
  setSidebarOpen,
  overdueInvoicesCount = 0,
  onOpenAccountModal,
  onOpenAuthModal,
  onOpenNotifications,
  onOpenBackupSettings,
}: SidebarProps) {
  const { currentUser, logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readStoredList(FAVORITES_STORAGE_KEY));
  const [expandedGroups, setExpandedGroups] = useState<string[]>(() => readStoredList(EXPANDED_STORAGE_KEY, ["home"]));
  const enabledModules = settings.businessSetup?.enabledModules || LEGACY_ENABLED_MODULES;
  const isModuleEnabled = (entry: SidebarEntry) => !entry.module || enabledModules.includes(entry.module);

  useEffect(() => {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
  }, [favoriteIds]);

  useEffect(() => {
    window.localStorage.setItem(EXPANDED_STORAGE_KEY, JSON.stringify(expandedGroups));
  }, [expandedGroups]);

  useEffect(() => {
    const activeGroup = visibleSidebarGroups.find((group) => group.entries.some((entry) => entry.id === currentTab));
    if (activeGroup) {
      setExpandedGroups((current) => current.includes(activeGroup.id) ? current : [...current, activeGroup.id]);
    }
  }, [currentTab]);

  const favoriteEntries = useMemo(
    () => allEntries.filter((entry) => favoriteIds.includes(entry.id) && isModuleEnabled(entry)),
    [favoriteIds, enabledModules],
  );

  const handleConfirmLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      setShowLogoutConfirm(false);
      onOpenAuthModal?.();
    } catch (e) {
      console.error("Logout error:", e);
    } finally {
      setIsLoggingOut(false);
    }
  };

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((current) => current.includes(groupId)
      ? current.filter((id) => id !== groupId)
      : [...current, groupId]);
  };

  const toggleFavorite = (entryId: string) => {
    setFavoriteIds((current) => current.includes(entryId)
      ? current.filter((id) => id !== entryId)
      : [...current, entryId]);
  };

  const openEntry = (entry: SidebarEntry) => {
    if (entry.action === "notifications") onOpenNotifications?.();
    else if (entry.action === "backups") {
      if (currentUser) onOpenBackupSettings?.();
      else setCurrentTab("settings");
    }
    else setCurrentTab(entry.id);
    setSidebarOpen(false);
  };

  const renderEntry = (entry: SidebarEntry, nested = false) => {
    const Icon = entry.icon;
    const isActive = currentTab === entry.id && entry.action !== "notifications";
    const isFavorite = favoriteIds.includes(entry.id);

    return (
      <div key={entry.id} className="group/entry flex items-stretch px-2">
        <button
          type="button"
          id={`sidebar-tab-${entry.id}`}
          onClick={() => openEntry(entry)}
          aria-current={isActive ? "page" : undefined}
          className={`flex min-h-[42px] min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 text-right leading-5 font-semibold transition-colors ${
            isActive ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          } ${nested ? "mr-2" : ""}`}
          style={{ fontSize: `${Math.max(13, (settings.mainSectionsFontSize ?? 17) - (nested ? 1 : 0))}px` }}
        >
          <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-blue-600" : "text-slate-500"}`} strokeWidth={2.1} />
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          {entry.id === "overdue" && overdueInvoicesCount > 0 && (
            <span className="rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{overdueInvoicesCount}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => toggleFavorite(entry.id)}
          aria-label={isFavorite ? `إزالة ${entry.label} من المفضلة` : `إضافة ${entry.label} إلى المفضلة`}
          aria-pressed={isFavorite}
          title={isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}
          className={`mr-1 flex w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${isFavorite ? "text-amber-500" : "text-slate-300 hover:text-amber-500"}`}
        >
          <Star className="h-4 w-4" fill={isFavorite ? "currentColor" : "none"} />
        </button>
      </div>
    );
  };

  const userName = currentUser?.displayName || currentUser?.phoneNumber || currentUser?.email?.split("@")[0] || "المحاسب المعتمد";
  const userInitial = userName.charAt(0).toUpperCase();

  return (
    <>
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-sm transition-opacity duration-300 lg:hidden no-print" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={`app-sidebar fixed inset-y-0 right-0 z-40 flex w-[min(86vw,22rem)] flex-col border-l border-slate-200 bg-white text-slate-700 shadow-sm transition-transform duration-300 lg:static lg:w-[clamp(18rem,24vw,21rem)] lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"} no-print`}
      >
        <div className="flex min-h-16 items-center justify-between border-b border-slate-100 bg-white px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="shrink-0 rounded-xl bg-blue-600 p-2.5 text-white shadow-sm"><Building2 className="h-[18px] w-[18px]" strokeWidth={2.25} /></div>
            <div className="flex min-w-0 flex-col">
              <span className="line-clamp-1 text-[clamp(0.9rem,1.05vw,1rem)] font-bold tracking-tight text-slate-900">{settings.companyName || "نظام ماستر المحاسبي"}</span>
              <span className="flex items-center gap-1 text-[clamp(0.7rem,0.78vw,0.78rem)] font-bold text-blue-600"><Cloud className="inline h-3.5 w-3.5 shrink-0 text-emerald-500" /><span>سحابي ومزامن (Firestore)</span></span>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} aria-label="إغلاق القائمة" className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 lg:hidden"><X className="h-5 w-5" /></button>
        </div>

        <nav aria-label="القائمة الجانبية الرئيسية" className="flex-1 min-h-0 space-y-1 overflow-y-auto overscroll-contain py-3 sm:py-4">
          {favoriteEntries.length > 0 && (
            <section aria-label="المفضلة" className="mb-2">
              <div className="flex items-center gap-2 px-4 py-2 text-sm font-extrabold text-amber-700"><Star className="h-4 w-4" fill="currentColor" />المفضلة</div>
              {favoriteEntries.map((entry) => renderEntry(entry))}
            </section>
          )}

          {visibleSidebarGroups.map((group) => {
            const GroupIcon = group.icon;
            const visibleEntries = group.entries.filter((entry) => isModuleEnabled(entry) && !favoriteIds.includes(entry.id));
            if (visibleEntries.length === 0) return null;
            const expanded = expandedGroups.includes(group.id);
            const hasActiveEntry = group.entries.some((entry) => entry.id === currentTab);
            return (
              <section key={group.id} className="px-2">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={expanded}
                  aria-controls={`sidebar-group-${group.id}`}
                  className={`flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-right text-sm font-extrabold transition-colors ${hasActiveEntry ? "text-blue-700" : "text-slate-700 hover:bg-slate-50"}`}
                >
                  <GroupIcon className={`h-[18px] w-[18px] shrink-0 ${hasActiveEntry ? "text-blue-600" : "text-slate-500"}`} strokeWidth={2.1} />
                  <span className="min-w-0 flex-1 truncate">{group.label}</span>
                  {group.id === "customers" && overdueInvoicesCount > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">{overdueInvoicesCount}</span>}
                  <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded && (
                  <div id={`sidebar-group-${group.id}`} className="mt-1 space-y-1 border-r border-slate-100 pr-1">
                    {visibleEntries.map((entry) => renderEntry(entry, true))}
                  </div>
                )}
              </section>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-slate-100 bg-slate-50 p-3 text-right sm:p-4">
          {currentUser ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => onOpenAccountModal?.()} id="sidebar-btn-profile" title="إدارة الحساب والملف الشخصي والأمان" className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg p-1 -m-1 text-right transition-colors hover:bg-slate-200/60">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-sm font-bold text-white shadow-sm group-hover:ring-2 group-hover:ring-blue-400">
                    {currentUser.photoURL ? <img src={currentUser.photoURL} alt="الصورة الشخصية" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : userInitial}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[clamp(0.82rem,0.9vw,0.9rem)] font-bold leading-tight text-slate-800 group-hover:text-blue-700">{userName}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[clamp(0.7rem,0.76vw,0.76rem)] font-bold text-emerald-700"><span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-500" /><span>متصل ومزامن</span></div>
                  </div>
                </button>
                <button type="button" onClick={() => setShowLogoutConfirm(true)} id="sidebar-btn-logout" title="تسجيل الخروج من الحساب" aria-label="تسجيل الخروج" className="shrink-0 cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"><LogOut className="h-[18px] w-[18px]" strokeWidth={2.2} /></button>
              </div>
              {(currentUser.email || currentUser.phoneNumber) && <div className="truncate px-1 font-mono text-[clamp(0.72rem,0.78vw,0.8rem)] text-slate-500" dir="ltr">{currentUser.phoneNumber || currentUser.email}</div>}
            </>
          ) : (
            <div className="space-y-1.5">
              <button type="button" onClick={() => onOpenAuthModal?.()} id="sidebar-btn-login" className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-2.5 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-blue-700"><Cloud className="h-3.5 w-3.5" /><span>تسجيل الدخول / ربط السحابة</span></button>
              <p className="text-center text-[10px] font-medium text-slate-400">الوضع المحلي مفعل (الحفظ بذاكرة المتصفح)</p>
            </div>
          )}
        </div>
      </aside>

      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 font-sans backdrop-blur-xs" dir="rtl">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-600"><LogOut className="h-6 w-6" /></div>
            <div className="space-y-1.5 text-center">
              <h3 className="text-base font-bold text-slate-900">تسجيل الخروج</h3>
              <p className="text-xs font-medium text-slate-600">هل أنت متأكد من رغبتك في تسجيل الخروج؟</p>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] font-bold leading-relaxed text-emerald-800">✓ جميع بياناتك وفواتيرك المحاسبية محفوظة ومؤمنة في السحابة، ويمكنك العودة إليها عند تسجيل الدخول مجدداً.</div>
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button type="button" onClick={handleConfirmLogout} disabled={isLoggingOut} id="sidebar-btn-confirm-logout" className="flex-1 cursor-pointer rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-rose-700 disabled:opacity-60">{isLoggingOut ? "جاري تسجيل الخروج..." : "نعم، تسجيل الخروج"}</button>
              <button type="button" onClick={() => setShowLogoutConfirm(false)} disabled={isLoggingOut} className="flex-1 cursor-pointer rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-60">إلغاء</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
