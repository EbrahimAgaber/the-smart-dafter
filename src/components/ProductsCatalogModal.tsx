import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Package,
  Plus,
  Trash2,
  Edit2,
  Search,
  Barcode,
  X,
  Camera,
  Printer,
  ArrowUpDown,
  Minus,
} from 'lucide-react';
import { BusinessProfile, Language, Product } from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency } from '../utils/formatters';
import { ProductsReportModal } from './ProductsReportModal';

interface ProductsCatalogModalProps {
  products: Product[];
  profile: BusinessProfile;
  lang: Language;
  onAddProduct: (product: Omit<Product, 'id'>) => void;
  onUpdateProduct: (id: string, updates: Partial<Product>) => void;
  onDeleteProduct: (id: string) => void;
}

type ProductSort = 'name' | 'price-desc' | 'price-asc' | 'stock-desc' | 'stock-asc';

export const ProductsCatalogModal: React.FC<ProductsCatalogModalProps> = ({
  products,
  profile,
  lang,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
}) => {
  const t = getTranslation(lang);
  const currency = profile.currency || 'SAR';
  const isRtl = lang === 'ar';

  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<ProductSort>('name');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [unit, setUnit] = useState('قطعة');
  const [salePrice, setSalePrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('');
  const [barcode, setBarcode] = useState('');

  // Barcode Scanner State
  const [isScanning, setIsScanning] = useState(false);
  const [scanTarget, setScanTarget] = useState<'search' | 'form'>('search');
  const [hasBarcodeDetector, setHasBarcodeDetector] = useState<boolean>(true);
  const [manualBarcodeInput, setManualBarcodeInput] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraErrorNotice, setCameraErrorNotice] = useState<string>('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let animFrame: number | null = null;

    if (isScanning) {
      const detectorSupported = 'BarcodeDetector' in window;
      setHasBarcodeDetector(detectorSupported);

      navigator.mediaDevices
        ?.getUserMedia({ video: { facingMode: 'environment' } })
        .then((s) => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            videoRef.current.play();

            if (detectorSupported) {
              const detector = new (window as any).BarcodeDetector({
                formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'qr_code'],
              });

              const detect = async () => {
                if (videoRef.current && videoRef.current.readyState === 4) {
                  try {
                    const barcodes = await detector.detect(videoRef.current);
                    if (barcodes.length > 0) {
                      const detected = barcodes[0].rawValue;
                      if (scanTarget === 'form') {
                        setBarcode(detected);
                      } else {
                        setSearch(detected);
                      }
                      setIsScanning(false);
                      return;
                    }
                  } catch {}
                }
                animFrame = requestAnimationFrame(detect);
              };
              animFrame = requestAnimationFrame(detect);
            }
          }
        })
        .catch((err) => {
          console.warn('Camera scanner access error:', err);
          setCameraErrorNotice(
            isRtl
              ? 'تعذر الوصول إلى الكاميرا لمسح الباركود'
              : 'Could not access camera for barcode scan'
          );
          setTimeout(() => setCameraErrorNotice(''), 4000);
          setIsScanning(false);
        });
    }

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [isScanning, scanTarget, isRtl]);

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setName('');
    setUnit(isRtl ? 'قطعة' : 'Piece');
    setSalePrice('');
    setCostPrice('');
    setStockQuantity('0');
    setBarcode('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setUnit(p.unit);
    setSalePrice(p.defaultSalePrice.toString());
    setCostPrice(p.defaultCostPrice.toString());
    setStockQuantity((p.stockQuantity ?? 0).toString());
    setBarcode(p.barcode);
    setIsAddModalOpen(true);
  };

  const handleAdjustStock = (p: Product, delta: number) => {
    const current = Number(p.stockQuantity) || 0;
    const next = Math.max(0, Math.round((current + delta) * 1000) / 1000);
    onUpdateProduct(p.id, { stockQuantity: next });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const sp = parseFloat(salePrice) || 0;
    const cp = parseFloat(costPrice) || 0;
    const sq = Math.max(0, parseFloat(stockQuantity) || 0);

    if (editingProduct) {
      onUpdateProduct(editingProduct.id, {
        name: name.trim(),
        unit: unit.trim(),
        defaultSalePrice: sp,
        defaultCostPrice: cp,
        stockQuantity: sq,
        barcode: barcode.trim(),
      });
    } else {
      onAddProduct({
        name: name.trim(),
        unit: unit.trim(),
        defaultSalePrice: sp,
        defaultCostPrice: cp,
        stockQuantity: sq,
        barcode: barcode.trim(),
      });
    }
    setIsAddModalOpen(false);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.unit && p.unit.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'price-desc') return (b.defaultSalePrice || 0) - (a.defaultSalePrice || 0);
        if (sortBy === 'price-asc') return (a.defaultSalePrice || 0) - (b.defaultSalePrice || 0);
        if (sortBy === 'stock-desc') return (b.stockQuantity || 0) - (a.stockQuantity || 0);
        if (sortBy === 'stock-asc') return (a.stockQuantity || 0) - (b.stockQuantity || 0);
        return a.name.localeCompare(b.name, isRtl ? 'ar' : 'en');
      });
  }, [products, search, sortBy, isRtl]);

  const inventorySummary = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + (Number(p.stockQuantity) || 0), 0);
    const totalValue = products.reduce(
      (sum, p) => sum + (Number(p.stockQuantity) || 0) * (Number(p.defaultSalePrice) || 0),
      0
    );
    return {
      totalUnits: Math.round(totalUnits * 1000) / 1000,
      totalValue,
    };
  }, [products]);

  const calcMarginPct = (p: Product): number | null => {
    const sale = Number(p.defaultSalePrice) || 0;
    const cost = Number(p.defaultCostPrice) || 0;
    if (cost <= 0 || sale <= 0) return null;
    return ((sale - cost) / sale) * 100;
  };

  return (
    <div
      id="products-catalog-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.productsTitle}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {products.length} {t.items}
            </span>
            {products.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {t.totalStockUnits}:{' '}
                  <strong className="font-mono tabular-nums text-slate-700">
                    {inventorySummary.totalUnits}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.inventoryValue}:{' '}
                  <strong className="font-mono tabular-nums text-cyan-800">
                    {formatCurrency(inventorySummary.totalValue, currency, lang)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            id="btn-open-products-a4-report"
            onClick={() => setIsReportModalOpen(true)}
            disabled={products.length === 0}
            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-bold border border-slate-200 transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4 text-cyan-700 shrink-0" />
            <span>{t.printProductsReport}</span>
          </button>

          <button
            type="button"
            id="btn-open-add-product"
            onClick={handleOpenAdd}
            className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.addProduct}</span>
          </button>
        </div>
      </div>

      {/* Unified Search, Barcode Scan & Sort Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchProducts}
              className="w-full min-h-[44px] bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl ps-10 pe-10 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t.clearSearch}
                className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setScanTarget('search');
              setIsScanning(true);
            }}
            title={isRtl ? 'مسح باركود بالكاميرا' : 'Scan barcode'}
            aria-label={isRtl ? 'مسح باركود بالكاميرا' : 'Scan barcode'}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white hover:bg-slate-50 text-slate-700 rounded-xl border border-slate-200 shrink-0 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4 text-cyan-700" />
          </button>
        </div>

        <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 min-h-[44px] shrink-0">
          <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ProductSort)}
            aria-label={t.sortBy}
            className="w-full sm:w-auto bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="name">{t.sortName}</option>
            <option value="stock-desc">{isRtl ? 'الأعلى كمية' : 'Stock: High to Low'}</option>
            <option value="stock-asc">{isRtl ? 'الأقل كمية' : 'Stock: Low to High'}</option>
            <option value="price-desc">{isRtl ? 'الأعلى سعراً' : 'Price: High to Low'}</option>
            <option value="price-asc">{isRtl ? 'الأقل سعراً' : 'Price: Low to High'}</option>
          </select>
        </div>
      </div>

      {cameraErrorNotice && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <X className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{cameraErrorNotice}</span>
        </div>
      )}

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-slate-200/80 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
            <Package className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-800">
              {search.trim()
                ? isRtl
                  ? 'لا توجد نتائج بحث مطابقة'
                  : 'No matching products found'
                : isRtl
                ? 'لا توجد منتجات مسجلة حتى الآن'
                : 'No products added yet'}
            </h2>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {search.trim()
                ? isRtl
                  ? 'جرب كلمة بحث أخرى أو امسح التصفية لعرض جميع الأصناف.'
                  : 'Try another keyword or clear your search filter.'
                : isRtl
                ? 'أضف منتجاتك لتسهيل اختيارها في الفواتير وطباعة تقارير الأسعار A4.'
                : 'Add your items to use them in invoices and print A4 catalog reports.'}
            </p>
          </div>
          {!search.trim() && (
            <button
              type="button"
              onClick={handleOpenAdd}
              className="mt-2 inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.addProduct}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Clean Data Table (md+) */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-xs text-slate-500 font-semibold">
                    <th className="py-3 px-4 text-start">{t.productName}</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">{t.stockQuantityShort}</th>
                    <th className="py-3 px-3 text-start whitespace-nowrap">{t.unit}</th>
                    <th className="py-3 px-3 text-start whitespace-nowrap">{t.barcode}</th>
                    <th className="py-3 px-3 text-end whitespace-nowrap">{t.costPriceCol}</th>
                    <th className="py-3 px-3 text-end whitespace-nowrap">{t.salePriceCol}</th>
                    <th className="py-3 px-3 text-end whitespace-nowrap">{t.profitMargin}</th>
                    <th className="py-3 px-4 text-end whitespace-nowrap">
                      {isRtl ? 'إجراءات' : 'Actions'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((product) => {
                    const margin = calcMarginPct(product);
                    const isDeleting = confirmDeleteId === product.id;
                    const qty = Number(product.stockQuantity) || 0;
                    const qtyColor =
                      qty <= 0
                        ? 'text-rose-600'
                        : qty <= 5
                        ? 'text-amber-700'
                        : 'text-slate-900';

                    return (
                      <tr
                        key={product.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          {product.name}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                            <button
                              type="button"
                              onClick={() => handleAdjustStock(product, -1)}
                              disabled={qty <= 0}
                              aria-label={isRtl ? 'إنقاص الكمية' : 'Decrease stock'}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-slate-900 hover:bg-white disabled:opacity-35 transition-colors cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`min-w-[36px] text-center text-xs font-bold font-mono tabular-nums ${qtyColor}`}
                            >
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAdjustStock(product, 1)}
                              aria-label={isRtl ? 'زيادة الكمية' : 'Increase stock'}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-cyan-700 hover:bg-white transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                          {product.unit || '—'}
                        </td>
                        <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {product.barcode || '—'}
                        </td>
                        <td className="py-3.5 px-3 text-end text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {product.defaultCostPrice > 0
                            ? formatCurrency(product.defaultCostPrice, currency, lang)
                            : '—'}
                        </td>
                        <td className="py-3.5 px-3 text-end text-sm font-bold font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatCurrency(product.defaultSalePrice, currency, lang)}
                        </td>
                        <td
                          className={`py-3.5 px-3 text-end text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                            margin === null
                              ? 'text-slate-400'
                              : margin >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {margin !== null ? `${margin >= 0 ? '+' : ''}${margin.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-3.5 px-4 text-end whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProduct(product.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer"
                              >
                                {t.confirmDelete}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                {t.cancel}
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(product)}
                                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                                title={isRtl ? 'تعديل الصنف' : 'Edit product'}
                                aria-label={isRtl ? 'تعديل الصنف' : 'Edit product'}
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(product.id)}
                                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                title={isRtl ? 'حذف الصنف' : 'Delete product'}
                                aria-label={isRtl ? 'حذف الصنف' : 'Delete product'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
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

          {/* Mobile Airy Cards (< md) */}
          <div className="md:hidden space-y-2.5">
            {filtered.map((product) => {
              const margin = calcMarginPct(product);
              const isDeleting = confirmDeleteId === product.id;
              const qty = Number(product.stockQuantity) || 0;
              const qtyColor =
                qty <= 0
                  ? 'text-rose-600'
                  : qty <= 5
                  ? 'text-amber-700'
                  : 'text-slate-900';

              return (
                <div
                  key={product.id}
                  className="p-4 bg-white rounded-2xl border border-slate-200/80 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold text-slate-900 truncate">
                        {product.name}
                      </h2>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                        <span>{product.unit || '—'}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold font-mono tabular-nums ${qtyColor}`}>
                          {t.stockQuantityShort}: {qty}
                        </span>
                        {product.barcode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-400">
                              <Barcode className="w-3 h-3" />
                              {product.barcode}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                        {formatCurrency(product.defaultSalePrice, currency, lang)}
                      </div>
                      {product.defaultCostPrice > 0 && (
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          {t.costPriceCol}: {formatCurrency(product.defaultCostPrice, currency, lang)}
                          {margin !== null && (
                            <span
                              className={`ms-1.5 font-semibold ${
                                margin >= 0 ? 'text-emerald-600' : 'text-rose-600'
                              }`}
                            >
                              ({margin >= 0 ? '+' : ''}
                              {margin.toFixed(0)}%)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    {/* Quick Stock Stepper on Mobile */}
                    <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-0.5">
                      <button
                        type="button"
                        onClick={() => handleAdjustStock(product, -1)}
                        disabled={qty <= 0}
                        aria-label={isRtl ? 'إنقاص الكمية' : 'Decrease stock'}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-600 hover:bg-white disabled:opacity-35 transition-colors"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span
                        className={`min-w-[34px] text-center text-xs font-bold font-mono tabular-nums ${qtyColor}`}
                      >
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdjustStock(product, 1)}
                        aria-label={isRtl ? 'زيادة الكمية' : 'Increase stock'}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-cyan-700 hover:bg-white transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {isDeleting ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteProduct(product.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold"
                          >
                            {t.confirmDelete}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(product)}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200/80 inline-flex items-center gap-1.5"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'تعديل' : 'Edit'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(product.id)}
                            aria-label={isRtl ? 'حذف الصنف' : 'Delete product'}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/80"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* A4 Products Report Modal */}
      {isReportModalOpen && (
        <ProductsReportModal
          allProducts={products}
          filteredProducts={filtered}
          activeSearchQuery={search}
          profile={profile}
          lang={lang}
          onClose={() => setIsReportModalOpen(false)}
        />
      )}

      {/* Add / Edit Product Modal */}
      <AnimatePresence>
        {isAddModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsAddModalOpen(false);
            }}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center safe-bottom-sheet-backdrop sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5 shadow-2xl safe-bottom-sheet overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-base font-bold text-slate-900">
                  {editingProduct ? (isRtl ? 'تعديل المنتج' : 'Edit Product') : t.addProduct}
                </h2>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  aria-label={t.close}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSave} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.productName} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isRtl ? 'مثال: أرز بسمتي 10 كجم' : 'e.g. Basmati Rice 10kg'}
                    className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t.stockQuantity}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={stockQuantity}
                      onChange={(e) => setStockQuantity(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs font-mono tabular-nums font-bold rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t.productUnit}
                    </label>
                    <input
                      type="text"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      placeholder={isRtl ? 'قطعة / كيس / كرتون' : 'Piece / Box / Kg'}
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.barcode}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      placeholder="628..."
                      className="flex-1 min-w-0 min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs font-mono rounded-xl px-3 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setScanTarget('form');
                        setIsScanning(true);
                      }}
                      title={isRtl ? 'مسح بالكاميرا' : 'Scan'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl border border-slate-200 shrink-0 transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-cyan-700" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t.defaultSalePrice}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={salePrice}
                      onChange={(e) => setSalePrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs font-mono tabular-nums rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                      {t.defaultCostPrice}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={costPrice}
                      onChange={(e) => setCostPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs font-mono tabular-nums rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white font-bold text-xs transition-colors cursor-pointer"
                  >
                    {t.saveProduct}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Camera Barcode Scanner Modal */}
      {isScanning && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 rounded-2xl p-5 space-y-4 border border-slate-800 text-center shadow-2xl">
            <div className="flex items-center justify-between text-white border-b border-slate-800 pb-2">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-cyan-400" />
                <span>{isRtl ? 'المسح الضوئي للباركود' : 'Barcode Camera Scanner'}</span>
              </span>
              <button
                type="button"
                onClick={() => setIsScanning(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-black border-2 border-cyan-500/50 flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500 pointer-events-none" />
            </div>

            <p className="text-xs text-slate-400">
              {isRtl
                ? 'وجّه كاميرا الهاتف نحو رمز الباركود للمنتج'
                : 'Point your camera at the product barcode'}
            </p>

            {!hasBarcodeDetector && (
              <div className="p-3 bg-amber-500/15 border border-amber-500/30 rounded-xl text-start space-y-2">
                <p className="text-xs text-amber-300 font-bold">
                  {isRtl
                    ? 'المتصفح لا يدعم التعرف التلقائي على الباركود'
                    : 'Automatic barcode detection is unavailable in this browser'}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={manualBarcodeInput}
                    onChange={(e) => setManualBarcodeInput(e.target.value)}
                    placeholder={isRtl ? 'أدخل رقم الباركود...' : 'Enter barcode digits...'}
                    className="flex-1 bg-slate-800 text-white font-mono text-xs rounded-xl px-3 py-2 min-h-[44px] border border-slate-700 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (manualBarcodeInput.trim()) {
                        if (scanTarget === 'form') {
                          setBarcode(manualBarcodeInput.trim());
                        } else {
                          setSearch(manualBarcodeInput.trim());
                        }
                        setIsScanning(false);
                        setManualBarcodeInput('');
                      }
                    }}
                    className="min-h-[44px] px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl transition-colors shrink-0"
                  >
                    {isRtl ? 'تطبيق' : 'Apply'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsScanning(false)}
              className="w-full min-h-[44px] py-2.5 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700 transition-colors"
            >
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
