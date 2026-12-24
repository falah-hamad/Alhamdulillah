import type { PurchaseOrder } from "./lib/purchaseWorkflow";
export interface CustomerFolder {
  id: string;
  userId?: string;
  name: string;
  color?: string;
  createdAt: string;
  parentId?: string | null; // ID of parent folder, or null/undefined if root
  isFavorite?: boolean; // المفضلة للوصول السريع
  isDeleted?: boolean; // هل تم نقل المجلد لسلة المهملات
  deletedAt?: string; // تاريخ ووقت النقل للمهملات
  originalParentId?: string | null; // المسار الأصلي قبل الحذف للاستعادة الدقيقة
}

export interface AccountingSheetRow {
  sheetReference?: { id: string; amount: number; includedIds: string[]; placement?: "summary" | "items" };
  createdAt?: string; // Original purchase-row timestamp; preserved on edits.
  productId?: string;
  unitCost?: number;
  id: string;
  details: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  /** Optional per-row formatting; old saved rows remain compatible. */
  rowFontSize?: number;
  rowFontColor?: string;
  rowFontBold?: boolean;
  rowFontItalic?: boolean;
  rowFontUnderline?: boolean;
  rowFontStrike?: boolean;
  rowBackgroundColor?: string;
  isSeparator?: boolean;
  /** Keep intentionally inserted blank rows when saving the accounting sheet. */
  isManual?: boolean;
}

export interface AccountingSheetPayment {
  id: string;
  amount: number;
  date: string;
  method?: string;
  notes?: string;
}

export interface AccountingSheetCategory {
  id: string;
  ownerAccountId?: string;
  name: string;
  isPinned?: boolean;
  isFavorite?: boolean;
}

export interface AccountingInvoicePaymentEntry {
  attachments?: AccountingInvoiceAttachment[];
  directCash?: boolean;
  time?: string;
  receivedBy?: string;
  recordedAt?: string;
  /** The purchase row preceding the receipt in the printed ledger; null means before the first row. */
  ledgerAfterRowId?: string | null;
  /** Legacy receipt had no recorded settlement date; a compatibility date is not historical evidence. */
  ledgerDateUnknown?: boolean;
  cancelledAt?: string;
  revisions?: { at: string; before: string; after: string }[];
  id: string;
  installmentId?: string;
  installmentAllocations?: Array<{ installmentId: string; amount: number }>;
  amount: number;
  date: string;
  method?: string;
  notes?: string;
}

export interface AccountingInvoiceAttachment {
  id: string;
  name: string;
  url: string;
  contentType?: string;
  size?: number;
  uploadedAt: string;
}

export interface InstallmentPlanStep {
  count: string;
  amount: string;
  every: string;
  unit: string;
  date: string;
  amountAuto?: boolean;
  dateAuto?: boolean;
}

export interface InstallmentInfo {
  id: string;
  note?: string;
  reminder?: string;
  files?: AccountingInvoiceAttachment[];
  changes?: Array<{at:string; text:string; by:string}>;
}

export interface AccountingInvoiceInstallmentAgreement {
  info?: InstallmentInfo[];
  planSettings?: { mode: "simple" | "flexible" | "stages"; start: string; steps: InstallmentPlanStep[] };
  id: string;
  createdAt: string;
  invoiceTotal: number;
  discountAmount: number;
  netTotal: number;
  downPayment: number;
  financedAmount: number;
  installmentCount: number;
  frequency: "weekly" | "monthly";
  firstDueDate: string;
  installments: Array<{ id: string; dueDate: string; amount: number; movedAmount?: number; balanceAction?: "carry" | "distribute" | "reschedule" }>;
}

export interface AccountingInvoiceExtras {
  cashDate?: string;
  closedPlans?: AccountingInvoiceInstallmentAgreement[];
  status?: "draft" | "saved";
  updatedAt?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  dueDate?: string;
  returnStatus?: string;
  returnReason?: string;
  refundMethod?: string;
  deliveryMethod?: string;
  deliveryStatus?: string;
  deliveryDate?: string;
  deliveryAddress?: string;
  representativeName?: string;
  representativeCommission?: number;
  settlementMode?: "cash" | "free" | "scheduled";
  cancelledPayments?: AccountingInvoicePaymentEntry[];
  installmentAgreement?: AccountingInvoiceInstallmentAgreement;
  installmentPayments?: AccountingInvoicePaymentEntry[];
  reminderDate?: string;
  reminderNote?: string;
  discountMode?: "amount" | "percentage";
  discountValue?: number;
  notes?: string;
  terms?: string;
  attachments?: AccountingInvoiceAttachment[];
}

