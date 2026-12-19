import {templatePages} from "../lib/documentTemplates";
import {Printer, Mail, MessageSquare, Files, ScrollText} from "lucide-react";
import {clientPages,clientAllowed} from "../lib/clientAccounts";
import {UserPlus,Phone,Gift} from "lucide-react";
import { posPages } from "../lib/pos";
import { salesBranches } from "../lib/salesBranches";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ReceiptText, FilePlus2, FileMinus2, CalendarSync, Wallet,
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
  Search,
  History,
  LayoutGrid,
  ChevronLeft,
  Trash2,
  Shield,
  Laptop,
  Layers,
  Sparkles,
  Star,
  StickyNote,
  Truck,
  Tags,
  MapPin,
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
import { canCreateCreditSale, operationalRoutes, OPERATION_TITLES, type OperationalRoute } from "../lib/operationalModules";
import { normalizeNavigationSearch, recordNavigationVisit, searchNavigation } from "../lib/navigationSearch";
import { PROCUREMENT_ROUTE, PROCUREMENT_TITLE } from "../lib/purchaseRequests";
import { PURCHASE_PAGES } from "./PurchaseWorkflowView";
import { FINANCE_PAGES, WORKSPACE_PAGES } from "../lib/workspaceNavigation";
import { AGING_PAGES, agingPageEnabled, type AgingPage } from "../lib/agingReports";
import { REPORT_ROUTES, reportEnabled, type OperationReport } from "../lib/sidebarOperations";
import { LEGACY_ENABLED_MODULES } from "../lib/businessSetup";
import { useAuth } from "../contexts/AuthContext";

interface SidebarEntry {
  id: string;
  label: string;
  icon: LucideIcon;
  action?: "notifications" | "backups" | "sessions" | "privacy" | "account-notifications" | "profile" | "security";
  requiresAccount?: boolean;
  requiresInventory?: boolean;
  module?: AppModule;
  feature?: OperationalRoute;
}

interface SidebarGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  entries: SidebarEntry[];
}

interface SidebarProps {
  key?: string;
  isOnline?: boolean;
  isCloudSyncing?: boolean;
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  settings: SystemSettings;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  overdueInvoicesCount?: number;
  hasExistingCredit?: boolean;
  onOpenAccountModal?: () => void;
  onOpenAuthModal?: () => void;
  onOpenNotifications?: () => void;
  onOpenBackupSettings?: () => void;
  onOpenAccountSection?: (section: "sessions" | "privacy" | "notifications" | "profile" | "security") => void;
}

const FAVORITES_STORAGE_KEY = "master-sidebar-favorites-v1";
const EXPANDED_STORAGE_KEY = "master-sidebar-expanded-v1";

