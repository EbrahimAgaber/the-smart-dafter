import { BusinessProfile, DailyClosingSession, Expense, Party, Product, StockMovement, Transaction } from '../types';

const DB_NAME = 'daftar_smart_db';
const DB_VERSION = 2;

export interface StoredData {
  parties: Party[];
  products: Product[];
  transactions: Transaction[];
  profile: BusinessProfile;
  expenses?: Expense[];
  stockMovements?: StockMovement[];
  dailyClosings?: DailyClosingSession[];
}

export class IndexedDBStorage {
  private dbPromise: Promise<IDBDatabase | null>;

  constructor() {
    this.dbPromise = this.initDB();
  }

  private initDB(): Promise<IDBDatabase | null> {
    if (typeof window === 'undefined' || !window.indexedDB) {
      console.warn('IndexedDB not supported in this environment, falling back to memory/localStorage.');
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = (event.target as IDBOpenDBRequest).result;
          if (!db.objectStoreNames.contains('parties')) {
            db.createObjectStore('parties', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('products')) {
            db.createObjectStore('products', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('transactions')) {
            const txStore = db.createObjectStore('transactions', { keyPath: 'id' });
            txStore.createIndex('partyId', 'partyId', { unique: false });
            txStore.createIndex('date', 'date', { unique: false });
          }
          if (!db.objectStoreNames.contains('expenses')) {
            const expStore = db.createObjectStore('expenses', { keyPath: 'id' });
            expStore.createIndex('date', 'date', { unique: false });
          }
          if (!db.objectStoreNames.contains('stockMovements')) {
            const smStore = db.createObjectStore('stockMovements', { keyPath: 'id' });
            smStore.createIndex('productId', 'productId', { unique: false });
            smStore.createIndex('date', 'date', { unique: false });
          }
          if (!db.objectStoreNames.contains('metadata')) {
            db.createObjectStore('metadata', { keyPath: 'key' });
          }
        };

        request.onsuccess = () => {
          resolve(request.result);
        };

        request.onerror = (err) => {
          console.error('IndexedDB open failed, falling back:', err);
          resolve(null);
        };
      } catch (err) {
        console.error('IndexedDB initialization error:', err);
        resolve(null);
      }
    });
  }

  public async saveAll(data: StoredData): Promise<boolean> {
    const db = await this.dbPromise;
    if (!db) return false;

    return new Promise((resolve) => {
      try {
        const storeNames = ['parties', 'products', 'transactions', 'metadata'];
        if (db.objectStoreNames.contains('expenses')) storeNames.push('expenses');
        if (db.objectStoreNames.contains('stockMovements')) storeNames.push('stockMovements');

        const tx = db.transaction(storeNames, 'readwrite');

        tx.onerror = () => resolve(false);
        tx.oncomplete = () => resolve(true);

        // Parties
        const partyStore = tx.objectStore('parties');
        partyStore.clear();
        for (const p of data.parties) {
          partyStore.put(p);
        }

        // Products
        const prodStore = tx.objectStore('products');
        prodStore.clear();
        for (const pr of data.products) {
          prodStore.put(pr);
        }

        // Transactions
        const txStore = tx.objectStore('transactions');
        txStore.clear();
        for (const t of data.transactions) {
          txStore.put(t);
        }

        // Expenses
        if (db.objectStoreNames.contains('expenses') && Array.isArray(data.expenses)) {
          const expStore = tx.objectStore('expenses');
          expStore.clear();
          for (const exp of data.expenses) {
            expStore.put(exp);
          }
        }

        // Stock Movements
        if (db.objectStoreNames.contains('stockMovements') && Array.isArray(data.stockMovements)) {
          const smStore = tx.objectStore('stockMovements');
          smStore.clear();
          for (const sm of data.stockMovements) {
            smStore.put(sm);
          }
        }

        // Profile & Daily Closings metadata
        const metaStore = tx.objectStore('metadata');
        metaStore.put({ key: 'profile', value: data.profile });
        if (Array.isArray(data.dailyClosings)) {
          metaStore.put({ key: 'dailyClosings', value: data.dailyClosings });
        }
      } catch (e) {
        console.error('Failed writing to IndexedDB:', e);
        resolve(false);
      }
    });
  }

  public async loadAll(): Promise<StoredData | null> {
    const db = await this.dbPromise;
    if (!db) return null;

    return new Promise((resolve) => {
      try {
        const storeNames = ['parties', 'products', 'transactions', 'metadata'];
        const hasExpenses = db.objectStoreNames.contains('expenses');
        const hasStockMovements = db.objectStoreNames.contains('stockMovements');
        if (hasExpenses) storeNames.push('expenses');
        if (hasStockMovements) storeNames.push('stockMovements');

        const tx = db.transaction(storeNames, 'readonly');
        let parties: Party[] = [];
        let products: Product[] = [];
        let transactions: Transaction[] = [];
        let expenses: Expense[] = [];
        let stockMovements: StockMovement[] = [];
        let dailyClosings: DailyClosingSession[] = [];
        let profile: BusinessProfile | null = null;

        const partyReq = tx.objectStore('parties').getAll();
        partyReq.onsuccess = () => {
          parties = partyReq.result || [];
        };

        const prodReq = tx.objectStore('products').getAll();
        prodReq.onsuccess = () => {
          products = prodReq.result || [];
        };

        const txReq = tx.objectStore('transactions').getAll();
        txReq.onsuccess = () => {
          transactions = txReq.result || [];
        };

        if (hasExpenses) {
          const expReq = tx.objectStore('expenses').getAll();
          expReq.onsuccess = () => {
            expenses = expReq.result || [];
          };
        }

        if (hasStockMovements) {
          const smReq = tx.objectStore('stockMovements').getAll();
          smReq.onsuccess = () => {
            stockMovements = smReq.result || [];
          };
        }

        const metaReq = tx.objectStore('metadata').get('profile');
        metaReq.onsuccess = () => {
          if (metaReq.result) {
            profile = metaReq.result.value;
          }
        };

        const closingReq = tx.objectStore('metadata').get('dailyClosings');
        closingReq.onsuccess = () => {
          if (closingReq.result && Array.isArray(closingReq.result.value)) {
            dailyClosings = closingReq.result.value;
          }
        };

        tx.oncomplete = () => {
          if (
            parties.length === 0 &&
            products.length === 0 &&
            transactions.length === 0 &&
            expenses.length === 0 &&
            !profile
          ) {
            // DB is empty, signal to migrate or use defaults
            resolve(null);
          } else {
            resolve({
              parties,
              products,
              transactions,
              expenses,
              stockMovements,
              dailyClosings,
              profile: profile as unknown as BusinessProfile,
            });
          }
        };

        tx.onerror = () => {
          resolve(null);
        };
      } catch (err) {
        console.error('Error reading from IndexedDB:', err);
        resolve(null);
      }
    });
  }

  public async testHealth(): Promise<{ operational: boolean; latencyMs: number; error?: string }> {
    const start = Date.now();
    try {
      const db = await this.dbPromise;
      if (!db) {
        return { operational: false, latencyMs: Date.now() - start, error: 'IndexedDB unavailable or blocked' };
      }
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(['metadata'], 'readwrite');
          const metaStore = tx.objectStore('metadata');
          const probeKey = '__health_probe__';
          metaStore.put({ key: probeKey, value: Date.now() });

          tx.oncomplete = () => {
            try {
              const cleanTx = db.transaction(['metadata'], 'readwrite');
              cleanTx.objectStore('metadata').delete(probeKey);
            } catch {
              // Non-critical cleanup
            }
            resolve({ operational: true, latencyMs: Math.max(1, Date.now() - start) });
          };

          tx.onerror = () => {
            resolve({ operational: false, latencyMs: Date.now() - start, error: 'IndexedDB transaction error' });
          };
        } catch (e: any) {
          resolve({ operational: false, latencyMs: Date.now() - start, error: e?.message || 'IndexedDB write error' });
        }
      });
    } catch (e: any) {
      return { operational: false, latencyMs: Date.now() - start, error: e?.message || 'IndexedDB open error' };
    }
  }
}

export const idbStorage = new IndexedDBStorage();
