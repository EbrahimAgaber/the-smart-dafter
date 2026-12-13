import { Expense, ExpenseCategory, Language, Product, StockMovementType, Transaction } from '../types';

export const DEFAULT_MIN_STOCK_LEVEL = 5;

export interface ExpenseCategoryInfo {
  key: ExpenseCategory;
  labelAr: string;
  labelEn: string;
  barColor: string;
  textColor: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategoryInfo[] = [
  {
    key: 'RENT',
    labelAr: 'إيجار المحل / المستودع',
    labelEn: 'Shop / Warehouse Rent',
    barColor: 'bg-cyan-600',
    textColor: 'text-cyan-700',
  },
  {
    key: 'SALARIES',
    labelAr: 'رواتب وأجور',
    labelEn: 'Staff Salaries & Wages',
    barColor: 'bg-indigo-600',
    textColor: 'text-indigo-700',
  },
  {
    key: 'UTILITIES',
    labelAr: 'كهرباء ومياه وإنترنت',
    labelEn: 'Electricity, Water & Internet',
    barColor: 'bg-amber-600',
    textColor: 'text-amber-700',
  },
  {
    key: 'TRANSPORT',
    labelAr: 'شحن ونقل وتوصيل',
    labelEn: 'Shipping & Delivery',
    barColor: 'bg-sky-600',
    textColor: 'text-sky-700',
  },
  {
    key: 'SUPPLIES',
    labelAr: 'مستلزمات وتغليف',
    labelEn: 'Packaging & Store Supplies',
    barColor: 'bg-teal-600',
    textColor: 'text-teal-700',
  },
  {
    key: 'MAINTENANCE',
    labelAr: 'صيانة وإصلاحات',
    labelEn: 'Maintenance & Repairs',
    barColor: 'bg-orange-600',
    textColor: 'text-orange-700',
  },
  {
    key: 'MARKETING',
    labelAr: 'دعاية وتسويق',
    labelEn: 'Marketing & Ads',
    barColor: 'bg-violet-600',
    textColor: 'text-violet-700',
  },
  {
    key: 'TAXES_FEES',
    labelAr: 'رسوم حكومية وتراخيص',
    labelEn: 'Licenses & Government Fees',
    barColor: 'bg-slate-600',
    textColor: 'text-slate-700',
  },
  {
    key: 'OTHER',
    labelAr: 'مصاريف تشغيلية أخرى',
    labelEn: 'Other Operating Expenses',
    barColor: 'bg-rose-600',
    textColor: 'text-rose-700',
  },
];

export function getExpenseCategoryLabel(category: ExpenseCategory, lang: Language): string {
  const found = EXPENSE_CATEGORIES.find((c) => c.key === category);
  if (!found) return lang === 'ar' ? 'أخرى' : 'Other';
  return lang === 'ar' ? found.labelAr : found.labelEn;
}

export function getStockMovementLabel(type: StockMovementType, lang: Language): string {
  const map: Record<StockMovementType, { ar: string; en: string }> = {
    SALE: { ar: 'مبيعات', en: 'Sale' },
    PURCHASE: { ar: 'توريد / شراء', en: 'Purchase' },
    RETURN: { ar: 'مرتجع مبيعات', en: 'Sales Return' },
    VOID_REVERSAL: { ar: 'عكس إلغاء فاتورة', en: 'Void Reversal' },
    INVOICE_EDIT: { ar: 'تعديل فاتورة', en: 'Invoice Edit' },
    ADJUSTMENT_IN: { ar: 'إضافة مخزنية', en: 'Stock In' },
    ADJUSTMENT_OUT: { ar: 'صرف / تالف', en: 'Stock Out / Shrinkage' },
    STOCKTAKE: { ar: 'جرد فعلي', en: 'Stocktake Count' },
    INITIAL: { ar: 'رصيد افتتاحي', en: 'Opening Stock' },
  };
  return lang === 'ar' ? map[type].ar : map[type].en;
}

export type StockHealthState = 'OUT' | 'LOW' | 'OK';

export function getEffectiveMinStock(product: Product): number {
  if (typeof product.minStockLevel === 'number' && Number.isFinite(product.minStockLevel)) {
    return Math.max(0, product.minStockLevel);
  }
  return DEFAULT_MIN_STOCK_LEVEL;
}

export function getProductStockStatus(product: Product): StockHealthState {
  const qty = Number(product.stockQuantity) || 0;
  const minLevel = getEffectiveMinStock(product);
  if (minLevel <= 0) return qty <= 0 ? 'OUT' : 'OK';
  if (qty <= 0) return 'OUT';
  if (qty <= minLevel) return 'LOW';
  return 'OK';
}

export function isProductLowOrOut(product: Product): boolean {
  const qty = Number(product.stockQuantity) || 0;
  const minLevel = getEffectiveMinStock(product);
  if (minLevel <= 0) return false;
  return qty <= minLevel;
}

export interface ProductProfitRow {
  productName: string;
  unitsSold: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  marginPct: number;
}

export interface ExpenseBreakdownRow {
  category: ExpenseCategory;
  total: number;
  count: number;
  sharePct: number;
}

export interface ProfitAndLossReport {
  startDate: string;
  endDate: string;
  grossSales: number; // Revenue before returns (ex-VAT when VAT recorded)
  grossSalesIncVat: number;
  salesReturns: number;
  totalDiscounts: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  operatingExpenses: number;
  netProfit: number;
  netMarginPct: number;
  outputVat: number;
  inputVat: number;
  netVatPayable: number;
  cashIn: number;
  cashOut: number;
  netCashFlow: number;
  salesCount: number;
  returnsCount: number;
  purchasesTotal: number;
  expenseCount: number;
  expensesByCategory: ExpenseBreakdownRow[];
  topProducts: ProductProfitRow[];
}

const round2 = (n: number): number => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

function resolveUnitCost(
  item: { productId?: string; name: string; unitCost?: number },
  products: Product[]
): number {
  if (typeof item.unitCost === 'number' && Number.isFinite(item.unitCost) && item.unitCost >= 0) {
    return item.unitCost;
  }
  let matched: Product | undefined;
  if (item.productId) {
    matched = products.find((p) => p.id === item.productId);
  }
  if (!matched && item.name) {
    const norm = item.name.trim().toLowerCase();
    matched = products.find((p) => p.name.trim().toLowerCase() === norm);
  }
  return matched && Number.isFinite(matched.defaultCostPrice) ? Math.max(0, matched.defaultCostPrice) : 0;
}

export function calculateProfitAndLoss(
  transactions: Transaction[],
  expenses: Expense[],
  products: Product[],
  startDateStr: string,
  endDateStr: string
): ProfitAndLossReport {
  const startMs = new Date(`${startDateStr}T00:00:00.000`).getTime();
  const endMs = new Date(`${endDateStr}T23:59:59.999`).getTime();

  const inRange = (isoDate: string): boolean => {
    const ts = new Date(isoDate).getTime();
    if (!Number.isFinite(ts)) return false;
    return ts >= startMs && ts <= endMs;
  };

  let grossSales = 0;
  let grossSalesIncVat = 0;
  let salesReturns = 0;
  let totalDiscounts = 0;
  let cogs = 0;
  let outputVat = 0;
  let inputVat = 0;
  let cashIn = 0;
  let cashOut = 0;
  let salesCount = 0;
  let returnsCount = 0;
  let purchasesTotal = 0;

  const productMap = new Map<string, { unitsSold: number; revenue: number; cogs: number }>();

  for (const tx of transactions) {
    if (tx.isVoided || tx.type === 'QUOTATION') continue;
    if (!inRange(tx.date)) continue;

    const txTax = Math.max(0, Number(tx.taxAmount) || 0);
    const txDiscount = Math.max(0, Number(tx.discountAmount) || 0);
    const txTotal = Math.max(0, Number(tx.totalAmount) || 0);
    const txPaid = Math.max(0, Number(tx.paidAmount) || 0);
    const exVatNet = Math.max(0, txTotal - txTax);

    if (tx.type === 'SALE_CASH' || tx.type === 'SALE_CREDIT') {
      salesCount += 1;
      grossSales += exVatNet + txDiscount;
      grossSalesIncVat += txTotal;
      totalDiscounts += txDiscount;
      outputVat += txTax;
      cashIn += txPaid;

      // Calculate COGS and per-product profit
      const items = tx.items || [];
      const lineSubtotalsSum = items.reduce((s, it) => s + Math.max(0, Number(it.subtotal) || 0), 0);

      for (const item of items) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        const unitCost = resolveUnitCost(item, products);
        const lineCogs = qty * unitCost;
        cogs += lineCogs;

        const rawLineRev = Math.max(0, Number(item.subtotal) || qty * (Number(item.unitPrice) || 0));
        // Proportionally allocate invoice-level discount to product revenue
        const discountShare =
          lineSubtotalsSum > 0 && txDiscount > 0 ? (rawLineRev / lineSubtotalsSum) * txDiscount : 0;
        const netLineRev = Math.max(0, rawLineRev - discountShare);

        const key = (item.name || '').trim() || 'Item';
        const existing = productMap.get(key) || { unitsSold: 0, revenue: 0, cogs: 0 };
        existing.unitsSold += qty;
        existing.revenue += netLineRev;
        existing.cogs += lineCogs;
        productMap.set(key, existing);
      }
    } else if (tx.type === 'RETURN_SALE') {
      returnsCount += 1;
      salesReturns += exVatNet;
      outputVat -= txTax;
      cashOut += txPaid;

      // Reverse COGS and product totals for returned items (order-independent)
      for (const item of tx.items || []) {
        const qty = Math.max(0, Number(item.quantity) || 0);
        if (qty <= 0) continue;
        const unitCost = resolveUnitCost(item, products);
        cogs -= qty * unitCost;

        const key = (item.name || '').trim() || 'Item';
        const existing = productMap.get(key) || { unitsSold: 0, revenue: 0, cogs: 0 };
        existing.unitsSold -= qty;
        existing.revenue -= Math.max(0, Number(item.subtotal) || 0);
        existing.cogs -= qty * unitCost;
        productMap.set(key, existing);
      }
    } else if (tx.type === 'SUPPLY_CASH' || tx.type === 'SUPPLY_CREDIT') {
      purchasesTotal += txTotal;
      inputVat += txTax;
      cashOut += txPaid;
    } else if (tx.type === 'PAYMENT_RECEIVED') {
      cashIn += txPaid;
    } else if (tx.type === 'PAYMENT_PAID') {
      cashOut += txPaid;
    }
  }

