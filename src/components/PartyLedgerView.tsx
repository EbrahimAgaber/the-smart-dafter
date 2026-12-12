import React, { useState, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Phone,
  MapPin,
  FileSpreadsheet,
  MessageSquare,
  ArrowDownLeft,
  ShoppingBag,
  Truck,
  FileText,
  SlidersHorizontal,
  Trash2,
  RotateCcw,
  X,
  Edit2,
  Search,
} from 'lucide-react';
import { BusinessProfile, Language, Party, Transaction, TransactionType } from '../types';
import { getTranslation } from '../i18n/translations';
import {
  formatCurrency,
  formatDate,
  formatShortDate,
  sanitizePhoneNumber,
  buildWhatsAppMessage,
  openExternalUrl,
} from '../utils/formatters';
import { getDocumentNaming, isSaleType, isSupplyType } from '../utils/messageEngine';
import { getAvatarColorClass } from '../utils/speechFeedback';

interface PartyLedgerViewProps {
  party: Party;
  transactions: Transaction[];
  profile: BusinessProfile;
  lang: Language;
  onBack: () => void;
  onOpenReceivePayment: () => void;
  onOpenNewSale: () => void;
  onOpenStatementPdf: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onVoidTransaction?: (txId: string) => void;
  onEditTransaction?: (tx: Transaction) => void;
}

