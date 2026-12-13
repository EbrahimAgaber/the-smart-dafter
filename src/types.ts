export type PartyType = 'CUSTOMER' | 'DISTRIBUTOR';

export interface Party {
  id: string;
  type: PartyType;
  name: string;
  phone: string;
  address: string;
  region?: string; // الحي أو المنطقة (Neighborhood or region for filtering, grouping and route planning)
  notes: string;
  openingBalance?: number; // Initial opening debt/credit at onboarding
  currentBalance: number; // Deterministically calculated: For customer: positive = customer owes merchant (receivable/له). For distributor: positive = merchant owes distributor (payable/عليه).
  avatarColor?: string;
  createdAt: string;
  isDeleted?: boolean;
  isSystemWalkIn?: boolean; // عميل/مورد نقدي فوري (Walk-in Cash Customer / Supplier)
}

export interface Product {
  id: string;
  name: string;
  unit: string;
  category?: string; // فئة الصنف (Category for retail/wholesale grouping)
  defaultSalePrice: number;
  defaultCostPrice: number;
  barcode: string;
  stockQuantity?: number; // الكمية المتوفرة في المخزون (Available stock quantity)
  minStockLevel?: number; // حد إعادة الطلب للتنبيه بانخفاض المخزون (Low-stock reorder threshold; 0 disables alert)
  isDeleted?: boolean;
}

export type ExpenseCategory =
  | 'RENT'
  | 'UTILITIES'
  | 'SALARIES'
  | 'TRANSPORT'
  | 'SUPPLIES'
  | 'MAINTENANCE'
  | 'MARKETING'
  | 'TAXES_FEES'
  | 'OTHER';

export interface Expense {
  id: string;
  date: string; // ISO string
  category: ExpenseCategory;
  title: string;
  amount: number;
  paymentMethod: PaymentMethod;
  vendorName?: string;
  notes?: string;
  createdAt: string;
  isDeleted?: boolean;
}

export type StockMovementType =
  | 'SALE'
  | 'PURCHASE'
  | 'RETURN'
  | 'VOID_REVERSAL'
  | 'INVOICE_EDIT'
  | 'ADJUSTMENT_IN'
  | 'ADJUSTMENT_OUT'
  | 'STOCKTAKE'
  | 'INITIAL';

export interface StockMovement {
  id: string;
  productId: string;
  productName: string;
  date: string; // ISO string
  type: StockMovementType;
  quantityDelta: number; // + for stock in, - for stock out
  previousStock: number;
  newStock: number;
  referenceId?: string;
  referenceNumber?: string;
  reason: string;
}

export type ProductReportColumnKey =
  | 'idx'
  | 'name'
  | 'quantity'
  | 'unit'
  | 'barcode'
  | 'cost'
  | 'sale'
  | 'stockValue'
  | 'margin';

export type SettlementMode = 'CASH' | 'PARTIAL' | 'CREDIT';

export type TransactionType =
  | 'SALE_CASH'         // فاتورة بيع نقدي (Cash / Paid-in-full sale)
  | 'SALE_CREDIT'       // فاتورة بيع آجل أو جزئي (Credit / Partial sale to customer)
  | 'SUPPLY_CASH'       // فاتورة شراء / توريد نقدي (Cash / Paid-in-full purchase)
  | 'SUPPLY_CREDIT'     // فاتورة توريد آجل أو جزئي (Credit / Partial supply from distributor)
  | 'PAYMENT_RECEIVED'  // سند قبض (Cash/transfer received from customer)
  | 'PAYMENT_PAID'      // سند صرف (Cash/transfer paid to distributor)
  | 'RETURN_SALE'       // إشعار دائن / مرتجع مبيعات (Credit Note / Return)
  | 'QUOTATION';        // عرض سعر / تقدير مالي (Estimate / Quotation)

export type PaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';

export interface LineItem {
  productId?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number; // Cost snapshot per unit at transaction time for accurate COGS & P&L
  subtotal: number;
}

