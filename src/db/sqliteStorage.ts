import {
  BusinessProfile,
  DailyClosingSession,
  DebtAgingBucket,
  Expense,
  LineItem,
  Party,
  Product,
  StockMovement,
  StockMovementType,
  Transaction,
} from '../types';
import { idbStorage } from './indexedDbStorage';
import { calculateProfitAndLoss, getProductStockStatus, isProductLowOrOut } from '../utils/erpAnalytics';

const STORAGE_KEYS = {
  PARTIES: 'daftar_smart_parties_v1',
  PRODUCTS: 'daftar_smart_products_v1',
  TRANSACTIONS: 'daftar_smart_transactions_v1',
  BUSINESS_PROFILE: 'daftar_smart_profile_v1',
  LANGUAGE: 'daftar_smart_lang_v1',
  DAILY_CLOSINGS: 'daftar_smart_daily_closings_v1',
  EXPENSES: 'daftar_smart_expenses_v1',
  STOCK_MOVEMENTS: 'daftar_smart_stock_movements_v1',
};

export const defaultBusinessProfile: BusinessProfile = {
  name: '',
  phone: '',
  taxNumber: '',
  isVatEnabled: true,
  defaultTaxRate: 15,
  iban: '',
  bankName: '',
  logoBase64: '',
  invoiceFooterNote: '',
  currency: 'SAR',
};

const initialProducts: Product[] = [];

const initialParties: Party[] = [];

const initialTransactions: Transaction[] = [];

/**
 * Deterministic Ledger Balance Calculation:
 * Calculates the exact current balance for a party strictly from atomic transactions and opening balance.
 *
 * For Customers (عملاء):
 * - Initial: openingBalance
 * - SALE_CREDIT: increases balance by (totalAmount - paidAmount)
 * - PAYMENT_RECEIVED: decreases balance by paidAmount
 *
 * For Distributors (موردين):
 * - Initial: openingBalance
 * - SUPPLY_CREDIT: increases balance by (totalAmount - paidAmount) (amount we owe to distributor)
 * - PAYMENT_PAID: decreases balance by paidAmount (amount we paid to distributor)
 */
export function calculatePartyBalance(party: Party, partyTransactions: Transaction[]): number {
  let balance = Number(party.openingBalance) || 0;
  // Sort chronologically ascending
  const sorted = [...partyTransactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  for (const tx of sorted) {
    if (tx.isVoided) continue;
    if (party.type === 'CUSTOMER') {
      if (tx.type === 'SALE_CREDIT' || tx.type === 'SALE_CASH') {
        balance += (tx.totalAmount - tx.paidAmount);
      } else if (tx.type === 'PAYMENT_RECEIVED') {
        balance -= tx.paidAmount;
      } else if (tx.type === 'RETURN_SALE') {
        // Return decreases customer debt (reversal of unpaid portion or credit refund)
        balance -= (tx.totalAmount - tx.paidAmount);
      }
      // QUOTATION has 0 impact on accounting balance
    } else {
      // DISTRIBUTOR
      if (tx.type === 'SUPPLY_CREDIT' || tx.type === 'SUPPLY_CASH') {
        balance += (tx.totalAmount - tx.paidAmount);
      } else if (tx.type === 'PAYMENT_PAID') {
        balance -= tx.paidAmount;
      }
    }
  }

  // Prevent floating point discrepancies and NaN anomalies
  if (isNaN(balance) || !isFinite(balance)) return 0;
  return Math.round(balance * 100) / 100;
}

export type StorageHealthLevel = 'healthy' | 'warning' | 'error';

export type StorageErrorCode =
  | 'NONE'
  | 'QUOTA_EXCEEDED'
  | 'STORAGE_UNAVAILABLE'
  | 'INDEXEDDB_ERROR'
  | 'CORRUPT_DATA'
  | 'DESERIALIZATION_FAILED'
  | 'WRITE_FAILED';

export interface StorageHealthStatus {
  status: StorageHealthLevel;
  activeEngine: 'DUAL_PERSISTENCE' | 'INDEXEDDB_ONLY' | 'LOCALSTORAGE_ONLY' | 'IN_MEMORY';
  localStorageOperational: boolean;
  indexedDbOperational: boolean;
  localStorageBytesUsed: number;
  estimatedQuotaBytes?: number;
  estimatedUsageBytes?: number;
  quotaUsagePercent?: number;
  partiesCount: number;
  transactionsCount: number;
  productsCount: number;
  lastSuccessfulSave: string | null;
  lastSuccessfulLoad: string | null;
  lastError: string | null;
  lastErrorCode: StorageErrorCode;
  consecutiveFailures: number;
  isReconciled: boolean;
  lastDiagnosticTimestamp?: string;
}

export interface StorageDiagnosticResult {
  timestamp: string;
  allPassed: boolean;
  localStorageTest: { passed: boolean; latencyMs: number; error?: string };
  indexedDbTest: { passed: boolean; latencyMs: number; error?: string };
  balanceReconciliationTest: { passed: boolean; discrepancyCount: number };
  storageUsage: { usedBytes: number; quotaBytes?: number; percent?: number };
  recommendation?: string;
}

export interface LedgerStoreSubscriber {
  (): void;
}

function calculateLocalStorageBytes(): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    let bytes = 0;
    for (const key of Object.values(STORAGE_KEYS)) {
      const item = localStorage.getItem(key);
      if (item) {
        bytes += (key.length + item.length) * 2;
      }
    }
    return bytes;
  } catch {
    return 0;
  }
}

export class SQLiteLedgerStore {
  private static instance: SQLiteLedgerStore;

  private parties: Party[] = [];
  private products: Product[] = [];
  private transactions: Transaction[] = [];
  private dailyClosings: DailyClosingSession[] = [];
  private expenses: Expense[] = [];
  private stockMovements: StockMovement[] = [];
  private profile: BusinessProfile = defaultBusinessProfile;
  private subscribers: (() => void)[] = [];
  private onDataChangeCallback?: () => void;

  // Storage Health Audit Metrics
  private consecutiveFailures = 0;
  private lastSuccessfulSave: string | null = null;
  private lastSuccessfulLoad: string | null = null;
  private lastError: string | null = null;
  private lastErrorCode: StorageErrorCode = 'NONE';
  private lastDiagnosticTimestamp: string | null = null;
  private localStorageOperational = true;
  private indexedDbOperational = true;
  private cachedQuotaBytes?: number;
  private cachedUsageBytes?: number;

  private constructor() {
    this.loadFromStorage();
  }

  public static getInstance(): SQLiteLedgerStore {
    if (!SQLiteLedgerStore.instance) {
      SQLiteLedgerStore.instance = new SQLiteLedgerStore();
    }
    return SQLiteLedgerStore.instance;
  }

  public setOnDataChangeCallback(callback: () => void): void {
    this.onDataChangeCallback = callback;
  }

  public subscribe(callback: () => void): () => void {
    this.subscribers.push(callback);
    return () => {
      this.subscribers = this.subscribers.filter((cb) => cb !== callback);
    };
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((callback) => {
      try {
        callback();
      } catch (err) {
        console.error('Error executing ledger store subscriber:', err);
      }
    });
  }

  private notifyListeners(): void {
    this.notifySubscribers();
  }

