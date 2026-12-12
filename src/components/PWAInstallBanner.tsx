import React, { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone, X, Check } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../types';

interface PWAInstallBannerProps {
  lang: Language;
  onOpenPhonePairing: () => void;
}

export const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  lang,
}) => {
  const isRtl = lang === 'ar';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('daftar_pwa_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });

  // Only show banner when the device actually supports native PWA install (Android/Chromium or iOS Safari),
  // avoiding unnecessary top-of-screen clutter on standard desktop browsers.
  if (isInstalled || dismissed || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('daftar_pwa_banner_dismissed', '1');
    } catch {}
  };

  return (
    <>
      <div className="no-print w-full bg-slate-900 text-white px-4 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Smartphone className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="truncate font-medium">
            {isRtl
              ? 'ثبّت الدفتر الذكي على جهازك للعمل السريع'
              : 'Install Daftar Smart for quick offline access'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isInstallable && (
            <button
              type="button"
              onClick={install}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تثبيت' : 'Install'}</span>
            </button>
          )}

          {isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تثبيت' : 'Install'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss banner'}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-white transition-colors rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* iOS Installation Instructions Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-cyan-700" />
                <span>{isRtl ? 'تثبيت التطبيق على iPhone / iPad' : 'Install on iPhone / iPad'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={isRtl ? 'إغلاق' : 'Close'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-900 rounded-xl transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="flex items-start gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <Share className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    {isRtl ? '1. اضغط على زر المشاركة (Share)' : '1. Tap the Share button'}
                  </span>
                  <span className="text-slate-500">
                    {isRtl
                      ? 'في الشريط السفلي لمتصفح Safari'
                      : 'Located at the bottom toolbar of Safari'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <PlusSquare className="w-4 h-4 text-cyan-700 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    {isRtl ? '2. اختر "إضافة إلى الشاشة الرئيسية"' : '2. Select "Add to Home Screen"'}
                  </span>
                  <span className="text-slate-500">
                    {isRtl
                      ? 'مرر للأسفل في قائمة المشاركة واضغط إضافة'
                      : 'Scroll down in the share sheet and tap Add'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-slate-900 block">
                    {isRtl ? '3. اضغط "إضافة" (Add)' : '3. Tap "Add"'}
                  </span>
                  <span className="text-slate-500">
                    {isRtl
                      ? 'سيعمل التطبيق مباشرة من شاشتك الرئيسية بدون إنترنت'
                      : 'The app will launch directly from your home screen offline'}
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors"
            >
              {isRtl ? 'حسناً، فهمت' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
