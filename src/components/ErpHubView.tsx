import React from 'react';
import {
  TrendingUp,
  Wallet,
  Receipt,
  AlertTriangle,
  History,
  Truck,
  Download,
  FileSpreadsheet,
  Settings,
  ChevronLeft,
  ChevronRight,
  HardDrive,
} from 'lucide-react';
import { BusinessProfile, Language } from '../types';
import { formatCurrency } from '../utils/formatters';

interface ErpHubViewProps {
  profile: BusinessProfile;
  lang: Language;
  metrics: {
    expensesThisMonth?: number;
    netProfitThisMonth?: number;
    lowStockCount?: number;
    outOfStockCount?: number;
  };
  stockMovementsCount: number;
  onOpenExpenses: () => void;
  onOpenPnl: () => void;
  onOpenDailyClosing: () => void;
  onOpenLowStockAlerts: () => void;
  onOpenStockMovements: () => void;
  onOpenNewSupply: () => void;
  onOpenCsvModal: () => void;
  onExportBackup: () => void;
  onOpenSettings: () => void;
}

interface ModuleTile {
  id: string;
  title: string;
  subtitle: string;
  metric?: string;
  metricTone?: 'positive' | 'negative' | 'warning' | 'neutral';
  icon: React.ReactNode;
  iconBg: string;
  onClick: () => void;
}

