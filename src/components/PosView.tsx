import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Camera,
  X,
  UserPlus,
  Wallet,
  CreditCard,
  Clock,
  Calculator,
  CheckCircle2,
  Package,
  AlertTriangle,
  Receipt,
} from 'lucide-react';
import {
  BusinessProfile,
  Language,
  LineItem,
  Party,
  PaymentMethod,
  Product,
  SettlementMode,
  TransactionType,
} from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency } from '../utils/formatters';
import { getProductStockStatus, isProductLowOrOut } from '../utils/erpAnalytics';

interface PosViewProps {
  products: Product[];
  parties: Party[];
  profile: BusinessProfile;
  lang: Language;
  onCompleteSale: (txData: {
    partyId: string;
    useWalkIn?: boolean;
    walkInName?: string;
    targetPartyType?: 'CUSTOMER' | 'DISTRIBUTOR';
    type: TransactionType;
    settlementMode?: SettlementMode;
    items: LineItem[];
    subtotalBeforeTax?: number;
    discountAmount?: number;
    taxRate?: number;
    taxAmount?: number;
    totalAmount: number;
    paidAmount: number;
    remainingBalanceDelta: number;
    notes: string;
    paymentMethod: PaymentMethod;
    customerPhone?: string;
  }) => void;
  onAddParty: (party: Omit<Party, 'id' | 'currentBalance' | 'createdAt'>) => Party;
  onAddProduct: (product: Omit<Product, 'id'>) => Product;
  onOpenDailyClosing: () => void;
}

interface CartLine {
  id: string;
  productId?: string;
  name: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  availableStock?: number;
}

type StockFilter = 'all' | 'in-stock' | 'low-stock';

