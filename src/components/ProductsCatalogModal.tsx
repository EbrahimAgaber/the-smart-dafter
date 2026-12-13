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
  AlertTriangle,
  History,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import { BusinessProfile, Language, Product, StockMovement } from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency, formatShortDate } from '../utils/formatters';
import {
  getEffectiveMinStock,
  getProductStockStatus,
  getStockMovementLabel,
  isProductLowOrOut,
} from '../utils/erpAnalytics';
import { ProductsReportModal } from './ProductsReportModal';

interface ProductsCatalogModalProps {
  products: Product[];
  stockMovements?: StockMovement[];
  initialSubView?: 'catalog' | 'alerts' | 'movements';
  profile: BusinessProfile;
  lang: Language;
  onAddProduct: (product: Omit<Product, 'id'>) => void;
  onUpdateProduct: (id: string, updates: Partial<Product>) => void;
  onDeleteProduct: (id: string) => void;
  onAdjustStockWithReason?: (
    productId: string,
    mode: 'IN' | 'OUT' | 'SET',
    quantity: number,
    reason: string
  ) => void;
  onRestockFromSupplier?: (items: Product[]) => void;
}

type ProductSort = 'name' | 'price-desc' | 'price-asc' | 'stock-desc' | 'stock-asc';
type InventorySubView = 'catalog' | 'alerts' | 'movements';

