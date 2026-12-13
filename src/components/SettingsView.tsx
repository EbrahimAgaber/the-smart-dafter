import React, { useState, useRef, useEffect } from 'react';
import {
  Building2,
  Globe,
  Database,
  Download,
  Upload,
  RotateCcw,
  Check,
  AlertCircle,
  Save,
  Share2,
  Copy,
  QrCode,
  Store,
  ShieldCheck,
  ShieldAlert,
  KeyRound,
  RefreshCw,
  MessageSquare,
  Activity,
  Zap,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  Cloud,
  CloudUpload,
  CloudDownload,
  FileSpreadsheet,
} from 'lucide-react';
import { BusinessProfile, Language, CloudSyncStatus } from '../types';
import { getTranslation } from '../i18n/translations';
import { compressImageFile } from '../utils/imageCompressor';
import { getLicenseStatus } from '../utils/licenseManager';
import { openExternalUrl } from '../utils/formatters';
import { SQLiteLedgerStore, StorageHealthStatus, StorageDiagnosticResult } from '../db/sqliteStorage';
import { cloudSyncManager } from '../db/cloudSyncManager';

interface SettingsViewProps {
  profile: BusinessProfile;
  lang: Language;
  onUpdateProfile: (updates: Partial<BusinessProfile>) => void;
  onToggleLang: () => void;
  onExportBackup: () => void;
  onImportBackup: (jsonString: string) => boolean;
  onResetDemoData: () => void;
  onOpenPhonePairing?: () => void;
  onOpenStoreSetup?: () => void;
  onOpenSecurityGuard?: () => void;
  onOpenKeyGenerator?: () => void;
  onOpenCsvImportExport?: () => void;
}