export interface Transaction {
  id: string;
  partyId: string;
  type: TransactionType;
  settlementMode?: SettlementMode; // CASH (مسدد بالكامل), PARTIAL (دفع جزئي), CREDIT (آجل)
  walkInName?: string; // Optional customer/supplier name for a walk-in cash receipt
  date: string; // ISO string
  dueDate?: string; // تاريخ استحقاق السداد (Payment due date for debt aging)
  items: LineItem[];
  subtotalBeforeTax?: number;
  discountAmount?: number;
  taxRate?: number; // e.g. 15 for 15% VAT
  taxAmount?: number;
  totalAmount: number;
  paidAmount: number;
  remainingBalanceDelta: number; // The exact delta added/subtracted to party's balance
  notes: string;
  receiptNumber: string; // e.g., CSH-2026-0001, INV-2026-0001, PUR-2026-0001, REC-2026-0001, SUP-2026-0001, PAY-2026-0001, RET-2026-0001, QOT-2026-0001
  paymentMethod?: PaymentMethod;
  isVoided?: boolean;
  voidedAt?: string;
  voidReason?: string;
  supplierInvoiceAttachment?: string; // صورة أو سند فاتورة المورد (Base64/DataURL)
  isQuotationConverted?: boolean; // تم تحويل عرض السعر إلى فاتورة
  convertedTransactionId?: string;
  quotationValidityDays?: number; // مدة سريان عرض السعر بالأيام (e.g., 7, 15, 30 days)
  quotationTerms?: string; // الشروط والأحكام الخاصة بعرض السعر (Terms and conditions)
  updatedAt?: string; // تاريخ آخر تعديل على الفاتورة
  isModified?: boolean; // هل تم تعديل الفاتورة بعد إنشائها
}

export interface DailyClosingSession {
  id: string;
  date: string; // YYYY-MM-DD
  closedAt: string; // ISO String
  openingCash: number; // الرصيد الافتتاحي للصندوق
  cashSales: number; // مبيعات نقدية
  cashReceipts: number; // مقبوضات نقدية
  cashPaidOut: number; // مدفوعات نقدية للموردين
  cashExpenses?: number; // مصاريف تشغيلية نقدية
  expectedCash: number; // النقد المتوقع في الدرج
  actualCashCounted: number; // النقد الفعلي بعد الجرد
  discrepancy: number; // الفارق (فائض/عجز)
  status: 'BALANCED' | 'SURPLUS' | 'SHORTAGE';
  notes?: string;
}

export interface DebtAgingBucket {
  current: number;       // 0-30 days
  overdue30: number;     // 31-60 days
  overdue60: number;     // 61-90 days
  overdue90Plus: number; // >90 days
  total: number;
}

export type Currency = 'SAR' | 'EGP' | 'AED' | 'KWD' | 'USD' | 'EUR' | string;

export interface BusinessProfile {
  name: string;
  ownerName?: string;
  phone: string;
  taxNumber: string;
  crNumber?: string; // رقم السجل التجاري (Commercial Registration Number)
  isVatEnabled?: boolean;
  defaultTaxRate?: number; // default 15%
  iban: string;
  bankName: string;
  logoBase64: string;
  invoiceFooterNote: string;
  currency: Currency;
  address?: string; // عنوان المنشأة أو المحل (Business / Store Address)
}

export interface LedgerEntry {
  transaction: Transaction;
  party: Party;
  debit: number;   // مدين (+)
  credit: number;  // دائن (-)
  runningBalance: number; // رصيد متحرك
}

export type ActiveTab =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'parties'
  | 'erp'
  | 'expenses'
  | 'pnl'
  | 'settings';
export type Language = 'ar' | 'en';

export interface CloudSyncConfig {
  enabled: boolean;
  syncKey: string; // Encryption / identification key for syncing across devices
  remoteEndpoint?: string; // Optional custom backup webhook / cloud endpoint
  autoSyncOnChanges: boolean;
  dailyScheduledSync: boolean;
  lastSyncTimestamp?: string;
  lastSyncStatus?: 'SUCCESS' | 'ERROR' | 'SYNCING' | 'IDLE';
  lastSyncMessage?: string;
  lastBackupHash?: string;
}

export interface CloudSyncStatus {
  isConfigured: boolean;
  isSyncing: boolean;
  lastSyncTimestamp?: string;
  lastSyncStatus: 'SUCCESS' | 'ERROR' | 'SYNCING' | 'IDLE';
  lastSyncMessage?: string;
  pendingChangesCount: number;
  syncKey: string;
}
