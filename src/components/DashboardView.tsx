import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Coins,
  ArrowUpRight,
  ArrowDownLeft,
  ShoppingBag,
  Truck,
  Receipt,
  ChevronRight,
  ChevronLeft,
  Wallet,
  MapPin,
  Search,
  X,
  Edit2,
  AlertTriangle,
} from 'lucide-react';
import { BusinessProfile, Language, Party, Transaction } from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency, formatDate, formatShortDate } from '../utils/formatters';
import { getDocumentNaming, getSettlementStatus, isSaleType, isSupplyType } from '../utils/messageEngine';

interface DashboardViewProps {
  metrics: {
    totalOwedToMe: number;
    totalIOwe: number;
    cashCollectedToday: number;
    netWorkingCapital: number;
    cashSalesToday?: number;
    creditSalesToday?: number;
    totalSalesToday?: number;
    receiptsToday?: number;
    cashPurchasesToday?: number;
    expensesToday?: number;
    netProfitToday?: number;
    expensesThisMonth?: number;
    netProfitThisMonth?: number;
    lowStockCount?: number;
    outOfStockCount?: number;
  };
  parties: Party[];
  recentTransactions: Transaction[];
  profile: BusinessProfile;
  lang: Language;
  onOpenNewSale: () => void;
  onOpenCreditSale?: () => void;
  onOpenReceivePayment: () => void;
  onOpenNewSupply: () => void;
  onOpenPayDistributor: () => void;
  onOpenDailyClosing?: () => void;
  onOpenPnl?: () => void;
  onOpenExpenses?: () => void;
  onOpenLowStockAlerts?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onNavigateParties: (region?: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  metrics,
  parties,
  recentTransactions,
  profile,
  lang,
  onOpenNewSale,
  onOpenCreditSale,
  onOpenReceivePayment,
  onOpenNewSupply,
  onOpenPayDistributor,
  onOpenDailyClosing,
  onOpenPnl,
  onOpenExpenses,
  onOpenLowStockAlerts,
  onSelectTransaction,
  onNavigateParties,
  onEditTransaction,
}) => {
  const t = getTranslation(lang);
  const currency = profile.currency || 'SAR';
  const isRtl = lang === 'ar';

  const [searchQuery, setSearchQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState<'ALL' | 'CASH' | 'CREDIT' | 'PAYMENTS'>('ALL');
  const [editNotice, setEditNotice] = useState<string | null>(null);

  const getPartyDisplayName = (tx: Transaction) => {
    if (tx.walkInName && tx.walkInName.trim()) return tx.walkInName.trim();
    const p = parties.find((party) => party.id === tx.partyId);
    if (p) {
      if (p.isSystemWalkIn) {
        return p.type === 'CUSTOMER' ? t.walkInCashCustomer : t.walkInCashSupplier;
      }
      return p.name;
    }
    return isRtl ? 'عميل نقدي' : 'Cash Account';
  };

  // Group outstanding customer credit by region / neighborhood
  const regionalReceivables = useMemo(() => {
    const regionMap: Record<string, { totalDebt: number; count: number }> = {};
    parties
      .filter((p) => !p.isSystemWalkIn && p.type === 'CUSTOMER' && p.currentBalance > 0)
      .forEach((p) => {
        let reg = (p.region || '').trim();
        if (!reg && p.address && p.address.trim()) {
          const match = p.address.match(/(?:حي\s+[^\s,]+)|(?:[^\s,]+\s+District)/i);
          reg = match ? match[0].trim() : p.address.trim();
        }
        if (!reg) reg = isRtl ? 'أحياء أخرى' : 'Other Districts';

        if (!regionMap[reg]) {
          regionMap[reg] = { totalDebt: 0, count: 0 };
        }
        regionMap[reg].totalDebt += p.currentBalance;
        regionMap[reg].count += 1;
      });

    return Object.entries(regionMap)
      .map(([region, data]) => ({ region, ...data }))
      .sort((a, b) => b.totalDebt - a.totalDebt);
  }, [parties, isRtl]);

  const normalizeText = (str: string): string => {
    if (!str) return '';
    return str
      .toLowerCase()
      .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[\u064B-\u065F]/g, '');
  };

  const filteredTransactions = useMemo(() => {
    const rawQuery = searchQuery.trim();
    const q = normalizeText(rawQuery);

    return recentTransactions.filter((tx) => {
      // Activity settlement filter
      if (activityFilter === 'CASH') {
        const isInvoice = isSaleType(tx.type) || isSupplyType(tx.type);
        if (!isInvoice || getSettlementStatus(tx) !== 'CASH') return false;
      } else if (activityFilter === 'CREDIT') {
        const isInvoice = isSaleType(tx.type) || isSupplyType(tx.type);
        const st = getSettlementStatus(tx);
        if (!isInvoice || (st !== 'CREDIT' && st !== 'PARTIAL')) return false;
      } else if (activityFilter === 'PAYMENTS') {
        if (tx.type !== 'PAYMENT_RECEIVED' && tx.type !== 'PAYMENT_PAID') return false;
      }

      if (!q) return true;

      const party = parties.find((p) => p.id === tx.partyId);
      const partyNameNorm = normalizeText(tx.walkInName || (party ? party.name : ''));
      const partyPhoneNorm = normalizeText(party ? party.phone : '');
      const notesNorm = normalizeText(tx.notes || '');
      const receiptNumNorm = normalizeText(tx.receiptNumber || '');
      const rawDateNorm = normalizeText(tx.date || '');
      const formattedArNorm = normalizeText(formatDate(tx.date, 'ar'));
      const formattedEnNorm = normalizeText(formatDate(tx.date, 'en'));
      const shortArNorm = normalizeText(formatShortDate(tx.date, 'ar'));
      const shortEnNorm = normalizeText(formatShortDate(tx.date, 'en'));
      const itemsNorm = normalizeText((tx.items || []).map((i) => i.name).join(' '));

      return (
        partyNameNorm.includes(q) ||
        partyPhoneNorm.includes(q) ||
        notesNorm.includes(q) ||
        receiptNumNorm.includes(q) ||
        rawDateNorm.includes(q) ||
        formattedArNorm.includes(q) ||
        formattedEnNorm.includes(q) ||
        shortArNorm.includes(q) ||
        shortEnNorm.includes(q) ||
        itemsNorm.includes(q)
      );
    });
  }, [recentTransactions, parties, searchQuery, activityFilter]);

  const todayFormatted = new Date().toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const cashSalesToday = metrics.cashSalesToday ?? 0;
  const creditSalesToday = metrics.creditSalesToday ?? 0;

  return (
    <div
      id="dashboard-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6 lg:space-y-8"
    >
      {/* Calm, Editorial Page Header */}
      <header
        id="dashboard-header"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">
            {todayFormatted}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight mt-0.5 truncate">
            {profile.name || t.appName}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isRtl
              ? 'إدارة المبيعات النقدية والآجلة، المشتريات، والصندوق اليومي'
              : 'Manage cash & credit sales, purchases, and daily cash flow'}
          </p>
        </div>

        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
          {onOpenDailyClosing && (
            <button
              type="button"
              onClick={onOpenDailyClosing}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Receipt className="w-4 h-4 text-slate-500" />
              <span>{t.dailyCashClosing}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenNewSale}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Coins className="w-4 h-4" />
            <span>{t.newCashSale}</span>
          </button>
        </div>
      </header>

      {/* Primary KPI Grid (Single Elevation, Zero Pill Clutter, Tabular Figures) */}
      <section
        id="kpi-cards-grid"
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <button
          type="button"
          id="kpi-card-cash-collected"
          onClick={onOpenDailyClosing}
          className="text-start bg-white hover:border-slate-300 p-4 sm:p-5 rounded-2xl border border-slate-200/80 transition-colors cursor-pointer space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 truncate">
              {t.cashCollectedToday}
            </span>
            <Coins className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(metrics.cashCollectedToday, currency, lang)}
          </div>
          <div className="text-[11px] font-medium text-slate-500 font-mono tabular-nums truncate">
            {isRtl
              ? `نقدي ${formatCurrency(cashSalesToday, currency, lang)} · آجل ${formatCurrency(creditSalesToday, currency, lang)}`
              : `Cash ${formatCurrency(cashSalesToday, currency, lang)} · Credit ${formatCurrency(creditSalesToday, currency, lang)}`}
          </div>
        </button>

        <button
          type="button"
          id="kpi-card-owed-to-me"
          onClick={() => onNavigateParties()}
          className="text-start bg-white hover:border-slate-300 p-4 sm:p-5 rounded-2xl border border-slate-200/80 transition-colors cursor-pointer space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 truncate">
              {t.totalReceivable}
            </span>
            <TrendingUp className="w-4 h-4 text-cyan-700 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(metrics.totalOwedToMe, currency, lang)}
          </div>
          <div className="text-[11px] font-medium text-cyan-700">
            {isRtl ? 'مستحقات لدى العملاء' : 'Customer receivables'}
          </div>
        </button>

        <button
          type="button"
          id="kpi-card-i-owe"
          onClick={() => onNavigateParties()}
          className="text-start bg-white hover:border-slate-300 p-4 sm:p-5 rounded-2xl border border-slate-200/80 transition-colors cursor-pointer space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 truncate">
              {t.totalPayable}
            </span>
            <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(metrics.totalIOwe, currency, lang)}
          </div>
          <div className="text-[11px] font-medium text-rose-700">
            {isRtl ? 'التزامات للموردين' : 'Supplier payables'}
          </div>
        </button>

        <div
          id="kpi-card-working-capital"
          className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 truncate">
              {isRtl ? 'صافي رأس المال' : 'Net Position'}
            </span>
            <Wallet className="w-4 h-4 text-slate-500 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(metrics.netWorkingCapital, currency, lang)}
          </div>
          <div className="text-[11px] font-medium text-slate-500">
            {isRtl ? 'صافي المستحقات - الالتزامات' : 'Receivables minus payables'}
          </div>
        </div>
      </section>

      {/* ERP Profit, Expenses & Low-Stock Pulse */}
      <section className="space-y-3">
        {(metrics.lowStockCount ?? 0) > 0 && onOpenLowStockAlerts && (
          <button
            type="button"
            id="btn-dashboard-low-stock-banner"
            onClick={onOpenLowStockAlerts}
            className="w-full text-start p-3.5 sm:p-4 rounded-2xl bg-amber-50 hover:bg-amber-100/70 border border-amber-200 transition-colors flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-amber-950 truncate">
                  {isRtl
                    ? `تنبيه مخزون: ${metrics.lowStockCount} صنف وصل للحد الأدنى`
                    : `Stock Alert: ${metrics.lowStockCount} item(s) low or out of stock`}
                </div>
                <div className="text-[11px] text-amber-800">
                  {isRtl
                    ? 'اضغط لعرض النواقص وإنشاء فاتورة توريد سريعة'
                    : 'Tap to review shortages and restock from supplier'}
                </div>
              </div>
            </div>
            {isRtl ? (
              <ChevronLeft className="w-4 h-4 text-amber-700 shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
            )}
          </button>
        )}

        {(onOpenPnl || onOpenExpenses) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {onOpenPnl && (
              <button
                type="button"
                id="btn-dashboard-pnl-card"
                onClick={onOpenPnl}
                className="text-start bg-white hover:border-slate-300 p-4 rounded-2xl border border-slate-200/80 transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-semibold text-slate-500">
                    {isRtl ? 'صافي ربح الشهر (الأرباح والخسائر)' : 'Month Net Profit (P&L)'}
                  </div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums ${
                      (metrics.netProfitThisMonth ?? 0) >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatCurrency(metrics.netProfitThisMonth ?? 0, currency, lang)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {isRtl
                      ? `ربح اليوم: ${formatCurrency(metrics.netProfitToday ?? 0, currency, lang)}`
                      : `Today Net: ${formatCurrency(metrics.netProfitToday ?? 0, currency, lang)}`}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
              </button>
            )}

            {onOpenExpenses && (
              <button
                type="button"
                id="btn-dashboard-expenses-card"
                onClick={onOpenExpenses}
                className="text-start bg-white hover:border-slate-300 p-4 rounded-2xl border border-slate-200/80 transition-colors flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-semibold text-slate-500">
                    {isRtl ? 'مصاريف الشهر التشغيلية' : 'Month Operating Expenses'}
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-rose-700">
                    {formatCurrency(metrics.expensesThisMonth ?? 0, currency, lang)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {isRtl
                      ? `مصاريف اليوم: ${formatCurrency(metrics.expensesToday ?? 0, currency, lang)}`
                      : `Today: ${formatCurrency(metrics.expensesToday ?? 0, currency, lang)}`}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Quick Actions Strip (Dynamic Cash + Credit + Supplies + Cash Closing) */}
      <section id="quick-action-bar-container" className="space-y-3">
        <h2 className="text-xs font-bold text-slate-500">
          {t.quickActions}
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <button
            type="button"
            id="btn-quick-cash-sale"
            onClick={onOpenNewSale}
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-emerald-50/40 border border-slate-200/80 hover:border-emerald-300 text-start transition-colors min-h-[58px] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Coins className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-slate-800 leading-snug">
              {t.newCashSale}
            </span>
          </button>

          <button
            type="button"
            id="btn-quick-credit-sale"
            onClick={onOpenCreditSale || onOpenNewSale}
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 text-start transition-colors min-h-[58px] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-slate-800 leading-snug">
              {t.newCreditSale}
            </span>
          </button>

          <button
            type="button"
            id="btn-quick-receive-payment"
            onClick={onOpenReceivePayment}
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 text-start transition-colors min-h-[58px] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-slate-800 leading-snug">
              {t.receivePayment}
            </span>
          </button>

          <button
            type="button"
            id="btn-quick-supply-intake"
            onClick={onOpenNewSupply}
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 text-start transition-colors min-h-[58px] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-slate-800 leading-snug">
              {t.newSupplyIntake}
            </span>
          </button>

          <button
            type="button"
            id="btn-quick-pay-distributor"
            onClick={onOpenPayDistributor}
            className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 text-start transition-colors min-h-[58px] cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
            <span className="text-xs font-bold text-slate-800 leading-snug">
              {t.payDistributor}
            </span>
          </button>

          {onOpenDailyClosing && (
            <button
              type="button"
              id="btn-quick-daily-closing"
              onClick={onOpenDailyClosing}
              className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200/80 hover:border-slate-300 text-start transition-colors min-h-[58px] cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <span className="text-xs font-bold text-slate-800 leading-snug">
                {t.dailyCashClosing}
              </span>
            </button>
          )}
        </div>
      </section>

      {editNotice && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{editNotice}</span>
          <button
            type="button"
            onClick={() => setEditNotice(null)}
            className="p-1 text-amber-700 hover:text-amber-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Two-Column Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Column 1: Recent Transactions (8 cols on lg) */}
        <section
          id="recent-activity-section"
          className="lg:col-span-8 bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
        >
          {/* Section Header, Filter & Search */}
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900">
                {searchQuery.trim() || activityFilter !== 'ALL'
                  ? isRtl
                    ? `نتائج العرض (${filteredTransactions.length})`
                    : `Filtered Entries (${filteredTransactions.length})`
                  : t.recentActivity}
              </h2>

              {/* Interactive Cash / Credit / Payments Filter */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs">
                {(
                  [
                    { id: 'ALL', label: isRtl ? 'الكل' : 'All' },
                    { id: 'CASH', label: isRtl ? 'نقدي' : 'Cash' },
                    { id: 'CREDIT', label: isRtl ? 'آجل' : 'Credit' },
                    { id: 'PAYMENTS', label: isRtl ? 'سندات' : 'Payments' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActivityFilter(tab.id)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      activityFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {recentTransactions.length > 0 && (
              <div id="transaction-search-container" className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="input-transaction-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSearchQuery('');
                  }}
                  placeholder={t.searchTransactionsPlaceholder}
                  aria-label={t.searchTransactionsLabel}
                  className="w-full min-h-[42px] bg-slate-50 focus:bg-white border border-slate-200 focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10 rounded-xl ps-10 pe-10 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition-all outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    id="btn-clear-transaction-search"
                    onClick={() => setSearchQuery('')}
                    className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                    title={t.clearSearch}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Transaction List States */}
          {recentTransactions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Receipt className="w-9 h-9 mx-auto text-slate-300" />
              <p className="text-sm font-medium text-slate-500">{t.noTransactionsYet}</p>
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Search className="w-8 h-8 mx-auto text-slate-300" />
              <div>
                <h3 className="text-sm font-bold text-slate-800">{t.noMatchingTransactions}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  {searchQuery.trim()
                    ? isRtl
                      ? `لا توجد عمليات مطابقة لـ "${searchQuery}"`
                      : `No entries matched "${searchQuery}"`
                    : isRtl
                    ? 'لا توجد عمليات ضمن هذا التصنيف حالياً'
                    : 'No entries in this category yet'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActivityFilter('ALL');
                }}
                className="min-h-[38px] px-4 py-1.5 text-xs font-bold text-cyan-700 bg-cyan-50 hover:bg-cyan-100 rounded-xl transition-colors cursor-pointer"
              >
                {t.clearFilters}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {(searchQuery.trim() || activityFilter !== 'ALL'
                ? filteredTransactions
                : filteredTransactions.slice(0, 8)
              ).map((tx) => {
                const partyName = getPartyDisplayName(tx);
                const txNaming = getDocumentNaming(
                  tx.type,
                  lang,
                  Boolean(tx.taxAmount && tx.taxAmount > 0),
                  {
                    totalAmount: tx.totalAmount,
                    paidAmount: tx.paidAmount,
                    settlementMode: tx.settlementMode,
                  }
                );
                const isInvoice = isSaleType(tx.type) || isSupplyType(tx.type);
                const settlement = getSettlementStatus(tx);
                const debtDelta = Math.max(0, Math.round((tx.totalAmount - tx.paidAmount) * 100) / 100);

                return (
                  <div
                    key={tx.id}
                    id={`tx-card-${tx.id}`}
                    onClick={() => onSelectTransaction(tx)}
                    className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 cursor-pointer transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {partyName}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                        <span className="font-mono tabular-nums font-semibold text-slate-600">
                          {tx.receiptNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{txNaming.shortLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatShortDate(tx.date, lang)}</span>
                      </div>
                      {tx.notes && (
                        <div className="text-xs text-slate-400 truncate mt-0.5">
                          {tx.notes}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-end">
                        <div className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                          {formatCurrency(tx.totalAmount, currency, lang)}
                        </div>
                        {isInvoice && settlement === 'CASH' && (
                          <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                            {isRtl ? 'نقدي · مسدد' : 'Cash · Paid'}
                          </div>
                        )}
                        {isInvoice && settlement === 'PARTIAL' && (
                          <div className="text-[11px] font-semibold text-amber-700 font-mono tabular-nums mt-0.5">
                            {isRtl
                              ? `جزئي · متبقي +${formatCurrency(debtDelta, currency, lang)}`
                              : `Partial · Due +${formatCurrency(debtDelta, currency, lang)}`}
                          </div>
                        )}
                        {isInvoice && settlement === 'CREDIT' && debtDelta > 0 && (
                          <div className="text-[11px] font-semibold text-rose-600 font-mono tabular-nums mt-0.5">
                            {isRtl
                              ? `آجل +${formatCurrency(debtDelta, currency, lang)}`
                              : `Credit +${formatCurrency(debtDelta, currency, lang)}`}
                          </div>
                        )}
                        {tx.type === 'PAYMENT_RECEIVED' && (
                          <div className="text-[11px] font-semibold text-emerald-700 mt-0.5">
                            {isRtl ? 'تم التحصيل' : 'Collected'}
                          </div>
                        )}
                        {tx.type === 'PAYMENT_PAID' && (
                          <div className="text-[11px] font-semibold text-cyan-700 mt-0.5">
                            {isRtl ? 'سند صرف' : 'Paid'}
                          </div>
                        )}
                        {tx.type === 'QUOTATION' && (
                          <div className="text-[11px] font-semibold text-indigo-700 mt-0.5">
                            {isRtl ? 'عرض سعر' : 'Quotation'}
                          </div>
                        )}
                      </div>

                      {!tx.isVoided &&
                        onEditTransaction &&
                        (isSaleType(tx.type) ||
                          isSupplyType(tx.type) ||
                          tx.type === 'RETURN_SALE' ||
                          tx.type === 'QUOTATION') &&
                        (() => {
                          const txTime = new Date(tx.date).getTime();
                          const elapsedMs = Date.now() - txTime;
                          const isWithin5Days =
                            !isNaN(txTime) && elapsedMs <= 5 * 24 * 60 * 60 * 1000;
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isWithin5Days) {
                                  onEditTransaction(tx);
                                } else {
                                  setEditNotice(
                                    isRtl
                                      ? 'انتهت مهلة التعديل (مسموح خلال 5 أيام فقط من تاريخ الإصدار)'
                                      : 'Modification period expired (5-day limit)'
                                  );
                                }
                              }}
                              title={t.editInvoice}
                              aria-label={t.editInvoice}
                              className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors ${
                                isWithin5Days
                                  ? 'text-slate-400 hover:text-amber-600 hover:bg-amber-50 cursor-pointer'
                                  : 'text-slate-200 cursor-not-allowed'
                              }`}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          );
                        })()}
                    </div>
                  </div>
                );
              })}

              {!searchQuery.trim() && activityFilter === 'ALL' && filteredTransactions.length > 8 && (
                <div className="p-3 bg-slate-50/60 text-center">
                  <button
                    type="button"
                    onClick={() => onNavigateParties()}
                    className="w-full min-h-[40px] text-xs font-semibold text-cyan-700 hover:text-cyan-800 transition-colors cursor-pointer"
                  >
                    {isRtl
                      ? `عرض جميع العمليات في سجل الحسابات (+${filteredTransactions.length - 8})`
                      : `View all ledger entries (+${filteredTransactions.length - 8} more)`}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Column 2: Regional Receivables (4 cols on lg) */}
        <section
          id="regional-receivables-section"
          className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
        >
          <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <MapPin className="w-4 h-4 text-cyan-700 shrink-0" />
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {t.regionalReceivables}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateParties()}
              className="text-xs text-cyan-700 hover:text-cyan-800 font-semibold whitespace-nowrap cursor-pointer"
            >
              {t.viewAll}
            </button>
          </div>

          {regionalReceivables.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {regionalReceivables.slice(0, 6).map((r) => (
                <button
                  key={r.region}
                  type="button"
                  onClick={() => onNavigateParties(r.region)}
                  className="w-full px-4 sm:px-5 py-3.5 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-3 text-start cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 truncate">
                      {r.region}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                      {r.count} {isRtl ? 'عملاء' : 'clients'}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-rose-600 font-mono tabular-nums shrink-0">
                    {formatCurrency(r.totalDebt, currency, lang)}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-slate-400 text-xs">
              {isRtl ? 'لا توجد ديون مستحقة حسب الأحياء حالياً' : 'No outstanding regional debt'}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
