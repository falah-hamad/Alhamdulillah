import React, { useEffect, useMemo, useState } from "react";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, GripVertical, SlidersHorizontal, X } from "lucide-react";
import type { Customer, CustomerChangeLogItem, CustomerFolder, Invoice, Payment, Product, Supplier } from "../types";
import {invoicePaper} from "../lib/invoicePaper";
import { getCustomerAccountingSheets } from "../lib/accountingSheets";
import { formatThousands } from "../utils/numberFormatting";
import { useAuth } from "../contexts/AuthContext";

type EventKind = "sale" | "payment" | "customerAdded";
type SortKey = "none" | "person" | "address" | "product" | "quantity" | "amount" | "remainingAmount" | "source" | "sequence";
type SortRule = { key: SortKey; direction: "asc" | "desc"; show: boolean };
type ActivityFilters = { kind: "all" | EventKind; from: string; to: string; person: string; address: string; product: string; amountMin: string; amountMax: string };
type ActivityColumnId = "timestamp" | "kind" | "person" | "address" | "product" | "quantity" | "amount" | "remaining" | "source" | "sequence";
const sortFields: { key: SortKey; label: string }[] = [
  { key: "none", label: "بدون فرز" }, { key: "person", label: "اسم العميل" }, { key: "address", label: "العنوان" }, { key: "product", label: "اسم البضاعة" },
  { key: "quantity", label: "الكمية" }, { key: "amount", label: "المبلغ" }, { key: "remainingAmount", label: "المتبقي" },
  { key: "source", label: "الكشف / القائمة" }, { key: "sequence", label: "تسلسل الصنف" },
];
const activityColumns: { id: ActivityColumnId; label: string }[] = [
  { id: "timestamp", label: "الطابع الزمني" }, { id: "kind", label: "نوع الحركة" }, { id: "person", label: "اسم العميل" },
  { id: "address", label: "العنوان" }, { id: "product", label: "اسم البضاعة" }, { id: "quantity", label: "الكمية" },
  { id: "amount", label: "المبلغ" }, { id: "remaining", label: "المتبقي" }, { id: "source", label: "الكشف / القائمة" },
  { id: "sequence", label: "تسلسل الصنف" },
];
type ActivitySettings = {
  filters: ActivityFilters;
  collapsedDays: string[];
  filterPanelOpen: boolean;
  sortRules: SortRule[];
  sortPanelOpen: boolean;
  columnsPanelOpen: boolean;
  columnOrder: ActivityColumnId[];
  visibleColumns: ActivityColumnId[];
};
const defaultActivityFilters = (): ActivityFilters => ({
  kind: "all", from: "", to: "", person: "", address: "", product: "", amountMin: "", amountMax: "",
});
const defaultActivitySortRules = (): SortRule[] => [{ key: "none", direction: "desc", show: false }];
const defaultActivityColumns = (): ActivityColumnId[] => activityColumns.map(column => column.id);
const activitySettingsKey = (userId?: string | null) =>
  userId ? "acc_u_" + userId + "_activity_log_settings" : "acc_guest_activity_log_settings";
function readActivitySettings(key: string): ActivitySettings {
  const fallback: ActivitySettings = {
    filters: defaultActivityFilters(), collapsedDays: [], filterPanelOpen: false, sortRules: defaultActivitySortRules(),
    sortPanelOpen: false, columnsPanelOpen: false, columnOrder: defaultActivityColumns(), visibleColumns: defaultActivityColumns(),
  };
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const saved = JSON.parse(raw) as Partial<ActivitySettings>;
    const savedFilters = saved.filters;
    const collapsedDays = Array.isArray(saved.collapsedDays)
      ? saved.collapsedDays.filter((day): day is string => typeof day === "string")
      : [];
    const filters: ActivityFilters = {
      kind: savedFilters?.kind === "sale" || savedFilters?.kind === "payment" || savedFilters?.kind === "customerAdded" ? savedFilters.kind : "all",
      from: typeof savedFilters?.from === "string" ? savedFilters.from : "",
      to: typeof savedFilters?.to === "string" ? savedFilters.to : "",
      person: typeof savedFilters?.person === "string" ? savedFilters.person : "",
      address: typeof savedFilters?.address === "string" ? savedFilters.address : "",
      product: typeof savedFilters?.product === "string" ? savedFilters.product : "",
      amountMin: typeof savedFilters?.amountMin === "string" ? savedFilters.amountMin : "",
      amountMax: typeof savedFilters?.amountMax === "string" ? savedFilters.amountMax : "",
    };
    const allowedSort = (value: unknown): value is SortKey =>
      typeof value === "string" && sortFields.some(field => field.key === value);
    const sortRules = Array.isArray(saved.sortRules)
      ? saved.sortRules.filter((rule): rule is SortRule =>
          !!rule && allowedSort((rule as SortRule).key)
          && ((rule as SortRule).direction === "asc" || (rule as SortRule).direction === "desc")
          && typeof (rule as SortRule).show === "boolean")
      : fallback.sortRules;
    const allowedColumn = (value: unknown): value is ActivityColumnId =>
      typeof value === "string" && activityColumns.some(column => column.id === value);
    const savedOrder = Array.isArray(saved.columnOrder) ? saved.columnOrder.filter(allowedColumn) : [];
    const columnOrder = [...new Set<ActivityColumnId>(savedOrder), ...defaultActivityColumns().filter(id => !savedOrder.includes(id))];
    const savedVisible = Array.isArray(saved.visibleColumns) ? saved.visibleColumns.filter(allowedColumn) : defaultActivityColumns();
    return {
      filters,
      collapsedDays,
      filterPanelOpen: typeof saved.filterPanelOpen === "boolean" ? saved.filterPanelOpen : false,
      sortRules,
      sortPanelOpen: typeof saved.sortPanelOpen === "boolean" ? saved.sortPanelOpen : false,
      columnsPanelOpen: typeof saved.columnsPanelOpen === "boolean" ? saved.columnsPanelOpen : false,
      columnOrder,
      visibleColumns: savedVisible.length ? [...new Set(savedVisible)] : defaultActivityColumns(),
    };
  } catch {
    return fallback;
  }
}

