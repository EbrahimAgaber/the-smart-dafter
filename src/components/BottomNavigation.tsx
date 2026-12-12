import React from 'react';
import { LayoutDashboard, ShoppingCart, Users, Package, Settings } from 'lucide-react';
import { ActiveTab, Language } from '../types';
import { getTranslation } from '../i18n/translations';

interface BottomNavigationProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  lang: Language;
  receivablesCount?: number;
}

export const BottomNavigation: React.FC<BottomNavigationProps> = ({
  activeTab,
  onSelectTab,
  lang,
  receivablesCount = 0,
}) => {
  const t = getTranslation(lang);

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    {
      id: 'dashboard',
      label: t.navDashboard,
      icon: <LayoutDashboard className="w-5 h-5" />,
    },
    {
      id: 'pos',
      label: t.navPos,
      icon: <ShoppingCart className="w-5 h-5" />,
    },
    {
      id: 'parties',
      label: t.navParties,
      icon: <Users className="w-5 h-5" />,
      badge: receivablesCount > 0 ? receivablesCount : undefined,
    },
    {
      id: 'products',
      label: t.navProducts,
      icon: <Package className="w-5 h-5" />,
    },
    {
      id: 'settings',
      label: t.navSettings,
      icon: <Settings className="w-5 h-5" />,
    },
  ];

  return (
    <nav
      id="bottom-tab-bar"
      aria-label="Mobile Navigation"
      className="no-print w-full bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] grid grid-cols-5 items-center select-none"
    >
      {navItems.map((item) => {
        const isActive = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            id={`nav-tab-${item.id}`}
            onClick={() => onSelectTab(item.id)}
            className={`relative flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-colors min-h-[48px] active:scale-95 ${
              isActive
                ? 'text-cyan-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <div className="relative flex items-center justify-center w-7 h-7">
              {item.icon}
              {item.badge !== undefined && (
                <span
                  id={`nav-badge-${item.id}`}
                  className="absolute -top-1 -end-2 bg-rose-600 text-white text-[10px] font-mono tabular-nums font-bold px-1.5 min-w-[16px] h-4 leading-4 rounded-full text-center"
                >
                  {item.badge}
                </span>
              )}
            </div>
            <span
              className={`text-[11px] mt-0.5 truncate max-w-full whitespace-nowrap ${
                isActive ? 'font-bold text-cyan-800' : 'font-medium text-slate-500'
              }`}
            >
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
