import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Search,
  Wallet,
  Calendar,
  Edit2,
  Trash2,
  X,
  Download,
  Receipt,
  CreditCard,
  Banknote,
  Building2,
} from 'lucide-react';
import { BusinessProfile, Expense, ExpenseCategory, Language, PaymentMethod } from '../types';
import { formatCurrency, formatShortDate } from '../utils/formatters';
import { EXPENSE_CATEGORIES, getExpenseCategoryLabel } from '../utils/erpAnalytics';

interface ExpensesViewProps {
  expenses: Expense[];
  profile: BusinessProfile;
  lang: Language;
  onAddExpense: (data: Omit<Expense, 'id' | 'createdAt'>) => void;
  onUpdateExpense: (id: string, updates: Partial<Omit<Expense, 'id' | 'createdAt'>>) => void;
  onDeleteExpense: (id: string) => void;
  onExportExpensesCsv: () => void;
  onOpenPnl?: () => void;
}

type DatePeriod = 'today' | 'week' | 'month' | 'all';

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  expenses,
  profile,
  lang,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onExportExpensesCsv,
  onOpenPnl,
}) => {
  const isRtl = lang === 'ar';
  const currency = profile.currency || 'SAR';

  const [period, setPeriod] = useState<DatePeriod>('month');
  const [selectedCategory, setSelectedCategory] = useState<ExpenseCategory | 'ALL'>('ALL');
  const [search, setSearch] = useState('');

  // Modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('RENT');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [dateInput, setDateInput] = useState(() => new Date().toISOString().split('T')[0]);
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const openAddForm = () => {
    setEditingExpense(null);
    setTitle('');
    setAmount('');
    setCategory('SUPPLIES');
    setPaymentMethod('CASH');
    setDateInput(new Date().toISOString().split('T')[0]);
    setVendorName('');
    setNotes('');
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditForm = (exp: Expense) => {
    setEditingExpense(exp);
    setTitle(exp.title);
    setAmount(exp.amount.toString());
    setCategory(exp.category);
    setPaymentMethod(exp.paymentMethod || 'CASH');
    setDateInput(exp.date.split('T')[0]);
    setVendorName(exp.vendorName || '');
    setNotes(exp.notes || '');
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!title.trim()) {
      setFormError(isRtl ? 'يرجى إدخال بيان المصروف' : 'Please enter an expense description');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError(isRtl ? 'يرجى إدخال مبلغ صحيح أكبر من صفر' : 'Please enter a valid amount greater than zero');
      return;
    }

    const isoDate = dateInput
      ? new Date(`${dateInput}T12:00:00`).toISOString()
      : new Date().toISOString();

    if (editingExpense) {
      onUpdateExpense(editingExpense.id, {
        title: title.trim(),
        amount: numericAmount,
        category,
        paymentMethod,
        date: isoDate,
        vendorName: vendorName.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    } else {
      onAddExpense({
        title: title.trim(),
        amount: numericAmount,
        category,
        paymentMethod,
        date: isoDate,
        vendorName: vendorName.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    }

    setIsFormOpen(false);
  };

  const filteredExpenses = useMemo(() => {
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - 6);
    startOfWeek.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    startOfMonth.setHours(0, 0, 0, 0);

    const q = search.trim().toLowerCase();

    return expenses.filter((exp) => {
      if (period === 'today') {
        if (!exp.date.startsWith(todayStr)) return false;
      } else if (period === 'week') {
        if (new Date(exp.date).getTime() < startOfWeek.getTime()) return false;
      } else if (period === 'month') {
        if (new Date(exp.date).getTime() < startOfMonth.getTime()) return false;
      }

      if (selectedCategory !== 'ALL' && exp.category !== selectedCategory) return false;

      if (q) {
        const hay = `${exp.title} ${exp.vendorName || ''} ${exp.notes || ''} ${getExpenseCategoryLabel(exp.category, lang)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [expenses, period, selectedCategory, search, lang]);

  const summary = useMemo(() => {
    let total = 0;
    let cashTotal = 0;
    let bankTotal = 0;
    const byCategory = new Map<ExpenseCategory, number>();

    for (const exp of filteredExpenses) {
      total += exp.amount;
      if (exp.paymentMethod === 'CASH') cashTotal += exp.amount;
      else bankTotal += exp.amount;
      byCategory.set(exp.category, (byCategory.get(exp.category) || 0) + exp.amount);
    }

    let topCategory: ExpenseCategory | null = null;
    let topCategoryAmount = 0;
    for (const [cat, amt] of byCategory.entries()) {
      if (amt > topCategoryAmount) {
        topCategory = cat;
        topCategoryAmount = amt;
      }
    }

    return { total, cashTotal, bankTotal, count: filteredExpenses.length, topCategory, topCategoryAmount };
  }, [filteredExpenses]);

  const getPaymentLabel = (pm: PaymentMethod) => {
    if (pm === 'CASH') return isRtl ? 'نقدي (الصندوق)' : 'Cash (Drawer)';
    if (pm === 'BANK_TRANSFER') return isRtl ? 'تحويل بنكي / مدى' : 'Bank / Card';
    return isRtl ? 'شيك' : 'Cheque';
  };

  return (
    <div
      id="expenses-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5"
    >
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isRtl ? 'المصاريف التشغيلية' : 'Operating Expenses'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isRtl
              ? 'تسجيل الإيجار، الرواتب، الفواتير، والنقل لحساب صافي الربح بدقة'
              : 'Track rent, salaries, utilities, and shop costs for accurate net profit'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExportExpensesCsv}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>{isRtl ? 'تصدير CSV' : 'Export CSV'}</span>
          </button>
          <button
            type="button"
            id="btn-add-expense"
            onClick={openAddForm}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{isRtl ? 'تسجيل مصروف' : 'Add Expense'}</span>
          </button>
        </div>
      </header>

      {/* Summary KPI Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isRtl ? 'إجمالي المصاريف' : 'Total Expenses'}</span>
            <Wallet className="w-4 h-4 text-rose-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-rose-700 font-mono tabular-nums tracking-tight">
            {formatCurrency(summary.total, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
            {summary.count} {isRtl ? 'سند صرف مصروف' : 'recorded entries'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isRtl ? 'مصروفات نقدية (الدرج)' : 'Cash Paid (Drawer)'}</span>
            <Banknote className="w-4 h-4 text-amber-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(summary.cashTotal, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'تُخصم تلقائياً من قفل الصندوق' : 'Auto-deducted in Z-Report'}
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isRtl ? 'تحويل بنكي / مدى' : 'Bank & Card'}</span>
            <CreditCard className="w-4 h-4 text-cyan-600 shrink-0" />
          </div>
          <div className="text-lg sm:text-2xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
            {formatCurrency(summary.bankTotal, currency, lang)}
          </div>
          <div className="text-[11px] text-slate-500">
            {isRtl ? 'خارج الصندوق النقدي' : 'Non-drawer payments'}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPnl}
          className="text-start bg-white hover:border-slate-300 p-4 rounded-2xl border border-slate-200/80 transition-colors space-y-1.5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{isRtl ? 'أعلى بند إنفاق' : 'Top Spend Category'}</span>
            <Receipt className="w-4 h-4 text-indigo-600 shrink-0" />
          </div>
          <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
            {summary.topCategory
              ? getExpenseCategoryLabel(summary.topCategory, lang)
              : isRtl
              ? 'لا يوجد بعد'
              : 'None yet'}
          </div>
          <div className="text-[11px] text-cyan-700 font-semibold font-mono tabular-nums">
            {summary.topCategory
              ? `${formatCurrency(summary.topCategoryAmount, currency, lang)} · ${isRtl ? 'عرض الأرباح ←' : 'View P&L →'}`
              : isRtl
              ? 'عرض قائمة الأرباح والخسائر'
              : 'Open Profit & Loss'}
          </div>
        </button>
      </section>

      {/* Period Filter + Search + Category Selector */}
      <section className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Segmented Period Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            {(
              [
                { id: 'today', ar: 'اليوم', en: 'Today' },
                { id: 'week', ar: 'آخر 7 أيام', en: '7 Days' },
                { id: 'month', ar: 'هذا الشهر', en: 'This Month' },
                { id: 'all', ar: 'الكل', en: 'All' },
              ] as { id: DatePeriod; ar: string; en: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  period === opt.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isRtl ? opt.ar : opt.en}
              </button>
            ))}
          </div>

          {/* Search & Category Select */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 md:max-w-lg">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isRtl ? 'ابحث في المصاريف أو المستفيد...' : 'Search expenses or vendor...'}
                className="w-full min-h-[42px] ps-9 pe-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as ExpenseCategory | 'ALL')}
              aria-label={isRtl ? 'تصفية حسب الفئة' : 'Filter by category'}
              className="min-h-[42px] px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:bg-white focus:outline-none focus:border-cyan-600"
            >
              <option value="ALL">{isRtl ? 'جميع الفئات' : 'All Categories'}</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {isRtl ? c.labelAr : c.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Expenses List */}
      <section className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        {filteredExpenses.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Wallet className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                {isRtl ? 'لا توجد مصاريف مسجلة في هذه الفترة' : 'No operating expenses in this period'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isRtl
                  ? 'سجّل مصاريف الإيجار، الكهرباء، الرواتب، أو التوصيل ليعرض لك النظام صافي الربح الحقيقي للمتجر.'
                  : 'Log rent, salaries, electricity, or delivery fees so Daftar Smart computes your true net profit.'}
              </p>
            </div>
            <button
              type="button"
              onClick={openAddForm}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{isRtl ? 'تسجيل أول مصروف' : 'Log First Expense'}</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredExpenses.map((exp) => (
              <div
                key={exp.id}
                className="px-4 py-3.5 hover:bg-slate-50/70 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-bold text-slate-900 truncate">{exp.title}</span>
                  </div>
                  <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {getExpenseCategoryLabel(exp.category, lang)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{getPaymentLabel(exp.paymentMethod)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatShortDate(exp.date, lang)}</span>
                    {exp.vendorName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 truncate">
                          <Building2 className="w-3 h-3 text-slate-400" />
                          {exp.vendorName}
                        </span>
                      </>
                    )}
                  </div>
                  {exp.notes && (
                    <p className="text-[11px] text-slate-400 truncate">{exp.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm sm:text-base font-bold text-rose-700 font-mono tabular-nums whitespace-nowrap">
                    -{formatCurrency(exp.amount, currency, lang)}
                  </span>

                  <button
                    type="button"
                    onClick={() => openEditForm(exp)}
                    aria-label={isRtl ? 'تعديل' : 'Edit'}
                    className="min-w-[40px] min-h-[40px] rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  {confirmDeleteId === exp.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteExpense(exp.id);
                        setConfirmDeleteId(null);
                      }}
                      className="min-h-[40px] px-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                    >
                      {isRtl ? 'تأكيد الحذف' : 'Confirm'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(exp.id)}
                      aria-label={isRtl ? 'حذف' : 'Delete'}
                      className="min-w-[40px] min-h-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add / Edit Expense Bottom Sheet Modal */}
      <AnimatePresence>
        {isFormOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsFormOpen(false);
            }}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 40 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 30 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden"
            >
              {/* Drag handle for mobile */}
              <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
                <h2 className="text-base font-bold text-slate-900">
                  {editingExpense
                    ? isRtl
                      ? 'تعديل مصروف'
                      : 'Edit Expense'
                    : isRtl
                    ? 'تسجيل مصروف تشغيلي جديد'
                    : 'Record Operating Expense'}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  aria-label={isRtl ? 'إغلاق' : 'Close'}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                {formError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                    {formError}
                  </div>
                )}

                {/* Amount + Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      {isRtl ? `المبلغ (${currency}) *` : `Amount (${currency}) *`}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-h-[46px] px-3.5 py-2.5 text-base font-mono tabular-nums font-bold bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      {isRtl ? 'التاريخ' : 'Date'}
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        type="date"
                        value={dateInput}
                        onChange={(e) => setDateInput(e.target.value)}
                        className="w-full min-h-[46px] ps-9 pe-3 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
                      />
                    </div>
                  </div>
                </div>

                {/* Title */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isRtl ? 'بيان المصروف *' : 'Expense Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'مثال: فاتورة كهرباء المحل، إيجار شهر يناير، أكياس تغليف...'
                        : 'e.g., Shop electricity bill, January rent, packaging bags...'
                    }
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
                  />
                </div>

                {/* Category Picker */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isRtl ? 'تصنيف المصروف' : 'Category'}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {EXPENSE_CATEGORIES.map((c) => {
                      const active = category === c.key;
                      return (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setCategory(c.key)}
                          className={`min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors text-start truncate cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {isRtl ? c.labelAr : c.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Payment Method */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isRtl ? 'طريقة الدفع' : 'Payment Method'}
                  </label>
                  <div className="grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl">
                    {(
                      [
                        { id: 'CASH', ar: 'نقدي (الدرج)', en: 'Cash' },
                        { id: 'BANK_TRANSFER', ar: 'تحويل / مدى', en: 'Bank / Card' },
                        { id: 'CHEQUE', ar: 'شيك', en: 'Cheque' },
                      ] as { id: PaymentMethod; ar: string; en: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`min-h-[40px] px-2 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          paymentMethod === m.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {isRtl ? m.ar : m.en}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Optional Vendor & Notes */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'الجهة / المستفيد (اختياري)' : 'Vendor / Payee (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                      placeholder={isRtl ? 'مثال: شركة الكهرباء' : 'e.g., Utility Company'}
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'ملاحظات (اختياري)' : 'Notes (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={isRtl ? 'رقم الإيصال أو تفاصيل إضافية' : 'Receipt ref or note'}
                      className="w-full min-h-[42px] px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    {isRtl ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold transition-colors cursor-pointer"
                  >
                    {editingExpense
                      ? isRtl
                        ? 'حفظ التعديلات'
                        : 'Save Changes'
                      : isRtl
                      ? 'اعتماد وحفظ المصروف'
                      : 'Save Expense'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