const sidebarGroups: SidebarGroup[] = [
  {
    id: "home",
    label: "الرئيسية",
    icon: Home,
    entries: [
      { id: "home", label: "لوحة التحكم", icon: Home },
      { id: "today", label: WORKSPACE_PAGES.today, icon: CalendarClock },
      { id: "notifications", label: "التنبيهات", icon: Bell, action: "notifications" },
      { id: "tasks", label: "المهام", icon: ClipboardList },
    ],
  },
  {
    id: "sales",
    label: "المبيعات",
    icon: ReceiptText,
    entries: [
      ...Object.entries(salesBranches).map(([id, label], i): SidebarEntry => ({
        id, label, module: "sales",
        icon: [BookOpen, FilePlus2, FileMinus2, RotateCcw, CalendarSync, Wallet, Settings][i],
      })),
      { id: "quotes", label: "عروض الأسعار", icon: FileText, module: "sales" },
      { id: "installments", label: "البيع الآجل والأقساط", icon: CalendarClock, module: "sales" },
    ],
  },
  {
    id: "point-of-sale", label: "نقاط البيع", icon: Laptop,
    entries: Object.entries(posPages).map(([id, label], i): SidebarEntry => ({
      id, label, module: "sales",
      icon: [LayoutGrid, ShoppingCart, ClipboardList, ReceiptText, RotateCcw, Wallet,
        History, CalendarClock, Laptop, Users, BarChart3, Settings][i],
    })),
  },
  {
    id: "purchases", label: "المشتريات", icon: ClipboardList,
    entries: [
      { id: PROCUREMENT_ROUTE, label: PROCUREMENT_TITLE, icon: FileText, module: "suppliers", requiresInventory: true },
      ...Object.entries(PURCHASE_PAGES).map(([id, [, label]]): SidebarEntry => ({ id, label, icon: id === "purchase-payments" ? DollarSign : FileText, module: "suppliers", requiresInventory: true })),
      { id: "suppliers", label: "إدارة الموردين وكشوف حسابهم", icon: Truck, module: "suppliers" },
      { id: "supplier-purchases", label: "سجل مشتريات الموردين السابق", icon: FileText, module: "suppliers" },
      { id: "supplier-payouts", label: "سجل مدفوعات الموردين السابق", icon: DollarSign, module: "suppliers" },
    ],
  },
  { id: "orders", label: "الطلبيات", icon: ClipboardList, entries: [{ id: "orders", label: "إدارة طلبات العملاء", icon: ClipboardList, module: "sales" }] },
  {
    id: "inventory",
    label: "المخزون والبضائع",
    icon: Package,
    entries: [
      { id: "products", label: "إدارة المنتجات", icon: Package, module: "inventory" },
      { id: "product-categories", label: "تصنيفات البضائع", icon: Layers, module: "inventory" },
      { id: "stock-movements", label: WORKSPACE_PAGES["stock-movements"], icon: Activity, module: "inventory" },
      { id: "stock-count", label: "إدارة الجرد والتسويات", icon: ClipboardList, module: "inventory" },
      { id: "wholesale-prices", label: "قوائم الأسعار: الجملة", icon: Tags, module: "sales", feature: "wholesale-prices" },
      { id: "stock-locations", label: OPERATION_TITLES["stock-locations"], icon: MapPin, module: "inventory", feature: "stock-locations" },
      { id: "stock-replenishment", label: OPERATION_TITLES["stock-replenishment"], icon: AlertTriangle, module: "inventory", feature: "stock-replenishment" },
    ],
  },
  {
    id: "customers",
    label: "العملاء",
    icon: Users,
    entries: Object.entries(clientPages).map(([id,label],i):SidebarEntry=>({
      id,label,icon:[LayoutGrid,Users,UserPlus,Tags,BookOpen,Wallet,CalendarClock,AlertTriangle,CalendarSync,Phone,History,Gift,BarChart3,Settings][i],
      module:["ledger","client-collections","client-plans","overdue"].includes(id)?"receivables":"customers"
    })),
  },
  {
    id: "finance", label: "المالية", icon: DollarSign,
    entries: [
      { id: "expenses", label: "المصروفات", icon: FileText, module: "finance" },
      { id: "finance-summary", label: FINANCE_PAGES["finance-summary"][1], icon: Scale, module: "finance" },
      { id: "payments", label: "سندات القبض والتحصيل", icon: DollarSign, module: "sales" },
    ],
  },
  {
    id: "general-accounts", label: "الحسابات العامة", icon: Scale,
    entries: [
      { id: "finance-journals", label: FINANCE_PAGES["finance-journals"][1], icon: FileText, module: "finance" },
      { id: "finance-new-journal", label: "أضف قيد", icon: FileText, module: "finance" },
      ...(["finance", "finance-ledger"] as const).map((id): SidebarEntry => ({ id, label: FINANCE_PAGES[id][1], icon: BookOpen, module: "finance" })),
    ],
  },
  {
    id: "organization", label: "المؤسسة والفروع", icon: Building2,
    entries: [{ id: "business-setup", label: "بيانات المؤسسة والنشاط والبلد", icon: Building2 }],
  },
  {
    id: "staff", label: "الموظفون والصلاحيات", icon: Users,
    entries: [{ id: "account-sessions", label: "الأجهزة والجلسات", icon: Laptop, action: "sessions", requiresAccount: true }],
  },
  {
    id: "reports",
    label: "التقارير",
    icon: BarChart3,
    entries: [
      ...Object.entries(REPORT_ROUTES).map(([id, { title }]) => ({ id, label: title, icon: BarChart3 })),
      ...(["finance-trial","finance-income","finance-balance"] as const).map((id): SidebarEntry => ({ id, label: FINANCE_PAGES[id][1], icon: Scale, module: "finance" })),
      { id: "stats", label: "تقارير العملاء والديون", icon: BarChart3, module: "reports" },
      ...Object.entries(AGING_PAGES).map(([id, { title }]) => ({ id, label: title, icon: CalendarClock })),
    ],
  },
  { id: "templates", label: "القوالب", icon: FileText, entries: [
    {id:"template-print",label:templatePages["template-print"],icon:Printer},
    {id:"template-ready",label:templatePages["template-ready"],icon:FilePlus2,module:"sales"},
    {id:"template-email",label:templatePages["template-email"],icon:Mail,module:"sales"},
    {id:"template-sms",label:templatePages["template-sms"],icon:MessageSquare,module:"sales"},
    {id:"template-terms",label:templatePages["template-terms"],icon:ScrollText,module:"sales"},
    {id:"template-files",label:templatePages["template-files"],icon:Files},
    { id: "product-labels", label: "قوالب طباعة ملصقات الأسعار", icon: Tags, module: "inventory" }
  ] },
  {
    id: "activity",
    label: "سجل الحركات",
    icon: Activity,
    entries: [{ id: "activityLog", label: "الحركات والتعديلات والفلاتر", icon: Activity, module: "activityLog" }],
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
      { id: "backups", label: "النسخ الاحتياطية والاستعادة", icon: Cloud, action: "backups", module: "downloads" },
    ],
  },
  {
    id: "notes",
    label: "سجل الملاحظات",
    icon: StickyNote,
    entries: [{ id: "notes", label: "سجل الملاحظات", icon: StickyNote, module: "notes" }],
  },
  {
    id: "trash", label: "سلة المحذوفات", icon: Trash2,
    entries: [{ id: "product-trash", label: "محذوفات البضائع", icon: Trash2, module: "inventory" }],
  },
  {
    id: "settings",
    label: "الإعدادات",
    icon: Settings,
    entries: [
      { id: "account-profile", label: "معلومات الحساب", icon: Users, action: "profile", requiresAccount: true },
      { id: "account-settings", label: "إعدادات الحساب والأمان", icon: Settings, action: "security", requiresAccount: true },
      { id: "settings", label: "الإعدادات العامة", icon: Settings },
      { id: "account-notifications", label: "الإشعارات", icon: Bell, action: "account-notifications", requiresAccount: true },
      { id: "account-privacy", label: "الأمان والخصوصية", icon: Shield, action: "privacy", requiresAccount: true },
    ],
  },
];

