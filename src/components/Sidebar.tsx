import React, { useState } from "react";
import {
  Home,
  BookOpen,
  Users,
  Package,
  Truck,
  DollarSign,
  BarChart3,
  Activity,
  Settings,
  Menu,
  X,
  Building2,
  FolderTree,
  LogOut,
  Cloud,
  AlertTriangle,
  Sparkles,
  Download,
  StickyNote,
} from "lucide-react";
import { SystemSettings } from "../types";
import { useAuth } from "../contexts/AuthContext";

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  settings: SystemSettings;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  overdueInvoicesCount?: number;
  onOpenAccountModal?: () => void;
  onOpenAuthModal?: () => void;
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
}: SidebarProps) {
  const { currentUser, logout } = useAuth();
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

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

  const menuItems = [
    { id: "home", label: "الرئيسية", icon: Home },
    { id: "ai", label: "المساعد الذكي (AI)", icon: Sparkles, badge: "جديد" },
    { id: "ledger", label: "سجل الديون", icon: BookOpen },
    { id: "overdue", label: "المتأخرين", icon: AlertTriangle },
    { id: "customers", label: "بيانات العملاء", icon: Users },
    { id: "products", label: "البضائع", icon: Package },
    { id: "suppliers", label: "الموردون", icon: Truck },
    { id: "payments", label: "الدفعات", icon: DollarSign },
    { id: "stats", label: "الإحصائيات", icon: BarChart3 },
    { id: "activityLog", label: "سجل الحركات", icon: Activity },
    { id: "downloads", label: "التنزيلات", icon: Download },
    { id: "notes", label: "سجل الملاحظات", icon: StickyNote },
    { id: "settings", label: "الإعدادات", icon: Settings },
  ];

  const userName = currentUser?.displayName || currentUser?.phoneNumber || currentUser?.email?.split('@')[0] || "المحاسب المعتمد";
  const userInitial = userName.charAt(0).toUpperCase();

  return (
    <>
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 lg:hidden transition-opacity duration-300 no-print"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`app-sidebar fixed inset-y-0 right-0 z-40 w-[min(86vw,22rem)] bg-white text-slate-700 flex flex-col border-l border-slate-200 shadow-sm transition-transform duration-300 lg:static lg:w-[clamp(18rem,24vw,21rem)] lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"
        } no-print`}
      >
        {/* Header / Logo */}
        <div className="min-h-16 flex items-center justify-between px-4 sm:px-5 border-b border-slate-100 bg-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-blue-600 rounded-xl text-white shadow-sm shrink-0">
              <Building2 className="w-[18px] h-[18px]" strokeWidth={2.25} />
            </div>
            <div className="flex min-w-0 flex-col">
              <span className="font-bold text-[clamp(0.9rem,1.05vw,1rem)] tracking-tight text-slate-900 line-clamp-1">
                {settings.companyName || "المحاسب المحترف"}
              </span>
              <span className="text-[clamp(0.7rem,0.78vw,0.78rem)] text-blue-600 font-bold flex items-center gap-1">
                <Cloud className="w-3.5 h-3.5 text-emerald-500 inline shrink-0" />
                <span>سحابي ومزامن (Firestore)</span>
              </span>
            </div>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Items */}
        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain py-3 sm:py-4 space-y-1">
          <div className="px-4 sm:px-5 mb-2 text-[clamp(0.72rem,0.85vw,0.82rem)] font-bold text-slate-500 uppercase tracking-wider">
            القائمة العامة
          </div>
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-tab-${item.id}`}
                onClick={() => {
                  // Signed-in users open the unified account-management experience from Settings.
                  // Guests keep access to the existing local/system settings screen.
                  if (item.id === "settings" && currentUser) {
                    onOpenAccountModal?.();
                  } else {
                    setCurrentTab(item.id);
                  }
                  setSidebarOpen(false); // Close sidebar on mobile
                }}
                className={`w-full min-h-[46px] flex items-center gap-3 px-4 sm:px-5 py-2.5 leading-5 font-semibold transition-all border-r-4 ${
                  isActive
                    ? "bg-blue-50/80 text-blue-700 border-blue-600 font-bold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50 border-transparent"
                }`}
                style={{ fontSize: `${settings.mainSectionsFontSize ?? 17}px` }}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? "text-blue-600" : "text-slate-500"}`} strokeWidth={2.2} />
                <div className="flex items-center justify-between flex-1">
                  <span>{item.label}</span>
                  {(item as any).badge && (
                    <span className="px-2 py-0.5 text-[clamp(0.68rem,0.76vw,0.75rem)] font-bold rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-xs">
                      {(item as any).badge}
                    </span>
                  )}
                  {(item.id === "home" || item.id === "overdue") && overdueInvoicesCount > 0 && (
                    <span className="px-2 py-0.5 text-[clamp(0.7rem,0.8vw,0.78rem)] font-bold rounded-full bg-rose-600 text-white animate-pulse">
                      {overdueInvoicesCount}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </nav>

        {/* User Account & Logout Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 text-right space-y-2 shrink-0">
          {currentUser ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenAccountModal?.()}
                  id="sidebar-btn-profile"
                  title="إدارة الحساب والملف الشخصي والأمان"
                  className="flex items-center gap-2.5 min-w-0 flex-1 p-1 -m-1 rounded-lg hover:bg-slate-200/60 transition-colors text-right cursor-pointer group"
                >
                  <div className="w-9 h-9 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-sm overflow-hidden group-hover:ring-2 group-hover:ring-blue-400">
                    {currentUser?.photoURL ? (
                      <img
                        src={currentUser.photoURL}
                        alt="avatar"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      userInitial
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[clamp(0.82rem,0.9vw,0.9rem)] font-bold text-slate-800 leading-tight truncate group-hover:text-blue-700">
                      {userName}
                    </div>
                    <div className="text-[clamp(0.7rem,0.76vw,0.76rem)] text-emerald-700 font-bold flex items-center gap-1 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                      <span>متصل ومزامن</span>
                    </div>
                  </div>
                </button>

                <button
                  onClick={() => setShowLogoutConfirm(true)}
                  id="sidebar-btn-logout"
                  title="تسجيل الخروج من الحساب"
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <LogOut className="w-[18px] h-[18px]" strokeWidth={2.2} />
                </button>
              </div>

              {(currentUser?.email || currentUser?.phoneNumber) && (
                <div className="text-[clamp(0.72rem,0.78vw,0.8rem)] text-slate-500 font-mono truncate px-1" dir="ltr">
                  {currentUser.phoneNumber || currentUser.email}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => onOpenAuthModal?.()}
                id="sidebar-btn-login"
                className="w-full py-2 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>تسجيل الدخول / ربط السحابة</span>
              </button>
              <p className="text-[10px] text-slate-400 text-center font-medium">
                الوضع المحلي مفعل (الحفظ بذاكرة المتصفح)
              </p>
            </div>
          )}
        </div>
      </aside>

      {/* Confirmation Dialog for Logout */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs font-sans" dir="rtl">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto">
              <LogOut className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-base font-bold text-slate-900">تسجيل الخروج</h3>
              <p className="text-xs text-slate-600 font-medium">
                هل أنت متأكد من رغبتك في تسجيل الخروج؟
              </p>
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 leading-relaxed font-bold">
                ✓ جميع بياناتك وفواتيرك المحاسبية محفوظة ومؤمنة تماماً في السحابة، ويمكنك العودة إليها في أي وقت بمجرد تسجيل الدخول مجدداً.
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                disabled={isLoggingOut}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                disabled={isLoggingOut}
                id="sidebar-btn-confirm-logout"
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer shadow-xs disabled:opacity-50"
              >
                {isLoggingOut ? "جاري الخروج..." : "تأكيد الخروج"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
