import React, { useState, useEffect, useCallback, useMemo, Suspense, lazy } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  ActiveTab,
  BusinessProfile,
  DailyClosingSession,
  Expense,
  Language,
  LineItem,
  Party,
  PaymentMethod,
  Product,
  SettlementMode,
  StockMovement,
  Transaction,
  TransactionType,
} from './types';
import { SQLiteLedgerStore } from './db/sqliteStorage';
import { MobileFrame } from './components/MobileFrame';
import { BottomNavigation } from './components/BottomNavigation';
import { DashboardView } from './components/DashboardView';
import { PosView } from './components/PosView';
import { PartyDirectoryView } from './components/PartyDirectoryView';
import { PartyLedgerView } from './components/PartyLedgerView';
import { ProductsCatalogModal } from './components/ProductsCatalogModal';
import { SettingsView } from './components/SettingsView';
import { ErpHubView } from './components/ErpHubView';
import { ExpensesView } from './components/ExpensesView';
import { ProfitAndLossView } from './components/ProfitAndLossView';
import { InvoiceCreatorModal } from './components/InvoiceCreatorModal';
import { PaymentReceiptModal } from './components/PaymentReceiptModal';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { sanitizePhoneNumber, buildWhatsAppMessage, openExternalUrl } from './utils/formatters';
import { getEffectiveMinStock } from './utils/erpAnalytics';

// Lazy-loaded modals to shrink initial bundle and isolate heavy PDF / QR dependencies
const InvoicePdfModal = lazy(() =>
  import('./components/InvoicePdfModal').then((m) => ({ default: m.InvoicePdfModal }))
);
const StatementPdfModal = lazy(() =>
  import('./components/StatementPdfModal').then((m) => ({ default: m.StatementPdfModal }))
);
const PhonePairingModal = lazy(() =>
  import('./components/PhonePairingModal').then((m) => ({ default: m.PhonePairingModal }))
);
const StoreSetupWizardModal = lazy(() =>
  import('./components/StoreSetupWizardModal').then((m) => ({ default: m.StoreSetupWizardModal }))
);
const SecurityGuardModal = lazy(() =>
  import('./components/SecurityGuardModal').then((m) => ({ default: m.SecurityGuardModal }))
);
const AdminKeyGeneratorModal = lazy(() =>
  import('./components/AdminKeyGeneratorModal').then((m) => ({ default: m.AdminKeyGeneratorModal }))
);
const DailyClosingModal = lazy(() =>
  import('./components/DailyClosingModal').then((m) => ({ default: m.DailyClosingModal }))
);
const CsvImportExportModal = lazy(() =>
  import('./components/CsvImportExportModal').then((m) => ({ default: m.CsvImportExportModal }))
);
import { ActivationGateView } from './components/ActivationGateView';
import { checkCanCreateInvoice, getLicenseStatus, LicenseStatus } from './utils/licenseManager';

type ModalType =
  | null
  | 'invoice-sale'
  | 'invoice-supply'
  | 'receipt'
  | 'voucher'
  | 'invoice-pdf'
  | 'statement-pdf'
  | 'phone-pairing'
  | 'store-setup'
  | 'security-guard'
  | 'admin-keygen'
  | 'daily-closing'
  | 'csv-portability';