export const PosView: React.FC<PosViewProps> = ({
  products,
  parties,
  profile,
  lang,
  onCompleteSale,
  onAddParty,
  onAddProduct,
  onOpenDailyClosing,
}) => {
  const t = getTranslation(lang);
  const isRtl = lang === 'ar';
  const currency = profile.currency || 'SAR';

  // Catalog filters
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');

  // Cart state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [settlementMode, setSettlementMode] = useState<SettlementMode>('CASH');
  const [selectedPartyId, setSelectedPartyId] = useState<string>('__WALK_IN__');
  const [walkInName, setWalkInName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [cashTenderedInput, setCashTenderedInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [applyVat, setApplyVat] = useState<boolean>(Boolean(profile.isVatEnabled));
  const [notes, setNotes] = useState('');
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [stockHint, setStockHint] = useState<string | null>(null);

  // Mobile checkout drawer
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);

  // Quick Add Custom Item modal
  const [isCustomItemOpen, setIsCustomItemOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [saveCustomToCatalog, setSaveCustomToCatalog] = useState(false);

  // Inline Quick Add Customer
  const [isAddingCustomer, setIsAddingCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');

  // Barcode camera scanner
  const [isScanning, setIsScanning] = useState(false);
  const [hasBarcodeDetector, setHasBarcodeDetector] = useState(true);
  const [manualBarcode, setManualBarcode] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const namedCustomers = useMemo(
    () => parties.filter((p) => !p.isDeleted && !p.isSystemWalkIn && p.type === 'CUSTOMER'),
    [parties]
  );

  // Auto-switch party selection when settlement mode requires a named customer
  useEffect(() => {
    if (settlementMode !== 'CASH' && selectedPartyId === '__WALK_IN__') {
      setSelectedPartyId(namedCustomers[0]?.id || '');
    }
  }, [settlementMode, selectedPartyId, namedCustomers]);

  // Barcode scanner lifecycle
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
                      handleBarcodeDetected(barcodes[0].rawValue);
                      setIsScanning(false);
                      return;
                    }
                  } catch {
                    // Ignore transient frame decode error
                  }
                }
                animFrame = requestAnimationFrame(detect);
              };
              animFrame = requestAnimationFrame(detect);
            }
          }
        })
        .catch(() => {
          setErrorNotice(
            isRtl
              ? 'تعذر الوصول إلى الكاميرا لمسح الباركود'
              : 'Could not access camera for barcode scan'
          );
          setTimeout(() => setErrorNotice(null), 3500);
          setIsScanning(false);
        });
    }

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
      if (stream) {
        stream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [isScanning, isRtl]);

  const addProductToCart = (product: Product) => {
    setErrorNotice(null);
    const available = typeof product.stockQuantity === 'number' ? product.stockQuantity : undefined;

    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        const nextQty = Math.round((existing.quantity + 1) * 1000) / 1000;
        if (available !== undefined && nextQty > available) {
          setStockHint(
            isRtl
              ? `تنبيه: الكمية المطلوبة من "${product.name}" تتجاوز المتوفر في المخزون (${available})`
              : `Note: Requested qty for "${product.name}" exceeds available stock (${available})`
          );
          setTimeout(() => setStockHint(null), 3500);
        }
        return prev.map((c) =>
          c.id === existing.id ? { ...c, quantity: nextQty, availableStock: available } : c
        );
      }

      if (available !== undefined && available <= 0) {
        setStockHint(
          isRtl
            ? `تنبيه: الصنف "${product.name}" رصيده الحالي 0 في المخزون`
            : `Note: "${product.name}" currently has 0 units in stock`
        );
        setTimeout(() => setStockHint(null), 3500);
      }

      return [
        ...prev,
        {
          id: `cart-${product.id}`,
          productId: product.id,
          name: product.name,
          unit: product.unit || (isRtl ? 'قطعة' : 'Piece'),
          quantity: 1,
          unitPrice: Number(product.defaultSalePrice) || 0,
          availableStock: available,
        },
      ];
    });
  };

  const handleBarcodeDetected = (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    const match = products.find(
      (p) => p.barcode && p.barcode.trim().toLowerCase() === clean.toLowerCase()
    );
    if (match) {
      addProductToCart(match);
    } else {
      setSearch(clean);
      setErrorNotice(
        isRtl
          ? `لم يتم العثور على منتج بالباركود: ${clean}`
          : `No product matched barcode: ${clean}`
      );
      setTimeout(() => setErrorNotice(null), 3500);
    }
  };

  const updateCartItemQty = (id: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.id !== id));
      return;
    }
    const cleanQty = Math.round(nextQty * 1000) / 1000;
    setCart((prev) => prev.map((c) => (c.id === id ? { ...c, quantity: cleanQty } : c)));
  };

  const updateCartItemPrice = (id: string, nextPrice: number) => {
    const safePrice = Math.max(0, Number.isFinite(nextPrice) ? nextPrice : 0);
    setCart((prev) => prev.map((c) => (c.id === id ? { ...c, unitPrice: safePrice } : c)));
  };

  const removeCartItem = (id: string) => {
    setCart((prev) => prev.filter((c) => c.id !== id));
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    const price = Math.max(0, parseFloat(customPrice) || 0);
    const qty = Math.max(0.01, parseFloat(customQty) || 1);
    if (!trimmed) return;

    let createdProductId: string | undefined;
    if (saveCustomToCatalog) {
      const created = onAddProduct({
        name: trimmed,
        unit: isRtl ? 'قطعة' : 'Piece',
        defaultSalePrice: price,
        defaultCostPrice: 0,
        stockQuantity: 0,
        barcode: '',
      });
      createdProductId = created.id;
    }

    setCart((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        productId: createdProductId,
        name: trimmed,
        unit: isRtl ? 'قطعة' : 'Piece',
        quantity: qty,
        unitPrice: price,
      },
    ]);

    setCustomName('');
    setCustomPrice('');
    setCustomQty('1');
    setSaveCustomToCatalog(false);
    setIsCustomItemOpen(false);
  };

  const handleCreateQuickCustomer = () => {
    if (!newCustomerName.trim()) return;
    const created = onAddParty({
      type: 'CUSTOMER',
      name: newCustomerName.trim(),
      phone: newCustomerPhone.trim(),
      address: '',
      notes: '',
      openingBalance: 0,
    });
    setSelectedPartyId(created.id);
    setNewCustomerName('');
    setNewCustomerPhone('');
    setIsAddingCustomer(false);
  };

  // Filtered product grid
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const qty = Number(p.stockQuantity) || 0;
      if (stockFilter === 'in-stock' && qty <= 0) return false;
      if (stockFilter === 'low-stock' && !isProductLowOrOut(p)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.unit && p.unit.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
      );
    });
  }, [products, search, stockFilter]);

  const cartCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of cart) {
      if (line.productId) {
        map.set(line.productId, (map.get(line.productId) || 0) + line.quantity);
      }
    }
    return map;
  }, [cart]);

  // Totals math
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0),
    [cart]
  );
  const discountAmount = Math.min(subtotal, Math.max(0, parseFloat(discountInput) || 0));
  const taxableBase = Math.max(0, subtotal - discountAmount);
  const vatRate = applyVat ? Number(profile.defaultTaxRate ?? 15) : 0;
  const taxAmount = Math.round(taxableBase * (vatRate / 100) * 100) / 100;
  const grandTotal = Math.round((taxableBase + taxAmount) * 100) / 100;

  const totalItemsQty = useMemo(
    () => Math.round(cart.reduce((s, item) => s + item.quantity, 0) * 1000) / 1000,
    [cart]
  );

  const effectivePaidAmount = useMemo(() => {
    if (settlementMode === 'CASH') return grandTotal;
    if (settlementMode === 'CREDIT') return 0;
    const raw = parseFloat(paidAmountInput) || 0;
    return Math.min(grandTotal, Math.max(0, Math.round(raw * 100) / 100));
  }, [settlementMode, grandTotal, paidAmountInput]);

  const remainingDebt = Math.max(0, Math.round((grandTotal - effectivePaidAmount) * 100) / 100);
  const cashTendered = Math.max(0, parseFloat(cashTenderedInput) || 0);
  const changeDue =
    settlementMode === 'CASH' && paymentMethod === 'CASH' && cashTendered >= grandTotal
      ? Math.round((cashTendered - grandTotal) * 100) / 100
      : 0;

  const handleCheckout = () => {
    setErrorNotice(null);
    if (cart.length === 0) {
      setErrorNotice(isRtl ? 'أضف منتجاً واحداً على الأقل لإتمام البيع' : 'Add at least one item to complete the sale');
      return;
    }

    const isWalkIn = settlementMode === 'CASH' && selectedPartyId === '__WALK_IN__';
    if (!isWalkIn && !selectedPartyId) {
      setErrorNotice(
        isRtl
          ? 'يرجى اختيار عميل مسجل للفواتير الآجلة أو الدفع الجزئي'
          : 'Please select a registered customer for partial or credit sales'
      );
      return;
    }

    if (settlementMode === 'PARTIAL' && (effectivePaidAmount <= 0 || effectivePaidAmount >= grandTotal)) {
      setErrorNotice(
        isRtl
          ? 'في الدفع الجزئي، أدخل مبلغاً مدفوعاً أكبر من 0 وأقل من الإجمالي'
          : 'For partial payment, enter a paid amount greater than 0 and less than total'
      );
      return;
    }

    const txType: TransactionType = settlementMode === 'CASH' ? 'SALE_CASH' : 'SALE_CREDIT';

    const items: LineItem[] = cart.map((line) => ({
      productId: line.productId,
      name: line.name,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      subtotal: Math.round(line.quantity * line.unitPrice * 100) / 100,
    }));

    onCompleteSale({
      partyId: isWalkIn ? '__WALK_IN__' : selectedPartyId,
      useWalkIn: isWalkIn,
      walkInName: isWalkIn && walkInName.trim() ? walkInName.trim() : undefined,
      targetPartyType: 'CUSTOMER',
      type: txType,
      settlementMode,
      items,
      subtotalBeforeTax: Math.round(subtotal * 100) / 100,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      taxRate: applyVat ? vatRate : 0,
      taxAmount: applyVat ? taxAmount : 0,
      totalAmount: grandTotal,
      paidAmount: effectivePaidAmount,
      remainingBalanceDelta: remainingDebt,
      notes: notes.trim(),
      paymentMethod,
      customerPhone: customerPhone.trim() || undefined,
    });

    // Reset POS cart for the next customer immediately
    setCart([]);
    setDiscountInput('');
    setPaidAmountInput('');
    setCashTenderedInput('');
    setWalkInName('');
    setCustomerPhone('');
    setNotes('');
    setSettlementMode('CASH');
    setSelectedPartyId('__WALK_IN__');
    setIsMobileCartOpen(false);
  };

  // Shared Cart & Checkout Panel (rendered in desktop right column & mobile slide-up sheet)
  const renderCartCheckoutPanel = (isSheet = false) => (
    <div className={`flex flex-col ${isSheet ? 'h-full' : ''}`}>
      {/* Cart Header */}
      <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 truncate">{t.posCart}</h2>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              {cart.length} {t.items} · {totalItemsQty} {t.stockQuantityShort}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              {t.posClearCart}
            </button>
          )}
          {isSheet && (
            <button
              type="button"
              onClick={() => setIsMobileCartOpen(false)}
              aria-label={t.close}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Cart Items Scroll Area */}
      <div className={`${isSheet ? 'flex-1 overflow-y-auto' : 'max-h-[290px] overflow-y-auto'} divide-y divide-slate-100 px-4`}>
        {cart.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <p className="text-xs text-slate-500 max-w-[220px] mx-auto leading-relaxed">
              {t.posEmptyCart}
            </p>
          </div>
        ) : (
          cart.map((line) => {
            const lineTotal = Math.round(line.quantity * line.unitPrice * 100) / 100;
            const exceedsStock =
              line.availableStock !== undefined && line.quantity > line.availableStock;
            return (
              <div key={line.id} className="py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900 truncate">{line.name}</div>
                    {exceedsStock && (
                      <div className="text-[11px] text-amber-700 font-medium mt-0.5">
                        {isRtl
                          ? `المتوفر بالمخزون: ${line.availableStock}`
                          : `Available stock: ${line.availableStock}`}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-bold font-mono tabular-nums text-slate-900">
                      {formatCurrency(lineTotal, currency, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeCartItem(line.id)}
                      aria-label={isRtl ? 'حذف من السلة' : 'Remove item'}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {/* Qty Stepper */}
                  <div className="inline-flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => updateCartItemQty(line.id, line.quantity - 1)}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-slate-600 hover:bg-white transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      value={line.quantity}
                      onChange={(e) => updateCartItemQty(line.id, parseFloat(e.target.value) || 0)}
                      aria-label={t.quantity}
                      className="w-12 bg-transparent text-center text-xs font-bold font-mono tabular-nums text-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => updateCartItemQty(line.id, line.quantity + 1)}
                      className="w-7 h-7 rounded-md flex items-center justify-center text-cyan-700 hover:bg-white transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Editable Unit Price */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400">{t.unitPrice}:</span>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={line.unitPrice}
                      onChange={(e) =>
                        updateCartItemPrice(line.id, parseFloat(e.target.value) || 0)
                      }
                      className="w-20 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-end text-xs font-mono tabular-nums font-semibold text-slate-800 focus:bg-white focus:outline-none focus:border-cyan-600"
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Checkout Settlement Controls */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3.5 shrink-0">
        {/* Settlement Mode Segmented Control */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setSettlementMode('CASH')}
            className={`min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              settlementMode === 'CASH'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 shrink-0" />
            <span>{isRtl ? 'نقدي' : 'Cash'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSettlementMode('PARTIAL')}
            className={`min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              settlementMode === 'PARTIAL'
                ? 'bg-amber-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>{isRtl ? 'جزئي' : 'Partial'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSettlementMode('CREDIT')}
            className={`min-h-[36px] px-2 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
              settlementMode === 'CREDIT'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>{isRtl ? 'آجل' : 'Credit'}</span>
          </button>
        </div>

        {/* Customer Picker */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold text-slate-600">
              {isRtl ? 'العميل' : 'Customer'}
              {settlementMode !== 'CASH' && <span className="text-rose-500 ms-0.5">*</span>}
            </label>
            <button
              type="button"
              onClick={() => setIsAddingCustomer((v) => !v)}
              className="text-[11px] font-bold text-cyan-700 hover:text-cyan-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <UserPlus className="w-3 h-3" />
              <span>{isRtl ? '+ عميل جديد' : '+ New Customer'}</span>
            </button>
          </div>

          {isAddingCustomer ? (
            <div className="p-2.5 bg-white border border-cyan-200 rounded-xl space-y-2">
              <input
                type="text"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                placeholder={isRtl ? 'اسم العميل الجديد' : 'New customer name'}
                className="w-full min-h-[38px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs focus:bg-white focus:outline-none focus:border-cyan-600"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="tel"
                  value={newCustomerPhone}
                  onChange={(e) => setNewCustomerPhone(e.target.value)}
                  placeholder={isRtl ? 'رقم الجوال (اختياري)' : 'Phone (optional)'}
                  className="flex-1 min-h-[38px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 text-xs font-mono focus:bg-white focus:outline-none focus:border-cyan-600"
                />
                <button
                  type="button"
                  onClick={handleCreateQuickCustomer}
                  className="min-h-[38px] px-3 rounded-lg bg-cyan-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isRtl ? 'حفظ' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddingCustomer(false)}
                  className="min-h-[38px] px-2.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                >
                  {t.cancel}
                </button>
              </div>
            </div>
          ) : (
            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="w-full min-h-[40px] bg-white border border-slate-200 rounded-xl px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-600"
            >
              {settlementMode === 'CASH' && (
                <option value="__WALK_IN__">
                  {isRtl ? 'عميل نقدي مباشر (كاش)' : 'Walk-in Cash Customer'}
                </option>
              )}
              {settlementMode !== 'CASH' && namedCustomers.length === 0 && (
                <option value="">{isRtl ? '— أضف عميلاً أولاً —' : '— Add a customer first —'}</option>
              )}
              {namedCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.currentBalance > 0
                    ? ` (${isRtl ? 'عليه' : 'Bal'}: ${formatCurrency(c.currentBalance, currency, lang)})`
                    : ''}
                </option>
              ))}
            </select>
          )}

          {/* Optional Walk-in Receipt Name */}
          {settlementMode === 'CASH' && selectedPartyId === '__WALK_IN__' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder={isRtl ? 'اسم العميل للفاتورة (اختياري)' : 'Receipt name (optional)'}
                className="min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs focus:outline-none focus:border-cyan-600"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder={isRtl ? 'جوال واتساب (اختياري)' : 'WhatsApp phone (opt)'}
                className="min-h-[36px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-mono focus:outline-none focus:border-cyan-600"
              />
            </div>
          )}
        </div>

        {/* Discount, VAT & Payment Method Row */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              {isRtl ? 'الخصم' : 'Discount'}
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[38px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-mono tabular-nums focus:outline-none focus:border-cyan-600"
            />
          </div>

          {settlementMode !== 'CREDIT' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                {t.paymentMethod}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full min-h-[38px] bg-white border border-slate-200 rounded-lg px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-600"
              >
                <option value="CASH">{t.cash}</option>
                <option value="BANK_TRANSFER">{t.bankTransfer}</option>
                <option value="CHEQUE">{t.cheque}</option>
              </select>
            </div>
          ) : (
            <div className="flex items-end">
              <label className="w-full min-h-[38px] px-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2 cursor-pointer">
                <span className="text-xs font-semibold text-slate-700">
                  {isRtl ? `ضريبة ${profile.defaultTaxRate ?? 15}%` : `VAT ${profile.defaultTaxRate ?? 15}%`}
                </span>
                <input
                  type="checkbox"
                  checked={applyVat}
                  onChange={(e) => setApplyVat(e.target.checked)}
                  className="accent-cyan-700 w-4 h-4"
                />
              </label>
            </div>
          )}
        </div>

        {/* VAT toggle (when not Credit) */}
        {settlementMode !== 'CREDIT' && (
          <label className="flex items-center justify-between text-xs text-slate-600 cursor-pointer">
            <span>
              {isRtl
                ? `تطبيق ضريبة القيمة المضافة (${profile.defaultTaxRate ?? 15}%)`
                : `Apply VAT (${profile.defaultTaxRate ?? 15}%)`}
            </span>
            <input
              type="checkbox"
              checked={applyVat}
              onChange={(e) => setApplyVat(e.target.checked)}
              className="accent-cyan-700 w-4 h-4"
            />
          </label>
        )}

        {/* Partial Paid Input OR Cash Tendered + Change Calculator */}
        {settlementMode === 'PARTIAL' && (
          <div className="p-2.5 bg-amber-50/80 border border-amber-200 rounded-xl space-y-1.5">
            <label className="block text-[11px] font-bold text-amber-900">
              {isRtl ? 'المبلغ المدفوع الآن' : 'Amount Paid Now'}
            </label>
            <input
              type="number"
              min="0"
              max={grandTotal}
              step="any"
              value={paidAmountInput}
              onChange={(e) => setPaidAmountInput(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[38px] bg-white border border-amber-300 rounded-lg px-3 text-sm font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:border-amber-600"
            />
            <div className="flex items-center justify-between text-[11px] text-amber-900">
              <span>{isRtl ? 'المتبقي آجل على العميل:' : 'Remaining on credit:'}</span>
              <strong className="font-mono tabular-nums">
                {formatCurrency(remainingDebt, currency, lang)}
              </strong>
            </div>
          </div>
        )}

        {settlementMode === 'CASH' && paymentMethod === 'CASH' && grandTotal > 0 && (
          <div className="p-2.5 bg-white border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-slate-600">
                {t.posCashTendered}
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCashTenderedInput(grandTotal.toString())}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
                >
                  {isRtl ? 'مطابق' : 'Exact'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCashTenderedInput((Math.ceil(grandTotal / 50) * 50).toString())
                  }
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-mono font-bold text-slate-700 cursor-pointer"
                >
                  50+
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCashTenderedInput((Math.ceil(grandTotal / 100) * 100).toString())
                  }
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-mono font-bold text-slate-700 cursor-pointer"
                >
                  100+
                </button>
              </div>
            </div>
            <input
              type="number"
              min="0"
              step="any"
              value={cashTenderedInput}
              onChange={(e) => setCashTenderedInput(e.target.value)}
              placeholder={grandTotal.toFixed(2)}
              className="w-full min-h-[38px] bg-slate-50 border border-slate-200 rounded-lg px-3 text-sm font-bold font-mono tabular-nums text-slate-900 focus:bg-white focus:outline-none focus:border-cyan-600"
            />
            {cashTendered > 0 && (
              <div className="flex items-center justify-between text-xs pt-0.5">
                <span className="text-slate-600 font-medium">{t.posChangeDue}:</span>
                <span
                  className={`font-bold font-mono tabular-nums ${
                    cashTendered >= grandTotal ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {cashTendered >= grandTotal
                    ? formatCurrency(changeDue, currency, lang)
                    : isRtl
                    ? `ناقص ${formatCurrency(grandTotal - cashTendered, currency, lang)}`
                    : `Short ${formatCurrency(grandTotal - cashTendered, currency, lang)}`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Totals Summary */}
        <div className="pt-2 border-t border-slate-200 space-y-1 text-xs">
          {discountAmount > 0 && (
            <div className="flex items-center justify-between text-slate-500">
              <span>{isRtl ? 'الخصم' : 'Discount'}</span>
              <span className="font-mono tabular-nums text-rose-600">
                -{formatCurrency(discountAmount, currency, lang)}
              </span>
            </div>
          )}
          {applyVat && taxAmount > 0 && (
            <div className="flex items-center justify-between text-slate-500">
              <span>{isRtl ? `الضريبة (${vatRate}%)` : `VAT (${vatRate}%)`}</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(taxAmount, currency, lang)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between pt-1">
            <span className="text-sm font-bold text-slate-900">
              {isRtl ? 'الإجمالي' : 'Total'}
            </span>
            <span className="text-lg font-bold font-mono tabular-nums text-cyan-800">
              {formatCurrency(grandTotal, currency, lang)}
            </span>
          </div>
        </div>

        {errorNotice && (
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorNotice}</span>
          </div>
        )}

        <button
          type="button"
          id="btn-pos-complete-sale"
          onClick={handleCheckout}
          disabled={cart.length === 0}
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] disabled:opacity-45 text-white text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{t.posCompleteSale}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      id="pos-sales-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 pb-28 lg:pb-8 space-y-4"
    >
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.posTitle}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">{t.posSubtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCustomItemOpen(true)}
            className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 text-cyan-700 shrink-0" />
            <span>{t.posAddCustomItem}</span>
          </button>

          <button
            type="button"
            onClick={onOpenDailyClosing}
            className="flex-1 sm:flex-initial min-h-[42px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Calculator className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{t.dailyCashClosing}</span>
          </button>
        </div>
      </div>

      {stockHint && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{stockHint}</span>
          </div>
          <button
            type="button"
            onClick={() => setStockHint(null)}
            className="text-amber-700 font-bold px-1.5"
          >
            ×
          </button>
        </div>
      )}

      {/* Main Split Workspace: Catalog (7 cols) + Sticky Cart (5 cols on lg+) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Product Selection Workspace */}
        <section className="lg:col-span-7 space-y-3.5">
          {/* Search, Barcode Scan & Stock Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && search.trim()) {
                      const exactBarcode = products.find(
                        (p) =>
                          p.barcode &&
                          p.barcode.trim().toLowerCase() === search.trim().toLowerCase()
                      );
                      if (exactBarcode) {
                        e.preventDefault();
                        addProductToCart(exactBarcode);
                        setSearch('');
                      }
                    }
                  }}
                  placeholder={
                    isRtl
                      ? 'ابحث بالاسم أو امسح الباركود للإضافة السريعة...'
                      : 'Search product or scan barcode to add...'
                  }
                  className="w-full min-h-[44px] bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl ps-10 pe-9 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label={t.clearSearch}
                    className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsScanning(true)}
                title={isRtl ? 'مسح باركود بالكاميرا' : 'Scan barcode'}
                aria-label={isRtl ? 'مسح باركود بالكاميرا' : 'Scan barcode'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white hover:bg-slate-50 text-cyan-700 rounded-xl border border-slate-200 shrink-0 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl shrink-0">
              {(
                [
                  { id: 'all', label: isRtl ? 'الكل' : 'All' },
                  { id: 'in-stock', label: t.inStock },
                  { id: 'low-stock', label: t.lowStock },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStockFilter(tab.id)}
                  className={`flex-1 sm:flex-initial min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    stockFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Products Grid */}
          {filteredProducts.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-slate-200/80 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Package className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-800">
                  {products.length === 0
                    ? isRtl
                      ? 'لا توجد منتجات في الكتالوج بعد'
                      : 'No products in catalog yet'
                    : isRtl
                    ? 'لا توجد منتجات مطابقة للتصفية'
                    : 'No matching products'}
                </h2>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {isRtl
                    ? 'يمكنك إضافة أصنافك من صفحة المنتجات أو استخدام زر "إضافة صنف حر" للبيع الفوري.'
                    : 'Add items from the Products tab or tap "Add Custom Item" for instant billing.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCustomItemOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.posAddCustomItem}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {filteredProducts.map((product) => {
                const qty = Number(product.stockQuantity) || 0;
                const inCartQty = cartCountMap.get(product.id) || 0;
                const stockStatus = getProductStockStatus(product);
                const stockTone =
                  stockStatus === 'OUT'
                    ? 'text-rose-600'
                    : stockStatus === 'LOW'
                    ? 'text-amber-700'
                    : 'text-slate-500';

                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addProductToCart(product)}
                    className={`relative text-start p-3.5 rounded-2xl border transition-all active:scale-[0.98] flex flex-col justify-between gap-2.5 min-h-[116px] cursor-pointer ${
                      inCartQty > 0
                        ? 'bg-cyan-50/40 border-cyan-600 ring-1 ring-cyan-600/20'
                        : 'bg-white border-slate-200/80 hover:border-cyan-400 hover:bg-slate-50/40'
                    }`}
                  >
                    {inCartQty > 0 && (
                      <span className="absolute top-2.5 end-2.5 min-w-[24px] h-6 px-1.5 rounded-lg bg-cyan-700 text-white text-[11px] font-bold font-mono tabular-nums flex items-center justify-center">
                        ×{inCartQty}
                      </span>
                    )}

                    <div className="pe-7">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                        {product.name}
                      </h3>
                      <div className="mt-1 text-[11px] text-slate-400 truncate">
                        {product.unit || (isRtl ? 'قطعة' : 'Piece')}
                      </div>
                    </div>

                    <div className="flex items-end justify-between gap-2 pt-1 border-t border-slate-100">
                      <span className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                        {formatCurrency(product.defaultSalePrice, currency, lang)}
                      </span>
                      <span className={`text-[11px] font-mono tabular-nums font-semibold ${stockTone}`}>
                        {qty <= 0
                          ? isRtl
                            ? 'نفذ (0)'
                            : 'Out (0)'
                          : `${t.stockQuantityShort}: ${qty}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop Sticky Cart & Checkout Panel (lg+) */}
        <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-5 bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
          {renderCartCheckoutPanel(false)}
        </aside>
      </div>

      {/* Mobile Floating Sticky Cart Checkout Bar (< lg) */}
      <div className="lg:hidden fixed inset-x-3 bottom-[calc(4.45rem+env(safe-area-inset-bottom,0px))] z-20">
        <button
          type="button"
          id="btn-pos-open-mobile-cart"
          onClick={() => setIsMobileCartOpen(true)}
          className="w-full min-h-[52px] px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-[0.99] text-white shadow-xl flex items-center justify-between gap-3 transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 rounded-xl bg-cyan-600 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4 text-white" />
              {cart.length > 0 && (
                <span className="absolute -top-1 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold font-mono tabular-nums flex items-center justify-center">
                  {cart.length}
                </span>
              )}
            </div>
            <div className="text-start min-w-0">
              <div className="text-xs font-bold truncate">
                {cart.length > 0
                  ? `${t.posCart} (${totalItemsQty})`
                  : isRtl
                  ? 'السلة فارغة — اختر المنتجات'
                  : 'Cart empty — tap items'}
              </div>
              <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                {formatCurrency(grandTotal, currency, lang)}
              </div>
            </div>
          </div>

          <span className="px-3 py-1.5 rounded-xl bg-cyan-600 text-white text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5">
            <Receipt className="w-3.5 h-3.5" />
            <span>{isRtl ? 'إتمام البيع' : 'Checkout'}</span>
          </span>
        </button>
      </div>

      {/* Mobile Checkout Slide-Up Sheet (< lg) */}
      {isMobileCartOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsMobileCartOpen(false);
          }}
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end justify-center safe-bottom-sheet-backdrop"
        >
          <div className="w-full max-w-lg bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl safe-bottom-sheet h-[88dvh] flex flex-col overflow-hidden">
            {renderCartCheckoutPanel(true)}
          </div>
        </div>
      )}

      {/* Quick Add Custom Item Modal */}
      {isCustomItemOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCustomItemOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center safe-bottom-sheet-backdrop sm:p-4"
        >
          <div className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xl safe-bottom-sheet">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">{t.posAddCustomItem}</h2>
              <button
                type="button"
                onClick={() => setIsCustomItemOpen(false)}
                aria-label={t.close}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustomItem} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.productName} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder={isRtl ? 'اسم الصنف أو الخدمة...' : 'Item or service name...'}
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm sm:text-xs focus:bg-white focus:outline-none focus:border-cyan-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.quantity}
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm sm:text-xs font-mono tabular-nums focus:bg-white focus:outline-none focus:border-cyan-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.salePriceCol}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm sm:text-xs font-mono tabular-nums focus:bg-white focus:outline-none focus:border-cyan-600"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveCustomToCatalog}
                  onChange={(e) => setSaveCustomToCatalog(e.target.checked)}
                  className="accent-cyan-700 w-4 h-4"
                />
                <span>{t.saveToCatalog}</span>
              </label>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCustomItemOpen(false)}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold cursor-pointer"
                >
                  {isRtl ? 'إضافة للسلة' : 'Add to Cart'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode Camera Scanner Overlay */}
      {isScanning && (
        <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4">
          <div className="w-full max-w-sm bg-slate-900 rounded-2xl p-5 space-y-4 border border-slate-800 text-center shadow-2xl">
            <div className="flex items-center justify-between text-white border-b border-slate-800 pb-2">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-cyan-400" />
                <span>{isRtl ? 'مسح باركود للبيع السريع' : 'Scan Barcode to Add'}</span>
              </span>
              <button
                type="button"
                onClick={() => setIsScanning(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-black border-2 border-cyan-500/50 flex items-center justify-center">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500 pointer-events-none" />
            </div>

            {!hasBarcodeDetector && (
              <div className="p-3 bg-amber-500/15 border border-amber-500/30 rounded-xl text-start space-y-2">
                <p className="text-xs text-amber-300 font-bold">
                  {isRtl
                    ? 'أدخل رقم الباركود يدوياً لإضافته مباشرة إلى السلة'
                    : 'Enter barcode digits to add directly to cart'}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={manualBarcode}
                    onChange={(e) => setManualBarcode(e.target.value)}
                    placeholder="628..."
                    className="flex-1 bg-slate-800 text-white font-mono text-xs rounded-xl px-3 py-2 min-h-[44px] border border-slate-700 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (manualBarcode.trim()) {
                        handleBarcodeDetected(manualBarcode.trim());
                        setManualBarcode('');
                        setIsScanning(false);
                      }
                    }}
                    className="min-h-[44px] px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-xl"
                  >
                    {isRtl ? 'إضافة' : 'Add'}
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setIsScanning(false)}
              className="w-full min-h-[44px] rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold hover:bg-slate-700"
            >
              {t.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