export const PartyLedgerView: React.FC<PartyLedgerViewProps> = ({
  party,
  transactions,
  profile,
  lang,
  onBack,
  onOpenReceivePayment,
  onOpenNewSale,
  onOpenStatementPdf,
  onSelectTransaction,
  onVoidTransaction,
  onEditTransaction,
}) => {
  const t = getTranslation(lang);
  const currency = profile.currency || 'SAR';
  const isRtl = lang === 'ar';
  const isCustomer = party.type === 'CUSTOMER';

  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNPAID' | 'VOIDED'>('ALL');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM'>('ALL');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);
  const [editNotice, setEditNotice] = useState<string | null>(null);

  const chronologicalEntries = useMemo(() => {
    const sortedAsc = [...transactions].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
    );

    let rolling = Number(party.openingBalance) || 0;
    return sortedAsc.map((tx) => {
      let debit = 0;
      let credit = 0;

      if (!tx.isVoided) {
        if (isCustomer) {
          if (isSaleType(tx.type)) {
            debit = Math.max(0, tx.totalAmount - tx.paidAmount);
            rolling += debit;
          } else if (tx.type === 'PAYMENT_RECEIVED') {
            credit = tx.paidAmount;
            rolling -= credit;
          }
        } else {
          if (isSupplyType(tx.type)) {
            credit = Math.max(0, tx.totalAmount - tx.paidAmount);
            rolling += credit;
          } else if (tx.type === 'PAYMENT_PAID') {
            debit = tx.paidAmount;
            rolling -= debit;
          }
        }
      }

      return {
        transaction: tx,
        debit,
        credit,
        runningBalance: Math.round(rolling * 100) / 100,
      };
    });
  }, [transactions, isCustomer, party.openingBalance]);

  const displayEntries = useMemo(() => {
    let list = [...chronologicalEntries].reverse();

    if (typeFilter !== 'ALL') {
      if (typeFilter === 'SALE_CREDIT') {
        list = list.filter((e) => isSaleType(e.transaction.type));
      } else if (typeFilter === 'SUPPLY_CREDIT') {
        list = list.filter((e) => isSupplyType(e.transaction.type));
      } else {
        list = list.filter((e) => e.transaction.type === typeFilter);
      }
    }

    if (statusFilter === 'UNPAID') {
      list = list.filter(
        (e) => !e.transaction.isVoided && e.transaction.totalAmount - e.transaction.paidAmount > 0
      );
    } else if (statusFilter === 'VOIDED') {
      list = list.filter((e) => e.transaction.isVoided);
    }

    if (dateFilter !== 'ALL') {
      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      list = list.filter((e) => {
        const txDate = e.transaction.date ? e.transaction.date.split('T')[0] : '';
        if (dateFilter === 'TODAY') return txDate === todayStr;
        if (dateFilter === 'THIS_WEEK') return txDate >= sevenDaysAgo;
        if (dateFilter === 'THIS_MONTH') return txDate >= thirtyDaysAgo;
        if (dateFilter === 'CUSTOM') {
          if (customStartDate && txDate < customStartDate) return false;
          if (customEndDate && txDate > customEndDate) return false;
          return true;
        }
        return true;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (e) =>
          e.transaction.receiptNumber.toLowerCase().includes(q) ||
          e.transaction.notes?.toLowerCase().includes(q) ||
          e.transaction.items?.some((i) => i.name.toLowerCase().includes(q))
      );
    }
    return list;
  }, [chronologicalEntries, typeFilter, statusFilter, dateFilter, customStartDate, customEndDate, searchQuery]);

  const filteredStats = useMemo(() => {
    let totalDebit = 0;
    let totalCredit = 0;
    displayEntries.forEach((e) => {
      totalDebit += e.debit;
      totalCredit += e.credit;
    });
    return {
      totalDebit: Math.round(totalDebit * 100) / 100,
      totalCredit: Math.round(totalCredit * 100) / 100,
      count: displayEntries.length,
    };
  }, [displayEntries]);

  const activeFiltersCount =
    (typeFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (dateFilter !== 'ALL' ? 1 : 0);

  const hasActiveFilters = activeFiltersCount > 0 || searchQuery.trim() !== '';

  const handleResetFilters = () => {
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setDateFilter('ALL');
    setCustomStartDate('');
    setCustomEndDate('');
    setSearchQuery('');
  };

  const handleWhatsAppShare = () => {
    const cleanPhone = sanitizePhoneNumber(party.phone);
    const msg = buildWhatsAppMessage(party, null, profile, lang);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${msg}`
      : `https://wa.me/?text=${msg}`;
    openExternalUrl(url);
  };

  const handleEditClick = (tx: Transaction, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onEditTransaction) return;
    const txTime = new Date(tx.date).getTime();
    const elapsedMs = Date.now() - txTime;
    const isWithin5Days = !isNaN(txTime) && elapsedMs <= 5 * 24 * 60 * 60 * 1000;
    if (isWithin5Days) {
      onEditTransaction(tx);
    } else {
      setEditNotice(
        isRtl
          ? 'انتهت مهلة التعديل (مسموح خلال 5 أيام فقط من تاريخ الإصدار)'
          : 'Modification period expired (5-day limit)'
      );
    }
  };

  return (
    <div
      id="party-ledger-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5"
    >
      {/* Top Breadcrumb / Back Row */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          id="btn-back-to-parties"
          onClick={onBack}
          className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors cursor-pointer"
        >
          {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          <span>{isRtl ? 'العودة للحسابات' : 'Back to Directory'}</span>
        </button>

        <span
          className={`text-xs font-semibold ${
            isCustomer ? 'text-emerald-700' : 'text-amber-700'
          }`}
        >
          {isCustomer ? t.customer : t.distributor}
        </span>
      </div>

      {/* Party Profile & Actions Split Card */}
      <section
        id="party-ledger-header-card"
        className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200/80 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
      >
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold text-lg shrink-0 ${getAvatarColorClass(
                party.name
              )}`}
            >
              {party.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
                {party.name}
              </h1>
              <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                {party.phone && (
                  <a
                    href={`tel:${party.phone}`}
                    className="inline-flex items-center gap-1 font-mono text-cyan-700 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{party.phone}</span>
                  </a>
                )}
                {party.phone && (party.region || party.address) && <span aria-hidden="true">·</span>}
                {(party.region || party.address) && (
                  <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{party.region || party.address}</span>
                  </span>
                )}
              </div>
              {party.notes && (
                <p className="text-xs text-slate-500 mt-1.5">{party.notes}</p>
              )}
            </div>
          </div>

          <div
            id="party-current-balance-banner"
            className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
              party.currentBalance === 0
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                : isCustomer
                ? 'bg-rose-50/70 border-rose-200 text-rose-800'
                : 'bg-amber-50/70 border-amber-200 text-amber-800'
            }`}
          >
            <div>
              <div className="text-xs font-semibold opacity-90">
                {party.currentBalance === 0
                  ? t.settled
                  : isCustomer
                  ? t.customerOwes
                  : t.merchantOwes}
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums mt-0.5 tracking-tight">
                {formatCurrency(party.currentBalance, currency, lang)}
              </div>
            </div>
            <span className="text-xs font-semibold opacity-80 whitespace-nowrap">
              {t.runningBalance}
            </span>
          </div>
        </div>

        {/* Clean 2x2 Action Buttons */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            id="btn-ledger-record-payment"
            onClick={onOpenReceivePayment}
            className="min-h-[46px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white font-bold text-xs transition-all cursor-pointer"
          >
            <ArrowDownLeft className="w-4 h-4 shrink-0" />
            <span className="truncate">{isCustomer ? t.receivePayment : t.payDistributor}</span>
          </button>

          <button
            type="button"
            id="btn-ledger-new-sale"
            onClick={onOpenNewSale}
            className="min-h-[46px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-[0.98] text-white font-bold text-xs transition-all cursor-pointer"
          >
            {isCustomer ? (
              <ShoppingBag className="w-4 h-4 shrink-0" />
            ) : (
              <Truck className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{isCustomer ? t.newCreditSale : t.newSupplyIntake}</span>
          </button>

          <button
            type="button"
            id="btn-ledger-statement-pdf"
            onClick={onOpenStatementPdf}
            className="min-h-[46px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs border border-slate-200 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-cyan-700 shrink-0" />
            <span className="truncate">{t.generateStatementPdf}</span>
          </button>

          <button
            type="button"
            id="btn-ledger-whatsapp"
            onClick={handleWhatsAppShare}
            className="min-h-[46px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold text-xs border border-slate-200 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="truncate">{t.shareWhatsApp}</span>
          </button>
        </div>
      </section>

      {editNotice && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{editNotice}</span>
          <button type="button" onClick={() => setEditNotice(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Collapsible Filter Bar */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRtl
                  ? 'بحث في السندات أو الأصناف أو الملاحظات...'
                  : 'Search entries, items, notes...'
              }
              className="w-full min-h-[44px] bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl ps-10 pe-10 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
              showFilters || activeFiltersCount > 0
                ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>{t.filterTransactions}</span>
            {activeFiltersCount > 0 && (
              <span className="font-mono tabular-nums font-bold">({activeFiltersCount})</span>
            )}
          </button>
        </div>

        {showFilters && (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Transaction Type / Status */}
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-500">
                  {isRtl ? 'نوع العملية' : 'Entry Type'}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter('ALL');
                      setStatusFilter('ALL');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      typeFilter === 'ALL' && statusFilter === 'ALL'
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.allTypes}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter(isCustomer ? 'SALE_CREDIT' : 'SUPPLY_CREDIT');
                      setStatusFilter('ALL');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      typeFilter === (isCustomer ? 'SALE_CREDIT' : 'SUPPLY_CREDIT')
                        ? 'bg-cyan-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isCustomer ? t.salesOnly : t.suppliesOnly}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter(isCustomer ? 'PAYMENT_RECEIVED' : 'PAYMENT_PAID');
                      setStatusFilter('ALL');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      typeFilter === (isCustomer ? 'PAYMENT_RECEIVED' : 'PAYMENT_PAID')
                        ? 'bg-cyan-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.paymentsOnly}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter(statusFilter === 'UNPAID' ? 'ALL' : 'UNPAID');
                      setTypeFilter('ALL');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      statusFilter === 'UNPAID'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.unpaidOnly}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter(statusFilter === 'VOIDED' ? 'ALL' : 'VOIDED');
                      setTypeFilter('ALL');
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      statusFilter === 'VOIDED'
                        ? 'bg-slate-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.voidedOnly}
                  </button>
                </div>
              </div>

              {/* Date Range */}
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-500">{t.date}</div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      ['ALL', t.allDates],
                      ['TODAY', t.today],
                      ['THIS_WEEK', t.thisWeek],
                      ['THIS_MONTH', t.thisMonth],
                      ['CUSTOM', t.customDate],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setDateFilter(val)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                        dateFilter === val
                          ? 'bg-cyan-700 text-white'
                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {dateFilter === 'CUSTOM' && (
              <div className="flex items-center gap-3 flex-wrap pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-semibold">{isRtl ? 'من:' : 'From:'}</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="min-h-[38px] bg-slate-50 text-slate-800 text-xs rounded-lg px-2.5 py-1 border border-slate-200 font-mono"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-slate-500 font-semibold">{isRtl ? 'إلى:' : 'To:'}</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="min-h-[38px] bg-slate-50 text-slate-800 text-xs rounded-lg px-2.5 py-1 border border-slate-200 font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {hasActiveFilters && (
          <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600 flex-wrap">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span>
                {filteredStats.count} {isRtl ? 'حركة' : 'entries'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-rose-600 font-semibold">
                +{formatCurrency(filteredStats.totalDebit, currency, lang)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 font-semibold">
                -{formatCurrency(filteredStats.totalCredit, currency, lang)}
              </span>
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.clearFilters}</span>
            </button>
          </div>
        )}
      </div>

      {/* Ledger Entries — Desktop Table / Mobile Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold text-slate-500">
            {t.accountStatement} ({displayEntries.length})
          </h2>
        </div>

        {displayEntries.length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-slate-200/80 space-y-2">
            <FileText className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-sm text-slate-500">{t.noTransactionsYet}</p>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table (md+) */}
            <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-start border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-xs text-slate-500 font-semibold">
                      <th className="py-3 px-4 text-start whitespace-nowrap">{t.date}</th>
                      <th className="py-3 px-3 text-start whitespace-nowrap">{t.refNumber}</th>
                      <th className="py-3 px-3 text-start">{t.description}</th>
                      <th className="py-3 px-3 text-end whitespace-nowrap">{t.debit}</th>
                      <th className="py-3 px-3 text-end whitespace-nowrap">{t.credit}</th>
                      <th className="py-3 px-3 text-end whitespace-nowrap">{t.runningBalance}</th>
                      <th className="py-3 px-4 text-end whitespace-nowrap">
                        {isRtl ? 'إجراءات' : 'Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {displayEntries.map((entry) => {
                      const tx = entry.transaction;
                      const isSale = isSaleType(tx.type);
                      const isSupply = isSupplyType(tx.type);
                      const isVoid = tx.isVoided;
                      const isConfirmingVoid = confirmVoidId === tx.id;
                      const isCashSettled = !isVoid && (isSale || isSupply) && entry.debit === 0 && entry.credit === 0;
                      const canEdit =
                        !isVoid &&
                        onEditTransaction &&
                        (isSale || isSupply || tx.type === 'RETURN_SALE' || tx.type === 'QUOTATION');

                      return (
                        <tr
                          key={tx.id}
                          id={`ledger-row-${tx.id}`}
                          onClick={() => onSelectTransaction(tx)}
                          className={`hover:bg-slate-50/80 cursor-pointer transition-colors ${
                            isVoid ? 'opacity-60 bg-rose-50/20' : ''
                          }`}
                        >
                          <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                            {formatShortDate(tx.date, lang)}
                          </td>
                          <td
                            className={`py-3.5 px-3 text-xs font-mono font-bold whitespace-nowrap ${
                              isVoid ? 'text-rose-600 line-through' : 'text-slate-800'
                            }`}
                          >
                            {tx.receiptNumber}
                            {isVoid && (
                              <span className="ms-1.5 text-[11px] font-sans text-rose-600 no-underline">
                                ({isRtl ? 'ملغي' : 'Void'})
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-xs text-slate-700 max-w-[260px]">
                            <div className={`truncate font-medium ${isVoid ? 'line-through' : ''}`}>
                              {tx.notes ||
                                getDocumentNaming(tx.type, lang, Boolean(tx.taxAmount && tx.taxAmount > 0), {
                                  totalAmount: tx.totalAmount,
                                  paidAmount: tx.paidAmount,
                                  settlementMode: tx.settlementMode,
                                }).shortLabel}
                            </div>
                            {tx.items && tx.items.length > 0 && (
                              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                                {tx.items.map((i) => `${i.name} (${i.quantity})`).join(', ')}
                              </div>
                            )}
                            {isCashSettled && (
                              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5 font-mono tabular-nums">
                                {isRtl ? 'مدفوع نقداً:' : 'Paid in cash:'}{' '}
                                {formatCurrency(tx.totalAmount, currency, lang)}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-end text-xs font-mono tabular-nums font-bold text-rose-600 whitespace-nowrap">
                            {entry.debit > 0 ? `+${formatCurrency(entry.debit, currency, lang)}` : '—'}
                          </td>
                          <td className="py-3.5 px-3 text-end text-xs font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                            {entry.credit > 0 ? `-${formatCurrency(entry.credit, currency, lang)}` : '—'}
                          </td>
                          <td className="py-3.5 px-3 text-end text-xs font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            {formatCurrency(entry.runningBalance, currency, lang)}
                          </td>
                          <td
                            className="py-3.5 px-4 text-end whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isConfirmingVoid ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onVoidTransaction?.(tx.id);
                                    setConfirmVoidId(null);
                                  }}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                                >
                                  {isRtl ? 'تأكيد الإلغاء' : 'Void'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmVoidId(null)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                                >
                                  {t.cancel}
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleEditClick(tx, e)}
                                    title={t.editInvoice}
                                    aria-label={t.editInvoice}
                                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 transition-colors cursor-pointer"
                                  >
                                    <Edit2 className="w-4 h-4" />
                                  </button>
                                )}
                                {!isVoid && onVoidTransaction && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmVoidId(tx.id)}
                                    title={isRtl ? 'إلغاء القيد' : 'Void transaction'}
                                    aria-label={isRtl ? 'إلغاء القيد' : 'Void transaction'}
                                    className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Cards (< md) */}
            <div className="md:hidden space-y-2.5">
              {displayEntries.map((entry) => {
                const tx = entry.transaction;
                const isSale = isSaleType(tx.type);
                const isSupply = isSupplyType(tx.type);
                const isVoid = tx.isVoided;
                const isConfirmingVoid = confirmVoidId === tx.id;
                const isCashSettled = !isVoid && (isSale || isSupply) && entry.debit === 0 && entry.credit === 0;
                const canEdit =
                  !isVoid &&
                  onEditTransaction &&
                  (isSale || isSupply || tx.type === 'RETURN_SALE' || tx.type === 'QUOTATION');

                return (
                  <div
                    key={tx.id}
                    onClick={() => onSelectTransaction(tx)}
                    className={`bg-white p-4 rounded-2xl border space-y-2.5 cursor-pointer ${
                      isVoid ? 'border-rose-200 opacity-70' : 'border-slate-200/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                          <span
                            className={`font-mono font-bold ${
                              isVoid ? 'text-rose-600 line-through' : 'text-slate-800'
                            }`}
                          >
                            {tx.receiptNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDate(tx.date, lang)}</span>
                        </div>
                        <div
                          className={`text-sm font-semibold mt-1 truncate ${
                            isVoid ? 'text-slate-400 line-through' : 'text-slate-900'
                          }`}
                        >
                          {tx.notes ||
                            getDocumentNaming(tx.type, lang, Boolean(tx.taxAmount && tx.taxAmount > 0), {
                              totalAmount: tx.totalAmount,
                              paidAmount: tx.paidAmount,
                              settlementMode: tx.settlementMode,
                            }).shortLabel}
                        </div>
                        {tx.items && tx.items.length > 0 && (
                          <div className="text-xs text-slate-400 mt-0.5 truncate">
                            {tx.items.map((i) => `${i.name} (${i.quantity})`).join(', ')}
                          </div>
                        )}
                      </div>

                      <div className="text-end shrink-0">
                        {entry.debit > 0 && (
                          <div className="text-sm font-bold font-mono tabular-nums text-rose-600">
                            +{formatCurrency(entry.debit, currency, lang)}
                          </div>
                        )}
                        {entry.credit > 0 && (
                          <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                            -{formatCurrency(entry.credit, currency, lang)}
                          </div>
                        )}
                        {isCashSettled && (
                          <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                            {formatCurrency(tx.totalAmount, currency, lang)}
                            <span className="block text-[11px] font-sans font-semibold text-emerald-600">
                              {isRtl ? 'نقدي · مسدد' : 'Cash · Paid'}
                            </span>
                          </div>
                        )}
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                          {t.runningBalance}:{' '}
                          <strong className="text-slate-800">
                            {formatCurrency(entry.runningBalance, currency, lang)}
                          </strong>
                        </div>
                      </div>
                    </div>

                    {(!isVoid && (canEdit || onVoidTransaction)) && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2"
                      >
                        {isConfirmingVoid ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setConfirmVoidId(null)}
                              className="min-h-[38px] px-3 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                            >
                              {t.cancel}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onVoidTransaction?.(tx.id);
                                setConfirmVoidId(null);
                              }}
                              className="min-h-[38px] px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-bold"
                            >
                              {isRtl ? 'تأكيد الإلغاء' : 'Confirm Void'}
                            </button>
                          </>
                        ) : (
                          <>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={(e) => handleEditClick(tx, e)}
                                className="min-h-[38px] px-3 py-1 rounded-xl bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 inline-flex items-center gap-1"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                              </button>
                            )}
                            {onVoidTransaction && (
                              <button
                                type="button"
                                onClick={() => setConfirmVoidId(tx.id)}
                                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-xl bg-slate-50 text-slate-400 hover:text-rose-600 border border-slate-200"
                                aria-label={isRtl ? 'إلغاء القيد' : 'Void transaction'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {party.openingBalance !== undefined && party.openingBalance !== 0 && (
              <div className="p-4 bg-white rounded-2xl border border-slate-200/80 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-slate-800 block">
                    {isRtl ? 'الرصيد الافتتاحي المبدئي' : 'Initial Opening Balance'}
                  </span>
                  <span className="text-slate-400">
                    {isRtl ? 'الرصيد المسجل عند فتح الحساب' : 'Recorded at onboarding'}
                  </span>
                </div>
                <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                  {formatCurrency(party.openingBalance, currency, lang)}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