  private loadFromStorage(): void {
    let loadedFromLocalStorage = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const storedParties = localStorage.getItem(STORAGE_KEYS.PARTIES);
        const storedProducts = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
        const storedTx = localStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
        const storedProfile = localStorage.getItem(STORAGE_KEYS.BUSINESS_PROFILE);

        if (storedParties && storedProducts && storedTx) {
          this.parties = JSON.parse(storedParties);
          this.products = JSON.parse(storedProducts);
          this.transactions = JSON.parse(storedTx);
          if (storedProfile) {
            this.profile = JSON.parse(storedProfile);
          }
          const storedClosings = localStorage.getItem(STORAGE_KEYS.DAILY_CLOSINGS);
          if (storedClosings) {
            try {
              this.dailyClosings = JSON.parse(storedClosings);
            } catch (e) {
              console.warn('Error parsing daily closings:', e);
            }
          }
          const storedExpenses = localStorage.getItem(STORAGE_KEYS.EXPENSES);
          if (storedExpenses) {
            try {
              this.expenses = JSON.parse(storedExpenses);
            } catch (e) {
              console.warn('Error parsing expenses:', e);
            }
          }
          const storedMovements = localStorage.getItem(STORAGE_KEYS.STOCK_MOVEMENTS);
          if (storedMovements) {
            try {
              this.stockMovements = JSON.parse(storedMovements);
            } catch (e) {
              console.warn('Error parsing stock movements:', e);
            }
          }
          loadedFromLocalStorage = true;
          this.localStorageOperational = true;
        } else {
          // Initialize default seed data
          this.resetToDefaults();
          loadedFromLocalStorage = true;
        }

        // Reconcile and ensure all balances are deterministically accurate
        this.reconcileAllBalances();
        this.lastSuccessfulLoad = new Date().toISOString();
      }
    } catch (err: any) {
      console.error('Error loading SQLite ledger from localStorage:', err);
      this.lastErrorCode = 'CORRUPT_DATA';
      this.lastError = err?.message || 'LocalStorage corruption detected; recovering...';
      this.localStorageOperational = false;
    }

    // Attempt hydration or automated recovery with IndexedDB in the background
    idbStorage.loadAll().then((idbData) => {
      if (
        idbData &&
        (idbData.parties.length > 0 ||
          idbData.transactions.length > 0 ||
          (idbData.expenses && idbData.expenses.length > 0))
      ) {
        if (!loadedFromLocalStorage || (this.transactions.length === 0 && this.expenses.length === 0)) {
          // Rescue data from IndexedDB
          this.parties = idbData.parties;
          this.products = idbData.products;
          this.transactions = idbData.transactions;
          if (Array.isArray(idbData.expenses)) this.expenses = idbData.expenses;
          if (Array.isArray(idbData.stockMovements)) this.stockMovements = idbData.stockMovements;
          if (Array.isArray(idbData.dailyClosings)) this.dailyClosings = idbData.dailyClosings;
          if (idbData.profile) this.profile = idbData.profile;
          this.reconcileAllBalances();
          this.saveToStorage(false);
          this.lastErrorCode = 'NONE';
          this.lastError = null;
        }
        this.indexedDbOperational = true;
      } else {
        // Seed IndexedDB from current state
        idbStorage.saveAll({
          parties: this.parties,
          products: this.products,
          transactions: this.transactions,
          expenses: this.expenses,
          stockMovements: this.stockMovements,
          dailyClosings: this.dailyClosings,
          profile: this.profile,
        }).then(() => {
          this.indexedDbOperational = true;
        }).catch(() => {
          this.indexedDbOperational = false;
        });
      }
      this.lastSuccessfulLoad = new Date().toISOString();
      this.notifySubscribers();
      this.notifyListeners();
    }).catch((err) => {
      console.warn('IndexedDB hydration failed:', err);
      this.indexedDbOperational = false;
    });
  }

  private saveToStorage(syncToIdb = true): void {
    let lsSuccess = false;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_KEYS.PARTIES, JSON.stringify(this.parties));
        localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(this.products));
        localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(this.transactions));
        localStorage.setItem(STORAGE_KEYS.BUSINESS_PROFILE, JSON.stringify(this.profile));
        localStorage.setItem(STORAGE_KEYS.DAILY_CLOSINGS, JSON.stringify(this.dailyClosings));
        localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(this.expenses));
        localStorage.setItem(STORAGE_KEYS.STOCK_MOVEMENTS, JSON.stringify(this.stockMovements));
        this.localStorageOperational = true;
        lsSuccess = true;
        if (this.lastErrorCode === 'QUOTA_EXCEEDED' || this.lastErrorCode === 'WRITE_FAILED') {
          this.lastErrorCode = 'NONE';
          this.lastError = null;
        }
      }
    } catch (err: any) {
      const isQuota =
        err?.name === 'QuotaExceededError' ||
        err?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err?.code === 22 ||
        err?.code === 1014;

      if (isQuota) {
        this.lastErrorCode = 'QUOTA_EXCEEDED';
        this.lastError = 'LocalStorage storage quota exceeded; preserved in persistent IndexedDB';
        console.warn('LocalStorage save quota exceeded, safely persisting to IndexedDB:', err);
      } else {
        this.lastErrorCode = 'WRITE_FAILED';
        this.lastError = err?.message || 'LocalStorage write error';
        this.localStorageOperational = false;
        console.error('LocalStorage write error:', err);
      }
    }

    if (syncToIdb) {
      idbStorage.saveAll({
        parties: this.parties,
        products: this.products,
        transactions: this.transactions,
        expenses: this.expenses,
        stockMovements: this.stockMovements,
        dailyClosings: this.dailyClosings,
        profile: this.profile,
      }).then((success) => {
        if (success) {
          this.indexedDbOperational = true;
          this.consecutiveFailures = 0;
          this.lastSuccessfulSave = new Date().toISOString();
          if (this.lastErrorCode !== 'QUOTA_EXCEEDED') {
            this.lastErrorCode = 'NONE';
            this.lastError = null;
          }
        } else {
          this.indexedDbOperational = false;
          if (!lsSuccess) {
            this.consecutiveFailures++;
            this.lastErrorCode = 'INDEXEDDB_ERROR';
            this.lastError = 'IndexedDB transaction failed';
          }
        }
      }).catch((e) => {
        console.error('Error saving to IndexedDB:', e);
        this.indexedDbOperational = false;
        if (!lsSuccess) {
          this.consecutiveFailures++;
          this.lastErrorCode = 'INDEXEDDB_ERROR';
          this.lastError = e?.message || 'IndexedDB transaction error';
        }
      });
    }

    if (lsSuccess) {
      this.consecutiveFailures = 0;
      this.lastSuccessfulSave = new Date().toISOString();
    }

    if (this.onDataChangeCallback) {
      try {
        this.onDataChangeCallback();
      } catch (err) {
        console.warn('Error in ledger store data change hook:', err);
      }
    }
  }

  /**
   * Returns instantaneous Storage Health snapshot.
   */
  public getStorageHealth(): StorageHealthStatus {
    const bytesUsed = calculateLocalStorageBytes();
    const hasLS = this.localStorageOperational;
    const hasIDB = this.indexedDbOperational;

    let activeEngine: StorageHealthStatus['activeEngine'] = 'DUAL_PERSISTENCE';
    if (hasLS && hasIDB) {
      activeEngine = 'DUAL_PERSISTENCE';
    } else if (hasIDB) {
      activeEngine = 'INDEXEDDB_ONLY';
    } else if (hasLS) {
      activeEngine = 'LOCALSTORAGE_ONLY';
    } else {
      activeEngine = 'IN_MEMORY';
    }

    let status: StorageHealthLevel = 'healthy';
    if (this.consecutiveFailures > 0 || (!hasLS && !hasIDB)) {
      status = 'error';
    } else if (
      this.lastErrorCode === 'QUOTA_EXCEEDED' ||
      !hasLS ||
      !hasIDB ||
      (this.cachedQuotaBytes && this.cachedUsageBytes && (this.cachedUsageBytes / this.cachedQuotaBytes) > 0.85)
    ) {
      status = 'warning';
    }

    let quotaPercent: number | undefined;
    if (this.cachedQuotaBytes && this.cachedUsageBytes && this.cachedQuotaBytes > 0) {
      quotaPercent = Math.round((this.cachedUsageBytes / this.cachedQuotaBytes) * 100);
    }

    return {
      status,
      activeEngine,
      localStorageOperational: this.localStorageOperational,
      indexedDbOperational: this.indexedDbOperational,
      localStorageBytesUsed: bytesUsed,
      estimatedQuotaBytes: this.cachedQuotaBytes,
      estimatedUsageBytes: this.cachedUsageBytes,
      quotaUsagePercent: quotaPercent,
      partiesCount: this.parties.filter((p) => !p.isDeleted).length,
      transactionsCount: this.transactions.filter((t) => !t.isVoided).length,
      productsCount: this.products.filter((p) => !p.isDeleted).length,
      lastSuccessfulSave: this.lastSuccessfulSave,
      lastSuccessfulLoad: this.lastSuccessfulLoad,
      lastError: this.lastError,
      lastErrorCode: this.lastErrorCode,
      consecutiveFailures: this.consecutiveFailures,
      isReconciled: true,
      lastDiagnosticTimestamp: this.lastDiagnosticTimestamp || undefined,
    };
  }

  /**
   * Refreshes navigator quota estimate and returns fresh health status.
   */
  public async refreshStorageHealth(): Promise<StorageHealthStatus> {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (est.quota) this.cachedQuotaBytes = est.quota;
        if (est.usage) this.cachedUsageBytes = est.usage;
      } catch {
        // Fallback gracefully
      }
    }
    return this.getStorageHealth();
  }

  /**
   * Runs active diagnostics: probes localStorage, IndexedDB, and balance reconciliation.
   */
  public async runStorageDiagnostics(): Promise<StorageDiagnosticResult> {
    const timestamp = new Date().toISOString();
    this.lastDiagnosticTimestamp = timestamp;

    // 1. LocalStorage Probe
    let lsPassed = false;
    let lsLatency = 0;
    let lsError: string | undefined;
    const lsStart = Date.now();
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const probeKey = '__storage_diagnostic_probe__';
        const probeVal = `test_${Date.now()}`;
        localStorage.setItem(probeKey, probeVal);
        const readVal = localStorage.getItem(probeKey);
        localStorage.removeItem(probeKey);
        if (readVal === probeVal) {
          lsPassed = true;
          this.localStorageOperational = true;
        } else {
          lsError = 'LocalStorage probe readback mismatch';
          this.localStorageOperational = false;
        }
      } else {
        lsError = 'window.localStorage is undefined or disabled';
        this.localStorageOperational = false;
      }
    } catch (e: any) {
      lsError = e?.message || 'LocalStorage access exception';
      this.localStorageOperational = false;
    }
    lsLatency = Math.max(1, Date.now() - lsStart);

    // 2. IndexedDB Probe
    const idbResult = await idbStorage.testHealth();
    this.indexedDbOperational = idbResult.operational;

    // 3. Ledger Balance Reconciliation Integrity Test
    let discrepancyCount = 0;
    for (const p of this.parties) {
      if (p.isDeleted) continue;
      const partyTxs = this.transactions.filter((t) => t.partyId === p.id);
      const computed = calculatePartyBalance(p, partyTxs);
      if (Math.abs(computed - p.currentBalance) > 0.009) {
        discrepancyCount++;
      }
    }

    // 4. Storage Quota Check
    await this.refreshStorageHealth();
    const usedBytes = calculateLocalStorageBytes();

    const allPassed = lsPassed && idbResult.operational && discrepancyCount === 0;

    let recommendation: string | undefined;
    if (!allPassed) {
      if (!lsPassed && !idbResult.operational) {
        recommendation = 'Critical: Both storage engines are unreachable. Export backup immediately.';
      } else if (!lsPassed) {
        recommendation = 'LocalStorage blocked or quota exceeded. Data is safely stored in IndexedDB.';
      } else if (!idbResult.operational) {
        recommendation = 'IndexedDB unavailable. Data is stored in LocalStorage.';
      } else if (discrepancyCount > 0) {
        recommendation = 'Minor balance discrepancies detected; run full balance reconciliation.';
      }
    }

    this.notifySubscribers();

    return {
      timestamp,
      allPassed,
      localStorageTest: { passed: lsPassed, latencyMs: lsLatency, error: lsError },
      indexedDbTest: { passed: idbResult.operational, latencyMs: idbResult.latencyMs, error: idbResult.error },
      balanceReconciliationTest: { passed: discrepancyCount === 0, discrepancyCount },
      storageUsage: {
        usedBytes,
        quotaBytes: this.cachedQuotaBytes,
        percent: this.cachedQuotaBytes && this.cachedUsageBytes ? Math.round((this.cachedUsageBytes / this.cachedQuotaBytes) * 100) : undefined,
      },
      recommendation,
    };
  }

  /**
   * Resets error flags and re-attempts synchronization.
   */
  public clearStorageError(): void {
    this.consecutiveFailures = 0;
    this.lastError = null;
    this.lastErrorCode = 'NONE';
    this.notifySubscribers();
  }

  /**
   * Forces manual sync to IndexedDB
   */
  public async forceSyncToIndexedDB(): Promise<boolean> {
    const success = await idbStorage.saveAll({
      parties: this.parties,
      products: this.products,
      transactions: this.transactions,
      expenses: this.expenses,
      stockMovements: this.stockMovements,
      dailyClosings: this.dailyClosings,
      profile: this.profile,
    });
    if (success) {
      this.indexedDbOperational = true;
      this.consecutiveFailures = 0;
      this.lastSuccessfulSave = new Date().toISOString();
    }
    this.notifySubscribers();
    return success;
  }

  public resetToDefaults(): void {
    this.parties = [...initialParties];
    this.products = [...initialProducts];
    this.transactions = [...initialTransactions];
    this.expenses = [];
    this.stockMovements = [];
    this.dailyClosings = [];
    this.profile = { ...defaultBusinessProfile };
    this.reconcileAllBalances();
    this.saveToStorage();
  }

  public clearToFreshStart(newProfile?: Partial<BusinessProfile>): void {
    this.parties = [];
    this.products = [];
    this.transactions = [];
    this.expenses = [];
    this.stockMovements = [];
    this.dailyClosings = [];
    if (newProfile) {
      this.profile = {
        ...defaultBusinessProfile,
        ...newProfile,
      };
    }
    this.saveToStorage();
  }

  public reconcileAllBalances(): void {
    this.parties = this.parties.map((p) => {
      const partyTxs = this.transactions.filter((t) => t.partyId === p.id);
      const computedBalance = calculatePartyBalance(p, partyTxs);
      return {
        ...p,
        currentBalance: computedBalance,
      };
    });
  }

  // --- Parties ---
  public getParties(includeSystemWalkIn = false): Party[] {
    return [...this.parties].filter(
      (p) => !p.isDeleted && (includeSystemWalkIn || !p.isSystemWalkIn)
    );
  }

  public getPartyById(id: string): Party | undefined {
    return this.parties.find((p) => p.id === id);
  }

  /**
   * Returns (or creates) the system walk-in cash account for instant cash sales or cash purchases
   * without forcing the merchant to register a credit customer/supplier first.
   */
  public getOrCreateWalkInParty(type: 'CUSTOMER' | 'DISTRIBUTOR', lang: 'ar' | 'en' = 'ar'): Party {
    const id = type === 'CUSTOMER' ? 'walk-in-cash-customer' : 'walk-in-cash-supplier';
    const existing = this.parties.find((p) => p.id === id);
    if (existing) {
      if (existing.isDeleted) {
        existing.isDeleted = false;
        this.saveToStorage();
      }
      return existing;
    }

    const walkIn: Party = {
      id,
      type,
      name:
        type === 'CUSTOMER'
          ? lang === 'ar'
            ? 'عميل نقدي (كاش)'
            : 'Walk-in Cash Customer'
          : lang === 'ar'
          ? 'مورد نقدي (مشتريات كاش)'
          : 'Cash Supplier / Walk-in',
      phone: '',
      address: '',
      notes: '',
      openingBalance: 0,
      currentBalance: 0,
      createdAt: new Date().toISOString(),
      isSystemWalkIn: true,
    };
    this.parties.push(walkIn);
    this.saveToStorage();
    return walkIn;
  }

  public addParty(party: Omit<Party, 'id' | 'currentBalance' | 'createdAt'>): Party {
    const opening = Number(party.openingBalance) || 0;
    const newParty: Party = {
      ...party,
      id: `party-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      openingBalance: opening,
      currentBalance: opening,
      createdAt: new Date().toISOString(),
    };
    this.parties.push(newParty);
    this.saveToStorage();
    return newParty;
  }

  public updateParty(id: string, updates: Partial<Omit<Party, 'id' | 'createdAt'>>): Party | undefined {
    const idx = this.parties.findIndex((p) => p.id === id);
    if (idx === -1) return undefined;
    this.parties[idx] = {
      ...this.parties[idx],
      ...updates,
    };
    this.reconcileAllBalances();
    this.saveToStorage();
    return this.parties[idx];
  }

  public deleteParty(id: string): boolean {
    const idx = this.parties.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.parties[idx].isDeleted = true;
    this.saveToStorage();
    return true;
  }

  // --- Transactions ---
  public getTransactions(): Transaction[] {
    return [...this.transactions].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }

  public getTransactionsByParty(partyId: string): Transaction[] {
    return this.transactions
      .filter((t) => t.partyId === partyId)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }

  public addTransaction(
    txData: Omit<Transaction, 'id' | 'receiptNumber'> & { customReceiptNumber?: string }
  ): Transaction {
    const party = this.getPartyById(txData.partyId);
    if (!party) {
      throw new Error('Target party does not exist');
    }

    const prefix =
      txData.type === 'QUOTATION'
        ? 'QOT'
        : txData.type === 'RETURN_SALE'
        ? 'RET'
        : txData.type === 'SALE_CASH'
        ? 'CSH'
        : txData.type === 'SALE_CREDIT'
        ? 'INV'
        : txData.type === 'SUPPLY_CASH'
        ? 'PUR'
        : txData.type === 'SUPPLY_CREDIT'
        ? 'SUP'
        : txData.type === 'PAYMENT_RECEIVED'
        ? 'REC'
        : 'PAY';

    const year = new Date().getFullYear();
    const count = this.transactions.filter((t) => t.type === txData.type).length + 1;
    const generatedReceipt = `${prefix}-${year}-${String(count).padStart(4, '0')}`;

    const safeTotal = Math.max(0, txData.totalAmount);
    const safePaid = Math.max(0, txData.paidAmount);
    const derivedSettlement =
      txData.settlementMode ||
      (txData.type === 'SALE_CASH' || txData.type === 'SUPPLY_CASH' || (safeTotal > 0 && safePaid >= safeTotal)
        ? 'CASH'
        : safePaid > 0
        ? 'PARTIAL'
        : 'CREDIT');

    const enrichedItems = this.attachItemCostSnapshots(txData.items || []);

    const newTx: Transaction = {
      id: `tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      partyId: txData.partyId,
      type: txData.type,
      settlementMode: derivedSettlement,
      walkInName: txData.walkInName,
      date: txData.date || new Date().toISOString(),
      items: enrichedItems,
      subtotalBeforeTax: txData.subtotalBeforeTax,
      discountAmount: txData.discountAmount,
      taxRate: txData.taxRate,
      taxAmount: txData.taxAmount,
      totalAmount: safeTotal,
      paidAmount: txData.type === 'QUOTATION' ? 0 : safePaid,
      remainingBalanceDelta: txData.remainingBalanceDelta,
      notes: txData.notes || '',
      receiptNumber: txData.customReceiptNumber || generatedReceipt,
      paymentMethod: txData.type === 'QUOTATION' ? undefined : (txData.paymentMethod || 'CASH'),
      quotationValidityDays: txData.quotationValidityDays,
      quotationTerms: txData.quotationTerms,
      isQuotationConverted: txData.isQuotationConverted,
      convertedTransactionId: txData.convertedTransactionId,
      dueDate: txData.dueDate,
      supplierInvoiceAttachment: txData.supplierInvoiceAttachment,
    };

    this.transactions.push(newTx);

    // Automatically sync product inventory stock quantities & record audit movements
    if (newTx.type === 'SALE_CASH' || newTx.type === 'SALE_CREDIT') {
      this.applyInventoryDelta(newTx.items, -1, {
        movementType: 'SALE',
        referenceId: newTx.id,
        referenceNumber: newTx.receiptNumber,
        reason: `فاتورة بيع #${newTx.receiptNumber}`,
        date: newTx.date,
      });
    } else if (newTx.type === 'SUPPLY_CASH' || newTx.type === 'SUPPLY_CREDIT') {
      this.applyInventoryDelta(newTx.items, 1, {
        movementType: 'PURCHASE',
        referenceId: newTx.id,
        referenceNumber: newTx.receiptNumber,
        reason: `فاتورة توريد #${newTx.receiptNumber}`,
        date: newTx.date,
      });
    } else if (newTx.type === 'RETURN_SALE') {
      this.applyInventoryDelta(newTx.items, 1, {
        movementType: 'RETURN',
        referenceId: newTx.id,
        referenceNumber: newTx.receiptNumber,
        reason: `مرتجع مبيعات #${newTx.receiptNumber}`,
        date: newTx.date,
      });
    }

    // Incrementally update balance instead of full reconciliation for performance
    const pIdx = this.parties.findIndex((p) => p.id === txData.partyId);
    if (pIdx !== -1) {
      const p = this.parties[pIdx];
      if (p.type === 'CUSTOMER') {
        if (newTx.type === 'SALE_CREDIT' || newTx.type === 'SALE_CASH') {
          p.currentBalance += (newTx.totalAmount - newTx.paidAmount);
        } else if (newTx.type === 'PAYMENT_RECEIVED') {
          p.currentBalance -= newTx.paidAmount;
        } else if (newTx.type === 'RETURN_SALE') {
          p.currentBalance -= (newTx.totalAmount - newTx.paidAmount);
        }
        // QUOTATION has 0 impact on customer balance
      } else {
        if (newTx.type === 'SUPPLY_CREDIT' || newTx.type === 'SUPPLY_CASH') {
          p.currentBalance += (newTx.totalAmount - newTx.paidAmount);
        } else if (newTx.type === 'PAYMENT_PAID') {
          p.currentBalance -= newTx.paidAmount;
        }
      }
      p.currentBalance = Math.round(p.currentBalance * 100) / 100;
    }

    this.saveToStorage();
    return newTx;
  }

  private findProductForItem(item: { productId?: string; name?: string }): Product | undefined {
    let product: Product | undefined;
    if (item.productId) {
      product = this.products.find((p) => p.id === item.productId && !p.isDeleted);
    }
    if (!product && item.name) {
      const normalized = item.name.trim().toLowerCase();
      product = this.products.find(
        (p) => !p.isDeleted && p.name.trim().toLowerCase() === normalized
      );
    }
    return product;
  }

  private attachItemCostSnapshots(items: LineItem[]): LineItem[] {
    return items.map((item) => {
      if (typeof item.unitCost === 'number' && Number.isFinite(item.unitCost)) {
        return item;
      }
      const matched = this.findProductForItem(item);
      if (matched && Number.isFinite(matched.defaultCostPrice)) {
        return {
          ...item,
          productId: item.productId || matched.id,
          unitCost: Math.max(0, matched.defaultCostPrice),
        };
      }
      return item;
    });
  }

  private recordStockMovement(movement: Omit<StockMovement, 'id'>): StockMovement {
    const entry: StockMovement = {
      ...movement,
      id: `sm-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    this.stockMovements.unshift(entry);
    // Keep last 1500 movements to prevent localStorage bloat on long-lived shops
    if (this.stockMovements.length > 1500) {
      this.stockMovements = this.stockMovements.slice(0, 1500);
    }
    return entry;
  }

  private applyInventoryDelta(
    items: Transaction['items'] | undefined,
    direction: -1 | 1,
    meta?: {
      movementType: StockMovementType;
      referenceId?: string;
      referenceNumber?: string;
      reason: string;
      date?: string;
    }
  ): void {
    if (!items || items.length === 0) return;
    for (const item of items) {
      const qty = Number(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) continue;

      const product = this.findProductForItem(item);
      if (!product) continue;

      const current =
        typeof product.stockQuantity === 'number' && Number.isFinite(product.stockQuantity)
          ? product.stockQuantity
          : 0;
      const next =
        direction === -1
          ? Math.max(0, Math.round((current - qty) * 1000) / 1000)
          : Math.max(0, Math.round((current + qty) * 1000) / 1000);
      const actualDelta = Math.round((next - current) * 1000) / 1000;

      product.stockQuantity = next;

      if (meta && actualDelta !== 0) {
        this.recordStockMovement({
          productId: product.id,
          productName: product.name,
          date: meta.date || new Date().toISOString(),
          type: meta.movementType,
          quantityDelta: actualDelta,
          previousStock: current,
          newStock: next,
          referenceId: meta.referenceId,
          referenceNumber: meta.referenceNumber,
          reason: meta.reason,
        });
      }
    }
  }

  public voidTransaction(id: string, reason = 'إلغاء القيد بواسطة المستخدم'): boolean {
    const idx = this.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    const existing = this.transactions[idx];
    const wasVoided = Boolean(existing.isVoided);

    this.transactions[idx] = {
      ...existing,
      isVoided: true,
      voidedAt: new Date().toISOString(),
      voidReason: reason,
    };

    if (!wasVoided) {
      if (existing.type === 'SALE_CASH' || existing.type === 'SALE_CREDIT') {
        this.applyInventoryDelta(existing.items, 1, {
          movementType: 'VOID_REVERSAL',
          referenceId: existing.id,
          referenceNumber: existing.receiptNumber,
          reason: `عكس إلغاء فاتورة #${existing.receiptNumber}`,
        });
      } else if (
        existing.type === 'SUPPLY_CASH' ||
        existing.type === 'SUPPLY_CREDIT' ||
        existing.type === 'RETURN_SALE'
      ) {
        this.applyInventoryDelta(existing.items, -1, {
          movementType: 'VOID_REVERSAL',
          referenceId: existing.id,
          referenceNumber: existing.receiptNumber,
          reason: `عكس إلغاء سند #${existing.receiptNumber}`,
        });
      }
    }

    const party = this.parties.find(p => p.id === this.transactions[idx].partyId);
    if (party) {
      party.currentBalance = calculatePartyBalance(party, this.getTransactionsByParty(party.id));
    }
    this.saveToStorage();
    return true;
  }

  /**
   * Validates whether an invoice or document can be modified:
   * Modifications are strictly allowed for 5 days after issuance and if not voided.
   */
  public canModifyInvoice(tx: Transaction): {
    allowed: boolean;
    reason?: string;
    remainingDays?: number;
    remainingHours?: number;
  } {
    if (!tx) return { allowed: false, reason: 'الفاتورة غير موجودة' };
    if (tx.isVoided) {
      return { allowed: false, reason: 'لا يمكن تعديل فاتورة ملغاة ومبطلة' };
    }
    const txTime = new Date(tx.date).getTime();
    if (isNaN(txTime)) {
      return { allowed: false, reason: 'تاريخ الفاتورة غير صالح' };
    }
    const now = Date.now();
    const elapsedMs = now - txTime;
    const maxMs = 5 * 24 * 60 * 60 * 1000; // 5 calendar days (120 hours)
    if (elapsedMs > maxMs) {
      return {
        allowed: false,
        reason: 'انتهت مهلة التعديل (مسموح بتعديل الفاتورة خلال 5 أيام فقط من تاريخ إصدارها)',
        remainingDays: 0,
        remainingHours: 0,
      };
    }
    const remainingMs = Math.max(0, maxMs - elapsedMs);
    const remainingHours = Math.floor(remainingMs / (1000 * 60 * 60));
    const remainingDays = Math.ceil(remainingHours / 24);
    return {
      allowed: true,
      remainingDays,
      remainingHours,
    };
  }

  /**
   * Modifies an existing invoice within the 5-day grace period,
   * updates line items and totals, and recalculates the party balance.
   */
  public updateTransaction(
    id: string,
    updatedData: Partial<Transaction>
  ): Transaction {
    const idx = this.transactions.findIndex((t) => t.id === id);
    if (idx === -1) {
      throw new Error('Transaction not found');
    }
    const existing = this.transactions[idx];
    const check = this.canModifyInvoice(existing);
    if (!check.allowed) {
      throw new Error(check.reason || 'Cannot modify this invoice (5-day window expired or voided)');
    }

    const nextItems = updatedData.items
      ? this.attachItemCostSnapshots(updatedData.items)
      : existing.items;

    const updatedTx: Transaction = {
      ...existing,
      ...updatedData,
      items: nextItems,
      id: existing.id,
      receiptNumber: existing.receiptNumber, // Retain official invoice sequence number
      partyId: updatedData.partyId || existing.partyId,
      type: updatedData.type || existing.type,
      date: existing.date, // Retain original issue timestamp
      updatedAt: new Date().toISOString(),
      isModified: true,
    };

    // Reconcile inventory delta cleanly when items or transaction type changed
    if (!existing.isVoided && updatedData.items) {
      const oldDir: -1 | 1 | 0 =
        existing.type === 'SALE_CASH' || existing.type === 'SALE_CREDIT'
          ? -1
          : existing.type === 'SUPPLY_CASH' || existing.type === 'SUPPLY_CREDIT' || existing.type === 'RETURN_SALE'
          ? 1
          : 0;
      const newDir: -1 | 1 | 0 =
        updatedTx.type === 'SALE_CASH' || updatedTx.type === 'SALE_CREDIT'
          ? -1
          : updatedTx.type === 'SUPPLY_CASH' || updatedTx.type === 'SUPPLY_CREDIT' || updatedTx.type === 'RETURN_SALE'
          ? 1
          : 0;

      if (oldDir !== 0) {
        this.applyInventoryDelta(existing.items, (oldDir * -1) as -1 | 1, {
          movementType: 'INVOICE_EDIT',
          referenceId: existing.id,
          referenceNumber: existing.receiptNumber,
          reason: `تعديل فاتورة #${existing.receiptNumber} (عكس السابق)`,
        });
      }
      if (newDir !== 0) {
        this.applyInventoryDelta(updatedTx.items, newDir as -1 | 1, {
          movementType: 'INVOICE_EDIT',
          referenceId: updatedTx.id,
          referenceNumber: updatedTx.receiptNumber,
          reason: `تعديل فاتورة #${updatedTx.receiptNumber} (تحديث الكميات)`,
        });
      }
    }

    this.transactions[idx] = updatedTx;

    // Recalculate party balance
    const party = this.parties.find((p) => p.id === updatedTx.partyId);
    if (party) {
      party.currentBalance = calculatePartyBalance(party, this.getTransactionsByParty(party.id));
    }
    // If party was changed, recalculate previous party balance too
    if (updatedData.partyId && updatedData.partyId !== existing.partyId) {
      const oldParty = this.parties.find((p) => p.id === existing.partyId);
      if (oldParty) {
        oldParty.currentBalance = calculatePartyBalance(oldParty, this.getTransactionsByParty(oldParty.id));
      }
    }

    this.saveToStorage();
    return updatedTx;
  }

  public convertQuotationToInvoice(quotationId: string): Transaction {
    const qIdx = this.transactions.findIndex((t) => t.id === quotationId);
    if (qIdx === -1) {
      throw new Error('Quotation not found');
    }
    const quotation = this.transactions[qIdx];
    if (quotation.type !== 'QUOTATION') {
      throw new Error('Transaction is not a quotation');
    }
    if (quotation.isQuotationConverted) {
      throw new Error('Quotation has already been converted to an invoice');
    }

    // Create the new SALE_CREDIT transaction
    const newInvoice = this.addTransaction({
      partyId: quotation.partyId,
      type: 'SALE_CREDIT',
      date: new Date().toISOString(),
      items: quotation.items || [],
      subtotalBeforeTax: quotation.subtotalBeforeTax,
      discountAmount: quotation.discountAmount,
      taxRate: quotation.taxRate,
      taxAmount: quotation.taxAmount,
      totalAmount: quotation.totalAmount,
      paidAmount: 0, // Unpaid credit invoice by default
      remainingBalanceDelta: quotation.totalAmount,
      notes: quotation.notes
        ? `${quotation.notes} (محولة من عرض سعر #${quotation.receiptNumber})`
        : `محولة من عرض سعر #${quotation.receiptNumber}`,
      paymentMethod: quotation.paymentMethod || 'CASH',
    });

    // Mark quotation as converted
    this.transactions[qIdx] = {
      ...quotation,
      isQuotationConverted: true,
      convertedTransactionId: newInvoice.id,
    };
    this.saveToStorage();

    return newInvoice;
  }

  public deleteTransaction(id: string): boolean {
    const idx = this.transactions.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    const tx = this.transactions[idx];

    if (!tx.isVoided) {
      if (tx.type === 'SALE_CASH' || tx.type === 'SALE_CREDIT') {
        this.applyInventoryDelta(tx.items, 1, {
          movementType: 'VOID_REVERSAL',
          referenceId: tx.id,
          referenceNumber: tx.receiptNumber,
          reason: `حذف فاتورة #${tx.receiptNumber}`,
        });
      } else if (tx.type === 'SUPPLY_CASH' || tx.type === 'SUPPLY_CREDIT' || tx.type === 'RETURN_SALE') {
        this.applyInventoryDelta(tx.items, -1, {
          movementType: 'VOID_REVERSAL',
          referenceId: tx.id,
          referenceNumber: tx.receiptNumber,
          reason: `حذف سند #${tx.receiptNumber}`,
        });
      }
    }

    this.transactions.splice(idx, 1);

    const party = this.parties.find(p => p.id === tx.partyId);
    if (party) {
      party.currentBalance = calculatePartyBalance(party, this.getTransactionsByParty(party.id));
    }

    this.saveToStorage();
    return true;
  }

  // --- Products & Inventory Movements ---
  public getProducts(): Product[] {
    return [...this.products].filter(p => !p.isDeleted);
  }

  public getLowStockProducts(): Product[] {
    return this.getProducts()
      .filter((p) => isProductLowOrOut(p))
      .sort((a, b) => (Number(a.stockQuantity) || 0) - (Number(b.stockQuantity) || 0));
  }

  public getStockMovements(productId?: string): StockMovement[] {
    const list = productId
      ? this.stockMovements.filter((m) => m.productId === productId)
      : this.stockMovements;
    return [...list].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  public adjustProductStock(
    productId: string,
    mode: 'IN' | 'OUT' | 'SET',
    quantity: number,
    reason: string
  ): StockMovement | undefined {
    const idx = this.products.findIndex((p) => p.id === productId && !p.isDeleted);
    if (idx === -1) return undefined;
    const product = this.products[idx];
    const cleanQty = Number.isFinite(quantity) ? Math.max(0, quantity) : 0;
    const prev = Number(product.stockQuantity) || 0;

    let next = prev;
    let movementType: StockMovementType = 'STOCKTAKE';
    if (mode === 'IN') {
      next = Math.round((prev + cleanQty) * 1000) / 1000;
      movementType = 'ADJUSTMENT_IN';
    } else if (mode === 'OUT') {
      next = Math.max(0, Math.round((prev - cleanQty) * 1000) / 1000);
      movementType = 'ADJUSTMENT_OUT';
    } else {
      next = Math.max(0, Math.round(cleanQty * 1000) / 1000);
      movementType = 'STOCKTAKE';
    }

    const delta = Math.round((next - prev) * 1000) / 1000;
    product.stockQuantity = next;

    const movement = this.recordStockMovement({
      productId: product.id,
      productName: product.name,
      date: new Date().toISOString(),
      type: movementType,
      quantityDelta: delta,
      previousStock: prev,
      newStock: next,
      reason: reason.trim() || (mode === 'IN' ? 'إضافة يدوية' : mode === 'OUT' ? 'صرف / تالف' : 'جرد فعلي'),
    });

    this.saveToStorage();
    this.notifySubscribers();
    return movement;
  }

  public addProduct(product: Omit<Product, 'id'>): Product {
    const normalizedStock =
      typeof product.stockQuantity === 'number' && Number.isFinite(product.stockQuantity)
        ? Math.max(0, Math.round(product.stockQuantity * 1000) / 1000)
        : 0;
    const normalizedMinStock =
      typeof product.minStockLevel === 'number' && Number.isFinite(product.minStockLevel)
        ? Math.max(0, Math.round(product.minStockLevel * 1000) / 1000)
        : 5;
    const newProduct: Product = {
      ...product,
      category: product.category?.trim() || undefined,
      stockQuantity: normalizedStock,
      minStockLevel: normalizedMinStock,
      id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
    };
    this.products.push(newProduct);
    if (normalizedStock > 0) {
      this.recordStockMovement({
        productId: newProduct.id,
        productName: newProduct.name,
        date: new Date().toISOString(),
        type: 'INITIAL',
        quantityDelta: normalizedStock,
        previousStock: 0,
        newStock: normalizedStock,
        reason: 'رصيد افتتاحي للصنف',
      });
    }
    this.saveToStorage();
    return newProduct;
  }

  public updateProduct(id: string, updates: Partial<Omit<Product, 'id'>>): Product | undefined {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) return undefined;
    const existing = this.products[idx];
    const prevStock = Number(existing.stockQuantity) || 0;
    const cleanUpdates = { ...updates };
    if (cleanUpdates.stockQuantity !== undefined) {
      cleanUpdates.stockQuantity =
        typeof cleanUpdates.stockQuantity === 'number' && Number.isFinite(cleanUpdates.stockQuantity)
          ? Math.max(0, Math.round(cleanUpdates.stockQuantity * 1000) / 1000)
          : 0;
    }
    if (cleanUpdates.minStockLevel !== undefined) {
      cleanUpdates.minStockLevel =
        typeof cleanUpdates.minStockLevel === 'number' && Number.isFinite(cleanUpdates.minStockLevel)
          ? Math.max(0, Math.round(cleanUpdates.minStockLevel * 1000) / 1000)
          : 5;
    }
    this.products[idx] = { ...existing, ...cleanUpdates };

    // Log direct stock edits automatically so the audit trail stays accurate
    if (cleanUpdates.stockQuantity !== undefined && cleanUpdates.stockQuantity !== prevStock) {
      const delta = Math.round((cleanUpdates.stockQuantity - prevStock) * 1000) / 1000;
      this.recordStockMovement({
        productId: existing.id,
        productName: this.products[idx].name,
        date: new Date().toISOString(),
        type: delta > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        quantityDelta: delta,
        previousStock: prevStock,
        newStock: cleanUpdates.stockQuantity,
        reason: 'تعديل رصيد الصنف',
      });
    }

    this.saveToStorage();
    return this.products[idx];
  }

  public deleteProduct(id: string): boolean {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    this.products[idx].isDeleted = true;
    this.saveToStorage();
    return true;
  }

  // --- Operating Expenses (المصاريف التشغيلية) ---
  public getExpenses(): Expense[] {
    return [...this.expenses]
      .filter((e) => !e.isDeleted)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  public addExpense(data: Omit<Expense, 'id' | 'createdAt'>): Expense {
    const safeAmount = Math.max(0, Math.round((Number(data.amount) || 0) * 100) / 100);
    const expense: Expense = {
      ...data,
      id: `exp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      title: data.title.trim(),
      amount: safeAmount,
      date: data.date || new Date().toISOString(),
      paymentMethod: data.paymentMethod || 'CASH',
      vendorName: data.vendorName?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    this.expenses.unshift(expense);
    this.saveToStorage();
    this.notifySubscribers();
    return expense;
  }

  public updateExpense(
    id: string,
    updates: Partial<Omit<Expense, 'id' | 'createdAt'>>
  ): Expense | undefined {
    const idx = this.expenses.findIndex((e) => e.id === id);
    if (idx === -1) return undefined;
    const cleanUpdates = { ...updates };
    if (cleanUpdates.amount !== undefined) {
      cleanUpdates.amount = Math.max(0, Math.round((Number(cleanUpdates.amount) || 0) * 100) / 100);
    }
    if (cleanUpdates.title !== undefined) {
      cleanUpdates.title = cleanUpdates.title.trim();
    }
    this.expenses[idx] = { ...this.expenses[idx], ...cleanUpdates };
    this.saveToStorage();
    this.notifySubscribers();
    return this.expenses[idx];
  }

  public deleteExpense(id: string): boolean {
    const idx = this.expenses.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    this.expenses[idx].isDeleted = true;
    this.saveToStorage();
    this.notifySubscribers();
    return true;
  }

  public exportExpensesCSV(): string {
    const BOM = '\uFEFF';
    const headers = ['المعرف', 'التاريخ', 'الفئة', 'البيان', 'المبلغ', 'طريقة الدفع', 'المستفيد', 'ملاحظات'];
    const rows = this.getExpenses().map((e) => [
      `"${e.id}"`,
      `"${e.date.split('T')[0]}"`,
      `"${e.category}"`,
      `"${(e.title || '').replace(/"/g, '""')}"`,
      e.amount.toFixed(2),
      `"${e.paymentMethod}"`,
      `"${(e.vendorName || '').replace(/"/g, '""')}"`,
      `"${(e.notes || '').replace(/"/g, '""')}"`,
    ]);
    return BOM + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }

  // --- Profile ---
  public getProfile(): BusinessProfile {
    return { ...this.profile };
  }

  public updateProfile(updates: Partial<BusinessProfile>): BusinessProfile {
    this.profile = { ...this.profile, ...updates };
    this.saveToStorage();
    return { ...this.profile };
  }

  // --- Summary Metrics for Dashboard ---
  public getDashboardMetrics() {
    const customers = this.parties.filter((p) => !p.isDeleted && p.type === 'CUSTOMER');
    const distributors = this.parties.filter((p) => !p.isDeleted && p.type === 'DISTRIBUTOR');

    // Total Money Owed to Me (مستحقات - له): Sum of positive active customer balances
    const totalOwedToMe = customers.reduce((sum, c) => sum + Math.max(0, c.currentBalance), 0);

    // Total Money I Owe (التزامات - عليه): Sum of positive active distributor balances
    const totalIOwe = distributors.reduce((sum, d) => sum + Math.max(0, d.currentBalance), 0);

    // Today's Cash & Credit Sales Breakdown
    const today = new Date().toISOString().split('T')[0];
    const todaysTransactions = this.transactions.filter(
      (t) => !t.isVoided && t.date.startsWith(today)
    );

    const todaysSales = todaysTransactions.filter(
      (t) => t.type === 'SALE_CASH' || t.type === 'SALE_CREDIT'
    );

    const cashSalesToday = todaysSales.reduce((sum, t) => sum + Math.max(0, t.paidAmount), 0);
    const creditSalesToday = todaysSales.reduce(
      (sum, t) => sum + Math.max(0, t.totalAmount - t.paidAmount),
      0
    );
    const totalSalesToday = cashSalesToday + creditSalesToday;

    const receiptsToday = todaysTransactions
      .filter((t) => t.type === 'PAYMENT_RECEIVED')
      .reduce((sum, t) => sum + Math.max(0, t.paidAmount), 0);

    const cashPurchasesToday = todaysTransactions
      .filter((t) => t.type === 'SUPPLY_CASH' || t.type === 'SUPPLY_CREDIT')
      .reduce((sum, t) => sum + Math.max(0, t.paidAmount), 0);

    const cashCollectedToday = receiptsToday + cashSalesToday;

    // Today & Month P&L + Expenses + Inventory Alerts
    const activeExpenses = this.getExpenses();
    const todaysExpensesList = activeExpenses.filter((e) => e.date.startsWith(today));
    const expensesToday = todaysExpensesList.reduce((sum, e) => sum + Math.max(0, e.amount), 0);
    const cashExpensesToday = todaysExpensesList
      .filter((e) => e.paymentMethod === 'CASH')
      .reduce((sum, e) => sum + Math.max(0, e.amount), 0);

    const todayPnl = calculateProfitAndLoss(
      this.transactions,
      activeExpenses,
      this.products,
      today,
      today
    );

    const nowDate = new Date();
    const monthStart = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-01`;
    const monthPnl = calculateProfitAndLoss(
      this.transactions,
      activeExpenses,
      this.products,
      monthStart,
      today
    );

    const activeProducts = this.getProducts();
    let lowStockCount = 0;
    let outOfStockCount = 0;
    for (const prod of activeProducts) {
      if (!isProductLowOrOut(prod)) continue;
      const st = getProductStockStatus(prod);
      if (st === 'OUT') outOfStockCount += 1;
      else if (st === 'LOW') lowStockCount += 1;
    }

    return {
      totalOwedToMe: Math.round(totalOwedToMe * 100) / 100,
      totalIOwe: Math.round(totalIOwe * 100) / 100,
      cashCollectedToday: Math.round(cashCollectedToday * 100) / 100,
      netWorkingCapital: Math.round((totalOwedToMe - totalIOwe) * 100) / 100,
      cashSalesToday: Math.round(cashSalesToday * 100) / 100,
      creditSalesToday: Math.round(creditSalesToday * 100) / 100,
      totalSalesToday: Math.round(totalSalesToday * 100) / 100,
      receiptsToday: Math.round(receiptsToday * 100) / 100,
      cashPurchasesToday: Math.round(cashPurchasesToday * 100) / 100,
      expensesToday: Math.round(expensesToday * 100) / 100,
      cashExpensesToday: Math.round(cashExpensesToday * 100) / 100,
      grossProfitToday: todayPnl.grossProfit,
      netProfitToday: todayPnl.netProfit,
      expensesThisMonth: monthPnl.operatingExpenses,
      netProfitThisMonth: monthPnl.netProfit,
      lowStockCount: lowStockCount + outOfStockCount,
      outOfStockCount,
    };
  }

  // --- SQLite Export / Backup (v2.0 full ERP, backward compatible with v1.0) ---
  public exportDataJSON(): string {
    return JSON.stringify(
      {
        version: '2.0',
        engine: 'SQLite-Relational-Virtual-ERP',
        exportedAt: new Date().toISOString(),
        profile: this.profile,
        parties: this.parties,
        products: this.products,
        transactions: this.transactions,
        expenses: this.expenses,
        stockMovements: this.stockMovements,
        dailyClosings: this.dailyClosings,
      },
      null,
      2
    );
  }

  public importDataJSON(jsonString: string): boolean {
    try {
      if (!jsonString || typeof jsonString !== 'string') {
        this.lastErrorCode = 'DESERIALIZATION_FAILED';
        this.lastError = 'Invalid JSON: payload is empty or not a string';
        this.notifySubscribers();
        return false;
      }
      const data = JSON.parse(jsonString);
      if (!data || typeof data !== 'object') {
        this.lastErrorCode = 'DESERIALIZATION_FAILED';
        this.lastError = 'Invalid backup structure: root must be an object';
        this.notifySubscribers();
        return false;
      }
      if (data.parties && Array.isArray(data.parties)) {
        this.parties = data.parties;
      }
      if (data.products && Array.isArray(data.products)) {
        this.products = data.products;
      }
      if (data.transactions && Array.isArray(data.transactions)) {
        this.transactions = data.transactions;
      }
      this.expenses = Array.isArray(data.expenses) ? data.expenses : [];
      this.stockMovements = Array.isArray(data.stockMovements) ? data.stockMovements : [];
      this.dailyClosings = Array.isArray(data.dailyClosings) ? data.dailyClosings : [];
      if (data.profile && typeof data.profile === 'object') {
        this.profile = { ...defaultBusinessProfile, ...data.profile };
      }
      this.reconcileAllBalances();
      this.saveToStorage();
      this.lastErrorCode = 'NONE';
      this.lastError = null;
      this.notifySubscribers();
      return true;
    } catch (e: any) {
      console.error('Failed to import database JSON:', e);
      this.lastErrorCode = 'DESERIALIZATION_FAILED';
      this.lastError = e?.message || 'Failed to parse JSON backup payload';
      this.notifySubscribers();
      return false;
    }
  }

  // --- Daily Cash Register Reconciliation (قفل الصندوق / Z-Report) ---
  public getDailyClosingSessions(): DailyClosingSession[] {
    return [...this.dailyClosings].sort((a, b) => new Date(b.closedAt).getTime() - new Date(a.closedAt).getTime());
  }

  public saveDailyClosingSession(session: DailyClosingSession): void {
    const existingIndex = this.dailyClosings.findIndex((s) => s.id === session.id || s.date === session.date);
    if (existingIndex >= 0) {
      this.dailyClosings[existingIndex] = session;
    } else {
      this.dailyClosings.unshift(session);
    }
    this.saveToStorage();
    this.notifySubscribers();
  }

  // --- Debt Aging Analysis (أعمار الديون) ---
  public calculateDebtAging(partyId?: string): DebtAgingBucket {
    const now = new Date().getTime();
    const bucket: DebtAgingBucket = {
      current: 0,
      overdue30: 0,
      overdue60: 0,
      overdue90Plus: 0,
      total: 0,
    };

    // Filter relevant credit sales with unpaid portions
    const activeDebts = this.transactions.filter((tx) => {
      if (tx.isVoided || tx.type === 'QUOTATION') return false;
      if (tx.type !== 'SALE_CREDIT') return false;
      if (partyId && tx.partyId !== partyId) return false;
      const unpaid = tx.totalAmount - tx.paidAmount;
      return unpaid > 0;
    });

    for (const tx of activeDebts) {
      const unpaid = tx.totalAmount - tx.paidAmount;
      const refDate = tx.dueDate ? new Date(tx.dueDate).getTime() : new Date(tx.date).getTime();
      const diffDays = Math.max(0, Math.floor((now - refDate) / (1000 * 60 * 60 * 24)));

      if (diffDays <= 30) {
        bucket.current += unpaid;
      } else if (diffDays <= 60) {
        bucket.overdue30 += unpaid;
      } else if (diffDays <= 90) {
        bucket.overdue60 += unpaid;
      } else {
        bucket.overdue90Plus += unpaid;
      }
      bucket.total += unpaid;
    }

    bucket.current = Math.round(bucket.current * 100) / 100;
    bucket.overdue30 = Math.round(bucket.overdue30 * 100) / 100;
    bucket.overdue60 = Math.round(bucket.overdue60 * 100) / 100;
    bucket.overdue90Plus = Math.round(bucket.overdue90Plus * 100) / 100;
    bucket.total = Math.round(bucket.total * 100) / 100;

    return bucket;
  }

  // --- Party Merging & Duplicate Resolution (دمج الحسابات) ---
  public mergeParties(sourcePartyId: string, targetPartyId: string): boolean {
    if (!sourcePartyId || !targetPartyId || sourcePartyId === targetPartyId) return false;

    const sourceParty = this.parties.find((p) => p.id === sourcePartyId);
    const targetParty = this.parties.find((p) => p.id === targetPartyId);
    if (!sourceParty || !targetParty) return false;

    // 1. Reassign all transactions from source to target
    this.transactions = this.transactions.map((tx) => {
      if (tx.partyId === sourcePartyId) {
        return {
          ...tx,
          partyId: targetPartyId,
          notes: tx.notes ? `${tx.notes} (مدمج من: ${sourceParty.name})` : `مدمج من: ${sourceParty.name}`,
        };
      }
      return tx;
    });

    // 2. Transfer opening balance
    targetParty.openingBalance = (targetParty.openingBalance || 0) + (sourceParty.openingBalance || 0);

    // 3. Append notes
    targetParty.notes = `${targetParty.notes || ''}\n[تم دمج حساب ${sourceParty.name} (${sourceParty.phone || ''}) بتاريخ ${new Date().toISOString().split('T')[0]}]`.trim();

    // 4. Mark source party as deleted
    sourceParty.isDeleted = true;
    sourceParty.notes = `${sourceParty.notes || ''}\n[حساب مدمج في: ${targetParty.name}]`.trim();

    // 5. Recalculate deterministic balances
    this.reconcileAllBalances();
    this.saveToStorage();
    this.notifySubscribers();
    return true;
  }

  // --- CSV / Excel Portability (with UTF-8 BOM) ---
  public exportPartiesCSV(): string {
    const BOM = '\uFEFF';
    const headers = ['المعرف', 'النوع', 'الاسم', 'رقم الجوال', 'الحي_المنطقة', 'العنوان', 'الرصيد_الحالي', 'الرصيد_الافتتاحي', 'ملاحظات'];
    const rows = this.parties
      .filter((p) => !p.isDeleted)
      .map((p) => [
        `"${p.id}"`,
        `"${p.type === 'CUSTOMER' ? 'عميل' : 'مورد'}"`,
        `"${(p.name || '').replace(/"/g, '""')}"`,
        `"${(p.phone || '').replace(/"/g, '""')}"`,
        `"${(p.region || '').replace(/"/g, '""')}"`,
        `"${(p.address || '').replace(/"/g, '""')}"`,
        p.currentBalance.toFixed(2),
        (p.openingBalance || 0).toFixed(2),
        `"${(p.notes || '').replace(/"/g, '""')}"`,
      ]);

    return BOM + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }

  public exportProductsCSV(): string {
    const BOM = '\uFEFF';
    const headers = ['المعرف', 'اسم الصنف', 'الوحدة', 'سعر البيع الافتراضي', 'سعر التكلفة الافتراضي', 'الباركود', 'الكمية', 'حد_الطلب', 'الفئة'];
    const rows = this.products
      .filter((p) => !p.isDeleted)
      .map((p) => [
        `"${p.id}"`,
        `"${(p.name || '').replace(/"/g, '""')}"`,
        `"${(p.unit || '').replace(/"/g, '""')}"`,
        p.defaultSalePrice.toFixed(2),
        p.defaultCostPrice.toFixed(2),
        `"${(p.barcode || '').replace(/"/g, '""')}"`,
        String(p.stockQuantity ?? 0),
        String(p.minStockLevel ?? 5),
        `"${(p.category || '').replace(/"/g, '""')}"`,
      ]);

    return BOM + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }

  public importPartiesCSV(csvContent: string): { imported: number; errors: string[] } {
    const errors: string[] = [];
    let count = 0;
    try {
      const clean = csvContent.replace(/^\uFEFF/, '').trim();
      const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length <= 1) return { imported: 0, errors: ['الملف فارغ أو لا يحتوي على بيانات'] };

      // Skip header
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        // Parse CSV line taking quotes into account
        const parts: string[] = [];
        let curr = '';
        let inQuotes = false;
        for (let c = 0; c < line.length; c++) {
          const char = line[c];
          if (char === '"') {
            if (inQuotes && line[c + 1] === '"') {
              curr += '"';
              c++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            parts.push(curr.trim());
            curr = '';
          } else {
            curr += char;
          }
        }
        parts.push(curr.trim());

        const name = parts[2] || parts[0] || '';
        if (!name) continue;

        const phone = parts[3] || parts[1] || '';
        const region = parts[4] || '';
        const address = parts[5] || '';
        const opening = parseFloat(parts[7] || '0') || 0;
        const notes = parts[8] || '';
        const typeStr = (parts[1] || '').toLowerCase();
        const type: 'CUSTOMER' | 'DISTRIBUTOR' = typeStr.includes('مورد') || typeStr.includes('distributor') ? 'DISTRIBUTOR' : 'CUSTOMER';

        this.addParty({
          name,
          phone,
          region: region || undefined,
          address,
          openingBalance: opening,
          notes,
          type,
        });
        count++;
      }
    } catch (err: any) {
      errors.push(err?.message || 'خطأ أثناء تحليل ملف CSV');
    }
    return { imported: count, errors };
  }

  public importProductsCSV(csvContent: string): { imported: number; errors: string[] } {
    const errors: string[] = [];
    let count = 0;
    try {
      const clean = csvContent.replace(/^\uFEFF/, '').trim();
      const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length <= 1) return { imported: 0, errors: ['الملف فارغ أو لا يحتوي على بيانات'] };

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        const parts: string[] = [];
        let curr = '';
        let inQuotes = false;
        for (let c = 0; c < line.length; c++) {
          const char = line[c];
          if (char === '"') {
            if (inQuotes && line[c + 1] === '"') {
              curr += '"';
              c++;
            } else {
              inQuotes = !inQuotes;
            }
          } else if (char === ',' && !inQuotes) {
            parts.push(curr.trim());
            curr = '';
          } else {
            curr += char;
          }
        }
        parts.push(curr.trim());

        const name = parts[1] || parts[0] || '';
        if (!name) continue;

        const unit = parts[2] || 'قطعة';
        const salePrice = parseFloat(parts[3] || '0') || 0;
        const costPrice = parseFloat(parts[4] || '0') || 0;
        const barcode = parts[5] || '';
        const stockQty = parts[6] !== undefined && parts[6] !== '' ? parseFloat(parts[6]) || 0 : 0;
        const minStock = parts[7] !== undefined && parts[7] !== '' ? parseFloat(parts[7]) || 5 : 5;
        const category = parts[8] || '';

        this.addProduct({
          name,
          unit,
          defaultSalePrice: salePrice,
          defaultCostPrice: costPrice,
          barcode,
          stockQuantity: stockQty,
          minStockLevel: minStock,
          category: category || undefined,
        });
        count++;
      }
    } catch (err: any) {
      errors.push(err?.message || 'خطأ أثناء تحليل ملف CSV');
    }
    return { imported: count, errors };
  }
}
