import BoundDocument from "../studio/BoundDocument";
import {captureKind,invoicePrintSettings} from "../studio/invoiceDesign";
import {output} from "../studio/paint";
import {sale,sheetDoc} from "../studio/model";
import {safeDocumentUrl} from "../lib/documentTemplates";
import {approveCredit} from "../lib/clientAccounts";
import {customerSources} from "../lib/sheetReferences";
import { SheetPicker, SheetName, ReferenceNotice, ReferenceSummaryRow } from "./SheetPicker";
import { inSummary,sheetLineAmount,sheetTotals } from "../lib/sheetReferences";
import { recordReceiptChanges, cashBlockReason, settleCash, leaveCash } from "../lib/receiptHistory";
import { InvoiceSettlements, invoiceSummaryRows, settlementSummary } from "./InvoiceSettlements";
import { InstallmentPlanEditor } from "./InstallmentPlanEditor";
import { AccountingInstallmentSchedule, pinPayments, allocateInstallmentPayments, changeInstallmentBalance, visibleInstallments } from "./AccountingInstallmentSchedule";
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  ShoppingCart,
  Minus,
  Package,
  Search,
  PlusCircle,
  FileText,
  DollarSign,
  Printer,
  Trash2,
  Calendar,
  Phone,
  MapPin,
  ChevronLeft,
  ChevronRight,
  User,
  Plus,
  X,
  Edit,
  Pencil,
  Eye,
  EyeOff,
  Undo2,
  ArrowLeft,
  ArrowRight,
  Home,
  Download,
  LayoutGrid,
  List,
  Folder,
  FolderOpen,
  FolderArchive,
  Sparkles,
  Share2,
  Copy,
  FolderPlus,
  UserPlus,
  MoreVertical,
  Check,
  MoveRight,
  ChevronDown,
  Loader2,
  GripVertical,
  Layers,
  Volume2,
  VolumeX,
  BookMarked,
  Calculator,
  ArrowUp,
  ArrowDown,
  Hash,
  ListOrdered,
  MoveUp,
  MoveDown,
  FolderTree,
  Eraser,
  ClipboardList,
  Type,
  Palette,
  History,
  ScanBarcode,
  ContactRound,
  Pin,
  Star,
  RotateCcw,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Customer, Product, Invoice, Payment, InvoiceItem, SystemSettings, CustomerFolder, CustomerChangeLogItem, AccountingSheetRow, AccountingSheet, AccountingSheetCategory, AccountingInvoiceExtras, AccountingInvoicePaymentEntry, AccountingInvoiceAttachment, AccountingInvoiceInstallmentAgreement } from "../types";
import { printElement, exportElementToPDF } from "../utils/printUtils";
import {
  calculateCumulativeSeparators,
  getArabicDayName,
  getCurrentDateFormatted,
  getCurrentTimeFormatted,
  getTotalPaidFromItems,
  formatInvoiceAccountingText,
} from "../utils/separatorUtils";
import CustomerProfileModal from "./CustomerProfileModal";
import VerticalLedgerSheet from "./VerticalLedgerSheet";
import CustomerChangeLogTable from "./CustomerChangeLogTable";
import DeleteConfirmModal from "./DeleteConfirmModal";
import HierarchicalFolderNav from "./HierarchicalFolderNav";
import FileManagerView from "./FileManagerView";
import BarcodeScannerModal from "./BarcodeScannerModal";
import { auth, db, uploadUserFile } from "../lib/firebase";
import { collection, deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { dispatchPaidAmountNotification } from "../lib/notifications";
import { getCustomerLedgerTotals } from "../lib/debtLedgerSources";
import FormattedNumberInput from "./FormattedNumberInput";
import { formatThousands } from "../utils/numberFormatting";
import { flattenAccountingSheets, getCustomerAccountingCategories, getCustomerAccountingSheets } from "../lib/accountingSheets";

type ProductCartSavedRecord = {
  id: string;
  name: string;
  customerId: string;
  customerName: string;
  ledgerMode: "accounting" | "vertical";
  createdAt: number;
  updatedAt: number;
  quantities: Record<string, number>;
  unitPrices: Record<string, number>;
  totals: Record<string, number>;
  unitDiscounts: Record<string, number>;
  discountTotals: Record<string, number>;
  productSnapshots: Record<string, Product>;
  insertionCount: number;
  lastInsertedAt?: number;
};
type ProductCartCategoryNode = { id: string; path: string; parentPath: string; name: string; order: number };
type ProductCartDisplayMode = "two" | "three" | "four" | "list";
type ProductCartInsertContext = { mode: "accounting"; rowIndex: number; rowId?: string; customerId?: string } | { mode: "vertical"; rowId: string; invoiceId: string; customerId?: string; insertItems: (cartItems: InvoiceItem[]) => boolean };
type AccountingManagerDialog = { kind: "createCategory" | "renameCategory" | "deleteCategory" | "createSheet" | "renameSheet" | "moveSheet" | "deleteSheet"; value: string; targetCategoryId: string };

function AccountPickerDropdown({ anchor, label, onClose, children }: {
  anchor: HTMLButtonElement | null;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    if (!anchor) { closeRef.current(); return; }
    const viewport = window.visualViewport;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const left = viewport?.offsetLeft || 0;
      const top = viewport?.offsetTop || 0;
      const bottom = top + (viewport?.height || window.innerHeight);
      const right = left + (viewport?.width || window.innerWidth);
      const width = Math.min(rect.width, right - left - 16);
      setPosition({ top: rect.bottom + 6, left: Math.max(left + 8, Math.min(rect.left, right - width - 8)), width, maxHeight: Math.max(0, Math.min(480, bottom - rect.bottom - 14)) });
    };
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !anchor.contains(event.target as Node)) closeRef.current();
    };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); anchor.focus({ preventScroll: true }); }
    };
    place();
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", keyboard);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    viewport?.addEventListener("resize", place);
    viewport?.addEventListener("scroll", place);
    const observer = new ResizeObserver(place);
    observer.observe(anchor);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", keyboard);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      viewport?.removeEventListener("resize", place);
      viewport?.removeEventListener("scroll", place);
    };
  }, [anchor]);
  return createPortal(
    <div ref={menuRef} role="region" aria-label={label} dir="rtl" style={position}
      className="fixed z-[190] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl no-print">
      {children}
    </div>, document.body
  );
}

function newPaymentDraft() {
  const now = new Date();
  return {
    amount: "", date: now.toLocaleDateString("sv-SE"), time: now.toTimeString().slice(0, 5),
    method: "", notes: "", installmentId: "", receivedBy: auth.currentUser?.displayName || "",
  };
}

function previewAccountingInstallmentIncrease(rows: AccountingSheetRow[], extras?: AccountingInvoiceExtras) {
  const agreement = extras?.installmentAgreement;
  const { total, discountAmount, netTotal } = sheetTotals(rows, extras);
  if (agreement && total > agreement.invoiceTotal) {
    const financed = Math.round((netTotal - agreement.downPayment) * 100);
    const paid = (extras?.installmentPayments || []).filter(p => !p.cancelledAt).reduce((sum, payment) => sum + Math.round(payment.amount * 100), 0);
    const open = allocateInstallmentPayments(agreement, extras?.installmentPayments || [])
      .filter(item => item.remaining > 0);
    const balance = financed - paid;
    if (!open.length || balance < open.length) {
      return { extras, blocked: true };
    }
    const unit = balance % 100 === 0 && balance >= open.length * 100 ? 100 : 1;
    const share = Math.floor(balance / (open.length * unit)) * unit;
    const amounts = new Map(open.map((item, index) => [
      item.id, index === open.length - 1 ? balance - share * index : share,
    ] as const));
    const installments = agreement.installments.map(item => {
      const updated = open.find(row => row.id === item.id);
      return updated ? { ...item, amount: (updated.allocated + amounts.get(item.id)!) / 100 } : item;
    });
    extras = { ...extras, installmentAgreement: { ...agreement, invoiceTotal: total, discountAmount, netTotal, financedAmount: financed / 100, installments } };
  }
  return { extras, blocked: false };
}

interface LedgerViewProps {
  customers: Customer[];
  products: Product[];
  invoices: Invoice[];
  payments: Payment[];
  settings: SystemSettings;
  addInvoice: (invoice: Omit<Invoice, "id" | "createdAt">) => Invoice;
  updateInvoice: (invoice: Invoice) => Promise<void> | void;
  addPayment: (payment: Omit<Payment, "id" | "createdAt">) => Payment;
  deleteInvoice: (id: string) => void;
  onOpenNewCustomerModal: () => void;
  addCustomer?: (customer: Omit<Customer, "id" | "createdAt">) => Customer;
  updateCustomer?: (customer: Customer) => Promise<void> | void;
  deleteCustomer?: (id: string) => void;
  restoreCustomer?: (id: string) => void;
  permanentDeleteCustomer?: (id: string) => void;
  folders?: CustomerFolder[];
  addFolder?: (folder: Omit<CustomerFolder, "id" | "createdAt"> | CustomerFolder) => CustomerFolder | void;
  updateFolder?: (folder: CustomerFolder) => void;
  deleteFolder?: (folderId: string) => void;
  restoreFolder?: (folderId: string) => void;
  permanentDeleteFolder?: (folderId: string) => void;
  onMoveItems?: (folderIds: string[], customerIds: string[], targetFolderId: string | null) => void;
  onBulkDelete?: (folderIds: string[], customerIds: string[]) => void;
  onBulkRestore?: (folderIds: string[], customerIds: string[]) => void;
  onBulkPermanentDelete?: (folderIds: string[], customerIds: string[]) => void;
  onEmptyTrash?: () => void;
  onRestoreAllTrash?: () => void;
  selectedCustomerId?: string | null;
  setSelectedCustomerId?: (id: string | null) => void;
  selectedInvoiceId?: string | null;
  initialLedgerMode?: "vertical" | "accounting";
  setSelectedInvoiceId?: (id: string | null) => void;
  onReturnToCustomerDataTable?: () => void;
  changeLogs?: CustomerChangeLogItem[];
  isCloudSyncing?: boolean;
  addChangeLog?: (item: Omit<CustomerChangeLogItem, "id" | "timestamp" | "formattedDateTime"> & { id?: string; timestamp?: string; formattedDateTime?: string }) => Promise<CustomerChangeLogItem>;
  deleteChangeLog?: (id: string) => Promise<void>;
  clearCustomerChangeLogs?: (customerId: string, invoiceId?: string) => Promise<void>;
  revertChangeLogAction?: (logItem: CustomerChangeLogItem) => Promise<void>;
  returnToListLabel?: string;
  accountEntityLabel?: string;
  supplierAccountingLists?: boolean;
}

export default function LedgerView({
  customers,
  products,
  invoices,
  payments,
  settings,
  addInvoice,
  updateInvoice,
  addPayment,
  deleteInvoice,
  onOpenNewCustomerModal,
  addCustomer,
  updateCustomer,
  deleteCustomer,
  restoreCustomer,
  permanentDeleteCustomer,
  folders: propFolders,
  addFolder: propAddFolder,
  updateFolder: propUpdateFolder,
  deleteFolder: propDeleteFolder,
  restoreFolder: propRestoreFolder,
  permanentDeleteFolder: propPermanentDeleteFolder,
  onMoveItems: propOnMoveItems,
  onBulkDelete: propOnBulkDelete,
  onBulkRestore: propOnBulkRestore,
  onBulkPermanentDelete: propOnBulkPermanentDelete,
  onEmptyTrash: propOnEmptyTrash,
  onRestoreAllTrash: propOnRestoreAllTrash,
  selectedCustomerId: propSelectedCustomerId,
  setSelectedCustomerId: propSetSelectedCustomerId,
  selectedInvoiceId: propSelectedInvoiceId,
  initialLedgerMode = "vertical",
  setSelectedInvoiceId: propSetSelectedInvoiceId,
  onReturnToCustomerDataTable,
  changeLogs = [],
  isCloudSyncing = false,
  addChangeLog,
  deleteChangeLog,
  clearCustomerChangeLogs,
  revertChangeLogAction,
  returnToListLabel = "العودة إلى سجل الديون",
  accountEntityLabel = "الزبون",
  supplierAccountingLists = false,
}: LedgerViewProps) {
  const [profileCustomerId, setProfileCustomerId] = useState<string | null>(null);
  const [localCustomerId, setLocalCustomerId] = useState<string | null>(null);
  const [localInvoiceId, setLocalInvoiceId] = useState<string | null>(null);

  const selectedCustomerId = propSelectedCustomerId !== undefined ? propSelectedCustomerId : localCustomerId;
  const setSelectedCustomerId = propSetSelectedCustomerId !== undefined ? propSetSelectedCustomerId : setLocalCustomerId;

  const selectedInvoiceId = propSelectedInvoiceId !== undefined ? propSelectedInvoiceId : localInvoiceId;
  const setSelectedInvoiceId = propSetSelectedInvoiceId !== undefined ? propSetSelectedInvoiceId : setLocalInvoiceId;

  // Active folder within the Debt Register (سجل الديون)
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [isAddingInvoice, setIsAddingInvoice] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [isRecordingPayment, setIsRecordingPayment] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [accountingRowDraft, setAccountingRowDraft] = useState({ details: "", quantity: "1", unit: "قطعة", unitPrice: "" });
  const [accountingDraftRows, setAccountingDraftRows] = useState<AccountingSheetRow[]>([]);
  const [activeAccountingSheetId, setActiveAccountingSheetId] = useState("");
  const [accountingSheetSelectionReady, setAccountingSheetSelectionReady] = useState(false);
  const [activeAccountingCategoryId, setActiveAccountingCategoryId] = useState("");
  const [accountingCategoryMenuOpen, setAccountingCategoryMenuOpen] = useState(false);
  const [accountingSheetMenuOpen, setAccountingSheetMenuOpen] = useState(false);
  const [supplierAccountingManagerOpen, setSupplierAccountingManagerOpen] = useState(false);
  const [supplierAccountingActionMenu, setSupplierAccountingActionMenu] = useState<string | null>(null);
  const [supplierAccountingPicker, setSupplierAccountingPicker] = useState<"category" | "sheet" | null>(null);
  const [expandedSupplierAccountingCategories, setExpandedSupplierAccountingCategories] = useState<string[]>(["__uncategorized__"]);
  const [accountingManagerDialog, setAccountingManagerDialog] = useState<AccountingManagerDialog | null>(null);
  const verticalCategoryButtonRef = useRef<HTMLButtonElement>(null);
  const verticalStatementButtonRef = useRef<HTMLButtonElement>(null);
  const accountingCategoryButtonRef = useRef<HTMLButtonElement>(null);
  const accountingSheetButtonRef = useRef<HTMLButtonElement>(null);
  const [verticalLedgerPicker, setVerticalLedgerPicker] = useState<"category" | "statement" | null>(null);
  const [verticalLedgerManagerOpen, setVerticalLedgerManagerOpen] = useState(false);
  const [verticalCategoryDraft, setVerticalCategoryDraft] = useState("");
  const [verticalCategoryEditingId, setVerticalCategoryEditingId] = useState<string | null>(null);
  const [verticalCategoryFormOpen, setVerticalCategoryFormOpen] = useState(false);
  const [verticalLedgerActionMenu, setVerticalLedgerActionMenu] = useState<string | null>(null);
  const [verticalLedgerExpandedCategories, setVerticalLedgerExpandedCategories] = useState<string[]>(["__uncategorized__"]);
  const [verticalStatementEditingId, setVerticalStatementEditingId] = useState<string | null>(null);
  const [verticalStatementNameDraft, setVerticalStatementNameDraft] = useState("");
  const [verticalDeleteConfirmId, setVerticalDeleteConfirmId] = useState<string | null>(null);
  const [activeVerticalCategoryId, setActiveVerticalCategoryId] = useState("__uncategorized__");
  const legacyCategoryMigrationInFlightRef = useRef(new Set<string>());
  const accountingDraftRowsRef = useRef<AccountingSheetRow[]>(accountingDraftRows);
  accountingDraftRowsRef.current = accountingDraftRows;
  const [accountingRowsDirty, setAccountingRowsDirty] = useState(false);
  const [editingAccountingRowId, setEditingAccountingRowId] = useState<string | null>(null);
  const [accountingSheetMode, setAccountingSheetMode] = useState<"view" | "edit">("view");
  const [accountingInvoiceExtraTab, setAccountingInvoiceExtraTab] = useState<"payment" | "return" | "delivery" | "representative" | "installments" | "reminder" | "discount" | "notes" | "attachments">("payment");
  const [accountingInvoiceExtrasDraft, setAccountingInvoiceExtrasDraft] = useState<AccountingInvoiceExtras>({ installmentPayments: [], attachments: [], discountMode: "amount", discountValue: 0 });
  const [savedAccountingExtras, setSavedAccountingExtras] = useState(accountingInvoiceExtrasDraft);
  const accountingExtrasDirty = JSON.stringify(accountingInvoiceExtrasDraft) !== JSON.stringify(savedAccountingExtras);
  const installmentPreview = previewAccountingInstallmentIncrease(accountingDraftRows, accountingInvoiceExtrasDraft);
  const displayedInstallmentAgreement = installmentPreview.extras?.installmentAgreement;
  const [accountingInvoicePaymentDraft, setAccountingInvoicePaymentDraft] = useState(newPaymentDraft);
  const paymentDialog = useRef<HTMLDialogElement>(null);
  const [paymentError, setPaymentError] = useState("");
  const installmentRows = displayedInstallmentAgreement
    ? visibleInstallments(allocateInstallmentPayments(displayedInstallmentAgreement, accountingInvoiceExtrasDraft.installmentPayments || [])) : [];
  const selectedInstallmentIndex = installmentRows.findIndex(row => row.id === accountingInvoicePaymentDraft.installmentId);
  const selectedInstallment = installmentRows[selectedInstallmentIndex];
  const enteredInstallmentAmount = Number(accountingInvoicePaymentDraft.amount);
  const remainingOnSelected = Math.round(((selectedInstallment?.remaining ?? 0) - enteredInstallmentAmount) * 100) / 100;
  const adjustmentAvailable = !installmentPreview.blocked &&
    displayedInstallmentAgreement === accountingInvoiceExtrasDraft.installmentAgreement;
  const [isInstallmentAgreementFormOpen, setIsInstallmentAgreementFormOpen] = useState(false);
  const [isSavingAccountingInvoiceExtras, setIsSavingAccountingInvoiceExtras] = useState(false);
  const [isUploadingAccountingInvoiceAttachment, setIsUploadingAccountingInvoiceAttachment] = useState(false);
  const [accountingFontSize, setAccountingFontSize] = useState(13);
  const [requestedAccountingTab, setAccountingToolbarTab] = useState<"font" | "add" | "delete" | "move" | "page" | "favorites">("font");
  const [accountingFontColor, setAccountingFontColor] = useState("#111827");
  const [accountingFontBold, setAccountingFontBold] = useState(true);
  const [accountingFontItalic, setAccountingFontItalic] = useState(false);
  const [accountingFontUnderline, setAccountingFontUnderline] = useState(false);
  const [accountingFontStrike, setAccountingFontStrike] = useState(false);
  const [accountingRowFontSize, setAccountingRowFontSize] = useState(13);
  const [accountingRowFontColor, setAccountingRowFontColor] = useState("#111827");
  const [accountingRowFontBold, setAccountingRowFontBold] = useState(true);
  const [accountingRowFontItalic, setAccountingRowFontItalic] = useState(false);
  const [accountingRowFontUnderline, setAccountingRowFontUnderline] = useState(false);
  const [accountingRowFontStrike, setAccountingRowFontStrike] = useState(false);
  const [accountingToolbarFavorites, setAccountingToolbarFavorites] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem("accounting_sheet_favorites") || '["bold","addBelow","moveUp","italic","underline","strike","cart"]'); } catch { return ["bold","addBelow","moveUp","italic","underline","strike","cart"]; } });
  const [showAccountingFavoritesEditor, setShowAccountingFavoritesEditor] = useState(false);
  const [accountingFavoritesDraft, setAccountingFavoritesDraft] = useState<string[]>([]);
  useEffect(() => { try { localStorage.setItem("accounting_sheet_favorites", JSON.stringify(accountingToolbarFavorites)); } catch {} }, [accountingToolbarFavorites]);
  const [accountingBgColor, setAccountingBgColor] = useState(() => { try { return localStorage.getItem("accounting_sheet_bg_color") || "#ffffff"; } catch { return "#ffffff"; } });
  const [accountingSelectedRow, setAccountingSelectedRow] = useState(0);
  const [accountingCursorSelected, setAccountingCursorSelected] = useState(false);
  const [accountingSelectionMode, setAccountingSelectionMode] = useState(false);
  const [accountingSelectedRowIds, setAccountingSelectedRowIds] = useState<string[]>([]);
  const selectedLine = accountingDraftRows[accountingSelectedRow];
  const summarySelected = !accountingSelectionMode && !!selectedLine && inSummary(selectedLine);
  const restrictItemTools = accountingSelectionMode || summarySelected;
  const accountingToolbarTab = summarySelected && requestedAccountingTab !== "delete" ? "font" : requestedAccountingTab;
  const selectSummaryLine = (index: number) => {
    exitAccountingSelectionMode();
    setAccountingSelectedRow(index);
    setAccountingCursorSelected(true);
    if (!summarySelected || accountingSelectedRow !== index) setAccountingToolbarTab("font");
  };
  const deselectSummaryLine = () => {
    setAccountingSelectedRow(accountingDraftRows.findIndex(row => !inSummary(row)));
    setAccountingCursorSelected(false);
    setAccountingToolbarTab("font");
  };
  useLayoutEffect(() => {
    if (accountingSelectionMode) return;
    setAccountingRowFontSize(selectedLine?.rowFontSize ?? 13);
    setAccountingRowFontColor(selectedLine?.rowFontColor ?? "#111827");
    setAccountingRowFontBold(selectedLine?.rowFontBold ?? true);
    setAccountingRowFontItalic(selectedLine?.rowFontItalic ?? false);
    setAccountingRowFontUnderline(selectedLine?.rowFontUnderline ?? false);
    setAccountingRowFontStrike(selectedLine?.rowFontStrike ?? false);
  }, [accountingSelectionMode, selectedLine?.id, selectedLine?.rowFontSize, selectedLine?.rowFontColor, selectedLine?.rowFontBold, selectedLine?.rowFontItalic, selectedLine?.rowFontUnderline, selectedLine?.rowFontStrike]);
  const accountingLongPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accountingLongPressTriggered = useRef(false);
  const startAccountingRowLongPress = (rowId: string) => {
    if (accountingSheetMode !== "edit" || accountingSelectionMode) return;
    if (accountingLongPressTimer.current) clearTimeout(accountingLongPressTimer.current);
    accountingLongPressTriggered.current = false;
    accountingLongPressTimer.current = setTimeout(() => {
      accountingLongPressTriggered.current = true;
      const rowIndex = accountingDraftRows.findIndex((row) => row.id === rowId);
      if (rowIndex >= 0) setAccountingSelectedRow(rowIndex);
      setAccountingSelectionMode(true);
      setAccountingSelectedRowIds([rowId]);
      setAccountingToolbarTab("font");
      accountingLongPressTimer.current = null;
    }, 550);
  };
  const clearAccountingRowLongPress = () => {
    if (accountingLongPressTimer.current) {
      clearTimeout(accountingLongPressTimer.current);
      accountingLongPressTimer.current = null;
    }
  };
  const exitAccountingSelectionMode = () => {
    clearAccountingRowLongPress();
    setAccountingSelectionMode(false);
    setAccountingSelectedRowIds([]);
    accountingLongPressTriggered.current = false;
  };
  const toggleAccountingSelectedRow = (rowId: string) => {
    setAccountingSelectedRowIds((previous) => previous.includes(rowId) ? previous.filter((id) => id !== rowId) : [...previous, rowId]);
  };
  useEffect(() => {
    if (accountingSheetMode !== "edit" && accountingSelectionMode) {
      setAccountingSelectionMode(false);
      setAccountingSelectedRowIds([]);
      clearAccountingRowLongPress();
      accountingLongPressTriggered.current = false;
    }
    return () => clearAccountingRowLongPress();
  }, [accountingSheetMode, accountingSelectionMode]);
  const [isAccountingChangeLogOpen, setIsAccountingChangeLogOpen] = useState(false);
  const [productCartInsertContext, setProductCartInsertContext] = useState<ProductCartInsertContext | null>(null);
  const [isAccountingPrinting, setIsAccountingPrinting] = useState(false);
  const [isAccountingExportingPDF, setIsAccountingExportingPDF] = useState(false);

  // Product cart used to add existing inventory items directly to a customer ledger.
  const [isProductCartOpen, setIsProductCartOpen] = useState(false);
  const [showProductCartScanner, setShowProductCartScanner] = useState(false);
  const [productCartSearch, setProductCartSearch] = useState("");
  const [productCartCategory, setProductCartCategory] = useState("الكل");
  const [productCartCategoryTreeOpen, setProductCartCategoryTreeOpen] = useState(false);
  const [expandedProductCartCategoryPaths, setExpandedProductCartCategoryPaths] = useState<Set<string>>(() => new Set());
  const [productCartDisplayMode, setProductCartDisplayMode] = useState<ProductCartDisplayMode>(() => {
    try {
      const saved = localStorage.getItem("product_cart_display_mode");
      return saved === "two" || saved === "three" || saved === "list" ? saved : "four";
    } catch { return "four"; }
  });
  const [productCartCategoryNodes, setProductCartCategoryNodes] = useState<ProductCartCategoryNode[]>(() => {
    try {
      const userId = auth.currentUser?.uid;
      const key = userId ? `acc_u_${userId}_product_categories` : "acc_guest_product_categories";
      const saved = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(saved) ? saved.filter(node => node && typeof node.path === "string") : [];
    } catch { return []; }
  });
  const [productCartCategoryVisibleLimits, setProductCartCategoryVisibleLimits] = useState<Record<string, number>>({});
  const [productCartQuantities, setProductCartQuantities] = useState<Record<string, number>>({});
  const [productCartStage, setProductCartStage] = useState<"select" | "review">("select");
  const [productCartUnitPrices, setProductCartUnitPrices] = useState<Record<string, number>>({});
  const [productCartTotals, setProductCartTotals] = useState<Record<string, number>>({});
  const [productCartUnitDiscounts, setProductCartUnitDiscounts] = useState<Record<string, number>>({});
  const [productCartDiscountTotals, setProductCartDiscountTotals] = useState<Record<string, number>>({});
  const [productCartProductSnapshots, setProductCartProductSnapshots] = useState<Record<string, Product>>({});
  const [productCartValuesHidden, setProductCartValuesHidden] = useState(false);
  const [productCartHeadersHidden, setProductCartHeadersHidden] = useState(false);
  type CartReviewSnapshot = {
    quantities: Record<string, number>;
    unitPrices: Record<string, number>;
    totals: Record<string, number>;
    unitDiscounts: Record<string, number>;
    discountTotals: Record<string, number>;
  };
  const productCartEditHistory = useRef<{ entries: CartReviewSnapshot[]; index: number }>({ entries: [], index: -1 });
  const [productCartHistoryVersion, setProductCartHistoryVersion] = useState(0);

  useEffect(() => {
    if (!isProductCartOpen || productCartStage !== "review") {
      productCartEditHistory.current = { entries: [], index: -1 };
      return;
    }
    const snapshot: CartReviewSnapshot = {
      quantities: productCartQuantities,
      unitPrices: productCartUnitPrices,
      totals: productCartTotals,
      unitDiscounts: productCartUnitDiscounts,
      discountTotals: productCartDiscountTotals,
    };
    const history = productCartEditHistory.current;
    if (history.index < 0) {
      productCartEditHistory.current = { entries: [snapshot], index: 0 };
      setProductCartHistoryVersion(version => version + 1);
      return;
    }
    if (JSON.stringify(history.entries[history.index]) === JSON.stringify(snapshot)) return;
    const entries = [...history.entries.slice(0, history.index + 1), snapshot].slice(-100);
    productCartEditHistory.current = { entries, index: entries.length - 1 };
    setProductCartHistoryVersion(version => version + 1);
  }, [isProductCartOpen, productCartStage, productCartQuantities, productCartUnitPrices, productCartTotals, productCartUnitDiscounts, productCartDiscountTotals]);
  const [productCartRecords, setProductCartRecords] = useState<ProductCartSavedRecord[]>([]);
  const [activeProductCartRecordId, setActiveProductCartRecordId] = useState<string | null>(null);
  const [showProductCartHistory, setShowProductCartHistory] = useState(false);
  const [renamingProductCartRecordId, setRenamingProductCartRecordId] = useState<string | null>(null);
  const [productCartRecordNameDraft, setProductCartRecordNameDraft] = useState("");
  const [isAddingCartItems, setIsAddingCartItems] = useState(false);
  const [isSavingProductCartRecord, setIsSavingProductCartRecord] = useState(false);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId) {
      setProductCartRecords([]);
      return;
    }
    return onSnapshot(
      collection(db, "users", userId, "productCartRecords"),
      (snapshot) => setProductCartRecords(snapshot.docs.map((savedDoc) => ({ ...(savedDoc.data() as Omit<ProductCartSavedRecord, "id">), id: savedDoc.id } as ProductCartSavedRecord))
        .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0))),
      (error) => console.error("Unable to load product cart records:", error)
    );
  }, [auth.currentUser?.uid]);

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    const storageKey = userId ? `acc_u_${userId}_product_categories` : "acc_guest_product_categories";
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      setProductCartCategoryNodes(Array.isArray(saved) ? saved.filter(node => node && typeof node.path === "string") : []);
    } catch { setProductCartCategoryNodes([]); }
    if (!userId) return;
    return onSnapshot(collection(db, "users", userId, "productCategories"), snapshot => {
      const nodes = snapshot.docs
        .map(item => ({ id: item.id, ...(item.data() as Omit<ProductCartCategoryNode, "id">) }))
        .filter(node => typeof node.path === "string" && node.path.trim())
        .sort((a, b) => a.path.localeCompare(b.path, "ar", { numeric: true }));
      setProductCartCategoryNodes(nodes);
      try { localStorage.setItem(storageKey, JSON.stringify(nodes)); } catch {}
    }, error => console.error("Unable to load product categories for the cart:", error));
  }, [auth.currentUser?.uid]);

  // New Invoice Form State
  const [newInvDate, setNewInvDate] = useState(new Date().toISOString().split("T")[0]);
  const [newInvDueDate, setNewInvDueDate] = useState<string>("");
  const [newInvNumber, setNewInvNumber] = useState(`INV-${Date.now().toString().slice(-6)}`);
  const [newInvItems, setNewInvItems] = useState<Omit<InvoiceItem, "id" | "total">[]>(
    Array.from({ length: 12 }, () => ({ details: "", quantity: 1, unitPrice: 0 }))
  );
  const [newInvPaidAmount, setNewInvPaidAmount] = useState<number>(0);
  const [newInvNotes, setNewInvNotes] = useState("");
  const [newInvEmployee, setNewInvEmployee] = useState("");
  const [newInvSignature, setNewInvSignature] = useState("موقع إلكترونياً");

  // New Payment Form State
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payDate, setPayDate] = useState(new Date().toISOString().split("T")[0]);
  const [payMethod, setPayMethod] = useState("نقدي");
  const [payNotes, setPayNotes] = useState("");

  // Mode: "vertical" (traditional ledger sheet matching user photo) or "formal" (classic A4 invoice)
  const [ledgerDisplayMode, setLedgerDisplayMode] = useState<"vertical" | "formal" | "accounting">(initialLedgerMode);
  const accountingListManagementEnabled = supplierAccountingLists || accountEntityLabel === "الزبون";
  const accountingEntityName = accountEntityLabel === "المورد" ? "المورد" : "الزبون";
  useEffect(() => {
    if (ledgerDisplayMode !== "accounting") setSupplierAccountingManagerOpen(false);
  }, [ledgerDisplayMode]);
  useEffect(() => {
    if (!accountingListManagementEnabled || !activeAccountingCategoryId) return;
    setExpandedSupplierAccountingCategories(current => current.includes(activeAccountingCategoryId) ? current : [...current, activeAccountingCategoryId]);
  }, [accountingListManagementEnabled, activeAccountingCategoryId]);

  // Debt Customer Names View Mode: "grid" | "list" | "large_icons" | "small_icons"
  const [customerViewMode, setCustomerViewMode] = useState<"grid" | "list" | "large_icons" | "small_icons">(() => {
    try {
      return (localStorage.getItem("ledger_customer_view_mode") as any) || "grid";
    } catch {
      return "grid";
    }
  });

  const [isCustomerDeleteConfirmOpen, setIsCustomerDeleteConfirmOpen] = useState(false);

  const handleSetCustomerViewMode = (mode: "grid" | "list" | "large_icons" | "small_icons") => {
    setCustomerViewMode(mode);
    try {
      localStorage.setItem("ledger_customer_view_mode", mode);
    } catch {}
  };

  // --- FOLDERS & GROUPING SYSTEM ---
  const DEFAULT_FOLDERS: CustomerFolder[] = [
    { id: "folder-regular", name: "زبائن دائميين", color: "emerald", createdAt: "2026-01-01" },
    { id: "folder-wholesale", name: "تجار جملة", color: "amber", createdAt: "2026-01-01" },
    { id: "folder-installments", name: "أقساط شهرية", color: "purple", createdAt: "2026-01-01" },
  ];

  const [internalFolders, setInternalFolders] = useState<CustomerFolder[]>(() => {
    return DEFAULT_FOLDERS;
  });

  const folders = propFolders !== undefined ? propFolders : internalFolders;

  const handleAddFolder = (folder: Omit<CustomerFolder, "id" | "createdAt"> | CustomerFolder) => {
    if (propAddFolder) return propAddFolder(folder);
    const newF: CustomerFolder = {
      ...folder,
      id: "id" in folder && folder.id ? folder.id : `folder-${Date.now()}`,
      createdAt: "createdAt" in folder && folder.createdAt ? folder.createdAt : new Date().toISOString(),
      parentId: folder.parentId || null,
    };
    const updated = [...internalFolders, newF];
    setInternalFolders(updated);
    return newF;
  };

  const handleUpdateFolder = (folder: CustomerFolder) => {
    if (propUpdateFolder) return propUpdateFolder(folder);
    const updated = internalFolders.map((f) => (f.id === folder.id ? folder : f));
    setInternalFolders(updated);
  };

  const handleDeleteFolder = (fId: string) => {
    if (propDeleteFolder) return propDeleteFolder(fId);
    const updated = internalFolders.map((f) => (f.id === fId ? { ...f, isDeleted: true, deletedAt: new Date().toISOString() } : f));
    setInternalFolders(updated);
  };

  const handleRestoreFolder = (fId: string) => {
    if (propRestoreFolder) return propRestoreFolder(fId);
    const updated = internalFolders.map((f) => (f.id === fId ? { ...f, isDeleted: false, deletedAt: undefined } : f));
    setInternalFolders(updated);
  };

  const handlePermanentDeleteFolder = (fId: string) => {
    if (propPermanentDeleteFolder) return propPermanentDeleteFolder(fId);
    const updated = internalFolders.filter((f) => f.id !== fId);
    setInternalFolders(updated);
  };

  const handleRestoreCustomer = (cId: string) => {
    if (restoreCustomer) return restoreCustomer(cId);
  };

  const handlePermanentDeleteCustomer = (cId: string) => {
    if (permanentDeleteCustomer) return permanentDeleteCustomer(cId);
  };

  const handleBulkRestore = (folderIds: string[], customerIds: string[]) => {
    if (propOnBulkRestore) return propOnBulkRestore(folderIds, customerIds);
    folderIds.forEach(handleRestoreFolder);
    customerIds.forEach(handleRestoreCustomer);
  };

  const handleBulkPermanentDelete = (folderIds: string[], customerIds: string[]) => {
    if (propOnBulkPermanentDelete) return propOnBulkPermanentDelete(folderIds, customerIds);
    folderIds.forEach(handlePermanentDeleteFolder);
    customerIds.forEach(handlePermanentDeleteCustomer);
  };

  const handleMoveItems = (folderIds: string[], customerIds: string[], targetFolderId: string | null) => {
    if (propOnMoveItems) {
      propOnMoveItems(folderIds, customerIds, targetFolderId);
      return;
    }
    folderIds.forEach((fId) => {
      const f = folders.find((x) => x.id === fId);
      if (f) handleUpdateFolder({ ...f, parentId: targetFolderId });
    });
    customerIds.forEach((cId) => {
      const c = customers.find((x) => x.id === cId);
      if (c && updateCustomer) updateCustomer({ ...c, folderId: targetFolderId || undefined });
    });
  };

  const handleBulkDelete = (folderIds: string[], customerIds: string[]) => {
    if (propOnBulkDelete) {
      propOnBulkDelete(folderIds, customerIds);
      return;
    }
    folderIds.forEach((fId) => handleDeleteFolder(fId));
    customerIds.forEach((cId) => {
      if (deleteCustomer) deleteCustomer(cId);
    });
  };

  const saveFolders = (newFolders: CustomerFolder[]) => {
    setInternalFolders(newFolders);
  };

  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [folderLayoutMode, setFolderLayoutMode] = useState<"tabs" | "boxes" | "tree">(() => {
    try {
      return (localStorage.getItem("acc_folder_layout_mode") as "tabs" | "boxes" | "tree") || "boxes";
    } catch {
      return "boxes";
    }
  });

  // Drag-and-Drop Reorder State for Folders
  const [draggedFolderIndex, setDraggedFolderIndex] = useState<number | null>(null);
  const [dragOverFolderIndex, setDragOverFolderIndex] = useState<number | null>(null);

  const handleReorderFolder = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= folders.length ||
      toIndex >= folders.length
    ) {
      return;
    }
    const updated = [...folders];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    saveFolders(updated);
    showToast(`تم حفظ ترتيب الحافظات: "${moved.name}"`);
  };

  // Page Navigation & 3D Page Flip Animation State
  const [currentLedgerPage, setCurrentLedgerPage] = useState<number>(1);
  const [pageFlipDirection, setPageFlipDirection] = useState<"next" | "prev">("next");
  const [pageViewMode, setPageViewMode] = useState<"flip" | "all">("flip");
  const [isPageFlipping, setIsPageFlipping] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Synthesize a realistic, soft paper flip sound using pure Web Audio API
  const playPaperFlipSound = () => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const duration = 0.12;
      const bufferSize = Math.floor(ctx.sampleRate * duration);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const decay = Math.exp(-i / (bufferSize * 0.25));
        data[i] = (Math.random() * 2 - 1) * decay * 0.16;
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(850, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + duration);
      filter.Q.value = 1.0;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      noise.start();
    } catch {
      // AudioContext blocked or not supported, ignore gracefully
    }
  };

  // Reset page to 1 whenever invoice changes
  useEffect(() => {
    setCurrentLedgerPage(1);
  }, [selectedInvoiceId]);

  const handleNextPage = (totalPages: number) => {
    if (currentLedgerPage >= totalPages) return;
    setPageFlipDirection("next");
    setIsPageFlipping(true);
    playPaperFlipSound();
    setCurrentLedgerPage((p) => Math.min(totalPages, p + 1));
    setTimeout(() => setIsPageFlipping(false), 450);
  };

  const handlePrevPage = () => {
    if (currentLedgerPage <= 1) return;
    setPageFlipDirection("prev");
    setIsPageFlipping(true);
    playPaperFlipSound();
    setCurrentLedgerPage((p) => Math.max(1, p - 1));
    setTimeout(() => setIsPageFlipping(false), 450);
  };

  const handleGoToPage = (pageNum: number) => {
    if (pageNum === currentLedgerPage) return;
    setPageFlipDirection(pageNum > currentLedgerPage ? "next" : "prev");
    setIsPageFlipping(true);
    playPaperFlipSound();
    setCurrentLedgerPage(pageNum);
    setTimeout(() => setIsPageFlipping(false), 450);
  };

  // Top Action Dropdown
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);

  // Modals
  const [isAddCustomerModalOpen, setIsAddCustomerModalOpen] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [newCustAddress, setNewCustAddress] = useState("");
  const [newCustFolderId, setNewCustFolderId] = useState("all");

  const [isAddFolderModalOpen, setIsAddFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [newFolderColor, setNewFolderColor] = useState("amber");
  const [newFolderParentId, setNewFolderParentId] = useState<string | null>(null);

  // Rename modal: { isOpen: boolean; type: "customer" | "folder"; id: string; currentName: string; }
  const [renameModal, setRenameModal] = useState<{
    isOpen: boolean;
    type: "customer" | "folder";
    id: string;
    currentName: string;
  } | null>(null);
  const [renameInputVal, setRenameInputVal] = useState("");

  // Move Customer modal: { isOpen: boolean; customer: Customer | null; targetFolderId: string }
  const [moveModal, setMoveModal] = useState<{
    isOpen: boolean;
    customer: Customer | null;
    targetFolderId: string;
  } | null>(null);

  // Share modal: { isOpen: boolean; title: string; text: string; phone?: string }
  const [shareModal, setShareModal] = useState<{
    isOpen: boolean;
    title: string;
    text: string;
    phone?: string;
  } | null>(null);

  // Sequence modal: { isOpen: boolean; customer: Customer | null; currentSeq: number; totalInFolder: number; folderName: string; targetSeq: number }
  const [sequenceModal, setSequenceModal] = useState<{
    isOpen: boolean;
    customer: Customer | null;
    currentSeq: number;
    totalInFolder: number;
    folderName: string;
    targetSeq: number;
  } | null>(null);

  // Active per-item dropdown menus
  const [activeCustomerMenuId, setActiveCustomerMenuId] = useState<string | null>(null);
  const [activeFolderMenuId, setActiveFolderMenuId] = useState<string | null>(null);
  const [folderOptionsModal, setFolderOptionsModal] = useState<CustomerFolder | null>(null);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2500);
  };

  // Close menus on click outside
  React.useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("#header-actions-dropdown-container")) {
        setIsHeaderMenuOpen(false);
      }
      if (!target.closest(".customer-menu-container")) {
        setActiveCustomerMenuId(null);
      }
      if (!target.closest(".folder-menu-container")) {
        setActiveFolderMenuId(null);
      }
    };
    document.addEventListener("click", handleDocumentClick);
    return () => document.removeEventListener("click", handleDocumentClick);
  }, []);

  // Action Handlers
  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustName.trim()) return;
    const targetFolderId = newCustFolderId !== "all" ? newCustFolderId : undefined;
    const debtorsInFolder = customers.filter((c) => (c.folderId || undefined) === targetFolderId);
    const nextSeq = debtorsInFolder.length + 1;

    const newCustomerPayload = {
      name: newCustName.trim(),
      phone: newCustPhone.trim() || "07700000000",
      address: newCustAddress.trim() || undefined,
      folderId: targetFolderId,
      sequence: nextSeq,
    };

    if (addCustomer) {
      const created = addCustomer(newCustomerPayload);
      setIsAddCustomerModalOpen(false);
      setNewCustName("");
      setNewCustPhone("");
      setNewCustAddress("");
      showToast(`تمت إضافة الزبون "${created.name}" بحساب فارغ وجاهز لإدخال البيانات!`);
      setSelectedCustomerId(created.id);
    } else {
      onOpenNewCustomerModal();
    }
  };

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const newFolder: CustomerFolder = {
      id: `folder-${Date.now()}`,
      name: newFolderName.trim(),
      color: newFolderColor || "amber",
      createdAt: new Date().toISOString(),
      parentId: newFolderParentId || null,
    };
    saveFolders([...folders, newFolder]);
    setNewFolderName("");
    setNewFolderParentId(null);
    setIsAddFolderModalOpen(false);
    setSelectedFolderId(newFolder.id);
    showToast(`تم إنشاء المجلد "${newFolder.name}" بنجاح!`);
  };

  const openRenameModal = (type: "customer" | "folder", id: string, currentName: string) => {
    setRenameModal({
      isOpen: true,
      type,
      id,
      currentName,
    });
    setRenameInputVal(currentName);
  };

  const handleRenameCustomer = (custId: string, newName: string) => {
    if (!newName.trim()) return;
    const target = customers.find((c) => c.id === custId);
    if (!target) return;
    const updated = { ...target, name: newName.trim() };
    if (updateCustomer) {
      updateCustomer(updated);
      showToast(`تمت إعادة تسمية الزبون إلى "${newName.trim()}"`);
    }
  };

  const handleRenameFolder = (folderId: string, newName: string) => {
    if (!newName.trim()) return;
    const targetF = folders.find((f) => f.id === folderId);
    if (targetF) {
      handleUpdateFolder({ ...targetF, name: newName.trim() });
    }
    showToast(`تمت إعادة تسمية المجلد إلى "${newName.trim()}"`);
  };

  const handleMoveCustomer = (custId: string, targetFolderId: string) => {
    const target = customers.find((c) => c.id === custId);
    if (!target) return;
    const destFolderId = targetFolderId === "none" ? undefined : targetFolderId;
    const debtorsInDestFolder = customers.filter(
      (c) => (c.folderId || undefined) === destFolderId && c.id !== custId
    );
    const nextSeq = debtorsInDestFolder.length + 1;

    const updated = { ...target, folderId: destFolderId, sequence: nextSeq };
    if (updateCustomer) {
      updateCustomer(updated);
      const folderObj = folders.find((f) => f.id === targetFolderId);
      showToast(`تم نقل الزبون "${target.name}" إلى ${folderObj ? folderObj.name : "بدون حافظة"} بالتسلسل #${nextSeq}`);
    }
  };

  const handleCopyText = (text: string, label: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    showToast(`تم نسخ ${label}: "${text}"`);
  };

  const handleShareCustomer = (c: Customer) => {
    const stats = getCustomerStats(c.id);
    const text = `📄 كشف حساب زبون - ${settings.companyName || "محلات العاشق للكهربائيات"}
الاسم: ${c.name}
الهاتف: ${c.phone}
الموقع: ${c.address || "غير محدد"}
--------------------------
عدد القوائم: ${stats.invoiceCount}
إجمالي الديون: ${formatThousands(stats.totalDebts)} ${settings.currency}
إجمالي المسدد: ${formatThousands(stats.totalPaid)} ${settings.currency}
المطلوب المتبقي: ${formatThousands(stats.totalRemaining)} ${settings.currency}
--------------------------
تاريخ التقرير: ${new Date().toLocaleDateString("ar-SA")}`;

    setShareModal({
      isOpen: true,
      title: `مشاركة كشف حساب: ${c.name}`,
      text,
      phone: c.phone,
    });
  };

  const handleShareFolder = (folder: CustomerFolder) => {
    const folderCustomers = customers.filter((c) =>
      folder.id === "all" ? true : c.folderId === folder.id
    );
    let totalRemaining = 0;
    let totalDebts = 0;
    folderCustomers.forEach((c) => {
      const s = getCustomerStats(c.id);
      totalRemaining += s.totalRemaining;
      totalDebts += s.totalDebts;
    });

    const text = `📁 تقرير مجلد [${folder.name}] - ${settings.companyName || "محلات العاشق للكهربائيات"}
عدد الزبائن: ${folderCustomers.length}
إجمالي الديون: ${formatThousands(totalDebts)} ${settings.currency}
إجمالي المطلوب المتبقي: ${formatThousands(totalRemaining)} ${settings.currency}
--------------------------
قائمة الزبائن:
${folderCustomers
  .map((c) => {
    const s = getCustomerStats(c.id);
    return `• ${c.name} (${c.phone}): مطلوب ${formatThousands(s.totalRemaining)} ${settings.currency}`;
  })
  .join("\n")}
--------------------------
تاريخ التقرير: ${new Date().toLocaleDateString("ar-SA")}`;

    setShareModal({
      isOpen: true,
      title: `مشاركة تقرير مجلد: ${folder.name}`,
      text,
      phone: "",
    });
  };

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId && !c.isDeleted);
  const statementDefault=React.useMemo(()=>captureKind(settings,"statement")??(accountEntityLabel==="المورد"?captureKind(settings,"purchases"):null),[settings,accountEntityLabel]);
  const sheetDefault=React.useMemo(()=>captureKind(settings,"sheets"),[settings]);
  const currentAccountingSheets = selectedCustomer ? getCustomerAccountingSheets(selectedCustomer) : [];
  const currentAccountingCategories = selectedCustomer ? getCustomerAccountingCategories(selectedCustomer) : [];
  const activeAccountingSheet = activeAccountingSheetId
    ? currentAccountingSheets.find(sheet => sheet.id === activeAccountingSheetId)
    : accountingSheetSelectionReady ? undefined : currentAccountingSheets[0];
  const visibleAccountingSheets = currentAccountingSheets.filter(sheet => !activeAccountingCategoryId || activeAccountingCategoryId === "__all__" || (activeAccountingCategoryId === "__uncategorized__" ? !sheet.categoryId : sheet.categoryId === activeAccountingCategoryId));
  const currentVerticalCategories = (selectedCustomer?.verticalLedgerCategories || []).filter(category =>
    (!category.ownerAccountId || category.ownerAccountId === selectedCustomer?.id) &&
    (!category.id.startsWith("vertical-category-") || category.id.startsWith(`vertical-category-${selectedCustomer?.id}-`))
  );
  const defaultVerticalCategoryId = currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomerId}-default`;
  const currentVerticalStatements = selectedCustomer ? invoices.filter(invoice => !invoice.isDeleted && invoice.customerId === selectedCustomer.id) : [];
  const getVerticalCategoryId = (invoice: Invoice) => invoice.verticalCategoryId && currentVerticalCategories.some(category => category.id === invoice.verticalCategoryId)
    ? invoice.verticalCategoryId : defaultVerticalCategoryId;
  const visibleVerticalStatements = currentVerticalStatements.filter(invoice => activeVerticalCategoryId === "__all__" || (activeVerticalCategoryId === "__uncategorized__" ? !getVerticalCategoryId(invoice) : getVerticalCategoryId(invoice) === activeVerticalCategoryId));
  const verticalActionCategoryId = verticalLedgerActionMenu?.startsWith("category:") ? verticalLedgerActionMenu.slice("category:".length) : "";
  const verticalActionStatementId = verticalLedgerActionMenu?.startsWith("statement:") ? verticalLedgerActionMenu.slice("statement:".length) : "";
  const verticalActionCategory = currentVerticalCategories.find(category => category.id === verticalActionCategoryId);
  const verticalActionStatement = currentVerticalStatements.find(statement => statement.id === verticalActionStatementId);
  const supplierActionCategoryId = supplierAccountingActionMenu?.startsWith("category:") ? supplierAccountingActionMenu.slice("category:".length) : "";
  const supplierActionSheetId = supplierAccountingActionMenu?.startsWith("sheet:") ? supplierAccountingActionMenu.slice("sheet:".length) : "";
  const supplierActionCategory = currentAccountingCategories.find(category => category.id === supplierActionCategoryId);
  const supplierActionSheet = currentAccountingSheets.find(sheet => sheet.id === supplierActionSheetId);
  const accountingOriginalRowsRef = useRef<AccountingSheetRow[]>(activeAccountingSheet?.rows || []);
  let saveAccountingRows: () => Promise<boolean> = async () => true;

  useLayoutEffect(() => {
    // Resolve customer-owned selection and rows before the first visible frame.
    // The account manager and its selected category/list belong to one customer.
    // Clear transient UI selection when moving to a different customer.
    setSupplierAccountingManagerOpen(false);
    setSupplierAccountingActionMenu(null);
    setSupplierAccountingPicker(null);
    setExpandedSupplierAccountingCategories([currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomerId}-default`]);
    setAccountingCategoryMenuOpen(false);
    setAccountingSheetMenuOpen(false);
    setVerticalLedgerPicker(null);
    setVerticalLedgerManagerOpen(false);
    setVerticalLedgerActionMenu(null);
    setVerticalDeleteConfirmId(null);
    setVerticalStatementEditingId(null);
    setVerticalCategoryFormOpen(false);
    setVerticalCategoryDraft("");
    setVerticalCategoryEditingId(null);
    setVerticalLedgerExpandedCategories([currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomerId}-default`]);
    setActiveVerticalCategoryId(currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomerId}-default`);
    if (!selectedCustomer) {
      setAccountingSheetSelectionReady(false);
      accountingOriginalRowsRef.current = [];
      setAccountingDraftRows([]);
      return;
    }
    const sheets = currentAccountingSheets;
    const chosen = sheets.find(sheet => sheet.id === selectedCustomer.activeAccountingSheetId) || sheets[0];
    setAccountingSheetSelectionReady(true);
    setActiveAccountingSheetId(chosen?.id || "");
    setActiveAccountingCategoryId(chosen?.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`);
    accountingOriginalRowsRef.current = chosen?.rows || [];
    setAccountingDraftRows(accountingOriginalRowsRef.current);
    setAccountingRowsDirty(false);
    setAccountingRowDraft({ details: "", quantity: "1", unit: "قطعة", unitPrice: "" });
    setEditingAccountingRowId(null);
  }, [selectedCustomer?.id]);

  useLayoutEffect(() => {
    if (!selectedCustomer || !activeAccountingSheetId) return;
    const chosen = currentAccountingSheets.find(sheet => sheet.id === activeAccountingSheetId);
    if (!chosen) return;
    accountingOriginalRowsRef.current = chosen.rows;
    setAccountingDraftRows(chosen.rows);
    setAccountingRowsDirty(false);
  }, [selectedCustomer?.id, selectedCustomer?.accountingSheets, activeAccountingSheetId]);

  useLayoutEffect(() => {
    const chosen = currentAccountingSheets.find(sheet => sheet.id === activeAccountingSheetId);
    const extras: AccountingInvoiceExtras = { installmentPayments: [], attachments: [], discountMode: "amount", discountValue: 0, ...(chosen?.invoiceExtras || {}) };
    setAccountingInvoiceExtrasDraft(extras);
    setSavedAccountingExtras(extras);
    setAccountingInvoicePaymentDraft(newPaymentDraft());
    setIsInstallmentAgreementFormOpen(false);
  }, [selectedCustomer?.id, activeAccountingSheetId]);

  useEffect(() => {
    // Move each pre-feature customer's existing default account records into
    // one default category, without replacing or duplicating their records.
    if (!selectedCustomer || !updateCustomer || isCloudSyncing) return;
    const customerId = selectedCustomer.id;
    if (legacyCategoryMigrationInFlightRef.current.has(customerId)) return;

    const accountingCategories = currentAccountingCategories.length
      ? currentAccountingCategories
      : [{ id: `accounting-category-${customerId}-default`, ownerAccountId: customerId, name: "تصنيف 1" }];
    const verticalCategories = currentVerticalCategories.length
      ? currentVerticalCategories
      : [{ id: `vertical-category-${customerId}-default`, ownerAccountId: customerId, name: "تصنيف 1" }];
    const shouldAttachAccountingSheets = true;
    const shouldAttachVerticalStatements = true;
    const targetAccountingCategoryId = accountingCategories[0].id;
    const targetVerticalCategoryId = verticalCategories[0].id;
    const nextSheets = currentAccountingSheets.map(sheet => ({
      ...sheet,
      ownerAccountId: customerId,
      ...(shouldAttachAccountingSheets && (!sheet.categoryId || !accountingCategories.some(category => category.id === sheet.categoryId)) ? { categoryId: targetAccountingCategoryId } : {}),
    }));
    const nextInvoices = shouldAttachVerticalStatements
      ? currentVerticalStatements.filter(statement => !statement.verticalCategoryId || !verticalCategories.some(category => category.id === statement.verticalCategoryId))
      : [];
    const accountingNeedsSave = !Array.isArray(selectedCustomer.accountingSheetCategories)
      || selectedCustomer.accountingSheetCategories.length === 0
      || !Array.isArray(selectedCustomer.accountingSheets)
      || nextSheets.some((sheet, index) => sheet.categoryId !== currentAccountingSheets[index]?.categoryId || sheet.ownerAccountId !== currentAccountingSheets[index]?.ownerAccountId);
    const verticalNeedsSave = !Array.isArray(selectedCustomer.verticalLedgerCategories)
      || selectedCustomer.verticalLedgerCategories.length === 0;
    if (!accountingNeedsSave && !verticalNeedsSave && !nextInvoices.length) return;

    legacyCategoryMigrationInFlightRef.current.add(customerId);
    void (async () => {
      try {
        if (accountingNeedsSave || verticalNeedsSave) {
          await Promise.resolve(updateCustomer({
            ...selectedCustomer,
            accountingSheets: accountingNeedsSave ? nextSheets : selectedCustomer.accountingSheets,
            accountingSheetCategories: accountingNeedsSave ? accountingCategories.map(category => ({ ...category, ownerAccountId: customerId })) : selectedCustomer.accountingSheetCategories,
            activeAccountingSheetId: selectedCustomer.activeAccountingSheetId || currentAccountingSheets[0]?.id,
            accountingSheetRows: accountingNeedsSave ? flattenAccountingSheets(nextSheets) : selectedCustomer.accountingSheetRows,
            verticalLedgerCategories: verticalNeedsSave ? verticalCategories.map(category => ({ ...category, ownerAccountId: customerId })) : selectedCustomer.verticalLedgerCategories,
          }));
        }
        for (const [index, statement] of nextInvoices.entries()) {
          await Promise.resolve(updateInvoice({
            ...statement,
            displayName: statement.displayName || `كشف الحساب ${currentVerticalStatements.findIndex(item => item.id === statement.id) + 1 || index + 1}`,
            verticalCategoryId: targetVerticalCategoryId,
          }));
        }
        if (shouldAttachVerticalStatements) setActiveVerticalCategoryId(targetVerticalCategoryId);
        if (shouldAttachAccountingSheets) setActiveAccountingCategoryId(targetAccountingCategoryId);
      } catch (error) {
        console.error("تعذر تنظيم الحسابات القديمة ضمن التصنيف الافتراضي:", error);
      } finally {
        legacyCategoryMigrationInFlightRef.current.delete(customerId);
      }
    })();
  }, [selectedCustomer?.id, selectedCustomer?.accountingSheets, selectedCustomer?.accountingSheetCategories, selectedCustomer?.verticalLedgerCategories, invoices, updateCustomer, updateInvoice, isCloudSyncing]);

  const persistAccountingRows = (nextRows: AccountingSheetRow[]) => {
    if (!selectedCustomer || !updateCustomer) {
      showToast("تعذر تعديل القائمة الحسابية: تحديث بيانات الزبون غير متاح.");
      return;
    }
    // Update synchronously so an input blur cannot overwrite toolbar formatting
    // with an older render-time draft before React completes the next render.
    accountingDraftRowsRef.current = nextRows;
    setAccountingDraftRows(nextRows);
    setAccountingRowsDirty(true);
  };

  const persistAccountingCollections = async (
    sheets: AccountingSheet[],
    categories: AccountingSheetCategory[],
    nextActiveId: string = activeAccountingSheetId,
    nextCategoryId: string = activeAccountingCategoryId,
  ) => {
    if (!selectedCustomer || !updateCustomer) return false;
    if ((accountingRowsDirty || (accountingExtrasDirty && nextActiveId !== activeAccountingSheetId)) && sheets.some(sheet => sheet.id === activeAccountingSheetId)) {
      showToast("احفظ تعديلات القائمة أو ألغها قبل تغيير القائمة أو التصنيف.");
      return false;
    }
    const materializedSheets = sheets.map(sheet => ({
      ...sheet,
      ownerAccountId: selectedCustomer.id,
      ...(sheet.id === activeAccountingSheetId && accountingRowsDirty ? { rows: accountingDraftRows } : {}),
    }));
    const materializedCategories = categories.map(category => ({ ...category, ownerAccountId: selectedCustomer.id }));
    await Promise.resolve(updateCustomer({
      ...selectedCustomer,
      accountingSheets: materializedSheets,
      accountingSheetCategories: materializedCategories,
      activeAccountingSheetId: nextActiveId,
      accountingSheetRows: flattenAccountingSheets(materializedSheets),
    }));
    const nextActive = materializedSheets.find(sheet => sheet.id === nextActiveId);
    if (nextActive) {
      accountingOriginalRowsRef.current = nextActive.rows;
      accountingDraftRowsRef.current = nextActive.rows;
      setAccountingDraftRows(nextActive.rows);
      setActiveAccountingSheetId(nextActive.id);
      setActiveAccountingCategoryId(nextCategoryId);
    } else {
      accountingOriginalRowsRef.current = [];
      accountingDraftRowsRef.current = [];
      setAccountingDraftRows([]);
      setActiveAccountingSheetId("");
      setActiveAccountingCategoryId(nextCategoryId);
    }
    setAccountingRowsDirty(false);
    setAccountingSheetMode("view");
    return true;
  };

  const updateAccountingInvoiceExtrasDraft = <K extends keyof AccountingInvoiceExtras>(key: K, value: AccountingInvoiceExtras[K]) => {
    setAccountingInvoiceExtrasDraft(current => ({ ...current, [key]: value }));
  };

  const cashSale = accountEntityLabel !== "المورد" && accountingInvoiceExtrasDraft.settlementMode === "cash";
  const { total: paymentInvoiceTotal, discountAmount: paymentDiscount, itemTotal, referenceTotal, netTotal: paymentNet } =
    sheetTotals(accountingDraftRows, accountingInvoiceExtrasDraft);
  const cashWarning = cashBlockReason(accountingInvoiceExtrasDraft, paymentNet);
  const savingSheet = useRef(false);
  function checkSheetCredit(customer:Customer,accountingSheets:AccountingSheet[]){
    const increase=customerSources({...customer,accountingSheets},invoices).remaining-customerSources(customer,invoices).remaining;
    return approveCredit(customer,invoices,settings,increase,showToast);
  }
  const saveAccountingInvoiceExtras = async () => {
    if (savingSheet.current) return false;
    if (cashSale && cashWarning) {
      showToast(cashWarning);
      return false;
    }
    if (accountEntityLabel !== "المورد" && isInstallmentAgreementFormOpen && !displayedInstallmentAgreement) {
      showToast("طبّق جدول الأقساط أو أغلق محرّر الجدول قبل الحفظ.");
      return false;
    }
    if (!selectedCustomer || !activeAccountingSheet || !currentAccountingSheets.length) return false;
    savingSheet.current = true;
    setIsSavingAccountingInvoiceExtras(true);
    try {
      if (accountingRowsDirty) return await saveAccountingRows();
      const at = new Date().toISOString();
      const details = cashSale ? settleCash(accountingInvoiceExtrasDraft, paymentNet, at, auth.currentUser?.displayName || "") : accountingInvoiceExtrasDraft;
      const updatedExtras: AccountingInvoiceExtras = { ...details, status: "saved", updatedAt: at };
      const sheets = currentAccountingSheets.map(sheet => sheet.id === activeAccountingSheet.id ? { ...sheet, printSnapshot:sheet.printSnapshot===undefined?sheetDefault:sheet.printSnapshot, invoiceExtras: updatedExtras } : sheet);
      if(!checkSheetCredit(selectedCustomer,sheets))return false;
      const saved = await persistAccountingCollections(sheets, currentAccountingCategories, activeAccountingSheet.id, activeAccountingCategoryId);
      if (saved) {
        setAccountingInvoiceExtrasDraft(updatedExtras);
        setSavedAccountingExtras(updatedExtras);
        showToast("تم حفظ تفاصيل الفاتورة.");
      }
      return saved;
    } catch (error) {
      console.error("تعذر حفظ تفاصيل الفاتورة الحسابية:", error);
      showToast("تعذر حفظ تفاصيل الفاتورة. حاول مرة أخرى.");
      return false;
    } finally {
      savingSheet.current = false;
      setIsSavingAccountingInvoiceExtras(false);
    }
  };

  const resetPaymentForm = () => {
    setPaymentError("");
    setAccountingInvoicePaymentDraft(newPaymentDraft());
  };
  const openPaymentForm = (installmentId = "", remaining?: number) => {
    resetPaymentForm();
    setAccountingInvoicePaymentDraft(current => ({ ...current, installmentId, amount: remaining?.toString() ?? "" }));
    paymentDialog.current?.showModal();
    requestAnimationFrame(() => {
      const field = paymentDialog.current?.querySelector("input");
      field?.focus({ preventScroll: true });
      field?.select();
    });
  };
  const changeReceipts = (updated: AccountingInvoicePaymentEntry[]) => {
    setAccountingInvoiceExtrasDraft(current => recordReceiptChanges(current, updated, new Date().toISOString()));
  };
  const recordedSummary = settlementSummary(paymentInvoiceTotal, paymentDiscount,
    accountingInvoiceExtrasDraft.installmentPayments || [], displayedInstallmentAgreement);
  const cashPending = cashSale && !cashWarning && recordedSummary.balance !== 0;
  const paymentSummary = cashPending ? { ...recordedSummary, paid: paymentNet, balance: 0 } : recordedSummary;
  const addAccountingInvoiceInstallment = () => {
    if (cashSale) return;
    const { installmentId, date, method, notes, time, receivedBy } = accountingInvoicePaymentDraft;
    const amount = enteredInstallmentAmount;
    if (!Number.isFinite(amount) || amount <= 0) {
      setPaymentError("أدخل مبلغ تسديد صحيح.");
      return;
    }
    if (!date || Math.round(amount * 100) / 100 !== amount) {
      setPaymentError("حدّد التاريخ وأدخل مبلغاً بدقتين عشريتين كحد أقصى.");
      return;
    }
    if (accountEntityLabel !== "المورد" && amount > paymentSummary.balance) {
      setPaymentError("المبلغ يتجاوز المتبقي على الفاتورة.");
      return;
    }
    if ((installmentId || displayedInstallmentAgreement) && (!adjustmentAvailable || (installmentId && !selectedInstallment))) {
      setPaymentError("احفظ تغييرات الفاتورة قبل تعديل الأقساط.");
      return;
    }
    if (selectedInstallment && (amount > selectedInstallment.remaining || amount !== Math.round(amount * 100) / 100)) {
      setPaymentError("أدخل مبلغاً لا يتجاوز المتبقي على القسط وبدقتين عشريتين كحد أقصى.");
      return;
    }
    const previousPayments = accountingInvoiceExtrasDraft.installmentPayments || [];
    const entry: AccountingInvoicePaymentEntry = {
      recordedAt: new Date().toISOString(), time, receivedBy,
      id: "invoice-payment-" + Date.now() + "-" + crypto.getRandomValues(new Uint32Array(1))[0], ...(installmentId ? { installmentId } : {}), amount, date, method, notes,
    };
    const pinned = displayedInstallmentAgreement ? pinPayments(displayedInstallmentAgreement, previousPayments) : previousPayments;
    const next = [...pinned, entry];
    updateAccountingInvoiceExtrasDraft("installmentPayments",
      displayedInstallmentAgreement && !installmentId ? pinPayments(displayedInstallmentAgreement, next) : next);
    paymentDialog.current?.close();

    showToast("تم تحديث المعاينة. اضغط «حفظ التغييرات» للتثبيت.");
  };

  const renderInstallmentEditor = () => {
    return <InstallmentPlanEditor
      agreement={displayedInstallmentAgreement}
      payments={accountingInvoiceExtrasDraft.installmentPayments || []}
      invoiceTotal={paymentInvoiceTotal} discountAmount={paymentDiscount}
      onClose={() => setIsInstallmentAgreementFormOpen(false)}
      onApply={(installmentAgreement, installmentPayments) => {
        setAccountingInvoiceExtrasDraft(current => ({ ...current, settlementMode: "scheduled", installmentAgreement, installmentPayments }));
        setAccountingInvoicePaymentDraft(current => ({ ...current, amount: "", installmentId: "" }));
        setIsInstallmentAgreementFormOpen(false);
        showToast("اضغط حفظ التغييرات لتثبيت جدول الأقساط.");
      }}
    />;
  };

  const uploadAccountingInvoiceAttachments = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []) as File[];
    event.target.value = "";
    if (!files.length || !selectedCustomer || !activeAccountingSheet) return;
    setIsUploadingAccountingInvoiceAttachment(true);
    try {
      const uploaded: AccountingInvoiceAttachment[] = [];
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) { showToast("تجاوز حجم الملف 10 MB: " + file.name); continue; }
        const url = await uploadUserFile(selectedCustomer.userId || auth.currentUser?.uid || "", "accounting-invoices/" + selectedCustomer.id + "/" + activeAccountingSheet.id, file.name, file);
        uploaded.push({ id: "attachment-" + Date.now() + "-" + uploaded.length, name: file.name, url, contentType: file.type || undefined, size: file.size, uploadedAt: new Date().toISOString() });
      }
      if (uploaded.length) updateAccountingInvoiceExtrasDraft("attachments", [...(accountingInvoiceExtrasDraft.attachments || []), ...uploaded]);
    } catch (error) {
      console.error("تعذر رفع مرفق الفاتورة:", error);
      showToast("تعذر رفع المرفق. تحقق من الاتصال وحاول مجدداً.");
    } finally { setIsUploadingAccountingInvoiceAttachment(false); }
  };

  const openAccountingManagerDialog = (kind: AccountingManagerDialog["kind"], value = "") => {
    setAccountingCategoryMenuOpen(false);
    setAccountingSheetMenuOpen(false);
    setSupplierAccountingManagerOpen(false);
      setAccountingManagerDialog({ kind, value, targetCategoryId: currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer?.id || "default"}-default` });
  };

  const createAccountingCategory = () => openAccountingManagerDialog("createCategory");

  const renameAccountingCategory = () => {
    const category = currentAccountingCategories.find(item => item.id === activeAccountingCategoryId);
    if (!category) { showToast("اختر تصنيفاً أولاً."); return; }
    openAccountingManagerDialog("renameCategory", category.name);
  };

  const toggleAccountingCategoryFlag = async (key: "isPinned" | "isFavorite") => {
    const category = currentAccountingCategories.find(item => item.id === activeAccountingCategoryId);
    if (!category) { showToast("اختر تصنيفاً أولاً."); return; }
    await persistAccountingCollections(currentAccountingSheets, currentAccountingCategories.map(item => item.id === category.id ? { ...item, [key]: !item[key] } : item));
    setAccountingCategoryMenuOpen(false);
    setSupplierAccountingManagerOpen(false);
  };

  const deleteAccountingCategory = () => {
    const category = currentAccountingCategories.find(item => item.id === activeAccountingCategoryId);
    if (!category) return;
    if (currentAccountingCategories.length <= 1) {
      showToast("لا يمكن حذف هذا التصنيف، يجب أن يبقى تصنيف واحد على الأقل.");
      return;
    }
    openAccountingManagerDialog("deleteCategory", category.name);
  };

  const createAccountingSheet = () => {
    if (!selectedCustomer) return;
    const fallbackName = `قائمة حسابية ${currentAccountingSheets.length + 1}`;
    openAccountingManagerDialog("createSheet", fallbackName);
  };

  const renameAccountingSheet = () => {
    if (!activeAccountingSheet) return;
    openAccountingManagerDialog("renameSheet", activeAccountingSheet.name);
  };

  const toggleAccountingSheetFlag = async (key: "isPinned" | "isFavorite") => {
    if (!activeAccountingSheet) return;
    const sheets = currentAccountingSheets.map(sheet => sheet.id === activeAccountingSheet.id ? { ...sheet, [key]: !sheet[key] } : sheet);
    await persistAccountingCollections(sheets, currentAccountingCategories);
    setAccountingSheetMenuOpen(false);
    setSupplierAccountingManagerOpen(false);
  };

  const moveAccountingSheet = () => {
    if (!activeAccountingSheet) return;
    openAccountingManagerDialog("moveSheet", activeAccountingSheet.name);
  };

  const copyAccountingSheet = async () => {
    if (!selectedCustomer || !activeAccountingSheet) return;
    const copy: AccountingSheet = {
      ...activeAccountingSheet,
      id: `accounting-sheet-${selectedCustomer.id}-${Date.now()}`,
      ownerAccountId: selectedCustomer.id,
      name: `نسخة من ${activeAccountingSheet.name}`,
      categoryId: activeAccountingSheet.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`,
      createdAt: new Date().toISOString(),
      isPinned: false,
      isFavorite: false,
      rows: accountingRowsDirty ? accountingDraftRows : activeAccountingSheet.rows,
    };
    if (copy.invoiceExtras?.settlementMode === "cash") {
      copy.invoiceExtras = { ...copy.invoiceExtras, settlementMode: "free", installmentPayments: [],
        cancelledPayments: [], paymentMethod: "", paymentStatus: "غير مدفوعة" };
    }
    copy.rows = copy.rows.map((row, index) => ({ ...row, id: `${copy.id}-row-${index + 1}-${Date.now()}` }));
    await persistAccountingCollections([...currentAccountingSheets, copy], currentAccountingCategories, copy.id, copy.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`);
    setAccountingSheetMenuOpen(false);
    setAccountingSelectedRow(0);
    showToast("تم نسخ القائمة دون نسخ التسديدات.");
  };

  const deleteAccountingSheet = () => {
    if (!selectedCustomer || !activeAccountingSheet) return;
    openAccountingManagerDialog("deleteSheet", activeAccountingSheet.name);
  };

  const submitAccountingManagerDialog = async () => {
    if (!selectedCustomer || !accountingManagerDialog) return;
    const { kind, value } = accountingManagerDialog;
    const name = value.trim();
    if (["createCategory", "renameCategory", "createSheet", "renameSheet"].includes(kind) && !name) {
      showToast("اكتب اسماً أولاً.");
      return;
    }
    if (kind === "createCategory") {
      const category: AccountingSheetCategory = { id: `accounting-category-${selectedCustomer.id}-${Date.now()}`, ownerAccountId: selectedCustomer.id, name };
      await persistAccountingCollections(currentAccountingSheets, [...currentAccountingCategories, category], activeAccountingSheetId, activeAccountingCategoryId);
      showToast("تمت إضافة التصنيف.");
    } else if (kind === "renameCategory") {
      const category = currentAccountingCategories.find(item => item.id === activeAccountingCategoryId);
      if (!category) return;
      await persistAccountingCollections(currentAccountingSheets, currentAccountingCategories.map(item => item.id === category.id ? { ...item, name } : item));
      showToast("تمت إعادة تسمية التصنيف.");
    } else if (kind === "deleteCategory") {
      const category = currentAccountingCategories.find(item => item.id === activeAccountingCategoryId);
      if (!category) return;
      if (currentAccountingCategories.length <= 1) {
        setAccountingManagerDialog(null);
        showToast("لا يمكن حذف هذا التصنيف، يجب أن يبقى تصنيف واحد على الأقل.");
        return;
      }
      const remainingCategories = currentAccountingCategories.filter(item => item.id !== category.id);
      const fallbackCategory = remainingCategories[0] || { id: `accounting-category-${selectedCustomer.id}-default`, ownerAccountId: selectedCustomer.id, name: "تصنيف 1" };
      const nextCategories = remainingCategories.length ? remainingCategories : [fallbackCategory];
      const sheets = currentAccountingSheets.map(sheet => sheet.categoryId === category.id || !sheet.categoryId ? { ...sheet, categoryId: fallbackCategory.id } : sheet);
      await persistAccountingCollections(sheets, nextCategories, activeAccountingSheetId, activeAccountingCategoryId === category.id ? fallbackCategory.id : activeAccountingCategoryId);
      showToast("حُذف التصنيف ونُقلت قوائمه إلى التصنيف المتبقي.");
    } else if (kind === "createSheet") {
      const sheet: AccountingSheet = {
        printSnapshot:sheetDefault,
        id: `accounting-sheet-${selectedCustomer.id}-${Date.now()}`,
        ownerAccountId: selectedCustomer.id,
        name,
        categoryId: currentAccountingCategories.some(category => category.id === activeAccountingCategoryId) ? activeAccountingCategoryId : currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`,
        rows: [],
        createdAt: new Date().toISOString(),
      };
      await persistAccountingCollections([...currentAccountingSheets, sheet], currentAccountingCategories, sheet.id, sheet.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`);
      setAccountingSelectedRow(0);
      showToast("تم إنشاء القائمة الحسابية الجديدة.");
    } else if (kind === "renameSheet") {
      if (!activeAccountingSheet) return;
      const sheets = currentAccountingSheets.map(sheet => sheet.id === activeAccountingSheet.id ? { ...sheet, name } : sheet);
      await persistAccountingCollections(sheets, currentAccountingCategories);
      showToast("تمت إعادة تسمية القائمة.");
    } else if (kind === "moveSheet") {
      if (!activeAccountingSheet) return;
      const categoryId = accountingManagerDialog.targetCategoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`;
      const sheets = currentAccountingSheets.map(sheet => sheet.id === activeAccountingSheet.id ? { ...sheet, categoryId } : sheet);
      await persistAccountingCollections(sheets, currentAccountingCategories, activeAccountingSheet.id, categoryId);
      showToast("تم نقل القائمة إلى التصنيف.");
    } else if (kind === "deleteSheet") {
      if (!activeAccountingSheet) return;
    let nextSheets = currentAccountingSheets.filter(sheet => sheet.id !== activeAccountingSheet.id);
    if (!nextSheets.length) nextSheets = [{
      printSnapshot:sheetDefault,
      id: `accounting-sheet-${selectedCustomer.id}-${Date.now()}`,
      name: "القائمة الحسابية 1",
      categoryId: currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`,
      rows: [],
      createdAt: new Date().toISOString(),
    }];
    const nextActive = nextSheets.find(sheet => sheet.categoryId === activeAccountingCategoryId) || nextSheets[0];
    await persistAccountingCollections(nextSheets, currentAccountingCategories, nextActive.id, nextActive.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`);
    setAccountingSelectedRow(0);
    showToast("تم حذف القائمة.");
    }
    setAccountingManagerDialog(null);
  };

  const chooseAccountingCategory = async (categoryId: string) => {
    const resolvedCategoryId = categoryId === "__uncategorized__" ? currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer?.id || "default"}-default` : categoryId;
    const nextSheet = currentAccountingSheets
      .filter(sheet => !resolvedCategoryId || sheet.categoryId === resolvedCategoryId)
      .sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite)))[0];
    await persistAccountingCollections(currentAccountingSheets, currentAccountingCategories, nextSheet?.id || "", resolvedCategoryId);
  };

  const chooseAccountingSheet = async (sheetId: string) => {
    if (!sheetId) return;
    const nextSheet = currentAccountingSheets.find(sheet => sheet.id === sheetId);
    await persistAccountingCollections(currentAccountingSheets, currentAccountingCategories, sheetId, nextSheet?.categoryId || currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer?.id || "default"}-default`);
    setAccountingSheetMenuOpen(false);
  };

  const persistVerticalCategories = async (categories: AccountingSheetCategory[]) => {
    if (!selectedCustomer || !updateCustomer) return;
    await Promise.resolve(updateCustomer({ ...selectedCustomer, verticalLedgerCategories: categories.map(category => ({ ...category, ownerAccountId: selectedCustomer.id })) }));
  };

  const saveVerticalCategory = async () => {
    if (!selectedCustomer) return;
    const name = verticalCategoryDraft.trim();
    if (!name) { showToast("اكتب اسم التصنيف أولاً."); return; }
    const next = verticalCategoryEditingId
      ? currentVerticalCategories.map(category => category.id === verticalCategoryEditingId ? { ...category, name } : category)
      : [...currentVerticalCategories, { id: `vertical-category-${selectedCustomer.id}-${Date.now()}`, ownerAccountId: selectedCustomer.id, name }];
    await persistVerticalCategories(next);
    if (!verticalCategoryEditingId) setActiveVerticalCategoryId(next[next.length - 1].id);
    setVerticalCategoryDraft(""); setVerticalCategoryEditingId(null);
    setVerticalCategoryFormOpen(false);
    showToast(verticalCategoryEditingId ? "تم تعديل اسم التصنيف." : "تم إنشاء التصنيف.");
  };

  const toggleVerticalCategoryFlag = async (categoryId: string, key: "isPinned" | "isFavorite") => {
    await persistVerticalCategories(currentVerticalCategories.map(category => category.id === categoryId ? { ...category, [key]: !category[key] } : category));
  };

  const toggleVerticalStatementFlag = async (statementId: string, key: "isPinned" | "isFavorite") => {
    const current = invoices.find(invoice => invoice.id === statementId);
    if (current) await Promise.resolve(updateInvoice({ ...current, [key]: !current[key] }));
  };

  const deleteVerticalCategory = async (categoryId: string) => {
    const category = currentVerticalCategories.find(item => item.id === categoryId);
    if (!category) return;
    if (currentVerticalCategories.length <= 1) {
      showToast("لا يمكن حذف هذا التصنيف، يجب أن يبقى تصنيف واحد على الأقل.");
      return;
    }
    const remainingCategories = currentVerticalCategories.filter(item => item.id !== categoryId);
    const fallbackCategory = remainingCategories[0] || { id: `vertical-category-${selectedCustomer?.id || "default"}-default`, ownerAccountId: selectedCustomer?.id, name: "تصنيف 1" };
    const nextCategories = remainingCategories.length ? remainingCategories : [fallbackCategory];
    await persistVerticalCategories(nextCategories);
    for (const invoice of currentVerticalStatements.filter(item => item.verticalCategoryId === categoryId)) {
      await Promise.resolve(updateInvoice({ ...invoice, verticalCategoryId: fallbackCategory.id }));
    }
    if (activeVerticalCategoryId === categoryId) setActiveVerticalCategoryId(fallbackCategory.id);
    showToast("حُذف التصنيف ونُقلت كشوفه إلى التصنيف المتبقي.");
  };

  const moveVerticalStatement = async (statementId: string, categoryId: string) => {
    const current = invoices.find(invoice => invoice.id === statementId);
    if (!current) return;
    const verticalCategoryId = categoryId === "__uncategorized__" || categoryId === "__all__"
      ? currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer?.id || "default"}-default`
      : categoryId;
    await Promise.resolve(updateInvoice({ ...current, verticalCategoryId }));
    setActiveVerticalCategoryId(verticalCategoryId);
    showToast("تم نقل الكشف إلى التصنيف.");
  };

  const createVerticalStatement = (categoryOverride?: string, keepManagerOpen = false) => {
    if (!selectedCustomer) return;
    const selectedCategoryId = categoryOverride || activeVerticalCategoryId;
    const categoryId = selectedCategoryId === "__uncategorized__" || selectedCategoryId === "__all__"
      ? currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer.id}-default`
      : selectedCategoryId;
    const nextNumber = currentVerticalStatements.length + 1;
    const created = addInvoice({
        printSnapshot:statementDefault,
      invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
      displayName: `كشف الحساب ${nextNumber}`,
      verticalCategoryId: categoryId,
      date: new Date().toISOString().slice(0, 10), customerId: selectedCustomer.id,
      customerName: selectedCustomer.name, customerPhone: selectedCustomer.phone,
      customerAddress: selectedCustomer.address || "", items: [], grandTotal: 0, paidAmount: 0,
      remainingAmount: 0, notes: "", employeeName: "المحاسب", signature: "",
    });
    setSelectedInvoiceId(created.id);
    setActiveVerticalCategoryId(categoryId);
    if (!keepManagerOpen) setVerticalLedgerManagerOpen(false);
    showToast("تم إنشاء كشف حساب جديد.");
  };

  const copyVerticalStatement = (statementId: string) => {
    const current = invoices.find(invoice => invoice.id === statementId);
    if (!current) return;
    const copy = addInvoice({ ...current, invoiceNumber: `INV-${Date.now().toString().slice(-6)}`, displayName: `${current.displayName || current.invoiceNumber || "كشف الحساب"} - نسخة`, items: current.items.map(item => ({ ...item, id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}` })) });
    setSelectedInvoiceId(copy.id);
    setActiveVerticalCategoryId(copy.verticalCategoryId || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer?.id || "default"}-default`);
    showToast("تم نسخ الكشف.");
  };

  const saveVerticalStatementName = async (statementId: string, name: string) => {
    const current = invoices.find(invoice => invoice.id === statementId);
    if (!current || !name.trim()) return;
    await Promise.resolve(updateInvoice({ ...current, displayName: name.trim() }));
    setVerticalStatementEditingId(null);
    setVerticalStatementNameDraft("");
    showToast("تم حفظ اسم الكشف.");
  };

  const requestDeleteVerticalStatement = (statementId: string) => {
    const current = invoices.find(invoice => invoice.id === statementId);
    if (!current) return;
    if (currentVerticalStatements.length <= 1) { showToast("يجب إبقاء كشف واحد على الأقل للحساب."); return; }
    setVerticalDeleteConfirmId(statementId);
  };

  const confirmDeleteVerticalStatement = () => {
    const current = invoices.find(invoice => invoice.id === verticalDeleteConfirmId);
    if (!current) return;
    const currentCategoryId = current.verticalCategoryId || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer?.id || "default"}-default`;
    const next = currentVerticalStatements.find(invoice => invoice.id !== current.id && (invoice.verticalCategoryId || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer?.id || "default"}-default`) === currentCategoryId) || currentVerticalStatements.find(invoice => invoice.id !== current.id);
    deleteInvoice(current.id);
    if (next) { setSelectedInvoiceId(next.id); setActiveVerticalCategoryId(next.verticalCategoryId || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer?.id || "default"}-default`); }
    setVerticalDeleteConfirmId(null);
    showToast("تم حذف الكشف.");
  };

  const applyAccountingRowFormat = (patch: Partial<AccountingSheetRow>) => {
    const currentRows = accountingDraftRowsRef.current;
    const targetIds = accountingSelectionMode
      ? accountingSelectedRowIds
      : currentRows[accountingSelectedRow] ? [currentRows[accountingSelectedRow].id] : [];
    if (!targetIds.length) {
      showToast(accountingSelectionMode ? "حدد صفاً واحداً على الأقل أولاً." : "حدد الصف المطلوب تنسيقه أولاً.");
      return;
    }
    const nextRows = currentRows.map((row) =>
      targetIds.includes(row.id) ? { ...row, ...patch } : row
    );
    persistAccountingRows(nextRows);
  };

  saveAccountingRows = async (): Promise<boolean> => {
    if (!accountingRowsDirty) {
      setAccountingSheetMode("view");
      return true;
    }
    if (!selectedCustomer || !updateCustomer) throw new Error("تحديث بيانات الزبون غير متاح.");
    const previousRows = (accountingOriginalRowsRef.current || []) as AccountingSheetRow[];
    const previousByIdForDates = new Map(previousRows.map(row => [row.id, row]));
    const savedAt = new Date().toISOString();
    const nextRows = accountingDraftRows.map(row => {
      const previous = previousByIdForDates.get(row.id);
      const isPurchase = !row.isSeparator && (row.details.trim() || row.total !== 0);
      const wasPurchase = previous && !previous.isSeparator && (previous.details.trim() || previous.total !== 0);
      if (wasPurchase && previous.createdAt) return { ...row, createdAt: previous.createdAt };
      return isPurchase && !wasPurchase ? { ...row, createdAt: previous ? savedAt : (row.createdAt || savedAt) } : row;
    });
    let extras = accountingExtrasDirty ? accountingInvoiceExtrasDraft : activeAccountingSheet?.invoiceExtras;
    if (cashSale) extras = settleCash(accountingInvoiceExtrasDraft, paymentNet, savedAt, auth.currentUser?.displayName || "");
    const preview = previewAccountingInstallmentIncrease(nextRows, extras);
    if (preview.blocked) {
      showToast("تعذّر توزيع الرصيد على الأقساط المفتوحة. جهّز جدولاً جديداً أو سجّل الشراء بفاتورة مستقلة.");
      return false;
    }
    if (preview.extras && (cashSale || accountingExtrasDirty || preview.extras !== extras)) {
      extras = { ...preview.extras, status: "saved", updatedAt: savedAt };
    }
    const nextSheets = currentAccountingSheets.map(sheet => ({
      ...sheet,
      ownerAccountId: selectedCustomer.id,
      ...(sheet.id === activeAccountingSheet?.id ? { printSnapshot:sheet.printSnapshot===undefined?sheetDefault:sheet.printSnapshot, rows: nextRows, ...(extras ? { invoiceExtras: extras } : {}) } : {}),
    }));
    if(!checkSheetCredit(selectedCustomer,nextSheets))return false;
    await Promise.resolve(updateCustomer({
      ...selectedCustomer,
      accountingSheets: nextSheets,
      accountingSheetCategories: currentAccountingCategories.map(category => ({ ...category, ownerAccountId: selectedCustomer.id })),
      activeAccountingSheetId: activeAccountingSheet?.id,
      accountingSheetRows: flattenAccountingSheets(nextSheets),
    }));

    if (extras) {
      setAccountingInvoiceExtrasDraft(extras);
      setSavedAccountingExtras(extras);
    }

    // Write accounting-list history independently from invoice/debt-sheet history.
    if (addChangeLog) {
      const previousById = new Map<string, AccountingSheetRow>(previousRows.map((row): [string, AccountingSheetRow] => [row.id, row]));
      const nextById = new Map<string, AccountingSheetRow>(nextRows.map((row): [string, AccountingSheetRow] => [row.id, row]));
      const entries: Array<Parameters<NonNullable<typeof addChangeLog>>[0]> = [];
      for (const row of nextRows) {
        const previous = previousById.get(row.id);
        if (row.sheetReference) continue;
        const amount = sheetLineAmount(row);
        const details = `القائمة الحسابية: ${row.details || "بند بدون تفاصيل"} — ${row.quantity} ${row.unit || "قطعة"} × ${formatThousands(Number(row.unitPrice || 0))} = ${formatThousands(amount)} ${settings.currency}`;
        if (!previous) {
          entries.push({ customerId: selectedCustomer.id, actionType: "إضافة دين", details, rawAmount: amount, itemName: row.details, targetItemId: row.id, location: nextRows.findIndex((item) => item.id === row.id) + 1, previousState: { ...row, afterDetails: row.details, afterQuantity: row.quantity, afterUnit: row.unit, afterUnitPrice: row.unitPrice, afterTotal: amount } });
          continue;
        }
        const oldAmount = Number(previous.total) || (Number(previous.quantity) || 0) * (Number(previous.unitPrice) || 0);
        if (previous.details !== row.details || Number(previous.quantity) !== Number(row.quantity) || previous.unit !== row.unit || Number(previous.unitPrice) !== Number(row.unitPrice)) {
          entries.push({ customerId: selectedCustomer.id, actionType: "تعديل دين", details: `القائمة الحسابية — تعديل: ${previous.details || "بدون تفاصيل"} (${formatThousands(oldAmount)} ${settings.currency}) ← ${row.details || "بدون تفاصيل"} (${formatThousands(amount)} ${settings.currency})`, rawAmount: amount, itemName: row.details, targetItemId: row.id, location: nextRows.findIndex((item) => item.id === row.id) + 1, previousState: { ...previous, afterDetails: row.details, afterQuantity: row.quantity, afterUnit: row.unit, afterUnitPrice: row.unitPrice, afterTotal: amount } });
        }
      }
      for (const row of previousRows) {
        if (!nextById.has(row.id)) {
          if (row.sheetReference) continue;
          const amount = sheetLineAmount(row);
          entries.push({ customerId: selectedCustomer.id, actionType: "حذف دين", details: `القائمة الحسابية: حذف ${row.details || "بند بدون تفاصيل"} — ${formatThousands(amount)} ${settings.currency}`, rawAmount: amount, itemName: row.details, targetItemId: row.id, location: previousRows.findIndex((item) => item.id === row.id) + 1, previousState: row });
        }
      }
      for (const entry of entries) {
        try { await addChangeLog(entry); }
        catch (logError) { console.warn("Accounting list saved, but a history entry could not be written:", logError); }
      }
    }

    setAccountingRowsDirty(false);
    accountingOriginalRowsRef.current = nextRows;
    setAccountingSheetMode("view");
    showToast("تم حفظ القائمة الحسابية وتسجيل التغييرات.");
    return true;
  };

  const cancelAccountingRows = () => {
    setAccountingInvoiceExtrasDraft(savedAccountingExtras);
    setIsInstallmentAgreementFormOpen(false);
    setAccountingDraftRows(accountingOriginalRowsRef.current);
    setAccountingRowsDirty(false);
    setAccountingRowDraft({ details: "", quantity: "1", unit: "قطعة", unitPrice: "" });
    setEditingAccountingRowId(null);
    setAccountingSheetMode("view");
    showToast("تم إلغاء التغييرات غير المحفوظة.");
  };

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("ledger-unsaved-change", {
      detail: {
        source: "accounting-sheet",
        dirty: accountingRowsDirty || accountingExtrasDirty,
        label: "القائمة الحسابية",
        save: saveAccountingInvoiceExtras,
        cancel: cancelAccountingRows,
      },
    }));
    return () => {
      window.dispatchEvent(new CustomEvent("ledger-unsaved-change", { detail: { source: "accounting-sheet", dirty: false } }));
    };
  }, [accountingRowsDirty, accountingDraftRows, selectedCustomer?.id, accountingInvoiceExtrasDraft, savedAccountingExtras, isInstallmentAgreementFormOpen, activeAccountingSheetId]);

  const saveAccountingRow = () => {
    if (!selectedCustomer) return;
    const details = accountingRowDraft.details.trim();
    const quantity = Number(accountingRowDraft.quantity);
    const unitPrice = Number(accountingRowDraft.unitPrice);
    if (!details || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      showToast("أدخل التفاصيل والكمية والسعر بشكل صحيح.");
      return;
    }
    const currentRows = accountingDraftRows;
    const row: AccountingSheetRow = {
      id: editingAccountingRowId || `asr-${Date.now()}`,
      details,
      quantity,
      unit: accountingRowDraft.unit.trim() || "قطعة",
      unitPrice,
      total: quantity * unitPrice,
    };
    persistAccountingRows(editingAccountingRowId
      ? currentRows.map((item) => item.id === editingAccountingRowId ? row : item)
      : [...currentRows, row]);
    setAccountingRowDraft({ details: "", quantity: "1", unit: "قطعة", unitPrice: "" });
    setEditingAccountingRowId(null);
    showToast(editingAccountingRowId ? "تم تعديل البند في المسودة؛ احفظ التغييرات لتثبيتها." : "تمت إضافة البند إلى المسودة؛ احفظ التغييرات لتثبيتها.");
  };

  const startEditAccountingRow = (row: AccountingSheetRow) => {
    setEditingAccountingRowId(row.id);
    setAccountingRowDraft({ details: row.details || "", quantity: String(row.quantity ?? 1), unit: row.unit || "قطعة", unitPrice: String(row.unitPrice ?? 0) });
  };

  const deleteAccountingRow = (rowId: string) => {
    if (!selectedCustomer) return;
    if (!window.confirm("هل تريد حذف هذا البند من القائمة الحسابية؟")) return;
    persistAccountingRows(accountingDraftRows.filter((row) => row.id !== rowId));
    if (editingAccountingRowId === rowId) {
      setEditingAccountingRowId(null);
      setAccountingRowDraft({ details: "", quantity: "1", unit: "قطعة", unitPrice: "" });
    }
    showToast("تم حذف البند من المسودة؛ احفظ التغييرات لتثبيتها.");
  };

  const insertAccountingRow = (position: "above" | "below") => {
    if (!selectedCustomer) return;
    const rows = [...accountingDraftRows];
    if (rows.length === 0) {
      rows.push({ id: "asr-" + selectedCustomer.id + "-" + Date.now(), details: "", quantity: 0, unit: "", unitPrice: 0, total: 0, isManual: true });
      setAccountingDraftRows(rows);
      persistAccountingRows(rows);
      setAccountingSelectedRow(0);
      window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-accounting-cell="0-details"]')?.focus(), 0);
      return;
    }
    const selectedIndex = Math.min(Math.max(0, accountingSelectedRow), rows.length - 1);
    const insertIndex = position === "above" ? selectedIndex : selectedIndex + 1;
    rows.splice(insertIndex, 0, { id: "asr-" + selectedCustomer.id + "-" + Date.now(), details: "", quantity: 0, unit: "", unitPrice: 0, total: 0, isManual: true });
    setAccountingDraftRows(rows);
    persistAccountingRows(rows);
    setAccountingSelectedRow(insertIndex);
    window.setTimeout(() => document.querySelector<HTMLInputElement>('[data-accounting-cell="' + insertIndex + '-details"]')?.focus(), 0);
  };
  const moveAccountingSelectedRow = (direction: -1 | 1) => {
    const rows = [...accountingDraftRows]; const from = accountingSelectedRow; let to = from + direction;
    if (!rows[from]) return;
    while (rows[to] && inSummary(rows[to]) !== inSummary(rows[from])) to += direction;
    if (from < 0 || from >= rows.length || to < 0 || to >= rows.length) return;
    const item = rows[from]; rows[from] = rows[to]; rows[to] = item;
    setAccountingDraftRows(rows); persistAccountingRows(rows); setAccountingSelectedRow(to);
  };
  const deleteAccountingSelectedRow = () => {
    if (!selectedCustomer || accountingSelectedRow < 0 || accountingSelectedRow >= accountingDraftRows.length) { showToast("حدد صفاً فعلياً لحذفه أولاً."); return; }
    if (!window.confirm(summarySelected ? "حذف هذا البند من الملخص فقط؟ سيبقى الحساب الأصلي محفوظاً." : "هل تريد حذف الصف المحدد بالكامل من الجدول؟")) return;
    const rows = [...accountingDraftRows];
    rows.splice(accountingSelectedRow, 1);
    setAccountingDraftRows(rows);
    persistAccountingRows(rows);
    if (summarySelected) {
      setAccountingSelectedRow(rows.findIndex(row => !inSummary(row)));
      setAccountingCursorSelected(false);
      setAccountingToolbarTab("font");
    } else setAccountingSelectedRow(Math.min(Math.max(0, accountingSelectedRow - 1), Math.max(0, rows.length - 1)));
    if (editingAccountingRowId && !rows.some((row) => row.id === editingAccountingRowId)) setEditingAccountingRowId(null);
    showToast(summarySelected ? "تم حذف البند من الملخص. احفظ التغييرات لتثبيت الحذف." : "تم حذف الصف بالكامل من الجدول.");
  };
  const clearAccountingSelectedAmount = () => {
    const selected = accountingDraftRows[accountingSelectedRow]; if (!selected || selected.isSeparator || selected.sheetReference) return;
    const rows = accountingDraftRows.map((row, index) => index === accountingSelectedRow ? { ...row, unitPrice: 0, total: 0 } : row);
    setAccountingDraftRows(rows); persistAccountingRows(rows); showToast("تم تفريغ مبلغ الصف المحدد.");
  };
  const clearAccountingSheet = () => {
    if (!selectedCustomer || !window.confirm('هل تريد تفريغ جميع بنود القائمة الحسابية للزبون "' + selectedCustomer.name + '"؟')) return;
    setAccountingDraftRows([]); persistAccountingRows([]); setAccountingSelectedRow(0); showToast("تم تفريغ القائمة الحسابية.");
  };
  const sheetPrint=activeAccountingSheet?.printSnapshot===undefined?sheetDefault:activeAccountingSheet.printSnapshot;
  const sheetSettings=sheetPrint?invoicePrintSettings(sheetPrint,settings):settings;
  const printDesign=(kind:"statement"|"sheets")=>(kind==="statement"?statementPrint:sheetPrint)?.design;
  const handlePrintAccountingSheet = async () => {
    if (isAccountingPrinting) return; setIsAccountingPrinting(true);
    try { const design=printDesign("sheets");
      if(design&&selectedCustomer&&activeAccountingSheet){await output(design,sheetDoc(selectedCustomer,{...activeAccountingSheet,rows:accountingDraftRows,invoiceExtras:accountingInvoiceExtrasDraft}),sheetSettings,"print");return}
      await printElement("accounting-report-document", { title: "قائمة_حسابية_" + (selectedCustomer?.name || "زبون") }); }
    catch (error) { console.error("Accounting sheet print failed:", error); showToast("تعذرت الطباعة. حاول مرة أخرى."); }
    finally { setIsAccountingPrinting(false); }
  };
  const handleExportAccountingSheetPDF = async () => {
    if (isAccountingExportingPDF) return; setIsAccountingExportingPDF(true);
    try { const design=printDesign("sheets");
      if(design&&selectedCustomer&&activeAccountingSheet){await output(design,sheetDoc(selectedCustomer,{...activeAccountingSheet,rows:accountingDraftRows,invoiceExtras:accountingInvoiceExtrasDraft}),sheetSettings,"pdf");return}
      await exportElementToPDF("accounting-report-document", { filename: "قائمة_حسابية_" + (selectedCustomer?.name || "زبون") }); showToast("تم تجهيز طلب حفظ PDF."); }
    catch (error) { console.error("Accounting sheet PDF export failed:", error); showToast("تعذر حفظ PDF. حاول مرة أخرى."); }
    finally { setIsAccountingExportingPDF(false); }
  };

  // The accounting list is an independent customer-owned ledger and remains available even when empty.


  // Keep the selected statement inside the active category. A category with
  // no statements intentionally stays empty so its create action can be shown.
  useLayoutEffect(() => {
    if (selectedCustomerId && selectedCustomer) {
      const custInvs = invoices.filter((inv) => inv.customerId === selectedCustomerId && !inv.isDeleted);
      if (custInvs.length > 0) {
        const isCategoryScoped = ledgerDisplayMode === "vertical" && activeVerticalCategoryId !== "__all__";
        const scopedInvoices = isCategoryScoped
          ? custInvs.filter(invoice => activeVerticalCategoryId === "__uncategorized__" ? !getVerticalCategoryId(invoice) : getVerticalCategoryId(invoice) === activeVerticalCategoryId)
          : custInvs;
        if (scopedInvoices.length > 0) {
          if (!selectedInvoiceId || !scopedInvoices.some((inv) => inv.id === selectedInvoiceId)) setSelectedInvoiceId(scopedInvoices[0].id);
        } else if (isCategoryScoped && selectedInvoiceId && custInvs.some(invoice => invoice.id === selectedInvoiceId)) {
          setSelectedInvoiceId(null);
        }
      } else if (ledgerDisplayMode !== "accounting") {
        const newInv = addInvoice({
        printSnapshot:statementDefault,
          invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
          displayName: "كشف الحساب 1",
          verticalCategoryId: currentVerticalCategories.find(category => category.name === "تصنيف 1")?.id || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer.id}-default`,
          date: new Date().toISOString().split("T")[0],
          customerId: selectedCustomer.id,
          customerName: selectedCustomer.name,
          customerPhone: selectedCustomer.phone,
          customerAddress: selectedCustomer.address || "",
          items: [],
          grandTotal: 0,
          paidAmount: 0,
          remainingAmount: 0,
          notes: "",
          employeeName: "المحاسب",
          signature: "",
        });
        setSelectedInvoiceId(newInv.id);
      }
    }
  }, [selectedCustomerId, invoices, selectedInvoiceId, selectedCustomer, ledgerDisplayMode, activeVerticalCategoryId]);

  // --- ADVANCED COMMERCIAL ACCOUNTING STATES ---
  const [invColumns, setInvColumns] = useState<{ id: string; label: string; type: string; width?: string }[]>([
    { id: "amount", label: "المبلغ", type: "amount", width: "150px" },
    { id: "details", label: "البيـــــــــــــــــــــــــــــــــــان (التفاصيل)", type: "details" },
  ]);

  const [focusedRowIdx, setFocusedRowIdx] = useState<number | null>(null);

  // Undo/Redo stacks
  const [history, setHistory] = useState<{ items: any[]; paidAmount: number; columns: any[] }[]>([]);
  const [historyPointer, setHistoryPointer] = useState<number>(-1);

  // Excel paste modal state
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pasteText, setPasteText] = useState("");

  // Editing column header state
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnLabel, setEditingColumnLabel] = useState("");

  // Helper to push history
  const pushHistory = (items: any[], paid: number, cols: any[]) => {
    const newHistory = history.slice(0, historyPointer + 1);
    newHistory.push({
      items: JSON.parse(JSON.stringify(items)),
      paidAmount: paid,
      columns: JSON.parse(JSON.stringify(cols)),
    });
    if (newHistory.length > 50) {
      newHistory.shift();
    }
    setHistory(newHistory);
    setHistoryPointer(newHistory.length - 1);
  };

  const getGrandTotal = (items: any[]) => {
    return items
      .filter((item) => item && item.details && item.details.trim() !== "" && !item.isPaymentRow && !item.isRemainingRow && !item.isSeparator)
      .reduce((acc, item) => acc + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0), 0);
  };

  const handleUndo = () => {
    if (historyPointer > 0) {
      const prev = history[historyPointer - 1];
      setNewInvItems(prev.items);
      setNewInvPaidAmount(prev.paidAmount);
      setInvColumns(prev.columns);
      setHistoryPointer(historyPointer - 1);
    }
  };

  const handleRedo = () => {
    if (historyPointer < history.length - 1) {
      const next = history[historyPointer + 1];
      setNewInvItems(next.items);
      setNewInvPaidAmount(next.paidAmount);
      setInvColumns(next.columns);
      setHistoryPointer(historyPointer + 1);
    }
  };

  // Keyboard undo/redo listener
  React.useEffect(() => {
    const handleKeyDownGlobal = (e: KeyboardEvent) => {
      if (!isAddingInvoice && !editingInvoice) return;
      if (e.ctrlKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if (e.ctrlKey && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", handleKeyDownGlobal);
    return () => window.removeEventListener("keydown", handleKeyDownGlobal);
  }, [isAddingInvoice, editingInvoice, historyPointer, history]);

  // Customer summaries come from the two debt ledgers; payment view-models are only for receipt display.
  const getCustomerStats = (custId: string) => {
    const custInvoices = invoices.filter((inv) => !inv.isDeleted && inv.customerId === custId);
    const customer = customers.find((entry) => entry.id === custId);
    const custPayments = payments.filter((payment) => payment.customerId === custId);
    const totals = customer
      ? getCustomerLedgerTotals(customer, invoices)
      : { sales: 0, paid: 0, remaining: 0, capital: 0, quantity: 0 };

    return {
      totalDebts: totals.sales,
      totalPaid: totals.paid,
      totalRemaining: totals.remaining,
      invoiceCount: custInvoices.length,
      custInvoices,
      custPayments,
    };
  };

  // --- INDEPENDENT SEQUENCE PER FOLDER (تسلسل مستقل لكل حافظة) ---
  // Group customers by folder and sort them stably to establish an independent 1-based sequence
  const folderCustomersMap = useMemo(() => {
    const map = new Map<string, Customer[]>();
    customers.filter((c) => !c.isDeleted).forEach((c) => {
      const fId = c.folderId || "none";
      if (!map.has(fId)) {
        map.set(fId, []);
      }
      map.get(fId)!.push(c);
    });

    // Sort each folder's list: by explicit sequence if defined, otherwise by creation order / original index
    map.forEach((list) => {
      list.sort((a, b) => {
        if (a.sequence !== undefined && b.sequence !== undefined) {
          return a.sequence - b.sequence;
        }
        if (a.sequence !== undefined) return -1;
        if (b.sequence !== undefined) return 1;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
    });

    return map;
  }, [customers]);

  // Lookup sequence information for any customer within their folder
  const getCustomerSequenceInFolder = (customer: Customer): { seq: number; folderName: string; totalInFolder: number } => {
    const fId = customer.folderId || "none";
    const list = folderCustomersMap.get(fId) || [];
    const idx = list.findIndex((c) => c.id === customer.id);
    const seq = customer.sequence !== undefined && customer.sequence > 0
      ? customer.sequence
      : (idx >= 0 ? idx + 1 : 1);

    const folder = folders.find((f) => f.id === customer.folderId);
    const folderName = folder ? folder.name : "الحافظة العامة";
    return { seq, folderName, totalInFolder: list.length };
  };

  const handleOpenSequenceModal = (customer: Customer) => {
    const seqInfo = getCustomerSequenceInFolder(customer);
    setSequenceModal({
      isOpen: true,
      customer,
      currentSeq: seqInfo.seq,
      totalInFolder: seqInfo.totalInFolder,
      folderName: seqInfo.folderName,
      targetSeq: seqInfo.seq,
    });
  };

  const handleSaveCustomerSequence = (customer: Customer, targetSeq: number) => {
    if (!updateCustomer) return;
    const fId = customer.folderId || "none";
    const list = [...(folderCustomersMap.get(fId) || [])];
    const currentIndex = list.findIndex((c) => c.id === customer.id);
    if (currentIndex === -1) return;

    const clampedSeq = Math.max(1, Math.min(targetSeq, list.length));
    const [moved] = list.splice(currentIndex, 1);
    list.splice(clampedSeq - 1, 0, moved);

    // Re-index all customers in this folder to ensure consecutive 1..N numbers
    list.forEach((c, idx) => {
      const assigned = idx + 1;
      updateCustomer({ ...c, sequence: assigned });
    });

    const seqInfo = getCustomerSequenceInFolder(customer);
    showToast(`تم تعيين تسلسل الزبون "${customer.name}" إلى رقم #${clampedSeq} في حافظة "${seqInfo.folderName}" بنجاح!`);
    setSequenceModal(null);
  };

  const handleSaveSequenceModal = () => {
    if (!sequenceModal) return;
    handleSaveCustomerSequence(sequenceModal.customer, sequenceModal.targetSeq);
  };

  const handleMoveCustomerSequence = (customer: Customer, direction: "up" | "down") => {
    if (!updateCustomer) return;
    const fId = customer.folderId || "none";
    const list = [...(folderCustomersMap.get(fId) || [])];
    const currentIndex = list.findIndex((c) => c.id === customer.id);
    if (currentIndex === -1) return;

    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const [moved] = list.splice(currentIndex, 1);
    list.splice(targetIndex, 0, moved);

    list.forEach((c, idx) => {
      const assigned = idx + 1;
      updateCustomer({ ...c, sequence: assigned });
    });

    showToast(`تم ${direction === "up" ? "تقديم" : "تأخير"} تسلسل "${customer.name}" إلى #${targetIndex + 1}`);
  };

  // Filter and sort customers by search, selected folder, and independent sequence
  const filteredCustomers = useMemo(() => {
    const list = customers.filter((c) => !c.isDeleted).filter((c) => {
      const matchesSearch =
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.phone.includes(searchQuery) ||
        (c.address && c.address.toLowerCase().includes(searchQuery.toLowerCase()));

      if (!matchesSearch) return false;

      if (selectedFolderId === "all") return true;
      if (selectedFolderId === "uncategorized") return !c.folderId;
      return c.folderId === selectedFolderId;
    });

    return list.sort((a, b) => {
      const seqA = getCustomerSequenceInFolder(a);
      const seqB = getCustomerSequenceInFolder(b);

      if (selectedFolderId !== "all") {
        return seqA.seq - seqB.seq;
      }

      const fA = a.folderId || "none";
      const fB = b.folderId || "none";
      if (fA !== fB) {
        return fA.localeCompare(fB);
      }
      return seqA.seq - seqB.seq;
    });
  }, [customers, searchQuery, selectedFolderId, folders, folderCustomersMap]);

  // Form helpers
  const handleStartEditInvoice = (inv: Invoice) => {
    setEditingInvoice(inv);
    setIsAddingInvoice(false);
    setIsRecordingPayment(false);

    // Pre-fill fields
    setNewInvDate(inv.date);
    setNewInvDueDate(inv.dueDate || "");
    setNewInvNumber(inv.invoiceNumber);
    setNewInvPaidAmount(inv.paidAmount);
    setNewInvNotes(inv.notes || "");
    setNewInvEmployee(inv.employeeName || "");
    setNewInvSignature(inv.signature || "موقع إلكترونياً");

    // Copy columns
    const defaultCols = [
      { id: "amount", label: "المبلغ", type: "amount", width: "150px" },
      { id: "details", label: "البيـــــــــــــــــــــــــــــــــــان (التفاصيل)", type: "details" },
    ];
    const loadedCols = inv.columns || defaultCols;
    setInvColumns(loadedCols);

    // Copy items, retaining accounting separators properly, and pad with empty rows up to 12 rows total
    const existingItems = inv.items.map((item) => {
      if (item.isSeparator) {
        return {
          id: item.id || `sep-${Date.now()}`,
          details: item.details || "فاصلة حساب",
          quantity: 1,
          unitPrice: 0,
          total: 0,
          isSeparator: true,
          paidAmount: Number(item.paidAmount) || 0,
          subtotal: Number(item.subtotal) || 0,
          remainingAmount: Number(item.remainingAmount) || 0,
          paidDate: item.paidDate || getCurrentDateFormatted(),
          paidDay: item.paidDay || getArabicDayName(item.paidDate || getCurrentDateFormatted()),
          paidTime: item.paidTime || getCurrentTimeFormatted(),
          paidNote: item.paidNote || "",
        };
      }
      const itemCopy: any = {
        details: item.details,
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      };
      // copy extra fields
      Object.keys(item).forEach((k) => {
        if (!["details", "productId", "quantity", "unitPrice", "total", "id", "isSeparator"].includes(k)) {
          itemCopy[k] = item[k];
        }
      });
      return itemCopy;
    });

    const calculatedItems = calculateCumulativeSeparators(existingItems);
    const paddedItems = [
      ...calculatedItems,
      ...Array.from({ length: Math.max(0, 12 - calculatedItems.length) }, () => ({
        details: "",
        quantity: 1,
        unitPrice: 0,
      }))
    ];
    setNewInvItems(paddedItems);
    setHistory([{ items: JSON.parse(JSON.stringify(paddedItems)), paidAmount: inv.paidAmount, columns: JSON.parse(JSON.stringify(loadedCols)) }]);
    setHistoryPointer(0);
  };

  const handleAddItem = () => {
    const items = [...newInvItems, { details: "", quantity: 1, unitPrice: 0 }];
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
    pushHistory(calculated, newInvPaidAmount, invColumns);
  };

  const handleAddSeparatorRow = (afterIndex?: number) => {
    const todayDate = getCurrentDateFormatted();
    const dayName = getArabicDayName(todayDate);
    const timeStr = getCurrentTimeFormatted();

    const newSeparator: any = {
      id: `sep-${Date.now()}`,
      details: "فاصلة حساب",
      quantity: 1,
      unitPrice: 0,
      total: 0,
      isSeparator: true,
      paidAmount: 0,
      paidDate: todayDate,
      paidDay: dayName,
      paidTime: timeStr,
      paidNote: "",
    };

    let updatedItems = [...newInvItems];
    if (typeof afterIndex === "number" && afterIndex >= 0 && afterIndex < updatedItems.length) {
      updatedItems.splice(afterIndex + 1, 0, newSeparator);
    } else {
      // Find the last filled item to insert after it, or append
      const lastFilledIdx = updatedItems.reduce((lastIdx, item, idx) => {
        return ((item.details && item.details.trim() !== "") || item.isSeparator) ? idx : lastIdx;
      }, -1);

      if (lastFilledIdx >= 0) {
        updatedItems.splice(lastFilledIdx + 1, 0, newSeparator);
      } else {
        updatedItems.unshift(newSeparator);
      }
    }

    const calculated = calculateCumulativeSeparators(updatedItems);
    setNewInvItems(calculated);
    pushHistory(calculated, newInvPaidAmount, invColumns);
  };

  const handleUpdateSeparatorPaid = (index: number, paidValue: number) => {
    const items = [...newInvItems];
    items[index] = {
      ...items[index],
      paidAmount: Number(paidValue) || 0,
    };
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);

    // Automatically sync total paid amount from all separators if present
    const totalSeparatorsPaid = calculated
      .filter((it) => it.isSeparator)
      .reduce((sum, it) => sum + (Number(it.paidAmount) || 0), 0);
    if (totalSeparatorsPaid > 0) {
      setNewInvPaidAmount(totalSeparatorsPaid);
    }
  };

  const handleUpdateSeparatorField = (index: number, field: string, value: any) => {
    const items = [...newInvItems];
    items[index] = {
      ...items[index],
      [field]: value,
    };
    if (field === "paidDate") {
      items[index].paidDay = getArabicDayName(value);
    }
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
  };

  const handleClearModalRows = () => {
    const emptyRows = [
      { details: "", quantity: 1, unitPrice: 0 },
      { details: "", quantity: 1, unitPrice: 0 },
      { details: "", quantity: 1, unitPrice: 0 },
    ];
    setNewInvItems(emptyRows);
    setNewInvPaidAmount(0);
    pushHistory(emptyRows, 0, invColumns);
    showToast("تم إفراغ جدول الفاتورة بنجاح!");
  };

  const handleMoveRow = (index: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newInvItems.length) return;
    const items = [...newInvItems];
    const temp = items[index];
    items[index] = items[targetIdx];
    items[targetIdx] = temp;
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
    pushHistory(calculated, newInvPaidAmount, invColumns);
  };

  const handleInsertRow = (idx: number, position: "before" | "after") => {
    const items = [...newInvItems];
    const targetIdx = position === "before" ? idx : idx + 1;
    items.splice(targetIdx, 0, { details: "", quantity: 1, unitPrice: 0 });
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
    pushHistory(calculated, newInvPaidAmount, invColumns);
  };

  const handleRemoveRow = (idx: number) => {
    const items = [...newInvItems];
    items.splice(idx, 1);
    if (items.length === 0) {
      items.push({ details: "", quantity: 1, unitPrice: 0 });
    }
    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
    pushHistory(calculated, newInvPaidAmount, invColumns);
  };

  const handleAddColumn = () => {
    const colId = `custom_${Date.now()}`;
    const newCol = { id: colId, label: "عمود جديد", type: "custom", width: "100px" };
    const updatedCols = [...invColumns, newCol];
    setInvColumns(updatedCols);

    const updatedItems = newInvItems.map((item) => ({
      ...item,
      [colId]: "",
    }));
    setNewInvItems(updatedItems);
    pushHistory(updatedItems, newInvPaidAmount, updatedCols);
  };

  const handleRemoveColumn = (colId: string) => {
    if (colId === "details" || colId === "amount") {
      alert("لا يمكن حذف الأعمدة الأساسية للفاتورة.");
      return;
    }
    const updatedCols = invColumns.filter((col) => col.id !== colId);
    setInvColumns(updatedCols);

    const updatedItems = newInvItems.map((item) => {
      const newItem = { ...item };
      delete newItem[colId];
      return newItem;
    });
    setNewInvItems(updatedItems);
    pushHistory(updatedItems, newInvPaidAmount, updatedCols);
  };

  const handleRenameColumn = (colId: string, newLabel: string) => {
    const updatedCols = invColumns.map((col) =>
      col.id === colId ? { ...col, label: newLabel } : col
    );
    setInvColumns(updatedCols);
    pushHistory(newInvItems, newInvPaidAmount, updatedCols);
  };

  const handleMoveColumn = (idx: number, direction: "left" | "right") => {
    const updatedCols = [...invColumns];
    const targetIdx = direction === "left" ? idx - 1 : idx + 1;
    if (targetIdx >= 0 && targetIdx < updatedCols.length) {
      const temp = updatedCols[idx];
      updatedCols[idx] = updatedCols[targetIdx];
      updatedCols[targetIdx] = temp;
      setInvColumns(updatedCols);
      pushHistory(newInvItems, newInvPaidAmount, updatedCols);
    }
  };

  const handleSelectProduct = (index: number, prod: Product) => {
    const items = [...newInvItems];
    items[index] = {
      ...items[index],
      details: prod.name,
      productId: prod.id,
      quantity: items[index].quantity || 1,
      unitPrice: prod.salePrice,
    };
    setNewInvItems(items);
    pushHistory(items, newInvPaidAmount, invColumns);
  };

  const handleItemChange = (index: number, field: string, value: any) => {
    const items = [...newInvItems];
    items[index] = {
      ...items[index],
      [field]: value,
    };

    // If updating payment row price, sync with paidAmount and update remaining amount
    if (items[index].isPaymentRow && field === "unitPrice") {
      const newPaid = Number(value) || 0;
      setNewInvPaidAmount(newPaid);
      
      const subTotal = items
        .filter((item) => item.details.trim() !== "" && !item.isPaymentRow && !item.isRemainingRow)
        .reduce((acc, item) => acc + (Number(item.unitPrice) || 0), 0);
        
      const remIdx = items.findIndex((item) => item.isRemainingRow);
      if (remIdx !== -1) {
        items[remIdx] = {
          ...items[remIdx],
          unitPrice: Math.max(0, subTotal - newPaid),
        };
      }
    }

    // If updating regular item prices, automatically update the remaining amount if a remaining row exists
    if (!items[index].isPaymentRow && !items[index].isRemainingRow && field === "unitPrice") {
      const subTotal = items
        .filter((item) => item.details.trim() !== "" && !item.isPaymentRow && !item.isRemainingRow)
        .reduce((acc, item) => acc + (Number(item.unitPrice) || 0), 0);

      const payIdx = items.findIndex((item) => item.isPaymentRow);
      const paid = payIdx !== -1 ? (Number(items[payIdx].unitPrice) || 0) : newInvPaidAmount;

      const remIdx = items.findIndex((item) => item.isRemainingRow);
      if (remIdx !== -1) {
        items[remIdx] = {
          ...items[remIdx],
          unitPrice: Math.max(0, subTotal - paid),
        };
      }
    }

    const calculated = calculateCumulativeSeparators(items);
    setNewInvItems(calculated);
  };

  const handleAddPaymentRows = () => {
    // Check if payment row already exists in newInvItems
    const hasPayment = newInvItems.some((item) => item.isPaymentRow);
    if (hasPayment) {
      alert("صف التسديد موجود بالفعل في الفاتورة.");
      return;
    }

    // Calculate sum of regular items (excluding any payment/remaining rows)
    const itemsWithoutPayment = newInvItems.filter(
      (item) => item.details.trim() !== "" && !item.isPaymentRow && !item.isRemainingRow
    );

    const subTotal = itemsWithoutPayment.reduce(
      (acc, item) => acc + (Number(item.unitPrice) || 0),
      0
    );

    const paymentVal = Number(newInvPaidAmount) || 0;
    const remainingVal = Math.max(0, subTotal - paymentVal);

    // Create payment row
    const paymentRow = {
      details: "التسديد",
      quantity: 1,
      unitPrice: paymentVal,
      isPaymentRow: true,
    };

    // Create remaining row
    const remainingRow = {
      details: "المتبقي",
      quantity: 1,
      unitPrice: remainingVal,
      isRemainingRow: true,
    };

    // Filter out completely empty rows and append, then pad to at least 12 rows
    const nonEmptyItems = newInvItems.filter((item) => item.details.trim() !== "");
    const updatedItems = [...nonEmptyItems, paymentRow, remainingRow];

    // Pad to 12 if less
    const finalItems = [
      ...updatedItems,
      ...Array.from({ length: Math.max(0, 12 - updatedItems.length) }, () => ({
        details: "",
        quantity: 1,
        unitPrice: 0,
      })),
    ];

    setNewInvItems(finalItems);
    pushHistory(finalItems, paymentVal, invColumns);
  };

  const handleCellBlur = () => {
    pushHistory(newInvItems, newInvPaidAmount, invColumns);
  };

  const handleImportPastedRows = (text: string) => {
    if (!text.trim()) return;
    const lines = text.split("\n");
    const parsed: any[] = [];

    lines.forEach((line) => {
      if (!line.trim()) return;
      const cells = line.split(/\t/);
      if (cells.length > 0) {
        const details = cells[0]?.trim() || "";
        let amountVal = 0;
        if (cells.length === 2) {
          amountVal = Number(cells[1]?.replace(/[^\d.]/g, "")) || 0;
        } else if (cells.length > 2) {
          amountVal = Number(cells[1]?.replace(/[^\d.]/g, "")) || Number(cells[2]?.replace(/[^\d.]/g, "")) || 0;
        }

        const rowObj: any = { details, quantity: 1, unitPrice: amountVal };

        let cellIdx = 3;
        invColumns.forEach((col) => {
          if (col.type === "custom" && cells[cellIdx]) {
            rowObj[col.id] = cells[cellIdx].trim();
            cellIdx++;
          }
        });

        parsed.push(rowObj);
      }
    });

    if (parsed.length > 0) {
      const isAllCurrentEmpty = newInvItems.every((item) => item.details.trim() === "");
      let updatedItems = [];
      if (isAllCurrentEmpty) {
        updatedItems = parsed;
      } else {
        const nonEmpty = newInvItems.filter((item) => item.details.trim() !== "");
        updatedItems = [...nonEmpty, ...parsed];
      }

      while (updatedItems.length < 12) {
        updatedItems.push({ details: "", quantity: 1, unitPrice: 0 });
      }

      setNewInvItems(updatedItems);
      pushHistory(updatedItems, newInvPaidAmount, invColumns);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, rowIdx: number, colIdx: number, colId: string) => {
    if (e.key === "Enter") {
      e.preventDefault();

      const colOrder = invColumns.filter((c) => c.type !== "num" && c.type !== "amount").map((c) => c.id);
      let nextRowIdx = rowIdx;
      let nextColIdx = colIdx + 1;
      if (nextColIdx >= colOrder.length) {
        nextColIdx = 0;
        nextRowIdx = rowIdx + 1;
      }

      if (nextRowIdx < newInvItems.length) {
        const nextColId = colOrder[nextColIdx];
        const nextInput = document.getElementById(`input-${nextRowIdx}-${nextColId}`);
        if (nextInput) {
          nextInput.focus();
          (nextInput as any).select?.();
        }
      } else {
        handleAddItem();
        setTimeout(() => {
          const nextColId = colOrder[0];
          const nextInput = document.getElementById(`input-${nextRowIdx}-${nextColId}`);
          if (nextInput) {
            nextInput.focus();
          }
        }, 80);
      }
    }
  };

  const handleInvoiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    // Build items with total, ID, and separator details
    const formattedItems: InvoiceItem[] = newInvItems
      .filter((item) => (item.details && item.details.trim() !== "") || item.isSeparator)
      .map((item, idx) => {
        if (item.isSeparator) {
          return {
            id: item.id || `sep-${Date.now()}-${idx}`,
            details: item.details || "فاصلة حساب",
            quantity: 1,
            unitPrice: 0,
            total: 0,
            isSeparator: true,
            paidAmount: Number(item.paidAmount) || 0,
            subtotal: Number(item.subtotal) || 0,
            remainingAmount: Number(item.remainingAmount) || 0,
            paidDate: item.paidDate || getCurrentDateFormatted(),
            paidDay: item.paidDay || getArabicDayName(item.paidDate || getCurrentDateFormatted()),
            paidTime: item.paidTime || getCurrentTimeFormatted(),
            paidNote: item.paidNote || "",
          } as any;
        }

        const quantity = Number(item.quantity) || 1;
        const unitPrice = Number(item.unitPrice) || 0;
        const total = quantity * unitPrice;

        const itemObj: any = {
          createdAt: item.createdAt || (editingInvoice?.items.some(row => row.id === item.id) ? undefined : new Date().toISOString()),
          id: item.id || `item-${Date.now()}-${idx}`,
          details: item.details,
          productId: item.productId,
          quantity,
          unitPrice,
          total,
        };
        // Copy any custom column values
        Object.keys(item).forEach((k) => {
          if (!["details", "productId", "quantity", "unitPrice", "total", "id", "isSeparator"].includes(k)) {
            itemObj[k] = item[k];
          }
        });
        return itemObj as InvoiceItem;
      });

    if (formattedItems.length === 0) {
      alert("الرجاء إضافة بند واحد على الأقل يحتوي على تفاصيل صالحة.");
      return;
    }

    const calculatedItems = calculateCumulativeSeparators(formattedItems);

    // Validate linked stock items before saving: prevent invoices from silently overselling inventory.
    // When editing an existing invoice, add its previous linked quantities back to the available stock first.
    const requestedByProduct = new Map<string, number>();
    const previousByProduct = new Map<string, number>();
    calculatedItems.forEach((item) => {
      if (!item.productId || item.isSeparator || item.isPaymentRow || item.isRemainingRow) return;
      const qty = Number(item.quantity) || 0;
      requestedByProduct.set(item.productId, (requestedByProduct.get(item.productId) || 0) + Math.max(0, qty));
    });
    if (editingInvoice) {
      (editingInvoice.items || []).forEach((item) => {
        if (!item.productId || item.isSeparator || item.isPaymentRow || item.isRemainingRow) return;
        const qty = Number(item.quantity) || 0;
        previousByProduct.set(item.productId, (previousByProduct.get(item.productId) || 0) + Math.max(0, qty));
      });
    }
    for (const [productId, requestedQty] of requestedByProduct) {
      const product = products.find((item) => item.id === productId);
      if (!product) continue;
      const availableQty = (Number(product.quantity) || 0) + (previousByProduct.get(productId) || 0);
      if (requestedQty > availableQty) {
        alert(
          `الكمية غير كافية للصنف "${product.name}". المتاح: ${availableQty} ${product.unitName || "قطعة"}، والمطلوب: ${requestedQty}. حدّث المخزون أو قلّل الكمية قبل حفظ الفاتورة.`
        );
        return;
      }
    }

    // Calculate grand total excluding special payment/remaining rows and separators
    const grandTotal = calculatedItems
      .filter((item) => !item.isPaymentRow && !item.isRemainingRow && !item.isSeparator)
      .reduce((acc, item) => acc + item.total, 0);

    const totalSeparatorsPaid = calculatedItems
      .filter((it) => it.isSeparator || it.isPaymentRow)
      .reduce((sum, it) => sum + (Number(it.isSeparator ? it.paidAmount : it.total || it.unitPrice) || 0), 0);

    const paidAmount = totalSeparatorsPaid > 0 ? totalSeparatorsPaid : (Number(newInvPaidAmount) || 0);
    const remainingAmount = Math.max(0, grandTotal - paidAmount);
    if(selectedCustomer&&!approveCredit(selectedCustomer,invoices,settings,remainingAmount-(editingInvoice?.remainingAmount||0),showToast))return;

    if (editingInvoice) {
      const prevPaid = Number(editingInvoice.paidAmount || 0);
      updateInvoice({
        ...editingInvoice,
        invoiceNumber: newInvNumber,
        date: newInvDate,
        dueDate: newInvDueDate || undefined,
        items: calculatedItems,
        grandTotal,
        paidAmount,
        remainingAmount,
        notes: newInvNotes,
        employeeName: newInvEmployee,
        signature: newInvSignature,
        columns: invColumns,
      });

      // 🔔 Trigger Event 3 Notification if paid amount increased in this modal save
      if (paidAmount > prevPaid) {
        const currentUserId = auth.currentUser?.uid || editingInvoice.userId;
        if (currentUserId) {
          const addedVal = paidAmount - prevPaid;
          const opId = `${editingInvoice.customerId}_${editingInvoice.id}_modal_${paidAmount}`;
          dispatchPaidAmountNotification(currentUserId, {
            operationId: opId,
            customerId: editingInvoice.customerId,
            customerName: editingInvoice.customerName || selectedCustomer.name,
            invoiceId: editingInvoice.id,
            paidAmount: addedVal,
            remainingAmount,
            currency: settings.currency,
          }).catch((e) => console.warn("Failed to dispatch modal paid amount notification:", e));
        }
      }

      setEditingInvoice(null);
    } else {
      addInvoice({
        printSnapshot:statementDefault,
        invoiceNumber: newInvNumber,
        date: newInvDate,
        dueDate: newInvDueDate || undefined,
        verticalCategoryId: currentVerticalCategories.find(category => category.id === activeVerticalCategoryId)?.id || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer.id}-default`,
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        customerPhone: selectedCustomer.phone,
        customerAddress: selectedCustomer.address,
        items: calculatedItems,
        grandTotal,
        paidAmount,
        remainingAmount,
        notes: newInvNotes,
        employeeName: newInvEmployee,
        signature: newInvSignature,
        columns: invColumns,
      });
    }

    // Reset Form
    setIsAddingInvoice(false);
    setNewInvDueDate("");
    const defaultCols = [
      { id: "amount", label: "المبلغ", type: "amount", width: "150px" },
      { id: "details", label: "البيـــــــــــــــــــــــــــــــــــان (التفاصيل)", type: "details" },
    ];
    setInvColumns(defaultCols);
    const initialItems = Array.from({ length: 12 }, () => ({ details: "", quantity: 1, unitPrice: 0 }));
    setNewInvItems(initialItems);
    setNewInvPaidAmount(0);
    setNewInvNotes("");
    setNewInvEmployee("");
    setNewInvNumber(`INV-${Date.now().toString().slice(-6)}`);
    setHistory([{ items: JSON.parse(JSON.stringify(initialItems)), paidAmount: 0, columns: JSON.parse(JSON.stringify(defaultCols)) }]);
    setHistoryPointer(0);
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) return;

    if (payAmount <= 0) {
      alert("الرجاء إدخال مبلغ دفع صالح أكبر من الصفر.");
      return;
    }

    if (!updateCustomer) {
      alert("تعذر تسجيل التسديد: تحديث سجل العميل غير متاح.");
      return;
    }
    const existingPayments = Array.isArray(selectedCustomer.accountingSheetPayments)
      ? selectedCustomer.accountingSheetPayments
      : [];
    void updateCustomer({
      ...selectedCustomer,
      accountingSheetPayments: [
        ...existingPayments,
        {
          id: `sheet-payment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          amount: Number(payAmount),
          date: payDate,
          method: payMethod,
          notes: payNotes.trim() || undefined,
        },
      ],
    });

    // Reset Form
    setIsRecordingPayment(false);
    setPayAmount(0);
    setPayNotes("");
  };

  const handlePrint = async () => {
    if (isPrinting) return;
    setIsPrinting(true);
    try {
      const design=printDesign("statement");
      if(design&&currentInvoice){await output(design,{...sale(currentInvoice,selectedCustomer||undefined,products,true),title:"كشف حساب",reference:currentInvoice.displayName||currentInvoice.invoiceNumber},statementSettings,"print");return}
      await printElement("paper-ledger", {
        title: `قائمة_حساب_${currentInvoice?.invoiceNumber || "فاتورة"}_${currentInvoice?.customerName || ""}`,
        onComplete: () => setIsPrinting(false),
      });
    } catch (err) {
      console.error("Print error:", err);
      setIsPrinting(false);
    } finally {
      setTimeout(() => setIsPrinting(false), 1500);
    }
  };

  const handleExportPDF = async () => {
    if (!currentInvoice || isExportingPDF) return;
    setIsExportingPDF(true);

    try {
      // Pause slightly so all pages render flat and visible in the DOM during export
      await new Promise((resolve) => setTimeout(resolve, 80));

      const design=printDesign("statement");
      if(design&&currentInvoice){await output(design,{...sale(currentInvoice,selectedCustomer||undefined,products,true),title:"كشف حساب",reference:currentInvoice.displayName||currentInvoice.invoiceNumber},statementSettings,"pdf");return}
      await exportElementToPDF("paper-ledger", {
        filename: `قائمة_حساب_${currentInvoice.invoiceNumber}_${currentInvoice.customerName || "عميل"}`,
        title: `قائمة حساب رقم ${currentInvoice.invoiceNumber} - ${currentInvoice.customerName || ""}`,
      });
    } catch (error) {
      console.error("PDF Export error:", error);
      alert("تعذر تصدير PDF: " + (error instanceof Error ? error.message : String(error)));
    } finally {
      setIsExportingPDF(false);
    }
  };

  // Specific invoice details view
  const currentInvoice = invoices.find((inv) => inv.id === selectedInvoiceId);
  const statementPrint=currentInvoice?.printSnapshot===undefined?statementDefault:currentInvoice.printSnapshot;
  const statementSettings=statementPrint?invoicePrintSettings(statementPrint,settings):settings;

  useLayoutEffect(() => {
    // Keep an intentionally empty category selected when its statement is cleared.
    if (selectedCustomer && currentInvoice?.customerId === selectedCustomer.id && currentInvoice.verticalCategoryId) {
      setActiveVerticalCategoryId(currentInvoice.verticalCategoryId);
    }
  }, [selectedCustomer?.id, selectedInvoiceId, currentInvoice?.customerId, currentInvoice?.verticalCategoryId]);

  const selectedCartProducts = Object.entries(productCartQuantities)
    .filter(([, quantity]) => (Number(quantity) || 0) > 0)
    .map(([productId]) => products.find((product) => product.id === productId && !product.isDeleted) || productCartProductSnapshots[productId])
    .filter((product): product is Product => Boolean(product));
  const captureProductCartSnapshots = (items: Product[]) => Object.fromEntries(items.map((product) => [product.id, {
    id: product.id,
    name: product.name,
    purchasePrice: Math.max(0, Math.round(Number(product.purchasePrice) || 0)),
    salePrice: Math.max(0, Math.round(Number(product.salePrice) || 0)),
    quantity: Math.max(0, Number(product.quantity) || 0),
    category: String(product.category || ""),
    unitName: String(product.unitName || "قطعة"),
    isDeleted: false,
    ...(product.barcode ? { barcode: product.barcode } : {}),
    ...(product.description ? { description: product.description } : {}),
  } as Product]));
  const persistProductCartReview = async (
    items: Product[],
    unitPrices: Record<string, number>,
    totals: Record<string, number>,
    unitDiscounts: Record<string, number>,
    discountTotals: Record<string, number>
  ) => {
    const userId = auth.currentUser?.uid;
    if (!userId || !selectedCustomer || !productCartInsertContext) {
      alert("تعذر حفظ سجل العربة. تأكد من تسجيل الدخول واختيار الزبون ومكان الإدراج.");
      return false;
    }
    const recordsCollection = collection(db, "users", userId, "productCartRecords");
    const recordId = activeProductCartRecordId || doc(recordsCollection).id;
    const existing = productCartRecords.find((record) => record.id === recordId);
    const now = Date.now();
    const productSnapshots = captureProductCartSnapshots(items);
    const recordName = existing?.name || ("عربة " + selectedCustomer.name + " — " + new Date(now).toLocaleString("ar-IQ"));
    await setDoc(doc(recordsCollection, recordId), {
      name: recordName,
      customerId: selectedCustomer.id,
      customerName: selectedCustomer.name,
      ledgerMode: productCartInsertContext.mode,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      quantities: { ...productCartQuantities },
      unitPrices: { ...unitPrices },
      totals: { ...totals },
      unitDiscounts: { ...unitDiscounts },
      discountTotals: { ...discountTotals },
      productSnapshots,
      insertionCount: Number(existing?.insertionCount) || 0,
      ...(existing?.lastInsertedAt ? { lastInsertedAt: existing.lastInsertedAt } : {}),
    }, { merge: true });
    setActiveProductCartRecordId(recordId);
    setProductCartProductSnapshots(productSnapshots);
    return true;
  };

  useEffect(() => {
    const userId = auth.currentUser?.uid;
    if (!userId || !activeProductCartRecordId || !isProductCartOpen || !selectedCustomer) return;
    const timer = window.setTimeout(() => {
      const productSnapshots = captureProductCartSnapshots(selectedCartProducts);
      void setDoc(doc(db, "users", userId, "productCartRecords", activeProductCartRecordId), {
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        quantities: { ...productCartQuantities },
        unitPrices: { ...productCartUnitPrices },
        totals: { ...productCartTotals },
        unitDiscounts: { ...productCartUnitDiscounts },
        discountTotals: { ...productCartDiscountTotals },
        productSnapshots,
        updatedAt: Date.now(),
      }, { merge: true }).catch((error) => console.error("Unable to save product cart changes:", error));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [activeProductCartRecordId, isProductCartOpen, selectedCustomer?.id, productCartQuantities, productCartUnitPrices, productCartTotals, productCartUnitDiscounts, productCartDiscountTotals, productCartProductSnapshots, products]);
  const getCartUnitPrice = (product: Product) => Math.max(0, Math.round(Number(productCartUnitPrices[product.id] ?? product.salePrice) || 0));
  const getCartLineTotal = (product: Product) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    return Math.max(0, Math.round(Number(productCartTotals[product.id] ?? (getCartUnitPrice(product) * quantity)) || 0));
  };
  const getCartUnitDiscount = (product: Product) => Math.min(getCartUnitPrice(product), Math.round(Number(productCartUnitDiscounts[product.id]) || 0));
  const getCartDiscountTotal = (product: Product) => Math.min(getCartLineTotal(product), Math.round(Number(productCartDiscountTotals[product.id] ?? (getCartUnitDiscount(product) * (Number(productCartQuantities[product.id]) || 0))) || 0));
  const getCartNetUnitPrice = (product: Product) => Math.max(0, getCartUnitPrice(product) - getCartUnitDiscount(product));
  const getCartNetTotal = (product: Product) => Math.max(0, getCartLineTotal(product) - getCartDiscountTotal(product));
  const resetCartProductPricing = (product: Product) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const originalUnitSale = Math.max(0, Math.round(Number(product.salePrice) || 0));
    setProductCartUnitPrices(current => ({ ...current, [product.id]: originalUnitSale }));
    setProductCartTotals(current => ({ ...current, [product.id]: originalUnitSale * quantity }));
    setProductCartUnitDiscounts(current => ({ ...current, [product.id]: 0 }));
    setProductCartDiscountTotals(current => ({ ...current, [product.id]: 0 }));
    showToast("تمت إعادة أسعار «" + product.name + "» إلى قيمها الأصلية.");
  };
  const updateCartQuantity = (product: Product, nextQuantity: number) => {
    const quantity = Math.max(0, Math.min(Math.max(0, Number(product.quantity) || 0), Math.floor(Number(nextQuantity) || 0)));
    setProductCartQuantities((current) => ({ ...current, [product.id]: quantity }));
    setProductCartTotals((current) => ({ ...current, [product.id]: getCartUnitPrice(product) * quantity }));
    setProductCartDiscountTotals((current) => ({ ...current, [product.id]: getCartUnitDiscount(product) * quantity }));
  };
  const updateCartUnitPrice = (product: Product, rawValue: number) => {
    const unitPrice = Math.max(0, Math.round(Number(rawValue) || 0));
    const quantity = Number(productCartQuantities[product.id]) || 0;
    setProductCartUnitPrices((current) => ({ ...current, [product.id]: unitPrice }));
    setProductCartTotals((current) => ({ ...current, [product.id]: unitPrice * quantity }));
  };
  const updateCartLineTotal = (product: Product, rawValue: number) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const total = Math.max(0, Math.round(Number(rawValue) || 0));
    setProductCartTotals((current) => ({ ...current, [product.id]: total }));
    if (quantity > 0) setProductCartUnitPrices((current) => ({ ...current, [product.id]: Math.round(total / quantity) }));
  };
  const updateCartUnitDiscount = (product: Product, rawValue: number) => {
    const discount = Math.min(getCartUnitPrice(product), Math.round(Number(rawValue) || 0));
    const quantity = Number(productCartQuantities[product.id]) || 0;
    setProductCartUnitDiscounts((current) => ({ ...current, [product.id]: discount }));
    setProductCartDiscountTotals((current) => ({ ...current, [product.id]: discount * quantity }));
  };
  const updateCartDiscountTotal = (product: Product, rawValue: number) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const discount = Math.min(getCartLineTotal(product), Math.round(Number(rawValue) || 0));
    setProductCartDiscountTotals((current) => ({ ...current, [product.id]: discount }));
    if (quantity > 0) setProductCartUnitDiscounts((current) => ({ ...current, [product.id]: Math.min(getCartUnitPrice(product), Math.round(discount / quantity)) }));
  };
  const updateCartNetUnitPrice = (product: Product, rawValue: number) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const grossUnitPrice = getCartUnitPrice(product);
    const netPrice = Math.max(0, Math.round(Number(rawValue) || 0));
    const discount = grossUnitPrice - netPrice;
    setProductCartUnitDiscounts((current) => ({ ...current, [product.id]: discount }));
    setProductCartDiscountTotals((current) => ({ ...current, [product.id]: discount * quantity }));
  };
  const updateCartNetLineTotal = (product: Product, rawValue: number) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const grossTotal = getCartLineTotal(product);
    const netTotal = Math.max(0, Math.round(Number(rawValue) || 0));
    const discountTotal = grossTotal - netTotal;
    const unitGross = getCartUnitPrice(product);
    const unitDiscount = quantity > 0 ? Math.min(unitGross, Math.round(discountTotal / quantity)) : 0;
    setProductCartDiscountTotals((current) => ({ ...current, [product.id]: discountTotal }));
    setProductCartUnitDiscounts((current) => ({ ...current, [product.id]: unitDiscount }));
  };
  const updateCartNetUnitProfit = (product: Product, rawValue: number) => {
    const unitCost = Math.max(0, Math.round(Number(product.purchasePrice) || 0));
    const netProfit = Math.max(-unitCost, Math.round(Number(rawValue) || 0));
    updateCartNetUnitPrice(product, unitCost + netProfit);
  };
  const updateCartNetLineProfit = (product: Product, rawValue: number) => {
    const totalCost = Math.max(0, Math.round(Number(product.purchasePrice) || 0)) * (Number(productCartQuantities[product.id]) || 0);
    const netProfit = Math.max(-totalCost, Math.round(Number(rawValue) || 0));
    updateCartNetLineTotal(product, totalCost + netProfit);
  };
  const productCartTotalBeforeDiscount = selectedCartProducts.reduce((sum, product) => sum + getCartLineTotal(product), 0);
  const productCartDiscountTotal = selectedCartProducts.reduce((sum, product) => sum + getCartDiscountTotal(product), 0);
  const productCartTotal = Math.max(0, productCartTotalBeforeDiscount - productCartDiscountTotal);
  const productCartCount = selectedCartProducts.reduce(
    (sum, product) => sum + (Number(productCartQuantities[product.id]) || 0),
    0
  );
  const productCartTotalCapital = selectedCartProducts.reduce((sum, product) => sum + Math.max(0, Math.round(Number(product.purchasePrice) || 0)) * (Number(productCartQuantities[product.id]) || 0), 0);
  const productCartProfitBeforeDiscount = productCartTotalBeforeDiscount - productCartTotalCapital;
  const productCartTotalProfit = productCartTotal - productCartTotalCapital;
  const allocateCartAggregate = (rawAmount: number, weights: number[], capacities: number[]) => {
    const caps = capacities.map(value => Math.max(0, Math.round(value)));
    const totalCapacity = caps.reduce((sum, value) => sum + value, 0);
    let remaining = Math.min(Math.max(0, Math.round(Number(rawAmount) || 0)), totalCapacity);
    const allocations = caps.map(() => 0);
    while (remaining > 0) {
      const active = caps.map((_value, index) => index).filter(index => allocations[index] < caps[index]);
      if (!active.length) break;
      const activeWeights = active.map(index => Math.max(0, Number(weights[index]) || 0));
      const fallbackToCapacity = activeWeights.every(weight => weight === 0);
      const effectiveWeights = active.map((index, localIndex) =>
        fallbackToCapacity ? Math.max(1, caps[index] - allocations[index]) : activeWeights[localIndex]
      );
      const weightTotal = effectiveWeights.reduce((sum, weight) => sum + weight, 0);
      const shares = active.map((index, localIndex) => ({
        index,
        fraction: remaining * effectiveWeights[localIndex] / weightTotal,
      }));
      let assigned = 0;
      shares.forEach(({ index, fraction }) => {
        const amount = Math.min(caps[index] - allocations[index], Math.floor(fraction));
        allocations[index] += amount;
        assigned += amount;
      });
      remaining -= assigned;
      if (remaining <= 0) break;
      let remainderAssigned = 0;
      shares.sort((left, right) => right.fraction - Math.floor(right.fraction) - (left.fraction - Math.floor(left.fraction)));
      for (const { index } of shares) {
        if (remaining <= 0) break;
        if (allocations[index] >= caps[index]) continue;
        allocations[index] += 1;
        remaining -= 1;
        remainderAssigned += 1;
      }
      if (remainderAssigned === 0) break;
    }
    return allocations;
  };
  const updateCartAggregateNetTotal = (rawValue: number) => {
    const products = selectedCartProducts;
    if (!products.length) return;
    const grossTotals = products.map(getCartLineTotal);
    const target = Math.min(productCartTotalBeforeDiscount, Math.max(0, Math.round(Number(rawValue) || 0)));
    const currentNetTotals = products.map(getCartNetTotal);
    const quantities = products.map(product => Number(productCartQuantities[product.id]) || 0);
    const weights = currentNetTotals.some(value => value > 0)
      ? currentNetTotals
      : grossTotals.map((value, index) => value > 0 ? value : quantities[index] || 1);
    const allocations = allocateCartAggregate(target, weights, grossTotals);
    const discounts: Record<string, number> = {};
    const unitDiscounts: Record<string, number> = {};
    products.forEach((product, index) => {
      const quantity = quantities[index];
      const discountTotal = grossTotals[index] - allocations[index];
      discounts[product.id] = discountTotal;
      unitDiscounts[product.id] = quantity > 0
        ? Math.min(getCartUnitPrice(product), Math.round(discountTotal / quantity))
        : 0;
    });
    setProductCartDiscountTotals(current => ({ ...current, ...discounts }));
    setProductCartUnitDiscounts(current => ({ ...current, ...unitDiscounts }));
  };
  const updateCartAggregateDiscount = (rawValue: number) => {
    const products = selectedCartProducts;
    if (!products.length) return;
    const grossTotals = products.map(getCartLineTotal);
    const target = Math.min(productCartTotalBeforeDiscount, Math.max(0, Math.round(Number(rawValue) || 0)));
    const currentDiscounts = products.map(getCartDiscountTotal);
    const weights = currentDiscounts.some(value => value > 0) ? currentDiscounts : grossTotals;
    const allocations = allocateCartAggregate(target, weights, grossTotals);
    const discounts: Record<string, number> = {};
    const unitDiscounts: Record<string, number> = {};
    products.forEach((product, index) => {
      const quantity = Number(productCartQuantities[product.id]) || 0;
      discounts[product.id] = allocations[index];
      unitDiscounts[product.id] = quantity > 0
        ? Math.min(getCartUnitPrice(product), Math.round(allocations[index] / quantity))
        : 0;
    });
    setProductCartDiscountTotals(current => ({ ...current, ...discounts }));
    setProductCartUnitDiscounts(current => ({ ...current, ...unitDiscounts }));
  };
  const updateCartAggregateProfit = (rawValue: number) => {
    const netProfit = Math.min(productCartProfitBeforeDiscount, Math.max(-productCartTotalCapital, Math.round(Number(rawValue) || 0)));
    updateCartAggregateNetTotal(productCartTotalCapital + netProfit);
  };
  const productCartCategoryTree = useMemo(() => {
    const childSets = new Map<string, Set<string>>();
    const counts: Record<string, number> = {};
    const nodeByPath = new Map<string, ProductCartCategoryNode>();
    productCartCategoryNodes.forEach(node => nodeByPath.set(node.path, node));
    const addPath = (path: string, countProduct = false) => {
      const parts = path.split(" / ").map(part => part.trim()).filter(Boolean);
      let parent = "";
      for (const part of parts) {
        const current = parent ? parent + " / " + part : part;
        if (!childSets.has(parent)) childSets.set(parent, new Set<string>());
        childSets.get(parent)!.add(current);
        if (!childSets.has(current)) childSets.set(current, new Set<string>());
        if (countProduct) counts[current] = (counts[current] || 0) + 1;
        parent = current;
      }
    };
    productCartCategoryNodes.forEach(node => addPath(node.path));
    for (const product of products) {
      if (product.isDeleted) continue;
      const category = String(product.category || "").trim() || "بدون تصنيف";
      addPath(category, true);
    }
    const childrenByParent = new Map<string, string[]>();
    const collator = new Intl.Collator("ar", { numeric: true });
    childSets.forEach((children, parent) => childrenByParent.set(parent, [...children].sort((a, b) => {
      const left = nodeByPath.get(a), right = nodeByPath.get(b);
      if (left && right && left.order !== right.order) return left.order - right.order;
      if (left && !right) return -1;
      if (right && !left) return 1;
      return collator.compare(a.slice(a.lastIndexOf(" / ") + 3), b.slice(b.lastIndexOf(" / ") + 3));
    })));
    const numberByPath = new Map<string, string>();
    const numberBranch = (parent: string, prefix = "") => {
      (childrenByParent.get(parent) || []).forEach((path, index) => {
        const number = prefix ? prefix + "." + (index + 1) : String(index + 1);
        numberByPath.set(path, number);
        numberBranch(path, number);
      });
    };
    numberBranch("");
    return {
      childrenByParent,
      numberByPath,
      counts,
    };
  }, [products, productCartCategoryNodes]);
  const productCartAllCount = products.filter(product => !product.isDeleted).length;
  const productCartCategoryCount = (category: string) => category === "الكل" ? productCartAllCount : (productCartCategoryTree.counts[category] || 0);
  const selectProductCartCategory = (category: string) => {
    setProductCartCategory(category);
    setProductCartCategoryVisibleLimits({});
    if (category !== "الكل") {
      const parts = category.split(" / ").filter(Boolean);
      setExpandedProductCartCategoryPaths(new Set(parts.map((_part, index) => parts.slice(0, index + 1).join(" / "))));
    } else {
      setExpandedProductCartCategoryPaths(new Set(productCartCategoryTree.childrenByParent.get("") || []));
    }
    setProductCartCategoryTreeOpen(false);
  };
  const toggleProductCartCategoryBranch = (path: string) => setExpandedProductCartCategoryPaths(current => {
    const next = new Set(current);
    next.has(path) ? next.delete(path) : next.add(path);
    return next;
  });
  const renderProductCartCategoryBranch = (parent: string, depth = 0): React.ReactNode => {
    const children = productCartCategoryTree.childrenByParent.get(parent) || [];
    const palette = ["border-blue-100 bg-blue-50/80", "border-emerald-100 bg-emerald-50/80", "border-orange-100 bg-orange-50/80", "border-violet-100 bg-violet-50/80"];
    return children.map(path => {
      const descendants = productCartCategoryTree.childrenByParent.get(path) || [];
      const hasChildren = descendants.length > 0;
      const expanded = expandedProductCartCategoryPaths.has(path);
      const selected = productCartCategory === path;
      const name = path.split(" / ").filter(Boolean).slice(-1)[0] || path;
      return <div key={path} className="relative">
        <div className={"flex min-h-10 items-center gap-1.5 rounded-xl border px-2 py-1.5 " + palette[depth % palette.length] + (selected ? " ring-2 ring-emerald-500/60" : "")} style={{ marginRight: depth ? depth * 10 : undefined }}>
          <button type="button" onClick={() => selectProductCartCategory(path)} aria-pressed={selected} className="flex min-w-0 flex-1 items-center gap-2 text-right">
            <Folder className="h-4 w-4 shrink-0 text-slate-600" />
            <span dir="ltr" className="shrink-0 rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{productCartCategoryTree.numberByPath.get(path) || ""}</span>
            <span className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">{name}</span>
            <span className="shrink-0 rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">{productCartCategoryCount(path)}</span>
            {selected && <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-[11px] font-black text-white">✓</span>}
          </button>
          {hasChildren && <button type="button" onClick={() => toggleProductCartCategoryBranch(path)} aria-label={expanded ? "طي فروع " + name : "فتح فروع " + name} aria-expanded={expanded} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/85 text-slate-600"><ChevronDown className={"h-4 w-4 transition-transform " + (expanded ? "" : "rotate-90")} /></button>}
        </div>
        {expanded && hasChildren && <div className="relative mr-3 mt-1 space-y-1.5 pr-2">{renderProductCartCategoryBranch(path, depth + 1)}</div>}
      </div>;
    });
  };
  const matchingCartProducts = products
    .filter((product) => {
      if (product.isDeleted) return false;
      const category = String(product.category || "").trim() || "بدون تصنيف";
      if (productCartCategory !== "الكل" && category !== productCartCategory && !category.startsWith(productCartCategory + " / ")) return false;
      const query = productCartSearch.trim().toLocaleLowerCase();
      if (!query) return true;
      return [product.name, product.category, product.barcode, product.description]
        .some((value) => String(value || "").toLocaleLowerCase().includes(query));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  const selectProductCartDisplayMode = (mode: ProductCartDisplayMode) => {
    setProductCartDisplayMode(mode);
    try { localStorage.setItem("product_cart_display_mode", mode); } catch {}
  };
  const productCartProductLayoutClass = productCartDisplayMode === "list"
    ? "flex flex-col gap-2"
    : productCartDisplayMode === "two"
      ? "grid grid-cols-2 gap-2"
      : productCartDisplayMode === "three"
        ? "grid grid-cols-3 gap-2"
        : "grid grid-cols-4 gap-2";
  const renderProductCartProductCard = (product: Product) => {
    const quantity = Number(productCartQuantities[product.id]) || 0;
    const available = Math.max(0, Number(product.quantity) || 0);
    const imageSource = product.imageUrl || (product.imageUrls && product.imageUrls[0]);
    const listLayout = productCartDisplayMode === "list";
    return <article key={product.id} className={`flex min-w-0 rounded-xl border shadow-sm transition-colors ${listLayout ? "flex-row items-center gap-2.5 p-2" : "flex-col p-2"} ${quantity > 0 ? "border-emerald-300 bg-emerald-50" : "border-slate-200 bg-white"}`}>
      <div className={listLayout ? "flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white" : "mx-auto mb-1.5 flex h-[95px] w-[95px] items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white"}>
        {imageSource ? <img src={imageSource} alt={"صورة " + product.name} loading="lazy" className="h-full w-full object-contain" /> : <Package className="h-5 w-5 text-slate-300" />}
      </div>
      <div className={listLayout ? "min-w-0 flex-1 text-right" : "min-w-0"}>
        <p className={listLayout ? "line-clamp-2 break-words text-xs font-extrabold leading-4 text-slate-800" : "line-clamp-2 min-h-9 break-words text-center text-xs font-extrabold leading-4 text-slate-800"}>{product.name}</p>
        <div className={listLayout ? "mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5" : ""}>
          <p className={listLayout ? "text-[10px] font-black text-emerald-700" : "mt-1 truncate text-center text-[10px] font-black text-emerald-700"}>{formatThousands(getCartUnitPrice(product))} {settings.currency}</p>
          <p className={listLayout ? "text-[9px] text-slate-400" : "truncate text-center text-[9px] text-slate-400"}>متوفر {formatThousands(available)} {product.unitName || "قطعة"}</p>
          {quantity > 0 && <p className={listLayout ? "text-[9px] font-bold text-slate-600" : "mt-0.5 truncate text-center text-[9px] font-bold text-slate-600"}>المجموع {formatThousands(getCartLineTotal(product))}</p>}
        </div>
      </div>
      <div className={listLayout ? "flex shrink-0 items-center justify-center gap-1" : "mt-auto flex items-center justify-center gap-1 pt-2"}>
        <button type="button" aria-label={"تقليل كمية " + product.name} disabled={quantity <= 0 || isAddingCartItems} onClick={() => updateCartQuantity(product, quantity - 1)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 disabled:opacity-30"><Minus className="h-3.5 w-3.5" /></button>
        <FormattedNumberInput aria-label={"كمية " + product.name} type="number" min="0" max={available} step="1" value={quantity} disabled={available <= 0 || isAddingCartItems} onChange={(event) => updateCartQuantity(product, Number(event.target.value))} className="h-7 w-9 min-w-0 rounded-lg border border-slate-200 text-center text-xs font-bold focus:border-emerald-500 focus:outline-none disabled:bg-slate-100" />
        <button type="button" aria-label={"زيادة كمية " + product.name} disabled={quantity >= available || isAddingCartItems} onClick={() => updateCartQuantity(product, quantity + 1)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white disabled:opacity-30"><Plus className="h-3.5 w-3.5" /></button>
      </div>
    </article>;
  };
  const renderProductCartCategoryGoods = (parent: string, depth = 0): React.ReactNode => {
    const children = productCartCategoryTree.childrenByParent.get(parent) || [];
    const palette = ["border-blue-200 bg-[#eef4fb] text-slate-950", "border-emerald-200 bg-[#eff7f1] text-slate-950", "border-orange-200 bg-[#fff5ed] text-slate-950", "border-violet-200 bg-[#f5f1fa] text-slate-950"];
    return children.map(path => {
      const directMatchingProducts = matchingCartProducts.filter(product => (String(product.category || "").trim() || "بدون تصنيف") === path);
      const directLimit = productCartCategoryVisibleLimits[path] || 60;
      const directProducts = directMatchingProducts.slice(0, directLimit);
      const descendants = productCartCategoryTree.childrenByParent.get(path) || [];
      const visibleDescendants = descendants.filter(child => {
        const hasVisibleProduct = matchingCartProducts.some(product => {
          const category = String(product.category || "").trim() || "بدون تصنيف";
          return category === child || category.startsWith(child + " / ");
        });
        const belongsToSelectedPath = productCartCategory === "الكل" || child === productCartCategory ||
          child.startsWith(productCartCategory + " / ") || productCartCategory.startsWith(child + " / ");
        if (productCartSearch.trim()) return belongsToSelectedPath && hasVisibleProduct;
        if (productCartCategory !== "الكل") {
          return belongsToSelectedPath && (hasVisibleProduct || productCartCategoryTree.counts[child] > 0 || Boolean(productCartCategoryNodes.find(node => node.path === child)));
        }
        return productCartCategoryTree.counts[child] > 0 || Boolean(productCartCategoryNodes.find(node => node.path === child));
      });
      const belongsToSelectedPath = productCartCategory === "الكل" || path === productCartCategory ||
        path.startsWith(productCartCategory + " / ") || productCartCategory.startsWith(path + " / ");
      const isRegisteredEmptyCategory = !productCartSearch.trim() && belongsToSelectedPath && !productCartCategoryTree.counts[path] && productCartCategoryNodes.some(node => node.path === path);
      const hasMatchingProduct = matchingCartProducts.some(product => {
        const category = String(product.category || "").trim() || "بدون تصنيف";
        return category === path || category.startsWith(path + " / ");
      });
      const hasContent = hasMatchingProduct || visibleDescendants.length > 0 || isRegisteredEmptyCategory;
      if (!hasContent) return null;
      const expanded = expandedProductCartCategoryPaths.has(path);
      const name = path.split(" / ").filter(Boolean).slice(-1)[0] || path;
      return <section key={path} className="relative w-full rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className={`relative flex w-full items-center justify-between gap-2 rounded-2xl border-b border-slate-200 px-2.5 py-2 ${depth === 0 ? "min-h-14" : "min-h-12"} ${palette[depth % palette.length]}`}>
          <button type="button" aria-label={expanded ? "طي التصنيف " + name : "فتح التصنيف " + name} aria-expanded={expanded}
            onClick={() => toggleProductCartCategoryBranch(path)}
            className="flex min-w-0 flex-1 items-center gap-2 text-right" style={{ paddingRight: depth > 0 ? Math.min(depth, 6) * 14 + "px" : undefined }}>
            <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "" : "rotate-90"}`} />
            <Folder className="h-5 w-5 shrink-0 opacity-80" />
            <span className="min-w-0 truncate text-xs font-extrabold">{name}</span>
            <span dir="ltr" className="shrink-0 rounded-full bg-white/80 px-2 py-1 text-[9px] font-semibold opacity-80">{productCartCategoryTree.numberByPath.get(path) || ""}</span>
          </button>
          <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-full bg-white/85 px-1.5 text-[10px] font-bold text-slate-600">{productCartCategoryTree.counts[path] || 0}</span>
        </header>
        {expanded && <div className="relative space-y-2 px-2 pb-2 pt-2">
          {directProducts.length > 0 && <div className={`${productCartProductLayoutClass} py-1`}>{directProducts.map(renderProductCartProductCard)}</div>}
          {directMatchingProducts.length > directProducts.length && <button type="button" onClick={() => setProductCartCategoryVisibleLimits(current => ({ ...current, [path]: directLimit + 60 }))} className="mx-auto block rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100">عرض المزيد داخل هذا التصنيف ({formatThousands(directMatchingProducts.length - directProducts.length)} بضاعة)</button>}
          {visibleDescendants.length > 0 && <div className="relative space-y-2">{renderProductCartCategoryGoods(path, depth + 1)}</div>}
          {isRegisteredEmptyCategory && directProducts.length === 0 && visibleDescendants.length === 0 && <p className="py-2 text-center text-[11px] text-slate-500">لا توجد بضاعة داخل هذا التصنيف بعد.</p>}
        </div>}
      </section>;
    });
  };

  const currentContextProductCartRecords = productCartRecords
    .filter((record) => record.customerId === selectedCustomer?.id && record.ledgerMode === productCartInsertContext?.mode)
    .sort((a, b) => Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  const openSavedProductCartRecord = (record: ProductCartSavedRecord) => {
    if (record.customerId !== selectedCustomer?.id || record.ledgerMode !== productCartInsertContext?.mode) {
      showToast("هذا السجل محفوظ لزبون أو نوع كشف آخر.");
      return;
    }
    productCartEditHistory.current = { entries: [], index: -1 };
    setProductCartHistoryVersion(version => version + 1);
    setProductCartValuesHidden(false);
    setProductCartHeadersHidden(false);
    setProductCartQuantities(record.quantities || {});
    setProductCartUnitPrices(record.unitPrices || {});
    setProductCartTotals(record.totals || {});
    setProductCartUnitDiscounts(record.unitDiscounts || {});
    setProductCartDiscountTotals(record.discountTotals || {});
    setProductCartProductSnapshots(record.productSnapshots || {});
    setActiveProductCartRecordId(record.id);
    setProductCartStage("review");
    setProductCartSearch("");
    setShowProductCartHistory(false);
  };
  const deleteSavedProductCartRecord = async (record: ProductCartSavedRecord) => {
    if (!window.confirm("حذف سجل العربة «" + record.name + "»؟ هذا يحذف السجل فقط، ولا يحذف ما سبق إدراجه في حساب الزبون.")) return;
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    try {
      await deleteDoc(doc(db, "users", userId, "productCartRecords", record.id));
      if (activeProductCartRecordId === record.id) {
        setActiveProductCartRecordId(null);
        setProductCartQuantities({});
        setProductCartUnitPrices({});
        setProductCartTotals({});
        setProductCartUnitDiscounts({});
        setProductCartDiscountTotals({});
        setProductCartProductSnapshots({});
        setProductCartStage("select");
      }
      showToast("تم حذف سجل العربة.");
    } catch (error) {
      console.error("Unable to delete product cart record:", error);
      showToast("تعذر حذف سجل العربة. حاول مرة أخرى.");
    }
  };
  const saveProductCartRecordName = async (record: ProductCartSavedRecord) => {
    const name = productCartRecordNameDraft.trim();
    const userId = auth.currentUser?.uid;
    if (!userId || !name) return;
    try {
      await setDoc(doc(db, "users", userId, "productCartRecords", record.id), { name, updatedAt: Date.now() }, { merge: true });
      setRenamingProductCartRecordId(null);
      setProductCartRecordNameDraft("");
    } catch (error) {
      console.error("Unable to rename product cart record:", error);
      showToast("تعذرت إعادة تسمية سجل العربة.");
    }
  };
  const markActiveProductCartRecordInserted = async () => {
    const userId = auth.currentUser?.uid;
    if (!userId || !activeProductCartRecordId) return;
    const record = productCartRecords.find((item) => item.id === activeProductCartRecordId);
    const now = Date.now();
    await setDoc(doc(db, "users", userId, "productCartRecords", activeProductCartRecordId), {
      customerId: selectedCustomer?.id || record?.customerId || "",
      customerName: selectedCustomer?.name || record?.customerName || "",
      quantities: { ...productCartQuantities },
      unitPrices: { ...productCartUnitPrices },
      totals: { ...productCartTotals },
      unitDiscounts: { ...productCartUnitDiscounts },
      discountTotals: { ...productCartDiscountTotals },
      productSnapshots: captureProductCartSnapshots(selectedCartProducts),
      insertionCount: (Number(record?.insertionCount) || 0) + 1,
      lastInsertedAt: now,
      updatedAt: now,
    }, { merge: true });
  };

  const canUndoProductCart = productCartHistoryVersion >= 0 && productCartEditHistory.current.index > 0;
  const undoProductCartEdit = () => {
    const history = productCartEditHistory.current;
    if (history.index <= 0) return;
    history.index -= 1;
    const snapshot = history.entries[history.index];
    setProductCartQuantities(snapshot.quantities);
    setProductCartUnitPrices(snapshot.unitPrices);
    setProductCartTotals(snapshot.totals);
    setProductCartUnitDiscounts(snapshot.unitDiscounts);
    setProductCartDiscountTotals(snapshot.discountTotals);
    setProductCartHistoryVersion(version => version + 1);
  };

  const closeProductCart = () => {
    const userId = auth.currentUser?.uid;
    if (userId && activeProductCartRecordId && selectedCustomer) {
      const productSnapshots = captureProductCartSnapshots(selectedCartProducts);
      void setDoc(doc(db, "users", userId, "productCartRecords", activeProductCartRecordId), {
        customerId: selectedCustomer.id,
        customerName: selectedCustomer.name,
        quantities: { ...productCartQuantities },
        unitPrices: { ...productCartUnitPrices },
        totals: { ...productCartTotals },
        unitDiscounts: { ...productCartUnitDiscounts },
        discountTotals: { ...productCartDiscountTotals },
        productSnapshots,
        updatedAt: Date.now(),
      }, { merge: true }).catch((error) => console.error("Unable to save product cart before closing:", error));
    }
    setShowProductCartHistory(false);
    setIsProductCartOpen(false);
  };

  const handleOpenProductCart = (context?: ProductCartInsertContext) => {
    if (!selectedCustomer) {
      alert("يرجى اختيار الزبون أولاً قبل إضافة البضاعة إلى سجل الدين.");
      return;
    }
    if (ledgerDisplayMode === "accounting") {
      if (accountingSheetMode !== "edit") return;
      if (!accountingCursorSelected || !context || context.mode !== "accounting") {
        alert("يرجى وضع المؤشر في الصف المطلوب أولاً، ثم فتح عربة البضاعة للإضافة.");
        return;
      }
    } else if (ledgerDisplayMode === "vertical") {
      if (!context || context.mode !== "vertical" || !context.rowId) {
        alert("يرجى وضع المؤشر على الصف المطلوب في وضع التعديل أولاً، ثم فتح عربة البضاعة للإضافة.");
        return;
      }
    } else return;
    if (context?.mode === "accounting") {
      const target = accountingDraftRowsRef.current[context.rowIndex];
      if (!target || target.sheetReference || target.isSeparator || target.details.trim() || Number(target.total) || Number(target.unitPrice) || target.productId) {
        alert("حدّد صفًا فارغًا في القائمة الحسابية أولًا، ثم افتح عربة البضاعة.");
        return;
      }
      context = { ...context, rowId: target.id, customerId: selectedCustomer.id };
    } else if (context?.mode === "vertical") {
      context = { ...context, customerId: selectedCustomer.id };
    }
    productCartEditHistory.current = { entries: [], index: -1 };
    setProductCartHistoryVersion(version => version + 1);
    setProductCartValuesHidden(false);
    setProductCartHeadersHidden(false);
    setProductCartInsertContext(context || null);
    setProductCartSearch("");
    setProductCartCategory("الكل");
    setProductCartCategoryTreeOpen(false);
    setProductCartCategoryVisibleLimits({});
    setExpandedProductCartCategoryPaths(new Set(productCartCategoryTree.childrenByParent.get("") || []));
    setProductCartQuantities({});
    setProductCartUnitPrices({});
    setProductCartTotals({});
    setProductCartUnitDiscounts({});
    setProductCartDiscountTotals({});
    setProductCartProductSnapshots({});
    setActiveProductCartRecordId(null);
    setShowProductCartHistory(false);
    setProductCartStage("select");
    setIsProductCartOpen(true);
  };

  const handleProductCartBarcodeDetected = (rawCode: string) => {
    const code = String(rawCode || "").trim().toLocaleLowerCase();
    if (!code) return;
    const product = products.find((item) =>
      !item.isDeleted && String(item.barcode || "").trim().toLocaleLowerCase() === code
    );
    setShowProductCartScanner(false);
    if (!product) {
      setProductCartSearch(rawCode.trim());
      showToast("ما لكينا منتج بهذا الباركود. تأكد أن الباركود مسجل ببيانات البضاعة.");
      return;
    }
    const available = Math.max(0, Number(product.quantity) || 0);
    const current = Number(productCartQuantities[product.id]) || 0;
    if (available <= 0) {
      showToast('المنتج \"' + product.name + '\" غير متوفر بالمخزون.');
      return;
    }
    if (current >= available) {
      showToast('وصلت للكمية المتوفرة من \"' + product.name + '\".');
      return;
    }
    setProductCartQuantities((items) => ({
      ...items,
      [product.id]: Math.min(available, (Number(items[product.id]) || 0) + 1),
    }));
    setProductCartSearch("");
    showToast('انضاف \"' + product.name + '\" للعربة مباشرة.');
  };

  const handleConfirmProductCart = async () => {
    if (isAddingCartItems || isSavingProductCartRecord) return;
    if (!selectedCustomer) {
      alert("يرجى اختيار الزبون أولاً.");
      return;
    }

    const selectedProducts = selectedCartProducts;
    if (selectedProducts.length === 0) {
      alert("حدد صنفاً واحداً على الأقل وأدخل الكمية المطلوبة.");
      return;
    }

    for (const product of selectedProducts) {
      const requestedQty = Number(productCartQuantities[product.id]) || 0;
      const availableQty = Math.max(0, Number(product.quantity) || 0);
      if (!Number.isInteger(requestedQty) || requestedQty < 1) {
        alert("الكمية المطلوبة للصنف " + product.name + " يجب أن تكون عدداً صحيحاً أكبر من صفر.");
        return;
      }
      if (requestedQty > availableQty) {
        alert("الكمية غير كافية للصنف \"" + product.name + "\". المتاح: " + availableQty + " " + (product.unitName || "قطعة") + "، والمطلوب: " + requestedQty + ".");
        return;
      }
      if (!Number.isFinite(Number(product.salePrice)) || Number(product.salePrice) < 0) {
        alert("سعر البيع غير صالح للصنف " + product.name + ". عدّل سعره من قسم البضاعة أولاً.");
        return;
      }
    }

    if (productCartStage === "select") {
      const nextUnitPrices = { ...productCartUnitPrices };
      const nextTotals = { ...productCartTotals };
      selectedProducts.forEach((product) => {
        const unitPrice = Math.max(0, Math.round(Number(nextUnitPrices[product.id] ?? product.salePrice) || 0));
        nextUnitPrices[product.id] = unitPrice;
        if (nextTotals[product.id] === undefined) nextTotals[product.id] = unitPrice * (Number(productCartQuantities[product.id]) || 0);
      });
      setIsSavingProductCartRecord(true);
      let saved = false;
      try {
        saved = await persistProductCartReview(selectedProducts, nextUnitPrices, nextTotals, productCartUnitDiscounts, productCartDiscountTotals);
      } catch (error) {
        console.error("Unable to save product cart review:", error);
        alert("تعذر حفظ سجل العربة. بقيت اختياراتك مفتوحة؛ حاول مرة أخرى.");
        return;
      } finally {
        setIsSavingProductCartRecord(false);
      }
      if (!saved) return;
      setProductCartUnitPrices(nextUnitPrices);
      setProductCartTotals(nextTotals);
      setProductCartStage("review");
      return;
    }

    setIsAddingCartItems(true);
    try {
      if (!productCartInsertContext || productCartInsertContext.customerId !== selectedCustomer.id ||
        ledgerDisplayMode !== productCartInsertContext.mode) {
        alert("تغيّر سجل العميل. أغلق العربة وحدّد صفًا فارغًا من جديد.");
        return;
      }
      const now = Date.now();
      const cartItems: InvoiceItem[] = selectedProducts.map((product, index) => {
        const quantity = Number(productCartQuantities[product.id]) || 0;
        const unitPrice = getCartNetUnitPrice(product);
        return {
          createdAt: new Date(now).toISOString(),
          id: "cart-item-" + now + "-" + index + "-" + Math.random().toString(36).slice(2, 8),
          details: product.name,
          productId: product.id,
          unitCost: Number(product.purchasePrice) || 0,
          quantity,
          unit: product.unitName || "قطعة",
          unitPrice,
          total: getCartNetTotal(product),
        };
      });

      // Keep the accounting table cart completely independent from the vertical/image ledger.
      // Accounting mode writes only editable accounting-sheet rows and must not create/update an invoice.
      if (productCartInsertContext?.mode === "accounting") {
        const existingRows = [...accountingDraftRowsRef.current];
        const cartRows: AccountingSheetRow[] = selectedProducts.map((product, index) => {
          const quantity = Number(productCartQuantities[product.id]) || 0;
          const unitPrice = getCartNetUnitPrice(product);
          return {
            id: "asr-cart-" + selectedCustomer.id + "-" + Date.now() + "-" + index,
            details: product.name,
            productId: product.id,
            unitCost: Number(product.purchasePrice) || 0,
            quantity,
            unit: product.unitName || "قطعة",
            unitPrice,
            total: getCartNetTotal(product),
            isManual: true,
          };
        });
        const insertAt = existingRows.findIndex(row => row.id === productCartInsertContext.rowId);
        const target = existingRows[insertAt];
        if (insertAt < 0 || !target || target.sheetReference || target.isSeparator || target.details.trim() || Number(target.total) || Number(target.unitPrice) || target.productId) {
          alert("الصف المحدد لم يعد فارغًا. أغلق العربة وحدّد صفًا فارغًا ثم أعد المحاولة.");
          return;
        }
        cartRows[0] = { ...target, ...cartRows[0], id: target.id };
        existingRows.splice(insertAt, 1, ...cartRows);
        setAccountingDraftRows(existingRows);
        persistAccountingRows(existingRows);
        setAccountingSelectedRow(insertAt);
        setAccountingCursorSelected(true);
        void markActiveProductCartRecordInserted().catch((error) => console.error("Unable to update cart record status:", error));
        setIsProductCartOpen(false);
        setProductCartQuantities({});
        setProductCartUnitPrices({});
        setProductCartTotals({});
        setProductCartUnitDiscounts({});
        setProductCartDiscountTotals({});
        setProductCartSearch("");
        const total = cartRows.reduce((sum, row) => sum + row.total, 0);
        // Do not write history for draft cart rows; saveAccountingRows owns the final audit entries.
        showToast("تمت إضافة البضاعة إلى القائمة الحسابية فقط بمبلغ " + formatThousands(total) + " " + settings.currency + ".");
        return;
      }

      // Insert into the mounted sheet's draft; Save owns persistence and history.
      if (productCartInsertContext.mode !== "vertical" || currentInvoice?.id !== productCartInsertContext.invoiceId) {
        alert("تغيّرت ورقة السجل. أغلق العربة وحدّد صفًا فارغًا من جديد.");
        return;
      }
      if (!productCartInsertContext.insertItems(cartItems)) return;
      void markActiveProductCartRecordInserted().catch((error) => console.error("Unable to update cart record status:", error));
      setIsProductCartOpen(false);
      setProductCartInsertContext(null);
      setProductCartQuantities({});
      setProductCartUnitPrices({});
      setProductCartTotals({});
      setProductCartUnitDiscounts({});
      setProductCartDiscountTotals({});
      setProductCartSearch("");
      showToast("تم إدراج " + cartItems.length + " صنف في الصف المحدد وتحته. اضغط حفظ لتثبيت التغييرات.");
    } catch (error) {
      console.error("Product cart save failed:", error);
      alert("تعذر إكمال إضافة البضاعة إلى سجل الدين. لم تُغلق العربة حتى تتمكن من المراجعة والمحاولة مجدداً.");
    } finally {
      setIsAddingCartItems(false);
    }
  };

  const getDisplayedItems = (invoice: Invoice | undefined) => {
    if (!invoice) return [];
    let items = [...invoice.items];
    const hasSeparator = items.some((item) => item && item.isSeparator);
    const hasPayment = items.some(
      (item) => item && (item.isPaymentRow || item.details === "التسديد")
    );
    if (!hasPayment && !hasSeparator && invoice.paidAmount > 0) {
      items.push({
        id: `dyn-pay-${invoice.id}`,
        details: "التسديد",
        quantity: 1,
        unitPrice: invoice.paidAmount,
        total: invoice.paidAmount,
        isPaymentRow: true,
      } as any);
      items.push({
        id: `dyn-rem-${invoice.id}`,
        details: "المتبقي",
        quantity: 1,
        unitPrice: invoice.remainingAmount,
        total: invoice.remainingAmount,
        isRemainingRow: true,
      } as any);
    }
    if (hasSeparator) {
      items = calculateCumulativeSeparators(items) as any;
    }
    return items;
  };

  // --- A4 Automatic Ledger Pagination Helpers ---
  interface LedgerPageChunk {
    pageIndex: number;
    pageNum: number;
    items: any[];
    paddedItems: any[];
    isFirstPage: boolean;
    isLastPage: boolean;
    totalPages: number;
    startIndex: number;
  }

  const toArabicDigits = (n: number | string): string => {
    const arabicDigits = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
    return String(n).replace(/[0-9]/g, (digit) => arabicDigits[+digit]);
  };

  /**
   * Automatically partitions ledger items into standard A4 sheets:
   * - Page 1 holds up to 14 items, leaving ample room for store branding, banner box, and customer metadata.
   * - Page 2 and subsequent pages are automatically created whenever data extends beyond page 1.
   *   Page 2 EXCLUDES the header (store logo, banner, and fixed metadata) to start DIRECTLY with the data table.
   */
  const paginateLedgerItems = (
    rawItems: any[],
    page1Capacity = 14,
    subsequentCapacity = 18
  ): LedgerPageChunk[] => {
    const totalItems = rawItems.length;

    if (totalItems <= page1Capacity) {
      const padded = [...rawItems];
      while (padded.length < Math.max(12, rawItems.length)) {
        padded.push(null);
      }
      return [
        {
          pageIndex: 0,
          pageNum: 1,
          items: rawItems,
          paddedItems: padded,
          isFirstPage: true,
          isLastPage: true,
          totalPages: 1,
          startIndex: 0,
        },
      ];
    }

    const chunks: any[][] = [];
    chunks.push(rawItems.slice(0, page1Capacity));
    let cursor = page1Capacity;

    while (cursor < totalItems) {
      const remaining = totalItems - cursor;
      const size = Math.min(subsequentCapacity, remaining);
      chunks.push(rawItems.slice(cursor, cursor + size));
      cursor += size;
    }

    const totalPages = chunks.length;
    let offset = 0;

    return chunks.map((chunk, idx) => {
      const isFirstPage = idx === 0;
      const isLastPage = idx === totalPages - 1;
      const startIndex = offset;
      offset += chunk.length;

      const targetRows = isFirstPage ? page1Capacity : (isLastPage ? 16 : 20);
      const padded = [...chunk];
      while (padded.length < targetRows) {
        padded.push(null);
      }

      return {
        pageIndex: idx,
        pageNum: idx + 1,
        items: chunk,
        paddedItems: padded,
        isFirstPage,
        isLastPage,
        totalPages,
        startIndex,
      };
    });
  };

  // Keyboard navigation for turning ledger pages (Left = Next page in RTL, Right = Previous page)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (!currentInvoice) return;

      const items = getDisplayedItems(currentInvoice);
      const pages = paginateLedgerItems(items);
      const totalPages = pages.length;
      if (totalPages <= 1) return;

      if (e.key === "ArrowLeft") {
        if (currentLedgerPage < totalPages) {
          handleNextPage(totalPages);
        }
      } else if (e.key === "ArrowRight") {
        if (currentLedgerPage > 1) {
          handlePrevPage();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentInvoice, currentLedgerPage, soundEnabled]);

  const renderCustomerActions = (c: Customer) => (
    <div className="relative customer-menu-container" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setActiveCustomerMenuId(activeCustomerMenuId === c.id ? null : c.id);
        }}
        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        title="خيارات الزبون (إعادة تسمية، نسخ، مشاركة، نقل)"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {activeCustomerMenuId === c.id && (
        <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1 w-52 bg-white rounded-2xl shadow-xl border border-slate-200/90 py-1.5 z-50 animate-in fade-in zoom-in-95 text-right">
          <div className="px-3 py-1.5 border-b border-slate-100">
            <p className="text-xs font-bold text-slate-800 truncate">{c.name}</p>
            <p className="text-[10px] text-slate-400 font-mono">{c.phone}</p>
          </div>

          {/* 1. إعادة تسمية */}
          <button
            type="button"
            onClick={() => {
              setActiveCustomerMenuId(null);
              openRenameModal("customer", c.id, c.name);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-blue-600" />
            <span>إعادة تسمية الزبون</span>
          </button>

          {/* 2. نسخ الاسم */}
          <button
            type="button"
            onClick={() => {
              setActiveCustomerMenuId(null);
              handleCopyText(c.name, "اسم الزبون");
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-emerald-600" />
            <span>نسخ الاسم للحافظة</span>
          </button>

          {/* 3. مشاركة */}
          <button
            type="button"
            onClick={() => {
              setActiveCustomerMenuId(null);
              handleShareCustomer(c);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>مشاركة كشف الحساب</span>
          </button>

          {/* 4. نقل إلى مجلد */}
          <button
            type="button"
            onClick={() => {
              setActiveCustomerMenuId(null);
              setMoveModal({
                isOpen: true,
                customer: c,
                targetFolderId: c.folderId || "none",
              });
            }}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-amber-50 text-slate-700 hover:text-amber-700 text-xs font-bold transition-colors cursor-pointer"
          >
            <MoveRight className="w-3.5 h-3.5 text-amber-600" />
            <span>نقل إلى مجلد آخر...</span>
          </button>

          {/* 5. تسلسل المدين في الحافظة المستقلة */}
          <div className="pt-1 mt-1 border-t border-slate-100">
            <div className="px-3 py-1 flex items-center justify-between text-[11px] text-slate-500 font-bold bg-slate-50/80">
              <span>تسلسل الحافظة:</span>
              <span className="font-mono bg-blue-600 text-white px-1.5 py-0.2 rounded text-[10px] font-black">
                #{getCustomerSequenceInFolder(c).seq}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveCustomerMenuId(null);
                handleOpenSequenceModal(c);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 hover:bg-blue-50 text-slate-700 hover:text-blue-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <ListOrdered className="w-3.5 h-3.5 text-blue-600" />
              <span>تعديل رقم التسلسل بالدفتر...</span>
            </button>

            {getCustomerSequenceInFolder(c).seq > 1 && (
              <button
                type="button"
                onClick={() => {
                  setActiveCustomerMenuId(null);
                  handleMoveCustomerSequence(c, "up");
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 text-xs font-medium transition-colors cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 text-emerald-600" />
                <span>تقديم التسلسل للأعلى (↑)</span>
              </button>
            )}

            {getCustomerSequenceInFolder(c).seq < getCustomerSequenceInFolder(c).totalInFolder && (
              <button
                type="button"
                onClick={() => {
                  setActiveCustomerMenuId(null);
                  handleMoveCustomerSequence(c, "down");
                }}
                className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-amber-50 text-slate-700 hover:text-amber-700 text-xs font-medium transition-colors cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5 text-amber-600" />
                <span>تأخير التسلسل للأسفل (↓)</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="space-y-6">
      {/* 1. File Manager Folder System for Debt Register (سجل الديون) */}
      {(!selectedCustomerId || !selectedCustomer) && (
        <FileManagerView
          rootName="سجل الديون"
          folders={folders}
          customers={customers}
          invoices={invoices}
          payments={payments}
          settings={settings}
          currentFolderId={activeFolderId}
          onNavigate={(fId) => setActiveFolderId(fId)}
          onSelectCustomer={(custId) => {
            setSelectedCustomerId(custId);
          }}
          onAddFolder={handleAddFolder}
          onUpdateFolder={handleUpdateFolder}
          onDeleteFolder={handleDeleteFolder}
          onRestoreFolder={handleRestoreFolder}
          onPermanentDeleteFolder={handlePermanentDeleteFolder}
          onAddCustomer={addCustomer}
          onUpdateCustomer={updateCustomer}
          onDeleteCustomer={deleteCustomer}
          onRestoreCustomer={handleRestoreCustomer}
          onPermanentDeleteCustomer={handlePermanentDeleteCustomer}
          onMoveItems={handleMoveItems}
          onBulkDelete={handleBulkDelete}
          onBulkRestore={handleBulkRestore}
          onBulkPermanentDelete={handleBulkPermanentDelete}
          onEmptyTrash={propOnEmptyTrash}
          onRestoreAllTrash={propOnRestoreAllTrash}
        />
      )}

      {/* 2. Selected Customer Ledger Notebook screen */}
      {selectedCustomerId && selectedCustomer && (
        <div className="space-y-6">
          {/* Top Back Panel */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-100 shadow-sm no-print">
            <button
              onClick={() => {
                window.dispatchEvent(new CustomEvent("ledger-request-navigation", {
                  detail: {
                    action: () => {
                      if (onReturnToCustomerDataTable) {
                        onReturnToCustomerDataTable();
                        return;
                      }
                      setSelectedCustomerId(null);
                      setSelectedInvoiceId(null);
                      setIsAddingInvoice(false);
                      setEditingInvoice(null);
                      setIsRecordingPayment(false);
                    },
                  },
                }));
              }}
              className="flex items-center gap-1 text-slate-500 hover:text-slate-800 text-xs font-semibold cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" /> {returnToListLabel}
            </button>

            <div className="flex items-center gap-2">
              {!currentInvoice && <button type="button" onClick={() => setProfileCustomerId(selectedCustomer.id)} title="ملف العميل" aria-label="ملف العميل" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-violet-200 bg-violet-50 text-violet-700"><ContactRound className="h-4 w-4" /></button>}
              <button
                type="button"
                onClick={() => setIsCustomerDeleteConfirmOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer"
                title="حذف هذا الزبون ونقله إلى سلة المهملات"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف الزبون</span>
              </button>
            </div>
          </div>

          {/* Form: Add Invoice */}
          {(isAddingInvoice || editingInvoice) && (
            <div className="space-y-4 no-print">
              {/* Info alert / Hint */}
              <div className="bg-blue-50 border border-blue-200 text-blue-800 text-xs p-3 rounded-xl flex items-center gap-2">
                <PlusCircle className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  {editingInvoice
                    ? "أنت الآن في وضع التعديل للقائمة. يمكنك زيادة الكميات، تغيير الأسعار، أو إضافة بنود إضافية مباشرة لحفظها بالدفتر الحسابي للعميل."
                    : "أدخل تفاصيل قائمة الحساب (البيان، العدد، وسعر المفرد) مباشرة في أسطر الجدول أدناه. يمكنك ملء الأسطر المطلوبة وترك الأسطر الباقية فارغة، وسيتم تسجيل البنود الممتلئة فقط تلقائياً."}
                </span>
              </div>

              {/* Realistic Interactive Notepad Form Box */}
              <div className="shadow-xl rounded-xl overflow-hidden bg-white border border-slate-200">
                {/* Notepad Top Bound Cover */}
                <div className="h-6 bg-[#b29774] border-b-2 border-[#8e7552] flex justify-center items-center shadow-inner relative z-10">
                  <div className="flex gap-4 justify-around w-full max-w-sm px-4">
                    <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                    <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                    <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                    <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                  </div>
                </div>

                <div className="bg-[#fcfbf5] p-4 sm:p-8 text-slate-800 relative">
                  {/* The solid frame like the print view */}
                  <form onSubmit={handleInvoiceSubmit} className="border-2 border-slate-800 p-4 sm:p-6 rounded-md space-y-4 relative">
                    
                    {selectedCustomer&&(editingInvoice?.printSnapshot??statementDefault)&&
                      <BoundDocument draft settings={settings} snapshot={editingInvoice?.printSnapshot===undefined?statementDefault:editingInvoice.printSnapshot}
                        doc={{...sale({...editingInvoice,id:"draft",createdAt:"",date:newInvDate,invoiceNumber:newInvNumber,customerId:selectedCustomer.id,
                          customerName:selectedCustomer.name,grandTotal:getGrandTotal(newInvItems),paidAmount:newInvPaidAmount,remainingAmount:Math.max(0,getGrandTotal(newInvItems)-newInvPaidAmount),
                          items:newInvItems.filter(i=>i.details||i.isSeparator).map((i,n)=>({...i,id:String(n),total:i.isSeparator?0:(Number(i.quantity)||1)*Number(i.unitPrice||0)}))
                        } as Invoice,selectedCustomer,products,true),title:"كشف حساب"}}/>}
                    {/* Top info row */}
                    <div className="flex justify-between items-center text-[11px] text-slate-500 font-extrabold border-b border-dashed border-slate-300 pb-2 mb-2">
                      <div className="text-sky-700 font-sans tracking-wide">
                        {editingInvoice ? `تعديل قائمة الحساب رقم (${editingInvoice.invoiceNumber})` : "إنشاء قائمة حساب جديدة"}
                      </div>
                      <div className="text-slate-600">{accountEntityLabel}: <span className="text-slate-900 font-black">{selectedCustomer.name}</span></div>
                    </div>

                    {/* 1. Traditional Heading Banner Box with high-contrast glossy metallic style */}
                    <div className="border-2 border-slate-800 bg-gradient-to-r from-slate-200 via-white to-slate-200 p-3 rounded-lg relative overflow-hidden flex items-center justify-between shadow-md">
                      <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-transparent to-black/5 pointer-events-none"></div>
                      <div className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-slate-300/40 via-white/10 to-transparent skew-x-12 transform origin-top-left pointer-events-none"></div>
                      <div className="absolute right-0 top-0 bottom-0 w-24 bg-gradient-to-l from-slate-300/40 via-white/10 to-transparent -skew-x-12 transform origin-top-right pointer-events-none"></div>

                      {/* Left Box (Odd / مفرد) */}
                      <div className="border border-slate-800 text-center px-3 py-1 bg-gradient-to-b from-white to-slate-50 min-w-[70px] z-10 shrink-0 shadow-sm rounded-sm">
                        <p className="text-[10px] font-black text-slate-900 border-b border-slate-300 pb-0.5">مفرد</p>
                        <p className="text-[9px] font-black text-slate-500 font-mono mt-0.5">ODD</p>
                      </div>

                      {/* Centered Title */}
                      <div className="text-center z-10 flex-1 px-2">
                        <h1 className="text-2xl sm:text-3xl font-black text-slate-950 tracking-wider">قائمة حســاب</h1>
                        <h2 className="text-xs sm:text-sm font-extrabold text-slate-800 font-serif tracking-widest uppercase mt-0.5">Account Bill</h2>
                      </div>

                      {/* Right Box (Whole / جملة) */}
                      <div className="border border-slate-800 text-center px-3 py-1 bg-gradient-to-b from-white to-slate-50 min-w-[70px] z-10 shrink-0 shadow-sm rounded-sm">
                        <p className="text-[10px] font-black text-slate-900 border-b border-slate-300 pb-0.5">جملة</p>
                        <p className="text-[9px] font-black text-slate-500 font-mono mt-0.5">WHOLE</p>
                      </div>
                    </div>

                    {/* 2. Metadata Input Fields: Serial Number, Date, Due Date, Employee */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 py-3 text-xs sm:text-sm border-b border-dashed border-slate-300 pb-4">
                      {/* Serial Number */}
                      <div className="flex items-center gap-1.5 justify-start sm:justify-end">
                        <span className="text-red-600 font-black font-serif text-base shrink-0">№</span>
                        <input
                          type="text"
                          value={newInvNumber}
                          onChange={(e) => setNewInvNumber(e.target.value)}
                          required
                          placeholder="رقم القائمة"
                          className="w-full max-w-[160px] p-1.5 border border-slate-300 rounded-lg font-mono text-xs font-black text-red-600 focus:ring-1 focus:ring-blue-500 bg-white text-center shadow-sm"
                        />
                      </div>

                      {/* Date */}
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <span className="shrink-0">التاريخ:</span>
                        <input
                          type="date"
                          value={newInvDate}
                          onChange={(e) => setNewInvDate(e.target.value)}
                          required
                          className="w-full max-w-[160px] p-1.5 border border-slate-300 rounded-lg font-mono text-xs font-bold text-slate-900 focus:ring-1 focus:ring-blue-500 bg-white text-center shadow-sm"
                        />
                      </div>

                      {/* Due Date (تاريخ الاستحقاق للتنبيهات) */}
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <span className="shrink-0 text-amber-800" title="تاريخ الاستحقاق للتنبيهات التلقائية">الاستحقاق:</span>
                        <div className="flex-1 flex items-center gap-1">
                          <input
                            type="date"
                            value={newInvDueDate}
                            onChange={(e) => setNewInvDueDate(e.target.value)}
                            placeholder="تاريخ الاستحقاق"
                            className="w-full p-1.5 border border-amber-300 rounded-lg font-mono text-xs font-bold text-amber-900 focus:ring-1 focus:ring-amber-500 bg-amber-50/50 text-center shadow-sm"
                            title="حدد موعد استحقاق الفاتورة لتنبيهك تلقائياً في لوحة التحكم عند التأخير"
                          />
                          {newInvDueDate && (
                            <button
                              type="button"
                              onClick={() => setNewInvDueDate("")}
                              className="text-[10px] text-slate-400 hover:text-rose-600 p-1"
                              title="إلغاء تاريخ الاستحقاق"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Employee (المحاسب المسؤول) */}
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <span className="shrink-0">الموظف:</span>
                        <input
                          type="text"
                          placeholder="اسم الموظف المسؤول"
                          value={newInvEmployee}
                          onChange={(e) => setNewInvEmployee(e.target.value)}
                          className="w-full p-1.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:ring-1 focus:ring-blue-500 bg-white shadow-sm"
                        />
                      </div>
                    </div>

                    {/* Customer Info row */}
                    <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-800 font-bold w-full py-1">
                      <span className="shrink-0 text-slate-900 font-black">حضرة السيد :</span>
                      <div className="flex-1 border-b border-dotted border-slate-500 pb-0.5 text-center min-h-[28px] flex items-center justify-center">
                        <span className="px-6 text-sm sm:text-base font-black text-slate-950 bg-transparent underline decoration-dotted decoration-slate-500 decoration-2">
                          {selectedCustomer.name}
                        </span>
                      </div>
                      <span className="shrink-0 font-sans text-slate-900 font-black">المحترم</span>
                    </div>

                    {/* --- TABLE MANAGEMENT CONTROLS --- */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2 no-print">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleAddColumn}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs font-bold rounded-lg cursor-pointer transition-all shadow-sm"
                        >
                          <Plus className="w-3.5 h-3.5" /> إضافة عمود مخصص جديد
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowPasteModal(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-xs font-bold rounded-lg cursor-pointer transition-all shadow-sm"
                        >
                          <FileText className="w-3.5 h-3.5" /> استيراد / لصق صفوف متعددة 📋
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleUndo}
                          disabled={historyPointer <= 0}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold rounded-lg transition-all cursor-pointer shadow-sm"
                          title="تراجع (Ctrl+Z)"
                        >
                          ↩️ تراجع
                        </button>
                        <button
                          type="button"
                          onClick={handleRedo}
                          disabled={historyPointer >= history.length - 1}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed text-slate-700 text-xs font-bold rounded-lg transition-all cursor-pointer shadow-sm"
                          title="إعادة (Ctrl+Y)"
                        >
                          إعادة ↪️
                        </button>
                      </div>
                    </div>

                    {/* 3. The exact receipt paper Grid (Interactive table rows with inputs) */}
                    <div className="border-2 border-slate-800 bg-white rounded overflow-hidden shadow-sm">
                      <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs border-collapse min-w-[750px]">
                          <thead>
                            <tr className="bg-slate-100 text-slate-900 font-black border-b-2 border-slate-800 text-xs">
                              {invColumns.map((col, cIdx) => {
                                const isCore = ["num", "amount", "details", "quantity", "unitPrice"].includes(col.id);
                                return (
                                  <th
                                    key={col.id}
                                    className="py-2 px-2 border-l border-slate-800 text-center font-bold relative group"
                                    style={{ width: col.width || 'auto' }}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      {/* Column Label */}
                                      {editingColumnId === col.id ? (
                                        <input
                                          type="text"
                                          value={editingColumnLabel}
                                          onChange={(e) => setEditingColumnLabel(e.target.value)}
                                          onBlur={() => {
                                            if (editingColumnLabel.trim()) {
                                              handleRenameColumn(col.id, editingColumnLabel);
                                            }
                                            setEditingColumnId(null);
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              if (editingColumnLabel.trim()) {
                                                handleRenameColumn(col.id, editingColumnLabel);
                                              }
                                              setEditingColumnId(null);
                                            }
                                          }}
                                          className="p-0.5 border border-blue-400 rounded text-slate-900 text-xs text-center w-full bg-white font-bold"
                                          autoFocus
                                        />
                                      ) : (
                                        <span
                                          onClick={() => {
                                            setEditingColumnId(col.id);
                                            setEditingColumnLabel(col.label);
                                          }}
                                          className="cursor-pointer hover:underline flex-1 text-center font-bold"
                                          title="اضغط لتغيير اسم العمود"
                                        >
                                          {col.label}
                                        </span>
                                      )}

                                      {/* Shift/Remove Controls (visible on hover/focus) */}
                                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity no-print">
                                        {cIdx > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => handleMoveColumn(cIdx, 'left')}
                                            title="نقل لليمين"
                                            className="p-0.5 hover:bg-slate-200 rounded text-slate-600 text-[9px] cursor-pointer"
                                          >
                                            →
                                          </button>
                                        )}
                                        {cIdx < invColumns.length - 1 && (
                                          <button
                                            type="button"
                                            onClick={() => handleMoveColumn(cIdx, 'right')}
                                            title="نقل لليسار"
                                            className="p-0.5 hover:bg-slate-200 rounded text-slate-600 text-[9px] cursor-pointer"
                                          >
                                            ←
                                          </button>
                                        )}
                                        {!isCore && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveColumn(col.id)}
                                            title="حذف العمود"
                                            className="p-0.5 hover:bg-red-100 text-red-600 rounded text-[10px] cursor-pointer"
                                          >
                                            ✕
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </th>
                                );
                              })}
                              {/* Operations/Actions Column Header */}
                              <th className="py-2 px-1 text-center font-bold w-28 no-print">إجراءات الصف</th>
                            </tr>
                          </thead>
                          <tbody>
                            {newInvItems.map((item, idx) => {
                              if (item.isSeparator) {
                                const autoDate = item.paidDate || getCurrentDateFormatted();
                                const autoDay = item.paidDay || getArabicDayName(autoDate);
                                const autoTime = item.paidTime || getCurrentTimeFormatted();

                                return (
                                  <React.Fragment key={`sep-${idx}`}>
                                    {/* Divider line spanning entire table width */}
                                    <tr className="bg-[#faf8f4]/90 border-t border-slate-700">
                                      <td colSpan={invColumns.length} className="p-0 border-l border-slate-800">
                                        <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                      </td>
                                      <td className="p-0 no-print border-r border-slate-800 bg-slate-50"></td>
                                    </tr>

                                    {/* 1. المجموع (Subtotal) */}
                                    <tr className="bg-[#faf8f4]/90 text-slate-900 font-bold select-text">
                                      {invColumns.map((col) => {
                                        if (col.id === "amount") {
                                          return (
                                            <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center font-mono font-bold text-slate-900 text-sm">
                                              {formatThousands((item.subtotal || 0))} <span className="text-[10px] text-slate-500 font-sans">{settings.currency}</span>
                                            </td>
                                          );
                                        }
                                        if (col.id === "details") {
                                          return (
                                            <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-right font-bold text-slate-800 text-xs">
                                              المجموع
                                            </td>
                                          );
                                        }
                                        return (
                                          <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                            -
                                          </td>
                                        );
                                      })}
                                      {/* Action placeholder */}
                                      <td className="py-1.5 px-1 text-center text-xs no-print border-r border-slate-800 bg-slate-50"></td>
                                    </tr>

                                    {/* 2. الواصل (Paid Amount) - قابل للتعديل */}
                                    <tr className="bg-[#faf8f4]/90 text-slate-900 font-bold select-text">
                                      {invColumns.map((col) => {
                                        if (col.id === "amount") {
                                          return (
                                            <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center">
                                              <div className="flex items-center justify-center gap-1">
                                                <FormattedNumberInput
                                                  type="number"
                                                  min="0"
                                                  placeholder="0"
                                                  value={item.paidAmount || ""}
                                                  onChange={(e) => handleUpdateSeparatorPaid(idx, Number(e.target.value))}
                                                  className="w-24 text-center font-mono font-bold text-sm text-emerald-800 bg-white border border-emerald-300 rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-emerald-500 shadow-2xs"
                                                  title="أدخل المبلغ الواصل المسدد"
                                                />
                                                <span className="text-[10px] text-emerald-800 font-bold shrink-0">{settings.currency}</span>
                                              </div>
                                            </td>
                                          );
                                        }
                                        if (col.id === "details") {
                                          return (
                                            <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-right text-xs">
                                              <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
                                                <span className="font-bold text-slate-800 whitespace-nowrap shrink-0">
                                                  الواصل
                                                </span>
                                                <span className="font-medium text-slate-700 whitespace-nowrap shrink-0 text-[11px]">
                                                  ( يوم {autoDay} بتاريخ <span dir="ltr" className="font-mono">{autoDate}</span>{autoTime ? ` — الساعة ${autoTime}` : ""} )
                                                </span>
                                              </div>
                                            </td>
                                          );
                                        }
                                        return (
                                          <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                            -
                                          </td>
                                        );
                                      })}
                                      {/* Action controls for separator */}
                                      <td className="py-1.5 px-1 text-center text-xs no-print border-r border-slate-800 align-middle bg-slate-50">
                                        <div className="flex items-center justify-center gap-1">
                                          <button
                                            type="button"
                                            onClick={() => handleInsertRow(idx, "after")}
                                            title="إدراج سطر جديد بعد هذه الفاصلة"
                                            className="p-1 text-slate-600 hover:text-blue-700 hover:bg-slate-200 rounded transition-colors cursor-pointer text-xs font-bold"
                                          >
                                            +⬇️
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveRow(idx)}
                                            title="حذف هذه الفاصلة"
                                            className="p-1 text-rose-600 hover:bg-rose-100 rounded transition-colors cursor-pointer"
                                          >
                                            🗑️
                                          </button>
                                        </div>
                                      </td>
                                    </tr>

                                    {/* Divider line spanning entire table width */}
                                    <tr className="bg-[#faf8f4]/90">
                                      <td colSpan={invColumns.length} className="p-0 border-l border-slate-800">
                                        <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                      </td>
                                      <td className="p-0 no-print border-r border-slate-800 bg-slate-50"></td>
                                    </tr>

                                    {/* 3. المتبقي (Remaining) */}
                                    <tr className="bg-black/5 border-b border-slate-700 text-slate-950 font-black select-text">
                                      {invColumns.map((col) => {
                                        if (col.id === "amount") {
                                          return (
                                            <td key={col.id} className="py-2 px-2 border-l border-slate-800 text-center font-mono font-black text-slate-950 text-base bg-black/5">
                                              {formatThousands((item.remainingAmount || 0))} <span className="text-[10px] text-slate-600 font-sans font-normal">{settings.currency}</span>
                                            </td>
                                          );
                                        }
                                        if (col.id === "details") {
                                          return (
                                            <td key={col.id} className="py-2 px-3 border-l border-slate-800 text-right text-xs font-black text-slate-950">
                                              <div className="flex items-center gap-2">
                                                <span>المتبقي</span>
                                                {(item.remainingAmount || 0) === 0 ? (
                                                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full font-sans">
                                                    مسدد بالكامل ✓
                                                  </span>
                                                ) : (
                                                  <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full font-sans">
                                                    مطلوب بذمة الزبون
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                          );
                                        }
                                        return (
                                          <td key={col.id} className="py-2 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                            -
                                          </td>
                                        );
                                      })}
                                      {/* Action placeholder */}
                                      <td className="py-2 px-1 text-center text-xs no-print border-r border-slate-800 bg-slate-50"></td>
                                    </tr>
                                  </React.Fragment>
                                );
                              }

                              const rowTotal = (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0);

                              return (
                                <tr key={idx} className="border-b border-dashed border-slate-400 h-11 hover:bg-slate-50/40 text-slate-900 font-bold relative">
                                  {invColumns.map((col, colIdx) => {
                                    if (col.id === "num") {
                                      const arabicNum = [
                                        "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩", "١٠",
                                        "١١", "١٢", "١٣", "١٤", "١٥", "١٦", "١٧", "١٨", "١٩", "٢٠"
                                      ][idx] || String(idx + 1);
                                      return (
                                        <td key={col.id} className="py-1 px-1 border-l border-slate-800 text-center text-[12px] text-slate-600 font-sans bg-slate-100/50">
                                          {arabicNum}
                                        </td>
                                      );
                                    }

                                    if (col.id === "amount") {
                                      const isRemaining = item.isRemainingRow;
                                      return (
                                        <td key={col.id} className={`py-1 px-1 border-l border-slate-800 text-center text-xs text-slate-900 font-mono min-w-[110px] ${item.isPaymentRow ? "bg-emerald-50/40" : isRemaining ? "bg-rose-50/40" : ""}`}>
                                          <FormattedNumberInput
                                            id={`input-${idx}-amount`}
                                            type="number"
                                            min="0"
                                            placeholder="المبلغ"
                                            value={item.unitPrice || ""}
                                            onChange={(e) => handleItemChange(idx, "unitPrice", Number(e.target.value))}
                                            onBlur={handleCellBlur}
                                            onKeyDown={(e) => handleKeyDown(e, idx, colIdx, col.id)}
                                            disabled={isRemaining}
                                            className={`w-full bg-transparent border-b border-dotted border-slate-300/80 text-center p-0.5 focus:outline-none focus:ring-0 text-xs font-bold font-mono text-slate-900 ${isRemaining ? "cursor-not-allowed opacity-80" : ""}`}
                                          />
                                        </td>
                                      );
                                    }

                                    if (col.id === "details") {
                                      const isSpecial = item.isPaymentRow || item.isRemainingRow;
                                      return (
                                        <td key={col.id} className={`py-1 px-3 border-l border-slate-800 text-right text-xs text-slate-900 font-sans relative ${item.isPaymentRow ? "bg-emerald-50/20" : item.isRemainingRow ? "bg-rose-50/20" : ""}`}>
                                          <div className="flex items-center justify-between gap-2 w-full relative">
                                            <input
                                              id={`input-${idx}-details`}
                                              type="text"
                                              placeholder=""
                                              value={item.details}
                                              onChange={(e) => {
                                                handleItemChange(idx, "details", e.target.value);
                                                setFocusedRowIdx(idx);
                                              }}
                                              onFocus={() => {
                                                if (!isSpecial) setFocusedRowIdx(idx);
                                              }}
                                              onBlur={() => {
                                                // Delay slightly to allow product list clicks
                                                setTimeout(() => setFocusedRowIdx(null), 250);
                                                handleCellBlur();
                                              }}
                                              onKeyDown={(e) => handleKeyDown(e, idx, colIdx, col.id)}
                                              disabled={isSpecial}
                                              className={`flex-1 bg-transparent border-b border-dotted border-slate-300/80 py-1 px-0.5 focus:outline-none focus:ring-0 text-xs font-bold text-slate-900 ${isSpecial ? "cursor-not-allowed text-slate-800" : ""}`}
                                            />
                                            
                                            {/* Autocomplete Dropdown */}
                                            {focusedRowIdx === idx && item.details && item.details.trim() !== "" && (
                                              <div className="absolute top-full right-0 z-50 w-full max-w-[320px] mt-1 bg-white border border-slate-300 rounded-lg shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100 text-right">
                                                {products
                                                  .filter((p) => p.name.toLowerCase().includes(item.details.toLowerCase()))
                                                  .map((p) => (
                                                    <button
                                                      key={p.id}
                                                      type="button"
                                                      onMouseDown={() => {
                                                        handleSelectProduct(idx, p);
                                                      }}
                                                      className="w-full text-right px-3 py-2 text-xs hover:bg-slate-50 transition-colors flex justify-between items-center cursor-pointer"
                                                    >
                                                      <span className="font-bold text-slate-800">{p.name}</span>
                                                      <span className="text-[10px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-mono font-bold">
                                                        {formatThousands(p.salePrice)} {settings.currency}
                                                      </span>
                                                    </button>
                                                  ))}
                                              </div>
                                            )}
                                          </div>
                                        </td>
                                      );
                                    }

                                    if (col.id === "quantity") {
                                      return (
                                        <td key={col.id} className="py-1 px-1 border-l border-slate-800 text-center text-xs text-slate-900 font-mono">
                                          <FormattedNumberInput
                                            id={`input-${idx}-quantity`}
                                            type="number"
                                            min="1"
                                            placeholder=""
                                            value={item.quantity || ""}
                                            onChange={(e) => handleItemChange(idx, "quantity", Number(e.target.value))}
                                            onBlur={handleCellBlur}
                                            onKeyDown={(e) => handleKeyDown(e, idx, colIdx, col.id)}
                                            className="w-full bg-transparent border-b border-dotted border-slate-300/80 text-center p-0.5 focus:outline-none focus:ring-0 text-xs font-bold font-mono text-slate-900"
                                          />
                                        </td>
                                      );
                                    }

                                    if (col.id === "unitPrice") {
                                      return (
                                        <td key={col.id} className="py-1 px-1 border-l border-slate-800 text-center text-xs text-slate-800 font-mono">
                                          <FormattedNumberInput
                                            id={`input-${idx}-unitPrice`}
                                            type="number"
                                            min="0"
                                            placeholder=""
                                            value={item.unitPrice || ""}
                                            onChange={(e) => handleItemChange(idx, "unitPrice", Number(e.target.value))}
                                            onBlur={handleCellBlur}
                                            onKeyDown={(e) => handleKeyDown(e, idx, colIdx, col.id)}
                                            className="w-full bg-transparent border-b border-dotted border-slate-300/80 text-center p-0.5 focus:outline-none focus:ring-0 text-xs font-bold font-mono text-slate-900"
                                          />
                                        </td>
                                      );
                                    }

                                    // Custom Column Cell
                                    return (
                                      <td key={col.id} className="py-1 px-1 border-l border-slate-800 text-center text-xs text-slate-800">
                                        <input
                                          id={`input-${idx}-${col.id}`}
                                          type="text"
                                          placeholder=""
                                          value={item[col.id] || ""}
                                          onChange={(e) => handleItemChange(idx, col.id, e.target.value)}
                                          onBlur={handleCellBlur}
                                          onKeyDown={(e) => handleKeyDown(e, idx, colIdx, col.id)}
                                          className="w-full bg-transparent border-b border-dotted border-slate-300/80 text-center p-0.5 focus:outline-none focus:ring-0 text-xs font-bold text-slate-900"
                                        />
                                      </td>
                                    );
                                  })}

                                  {/* Row controls */}
                                  <td className="py-1 px-1 text-center text-xs no-print">
                                    <div className="flex items-center justify-center gap-0.5">
                                      <button
                                        type="button"
                                        onClick={() => handleInsertRow(idx, "before")}
                                        title="إدراج سطر قبل"
                                        className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                                      >
                                        +⬆️
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleInsertRow(idx, "after")}
                                        title="إدراج سطر بعد"
                                        className="p-1 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                                      >
                                        +⬇️
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleAddSeparatorRow(idx)}
                                        title="إدراج فاصلة حسابية بعد هذا البند مباشرة"
                                        className="p-1 text-amber-600 hover:text-amber-800 hover:bg-amber-50 rounded transition-colors cursor-pointer font-bold text-xs"
                                      >
                                        ➗
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveRow(idx)}
                                        title="حذف هذا السطر"
                                        className="p-1 text-slate-400 hover:text-red-600 hover:bg-slate-100 rounded transition-colors cursor-pointer"
                                      >
                                        🗑️
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}

                            {/* Action to add extra rows if 12 isn't enough */}
                            <tr className="border-t border-slate-800 no-print">
                              <td colSpan={invColumns.length + 1} className="py-2 px-3 bg-slate-50/50">
                                <div className="flex flex-wrap justify-center items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={handleAddItem}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-dashed border-blue-300 bg-white hover:bg-blue-50 text-blue-700 rounded-md text-xs font-bold cursor-pointer transition-colors shadow-sm"
                                  >
                                    <Plus className="w-3.5 h-3.5" /> إضافة سطر فارغ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAddSeparatorRow()}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-md text-xs font-bold cursor-pointer transition-colors shadow-sm"
                                    title="إدراج فاصلة حسابية تحسب المجموع، الواصل، والمتبقي"
                                  >
                                    <Calculator className="w-3.5 h-3.5 text-amber-700" />
                                    <span>إدراج فاصلة حسابية 🧮</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleClearModalRows}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-md text-xs font-bold cursor-pointer transition-colors shadow-sm"
                                    title="إفراغ الجدول وتصفير جميع الصفوف"
                                  >
                                    <Eraser className="w-3.5 h-3.5 text-slate-500" />
                                    <span>إفراغ الجدول 🧹</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleAddPaymentRows}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 border border-dashed border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-700 rounded-md text-xs font-bold cursor-pointer transition-colors shadow-sm"
                                  >
                                    <DollarSign className="w-3.5 h-3.5" /> صف تسديد
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {/* The "المجموع" row at the bottom of the table exactly like the image */}
                            <tr className="border-t-2 border-slate-800 bg-slate-100 font-black text-xs">
                              {invColumns.map((col, colIdx) => {
                                if (col.id === "num") {
                                  return (
                                    <td key={col.id} className="py-2 px-1 border-l border-slate-800 text-center font-sans">
                                      -
                                    </td>
                                  );
                                }
                                if (col.id === "amount") {
                                  return (
                                    <td key={col.id} className="py-2 px-2 border-l border-slate-800 text-center text-slate-950 font-mono font-black bg-[#fafafa]">
                                      {formatThousands(getGrandTotal(newInvItems))}
                                    </td>
                                  );
                                }
                                if (col.id === "details") {
                                  return (
                                    <td key={col.id} className="py-2 px-4 border-l border-slate-800 text-right text-slate-950 text-sm font-bold">
                                      الـمـجـمـوع الكلي (Total)
                                    </td>
                                  );
                                }
                                return (
                                  <td key={col.id} className="py-2 px-1 border-l border-slate-800 text-center font-mono">
                                    -
                                  </td>
                                );
                              })}
                              <td className="py-2 px-1 text-center font-mono no-print">-</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* 4. Bottom Form Controls (Notes & Payment Amounts) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t-2 border-slate-800">
                      
                      {/* Right: Notes and Signature */}
                      <div className="space-y-4">
                        {/* Notes text area */}
                        <div>
                          <label className="block text-slate-700 text-xs font-bold mb-1">ملاحظات أو شروط الدفع:</label>
                          <textarea
                            value={newInvNotes}
                            onChange={(e) => setNewInvNotes(e.target.value)}
                            placeholder="اكتب أي ملاحظات أو شروط دفع للدين هنا..."
                            className="w-full p-2 border border-slate-300 rounded text-xs h-16 focus:outline-blue-500 resize-none bg-white font-medium"
                          />
                        </div>

                        <div className="flex justify-between items-center text-xs font-bold text-slate-700">
                          <span>الخطأ والسهو مرجوع للطرفين</span>
                          <div className="text-left">
                            <span className="block text-slate-500 text-[11px] mb-0.5">طريقة توثيق السند:</span>
                            <input
                              type="text"
                              value={newInvSignature}
                              onChange={(e) => setNewInvSignature(e.target.value)}
                              className="p-1 border border-slate-300 rounded text-[11px] font-mono text-slate-600 bg-white focus:outline-blue-500"
                            />
                          </div>
                        </div>

                        <div className="text-center text-[10px] text-slate-400 font-sans pt-2">
                          ستخضع هذه القائمة للرقابة والتدقيق وتثبت مباشرة في الدفتر العمومي للعميل المحترم.
                        </div>
                      </div>

                      {/* Left: Professional Cashier Payment Panel (قسم التسديد) */}
                      <div className="border-2 border-slate-800 p-4 bg-[#fbfbfa] rounded-xl text-xs space-y-3 shadow-md relative overflow-hidden flex flex-col justify-between">
                        <div>
                          <div className="bg-slate-800 text-white text-center py-1 font-extrabold text-[11px] tracking-wide rounded-t-md">
                            قســم التســديد (CASHIER PANEL)
                          </div>
                          
                          <div className="pt-3 space-y-2">
                            {/* 1. Grand Total */}
                            <div className="flex justify-between items-center text-slate-800 font-extrabold text-xs">
                              <span className="text-slate-600">المجموع الكلي:</span>
                              <span className="font-mono font-black text-sm text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                {formatThousands(getGrandTotal(newInvItems))} {settings.currency}
                              </span>
                            </div>

                            {/* 2. Paid Amount */}
                            <div className="flex justify-between items-center text-slate-800 font-extrabold text-xs border-t border-dashed border-slate-300 pt-2">
                              <span className="text-blue-700 flex items-center gap-1 font-black">💸 مبلغ التسديد:</span>
                              <div className="relative max-w-[150px] w-full">
                                <FormattedNumberInput
                                  type="number"
                                  min="0"
                                  placeholder="0"
                                  value={newInvPaidAmount || ""}
                                  onChange={(e) => {
                                    const val = Number(e.target.value) || 0;
                                    setNewInvPaidAmount(val);
                                    
                                    // Sync with payment/remaining rows if they exist in the table
                                    const items = [...newInvItems];
                                    const payIdx = items.findIndex((item) => item.isPaymentRow);
                                    if (payIdx !== -1) {
                                      items[payIdx] = { ...items[payIdx], unitPrice: val };
                                    }
                                    const subTotal = items
                                      .filter((item) => item.details.trim() !== "" && !item.isPaymentRow && !item.isRemainingRow)
                                      .reduce((acc, item) => acc + (Number(item.unitPrice) || 0), 0);
                                    const remIdx = items.findIndex((item) => item.isRemainingRow);
                                    if (remIdx !== -1) {
                                      items[remIdx] = { ...items[remIdx], unitPrice: Math.max(0, subTotal - val) };
                                    }
                                    setNewInvItems(items);
                                    pushHistory(items, val, invColumns);
                                  }}
                                  className="w-full p-1 border-2 border-blue-500 rounded font-mono text-xs font-black text-blue-800 focus:outline-blue-500 bg-white text-center shadow-inner"
                                />
                              </div>
                            </div>

                            {/* Calculations */}
                            {(() => {
                              const grandTotal = getGrandTotal(newInvItems);
                              const paid = Number(newInvPaidAmount) || 0;
                              
                              let remaining = 0;
                              let change = 0;
                              
                              if (paid >= grandTotal) {
                                remaining = 0;
                                change = paid - grandTotal;
                              } else {
                                remaining = grandTotal - paid;
                                change = 0;
                              }

                              return (
                                <>
                                  {/* 3. Remaining */}
                                  <div className="flex justify-between items-center text-rose-700 font-extrabold text-xs border-t border-dashed border-slate-300 pt-2">
                                    <span>الصافي المتبقي (دين):</span>
                                    <span className="font-mono text-xs bg-rose-50 border border-rose-100 text-rose-800 px-2 py-0.5 rounded font-black">
                                      {formatThousands(remaining)} {settings.currency}
                                    </span>
                                  </div>

                                  {/* 4. Change amount if any */}
                                  {change > 0 && (
                                    <div className="flex justify-between items-center text-emerald-700 font-extrabold text-xs border-t-2 border-double border-emerald-500 pt-2 animate-pulse">
                                      <span className="flex items-center gap-1 font-black">💰 المبلغ الراجع للزبون:</span>
                                      <span className="font-mono text-sm bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-1 rounded-md font-black">
                                        {formatThousands(change)} {settings.currency}
                                      </span>
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Form submit buttons */}
                        <div className="flex gap-2 pt-4 border-t border-dashed border-slate-300 mt-4">
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingInvoice(false);
                              setEditingInvoice(null);
                            }}
                            className="flex-1 py-2 px-4 border border-slate-300 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
                          >
                            إلغاء وتراجع
                          </button>
                          
                          <button
                            type="submit"
                            className="flex-[2] py-2 px-5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-black shadow transition-colors cursor-pointer text-center"
                          >
                            {editingInvoice ? "حفظ وتعديل القائمة 📥" : "حفظ وتثبيت الدين بالدفتر 📥"}
                          </button>
                        </div>
                      </div>

                    </div>

                  </form>
                </div>
              </div>
            </div>
          )}

          {/* Form: Record Payment */}
          {isRecordingPayment && (
            <div className="bg-white p-6 rounded-xl border border-blue-100 shadow-sm space-y-4 no-print">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-blue-800 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-blue-600" />
                  تسجيل تسديد دفعة للعميل: {selectedCustomer.name}
                </h2>
                <button
                  onClick={() => setIsRecordingPayment(false)}
                  className="p-1 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handlePaymentSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-slate-500 text-xs font-semibold mb-1">قيمة دفعة التسديد ({settings.currency})</label>
                  <FormattedNumberInput
                    type="number"
                    min="1"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs font-mono focus:outline-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-xs font-semibold mb-1">تاريخ الدفع</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs font-mono focus:outline-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 text-xs font-semibold mb-1">طريقة الدفع</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs focus:outline-blue-500"
                  >
                    <option value="نقدي">💵 نقدي (كاش)</option>
                    <option value="تحويل بنكي">🏦 تحويل بنكي</option>
                    <option value="شيك">✍️ شيك</option>
                    <option value="مدى">💳 بطاقة مدى / الكتروني</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-slate-500 text-xs font-semibold mb-1">ملاحظات على الدفعة (اختياري)</label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="أدخل أي ملاحظات (مثل رقم الحوالة، اسم المستلم، دفعة تحت الحساب...)"
                    className="w-full p-2 border border-slate-200 rounded-lg text-xs focus:outline-blue-500"
                  />
                </div>

                <div className="sm:col-span-3 flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsRecordingPayment(false)}
                    className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors shadow-sm cursor-pointer"
                  >
                    تثبيت دفعة التسديد وتخفيض الدين
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Digital Traditional Paper Ledger Book View */}
          <div className="w-full">
            {!selectedCustomer ? (
                <div className="bg-white p-12 rounded-xl border border-slate-100 text-center text-slate-400 text-xs shadow-sm h-full flex flex-col items-center justify-center gap-4">
                  <BookOpen className="w-12 h-12 text-slate-300" />
                  <div className="space-y-1 text-center">
                    <p className="font-bold text-slate-700 text-sm">{ledgerDisplayMode === "vertical" && activeVerticalCategoryId !== "__all__" ? "ماكو كشف حساب بهذا التصنيف" : "لم يتم تحديد صفحة حساب حالياً"}</p>
                    <p className="text-slate-400">{ledgerDisplayMode === "vertical" && activeVerticalCategoryId !== "__all__" ? "أنشئ كشفاً جديداً ليظهر ضمن التصنيف المحدد." : "يرجى اختيار أحد صفحات الدفتر من القائمة، أو بدء دفتر حساب جديد للعميل بنمط الصورة المرفقة."}</p>
                  </div>
                  {selectedCustomer && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      onClick={() => {
                        if (ledgerDisplayMode === "vertical") {
                          createVerticalStatement(activeVerticalCategoryId);
                          return;
                        }
                        const newInv = addInvoice({
        printSnapshot:statementDefault,
                          invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
                          displayName: "كشف الحساب 1",
                          verticalCategoryId: currentVerticalCategories.find(category => category.id === activeVerticalCategoryId)?.id || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer.id}-default`,
                          date: new Date().toISOString().split("T")[0],
                          customerId: selectedCustomer.id,
                          customerName: selectedCustomer.name,
                          customerPhone: selectedCustomer.phone,
                          customerAddress: selectedCustomer.address || "",
                          items: [],
                          grandTotal: 0,
                          paidAmount: 0,
                          remainingAmount: 0,
                          notes: "",
                          employeeName: "المحاسب",
                          signature: "",
                        });
                        setSelectedInvoiceId(newInv.id);
                      }}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4" />
                      {ledgerDisplayMode === "vertical" ? "إنشاء كشف حساب" : "بدء كشف حساب فارغ للعميل"}
                    </button>
                    </div>
                  )}
                </div>
              ) : (
                selectedCustomer && (
                  <div className="space-y-4">
                    {/* View Mode Switcher */}
                    <div className={`${accountingListManagementEnabled ? "flex items-stretch" : "flex flex-wrap items-center justify-between"} gap-3 bg-white p-2.5 rounded-xl border border-slate-200 shadow-sm no-print`}>
                      <div className={`flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg ${accountingListManagementEnabled ? "w-full" : ""}`}>
                        <button
                          onClick={() => setLedgerDisplayMode("vertical")}
                          className={`${accountingListManagementEnabled ? "flex-1 justify-center px-2 py-2 text-center sm:px-3.5" : "px-3.5 py-1.5"} rounded-md text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                            ledgerDisplayMode === "vertical"
                              ? "bg-blue-600 text-white shadow-sm"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          كشف الحساب
                        </button>
<button
                            onClick={() => setLedgerDisplayMode("accounting")}
                            className={`${accountingListManagementEnabled ? "flex-1 justify-center px-2 py-2 text-center sm:px-3.5" : "px-3.5 py-1.5"} rounded-md text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                              ledgerDisplayMode === "accounting"
                                ? "bg-slate-800 text-white shadow-sm"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            <ClipboardList className="w-3.5 h-3.5" />
                            القائمة الحسابية
                          </button>
                      </div>

                      {!accountingListManagementEnabled && <div className="flex items-center gap-2">
                        {(ledgerDisplayMode === "vertical" || ledgerDisplayMode === "accounting") && (
                          <div className="flex items-center gap-1.5" dir="rtl" aria-label={ledgerDisplayMode === "vertical" ? "إجراءات سجل الديون" : "إجراءات القائمة الحسابية"}>
                            <button
                              type="button"
                              onClick={() => ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-print")) : void handlePrintAccountingSheet()}
                              disabled={ledgerDisplayMode === "vertical" ? isPrinting : isAccountingPrinting}
                              aria-label="طباعة وصل الدين A4"
                              title={(ledgerDisplayMode === "vertical" ? isPrinting : isAccountingPrinting) ? "جاري تجهيز الوصل..." : "طباعة القائمة (A4)"}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 transition-colors hover:bg-blue-100 disabled:opacity-50"
                            >
                              {(ledgerDisplayMode === "vertical" ? isPrinting : isAccountingPrinting) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-export-pdf")) : void handleExportAccountingSheetPDF()}
                              disabled={ledgerDisplayMode === "vertical" ? isExportingPDF : isAccountingExportingPDF}
                              aria-label="حفظ وصل الدين PDF"
                              title={(ledgerDisplayMode === "vertical" ? isExportingPDF : isAccountingExportingPDF) ? "جاري الحفظ..." : "حفظ PDF"}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                            >
                              {(ledgerDisplayMode === "vertical" ? isExportingPDF : isAccountingExportingPDF) ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-open-history")) : setIsAccountingChangeLogOpen(true)}
                              aria-label="سجل التغييرات"
                              title="سجل التغييرات"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 transition-colors hover:bg-amber-100"
                            >
                              <History className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => setProfileCustomerId(selectedCustomer.id)} aria-label="ملف العميل" title="ملف العميل" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"><ContactRound className="h-4 w-4" /></button>
                          </div>
                        )}
                        {(() => {
                          const custInvs = selectedCustomer ? getCustomerStats(selectedCustomer.id).custInvoices : [];
                          if (custInvs.length > 1) {
                            return (
                              <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-700">
                                <FileText className="w-3.5 h-3.5 text-blue-600" />
                                <span>القائمة:</span>
                                <select
                                  value={currentInvoice?.id || ""}
                                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                                  className="bg-white border border-slate-300 rounded px-1.5 py-0.5 text-xs font-mono font-bold text-slate-800 focus:outline-none cursor-pointer"
                                >
                                  {custInvs.map((inv, idx) => (
                                    <option key={inv.id} value={inv.id}>
                                      #{idx + 1} - {inv.invoiceNumber} ({formatThousands(inv.grandTotal)} {settings.currency})
                                    </option>
                                  ))}
                                </select>
                              </div>
                            );
                          }
                          return null;
                        })()}

                      </div>}
                    </div>

                    {ledgerDisplayMode === "vertical" && selectedCustomer && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-2 shadow-sm no-print" dir="rtl" aria-label="اختيار تصنيف وكشف الحساب">
                        <button ref={verticalCategoryButtonRef} type="button" aria-expanded={verticalLedgerPicker === "category"} onClick={() => setVerticalLedgerPicker(current => current === "category" ? null : "category")} className="inline-flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-right text-base font-bold text-blue-950 shadow-sm"><span className="truncate">{activeVerticalCategoryId === "__all__" ? "كل التصنيفات" : currentVerticalCategories.find(category => category.id === activeVerticalCategoryId)?.name || currentVerticalCategories[0]?.name || "تصنيف 1"}</span><ChevronDown className="h-4 w-4 shrink-0"/></button>
                        <button ref={verticalStatementButtonRef} type="button" aria-expanded={verticalLedgerPicker === "statement"} onClick={() => setVerticalLedgerPicker(current => current === "statement" ? null : "statement")} className="inline-flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-right text-sm font-bold text-amber-950 shadow-sm"><span className="truncate">{visibleVerticalStatements.find(invoice => invoice.id === selectedInvoiceId)?.displayName || visibleVerticalStatements[0]?.displayName || (visibleVerticalStatements.length ? `كشف الحساب ${currentVerticalStatements.findIndex(invoice => invoice.id === visibleVerticalStatements[0].id) + 1}` : "ماكو كشف بهذا التصنيف")}</span><ChevronDown className="h-4 w-4 shrink-0"/></button>
                        <button type="button" onClick={() => { setVerticalCategoryDraft(""); setVerticalCategoryEditingId(null); setVerticalCategoryFormOpen(false); setVerticalLedgerManagerOpen(true); }} aria-label="إدارة كشوف الحساب" title="إدارة التصنيفات والكشوف" className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>
                      </div>
                    )}

                    {verticalLedgerPicker && selectedCustomer && (
                      <AccountPickerDropdown anchor={verticalLedgerPicker === "category" ? verticalCategoryButtonRef.current : verticalStatementButtonRef.current}
                        label={verticalLedgerPicker === "category" ? "اختر تصنيف كشف الحساب" : "اختر كشف الحساب"} onClose={() => setVerticalLedgerPicker(null)}>
                          <div className="space-y-1">
                            {verticalLedgerPicker === "category" ? [
                              { id: "__all__", name: "كل التصنيفات", count: currentVerticalStatements.length },
                              ...currentVerticalCategories.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(category => ({ ...category, count: currentVerticalStatements.filter(invoice => invoice.verticalCategoryId === category.id).length })),
                            ].map(category => <button key={category.id} type="button" aria-pressed={activeVerticalCategoryId === category.id} onClick={() => { setActiveVerticalCategoryId(category.id); const match = currentVerticalStatements.find(invoice => category.id === "__all__" || invoice.verticalCategoryId === category.id); setSelectedInvoiceId(match?.id || null); setVerticalLedgerPicker(null); }} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-right ${activeVerticalCategoryId === category.id ? "border-blue-300 bg-blue-50 text-blue-950" : "border-slate-100 bg-white text-slate-700 hover:bg-slate-50"}`}><span className="flex items-center gap-3"><Folder className="h-5 w-5 text-blue-600"/><span className="text-sm font-bold">{category.isPinned ? "📌 " : ""}{category.isFavorite ? "⭐ " : ""}{category.name}</span></span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">{category.count}</span></button>) : visibleVerticalStatements.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map((invoice, index) => <button key={invoice.id} type="button" aria-pressed={invoice.id === selectedInvoiceId} onClick={() => { setSelectedInvoiceId(invoice.id); setVerticalLedgerPicker(null); }} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-right ${invoice.id === selectedInvoiceId ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-100 bg-white text-slate-700 hover:bg-slate-50"}`}><span className="flex min-w-0 items-center gap-3"><BookOpen className="h-5 w-5 shrink-0 text-amber-600"/><span className="truncate text-sm font-bold">{invoice.isPinned ? "📌 " : ""}{invoice.isFavorite ? "⭐ " : ""}{invoice.displayName || `كشف الحساب ${index + 1}`}</span></span><span className="shrink-0 text-xs text-slate-500">{invoice.date}</span></button>)}
                            {verticalLedgerPicker === "statement" && !visibleVerticalStatements.length && <div className="flex flex-col items-center gap-3 py-7 text-center"><p className="text-sm text-slate-500">ماكو كشوف بهذا التصنيف.</p><button type="button" onClick={() => { setVerticalLedgerPicker(null); createVerticalStatement(activeVerticalCategoryId); }} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"><Plus className="h-4 w-4"/>إنشاء كشف حساب</button></div>}
                          </div>
                      </AccountPickerDropdown>
                    )}

                    {verticalLedgerManagerOpen && selectedCustomer && (
                      <div className="fixed inset-0 z-[181] flex items-center justify-center bg-slate-950/45 p-4" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) { setVerticalLedgerManagerOpen(false); setVerticalLedgerActionMenu(null); } }}>
                        <div role="dialog" aria-modal="true" aria-labelledby="vertical-ledger-manager-title" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white shadow-2xl">
                          <div className="flex items-center justify-between border-b border-slate-200 p-4"><div><h3 id="vertical-ledger-manager-title" className="font-black text-[#29474B]">إدارة تصنيفات وكشوف حساب {selectedCustomer.name}</h3><p className="mt-1 text-xs text-slate-500">التصنيفات والكشوف محفوظة لهذا {accountingEntityName} فقط.</p></div><button type="button" onClick={() => { setVerticalLedgerManagerOpen(false); setVerticalLedgerActionMenu(null); }} aria-label="إغلاق الإدارة" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button></div>
                          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
                            <section className="rounded-2xl border border-[#E7E5E4] bg-white p-3">
                              <h4 className="mb-2 text-sm font-black text-slate-800">إجراءات الحساب</h4>
                              <div className="grid grid-cols-2 gap-2">
                                <button type="button" disabled={isPrinting} onClick={() => { setVerticalLedgerManagerOpen(false); window.dispatchEvent(new CustomEvent("vertical-ledger-print")); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4] disabled:opacity-50"><Printer className="h-4 w-4 shrink-0"/>طباعة</button>
                                <button type="button" disabled={isExportingPDF} onClick={() => { setVerticalLedgerManagerOpen(false); window.dispatchEvent(new CustomEvent("vertical-ledger-export-pdf")); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4] disabled:opacity-50"><Download className="h-4 w-4 shrink-0"/>تنزيل PDF</button>
                                <button type="button" onClick={() => { setVerticalLedgerManagerOpen(false); window.dispatchEvent(new CustomEvent("vertical-ledger-open-history")); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4]"><History className="h-4 w-4 shrink-0"/>سجل التغييرات</button>
                                <button type="button" onClick={() => { setVerticalLedgerManagerOpen(false); setProfileCustomerId(selectedCustomer.id); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4]"><ContactRound className="h-4 w-4 shrink-0"/>معلومات {accountingEntityName}</button>
                              </div>
                            </section>
                            <div className="flex items-center justify-between gap-2 px-1 py-2"><span className="text-sm font-black text-slate-800">تصنيفات {accountingEntityName} وكشوفه</span><button type="button" onClick={() => { setVerticalCategoryDraft(""); setVerticalCategoryEditingId(null); setVerticalCategoryFormOpen(true); }} className="rounded-lg bg-[#38666B] px-3 py-2 text-xs font-bold text-white hover:bg-[#294F54]"><Plus className="me-1 inline h-3.5 w-3.5"/>تصنيف جديد</button></div>
                            {verticalCategoryFormOpen && <div className="flex gap-2 rounded-xl border border-blue-100 bg-white p-2"><input autoFocus value={verticalCategoryDraft} onChange={event => setVerticalCategoryDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") void saveVerticalCategory(); }} placeholder="اسم التصنيف" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"/><button type="button" onClick={() => void saveVerticalCategory()} className="rounded-lg bg-[#38666B] px-3 py-2 text-xs font-bold text-white hover:bg-[#294F54]">{verticalCategoryEditingId ? "حفظ" : "إضافة"}</button><button type="button" onClick={() => { setVerticalCategoryDraft(""); setVerticalCategoryEditingId(null); setVerticalCategoryFormOpen(false); }} className="rounded-lg border px-3 py-2 text-xs font-bold text-slate-600">إلغاء</button></div>}
                            {currentVerticalCategories.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(category => ({ id: category.id, name: category.name, category, statements: currentVerticalStatements.filter(statement => statement.verticalCategoryId === category.id) })).map(group => {
                              const expanded = verticalLedgerExpandedCategories.includes(group.id);
                              const categoryMenuKey = `category:${group.id}`;
                              const isRealCategory = Boolean(group.category);
                              return <section key={group.id} className={`overflow-visible rounded-[14px] border shadow-[0_1px_2px_rgba(0,0,0,0.025)] transition-colors ${activeVerticalCategoryId === group.id ? "border-[#729295] bg-[#F1F6F4]" : "border-[#E7E5E4] bg-[#FAFAF9]"}`}>
                                <div className="flex items-center gap-1.5 rounded-[13px] bg-transparent px-2 py-1.5">
                                  <button type="button" aria-expanded={expanded} onClick={() => { setVerticalLedgerExpandedCategories(current => current.includes(group.id) ? current.filter(id => id !== group.id) : [...current, group.id]); setActiveVerticalCategoryId(group.id); const match = currentVerticalStatements.find(statement => statement.verticalCategoryId === group.id); setSelectedInvoiceId(match?.id || null); }} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-right hover:bg-[#F1F6F4]">
                                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${expanded ? "rotate-180" : ""}`}/><Folder aria-hidden="true" className="h-5 w-5 shrink-0 text-[#38666B]"/><span className="inline-flex min-w-0 max-w-[75%] truncate px-1 py-1 text-base font-bold text-[#64748B]">{group.category?.isPinned ? "📌 " : ""}{group.category?.isFavorite ? "⭐ " : ""}{group.name}</span><span className="shrink-0 rounded-full border border-[#E7E5E4] bg-[#F0F0EE] px-2 py-0.5 text-[10px] font-bold text-slate-600">{group.statements.length}</span>
                                  </button>
                                  <button type="button" onClick={event => { event.stopPropagation(); setActiveVerticalCategoryId(group.id); setVerticalLedgerActionMenu(current => current === categoryMenuKey ? null : categoryMenuKey); }} aria-label={`إجراءات التصنيف ${group.name}`} title="إجراءات التصنيف" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>
                                </div>
                                {expanded && <div className="space-y-1 border-t border-[#E7E5E4] bg-white p-2 rounded-b-[13px]">
                                  {!group.statements.length && <div className="flex flex-col items-center gap-2 px-3 py-4 text-center"><p className="text-xs text-slate-500">ماكو كشوف بهذا التصنيف.</p><button type="button" onClick={() => { setVerticalLedgerExpandedCategories(current => current.includes(group.id) ? current : [...current, group.id]); createVerticalStatement(group.id, true); }} className="inline-flex items-center gap-1 rounded-lg bg-[#38666B] px-3 py-2 text-xs font-bold text-white hover:bg-[#294F54]"><Plus className="h-3.5 w-3.5"/>إنشاء كشف حساب</button></div>}
                                  {group.statements.map((statement, index) => {
                                    const statementMenuKey = `statement:${statement.id}`;
                                    const statementName = statement.displayName || `كشف الحساب ${index + 1}`;
                                    return <div key={statement.id} className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${selectedInvoiceId === statement.id ? "border-[#729295] bg-[#F1F6F4]" : "border-[#E7E5E4] bg-white"}`}>
                                      {verticalStatementEditingId === statement.id ? <input autoFocus value={verticalStatementNameDraft} onChange={event => setVerticalStatementNameDraft(event.target.value)} onBlur={() => void saveVerticalStatementName(statement.id, verticalStatementNameDraft)} onKeyDown={event => { if (event.key === "Enter") void saveVerticalStatementName(statement.id, verticalStatementNameDraft); if (event.key === "Escape") setVerticalStatementEditingId(null); }} className="min-w-0 flex-1 rounded-md border border-[#E7E5E4] bg-white px-2 py-1.5 text-right text-sm font-bold" aria-label="اسم كشف الحساب"/> : <button type="button" onClick={() => { setSelectedInvoiceId(statement.id); setActiveVerticalCategoryId(group.id); }} className="min-w-0 flex-1 truncate px-2 py-1.5 text-right text-sm font-bold text-[#38666B]">{statement.isPinned ? "📌 " : ""}{statement.isFavorite ? "⭐ " : ""}{statementName}</button>}
                                      <span className="hidden shrink-0 text-[10px] text-slate-400 sm:inline">{statement.date}</span><button type="button" onClick={event => { event.stopPropagation(); setSelectedInvoiceId(statement.id); setActiveVerticalCategoryId(group.id); setVerticalLedgerActionMenu(current => current === statementMenuKey ? null : statementMenuKey); }} aria-label={`إجراءات ${statementName}`} title="إجراءات كشف الحساب" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>
                                    </div>;
                                  })}
                                </div>}
                              </section>;
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {verticalLedgerManagerOpen && verticalLedgerActionMenu && (
                      <div className="fixed inset-0 z-[183] flex items-center justify-center bg-slate-950/45 p-4" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) setVerticalLedgerActionMenu(null); }}>
                        <div role="dialog" aria-modal="true" aria-labelledby="vertical-ledger-actions-title" className="max-h-[86dvh] w-full max-w-xl overflow-y-auto rounded-[26px] border border-slate-200 bg-white px-5 py-4 shadow-2xl sm:px-7">
                          <div className="mb-1 flex items-start justify-between gap-3 border-b border-slate-100 pb-3"><div className="min-w-0"><p id="vertical-ledger-actions-title" className="text-xs font-semibold text-slate-400">{verticalActionCategory ? "خيارات التصنيف" : "خيارات كشف الحساب"}</p><h3 className="mt-1 truncate text-base font-black text-slate-900">{verticalActionCategory?.name || verticalActionStatement?.displayName || verticalActionStatement?.invoiceNumber || "كشف الحساب"}</h3></div><button type="button" onClick={() => setVerticalLedgerActionMenu(null)} aria-label="إغلاق الإجراءات" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button></div>
                          <div className="divide-y divide-slate-100">
                            {verticalActionCategory && <>
                              <button type="button" onClick={() => { setVerticalLedgerActionMenu(null); setVerticalLedgerExpandedCategories(current => current.includes(verticalActionCategoryId) ? current : [...current, verticalActionCategoryId]); createVerticalStatement(verticalActionCategoryId, true); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Plus className="h-5 w-5 shrink-0 text-blue-600"/>كشف حساب جديد داخل التصنيف</button>
                              {verticalActionCategory && <>
                                <button type="button" onClick={() => { setVerticalCategoryDraft(verticalActionCategory.name); setVerticalCategoryEditingId(verticalActionCategory.id); setVerticalCategoryFormOpen(true); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pencil className="h-5 w-5 shrink-0 text-blue-600"/>إعادة تسمية التصنيف</button>
                                <button type="button" onClick={() => { void toggleVerticalCategoryFlag(verticalActionCategory.id, "isPinned"); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pin className="h-5 w-5 shrink-0 text-amber-500"/>{verticalActionCategory.isPinned ? "إلغاء تثبيت التصنيف" : "تثبيت التصنيف"}</button>
                                <button type="button" onClick={() => { void toggleVerticalCategoryFlag(verticalActionCategory.id, "isFavorite"); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Star className="h-5 w-5 shrink-0 text-amber-500"/>{verticalActionCategory.isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}</button>
                                <button type="button" onClick={() => { void deleteVerticalCategory(verticalActionCategory.id); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-5 w-5 shrink-0"/>حذف التصنيف</button>
                              </>}
                            </>}
                            {verticalActionStatement && <>
                              <button type="button" onClick={() => { setSelectedInvoiceId(verticalActionStatement.id); setActiveVerticalCategoryId(verticalActionStatement.verticalCategoryId || currentVerticalCategories[0]?.id || `vertical-category-${selectedCustomer.id}-default`); setVerticalLedgerActionMenu(null); setVerticalLedgerManagerOpen(false); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-blue-700 hover:bg-slate-50"><Eye className="h-5 w-5 shrink-0 text-blue-600"/>عرض كشف الحساب</button>
                              <button type="button" onClick={() => { setVerticalStatementEditingId(verticalActionStatement.id); setVerticalStatementNameDraft(verticalActionStatement.displayName || verticalActionStatement.invoiceNumber || "كشف الحساب"); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pencil className="h-5 w-5 shrink-0 text-blue-600"/>إعادة تسمية الكشف</button>
                              <div className="px-2 py-3"><p className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-700"><Folder className="h-5 w-5 text-blue-600"/>نقل الكشف إلى تصنيف</p><div className="grid grid-cols-2 gap-2">{currentVerticalCategories.map(category => <button key={category.id} type="button" onClick={() => { void moveVerticalStatement(verticalActionStatement.id, category.id); setVerticalLedgerActionMenu(null); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-right text-xs font-bold text-slate-700 hover:border-blue-300 hover:bg-blue-50">{category.name}</button>)}</div></div>
                              <button type="button" onClick={() => { void toggleVerticalStatementFlag(verticalActionStatement.id, "isPinned"); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pin className="h-5 w-5 shrink-0 text-amber-500"/>{verticalActionStatement.isPinned ? "إلغاء تثبيت الكشف" : "تثبيت الكشف"}</button>
                              <button type="button" onClick={() => { void toggleVerticalStatementFlag(verticalActionStatement.id, "isFavorite"); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Star className="h-5 w-5 shrink-0 text-amber-500"/>{verticalActionStatement.isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}</button>
                              <button type="button" onClick={() => { copyVerticalStatement(verticalActionStatement.id); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Copy className="h-5 w-5 shrink-0 text-emerald-600"/>نسخ كشف الحساب</button>
                              <button type="button" onClick={() => { requestDeleteVerticalStatement(verticalActionStatement.id); setVerticalLedgerActionMenu(null); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-5 w-5 shrink-0"/>حذف كشف الحساب</button>
                            </>}
                          </div>
                        </div>
                      </div>
                    )}

                    {verticalDeleteConfirmId && currentVerticalStatements.find(statement => statement.id === verticalDeleteConfirmId) && <div className="fixed inset-0 z-[184] flex items-center justify-center bg-slate-950/45 p-4" dir="rtl"><div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl"><h3 className="text-base font-black text-slate-900">تأكيد حذف الكشف</h3><p className="mt-2 text-sm leading-6 text-slate-600">سيُحذف «{currentVerticalStatements.find(statement => statement.id === verticalDeleteConfirmId)?.displayName || "كشف الحساب"}» وبنوده.</p><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setVerticalDeleteConfirmId(null)} className="rounded-lg border px-4 py-2 text-xs font-bold text-slate-700">إلغاء</button><button type="button" onClick={confirmDeleteVerticalStatement} className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white">حذف الكشف</button></div></div></div>}

                    {ledgerDisplayMode === "accounting" && selectedCustomer && (
                      <div className="relative z-30 flex flex-wrap items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 p-2 shadow-sm no-print" dir="rtl" aria-label="اختيار تصنيف وقائمة حسابية">
                        {!accountingListManagementEnabled && <span className="text-xs font-black text-slate-600">التصنيف</span>}
                        {accountingListManagementEnabled ? <button ref={accountingCategoryButtonRef} type="button" aria-expanded={supplierAccountingPicker === "category"} onClick={() => setSupplierAccountingPicker(current => current === "category" ? null : "category")} aria-label="اختيار التصنيف" className="inline-flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-right text-base font-bold text-blue-950 shadow-sm">
                          <span className="truncate">{currentAccountingCategories.find(category => category.id === activeAccountingCategoryId)?.name || currentAccountingCategories[0]?.name || "تصنيف 1"}</span><ChevronDown className="h-4 w-4 shrink-0"/>
                        </button> : <select
                          aria-label="اختيار التصنيف"
                          value={currentAccountingCategories.some(category => category.id === activeAccountingCategoryId) ? activeAccountingCategoryId : currentAccountingCategories[0]?.id || `accounting-category-${selectedCustomer.id}-default`}
                          onChange={event => { void chooseAccountingCategory(event.target.value); }}
                          className="min-w-32 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                        >
                          {currentAccountingCategories.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(category => (
                            <option key={category.id} value={category.id}>{category.isPinned ? "📌 " : ""}{category.isFavorite ? "⭐ " : ""}{category.name}</option>
                          ))}
                        </select>}
                        {!accountingListManagementEnabled && <div className="relative">
                          <button type="button" onClick={() => { setAccountingCategoryMenuOpen(open => !open); setAccountingSheetMenuOpen(false); }} aria-label="إجراءات التصنيف" title="إجراءات التصنيف" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"><MoreVertical className="h-4 w-4"/></button>
                          {accountingCategoryMenuOpen && <div className="absolute right-0 top-10 z-50 min-w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                            <button type="button" onClick={() => void createAccountingCategory()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50">＋ إنشاء تصنيف</button>
                            <button type="button" disabled={!currentAccountingCategories.some(category => category.id === activeAccountingCategoryId)} onClick={() => void renameAccountingCategory()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">إعادة تسمية التصنيف</button>
                            <button type="button" disabled={!currentAccountingCategories.some(category => category.id === activeAccountingCategoryId)} onClick={() => void toggleAccountingCategoryFlag("isPinned")} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">📌 تثبيت / إلغاء التثبيت</button>
                            <button type="button" disabled={!currentAccountingCategories.some(category => category.id === activeAccountingCategoryId)} onClick={() => void toggleAccountingCategoryFlag("isFavorite")} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">⭐ إضافة / إزالة من المفضلة</button>
                            <button type="button" disabled={!currentAccountingCategories.some(category => category.id === activeAccountingCategoryId)} onClick={() => void deleteAccountingCategory()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40">حذف التصنيف</button>
                          </div>}
                        </div>}

                        {!accountingListManagementEnabled && <span className="mx-1 hidden h-7 border-r border-blue-200 sm:block" />}
                        {!accountingListManagementEnabled && <span className="text-xs font-black text-slate-600">القائمة الحسابية</span>}
                        {accountingListManagementEnabled ? <button ref={accountingSheetButtonRef} type="button" aria-expanded={supplierAccountingPicker === "sheet"} onClick={() => setSupplierAccountingPicker(current => current === "sheet" ? null : "sheet")} aria-label="اختيار القائمة الحسابية" className="inline-flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-right text-sm font-bold text-amber-950 shadow-sm">
                          <span className="truncate">{activeAccountingSheet?.name || "اختر قائمة حسابية"}</span><ChevronDown className="h-4 w-4 shrink-0"/>
                        </button> : <select
                          aria-label="اختيار القائمة الحسابية"
                          value={activeAccountingSheet?.id || ""}
                          onChange={event => { void chooseAccountingSheet(event.target.value); }}
                          className="min-w-40 max-w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                        >
                          {visibleAccountingSheets.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(sheet => (
                            <option key={sheet.id} value={sheet.id}>{sheet.isPinned ? "📌 " : ""}{sheet.isFavorite ? "⭐ " : ""}{sheet.name}</option>
                          ))}
                          {!visibleAccountingSheets.length && <option value="">لا توجد قوائم بهذا التصنيف</option>}
                        </select>}
                        {!accountingListManagementEnabled && <button type="button" onClick={() => void createAccountingSheet()} title="إنشاء قائمة حسابية" aria-label="إنشاء قائمة حسابية" className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"><Plus className="h-4 w-4"/> قائمة جديدة</button>}
                        {!accountingListManagementEnabled && <div className="relative">
                          <button type="button" onClick={() => { setAccountingSheetMenuOpen(open => !open); setAccountingCategoryMenuOpen(false); }} aria-label="إجراءات القائمة الحسابية" title="إجراءات القائمة الحسابية" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"><MoreVertical className="h-4 w-4"/></button>
                          {accountingSheetMenuOpen && <div className="absolute right-0 top-10 z-50 min-w-52 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                            <button type="button" onClick={() => { setAccountingSheetMode("view"); setAccountingSheetMenuOpen(false); }} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50">عرض القائمة الحالية</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void renameAccountingSheet()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">إعادة تسمية القائمة</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void moveAccountingSheet()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">نقل إلى تصنيف</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void toggleAccountingSheetFlag("isPinned")} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">📌 تثبيت / إلغاء التثبيت</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void toggleAccountingSheetFlag("isFavorite")} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">⭐ إضافة / إزالة من المفضلة</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void copyAccountingSheet()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 disabled:opacity-40">نسخ القائمة</button>
                            <button type="button" disabled={!activeAccountingSheet} onClick={() => void deleteAccountingSheet()} className="w-full rounded-lg px-3 py-2 text-right text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40">حذف القائمة</button>
                          </div>}
                        </div>}
                        {accountingListManagementEnabled && <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); setSupplierAccountingManagerOpen(true); }} aria-label="إدارة التصنيفات والقوائم الحسابية" title="إدارة التصنيفات والقوائم الحسابية" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>}
                      </div>
                    )}

                    {accountingListManagementEnabled && supplierAccountingManagerOpen && ledgerDisplayMode === "accounting" && selectedCustomer && (
                      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/50 p-3" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) setSupplierAccountingManagerOpen(false); }}>
                        <div role="dialog" aria-modal="true" aria-labelledby="supplier-accounting-manager-title" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E7E5E4] bg-white shadow-2xl">
                          <div className="flex items-center justify-between border-b border-slate-200 p-4">
                            <div><h3 id="supplier-accounting-manager-title" className="font-black text-[#29474B]">إدارة قوائم {accountingEntityName}: {selectedCustomer.name}</h3><p className="mt-1 text-xs text-slate-500">التصنيفات والقوائم محفوظة لهذا {accountingEntityName} فقط.</p></div>
                            <button type="button" onClick={() => setSupplierAccountingManagerOpen(false)} aria-label="إغلاق الإدارة" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button>
                          </div>
                          <div className="min-h-0 space-y-3 overflow-y-auto p-4">
                            <section className="rounded-2xl border border-[#E7E5E4] bg-white p-3">
                              <h4 className="mb-2 text-sm font-black text-slate-800">إجراءات الحساب</h4>
                              <div className="grid grid-cols-2 gap-2">
                                <button type="button" disabled={ledgerDisplayMode === "vertical" ? isPrinting : isAccountingPrinting} onClick={() => { setSupplierAccountingManagerOpen(false); ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-print")) : void handlePrintAccountingSheet(); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4] disabled:opacity-50"><Printer className="h-4 w-4 shrink-0"/>طباعة</button>
                                <button type="button" disabled={ledgerDisplayMode === "vertical" ? isExportingPDF : isAccountingExportingPDF} onClick={() => { setSupplierAccountingManagerOpen(false); ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-export-pdf")) : void handleExportAccountingSheetPDF(); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4] disabled:opacity-50"><Download className="h-4 w-4 shrink-0"/>تنزيل PDF</button>
                                <button type="button" onClick={() => { setSupplierAccountingManagerOpen(false); ledgerDisplayMode === "vertical" ? window.dispatchEvent(new CustomEvent("vertical-ledger-open-history")) : setIsAccountingChangeLogOpen(true); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4]"><History className="h-4 w-4 shrink-0"/>سجل التغييرات</button>
                                <button type="button" onClick={() => { setSupplierAccountingManagerOpen(false); setProfileCustomerId(selectedCustomer.id); }} className="flex items-center gap-2 rounded-lg border border-[#E7E5E4] bg-white px-3 py-2.5 text-right text-xs font-bold text-[#38666B] hover:bg-[#F1F6F4]"><ContactRound className="h-4 w-4 shrink-0"/>معلومات {accountingEntityName}</button>
                              </div>
                            </section>
                            <div className="flex items-center justify-between gap-2 px-1 py-2">
                              <span className="text-sm font-black text-slate-800">تصنيفات {accountingEntityName} وقوائمه</span>
                              <button type="button" onClick={() => void createAccountingCategory()} className="rounded-lg bg-[#38666B] px-3 py-2 text-xs font-bold text-white hover:bg-[#294F54]"><Plus className="me-1 inline h-3.5 w-3.5"/>تصنيف جديد</button>
                            </div>
                            {currentAccountingCategories.map(category => ({ id: category.id, name: category.name, category, sheets: currentAccountingSheets.filter(sheet => sheet.categoryId === category.id) })).map(group => {
                              const expanded = expandedSupplierAccountingCategories.includes(group.id);
                              const categoryMenuKey = `category:${group.id}`;
                              const isRealCategory = Boolean(group.category);
                              return <section key={group.id} className={`overflow-visible rounded-[14px] border shadow-[0_1px_2px_rgba(0,0,0,0.025)] transition-colors ${activeAccountingCategoryId === group.id ? "border-[#729295] bg-[#F1F6F4]" : "border-[#E7E5E4] bg-[#FAFAF9]"}`}>
                                <div className="flex items-center gap-1.5 rounded-[13px] bg-transparent px-2 py-1.5">
                                  <button type="button" aria-expanded={expanded} onClick={() => { setExpandedSupplierAccountingCategories(current => current.includes(group.id) ? current.filter(id => id !== group.id) : [...current, group.id]); void chooseAccountingCategory(group.id); }} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-right hover:bg-[#F1F6F4]">
                                    <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${expanded ? "rotate-180" : ""}`}/>
                                    <Folder aria-hidden="true" className="h-5 w-5 shrink-0 text-[#38666B]"/><span className="inline-flex min-w-0 max-w-[75%] truncate px-1 py-1 text-base font-bold text-[#64748B]">{group.category?.isPinned ? "📌 " : ""}{group.category?.isFavorite ? "⭐ " : ""}{group.name}</span>
                                    <span className="shrink-0 rounded-full border border-[#E7E5E4] bg-[#F0F0EE] px-2 py-0.5 text-[10px] font-bold text-slate-600">{group.sheets.length}</span>
                                  </button>
                                  {isRealCategory && <div className="relative shrink-0">
                                    <button type="button" onClick={event => { event.stopPropagation(); void chooseAccountingCategory(group.id).then(() => setSupplierAccountingActionMenu(current => current === categoryMenuKey ? null : categoryMenuKey)); }} aria-label={`إجراءات التصنيف ${group.name}`} title="إجراءات التصنيف" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>
                                  </div>}
                                </div>
                                {expanded && <div className="space-y-1 border-t border-[#E7E5E4] bg-white p-2 rounded-b-[13px]">
                                  {!group.sheets.length && <div className="flex flex-col items-center gap-2 px-3 py-4 text-center"><p className="text-xs text-slate-500">ماكو قوائم بهذا التصنيف.</p><button type="button" onClick={() => { void chooseAccountingCategory(group.id).then(() => createAccountingSheet()); }} className="inline-flex items-center gap-1 rounded-lg bg-[#38666B] px-3 py-2 text-xs font-bold text-white hover:bg-[#294F54]"><Plus className="h-3.5 w-3.5"/>إنشاء قائمة حسابية</button></div>}
                                  {group.sheets.map(sheet => {
                                    const sheetMenuKey = `sheet:${sheet.id}`;
                                    return <div key={sheet.id} className={`relative flex items-center gap-1.5 rounded-lg border px-2 py-1.5 ${activeAccountingSheet?.id === sheet.id ? "border-[#729295] bg-[#F1F6F4]" : "border-[#E7E5E4] bg-white"}`}>
                                      <button type="button" onClick={() => void chooseAccountingSheet(sheet.id)} className="min-w-0 flex-1 truncate px-2 py-1.5 text-right text-sm font-bold text-[#38666B]">{sheet.isPinned ? "📌 " : ""}{sheet.isFavorite ? "⭐ " : ""}{sheet.name}</button>
                                      <div className="relative shrink-0">
                                        <button type="button" onClick={event => { event.stopPropagation(); void chooseAccountingSheet(sheet.id).then(() => setSupplierAccountingActionMenu(current => current === sheetMenuKey ? null : sheetMenuKey)); }} aria-label={`إجراءات القائمة ${sheet.name}`} title="إجراءات القائمة الحسابية" className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"><MoreVertical className="h-5 w-5"/></button>
                                      </div>
                                    </div>;
                                  })}
                                </div>}
                              </section>;
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {accountingListManagementEnabled && supplierAccountingManagerOpen && supplierAccountingActionMenu && (
                      <div className="fixed inset-0 z-[160] flex items-center justify-center bg-slate-950/45 p-4" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) setSupplierAccountingActionMenu(null); }}>
                        <div role="dialog" aria-modal="true" aria-labelledby="supplier-accounting-actions-title" className="max-h-[86dvh] w-full max-w-xl overflow-y-auto rounded-[26px] border border-slate-200 bg-white px-5 py-4 shadow-2xl sm:px-7">
                          <div className="mb-1 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                            <div className="min-w-0">
                              <p id="supplier-accounting-actions-title" className="text-xs font-semibold text-slate-400">{supplierActionCategory ? "خيارات التصنيف" : "خيارات القائمة الحسابية"}</p>
                              <h3 className="mt-1 truncate text-base font-black text-slate-900">{supplierActionCategory?.name || supplierActionSheet?.name}</h3>
                            </div>
                            <button type="button" onClick={() => setSupplierAccountingActionMenu(null)} aria-label="إغلاق الإجراءات" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5"/></button>
                          </div>
                          <div className="divide-y divide-slate-100">
                            {supplierActionCategory && <>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void createAccountingSheet(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Plus className="h-5 w-5 shrink-0 text-blue-600"/>قائمة جديدة داخل التصنيف</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void renameAccountingCategory(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pencil className="h-5 w-5 shrink-0 text-blue-600"/>إعادة تسمية التصنيف</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void toggleAccountingCategoryFlag("isPinned"); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pin className="h-5 w-5 shrink-0 text-amber-500"/>{supplierActionCategory.isPinned ? "إلغاء تثبيت التصنيف" : "تثبيت التصنيف"}</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void toggleAccountingCategoryFlag("isFavorite"); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Star className="h-5 w-5 shrink-0 text-amber-500"/>{supplierActionCategory.isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void deleteAccountingCategory(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-5 w-5 shrink-0"/>حذف التصنيف</button>
                            </>}
                            {supplierActionSheet && <>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); setAccountingSheetMode("view"); setSupplierAccountingManagerOpen(false); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-blue-700 hover:bg-slate-50"><Eye className="h-5 w-5 shrink-0 text-blue-600"/>عرض القائمة</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void renameAccountingSheet(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pencil className="h-5 w-5 shrink-0 text-blue-600"/>إعادة تسمية القائمة</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void moveAccountingSheet(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><MoveRight className="h-5 w-5 shrink-0 text-blue-600"/>نقل إلى تصنيف</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void toggleAccountingSheetFlag("isPinned"); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Pin className="h-5 w-5 shrink-0 text-amber-500"/>{supplierActionSheet.isPinned ? "إلغاء تثبيت القائمة" : "تثبيت القائمة"}</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void toggleAccountingSheetFlag("isFavorite"); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Star className="h-5 w-5 shrink-0 text-amber-500"/>{supplierActionSheet.isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة"}</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void copyAccountingSheet(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-slate-700 hover:bg-slate-50"><Copy className="h-5 w-5 shrink-0 text-emerald-600"/>نسخ القائمة</button>
                              <button type="button" onClick={() => { setSupplierAccountingActionMenu(null); void deleteAccountingSheet(); }} className="flex min-h-11 w-full items-center gap-3 px-2 py-2.5 text-right text-sm font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-5 w-5 shrink-0"/>حذف القائمة</button>
                            </>}
                          </div>
                        </div>
                      </div>
                    )}

                    {accountingListManagementEnabled && supplierAccountingPicker && (
                      <AccountPickerDropdown anchor={supplierAccountingPicker === "category" ? accountingCategoryButtonRef.current : accountingSheetButtonRef.current}
                        label={supplierAccountingPicker === "category" ? "اختر التصنيف" : "اختر القائمة الحسابية"} onClose={() => setSupplierAccountingPicker(null)}>
                          <div className="space-y-1">
                            {supplierAccountingPicker === "category" ? [
                              ...currentAccountingCategories.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(category => ({ ...category, count: currentAccountingSheets.filter(sheet => sheet.categoryId === category.id).length })),
                            ].map(category => {
                              const isSelected = activeAccountingCategoryId === category.id;
                              return <button key={category.id} type="button" aria-pressed={isSelected} onClick={() => { setSupplierAccountingPicker(null); void chooseAccountingCategory(category.id); }} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-right transition ${isSelected ? "border-blue-300 bg-blue-50 text-blue-950" : "border-slate-100 bg-white text-slate-700 hover:bg-slate-50"}`}>
                                <span className="flex min-w-0 items-center gap-3"><Folder className={`h-5 w-5 shrink-0 ${isSelected ? "text-blue-600" : "text-slate-400"}`}/><span className="truncate text-sm font-bold">{category.isPinned ? "📌 " : ""}{category.isFavorite ? "⭐ " : ""}{category.name}</span></span>
                                <span className="flex shrink-0 items-center gap-2"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">{category.count}</span>{isSelected && <Check className="h-4 w-4 text-blue-600"/>}</span>
                              </button>;
                            }) : visibleAccountingSheets.slice().sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite))).map(sheet => {
                              const isSelected = activeAccountingSheet?.id === sheet.id;
                              return <button key={sheet.id} type="button" aria-pressed={isSelected} onClick={() => { setSupplierAccountingPicker(null); void chooseAccountingSheet(sheet.id); }} className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-right transition ${isSelected ? "border-amber-300 bg-amber-50 text-amber-950" : "border-slate-100 bg-white text-slate-700 hover:bg-slate-50"}`}>
                                <span className="flex min-w-0 items-center gap-3"><BookOpen className={`h-5 w-5 shrink-0 ${isSelected ? "text-amber-600" : "text-slate-400"}`}/><span className="truncate text-sm font-bold">{sheet.isPinned ? "📌 " : ""}{sheet.isFavorite ? "⭐ " : ""}{sheet.name}</span></span>
                                {isSelected && <Check className="h-4 w-4 shrink-0 text-amber-600"/>}
                              </button>;
                            })}
                            {supplierAccountingPicker === "sheet" && !visibleAccountingSheets.length && <div className="flex flex-col items-center gap-3 py-7 text-center"><p className="text-sm text-slate-500">ماكو قوائم بهذا التصنيف.</p><button type="button" onClick={() => { setSupplierAccountingPicker(null); void createAccountingSheet(); }} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"><Plus className="h-4 w-4"/>إنشاء قائمة حسابية</button></div>}
                          </div>
                      </AccountPickerDropdown>
                    )}

                    {accountingManagerDialog && (
                      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4" dir="rtl">
                        <form role="dialog" aria-modal="true" aria-labelledby="accounting-manager-dialog-title" onSubmit={event => { event.preventDefault(); void submitAccountingManagerDialog().catch(error => { console.error("Failed to update accounting list management:", error); showToast("تعذر حفظ التغيير."); }); }} className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
                          <h3 id="accounting-manager-dialog-title" className="text-base font-black text-slate-900">
                            {accountingManagerDialog.kind === "createCategory" ? "إنشاء تصنيف جديد" :
                              accountingManagerDialog.kind === "renameCategory" ? "إعادة تسمية التصنيف" :
                              accountingManagerDialog.kind === "deleteCategory" ? "حذف التصنيف" :
                              accountingManagerDialog.kind === "createSheet" ? "إنشاء قائمة حسابية" :
                              accountingManagerDialog.kind === "renameSheet" ? "إعادة تسمية القائمة الحسابية" :
                              accountingManagerDialog.kind === "moveSheet" ? "نقل القائمة إلى تصنيف" : "حذف القائمة الحسابية"}
                          </h3>
                          {["createCategory", "renameCategory", "createSheet", "renameSheet"].includes(accountingManagerDialog.kind) && (
                            <label className="mt-4 block text-xs font-bold text-slate-700">
                              الاسم
                              <input autoFocus value={accountingManagerDialog.value} onChange={event => setAccountingManagerDialog(current => current ? { ...current, value: event.target.value } : current)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                            </label>
                          )}
                          {accountingManagerDialog.kind === "moveSheet" && (
                            accountingListManagementEnabled ? <fieldset className="mt-4">
                              <legend className="mb-2 text-xs font-bold text-slate-700">اختر التصنيف</legend>
                              <div className="max-h-56 space-y-1 overflow-y-auto">
                                {currentAccountingCategories.map(category => {
                                  const isSelected = accountingManagerDialog.targetCategoryId === category.id;
                                  return <button key={category.id} type="button" aria-pressed={isSelected} onClick={() => setAccountingManagerDialog(current => current ? { ...current, targetCategoryId: category.id } : current)} className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-right text-sm font-bold ${isSelected ? "border-blue-300 bg-blue-50 text-blue-950" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><span>{category.name}</span>{isSelected && <Check className="h-4 w-4 text-blue-600"/>}</button>;
                                })}
                              </div>
                            </fieldset> : <label className="mt-4 block text-xs font-bold text-slate-700">
                              اختر التصنيف
                              <select value={accountingManagerDialog.targetCategoryId} onChange={event => setAccountingManagerDialog(current => current ? { ...current, targetCategoryId: event.target.value } : current)} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm">
                                {currentAccountingCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                              </select>
                            </label>
                          )}
                          {accountingManagerDialog.kind === "deleteCategory" && <p className="mt-3 text-sm leading-6 text-slate-600">سيُحذف التصنيف «{accountingManagerDialog.value}»، وتُنقل قوائمه المحفوظة إلى تصنيف آخر تلقائياً.</p>}
                          {accountingManagerDialog.kind === "deleteSheet" && <p className="mt-3 text-sm leading-6 text-slate-600">سيتم حذف «{accountingManagerDialog.value}» وبنودها من حساب العميل.</p>}
                          <div className="mt-5 flex justify-end gap-2">
                            <button type="button" onClick={() => setAccountingManagerDialog(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">إلغاء</button>
                            <button type="submit" className={`rounded-lg px-4 py-2 text-xs font-bold text-white ${accountingManagerDialog.kind.startsWith("delete") ? "bg-rose-600 hover:bg-rose-700" : "bg-blue-600 hover:bg-blue-700"}`}>
                              {accountingManagerDialog.kind.startsWith("delete") ? "تأكيد الحذف" : "حفظ"}
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {ledgerDisplayMode === "accounting" && selectedCustomer ? (activeAccountingSheet ? (
                      <div className="mx-auto w-full max-w-5xl space-y-2" dir="rtl">
                        <div className="no-print space-y-2">
                          {/* نفس شريط وضع الورقة في سجل الحساب العمودي */}
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-sm" dir="rtl">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button type="button" id="accounting-mode-view" onClick={() => { if (accountingRowsDirty) { showToast("لديك تغييرات غير محفوظة؛ اختر حفظ التغييرات أو إلغاء."); return; } setAccountingSheetMode("view"); exitAccountingSelectionMode(); }} aria-pressed={accountingSheetMode === "view"} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${accountingSheetMode === "view" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Eye className="h-4 w-4"/> عرض</button>
                              <button type="button" id="accounting-mode-edit" onClick={() => { setAccountingSheetMode("edit"); }} aria-pressed={accountingSheetMode === "edit"} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${accountingSheetMode === "edit" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Pencil className="h-4 w-4"/> تعديل</button>
                            </div>
                            {(accountingSheetMode === "edit" || accountingExtrasDirty) && <div className="flex flex-wrap items-center gap-2">
                              <button type="button" id="accounting-save-changes" onClick={() => { void saveAccountingInvoiceExtras().catch((error) => { console.error("Failed to save accounting sheet:", error); showToast("تعذر حفظ القائمة الحسابية."); }); }} disabled={(!accountingRowsDirty && !accountingExtrasDirty) || isSavingAccountingInvoiceExtras || isUploadingAccountingInvoiceAttachment} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"><Check className="h-4 w-4"/> حفظ التغييرات</button>
                              <button type="button" id="accounting-cancel-changes" disabled={isSavingAccountingInvoiceExtras || isUploadingAccountingInvoiceAttachment} onClick={() => { setAccountingInvoiceExtrasDraft(savedAccountingExtras); setIsInstallmentAgreementFormOpen(false); setAccountingInvoicePaymentDraft(current => ({ ...current, installmentId: "", amount: "", notes: "" })); cancelAccountingRows(); }} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50"><X className="h-4 w-4"/> إلغاء التغييرات</button>
                            </div>}
                          </div>
                          {accountingSheetMode === "edit" && <div className="rounded-xl border border-slate-200 bg-white p-2 shadow-sm space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="أدوات القائمة الحسابية">
                              <button type="button" role="tab" aria-selected={accountingToolbarTab === "font"} onClick={() => setAccountingToolbarTab("font")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold ${accountingToolbarTab === "font" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><Type className="inline h-3.5 w-3.5 me-1"/>تنسيق الخط</button>
                              <button type="button" disabled={restrictItemTools} role="tab" aria-selected={accountingToolbarTab === "add"} onClick={() => setAccountingToolbarTab("add")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${accountingToolbarTab === "add" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><Plus className="inline h-3.5 w-3.5 me-1"/>إضافة</button>
                              <button type="button" disabled={accountingSelectionMode} role="tab" aria-selected={accountingToolbarTab === "delete"} onClick={() => setAccountingToolbarTab("delete")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${accountingToolbarTab === "delete" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><Trash2 className="inline h-3.5 w-3.5 me-1"/>حذف</button>
                              <button type="button" disabled={restrictItemTools} role="tab" aria-selected={accountingToolbarTab === "move"} onClick={() => setAccountingToolbarTab("move")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${accountingToolbarTab === "move" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><ArrowUp className="inline h-3.5 w-3.5 me-1"/>نقل</button>
                              <button type="button" disabled={restrictItemTools} role="tab" aria-selected={accountingToolbarTab === "page"} onClick={() => setAccountingToolbarTab("page")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${accountingToolbarTab === "page" ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white text-slate-700"}`}><Palette className="inline h-3.5 w-3.5 me-1"/>لون الصفحة</button>
                              <button type="button" disabled={restrictItemTools} role="tab" aria-selected={accountingToolbarTab === "favorites"} onClick={() => setAccountingToolbarTab("favorites")} className={`rounded-lg border px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-30 ${accountingToolbarTab === "favorites" ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 bg-white text-slate-700"}`}><Sparkles className="inline h-3.5 w-3.5 me-1"/>المفضلة</button>
                            </div>
                          {summarySelected && (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-blue-50 px-3 py-1.5 text-xs text-blue-900">
                              <span className="truncate">البند المحدد في الملخص · {selectedLine.details || "حساب سابق"}</span>
                              <button type="button" onClick={deselectSummaryLine} className="shrink-0 font-bold">إلغاء التحديد</button>
                            </div>
                          )}
                          {accountingSheetMode === "edit" && accountingToolbarTab === "font" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                            <label className="flex items-center gap-2 text-[11px] font-bold">حجم الخط <input type="range" min={10} max={22} value={accountingRowFontSize} onChange={(event) => { const value = Number(event.target.value); setAccountingRowFontSize(value); applyAccountingRowFormat({ rowFontSize: value }); }} className="w-24 accent-blue-600"/><span className="min-w-6 text-blue-700">{accountingRowFontSize}</span></label>
                            <label className="flex items-center gap-1 text-[11px] font-bold">لون الخط <input type="color" value={accountingRowFontColor} onChange={(event) => { const value = event.target.value; setAccountingRowFontColor(value); applyAccountingRowFormat({ rowFontColor: value }); }} className="h-7 w-8 cursor-pointer rounded border bg-white p-0.5"/></label>
                            <button type="button" onClick={() => { const value = !(accountingRowFontBold); setAccountingRowFontBold(value); applyAccountingRowFormat({ rowFontBold: value }); }} aria-pressed={accountingRowFontBold} className={`rounded-lg border px-3 py-1.5 text-xs font-black ${(accountingRowFontBold) ? "border-blue-300 bg-blue-100 text-blue-800" : "border-slate-200 bg-white"}`}>غامق B</button>
                            <button type="button" onClick={() => { const value = !(accountingRowFontItalic); setAccountingRowFontItalic(value); applyAccountingRowFormat({ rowFontItalic: value }); }} aria-pressed={accountingRowFontItalic} className={`rounded-lg border px-3 py-1.5 text-xs italic ${(accountingRowFontItalic) ? "border-blue-300 bg-blue-100 text-blue-800" : "border-slate-200 bg-white"}`}>مائل I</button>
                            <button type="button" onClick={() => { const value = !(accountingRowFontUnderline); setAccountingRowFontUnderline(value); applyAccountingRowFormat({ rowFontUnderline: value }); }} aria-pressed={accountingRowFontUnderline} className={`rounded-lg border px-3 py-1.5 text-xs underline ${(accountingRowFontUnderline) ? "border-blue-300 bg-blue-100 text-blue-800" : "border-slate-200 bg-white"}`}>تسطير U</button>
                            <button type="button" onClick={() => { const value = !(accountingRowFontStrike); setAccountingRowFontStrike(value); applyAccountingRowFormat({ rowFontStrike: value }); }} aria-pressed={accountingRowFontStrike} className={`rounded-lg border px-3 py-1.5 text-xs line-through ${(accountingRowFontStrike) ? "border-blue-300 bg-blue-100 text-blue-800" : "border-slate-200 bg-white"}`}>شطب النص</button>
                            <label className="flex items-center gap-1 text-[11px] font-bold">تلوين الصف <input type="color" value={selectedLine?.rowBackgroundColor || "#fff2b3"} onChange={(event) => applyAccountingRowFormat({ rowBackgroundColor: event.target.value })} className="h-7 w-8 cursor-pointer rounded border bg-white p-0.5" aria-label="لون خلفية الصف"/></label>
                          </div>}
                            {accountingSelectionMode && accountingSheetMode === "edit" && <div className="flex items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-2 py-1.5 text-xs font-bold text-slate-700" role="region" aria-label="التحكم بالتحديد المتعدد">
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={exitAccountingSelectionMode} aria-label="إلغاء وضع التحديد" title="إلغاء وضع التحديد" className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 hover:bg-white"><X className="h-4 w-4"/></button>
                                <button type="button" onClick={() => setAccountingSelectedRowIds(accountingDraftRows.filter(row => !inSummary(row)).map((row) => row.id))} className="rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-blue-800">تحديد الكل</button>
                              </div>
                              <span className="whitespace-nowrap text-blue-800">تم تحديد {accountingSelectedRowIds.length} عنصر</span>
                            </div>}

                                      {accountingSheetMode === "edit" && accountingToolbarTab === "add" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                            <button type="button" onClick={() => insertAccountingRow("above")} className="rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white"><Plus className="inline h-3.5 w-3.5 me-1"/>إضافة صف أعلاه</button>
                            <button type="button" onClick={() => insertAccountingRow("below")} className="rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-bold text-white"><Plus className="inline h-3.5 w-3.5 me-1"/>إضافة صف أدناه</button>
                            <button type="button" onClick={() => handleOpenProductCart({ mode: "accounting", rowIndex: accountingSelectedRow })} className="rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-bold text-white"><ShoppingCart className="inline h-3.5 w-3.5 me-1"/>عربة التسوق</button>
                            {accountEntityLabel !== "المورد" && <SheetPicker statements={currentVerticalStatements} customer={selectedCustomer} currency={settings.currency}
                              target={activeAccountingSheet.id} rows={accountingDraftRows} onInsert={added => {
                                const rows = [...accountingDraftRowsRef.current];
                                const row = rows[accountingSelectedRow];
                                const blank = !inSummary(added[0]) && row && !row.sheetReference && !row.isSeparator && !row.productId && !row.details.trim() && !row.unitPrice && !row.total;
                                const index = inSummary(added[0]) ? rows.length : blank ? accountingSelectedRow : accountingCursorSelected && row ? accountingSelectedRow + 1 : rows.length;
                                rows.splice(index, blank ? 1 : 0, ...added);
                                persistAccountingRows(rows);
                                setAccountingSelectedRow(index);
                                if (inSummary(added[0])) setAccountingToolbarTab("font");
                                setAccountingCursorSelected(true);
                              }}/>}
                          </div>}
                          {accountingSheetMode === "edit" && accountingToolbarTab === "delete" && accountingSheetMode === "edit" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                            <button type="button" onClick={deleteAccountingSelectedRow} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700"><Eraser className="inline h-3.5 w-3.5 me-1"/>حذف صف</button>
                            {!summarySelected && <button type="button" onClick={clearAccountingSheet} disabled={accountingDraftRows.length === 0} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700 disabled:opacity-40"><Eraser className="inline h-3.5 w-3.5 me-1"/>تفريغ السجل</button>}
                          </div>}
                          {accountingSheetMode === "edit" && accountingToolbarTab === "move" && accountingSheetMode === "edit" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2"><button type="button" onClick={() => moveAccountingSelectedRow(-1)} disabled={accountingSelectedRow <= 0} className="rounded-lg border bg-white px-3 py-2 text-[11px] font-bold disabled:opacity-40"><ArrowUp className="inline h-3.5 w-3.5 me-1"/>نقل للأعلى</button><button type="button" onClick={() => moveAccountingSelectedRow(1)} disabled={accountingSelectedRow >= accountingDraftRows.length - 1} className="rounded-lg border bg-white px-3 py-2 text-[11px] font-bold disabled:opacity-40"><ArrowDown className="inline h-3.5 w-3.5 me-1"/>نقل للأسفل</button></div>}
                          {accountingSheetMode === "edit" && accountingToolbarTab === "favorites" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">{accountingToolbarFavorites.map(key => <button key={key} type="button" onClick={() => { if (key === "bold") { const value = !accountingRowFontBold; setAccountingRowFontBold(value); applyAccountingRowFormat({ rowFontBold: value }); } else if (key === "italic") { const value = !accountingRowFontItalic; setAccountingRowFontItalic(value); applyAccountingRowFormat({ rowFontItalic: value }); } else if (key === "underline") { const value = !accountingRowFontUnderline; setAccountingRowFontUnderline(value); applyAccountingRowFormat({ rowFontUnderline: value }); } else if (key === "strike") { const value = !accountingRowFontStrike; setAccountingRowFontStrike(value); applyAccountingRowFormat({ rowFontStrike: value }); } else if (key === "addAbove") insertAccountingRow("above"); else if (key === "addBelow") insertAccountingRow("below"); else if (key === "deleteRow") deleteAccountingSelectedRow(); else if (key === "clear") clearAccountingSheet(); else if (key === "moveUp") moveAccountingSelectedRow(-1); else if (key === "moveDown") moveAccountingSelectedRow(1); else if (key === "cart") handleOpenProductCart({ mode: "accounting", rowIndex: accountingSelectedRow }); else if (key === "page") setAccountingToolbarTab("page"); }} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-[11px] font-bold text-blue-700">{({bold:<Type className="inline h-3.5 w-3.5 me-1"/>,addAbove:<ArrowUp className="inline h-3.5 w-3.5 me-1"/>,addBelow:<Plus className="inline h-3.5 w-3.5 me-1"/>,moveUp:<ArrowUp className="inline h-3.5 w-3.5 me-1"/>,italic:<Type className="inline h-3.5 w-3.5 me-1 italic"/>,underline:<Type className="inline h-3.5 w-3.5 me-1 underline"/>,strike:<Type className="inline h-3.5 w-3.5 me-1 line-through"/>,cart:<ShoppingCart className="inline h-3.5 w-3.5 me-1"/>,deleteRow:<Trash2 className="inline h-3.5 w-3.5 me-1"/>,clear:<Eraser className="inline h-3.5 w-3.5 me-1"/>,moveDown:<ArrowDown className="inline h-3.5 w-3.5 me-1"/>,page:<Palette className="inline h-3.5 w-3.5 me-1"/>} as Record<string, React.ReactNode>)[key]} <span>{({bold:"غامق",addAbove:"إضافة صف أعلى",addBelow:"إضافة صف",moveUp:"نقل للأعلى",italic:"مائل",underline:"تسطير",strike:"شطب",cart:"عربة التسوق",deleteRow:"حذف الصف",clear:"تفريغ السجل",moveDown:"نقل للأسفل",page:"لون الصفحة"} as Record<string,string>)[key]}</span></button>)}<button type="button" onClick={() => { setAccountingFavoritesDraft([...accountingToolbarFavorites]); setShowAccountingFavoritesEditor(true); }} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800"><Pencil className="inline h-3.5 w-3.5 me-1"/>تعديل</button></div>}{showAccountingFavoritesEditor && createPortal(<div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/55 p-3" role="dialog" aria-modal="true" aria-label="تعديل الأدوات المفضلة"><div className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-200 bg-white shadow-2xl" dir="rtl"><div className="border-b p-3"><h3 className="text-sm font-bold text-slate-800">تعديل الأدوات المفضلة</h3><p className="mt-1 text-[11px] text-slate-500">ضع علامة ✓ لإظهار الأداة، وأزلها لإخفائها.</p></div><div className="min-h-0 space-y-3 overflow-y-auto p-3 sm:p-4">{[[ "تنسيق الخط", [["bold","غامق"],["italic","مائل"],["underline","تسطير"],["strike","شطب النص"]] ],[ "إضافة", [["addAbove","إضافة صف أعلى"],["addBelow","إضافة صف أسفل"],["cart","عربة التسوق"]] ],[ "حذف", [["deleteRow","حذف الصف"],["clear","تفريغ السجل"]] ],[ "نقل", [["moveUp","نقل للأعلى"],["moveDown","نقل للأسفل"]] ],[ "لون الصفحة", [["page","لون الصفحة"]] ]].map(([category,tools]) => <section key={category as string}><h4 className="mb-1.5 border-b pb-1 text-xs font-bold text-slate-700">{category as string}</h4><div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">{(tools as string[][]).map(([key,label]) => <label key={key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs"><input type="checkbox" className="h-4 w-4 accent-blue-600" checked={accountingFavoritesDraft.includes(key)} onChange={() => setAccountingFavoritesDraft(old => old.includes(key) ? old.filter(item => item !== key) : [...old,key])}/><span>{label}</span></label>)}</div></section>)}</div><div className="flex justify-end gap-2 border-t bg-slate-50 p-2.5"><button type="button" onClick={() => setShowAccountingFavoritesEditor(false)} className="rounded-lg border bg-white px-3 py-2 text-xs font-bold text-slate-600">إلغاء</button><button type="button" onClick={() => { setAccountingToolbarFavorites(accountingFavoritesDraft); setShowAccountingFavoritesEditor(false); }} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white">حفظ</button></div></div></div>, document.body)}{accountingSheetMode === "edit" && accountingToolbarTab === "page" && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
                            <label className="flex items-center gap-2 text-[11px] font-bold">لون الصفحة <input type="color" value={accountingBgColor} onChange={(event) => {setAccountingBgColor(event.target.value); try {localStorage.setItem("accounting_sheet_bg_color",event.target.value);} catch {}}} className="h-8 w-10 cursor-pointer rounded border bg-white p-0.5"/></label>
                            <div className="flex flex-wrap gap-1.5">{[["أبيض صافي","#ffffff"],["ورقي","#faf6ef"],["عاجي","#fdfbf7"],["رمادي","#f8fafc"],["أخضر","#f2f8f2"],["أصفر","#fef9e7"],["أزرق","#f0f7ff"]].map(([label,color]) => <button key={color} type="button" title={label} aria-label={label} onClick={() => {setAccountingBgColor(color); try {localStorage.setItem("accounting_sheet_bg_color",color);} catch {}}} aria-pressed={accountingBgColor.toLowerCase() === color} className={`h-7 rounded-lg border border-black/10 ${color === "#ffffff" ? "w-auto px-3 text-[11px] font-bold text-slate-900" : "w-7"} ${accountingBgColor.toLowerCase() === color ? "ring-2 ring-blue-600 ring-offset-1" : ""}`} style={{backgroundColor:color}}>{color === "#ffffff" ? label : null}</button>)}</div>
                          </div>}
                          </div>}
                        </div>
                        {(() => {
                          const rows = accountingDraftRows;
                          const invoiceTotal = rows.reduce((sum, row) => sum + (row.isSeparator ? 0 : (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0)), 0);
                          const supplierPaidTotal = (selectedCustomer.accountingSheetPayments || []).reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0);
                          const supplierBalance = invoiceTotal - supplierPaidTotal;
                          const rowCount = rows.length;
                          const entries=rows.map((row,index)=>({row,index}));
                          const summaryEntries=entries.filter(({row})=>inSummary(row));
                          const itemEntries=entries.filter(({row})=>!inSummary(row));
                          const summaryLines=invoiceSummaryRows(paymentInvoiceTotal,paymentDiscount,paymentSummary,referenceTotal);
                          const [grandTotalLine, discountLine, netLine, paidLine, balanceLine] = summaryLines;
                          const displayedSummary = summaryEntries.length
                            ? [discountLine, netLine, grandTotalLine, paidLine, balanceLine]
                            : summaryLines;
                          const paperInput = "w-full min-w-0 bg-transparent border-0 outline-none px-0.5 py-1 text-inherit text-center focus:bg-[rgba(0,24,168,0.06)]";
                          const persistDraftRows = () => {
                            // Read the latest draft, not the render-time "rows" snapshot.
                            // A blur event can otherwise restore old rows and erase formatting just applied from the toolbar.
                            const latestRows = accountingDraftRowsRef.current;
                            const lastUsedIndex = latestRows.reduce((last, row, index) => row.sheetReference || row.isManual || row.isSeparator || row.details.trim() || row.quantity > 0 || row.unitPrice > 0 || row.unit.trim() ? index : last, -1);
                            const validRows = latestRows.slice(0, lastUsedIndex + 1);
                            persistAccountingRows(validRows.map((row) => ({ ...row, total: (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0) })));
                          };
                          const changeCell = (index: number, field: "details" | "quantity" | "unit" | "unitPrice", value: string) => {
                            setAccountingRowsDirty(true);
                            setAccountingDraftRows((previous) => {
                              const next = [...previous];
                              while (next.length <= index) next.push({ id: `asr-${selectedCustomer.id}-${next.length}`, details: "", quantity: 0, unit: "", unitPrice: 0, total: 0 });
                              const oldRow = next[index];
                              next[index] = { ...oldRow, isManual: true, [field]: field === "quantity" || field === "unitPrice" ? (value === "" ? 0 : Math.max(0, Number(value) || 0)) : value, total: (field === "quantity" ? (Number(value) || 0) : Number(oldRow.quantity) || 0) * (field === "unitPrice" ? (Number(value) || 0) : Number(oldRow.unitPrice) || 0) } as AccountingSheetRow;
                              return next;
                            });
                          };
                          const goNextCell = (event: React.KeyboardEvent<HTMLInputElement>, rowIndex: number, field: "details" | "quantity" | "unit" | "unitPrice") => {
                            if (event.key !== "Enter") return;
                            event.preventDefault();
                            const order = ["details", "quantity", "unit", "unitPrice"];
                            const fieldIndex = rows[rowIndex]?.sheetReference ? 3 : order.indexOf(field);
                            let nextRow = fieldIndex === 3 ? rowIndex + 1 : rowIndex;
                            while(rows[nextRow] && inSummary(rows[nextRow])) nextRow++;
                            const nextField = fieldIndex === 3 ? "details" : order[fieldIndex + 1];
                            if (nextRow >= rowCount) setAccountingDraftRows((previous) => [...previous, { id: `asr-${selectedCustomer.id}-${previous.length}`, details: "", quantity: 0, unit: "", unitPrice: 0, total: 0 }]);
                            window.setTimeout(() => {
                              const target = document.querySelector<HTMLInputElement>(`[data-accounting-cell="${nextRow}-${nextField}"]`);
                              target?.focus();
                            }, 0);
                          };
                          const saveCustomerField = (field: "name" | "phone" | "address", value: string) => {
                            if (updateCustomer) updateCustomer({ ...selectedCustomer, [field]: value });
                          };
                          return (
                            <>
                            <style>{`@import url('https://fonts.googleapis.com/css2?family=Almarai:wght@400;700;800&family=Cairo:wght@400;700;800;900&family=Courier+Prime:wght@700&family=Reem+Kufi:wght@400;500;600;700&display=swap'); .accounting-paper[data-accounting-font] .accounting-cell{font-size:${accountingFontSize}px !important}.accounting-paper[data-accounting-font] .iraqi-ledger-column-heading{font-family:"Cairo","Almarai",Tahoma,sans-serif;font-size:${accountingFontSize}px!important;font-weight:800;line-height:1.25;white-space:normal;overflow-wrap:anywhere}.accounting-paper[data-accounting-font] :is(.iraqi-ledger-input, .invoice-summary-label){font-family:"Almarai","Cairo",Tahoma,sans-serif!important;font-size:${accountingFontSize}px;font-weight:700;line-height:1.45}
                            .accounting-paper[data-accounting-font] .invoice-summary-label{font-weight:${accountingFontBold ? 800 : 400}}
                            .accounting-paper[data-accounting-font] .invoice-summary-label > :is(input,span){font:inherit!important}
                            .accounting-paper[data-accounting-font] .iraqi-ledger-input{font-size:${accountingFontSize}px!important;min-height:28px;padding:3px 2px}.accounting-paper[data-accounting-font] .iraqi-supplier-summary{font-family:"Almarai","Cairo",Tahoma,sans-serif!important;font-size:${accountingFontSize}px!important;line-height:1.45;font-weight:700}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-size="true"]{font-size:var(--row-font-size)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-color="true"]{color:var(--row-font-color)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-bold="true"]{font-weight:var(--row-font-weight)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-italic="true"]{font-style:var(--row-font-style)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-decoration="true"]{text-decoration:var(--row-text-decoration)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-size="true"] .iraqi-ledger-input{font-size:var(--row-font-size)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-color="true"] .iraqi-ledger-input{color:var(--row-font-color)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-bold="true"] .iraqi-ledger-input{font-weight:var(--row-font-weight)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-italic="true"] .iraqi-ledger-input{font-style:var(--row-font-style)!important}.accounting-paper[data-accounting-font] .accounting-cell[data-row-font-decoration="true"] .iraqi-ledger-input{text-decoration:var(--row-text-decoration)!important}.accounting-paper[data-accounting-font] .iraqi-ledger-footer{font-family:"Almarai","Cairo",Tahoma,sans-serif;font-size:${accountingFontSize}px!important;line-height:1.6}.accounting-paper[data-accounting-font] .iraqi-invoice-subheader{font-size:${accountingFontSize}px!important}.accounting-paper[data-accounting-font] .iraqi-invoice-field{font-size:${accountingFontSize}px!important}.accounting-paper[data-accounting-font] .iraqi-ledger-legal{font-family:"Almarai","Cairo",Tahoma,sans-serif;font-weight:800}.accounting-paper[data-accounting-font] .iraqi-ledger-signature{font-family:"Cairo","Almarai",Tahoma,sans-serif;font-weight:700;letter-spacing:.1px}.iraqi-invoice-header{display:grid;grid-template-columns:minmax(76px,18%) minmax(0,1fr) minmax(76px,19%);min-height:150px;border:1.5px solid #C84B31;border-radius:10px;overflow:hidden;background:linear-gradient(105deg,#fff 0%,#EBF4FA 78%);direction:rtl}.iraqi-invoice-company{font-family:'Cairo','Almarai',Tahoma,sans-serif}.iraqi-invoice-name{font-family:'Reem Kufi','Cairo',Tahoma,sans-serif;text-shadow:-1px -1px 0 #fff,1px 1px 1px rgba(255,255,255,.9),0 2px 2px rgba(10,54,126,.12)}.iraqi-invoice-info{font-family:'Cairo','Almarai',Tahoma,sans-serif}.iraqi-invoice-art{position:relative;overflow:hidden;background:linear-gradient(135deg,#0A367E,#1C65A5);clip-path:ellipse(105% 95% at 0% 50%);border-right:5px solid #5BA6D8}.iraqi-invoice-art:before{content:'';position:absolute;inset:-15% -15% 0 15%;background:linear-gradient(135deg,#F9A826 0 23%,transparent 23% 40%,#F27438 40% 62%,transparent 62%);opacity:.95;transform:rotate(-8deg)}.iraqi-invoice-art:after{content:'';position:absolute;width:110px;height:110px;border:2px solid rgba(255,255,255,.6);border-radius:50%;left:-35px;top:22px}.iraqi-invoice-ornament{position:relative;overflow:hidden;background:linear-gradient(135deg,#F9A826,#F27438);clip-path:polygon(0 0,100% 0,100% 100%,18% 100%,0 78%)}.iraqi-invoice-ornament:before{content:'';position:absolute;inset:0;background:linear-gradient(135deg,transparent 0 24%,rgba(255,255,255,.36) 24% 35%,transparent 35% 49%,rgba(200,75,49,.28) 49% 66%,transparent 66%);clip-path:polygon(0 0,100% 0,100% 100%,0 74%)}.iraqi-invoice-subheader{font-family:'Cairo','Almarai',Tahoma,sans-serif}.iraqi-invoice-field{min-width:0;width:100%;background:transparent;border:0;border-bottom:1px dotted #9E2A2B;border-radius:0;padding:3px 5px;color:#172033;outline:none}.iraqi-invoice-field:focus{background:rgba(235,244,250,.8);border-bottom:2px solid #0A367E}.iraqi-invoice-field:disabled{opacity:1;color:#172033;-webkit-text-fill-color:#172033}.accounting-paper[data-accounting-font] .iraqi-supplier-name{font-size:20px!important;line-height:1.2!important;font-weight:900!important}@media(min-width:640px){.accounting-paper[data-accounting-font] .iraqi-supplier-name{font-size:24px!important}}.accounting-paper[data-accounting-font] .iraqi-supplier-phone{width:16ch!important;max-width:52vw!important;flex:none!important}.iraqi-invoice-date{font-family:'Cairo','Almarai',Tahoma,sans-serif}.iraqi-invoice-number{font-family:'Courier Prime','Times New Roman',serif;letter-spacing:1px}@media(max-width:420px){.iraqi-invoice-header{grid-template-columns:58px minmax(0,1fr) 58px;min-height:116px}.iraqi-invoice-header .iraqi-invoice-name{font-size:clamp(15px,4.8vw,22px)!important}.iraqi-invoice-header .iraqi-invoice-specialty{font-size:10px!important}.iraqi-invoice-header .iraqi-invoice-contact{font-size:9px!important;gap:4px!important}.iraqi-invoice-header .iraqi-invoice-art svg{width:34px;height:34px}.iraqi-invoice-subheader{font-size:11px}.iraqi-invoice-subheader .iraqi-invoice-field{font-size:11px;padding:3px 2px}}@media print{.iraqi-invoice-header{min-height:120px;print-color-adjust:exact;-webkit-print-color-adjust:exact}.iraqi-invoice-art,.iraqi-invoice-ornament{print-color-adjust:exact;-webkit-print-color-adjust:exact}.iraqi-invoice-field{color:#111!important}}`}</style>
                            <ReferenceNotice customer={selectedCustomer} rows={rows} statements={currentVerticalStatements} target={activeAccountingSheet.id} currency={settings.currency}/>
                            {sheetPrint&&<BoundDocument draft settings={settings} snapshot={sheetPrint} doc={sheetDoc(selectedCustomer,{...activeAccountingSheet,rows:accountingDraftRows,invoiceExtras:accountingInvoiceExtrasDraft})}/>}
                            <section id="accounting-report-document" data-accounting-font className="accounting-paper relative overflow-hidden rounded-[28px] border border-[#c5d0ca] bg-white p-2.5 text-slate-900 shadow-md sm:rounded-[32px] sm:p-4">
                              {accountEntityLabel !== "المورد" && <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden="true">
                                <div className="rotate-[-24deg] text-center text-4xl sm:text-6xl font-black text-[#E91E63] opacity-[0.08]">{settings.companyName || "قائمة حسابية"}<div className="mt-2 text-2xl">{settings.logoUrl ? "✦" : "قائمة حسابية"}</div></div>
                              </div>}
                              <div className="relative z-[1]" style={{ fontFamily: "Tahoma, Arial, sans-serif", background: accountingBgColor, color: accountingFontColor, fontWeight: accountingFontBold ? 800 : 400, fontStyle: accountingFontItalic ? "italic" : "normal", textDecoration: accountingFontUnderline ? "underline" : "none", "--invoice-blue": "#0018A8", "--invoice-pink": "#E91E63", "--invoice-red": "#E60000" } as React.CSSProperties}>
                                {accountEntityLabel === "المورد" ? (
                                  <div className="iraqi-invoice-subheader mt-2 space-y-2 border-b border-[#C84B31]/60 px-2 py-2 text-xs sm:px-3 sm:py-3 sm:text-sm" dir="rtl">
                                    <div className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2">
                                      <div className="mb-1 flex flex-col items-center justify-center gap-0.5">
                                        <div className="flex items-center justify-center gap-3">
                                          <span className="h-[3px] w-10 bg-[#E91E63] sm:w-16" />
                                          <h2 className="m-0 whitespace-nowrap text-xl font-black text-[#0A367E] sm:text-2xl">كشف حساب المورد</h2>
                                          <span className="h-[3px] w-10 bg-[#E91E63] sm:w-16" />
                                        </div>
                                        <input id="accounting-customer-name" disabled={accountingSheetMode === "view"} key={selectedCustomer.id + "-accounting-name"} aria-label="اسم المورد" title="اسم المورد" defaultValue={selectedCustomer.name || ""} onBlur={(event) => saveCustomerField("name", event.target.value)} className="iraqi-invoice-field iraqi-supplier-name max-w-full text-center text-xl font-black text-[#B4232F] sm:text-2xl" style={{ borderBottom: accountingSheetMode === "view" ? "none" : undefined, color: "#B4232F", WebkitTextFillColor: "#B4232F" }} />
                                      </div>
                                      <div className="grid gap-y-0.5 leading-tight">
                                        <label className="flex min-w-0 items-center justify-start gap-x-2 whitespace-nowrap font-extrabold text-[#9E2A2B]" htmlFor="accounting-customer-phone">هاتف المورد:
                                          <input id="accounting-customer-phone" disabled={accountingSheetMode === "view"} key={selectedCustomer.id + "-accounting-phone"} aria-label="هاتف المورد" defaultValue={selectedCustomer.phone || ""} onBlur={(event) => saveCustomerField("phone", event.target.value)} className="iraqi-invoice-field iraqi-supplier-phone py-0.5 text-left" style={{ borderBottom: accountingSheetMode === "view" ? "none" : undefined }} dir="ltr" />
                                        </label>
                                        <label className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 whitespace-nowrap font-extrabold text-[#9E2A2B]" htmlFor="accounting-customer-address">عنوان المورد:
                                          <input id="accounting-customer-address" disabled={accountingSheetMode === "view"} key={selectedCustomer.id + "-accounting-address"} aria-label="عنوان المورد" defaultValue={selectedCustomer.address || ""} onBlur={(event) => saveCustomerField("address", event.target.value)} className="iraqi-invoice-field py-0.5 text-right" style={{ borderBottom: accountingSheetMode === "view" ? "none" : undefined }} />
                                        </label>
                                      </div>
                                    </div>
                                    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
                                      <div className="iraqi-invoice-number shrink-0 whitespace-nowrap text-sm font-bold text-[#171717] sm:text-base" dir="ltr">رقم الكشف: {currentInvoice?.invoiceNumber || "SUP-1"}</div>
                                      <div className="iraqi-invoice-date flex min-w-0 items-center gap-1 font-extrabold text-[#172033]">
                                        <label className="shrink-0" htmlFor="accounting-sheet-date">التاريخ:</label>
                                        <input id="accounting-sheet-date" disabled={accountingSheetMode === "view"} type="date" value={selectedCustomer.accountingSheetDate || new Date().toISOString().slice(0, 10)} onChange={(event) => updateCustomer?.({ ...selectedCustomer, accountingSheetDate: event.target.value })} className="iraqi-invoice-field max-w-[145px] text-xs sm:max-w-[175px] sm:text-sm" />
                                      </div>
                                    </div>
                                    <div className="py-1 text-center text-[11px] font-bold text-slate-500 sm:text-xs">صاحب الحساب: {settings.companyName || "المحل"}</div>
                                  </div>
                                ) : (
                                  <>
                                    <header className="iraqi-invoice-header" dir="rtl">
                                      <div className="iraqi-invoice-ornament" aria-hidden="true"><div className="absolute inset-y-0 right-0 w-[42%] bg-[#C84B31]/20" /><div className="absolute bottom-0 left-0 h-1/2 w-1/2 rotate-[-24deg] bg-[#F9A826]/70" /></div>
                                      <div className="iraqi-invoice-company flex min-w-0 flex-col items-center justify-center px-1 py-3 text-center sm:px-4">
                                        <h2 className="iraqi-invoice-name m-0 text-[clamp(17px,3.2vw,34px)] font-black leading-tight text-[#0A367E]">{settings.companyName || "اسم المحل / المكتب"}</h2>
                                        {settings.companyDescription?.trim() && <p className="iraqi-invoice-specialty mt-1 max-w-full whitespace-normal break-words text-[10px] font-extrabold leading-relaxed text-[#1A1A1A] sm:text-xs">{settings.companyDescription}</p>}
                                        <div className="iraqi-invoice-contact mt-3 flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[#C84B31]/35 pt-2 text-[10px] font-bold text-[#9E2A2B] sm:text-xs" dir="rtl">
                                          <span className="flex min-w-0 items-center gap-1"><MapPin size={13} className="shrink-0" /><span className="truncate">{settings.companyAddress || "عنوان المحل"}</span></span>
                                          <span className="flex shrink-0 items-center gap-1" dir="ltr"><Phone size={13} />{settings.companyPhone || "رقم الهاتف"}</span>
                                        </div>
                                      </div>
                                      <div className="iraqi-invoice-art flex items-center justify-center" aria-label="صورة تعبيرية لهوية المحل">
                                        {settings.logoUrl ? <img src={settings.logoUrl} alt="شعار المحل" className="relative z-[1] max-h-[78%] max-w-[78%] rounded-full border-2 border-white/80 bg-white/90 object-contain p-1 shadow-md" /> : <svg className="relative z-[1] h-12 w-12 text-white drop-shadow" viewBox="0 0 64 64" fill="none" aria-hidden="true"><path d="M9 24 32 10l23 14v28H9V24Z" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/><path d="M20 52V34h24v18M25 34v18M39 34v18M5 24h54M26 17v-7h12v7" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/><path d="M15 29h34" stroke="#F9A826" strokeWidth="4" strokeLinecap="round"/></svg>}
                                      </div>
                                    </header>
                                    <div className="iraqi-invoice-subheader mt-2 space-y-2 border-b border-[#C84B31]/60 px-2 py-2 text-xs sm:px-3 sm:py-3 sm:text-sm" dir="rtl">
                                      <div className="flex items-center justify-between gap-3">
                                        <div className="iraqi-invoice-date flex min-w-0 items-center gap-1 font-extrabold text-[#172033]">
                                          <label className="shrink-0" htmlFor="accounting-sheet-date">التاريخ :</label>
                                          <input id="accounting-sheet-date" disabled={accountingSheetMode === "view"} type="date" value={selectedCustomer.accountingSheetDate || new Date().toISOString().slice(0, 10)} onChange={(event) => updateCustomer?.({ ...selectedCustomer, accountingSheetDate: event.target.value })} className="iraqi-invoice-field max-w-[145px] text-xs sm:max-w-[175px] sm:text-sm" />
                                        </div>
                                        <div className="iraqi-invoice-number shrink-0 whitespace-nowrap text-sm font-bold text-[#171717] sm:text-base" dir="ltr">NO: {String(selectedCustomer.sequence ?? Math.max(1, customers.findIndex((customer) => customer.id === selectedCustomer.id) + 1)).padStart(6, "0")}</div>
                                      </div>
                                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-2 sm:grid-cols-[auto_minmax(70px,1fr)_auto_minmax(70px,1fr)]">
                                        <label className="shrink-0 font-extrabold text-[#9E2A2B]" htmlFor="accounting-customer-name">{accountEntityLabel === "المورد" ? "اسم المورد:" : "حضرة السيد :"}</label>
                                        <input id="accounting-customer-name" disabled={accountingSheetMode === "view"} key={selectedCustomer.id + "-accounting-name"} aria-label="اسم الزبون على القائمة الحسابية" defaultValue={selectedCustomer.name || ""} onBlur={(event) => saveCustomerField("name", event.target.value)} className="iraqi-invoice-field" />
                                        <label className="shrink-0 font-extrabold text-[#9E2A2B]" htmlFor="accounting-customer-address">المحترم / العنوان :</label>
                                        <input id="accounting-customer-address" disabled={accountingSheetMode === "view"} key={selectedCustomer.id + "-accounting-address"} aria-label="عنوان الزبون على القائمة الحسابية" defaultValue={selectedCustomer.address || ""} onBlur={(event) => saveCustomerField("address", event.target.value)} className="iraqi-invoice-field" />
                                      </div>
                                    </div>
                                  </>
                                )}
                                <div className="py-2 sm:py-3">
                                   <div className="grid gap-0" style={{ gridTemplateColumns: "5fr 46fr 17fr 14fr 18fr" }}>
                                    {[
                                      { key: "sequence", label: "ت", color: "#0018A8" },
                                      { key: "details", label: "التفاصيل", color: "#E91E63" },
                                      { key: "quantityUnit", label: "الكمية", color: "#0018A8" },
                                      { key: "unitPrice", label: "السعر", color: "#0018A8" },
                                      { key: "total", label: "المبلغ الكلي", color: "#E91E63" },
                                    ].map((column) => <div key={column.key} className="iraqi-ledger-column-heading border-l border-white/60 px-0.5 py-2 text-center text-[10px] sm:text-sm font-black text-white" style={{ backgroundColor: column.color }}>{column.label}</div>)}
                                  </div>
                                  <div className="grid gap-0" style={{ gridTemplateColumns: "5fr 46fr 17fr 14fr 18fr" }}>
                                    {itemEntries.map(({row,index}, visibleIndex) => {
                                       const cell = (field: string, content: React.ReactNode, extraClass = "") => { const borderColor = field === "sequence" || field === "quantity" || field === "quantityUnit" || field === "unitPrice" ? "#0018A8" : "#E91E63"; const isSelectedForBulk = accountingSelectionMode && accountingSelectedRowIds.includes(row.id); const selectedClass = isSelectedForBulk ? " !bg-blue-100 ring-1 ring-inset ring-blue-300" : ""; const formatted = row.rowFontSize || row.rowFontColor || row.rowFontBold !== undefined || row.rowFontItalic !== undefined || row.rowFontUnderline !== undefined || row.rowFontStrike !== undefined; return <div key={field} onClick={summarySelected && field === "total" ? () => setAccountingSelectedRow(index) : undefined} data-accounting-row-format={formatted ? "true" : undefined} data-row-font-color={row.rowFontColor ? "true" : undefined} data-row-font-size={row.rowFontSize ? "true" : undefined} data-row-font-bold={row.rowFontBold !== undefined ? "true" : undefined} data-row-font-italic={row.rowFontItalic !== undefined ? "true" : undefined} data-row-font-decoration={row.rowFontUnderline !== undefined || row.rowFontStrike !== undefined ? "true" : undefined} style={{ gridColumn: row.sheetReference && field === "details" ? "span 3" : undefined, borderRight: field === "sequence" ? `1px solid ${borderColor}` : "none", borderLeft: `1px solid ${borderColor}`, backgroundColor: isSelectedForBulk ? undefined : row.rowBackgroundColor, color: row.rowFontColor, fontSize: row.rowFontSize ? `${row.rowFontSize}px` : undefined, fontWeight: row.rowFontBold === undefined ? undefined : row.rowFontBold ? 800 : 400, fontStyle: row.rowFontItalic ? "italic" : "normal", textDecoration: [row.rowFontUnderline ? "underline" : "", row.rowFontStrike ? "line-through" : ""].filter(Boolean).join(" ") || "none", "--row-font-color": row.rowFontColor || "#111827", "--row-font-size": `${row.rowFontSize || accountingFontSize}px`, "--row-font-weight": row.rowFontBold ? 800 : 400, "--row-font-style": row.rowFontItalic ? "italic" : "normal", "--row-text-decoration": [row.rowFontUnderline ? "underline" : "", row.rowFontStrike ? "line-through" : ""].filter(Boolean).join(" ") || "none" } as React.CSSProperties} className={`accounting-cell flex min-h-[28px] min-w-0 items-center justify-center border-b border-[#F8BBD0] px-0 text-[10px] sm:text-sm ${extraClass}${selectedClass}`}>{content}</div>; };
                                      const detailInput = <input disabled={!row.sheetReference && accountingSheetMode === "view"} readOnly={accountingSheetMode === "view"} tabIndex={accountingSheetMode === "view" ? -1 : undefined} onFocus={() => { if (accountingSheetMode === "view") return; setAccountingSelectedRow(index); setAccountingCursorSelected(true); }} data-accounting-cell={`${index}-details`} aria-label={`تفاصيل السطر ${visibleIndex + 1}`} value={row.details || ""} onChange={(event) => changeCell(index, "details", event.target.value)} onBlur={accountingSheetMode === "edit" ? persistDraftRows : undefined} onKeyDown={(event) => accountingSheetMode === "edit" && goNextCell(event, index, "details")} className={paperInput + " iraqi-ledger-input text-right read-only:cursor-pointer"} style={{ color: "inherit", fontSize: "inherit", fontWeight: "inherit", fontStyle: "inherit", textDecoration: "inherit" }} />;
                                      return <React.Fragment key={row.id}>
                                         {cell("sequence", <>{accountingSelectionMode ? (
                                            <button type="button" onClick={() => { if (accountingLongPressTriggered.current) { accountingLongPressTriggered.current = false; return; } toggleAccountingSelectedRow(row.id); }} aria-label={accountingSelectedRowIds.includes(row.id) ? `إلغاء تحديد السطر ${visibleIndex + 1}` : `تحديد السطر ${visibleIndex + 1}`} className={`flex items-center justify-center rounded-none border-2 ${accountingSelectedRowIds.includes(row.id) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-400 bg-white text-transparent"}`} style={{ width: 24, height: 24, minWidth: 24, minHeight: 24, maxWidth: 24, maxHeight: 24, flex: "0 0 24px", aspectRatio: "1 / 1", boxSizing: "border-box" }}>{accountingSelectedRowIds.includes(row.id) ? <Check className="h-4 w-4" /> : <span className="text-transparent">✓</span>}</button>
                                          ) : (
                                            <button type="button" disabled={accountingSheetMode !== "edit"} onPointerDown={(event) => { if (event.button === 0) startAccountingRowLongPress(row.id); }} onPointerUp={clearAccountingRowLongPress} onPointerCancel={clearAccountingRowLongPress} onPointerLeave={clearAccountingRowLongPress} onContextMenu={(event) => event.preventDefault()} onClick={() => { clearAccountingRowLongPress(); if (accountingLongPressTriggered.current) { accountingLongPressTriggered.current = false; return; } setAccountingSelectedRow(index); }} className="h-full w-full font-bold text-[#0018A8] disabled:cursor-default" style={{ touchAction: "none", WebkitTouchCallout: "none", userSelect: "none", WebkitUserSelect: "none" }} aria-label={`التسلسل ${visibleIndex + 1}، اضغط مطولاً للتحديد`}>{visibleIndex + 1}</button>
                                          )}</>, "font-bold text-[#0018A8]")}
                                        {cell("details", row.isSeparator ? <span className="font-black text-[#0018A8]">— فاصلة حسابية —</span> :
                                          row.sheetReference && accountingSheetMode === "view" ?
                                            <SheetName statements={currentVerticalStatements} customer={selectedCustomer} row={row} currency={settings.currency}>{detailInput}</SheetName>
                                          : detailInput, row.isSeparator ? "bg-blue-50" : "")}
                                        {row.sheetReference ? cell("total", formatThousands(row.sheetReference.amount), "font-bold text-[#0018A8]") : <>
                                         {cell("quantityUnit", <div className="flex w-full min-w-0 items-center gap-0" dir="rtl">
                                           <FormattedNumberInput disabled={accountingSheetMode === "view" || row.isSeparator} onFocus={() => { setAccountingSelectedRow(index); setAccountingCursorSelected(true); }} data-accounting-cell={`${index}-quantity`} aria-label={`كمية السطر ${index + 1}`} type="number" min="0" step="any" inputMode="numeric" value={row.quantity || ""} onChange={(event) => changeCell(index, "quantity", event.target.value)} onBlur={persistDraftRows} onKeyDown={(event) => goNextCell(event, index, "quantity")} className={paperInput + " iraqi-ledger-input disabled:cursor-default border-0 bg-transparent shadow-none rounded-none px-0"} style={{ color: "inherit", fontSize: "inherit", fontWeight: "inherit", fontStyle: "inherit", textDecoration: "inherit", border: "none", boxShadow: "none", textAlign: "left", width: "30%", flex: "0 0 30%" }} />
                                           <input disabled={accountingSheetMode === "view" || row.isSeparator} onFocus={() => { setAccountingSelectedRow(index); setAccountingCursorSelected(true); }} data-accounting-cell={`${index}-unit`} aria-label={`وحدة السطر ${index + 1}`} list="accounting-unit-options" value={row.unit || ""} onChange={(event) => changeCell(index, "unit", event.target.value)} onBlur={persistDraftRows} onKeyDown={(event) => goNextCell(event, index, "unit")} className={paperInput + " iraqi-ledger-input disabled:cursor-default border-0 bg-transparent shadow-none rounded-none px-0"} style={{ color: "inherit", fontSize: "inherit", fontWeight: "inherit", fontStyle: "inherit", textDecoration: "inherit", border: "none", boxShadow: "none", textAlign: "right", width: "70%", flex: "0 0 70%" }} />
                                         </div>, row.isSeparator ? "bg-blue-50" : "")}
                                        {cell("unitPrice", <FormattedNumberInput disabled={accountingSheetMode === "view" || row.isSeparator} onFocus={() => { setAccountingSelectedRow(index); setAccountingCursorSelected(true); }} data-accounting-cell={`${index}-unitPrice`} aria-label={`سعر السطر ${index + 1}`} type="number" min="0" step="any" inputMode="decimal" value={row.unitPrice || ""} onChange={(event) => changeCell(index, "unitPrice", event.target.value)} onBlur={persistDraftRows} onKeyDown={(event) => goNextCell(event, index, "unitPrice")} className={paperInput + " iraqi-ledger-input disabled:cursor-default"} style={{ color: "inherit", fontSize: "inherit", fontWeight: "inherit", fontStyle: "inherit", textDecoration: "inherit" }} />, row.isSeparator ? "bg-blue-50" : "")}
                                        {cell("total", row.isSeparator ? "—" : formatThousands(((Number(row.quantity) || 0) * (Number(row.unitPrice) || 0))), "font-bold text-[#0018A8] " + (row.isSeparator ? "bg-blue-50" : ""))}
                                        </>}
                                      </React.Fragment>;
                                    })}
                                  </div>
                                  <datalist id="accounting-unit-options">{["قطعة", "روله", "باكيت", "علبة", "سيت", "كارتون"].map((unit) => <option key={unit} value={unit} />)}</datalist>
                                  {accountEntityLabel === "المورد" ? (
                                    <div className="iraqi-supplier-summary mt-2 grid grid-cols-1 gap-[3px] rounded border-2 border-[#0018A8] p-2 text-sm font-black">
                                      <div className="flex min-h-10 items-center justify-between border-b border-slate-200 px-2"><span className="text-[#C2185B]">إجمالي المشتريات</span><span className="text-[#0018A8]">{formatThousands(invoiceTotal)} {settings.currency}</span></div>
                                      <div className="flex min-h-10 items-center justify-between border-b border-slate-200 px-2"><span className="text-[#C2185B]">إجمالي المدفوعات</span><span className="text-[#0018A8]">{formatThousands(supplierPaidTotal)} {settings.currency}</span></div>
                                      <div className="flex min-h-10 items-center justify-between px-2"><span className="text-[#C2185B]">{supplierBalance >= 0 ? "الرصيد المتبقي" : "رصيد لك لدى المورد"}</span><span className="text-[#0018A8]">{formatThousands(Math.abs(supplierBalance))} {settings.currency}</span></div>
                                    </div>
                                  ) : (
                                    <dl dir="rtl" aria-label="ملخص الفاتورة"
                                      className="mt-2 break-inside-avoid rounded border-2 border-[#0018A8] text-sm font-bold">
                                      {cashSale && <div className="bg-emerald-50 px-3 py-2 text-emerald-800">البيع النقدي{cashPending && " · معاينة قبل الحفظ"}</div>}
                                      {summaryEntries.length>0 && <div className="flex items-center justify-between gap-2 border-b border-[#0018A8]/15 px-3 py-1.5">
                                        <dt className="invoice-summary-label text-[#C2185B]">المجموع</dt>
                                        <dd className="whitespace-nowrap tabular-nums text-[#0018A8]"><bdi>{formatThousands(itemTotal,{maximumFractionDigits:2})}</bdi> {settings.currency || "د.ع"}</dd>
                                      </div>}
                                      {displayedSummary.map(([label, amount]) => (
                                        <React.Fragment key={label}>
                                        {label === grandTotalLine[0] && summaryEntries.map(({row,index})=>(
                                          <ReferenceSummaryRow key={row.id} row={row} customer={selectedCustomer} statements={currentVerticalStatements} currency={settings.currency}
                                            active={summarySelected && index===accountingSelectedRow} editing={accountingSheetMode==="edit"}
                                            select={()=>selectSummaryLine(index)} rename={value=>changeCell(index,"details",value)}/>
                                        ))}
                                        <div className={"flex items-center justify-between gap-2 border-b border-[#0018A8]/15 px-3 py-1.5 last:border-b-0 "+(
                                          label === balanceLine[0] ? "border-t border-t-[#0018A8] bg-blue-50 font-black" :
                                          summaryEntries.length && label === grandTotalLine[0] ? "border-t border-t-[#0018A8]" : ""
                                        )}>
                                          <dt className="invoice-summary-label text-[#C2185B]">{label}</dt>
                                          <dd className="whitespace-nowrap tabular-nums text-[#0018A8]">
                                            <bdi>{formatThousands(amount, { maximumFractionDigits: 2 })}</bdi> {settings.currency || "د.ع"}
                                          </dd>
                                        </div>
                                        </React.Fragment>
                                      ))}
                                    </dl>
                                  )}
                                </div>
                                {accountEntityLabel === "المورد" ? (
                                  <footer className="iraqi-ledger-footer flex flex-wrap items-end justify-between gap-4 border-t border-slate-300 p-3 pt-5 sm:p-5 text-sm font-bold">
                                    <span className="iraqi-ledger-legal w-full text-right text-[#C2185B]">الخطأ والسهو مرجوع للطرفين</span>
                                    <span className="iraqi-ledger-signature text-slate-700">توقيع صاحب الحساب: ........................</span>
                                    <span className="iraqi-ledger-signature text-slate-700">توقيع المورد: ........................</span>
                                  </footer>
                                ) : (
                                  <footer className="iraqi-ledger-footer flex flex-wrap items-end justify-between gap-4 p-3 sm:p-5 text-sm font-bold">
                                    <span className="iraqi-ledger-legal text-[#C2185B]">الخطأ والسهو مرجوع للطرفين</span>
                                    <span className="iraqi-ledger-signature text-[#C2185B]">التوقيع: ........................</span>
                                  </footer>
                                )}
                              </div>
                            </section>
                            <section dir="rtl" className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                              <header className="border-b border-slate-100 px-4 py-4 sm:px-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div><h3 className="text-lg font-bold text-slate-900">تفاصيل الفاتورة</h3><p className="mt-1 text-xs text-slate-500">خيارات الفاتورة محفوظة مع هذه القائمة الحسابية.</p></div>
                                  <span className="rounded-full bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-500">{accountingInvoiceExtrasDraft.status === "draft" ? "مسودة" : "تفاصيل الفاتورة"}</span>
                                </div>
                                <nav className="mt-4 flex gap-2 overflow-x-auto pb-1"><button type="button" onClick={() => setAccountingInvoiceExtraTab("payment")} className={accountingInvoiceExtraTab === "payment" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>الدفع</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("return")} className={accountingInvoiceExtraTab === "return" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>الترجيع</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("delivery")} className={accountingInvoiceExtraTab === "delivery" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>التوصيل والتسليم</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("representative")} className={accountingInvoiceExtraTab === "representative" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>المندوب</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("installments")} className={accountingInvoiceExtraTab === "installments" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>التسديدات</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("reminder")} className={accountingInvoiceExtraTab === "reminder" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>تذكير</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("discount")} className={accountingInvoiceExtraTab === "discount" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>الخصم</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("notes")} className={accountingInvoiceExtraTab === "notes" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>الملاحظات والشروط</button>
<button type="button" onClick={() => setAccountingInvoiceExtraTab("attachments")} className={accountingInvoiceExtraTab === "attachments" ? "shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white shadow" : "shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600"}>المرفقات</button></nav>
                              </header>
                              <div className="space-y-4 p-4 sm:p-5">
                                {accountingInvoiceExtraTab === "payment" && <div className="grid gap-3 sm:grid-cols-3">
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">طريقة الدفع<select disabled={cashSale} value={cashSale ? "نقداً" : accountingInvoiceExtrasDraft.paymentMethod || ""} onChange={e => updateAccountingInvoiceExtrasDraft("paymentMethod", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal"><option value="">اختر طريقة الدفع</option><option>نقداً</option><option>تحويل</option><option>بطاقة</option><option>آجل</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">حالة الدفع<select disabled={cashSale} value={cashSale ? (cashWarning ? "غير مدفوعة" : "مدفوعة") : accountingInvoiceExtrasDraft.paymentStatus || ""} onChange={e => updateAccountingInvoiceExtrasDraft("paymentStatus", e.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal"><option value="">اختر الحالة</option><option>مدفوعة</option><option>مدفوعة جزئياً</option><option>غير مدفوعة</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">تاريخ الاستحقاق<input type="date" disabled={cashSale} value={cashSale ? "" : accountingInvoiceExtrasDraft.dueDate || ""} onChange={e => updateAccountingInvoiceExtrasDraft("dueDate", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "return" && <div className="grid gap-3 sm:grid-cols-3">
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">حالة الترجيع<select value={accountingInvoiceExtrasDraft.returnStatus || ""} onChange={e => updateAccountingInvoiceExtrasDraft("returnStatus", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"><option value="">لا يوجد ترجيع</option><option>طلب ترجيع</option><option>تم الترجيع</option><option>ترجيع جزئي</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">طريقة إعادة المبلغ<select value={accountingInvoiceExtrasDraft.refundMethod || ""} onChange={e => updateAccountingInvoiceExtrasDraft("refundMethod", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"><option value="">اختر الطريقة</option><option>رصيد للعميل</option><option>استرداد نقدي</option><option>عكس على الحساب</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700 sm:col-span-3">سبب الترجيع<textarea rows={2} value={accountingInvoiceExtrasDraft.returnReason || ""} onChange={e => updateAccountingInvoiceExtrasDraft("returnReason", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="اكتب سبب الترجيع أو تفاصيله" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "delivery" && <div className="grid gap-3 sm:grid-cols-2">
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">طريقة التوصيل<input value={accountingInvoiceExtrasDraft.deliveryMethod || ""} onChange={e => updateAccountingInvoiceExtrasDraft("deliveryMethod", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="استلام من المحل / توصيل" /></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">حالة التسليم<select value={accountingInvoiceExtrasDraft.deliveryStatus || ""} onChange={e => updateAccountingInvoiceExtrasDraft("deliveryStatus", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"><option value="">غير محدد</option><option>بانتظار التسليم</option><option>تم التسليم</option><option>تعذر التسليم</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">موعد التسليم<input type="date" value={accountingInvoiceExtrasDraft.deliveryDate || ""} onChange={e => updateAccountingInvoiceExtrasDraft("deliveryDate", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" /></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">عنوان التسليم<input value={accountingInvoiceExtrasDraft.deliveryAddress || ""} onChange={e => updateAccountingInvoiceExtrasDraft("deliveryAddress", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="عنوان العميل" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "representative" && <div className="grid gap-3 sm:grid-cols-2">
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">اسم المندوب<input value={accountingInvoiceExtrasDraft.representativeName || ""} onChange={e => updateAccountingInvoiceExtrasDraft("representativeName", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="اسم مندوب التوصيل أو البيع" /></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">عمولة المندوب<input type="number" min="0" value={accountingInvoiceExtrasDraft.representativeCommission ?? ""} onChange={e => updateAccountingInvoiceExtrasDraft("representativeCommission", e.target.value === "" ? undefined : Number(e.target.value))} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="0" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "installments" && <div key={activeAccountingSheet?.id} className="space-y-3">
                                  {accountEntityLabel !== "المورد" && <InvoiceSettlements
                                    title={[settings.companyName,selectedCustomer.name,activeAccountingSheet?.name].filter(Boolean).join(" · ")}
                                    cash={cashSale} cashWarning={cashWarning}
                                    saving={isSavingAccountingInvoiceExtras || isUploadingAccountingInvoiceAttachment}
                                    saveCash={() => { void saveAccountingInvoiceExtras(); }}
                                    freeMode={accountingInvoiceExtrasDraft.settlementMode === "free"}
                                    cancelled={accountingInvoiceExtrasDraft.cancelledPayments || []}
                                    onMode={mode => {
                                      const now = new Date().toISOString();
                                      setAccountingInvoiceExtrasDraft(current => {
                                        if (current.settlementMode === "cash" && mode !== "cash") {
                                          if (!current.installmentPayments?.some(p => p.directCash)) {
                                            return { ...current, settlementMode: mode };
                                          }
                                          return leaveCash(current, now);
                                        }
                                        return { ...current, settlementMode: mode };
                                      });
                                    }}
                                    agreement={displayedInstallmentAgreement}
                                    payments={accountingInvoiceExtrasDraft.installmentPayments || []}
                                    total={paymentInvoiceTotal} discount={paymentDiscount} referenceTotal={referenceTotal}
                                    editing={isInstallmentAgreementFormOpen} disabled={!adjustmentAvailable}
                                    onEdit={setIsInstallmentAgreementFormOpen} onPay={() => openPaymentForm()}
                                    onUpdate={changeReceipts}>
                                    {showHistory => <>
                                    {displayedInstallmentAgreement && !isInstallmentAgreementFormOpen && (
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h4 className="font-extrabold text-indigo-950">اتفاقية التقسيط</h4>
                                        <button type="button" onClick={() => setIsInstallmentAgreementFormOpen(true)}
                                          className="rounded-xl bg-indigo-700 px-4 py-2.5 text-sm font-extrabold text-white">
                                          تعديل اتفاقية التقسيط
                                        </button>
                                      </div>
                                    )}
                                    {isInstallmentAgreementFormOpen && renderInstallmentEditor()}
                                    {installmentPreview.blocked && <p role="status" className="text-sm text-amber-800">تعذّر توزيع الزيادة على الجدول الحالي.</p>}
                                    {!installmentPreview.blocked && displayedInstallmentAgreement !== accountingInvoiceExtrasDraft.installmentAgreement && (
                                      <p role="status" className="text-sm font-bold text-indigo-800">معاينة مؤقتة للأقساط بعد تعديل المجموع. احفظ التغييرات لتثبيت الجدول وتفعيل التسديد.</p>
                                    )}
                                    {displayedInstallmentAgreement && (
                                      <AccountingInstallmentSchedule onHistory={showHistory}
                                        agreement={displayedInstallmentAgreement}
                                        payments={accountingInvoiceExtrasDraft.installmentPayments || []}
                                        paymentDisabled={!adjustmentAvailable}
                                        customerName={selectedCustomer.name}
                                        onPaymentChange={(updated, action) => {
                                          changeReceipts(updated);
                                          setAccountingInvoicePaymentDraft(current => ({ ...current, amount: "", installmentId: "", notes: "" }));
                                          showToast(action === "cancel" ? "اضغط حفظ التغييرات لتثبيت إلغاء التسديد." : "تم تصحيح الدفعة مؤقتاً. اضغط حفظ التغييرات للتثبيت.");
                                        }}
                                        onDateChange={(id, dueDate) => {
                                          const updated = changeInstallmentBalance(displayedInstallmentAgreement,
                                            accountingInvoiceExtrasDraft.installmentPayments || [], { action: "date", installmentId: id, dueDate });
                                          if (!updated) return;
                                          setAccountingInvoiceExtrasDraft(current => ({
                                            ...current, installmentAgreement: updated.agreement, installmentPayments: updated.payments,
                                          }));
                                          showToast("تم تعديل الموعد مؤقتاً. اضغط حفظ التغييرات للتثبيت.");
                                        }}
                                        onReschedule={() => {
                                          setIsInstallmentAgreementFormOpen(true);
                                          requestAnimationFrame(() => document.getElementById("installment-plan")?.scrollIntoView({ block: "start" }));
                                        }}
                                        onPay={openPaymentForm}
                                      />
                                    )}
                                    </>}
                                  </InvoiceSettlements>}
                                  <div>
                                    {accountEntityLabel === "المورد" &&
                                    <div className="mb-3 flex items-center justify-between gap-2">
                                      <h4 className="text-sm font-extrabold text-slate-800">التسديدات المسجلة</h4>
                                      <button type="button" className="rounded-xl border border-blue-200 px-3 py-2 font-bold text-blue-700" onClick={() => openPaymentForm()}>إضافة تسديد عام</button>
                                    </div>}
                                    <dialog ref={paymentDialog} dir="rtl" aria-labelledby="invoice-payment-title" onClose={resetPaymentForm}
                                      className="m-auto max-h-[85dvh] w-[94vw] max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
                                      <h3 id="invoice-payment-title" className="mb-3 text-lg font-extrabold">
                                        {selectedInstallment ? (selectedInstallment.allocated > 0 ? "إكمال تسديد القسط" : "تسديد القسط") + " " + (selectedInstallmentIndex + 1) : "تسديد عام للفاتورة"}
                                      </h3>
                                      {!selectedInstallment && displayedInstallmentAgreement &&
                                      <p className="mb-3 rounded-xl bg-indigo-50 p-3">تُحتسب هذه الدفعة على الأقساط غير المكتملة، بدءاً بأقدم موعد استحقاق.</p>}
                                    {selectedInstallment && <p className="mb-3 rounded-xl bg-indigo-50 p-3 font-bold text-indigo-900">المتبقي على القسط {selectedInstallment.remaining.toLocaleString("en-US")} د.ع</p>}
                                    <div className="grid grid-cols-2 gap-3">
                                      <label className="grid min-w-0 gap-1 text-sm col-span-2">مبلغ التسديد<input id="accounting-invoice-payment-amount" aria-label="مبلغ التسديد" type="number" min="0" step="0.01" value={accountingInvoicePaymentDraft.amount} onChange={e => setAccountingInvoicePaymentDraft(current => ({ ...current, amount: e.target.value }))} className="min-w-0 rounded-xl border border-slate-200 px-2 py-2.5 text-base" placeholder="مبلغ التسديد" /></label>
                                      <label className="grid min-w-0 gap-1 text-sm ">تاريخ التسديد<input aria-label="تاريخ التسديد" type="date" value={accountingInvoicePaymentDraft.date} onChange={e => setAccountingInvoicePaymentDraft(current => ({ ...current, date: e.target.value }))} className="min-w-0 rounded-xl border border-slate-200 px-2 py-2.5 text-base" /></label>
                                      <label className="grid min-w-0 gap-1 text-sm ">طريقة التسديد<input value={accountingInvoicePaymentDraft.method} onChange={e => setAccountingInvoicePaymentDraft(current => ({ ...current, method: e.target.value }))} className="min-w-0 rounded-xl border border-slate-200 px-2 py-2.5 text-base" placeholder="طريقة التسديد" /></label>
                                      {accountEntityLabel !== "المورد" && <>
                                        <label className="grid min-w-0 gap-1 text-sm">وقت التسديد<input className="min-w-0 rounded-xl border p-2" type="time" value={accountingInvoicePaymentDraft.time} onChange={e => setAccountingInvoicePaymentDraft(current => ({...current,time:e.target.value}))}/></label>
                                        <label className="grid min-w-0 gap-1 text-sm">مستلم المبلغ<input className="min-w-0 rounded-xl border p-2" value={accountingInvoicePaymentDraft.receivedBy} onChange={e => setAccountingInvoicePaymentDraft(current => ({...current,receivedBy:e.target.value}))}/></label>
                                      </>}
                                    </div>
                                    <label className="grid min-w-0 gap-1 text-sm mt-3">ملاحظة (اختياري)<input value={accountingInvoicePaymentDraft.notes} onChange={e => setAccountingInvoicePaymentDraft(current => ({ ...current, notes: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-2 py-2.5 text-base" placeholder="ملاحظة (اختياري)" /></label>
                                    {selectedInstallment && enteredInstallmentAmount > 0 && remainingOnSelected > 0 && (
                                      <p className="mt-3 text-sm font-bold text-indigo-900" role="status">المتبقي على نفس القسط بعد التسديد {remainingOnSelected.toLocaleString("en-US")} د.ع</p>
                                    )}
                                  {paymentError && <p role="alert" className="mt-2 text-sm text-rose-700">{paymentError}</p>}
                                  <div className="mt-4 flex flex-wrap gap-2">
                                    <button type="button" onClick={addAccountingInvoiceInstallment} className="rounded-xl bg-blue-600 px-4 py-2.5 font-bold text-white">
                                        إضافة تسديد
                                    </button>
                                    <button type="button" className="rounded-xl border px-4 py-2" onClick={() => paymentDialog.current?.close()}>إلغاء</button>
                                    </div>
                                    </dialog>




                                  {accountEntityLabel === "المورد" && ((accountingInvoiceExtrasDraft.installmentPayments || []).length === 0 ? <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">لا توجد تسديدات مضافة لهذه الفاتورة.</p> : <div className="divide-y rounded-xl border border-slate-200">{(accountingInvoiceExtrasDraft.installmentPayments || []).map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span>{item.date} · {item.method || "بدون تحديد"}</span><strong>{item.amount.toLocaleString("en-US")} د.ع</strong><button type="button" onClick={() => updateAccountingInvoiceExtrasDraft("installmentPayments", (accountingInvoiceExtrasDraft.installmentPayments || []).filter(row => row.id !== item.id))} className="text-rose-600">حذف</button>{item.notes && <span className="w-full text-slate-500">{item.notes}</span>}</div>)}</div>)}
                                  </div>
                                </div>}
                                {accountingInvoiceExtraTab === "reminder" && <div className="grid gap-3 sm:grid-cols-2">
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">موعد التذكير<input type="datetime-local" value={accountingInvoiceExtrasDraft.reminderDate || ""} onChange={e => updateAccountingInvoiceExtrasDraft("reminderDate", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" /></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">ملاحظة التذكير<input value={accountingInvoiceExtrasDraft.reminderNote || ""} onChange={e => updateAccountingInvoiceExtrasDraft("reminderNote", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="سبب أو نص التذكير" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "discount" && <div className="grid gap-3 sm:grid-cols-3">
                                  <div className="rounded-xl bg-slate-50 p-3"><span className="text-xs text-slate-500">مجموع الفاتورة قبل الخصم</span><strong className="mt-1 block text-lg text-slate-900">{itemTotal.toLocaleString("en-US")} د.ع</strong></div>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">نوع الخصم<select value={accountingInvoiceExtrasDraft.discountMode || "amount"} onChange={e => updateAccountingInvoiceExtrasDraft("discountMode", e.target.value as "amount" | "percentage")} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal"><option value="amount">مبلغ ثابت</option><option value="percentage">نسبة مئوية</option></select></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">قيمة الخصم<input type="number" min="0" value={accountingInvoiceExtrasDraft.discountValue ?? 0} onChange={e => updateAccountingInvoiceExtrasDraft("discountValue", Number(e.target.value) || 0)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "notes" && <div className="grid gap-3 sm:grid-cols-2">
                                  {!!settings.documentTemplates?.terms?.length && <label className="text-sm font-bold sm:col-span-2">إدراج شروط محفوظة<select className="mr-2 rounded-lg border p-2" value="" onChange={e=>{
                                    const t=settings.documentTemplates?.terms?.find(t=>t.id===e.target.value);
                                    if(t && (!accountingInvoiceExtrasDraft.terms || window.confirm("استبدال نص الشروط الحالي؟")))updateAccountingInvoiceExtrasDraft("terms",t.body);
                                  }}><option value="">اختر قالب الشروط</option>{settings.documentTemplates.terms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">الملاحظات<textarea rows={4} value={accountingInvoiceExtrasDraft.notes || ""} onChange={e => updateAccountingInvoiceExtrasDraft("notes", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="ملاحظات تظهر ضمن تفاصيل الفاتورة" /></label>
                                  <label className="space-y-1 text-sm font-semibold text-slate-700">الشروط والأحكام<textarea rows={4} value={accountingInvoiceExtrasDraft.terms || ""} onChange={e => updateAccountingInvoiceExtrasDraft("terms", e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2.5 font-normal" placeholder="شروط البيع أو الضمان" /></label>
                                </div>}
                                {accountingInvoiceExtraTab === "attachments" && <div className="space-y-3">
                                  {!!settings.documentTemplates?.files?.length && <label className="block text-sm font-bold">من مكتبة المستندات<select className="mr-2 rounded-lg border p-2" value="" onChange={e=>{
                                    const f=settings.documentTemplates?.files?.find(f=>f.id===e.target.value && safeDocumentUrl(f.url));
                                    const attached=accountingInvoiceExtrasDraft.attachments||[];
                                    if(f&&!attached.some(a=>a.id===f.id))updateAccountingInvoiceExtrasDraft("attachments",[...attached,f]);
                                  }}><option value="">اختر مستنداً</option>{settings.documentTemplates.files.filter(f=>safeDocumentUrl(f.url)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
                                  <label className="inline-flex cursor-pointer items-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-700">{isUploadingAccountingInvoiceAttachment ? "جارٍ رفع المرفق..." : "اختيار مرفقات"}<input type="file" multiple onChange={uploadAccountingInvoiceAttachments} className="hidden" /></label><span className="mr-2 text-xs text-slate-500">حد الملف الواحد 10 MB</span>
                                  {(accountingInvoiceExtrasDraft.attachments || []).map(file => <div key={file.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm"><a href={file.url} target="_blank" rel="noreferrer" className="min-w-0 truncate font-semibold text-blue-700 underline">{file.name}</a><button type="button" onClick={() => updateAccountingInvoiceExtrasDraft("attachments", (accountingInvoiceExtrasDraft.attachments || []).filter(item => item.id !== file.id))} className="shrink-0 text-rose-600">إزالة</button></div>)}
                                  {(accountingInvoiceExtrasDraft.attachments || []).length === 0 && <p className="text-sm text-slate-500">لا توجد مرفقات لهذه الفاتورة.</p>}
                                </div>}
                              </div>
                            </section>
                            </>
                          );
                        })()}
                      </div>
                    ) : (
                      <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center" dir="rtl">
                        <ClipboardList className="h-9 w-9 text-blue-500"/>
                        <p className="text-sm font-bold text-slate-700">ماكو قوائم حسابية بهذا التصنيف.</p>
                        <button type="button" onClick={() => void createAccountingSheet()} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"><Plus className="h-4 w-4"/> إنشاء قائمة حسابية</button>
                      </div>
                    )) : ledgerDisplayMode === "vertical" ? currentInvoice ? (
                      <VerticalLedgerSheet
                        statements={currentVerticalStatements}
                        isSupplierLedger={accountEntityLabel === "المورد"}
                        productUnits={products.filter(product => !product.isDeleted).map(product => product.unitName || "قطعة")}
                        key={currentInvoice.id}
                        invoice={currentInvoice}
                        customer={selectedCustomer}
                        settings={settings}
                        onUpdateInvoice={updateInvoice}
                        onOpenProductCart={(rowId, insertItems) => handleOpenProductCart({ mode: "vertical", rowId, invoiceId: currentInvoice.id, insertItems })}
                        changeLogs={changeLogs}
                        isCloudSyncing={isCloudSyncing}
                        onAddChangeLog={addChangeLog}
                        onDeleteChangeLog={deleteChangeLog}
                        onClearCustomerChangeLogs={clearCustomerChangeLogs}
                        onRevertChangeLog={revertChangeLogAction}
                      />
                    ) : (
                      <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm" dir="rtl">
                        <BookOpen className="h-9 w-9 text-blue-500"/>
                        <p className="text-sm font-bold text-slate-700">ماكو كشف حساب بهذا التصنيف.</p>
                        <p className="text-xs text-slate-400">اختَر تصنيفاً آخر أو أنشئ كشفاً داخل التصنيف الحالي.</p>
                        <button type="button" onClick={() => createVerticalStatement(activeVerticalCategoryId)} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-700"><Plus className="h-4 w-4"/>إنشاء كشف حساب</button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Action buttons above the ledger */}
                        <div className="flex flex-wrap items-center justify-between gap-2 no-print bg-white p-3 rounded-xl border border-slate-100 shadow-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={handlePrint}
                          disabled={isPrinting}
                          className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                          title="طباعة وصل الدين كاملاً بحجم A4 بدون أي نقص أو صفحات بيضاء"
                        >
                          {isPrinting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                          <span>{isPrinting ? "جاري تجهيز الوصل..." : "طباعة وصل الدين (A4)"}</span>
                        </button>

                        <button
                          disabled={isExportingPDF}
                          onClick={handleExportPDF}
                          className="px-4 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Download className={`w-4 h-4 ${isExportingPDF ? "animate-pulse" : ""}`} />
                          {isExportingPDF ? "جاري التصدير..." : "تصدير كـ PDF 📄"}
                        </button>

                        <button
                          onClick={() => {
                            handleStartEditInvoice(currentInvoice);
                          }}
                          className="px-4 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Pencil className="w-4 h-4" /> تعديل القائمة (أخذ شيء إضافي)
                        </button>

                        <button
                          onClick={() => {
                            const txt = formatInvoiceAccountingText(currentInvoice, {
                              includeHeader: true,
                              currency: settings.currency,
                            });
                            if (navigator.clipboard && navigator.clipboard.writeText) {
                              navigator.clipboard.writeText(txt);
                              showToast("تم نسخ نص قائمة الحساب مع فواصل الحساب بنجاح! 📋");
                            }
                          }}
                          className="px-4 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                          title="نسخ نص القائمة مع فواصل الحساب (المجموع، الواصل، المتبقي)"
                        >
                          <Copy className="w-4 h-4" /> نسخ نص القائمة 📋
                        </button>

                        {/* Quick button to test auto-extending to page 2 */}
                        <button
                          onClick={() => {
                            const demoItems = [
                              { id: `demo-${Date.now()}-1`, details: "سلك نحاس مبروم 2.5 ملم أصلي (لفة)", quantity: 2, unitPrice: 45000, total: 90000 },
                              { id: `demo-${Date.now()}-2`, details: "قاطع دورة شنايدر 32 أمبير", quantity: 4, unitPrice: 8500, total: 34000 },
                              { id: `demo-${Date.now()}-3`, details: "سبوت لايت ليد 12 واط دافئ", quantity: 10, unitPrice: 3500, total: 35000 },
                              { id: `demo-${Date.now()}-4`, details: "شريط لاصق عازل 3M أصلي", quantity: 6, unitPrice: 1500, total: 9000 },
                              { id: `demo-${Date.now()}-5`, details: "مفتاح مجوز إنجليزي مع إطار", quantity: 8, unitPrice: 6000, total: 48000 },
                              { id: `demo-${Date.now()}-6`, details: "أنبوب كهرباء بلاستيك 20 ملم", quantity: 15, unitPrice: 2000, total: 30000 },
                            ];
                            const currentList = currentInvoice.items || [];
                            const updated = [...currentList, ...demoItems];
                            const newGrandTotal = updated.reduce((sum, it) => sum + (Number(it.total) || 0), 0);
                            const newRemaining = Math.max(0, newGrandTotal - currentInvoice.paidAmount);
                            updateInvoice({
                              ...currentInvoice,
                              items: updated,
                              grandTotal: newGrandTotal,
                              remainingAmount: newRemaining,
                            });
                          }}
                          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                          title="إضافة مواد لتجاوز سعة الورقة الأولى (14 مادة) وتمديد السجل تلقائياً إلى صفحة A4 ثانية"
                        >
                          <Layers className="w-4 h-4" />
                          <span>تجربة تمديد لصفحة 2 تلقائياً 📄</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {(() => {
                          const items = getDisplayedItems(currentInvoice);
                          const pages = paginateLedgerItems(items);
                          if (pages.length > 1) {
                            return (
                              <span className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg">
                                📄 السجل ممتد تلقائياً: {pages.length} صفحات A4 (الصفحة 2 تبدأ مباشرة بالجدول)
                              </span>
                            );
                          }
                          return (
                            <span className="text-[11px] text-slate-500 font-medium">
                              صفحة A4 واحدة ({items.length} مادة)
                            </span>
                          );
                        })()}

                        <button
                          onClick={() => {
                            if (confirm("هل أنت متأكد من رغبتك في حذف صفحة الحساب هذه؟ سيعاد المخزون للمستودع وسيُلغى الدين.")) {
                              deleteInvoice(currentInvoice.id);
                              setSelectedInvoiceId(null);
                            }
                          }}
                          className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" /> حذف صفحة الحساب
                        </button>
                      </div>
                    </div>

                    {/* 📄 شريط التنقل بين الصفحات (Page Navigation Bar) */}
                    {(() => {
                      const displayedItems = getDisplayedItems(currentInvoice);
                      const ledgerPages = paginateLedgerItems(displayedItems);
                      const totalLedgerPages = Math.max(1, ledgerPages.length);
                      const safePageNum = Math.min(Math.max(1, currentLedgerPage), totalLedgerPages);
                      const custInvoices = selectedCustomer ? getCustomerStats(selectedCustomer.id).custInvoices : [];
                      const currentInvoiceIndex = custInvoices.findIndex((inv) => inv.id === currentInvoice.id);

                      return (
                        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white p-3 md:p-3.5 rounded-2xl shadow-lg border border-slate-700/80 mb-3 flex flex-wrap items-center justify-between gap-3 no-print select-none">
                          {/* أزرار التنقل الرئيسية بين الصفحات */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* زر الصفحة السابقة (Previous Page) */}
                            <button
                              type="button"
                              onClick={handlePrevPage}
                              disabled={safePageNum <= 1}
                              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer select-none ${
                                safePageNum <= 1
                                  ? "bg-slate-800/80 text-slate-500 border border-slate-700/50 cursor-not-allowed opacity-50"
                                  : "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-black shadow-md hover:shadow-amber-500/20 active:scale-95"
                              }`}
                              title="الانتقال إلى الصفحة السابقة (أو سهم اليمين [→])"
                            >
                              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
                              <span>الصفحة السابقة</span>
                            </button>

                            {/* مؤشر الصفحة وأرقام الصفحات */}
                            <div className="flex items-center gap-2 bg-slate-950/70 px-3 py-1.5 rounded-xl border border-slate-700/80 font-mono">
                              <span className="text-xs font-bold text-amber-400 font-sans">
                                ورقة {safePageNum} من {totalLedgerPages}
                              </span>
                              {totalLedgerPages > 1 && (
                                <div className="flex items-center gap-1 mr-2 border-r border-slate-700/80 pr-2">
                                  {ledgerPages.map((p) => (
                                    <button
                                      key={`page-top-btn-${p.pageNum}`}
                                      type="button"
                                      onClick={() => handleGoToPage(p.pageNum)}
                                      className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center transition-all cursor-pointer ${
                                        safePageNum === p.pageNum
                                          ? "bg-amber-500 text-slate-950 font-black shadow-xs ring-2 ring-amber-300/50 scale-105"
                                          : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                                      }`}
                                      title={`الانتقال مباشرة للورقة ${p.pageNum}`}
                                    >
                                      {p.pageNum}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* زر الصفحة التالية (Next Page) */}
                            <button
                              type="button"
                              onClick={() => handleNextPage(totalLedgerPages)}
                              disabled={safePageNum >= totalLedgerPages}
                              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs transition-all cursor-pointer select-none ${
                                safePageNum >= totalLedgerPages
                                  ? "bg-slate-800/80 text-slate-500 border border-slate-700/50 cursor-not-allowed opacity-50"
                                  : "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-black shadow-md hover:shadow-amber-500/20 active:scale-95"
                              }`}
                              title="الانتقال إلى الصفحة التالية (أو سهم اليسار [←])"
                            >
                              <span>الصفحة التالية</span>
                              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>

                          {/* أدوات إضافية: تقليب الصفحة 3D، كتم الصوت، والتنقل بين قوائم الزبون */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* تبديل وضع العرض */}
                            <div className="flex items-center bg-slate-950/70 p-1 rounded-xl border border-slate-700/80 text-xs">
                              <button
                                type="button"
                                onClick={() => setPageViewMode("flip")}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  pageViewMode === "flip"
                                    ? "bg-amber-500 text-slate-950 font-black shadow-xs"
                                    : "text-slate-400 hover:text-white"
                                }`}
                                title="وضع حركة تقليب الصفحة ثلاثية الأبعاد (3D Page Flip)"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>قلب الصفحة (3D)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setPageViewMode("all")}
                                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  pageViewMode === "all"
                                    ? "bg-amber-500 text-slate-950 font-black shadow-xs"
                                    : "text-slate-400 hover:text-white"
                                }`}
                                title="عرض جميع الصفحات متتابعة رأسياً"
                              >
                                <List className="w-3.5 h-3.5" />
                                <span>عرض الكل</span>
                              </button>
                            </div>

                            {/* زر تشغيل / كتم صوت قلب الورق */}
                            <button
                              type="button"
                              onClick={() => {
                                const next = !soundEnabled;
                                setSoundEnabled(next);
                                if (next) setTimeout(playPaperFlipSound, 50);
                              }}
                              className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center gap-1 text-xs ${
                                soundEnabled
                                  ? "bg-slate-800 border-slate-700 text-amber-400 hover:bg-slate-700"
                                  : "bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-400"
                              }`}
                              title={soundEnabled ? "صوت تقليب الورق مفعل (اضغط للكتم)" : "صوت تقليب الورق مكتوم (اضغط للتفعيل)"}
                            >
                              {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                            </button>

                            {/* التنقل بين قوائم وفواتير الزبون */}
                            {custInvoices.length > 1 && (
                              <div className="flex items-center gap-1.5 bg-slate-950/70 px-2.5 py-1 rounded-xl border border-slate-700/80 text-[11px]">
                                <span className="text-slate-400">دفتر الزبون:</span>
                                <button
                                  type="button"
                                  disabled={currentInvoiceIndex <= 0}
                                  onClick={() => {
                                    if (currentInvoiceIndex > 0) {
                                      setSelectedInvoiceId(custInvoices[currentInvoiceIndex - 1].id);
                                    }
                                  }}
                                  className="p-1 text-slate-300 hover:text-amber-400 disabled:opacity-30 disabled:hover:text-slate-300 cursor-pointer"
                                  title="القائمة السابقة في دفتر الزبون"
                                >
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                                <span className="font-mono text-amber-300 font-bold">
                                  {currentInvoiceIndex + 1}/{custInvoices.length}
                                </span>
                                <button
                                  type="button"
                                  disabled={currentInvoiceIndex >= custInvoices.length - 1}
                                  onClick={() => {
                                    if (currentInvoiceIndex < custInvoices.length - 1) {
                                      setSelectedInvoiceId(custInvoices[currentInvoiceIndex + 1].id);
                                    }
                                  }}
                                  className="p-1 text-slate-300 hover:text-amber-400 disabled:opacity-30 disabled:hover:text-slate-300 cursor-pointer"
                                  title="القائمة التالية في دفتر الزبون"
                                >
                                  <ArrowLeft className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Paper Ledger Simulation Container */}
                    <div className="shadow-xl rounded-xl overflow-hidden bg-white border border-slate-200">
                      {/* Notepad Top Bound Cover */}
                      <div className="h-6 bg-[#b29774] border-b-2 border-[#8e7552] flex justify-center items-center shadow-inner relative z-10 no-print">
                        <div className="flex gap-4 justify-around w-full max-w-sm px-4">
                          <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                          <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                          <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                          <div className="w-3 h-1.5 bg-[#5c4a31]/30 rounded-full"></div>
                        </div>
                      </div>

                      {statementPrint&&<BoundDocument draft settings={settings} snapshot={statementPrint} doc={{...sale(currentInvoice,selectedCustomer,products,true),title:"كشف حساب",reference:currentInvoice.displayName||currentInvoice.invoiceNumber}}/>}
                      <div
                        id="paper-ledger"
                        className="print-container bg-[#fcfbf5] p-5 md:p-8 text-slate-800 relative space-y-10"
                        style={{
                          fontFamily: '"Cairo", "Inter", sans-serif',
                        }}
                      >
                        {(() => {
                          const displayedItems = getDisplayedItems(currentInvoice);
                          const ledgerPages = paginateLedgerItems(displayedItems);
                          const totalLedgerPages = Math.max(1, ledgerPages.length);
                          const safePageNum = Math.min(Math.max(1, currentLedgerPage), totalLedgerPages);
                          const activePage = ledgerPages[safePageNum - 1] || ledgerPages[0];

                          const renderCols = currentInvoice.columns || [
                            { id: "amount", label: "المبلغ", type: "number", width: "150px" },
                            { id: "details", label: "البيـــــــــــــــــــــــــــــــــــان (التفاصيل)", type: "text" }
                          ];

                          const renderPageSheet = (page: LedgerPageChunk) => (
                            <div
                              key={`paper-page-${page.pageNum}`}
                              id={`paper-page-${page.pageNum}`}
                              data-page-sheet="true"
                              className="paper-page-sheet relative"
                              style={{
                                pageBreakAfter: page.isLastPage ? 'auto' : 'always',
                              }}
                            >
                              {/* Visual separation banner on screen when multi-page */}
                              {!page.isFirstPage && (
                                <div className="mb-6 pt-2 pb-3 border-b-2 border-dashed border-amber-900/30 flex flex-wrap items-center justify-between gap-2 no-print">
                                  <div className="flex items-center gap-2">
                                    <span className="bg-amber-800 text-white text-xs font-black px-3 py-1 rounded shadow-xs">
                                      ورقة A4 رقم {page.pageNum} من {page.totalPages}
                                    </span>
                                    <span className="text-xs font-bold text-amber-900 bg-amber-100/90 px-3 py-1 rounded border border-amber-300">
                                      تمديد تلقائي: تبدأ مباشرة بجدول البيانات (تم استبعاد الترويسة والشعار)
                                    </span>
                                  </div>
                                  <span className="text-xs font-mono text-slate-600 font-bold">
                                    المواد {page.startIndex + 1} إلى {page.startIndex + page.items.length}
                                  </span>
                                </div>
                              )}

                              {/* The double/single solid line frame */}
                              <div
                                className="border-2 border-slate-800 p-4 md:p-6 rounded-md space-y-4 relative flex flex-col justify-between"
                                style={{
                                  minHeight: page.isFirstPage ? '842px' : '720px',
                                  backgroundColor: '#fcfbf5',
                                }}
                              >
                                {/* 1. Header Section - ONLY ON FIRST PAGE (استبعاد الترويسة من الصفحة الثانية وما بعدها) */}
                                {page.isFirstPage ? (
                                  <>
                                    {/* Store details at the very top */}
                                    <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold border-b border-dashed border-slate-300 pb-1.5">
                                      <div>{settings.companyName || "مستودع السندات والديون العامة"}</div>
                                      <div>هاتف: {settings.companyPhone || "غير مسجل"}</div>
                                    </div>

                                    {/* Traditional Heading Banner Box */}
                                    <div className="border-2 border-slate-800 bg-white p-3 rounded-lg relative overflow-hidden flex items-center justify-between shadow-sm">
                                      <div className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-slate-200 via-slate-100/30 to-transparent skew-x-12 transform origin-top-left pointer-events-none"></div>
                                      <div className="absolute right-0 top-0 bottom-0 w-24 bg-gradient-to-l from-slate-200 via-slate-100/30 to-transparent -skew-x-12 transform origin-top-right pointer-events-none"></div>

                                      {/* Left Box (Odd / مفرد) */}
                                      <div className="border border-slate-800 text-center px-2.5 py-0.5 bg-[#fafafa] min-w-[65px] z-10 shrink-0 shadow-sm">
                                        <p className="text-[10px] font-black text-slate-900 border-b border-slate-300 pb-0.5">مفرد</p>
                                        <p className="text-[9px] font-extrabold text-slate-500 font-mono mt-0.5">ODD</p>
                                      </div>

                                      {/* Centered Title */}
                                      <div className="text-center z-10 flex-1 px-2">
                                        <h1 className="text-2xl md:text-3xl font-black text-slate-950 tracking-normal select-none">قائمة حســاب</h1>
                                        <h2 className="text-sm md:text-base font-extrabold text-slate-800 font-serif tracking-widest uppercase mt-0.5">Account Bill</h2>
                                      </div>

                                      {/* Right Box (Whole / جملة) */}
                                      <div className="border border-slate-800 text-center px-2.5 py-0.5 bg-[#fafafa] min-w-[65px] z-10 shrink-0 shadow-sm">
                                        <p className="text-[10px] font-black text-slate-900 border-b border-slate-300 pb-0.5">جملة</p>
                                        <p className="text-[9px] font-extrabold text-slate-500 font-mono mt-0.5">WHOLE</p>
                                      </div>
                                    </div>

                                    {/* Metadata Lines: Serial Number, Date, Customer Name */}
                                    <div className="space-y-2.5 py-1">
                                      <div className="flex justify-between items-center text-xs md:text-sm">
                                        {/* Stamped Serial Number in red */}
                                        <div className="flex items-center gap-1">
                                          <span className="text-red-500 font-bold font-serif text-sm">№</span>
                                          <span className="text-red-600 font-extrabold font-mono text-base tracking-widest bg-red-50/50 px-1 border border-red-200 rounded">
                                            {String(currentInvoice.invoiceNumber).padStart(7, '0')}
                                          </span>
                                        </div>

                                        {/* Traditional Date line */}
                                        <div className="flex items-center gap-1 font-bold text-slate-800 font-mono">
                                          <span className="font-sans">التاريخ :</span>
                                          <span className="underline decoration-dotted decoration-slate-800 underline-offset-4 px-2">
                                            {currentInvoice.date}
                                          </span>
                                        </div>
                                      </div>

                                      {/* Customer Name Line */}
                                      <div className="flex items-center gap-2 text-xs md:text-sm text-slate-800 font-bold w-full">
                                        <span className="shrink-0">حضرة السيد :</span>
                                        <div className="flex-1 border-b border-dotted border-slate-800 pb-0.5 text-center min-h-[24px] flex items-center justify-center gap-2">
                                          <span className="px-2 text-sm md:text-base font-black text-slate-950 bg-transparent">
                                            {currentInvoice.customerName}
                                          </span>
                                          {selectedCustomer && (
                                            <span className="text-[10px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded">
                                              (تسلسل: #{getCustomerSequenceInFolder(selectedCustomer).seq})
                                            </span>
                                          )}
                                        </div>
                                        <span className="shrink-0 font-sans">المحترم</span>
                                      </div>
                                    </div>
                                  </>
                                ) : null}

                                {/* 2. The Data Table - Starts DIRECTLY on Page 2 and subsequent pages! */}
                                <div className="border-2 border-slate-800 bg-white rounded overflow-hidden">
                                  <table className="w-full text-right text-xs border-collapse">
                                    <thead>
                                      <tr className="bg-slate-100 text-slate-900 font-black border-b-2 border-slate-800 text-xs">
                                        {renderCols.map((col) => (
                                          <th
                                            key={col.id}
                                            className="py-2 px-2 border-l border-slate-800 text-center font-bold"
                                            style={{ width: col.width || 'auto' }}
                                          >
                                            {col.label}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {page.paddedItems.map((item, localIdx) => {
                                        const globalIdx = page.startIndex + localIdx;
                                        const arabicNum = toArabicDigits(globalIdx + 1);

                                        if (item) {
                                          if (item.isSeparator) {
                                            const autoDate = item.paidDate || getCurrentDateFormatted();
                                            const autoDay = item.paidDay || getArabicDayName(autoDate);
                                            const autoTime = item.paidTime || getCurrentTimeFormatted();

                                            return (
                                              <React.Fragment key={item.id || `sep-${globalIdx}`}>
                                                {/* Divider line spanning entire table width */}
                                                <tr className="bg-[#faf8f4]/90 border-t border-slate-700">
                                                  <td colSpan={renderCols.length} className="p-0 border-l border-slate-800">
                                                    <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                                  </td>
                                                </tr>

                                                {/* 1. المجموع (Subtotal) aligned with renderCols */}
                                                <tr className="bg-[#faf8f4]/90 text-slate-900 font-bold select-text">
                                                  {renderCols.map((col) => {
                                                    if (col.id === "amount") {
                                                      return (
                                                        <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-center font-mono font-bold text-slate-900 text-sm">
                                                          {formatThousands((item.subtotal || 0))} <span className="text-[11px] text-slate-600 font-sans font-normal">{settings.currency}</span>
                                                        </td>
                                                      );
                                                    }
                                                    if (col.id === "details") {
                                                      return (
                                                        <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-right font-bold text-slate-800 text-xs">
                                                          المجموع
                                                        </td>
                                                      );
                                                    }
                                                    return (
                                                      <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                                        -
                                                      </td>
                                                    );
                                                  })}
                                                </tr>

                                                {/* 2. الواصل (Paid Amount) aligned with renderCols */}
                                                <tr className="bg-[#faf8f4]/90 text-slate-900 font-bold select-text">
                                                  {renderCols.map((col) => {
                                                    if (col.id === "amount") {
                                                      return (
                                                        <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-center font-mono font-bold text-emerald-800 text-sm">
                                                          {formatThousands((Number(item.paidAmount) || 0))} <span className="text-[11px] text-emerald-700 font-sans font-normal">{settings.currency}</span>
                                                        </td>
                                                      );
                                                    }
                                                    if (col.id === "details") {
                                                      return (
                                                        <td key={col.id} className="py-1.5 px-3 border-l border-slate-800 text-right text-xs">
                                                          <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
                                                            <span className="font-bold text-slate-800 whitespace-nowrap shrink-0">
                                                              الواصل
                                                            </span>
                                                            <span className="font-medium text-slate-700 whitespace-nowrap shrink-0 text-[11px]">
                                                              ( يوم {autoDay} بتاريخ <span dir="ltr" className="font-mono">{autoDate}</span>{autoTime ? ` — الساعة ${autoTime}` : ""} )
                                                            </span>
                                                          </div>
                                                        </td>
                                                      );
                                                    }
                                                    return (
                                                      <td key={col.id} className="py-1.5 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                                        -
                                                      </td>
                                                    );
                                                  })}
                                                </tr>

                                                {/* Divider line spanning entire table width */}
                                                <tr className="bg-[#faf8f4]/90">
                                                  <td colSpan={renderCols.length} className="p-0 border-l border-slate-800">
                                                    <div className="w-full h-[1.5px] bg-slate-700/80"></div>
                                                  </td>
                                                </tr>

                                                {/* 3. المتبقي (Remaining) aligned with renderCols */}
                                                <tr className="bg-black/5 border-b border-slate-700 text-slate-950 font-black select-text">
                                                  {renderCols.map((col) => {
                                                    if (col.id === "amount") {
                                                      return (
                                                        <td key={col.id} className="py-2 px-3 border-l border-slate-800 text-center font-mono font-black text-slate-950 text-base bg-black/5">
                                                          {formatThousands((item.remainingAmount || 0))} <span className="text-[11px] text-slate-700 font-sans font-normal">{settings.currency}</span>
                                                        </td>
                                                      );
                                                    }
                                                    if (col.id === "details") {
                                                      return (
                                                        <td key={col.id} className="py-2 px-3 border-l border-slate-800 text-right text-xs font-black text-slate-950">
                                                          <div className="flex items-center gap-2">
                                                            <span>المتبقي</span>
                                                            {(item.remainingAmount || 0) === 0 ? (
                                                              <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full font-sans">
                                                                مسدد بالكامل ✓
                                                              </span>
                                                            ) : (
                                                              <span className="text-[10px] font-bold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full font-sans">
                                                                مطلوب بذمة الزبون
                                                              </span>
                                                            )}
                                                          </div>
                                                        </td>
                                                      );
                                                    }
                                                    return (
                                                      <td key={col.id} className="py-2 px-2 border-l border-slate-800 text-center text-xs text-slate-400 font-mono">
                                                        -
                                                      </td>
                                                    );
                                                  })}
                                                </tr>
                                              </React.Fragment>
                                            );
                                          }

                                          const isSpecial = item.isPaymentRow || item.isRemainingRow;
                                          return (
                                            <tr
                                              key={item.id || `item-${globalIdx}`}
                                              className={`hover:bg-[#fcfbf4] border-b border-dashed border-slate-300 h-9 text-slate-900 font-bold ${item.isPaymentRow ? "bg-emerald-50/50 text-emerald-900 font-extrabold" : item.isRemainingRow ? "bg-rose-50/50 text-rose-900 font-extrabold" : ""}`}
                                            >
                                              {renderCols.map((col) => {
                                                if (col.id === "num") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-1.5 border-l border-slate-800 text-center text-[11px] text-slate-500 font-sans">
                                                      {arabicNum}
                                                    </td>
                                                  );
                                                }
                                                if (col.id === "amount") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-3 border-l border-slate-800 text-center font-mono font-black text-slate-900 bg-slate-50/20">
                                                      {formatThousands(item.total)}
                                                    </td>
                                                  );
                                                }
                                                if (col.id === "details") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-3 border-l border-slate-800 text-right text-xs text-slate-900 font-sans">
                                                      {item.details}
                                                    </td>
                                                  );
                                                }
                                                if (col.id === "quantity") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-2 border-l border-slate-800 text-center text-xs text-slate-900 font-mono">
                                                      {isSpecial ? "-" : item.quantity}
                                                    </td>
                                                  );
                                                }
                                                if (col.id === "unitPrice") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-3 border-l border-slate-800 text-center text-xs text-slate-800 font-mono">
                                                      {isSpecial ? "-" : formatThousands(item.unitPrice)}
                                                    </td>
                                                  );
                                                }
                                                return (
                                                  <td key={col.id} className="py-1 px-2 border-l border-slate-800 text-center text-xs text-slate-800">
                                                    {item[col.id] || "-"}
                                                  </td>
                                                );
                                              })}
                                            </tr>
                                          );
                                        } else {
                                          return (
                                            <tr key={`empty-${globalIdx}`} className="border-b border-dashed border-slate-200 h-9">
                                              {renderCols.map((col) => {
                                                if (col.id === "num") {
                                                  return (
                                                    <td key={col.id} className="py-1 px-1.5 border-l border-slate-800 text-center text-[11px] text-slate-400 font-sans">
                                                      {arabicNum}
                                                    </td>
                                                  );
                                                }
                                                return (
                                                  <td key={col.id} className="py-1 px-2 border-l border-slate-800 text-center text-xs text-slate-400"></td>
                                                );
                                              })}
                                            </tr>
                                          );
                                        }
                                      })}

                                      {/* Grand total row at bottom of the LAST page */}
                                      {page.isLastPage && (
                                        <tr className="border-t-2 border-slate-800 bg-slate-100 font-black text-xs">
                                          {renderCols.map((col) => {
                                            if (col.id === "num") {
                                              return (
                                                <td key={col.id} className="py-2 px-1.5 border-l border-slate-800 text-center font-sans">
                                                  -
                                                </td>
                                              );
                                            }
                                            if (col.id === "amount") {
                                              return (
                                                <td key={col.id} className="py-2 px-3 border-l border-slate-800 text-center text-slate-950 font-mono font-black bg-[#fafafa]">
                                                  {formatThousands(currentInvoice.grandTotal)}
                                                </td>
                                              );
                                            }
                                            if (col.id === "details") {
                                              return (
                                                <td key={col.id} className="py-2 px-4 border-l border-slate-800 text-right text-slate-950 text-sm font-bold font-sans">
                                                  الـمـجـمـوع الكلي (Total)
                                                </td>
                                              );
                                            }
                                            return (
                                              <td key={col.id} className="py-2 px-1 border-l border-slate-800 text-center font-mono">
                                                -
                                              </td>
                                            );
                                          })}
                                        </tr>
                                      )}
                                    </tbody>
                                  </table>
                                </div>

                                {/* 3. Receipt Book Bottom Layout (Notes & Signatures on Last Page, or Continuation on earlier pages) */}
                                {page.isLastPage ? (
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t-2 border-slate-800">
                                    {/* Notes and Statement Details */}
                                    <div className="space-y-2">
                                      {currentInvoice.notes && (
                                        <div className="p-2.5 bg-slate-50 border border-slate-300 rounded text-xs">
                                          <span className="font-extrabold text-slate-700 block mb-0.5">ملاحظات:</span>
                                          <span className="text-slate-800 font-medium">{currentInvoice.notes}</span>
                                        </div>
                                      )}
                                      <div className="border border-slate-800 p-2 bg-[#fafafa] rounded text-[10px] space-y-1 text-slate-600 font-medium">
                                        <p className="flex justify-between">
                                          <span>المجموع الأصلي:</span>
                                          <span className="font-mono font-bold text-slate-900">{formatThousands(currentInvoice.grandTotal)} {settings.currency}</span>
                                        </p>
                                        <p className="flex justify-between text-blue-700 font-bold">
                                          <span>المسدد نقداً:</span>
                                          <span className="font-mono">{formatThousands(currentInvoice.paidAmount)} {settings.currency}</span>
                                        </p>
                                        <p className="flex justify-between text-rose-700 font-extrabold border-t border-dashed border-slate-300 pt-0.5">
                                          <span>الصافي المتبقي بالذمة:</span>
                                          <span className="font-mono">{formatThousands(currentInvoice.remainingAmount)} {settings.currency}</span>
                                        </p>
                                      </div>
                                    </div>

                                    {/* Traditional Arabic Footer items */}
                                    <div className="flex flex-col justify-between items-stretch text-xs font-black text-slate-800 pt-2 pr-2">
                                      <div className="flex justify-between items-center w-full">
                                        <span className="font-sans">الخطأ والسهو مرجوع للطرفين</span>
                                        <div className="text-left flex flex-col items-center">
                                          <span className="font-sans">التوقيع</span>
                                          <div className="w-24 border-b border-dashed border-slate-800 mt-5"></div>
                                        </div>
                                      </div>
                                      <div className="text-center text-[9px] text-slate-400 font-sans pt-4 mt-auto">
                                        حررت هذه القائمة آلياً وتخضع لتعليمات الرقابة الضريبية والمحاسبية لعام 2026.
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap justify-between items-center text-xs text-slate-600 font-bold border-t border-dashed border-slate-400 pt-2 gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="text-slate-700 font-sans">يتبع في الصفحة التالية...</span>
                                      <button
                                        type="button"
                                        onClick={() => handleNextPage(page.totalPages)}
                                        className="no-print inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-black rounded-lg text-xs cursor-pointer shadow-xs transition-colors"
                                        title="الانتقال إلى الصفحة التالية مع حركة تقليب الورقة"
                                      >
                                        <span>الانتقال للورقة التالية ({page.pageNum + 1})</span>
                                        <ChevronLeft className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                    <span className="font-mono text-slate-900 bg-slate-200/60 px-2 py-0.5 rounded text-[11px]">
                                      صفحة {page.pageNum} من {page.totalPages}
                                    </span>
                                  </div>
                                )}

                              </div>
                            </div>
                          );

                          return (
                            <div>
                              {pageViewMode === "flip" && !isExportingPDF && !isPrinting ? (
                                <>
                                  <div style={{ perspective: "1600px" }} className="relative no-print">
                                    <AnimatePresence mode="wait" custom={pageFlipDirection}>
                                      <motion.div
                                        key={`paper-page-motion-${activePage.pageNum}`}
                                        custom={pageFlipDirection}
                                        initial={(dir) => ({
                                          rotateY: dir === "next" ? 65 : -65,
                                          opacity: 0.35,
                                          scale: 0.96,
                                          transformOrigin: dir === "next" ? "right center" : "left center",
                                          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
                                        })}
                                        animate={{
                                          rotateY: 0,
                                          opacity: 1,
                                          scale: 1,
                                          boxShadow: "0 4px 20px -2px rgba(0, 0, 0, 0.08)",
                                          transition: {
                                            duration: 0.45,
                                            ease: [0.22, 1, 0.36, 1],
                                          },
                                        }}
                                        exit={(dir) => ({
                                          rotateY: dir === "next" ? -65 : 65,
                                          opacity: 0.25,
                                          scale: 0.96,
                                          transformOrigin: dir === "next" ? "left center" : "right center",
                                          transition: {
                                            duration: 0.35,
                                            ease: [0.4, 0, 0.2, 1],
                                          },
                                        })}
                                        style={{
                                          transformStyle: "preserve-3d",
                                        }}
                                        className="relative"
                                      >
                                        {isPageFlipping && (
                                          <motion.div
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 0.25 }}
                                            exit={{ opacity: 0 }}
                                            className="absolute inset-0 bg-gradient-to-r from-slate-900/20 via-slate-900/5 to-transparent pointer-events-none z-30 rounded-md"
                                          />
                                        )}
                                        {renderPageSheet(activePage)}
                                      </motion.div>
                                    </AnimatePresence>
                                  </div>

                                  {/* أثناء الطباعة العادية عبر المتصفح: يتم إخراج جميع صفحات A4 كاملة بالتتابع */}
                                  <div className="hidden print:block space-y-10">
                                    {ledgerPages.map((page) => renderPageSheet(page))}
                                  </div>
                                </>
                              ) : (
                                <div className="space-y-10">
                                  {ledgerPages.map((page) => renderPageSheet(page))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        </div>
                      </div>

                      {/* 📄 شريط التنقل السفلي بين الصفحات (Bottom Page Navigation) */}
                      {(() => {
                        const displayedItems = getDisplayedItems(currentInvoice);
                        const ledgerPages = paginateLedgerItems(displayedItems);
                        const totalLedgerPages = Math.max(1, ledgerPages.length);
                        const safePageNum = Math.min(Math.max(1, currentLedgerPage), totalLedgerPages);

                        return (
                          <div className="mt-4 p-3 bg-white rounded-xl border border-slate-200/90 shadow-xs flex flex-wrap items-center justify-between gap-3 no-print select-none">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handlePrevPage}
                                disabled={safePageNum <= 1}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  safePageNum <= 1
                                    ? "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                                    : "bg-slate-900 hover:bg-slate-800 text-white shadow-xs active:scale-95"
                                }`}
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                                <span>الصفحة السابقة</span>
                              </button>
                              <span className="text-xs font-bold text-slate-700 font-mono px-3 py-1 bg-slate-100 rounded-md border border-slate-200">
                                ورقة {safePageNum} من {totalLedgerPages}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleNextPage(totalLedgerPages)}
                                disabled={safePageNum >= totalLedgerPages}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                  safePageNum >= totalLedgerPages
                                    ? "bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200"
                                    : "bg-slate-900 hover:bg-slate-800 text-white shadow-xs active:scale-95"
                                }`}
                              >
                                <span>الصفحة التالية</span>
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-3 text-xs text-slate-500 font-medium">
                              <span className="hidden sm:inline">
                                ⌨️ يمكنك استخدام مفاتيح الأسهم [←] و [→] في لوحة المفاتيح لقلب الصفحات
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>

      {/* MODAL: FOLDER OPTIONS (3-DOTS DIALOG) */}
      {folderOptionsModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-right">
            {/* Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
                  <Folder className="w-5 h-5 text-amber-600 fill-amber-500/20" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">خيارات المجلد</h3>
                  <p className="text-[11px] text-slate-500 font-bold max-w-[200px] truncate">
                    {folderOptionsModal.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFolderOptionsModal(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Folder stats info badge */}
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 my-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-medium">عدد الزبائن في المجلد:</span>
              <span className="text-xs font-bold font-mono text-slate-800 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                {customers.filter((c) => c.folderId === folderOptionsModal.id).length} زبائن
              </span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-1.5">
              {/* إعادة ترتيب الحافظة */}
              <div className="bg-amber-50/70 p-2 rounded-xl border border-amber-200/70 mb-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-amber-900 mb-1.5 px-1">
                  <span className="flex items-center gap-1">
                    <GripVertical className="w-3 h-3 text-amber-700" />
                    مكان وترتيب الحافظة:
                  </span>
                  <span className="text-[10px] text-amber-700 font-mono">
                    الموقع {folders.findIndex((f) => f.id === folderOptionsModal.id) + 1} من {folders.length}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={folders.findIndex((f) => f.id === folderOptionsModal.id) === 0}
                    onClick={() => {
                      const idx = folders.findIndex((f) => f.id === folderOptionsModal.id);
                      if (idx > 0) {
                        handleReorderFolder(idx, idx - 1);
                      }
                    }}
                    className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white hover:bg-amber-100/80 text-slate-700 hover:text-amber-900 disabled:opacity-40 disabled:pointer-events-none rounded-lg text-xs font-bold border border-slate-200 hover:border-amber-300 transition-colors shadow-2xs"
                    title="نقل الحافظة خطوة للأمام"
                  >
                    <ChevronRight className="w-3.5 h-3.5 text-amber-700" />
                    <span>تقديم للأمام</span>
                  </button>

                  <button
                    type="button"
                    disabled={folders.findIndex((f) => f.id === folderOptionsModal.id) === folders.length - 1}
                    onClick={() => {
                      const idx = folders.findIndex((f) => f.id === folderOptionsModal.id);
                      if (idx !== -1 && idx < folders.length - 1) {
                        handleReorderFolder(idx, idx + 1);
                      }
                    }}
                    className="flex items-center justify-center gap-1 py-1.5 px-2 bg-white hover:bg-amber-100/80 text-slate-700 hover:text-amber-900 disabled:opacity-40 disabled:pointer-events-none rounded-lg text-xs font-bold border border-slate-200 hover:border-amber-300 transition-colors shadow-2xs"
                    title="نقل الحافظة خطوة للخلف"
                  >
                    <span>تأخير للخلف</span>
                    <ChevronLeft className="w-3.5 h-3.5 text-amber-700" />
                  </button>
                </div>
              </div>

              {/* 1. إعادة تسمية المجلد */}
              <button
                type="button"
                onClick={() => {
                  const f = folderOptionsModal;
                  setFolderOptionsModal(null);
                  openRenameModal("folder", f.id, f.name);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-blue-50 text-slate-700 hover:text-blue-700 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-blue-100"
              >
                <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  <Pencil className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 text-right">
                  <p className="leading-tight">إعادة تسمية المجلد</p>
                  <p className="text-[10px] text-slate-400 font-normal">تغيير اسم المجلد الحالي</p>
                </div>
              </button>

              {/* 2. نسخ اسم المجلد */}
              <button
                type="button"
                onClick={() => {
                  const f = folderOptionsModal;
                  setFolderOptionsModal(null);
                  handleCopyText(f.name, "اسم المجلد");
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-emerald-100"
              >
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <Copy className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 text-right">
                  <p className="leading-tight">نسخ اسم المجلد</p>
                  <p className="text-[10px] text-slate-400 font-normal">نسخ الاسم إلى الحافظة</p>
                </div>
              </button>

              {/* 3. مشاركة كشف المجلد */}
              <button
                type="button"
                onClick={() => {
                  const f = folderOptionsModal;
                  setFolderOptionsModal(null);
                  handleShareFolder(f);
                }}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 rounded-xl text-xs font-bold transition-colors cursor-pointer border border-transparent hover:border-indigo-100"
              >
                <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0">
                  <Share2 className="w-3.5 h-3.5" />
                </div>
                <div className="flex-1 text-right">
                  <p className="leading-tight">مشاركة كشف المجلد</p>
                  <p className="text-[10px] text-slate-400 font-normal">إرسال كشف الزبائن والديون عبر واتساب</p>
                </div>
              </button>

              {/* 4. حذف المجلد */}
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    const f = folderOptionsModal;
                    setFolderOptionsModal(null);
                    handleDeleteFolder(f.id);
                  }}
                  className="w-full flex items-center gap-3 px-3.5 py-2 hover:bg-rose-50 text-rose-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                    <Trash2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="flex-1 text-right">
                    <p className="leading-tight">حذف المجلد</p>
                    <p className="text-[10px] text-rose-400 font-normal">حذف التصنيف (يبقى الزبائن بدون حذف)</p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD CUSTOMER MODAL */}
      {isAddCustomerModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">إضافة زبون جديد</h3>
                  <p className="text-[10px] text-slate-400">فتح سجل جديد في دفتر الديون</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddCustomerModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomer} className="space-y-3.5 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم الزبون / العميل *</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: أحمد عبد الله العبيدي"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  placeholder="0770xxxxxxx"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الموقع / العنوان</label>
                <input
                  type="text"
                  placeholder="بغداد - الكرادة / شارع الصناعة"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المجلد التابع له</label>
                <select
                  value={newCustFolderId}
                  onChange={(e) => setNewCustFolderId(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white transition-all cursor-pointer"
                >
                  <option value="all">بدون مجلد محدد (عام)</option>
                  {folders.filter((f) => f.id !== "all").map((f) => (
                    <option key={f.id} value={f.id}>{f.name}</option>
                  ))}
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddCustomerModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  حفظ وفتح الدفتر
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD FOLDER MODAL */}
      {isAddFolderModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">إضافة مجلد جديد</h3>
                  <p className="text-[10px] text-slate-400">تصنيف الزبائن لتسهيل إدارة الديون</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddFolderModalOpen(false);
                  setNewFolderParentId(null);
                }}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateFolder} className="space-y-4 mt-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">اسم المجلد *</label>
                <input
                  type="text"
                  required
                  placeholder="مثال: تجار الجملة، زبائن الكرخ، أقساط شهرية..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المجلد الرئيسي (الأب - اختياري للتفرع الشجري)</label>
                <select
                  value={newFolderParentId || ""}
                  onChange={(e) => setNewFolderParentId(e.target.value ? e.target.value : null)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white transition-all cursor-pointer font-sans"
                >
                  <option value="">📁 مجلد رئيسي (المستوى الأول)</option>
                  {folders.filter((f) => f.id !== "all").map((f) => (
                    <option key={f.id} value={f.id}>
                      📂 داخل: {f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">لون المجلد</label>
                <div className="flex items-center gap-2">
                  {[
                    { id: "amber", name: "عنبري", bg: "bg-amber-500" },
                    { id: "blue", name: "أزرق", bg: "bg-blue-500" },
                    { id: "emerald", name: "أخضر", bg: "bg-emerald-500" },
                    { id: "purple", name: "بنفسجي", bg: "bg-purple-500" },
                    { id: "rose", name: "وردي", bg: "bg-rose-500" },
                  ].map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => setNewFolderColor(color.id)}
                      className={`w-7 h-7 rounded-full ${color.bg} flex items-center justify-center transition-transform cursor-pointer ${
                        newFolderColor === color.id ? "ring-2 ring-offset-2 ring-slate-800 scale-110" : "opacity-75 hover:opacity-100"
                      }`}
                      title={color.name}
                    >
                      {newFolderColor === color.id && <Check className="w-3.5 h-3.5 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddFolderModalOpen(false);
                    setNewFolderParentId(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl cursor-pointer transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 active:bg-amber-800 rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  إنشاء المجلد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: RENAME MODAL (CUSTOMER OR FOLDER) */}
      {renameModal?.isOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                  <Pencil className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm">
                  {renameModal.type === "customer" ? "إعادة تسمية الزبون" : "إعادة تسمية المجلد"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRenameModal(null)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (renameModal.type === "customer") {
                  handleRenameCustomer(renameModal.id, renameInputVal);
                } else {
                  handleRenameFolder(renameModal.id, renameInputVal);
                }
                setRenameModal(null);
              }}
              className="space-y-4 mt-4"
            >
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">الاسم الجديد:</label>
                <input
                  type="text"
                  required
                  value={renameInputVal}
                  onChange={(e) => setRenameInputVal(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  autoFocus
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameModal(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs cursor-pointer"
                >
                  حفظ التسمية الجديدة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: MOVE CUSTOMER TO FOLDER */}
      {moveModal?.isOpen && moveModal.customer && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center">
                  <MoveRight className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm">نقل الزبون إلى مجلد</h3>
              </div>
              <button
                type="button"
                onClick={() => setMoveModal(null)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 mt-4">
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <p className="text-[10px] text-slate-400">الزبون الحالي:</p>
                <p className="text-xs font-bold text-slate-800">{moveModal.customer.name}</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">اختر المجلد الوجهة:</label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  <label className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer">
                    <input
                      type="radio"
                      name="targetFolder"
                      checked={moveModal.targetFolderId === "none" || !moveModal.targetFolderId}
                      onChange={() => setMoveModal({ ...moveModal, targetFolderId: "none" })}
                    />
                    <span className="text-xs font-bold text-slate-700">بدون مجلد محدد (عام)</span>
                  </label>
                  {folders.filter((f) => f.id !== "all").map((f) => (
                    <label key={f.id} className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer">
                      <input
                        type="radio"
                        name="targetFolder"
                        checked={moveModal.targetFolderId === f.id}
                        onChange={() => setMoveModal({ ...moveModal, targetFolderId: f.id })}
                      />
                      <span className="text-xs font-bold text-slate-700">{f.name}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMoveModal(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (moveModal.customer) {
                      handleMoveCustomer(moveModal.customer.id, moveModal.targetFolderId);
                    }
                    setMoveModal(null);
                  }}
                  className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs cursor-pointer"
                >
                  تأكيد النقل
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: SHARE MODAL */}
      {shareModal?.isOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                  <Share2 className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-slate-800 text-sm">{shareModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShareModal(null)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <p className="text-[11px] text-slate-500">نص التقرير والبيانات الجاهزة للمشاركة:</p>
              <textarea
                readOnly
                value={shareModal.text}
                rows={8}
                className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-700 focus:outline-none select-all resize-none"
              />

              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleCopyText(shareModal.text, "نص التقرير");
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ النص</span>
                </button>

                <a
                  href={`https://wa.me/${shareModal.phone ? shareModal.phone.replace(/[^0-9]/g, '') : ''}?text=${encodeURIComponent(shareModal.text)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>مشاركة عبر واتساب</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}


      {profileCustomerId && selectedCustomer?.id === profileCustomerId && (
        <CustomerProfileModal folders={folders} customer={selectedCustomer} invoices={invoices} payments={payments} currency={settings.currency} onSave={updateCustomer} onClose={() => setProfileCustomerId(null)} />
      )}

      {/* PRODUCT CART — Add inventory items directly to the selected customer's debt ledger */}
      {isAccountingChangeLogOpen && selectedCustomer && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4" dir="rtl" onClick={(event) => { if (event.target === event.currentTarget) setIsAccountingChangeLogOpen(false); }}>
          <div className="flex h-[96dvh] max-h-[96dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b bg-amber-50 p-3 sm:p-4">
              <div className="flex items-center gap-2"><History className="h-5 w-5 text-amber-700"/><div><h3 className="font-black text-slate-900">سجل تغييرات القائمة الحسابية</h3><p className="text-xs text-slate-600">حساب الزبون: {selectedCustomer.name}</p></div></div>
              <button type="button" onClick={() => setIsAccountingChangeLogOpen(false)} className="rounded-lg border bg-white p-2 text-slate-600" aria-label="إغلاق سجل التغييرات"><X className="h-4 w-4"/></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-4">
              <CustomerChangeLogTable
                customerId={selectedCustomer.id}
                customerName={selectedCustomer.name}
                changeLogs={(changeLogs || []).filter((log) => log.customerId === selectedCustomer.id && !log.invoiceId)}
                accountingListMode
                currency={settings.currency}
                onDeleteLog={deleteChangeLog}
                onClearCustomerLogs={clearCustomerChangeLogs}
                onRevertAction={revertChangeLogAction}
                isCloudSyncing={isCloudSyncing}
              />
            </div>
          </div>
        </div>
      )}

      {showProductCartScanner && isProductCartOpen && (
        <BarcodeScannerModal
          onDetected={handleProductCartBarcodeDetected}
          onClose={() => setShowProductCartScanner(false)}
        />
      )}

      {isProductCartOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isAddingCartItems && !isSavingProductCartRecord) closeProductCart();
          }}
        >
          <div dir="rtl" role="dialog" aria-modal="true" aria-label="عربة البضاعة" className="relative bg-white w-full max-w-2xl max-h-[94dvh] rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
<style>{".product-cart-mask-values .cart-product-price-table tbody td:nth-child(3),\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(5),\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(6),\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(8),\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(3) td,\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(5) td,\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(7) td,\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(9) td { color: transparent !important; text-shadow: none !important; }\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(3) input,\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(5) input,\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(6) input,\n.product-cart-mask-values .cart-product-price-table tbody td:nth-child(8) input,\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(7) input,\n.product-cart-mask-values .cart-summary-table tbody tr:nth-child(9) input { color: transparent !important; caret-color: transparent !important; }"}</style>
            <div className="p-4 sm:p-5 border-b border-slate-100 bg-gradient-to-l from-emerald-50 to-white flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black text-slate-900">عربة البضاعة</h3>
                  <p className="text-xs text-slate-500 mt-1">{productCartStage === "select" ? "اختر البضائع والكميات أولًا، ثم راجع الأسعار قبل إدراجها." : "راجع الأسعار؛ يُحفظ السجل تلقائيًا لتكمل عليه لاحقًا."}</p>
                  <p className="text-xs font-bold text-emerald-800 mt-1.5">الزبون: {selectedCustomer?.name || "غير محدد"}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {productCartStage === "review" && <>
                  <button
                    type="button"
                    disabled={!canUndoProductCart || isAddingCartItems || isSavingProductCartRecord}
                    onClick={undoProductCartEdit}
                    className="grid h-9 w-9 place-items-center rounded-xl border border-amber-200 bg-white text-amber-700 hover:bg-amber-50 disabled:opacity-40"
                    aria-label="تراجع كلي عن آخر تعديل في العربة"
                    title="تراجع كلي"
                  >
                    <Undo2 className="h-4 w-4" />
                  </button>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2 text-[10px] font-bold text-slate-700 whitespace-nowrap">
                    <input type="checkbox" checked={productCartValuesHidden} onChange={event => setProductCartValuesHidden(event.target.checked)} className="h-4 w-4 accent-rose-600" aria-label="إخفاء القيم المالية" />
                    <span>القيم</span>
                  </label>
                  <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2 text-[10px] font-bold text-slate-700 whitespace-nowrap">
                    <input type="checkbox" checked={productCartHeadersHidden} onChange={event => setProductCartHeadersHidden(event.target.checked)} className="h-4 w-4 accent-blue-600" aria-label="إخفاء رؤوس الجدول" />
                    <span>رؤوس الجدول</span>
                  </label>
                </>}
                <button
                  type="button"
                  disabled={isAddingCartItems || isSavingProductCartRecord}
                  onClick={() => setShowProductCartHistory(true)}
                  className="relative w-9 h-9 rounded-xl border border-emerald-100 bg-white text-emerald-700 hover:bg-emerald-50 disabled:opacity-40 flex items-center justify-center"
                  aria-label="سجل عربة التسوق"
                  title="سجل العربة"
                >
                  <History className="w-4 h-4" />
                  {currentContextProductCartRecords.length > 0 && <span className="absolute -top-1 -left-1 min-w-4 h-4 rounded-full bg-blue-600 px-1 text-[9px] font-black text-white">{currentContextProductCartRecords.length}</span>}
                </button>
                <button
                  type="button"
                  disabled={isAddingCartItems || isSavingProductCartRecord}
                  onClick={closeProductCart}
                  className="w-9 h-9 rounded-xl text-slate-500 hover:bg-white hover:text-slate-900 disabled:opacity-40 flex items-center justify-center"
                  aria-label="إغلاق العربة"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {showProductCartHistory && (
              <section className="absolute inset-0 z-20 flex flex-col bg-white" aria-label="سجل عربة التسوق">
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-l from-emerald-50 to-white px-4 py-3">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">سجل عربة التسوق</h4>
                    <p className="mt-0.5 text-[11px] text-slate-500">سجلات هذا الزبون ونوع الكشف، محفوظة حتى تحذفها.</p>
                  </div>
                  <button type="button" onClick={() => setShowProductCartHistory(false)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">عودة للعربة</button>
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-3 sm:p-4">
                  {currentContextProductCartRecords.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center">
                      <History className="mx-auto h-8 w-8 text-slate-300" />
                      <p className="mt-2 text-sm font-bold text-slate-700">ماكو سجلات محفوظة لهذه العربة بعد</p>
                      <p className="mt-1 text-xs text-slate-500">بعد ما تختار البضاعة وتضغط «مراجعة الأسعار»، ينحفظ سجلها هنا تلقائيًا.</p>
                    </div>
                  ) : currentContextProductCartRecords.map((record) => {
                    const recordProductsCount = Object.values(record.quantities || {}).filter((quantity) => Number(quantity) > 0).length;
                    const recordUnitCount = Object.values(record.quantities || {}).reduce<number>((sum, quantity) => sum + (Number(quantity) || 0), 0);
                    const recordTotal = Object.entries(record.quantities || {}).reduce((sum, [productId, quantity]) => {
                      const gross = Number(record.totals?.[productId]) || (Number(record.unitPrices?.[productId]) || 0) * (Number(quantity) || 0);
                      return sum + Math.max(0, gross - (Number(record.discountTotals?.[productId]) || 0));
                    }, 0);
                    const isRenaming = renamingProductCartRecordId === record.id;
                    return (
                      <article key={record.id} className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            {isRenaming ? (
                              <div className="flex gap-1.5">
                                <input autoFocus value={productCartRecordNameDraft} onChange={(event) => setProductCartRecordNameDraft(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-emerald-300 px-2.5 py-2 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-100" aria-label="اسم سجل العربة" />
                                <button type="button" onClick={() => void saveProductCartRecordName(record)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">حفظ</button>
                                <button type="button" onClick={() => { setRenamingProductCartRecordId(null); setProductCartRecordNameDraft(""); }} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-bold text-slate-600">إلغاء</button>
                              </div>
                            ) : (
                              <h5 className="truncate text-sm font-black text-slate-900">{record.name || "عربة محفوظة"}</h5>
                            )}
                            <p className="mt-1 text-[11px] text-slate-500">{record.customerName || selectedCustomer?.name} · {new Date(Number(record.createdAt) || Date.now()).toLocaleString("ar-IQ")}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className={Number(record.insertionCount) > 0 ? "rounded-full bg-blue-50 px-2 py-1 font-bold text-blue-700" : "rounded-full bg-amber-50 px-2 py-1 font-bold text-amber-700"}>{Number(record.insertionCount) > 0 ? "أُدرج " + Number(record.insertionCount) + " مرة" : "بانتظار الإدراج"}</span>
                              <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">{recordProductsCount} أصناف · {formatThousands(recordUnitCount)} وحدة</span>
                              <span className="rounded-full bg-emerald-50 px-2 py-1 font-bold text-emerald-700">{formatThousands(recordTotal)} {settings.currency}</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {!isRenaming && <button type="button" onClick={() => { setRenamingProductCartRecordId(record.id); setProductCartRecordNameDraft(record.name || ""); }} className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-bold text-slate-600 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" />إعادة تسمية</button>}
                            <button type="button" onClick={() => void deleteSavedProductCartRecord(record)} className="flex h-9 items-center gap-1 rounded-lg border border-rose-100 px-2 text-xs font-bold text-rose-600 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" />حذف</button>
                          </div>
                        </div>
                        <button type="button" onClick={() => openSavedProductCartRecord(record)} className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-black text-white hover:bg-emerald-700">
                          <ShoppingCart className="h-4 w-4" />{Number(record.insertionCount) > 0 ? "فتح لإعادة الإدراج" : "فتح ومتابعة المراجعة"}
                        </button>
                      </article>
                    );
                  })}
                </div>
                <div className="border-t border-slate-100 bg-white px-4 py-2 text-[10px] leading-relaxed text-slate-400">حذف السجل يحذف بيانات العربة المحفوظة فقط، ولا يحذف السطور التي سبق إدراجها في حساب الزبون.</div>
              </section>
            )}

            {productCartStage === "select" && <div className="p-3 sm:p-4 border-b border-slate-100 flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="search"
                  value={productCartSearch}
                  onChange={(event) => { setProductCartSearch(event.target.value); setProductCartCategoryVisibleLimits({}); }}
                  placeholder="ابحث باسم البضاعة أو التصنيف أو الباركود..."
                  className="w-full pr-9 pl-3 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-400 focus:outline-none text-sm"
                />
              </div>
              <button
                type="button"
                disabled={isAddingCartItems || isSavingProductCartRecord}
                onClick={() => setShowProductCartScanner(true)}
                className="shrink-0 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-2"
                aria-label="مسح باركود وإضافة المنتج للعربة"
              >
                <ScanBarcode className="w-5 h-5" />
                <span>مسح وإضافة</span>
              </button>
            </div>}
            {productCartStage === "select" && <div className="relative border-b border-slate-100 bg-slate-50/70 px-3 py-2.5 sm:px-4">
              <button type="button" aria-expanded={productCartCategoryTreeOpen} aria-label="اختيار تصنيف البضاعة" onClick={() => {
                if (!productCartCategoryTreeOpen && expandedProductCartCategoryPaths.size === 0) setExpandedProductCartCategoryPaths(new Set(productCartCategoryTree.childrenByParent.get("") || []));
                setProductCartCategoryTreeOpen(open => !open);
              }} className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-right shadow-sm">
                <FolderTree className="h-4 w-4 shrink-0 text-emerald-700" />
                <span className="shrink-0 text-xs font-bold text-slate-500">التصنيفات</span>
                <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-slate-800">{productCartCategory === "الكل" ? "كل التصنيفات" : productCartCategory}</span>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">{productCartCategoryCount(productCartCategory)}</span>
                <ChevronDown className={"h-4 w-4 shrink-0 text-slate-500 transition-transform " + (productCartCategoryTreeOpen ? "rotate-180" : "")} />
              </button>
              {productCartCategoryTreeOpen && <div className="absolute inset-x-3 top-[calc(100%-2px)] z-30 max-h-[45dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-2 shadow-2xl sm:inset-x-4" role="group" aria-label="شجرة تصنيفات البضاعة">
                <button type="button" onClick={() => selectProductCartCategory("الكل")} aria-pressed={productCartCategory === "الكل"} className={"mb-1.5 flex min-h-10 w-full items-center gap-2 rounded-xl border px-2.5 py-2 text-right " + (productCartCategory === "الكل" ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700")}>
                  <Layers className="h-4 w-4 shrink-0" /><span className="flex-1 text-xs font-bold">كل التصنيفات</span><span className="rounded-full bg-white/85 px-1.5 py-0.5 text-[10px] font-bold">{productCartAllCount}</span>{productCartCategory === "الكل" && <Check className="h-4 w-4 text-emerald-700" />}
                </button>
                <div className="space-y-1.5">{renderProductCartCategoryBranch("")}</div>
              </div>}
            </div>}

            <div className={"flex-1 min-h-0 overflow-y-auto p-3 sm:p-4" + (productCartStage === "review" && productCartValuesHidden ? " product-cart-mask-values" : "")}>
              {productCartStage === "select" ? (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2">
                    <span className="text-[11px] font-bold text-slate-600">نمط عرض البضاعة</span>
                    <div role="group" aria-label="نمط عرض البضاعة" className="flex flex-wrap items-center gap-1">
                      {([
                        ["two", "ثنائي"],
                        ["three", "ثلاثي"],
                        ["four", "رباعي"],
                        ["list", "قائمة"],
                      ] as [ProductCartDisplayMode, string][]).map(([mode, label]) => (
                        <button key={mode} type="button" aria-pressed={productCartDisplayMode === mode} title={"نظام " + label}
                          onClick={() => selectProductCartDisplayMode(mode)}
                          className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-[10px] font-bold transition-colors ${productCartDisplayMode === mode ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                          {mode === "list" ? <List className="h-3.5 w-3.5" /> : <LayoutGrid className="h-3.5 w-3.5" />}{label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {matchingCartProducts.length === 0 ? (
                    <div className="py-10 text-center text-sm text-slate-400">
                      {products.some((product) => !product.isDeleted)
                        ? "ما لقينا صنف يطابق البحث."
                        : "ماكو بضاعة مسجلة حالياً. أضف الأصناف من قسم البضاعة أولاً."}
                    </div>
                  ) : (
                    <div className="space-y-2">{renderProductCartCategoryGoods("")}</div>
                  )}
                </>
              ) : selectedCartProducts.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">ماكو بضاعة محددة. ارجع للاختيار وأضف الأصناف المطلوبة.</div>
              ) : (
                <div className="space-y-3">
                  {selectedCartProducts.map((product) => {
                    const quantity = Number(productCartQuantities[product.id]) || 0;
                    const imageSource = product.imageUrl || product.imageUrls?.[0];
                    const unitCost = Math.max(0, Math.round(Number(product.purchasePrice) || 0));
                    const totalCost = unitCost * quantity;
                    const unitSale = getCartUnitPrice(product);
                    const totalSale = getCartLineTotal(product);
                    const unitProfit = unitSale - unitCost;
                    const totalProfit = totalSale - totalCost;
                    const unitDiscount = getCartUnitDiscount(product);
                    const totalDiscount = getCartDiscountTotal(product);
                    const netSaleUnit = getCartNetUnitPrice(product);
                    const netSaleTotal = getCartNetTotal(product);
                    const netProfitUnit = netSaleUnit - unitCost;
                    const netProfitTotal = netSaleTotal - totalCost;
                    return (
                      <section key={product.id} className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-300 bg-slate-50 px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2">
                            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                              {imageSource ? <img src={imageSource} alt={"صورة " + product.name} loading="lazy" className="h-full w-full object-contain" /> : <Package className="h-5 w-5 text-slate-300" />}
                            </div>
                            <div className="min-w-0">
                              <h4 className="truncate text-sm font-black text-slate-900">{product.name}</h4>
                              <p className="text-[10px] text-slate-500"><span className={productCartHeadersHidden ? "invisible" : ""}>الكمية المحددة: </span>{formatThousands(quantity)} {product.unitName || "قطعة"}</p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button type="button" title="إعادة أسعار الصنف إلى الأصل" aria-label={"إعادة أسعار " + product.name + " إلى الأصل"} onClick={() => resetCartProductPricing(product)} className="grid h-8 w-8 place-items-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100">
                              <RotateCcw className="h-4 w-4" />
                            </button>
                            <button type="button" onClick={() => updateCartQuantity(product, 0)} className="shrink-0 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-bold text-rose-700">إزالة</button>
                          </div>
                        </div>
                        <div className="w-full overflow-hidden">
                          <table dir="rtl" className="cart-product-price-table w-full table-fixed border-collapse text-center text-[15px] leading-snug">
                            <thead>
                              <tr className="bg-[#b6c8e4] text-slate-900">
                                <th className="w-[10%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug"></th>
                                <th className="w-[8%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">العدد</span> : "العدد"}</th>
                                <th className="w-[17%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ رأس المال</span> : "مبلغ رأس المال"}</th>
                                <th className="w-[12%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ البيع</span> : "مبلغ البيع"}</th>
                                <th className="w-[12%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ الربح</span> : "مبلغ الربح"}</th>
                                <th className="w-[12%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ الخصم</span> : "مبلغ الخصم"}</th>
                                <th className="w-[14.5%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ البيع بعد الخصم</span> : "مبلغ البيع بعد الخصم"}</th>
                                <th className="w-[14.5%] border border-slate-500 px-0.5 py-1.5 break-words align-middle text-[14px] leading-snug">{productCartHeadersHidden ? <span className="invisible">مبلغ الربح بعد الخصم</span> : "مبلغ الربح بعد الخصم"}</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="bg-white">
                                <th className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere] font-black">{productCartHeadersHidden ? <span className="invisible">المفرد</span> : "المفرد"}</th>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">1</td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(unitCost)}</td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(unitSale)}</td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(unitProfit)}</td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ الخصم للمفرد " + product.name} type="number" max={unitSale} step="1" value={unitDiscount} onChange={(event) => updateCartUnitDiscount(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-amber-300 bg-amber-50 px-1 py-1.5 text-center text-[14px] font-bold focus:border-amber-500 focus:outline-none" /></td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ البيع بعد الخصم للمفرد " + product.name} type="number" min="0" step="1" value={netSaleUnit} onChange={(event) => updateCartNetUnitPrice(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-slate-300 bg-emerald-50 px-0.5 py-1 text-center text-[14px] font-bold focus:border-emerald-500 focus:outline-none" /></td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ الربح بعد الخصم للمفرد " + product.name} type="number" min={-unitCost} step="1" value={netProfitUnit} onChange={(event) => updateCartNetUnitProfit(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-slate-300 bg-emerald-50 px-0.5 py-1 text-center text-[14px] font-bold focus:border-emerald-500 focus:outline-none" /></td>
                              </tr>
                              <tr className="bg-white">
                                <th className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere] font-black">{productCartHeadersHidden ? <span className="invisible">الجمع</span> : "الجمع"}</th>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"العدد للجميع " + product.name} type="number" min="0" max={Math.max(0, Number(product.quantity) || 0)} step="1" value={quantity} onChange={(event) => updateCartQuantity(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-slate-300 px-0.5 py-1 text-center text-[14px] font-bold focus:border-blue-500 focus:outline-none" /></td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(totalCost)}</td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(totalSale)}</td>
                                <td className="border border-slate-400 px-0.5 py-1 text-[15px] leading-snug [overflow-wrap:anywhere]">{formatThousands(totalProfit)}</td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ الخصم للجميع " + product.name} type="number" max={totalSale} step="1" value={totalDiscount} onChange={(event) => updateCartDiscountTotal(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-amber-300 bg-amber-50 px-1 py-1.5 text-center text-[14px] font-bold focus:border-amber-500 focus:outline-none" /></td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ البيع بعد الخصم للجميع " + product.name} type="number" min="0" step="1" value={netSaleTotal} onChange={(event) => updateCartNetLineTotal(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-slate-300 bg-emerald-50 px-0.5 py-1 text-center text-[14px] font-bold focus:border-emerald-500 focus:outline-none" /></td>
                                <td className="border border-slate-400 px-0.5 py-0.5"><FormattedNumberInput aria-label={"مبلغ الربح بعد الخصم للجميع " + product.name} type="number" min={-totalCost} step="1" value={netProfitTotal} onChange={(event) => updateCartNetLineProfit(product, Number(event.target.value))} className="w-full min-w-0 rounded border border-slate-300 bg-emerald-50 px-0.5 py-1 text-center text-[14px] font-bold focus:border-emerald-500 focus:outline-none" /></td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        {!productCartValuesHidden && netSaleTotal < totalCost && <p className="border-t border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700">البيع بعد الخصم أقل من رأس المال؛ هذه البضاعة تُباع بخسارة.</p>}
                      </section>
                    );
                  })}
                  <section className="overflow-hidden rounded-xl border border-slate-300 bg-white">
                    <table dir="rtl" className="cart-summary-table w-full table-fixed border-collapse text-xs sm:text-sm">
                      <thead><tr><th colSpan={2} className="border border-slate-400 bg-[#b6c8e4] px-3 py-2 text-center text-sm font-black text-slate-900">{productCartHeadersHidden ? <span className="invisible">الإجمالي</span> : "الإجمالي"}</th></tr></thead>
                      <tbody>
                        <tr><th colSpan={2} className="border border-slate-300 bg-[#e0eaf5] px-3 py-2 text-center font-black">{productCartHeadersHidden ? <span className="invisible">الإجمالي قبل الخصم</span> : "الإجمالي قبل الخصم"}</th></tr>
                        <tr><th className="w-[42%] border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي عدد البضاعة</span> : "إجمالي عدد البضاعة"}</th><td className="border border-slate-300 px-3 py-2 text-center font-bold">{formatThousands(productCartCount)}</td></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ رأس المال</span> : "إجمالي مبلغ رأس المال"}</th><td className="border border-slate-300 px-3 py-2 text-center font-bold">{formatThousands(productCartTotalCapital)}</td></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ البيع</span> : "إجمالي مبلغ البيع"}</th><td className="border border-slate-300 px-3 py-2 text-center font-bold">{formatThousands(productCartTotalBeforeDiscount)}</td></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ الربح</span> : "إجمالي مبلغ الربح"}</th><td className="border border-slate-300 px-3 py-2 text-center font-bold text-emerald-700">{formatThousands(productCartProfitBeforeDiscount)}</td></tr>
                        <tr><th colSpan={2} className="border border-slate-300 bg-[#e0eaf5] px-3 py-2 text-center font-black">{productCartHeadersHidden ? <span className="invisible">الإجمالي بعد الخصم</span> : "الإجمالي بعد الخصم"}</th></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ الخصم</span> : "إجمالي مبلغ الخصم"}</th><td className="border border-slate-300 px-2 py-1.5 text-center"><FormattedNumberInput aria-label="إجمالي مبلغ الخصم بعد الخصم" type="number" min="0" max={productCartTotalBeforeDiscount} step="1" value={productCartDiscountTotal} onChange={event => updateCartAggregateDiscount(Number(event.target.value))} className="w-full min-w-0 rounded border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-center font-bold focus:border-emerald-500 focus:outline-none" /></td></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ البيع</span> : "إجمالي مبلغ البيع"}</th><td className="border border-slate-300 px-2 py-1.5 text-center"><FormattedNumberInput aria-label="إجمالي مبلغ البيع بعد الخصم" type="number" min="0" max={productCartTotalBeforeDiscount} step="1" value={productCartTotal} onChange={event => updateCartAggregateNetTotal(Number(event.target.value))} className="w-full min-w-0 rounded border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-center font-bold focus:border-emerald-500 focus:outline-none" /></td></tr>
                        <tr><th className="border border-slate-300 px-3 py-2 text-right font-bold">{productCartHeadersHidden ? <span className="invisible">إجمالي مبلغ الربح</span> : "إجمالي مبلغ الربح"}</th><td className="border border-slate-300 px-2 py-1.5 text-center"><FormattedNumberInput aria-label="إجمالي مبلغ الربح بعد الخصم" type="number" min={-productCartTotalCapital} max={productCartProfitBeforeDiscount} step="1" value={productCartTotalProfit} onChange={event => updateCartAggregateProfit(Number(event.target.value))} className="w-full min-w-0 rounded border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-center font-bold text-emerald-700 focus:border-emerald-500 focus:outline-none" /></td></tr>
                      </tbody>
                    </table>
                  </section>
                </div>
              )}
            </div>

            <div className="p-3 sm:p-4 border-t border-slate-100 bg-slate-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <span className="font-bold text-slate-900">{selectedCartProducts.length}</span> أصناف ·
                  <span className="font-bold text-slate-900"> {formatThousands(productCartCount)}</span> وحدة محددة
                </div>
                <div className="text-left">
                  <p className="text-[11px] text-slate-500"><span className={productCartHeadersHidden ? "invisible" : ""}>{productCartStage === "review" ? "الإجمالي بعد الخصم" : "الإجمالي قبل الخصم"}</span></p>
                  <p className="text-lg font-black text-emerald-700"><span>{formatThousands(productCartStage === "review" ? productCartTotal : productCartTotalBeforeDiscount)} {settings.currency}</span></p>
                </div>
              </div>
              <div className="flex gap-2">
                {productCartStage === "review" && (
                  <button type="button" title="نسيت بضاعة؟ أضفها إلى العربة" disabled={isAddingCartItems || isSavingProductCartRecord} onClick={() => setProductCartStage("select")} className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-white px-3 py-3 text-[11px] font-bold text-emerald-700 disabled:opacity-40"><Plus className="h-4 w-4 shrink-0" />إضافة بضاعة</button>
                )}
                <button
                  type="button"
                  disabled={isAddingCartItems || isSavingProductCartRecord || selectedCartProducts.length === 0}
                  onClick={handleConfirmProductCart}
                  className="flex-1 min-h-11 px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isAddingCartItems || isSavingProductCartRecord ? <Loader2 className="w-4 h-4 animate-spin" /> : productCartStage === "select" ? <ArrowLeft className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                  {isSavingProductCartRecord ? "جاري حفظ سجل العربة..." : isAddingCartItems ? "جاري الإدراج..." : productCartStage === "select" ? "مراجعة الأسعار" : productCartRecords.find((record) => record.id === activeProductCartRecordId)?.insertionCount ? "إعادة الإدراج في سجل الدين" : "إدراج في سجل الدين"}
                </button>
                <button
                  type="button"
                  disabled={isAddingCartItems || isSavingProductCartRecord}
                  onClick={() => {
                    if (activeProductCartRecordId) {
                      closeProductCart();
                      return;
                    }
                    setProductCartQuantities({});
                    setProductCartUnitPrices({});
                    setProductCartTotals({});
                    setProductCartUnitDiscounts({});
                    setProductCartDiscountTotals({});
                    setProductCartProductSnapshots({});
                    setProductCartStage("select");
                    closeProductCart();
                  }}
                  className="px-4 py-3 bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-xl text-sm font-bold disabled:opacity-40"
                >
                  {activeProductCartRecordId ? "حفظ وإغلاق" : "إلغاء"}
                </button>
              </div>
              <p className="text-[10px] leading-relaxed text-slate-400">{productCartStage === "select" ? "اختَر البضاعة وحدد الكميات، ثم انتقل لمراجعة أسعار كل صنف." : "سجل العربة محفوظ باسم مستقل؛ يمكنك إغلاقه ومتابعته أو إعادة إدراجه لاحقًا حسب مكان المؤشر."}</p>
            </div>
          </div>
        </div>
      )}

      {/* SEQUENCE MODAL — تعديل تسلسل المدين في الحافظة المستقلة */}
      {sequenceModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-right">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                  <ListOrdered className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">تسلسل المدين في الحافظة</h3>
                  <p className="text-[11px] text-slate-400">تعديل الترتيب المستقل الخاص بهذه الحافظة</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSequenceModal(null)}
                className="w-7 h-7 rounded-full hover:bg-slate-100 text-slate-400 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Customer info & folder info */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">{sequenceModal.customer.name}</span>
                  <span className="text-[11px] font-mono text-slate-400">{sequenceModal.customer.phone}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200/60">
                  <Folder className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="font-medium">
                    الحافظة: <strong className="font-bold">{getCustomerSequenceInFolder(sequenceModal.customer).folderName}</strong>
                  </span>
                </div>
              </div>

              {/* Number Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  رقم التسلسل المطلوب في الحافظة:
                </label>
                <div className="relative flex items-center">
                  <Hash className="absolute right-3.5 w-4 h-4 text-blue-600" />
                  <FormattedNumberInput
                    type="number"
                    min="1"
                    value={sequenceModal.targetSeq}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setSequenceModal({
                        ...sequenceModal,
                        targetSeq: isNaN(val) ? 1 : Math.max(1, val),
                      });
                    }}
                    className="w-full pr-10 pl-4 py-2.5 bg-white border-2 border-blue-200 focus:border-blue-600 rounded-xl font-mono text-sm font-black text-slate-900 focus:outline-none transition-colors"
                  />
                </div>
                <p className="text-[10px] text-slate-400 mt-1.5 leading-relaxed">
                  * كل حافظة مستقلة بتسلسلها الرقمي الخاص ويبدأ من 1. عند إدخال رقم تسلسل، سيتم إدراج هذا المدين فيه وإزاحة بقية المدينين في الحافظة تلقائياً.
                </p>
              </div>

              {/* Quick Action buttons */}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSequenceModal(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleSaveSequenceModal}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>تثبيت التسلسل</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Customer Delete Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={isCustomerDeleteConfirmOpen}
        type="customer"
        itemName={selectedCustomer?.name}
        itemDetails="سيتم نقل هذا الزبون وسجل ديونه وقوائم حساباته إلى سلة المهملات بأمان. يمكنك استعادته في أي وقت مع الاحتفاظ بكافة فواتيره ودفعاته."
        onConfirm={() => {
          if (selectedCustomer && deleteCustomer) {
            deleteCustomer(selectedCustomer.id);
          }
          setSelectedCustomerId(null);
          setSelectedInvoiceId(null);
          setIsCustomerDeleteConfirmOpen(false);
          setToastMessage(`تم نقل الزبون "${selectedCustomer?.name}" إلى سلة المهملات`);
          setTimeout(() => setToastMessage(""), 3500);
        }}
        onCancel={() => setIsCustomerDeleteConfirmOpen(false)}
      />

      {/* FLOATING TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-bold z-50 flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-3 backdrop-blur-sm border border-slate-700">
          <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </div>
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