const activitySortValue = (event: LogEvent, key: SortKey): string | number | null => {
  switch (key) {
    case "person": return event.person;
    case "address": return event.address;
    case "product": return event.product;
    case "quantity": return event.quantity;
    case "amount": return event.amount;
    case "remainingAmount": return event.remainingAmount;
    case "source": return event.source;
    case "sequence": return event.sequence;
    default: return "";
  }
};
type LogEvent = {
  id: string;
  kind: EventKind;
  timestamp: string;
  person: string;
  address: string;
  product: string;
  quantity: number | null;
  amount: number | null;
  capitalCost: number | null;
  remainingAmount: number | null;
  source: string;
  sequence: number;
};
type Props = {
  customers: Customer[];
  folders: CustomerFolder[];
  products: Product[];
  invoices: Invoice[];
  archivedInvoices?: Invoice[];
  payments: Payment[];
  changeLogs?: CustomerChangeLogItem[];
  suppliers: Supplier[];
  currency: string;
};

const kindLabels: Record<EventKind, string> = { sale: "بيع", payment: "تسديد", customerAdded: "إضافة عميل جديد" };
const num = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;
const resolveCustomerName = (primary?: string | null, fallback?: string | null) => {
  const isName = (value?: string | null) => {
    const candidate = String(value || "").trim();
    return !!candidate && !/^(?:\\.+|…+|·+|[-–—]+)$/u.test(candidate);
  };
  if (isName(primary)) return String(primary).trim();
  if (isName(fallback)) return String(fallback).trim();
  return "عميل";
};
const dayKey = (value: string) => {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }
  const match = value.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  return match ? match[3] + "-" + match[2].padStart(2, "0") + "-" + match[1].padStart(2, "0") : value.slice(0, 10);
};
const saleRow = (item: Invoice["items"][number]) => !item.isSeparator && !item.isPaymentRow && !item.isRemainingRow;