export const ErpHubView: React.FC<ErpHubViewProps> = ({
  profile,
  lang,
  metrics,
  stockMovementsCount,
  onOpenExpenses,
  onOpenPnl,
  onOpenDailyClosing,
  onOpenLowStockAlerts,
  onOpenStockMovements,
  onOpenNewSupply,
  onOpenCsvModal,
  onExportBackup,
  onOpenSettings,
}) => {
  const isRtl = lang === 'ar';
  const currency = profile.currency || 'SAR';
  const Chevron = isRtl ? ChevronLeft : ChevronRight;

  const netProfitMonth = metrics.netProfitThisMonth ?? 0;
  const expensesMonth = metrics.expensesThisMonth ?? 0;
  const lowStockCount = metrics.lowStockCount ?? 0;

  const financeTiles: ModuleTile[] = [
    {
      id: 'erp-tile-pnl',
      title: isRtl ? 'الأرباح والخسائر' : 'Profit & Loss',
      subtitle: isRtl ? 'قائمة الدخل، التكلفة، والهامش' : 'Income statement, COGS & margins',
      metric: `${isRtl ? 'صافي الشهر' : 'Month Net'}: ${formatCurrency(netProfitMonth, currency, lang)}`,
      metricTone: netProfitMonth >= 0 ? 'positive' : 'negative',
      icon: <TrendingUp className="w-5 h-5 text-emerald-700" />,
      iconBg: 'bg-emerald-50',
      onClick: onOpenPnl,
    },
    {
      id: 'erp-tile-expenses',
      title: isRtl ? 'المصاريف التشغيلية' : 'Operating Expenses',
      subtitle: isRtl ? 'الإيجار، الرواتب، الفواتير، والنقل' : 'Rent, salaries, utilities & costs',
      metric: `${isRtl ? 'هذا الشهر' : 'This month'}: ${formatCurrency(expensesMonth, currency, lang)}`,
      metricTone: expensesMonth > 0 ? 'negative' : 'neutral',
      icon: <Wallet className="w-5 h-5 text-rose-700" />,
      iconBg: 'bg-rose-50',
      onClick: onOpenExpenses,
    },
    {
      id: 'erp-tile-closing',
      title: isRtl ? 'قفل الصندوق اليومي' : 'Daily Cash Closing',
      subtitle: isRtl ? 'جرد الدرج ومطابقة النقد (Z-Report)' : 'Drawer count & Z-Report reconciliation',
      icon: <Receipt className="w-5 h-5 text-cyan-700" />,
      iconBg: 'bg-cyan-50',
      onClick: onOpenDailyClosing,
    },
  ];

  const inventoryTiles: ModuleTile[] = [
    {
      id: 'erp-tile-low-stock',
      title: isRtl ? 'تنبيهات نواقص المخزون' : 'Low-Stock Alerts',
      subtitle: isRtl ? 'الأصناف التي وصلت للحد الأدنى' : 'Items at or below reorder threshold',
      metric:
        lowStockCount > 0
          ? isRtl
            ? `${lowStockCount} صنف يحتاج توريد`
            : `${lowStockCount} item(s) need restock`
          : isRtl
          ? 'المخزون مكتمل'
          : 'All items stocked',
      metricTone: lowStockCount > 0 ? 'warning' : 'positive',
      icon: <AlertTriangle className="w-5 h-5 text-amber-700" />,
      iconBg: 'bg-amber-50',
      onClick: onOpenLowStockAlerts,
    },
    {
      id: 'erp-tile-stock-log',
      title: isRtl ? 'سجل حركات المخزون' : 'Stock Movement Log',
      subtitle: isRtl ? 'تتبع المبيعات، التوريد، والجرد' : 'Audit trail of sales, restocks & counts',
      metric: `${stockMovementsCount} ${isRtl ? 'حركة مسجلة' : 'logged movements'}`,
      metricTone: 'neutral',
      icon: <History className="w-5 h-5 text-indigo-700" />,
      iconBg: 'bg-indigo-50',
      onClick: onOpenStockMovements,
    },
    {
      id: 'erp-tile-supply',
      title: isRtl ? 'توريد بضاعة (مشتريات)' : 'Supplier Purchase',
      subtitle: isRtl ? 'فاتورة شراء نقدي أو آجل تزيد المخزون' : 'Cash or credit restock bill',
      icon: <Truck className="w-5 h-5 text-slate-700" />,
      iconBg: 'bg-slate-100',
      onClick: onOpenNewSupply,
    },
  ];

  const systemTiles: ModuleTile[] = [
    {
      id: 'erp-tile-backup',
      title: isRtl ? 'نسخة احتياطية فورية' : 'Quick Backup (JSON)',
      subtitle: isRtl ? 'حفظ كامل بيانات المتجر على الهاتف' : 'Save complete offline ERP snapshot',
      icon: <Download className="w-5 h-5 text-emerald-700" />,
      iconBg: 'bg-emerald-50',
      onClick: onExportBackup,
    },
    {
      id: 'erp-tile-csv',
      title: isRtl ? 'تصدير واستيراد Excel' : 'CSV / Excel Import & Export',
      subtitle: isRtl ? 'العملاء، الأصناف، والمصاريف' : 'Parties, products & expenses CSV',
      icon: <FileSpreadsheet className="w-5 h-5 text-cyan-700" />,
      iconBg: 'bg-cyan-50',
      onClick: onOpenCsvModal,
    },
    {
      id: 'erp-tile-settings',
      title: isRtl ? 'إعدادات المتجر والنظام' : 'Store & System Settings',
      subtitle: isRtl ? 'بيانات المنشأة، الضريبة، واستعادة النسخ' : 'Profile, VAT, restore backup & license',
      icon: <Settings className="w-5 h-5 text-slate-700" />,
      iconBg: 'bg-slate-100',
      onClick: onOpenSettings,
    },
  ];

  const renderTileGrid = (tiles: ModuleTile[]) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {tiles.map((tile) => (
        <button
          key={tile.id}
          type="button"
          id={tile.id}
          onClick={tile.onClick}
          className="text-start bg-white hover:border-slate-300 active:scale-[0.99] p-4 rounded-2xl border border-slate-200/80 transition-all flex items-start gap-3.5 min-h-[84px] cursor-pointer"
        >
          <div
            className={`w-11 h-11 rounded-xl ${tile.iconBg} flex items-center justify-center shrink-0`}
          >
            {tile.icon}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 truncate">{tile.title}</h3>
              <Chevron className="w-4 h-4 text-slate-400 shrink-0" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">{tile.subtitle}</p>
            {tile.metric && (
              <div
                className={`text-xs font-mono tabular-nums font-bold pt-0.5 ${
                  tile.metricTone === 'positive'
                    ? 'text-emerald-700'
                    : tile.metricTone === 'negative'
                    ? 'text-rose-700'
                    : tile.metricTone === 'warning'
                    ? 'text-amber-700'
                    : 'text-slate-600'
                }`}
              >
                {tile.metric}
              </div>
            )}
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div
      id="erp-hub-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6"
    >
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {isRtl ? 'مركز إدارة الأعمال (ERP)' : 'Business ERP Hub'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isRtl
              ? 'الأرباح والخسائر، المصاريف التشغيلية، تتبع المخزون، والنسخ الاحتياطي المحلي'
              : 'Profit & Loss, operating expenses, inventory controls, and offline phone backups'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
          <HardDrive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{isRtl ? 'تخزين محلي آمن بدون إنترنت' : 'Offline-first local storage'}</span>
        </div>
      </header>

      {/* Finance & Profitability */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold text-slate-500">
          {isRtl ? 'المالية والأرباح' : 'Finance & Profitability'}
        </h2>
        {renderTileGrid(financeTiles)}
      </section>

      {/* Inventory & Procurement */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold text-slate-500">
          {isRtl ? 'المخزون والمشتريات' : 'Inventory & Procurement'}
        </h2>
        {renderTileGrid(inventoryTiles)}
      </section>

      {/* Data, Backup & Settings */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold text-slate-500">
          {isRtl ? 'النسخ الاحتياطي والإعدادات' : 'Backup, Data & Settings'}
        </h2>
        {renderTileGrid(systemTiles)}
      </section>
    </div>
  );
};