export const ProductsCatalogModal: React.FC<ProductsCatalogModalProps> = ({
  products,
  stockMovements = [],
  initialSubView = 'catalog',
  profile,
  lang,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onAdjustStockWithReason,
  onRestockFromSupplier,
}) => {
  const t = getTranslation(lang);
  const currency = profile.currency || 'SAR';
  const isRtl = lang === 'ar';

  const [subView, setSubView] = useState<InventorySubView>(initialSubView);
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<ProductSort>('name');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Manual Stock Adjustment Modal
  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'IN' | 'OUT' | 'SET'>('IN');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  // Movement filter
  const [movementProductFilter, setMovementProductFilter] = useState<string>('ALL');

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState('قطعة');
  const [salePrice, setSalePrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [stockQuantity, setStockQuantity] = useState('');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [barcode, setBarcode] = useState('');

  useEffect(() => {
    setSubView(initialSubView);
  }, [initialSubView]);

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
    setCategory('');
    setUnit(isRtl ? 'قطعة' : 'Piece');
    setSalePrice('');
    setCostPrice('');
    setStockQuantity('0');
    setMinStockLevel('5');
    setBarcode('');
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setName(p.name);
    setCategory(p.category || '');
    setUnit(p.unit);
    setSalePrice(p.defaultSalePrice.toString());
    setCostPrice(p.defaultCostPrice.toString());
    setStockQuantity((p.stockQuantity ?? 0).toString());
    setMinStockLevel(getEffectiveMinStock(p).toString());
    setBarcode(p.barcode);
    setIsAddModalOpen(true);
  };

  const handleOpenAdjustModal = (p: Product) => {
    setAdjustingProduct(p);
    setAdjustMode('IN');
    setAdjustQty('');
    setAdjustReason('');
  };

  const handleSubmitStockAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingProduct) return;
    const qtyNum = parseFloat(adjustQty);
    if (!Number.isFinite(qtyNum) || qtyNum < 0) return;
    if (adjustMode !== 'SET' && qtyNum <= 0) return;

    if (onAdjustStockWithReason) {
      onAdjustStockWithReason(adjustingProduct.id, adjustMode, qtyNum, adjustReason);
    } else {
      const current = Number(adjustingProduct.stockQuantity) || 0;
      const next =
        adjustMode === 'IN'
          ? current + qtyNum
          : adjustMode === 'OUT'
          ? Math.max(0, current - qtyNum)
          : qtyNum;
      onUpdateProduct(adjustingProduct.id, { stockQuantity: Math.round(next * 1000) / 1000 });
    }
    setAdjustingProduct(null);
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
    const minSq = Math.max(0, parseFloat(minStockLevel) || 0);

    if (editingProduct) {
      onUpdateProduct(editingProduct.id, {
        name: name.trim(),
        category: category.trim() || undefined,
        unit: unit.trim(),
        defaultSalePrice: sp,
        defaultCostPrice: cp,
        stockQuantity: sq,
        minStockLevel: minSq,
        barcode: barcode.trim(),
      });
    } else {
      onAddProduct({
        name: name.trim(),
        category: category.trim() || undefined,
        unit: unit.trim(),
        defaultSalePrice: sp,
        defaultCostPrice: cp,
        stockQuantity: sq,
        minStockLevel: minSq,
        barcode: barcode.trim(),
      });
    }
    setIsAddModalOpen(false);
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, isRtl ? 'ar' : 'en'));
  }, [products, isRtl]);

  const lowStockProducts = useMemo(() => {
    return products
      .filter((p) => isProductLowOrOut(p))
      .sort((a, b) => (Number(a.stockQuantity) || 0) - (Number(b.stockQuantity) || 0));
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (selectedCategory !== 'ALL' && (p.category || '').trim() !== selectedCategory) {
          return false;
        }
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.unit && p.unit.toLowerCase().includes(q)) ||
          (p.category && p.category.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'price-desc') return (b.defaultSalePrice || 0) - (a.defaultSalePrice || 0);
        if (sortBy === 'price-asc') return (a.defaultSalePrice || 0) - (b.defaultSalePrice || 0);
        if (sortBy === 'stock-desc') return (b.stockQuantity || 0) - (a.stockQuantity || 0);
        if (sortBy === 'stock-asc') return (a.stockQuantity || 0) - (b.stockQuantity || 0);
        return a.name.localeCompare(b.name, isRtl ? 'ar' : 'en');
      });
  }, [products, search, selectedCategory, sortBy, isRtl]);

  const filteredMovements = useMemo(() => {
    if (movementProductFilter === 'ALL') return stockMovements;
    return stockMovements.filter((m) => m.productId === movementProductFilter);
  }, [stockMovements, movementProductFilter]);

  const inventorySummary = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + (Number(p.stockQuantity) || 0), 0);
    const totalValue = products.reduce(
      (sum, p) => sum + (Number(p.stockQuantity) || 0) * (Number(p.defaultSalePrice) || 0),
      0
    );
    const totalCostValue = products.reduce(
      (sum, p) => sum + (Number(p.stockQuantity) || 0) * (Number(p.defaultCostPrice) || 0),
      0
    );
    return {
      totalUnits: Math.round(totalUnits * 1000) / 1000,
      totalValue,
      totalCostValue,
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

      {/* ERP Inventory Sub-Navigation Switcher */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubView('catalog')}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
            subView === 'catalog'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Package className="w-3.5 h-3.5 text-cyan-700" />
          <span>{isRtl ? 'الكتالوج والمخزون' : 'Catalog & Stock'}</span>
        </button>
        <button
          type="button"
          id="btn-inventory-alerts-tab"
          onClick={() => setSubView('alerts')}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
            subView === 'alerts'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <AlertTriangle
            className={`w-3.5 h-3.5 ${lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-400'}`}
          />
          <span>{isRtl ? 'النواقص والتنبيهات' : 'Low Stock'}</span>
          {lowStockProducts.length > 0 && (
            <span className="font-mono tabular-nums text-amber-700 font-black">
              ({lowStockProducts.length})
            </span>
          )}
        </button>
        <button
          type="button"
          id="btn-inventory-movements-tab"
          onClick={() => setSubView('movements')}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
            subView === 'movements'
              ? 'bg-white text-slate-900 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <History className="w-3.5 h-3.5 text-indigo-600" />
          <span>{isRtl ? 'حركة المخزون' : 'Stock Log'}</span>
          {stockMovements.length > 0 && (
            <span className="font-mono tabular-nums text-slate-500">({stockMovements.length})</span>
          )}
        </button>
      </div>

      {/* Unified Search, Category, Barcode Scan & Sort Toolbar (Catalog view only) */}
      {subView === 'catalog' && (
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

          {categories.length > 0 && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              aria-label={isRtl ? 'تصفية حسب الفئة' : 'Filter by category'}
              className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-cyan-600 cursor-pointer"
            >
              <option value="ALL">{isRtl ? 'كل الفئات' : 'All Categories'}</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}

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
      )}

      {cameraErrorNotice && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <X className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{cameraErrorNotice}</span>
        </div>
      )}

      {/* Sub-View 2: Low-Stock & Out-of-Stock Alerts Center */}
      {subView === 'alerts' ? (
        <section className="space-y-3">
          {lowStockProducts.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-slate-200/80 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">
                {isRtl ? 'جميع الأصناف متوفرة ضمن الحد الآمن' : 'All products are stocked above reorder levels'}
              </h2>
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'لا توجد نواقص أو أصناف منتهية حالياً.'
                  : 'No low-stock or out-of-stock alerts at the moment.'}
              </p>
            </div>
          ) : (
            <>
              {onRestockFromSupplier && (
                <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-amber-950">
                      {isRtl
                        ? `يوجد ${lowStockProducts.length} صنف وصل للحد الأدنى أو نفد من المخزون`
                        : `${lowStockProducts.length} product(s) reached reorder threshold or are out of stock`}
                    </div>
                    <p className="text-[11px] text-amber-800">
                      {isRtl
                        ? 'يمكنك إنشاء فاتورة توريد من المورد مباشرة لتعويض النواقص وتحديث المخزون تلقائياً.'
                        : 'Create a pre-filled supplier purchase bill to restock and auto-update inventory.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRestockFromSupplier(lowStockProducts)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>{isRtl ? 'توريد جميع النواقص' : 'Restock All Low Items'}</span>
                  </button>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
                {lowStockProducts.map((product) => {
                  const qty = Number(product.stockQuantity) || 0;
                  const minLevel = getEffectiveMinStock(product);
                  const state = getProductStockStatus(product);

                  return (
                    <div
                      key={product.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 truncate">{product.name}</span>
                          <span
                            className={`text-xs font-bold ${
                              state === 'OUT' ? 'text-rose-600' : 'text-amber-700'
                            }`}
                          >
                            · {state === 'OUT' ? (isRtl ? 'نفد المخزون' : 'Out of Stock') : isRtl ? 'منخفض' : 'Low Stock'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap font-mono tabular-nums">
                          <span>
                            {isRtl ? 'المتوفر' : 'Current'}:{' '}
                            <strong className={state === 'OUT' ? 'text-rose-600' : 'text-amber-700'}>
                              {qty} {product.unit}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isRtl ? 'حد التنبيه' : 'Min Level'}: <strong>{minLevel}</strong>
                          </span>
                          {product.category && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans">{product.category}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenAdjustModal(product)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'تعديل رصيد' : 'Adjust'}</span>
                        </button>
                        {onRestockFromSupplier && (
                          <button
                            type="button"
                            onClick={() => onRestockFromSupplier([product])}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'توريد' : 'Restock'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      ) : subView === 'movements' ? (
        /* Sub-View 3: Stock Movements Audit Log */
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 bg-white p-3 rounded-2xl border border-slate-200/80">
            <span className="text-xs font-bold text-slate-700">
              {isRtl ? 'تصفية حسب الصنف:' : 'Filter by product:'}
            </span>
            <select
              value={movementProductFilter}
              onChange={(e) => setMovementProductFilter(e.target.value)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 max-w-[220px]"
            >
              <option value="ALL">{isRtl ? 'جميع الأصناف' : 'All Products'}</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-slate-200/80 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <History className="w-6 h-6" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">
                {isRtl ? 'لا توجد حركات مخزنية مسجلة بعد' : 'No stock movements logged yet'}
              </h2>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isRtl
                  ? 'سيتم تسجيل كل عملية بيع، توريد، مرتجع، إلغاء، أو جرد يدوي هنا تلقائياً بالتاريخ والكمية.'
                  : 'Every sale deduction, supplier purchase, return, void reversal, or manual adjustment is automatically logged here.'}
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden">
              {filteredMovements.slice(0, 150).map((mv) => {
                const isPositive = mv.quantityDelta > 0;
                return (
                  <div
                    key={mv.id}
                    className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-sm font-bold text-slate-900 truncate">{mv.productName}</div>
                      <div className="text-xs text-slate-500 flex items-center flex-wrap gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-slate-700">
                          {getStockMovementLabel(mv.type, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{mv.reason}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{formatShortDate(mv.date, lang)}</span>
                      </div>
                    </div>

                    <div className="text-end shrink-0 font-mono tabular-nums">
                      <div
                        className={`text-sm font-bold ${
                          isPositive ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {isPositive ? `+${mv.quantityDelta}` : mv.quantityDelta}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {mv.previousStock} → <strong className="text-slate-700">{mv.newStock}</strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : filtered.length === 0 ? (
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
                    const stockState = getProductStockStatus(product);
                    const qtyColor =
                      stockState === 'OUT'
                        ? 'text-rose-600'
                        : stockState === 'LOW'
                        ? 'text-amber-700'
                        : 'text-slate-900';

                    return (
                      <tr
                        key={product.id}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-3.5 px-4 font-semibold text-slate-900">
                          <div>{product.name}</div>
                          <div className="text-[11px] font-normal text-slate-500 flex items-center gap-1.5 mt-0.5">
                            {product.category && <span>{product.category}</span>}
                            {stockState !== 'OK' && (
                              <>
                                {product.category && <span aria-hidden="true">·</span>}
                                <span
                                  className={
                                    stockState === 'OUT'
                                      ? 'text-rose-600 font-semibold'
                                      : 'text-amber-700 font-semibold'
                                  }
                                >
                                  {stockState === 'OUT' ? t.outOfStock : t.lowStock}
                                </span>
                              </>
                            )}
                          </div>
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
                                onClick={() => handleOpenAdjustModal(product)}
                                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 transition-colors cursor-pointer"
                                title={isRtl ? 'تسوية أو جرد المخزون' : 'Adjust stock'}
                                aria-label={isRtl ? 'تسوية أو جرد المخزون' : 'Adjust stock'}
                              >
                                <SlidersHorizontal className="w-4 h-4" />
                              </button>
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
              const stockState = getProductStockStatus(product);
              const qtyColor =
                stockState === 'OUT'
                  ? 'text-rose-600'
                  : stockState === 'LOW'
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
                        {product.category && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{product.category}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className={`font-semibold font-mono tabular-nums ${qtyColor}`}>
                          {t.stockQuantityShort}: {qty}
                          {stockState === 'OUT'
                            ? ` (${t.outOfStock})`
                            : stockState === 'LOW'
                            ? ` (${t.lowStock})`
                            : ''}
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
                            onClick={() => handleOpenAdjustModal(product)}
                            aria-label={isRtl ? 'تسوية المخزون' : 'Adjust stock'}
                            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl bg-slate-50 hover:bg-cyan-50 text-slate-600 hover:text-cyan-700 border border-slate-200/80"
                          >
                            <SlidersHorizontal className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(product)}
                            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200/80 inline-flex items-center gap-1.5"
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
                      {isRtl ? 'الفئة (اختياري)' : 'Category (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder={isRtl ? 'مثال: مواد غذائية، إلكترونيات، جملة' : 'e.g. Groceries, Wholesale'}
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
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

                <div className="grid grid-cols-2 gap-3">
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
                      {isRtl ? 'حد التنبيه (إعادة الطلب)' : 'Low-Stock Alert Level'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={minStockLevel}
                      onChange={(e) => setMinStockLevel(e.target.value)}
                      placeholder="5"
                      className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-sm sm:text-xs font-mono tabular-nums rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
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

      {/* Manual Stock Adjustment / Stocktake Sheet */}
      <AnimatePresence>
        {adjustingProduct && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setAdjustingProduct(null);
            }}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 32 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.18 }}
              className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900 truncate">
                    {isRtl ? 'تسوية وجرد المخزون' : 'Adjust Product Stock'}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {adjustingProduct.name} ·{' '}
                    <span className="font-mono tabular-nums font-bold text-slate-700">
                      {isRtl ? 'الحالي' : 'Current'}: {adjustingProduct.stockQuantity ?? 0} {adjustingProduct.unit}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAdjustingProduct(null)}
                  aria-label={t.close}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitStockAdjustment} className="space-y-4">
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  {(
                    [
                      { id: 'IN', ar: 'إضافة (+)', en: 'Stock In (+)' },
                      { id: 'OUT', ar: 'صرف / تالف (-)', en: 'Stock Out (-)' },
                      { id: 'SET', ar: 'جرد فعلي (=)', en: 'Set Count (=)' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setAdjustMode(m.id)}
                      className={`min-h-[40px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        adjustMode === m.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isRtl ? m.ar : m.en}
                    </button>
                  ))}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {adjustMode === 'SET'
                      ? isRtl
                        ? 'الكمية الفعلية الجديدة'
                        : 'New Physical Count'
                      : isRtl
                      ? 'الكمية'
                      : 'Quantity'}
                  </label>
                  <input
                    type="number"
                    min={adjustMode === 'SET' ? '0' : '0.001'}
                    step="any"
                    required
                    value={adjustQty}
                    onChange={(e) => setAdjustQty(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[46px] bg-slate-50 text-slate-900 text-base font-mono tabular-nums font-bold rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {isRtl ? 'سبب التسوية' : 'Adjustment Reason'}
                  </label>
                  <input
                    type="text"
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'مثال: بضاعة تالفة، جرد نهاية الشهر، هدية عميل...'
                        : 'e.g., Damaged goods, Monthly stocktake, Opening count...'
                    }
                    className="w-full min-h-[44px] bg-slate-50 text-slate-900 text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustingProduct(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold cursor-pointer"
                  >
                    {isRtl ? 'اعتماد التسوية' : 'Apply Adjustment'}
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