export interface AccountingSheet {
  /** Derived on legacy invoice view only; do not infer historical receipt dates for print. */
  printUndatedReceiptIds?: string[];
  printSnapshot?: import("./studio/invoiceDesign").InvoicePrintSnapshot | null;
  id: string;
  ownerAccountId?: string;
  name: string;
  categoryId?: string;
  rows: AccountingSheetRow[];
  createdAt: string;
  isPinned?: boolean;
  isFavorite?: boolean;
  invoiceExtras?: AccountingInvoiceExtras;
}

export interface CustomerProfile {
  [field: string]: string;
}

export interface Customer {
  clientGroups?:string[];
  creditLimit?:number|null;
  openingBalance?:number;
  clientCode?:number;
  clientEvents?:import("./lib/clientAccounts").ClientEvent[];
  clientFiles?:{name:string;path:string}[];
  rewards?:{date:string;points:number;name:string}[];
  posWalkIn?: boolean;
  profile?: CustomerProfile;
  id: string;
  userId?: string;
  name: string;
  phone: string;
  address?: string;
  hasSalary?: boolean; // هل لدى العميل راتب
  salaryType?: string; // نوع الراتب عند توفره
  isFavorite?: boolean; // العميل ضمن المفضلة
  createdAt: string;
  folderId?: string; // Optional folder/group reference
  sequence?: number; // التسلسل المستقل للمدين داخل الحافظة
  isDeleted?: boolean; // هل تم نقل الزبون لسلة المهملات
  deletedAt?: string; // تاريخ ووقت النقل للمهملات
  originalFolderId?: string | null; // المجلد الأصلي للزبون للاستعادة الدقيقة
  accountingSheetDate?: string;
  accountingSheetRows?: AccountingSheetRow[];
  accountingSheets?: AccountingSheet[];
  accountingSheetCategories?: AccountingSheetCategory[];
  verticalLedgerCategories?: AccountingSheetCategory[];
  activeAccountingSheetId?: string;
  accountingSheetPayments?: AccountingSheetPayment[];
}

export type ProductStockMovementType = "opening" | "restock" | "sale" | "return" | "damaged" | "adjustment";

export interface ProductStockMovement {
  id: string;
  type: ProductStockMovementType;
  quantity: number;
  createdAt: string;
  note?: string;
  referenceId?: string;
  customerName?: string;
  unitCost?: number;
}

export interface ProductPriceHistoryEntry {
  id: string;
  changedAt: string;
  purchasePrice: number;
  salePrice: number;
  previousPurchasePrice?: number;
  previousSalePrice?: number;
  supplierName?: string;
  note?: string;
}

export interface Product {
  id: string;
  userId?: string;
  name: string;
  purchasePrice: number;
  salePrice: number;
  quantity: number;
  category: string;
  barcode?: string;
  imageUrl?: string;
  imageUrls?: string[]; // صور متعددة للصنف، مع إبقاء imageUrl للتوافق مع السجلات القديمة
  description?: string;
  notes?: string;
  supplierName?: string;
  supplierPhone?: string;
  location?: string;
  minStock?: number;
  wholesalePrice?: number | null;
  reorderTarget?: number | null;
  unitName?: string;
  isFavorite?: boolean;
  lastViewedAt?: string;
  priceHistory?: ProductPriceHistoryEntry[];
  stockMovements?: ProductStockMovement[];
  isDeleted?: boolean;
  deletedAt?: string;
  originalCategory?: string;
}

export interface SupplierTransactionItem {
  id: string;
  productId?: string;
  details: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  rowStyle?: SupplierLedgerRowStyle;
}

export interface SupplierLedgerRowStyle {
  fontSize?: number;
  fontColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  backgroundColor?: string;
}

export interface SupplierPaymentAllocation {
  purchaseId: string;
  amount: number;
}

