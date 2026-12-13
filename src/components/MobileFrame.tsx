import React, { useState } from 'react';
import {
  Globe,
  QrCode,
  LayoutDashboard,
  ShoppingCart,
  Users,
  Package,
  Settings,
  Plus,
  ArrowRight,
  ArrowLeft,
  Wallet,
  TrendingUp,
  LayoutGrid,
} from 'lucide-react';
import { ActiveTab, Language } from '../types';
import { getTranslation } from '../i18n/translations';

interface MobileFrameProps {
  children: React.ReactNode;
  bottomBar?: React.ReactNode;
  lang: Language;
  onToggleLang: () => void;
  onOpenPhonePairing?: () => void;
  activeTab?: ActiveTab;
  onSelectTab?: (tab: ActiveTab) => void;
  receivablesCount?: number;
  lowStockCount?: number;
  businessName?: string;
  businessLogo?: string;
  onQuickNewSale?: () => void;
  showNavigation?: boolean;
  backLabel?: string;
  onBack?: () => void;
}

export const MobileFrame: React.FC<MobileFrameProps> = ({
  children,
  bottomBar,
  lang,
  onToggleLang,
  onOpenPhonePairing,
  activeTab = 'dashboard',
  onSelectTab,
  receivablesCount = 0,
  lowStockCount = 0,
  businessName,
  businessLogo,
  onQuickNewSale,
  showNavigation = true,
  backLabel,
  onBack,
}) => {
  // Default responsive full-viewport layout across desktop, tablet, and mobile
  const [isMobileChassis] = useState(false);
  const t = getTranslation(lang);
  const isRtl = lang === 'ar';

  const navItems: {
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
    countColor?: string;
    group: 'ops' | 'finance' | 'system';
  }[] = [
    {
      id: 'dashboard',
      label: t.navDashboard,
      icon: <LayoutDashboard className="w-[18px] h-[18px]" />,
      group: 'ops',
    },
    {
      id: 'pos',
      label: t.navPos,
      icon: <ShoppingCart className="w-[18px] h-[18px]" />,
      group: 'ops',
    },
    {
      id: 'products',
      label: isRtl ? 'المخزون والأصناف' : 'Inventory',
      icon: <Package className="w-[18px] h-[18px]" />,
      count: lowStockCount > 0 ? lowStockCount : undefined,
      countColor: 'text-amber-700',
      group: 'ops',
    },
    {
      id: 'parties',
      label: t.navParties,
      icon: <Users className="w-[18px] h-[18px]" />,
      count: receivablesCount > 0 ? receivablesCount : undefined,
      countColor: 'text-rose-600',
      group: 'ops',
    },
    {
      id: 'expenses',
      label: isRtl ? 'المصاريف التشغيلية' : 'Expenses',
      icon: <Wallet className="w-[18px] h-[18px]" />,
      group: 'finance',
    },
    {
      id: 'pnl',
      label: isRtl ? 'الأرباح والخسائر' : 'Profit & Loss',
      icon: <TrendingUp className="w-[18px] h-[18px]" />,
      group: 'finance',
    },
    {
      id: 'erp',
      label: isRtl ? 'مركز الإدارة (ERP)' : 'ERP Hub',
      icon: <LayoutGrid className="w-[18px] h-[18px]" />,
      group: 'system',
    },
    {
      id: 'settings',
      label: t.navSettings,
      icon: <Settings className="w-[18px] h-[18px]" />,
      group: 'system',
    },
  ];

  return (
    <div
      id="app-mobile-root"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-screen min-h-[100dvh] w-full bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row overflow-x-clip"
      style={{
        fontFamily: isRtl
          ? 'var(--font-cairo), system-ui, sans-serif'
          : 'var(--font-jakarta), system-ui, sans-serif',
      }}
    >
      {/* Desktop Permanent Sidebar Navigation (lg: 1024px+) */}
      {showNavigation && onSelectTab && !isMobileChassis && (
        <aside
          id="desktop-sidebar"
          className="no-print hidden lg:flex lg:flex-col lg:w-64 xl:w-68 shrink-0 bg-white border-e border-slate-200/80 h-screen sticky top-0 z-30"
        >
          {/* Brand Header */}
          <div className="px-5 h-16 flex items-center gap-3 border-b border-slate-100 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-700 text-white flex items-center justify-center font-bold text-base overflow-hidden shrink-0">
              {businessLogo ? (
                <img
                  src={businessLogo}
                  alt={businessName || t.appName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{(businessName || t.appName).charAt(0)}</span>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                {businessName || t.appName}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {t.appName}
              </div>
            </div>
          </div>

          {/* Primary Action CTA */}
          {onQuickNewSale && (
            <div className="px-4 pt-5 pb-2">
              <button
                type="button"
                onClick={onQuickNewSale}
                className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>{t.newSale}</span>
              </button>
            </div>
          )}

          {/* Navigation Links */}
          <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto" aria-label="Main Navigation">
            {(
              [
                { key: 'ops', titleAr: 'العمليات اليومية', titleEn: 'Operations' },
                { key: 'finance', titleAr: 'المالية والأرباح', titleEn: 'Finance' },
                { key: 'system', titleAr: 'النظام والإدارة', titleEn: 'System' },
              ] as const
            ).map((section) => (
              <div key={section.key} className="space-y-1">
                <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400">
                  {isRtl ? section.titleAr : section.titleEn}
                </div>
                {navItems
                  .filter((item) => item.group === section.key)
                  .map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        id={`sidebar-tab-${item.id}`}
                        onClick={() => onSelectTab(item.id)}
                        className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                          isActive
                            ? 'bg-cyan-50/90 text-cyan-800'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <span className={isActive ? 'text-cyan-700' : 'text-slate-400'}>
                            {item.icon}
                          </span>
                          <span className="truncate whitespace-nowrap">{item.label}</span>
                        </span>
                        {item.count !== undefined && (
                          <span
                            className={`text-xs font-mono tabular-nums font-bold ${item.countColor || 'text-rose-600'}`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))}
          </nav>

          {/* Bottom Utility Controls */}
          <div className="p-3 border-t border-slate-100 space-y-1 shrink-0">
            {onOpenPhonePairing && (
              <button
                type="button"
                id="btn-open-phone-pairing"
                onClick={onOpenPhonePairing}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors flex items-center gap-2.5 cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{isRtl ? 'ربط الجوال (QR)' : 'Pair Mobile (QR)'}</span>
              </button>
            )}
            <button
              type="button"
              id="btn-toggle-lang"
              onClick={onToggleLang}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors flex items-center gap-2.5 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-cyan-600 shrink-0" />
              <span>{isRtl ? 'English' : 'العربية'}</span>
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Shell */}
      <main
        id="phone-wrapper"
        className="flex-1 min-w-0 flex flex-col min-h-screen min-h-[100dvh] bg-[#F8FAFC] print:bg-white print:min-h-0"
      >
        {/* Compact Mobile & Tablet Top App Bar (< lg only) — Fixed & Safe-Area Aware */}
        {showNavigation && (
          <header
            id="top-control-bar"
            className="no-print lg:hidden fixed top-0 inset-x-0 z-30 safe-top-header bg-white/95 backdrop-blur-md border-b border-slate-200/80 shrink-0"
          >
            <div className="h-14 px-3.5 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                {onBack ? (
                  <button
                    type="button"
                    id="btn-header-mobile-back"
                    onClick={onBack}
                    aria-label={backLabel || (isRtl ? 'رجوع' : 'Back')}
                    className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isRtl ? <ArrowRight className="w-4 h-4 shrink-0" /> : <ArrowLeft className="w-4 h-4 shrink-0" />}
                    <span className="truncate max-w-[140px]">{backLabel || (isRtl ? 'رجوع' : 'Back')}</span>
                  </button>
                ) : (
                  <>
                    <div className="w-8 h-8 rounded-lg bg-cyan-700 text-white flex items-center justify-center font-bold text-sm overflow-hidden shrink-0">
                      {businessLogo ? (
                        <img
                          src={businessLogo}
                          alt={businessName || t.appName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{(businessName || t.appName).charAt(0)}</span>
                      )}
                    </div>
                    <span className="text-sm font-bold text-slate-900 truncate whitespace-nowrap">
                      {businessName || t.appName}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onToggleLang}
                  aria-label={isRtl ? 'Switch to English' : 'التبديل إلى العربية'}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5 text-cyan-700" />
                  <span>{isRtl ? 'EN' : 'عربي'}</span>
                </button>

                {onQuickNewSale && (
                  <button
                    type="button"
                    onClick={onQuickNewSale}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-95 text-white text-xs font-bold transition-all flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'فاتورة' : 'Sale'}</span>
                  </button>
                )}
              </div>
            </div>
          </header>
        )}

        {/* Scrollable Primary Viewport */}
        <div
          id="mobile-content-area"
          className={`flex-1 w-full max-w-5xl lg:max-w-6xl mx-auto pb-24 lg:pb-10 print:max-w-none print:pb-0 print:pt-0 ${
            showNavigation ? 'safe-main-offset' : 'safe-top-header'
          }`}
        >
          {children}
        </div>

        {/* Mobile & Tablet Fixed Bottom Navigation (< lg only) */}
        {bottomBar && (
          <div
            id="mobile-bottom-bar-wrapper"
            className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30"
          >
            {bottomBar}
          </div>
        )}
      </main>
    </div>
  );
};