// Empty groups are intentionally omitted: they represent workflows that do not
// yet exist in this build and must not look like working destinations.
const visibleSidebarGroups = sidebarGroups.filter((group) => group.entries.length > 0);
const allEntries = visibleSidebarGroups.flatMap((group) => group.entries.map(entry => ({ ...entry, groupId: group.id, groupLabel: group.label })));
type NavView = "sections" | "favorites" | "recent";
const targetId = (id: string) => id === "backup-settings" ? "backups" : id;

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
  hasExistingCredit = false,
  isOnline = true,
  isCloudSyncing = false,
  onOpenAccountModal,
  onOpenAuthModal,
  onOpenNotifications,
  onOpenBackupSettings,
  onOpenAccountSection,
}: SidebarProps) {
  const { currentUser, logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const scope = currentUser?.uid ? `user:${currentUser.uid}` : "guest";
  const [search, setSearch] = useState("");
  const [view, setView] = useState<NavView>("sections");
  const [groupFilter, setGroupFilter] = useState("");
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => readStoredList(`${FAVORITES_STORAGE_KEY}:${scope}`,
    currentUser ? [] : readStoredList(FAVORITES_STORAGE_KEY)));
  const [recentIds, setRecentIds] = useState<string[]>(() => readStoredList(`master-sidebar-recent:${scope}`));
  const sidebarRef = useRef<HTMLElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const keyboardSearch = useRef(false);
  const enabledModules = settings.businessSetup?.enabledModules || LEGACY_ENABLED_MODULES;
  const routes = operationalRoutes(settings);
  const showCredit = canCreateCreditSale(settings) || hasExistingCredit;
  const isModuleEnabled = (entry: SidebarEntry) =>
    (!Object.hasOwn(clientPages,entry.id)||clientAllowed(entry.id,settings)) && (!entry.module || enabledModules.includes(entry.module))
    && (!Object.hasOwn(REPORT_ROUTES, entry.id) || reportEnabled(entry.id as OperationReport, enabledModules))
    && (!Object.hasOwn(AGING_PAGES, entry.id) || agingPageEnabled(entry.id as AgingPage, enabledModules))
    && (!entry.feature || routes.includes(entry.feature))
    && (!entry.requiresInventory || enabledModules.includes("inventory"))
    && (!entry.requiresAccount || Boolean(currentUser))
    && (entry.id !== "installments" || showCredit);

  const availableEntries = allEntries.filter(isModuleEnabled);
  const activeEntry = availableEntries.find(entry => entry.id === targetId(currentTab));
  const activeGroupId = activeEntry?.groupId;
  const activeId = activeEntry?.id;
  const activeGroups = visibleSidebarGroups.filter(group => availableEntries.some(entry => entry.groupId === group.id));
  const [expandedGroup, setExpandedGroup] = useState<string | null>(() => {
    // Older installations stored several expanded sections. Restore at most one.
    const previous = readStoredList(`${EXPANDED_STORAGE_KEY}:${scope}`,
      currentUser ? [] : readStoredList(EXPANDED_STORAGE_KEY));
    return activeGroupId ?? previous.reverse().find(id => activeGroups.some(group => group.id === id)) ?? null;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(`${FAVORITES_STORAGE_KEY}:${scope}`, JSON.stringify(favoriteIds));
      window.localStorage.setItem(`${EXPANDED_STORAGE_KEY}:${scope}`, JSON.stringify(expandedGroup ? [expandedGroup] : []));
      window.localStorage.setItem(`master-sidebar-recent:${scope}`, JSON.stringify(recentIds));
    } catch { /* navigation remains usable without local storage */ }
  }, [scope, favoriteIds, expandedGroup, recentIds]);

  useLayoutEffect(() => {
    if (!activeGroupId) return;
    setExpandedGroup(activeGroupId);
    setGroupFilter(current => current === activeGroupId ? current : "");
  }, [activeGroupId, activeId]);
  useEffect(() => {
    if (activeId && activeId !== "home") setRecentIds(current => recordNavigationVisit(current, activeId));
  }, [activeId]);
  useEffect(() => {
    if (!sidebarOpen) return;
    if (keyboardSearch.current) {
      searchRef.current?.focus();
      keyboardSearch.current = false;
    } else if (typeof window.matchMedia === "function" && !window.matchMedia("(min-width: 1024px)").matches) {
      closeRef.current?.focus();
    }
  }, [sidebarOpen]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const authoring = target?.closest?.("input, textarea, select, [contenteditable=true]");
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing && !authoring && !document.querySelector('[aria-modal="true"]')) {
        event.preventDefault();
        if (sidebarOpen || (typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1024px)").matches)) searchRef.current?.focus();
        else {
          keyboardSearch.current = true;
          setSidebarOpen(true);
        }
      } else if (event.key === "Tab" && sidebarOpen && typeof window.matchMedia === "function" && !window.matchMedia("(min-width: 1024px)").matches) {
        const sidebar: HTMLElement | null = sidebarRef.current;
        const nodes = sidebar?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href]");
        const items = Array.from<HTMLElement>(nodes ?? []).filter(item => item.getClientRects().length > 0);
        const first = items[0], last = items[items.length - 1];
        if (first && last && (!sidebarRef.current?.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last))) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      } else if (event.key === "Escape" && sidebarOpen && (!authoring || target === searchRef.current)) {
        if (search) setSearch("");
        else {
          setSidebarOpen(false);
          document.getElementById("workspace-menu-toggle")?.focus();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [search, setSidebarOpen, sidebarOpen]);

  const entriesById = new Map(availableEntries.map(entry => [entry.id, entry]));
  const selectEntries = (ids: string[]) => ids.flatMap(id => entriesById.get(id) ? [entriesById.get(id)!] : []);
  const favoriteEntries = selectEntries(favoriteIds);
  const recentEntries = selectEntries(recentIds);
  const query = normalizeNavigationSearch(search);
  const searchResults = query ? searchNavigation(availableEntries, query) : [];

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
    setExpandedGroup(current => current === groupId ? null : groupId);
  };

  const toggleFavorite = (entryId: string) => {
    setFavoriteIds((current) => current.includes(entryId)
      ? current.filter((id) => id !== entryId)
      : [...current, entryId]);
  };

  const openEntry = (entry: SidebarEntry) => {
    if (!entry.action && entry.id === activeId) {
      setGroupFilter("");
      setExpandedGroup(activeGroupId ?? null);
    }
    if (entry.action === "notifications") onOpenNotifications?.();
    else if (entry.action === "backups") {
      if (currentUser) onOpenBackupSettings?.();
      else setCurrentTab("backup-settings");
    }
    else if (entry.action === "sessions" || entry.action === "privacy" || entry.action === "profile" || entry.action === "security") onOpenAccountSection?.(entry.action);
    else if (entry.action === "account-notifications") onOpenAccountSection?.("notifications");
    else setCurrentTab(entry.id);
    if (entry.action) setRecentIds(current => recordNavigationVisit(current, entry.id));
    setSearch("");
    setSidebarOpen(false);
  };

  const renderEntry = (entry: SidebarEntry & { groupLabel?: string }, nested = false) => {
    const Icon = entry.icon;
    const isActive = targetId(currentTab) === entry.id && entry.action !== "notifications";
    const isFavorite = favoriteIds.includes(entry.id);

    return (
      <div key={entry.id} className={`group/entry flex items-stretch border-b border-r-4 border-b-slate-200 pl-1 ${isActive
        ? "border-r-blue-600 bg-blue-100 text-blue-800"
        : "border-r-transparent bg-white text-slate-900"}`}>
        <button
          type="button"
          id={`sidebar-tab-${entry.id}`}
          onClick={() => openEntry(entry)}
          aria-current={isActive ? "page" : undefined}
          className={`flex min-h-12 min-w-0 flex-1 items-center gap-2.5 py-1 pl-2 text-right leading-normal focus-visible:outline-blue-600 ${isActive ? "font-bold" : "font-medium"} ${nested ? "pr-6" : "pr-3"}`}
          style={{ fontSize: `${Math.max(13, (settings.mainSectionsFontSize ?? 17) - (nested ? 1 : 0))}px` }}
        >
          <Icon className={`h-[18px] w-[18px] shrink-0 ${isActive ? "text-blue-700" : "text-slate-700"}`} strokeWidth={2.1} />
          <span className="min-w-0 flex-1 py-1.5 leading-normal"><span className="block break-words">{entry.label}</span>{!nested && entry.groupLabel && <small className="block text-[11px] font-normal text-slate-500">{entry.groupLabel}</small>}</span>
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
          className={`mr-1 flex w-11 shrink-0 items-center justify-center rounded-lg transition-colors ${isFavorite ? "text-amber-500" : "text-slate-500 hover:text-amber-500"}`}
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

      <aside ref={sidebarRef} id="workspace-sidebar" dir="rtl"
        className={`app-sidebar fixed inset-y-0 right-0 z-40 flex w-[min(86vw,22rem)] flex-col border-l border-slate-200 bg-white text-slate-700 shadow-sm motion-safe:transition-transform motion-safe:duration-200 lg:static lg:visible lg:w-[clamp(18rem,24vw,21rem)] lg:translate-x-0 ${sidebarOpen ? "visible translate-x-0" : "invisible translate-x-full lg:translate-x-0"} no-print`}
      >
        <div className="flex min-h-16 items-center justify-between border-b border-slate-100 bg-white px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="shrink-0 rounded-xl bg-blue-600 p-2.5 text-white shadow-sm"><Building2 className="h-[18px] w-[18px]" strokeWidth={2.25} /></div>
            <div className="flex min-w-0 flex-col">
              <span className="line-clamp-1 text-[clamp(0.9rem,1.05vw,1rem)] font-bold tracking-tight text-slate-900">{settings.companyName || "نظام ماستر المحاسبي"}</span>
              <span className="flex items-center gap-1 text-[clamp(0.7rem,0.78vw,0.78rem)] font-bold text-blue-600"><Cloud className="inline h-3.5 w-3.5 shrink-0 text-emerald-500" /><span>{currentUser ? !isOnline ? "الحساب السحابي · بدون اتصال" : isCloudSyncing ? "جارٍ التزامن" : "الحساب السحابي" : "الوضع المحلي"}</span></span>
            </div>
          </div>
          <button type="button" ref={closeRef} onClick={() => { setSidebarOpen(false); document.getElementById("workspace-menu-toggle")?.focus(); }} aria-label="إغلاق القائمة" className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 lg:hidden"><X className="h-5 w-5" /></button>
        </div>

        <div className="shrink-0 space-y-2 border-b border-slate-100 bg-white px-3 pb-3 pt-3">
          {activeEntry && <div aria-label="المسار الحالي" className="flex items-center gap-1.5 bg-white px-1 py-1 text-xs text-slate-700">
            <span className="shrink-0">{activeEntry.groupLabel}</span><ChevronLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 break-words font-bold">{activeEntry.label}</span>
          </div>}
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 text-slate-500 focus-within:border-blue-400">
            <Search aria-hidden="true" className="h-4 w-4 shrink-0" />
            <input ref={searchRef} type="search" aria-label="ابحث عن قسم" aria-keyshortcuts="/" placeholder="ابحث: كاشير، كشف، جملة…" className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-800 outline-none lg:text-sm" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => {
              if (event.key === "Enter" && searchResults[0]) { event.preventDefault(); openEntry(searchResults[0]); }
            }} />
            {search ? <button type="button" aria-label="مسح البحث" className="min-h-10 min-w-9" onClick={() => { setSearch(""); searchRef.current?.focus(); }}><X aria-hidden="true" className="mx-auto h-4 w-4" /></button> : <kbd className="hidden rounded border px-1.5 lg:inline">/</kbd>}
          </label>
          {!query && <>
            <div className="grid grid-cols-3 border-b border-slate-200 bg-white" role="group" aria-label="طريقة عرض القائمة">
              {([["sections", "الأقسام", LayoutGrid], ["favorites", "المفضلة", Star], ["recent", "الأخيرة", History]] as const).map(([id, name, Icon]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={`flex min-h-11 items-center justify-center gap-1 border-b-[3px] bg-white px-1 text-sm font-bold ${view === id ? "border-blue-600 text-blue-700" : "border-transparent text-slate-900"}`}><Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{name}</button>)}
            </div>
            {view === "sections" && <label className="sr-only" htmlFor="sidebar-group-picker">تصفية الأقسام</label>}
            {view === "sections" && <select id="sidebar-group-picker" value={activeGroups.some(group => group.id === groupFilter) ? groupFilter : ""} onChange={(event) => {
              const id = event.target.value;
              setGroupFilter(id);
              if (id) setExpandedGroup(id);
            }} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700"><option value="">كل الأقسام المفعّلة</option>{activeGroups.map(group => <option key={group.id} value={group.id}>{group.label}</option>)}</select>}
          </>}
        </div>
        <nav aria-label="القائمة الجانبية الرئيسية" className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white pb-2">
          {query && <section aria-label="نتائج البحث">
            <p role="status" className="px-4 py-2 text-xs text-slate-500">{searchResults.length ? `${searchResults.length} نتيجة` : "ماكو أقسام مفعّلة تطابق البحث."}</p>
            {searchResults.map((entry) => renderEntry(entry))}
          </section>}
          {!query && view !== "sections" && <section aria-label={view === "favorites" ? "المفضلة" : "آخر الصفحات"}>
            {!(view === "favorites" ? favoriteEntries : recentEntries).length && <p className="px-4 py-3 text-sm text-slate-500">{view === "favorites" ? "اضغط ⭐ جنب أي صفحة حتى تثبّتها هنا." : "الصفحات اللي تفتحها تظهر هنا."}</p>}
            {(view === "favorites" ? favoriteEntries : recentEntries).map(entry => renderEntry(entry))}
          </section>}
          {!query && view === "sections" && activeGroups.filter(group => !groupFilter || (activeGroups.some(item => item.id === groupFilter) ? group.id === groupFilter : true)).map((group) => {
            const GroupIcon = group.icon;
            const visibleEntries = availableEntries.filter(entry => entry.groupId === group.id);
            if (visibleEntries.length === 0) return null;
            const expanded = expandedGroup === group.id;
            return (
              <section key={group.id} className="bg-white">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={expanded}
                  aria-controls={`sidebar-group-${group.id}`}
                  className={`flex min-h-[52px] w-full items-center gap-2.5 border-b border-slate-200 px-4 py-2 text-right font-extrabold leading-normal ${expanded ? "bg-[#08245c] text-white" : "bg-white text-slate-900"}`}
                  style={{ fontSize: `${settings.mainSectionsFontSize ?? 17}px` }}
                >
                  <GroupIcon className="h-5 w-5 shrink-0" strokeWidth={2.1} />
                  <span className="min-w-0 flex-1 break-words">{group.label}</span>
                  {group.id === "customers" && overdueInvoicesCount > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">{overdueInvoicesCount}</span>}
                  <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
                  <div id={`sidebar-group-${group.id}`} hidden={!expanded} className="bg-white">
                    {expanded && (group.id === "sales" ? <>
                      {visibleEntries.filter(entry => Object.hasOwn(salesBranches, entry.id)).map(entry => renderEntry(entry, true))}
                      <details open={["quotes","installments"].includes(activeId || "")}>
                        <summary className="cursor-pointer border-b border-slate-200 bg-white px-6 py-3 text-base font-bold text-slate-900">أدوات مبيعات أخرى</summary>
                        {visibleEntries.filter(entry => !Object.hasOwn(salesBranches, entry.id)).map(entry => renderEntry(entry, true))}
                      </details>
                    </> : visibleEntries.map((entry) => renderEntry(entry, true)))}
                  </div>
              </section>
            );
          })}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-slate-100 bg-slate-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-right sm:p-4">
          {currentUser ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={() => onOpenAccountModal?.()} id="sidebar-btn-profile" title="إدارة الحساب والملف الشخصي والأمان" className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg p-1 -m-1 text-right transition-colors hover:bg-slate-200/60">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-600 text-sm font-bold text-white shadow-sm group-hover:ring-2 group-hover:ring-blue-400">
                    {currentUser.photoURL ? <img src={currentUser.photoURL} alt="الصورة الشخصية" className="h-full w-full object-cover" referrerPolicy="no-referrer" /> : userInitial}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-[clamp(0.82rem,0.9vw,0.9rem)] font-bold leading-tight text-slate-800 group-hover:text-blue-700">{userName}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[clamp(0.7rem,0.76vw,0.76rem)] font-bold text-emerald-700"><span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-500" /><span>{!isOnline ? "بدون اتصال" : isCloudSyncing ? "جارٍ التزامن" : "حساب مسجّل"}</span></div>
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