  cogs = Math.max(0, cogs);
  outputVat = Math.max(0, outputVat);

  // Operating Expenses in period
  let operatingExpenses = 0;
  let expenseCount = 0;
  const catMap = new Map<ExpenseCategory, { total: number; count: number }>();

  for (const exp of expenses) {
    if (exp.isDeleted) continue;
    if (!inRange(exp.date)) continue;
    const amt = Math.max(0, Number(exp.amount) || 0);
    operatingExpenses += amt;
    expenseCount += 1;
    cashOut += amt;

    const prev = catMap.get(exp.category) || { total: 0, count: 0 };
    prev.total += amt;
    prev.count += 1;
    catMap.set(exp.category, prev);
  }

  const netSales = Math.max(0, grossSales - totalDiscounts - salesReturns);
  const grossProfit = netSales - cogs;
  const grossMarginPct = netSales > 0 ? (grossProfit / netSales) * 100 : 0;
  const netProfit = grossProfit - operatingExpenses;
  const netMarginPct = netSales > 0 ? (netProfit / netSales) * 100 : 0;
  const netVatPayable = outputVat - inputVat;
  const netCashFlow = cashIn - cashOut;

  const expensesByCategory: ExpenseBreakdownRow[] = Array.from(catMap.entries())
    .map(([category, data]) => ({
      category,
      total: round2(data.total),
      count: data.count,
      sharePct: operatingExpenses > 0 ? round2((data.total / operatingExpenses) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const topProducts: ProductProfitRow[] = Array.from(productMap.entries())
    .map(([productName, d]) => {
      const units = Math.max(0, Math.round(d.unitsSold * 1000) / 1000);
      const rev = Math.max(0, d.revenue);
      const itemCogs = Math.max(0, d.cogs);
      const gp = rev - itemCogs;
      return {
        productName,
        unitsSold: units,
        revenue: round2(rev),
        cogs: round2(itemCogs),
        grossProfit: round2(gp),
        marginPct: rev > 0 ? round2((gp / rev) * 100) : 0,
      };
    })
    .filter((row) => row.unitsSold > 0 || row.revenue > 0)
    .sort((a, b) => b.grossProfit - a.grossProfit)
    .slice(0, 10);

  return {
    startDate: startDateStr,
    endDate: endDateStr,
    grossSales: round2(grossSales),
    grossSalesIncVat: round2(grossSalesIncVat),
    salesReturns: round2(salesReturns),
    totalDiscounts: round2(totalDiscounts),
    netSales: round2(netSales),
    cogs: round2(cogs),
    grossProfit: round2(grossProfit),
    grossMarginPct: round2(grossMarginPct),
    operatingExpenses: round2(operatingExpenses),
    netProfit: round2(netProfit),
    netMarginPct: round2(netMarginPct),
    outputVat: round2(outputVat),
    inputVat: round2(inputVat),
    netVatPayable: round2(netVatPayable),
    cashIn: round2(cashIn),
    cashOut: round2(cashOut),
    netCashFlow: round2(netCashFlow),
    salesCount,
    returnsCount,
    purchasesTotal: round2(purchasesTotal),
    expenseCount,
    expensesByCategory,
    topProducts,
  };
}