export interface SupplierTransaction {
  id: string;
  type: "purchase" | "payment";
  date: string;
  amount: number;
  items?: SupplierTransactionItem[];
  allocations?: SupplierPaymentAllocation[];
  method?: string;
  reference?: string;
  notes?: string;
  rowStyle?: SupplierLedgerRowStyle;
}

export interface Supplier {
  id: string;
  userId?: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  createdAt: string;
  transactions: SupplierTransaction[];
  purchaseOrders?: PurchaseOrder[];
  ledgerBackgroundColor?: string;
  /** Full debt-ledger notebook stored only on this supplier, separate from customer invoices/payments. */
  ledgerInvoices?: Invoice[];
  ledgerPayments?: Payment[];
  accountingSheetDate?: string;
  accountingSheetRows?: AccountingSheetRow[];
  accountingSheets?: AccountingSheet[];
  accountingSheetCategories?: AccountingSheetCategory[];
  verticalLedgerCategories?: AccountingSheetCategory[];
  activeAccountingSheetId?: string;
  accountingSheetPayments?: AccountingSheetPayment[];
  isDeleted?: boolean;
}

export interface InvoiceItem {
  sheetReference?: { id: string; amount: number; includedIds: string[]; placement?: "summary" | "items" };
  unitCost?: number; // Historical purchase cost captured when the item is sold.
  singleUnitPrice?: number; // Optional single-item price recorded in the vertical debt statement.
  id: string;
  details: string; // Product name or custom detail
  productId?: string; // Optional reference to standard product
  quantity: number;
  unitPrice: number;
  total: number;
  isSeparator?: boolean; // When true, represents a separator/calculation block
  paidAmount?: number; // Amount paid/received for this separator block
  subtotal?: number; // Auto-calculated subtotal of items before this separator
  remainingAmount?: number; // Auto-calculated remaining (subtotal - paidAmount)
  paidDate?: string; // تاريخ السداد / الاستلام (مثال: 2026-09-09)
  paidTime?: string; // وقت وساعة السداد (مثال: 11:30 صباحاً)
  paidDay?: string; // يوم السداد (مثال: الأربعاء)
  paidNote?: string; // ملاحظات الواصل / طريقة الدفع
  deliveryDate?: string; // تاريخ التوصيل
  deliveryTime?: string; // وقت وساعة التوصيل
  deliveryNotes?: string; // تفاصيل التسليم والتوصيل
  isPaymentRow?: boolean;
  isRemainingRow?: boolean;
  pageNumber?: number; // رقم الصفحة في دفتر وكشف الديون (A4 Page 1, Page 2...)
  isLoggedDebt?: boolean; // هل تم تسجيل إضافة هذا البند في سجل التغييرات
  isLoggedPaid?: boolean; // هل تم تسجيل إضافة هذا الواصل في سجل التغييرات
  [key: string]: any; // To support custom columns!
}

export interface InvoiceInstallment {
  id: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  status: "due" | "partial" | "paid";
}

export interface Invoice {
  invoiceExtras?: AccountingInvoiceExtras;
  /** Sales-invoice design captured at issue time. Older invoices are never backfilled. */
  printSnapshot?: import("./studio/invoiceDesign").InvoicePrintSnapshot | null;
  pos?: import("./lib/pos").Ticket;
  posAdjustments?: import("./lib/pos").Adjustment[];
  repeatPlan?: { first: string; frequency: "weekly" | "monthly"; active: boolean };
  repeatSource?: string;
  repeatDate?: string;
  salePriceMode?: "retail" | "wholesale";
  id: string;
  userId?: string;
  invoiceNumber: string;
  displayName?: string;
  verticalCategoryId?: string;
  isPinned?: boolean;
  isFavorite?: boolean;
  date: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  items: InvoiceItem[];
  grandTotal: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate?: string; // تاريخ استحقاق السداد (مثال: 2026-07-15)
  /** Optional payment plan; each payment keeps an explicit due date and balance. */
  installments?: InvoiceInstallment[];
  initialPaymentMethod?: string;
  /** Stock was already moved by an order fulfillment; do not deduct it again on invoicing. */
  inventoryDeductedByOrder?: boolean;
  sourceSalesOrderId?: string;
  notes?: string;
  employeeName?: string;
  signature?: string;
  createdAt: string;
  columns?: { id: string; label: string; type: string; width?: string }[];
  pageCount?: number; // عدد صفحات وصل الدين (A4 Pages Count)
  isDeleted?: boolean;
  deletedAt?: string;
}

