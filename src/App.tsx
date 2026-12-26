import type {MovementRequest,MovementBatch} from "./lib/invoiceMovements";
import InvoiceMovementsWorkspace from "./components/InvoiceMovementsWorkspace";
import {customerEmbeddedReturnInvoices,nativeReturnInvoice} from "./lib/embeddedReturnInvoice";
import SalesReturnsWorkspace from "./components/SalesReturnsWorkspace";
import WorkOrdersView from "./components/WorkOrdersView";
import TemplatesWorkspace from "./components/TemplatesWorkspace";
import { templatePages, type ReadyInvoiceTemplate } from "./lib/documentTemplates";
import {clientPages,clientAllowed,clientDues,day,postReceipt} from "./lib/clientAccounts";
import {CustomerWorkspace,ClientAlerts} from "./components/CustomerWorkspace";
import PurchaseRequestsView from "./components/PurchaseRequestsView";
import { PROCUREMENT_ROUTE, PROCUREMENT_TITLE } from "./lib/purchaseRequests";
import ExpenseRegisterView from "./components/ExpenseRegisterView";
import OperationReportView from "./components/OperationReportView";
import StockCountView from "./components/StockCountView";
import { REPORT_ROUTES, reportEnabled, type OperationReport } from "./lib/sidebarOperations";
import React, { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { Menu, Calendar, BookOpen, User, Building2, ShieldAlert, BellRing, Bell, LogOut, Cloud, WifiOff, Wifi, Sparkles } from "lucide-react";
import { App as CapApp } from "@capacitor/app";
import { useAccountingData } from "./hooks/useAccountingData";
import { isInvoiceOverdue } from "./utils/overdueUtils";
import { useAuth } from "./contexts/AuthContext";
import {
  setupForegroundNotificationListener,
  syncNotificationTokenIfPermitted,
  subscribeAppNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
  clearAllNotifications,
  saveFcmTokenToFirestore,
} from "./lib/notifications";
import {
  authenticateWithBiometrics,
  ensureNativeNotificationChannel,
  isNativeAndroid,
  saveNativeJsonFile,
  addNativeNotificationActionListener,
  setupNativePushTokenRefreshListener,
} from "./lib/native";
import { FirstLaunchOnboarding, FirstUseCoachMarks } from "./components/FirstLaunchOnboarding";
import {
  isCoachMarksCompleted,
  isFirstLaunchCompleted,
  setCoachMarksCompleted,
  setFirstLaunchCompleted,
} from "./lib/firstLaunch";
import AuthModal from "./components/AuthModal";
import AccountManagerModal from "./components/AccountManagerModal";
import NotificationCenterModal from "./components/NotificationCenterModal";
import { AppNotification } from "./types";
import DownloadsView from "./components/DownloadsView";
import NotesView from "./components/NotesView";
import { saveDownloadAnchorToDevice, trackDownloadAnchor } from "./lib/downloads";


// Views
import Sidebar from "./components/Sidebar";
import DashboardView from "./components/DashboardView";
import LedgerView from "./components/LedgerView";
import InvoicesView from "./components/InvoicesView";
import CustomersView from "./components/CustomersView";
import ProductsView from "./components/ProductsView";
import SuppliersView from "./components/SuppliersView";
import PaymentsView from "./components/PaymentsView";
import StatsView from "./components/StatsView";
import ActivityLogView from "./components/ActivityLogView";
import SettingsView from "./components/SettingsView";
import FileManagerView from "./components/FileManagerView";
import OverdueDebtorsView from "./components/OverdueDebtorsView";
import { deriveLedgerPayments, getCustomerLedgerTotals } from "./lib/debtLedgerSources";
import AIAssistantView from "./components/AIAssistantView";
import { formatThousands } from "./utils/numberFormatting";
import PurchaseWorkflowView, { PURCHASE_PAGES, type PurchasePage } from "./components/PurchaseWorkflowView";
import AgingReportView from "./components/AgingReportView";
import { AGING_PAGES, agingPageEnabled, type AgingPage } from "./lib/agingReports";
import { LEGACY_ENABLED_MODULES } from "./lib/businessSetup";
import StoreTasksView from "./components/StoreTasksView";
import WorkspaceOverview from "./components/WorkspaceOverview";
import { financePage, FINANCE_PAGES, WORKSPACE_PAGES, type WorkspacePage } from "./lib/workspaceNavigation";
import GeneralLedgerView from "./components/GeneralLedgerView";
import ProductOperationsView from "./components/ProductOperationsView";
import { operationalRoutes, OPERATION_TITLES } from "./lib/operationalModules";
import { salesBranches } from "./lib/salesBranches";
import SalesTools from "./components/SalesTools";
import {posPages, type PosPage} from "./lib/pos";
import PosWorkspace from "./components/PosWorkspace";
import SalesOperationsView from "./components/SalesOperationsView";



export default function App() {
  const { currentUser, extendedProfile, isGuest, continueAsGuest, loading: authLoading, logout } = useAuth();

  const {
    folders,
    customers,
    products,
    suppliers,
    invoices,
    payments,
    settings,
    loading,
    addFolder,
    updateFolder,
    deleteFolder,
    moveToTrashFolder,
    restoreFolder,
    permanentDeleteFolder,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    moveToTrashCustomer,
    restoreCustomer,
    permanentDeleteCustomer,
    batchMoveToTrash,
    batchRestore,
    batchPermanentDelete,
    emptyTrash,
    restoreAllTrash,
    addProduct,
    updateProduct,
    saveProductOperations,
    saveStockCount,
    deleteProduct,
    addSupplier,
    updateSupplier,
    savePurchaseAction,
    savePurchaseRequest,
    deleteSupplier,
    addInvoice,
    updateInvoice,
    commitSalesReturn,
    commitInvoiceMovements,
    commitReturnCredit,
    deleteInvoice,
    addPayment,
    deletePayment,
    updateSettings,
    saveDocumentTemplates,
    saveBusinessSetup,
    changeLogs,
    cloudBackups,
    isCloudSyncing,
    addChangeLog,
    deleteChangeLog,
    clearCustomerChangeLogs,
    revertChangeLogAction,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    importData,
    resetToDefault,
    clearAllData,
  } = useAccountingData();

  const [currentTab, setCurrentTabRaw] = useState("home");
  const [returnTarget,setReturnTarget]=useState<string>();
  const [movementEditorTarget,setMovementEditorTarget]=useState<string>();
  const [returnInitialLines,setReturnInitialLines]=useState<string[]>([]);
  const [invoiceTemplate, setInvoiceTemplate] = useState<ReadyInvoiceTemplate>();
  const [workPrint,setWorkPrint]=useState(false);
  const templatePage = Object.hasOwn(templatePages,currentTab) ? currentTab as keyof typeof templatePages : undefined;
  const templateAllowed = !["template-ready","template-email","template-sms","template-terms","template-files"].includes(currentTab) || (settings.businessSetup?.enabledModules ?? LEGACY_ENABLED_MODULES).includes("sales") || currentTab==="template-files";
  const [clientId,selectClient]=useState("");
  const [receiptTarget,setReceiptTarget]=useState<{id:string;target:string}>();
  const clientPage=Object.hasOwn(clientPages,currentTab);
  useEffect(()=>{if(currentTab!=="client-collections")setReceiptTarget(undefined)},[currentTab]);
  const posPage = Object.hasOwn(posPages,currentTab) ? currentTab as PosPage : undefined;
  const posEnabled = (settings.businessSetup?.enabledModules ?? LEGACY_ENABLED_MODULES).includes("sales");
  const operationRoutes = operationalRoutes(settings);
  const newJournal = currentTab === "finance-new-journal";
  const finance = financePage(newJournal ? "finance-journals" : currentTab);
  const operationReport = Object.hasOwn(REPORT_ROUTES, currentTab) ? currentTab as OperationReport : undefined;
  const allowOperationReport = operationReport && reportEnabled(operationReport, settings.businessSetup?.enabledModules ?? LEGACY_ENABLED_MODULES);
  const purchasePage = Object.hasOwn(PURCHASE_PAGES, currentTab) ? currentTab as PurchasePage : undefined;
  const [initialLedgerMode, setInitialLedgerMode] = useState<"vertical" | "accounting">("vertical");
  const [purchaseTarget, setPurchaseTarget] = useState<{ supplierId: string; orderId: string }>();
  const agingPage = Object.hasOwn(AGING_PAGES, currentTab) ? currentTab as AgingPage : undefined;
  const allowAging = agingPage && agingPageEnabled(agingPage, settings.businessSetup?.enabledModules ?? LEGACY_ENABLED_MODULES);
  const workspace = Object.hasOwn(WORKSPACE_PAGES, currentTab) ? currentTab as WorkspacePage : undefined;
  const enabled = (module: "inventory" | "suppliers" | "finance") => settings.businessSetup?.enabledModules?.includes(module) ?? true;
  const workspaceAllowed = workspace === "today" || (workspace === "stock-movements" ? enabled("inventory") : enabled("suppliers"));
  const productLanding = currentTab === "product-categories" ? "categories" : currentTab === "product-trash" ? "trash" : currentTab === "product-labels" ? "labels" : undefined;
  const selectedOperation = operationRoutes.find((route) => route === currentTab);
  useEffect(() => {
    if ((clientPage&&!clientAllowed(currentTab,settings)) || (posPage && !posEnabled) || (Object.hasOwn(OPERATION_TITLES, currentTab) && !selectedOperation)
      || ((purchasePage || currentTab === PROCUREMENT_ROUTE) && (!enabled("inventory") || !enabled("suppliers")))
      || (agingPage && !allowAging)
      || (operationReport && !allowOperationReport)
      || (currentTab === "stock-count" && !enabled("inventory"))
      || (currentTab === "expenses" && !enabled("finance"))
      || (workspace && !workspaceAllowed)
      || (productLanding && !enabled("inventory"))
      || (finance && !enabled("finance"))) setCurrentTabRaw("settings");
  }, [currentTab, selectedOperation, settings.businessSetup]);
  type LedgerLeaveGuard = { source: string; dirty: boolean; label: string; save: () => Promise<boolean> | boolean; cancel: () => Promise<void> | void };
  const [ledgerLeaveGuard, setLedgerLeaveGuard] = useState<LedgerLeaveGuard | null>(null);
  const [showLedgerLeaveDialog, setShowLedgerLeaveDialog] = useState(false);
  const [isLedgerGuardSaving, setIsLedgerGuardSaving] = useState(false);
  const [ledgerGuardError, setLedgerGuardError] = useState("");
  const pendingLedgerNavigationRef = useRef<(() => void) | null>(null);
  const ledgerLeaveGuardRef = useRef<LedgerLeaveGuard | null>(null);
  const ledgerGuardRegistryRef = useRef<Map<string, LedgerLeaveGuard>>(new Map());
  const guardedNavigationRef = useRef<(action?: () => void) => void>(() => {});
  const requestLedgerNavigation = useCallback((action?: () => void) => {
    const guard = ledgerLeaveGuardRef.current;
    if (!guard?.dirty) { action?.(); return; }
    pendingLedgerNavigationRef.current = action || null;
    setLedgerGuardError("");
    setShowLedgerLeaveDialog(true);
  }, []);
  guardedNavigationRef.current = requestLedgerNavigation;
  const setCurrentTab = useCallback((next: React.SetStateAction<string>) => {
    const action = () => { setInitialLedgerMode("vertical"); setPurchaseTarget(undefined); setInvoiceTemplate(undefined); setWorkPrint(false); setReturnTarget(undefined); setReturnInitialLines([]); setCurrentTabRaw(next); };
    if (typeof next === "string" && next === currentTab) return;
    requestLedgerNavigation(action);
  }, [currentTab, requestLedgerNavigation]);

  const openInvoiceMovements=useCallback((id:string)=>{requestLedgerNavigation(()=>{setReturnTarget(id);setCurrentTabRaw("invoice-movements")})},[requestLedgerNavigation]);

  const openSalesReturn=useCallback((id:string,lines:string[]=[])=>{
    requestLedgerNavigation(()=>{setInitialLedgerMode("vertical");setPurchaseTarget(undefined);setInvoiceTemplate(undefined);setWorkPrint(false);setReturnTarget(id);setReturnInitialLines(lines);setCurrentTabRaw("returns")});
  },[requestLedgerNavigation]);

  useEffect(() => {
    const onLedgerGuardChange = (event: Event) => {
      const detail = (event as CustomEvent<LedgerLeaveGuard>).detail;
      if (!detail?.source) return;
      if (detail.dirty) ledgerGuardRegistryRef.current.set(detail.source, detail);
      else ledgerGuardRegistryRef.current.delete(detail.source);
      const nextGuard = (Array.from(ledgerGuardRegistryRef.current.values()) as LedgerLeaveGuard[]).find((guard) => guard.dirty) || null;
      ledgerLeaveGuardRef.current = nextGuard;
      setLedgerLeaveGuard(nextGuard);
      if (!nextGuard) {
        setShowLedgerLeaveDialog(false);
        setLedgerGuardError("");
      }
    };
    window.addEventListener("ledger-unsaved-change", onLedgerGuardChange as EventListener);
    return () => window.removeEventListener("ledger-unsaved-change", onLedgerGuardChange as EventListener);
  }, []);

  // Handle the in-app "العودة إلى سجل الديون" button through the same unsaved-changes guard.
  useEffect(() => {
    const onLedgerRequestNavigation = (event: Event) => {
      const detail = (event as CustomEvent<{ action?: () => void }>).detail;
      requestLedgerNavigation(detail?.action);
    };
    window.addEventListener("ledger-request-navigation", onLedgerRequestNavigation as EventListener);
    return () => window.removeEventListener("ledger-request-navigation", onLedgerRequestNavigation as EventListener);
  }, [requestLedgerNavigation]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!ledgerLeaveGuardRef.current?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onPopState = () => {
      if (!ledgerLeaveGuardRef.current?.dirty) return;
      window.history.pushState({ ledgerGuard: true }, "");
      guardedNavigationRef.current();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    if (ledgerLeaveGuardRef.current?.dirty) window.history.pushState({ ledgerGuard: true }, "");
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [ledgerLeaveGuard?.dirty]);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    let handle: { remove: () => Promise<void> } | undefined;
    CapApp.addListener("backButton", () => {
      if (ledgerLeaveGuardRef.current?.dirty) {
        guardedNavigationRef.current();
      }
    }).then((listener) => { handle = listener; });
    return () => { void handle?.remove(); };
  }, []);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountModalInitialTab, setAccountModalInitialTab] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);
  const [notificationsList, setNotificationsList] = useState<AppNotification[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [showReconnectedBanner, setShowReconnectedBanner] = useState<boolean>(false);
  const hadBeenOfflineRef = useRef<boolean>(!navigator.onLine);
  const [nativeUnlockPending, setNativeUnlockPending] = useState(false);
  const [nativeUnlockError, setNativeUnlockError] = useState<string | null>(null);
  const [showFirstLaunchOnboarding, setShowFirstLaunchOnboarding] = useState(false);
  const [showCoachMarks, setShowCoachMarks] = useState(false);



  const isNativeBiometricLockEnabled = Boolean(currentUser && extendedProfile.twoFactorEnabled && isNativeAndroid());

  const requestNativeUnlock = useCallback(async () => {
    if (!isNativeBiometricLockEnabled) {
      setNativeUnlockPending(false);
      setNativeUnlockError(null);
      return true;
    }

    setNativeUnlockPending(true);
    setNativeUnlockError(null);
    const result = await authenticateWithBiometrics("استخدم بصمتك أو Face Unlock لفتح التطبيق");

    if (result.success) {
      setNativeUnlockPending(false);
      setNativeUnlockError(null);
      return true;
    }

    setNativeUnlockPending(false);
    setNativeUnlockError(
      result.unsupported
        ? "هذا الجهاز لا يدعم البصمة أو Face Unlock المطلوبة لهذا الحساب. استخدم جهازاً مدعوماً أو عطّل الميزة من جلسة أخرى."
        : "تعذر تأكيد هويتك. أعد المحاولة للمتابعة إلى التطبيق.",
    );
    return false;
  }, [isNativeBiometricLockEnabled]);

  useEffect(() => {
    setShowFirstLaunchOnboarding(!isFirstLaunchCompleted());
    setShowCoachMarks(isFirstLaunchCompleted() && !isCoachMarksCompleted());
  }, []);

  // Capture in-app file exports so they also appear in the Downloads center.
  useEffect(() => {
    const captureDownload = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[download]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (isNativeAndroid()) {
        event.preventDefault();
        event.stopPropagation();
        void saveDownloadAnchorToDevice(anchor).catch((error) => {
          const detail = error instanceof Error ? error.message : "تعذر حفظ الملف";
          window.alert(detail);
        });
      } else {
        void trackDownloadAnchor(anchor);
      }
    };
    document.addEventListener("click", captureDownload, true);
    return () => document.removeEventListener("click", captureDownload, true);
  }, []);

  useEffect(() => {
    const restartHandler = () => {
      setShowFirstLaunchOnboarding(true);
      setShowCoachMarks(false);
    };
    window.addEventListener("acc-restart-onboarding", restartHandler as EventListener);
    return () => window.removeEventListener("acc-restart-onboarding", restartHandler as EventListener);
  }, []);

  useEffect(() => {
    if (!isNativeAndroid()) return;
    void ensureNativeNotificationChannel();
  }, []);

  useEffect(() => {
    let reconnectTimeout: any = null;
    const handleOnline = () => {
      setIsOnline(true);
      if (hadBeenOfflineRef.current) {
        setShowReconnectedBanner(true);
        if (reconnectTimeout) clearTimeout(reconnectTimeout);
        reconnectTimeout = setTimeout(() => {
          setShowReconnectedBanner(false);
        }, 4000);
      }
      hadBeenOfflineRef.current = false;
    };
    const handleOffline = () => {
      hadBeenOfflineRef.current = true;
      setIsOnline(false);
      setShowReconnectedBanner(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, []);

  useEffect(() => {
    if (!isNativeBiometricLockEnabled) {
      setNativeUnlockPending(false);
      setNativeUnlockError(null);
      return;
    }
    void requestNativeUnlock();
  }, [isNativeBiometricLockEnabled, requestNativeUnlock]);

  useEffect(() => {
    if (!isNativeAndroid()) return;

    let isMounted = true;
    let listenerHandle: { remove: () => Promise<void> } | undefined;

    CapApp.addListener("appStateChange", ({ isActive }) => {
      if (!isMounted || !isActive || !isNativeBiometricLockEnabled) return;
      void requestNativeUnlock();
    }).then((handle) => {
      listenerHandle = handle;
    });

    return () => {
      isMounted = false;
      listenerHandle?.remove();
    };
  }, [isNativeBiometricLockEnabled, requestNativeUnlock]);

  // Detect Firebase password reset links in URL (?mode=resetPassword&oobCode=...)
  useEffect(() => {
    try {
      const search = window.location.search || (window.location.hash.includes('?') ? window.location.hash.substring(window.location.hash.indexOf('?')) : '');
      const params = new URLSearchParams(search);
      const urlMode = params.get('mode');
      const oobCode = params.get('oobCode');
      if (urlMode === 'resetPassword' && oobCode) {
        setIsAuthModalOpen(true);
      }
    } catch (e) {
      console.warn("Could not parse auth redirect params:", e);
    }
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setNotificationsList([]);
      return;
    }

    // These listener registrations are asynchronous. React StrictMode can run
    // setup -> cleanup -> setup before registration resolves; clean up any
    // listener that resolves after its effect has already been disposed.
    let disposed = false;
    let cleanupForeground: (() => void) | null = null;
    let cleanupTokenRefresh: (() => void) | null = null;

    void setupForegroundNotificationListener((payload) => {
      console.log("Push notification received in foreground:", payload);
    }).then((unsub) => {
      if (!unsub) return;
      if (disposed) unsub();
      else cleanupForeground = unsub;
    }).catch((e) => {
      console.warn("Foreground notification listener setup notice:", e);
    });

    syncNotificationTokenIfPermitted(currentUser.uid).catch((e) => {
      console.warn("FCM device token sync notice:", e);
    });

    // Listen for FCM token refreshes in runtime (reinstall, app update, token rotation)
    void setupNativePushTokenRefreshListener((newToken) => {
      saveFcmTokenToFirestore(currentUser.uid, newToken, "android").catch((err) => {
        console.warn("Auto-synced refreshed FCM token notice:", err);
      });
    }).then((unsub) => {
      if (!unsub) return;
      if (disposed) unsub();
      else cleanupTokenRefresh = unsub;
    }).catch((e) => {
      console.warn("Native push token refresh listener setup notice:", e);
    });

    // Subscribe to real-time synchronized Firestore in-app notifications
    const unsubscribeNotifications = subscribeAppNotifications(currentUser.uid, (items) => {
      setNotificationsList(items);
    });

    return () => {
      disposed = true;
      if (cleanupForeground) cleanupForeground();
      if (cleanupTokenRefresh) cleanupTokenRefresh();
      unsubscribeNotifications();
    };
  }, [currentUser]);

  // Function to navigate when a notification is clicked (either from Android status bar or Web Service Worker)
  const handleNavigateFromNotification = useCallback((data: any) => {
    if (!data) return;
    const customerId = data.customerId;
    const invoiceId = data.invoiceId;
    const category = data.category;
    const type = data.type;

    if (customerId) {
      setCurrentTab("ledger");
      setLedgerTargetCustomerId(customerId);
      if (invoiceId) {
        setLedgerTargetInvoiceId(invoiceId);
      }
    } else if (category === "due_debts") {
      setCurrentTab("overdue");
    } else if (category === "payments" || type === "payment_receipt" || type === "partial_or_full_payment") {
      setCurrentTab("payments");
    } else if (category === "debts" || type === "new_debt") {
      setCurrentTab("ledger");
    } else if (type === "new_customer") {
      setCurrentTab("customers");
    }
  }, []);

  // Listen for native Android notification click/tap actions
  useEffect(() => {
    let cleanupActionListener: (() => void) | undefined;
    addNativeNotificationActionListener((action) => {
      console.log("Native notification action received:", action);
      const data = action?.notification?.data;
      if (data) {
        handleNavigateFromNotification(data);
      }
    }).then((unsub) => {
      cleanupActionListener = unsub;
    });

    // Listen for Web Service Worker message when notification is clicked
    const handleServiceWorkerMessage = (event: MessageEvent) => {
      if (event.data && event.data.action === "OPEN_CUSTOMER_PAGE") {
        handleNavigateFromNotification(event.data);
      }
    };
    if (typeof window !== "undefined" && "navigator" in window && "serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleServiceWorkerMessage);
    }

    // Check URL parameters on mount in web mode (?customerId=...&invoiceId=...)
    try {
      const search = window.location.search;
      if (search) {
        const params = new URLSearchParams(search);
        const customerId = params.get("customerId");
        const invoiceId = params.get("invoiceId");
        const type = params.get("type");
        if (customerId) {
          handleNavigateFromNotification({ customerId, invoiceId, type });
        }
      }
    } catch (e) {
      console.warn("Could not parse notification query parameters:", e);
    }

    return () => {
      if (cleanupActionListener) cleanupActionListener();
      if (typeof window !== "undefined" && "navigator" in window && "serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleServiceWorkerMessage);
      }
    };
  }, [handleNavigateFromNotification]);


  // Quick export backup helper for Account Manager
  const handleExportBackup = async () => {
    try {
      const timestamp = new Date().toISOString();
      const backupData = {
        meta: {
          appName: "نظام ماستر المحاسبي",
          exportDate: timestamp,
          userEmail: currentUser?.email,
          userId: currentUser?.uid,
        },
        data: {
          folders,
          customers,
          suppliers,
          products,
          invoices,
          payments,
          changeLogs,
          settings,
        },
      };
      const fileName = `store_backup_${currentUser?.email?.split('@')[0] || 'account'}_${timestamp.slice(0, 10)}.json`;
      const rawJson = JSON.stringify(backupData, null, 2);
      if (isNativeAndroid()) {
        const savedFileName = await saveNativeJsonFile(fileName, rawJson);
        if (!savedFileName) {
          throw new Error("لم يرجع نظام أندرويد تأكيداً بحفظ الملف");
        }
        window.alert("تم حفظ النسخة الاحتياطية بنجاح باسم: " + savedFileName);
        return;
      }
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(rawJson)}`;
      const downloadAnchor = document.createElement("a");
      downloadAnchor.setAttribute("href", jsonString);
      downloadAnchor.setAttribute("download", fileName);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (e) {
      console.error("Export backup error:", e);
      const detail = e instanceof Error ? e.message : String(e || "");
      window.alert("تعذر حفظ النسخة الاحتياطية. " + (detail ? "التفاصيل: " + detail : "أعد المحاولة بعد تحديث التطبيق."));
    }
  };

  // References to communicate custom actions between pages
  const ledgerViewRef = useRef<{
    setSelectedCustomerId: (id: string | null) => void;
    setSelectedInvoiceId: (id: string | null) => void;
    setIsAddingInvoice: (val: boolean) => void;
  } | null>(null);

  // Single Source of Truth (SSOT): Central active datasets
  const activeCustomers = useMemo(() => customers.filter((c) => !c.isDeleted), [customers]);
  const activeCustomerIds = useMemo(() => new Set(activeCustomers.map((c) => c.id)), [activeCustomers]);
  const activeInvoices = useMemo(
    () => invoices.filter((inv) => !inv.isDeleted && activeCustomerIds.has(inv.customerId)),
    [invoices, activeCustomerIds]
  );
  const returnInvoices=useMemo(()=>[...activeInvoices.map(nativeReturnInvoice),...customerEmbeddedReturnInvoices(activeCustomers)],[activeInvoices,activeCustomers]);
  // Payment history is a read model of debt-ledger entries; the standalone payments collection is not authoritative.
  const activePayments = useMemo(
    () => deriveLedgerPayments(activeCustomers, activeInvoices),
    [activeCustomers, activeInvoices]
  );

  // Count debtors from the ledger balances; do not add payment receipts a second time.
  const overdueDebtorsCount = useMemo(
    () => activeCustomers.filter(customer => clientDues(customer,activeInvoices).some(d=>d.amount>0&&d.dueDate&&d.dueDate<day())).length,
    [activeCustomers, activeInvoices]
  );

  // Selection from invoices register to ledger page
  const handleSelectInvoiceForLedger = (customerId: string, invoiceId: string) => {
    setCurrentTab("ledger");
    // We let the active render look at these states.
    // Instead of refs which might be tricky with nested elements, 
    // we will store these parameters in local App states and pass them down!
    setLedgerTargetCustomerId(customerId);
    setLedgerTargetInvoiceId(invoiceId);
  };

  // State to pass target selections to ledger
  const [ledgerTargetCustomerId, setLedgerTargetCustomerId] = useState<string | null>(null);
  const [ledgerTargetInvoiceId, setLedgerTargetInvoiceId] = useState<string | null>(null);
  const [customerDataTableReturnRequested, setCustomerDataTableReturnRequested] = useState(false);

  // Quick shortcut triggers from Dashboard
  const handleOpenNewInvoiceDashboard = () => {
    setCurrentTab("ledger");
    // Pre-select first customer or null
    if (customers.length > 0) {
      setLedgerTargetCustomerId(customers[0].id);
    }
    setLedgerTargetInvoiceId(null);
  };

  const handleOpenNewPaymentDashboard = () => {
    setCurrentTab("ledger");
  };

  const handleOpenNewCustomerDashboard = () => {
    setCurrentTab("customers");
  };

  const handleOpenNewProductDashboard = () => {
    setCurrentTab("products");
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center font-sans text-white p-4" dir="rtl">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-slate-300">جاري التحقق من جلسة المستخدم وقاعدة البيانات السحابية...</p>
        </div>
      </div>
    );
  }

  // Prevent unauthenticated users from accessing internal application pages unless in guest mode
  if (!currentUser && !isGuest) {
    return <AuthModal onClose={() => continueAsGuest()} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center font-sans" dir="rtl">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold text-slate-600">يجري مزامنة البيانات السحابية من Cloud Firestore...</p>
        </div>
      </div>
    );
  }

  if (showFirstLaunchOnboarding) {
    return (
      <FirstLaunchOnboarding
        userId={currentUser?.uid}
        onComplete={(options) => {
          setFirstLaunchCompleted(true);
          setShowFirstLaunchOnboarding(false);
          if (options?.skipped) {
            setCoachMarksCompleted(true);
            setShowCoachMarks(false);
            return;
          }
          setShowCoachMarks(!isCoachMarksCompleted());
        }}
      />
    );
  }

  if (isNativeBiometricLockEnabled && (nativeUnlockPending || nativeUnlockError)) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-5" dir="rtl">
        <div className="w-full max-w-sm bg-slate-800/90 border border-slate-700 rounded-3xl p-6 text-center shadow-2xl space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-600/20 border border-blue-400/30 flex items-center justify-center">
            <ShieldAlert className="w-7 h-7 text-blue-300" />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-extrabold">التطبيق مقفل بالحماية الحيوية</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              استخدم بصمتك أو Face Unlock للوصول إلى بياناتك السحابية المحمية داخل التطبيق.
            </p>
          </div>
          {nativeUnlockPending ? (
            <div className="flex flex-col items-center gap-3 py-2">
              <div className="w-10 h-10 border-4 border-blue-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold text-slate-200">بانتظار تأكيد الهوية من Android…</p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-rose-300">{nativeUnlockError}</p>
              <button
                type="button"
                onClick={() => void requestNativeUnlock()}
                className="w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
              >
                إعادة المحاولة
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell min-h-[100dvh] w-full min-w-0 flex bg-slate-50 text-slate-800 font-sans antialiased overflow-x-hidden">
      {showCoachMarks && (
        <FirstUseCoachMarks
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          onComplete={() => {
            setCoachMarksCompleted(true);
            setShowCoachMarks(false);
          }}
        />
      )}
      
      {/* Sidebar Component */}
      <Sidebar
        key={currentUser?.uid ?? "guest"}
        isOnline={isOnline}
        isCloudSyncing={isCloudSyncing}
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        settings={settings}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        overdueInvoicesCount={overdueDebtorsCount}
        hasExistingCredit={activeInvoices.some((invoice) => Boolean(invoice.dueDate || invoice.installments?.length))}
        onOpenAccountModal={() => {
          setAccountModalInitialTab(null);
          setIsAccountModalOpen(true);
        }}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenAccountSection={(section) => {
          if (!currentUser) return;
          setAccountModalInitialTab(section);
          setIsAccountModalOpen(true);
        }}
        onOpenNotifications={() => setIsNotificationCenterOpen(true)}
        onOpenBackupSettings={() => {
          setAccountModalInitialTab("backup_sync");
          setIsAccountModalOpen(true);
        }}
      />

      {showLedgerLeaveDialog && ledgerLeaveGuard?.dirty && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/55 p-4" dir="rtl" role="dialog" aria-modal="true" aria-labelledby="ledger-unsaved-title">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><ShieldAlert className="h-5 w-5" /></div>
              <div><h2 id="ledger-unsaved-title" className="font-bold text-slate-900">عندك تغييرات غير محفوظة</h2><p className="mt-1 text-xs text-slate-500">{ledgerLeaveGuard.label || "سجل الديون"}</p></div>
            </div>
            <p className="mb-4 text-sm leading-6 text-slate-600">احفظ تغييراتك أو ألغها قبل مغادرة هذه الصفحة حتى لا تضيع بياناتك.</p>
            {ledgerGuardError && <p className="mb-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{ledgerGuardError}</p>}
            <div className="grid grid-cols-1 gap-2">
              <button type="button" disabled={isLedgerGuardSaving} onClick={async () => {
                if (!ledgerLeaveGuardRef.current?.dirty) { setShowLedgerLeaveDialog(false); return; }
                setIsLedgerGuardSaving(true); setLedgerGuardError("");
                try {
                  const saved = await ledgerLeaveGuardRef.current.save();
                  if (!saved) { setLedgerGuardError("لم يكتمل الحفظ. بقيت البيانات مفتوحة؛ حاول مرة أخرى."); return; }
                  const navigate = pendingLedgerNavigationRef.current;
                  pendingLedgerNavigationRef.current = null;
                  setShowLedgerLeaveDialog(false);
                  navigate?.();
                } catch (error) {
                  setLedgerGuardError(error instanceof Error ? error.message : "تعذر الحفظ. بياناتك ما زالت موجودة.");
                } finally { setIsLedgerGuardSaving(false); }
              }} className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{isLedgerGuardSaving ? "جارٍ الحفظ..." : "حفظ التغييرات"}</button>
              <button type="button" disabled={isLedgerGuardSaving} onClick={async () => {
                try {
                  await ledgerLeaveGuardRef.current?.cancel();
                  ledgerLeaveGuardRef.current = null; setLedgerLeaveGuard(null);
                  const navigate = pendingLedgerNavigationRef.current;
                  pendingLedgerNavigationRef.current = null;
                  setShowLedgerLeaveDialog(false); setLedgerGuardError("");
                  navigate?.();
                } catch (error) { setLedgerGuardError(error instanceof Error ? error.message : "تعذر إلغاء التغييرات."); }
              }} className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700 disabled:opacity-50">إلغاء التغييرات والخروج</button>
              <button type="button" disabled={isLedgerGuardSaving} onClick={() => { pendingLedgerNavigationRef.current = null; setShowLedgerLeaveDialog(false); }} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">البقاء في الصفحة</button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto">
        
        {/* Top Navbar Header */}
        <header className="app-topbar min-h-16 h-auto bg-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-y-2 py-2 px-2 sm:px-6 shrink-0 no-print">
          <div className="flex items-center gap-3">
            <button
              id="workspace-menu-toggle"
              type="button"
              aria-label="فتح القائمة الجانبية"
              aria-expanded={sidebarOpen}
              aria-controls="workspace-sidebar"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-2 py-1 bg-blue-50 text-blue-700 rounded border border-blue-100">
                {new Date().toLocaleDateString("en-CA")}
              </span>
              <h1 className="text-sm font-extrabold text-slate-800 hidden sm:block">
                {currentTab === "home" && "لوحة تحكم الرئيسية"}
                {currentTab === "ai" && "المساعد المالي والمحاسبي الذكي (AI)"}

                {Object.hasOwn(salesBranches, currentTab) && salesBranches[currentTab as keyof typeof salesBranches]}
                {posPage && posPages[posPage]}
                {currentTab === "quotes" && "عروض الأسعار"}
                {currentTab === "orders" && "طلبات العملاء"}

                {currentTab === "installments" && "البيع الآجل والأقساط"}
                {clientPage && clientPages[currentTab]}
                {currentTab === "folders" && "مدير المجلدات والملفات (File Manager)"}
                {currentTab === "products" && "جرد البضائع والمستودع"}
                {selectedOperation && OPERATION_TITLES[selectedOperation]}
                {currentTab === "suppliers" && "حسابات الموردين والمشتريات"}
                {currentTab === "payments" && "سجل المقبوضات والدفعات"}
                {newJournal ? "أضف قيد" : finance?.[1]}
                {currentTab === "expenses" && "المصروفات"}
                {operationReport && REPORT_ROUTES[operationReport].title}
                {currentTab === "stock-count" && "إدارة الجرد والتسويات"}
                {workspace && WORKSPACE_PAGES[workspace]}
                {agingPage && AGING_PAGES[agingPage].title}
                {currentTab === "tasks" && "المهام"}
                {currentTab === PROCUREMENT_ROUTE && PROCUREMENT_TITLE}
                {purchasePage && PURCHASE_PAGES[purchasePage][1]}
                {productLanding === "categories" && "تصنيفات البضائع"}
                {productLanding === "trash" && "محذوفات البضائع"}
                {productLanding === "labels" && "قوالب طباعة ملصقات الأسعار"}
                {currentTab === "stats" && "التقارير البيانية والإحصائيات"}
                {currentTab === "activityLog" && "سجل الحركات"}
                {currentTab === "downloads" && "التنزيلات"}
                {currentTab === "settings" && "الإعدادات وتأمين البيانات"}
                {templatePage && templatePages[templatePage]}
                {currentTab === "work-orders" && "أوامر الشغل"}
              </h1>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 sm:gap-4 flex-wrap min-w-0">
            {/* Overdue Alert Bell in Header */}
            {overdueDebtorsCount > 0 && (
              <button
                onClick={() => setCurrentTab("overdue")}
                className="relative p-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 transition-all border border-rose-200 cursor-pointer flex items-center gap-1.5"
                title={`${overdueDebtorsCount} زبائن متأخرين عن السداد (لديهم رصيد متبقي) - انقر للعرض`}
              >
                <BellRing className="w-4 h-4 text-rose-600 animate-bounce" />
                <span className="text-xs font-bold font-mono bg-rose-600 text-white px-1.5 py-0.2 rounded-full">
                  {overdueDebtorsCount}
                </span>
                <span className="text-[11px] font-bold text-rose-800 hidden md:inline">
                  متأخرات
                </span>
              </button>
            )}

            {/* Quick Balance Header Info */}
            <div className="hidden md:flex items-center gap-3 text-xs border-l border-slate-200 pl-4">
              <span className="text-slate-400">إجمالي المديونية الحالية:</span>
              <span className="font-mono font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded">
                {formatThousands(activeInvoices.reduce((acc, inv) => acc + inv.remainingAmount, 0))} {settings.currency}
              </span>
            </div>

            {/* Notification Bell Icon */}
            <button
              type="button"
              id="header-btn-notification-center"
              onClick={() => setIsNotificationCenterOpen(true)}
              title="مركز الإشعارات والتنبيهات"
              className="relative p-2 rounded-xl text-slate-500 hover:text-blue-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {notificationsList.filter((n) => !n.isRead).length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white shadow-2xs animate-pulse">
                  {notificationsList.filter((n) => !n.isRead).length > 99
                    ? "99+"
                    : notificationsList.filter((n) => !n.isRead).length}
                </span>
              )}
            </button>

            {/* AI Assistant Header Button */}
            <button
              type="button"
              id="header-btn-ai-assistant"
              onClick={() => setCurrentTab("ai")}
              title="المساعد المالي والمحاسبي الذكي (AI)"
              className={`relative p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                currentTab === "ai"
                  ? "bg-blue-600 text-white shadow-xs font-bold"
                  : "bg-gradient-to-r from-blue-50 to-indigo-50 text-blue-700 hover:bg-blue-100 border border-blue-200 font-medium"
              }`}
            >
              <Sparkles className={`w-4 h-4 ${currentTab === "ai" ? "text-amber-300 animate-pulse" : "text-blue-600"}`} />
              <span className="text-xs hidden md:inline">المساعد الذكي</span>
            </button>

            {/* User Profile and Cloud State display */}
            <div className="flex items-center gap-2 sm:gap-3">

              {currentUser ? (
                <>
                  <button
                    type="button"
                    onClick={() => setIsAccountModalOpen(true)}
                    id="header-btn-user-profile"
                    title="إدارة الحساب والملف الشخصي والأمان"
                    className="flex items-center gap-2 p-1.5 -m-1 rounded-xl hover:bg-slate-100 transition-all cursor-pointer text-right group border border-transparent hover:border-slate-200"
                  >
                    <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-sm overflow-hidden group-hover:ring-2 group-hover:ring-blue-400">
                      {currentUser?.photoURL ? (
                        <img
                          src={currentUser.photoURL}
                          alt="avatar"
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (currentUser?.displayName || currentUser?.email || "U").charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="text-right hidden sm:block">
                      <p className="text-xs font-bold text-slate-800 leading-tight group-hover:text-blue-700">
                        {currentUser?.displayName || currentUser?.email?.split('@')[0] || "المحاسب المعتمد"}
                      </p>
                      <p className="text-[10px] text-emerald-600 font-bold leading-none mt-0.5 flex items-center gap-1">
                        <Cloud className="w-3 h-3 text-emerald-500" />
                        <span>سحابي متصل</span>
                      </p>
                    </div>
                  </button>

                  <button
                    onClick={() => logout()}
                    id="header-btn-logout"
                    title="تسجيل الخروج"
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsAuthModalOpen(true)}
                  id="header-btn-auth-signin"
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  title="تسجيل الدخول ومزامنة بياناتك سحابياً"
                >
                  <Cloud className="w-4 h-4" />
                  <span>تسجيل الدخول / ربط السحابة</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Offline notification banner & reconnection indicator */}
        {!isOnline ? (
          <div className="bg-amber-500 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-all animate-in fade-in">
            <WifiOff className="w-4 h-4" />
            <span>أنت تعمل الآن في وضع عدم الاتصال (Offline Mode) — سيتم حفظ وتخزين كافة عملياتك ومزامنتها تلقائياً مع Firebase فور عودة الإنترنت.</span>
          </div>
        ) : showReconnectedBanner ? (
          <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-all animate-in fade-in">
            <Wifi className="w-4 h-4" />
            <span>تمت استعادة الاتصال بالإنترنت — جاري مزامنة التغييرات المحلية تلقائياً مع Cloud Firestore.</span>
          </div>
        ) : null}

        {/* Dynamic Main Workspace Panels */}
        <main className="app-content flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {currentTab === "home" && !settings.businessSetup?.completed && (
            <button type="button" onClick={() => setCurrentTab("settings")} className="mb-4 flex w-full items-center gap-2 rounded-xl border border-blue-100 bg-white p-3 text-right text-sm font-bold text-blue-800">
              <Building2 aria-hidden="true" className="h-5 w-5 shrink-0" />
              إعداد نشاط المنشأة (اختياري)
            </button>
          )}
          {currentTab === "home" && (
            <DashboardView
              customers={activeCustomers}
              products={products}
              invoices={activeInvoices}
              payments={activePayments}
              settings={settings}
              setCurrentTab={setCurrentTab}
              onOpenNewInvoiceModal={handleOpenNewInvoiceDashboard}
              onOpenNewPaymentModal={handleOpenNewPaymentDashboard}
              onOpenNewCustomerModal={handleOpenNewCustomerDashboard}
              onOpenNewProductModal={handleOpenNewProductDashboard}
              onSelectInvoiceForLedger={handleSelectInvoiceForLedger}
              onUpdateInvoice={updateInvoice}
            />
          )}
          {currentTab === "ai" && (
            <AIAssistantView
              customers={activeCustomers}
              invoices={activeInvoices}
              payments={activePayments}
              settings={settings}
              setCurrentTab={setCurrentTab}
              onOpenSettings={() => {
                setIsAccountModalOpen(true);
                window.dispatchEvent(new CustomEvent("account-manager-open-tab", { detail: "ai_appearance" }));
              }}
              onSelectCustomerForLedger={(customerId) => {
                setCurrentTab("ledger");
                setLedgerTargetCustomerId(customerId);
                setLedgerTargetInvoiceId(null);
              }}
            />
          )}

          {templatePage && templateAllowed && <TemplatesWorkspace key={(currentUser?.uid || "guest")+templatePage}
            page={templatePage} initialPrintKind={workPrint?"workOrders":undefined} uid={currentUser?.uid} invoices={activeInvoices} receipts={activePayments} customers={activeCustomers}
            products={products} suppliers={suppliers} settings={settings} save={saveDocumentTemplates} navigate={setCurrentTab}
            draft={template=>requestLedgerNavigation(()=>{setInvoiceTemplate(template);setCurrentTabRaw("create-invoice");})} />}
          {currentTab === "work-orders" && posEnabled && (settings.businessSetup?.enabledModules??LEGACY_ENABLED_MODULES).includes("customers") &&
            <WorkOrdersView key={currentUser?.uid||"guest"} uid={currentUser?.uid} customers={activeCustomers} invoices={activeInvoices}
              templates={()=>requestLedgerNavigation(()=>{setWorkPrint(true);setCurrentTabRaw("template-print");})}
              openInvoice={handleSelectInvoiceForLedger} />}
          {currentTab === "invoices" && (
            <InvoicesView customers={activeCustomers} products={products}
              onCreate={() => setCurrentTab("create-invoice")}
              invoices={activeInvoices}
              settings={settings}
              deleteInvoice={deleteInvoice}
              onReturnInvoice={openSalesReturn}
              onSelectInvoiceForLedger={handleSelectInvoiceForLedger}
            />
          )}

          {["recurring-invoices", "sales-settings"].includes(currentTab) && (
            <SalesTools key={currentTab} page={currentTab} invoices={activeInvoices} settings={settings}
              updateInvoice={updateInvoice} updateSettings={updateSettings} navigate={setCurrentTab}
              editor={(source, date, finish) => <SalesOperationsView key={source.id + date} mode="create-invoice"
                recurring={{source, date, finish}} customers={activeCustomers} products={products}
                invoices={activeInvoices} settings={settings} onAddInvoice={addInvoice}
                onUpdateInvoice={updateInvoice} onUpdateProduct={updateProduct} onOpenInvoice={handleSelectInvoiceForLedger} />} />
          )}

          {posPage && posEnabled && (
            <PosWorkspace key={currentUser?.uid || "guest"} account={currentUser?.uid}
              owner={currentUser?.displayName || "صاحب المحل"} page={posPage} navigate={setCurrentTab}
              customers={activeCustomers} invoices={activeInvoices.map(nativeReturnInvoice)} returnInvoices={returnInvoices} products={products} settings={settings}
              addInvoice={addInvoice} addCustomer={addCustomer} updateInvoice={updateInvoice}
              commitReturn={commitSalesReturn} settleReturnCredit={commitReturnCredit} updateProduct={updateProduct} openInvoice={handleSelectInvoiceForLedger} />
          )}

          {currentTab==="invoice-movements"&&(()=>{const i=returnInvoices.find(i=>i.id===returnTarget);return i?<InvoiceMovementsWorkspace key={i.id} invoice={i} settings={settings} customers={activeCustomers} products={products} commit={commitInvoiceMovements} back={()=>handleSelectInvoiceForLedger(i.customerId,i.id)} startMovement={()=>{setMovementEditorTarget(i.id);handleSelectInvoiceForLedger(i.customerId,i.id)}} openReturns={()=>openSalesReturn(i.id)}/>:<p className="p-4">الفاتورة غير متاحة.</p>})()}
          {["returns","credit-notes"].includes(currentTab)&&<SalesReturnsWorkspace key={currentTab+(returnTarget||"")} financialOnly={currentTab==="credit-notes"} invoices={returnInvoices} settings={settings} initialInvoiceId={currentTab==="returns"?returnTarget:undefined} initialLineIds={currentTab==="returns"?returnInitialLines:undefined} customers={activeCustomers} products={products}
            commit={commitSalesReturn} settleCredit={commitReturnCredit} openInvoice={handleSelectInvoiceForLedger} openPos={()=>setCurrentTab("pos-returns")}/>}
          {["create-invoice", "quotes", "orders", "installments"].includes(currentTab) && (
            <SalesOperationsView
              key={currentTab+(invoiceTemplate?.id||"")}
              invoiceTemplate={currentTab==="create-invoice"?invoiceTemplate:undefined}
              mode={currentTab as "create-invoice" | "quotes" | "orders" | "installments"}
              customers={activeCustomers}
              products={products}
              invoices={activeInvoices}
              settings={settings}
              onAddInvoice={addInvoice}
              onUpdateInvoice={updateInvoice}
              onUpdateProduct={updateProduct}
              onOpenInvoice={handleSelectInvoiceForLedger}
            />
          )}


          <ClientAlerts customers={activeCustomers} settings={settings} open={id=>{selectClient(id);setCurrentTab("client-calendar")}}/>
          {clientPage&&clientAllowed(currentTab,settings)&&!["customers","ledger","client-collections"].includes(currentTab)&&
            <CustomerWorkspace key={currentTab} page={currentTab} customers={activeCustomers} folders={folders} invoices={activeInvoices}
              payments={activePayments} settings={settings} saveSettings={updateSettings} add={addCustomer} save={updateCustomer}
              selected={clientId} select={selectClient} go={setCurrentTab}
              collect={(id,target)=>{setReceiptTarget({id,target});selectClient(id);setCurrentTab("client-collections")}}
              ledger={id=>{setLedgerTargetCustomerId(id);setLedgerTargetInvoiceId(null);setCurrentTab("ledger")}}/>}
          {currentTab === "overdue" && <details className="my-4"><summary className="cursor-pointer p-3 font-bold">متابعة المدينين حسب المجلدات</summary>
            <OverdueDebtorsView
              customers={activeCustomers}
              invoices={activeInvoices}
              payments={activePayments}
              settings={settings}
              folders={folders}
              onSelectCustomerForLedger={(customerId) => {
                setCurrentTab("ledger");
                setLedgerTargetCustomerId(customerId);
                setLedgerTargetInvoiceId(null);
              }}
              setCurrentTab={setCurrentTab}
            />
          </details>}

          {currentTab === "ledger" && (
            <LedgerWrapper
              customers={customers}
              products={products}
              invoices={invoices}
              payments={payments}
              settings={settings}
              folders={folders}
              addFolder={addFolder}
              updateFolder={updateFolder}
              deleteFolder={deleteFolder}
              restoreFolder={restoreFolder}
              permanentDeleteFolder={permanentDeleteFolder}
              onMoveItems={(folderIds: string[], customerIds: string[], targetFolderId: string | null) => {
                folderIds.forEach((fId) => {
                  const f = folders.find((x) => x.id === fId);
                  if (f) updateFolder({ ...f, parentId: targetFolderId });
                });
                customerIds.forEach((cId) => {
                  const c = customers.find((x) => x.id === cId);
                  if (c) updateCustomer({ ...c, folderId: targetFolderId || undefined });
                });
              }}
              onBulkDelete={(folderIds: string[], customerIds: string[]) => {
                batchMoveToTrash(folderIds, customerIds);
              }}
              onBulkRestore={(folderIds: string[], customerIds: string[]) => {
                batchRestore(folderIds, customerIds);
              }}
              onBulkPermanentDelete={(folderIds: string[], customerIds: string[]) => {
                batchPermanentDelete(folderIds, customerIds);
              }}
              onEmptyTrash={emptyTrash}
              onRestoreAllTrash={restoreAllTrash}
              addInvoice={addInvoice}
              updateInvoice={updateInvoice}
              addPayment={addPayment}
              deleteInvoice={deleteInvoice}
              addCustomer={addCustomer}
              updateCustomer={updateCustomer}
              deleteCustomer={deleteCustomer}
              restoreCustomer={restoreCustomer}
              permanentDeleteCustomer={permanentDeleteCustomer}
              onOpenNewCustomerModal={handleOpenNewCustomerDashboard}
              initialLedgerMode={initialLedgerMode}
              targetCustomerId={ledgerTargetCustomerId}
              targetInvoiceId={ledgerTargetInvoiceId}
              selectionStorageScope={currentUser?.uid || (isGuest ? "guest" : "local")}
              onOpenReturn={openSalesReturn}
              onOpenMovements={openInvoiceMovements}
              commitInvoiceMovements={commitInvoiceMovements}
              movementEditorTarget={movementEditorTarget}
              onMovementEditorOpened={()=>setMovementEditorTarget(undefined)}
              onReturnToCustomerDataTable={customerDataTableReturnRequested ? () => setCurrentTab("customers") : undefined}
              clearTargets={() => {
                setLedgerTargetCustomerId(null);
                setLedgerTargetInvoiceId(null);
              }}
              changeLogs={changeLogs}
              isCloudSyncing={isCloudSyncing}
              addChangeLog={addChangeLog}
              deleteChangeLog={deleteChangeLog}
              clearCustomerChangeLogs={clearCustomerChangeLogs}
              revertChangeLogAction={revertChangeLogAction}
            />
          )}

          {currentTab==="customers"&&<div className="flex gap-2 mb-3 flex-wrap">{["client-add","client-groups","client-reports"].map(k=><button key={k} className="px-3 py-2 text-blue-800 bg-white border rounded-xl font-bold" onClick={()=>setCurrentTab(k)}>{clientPages[k]}</button>)}</div>}
          {currentTab === "customers" && (
            <CustomersView
              customers={activeCustomers}
              invoices={activeInvoices}
              payments={activePayments}
              folders={folders}
              settings={settings}
              addCustomer={addCustomer}
              updateCustomer={updateCustomer}
              deleteCustomer={deleteCustomer}
              onOpenLedger={(customerId) => {
                setCurrentTab("ledger");
                setLedgerTargetCustomerId(customerId);
                setLedgerTargetInvoiceId(null);
              }}
              onOpenLedgerFromCustomerDataTable={(customerId) => {
                setCustomerDataTableReturnRequested(true);
                setCurrentTab("ledger");
                setLedgerTargetCustomerId(customerId);
                setLedgerTargetInvoiceId(null);
              }}
              initialShowCustomerData={true}
              onCustomerDataTableReturnConsumed={() => setCustomerDataTableReturnRequested(false)}
            />
          )}

          {selectedOperation && <ProductOperationsView key={selectedOperation} mode={selectedOperation} products={products} currency={settings.currency} onSave={saveProductOperations} />}

          {currentTab === "tasks" && <StoreTasksView key={currentUser?.uid ?? "guest"} uid={currentUser?.uid} />}
          {currentTab === PROCUREMENT_ROUTE && enabled("inventory") && enabled("suppliers") && <PurchaseRequestsView
            products={products} suppliers={suppliers} currency={settings.currency} save={savePurchaseRequest}
            onOpenOrder={(supplierId, orderId) => requestLedgerNavigation(() => {
              setPurchaseTarget({ supplierId, orderId });
              setCurrentTabRaw("purchase-orders");
            })} />}
          {purchasePage && enabled("inventory") && enabled("suppliers") && (
            <PurchaseWorkflowView settings={settings} initialPurchase={purchasePage === "purchase-invoices" || purchasePage === "purchase-orders" ? purchaseTarget : undefined} key={purchasePage} page={purchasePage} suppliers={suppliers} products={products} currency={settings.currency} save={savePurchaseAction} />
          )}
          {agingPage && allowAging && <AgingReportView key={agingPage} page={agingPage} customers={activeCustomers} invoices={activeInvoices}
            suppliers={suppliers} currency={settings.currency} syncing={isCloudSyncing} onOpenLegacy={() => setCurrentTab("suppliers")}
            onOpen={row => {
              if (agingPage === "payable-aging" && row.documentId) {
                const orderId = row.documentId;
                requestLedgerNavigation(() => {
                  setPurchaseTarget({ supplierId: row.partyId, orderId });
                  setCurrentTabRaw("purchase-invoices");
                });
              } else {
                requestLedgerNavigation(() => {
                  setCustomerDataTableReturnRequested(false);
                  setLedgerTargetCustomerId(row.partyId);
                  setLedgerTargetInvoiceId(row.documentId ?? null);
                  setInitialLedgerMode(row.documentId ? "vertical" : "accounting");
                  setCurrentTabRaw("ledger");
                });
              }
            }} />}
          {currentTab === "stock-count" && enabled("inventory") && <StockCountView products={products} save={saveStockCount} onHistory={() => setCurrentTab("stock-movements")} />}
          {operationReport && allowOperationReport && <OperationReportView
            key={operationReport} page={operationReport} customers={activeCustomers} invoices={activeInvoices}
            suppliers={suppliers} products={products} currency={settings.currency} syncing={isCloudSyncing}
            canOpenDocument={operationReport !== "sales-report" || (settings.businessSetup?.enabledModules ?? LEGACY_ENABLED_MODULES).includes("receivables")}
            onManage={() => setCurrentTab(operationReport === "inventory-report" ? "products" : operationReport === "purchases-report" ? "purchase-invoices" : "invoices")}
            onOpenDocument={(ownerId, id) => requestLedgerNavigation(() => {
              if (operationReport === "purchases-report") {
                setPurchaseTarget({ supplierId: ownerId, orderId: id });
                setCurrentTabRaw("purchase-invoices");
              } else if (operationReport === "sales-report") {
                setCustomerDataTableReturnRequested(false);
                setInitialLedgerMode("vertical");
                setLedgerTargetCustomerId(ownerId);
                setLedgerTargetInvoiceId(id);
                setCurrentTabRaw("ledger");
              }
            })} />}
          {workspace && workspaceAllowed && <WorkspaceOverview key={workspace} mode={workspace} invoices={activeInvoices} payments={activePayments} products={products} suppliers={suppliers} currency={settings.currency} />}

          {(currentTab === "products" || (productLanding && enabled("inventory"))) && (
            <ProductsView
              key={currentTab}
              landing={productLanding}
              onCloseLanding={() => setCurrentTab("products")}
              products={products}
              invoices={invoices}
              customers={customers}
              settings={settings}
              addProduct={addProduct}
              updateProduct={updateProduct}
              deleteProduct={deleteProduct}
            />
          )}

          {currentTab === "suppliers" && (
            <SuppliersView
              suppliers={suppliers}
              products={products}
              settings={settings}
              addSupplier={addSupplier}
              updateSupplier={updateSupplier}
              deleteSupplier={deleteSupplier}
              updateProduct={updateProduct}
              selectionStorageScope={currentUser?.uid || (isGuest ? "guest" : "local")}
            />
          )}

          {(currentTab === "payments" || currentTab === "customer-payments" || currentTab==="client-collections") && (
            <PaymentsView
              customers={activeCustomers}
              invoices={activeInvoices}
              payments={activePayments}
              folders={folders}
              settings={settings}
              onOpenLedger={() => setCurrentTab("ledger")}
              initialReceipt={currentTab==="client-collections"?receiptTarget:undefined}
              onAddPayment={async(p,target)=>{
                const c=activeCustomers.find(x=>x.id===p.customerId);
                if(!c)throw Error("اختر العميل");
                const result=postReceipt(c,activeInvoices,target,p,"invoice-payment-"+crypto.randomUUID(),new Date().toISOString());
                if(result.invoice)await updateInvoice(result.invoice);
                else if(result.customer)await updateCustomer(result.customer);
                return result.receiptId;
              }}
            />
          )}

          {currentTab === "activityLog" && <ActivityLogView customers={activeCustomers} folders={folders} products={products} invoices={activeInvoices} payments={activePayments} changeLogs={changeLogs} suppliers={suppliers} currency={settings.currency} />}

          {currentTab === "expenses" && enabled("finance") && <ExpenseRegisterView currency={settings.currency} onJournals={() => setCurrentTab("finance-journals")} />}
          {finance && enabled("finance") && <GeneralLedgerView key={newJournal ? "new-journal" : "finance"} initialEntryForm={newJournal} currency={settings.currency} page={finance[0]} onNavigate={(target) => {
            const route = Object.entries(FINANCE_PAGES).find(([, [id]]) => id === target)?.[0];
            if (route) setCurrentTab(route);
          }} />}

          {currentTab === "stats" && (
            <StatsView
              folders={folders}
              customers={activeCustomers}
              products={products}
              invoices={activeInvoices}
              payments={activePayments}
              settings={settings}
            />
          )}


          {currentTab === "downloads" && <DownloadsView />}

          {currentTab === "notes" && <NotesView />}

          {["settings", "business-setup", "backup-settings"].includes(currentTab) && (
            <SettingsView
              landing={currentTab === "business-setup" ? "business" : currentTab === "backup-settings" ? "backup" : undefined}
              folders={folders}
              settings={settings}
              saveBusinessSetup={saveBusinessSetup}
              resetToDefault={resetToDefault}
              clearAllData={clearAllData}
              importData={importData}
              customers={activeCustomers}
              suppliers={suppliers}
              products={products}
              invoices={activeInvoices}
              payments={activePayments}
              cloudBackups={cloudBackups}
              onCreateCloudBackup={createCloudBackup}
              onRestoreCloudBackup={restoreCloudBackup}
              onDeleteCloudBackup={deleteCloudBackup}
            />
          )}
        </main>

        {/* User Account Manager Modal */}
        <AccountManagerModal
          isOpen={isAccountModalOpen}
          onClose={() => {
            setIsAccountModalOpen(false);
            setAccountModalInitialTab(null);
          }}
          initialTab={accountModalInitialTab ?? undefined}
          storeSettings={settings}
          updateSettings={updateSettings}
          onNavigateToSettings={() => setCurrentTab("settings")}
          onExportData={handleExportBackup}
          onImportData={importData}
          cloudBackups={cloudBackups}
          onCreateCloudBackup={createCloudBackup}
          onRestoreCloudBackup={restoreCloudBackup}
          onDeleteCloudBackup={deleteCloudBackup}
          resetToDefault={resetToDefault}
          clearAllData={clearAllData}
        />

        {/* Notification Center Modal */}
        <NotificationCenterModal
          isOpen={isNotificationCenterOpen}
          onClose={() => setIsNotificationCenterOpen(false)}
          notifications={notificationsList}
          onMarkAsRead={(id) => {
            if (currentUser) {
              markNotificationAsRead(currentUser.uid, id);
            } else {
              setNotificationsList((prev) =>
                prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
              );
            }
          }}
          onMarkAllAsRead={() => {
            if (currentUser) {
              markAllNotificationsAsRead(currentUser.uid, notificationsList);
            } else {
              setNotificationsList((prev) => prev.map((n) => ({ ...n, isRead: true })));
            }
          }}
          onDeleteNotification={(id) => {
            if (currentUser) {
              deleteNotification(currentUser.uid, id);
            } else {
              setNotificationsList((prev) => prev.filter((n) => n.id !== id));
            }
          }}
          onClearAll={() => {
            if (currentUser) {
              clearAllNotifications(currentUser.uid, notificationsList);
            } else {
              setNotificationsList([]);
            }
          }}
          onSelectNotificationAction={(n) => {
            if (n.data && (n.data.customerId || n.data.type)) {
              handleNavigateFromNotification(n.data);
            } else if (n.category === "due_debts") {
              setCurrentTab("overdue");
            } else if (n.category === "debts" || n.category === "payments") {
              setCurrentTab("ledger");
            } else if (n.category === "backup" || n.category === "account") {
              setIsAccountModalOpen(true);
            }
          }}
        />

        {/* Auth Modal for guest users seeking cloud sync */}

        {isAuthModalOpen && (
          <AuthModal
            onSuccess={() => setIsAuthModalOpen(false)}
            onClose={() => setIsAuthModalOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

// Keep the last opened customer and the selected statement for each customer
// while LedgerWrapper is unmounted when the user changes app sections.
interface StoredLedgerSelection {
  lastCustomerId: string | null;
  invoiceByCustomer: Record<string, string | null>;
}

function ledgerSelectionStorageKey(scope: string) {
  return `alhamdulillah:ledger-selection:v1:${scope}`;
}

function readLedgerSelection(scope: string): StoredLedgerSelection {
  try {
    const raw = window.localStorage.getItem(ledgerSelectionStorageKey(scope));
    if (!raw) return { lastCustomerId: null, invoiceByCustomer: {} };
    const parsed = JSON.parse(raw) as Partial<StoredLedgerSelection>;
    return {
      lastCustomerId: typeof parsed.lastCustomerId === "string" ? parsed.lastCustomerId : null,
      invoiceByCustomer: parsed.invoiceByCustomer && typeof parsed.invoiceByCustomer === "object"
        ? parsed.invoiceByCustomer
        : {},
    };
  } catch {
    return { lastCustomerId: null, invoiceByCustomer: {} };
  }
}

function writeLedgerSelection(scope: string, selection: StoredLedgerSelection) {
  try {
    window.localStorage.setItem(ledgerSelectionStorageKey(scope), JSON.stringify(selection));
  } catch {
    // Keep ledger navigation usable if browser storage is unavailable.
  }
}

// LedgerWrapper to handle target selections cleanly when redirecting from other screens
interface LedgerWrapperProps {
  customers: any[];
  products: any[];
  invoices: any[];
  payments: any[];
  settings: any;
  folders?: any[];
  addFolder?: any;
  updateFolder?: any;
  deleteFolder?: any;
  onMoveItems?: any;
  onBulkDelete?: any;
  onBulkRestore?: any;
  onBulkPermanentDelete?: any;
  onEmptyTrash?: any;
  onRestoreAllTrash?: any;
  addInvoice: any;
  updateInvoice: any;
  addPayment: any;
  deleteInvoice: any;
  addCustomer?: any;
  updateCustomer?: any;
  deleteCustomer?: any;
  restoreCustomer?: any;
  permanentDeleteCustomer?: any;
  restoreFolder?: any;
  permanentDeleteFolder?: any;
  onOpenNewCustomerModal: any;
  targetCustomerId: string | null;
  initialLedgerMode?: "vertical" | "accounting";
  targetInvoiceId: string | null;
  selectionStorageScope: string;
  onReturnToCustomerDataTable?: () => void;
  onOpenReturn?: (id:string,lines?:string[])=>void;
  onOpenMovements?: (id:string)=>void;
  commitInvoiceMovements?: (id:string,req:MovementRequest)=>Promise<MovementBatch>;
  movementEditorTarget?:string;
  onMovementEditorOpened?:()=>void;
  clearTargets: () => void;
  changeLogs?: any[];
  isCloudSyncing?: boolean;
  addChangeLog?: any;
  deleteChangeLog?: any;
  clearCustomerChangeLogs?: any;
  revertChangeLogAction?: any;
}

function LedgerWrapper({
  customers,
  products,
  invoices,
  payments,
  settings,
  folders,
  addFolder,
  updateFolder,
  deleteFolder,
  restoreFolder,
  permanentDeleteFolder,
  onMoveItems,
  onBulkDelete,
  onBulkRestore,
  onBulkPermanentDelete,
  onEmptyTrash,
  onRestoreAllTrash,
  addInvoice,
  updateInvoice,
  addPayment,
  deleteInvoice,
  addCustomer,
  updateCustomer,
  deleteCustomer,
  restoreCustomer,
  permanentDeleteCustomer,
  onOpenNewCustomerModal,
  targetCustomerId,
  initialLedgerMode,
  targetInvoiceId,
  selectionStorageScope,
  onReturnToCustomerDataTable,
  onOpenReturn,
  onOpenMovements,
  commitInvoiceMovements,
  movementEditorTarget,
  onMovementEditorOpened,
  clearTargets,
  changeLogs,
  isCloudSyncing,
  addChangeLog,
  deleteChangeLog,
  clearCustomerChangeLogs,
  revertChangeLogAction,
}: LedgerWrapperProps) {
  // LedgerWrapper unmounts when another app section is opened, so restore the
  // last customer and its statement from per-user local storage on re-entry.
  const [internalCustomerId, setInternalCustomerId] = useState<string | null>(() => {
    const saved = readLedgerSelection(selectionStorageScope);
    return targetCustomerId ?? saved.lastCustomerId;
  });
  const [internalInvoiceId, setInternalInvoiceId] = useState<string | null>(() => {
    const saved = readLedgerSelection(selectionStorageScope);
    const customerId = targetCustomerId ?? saved.lastCustomerId;
    return targetInvoiceId ?? (customerId ? saved.invoiceByCustomer[customerId] : null) ?? null;
  });

  const handleSelectedCustomerChange = (customerId: string | null) => {
    const saved = readLedgerSelection(selectionStorageScope);
    const invoiceId = customerId ? saved.invoiceByCustomer[customerId] ?? null : null;
    setInternalCustomerId(customerId);
    setInternalInvoiceId(invoiceId);
    writeLedgerSelection(selectionStorageScope, {
      ...saved,
      lastCustomerId: customerId,
    });
  };

  const handleSelectedInvoiceChange = (invoiceId: string | null, customerId: string | null = internalCustomerId) => {
    setInternalInvoiceId(invoiceId);
    if (!customerId) return;
    const saved = readLedgerSelection(selectionStorageScope);
    writeLedgerSelection(selectionStorageScope, {
      lastCustomerId: customerId,
      invoiceByCustomer: { ...saved.invoiceByCustomer, [customerId]: invoiceId },
    });
  };

  // Apply explicit navigation targets (for example, opening an account from
  // a notification or customer table) while retaining that customer's last list.
  React.useEffect(() => {
    if (targetCustomerId) {
      handleSelectedCustomerChange(targetCustomerId);
    }
    if (targetInvoiceId) {
      handleSelectedInvoiceChange(targetInvoiceId, targetCustomerId ?? internalCustomerId);
    }
    clearTargets();
  }, [targetCustomerId, targetInvoiceId]);

  return (
    <LedgerViewIntercepted
      explicitInvoiceId={targetInvoiceId}
      initialLedgerMode={initialLedgerMode}
      customers={customers}
      products={products}
      invoices={invoices}
      payments={payments}
      settings={settings}
      folders={folders}
      addFolder={addFolder}
      updateFolder={updateFolder}
      deleteFolder={deleteFolder}
      restoreFolder={restoreFolder}
      permanentDeleteFolder={permanentDeleteFolder}
      onMoveItems={onMoveItems}
      onBulkDelete={onBulkDelete}
      onBulkRestore={onBulkRestore}
      onBulkPermanentDelete={onBulkPermanentDelete}
      onEmptyTrash={onEmptyTrash}
      onRestoreAllTrash={onRestoreAllTrash}
      addInvoice={addInvoice}
      updateInvoice={updateInvoice}
      addPayment={addPayment}
      deleteInvoice={deleteInvoice}
      addCustomer={addCustomer}
      updateCustomer={updateCustomer}
      deleteCustomer={deleteCustomer}
      restoreCustomer={restoreCustomer}
      permanentDeleteCustomer={permanentDeleteCustomer}
      onOpenNewCustomerModal={onOpenNewCustomerModal}
      selectedCustomerId={internalCustomerId}
      setSelectedCustomerId={handleSelectedCustomerChange}
      selectedInvoiceId={internalInvoiceId}
      setSelectedInvoiceId={handleSelectedInvoiceChange}
      onReturnToCustomerDataTable={onReturnToCustomerDataTable}
      onOpenReturn={onOpenReturn}
      onOpenMovements={onOpenMovements}
      commitInvoiceMovements={commitInvoiceMovements}
      movementEditorTarget={movementEditorTarget}
      onMovementEditorOpened={onMovementEditorOpened}
      changeLogs={changeLogs}
      isCloudSyncing={isCloudSyncing}
      addChangeLog={addChangeLog}
      deleteChangeLog={deleteChangeLog}
      clearCustomerChangeLogs={clearCustomerChangeLogs}
      revertChangeLogAction={revertChangeLogAction}
    />
  );
}

// Modified LedgerView to allow external state control (lifting selection state safely)
function LedgerViewIntercepted(props: any) {
  return <LedgerView {...props} />;
}
