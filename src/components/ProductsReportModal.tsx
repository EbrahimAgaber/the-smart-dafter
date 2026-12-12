import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  Download,
  Share2,
  Check,
  ArrowUpDown,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
} from 'lucide-react';
import { BusinessProfile, Language, Product } from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency, formatDate } from '../utils/formatters';
import { generateProductsReportPdf } from '../utils/pdfGenerator';

interface ProductsReportModalProps {
  allProducts: Product[];
  filteredProducts: Product[];
  activeSearchQuery?: string;
  profile: BusinessProfile;
  lang: Language;
  onClose: () => void;
}

type ReportSort = 'name' | 'price-desc' | 'price-asc';

export const ProductsReportModal: React.FC<ProductsReportModalProps> = ({
  allProducts,
  filteredProducts,
  activeSearchQuery = '',
  profile,
  lang,
  onClose,
}) => {
  const t = getTranslation(lang);
  const isRtl = lang === 'ar';
  const currency = profile.currency || 'SAR';

  const hasSearchFilter =
    activeSearchQuery.trim().length > 0 && filteredProducts.length !== allProducts.length;
  const [scope, setScope] = useState<'all' | 'filtered'>(hasSearchFilter ? 'filtered' : 'all');
  const [includeCostAndMargin, setIncludeCostAndMargin] = useState<boolean>(true);
  const [sortBy, setSortBy] = useState<ReportSort>('name');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPreparingBlob, setIsPreparingBlob] = useState(true);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closedByPopstateRef = useRef(false);

  // Bind A4 print class, Escape key, and browser/mobile Back gesture support
  useEffect(() => {
    document.body.classList.add('printing-a4-report');

    // Lock body scroll while report overlay is open
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Push a lightweight history entry so iOS swipe-back / Android back button returns cleanly to Products
    let pushedHistory = false;
    try {
      window.history.pushState({ daftarOverlay: 'products-report' }, '');
      pushedHistory = true;
    } catch {
      // Ignore in restricted sandbox contexts
    }

    const handlePopState = () => {
      closedByPopstateRef.current = true;
      onCloseRef.current();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.classList.remove('printing-a4-report');
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);

      if (pushedHistory && !closedByPopstateRef.current) {
        try {
          if (window.history.state?.daftarOverlay === 'products-report') {
            window.history.replaceState({}, '');
          }
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  const reportProducts = useMemo(() => {
    const base = scope === 'filtered' && hasSearchFilter ? filteredProducts : allProducts;
    return [...base].sort((a, b) => {
      if (sortBy === 'price-desc') return (b.defaultSalePrice || 0) - (a.defaultSalePrice || 0);
      if (sortBy === 'price-asc') return (a.defaultSalePrice || 0) - (b.defaultSalePrice || 0);
      return a.name.localeCompare(b.name, isRtl ? 'ar' : 'en');
    });
  }, [allProducts, filteredProducts, scope, hasSearchFilter, sortBy, isRtl]);

  const stats = useMemo(() => {
    const total = reportProducts.length;
    const avgSale =
      total > 0
        ? reportProducts.reduce((s, p) => s + (Number(p.defaultSalePrice) || 0), 0) / total
        : 0;
    const withCost = reportProducts.filter(
      (p) => Number(p.defaultCostPrice) > 0 && Number(p.defaultSalePrice) > 0
    );
    const avgMargin =
      withCost.length > 0
        ? withCost.reduce(
            (s, p) => s + ((p.defaultSalePrice - p.defaultCostPrice) / p.defaultSalePrice) * 100,
            0
          ) / withCost.length
        : null;
    return { total, avgSale, avgMargin };
  }, [reportProducts]);

  const fileName = `${(profile.name || 'Daftar_Smart').replace(/\s+/g, '_')}_Products_A4_${
    new Date().toISOString().split('T')[0]
  }.pdf`;

  // Pre-generate the A4 PDF Blob in the background so iOS/Android native Web Share runs synchronously inside user tap
  useEffect(() => {
    let mounted = true;
    let createdUrl: string | null = null;
    setIsPreparingBlob(true);

    const timer = setTimeout(async () => {
      try {
        const doc = await generateProductsReportPdf({
          profile,
          products: reportProducts,
          lang,
          includeCostAndMargin,
          filterNote: scope === 'filtered' && hasSearchFilter ? activeSearchQuery : undefined,
        });
        if (!mounted) return;
        const blob = doc.output('blob');
        createdUrl = URL.createObjectURL(blob);
        setPdfBlob(blob);
        setPdfUrl(createdUrl);
      } catch (err) {
        console.warn('Precomputing products A4 PDF failed:', err);
        if (mounted) {
          setPdfBlob(null);
          setPdfUrl(null);
        }
      } finally {
        if (mounted) setIsPreparingBlob(false);
      }
    }, 140);

    return () => {
      mounted = false;
      clearTimeout(timer);
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [profile, reportProducts, lang, includeCostAndMargin, scope, hasSearchFilter, activeSearchQuery]);

  const showTempNotice = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const triggerBlobDownload = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const getOrBuildPdfBlob = async (): Promise<Blob> => {
    if (pdfBlob) return pdfBlob;
    const doc = await generateProductsReportPdf({
      profile,
      products: reportProducts,
      lang,
      includeCostAndMargin,
      filterNote: scope === 'filtered' && hasSearchFilter ? activeSearchQuery : undefined,
    });
    const blob = doc.output('blob');
    setPdfBlob(blob);
    return blob;
  };

  const handlePrintA4 = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    setStatusMessage(null);
    try {
      const blob = await getOrBuildPdfBlob();
      triggerBlobDownload(blob);
      showTempNotice(
        isRtl ? 'تم حفظ تقرير الأصناف بصيغة PDF (A4)' : 'Saved A4 Products Report PDF'
      );
    } catch (err) {
      console.error('Products A4 PDF generation error:', err);
      showTempNotice(
        isRtl ? 'تعذر إنشاء ملف PDF، يرجى المحاولة مجدداً' : 'Could not generate PDF'
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleSharePdf = async () => {
    setStatusMessage(null);

    // Fast path: if pre-generated Blob is ready, call navigator.share SYNCHRONOUSLY inside user gesture (critical for iOS Safari / PWA)
    if (pdfBlob) {
      const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });
      const shareTitle = `${profile.name || t.appName} - ${
        includeCostAndMargin
          ? t.productsReportTitle
          : isRtl
          ? 'قائمة الأسعار الرسمية'
          : 'Official Price List'
      }`;
      const shareText = isRtl
        ? `${shareTitle} (${reportProducts.length} ${t.items})`
        : `${shareTitle} (${reportProducts.length} ${t.items})`;

      try {
        const canShareFile =
          typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [pdfFile] }));

        if (canShareFile) {
          await navigator.share({
            title: shareTitle,
            text: shareText,
            files: [pdfFile],
          });
          showTempNotice(
            isRtl ? 'تمت مشاركة ملف التقرير PDF (A4) بنجاح' : 'A4 PDF report shared successfully'
          );
          return;
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          return;
        }
        console.warn('Direct navigator.share failed, falling back to download:', err);
      }

      // Desktop / unsupported browser fallback: download file immediately and notify user
      triggerBlobDownload(pdfBlob);
      showTempNotice(
        isRtl
          ? 'تم تنزيل ملف PDF (A4) على جهازك — يمكنك الآن إرفاقه ومشاركته في واتساب أو أي تطبيق.'
          : 'A4 PDF downloaded — attach and share it via WhatsApp or any app.'
      );
      return;
    }

    // Fallback path if user tapped Share before background pre-generation completed
    setIsGeneratingPdf(true);
    try {
      const blob = await getOrBuildPdfBlob();
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const canShareFile =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [pdfFile] }));

      if (canShareFile) {
        try {
          await navigator.share({
            title: t.productsReportTitle,
            files: [pdfFile],
          });
          showTempNotice(
            isRtl ? 'تمت مشاركة ملف التقرير PDF (A4) بنجاح' : 'A4 PDF report shared successfully'
          );
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      triggerBlobDownload(blob);
      showTempNotice(
        isRtl
          ? 'تم تنزيل ملف PDF (A4) — اضغط مشاركة مرة أخرى للمشاركة المباشرة.'
          : 'A4 PDF downloaded — tap Share again for native sharing.'
      );
    } catch (err) {
      console.error('Products A4 PDF share error:', err);
      showTempNotice(
        isRtl ? 'تعذر مشاركة ملف PDF، يرجى المحاولة مجدداً' : 'Could not share PDF report'
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const modalNode = (
    <div
      id="modal-products-report-backdrop"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="a4-print-portal fixed inset-0 z-50 h-[100dvh] w-full bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4 lg:p-6 overflow-hidden"
      style={{
        fontFamily: isRtl
          ? 'var(--font-cairo), system-ui, sans-serif'
          : 'var(--font-jakarta), system-ui, sans-serif',
      }}
    >
      <div className="a4-print-portal-card w-full max-w-5xl h-full sm:h-[94dvh] bg-slate-100 sm:rounded-2xl border-0 sm:border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Safe-Area-Aware Sticky Top Navigation Bar (Always Visible Below iOS Status Bar) */}
        <div className="no-print safe-top-header sm:pt-0 bg-white border-b border-slate-200 shrink-0">
          <div className="min-h-[56px] px-3 sm:px-6 py-2 flex items-center justify-between gap-2">
            {/* Back Button + Title */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                type="button"
                id="btn-products-report-back"
                onClick={onClose}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isRtl ? (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                )}
                <span>{isRtl ? 'رجوع' : 'Back'}</span>
              </button>

              <div className="min-w-0 flex-1">
                <h2 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                  {t.productsReportTitle}
                </h2>
                <p className="text-[11px] text-slate-500 truncate">
                  {reportProducts.length} {t.items} · A4
                </p>
              </div>
            </div>

            {/* Desktop Quick Actions + Universal Close Button */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleSharePdf}
                disabled={isGeneratingPdf}
                className="hidden md:inline-flex min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold transition-colors items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isPreparingBlob && !pdfBlob ? (
                  <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Share2 className="w-4 h-4 shrink-0" />
                )}
                <span>{isRtl ? 'مشاركة PDF' : 'Share PDF'}</span>
              </button>

              <button
                type="button"
                id="btn-products-report-download-pdf"
                onClick={handleDownloadPdf}
                disabled={isGeneratingPdf}
                className="hidden md:inline-flex min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-800 text-xs font-semibold transition-colors items-center gap-1.5 whitespace-nowrap cursor-pointer"
                title={t.downloadA4Pdf}
              >
                <Download className="w-4 h-4 text-cyan-700 shrink-0" />
                <span>{isGeneratingPdf ? t.generatingPdf : t.downloadA4Pdf}</span>
              </button>

              <button
                type="button"
                id="btn-products-report-print"
                onClick={handlePrintA4}
                className="hidden md:inline-flex min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white text-xs font-bold transition-all items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>{t.printA4Now}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Report Configuration Bar (Hidden on Print) */}
        <div className="no-print bg-white border-b border-slate-200 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          {/* Mode: Internal vs Customer Price List */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIncludeCostAndMargin(true)}
              className={`flex-1 sm:flex-initial min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer truncate ${
                includeCostAndMargin
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isRtl ? 'تقرير إداري (بالتكلفة)' : 'Internal (With Cost)'}
            </button>
            <button
              type="button"
              onClick={() => setIncludeCostAndMargin(false)}
              className={`flex-1 sm:flex-initial min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer truncate ${
                !includeCostAndMargin
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isRtl ? 'قائمة أسعار للعملاء' : 'Customer Price List'}
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end">
            {/* Scope toggle if filtered */}
            {hasSearchFilter && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setScope('filtered')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    scope === 'filtered'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.reportScopeFiltered} ({filteredProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    scope === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.reportScopeAll} ({allProducts.length})
                </button>
              </div>
            )}

            {/* Sort control */}
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 ms-auto sm:ms-0">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ReportSort)}
                aria-label={t.sortBy}
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="name">{t.sortName}</option>
                <option value="price-desc">{isRtl ? 'الأعلى سعراً' : 'Price: High to Low'}</option>
                <option value="price-asc">{isRtl ? 'الأقل سعراً' : 'Price: Low to High'}</option>
              </select>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="no-print mx-3 sm:mx-6 mt-2.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
            {pdfUrl && (
              <a
                href={pdfUrl}
                download={fileName}
                className="text-emerald-700 underline font-bold whitespace-nowrap shrink-0"
              >
                {isRtl ? 'فتح PDF' : 'Open PDF'}
              </a>
            )}
          </div>
        )}

        {/* Scrollable A4 Paper Viewport */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-6 lg:p-8 print:p-0 print:overflow-visible">
          <article
            id="products-a4-report-sheet"
            className="a4-print-sheet mx-auto w-full max-w-[210mm] sm:min-h-[297mm] bg-white text-slate-900 rounded-xl sm:border border-slate-200 shadow-sm p-4 sm:p-10 space-y-5 sm:space-y-6"
          >
            {/* A4 Document Header */}
            <header className="flex flex-col sm:flex-row items-start justify-between gap-3.5 border-b-2 border-slate-900 pb-4 sm:pb-5">
              <div className="flex items-start gap-3">
                {profile.logoBase64 && (
                  <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-slate-200 overflow-hidden shrink-0 bg-white">
                    <img
                      src={profile.logoBase64}
                      alt={profile.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-base sm:text-xl font-bold text-slate-900">
                    {profile.name || t.appName}
                  </h1>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600">
                    {profile.phone && <span className="font-mono">{profile.phone}</span>}
                    {profile.phone && profile.taxNumber && <span aria-hidden="true">·</span>}
                    {profile.taxNumber && (
                      <span>
                        {t.taxNumber}:{' '}
                        <span className="font-mono font-semibold">{profile.taxNumber}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="sm:text-end space-y-1">
                <div className="inline-block px-3 py-1 rounded-md bg-slate-900 text-white text-xs font-bold tracking-wide">
                  {includeCostAndMargin
                    ? t.productsReportTitle
                    : isRtl
                    ? 'قائمة الأسعار الرسمية'
                    : 'Official Price List'}
                </div>
                <div className="text-xs text-slate-500">
                  {t.createdOn}:{' '}
                  <span className="font-semibold text-slate-700">
                    {formatDate(new Date().toISOString(), lang)}
                  </span>
                </div>
                {scope === 'filtered' && hasSearchFilter && (
                  <div className="text-xs text-cyan-700 font-semibold">
                    {isRtl ? `تصفية: "${activeSearchQuery}"` : `Filter: "${activeSearchQuery}"`}
                  </div>
                )}
              </div>
            </header>

            {/* A4 Summary Metrics Strip (Compact Grid on Mobile) */}
            <section
              className={`grid gap-2.5 sm:gap-3 ${
                includeCostAndMargin ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                  {t.totalCatalogItems}
                </div>
                <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {stats.total}
                </div>
              </div>

              <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                  {t.avgSalePrice}
                </div>
                <div className="text-sm sm:text-lg font-bold font-mono tabular-nums text-cyan-800 mt-1 truncate">
                  {formatCurrency(stats.avgSale, currency, lang)}
                </div>
              </div>

              {includeCostAndMargin && (
                <div className="p-2.5 sm:p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">
                    {t.avgProfitMargin}
                  </div>
                  <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 mt-1">
                    {stats.avgMargin !== null ? `${stats.avgMargin.toFixed(1)}%` : '—'}
                  </div>
                </div>
              )}
            </section>

            {/* A4 Products Data Table (Cleanly Scrollable on Narrow Phones, Full Width on A4 Print) */}
            <section className="space-y-1.5">
              <div className="no-print sm:hidden text-[11px] text-slate-400">
                {isRtl
                  ? 'اسحب الجدول أفقياً لعرض جميع الأعمدة أو شارك التقرير كـ PDF كامل'
                  : 'Swipe table horizontally to inspect all columns, or share as full A4 PDF'}
              </div>
              <div className="overflow-x-auto touch-pan-x rounded-lg border border-slate-200 sm:border-0 print:overflow-visible print:border-0">
                <table className="w-full min-w-[540px] sm:min-w-0 text-start border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="py-2.5 px-2 text-center font-bold w-9">#</th>
                      <th className="py-2.5 px-2.5 text-start font-bold">{t.productName}</th>
                      <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">{t.unit}</th>
                      <th className="py-2.5 px-2 text-center font-bold whitespace-nowrap">{t.barcode}</th>
                      {includeCostAndMargin && (
                        <th className="py-2.5 px-2.5 text-end font-bold whitespace-nowrap">
                          {t.costPriceCol}
                        </th>
                      )}
                      <th className="py-2.5 px-2.5 text-end font-bold whitespace-nowrap">
                        {t.salePriceCol}
                      </th>
                      {includeCostAndMargin && (
                        <th className="py-2.5 px-2.5 text-end font-bold whitespace-nowrap">
                          {t.profitMargin}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 border-b border-slate-300">
                    {reportProducts.length === 0 ? (
                      <tr>
                        <td
                          colSpan={includeCostAndMargin ? 7 : 5}
                          className="py-10 text-center text-slate-500"
                        >
                          {isRtl ? 'لا توجد أصناف لعرضها في التقرير' : 'No products to include in report'}
                        </td>
                      </tr>
                    ) : (
                      reportProducts.map((product, idx) => {
                        const sale = Number(product.defaultSalePrice) || 0;
                        const cost = Number(product.defaultCostPrice) || 0;
                        const marginPct = cost > 0 && sale > 0 ? ((sale - cost) / sale) * 100 : null;

                        return (
                          <tr
                            key={product.id}
                            className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}
                          >
                            <td className="py-2.5 px-2 text-center font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-2.5 px-2.5 font-semibold text-slate-900">
                              {product.name}
                            </td>
                            <td className="py-2.5 px-2 text-center text-slate-600 whitespace-nowrap">
                              {product.unit || '—'}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {product.barcode || '—'}
                            </td>
                            {includeCostAndMargin && (
                              <td className="py-2.5 px-2.5 text-end font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {cost > 0 ? formatCurrency(cost, currency, lang) : '—'}
                              </td>
                            )}
                            <td className="py-2.5 px-2.5 text-end font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                              {formatCurrency(sale, currency, lang)}
                            </td>
                            {includeCostAndMargin && (
                              <td
                                className={`py-2.5 px-2.5 text-end font-mono tabular-nums font-semibold whitespace-nowrap ${
                                  marginPct === null
                                    ? 'text-slate-400'
                                    : marginPct >= 0
                                    ? 'text-emerald-700'
                                    : 'text-rose-600'
                                }`}
                              >
                                {marginPct !== null
                                  ? `${marginPct >= 0 ? '+' : ''}${marginPct.toFixed(1)}%`
                                  : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* A4 Sign-off & Footer */}
            <footer className="avoid-page-break pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4 text-xs text-slate-500">
              <div className="space-y-1">
                {profile.invoiceFooterNote && (
                  <p className="text-slate-700 font-medium">{profile.invoiceFooterNote}</p>
                )}
                <p>
                  {isRtl
                    ? 'تم إعداد هذا التقرير عبر الدفتر الذكي (Daftar Smart)'
                    : 'Generated via Daftar Smart'}
                </p>
              </div>
              <div className="sm:text-end">
                <div className="font-bold text-slate-800">{profile.name || t.appName}</div>
                <div className="mt-5 pt-1 border-t border-slate-300 min-w-[160px] text-slate-400">
                  {isRtl ? 'الختم والتوقيع المعتمد' : 'Authorized Signature'}
                </div>
              </div>
            </footer>
          </article>
        </div>

        {/* Sticky Thumb-Zone Bottom Action Bar (Primary PDF Share, Download, Print on Mobile & Tablet) */}
        <div className="no-print md:hidden bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] flex items-center gap-2 shrink-0">
          <button
            type="button"
            id="btn-products-report-mobile-share-pdf"
            onClick={handleSharePdf}
            disabled={isGeneratingPdf}
            className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {isGeneratingPdf || (isPreparingBlob && !pdfBlob) ? (
              <RefreshCw className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Share2 className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isGeneratingPdf
                ? t.generatingPdf
                : isRtl
                ? 'مشاركة PDF'
                : 'Share PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] disabled:opacity-60 text-slate-800 text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-cyan-700 shrink-0" />
            <span>{isRtl ? 'حفظ' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintA4}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>{isRtl ? 'طباعة' : 'Print'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalNode, document.body);
};