export interface Payment {
  id: string;
  userId?: string;
  customerId: string;
  customerName: string;
  amount: number;
  date: string;
  method: string; // نقدي, تحويل بنكي, شيك, مدى, إلخ
  notes?: string;
  invoiceId?: string; // Optional link to an invoice
  createdAt: string;
  isDeleted?: boolean;
  deletedAt?: string;
}

export type Folder = CustomerFolder;

export type BusinessType =
  | "general_trade"
  | "pharmacy"
  | "clothing"
  | "perfumes"
  | "furniture"
  | "mobile_electronics";

/** App areas that have working screens and may be shown in navigation. */
export type AppModule =
  | "sales" | "customers" | "receivables" | "inventory" | "suppliers"
  | "finance" | "reports" | "activityLog" | "assistant" | "downloads" | "notes";

/** Versioned, optional business setup; older accounts need no data migration. */
export interface BusinessSetup {
  version: 1;
  completed?: boolean;
  adaptiveOperations?: boolean;
  templateIds?: string[];
  customActivity?: string;
  deliveryModes?: string[];
  contactEmail?: string;
  taxNumber?: string;
  businessTypes: string[];
  salesModes: string[];
  salesChannels: string[];
  workModels: string[];
  premisesTypes: string[];
  operationalNeeds: string[];
  enabledModules: AppModule[];
  location?: {
    region1?: string;
    region2?: string;
    region3?: string;
    postalCode?: string;
    registrationNumber?: string;
    countryName?: string;
    regionLabels?: { region1: string; region2: string; region3: string };
  };
  language?: string;
  dateFormat?: string;
  numberStyle?: "western" | "arabic";
  textDirection?: "rtl" | "ltr";
}

export interface SystemSettings {
  documentTemplates?: import("./lib/documentTemplates").DocumentTemplateSettings;
  customerOptions?:import("./lib/clientAccounts").ClientOptions;
  salesDefaults?: { method: string; note: string };
  userId?: string;
  mainSectionsFontSize?: number;
  companyName: string;
  companyPhone: string;
  companyAddress: string;
  companyDescription?: string;
  currency: string;
  /** Country selected for this business profile (ISO 3166-1 alpha-2). */
  businessCountry?: string;
  /** Primary industry profile selected for this business. */
  businessType?: BusinessType;
  businessSetup?: BusinessSetup;
  logoUrl?: string;
  stampUrl?: string;
  signaturePlaceholder?: string;
}

export type ChangeLogActionType =
  | "إضافة دين"
  | "تعديل دين"
  | "حذف دين"
  | "إضافة واصل"
  | "حذف واصل"
  | "تعديل واصل"
  | "استرجاع عملية";

export interface CustomerChangeLogItem {
  id: string;
  userId?: string;
  customerId: string;
  invoiceId?: string;
  actionType: ChangeLogActionType;
  details: string; // مثال: "نايلون — 25,000 د.ع" أو "55,000 د.ع"
  rawAmount?: number;
  itemName?: string;
  timestamp: string; // ISO string
  formattedDateTime: string; // مثال: "15/09/2026 — 10:30"
  targetItemId?: string; // معرف الصف أو الفاصلة لتسهيل الاسترجاع
  location?: number | string; // تسلسل الصف داخل ورقة الحساب وقت تسجيل الحركة
  previousState?: any; // البيانات السابقة لإتاحة الاسترجاع الدقيق
}

export interface CloudBackupItem {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  stats: string;
  payloadJson: string;
}

export type NotificationCategory =
  | "debts"          // الديون
  | "payments"       // الدفعات
  | "due_debts"      // المستحقات والمتأخرات
  | "backup"         // النسخ الاحتياطي
  | "account"        // الحساب والأمان
  | "system_updates" // تحديثات التطبيق
  | "general";       // عامة

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: NotificationCategory;
  isRead: boolean;
  createdAt: string; // ISO string
  data?: Record<string, any>;
}
