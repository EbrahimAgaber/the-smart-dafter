import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Printer,
  Share2,
  Check,
  Wallet,
  Package,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Plus,
} from 'lucide-react';
import { BusinessProfile, Expense, Language, Product, Transaction } from '../types';
import { formatCurrency, openExternalUrl } from '../utils/formatters';
import {
  calculateProfitAndLoss,
  EXPENSE_CATEGORIES,
  getExpenseCategoryLabel,
} from '../utils/erpAnalytics';

interface ProfitAndLossViewProps {
  transactions: Transaction[];
  expenses: Expense[];
  products: Product[];
  profile: BusinessProfile;
  lang: Language;
  onOpenExpenses: () => void;
}

type PnlPreset = 'today' | 'week' | 'month' | 'last30' | 'quarter' | 'custom';

function toIsoDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const ProfitAndLossView: React.FC<ProfitAndLossViewProps> = ({
  transactions,
  expenses,
  products,
  profile,
  lang,
  onOpenExpenses,
}) => {
  const isRtl = lang === 'ar';
  const currency = profile.currency || 'SAR';

  const today = useMemo(() => toIsoDate(new Date()), []);
  const [preset, setPreset] = useState<PnlPreset>('month');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [customEnd, setCustomEnd] = useState(today);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const { startDate, endDate } = useMemo(() => {
    const now = new Date();
    if (preset === 'today') {
      return { startDate: today, endDate: today };
    }
    if (preset === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { startDate: toIsoDate(start), endDate: today };
    }
    if (preset === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { startDate: toIsoDate(start), endDate: today };
    }
    if (preset === 'last30') {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      return { startDate: toIsoDate(start), endDate: today };
    }
    if (preset === 'quarter') {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      const start = new Date(now.getFullYear(), qMonth, 1);
      return { startDate: toIsoDate(start), endDate: today };
    }
    return {
      startDate: customStart <= customEnd ? customStart : customEnd,
      endDate: customStart <= customEnd ? customEnd : customStart,
    };
  }, [preset, customStart, customEnd, today]);

  const report = useMemo(
    () => calculateProfitAndLoss(transactions, expenses, products, startDate, endDate),
    [transactions, expenses, products, startDate, endDate]
  );

  const buildTextSummary = () => {
    const title = profile.name || (isRtl ? 'الدفتر الذكي' : 'Daftar Smart');
    if (isRtl) {
      return [
        `تقرير الأرباح والخسائر — ${title}`,
        `الفترة: ${report.startDate} إلى ${report.endDate}`,
        `──────────────────`,
        `صافي المبيعات: ${formatCurrency(report.netSales, currency, lang)}`,
        `تكلفة البضاعة (COGS): ${formatCurrency(report.cogs, currency, lang)}`,
        `مجمل الربح: ${formatCurrency(report.grossProfit, currency, lang)} (${report.grossMarginPct.toFixed(1)}%)`,
        `المصاريف التشغيلية: ${formatCurrency(report.operatingExpenses, currency, lang)}`,
        `صافي الربح: ${formatCurrency(report.netProfit, currency, lang)} (${report.netMarginPct.toFixed(1)}%)`,
        `──────────────────`,
        `التدفق النقدي الصافي: ${formatCurrency(report.netCashFlow, currency, lang)}`,
      ].join('\n');
    }
    return [
      `Profit & Loss Statement — ${title}`,
      `Period: ${report.startDate} to ${report.endDate}`,
      `------------------`,
      `Net Sales: ${formatCurrency(report.netSales, currency, lang)}`,
      `Cost of Goods Sold: ${formatCurrency(report.cogs, currency, lang)}`,
      `Gross Profit: ${formatCurrency(report.grossProfit, currency, lang)} (${report.grossMarginPct.toFixed(1)}%)`,
      `Operating Expenses: ${formatCurrency(report.operatingExpenses, currency, lang)}`,
      `Net Profit: ${formatCurrency(report.netProfit, currency, lang)} (${report.netMarginPct.toFixed(1)}%)`,
      `------------------`,
      `Net Cash Flow: ${formatCurrency(report.netCashFlow, currency, lang)}`,
    ].join('\n');
  };

  const handleShareWhatsApp = () => {
    const text = buildTextSummary();
    openExternalUrl(`https://wa.me/?text=${encodeURIComponent(text)}`);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(buildTextSummary());
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
    } catch {}
  };

  const isNetPositive = report.netProfit >= 0;

  return (
    <div
      id="pnl-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5 print:p-4 print:space-y-4"
    >
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isRtl ? 'الأرباح والخسائر (P&L)' : 'Profit & Loss Statement'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 font-mono tabular-nums">
            {isRtl
              ? `الفترة من ${report.startDate} إلى ${report.endDate}`
              : `Period: ${report.startDate} to ${report.endDate}`}
          </p>
        </div>

        <div className="no-print flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {copiedSummary ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4 text-slate-500" />}
            <span>{copiedSummary ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ الملخص' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleShareWhatsApp}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>{isRtl ? 'واتساب' : 'WhatsApp'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{isRtl ? 'طباعة' : 'Print'}</span>
          </button>
        </div>
      </header>

      {/* Period Selector */}
      <section className="no-print bg-white p-3.5 rounded-2xl border border-slate-200/80 space-y-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {(
            [
              { id: 'today', ar: 'اليوم', en: 'Today' },
              { id: 'week', ar: '7 أيام', en: '7 Days' },
              { id: 'month', ar: 'هذا الشهر', en: 'This Month' },
              { id: 'last30', ar: 'آخر 30 يوم', en: '30 Days' },
              { id: 'quarter', ar: 'الربع الحالي', en: 'Quarter' },
              { id: 'custom', ar: 'مخصص', en: 'Custom' },
            ] as { id: PnlPreset; ar: string; en: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPreset(item.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                preset === item.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isRtl ? item.ar : item.en}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isRtl ? 'من تاريخ' : 'From Date'}
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full min-h-[42px] ps-8 pe-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {isRtl ? 'إلى تاريخ' : 'To Date'}
              </label>
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full min-h-[42px] ps-8 pe-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Primary KPI Row (Single Focal Anchor: Net Profit) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div
          className={`p-4 sm:p-5 rounded-2xl border space-y-1.5 ${
            isNetPositive
              ? 'bg-emerald-900 text-white border-emerald-900'
              : 'bg-rose-900 text-white border-rose-900'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold opacity-85">
            <span>{isNetPositive ? (isRtl ? 'صافي الربح' : 'Net Profit') : isRtl ? 'صافي الخسارة' : 'Net Loss'}</span>
            {isNetPositive ? <TrendingUp className="w-4 h-4 shrink-0" /> : <TrendingDown className="w-4 h-4 shrink-0" />}
          </div>
          <div className="text-lg sm:text-2xl font-bold font-mono tabular-nums tracking-tight">
            {formatCurrency(report.netProfit, currency, lang)}
          </div>
          <div className="text-[11px] opacity-80 font-mono tabular-nums">
            {isRtl ? 'هامش صافي' : 'Net Margin'}: {report.netMarginPct.toFixed(1)}%
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="text-xs font-semibold text-slate-500">
            {isRtl ? 'صافي المبيعات' : 'Net Sales'}
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(report.netSales, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {report.salesCount} {isRtl ? 'فاتورة بيع' : 'sales invoices'}
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="text-xs font-semibold text-slate-500">
            {isRtl ? 'مجمل الربح' : 'Gross Profit'}
          </div>
          <div className="text-lg sm:text-2xl font-bold text-emerald-700 font-mono tabular-nums tracking-tight">
            {formatCurrency(report.grossProfit, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {isRtl ? 'الهامش الإجمالي' : 'Gross Margin'}: {report.grossMarginPct.toFixed(1)}%
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isRtl ? 'المصاريف التشغيلية' : 'Operating Expenses'}</span>
            <Wallet className="w-4 h-4 text-rose-500 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-rose-700 font-mono tabular-nums tracking-tight">
            {formatCurrency(report.operatingExpenses, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {report.expenseCount} {isRtl ? 'بند مصروف' : 'expense entries'}
          </div>
        </div>
      </section>

      {/* Main 2-Column P&L Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Formal Income Statement Card */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {isRtl ? 'قائمة الدخل التفصيلية' : 'Detailed Income Statement'}
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">{currency}</span>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            <div className="px-5 py-3 flex items-center justify-between">
              <span className="text-slate-700">{isRtl ? 'إجمالي المبيعات (قبل الضريبة)' : 'Gross Sales Revenue (Ex-VAT)'}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {formatCurrency(report.grossSales, currency, lang)}
              </span>
            </div>

            {report.totalDiscounts > 0 && (
              <div className="px-5 py-3 flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-500">{isRtl ? 'يُخصم: الخصومات الممنوحة' : 'Less: Discounts Allowed'}</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatCurrency(report.totalDiscounts, currency, lang)}
                </span>
              </div>
            )}

            {report.salesReturns > 0 && (
              <div className="px-5 py-3 flex items-center justify-between text-xs sm:text-sm">
                <span className="text-slate-500">{isRtl ? 'يُخصم: مرتجعات المبيعات' : 'Less: Sales Returns'}</span>
                <span className="font-mono tabular-nums text-rose-600">
                  -{formatCurrency(report.salesReturns, currency, lang)}
                </span>
              </div>
            )}

            <div className="px-5 py-3.5 bg-slate-50/80 flex items-center justify-between font-bold">
              <span className="text-slate-900">{isRtl ? '= صافي المبيعات' : '= Net Sales'}</span>
              <span className="font-mono tabular-nums text-slate-900">
                {formatCurrency(report.netSales, currency, lang)}
              </span>
            </div>

            <div className="px-5 py-3 flex items-center justify-between">
              <span className="text-slate-600">{isRtl ? 'يُخصم: تكلفة البضاعة المباعة (COGS)' : 'Less: Cost of Goods Sold (COGS)'}</span>
              <span className="font-mono tabular-nums font-semibold text-amber-700">
                -{formatCurrency(report.cogs, currency, lang)}
              </span>
            </div>

            <div className="px-5 py-3.5 bg-emerald-50/50 flex items-center justify-between font-bold">
              <span className="text-emerald-950">
                {isRtl ? '= مجمل الربح' : '= Gross Profit'}{' '}
                <span className="text-xs font-mono font-normal text-emerald-700">
                  ({report.grossMarginPct.toFixed(1)}%)
                </span>
              </span>
              <span className="font-mono tabular-nums text-emerald-800">
                {formatCurrency(report.grossProfit, currency, lang)}
              </span>
            </div>

            <div className="px-5 py-3 flex items-center justify-between">
              <span className="text-slate-600">{isRtl ? 'يُخصم: المصاريف التشغيلية' : 'Less: Operating Expenses'}</span>
              <span className="font-mono tabular-nums font-semibold text-rose-700">
                -{formatCurrency(report.operatingExpenses, currency, lang)}
              </span>
            </div>

            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between font-bold text-base">
              <span>
                {isNetPositive
                  ? isRtl
                    ? '= صافي الربح'
                    : '= Net Profit'
                  : isRtl
                  ? '= صافي الخسارة'
                  : '= Net Loss'}
              </span>
              <span className="font-mono tabular-nums">
                {formatCurrency(report.netProfit, currency, lang)}
              </span>
            </div>
          </div>
        </section>

        {/* Right Column: Expenses Breakdown + Cash Flow & VAT */}
        <div className="lg:col-span-5 space-y-5">
          {/* Expenses by Category */}
          <section className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                {isRtl ? 'توزيع المصاريف حسب الفئة' : 'Expense Breakdown'}
              </h2>
              <button
                type="button"
                onClick={onOpenExpenses}
                className="no-print text-xs font-bold text-cyan-700 hover:text-cyan-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إدارة المصاريف' : 'Manage'}</span>
              </button>
            </div>

            {report.expensesByCategory.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                {isRtl ? 'لا توجد مصاريف مسجلة في هذه الفترة' : 'No expenses recorded in this period'}
              </p>
            ) : (
              <div className="space-y-3">
                {report.expensesByCategory.map((row) => {
                  const meta = EXPENSE_CATEGORIES.find((c) => c.key === row.category);
                  return (
                    <div key={row.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-slate-700 truncate">
                          {getExpenseCategoryLabel(row.category, lang)}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                          {formatCurrency(row.total, currency, lang)}{' '}
                          <span className="text-slate-400 font-normal">({row.sharePct.toFixed(0)}%)</span>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${meta?.barColor || 'bg-slate-600'}`}
                          style={{ width: `${Math.min(100, Math.max(4, row.sharePct))}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Cash Flow & VAT Summary */}
          <section className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3.5">
            <h2 className="text-sm font-bold text-slate-900">
              {isRtl ? 'ملخص التدفق النقدي والضريبة' : 'Cash Flow & VAT Summary'}
            </h2>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 space-y-1">
                <div className="flex items-center gap-1 text-slate-500 font-semibold">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isRtl ? 'التحصيلات (داخل)' : 'Cash In'}</span>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                  +{formatCurrency(report.cashIn, currency, lang)}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 space-y-1">
                <div className="flex items-center gap-1 text-slate-500 font-semibold">
                  <ArrowUpRight className="w-3.5 h-3.5 text-rose-600" />
                  <span>{isRtl ? 'المدفوعات (خارج)' : 'Cash Out'}</span>
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-rose-700">
                  -{formatCurrency(report.cashOut, currency, lang)}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                {isRtl ? 'صافي التدفق النقدي' : 'Net Cash Flow'}
              </span>
              <span
                className={`font-mono tabular-nums font-bold text-sm ${
                  report.netCashFlow >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {report.netCashFlow >= 0 ? '+' : ''}
                {formatCurrency(report.netCashFlow, currency, lang)}
              </span>
            </div>

            {(profile.isVatEnabled || report.outputVat > 0 || report.inputVat > 0) && (
              <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isRtl ? 'ضريبة المخرجات (المبيعات)' : 'Output VAT (Sales)'}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatCurrency(report.outputVat, currency, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>{isRtl ? 'ضريبة المدخلات (المشتريات)' : 'Input VAT (Purchases)'}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatCurrency(report.inputVat, currency, lang)}
                  </span>
                </div>
                <div className="flex items-center justify-between font-bold text-slate-900 pt-1">
                  <span>{isRtl ? 'صافي الضريبة المستحقة' : 'Net VAT Payable'}</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(report.netVatPayable, currency, lang)}
                  </span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Top Profitable Products Table */}
      <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-cyan-700" />
            <h2 className="text-sm font-bold text-slate-900">
              {isRtl ? 'الأصناف الأكثر ربحية في الفترة' : 'Top Profitable Products'}
            </h2>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {report.topProducts.length} {isRtl ? 'صنف' : 'items'}
          </span>
        </div>

        {report.topProducts.length === 0 ? (
          <div className="py-10 px-6 text-center text-xs text-slate-500">
            {isRtl
              ? 'ستظهر ربحية الأصناف تلقائياً بمجرد تسجيل فواتير مبيعات في هذه الفترة.'
              : 'Product profitability will appear automatically once sales are recorded in this period.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-100">
                <tr>
                  <th className="text-start font-semibold px-4 py-3">{isRtl ? 'الصنف' : 'Product'}</th>
                  <th className="text-end font-semibold px-3 py-3">{isRtl ? 'الكمية' : 'Qty'}</th>
                  <th className="text-end font-semibold px-3 py-3">{isRtl ? 'المبيعات' : 'Revenue'}</th>
                  <th className="text-end font-semibold px-3 py-3 hidden sm:table-cell">{isRtl ? 'التكلفة' : 'COGS'}</th>
                  <th className="text-end font-semibold px-4 py-3">{isRtl ? 'الربح / الهامش' : 'Profit / Margin'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.topProducts.map((item) => (
                  <tr key={item.productName} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900 max-w-[180px] truncate">
                      {item.productName}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums text-slate-700">
                      {item.unitsSold}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums text-slate-800">
                      {formatCurrency(item.revenue, currency, lang)}
                    </td>
                    <td className="px-3 py-3 text-end font-mono tabular-nums text-slate-500 hidden sm:table-cell">
                      {formatCurrency(item.cogs, currency, lang)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums whitespace-nowrap">
                      <span className={item.grossProfit >= 0 ? 'font-bold text-emerald-700' : 'font-bold text-rose-700'}>
                        {formatCurrency(item.grossProfit, currency, lang)}
                      </span>
                      <span className="text-[11px] text-slate-400 ms-1.5">
                        ({item.marginPct.toFixed(0)}%)
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