export default function ActivityLogView({ customers, products, invoices, archivedInvoices = [], payments, changeLogs = [], currency }: Props) {
  const { currentUser } = useAuth();
  const settingsKey = activitySettingsKey(currentUser?.uid);
  const [initialSettings] = useState<ActivitySettings>(() => readActivitySettings(settingsKey));
  const [loadedSettingsKey, setLoadedSettingsKey] = useState(settingsKey);
  const [collapsedDays, setCollapsedDays] = useState<Set<string>>(() => new Set(initialSettings.collapsedDays));
  const [filters, setFilters] = useState<ActivityFilters>(() => initialSettings.filters);
  const [filterPanelOpen, setFilterPanelOpen] = useState(() => initialSettings.filterPanelOpen);
  const [sortRules, setSortRules] = useState<SortRule[]>(() => initialSettings.sortRules);
  const [sortPanelOpen, setSortPanelOpen] = useState(() => initialSettings.sortPanelOpen);
  const [columnsPanelOpen, setColumnsPanelOpen] = useState(() => initialSettings.columnsPanelOpen);
  const [draggedColumnId, setDraggedColumnId] = useState<ActivityColumnId | null>(null);
  const [columnOrder, setColumnOrder] = useState<ActivityColumnId[]>(() => initialSettings.columnOrder);
  const [visibleColumns, setVisibleColumns] = useState<ActivityColumnId[]>(() => initialSettings.visibleColumns);

  useEffect(() => {
    const saved = readActivitySettings(settingsKey);
    setFilters(saved.filters);
    setCollapsedDays(new Set(saved.collapsedDays));
    setFilterPanelOpen(saved.filterPanelOpen);
    setSortRules(saved.sortRules);
    setSortPanelOpen(saved.sortPanelOpen);
    setColumnsPanelOpen(saved.columnsPanelOpen);
    setColumnOrder(saved.columnOrder);
    setVisibleColumns(saved.visibleColumns);
    setLoadedSettingsKey(settingsKey);
  }, [settingsKey]);

  useEffect(() => {
    if (loadedSettingsKey !== settingsKey) return;
    try {
      localStorage.setItem(settingsKey, JSON.stringify({
        filters, collapsedDays: Array.from(collapsedDays), filterPanelOpen, sortRules, sortPanelOpen, columnsPanelOpen, columnOrder, visibleColumns,
      }));
    } catch {}
  }, [filters, collapsedDays, filterPanelOpen, sortRules, sortPanelOpen, columnsPanelOpen, columnOrder, visibleColumns, settingsKey, loadedSettingsKey]);
  const customerById = useMemo(() => new Map(customers.map(customer => [customer.id, customer])), [customers]);
  const productById = useMemo(() => new Map(products.map(product => [product.id, product])), [products]);
  const invoiceById = useMemo(() => new Map(invoices.map(invoice => [invoice.id, invoice])), [invoices]);

  const events = useMemo<LogEvent[]>(() => {
    const saleEvents: LogEvent[] = [];
    const paymentEvents: LogEvent[] = [];
    const customerEvents: LogEvent[] = [];
    const customerAddLogs = changeLogs.filter(log => log.actionType === "إضافة دين");
    const paymentAddLogs = changeLogs.filter(log => log.actionType === "إضافة واصل");
    const logByInvoiceItem = new Map<string, CustomerChangeLogItem>();
    customerAddLogs.forEach(log => {
      if (log.invoiceId && log.targetItemId) logByInvoiceItem.set(log.invoiceId + ":" + log.targetItemId, log);
    });
    const knownItemIds = new Set<string>();

    invoices.filter(invoice => !invoice.isDeleted).forEach(invoice => {
      const customer = customerById.get(invoice.customerId);
      (invoice.items || []).filter(saleRow).forEach((item, index) => {
        const product = item.productId ? productById.get(item.productId) : undefined;
        knownItemIds.add(item.id);
        const addedLog = logByInvoiceItem.get(invoice.id + ":" + item.id);
        saleEvents.push({
          id: "sale-" + invoice.id + "-" + item.id,
          kind: "sale",
          timestamp: item.createdAt || addedLog?.timestamp || invoice.createdAt || invoice.date,
          person: resolveCustomerName(customer?.name, invoice.customerName),
          address: invoice.customerAddress || customer?.address || "—",
          product: item.details || product?.name || "بضاعة",
          quantity: num(item.quantity),
          amount: num(item.total || item.unitPrice),
          capitalCost: item.unitCost !== undefined && Number.isFinite(Number(item.unitCost))
            ? num(item.quantity) * Number(item.unitCost)
            : product && Number.isFinite(Number(product.purchasePrice))
              ? num(item.quantity) * Number(product.purchasePrice)
              : null,
          remainingAmount: null,
          source: invoice.displayName || (invoice.invoiceNumber ? "كشف " + invoice.invoiceNumber : "كشف حساب"),
          sequence: index + 1,
        });
      });
    });

    customers.filter(customer => !customer.isDeleted).forEach(customer => {
      getCustomerAccountingSheets(customer).forEach(sheet => {
        (sheet.rows || []).forEach((row, index) => {
          const productName = row.productId ? productById.get(row.productId)?.name : undefined;
          const productNameInRow = row.details || productName || "";
          const amount = num(row.total || row.unitPrice);
          if (row.isSeparator || (!productNameInRow.trim() && amount === 0 && num(row.quantity) === 0)) return;
          knownItemIds.add(row.id);
          const addedLog = customerAddLogs.find(log => log.customerId === customer.id && log.targetItemId === row.id);
          saleEvents.push({
            id: "accounting-sale-" + customer.id + "-" + sheet.id + "-" + row.id,
            kind: "sale",
            timestamp: row.createdAt || addedLog?.timestamp || sheet.createdAt || customer.accountingSheetDate || customer.createdAt,
            person: resolveCustomerName(customer.name),
            address: customer.address || "—",
            product: productNameInRow || "بضاعة",
            quantity: num(row.quantity),
            amount,
            capitalCost: row.unitCost !== undefined && Number.isFinite(Number(row.unitCost))
              ? num(row.quantity) * Number(row.unitCost)
              : null,
            remainingAmount: null,
            source: sheet.name || "القائمة الحسابية",
            sequence: index + 1,
          });
        });
      });
    });

    const linkedPayments = new Map<string, Payment[]>();
    payments.filter(payment => !payment.isDeleted && payment.invoiceId).forEach(payment => {
      const list = linkedPayments.get(payment.invoiceId!) || [];
      list.push(payment);
      linkedPayments.set(payment.invoiceId!, list);
    });
    const remainingAfterPayment = new Map<string, number>();
    linkedPayments.forEach((invoicePayments, invoiceId) => {
      const invoice = invoiceById.get(invoiceId);
      if (!invoice) return;
      const recordedPayments = invoicePayments.reduce((sum, payment) => sum + num(payment.amount), 0);
      const initialPaidAmount = Math.max(0, num(invoice.paidAmount) - recordedPayments);
      let remaining = Math.max(0, num(invoice.grandTotal) - initialPaidAmount);
      [...invoicePayments].sort((a, b) => Date.parse(a.createdAt || a.date) - Date.parse(b.createdAt || b.date)).forEach(payment => {
        remaining = Math.max(0, remaining - num(payment.amount));
        remainingAfterPayment.set(payment.id, remaining);
      });
    });

    payments.filter(payment => !payment.isDeleted).forEach(payment => {
      const customer = customerById.get(payment.customerId);
      const invoice = payment.invoiceId ? invoiceById.get(payment.invoiceId) : undefined;
      paymentEvents.push({
        id: "payment-" + payment.id,
        kind: "payment",
        timestamp: payment.createdAt || payment.date,
        person: resolveCustomerName(customer?.name, payment.customerName),
        address: customer?.address || "—",
        product: "—",
        quantity: null,
        amount: num(payment.amount),
        capitalCost: null,
        remainingAmount: remainingAfterPayment.get(payment.id) ?? null,
        source: invoice?.displayName || (invoice?.invoiceNumber ? "كشف " + invoice.invoiceNumber : "سجل الديون"),
        sequence: 0,
      });
    });

    paymentAddLogs.forEach(log => {
      const customer = customerById.get(log.customerId);
      const duplicate = paymentEvents.some(event =>
        event.person === (customer?.name || "عميل")
        && event.amount === num(log.rawAmount)
        && dayKey(event.timestamp) === dayKey(log.timestamp)
        && (!log.invoiceId || event.source === (invoiceById.get(log.invoiceId)?.displayName || (invoiceById.get(log.invoiceId)?.invoiceNumber ? "كشف " + invoiceById.get(log.invoiceId)?.invoiceNumber : "سجل الديون")))
      );
      if (duplicate) return;
      const invoice = log.invoiceId ? invoiceById.get(log.invoiceId) : undefined;
      paymentEvents.push({
        id: "payment-log-" + log.id,
        kind: "payment",
        timestamp: log.timestamp,
        person: resolveCustomerName(customer?.name),
        address: customer?.address || "—",
        product: "—",
        quantity: null,
        amount: num(log.rawAmount),
        capitalCost: null,
        remainingAmount: null,
        source: invoice?.displayName || (invoice?.invoiceNumber ? "كشف " + invoice.invoiceNumber : "كشف الحساب"),
        sequence: 0,
      });
    });

    customerAddLogs.forEach(log => {
      if (log.targetItemId && knownItemIds.has(log.targetItemId)) return;
      const customer = customerById.get(log.customerId);
      const previousRow = log.previousState as { details?: string; quantity?: number; total?: number; unitPrice?: number; unitCost?: number; productId?: string } | undefined;
      const product = previousRow?.productId ? productById.get(previousRow.productId) : undefined;
      saleEvents.push({
        id: "sale-log-" + log.id,
        kind: "sale",
        timestamp: log.timestamp,
        person: resolveCustomerName(customer?.name),
        address: customer?.address || "—",
        product: log.itemName || previousRow?.details || product?.name || "بضاعة",
        quantity: previousRow?.quantity == null ? null : num(previousRow.quantity),
        amount: num(log.rawAmount),
        capitalCost: previousRow?.unitCost == null ? null : num(previousRow.quantity) * num(previousRow.unitCost),
        remainingAmount: null,
        source: log.invoiceId
          ? invoiceById.get(log.invoiceId)?.displayName || "كشف حساب"
          : "القائمة الحسابية",
        sequence: Number(log.location) || 0,
      });
    });

    customers.filter(customer => !customer.isDeleted).forEach(customer => {
      if (!customer.createdAt) return;
      customerEvents.push({
        id: "customer-added-" + customer.id,
        kind: "customerAdded",
        timestamp: customer.createdAt,
        person: resolveCustomerName(customer.name),
        address: customer.address || "—",
        product: "—",
        quantity: null,
        amount: null,
        capitalCost: null,
        remainingAmount: null,
        source: "بيانات العملاء",
        sequence: 0,
      });
    });

    const ordered = [...saleEvents, ...paymentEvents, ...customerEvents]
      .filter(event => !!event.timestamp)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    const sequenceByDate = new Map<string, number>();
    return ordered.map(event => {
      const date = dayKey(event.timestamp);
      const sequence = (sequenceByDate.get(date) || 0) + 1;
      sequenceByDate.set(date, sequence);
      return { ...event, sequence };
    }).reverse();
  }, [changeLogs, customerById, customers, invoiceById, invoices, payments, productById]);

  const filteredEvents = useMemo(() => {
    const personNeedle = filters.person.trim().toLocaleLowerCase();
    const addressNeedle = filters.address.trim().toLocaleLowerCase();
    const productNeedle = filters.product.trim().toLocaleLowerCase();
    const minimum = filters.amountMin === "" ? null : Number(filters.amountMin);
    const maximum = filters.amountMax === "" ? null : Number(filters.amountMax);
    return events.filter(event => {
      const date = dayKey(event.timestamp);
      if (filters.kind !== "all" && event.kind !== filters.kind) return false;
      if (filters.from && date < filters.from) return false;
      if (filters.to && date > filters.to) return false;
      if (personNeedle && !event.person.toLocaleLowerCase().includes(personNeedle)) return false;
      if (addressNeedle && !event.address.toLocaleLowerCase().includes(addressNeedle)) return false;
      if (productNeedle && !event.product.toLocaleLowerCase().includes(productNeedle)) return false;
      if (minimum !== null && Number.isFinite(minimum) && (event.amount === null || event.amount < minimum)) return false;
      if (maximum !== null && Number.isFinite(maximum) && (event.amount === null || event.amount > maximum)) return false;
      return true;
    });
  }, [events, filters]);

  const activeSortRules = sortRules.filter(rule => rule.key !== "none");
  const separatorRules = activeSortRules.filter(rule => rule.show);
  const sortedEvents = useMemo(() => {
    const indexed = filteredEvents.map((event, index) => ({ event, index }));
    indexed.sort((a, b) => {
      for (const rule of activeSortRules) {
        const av = activitySortValue(a.event, rule.key);
        const bv = activitySortValue(b.event, rule.key);
        if (av === null && bv === null) continue;
        if (av === null) return 1;
        if (bv === null) return -1;
        const delta = typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), "ar", { numeric: true, sensitivity: "base" });
        if (delta) return rule.direction === "asc" ? delta : -delta;
      }
      return a.index - b.index;
    });
    return indexed.map(item => item.event);
  }, [filteredEvents, activeSortRules]);

  const dailyGroups = useMemo(() => {
    const groups = new Map<string, { sales: LogEvent[]; payments: LogEvent[]; customers: LogEvent[] }>();
    sortedEvents.forEach(event => {
      const date = dayKey(event.timestamp);
      if (!groups.has(date)) groups.set(date, { sales: [], payments: [], customers: [] });
      const group = groups.get(date)!;
      if (event.kind === "sale") group.sales.push(event);
      else if (event.kind === "payment") group.payments.push(event);
      else group.customers.push(event);
    });
    return Array.from(groups.entries())
      .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
      .map(([date, group]) => ({
        date,
        ...group,
        totalQuantity: group.sales.reduce((sum, event) => sum + (event.quantity ?? 0), 0),
        totalSaleAmount: group.sales.reduce((sum, event) => sum + (event.amount ?? 0), 0),
        totalPaymentAmount: group.payments.reduce((sum, event) => sum + (event.amount ?? 0), 0),
        totalCapitalCost: group.sales.reduce((sum, event) => sum + (event.capitalCost ?? 0), 0),
        hasMissingCapitalCost: group.sales.some(event => event.capitalCost === null),
      }));
  }, [sortedEvents]);

  const formatDate = (key: string) => {
    const parts = key.split("-");
    return parts.length === 3 ? parts[0] + "/" + parts[1] + "/" + parts[2] : key || "تاريخ غير محدد";
  };
  const formatTimestamp = (value: string) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value || "—";
    return date.toLocaleDateString("ar-IQ", { weekday: "long" }) + " — " +
      date.toLocaleTimeString("ar-IQ", { hour: "numeric", minute: "2-digit" }) + " — " +
      formatDate(dayKey(value));
  };
  const money = (value: number | null) => value === null ? "—" : formatThousands(value) + " " + currency;
  const wrapAfterSevenWords = (value: string) => {
    const words = value.trim().split(/\s+/).filter(Boolean);
    if (words.length <= 7) return value;
    return words.map((word, index) => (
      <React.Fragment key={index}>
        {index > 0 && (index % 7 === 0 ? <br /> : " ")}
        {word}
      </React.Fragment>
    ));
  };
  const tableClass = "w-max min-w-full border-separate border-spacing-x-1 border-spacing-y-2 text-right text-xs sm:text-sm";
  const headClass = "border border-[#c4d0dc] bg-[#dbe5ef] px-2 py-2.5 font-extrabold text-[#34495e] first:rounded-r-lg last:rounded-l-lg";
  const cellClass = "border-y border-slate-200 bg-white px-2 py-2 text-slate-700 align-top first:border-r first:rounded-r-lg last:border-l last:rounded-l-lg";
  const visibleColumnOrder = columnOrder.filter(id => visibleColumns.includes(id));
  const moveColumn = (id: ActivityColumnId, direction: -1 | 1) => setColumnOrder(old => {
    const index = old.indexOf(id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= old.length) return old;
    const next = [...old];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    return next;
  });
  const updateSortRule = (index: number, patch: Partial<SortRule>) =>
    setSortRules(old => old.map((rule, i) => i === index ? { ...rule, ...patch } : rule));
  const sortValueLabel = (event: LogEvent, key: SortKey) => {
    const value = activitySortValue(event, key);
    if (key === "amount" || key === "remainingAmount") return money(value as number | null);
    if (key === "quantity" || key === "sequence") return value === null ? "—" : Number(value).toLocaleString("en-US");
    return value === null || value === "" ? "—" : String(value);
  };
  const renderCell = (event: LogEvent, column: ActivityColumnId) => {
    switch (column) {
      case "timestamp": return formatTimestamp(event.timestamp);
      case "kind": return kindLabels[event.kind];
      case "person": return wrapAfterSevenWords(event.person);
      case "address": return wrapAfterSevenWords(event.address);
      case "product": return wrapAfterSevenWords(event.product);
      case "quantity": return event.quantity === null ? "—" : event.quantity.toLocaleString("en-US");
      case "amount": return money(event.amount);
      case "remaining": return money(event.remainingAmount);
      case "source": return wrapAfterSevenWords(event.source);
      case "sequence": return event.sequence.toLocaleString("en-US");
    }
  };
  const renderTable = (kind: EventKind, rows: LogEvent[]) => {
    const isSale = kind === "sale";
    const isPayment = kind === "payment";
    const columns = visibleColumnOrder.filter(column => {
      if (isSale) return column !== "remaining";
      if (isPayment) return column !== "product" && column !== "quantity";
      return column !== "product" && column !== "quantity" && column !== "amount" && column !== "remaining";
    });
    const signature = (event: LogEvent) => JSON.stringify(separatorRules.map(rule => activitySortValue(event, rule.key)));
    return (
      <div className="overflow-x-auto overscroll-x-contain" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}>
        <table className={tableClass}>
          <thead>
            {separatorRules.length === 0 && <tr>{columns.map(column => (
              <th key={column} className={headClass}>
                {column === "amount" && isPayment ? "المبلغ المسدد" : activityColumns.find(item => item.id === column)?.label}
              </th>
            ))}</tr>}
          </thead>
          <tbody>
            {rows.length ? rows.map((event, index) => {
              const showSeparator = separatorRules.length > 0 && (index === 0 || signature(event) !== signature(rows[index - 1]));
              return <React.Fragment key={event.id}>
                {showSeparator && <tr>
                  <td colSpan={columns.length} className="border border-[#e6c3c8] bg-[#f3dadd] px-3 py-3 text-center text-[13px] sm:text-[15px] font-black text-[#75414a] whitespace-normal leading-snug rounded-xl shadow-sm">
                    {separatorRules.map(rule => sortValueLabel(event, rule.key)).filter(value => value && value !== "—").join(" — ")}
                  </td>
                </tr>}
                {showSeparator && <tr className="bg-blue-200">
                  {columns.map(column => (
                    <th key={column} className={headClass}>
                      {column === "amount" && isPayment ? "المبلغ المسدد" : activityColumns.find(item => item.id === column)?.label}
                    </th>
                  ))}
                </tr>}
                <tr className="bg-white">
                  {columns.map(column => <td key={column} className={cellClass}>{renderCell(event, column)}</td>)}
                </tr>
              </React.Fragment>;
            }) : (
              <tr><td colSpan={Math.max(1, columns.length)} className="border border-slate-300 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
                لا توجد حركات {kindLabels[kind]} مطابقة لشروط التصفية في هذا التاريخ.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const saleTotal = filteredEvents.filter(event => event.kind === "sale").reduce((sum, event) => sum + (event.amount ?? 0), 0);
  const paymentTotal = filteredEvents.filter(event => event.kind === "payment").reduce((sum, event) => sum + (event.amount ?? 0), 0);
  const activeFilterCount = Object.values(filters).filter(value => value !== "" && value !== "all").length;
  const setTextFilter = (key: "person" | "address" | "product" | "from" | "to" | "amountMin" | "amountMax", value: string) =>
    setFilters(old => ({ ...old, [key]: value }));

  if (loadedSettingsKey !== settingsKey) {
    return (
      <section dir="rtl" className="p-3 sm:p-5">
        <div role="status" aria-live="polite" className="rounded-xl border border-slate-200 bg-white p-4 text-center text-sm text-slate-500">
          جارٍ استعادة إعدادات سجل الحركات…
        </div>
      </section>
    );
  }

  // Deleted movements are retained with the same atomic invoice mutation, not
  // shown to the customer or counted as new sales/debt. Display evidence here.
  const auditSheets=[
    ...customers.flatMap(c=>getCustomerAccountingSheets(c).map(sheet=>({customer:c.name,sheet,proof:undefined}))),
    ...customers.flatMap(c=>(c.deletedAccountingSheets||[]).map(({sheet,proof})=>({customer:c.name,sheet,proof}))),
    ...invoices.map(i=>({customer:i.customerName,sheet:invoicePaper(i),proof:undefined})),
    ...archivedInvoices.filter(i=>i.deletionProof).map(i=>({customer:i.customerName,sheet:invoicePaper(i),proof:i.deletionProof}))
  ];
  const deletedMovements=auditSheets.flatMap(({customer,sheet})=>(sheet.invoiceMovements||[]).flatMap(b=>[
    ...b.steps.filter(s=>s.cancelled).map(s=>({id:s.id,customer,invoice:sheet.name,name:s.name,original:s.delta,proof:s.cancelled!})),
    ...(b.cancelled&&b.archivedReturn?[{id:b.id,customer,invoice:sheet.name,name:"مرتجع",original:-b.archivedReturn.amount,proof:b.cancelled}]:[])
  ])).sort((a,b)=>b.proof.at.localeCompare(a.proof.at));
  const deletedInvoices=auditSheets.filter(s=>s.proof).sort((a,b)=>b.proof!.at.localeCompare(a.proof!.at));
  return (
    <section dir="rtl" className="space-y-4 p-3 sm:p-5">
      {(deletedMovements.length>0||deletedInvoices.length>0)&&<details className="rounded-2xl border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer font-bold text-slate-800">سجل الحذف الإداري ({deletedMovements.length+deletedInvoices.length})</summary>
        <p className="text-xs text-slate-500 mt-2">إثبات المراجعة فقط. هذه العمليات ليست ضمن رصيد العميل أو سجل الفاتورة الحالي.</p>
        <div className="mt-3 space-y-2">{deletedMovements.map(x=><details key={x.id} className="rounded-lg border p-2 text-sm"><summary className="cursor-pointer font-bold">{x.customer} · {x.invoice} · {x.name}</summary><p>تاريخ الحذف: {x.proof.at.slice(0,10)} · {x.proof.reason}</p><p>فرق الحركة: {formatThousands(x.original)} · عكس الأثر: {formatThousands(x.proof.delta)} {currency}</p>{x.proof.stock.map(p=><p key={p.productId}>المخزون: {p.name} {p.quantity>0?"+":""}{p.quantity}</p>)}</details>)}</div>
        <div className="mt-3 space-y-2">{deletedInvoices.map(({customer,sheet,proof})=><details key={proof!.id} className="rounded-lg border p-2 text-sm"><summary className="cursor-pointer font-bold">فاتورة محذوفة · {customer} · {sheet.name}</summary><p>{proof!.at.slice(0,10)} · {proof!.reason} · {formatThousands(proof!.total)} {currency}</p>{sheet.rows.filter(r=>!r.isSeparator).map(r=><p key={r.id}>{r.details} × {r.quantity} · {formatThousands(r.total)}</p>)}{proof!.stock.map(p=><p key={p.productId}>المخزون: {p.name} +{p.quantity}</p>)}</details>)}</div>
      </details>}

      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-gradient-to-l from-blue-50 to-white p-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><Activity className="h-5 w-5" /></span>
          <div>
            <h2 className="font-extrabold text-slate-900">سجل الحركات</h2>
            <p className="mt-1 text-xs text-slate-500">عرض المبيعات والتسديدات والعملاء الجدد حسب يوم تسجيل كل حركة.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-xl bg-white px-3 py-2 text-slate-700 shadow-sm">عدد الحركات: {filteredEvents.length}{activeFilterCount > 0 && " من " + events.length}</span>
          <span className="rounded-xl bg-blue-100 px-3 py-2 text-blue-900">إجمالي البيع: {money(saleTotal)}</span>
          <span className="rounded-xl bg-emerald-100 px-3 py-2 text-emerald-900">إجمالي التسديد: {money(paymentTotal)}</span>
        </div>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-bold text-slate-700">تصفية الحركات</p>
            <p className="mt-1 text-xs text-slate-500">{activeFilterCount ? activeFilterCount + " شروط تصفية مفعّلة" : "صفِّ الحركات حسب النوع والتاريخ والعميل والبضاعة والمبلغ."}</p>
          </div>
          <button type="button" onClick={() => setFilterPanelOpen(open => !open)} aria-expanded={filterPanelOpen} aria-controls="activity-filter-options" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <SlidersHorizontal size={17}/><span>تخصيص التصفية</span><ChevronDown size={16} className="transition-transform"/>
          </button>
        </div>
        {filterPanelOpen && <div id="activity-filter-options" className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 text-xs font-semibold text-slate-600">نوع الحركة
              <select value={filters.kind} onChange={event => setFilters(old => ({ ...old, kind: event.target.value as ActivityFilters["kind"] }))} className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800">
                <option value="all">كل الحركات</option><option value="sale">بيع</option><option value="payment">تسديد</option><option value="customerAdded">إضافة عميل جديد</option>
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">اسم العميل
              <input value={filters.person} onChange={event => setTextFilter("person", event.target.value)} placeholder="ابحث باسم العميل" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">العنوان
              <input value={filters.address} onChange={event => setTextFilter("address", event.target.value)} placeholder="ابحث بالعنوان" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">اسم البضاعة
              <input value={filters.product} onChange={event => setTextFilter("product", event.target.value)} placeholder="ابحث باسم البضاعة" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">من تاريخ
              <input type="date" value={filters.from} onChange={event => setTextFilter("from", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">إلى تاريخ
              <input type="date" value={filters.to} onChange={event => setTextFilter("to", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">المبلغ من
              <input type="number" inputMode="numeric" value={filters.amountMin} onChange={event => setTextFilter("amountMin", event.target.value)} placeholder="أقل مبلغ" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
            <label className="space-y-1 text-xs font-semibold text-slate-600">المبلغ إلى
              <input type="number" inputMode="numeric" value={filters.amountMax} onChange={event => setTextFilter("amountMax", event.target.value)} placeholder="أعلى مبلغ" className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-800"/>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setFilters({ kind: "all", from: "", to: "", person: "", address: "", product: "", amountMin: "", amountMax: "" })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">إعادة ضبط التصفية</button>
          </div>
        </div>}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-sm font-bold text-slate-700">الفرز المتعدد والفواصل الموحّدة</p><p className="mt-1 text-xs text-slate-500">{activeSortRules.length} مستويات فرز فعّالة</p></div>
          <button type="button" onClick={() => setSortPanelOpen(open => !open)} aria-expanded={sortPanelOpen} aria-controls="activity-sort-options" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <SlidersHorizontal size={17}/><span>تخصيص الفرز</span><ChevronDown size={16} className="transition-transform"/>
          </button>
        </div>
        {sortPanelOpen && <div id="activity-sort-options" className="mt-3 space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-500">اختر حقل الفرز واتجاهه. يمكن إضافة أكثر من مستوى، وتظهر الفواصل عند تفعيل المربع.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sortRules.map((rule, index) => <div key={index} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs">الفرز {(["الأول", "الثاني", "الثالث", "الرابع"][index] || "رقم " + (index + 1))}</strong>
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={rule.show} onChange={event => updateSortRule(index, { show: event.target.checked })} className="h-4 w-4"/> إظهار الفاصل</label>
                  <button type="button" aria-label={"حذف الفرز " + (index + 1)} onClick={() => setSortRules(old => old.filter((_, i) => i !== index))} className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:text-red-600"><X size={15}/></button>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-xs font-semibold text-slate-600">اختيار الفرز
                  <select value={rule.key} onChange={event => updateSortRule(index, { key: event.target.value as SortKey })} className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800">
                    {sortFields.map(field => <option key={field.key} value={field.key}>{field.label}</option>)}
                  </select>
                </label>
                <label className="space-y-1 text-xs font-semibold text-slate-600">الاتجاه
                  <select value={rule.direction} onChange={event => updateSortRule(index, { direction: event.target.value as SortRule["direction"] })} className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800">
                    <option value="asc">تصاعدي ↑</option><option value="desc">تنازلي ↓</option>
                  </select>
                </label>
              </div>
            </div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setSortRules(old => [...old, { key: "none", direction: "asc", show: false }])} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700">+ إضافة فرز</button>
            <button type="button" onClick={() => setSortRules(old => old.map(rule => ({ ...rule, show: true })))} className="rounded-lg border px-3 py-2 text-xs">إظهار الكل بالفاصل</button>
            <button type="button" onClick={() => setSortRules(old => old.map(rule => ({ ...rule, show: false })))} className="rounded-lg border px-3 py-2 text-xs">إخفاء الفواصل</button>
            <button type="button" onClick={() => setSortRules([{ key: "none", direction: "desc", show: false }])} className="rounded-lg border px-3 py-2 text-xs">إعادة ضبط الفرز</button>
          </div>
        </div>}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><p className="text-sm font-bold text-slate-700">تخصيص أعمدة الجدول</p><p className="mt-1 text-xs text-slate-500">{visibleColumns.length} من {columnOrder.length} أعمدة ظاهرة</p></div>
          <button type="button" onClick={() => setColumnsPanelOpen(open => !open)} aria-expanded={columnsPanelOpen} aria-controls="activity-column-options" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <SlidersHorizontal size={17}/><span>تخصيص الأعمدة</span><ChevronDown size={16} className="transition-transform"/>
          </button>
        </div>
        {columnsPanelOpen && <div id="activity-column-options" className="mt-3 border-t border-slate-100 pt-3">
          <p className="mb-2 text-xs text-slate-500">فعّل أو أزل علامة الصح لإظهار العمود أو إخفائه، واستخدم الأسهم لترتيب الأعمدة.</p>
          <div className="flex flex-nowrap gap-2 overflow-x-auto pb-2">
            {columnOrder.map((id, index) => <div key={id} onDragOver={event => {
              event.preventDefault();
              if (!draggedColumnId || draggedColumnId === id) return;
              setColumnOrder(old => {
                const from = old.indexOf(draggedColumnId), to = old.indexOf(id);
                if (from < 0 || to < 0 || from === to) return old;
                const next = [...old];
                const [moved] = next.splice(from, 1);
                next.splice(to, 0, moved);
                return next;
              });
            }} onDrop={() => setDraggedColumnId(null)} className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-[#eef3fa] px-2 py-2">
              <button type="button" draggable aria-label={"اسحب لترتيب " + id} onDragStart={() => setDraggedColumnId(id)} onDragEnd={() => setDraggedColumnId(null)} className="cursor-grab text-slate-500 active:cursor-grabbing"><GripVertical size={17}/></button>
              <label className="flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-slate-700">
                <span>{activityColumns.find(column => column.id === id)?.label}</span>
                <input type="checkbox" checked={visibleColumns.includes(id)} disabled={visibleColumns.includes(id) && (visibleColumns.length === 1 || (["timestamp", "kind", "person", "address", "amount", "source", "sequence"] as ActivityColumnId[]).filter(column => column !== id && visibleColumns.includes(column)).length === 0)} onChange={event => setVisibleColumns(old => event.target.checked ? [...old, id] : old.filter(column => column !== id))} className="h-4 w-4"/>
              </label>
              <button type="button" aria-label={"تحريك " + id + " للأعلى"} disabled={index === 0} onClick={() => moveColumn(id, -1)} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30"><ChevronRight size={15}/></button>
              <button type="button" aria-label={"تحريك " + id + " للأسفل"} disabled={index === columnOrder.length - 1} onClick={() => moveColumn(id, 1)} className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30"><ChevronLeft size={15}/></button>
            </div>)}
          </div>
        </div>}
      </section>

      <div className="space-y-5">
        {dailyGroups.map((group, index) => {
          const [year, month] = group.date.split("-");
          const [previousYear, previousMonth] = dailyGroups[index - 1]?.date.split("-") || [];
          const startsYear = index === 0 || year !== previousYear;
          const startsMonth = startsYear || month !== previousMonth;
          const monthName = new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("ar-IQ", { month: "long" });
          return (
            <React.Fragment key={group.date}>
              {startsYear && <div className="flex items-center gap-3 py-1" aria-label={"سنة " + year}>
                <span className="h-px flex-1 bg-slate-300" />
                <span className="rounded-full border border-slate-200 bg-slate-100 px-4 py-1.5 text-sm font-extrabold tracking-wide text-slate-700">{year}</span>
                <span className="h-px flex-1 bg-slate-300" />
              </div>}
              {startsMonth && <div className="flex items-center gap-3 py-1" aria-label={"شهر " + monthName}>
                <span className="h-px flex-1 bg-emerald-200" />
                <span className="rounded-full border border-emerald-100 bg-emerald-50 px-4 py-1.5 text-sm font-bold text-emerald-800">{monthName}</span>
                <span className="h-px flex-1 bg-emerald-200" />
              </div>}
              <div className="flex items-center gap-3 py-1" aria-label={"تاريخ " + formatDate(group.date)}>
                <span className="h-px flex-1 bg-blue-200" />
                <span className="rounded-full border border-blue-100 bg-blue-50 px-4 py-1.5 text-sm font-extrabold text-slate-700 shadow-sm">
                  {formatDate(group.date)}
                </span>
                <span className="h-px flex-1 bg-blue-200" />
              </div>
              <section className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                <div className="flex w-full flex-wrap items-center justify-between gap-2 bg-[#eaf1f8] px-3 py-3 text-right text-xs font-extrabold text-slate-800 sm:px-4 sm:text-sm">
                  <span className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={collapsedDays.has(group.date) ? "فتح تفاصيل " + formatDate(group.date) : "طي تفاصيل " + formatDate(group.date)}
                      aria-expanded={!collapsedDays.has(group.date)}
                      aria-controls={`activity-day-${group.date}`}
                      onClick={() => setCollapsedDays(previous => {
                        const next = new Set(previous);
                        if (next.has(group.date)) next.delete(group.date);
                        else next.add(group.date);
                        return next;
                      })}
                      className="rounded-full border border-slate-300 bg-white p-1.5 text-slate-600 shadow-sm transition-colors hover:bg-slate-50"
                    >
                      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${collapsedDays.has(group.date) ? "-rotate-90" : "rotate-0"}`} />
                    </button>
                    <span className="rounded-full bg-blue-100 px-3 py-1 text-blue-900">بيع</span>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-900">تسديد</span>
                    <span className="rounded-full bg-violet-100 px-3 py-1 text-violet-900">عميل جديد</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs">
                    <span className="rounded-full bg-white/80 px-2.5 py-1 text-slate-700">الحركات: {(group.sales.length + group.payments.length + group.customers.length).toLocaleString("en-US")}</span>
                    <span className="rounded-full bg-blue-100 px-2.5 py-1 text-blue-900">بيع: {group.sales.length.toLocaleString("en-US")}</span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-900">تسديد: {group.payments.length.toLocaleString("en-US")}</span>
                    <span className="rounded-full bg-violet-100 px-2.5 py-1 text-violet-900">عملاء جدد: {group.customers.length.toLocaleString("en-US")}</span>
                  </span>
                </div>

            {!collapsedDays.has(group.date) && <div id={`activity-day-${group.date}`} className="space-y-4 p-2 sm:p-3">
              <section className="overflow-hidden border border-slate-300">
                <div className="flex flex-wrap justify-center gap-2 border-b border-slate-200 bg-slate-50 px-2 py-2 text-[11px] font-semibold text-slate-700 sm:text-xs">
                  <span className="rounded-lg bg-white px-2.5 py-1.5">إجمالي عدد البضائع: {group.totalQuantity.toLocaleString("en-US")}</span>
                  <span className="rounded-lg bg-white px-2.5 py-1.5">إجمالي رأس المال: {group.hasMissingCapitalCost ? "—" : money(group.totalCapitalCost)}</span>
                  <span className="rounded-lg bg-white px-2.5 py-1.5">إجمالي مبلغ البيع: {money(group.totalSaleAmount)}</span>
                  <span className="rounded-lg bg-white px-2.5 py-1.5">إجمالي مبلغ الربح: {group.hasMissingCapitalCost ? "—" : money(group.totalSaleAmount - group.totalCapitalCost)}</span>
                </div>
                {renderTable("sale", group.sales)}
              </section>
              <section className="overflow-hidden border border-slate-300">
                <div className="border-b border-slate-200 bg-slate-50 px-2 py-2 text-center text-[11px] font-semibold text-slate-700 sm:text-xs">
                  <span className="inline-block rounded-lg bg-white px-3 py-1.5">إجمالي مبلغ التسديدات: {money(group.totalPaymentAmount)}</span>
                </div>
                {renderTable("payment", group.payments)}
              </section>
              <section className="overflow-hidden border border-slate-300">
                <div className="border-b border-slate-200 bg-violet-50 px-2 py-2 text-center text-[11px] font-semibold text-violet-800 sm:text-xs">العملاء المضافون في هذا اليوم</div>
                {renderTable("customerAdded", group.customers)}
              </section>
            </div>}
              </section>
            </React.Fragment>
          );
        })}
        {!dailyGroups.length && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-500">
            لا توجد حركات بيع أو تسديد أو عملاء جدد مسجلة.
          </div>
        )}
      </div>
    </section>
  );
}
