import {getCustomerAccountingSheets} from "./accountingSheets";
import { statementPaid, sheetTotals, customerSources, isStatementKey, statementKey } from "./sheetReferences";
import type { AccountingSheetPayment, AccountingSheetRow, Customer, Invoice, InvoiceItem, Payment } from "../types";

export interface LedgerTotals {
  sales: number;
  paid: number;
  remaining: number;
  capital: number;
  quantity: number;
}

const amount = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export function getInvoiceLedgerTotals(invoice: Invoice): LedgerTotals {
  const items: InvoiceItem[] = Array.isArray(invoice.items) ? invoice.items : [];
  const saleItems = items.filter(item => !item.sheetReference && !item.isSeparator && !item.isPaymentRow && !item.isRemainingRow);
  const sales = invoice.invoiceExtras ? sheetTotals(saleItems.map(r=>({...r,unit:r.unit||"",total:r.total||r.unitPrice})),invoice.invoiceExtras).netTotal : saleItems.reduce((sum, item) => sum + amount(item.total || item.unitPrice), 0);
  const paid = invoice.invoiceExtras ? statementPaid(invoice) : items.filter(item => item.isSeparator || item.isPaymentRow).reduce((sum, item) =>
    sum + amount(item.isSeparator ? item.paidAmount : item.total || item.unitPrice), 0);
  const ledgerLines=(invoice.embeddedSheetId?(invoice.salesReturns||[]):invoice.salesReturnProjectionStart!==undefined?(invoice.salesReturns||[]).slice(invoice.salesReturnProjectionStart):[]).flatMap(r=>r.lines);
  const reversedCost=ledgerLines.filter(l=>l.disposition==="restock").reduce((n,l)=>n+(l.unitCost||0)*l.quantity,0);
  const returned=ledgerLines.filter(l=>l.disposition!=="credit-only").reduce((n,l)=>n+l.quantity,0);
  return {
    sales,
    paid,
    remaining: Math.max(0, sales - paid),
    capital: saleItems.reduce((sum, item) => sum + amount(item.unitCost) * amount(item.quantity), 0)-reversedCost,
    quantity: saleItems.reduce((sum, item) => sum + amount(item.quantity), 0)-returned,
  };
}

export function getCustomerLedgerTotals(customer: Customer, invoices: Invoice[]): LedgerTotals {
  const customerInvoices = invoices.filter(invoice => !invoice.isDeleted && invoice.customerId === customer.id);
  const invoiceTotals = customerInvoices.map(getInvoiceLedgerTotals);
  const rows: AccountingSheetRow[] = customer.accountingSheets?.length?getCustomerAccountingSheets(customer).flatMap(s=>s.rows||[]):Array.isArray(customer.accountingSheetRows) ? customer.accountingSheetRows : [];
  const sheetSalesRows = rows.filter(row => !row.sheetReference && !row.isSeparator);
  const savedSheets = customer.accountingSheets?.length?getCustomerAccountingSheets(customer):[];
  const sheetSales = savedSheets.length?savedSheets.reduce((sum,s)=>sum+sheetTotals(s.rows,s.invoiceExtras).netTotal-s.rows.reduce((n,r)=>n+(r.sheetReference?.amount||0),0),0):sheetSalesRows.reduce((sum, row) => sum + amount(row.total || row.unitPrice), 0);
  const sheetReturnLines=savedSheets.flatMap(s=>(s.salesReturns||[]).flatMap(r=>r.lines));
  const restoredCost=sheetReturnLines.filter(l=>l.disposition==="restock").reduce((sum,l)=>sum+(l.unitCost||0)*l.quantity,0);
  const returnedQuantity=sheetReturnLines.filter(l=>l.disposition!=="credit-only").reduce((sum,l)=>sum+l.quantity,0);
  const sheetPaid: AccountingSheetPayment[] = Array.isArray(customer.accountingSheetPayments) ? customer.accountingSheetPayments : [];
  const sheetPaidAmount = sheetPaid.reduce((sum, payment) => sum + amount(payment.amount), 0);
  const balances=customer.accountingSheets?.length ? customerSources(customer,customerInvoices) : undefined;
  const outstanding = new Map(customerInvoices.map((inv, i) => [statementKey(inv.id), invoiceTotals[i].remaining]));
  let sheetBalance = Math.max(0, sheetSales - sheetPaidAmount);
  // Apply only payments exceeding local sales, capped by the linked sources' outstanding amounts.
  function coverReferences(items: (AccountingSheetRow | InvoiceItem)[], excess: number) {
    for (const row of items) {
      if (excess <= 0) break;
      const ref = row.sheetReference;
      if (!ref) continue;
      let budget = Math.min(excess, ref.amount);
      for (const id of [ref.id, ...ref.includedIds]) {
        const statement = isStatementKey(id);
        const balance = statement ? outstanding.get(id) ?? 0 : sheetBalance;
        const applied = Math.min(budget, balance);
        if (statement) outstanding.set(id, balance - applied);
        else sheetBalance -= applied;
        budget -= applied;
        excess -= applied;
        if (budget <= 0) break;
      }
    }
  }
  customerInvoices.forEach((invoice, index) => {
    const { paid, sales } = invoiceTotals[index];
    coverReferences(invoice.items || [], paid - sales);
  });
  coverReferences(rows, sheetPaidAmount - sheetSales);
  return {
    sales: invoiceTotals.reduce((sum, total) => sum + total.sales, 0) + sheetSales,
    paid: balances?.paid ?? invoiceTotals.reduce((sum, total) => sum + total.paid, 0) + sheetPaidAmount,
    remaining: balances?.remaining ?? [...outstanding.values()].reduce((sum, value) => sum + value, sheetBalance),
    capital: invoiceTotals.reduce((sum, total) => sum + total.capital, 0) + sheetSalesRows.reduce((sum, row) => sum + amount(row.unitCost) * amount(row.quantity), 0)-restoredCost,
    quantity: invoiceTotals.reduce((sum, total) => sum + total.quantity, 0) + sheetSalesRows.reduce((sum, row) => sum + amount(row.quantity), 0)-returnedQuantity,
  };
}