const ModalLoadingSpinner: React.FC<{ lang: Language }> = ({ lang }) => (
  <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
    <div className="bg-white px-5 py-4 rounded-2xl shadow-xl flex items-center gap-3 text-xs font-bold text-slate-700 border border-slate-200">
      <div className="w-5 h-5 border-2 border-cyan-600 border-t-transparent rounded-full animate-spin" />
      <span>{lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</span>
    </div>
  </div>
);

export default function App() {
  const store = useMemo(() => SQLiteLedgerStore.getInstance(), []);

  const [lang, setLang] = useState<Language>(() => {
    return (localStorage.getItem('daftar_smart_lang') as Language) || 'ar';
  });

  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [parties, setParties] = useState<Party[]>(() => store.getParties());
  const [allParties, setAllParties] = useState<Party[]>(() => store.getParties(true));
  const [products, setProducts] = useState<Product[]>(() => store.getProducts());
  const [transactions, setTransactions] = useState<Transaction[]>(() => store.getTransactions());
  const [expenses, setExpenses] = useState<Expense[]>(() => store.getExpenses());
  const [stockMovements, setStockMovements] = useState<StockMovement[]>(() =>
    store.getStockMovements()
  );
  const [closingSessions, setClosingSessions] = useState<DailyClosingSession[]>(() =>
    store.getDailyClosingSessions()
  );
  const [profile, setProfile] = useState<BusinessProfile>(() => store.getProfile());
  const [metrics, setMetrics] = useState(() => store.getDashboardMetrics());

  // Navigation states
  const [selectedPartyForLedger, setSelectedPartyForLedger] = useState<Party | null>(null);
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<string>('all');
  const [productsSubView, setProductsSubView] = useState<'catalog' | 'alerts' | 'movements'>('catalog');
  const [prefillSupplyItems, setPrefillSupplyItems] = useState<LineItem[] | undefined>(undefined);

  // Memoized party transactions to prevent redundant canvas pre-renders
  const selectedPartyTransactions = useMemo(() => {
    if (!selectedPartyForLedger) return [];
    return transactions.filter((tx) => tx.partyId === selectedPartyForLedger.id);
  }, [transactions, selectedPartyForLedger]);

  // Modals state
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [modalParty, setModalParty] = useState<Party | null>(null);
  const [initialSettlementMode, setInitialSettlementMode] = useState<SettlementMode>('CASH');
  const [activeTxForPdf, setActiveTxForPdf] = useState<Transaction | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [appNotice, setAppNotice] = useState<string | null>(null);

  // Sync HTML dir and lang
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('daftar_smart_lang', lang);
  }, [lang]);

  // Global keyboard Escape + mobile/browser Back button support so user is never trapped in any modal or sub-page
  const hasOpenModal = activeModal !== null;
  const hasSelectedLedger = selectedPartyForLedger !== null;

  useEffect(() => {
    if (!hasOpenModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
        setEditingTransaction(null);
        setActiveTxForPdf(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasOpenModal]);

  // Push lightweight history state when entering a sub-view or opening a modal
  useEffect(() => {
    if (!hasOpenModal && !hasSelectedLedger) return;
    const tag = hasOpenModal ? `modal:${activeModal}` : `ledger:${selectedPartyForLedger?.id}`;
    try {
      if (window.history.state?.daftarNav !== tag) {
        window.history.pushState({ daftarNav: tag }, '');
      }
    } catch {
      // Ignore in sandboxed iframe environments
    }
  }, [hasOpenModal, hasSelectedLedger, activeModal, selectedPartyForLedger?.id]);

  useEffect(() => {
    const handlePopState = () => {
      if (activeModal !== null) {
        setActiveModal(null);
        setEditingTransaction(null);
        setActiveTxForPdf(null);
        return;
      }
      if (selectedPartyForLedger !== null) {
        setSelectedPartyForLedger(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeModal, selectedPartyForLedger]);

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    setActiveModal(null);
    setEditingTransaction(null);
    setActiveTxForPdf(null);
    setSelectedPartyForLedger(null);
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  // Prompt setup wizard if fresh start and app is activated
  useEffect(() => {
    if (licenseStatus.isActive && !profile.name) {
      setActiveModal('store-setup');
    }
  }, [profile.name, licenseStatus.isActive]);

  // Support direct receipt/invoice or statement viewing via URL link (e.g. from WhatsApp)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const receiptParam = urlParams.get('receipt') || urlParams.get('inv') || urlParams.get('doc');
    const statementParam = urlParams.get('statement') || urlParams.get('party');

    if (receiptParam && transactions.length > 0) {
      const tx = transactions.find(
        (t) => t.receiptNumber.toLowerCase() === receiptParam.toLowerCase() || t.id === receiptParam
      );
      if (tx) {
        const p = store.getPartyById(tx.partyId);
        if (p) {
          setActiveTxForPdf(tx);
          setModalParty(p);
          setActiveModal('invoice-pdf');
        }
      }
    } else if (statementParam && parties.length > 0) {
      const p = parties.find((party) => party.id === statementParam || party.name === statementParam);
      if (p) {
        setSelectedPartyForLedger(p);
        setActiveModal('statement-pdf');
      }
    }
  }, [transactions, parties, store]);

  // Refresh local state from store and license manager
  const refreshStoreData = useCallback(() => {
    setParties(store.getParties());
    setAllParties(store.getParties(true));
    setProducts(store.getProducts());
    setTransactions(store.getTransactions());
    setExpenses(store.getExpenses());
    setStockMovements(store.getStockMovements());
    setClosingSessions(store.getDailyClosingSessions());
    setProfile(store.getProfile());
    setMetrics(store.getDashboardMetrics());
    setLicenseStatus(getLicenseStatus());

    // Update selected party reference if open
    setSelectedPartyForLedger((prev) => (prev ? store.getPartyById(prev.id) || null : null));
  }, [store]);

  // Subscribe to store updates (e.g. IndexedDB async hydration)
  useEffect(() => {
    const unsubscribe = store.subscribe(() => {
      refreshStoreData();
    });
    return unsubscribe;
  }, [store, refreshStoreData]);

  const handleToggleLang = () => {
    setLang((prev) => (prev === 'ar' ? 'en' : 'ar'));
  };

  // Transaction submission handler
  const handleCreateTransaction = (txData: {
    partyId: string;
    useWalkIn?: boolean;
    walkInName?: string;
    targetPartyType?: 'CUSTOMER' | 'DISTRIBUTOR';
    type: TransactionType;
    settlementMode?: SettlementMode;
    items: LineItem[];
    subtotalBeforeTax?: number;
    discountAmount?: number;
    taxRate?: number;
    taxAmount?: number;
    totalAmount: number;
    paidAmount: number;
    remainingBalanceDelta: number;
    notes: string;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';
    customerPhone?: string;
    autoSendWhatsApp?: boolean;
    dueDate?: string;
    supplierInvoiceAttachment?: string;
    quotationValidityDays?: number;
    quotationTerms?: string;
  }) => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }

    // Resolve walk-in cash party automatically when no named account is needed
    let resolvedPartyId = txData.partyId;
    const isWalkIn = Boolean(txData.useWalkIn || txData.partyId === '__WALK_IN__');
    if (isWalkIn) {
      const walkInRole =
        txData.targetPartyType ||
        (txData.type === 'SUPPLY_CASH' || txData.type === 'SUPPLY_CREDIT'
          ? 'DISTRIBUTOR'
          : 'CUSTOMER');
      const walkInParty = store.getOrCreateWalkInParty(walkInRole, lang);
      resolvedPartyId = walkInParty.id;
    }

    // If customer phone was entered or updated on a named account, persist it to their profile
    if (txData.customerPhone && !isWalkIn) {
      const existingParty = store.getPartyById(resolvedPartyId);
      if (existingParty && !existingParty.isSystemWalkIn && existingParty.phone !== txData.customerPhone) {
        store.updateParty(existingParty.id, { phone: txData.customerPhone });
      }
    }

    const newTx = store.addTransaction({
      ...txData,
      partyId: resolvedPartyId,
      date: new Date().toISOString(),
    });
    refreshStoreData();
    setActiveModal(null);

    // Prompt receipt / invoice PDF for immediate view or WhatsApp sharing
    const party = store.getPartyById(resolvedPartyId);
    if (party) {
      const effectiveParty: Party = newTx.walkInName
        ? { ...party, name: newTx.walkInName, phone: txData.customerPhone || party.phone }
        : txData.customerPhone && party.isSystemWalkIn
        ? { ...party, phone: txData.customerPhone }
        : party;

      // Direct WhatsApp dispatch if autoSendWhatsApp was requested
      if (txData.autoSendWhatsApp) {
        const phoneToUse = txData.customerPhone || effectiveParty.phone;
        const cleanPhone = sanitizePhoneNumber(phoneToUse);
        if (cleanPhone) {
          const msg = buildWhatsAppMessage(effectiveParty, newTx, profile, lang);
          const url = `https://wa.me/${cleanPhone}?text=${msg}`;
          openExternalUrl(url);
        }
      }

      setActiveTxForPdf(newTx);
      setModalParty(effectiveParty);
      setActiveModal('invoice-pdf');
    }
  };

  // Transaction void handler
  const handleVoidTransaction = (txId: string) => {
    store.voidTransaction(txId);
    refreshStoreData();
  };

  // Invoice modification handler (allowed within 5 days of issuance)
  const handleEditInvoice = (tx: Transaction) => {
    const check = store.canModifyInvoice(tx);
    if (!check.allowed) {
      setAppNotice(
        check.reason ||
          (lang === 'ar'
            ? 'انتهت مهلة تعديل الفاتورة (مسموح خلال 5 أيام فقط)'
            : 'Invoice modification period expired (5-day limit)')
      );
      setTimeout(() => setAppNotice(null), 5000);
      return;
    }
    setEditingTransaction(tx);
    const party = store.getPartyById(tx.partyId);
    if (party) {
      setModalParty(party);
    }
    setActiveModal(
      tx.type === 'SUPPLY_CREDIT' || tx.type === 'SUPPLY_CASH' ? 'invoice-supply' : 'invoice-sale'
    );
  };

  const handleUpdateTransaction = (txId: string, updatedData: any) => {
    try {
      let resolvedPartyId = updatedData.partyId;
      const isWalkIn = Boolean(updatedData.useWalkIn || updatedData.partyId === '__WALK_IN__');
      if (isWalkIn) {
        const walkInRole =
          updatedData.targetPartyType ||
          (updatedData.type === 'SUPPLY_CASH' || updatedData.type === 'SUPPLY_CREDIT'
            ? 'DISTRIBUTOR'
            : 'CUSTOMER');
        const walkInParty = store.getOrCreateWalkInParty(walkInRole, lang);
        resolvedPartyId = walkInParty.id;
      }

      const updatedTx = store.updateTransaction(txId, {
        ...updatedData,
        partyId: resolvedPartyId,
      });
      refreshStoreData();
      setEditingTransaction(null);
      setActiveModal(null);

      const party = store.getPartyById(updatedTx.partyId);
      if (party) {
        if (!party.isSystemWalkIn && updatedData.customerPhone && updatedData.customerPhone.trim() !== (party.phone || '').trim()) {
          store.updateParty(party.id, {
            phone: updatedData.customerPhone.trim(),
          });
          refreshStoreData();
        }

        const effectiveParty: Party = updatedTx.walkInName
          ? { ...party, name: updatedTx.walkInName }
          : party;

        setActiveTxForPdf(updatedTx);
        setModalParty(effectiveParty);
        setActiveModal('invoice-pdf');
      }
    } catch (err: any) {
      console.error('Failed to update invoice:', err);
      setAppNotice(
        err?.message || (lang === 'ar' ? 'فشل حفظ تعديل الفاتورة' : 'Failed to update invoice')
      );
      setTimeout(() => setAppNotice(null), 5000);
    }
  };

  // Convert Quotation to Invoice handler
  const handleConvertToInvoice = (quotationTx: Transaction) => {
    try {
      const newInvoice = store.convertQuotationToInvoice(quotationTx.id);
      refreshStoreData();
      const party = store.getPartyById(newInvoice.partyId);
      if (party) {
        setModalParty(party);
        setActiveTxForPdf(newInvoice);
        setActiveModal('invoice-pdf');
      }
    } catch (err) {
      console.error('Failed to convert quotation to invoice:', err);
    }
  };

  // Gatekeepers for Invoice / Receipt / Voucher Creation via Security Guard
  const handleOpenSaleModal = (party?: Party | null, mode: SettlementMode = 'CASH') => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }
    setEditingTransaction(null);
    setInitialSettlementMode(mode);
    setModalParty(party || null);
    setActiveModal('invoice-sale');
  };

  const handleOpenSupplyModal = (
    party?: Party | null,
    mode: SettlementMode = 'CASH',
    initialItems?: LineItem[]
  ) => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }
    setEditingTransaction(null);
    setPrefillSupplyItems(initialItems);
    setInitialSettlementMode(mode);
    setModalParty(party || null);
    setActiveModal('invoice-supply');
  };

  const handleOpenReceiptModal = (party?: Party | null) => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }
    setModalParty(party || null);
    setActiveModal('receipt');
  };

  const handleOpenVoucherModal = (party?: Party | null) => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }
    setModalParty(party || null);
    setActiveModal('voucher');
  };

  // Payment receipt submission handler
  const handleCreateReceipt = (data: {
    partyId: string;
    type: TransactionType;
    amount: number;
    paymentMethod: PaymentMethod;
    notes: string;
  }) => {
    if (!checkCanCreateInvoice()) {
      setActiveModal('security-guard');
      return;
    }
    const newTx = store.addTransaction({
      partyId: data.partyId,
      type: data.type,
      date: new Date().toISOString(),
      items: [],
      totalAmount: data.amount,
      paidAmount: data.amount,
      remainingBalanceDelta: -data.amount,
      notes: data.notes,
      paymentMethod: data.paymentMethod,
    });

    refreshStoreData();
    setActiveModal(null);

    const party = store.getPartyById(data.partyId);
    if (party) {
      setActiveTxForPdf(newTx);
      setModalParty(party);
      setActiveModal('invoice-pdf');
    }
  };

  // Party CRUD handlers
  const handleAddParty = (partyData: Omit<Party, 'id' | 'currentBalance' | 'createdAt'>): Party => {
    const created = store.addParty(partyData);
    refreshStoreData();
    return created;
  };

  const handleUpdateParty = (id: string, updates: Partial<Party>) => {
    store.updateParty(id, updates);
    refreshStoreData();
  };

  const handleDeleteParty = (id: string) => {
    store.deleteParty(id);
    if (selectedPartyForLedger?.id === id) {
      setSelectedPartyForLedger(null);
    }
    refreshStoreData();
  };

  // Product CRUD handlers
  const handleAddProduct = (prodData: Omit<Product, 'id'>): Product => {
    const created = store.addProduct(prodData);
    refreshStoreData();
    return created;
  };

  const handleUpdateProduct = (id: string, updates: Partial<Product>) => {
    store.updateProduct(id, updates);
    refreshStoreData();
  };

  const handleDeleteProduct = (id: string) => {
    store.deleteProduct(id);
    refreshStoreData();
  };

  const handleAdjustProductStock = (
    productId: string,
    mode: 'IN' | 'OUT' | 'SET',
    quantity: number,
    reason: string
  ) => {
    store.adjustProductStock(productId, mode, quantity, reason);
    refreshStoreData();
  };

  const handleRestockFromSupplier = (itemsToRestock: Product[]) => {
    const prefilled: LineItem[] = itemsToRestock.map((p) => {
      const minLvl = getEffectiveMinStock(p);
      const current = Number(p.stockQuantity) || 0;
      const suggestedQty = Math.max(1, Math.ceil(Math.max(minLvl * 2 - current, minLvl, 5)));
      const unitPrice = p.defaultCostPrice > 0 ? p.defaultCostPrice : p.defaultSalePrice;
      return {
        productId: p.id,
        name: p.name,
        quantity: suggestedQty,
        unitPrice,
        unitCost: p.defaultCostPrice,
        subtotal: Math.round(suggestedQty * unitPrice * 100) / 100,
      };
    });
    handleOpenSupplyModal(null, 'CASH', prefilled);
  };

  // Expense CRUD handlers
  const handleAddExpense = (data: Omit<Expense, 'id' | 'createdAt'>) => {
    store.addExpense(data);
    refreshStoreData();
  };

  const handleUpdateExpense = (id: string, updates: Partial<Omit<Expense, 'id' | 'createdAt'>>) => {
    store.updateExpense(id, updates);
    refreshStoreData();
  };

  const handleDeleteExpense = (id: string) => {
    store.deleteExpense(id);
    refreshStoreData();
  };

  const handleExportExpensesCsv = () => {
    const csv = store.exportExpensesCSV();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daftar_expenses_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Profile Update
  const handleUpdateProfile = (updates: Partial<BusinessProfile>) => {
    store.updateProfile(updates);
    refreshStoreData();
  };

  // Export / Import / Reset demo data
  const handleExportBackup = () => {
    const json = store.exportDataJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daftar_smart_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (jsonString: string) => {
    const ok = store.importDataJSON(jsonString);
    if (ok) {
      refreshStoreData();
    }
    return ok;
  };

  const handleResetDemoData = () => {
    store.resetToDefaults();
    setSelectedPartyForLedger(null);
    refreshStoreData();
  };

  const handleSaveStoreSetup = (
    updatedProfile: Partial<BusinessProfile>,
    freshStart: boolean
  ) => {
    if (freshStart) {
      store.clearToFreshStart(updatedProfile);
      setSelectedPartyForLedger(null);
    } else {
      store.updateProfile(updatedProfile);
    }
    refreshStoreData();
  };

  // Count active debtors for bottom badge
  const activeDebtorsCount = useMemo(() => {
    return parties.filter((p) => p.type === 'CUSTOMER' && p.currentBalance > 0).length;
  }, [parties]);

  const lowStockCount = metrics.lowStockCount ?? 0;

  const isErpChildRoute =
    activeTab === 'expenses' || activeTab === 'pnl' || activeTab === 'settings';

  return (
    <MobileFrame
      lang={lang}
      onToggleLang={handleToggleLang}
      onOpenPhonePairing={() => setActiveModal('phone-pairing')}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        if (tab === 'products') setProductsSubView('catalog');
        handleSelectTab(tab);
      }}
      receivablesCount={activeDebtorsCount}
      lowStockCount={lowStockCount}
      businessName={profile.name}
      businessLogo={profile.logoBase64}
      onQuickNewSale={licenseStatus.isActive ? () => handleOpenSaleModal(null) : undefined}
      showNavigation={licenseStatus.isActive}
      backLabel={
        selectedPartyForLedger
          ? lang === 'ar'
            ? 'الحسابات'
            : 'Directory'
          : isErpChildRoute
          ? lang === 'ar'
            ? 'مركز الإدارة'
            : 'ERP Hub'
          : undefined
      }
      onBack={
        selectedPartyForLedger
          ? () => setSelectedPartyForLedger(null)
          : isErpChildRoute
          ? () => handleSelectTab('erp')
          : undefined
      }
      bottomBar={
        !licenseStatus.isActive ? undefined : (
          <BottomNavigation
            activeTab={activeTab}
            onSelectTab={(tab) => {
              if (tab === 'products') setProductsSubView('catalog');
              handleSelectTab(tab);
            }}
            lang={lang}
            receivablesCount={activeDebtorsCount}
            lowStockCount={lowStockCount}
          />
        )
      }
    >
      {/* PWA Install Banner */}
      {licenseStatus.isActive && (
        <PWAInstallBanner
          lang={lang}
          onOpenPhonePairing={() => setActiveModal('phone-pairing')}
        />
      )}

      {/* Inline Non-Blocking App Notice */}
      {appNotice && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3">
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between gap-2">
            <span>{appNotice}</span>
            <button
              type="button"
              onClick={() => setAppNotice(null)}
              className="px-2 py-1 text-amber-700 hover:text-amber-900 font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* View routing depending on activeTab, dedicated ledger view, or activation gate */}
      {!licenseStatus.isActive ? (
        <ActivationGateView
          lang={lang}
          profile={profile}
          onToggleLang={handleToggleLang}
          onActivated={(status) => {
            setLicenseStatus(status);
            refreshStoreData();
          }}
          onOpenOwnerKeyGen={() => setActiveModal('admin-keygen')}
        />
      ) : selectedPartyForLedger ? (
        <PartyLedgerView
          party={selectedPartyForLedger}
          transactions={selectedPartyTransactions}
          profile={profile}
          lang={lang}
          onBack={() => setSelectedPartyForLedger(null)}
          onOpenReceivePayment={() => {
            if (selectedPartyForLedger.type === 'CUSTOMER') {
              handleOpenReceiptModal(selectedPartyForLedger);
            } else {
              handleOpenVoucherModal(selectedPartyForLedger);
            }
          }}
          onOpenNewSale={() => {
            if (selectedPartyForLedger.type === 'CUSTOMER') {
              handleOpenSaleModal(selectedPartyForLedger, 'CREDIT');
            } else {
              handleOpenSupplyModal(selectedPartyForLedger, 'CREDIT');
            }
          }}
          onOpenStatementPdf={() => {
            setActiveModal('statement-pdf');
          }}
          onSelectTransaction={(tx) => {
            setActiveTxForPdf(tx);
            setModalParty(selectedPartyForLedger);
            setActiveModal('invoice-pdf');
          }}
          onVoidTransaction={handleVoidTransaction}
          onEditTransaction={handleEditInvoice}
        />
      ) : activeTab === 'dashboard' ? (
        <DashboardView
          metrics={metrics}
          parties={allParties}
          recentTransactions={transactions}
          profile={profile}
          lang={lang}
          onOpenNewSale={() => handleOpenSaleModal(null, 'CASH')}
          onOpenCreditSale={() => handleOpenSaleModal(null, 'CREDIT')}
          onOpenReceivePayment={() => handleOpenReceiptModal(null)}
          onOpenNewSupply={() => handleOpenSupplyModal(null, 'CASH')}
          onOpenPayDistributor={() => handleOpenVoucherModal(null)}
          onOpenDailyClosing={() => setActiveModal('daily-closing')}
          onOpenPnl={() => handleSelectTab('pnl')}
          onOpenExpenses={() => handleSelectTab('expenses')}
          onOpenLowStockAlerts={() => {
            setProductsSubView('alerts');
            handleSelectTab('products');
          }}
          onSelectTransaction={(tx) => {
            const p = store.getPartyById(tx.partyId);
            if (p) {
              const effectiveParty: Party = tx.walkInName ? { ...p, name: tx.walkInName } : p;
              setActiveTxForPdf(tx);
              setModalParty(effectiveParty);
              setActiveModal('invoice-pdf');
            }
          }}
          onEditTransaction={handleEditInvoice}
          onNavigateParties={(region) => {
            const cleanRegion = typeof region === 'string' && region.trim() ? region.trim() : 'all';
            setSelectedRegionFilter(cleanRegion);
            setActiveTab('parties');
          }}
        />
      ) : activeTab === 'pos' ? (
        <PosView
          products={products}
          parties={allParties}
          profile={profile}
          lang={lang}
          onCompleteSale={handleCreateTransaction}
          onAddParty={handleAddParty}
          onAddProduct={handleAddProduct}
          onOpenDailyClosing={() => setActiveModal('daily-closing')}
        />
      ) : activeTab === 'parties' ? (
        <PartyDirectoryView
          parties={parties}
          profile={profile}
          lang={lang}
          initialRegion={selectedRegionFilter}
          onSelectPartyLedger={(party) => setSelectedPartyForLedger(party)}
          onOpenReceivePaymentForParty={(party) => {
            if (party.type === 'CUSTOMER') {
              handleOpenReceiptModal(party);
            } else {
              handleOpenVoucherModal(party);
            }
          }}
          onOpenNewSaleForParty={(party) => {
            if (party.type === 'CUSTOMER') {
              handleOpenSaleModal(party, 'CREDIT');
            } else {
              handleOpenSupplyModal(party, 'CREDIT');
            }
          }}
          onAddParty={handleAddParty}
          onUpdateParty={handleUpdateParty}
          onDeleteParty={handleDeleteParty}
        />
      ) : activeTab === 'products' ? (
        <ProductsCatalogModal
          products={products}
          stockMovements={stockMovements}
          initialSubView={productsSubView}
          profile={profile}
          lang={lang}
          onAddProduct={handleAddProduct}
          onUpdateProduct={handleUpdateProduct}
          onDeleteProduct={handleDeleteProduct}
          onAdjustStockWithReason={handleAdjustProductStock}
          onRestockFromSupplier={handleRestockFromSupplier}
        />
      ) : activeTab === 'erp' ? (
        <ErpHubView
          profile={profile}
          lang={lang}
          metrics={metrics}
          stockMovementsCount={stockMovements.length}
          onOpenExpenses={() => handleSelectTab('expenses')}
          onOpenPnl={() => handleSelectTab('pnl')}
          onOpenDailyClosing={() => setActiveModal('daily-closing')}
          onOpenLowStockAlerts={() => {
            setProductsSubView('alerts');
            handleSelectTab('products');
          }}
          onOpenStockMovements={() => {
            setProductsSubView('movements');
            handleSelectTab('products');
          }}
          onOpenNewSupply={() => handleOpenSupplyModal(null, 'CASH')}
          onOpenCsvModal={() => setActiveModal('csv-portability')}
          onExportBackup={handleExportBackup}
          onOpenSettings={() => handleSelectTab('settings')}
        />
      ) : activeTab === 'expenses' ? (
        <ExpensesView
          expenses={expenses}
          profile={profile}
          lang={lang}
          onAddExpense={handleAddExpense}
          onUpdateExpense={handleUpdateExpense}
          onDeleteExpense={handleDeleteExpense}
          onExportExpensesCsv={handleExportExpensesCsv}
          onOpenPnl={() => handleSelectTab('pnl')}
        />
      ) : activeTab === 'pnl' ? (
        <ProfitAndLossView
          transactions={transactions}
          expenses={expenses}
          products={products}
          profile={profile}
          lang={lang}
          onOpenExpenses={() => handleSelectTab('expenses')}
        />
      ) : (
        <SettingsView
          profile={profile}
          lang={lang}
          onUpdateProfile={handleUpdateProfile}
          onToggleLang={handleToggleLang}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onResetDemoData={handleResetDemoData}
          onOpenPhonePairing={() => setActiveModal('phone-pairing')}
          onOpenStoreSetup={() => setActiveModal('store-setup')}
          onOpenSecurityGuard={() => setActiveModal('security-guard')}
          onOpenKeyGenerator={() => setActiveModal('admin-keygen')}
        />
      )}

      {/* Modals with AnimatePresence */}
      <AnimatePresence>
        {/* Modal: Dynamic POS / Cash / Partial / Credit Sale */}
        {activeModal === 'invoice-sale' && (
          <InvoiceCreatorModal
            key="modal-invoice-sale"
            type={initialSettlementMode === 'CASH' ? 'SALE_CASH' : 'SALE_CREDIT'}
            initialSettlementMode={initialSettlementMode}
            parties={allParties}
            products={products}
            profile={profile}
            lang={lang}
            initialPartyId={modalParty?.id}
            existingTransaction={editingTransaction || undefined}
            onClose={() => {
              setActiveModal(null);
              setEditingTransaction(null);
            }}
            onSubmit={handleCreateTransaction}
            onUpdate={handleUpdateTransaction}
            onAddParty={handleAddParty}
            onAddProduct={handleAddProduct}
          />
        )}

        {/* Modal: Dynamic Cash / Partial / Credit Supply Intake */}
        {activeModal === 'invoice-supply' && (
          <InvoiceCreatorModal
            key="modal-invoice-supply"
            type={initialSettlementMode === 'CASH' ? 'SUPPLY_CASH' : 'SUPPLY_CREDIT'}
            initialSettlementMode={initialSettlementMode}
            parties={allParties}
            products={products}
            profile={profile}
            lang={lang}
            initialPartyId={modalParty?.id}
            initialItems={prefillSupplyItems}
            existingTransaction={editingTransaction || undefined}
            onClose={() => {
              setActiveModal(null);
              setEditingTransaction(null);
              setPrefillSupplyItems(undefined);
            }}
            onSubmit={handleCreateTransaction}
            onUpdate={handleUpdateTransaction}
            onAddParty={handleAddParty}
            onAddProduct={handleAddProduct}
          />
        )}

        {/* Modal: Payment Receipt (سند قبض من عميل) */}
        {activeModal === 'receipt' && (
          <PaymentReceiptModal
            key="modal-payment-receipt"
            type="PAYMENT_RECEIVED"
            parties={parties}
            profile={profile}
            lang={lang}
            initialPartyId={modalParty?.id}
            onClose={() => setActiveModal(null)}
            onSubmit={handleCreateReceipt}
          />
        )}

        {/* Modal: Payment Voucher (سند صرف لمورد) */}
        {activeModal === 'voucher' && (
          <PaymentReceiptModal
            key="modal-payment-voucher"
            type="PAYMENT_PAID"
            parties={parties}
            profile={profile}
            lang={lang}
            initialPartyId={modalParty?.id}
            onClose={() => setActiveModal(null)}
            onSubmit={handleCreateReceipt}
          />
        )}

        {/* Modal: Invoice & Receipt PDF Preview */}
        {activeModal === 'invoice-pdf' && activeTxForPdf && modalParty && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <InvoicePdfModal
              key="modal-invoice-pdf"
              transaction={activeTxForPdf}
              party={modalParty}
              profile={profile}
              lang={lang}
              onClose={() => {
                setActiveModal(null);
                setActiveTxForPdf(null);
              }}
              onVoidTransaction={handleVoidTransaction}
              onConvertToInvoice={handleConvertToInvoice}
              onEditInvoice={handleEditInvoice}
            />
          </Suspense>
        )}

        {/* Modal: Detailed Account Statement PDF */}
        {activeModal === 'statement-pdf' && selectedPartyForLedger && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <StatementPdfModal
              key="modal-statement-pdf"
              party={selectedPartyForLedger}
              transactions={selectedPartyTransactions}
              profile={profile}
              lang={lang}
              onClose={() => setActiveModal(null)}
            />
          </Suspense>
        )}

        {/* Modal: Test on Phone / Mobile QR Pairing */}
        {activeModal === 'phone-pairing' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <PhonePairingModal
              key="modal-phone-pairing"
              lang={lang}
              onClose={() => setActiveModal(null)}
              onOpenStoreSetup={() => setActiveModal('store-setup')}
            />
          </Suspense>
        )}

        {/* Modal: Real Store Setup Wizard */}
        {activeModal === 'store-setup' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <StoreSetupWizardModal
              key="modal-store-setup"
              currentProfile={profile}
              lang={lang}
              onClose={() => setActiveModal(null)}
              onSaveSetup={handleSaveStoreSetup}
            />
          </Suspense>
        )}

        {/* Modal: Security Guard Licensing & Activation */}
        {activeModal === 'security-guard' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <SecurityGuardModal
              key="modal-security-guard"
              profile={profile}
              lang={lang}
              onClose={() => setActiveModal(null)}
              onLicenseUpdated={(status) => {
                setLicenseStatus(status);
                refreshStoreData();
              }}
            />
          </Suspense>
        )}

        {/* Modal: Owner Master Key Generator */}
        {activeModal === 'admin-keygen' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <AdminKeyGeneratorModal
              key="modal-admin-keygen"
              lang={lang}
              onClose={() => setActiveModal(null)}
              onLicenseActivated={(status) => {
                setLicenseStatus(status);
                refreshStoreData();
              }}
            />
          </Suspense>
        )}

        {/* Modal: Daily Cash Register Closing (Z-Report) */}
        {activeModal === 'daily-closing' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <DailyClosingModal
              key="modal-daily-closing"
              profile={profile}
              lang={lang}
              transactions={transactions}
              expenses={expenses}
              closingSessions={closingSessions}
              onSaveSession={(session) => {
                store.saveDailyClosingSession(session);
                refreshStoreData();
              }}
              onClose={() => setActiveModal(null)}
            />
          </Suspense>
        )}

        {/* Modal: CSV / Excel Import & Export */}
        {activeModal === 'csv-portability' && (
          <Suspense fallback={<ModalLoadingSpinner lang={lang} />}>
            <CsvImportExportModal
              key="modal-csv-portability"
              profile={profile}
              lang={lang}
              onClose={() => setActiveModal(null)}
              onRefreshData={refreshStoreData}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </MobileFrame>
  );
}
