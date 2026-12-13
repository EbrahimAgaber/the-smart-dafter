import { SQLiteLedgerStore } from '../src/db/sqliteStorage';
import { calculateProfitAndLoss, getProductStockStatus, isProductLowOrOut } from '../src/utils/erpAnalytics';

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

function assertClose(actual: number, expected: number, label: string): void {
  if (Math.abs(actual - expected) > 0.01) {
    throw new Error(`ASSERTION FAILED [${label}]: expected ${expected}, got ${actual}`);
  }
}

function runErpVerification() {
  console.log('🧪 Starting Mobile Light ERP Verification...\n');
  const store = SQLiteLedgerStore.getInstance();
  store.resetToDefaults();

  // 1. Add Parties
  const customer = store.addParty({
    type: 'CUSTOMER',
    name: 'متجر الروضة',
    phone: '0501112233',
    address: 'الرياض',
    notes: '',
    openingBalance: 0,
  });

  const supplier = store.addParty({
    type: 'DISTRIBUTOR',
    name: 'مورد الجملة الأول',
    phone: '0509998877',
    address: 'جدة',
    notes: '',
    openingBalance: 0,
  });

  // 2. Add Products with custom minStockLevel & category
  const datesBox = store.addProduct({
    name: 'كرتون تمر سكري',
    unit: 'كرتون',
    category: 'تمور',
    defaultSalePrice: 100,
    defaultCostPrice: 60,
    stockQuantity: 10,
    minStockLevel: 4,
    barcode: '62810001',
  });

  const honeyJar = store.addProduct({
    name: 'عسل سدر طبيعي',
    unit: 'عبوة',
    category: 'عسل',
    defaultSalePrice: 150,
    defaultCostPrice: 90,
    stockQuantity: 2,
    minStockLevel: 5,
    barcode: '62810002',
  });

  assert(getProductStockStatus(datesBox) === 'OK', 'datesBox should be OK initially');
  assert(getProductStockStatus(honeyJar) === 'LOW', 'honeyJar (qty 2 <= min 5) should be LOW');
  assert(isProductLowOrOut(honeyJar), 'honeyJar should be flagged low');

  const openingMovements = store.getStockMovements(datesBox.id);
  assert(
    openingMovements.length === 1 && openingMovements[0].type === 'INITIAL' && openingMovements[0].quantityDelta === 10,
    'Opening stock movement should be logged on product creation'
  );
  console.log('  [PASS] Product creation, custom minStockLevel & opening stock audit log');

  // 3. Sale transaction: sells 7 datesBox (stock 10 -> 3, now <= minStockLevel 4 => LOW!)
  // Price: 7 * 100 = 700, Discount = 50, Taxable = 650, VAT 15% = 97.50, Total = 747.50
  const saleTx = store.addTransaction({
    partyId: customer.id,
    type: 'SALE_CASH',
    settlementMode: 'CASH',
    items: [
      {
        productId: datesBox.id,
        name: datesBox.name,
        quantity: 7,
        unitPrice: 100,
        subtotal: 700,
      },
    ],
    subtotalBeforeTax: 700,
    discountAmount: 50,
    taxRate: 15,
    taxAmount: 97.5,
    totalAmount: 747.5,
    paidAmount: 747.5,
    remainingBalanceDelta: 0,
    paymentMethod: 'CASH',
    notes: 'بيع نقدي',
  });

  assert(saleTx.items[0].unitCost === 60, `Expected unitCost snapshot 60, got ${saleTx.items[0].unitCost}`);

  let updatedDates = store.getProducts().find((p) => p.id === datesBox.id)!;
  assert(updatedDates.stockQuantity === 3, `Expected datesBox stock 3, got ${updatedDates.stockQuantity}`);
  assert(getProductStockStatus(updatedDates) === 'LOW', 'datesBox should now be LOW (3 <= 4)');

  // Change product defaultCostPrice AFTER sale to verify historical COGS stays snapshotted at 60
  store.updateProduct(updatedDates.id, { defaultCostPrice: 80 });

  // 4. Customer Return of 1 datesBox (stock 3 -> 4)
  store.addTransaction({
    partyId: customer.id,
    type: 'RETURN_SALE',
    items: [
      {
        productId: datesBox.id,
        name: datesBox.name,
        quantity: 1,
        unitPrice: 100,
        unitCost: 60,
        subtotal: 100,
      },
    ],
    subtotalBeforeTax: 100,
    taxRate: 15,
    taxAmount: 15,
    totalAmount: 115,
    paidAmount: 0,
    remainingBalanceDelta: -115,
    notes: 'مرتجع 1 كرتون',
  });

  updatedDates = store.getProducts().find((p) => p.id === datesBox.id)!;
  assert(updatedDates.stockQuantity === 4, `Expected datesBox stock 4 after return, got ${updatedDates.stockQuantity}`);

  // 5. Purchase Restock from Supplier: +5 honeyJar (stock 2 -> 7 => OK!)
  store.addTransaction({
    partyId: supplier.id,
    type: 'SUPPLY_CREDIT',
    items: [
      {
        productId: honeyJar.id,
        name: honeyJar.name,
        quantity: 5,
        unitPrice: 90,
        subtotal: 450,
      },
    ],
    subtotalBeforeTax: 450,
    taxRate: 15,
    taxAmount: 67.5,
    totalAmount: 517.5,
    paidAmount: 0,
    remainingBalanceDelta: 517.5,
    notes: 'توريد مخزون',
  });

  let updatedHoney = store.getProducts().find((p) => p.id === honeyJar.id)!;
  assert(updatedHoney.stockQuantity === 7, `Expected honeyJar stock 7 after purchase, got ${updatedHoney.stockQuantity}`);
  assert(getProductStockStatus(updatedHoney) === 'OK', 'honeyJar should now be OK');

  // 6. Manual Stock Adjustment & Stocktake
  store.adjustProductStock(honeyJar.id, 'OUT', 2, 'تالف أثناء النقل');
  updatedHoney = store.getProducts().find((p) => p.id === honeyJar.id)!;
  assert(updatedHoney.stockQuantity === 5, `Expected honeyJar stock 5 after OUT 2, got ${updatedHoney.stockQuantity}`);

  store.adjustProductStock(honeyJar.id, 'SET', 8, 'جرد فعلي');
  updatedHoney = store.getProducts().find((p) => p.id === honeyJar.id)!;
  assert(updatedHoney.stockQuantity === 8, `Expected honeyJar stock 8 after SET 8, got ${updatedHoney.stockQuantity}`);

  const honeyMovements = store.getStockMovements(honeyJar.id);
  assert(honeyMovements.length >= 4, `Expected >=4 movements for honeyJar, got ${honeyMovements.length}`);
  console.log('  [PASS] Auto stock sync on sale, return, purchase, and manual adjustments/stocktake');

  // 7. Void Reversal restores stock cleanly
  const voidSale = store.addTransaction({
    partyId: customer.id,
    type: 'SALE_CASH',
    items: [{ productId: honeyJar.id, name: honeyJar.name, quantity: 3, unitPrice: 150, subtotal: 450 }],
    subtotalBeforeTax: 450,
    taxRate: 0,
    taxAmount: 0,
    totalAmount: 450,
    paidAmount: 450,
    remainingBalanceDelta: 0,
    paymentMethod: 'CASH',
    notes: 'بيع سيتم إلغاؤه',
  });
  assert(store.getProducts().find((p) => p.id === honeyJar.id)!.stockQuantity === 5, 'Stock should drop from 8 to 5');

  store.voidTransaction(voidSale.id);
  assert(store.getProducts().find((p) => p.id === honeyJar.id)!.stockQuantity === 8, 'Voiding sale must restore stock to 8');
  console.log('  [PASS] Voiding sale restores stock and logs VOID_REVERSAL movement');

  // 8. Operating Expenses CRUD + Cash Closing impact
  const nowIso = new Date().toISOString();
  const rentExp = store.addExpense({
    date: nowIso,
    category: 'RENT',
    title: 'إيجار المحل',
    amount: 120,
    paymentMethod: 'BANK_TRANSFER',
    vendorName: 'المالك',
    notes: 'دفعة شهرية',
  });

  const utilitiesExp = store.addExpense({
    date: nowIso,
    category: 'UTILITIES',
    title: 'فاتورة كهرباء ومياه',
    amount: 55,
    paymentMethod: 'CASH',
    notes: 'مدفوعة من الصندوق',
  });

  store.updateExpense(utilitiesExp.id, { amount: 60 });
  const expenses = store.getExpenses();
  assert(expenses.length === 2, `Expected 2 expenses, got ${expenses.length}`);
  const csv = store.exportExpensesCSV();
  assert(csv.includes('إيجار المحل') && csv.includes('60'), 'Expenses CSV export should include records');

  // 9. P&L Math Verification
  // Gross Sales (ex-VAT) = 700
  // Discounts = 50
  // Returns (ex-VAT) = 100
  // Net Sales = 700 - 50 - 100 = 550
  // COGS = (7 * 60) - (1 * 60) = 360 (snapshotted unitCost 60, NOT updated 80!)
  // Gross Profit = 550 - 360 = 190
  // Operating Expenses = 120 + 60 = 180
  // Net Profit = 190 - 180 = 10
  // Output VAT = 97.50 - 15 = 82.50; Input VAT = 67.50; Net VAT = 15.00
  const todayStr = new Date().toISOString().slice(0, 10);
  const pnl = calculateProfitAndLoss(
    store.getTransactions(),
    store.getExpenses(),
    store.getProducts(),
    todayStr,
    todayStr
  );
  assertClose(pnl.grossSales, 700, 'grossSales');
  assertClose(pnl.totalDiscounts, 50, 'totalDiscounts');
  assertClose(pnl.salesReturns, 100, 'salesReturns');
  assertClose(pnl.netSales, 550, 'netSales');
  assertClose(pnl.cogs, 360, 'cogs (using snapshotted unitCost)');
  assertClose(pnl.grossProfit, 190, 'grossProfit');
  assertClose(pnl.operatingExpenses, 180, 'operatingExpenses');
  assertClose(pnl.netProfit, 10, 'netProfit');
  assertClose(pnl.outputVat, 82.5, 'outputVat');
  assertClose(pnl.inputVat, 67.5, 'inputVat');
  assertClose(pnl.netVatPayable, 15, 'netVatPayable');
  assert(pnl.topProducts.length === 1 && pnl.topProducts[0].unitsSold === 6, 'Top profitable products tracked net of returns (7 - 1 = 6)');
  console.log('  [PASS] Profit & Loss math, snapshotted COGS, VAT summary, and operating expenses verified');

  // 10. Dashboard Metrics
  const metrics = store.getDashboardMetrics();
  assertClose(metrics.expensesToday, 180, 'metrics.expensesToday');
  assertClose(metrics.cashExpensesToday, 60, 'metrics.cashExpensesToday');
  assertClose(metrics.netProfitToday, 10, 'metrics.netProfitToday');
  assert(metrics.lowStockCount === 1, `Expected 1 low-stock item (datesBox qty 4 <= min 4), got ${metrics.lowStockCount}`);
  console.log('  [PASS] Dashboard ERP KPIs & low-stock alert count verified');

  // 11. JSON v2.0 Backup Round-Trip + Legacy v1.0 Backward Compatibility
  const backupV2 = store.exportDataJSON();
  const parsedV2 = JSON.parse(backupV2);
  assert(parsedV2.version === '2.0', 'Backup export should be version 2.0');
  assert(Array.isArray(parsedV2.expenses) && parsedV2.expenses.length === 2, 'v2.0 backup includes expenses');
  assert(Array.isArray(parsedV2.stockMovements) && parsedV2.stockMovements.length > 0, 'v2.0 backup includes stockMovements');

  store.resetToDefaults();
  assert(store.getExpenses().length === 0 && store.getProducts().length === 0, 'Store reset clean');

  const importV2Ok = store.importDataJSON(backupV2);
  assert(importV2Ok === true, 'v2.0 import should return true');
  assert(store.getExpenses().length === 2, 'Restored 2 expenses from v2.0 backup');
  assert(store.getStockMovements().length === parsedV2.stockMovements.length, 'Restored stock movements from v2.0 backup');

  // Legacy v1.0 JSON without expenses/stockMovements
  const legacyV1 = JSON.stringify({
    version: '1.0',
    parties: parsedV2.parties,
    transactions: parsedV2.transactions,
    products: parsedV2.products,
    profile: parsedV2.profile,
  });
  const importV1Ok = store.importDataJSON(legacyV1);
  assert(importV1Ok === true, 'Legacy v1.0 import should return true');
  assert(store.getExpenses().length === 0, 'Legacy v1.0 import cleanly resets expenses to []');

  // Delete expense test
  store.importDataJSON(backupV2);
  store.deleteExpense(rentExp.id);
  assert(store.getExpenses().length === 1, 'Expense deletion works');
  console.log('  [PASS] JSON v2.0 backup round-trip and legacy v1.0 compatibility verified');

  console.log('\n🎉 ALL MOBILE LIGHT ERP VERIFICATION CHECKS PASSED!\n');
}

runErpVerification();