/** Build the app's payment view-model solely from the customer's two debt ledgers. */
export function deriveLedgerPayments(customers: Customer[], invoices: Invoice[]): Payment[] {
  const customerById = new Map(customers.filter(customer => !customer.isDeleted).map(customer => [customer.id, customer]));
  const result: Payment[] = [];

  for (const invoice of invoices) {
    if (invoice.isDeleted || !customerById.has(invoice.customerId)) continue;
    const customer = customerById.get(invoice.customerId)!;
    const items: InvoiceItem[] = Array.isArray(invoice.items) ? invoice.items : [];
    for (const row of items) {
      const value = amount(row.paidAmount);
      const rowAmount = row.isSeparator ? value : amount(row.total || row.unitPrice);
      if (!(row.isSeparator || row.isPaymentRow) || row.isReturnCreditTransfer || rowAmount <= 0) continue;
      const date = row.paidDate || row.createdAt || invoice.date || invoice.createdAt;
      result.push({
        id: `ledger-vertical-${invoice.id}-${row.id}`,
        userId: invoice.userId || customer.userId,
        customerId: customer.id,
        customerName: customer.name,
        amount: rowAmount,
        date,
        method: row.paymentMethod || row.method || row.paidNote || "سجل الديون",
        notes: row.paidNote || row.details || `تسديد على الفاتورة ${invoice.invoiceNumber}`,
        invoiceId: invoice.id,
        createdAt: date || invoice.createdAt,
      });
    }
  }

  for (const customer of customers) {
    if (customer.isDeleted) continue;
    const sheetPayments: AccountingSheetPayment[] = [...(customer.accountingSheetPayments||[])];
    const seen=new Set(sheetPayments.map(p=>p.id));
    for(const sheet of getCustomerAccountingSheets(customer)){
      const x=sheet.invoiceExtras, plan=x?.installmentAgreement;
      if(plan?.downPayment)sheetPayments.push({id:"down-"+sheet.id+"-"+plan.id,amount:plan.downPayment,date:plan.createdAt,method:x?.paymentMethod,notes:"دفعة مقدمة · "+sheet.name});
      for(const p of x?.installmentPayments||[]){
        if(!p.cancelledAt&&!p.returnSettlement&&!seen.has(p.id)){sheetPayments.push({...p,notes:p.notes||sheet.name});seen.add(p.id)}
      }
    }
    for (const payment of sheetPayments) {
      const value = amount(payment.amount);
      if (value <= 0) continue;
      result.push({
        id: `ledger-accounting-${customer.id}-${payment.id}`,
        userId: customer.userId,
        customerId: customer.id,
        customerName: customer.name,
        amount: value,
        date: payment.date || customer.accountingSheetDate || customer.createdAt,
        method: payment.method || "القائمة الحسابية",
        notes: payment.notes || "تسديد مسجل في سجل الديون",
        createdAt: payment.date || customer.accountingSheetDate || customer.createdAt,
      });
    }
  }

  return result.sort((left, right) => Date.parse(right.date) - Date.parse(left.date));
}
