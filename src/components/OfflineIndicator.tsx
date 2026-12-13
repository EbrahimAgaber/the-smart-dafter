import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';
import { Language } from '../types';

interface OfflineIndicatorProps {
  lang: Language;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ lang }) => {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setJustReconnected(false), 3000);
    };

    const handleOffline = () => {
      if (timer) clearTimeout(timer);
      setJustReconnected(false);
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (isOnline && !justReconnected) return null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-2">
      <div
        role="status"
        aria-live="polite"
        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-colors ${
          !isOnline
            ? 'bg-amber-50 border-amber-200 text-amber-900'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}
      >
        {!isOnline ? (
          <>
            <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600" />
            <span>
              {lang === 'ar'
                ? 'وضع العمل بدون إنترنت — يتم حفظ جميع المعاملات محلياً على جهازك'
                : 'Offline Mode — All transactions are safely saved locally on this device'}
            </span>
          </>
        ) : (
          <>
            <Wifi className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
            <span>
              {lang === 'ar' ? 'تمت استعادة الاتصال بالإنترنت' : 'Back online'}
            </span>
          </>
        )}
      </div>
    </div>
  );
};