type SettingsSection = 'profile' | 'data' | 'system';

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  lang,
  onUpdateProfile,
  onToggleLang,
  onExportBackup,
  onImportBackup,
  onResetDemoData,
  onOpenPhonePairing,
  onOpenStoreSetup,
  onOpenSecurityGuard,
  onOpenKeyGenerator,
  onOpenCsvImportExport,
}) => {
  const t = getTranslation(lang);
  const isRtl = lang === 'ar';

  const [activeSection, setActiveSection] = useState<SettingsSection>('profile');

  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [taxNumber, setTaxNumber] = useState(profile.taxNumber);
  const [isVatEnabled, setIsVatEnabled] = useState(profile.isVatEnabled ?? true);
  const [defaultTaxRate, setDefaultTaxRate] = useState(profile.defaultTaxRate ?? 15);
  const [bankName, setBankName] = useState(profile.bankName);
  const [iban, setIban] = useState(profile.iban);
  const [currency, setCurrency] = useState(profile.currency || 'SAR');
  const [invoiceFooterNote, setInvoiceFooterNote] = useState(profile.invoiceFooterNote);
  const [logoBase64, setLogoBase64] = useState(profile.logoBase64);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [importStatus, setImportStatus] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSyncKey, setCopiedSyncKey] = useState(false);
  const [confirmFactoryReset, setConfirmFactoryReset] = useState(false);
  const [devTapCount, setDevTapCount] = useState(0);

  // Storage Health Audit and Diagnostics
  const store = SQLiteLedgerStore.getInstance();
  const [storageHealth, setStorageHealth] = useState<StorageHealthStatus>(() => store.getStorageHealth());
  const [isDiagnosticsRunning, setIsDiagnosticsRunning] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState<StorageDiagnosticResult | null>(null);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  useEffect(() => {
    store.refreshStorageHealth().then(setStorageHealth);
    const unsubscribe = store.subscribe(() => {
      setStorageHealth(store.getStorageHealth());
    });
    return unsubscribe;
  }, [store]);

  const handleRunDiagnostics = async () => {
    setIsDiagnosticsRunning(true);
    try {
      const res = await store.runStorageDiagnostics();
      setDiagnosticResult(res);
      setShowDiagnostics(true);
      setStorageHealth(store.getStorageHealth());
    } finally {
      setIsDiagnosticsRunning(false);
    }
  };

  const handleRetrySync = async () => {
    setIsRetryingSync(true);
    try {
      await store.forceSyncToIndexedDB();
      const updated = await store.refreshStorageHealth();
      setStorageHealth(updated);
    } finally {
      setIsRetryingSync(false);
    }
  };

  // Cloud Sync state
  const [cloudSyncConfig, setCloudSyncConfig] = useState(cloudSyncManager.getConfig());
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(cloudSyncManager.getStatus());
  const [targetSyncKeyInput, setTargetSyncKeyInput] = useState('');
  const [cloudSyncFeedback, setCloudSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    const unsub = cloudSyncManager.subscribe((status) => {
      setCloudSyncStatus(status);
      setCloudSyncConfig(cloudSyncManager.getConfig());
    });
    return unsub;
  }, []);

  const handleToggleCloudSync = (enabled: boolean) => {
    cloudSyncManager.saveConfig({ enabled });
  };

  const handleManualCloudSync = async () => {
    setCloudSyncFeedback(null);
    const res = await cloudSyncManager.syncNow('MANUAL');
    setCloudSyncFeedback(res.message);
    setTimeout(() => setCloudSyncFeedback(null), 4000);
  };

  const handlePullCloudBackup = async () => {
    const keyToUse = targetSyncKeyInput.trim() || cloudSyncConfig.syncKey;
    if (!keyToUse) return;
    setCloudSyncFeedback(null);
    const res = await cloudSyncManager.pullAndRestore(keyToUse);
    setCloudSyncFeedback(res.message);
    setTimeout(() => setCloudSyncFeedback(null), 5000);
  };

  const handleRegenerateSyncKey = () => {
    const newKey = cloudSyncManager.generateNewSyncKey();
    cloudSyncManager.saveConfig({ syncKey: newKey });
  };

  const handleVersionTap = () => {
    const next = devTapCount + 1;
    if (next >= 5) {
      setDevTapCount(0);
      onOpenKeyGenerator?.();
    } else {
      setDevTapCount(next);
      setTimeout(() => setDevTapCount(0), 3000);
    }
  };

  const [isSyncingUpdates, setIsSyncingUpdates] = useState(false);

  const handleForceSyncUpdates = async () => {
    setIsSyncingUpdates(true);
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update();
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch (e) {
      console.warn('Update check error', e);
    }
    window.location.reload();
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  const handleShareBeta = async () => {
    const url = window.location.href.split('?')[0];
    const shareTitle = 'الدفتر الذكي - Daftar Smart';
    const shareText = isRtl
      ? 'تطبيق الدفتر الذكي لإدارة الفواتير والديون ونقاط البيع السريعة: '
      : 'Daftar Smart app for POS, credit ledger, invoices, and thermal receipts: ';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url });
        return;
      } catch (e: any) {
        if (e?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${url}`);
    } catch {}
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };

  const handleShareWhatsAppBeta = () => {
    const url = window.location.href.split('?')[0];
    const shareText = isRtl
      ? 'تطبيق الدفتر الذكي لإدارة الفواتير والديون ونقاط البيع السريعة: '
      : 'Daftar Smart app for POS, credit ledger, invoices, and thermal receipts: ';
    const waUrl = `https://wa.me/?text=${encodeURIComponent(shareText + '\n' + url)}`;
    openExternalUrl(waUrl);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      name: name.trim(),
      phone: phone.trim(),
      taxNumber: taxNumber.trim(),
      isVatEnabled,
      defaultTaxRate: Number(defaultTaxRate) || 15,
      bankName: bankName.trim(),
      iban: iban.trim(),
      currency,
      invoiceFooterNote: invoiceFooterNote.trim(),
      logoBase64,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 400, 0.85);
      setLogoBase64(compressed);
    } catch {
      const reader = new FileReader();
      reader.onload = () => setLogoBase64(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleBackupFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = reader.result as string;
      const success = onImportBackup(content);
      setImportStatus(
        success
          ? isRtl
            ? 'تم استيراد النسخة الاحتياطية بنجاح!'
            : 'Backup imported successfully!'
          : isRtl
          ? 'خطأ في تنسيق ملف النسخة الاحتياطية'
          : 'Invalid backup file format'
      );
      setTimeout(() => setImportStatus(''), 4000);
    };
    reader.readAsText(file);
  };

  const licStatus = getLicenseStatus();

  return (
    <div
      id="settings-view"
      className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6"
    >
      {/* Header & Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.settingsTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t.businessProfile}</p>
        </div>

        {/* Clean 3-Tab Settings Navigation */}
        <div className="grid grid-cols-3 p-1 bg-slate-200/70 rounded-xl sm:w-auto shrink-0">
          {(
            [
              ['profile', isRtl ? 'المنشأة واللغة' : 'Profile'],
              ['data', isRtl ? 'النسخ والمزامنة' : 'Data & Sync'],
              ['system', isRtl ? 'النظام والترخيص' : 'System'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveSection(key)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeSection === key
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {savedSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{t.settingsSaved}</span>
        </div>
      )}

      {importStatus && (
        <div className="p-3.5 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-900 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-cyan-700 shrink-0" />
          <span>{importStatus}</span>
        </div>
      )}

      {/* TAB 1: BUSINESS PROFILE & LANGUAGE */}
      {activeSection === 'profile' && (
        <div className="space-y-5">
          {/* Language & Currency Card */}
          <section className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-3">
              <Globe className="w-4 h-4 text-cyan-700" />
              <span>
                {t.language} & {t.currency}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.language}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      if (lang !== 'ar') onToggleLang();
                    }}
                    className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      lang === 'ar'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    العربية
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (lang !== 'en') onToggleLang();
                    }}
                    className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      lang === 'en'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.currency}
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="w-full min-h-[48px] bg-slate-50 text-slate-900 text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:bg-white focus:outline-none focus:border-cyan-600 font-semibold"
                >
                  <option value="SAR">SAR - ريال سعودي</option>
                  <option value="EGP">EGP - جنيه مصري</option>
                  <option value="AED">AED - درهم إماراتي</option>
                  <option value="KWD">KWD - دينار كويتي</option>
                  <option value="USD">USD - US Dollar ($)</option>
                  <option value="EUR">EUR - Euro (€)</option>
                </select>
              </div>
            </div>
          </section>

          {/* Business Profile Form */}
          <form onSubmit={handleSaveProfile}>
            <section className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-5">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-3">
                <Building2 className="w-4 h-4 text-cyan-700" />
                <span>{t.businessProfile}</span>
              </div>

              {/* Logo Upload */}
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                  {logoBase64 ? (
                    <img src={logoBase64} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <Building2 className="w-6 h-6 text-slate-400" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleLogoUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      {t.uploadLogo}
                    </button>
                    {logoBase64 && (
                      <button
                        type="button"
                        onClick={() => setLogoBase64('')}
                        className="min-h-[40px] px-3 py-2 text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        {isRtl ? 'حذف الشعار' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.businessName} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.businessPhone}
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs font-mono rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.taxNumber}
                  </label>
                  <input
                    type="text"
                    value={taxNumber}
                    onChange={(e) => setTaxNumber(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs font-mono rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.bankName}
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.iban}
                  </label>
                  <input
                    type="text"
                    value={iban}
                    onChange={(e) => setIban(e.target.value)}
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs font-mono rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                  />
                </div>
              </div>

              {/* VAT Toggle */}
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-slate-800 block">
                    {isRtl ? 'تفعيل ضريبة القيمة المضافة (ZATCA)' : 'Enable Value Added Tax (VAT)'}
                  </span>
                  <span className="text-xs text-slate-500">
                    {isRtl
                      ? 'احتساب الضريبة وإصدار رمز QR المعتمد على الفواتير'
                      : 'Compute VAT and render compliant QR codes'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={defaultTaxRate}
                    onChange={(e) => setDefaultTaxRate(Number(e.target.value))}
                    disabled={!isVatEnabled}
                    className="w-16 min-h-[38px] bg-white text-slate-900 text-xs text-center font-bold font-mono rounded-lg px-2 py-1 border border-slate-200 disabled:opacity-50"
                  />
                  <span className="text-xs font-bold text-slate-500">%</span>
                  <div dir="ltr" className="inline-flex items-center min-w-[44px] min-h-[44px] justify-center">
                    <button
                      type="button"
                      dir="ltr"
                      onClick={() => setIsVatEnabled(!isVatEnabled)}
                      aria-label={isRtl ? 'تفعيل ضريبة القيمة المضافة' : 'Toggle VAT'}
                      className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer ${
                        isVatEnabled ? 'bg-cyan-700' : 'bg-slate-300'
                      }`}
                    >
                      <div
                        className={`w-5 h-5 rounded-full bg-white transition-transform ${
                          isVatEnabled ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.invoiceFooter}
                </label>
                <textarea
                  rows={2}
                  value={invoiceFooterNote}
                  onChange={(e) => setInvoiceFooterNote(e.target.value)}
                  className="w-full bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 resize-none"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white font-bold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{t.saveSettings}</span>
                </button>
              </div>
            </section>
          </form>
        </div>
      )}

      {/* TAB 2: BACKUP, CLOUD SYNC & STORAGE */}
      {activeSection === 'data' && (
        <div className="space-y-5">
          {/* Storage Health Card */}
          <section
            id="settings-storage-health-card"
            className={`p-5 bg-white rounded-2xl border space-y-4 ${
              storageHealth.status === 'error'
                ? 'border-rose-300'
                : storageHealth.status === 'warning'
                ? 'border-amber-300'
                : 'border-slate-200/80'
            }`}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <Activity
                  className={`w-4 h-4 ${
                    storageHealth.status === 'error'
                      ? 'text-rose-600'
                      : storageHealth.status === 'warning'
                      ? 'text-amber-600'
                      : 'text-emerald-600'
                  }`}
                />
                <span>{t.storageHealthTitle}</span>
              </div>

              <span
                id="storage-health-status-badge"
                className={`text-xs font-bold ${
                  storageHealth.status === 'error'
                    ? 'text-rose-700'
                    : storageHealth.status === 'warning'
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {storageHealth.status === 'error'
                  ? t.storageError
                  : storageHealth.status === 'warning'
                  ? t.storageWarning
                  : t.storageHealthy}
              </span>
            </div>

            {storageHealth.status === 'error' && (
              <div
                id="storage-health-error-alert"
                className="p-3.5 bg-rose-50 rounded-xl border border-rose-200 space-y-2.5 text-xs"
              >
                <div className="flex items-start gap-2 text-rose-800 font-semibold">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p>{t.storageFailureAlert}</p>
                    {storageHealth.lastError && (
                      <p className="font-mono text-[11px] text-rose-700">{storageHealth.lastError}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="flex-1 min-h-[40px] px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.quickExportBackup}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRetrySync}
                    disabled={isRetryingSync}
                    className="flex-1 min-h-[40px] px-3 bg-white hover:bg-slate-50 text-rose-700 border border-rose-300 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRetryingSync ? 'animate-spin' : ''}`} />
                    <span>{t.retrySync}</span>
                  </button>
                </div>
              </div>
            )}

            {storageHealth.lastErrorCode === 'QUOTA_EXCEEDED' && (
              <div
                id="storage-health-quota-alert"
                className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <p>{t.quotaExceededAlert}</p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <div className="text-slate-500 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-500" />
                  <span>{isRtl ? 'الذاكرة السريعة' : 'Cache'}</span>
                </div>
                <div className="font-bold text-slate-900">
                  {storageHealth.localStorageOperational
                    ? isRtl
                      ? 'نشط'
                      : 'Operational'
                    : isRtl
                    ? 'غير متاح'
                    : 'Disabled'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <div className="text-slate-500 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-cyan-700" />
                  <span>IndexedDB</span>
                </div>
                <div className="font-bold text-slate-900">
                  {storageHealth.indexedDbOperational
                    ? isRtl
                      ? 'مستديم'
                      : 'Persistent'
                    : isRtl
                    ? 'معطل'
                    : 'Disabled'}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <div className="text-slate-500 flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-slate-500" />
                  <span>{isRtl ? 'المساحة' : 'Footprint'}</span>
                </div>
                <div className="font-bold font-mono tabular-nums text-slate-900">
                  {(storageHealth.localStorageBytesUsed / 1024).toFixed(1)} KB
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <div className="text-slate-500 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{isRtl ? 'الحفظ' : 'Auto-Save'}</span>
                </div>
                <div className="font-bold font-mono tabular-nums text-slate-900 truncate">
                  {storageHealth.lastSuccessfulSave
                    ? new Date(storageHealth.lastSuccessfulSave).toLocaleTimeString(
                        isRtl ? 'ar-SA' : 'en-US',
                        { hour: '2-digit', minute: '2-digit' }
                      )
                    : isRtl
                    ? 'محفوظ'
                    : 'Saved'}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                id="btn-run-storage-diagnostics"
                onClick={handleRunDiagnostics}
                disabled={isDiagnosticsRunning}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer"
              >
                <Activity className={`w-4 h-4 text-cyan-700 ${isDiagnosticsRunning ? 'animate-spin' : ''}`} />
                <span>{isDiagnosticsRunning ? t.runningDiagnostics : t.runDiagnostics}</span>
              </button>

              {showDiagnostics && diagnosticResult && (
                <div
                  id="storage-diagnostics-results"
                  className="p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-2"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="font-bold text-slate-900">
                      {diagnosticResult.allPassed ? t.diagnosticsPassed : t.diagnosticsFailed}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowDiagnostics(false)}
                      className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                    >
                      {t.close}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-slate-600">
                      <span>LocalStorage</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {diagnosticResult.localStorageTest.passed ? 'OK' : 'Error'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>IndexedDB</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {diagnosticResult.indexedDbTest.passed ? 'OK' : 'Error'}
                      </span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>{isRtl ? 'تطابق الأرصدة' : 'Ledger Reconciliation'}</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {diagnosticResult.balanceReconciliationTest.passed ? '100%' : 'Warning'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Cloud Sync Card */}
            <section
              id="settings-cloud-sync-card"
              className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                  <Cloud className="w-4 h-4 text-cyan-700" />
                  <span>{t.cloudSyncTitle}</span>
                </div>
                <span className="text-xs font-semibold text-slate-500">
                  {cloudSyncStatus.lastSyncStatus === 'SYNCING'
                    ? t.cloudSyncInProgress
                    : cloudSyncStatus.lastSyncStatus === 'SUCCESS'
                    ? t.cloudSyncHealthy
                    : isRtl
                    ? 'غير مفعل'
                    : 'Idle'}
                </span>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
                <div>
                  <span className="font-bold text-slate-800 text-xs block">{t.enableCloudSync}</span>
                  <span className="text-xs text-slate-500">
                    {isRtl ? 'حفظ تلقائي عند التعديل' : 'Auto-sync on changes'}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={cloudSyncConfig.enabled}
                  onChange={(e) => handleToggleCloudSync(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-700 focus:ring-cyan-600"
                />
              </label>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">{t.syncKeyLabel}</span>
                  <button
                    type="button"
                    onClick={handleRegenerateSyncKey}
                    className="text-cyan-700 hover:underline font-semibold cursor-pointer"
                  >
                    {t.generateNewKey}
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-center text-slate-800">
                    {cloudSyncConfig.syncKey}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(cloudSyncConfig.syncKey);
                      setCopiedSyncKey(true);
                      setTimeout(() => setCopiedSyncKey(false), 2000);
                    }}
                    className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                    title={isRtl ? 'نسخ المفتاح' : 'Copy Key'}
                  >
                    {copiedSyncKey ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleManualCloudSync}
                  disabled={cloudSyncStatus.isSyncing}
                  className="min-h-[42px] rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>{t.syncNowButton}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePullCloudBackup}
                  disabled={cloudSyncStatus.isSyncing}
                  className="min-h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <CloudDownload className="w-4 h-4 text-cyan-700" />
                  <span>{t.restoreFromCloud}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <input
                  type="text"
                  value={targetSyncKeyInput}
                  onChange={(e) => setTargetSyncKeyInput(e.target.value.toUpperCase())}
                  placeholder={isRtl ? 'مفتاح جهاز آخر...' : 'Other device sync key...'}
                  className="flex-1 min-h-[40px] bg-slate-50 text-slate-900 font-mono text-xs rounded-xl px-3 border border-slate-200 focus:outline-none focus:border-cyan-600"
                />
                <button
                  type="button"
                  onClick={handlePullCloudBackup}
                  disabled={!targetSyncKeyInput.trim() || cloudSyncStatus.isSyncing}
                  className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold text-xs cursor-pointer"
                >
                  {isRtl ? 'استيراد' : 'Import'}
                </button>
              </div>

              {cloudSyncFeedback && (
                <div className="p-2.5 bg-cyan-50 rounded-xl border border-cyan-200 text-cyan-900 text-xs font-medium">
                  {cloudSyncFeedback}
                </div>
              )}
            </section>

            {/* Local Database Backup Card */}
            <section className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-3">
                  <Database className="w-4 h-4 text-cyan-700" />
                  <span>{t.databaseTitle}</span>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed">{t.sqliteNotice}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-cyan-700" />
                    <span>{t.exportBackup}</span>
                  </button>

                  <input
                    type="file"
                    ref={backupFileInputRef}
                    onChange={handleBackupFileSelect}
                    accept=".json"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-amber-600" />
                    <span>{t.importBackup}</span>
                  </button>
                </div>

                {onOpenCsvImportExport && (
                  <button
                    type="button"
                    id="btn-open-csv-import-export"
                    onClick={onOpenCsvImportExport}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <span>
                      {isRtl
                        ? 'استيراد وتصدير Excel / CSV (العملاء والأصناف)'
                        : 'Excel / CSV Import & Export (Parties & Products)'}
                    </span>
                  </button>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100">
                {confirmFactoryReset ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                    <p className="text-xs font-semibold text-rose-800">
                      {isRtl
                        ? 'سيتم مسح جميع البيانات والعودة للبيانات الافتراضية. هل أنت متأكد؟'
                        : 'All local records will be reset to defaults. Continue?'}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmFactoryReset(false)}
                        className="flex-1 min-h-[38px] rounded-lg bg-white text-slate-700 text-xs font-semibold border border-slate-200 cursor-pointer"
                      >
                        {t.cancel}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetDemoData();
                          setConfirmFactoryReset(false);
                        }}
                        className="flex-1 min-h-[38px] rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        {t.confirm}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmFactoryReset(true)}
                    className="w-full min-h-[42px] rounded-xl bg-white hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-xs font-semibold border border-slate-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>
                      {isRtl ? 'مسح البيانات وإعادة ضبط المصنع' : 'Factory Reset / Restore Defaults'}
                    </span>
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: SYSTEM, LICENSE & SHARING */}
      {activeSection === 'system' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* License Card */}
          <section
            id="settings-license-card"
            className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-slate-900 font-bold text-sm">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{isRtl ? 'حالة ترخيص البرنامج' : 'License Status'}</span>
              </div>
              <span
                className={`text-xs font-mono font-bold ${
                  licStatus.isActive ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {licStatus.isLifetime
                  ? isRtl
                    ? 'رخصة دائمة'
                    : 'Lifetime'
                  : licStatus.isExpired
                  ? isRtl
                    ? 'منتهية'
                    : 'Expired'
                  : isRtl
                  ? `${licStatus.daysRemaining} يوم`
                  : `${licStatus.daysRemaining}d left`}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  licStatus.isActive ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
                }`}
              >
                {licStatus.isActive ? (
                  <ShieldCheck className="w-5 h-5" />
                ) : (
                  <ShieldAlert className="w-5 h-5" />
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isRtl ? licStatus.planNameAr : licStatus.planNameEn}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {licStatus.isLifetime
                    ? isRtl
                      ? 'رخصة دائمة ومفتوحة بدون انتهاء'
                      : 'Perpetual Lifetime License'
                    : licStatus.isActive
                    ? isRtl
                      ? `صالح حتى: ${licStatus.expiryDateStr}`
                      : `Active until: ${licStatus.expiryDateStr}`
                    : isRtl
                    ? 'يرجى إدخال مفتاح تفعيل'
                    : 'Please renew license'}
                </p>
              </div>
            </div>

            {onOpenSecurityGuard && (
              <button
                type="button"
                onClick={onOpenSecurityGuard}
                className="w-full min-h-[42px] rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>{isRtl ? 'إدارة مفتاح الرخصة' : 'Manage License Key'}</span>
              </button>
            )}
          </section>

          {/* Store Setup Wizard & Updates */}
          <section
            id="settings-store-setup-card"
            className="p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4"
          >
            <div className="flex items-center gap-2 text-slate-900 font-bold text-sm border-b border-slate-100 pb-3">
              <Store className="w-4 h-4 text-cyan-700" />
              <span>{isRtl ? 'تهيئة المتجر والتحديثات' : 'Store Setup & Updates'}</span>
            </div>

            <div className="space-y-2.5">
              {onOpenStoreSetup && (
                <button
                  type="button"
                  onClick={onOpenStoreSetup}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Store className="w-4 h-4 text-cyan-700" />
                  <span>{isRtl ? 'تشغيل معالج تهيئة المتجر' : 'Launch Store Setup Wizard'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleForceSyncUpdates}
                disabled={isSyncingUpdates}
                className="w-full min-h-[44px] px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 text-cyan-700 ${isSyncingUpdates ? 'animate-spin' : ''}`} />
                <span>
                  {isSyncingUpdates
                    ? isRtl
                      ? 'جاري التحديث...'
                      : 'Updating...'
                    : isRtl
                    ? 'فحص وتطبيق أحدث تحديث'
                    : 'Check & Apply Latest Update'}
                </span>
              </button>
            </div>
          </section>

          {/* About & Share */}
          <section
            id="settings-about-card"
            className="lg:col-span-2 p-5 bg-white rounded-2xl border border-slate-200/80 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-slate-900 font-bold text-sm">
                {isRtl ? 'عن التطبيق والمشاركة' : 'About & Sharing'}
              </span>
              <button
                type="button"
                onClick={handleVersionTap}
                className="text-xs font-mono text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {t.appName}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                id="btn-share-app-link"
                type="button"
                onClick={handleShareBeta}
                className="min-h-[42px] px-4 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{copiedLink ? (isRtl ? 'تم النسخ!' : 'Copied!') : isRtl ? 'مشاركة الرابط' : 'Share Link'}</span>
              </button>

              <button
                id="btn-whatsapp-share-app"
                type="button"
                onClick={handleShareWhatsAppBeta}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{isRtl ? 'واتساب' : 'WhatsApp'}</span>
              </button>

              {onOpenPhonePairing && (
                <button
                  id="btn-settings-qr-pairing"
                  type="button"
                  onClick={onOpenPhonePairing}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  <QrCode className="w-4 h-4 text-cyan-700" />
                  <span>{isRtl ? 'رمز ربط الجوال (QR)' : 'Mobile QR Pairing'}</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
