import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  UserPlus,
  Phone,
  MapPin,
  FileSpreadsheet,
  ArrowDownLeft,
  ArrowUpRight,
  MessageSquare,
  AlertCircle,
  SlidersHorizontal,
  Trash2,
  Edit2,
  X,
  Contact,
  RotateCcw,
  GitMerge,
} from 'lucide-react';
import { BusinessProfile, Language, Party, PartyType } from '../types';
import { getTranslation } from '../i18n/translations';
import { formatCurrency, sanitizePhoneNumber, buildWhatsAppMessage, openExternalUrl } from '../utils/formatters';
import { getAvatarColorClass } from '../utils/speechFeedback';

interface PartyDirectoryViewProps {
  parties: Party[];
  profile: BusinessProfile;
  lang: Language;
  initialRegion?: string;
  onSelectPartyLedger: (party: Party) => void;
  onOpenReceivePaymentForParty: (party: Party) => void;
  onOpenNewSaleForParty: (party: Party) => void;
  onOpenBulkStatements?: () => void;
  onOpenPartyMerge?: () => void;
  onAddParty: (party: Omit<Party, 'id' | 'currentBalance' | 'createdAt'>) => void;
  onUpdateParty: (id: string, updates: Partial<Party>) => void;
  onDeleteParty: (id: string) => void;
}

export const PartyDirectoryView: React.FC<PartyDirectoryViewProps> = ({
  parties,
  profile,
  lang,
  initialRegion,
  onSelectPartyLedger,
  onOpenReceivePaymentForParty,
  onOpenBulkStatements,
  onOpenPartyMerge,
  onAddParty,
  onUpdateParty,
  onDeleteParty,
}) => {
  const t = getTranslation(lang);
  const currency = profile.currency || 'SAR';
  const isRtl = lang === 'ar';

  const [activeSegment, setActiveSegment] = useState<PartyType>('CUSTOMER');
  const [searchQuery, setSearchQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'all' | 'debtors' | 'settled'>('all');
  const [selectedRegion, setSelectedRegion] = useState<string>(
    typeof initialRegion === 'string' && initialRegion.trim() ? initialRegion.trim() : 'all'
  );
  const [sortBy, setSortBy] = useState<'highestDebt' | 'lowestDebt' | 'name' | 'recent'>('highestDebt');
  const [showFiltersPanel, setShowFiltersPanel] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const clean = typeof initialRegion === 'string' && initialRegion.trim() ? initialRegion.trim() : 'all';
    setSelectedRegion(clean);
  }, [initialRegion]);

  // Modal State for Adding/Editing Party
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formRegion, setFormRegion] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formOpeningBalance, setFormOpeningBalance] = useState('0');
  const [formType, setFormType] = useState<PartyType>('CUSTOMER');

  const popularRegions = isRtl
    ? ['حي الياسمين', 'حي النرجس', 'حي الصحافة', 'حي الملقا', 'حي العقيق', 'حي العليا', 'حي اليرموك', 'حي الروضة']
    : ['Al-Yasmin', 'Al-Narjis', 'Al-Sahafa', 'Al-Malqa', 'Al-Aqiq', 'Al-Olaya', 'Al-Yarmouk', 'Al-Rawdah'];

  const availableRegions = useMemo(() => {
    const regionSet = new Set<string>();
    parties
      .filter((p) => p.type === activeSegment)
      .forEach((p) => {
        const reg = (p.region || '').trim();
        if (reg) {
          regionSet.add(reg);
        } else if (p.address && p.address.trim()) {
          const match = p.address.match(/(?:حي\s+[^\s,]+)|(?:[^\s,]+\s+District)/i);
          regionSet.add(match ? match[0].trim() : p.address.trim());
        }
      });
    return Array.from(regionSet).sort((a, b) => a.localeCompare(b, isRtl ? 'ar' : 'en'));
  }, [parties, activeSegment, isRtl]);

  const handleOpenAdd = () => {
    setEditingParty(null);
    setFormName('');
    setFormPhone('');
    setFormAddress('');
    setFormRegion(selectedRegion !== 'all' ? selectedRegion : '');
    setFormNotes('');
    setFormOpeningBalance('0');
    setFormType(activeSegment);
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (party: Party, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingParty(party);
    setFormName(party.name);
    setFormPhone(party.phone);
    setFormAddress(party.address);
    setFormRegion(party.region || '');
    setFormNotes(party.notes);
    setFormOpeningBalance((party.openingBalance || 0).toString());
    setFormType(party.type);
    setIsAddModalOpen(true);
  };

  const handleSaveParty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const opening = parseFloat(formOpeningBalance) || 0;
    const payload = {
      name: formName.trim(),
      phone: formPhone.trim(),
      address: formAddress.trim(),
      region: formRegion.trim() || undefined,
      notes: formNotes.trim(),
      type: formType,
      openingBalance: opening,
    };

    if (editingParty) {
      onUpdateParty(editingParty.id, payload);
    } else {
      onAddParty(payload);
    }
    setIsAddModalOpen(false);
  };

  const filteredParties = useMemo(() => {
    return parties
      .filter((p) => p.type === activeSegment)
      .filter((p) => {
        const regStr = typeof selectedRegion === 'string' ? selectedRegion : 'all';
        if (regStr === 'all') return true;
        const partyReg = (p.region || '').toLowerCase();
        const partyAddr = (p.address || '').toLowerCase();
        const target = regStr.toLowerCase();
        return partyReg === target || partyAddr.includes(target);
      })
      .filter((p) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.phone.includes(q) ||
          (p.region && p.region.toLowerCase().includes(q)) ||
          p.address.toLowerCase().includes(q)
        );
      })
      .filter((p) => {
        if (balanceFilter === 'debtors') return p.currentBalance > 0;
        if (balanceFilter === 'settled') return p.currentBalance === 0;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'lowestDebt') return a.currentBalance - b.currentBalance;
        if (sortBy === 'name') return a.name.localeCompare(b.name, isRtl ? 'ar' : 'en');
        if (sortBy === 'recent') {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        }
        return b.currentBalance - a.currentBalance;
      });
  }, [parties, activeSegment, selectedRegion, searchQuery, balanceFilter, sortBy, isRtl]);

  const totalOutstanding = useMemo(() => {
    return filteredParties.reduce((sum, p) => sum + p.currentBalance, 0);
  }, [filteredParties]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (balanceFilter !== 'all') count++;
    if (selectedRegion !== 'all') count++;
    if (sortBy !== 'highestDebt') count++;
    return count;
  }, [balanceFilter, selectedRegion, sortBy]);

  const [feedbackNotice, setFeedbackNotice] = useState<string>('');

  const handleWhatsAppClick = (party: Party, e: React.MouseEvent) => {
    e.stopPropagation();
    const cleanPhone = sanitizePhoneNumber(party.phone);
    const textMsg = buildWhatsAppMessage(party, null, profile, lang);
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${textMsg}`
      : `https://wa.me/?text=${textMsg}`;
    openExternalUrl(url);
  };

  const handlePhoneCall = (phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    window.location.href = `tel:${phone}`;
  };

  const handleImportContact = async () => {
    try {
      if ('contacts' in navigator && 'ContactsManager' in window) {
        const contacts = await (navigator as any).contacts.select(['name', 'tel'], { multiple: false });
        if (contacts && contacts[0]) {
          const c = contacts[0];
          const contactName = (c.name && c.name[0]) || '';
          const contactTel = (c.tel && c.tel[0]) || '';
          if (contactName) {
            handleOpenAdd();
            setFormName(contactName);
            setFormPhone(contactTel);
          }
        }
      } else {
        setFeedbackNotice(
          isRtl
            ? 'استيراد جهات الاتصال متاح عبر متصفح الجوال'
            : 'Contact import is supported on mobile browsers'
        );
        setTimeout(() => setFeedbackNotice(''), 3500);
      }
    } catch (e) {
      console.warn('Contact picker cancelled or failed', e);
    }
  };

  const resetAllFilters = () => {
    setSelectedRegion('all');
    setBalanceFilter('all');
    setSearchQuery('');
    setSortBy('highestDebt');
  };

  return (
    <div
      id="party-directory-view"
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5"
    >
      {/* Clean Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            {t.partiesTitle}
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {filteredParties.length} {isRtl ? 'حساب' : 'accounts'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeSegment === 'CUSTOMER' ? t.totalReceivable : t.totalPayable}:{' '}
              <strong
                className={`font-mono tabular-nums ${
                  activeSegment === 'CUSTOMER' ? 'text-rose-600' : 'text-amber-700'
                }`}
              >
                {formatCurrency(totalOutstanding, currency, lang)}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onOpenBulkStatements && activeSegment === 'CUSTOMER' && (
            <button
              type="button"
              id="btn-open-bulk-statements"
              onClick={onOpenBulkStatements}
              title={isRtl ? 'كشوفات التحصيل الجماعية حسب الأحياء' : 'Bulk Collection Statements'}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-cyan-700" />
              <span className="hidden md:inline">{isRtl ? 'كشوفات التحصيل' : 'Statements'}</span>
            </button>
          )}

          {onOpenPartyMerge && parties.length >= 2 && (
            <button
              type="button"
              id="btn-open-party-merge"
              onClick={onOpenPartyMerge}
              title={isRtl ? 'دمج الحسابات المكررة' : 'Merge Duplicate Accounts'}
              className="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <GitMerge className="w-4 h-4 text-amber-600" />
              <span className="hidden md:inline">{isRtl ? 'دمج مكرر' : 'Merge'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleImportContact}
            title={isRtl ? 'استيراد من جهات الاتصال' : 'Import from Contacts'}
            className="min-h-[42px] px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold border border-slate-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Contact className="w-4 h-4 text-cyan-700" />
            <span className="hidden sm:inline">{isRtl ? 'جهات الاتصال' : 'Contacts'}</span>
          </button>

          <button
            type="button"
            id="btn-open-add-party"
            onClick={handleOpenAdd}
            className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 rounded-xl bg-cyan-700 hover:bg-cyan-800 active:scale-[0.98] text-white text-xs font-bold transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{activeSegment === 'CUSTOMER' ? t.addCustomer : t.addDistributor}</span>
          </button>
        </div>
      </div>

      {feedbackNotice && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{feedbackNotice}</span>
        </div>
      )}

      {/* Compact Single-Row Responsive Controls Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
        {/* Customers / Distributors Segmented Control */}
        <div
          id="party-segmented-control"
          className="grid grid-cols-2 p-1 bg-slate-200/70 rounded-xl shrink-0 md:w-72"
        >
          <button
            type="button"
            id="tab-segment-customers"
            onClick={() => setActiveSegment('CUSTOMER')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeSegment === 'CUSTOMER'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isRtl ? 'العملاء' : 'Customers'}
          </button>
          <button
            type="button"
            id="tab-segment-distributors"
            onClick={() => setActiveSegment('DISTRIBUTOR')}
            className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeSegment === 'DISTRIBUTOR'
                ? 'bg-white text-slate-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {isRtl ? 'الموردون' : 'Suppliers'}
          </button>
        </div>

        {/* Search Input + Filter Drawer Toggle */}
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="input-search-parties"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full min-h-[44px] bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl ps-10 pe-10 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/10"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t.clearSearch}
                className="absolute end-1 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center text-slate-400 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFiltersPanel((prev) => !prev)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors inline-flex items-center gap-2 shrink-0 whitespace-nowrap cursor-pointer ${
              showFiltersPanel || activeFiltersCount > 0
                ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>{t.filtersAndSort}</span>
            {activeFiltersCount > 0 && (
              <span className="font-mono tabular-nums font-bold text-cyan-700">
                ({activeFiltersCount})
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Filter & Sort Panel (Keeps list above the fold by default) */}
      {showFiltersPanel && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Balance Status */}
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-500">
                {isRtl ? 'حالة الرصيد' : 'Balance Status'}
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(['all', 'debtors', 'settled'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setBalanceFilter(status)}
                    className={`flex-1 min-h-[36px] px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                      balanceFilter === status
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {status === 'all'
                      ? t.allBalances
                      : status === 'debtors'
                      ? t.onlyDebtors
                      : t.onlyZeroBalance}
                  </button>
                ))}
              </div>
            </div>

            {/* Region Filter */}
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-500">{t.region}</label>
              <select
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-600"
              >
                <option value="all">{t.allRegions}</option>
                {availableRegions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>

            {/* Sort By */}
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-500">{t.sortBy}</label>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="w-full min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-600"
              >
                <option value="highestDebt">{t.sortHighestDebt}</option>
                <option value="lowestDebt">{t.sortLowestDebt}</option>
                <option value="name">{t.sortName}</option>
                <option value="recent">{t.sortRecent}</option>
              </select>
            </div>
          </div>

          {activeFiltersCount > 0 && (
            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.clearFilters}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Regional Filter Quick Notice (when navigated from Dashboard or filtered) */}
      {!showFiltersPanel && activeFiltersCount > 0 && (
        <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600">
          <div className="flex items-center gap-2 flex-wrap">
            {selectedRegion !== 'all' && (
              <span className="font-semibold text-cyan-800">
                {t.region}: {selectedRegion}
              </span>
            )}
            {balanceFilter !== 'all' && (
              <span className="font-semibold text-slate-700">
                {balanceFilter === 'debtors' ? t.onlyDebtors : t.onlyZeroBalance}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={resetAllFilters}
            className="text-rose-600 hover:text-rose-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.clearFilters}</span>
          </button>
        </div>
      )}

      {/* Responsive Party Grid (1 col mobile, 2 cols md+) */}
      <div
        id="parties-list-container"
        className="grid grid-cols-1 md:grid-cols-2 gap-3.5"
      >
        {filteredParties.length === 0 ? (
          <div className="md:col-span-2 bg-white rounded-2xl p-10 text-center border border-slate-200/80 space-y-2">
            <AlertCircle className="w-8 h-8 mx-auto text-slate-300" />
            <p className="text-sm font-medium text-slate-500">
              {searchQuery
                ? isRtl
                  ? 'لا توجد نتائج مطابقة لبحثك'
                  : 'No matching parties found'
                : isRtl
                ? 'لا توجد حسابات مسجلة في هذا القسم'
                : 'No accounts recorded in this section'}
            </p>
          </div>
        ) : (
          filteredParties.map((party) => {
            const isSettled = party.currentBalance === 0;
            const isCustomer = party.type === 'CUSTOMER';
            const isDeleting = confirmDeleteId === party.id;

            const statusColor = isSettled
              ? 'text-emerald-700'
              : isCustomer
              ? 'text-rose-600'
              : 'text-amber-700';

            const statusLabel = isSettled
              ? t.settled
              : isCustomer
              ? isRtl
                ? 'مستحق (له)'
                : 'Receivable'
              : isRtl
              ? 'مستحق (عليه)'
              : 'Payable';

            return (
              <div
                key={party.id}
                id={`party-item-${party.id}`}
                onClick={() => onSelectPartyLedger(party)}
                className="bg-white hover:border-slate-300 cursor-pointer p-4 rounded-2xl border border-slate-200/80 transition-colors flex flex-col justify-between gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${getAvatarColorClass(
                        party.name
                      )}`}
                    >
                      {party.name.charAt(0)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {party.name}
                      </h3>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                        {party.phone && (
                          <button
                            type="button"
                            onClick={(e) => handlePhoneCall(party.phone, e)}
                            className="inline-flex items-center gap-1 font-mono hover:text-slate-900"
                          >
                            <Phone className="w-3 h-3 text-slate-400" />
                            <span>{party.phone}</span>
                          </button>
                        )}
                        {party.phone && (party.region || party.address) && (
                          <span aria-hidden="true">·</span>
                        )}
                        {(party.region || party.address) && (
                          <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{party.region || party.address}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Unboxed Tabular Balance */}
                  <div className="text-end shrink-0">
                    <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900">
                      {formatCurrency(party.currentBalance, currency, lang)}
                    </div>
                    <div className={`text-[11px] font-semibold mt-0.5 ${statusColor}`}>
                      {statusLabel}
                    </div>
                  </div>
                </div>

                {/* Clean Concise Card Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  {isDeleting ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="w-full flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-semibold text-rose-700 truncate">
                        {party.currentBalance !== 0
                          ? isRtl
                            ? 'يوجد رصيد نشط! أرشفة؟'
                            : 'Active balance! Archive?'
                          : isRtl
                          ? 'تأكيد حذف الحساب؟'
                          : 'Delete account?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold"
                        >
                          {t.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteParty(party.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold"
                        >
                          {t.confirmDelete}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPartyLedger(party);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-200/80 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-700" />
                          <span>{t.accountStatement}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenReceivePaymentForParty(party);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-200/80 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {isCustomer ? (
                            <>
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600" />
                              <span>{isRtl ? 'قبض' : 'Receive'}</span>
                            </>
                          ) : (
                            <>
                              <ArrowUpRight className="w-3.5 h-3.5 text-amber-600" />
                              <span>{isRtl ? 'صرف' : 'Pay'}</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => handleWhatsAppClick(party, e)}
                          title={t.shareWhatsApp}
                          aria-label={t.shareWhatsApp}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleOpenEdit(party, e)}
                          title={t.editParty}
                          aria-label={t.editParty}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(party.id);
                          }}
                          title={t.deleteParty}
                          aria-label={t.deleteParty}
                          className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Party Modal */}
      {isAddModalOpen && (
        <div
          id="modal-add-party-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsAddModalOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center safe-bottom-sheet-backdrop sm:p-4 overflow-y-auto"
        >
          <div
            id="modal-add-party-container"
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xl safe-bottom-sheet overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingParty
                  ? t.editParty
                  : formType === 'CUSTOMER'
                  ? t.addCustomer
                  : t.addDistributor}
              </h2>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label={t.close}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveParty} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.partyType}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormType('CUSTOMER')}
                    className={`min-h-[42px] py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      formType === 'CUSTOMER'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {t.customer}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormType('DISTRIBUTOR')}
                    className={`min-h-[42px] py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      formType === 'DISTRIBUTOR'
                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                        : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-slate-800'
                    }`}
                  >
                    {t.distributor}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.partyName} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={
                    formType === 'CUSTOMER'
                      ? isRtl
                        ? 'مثال: بقالة الأمل - خالد'
                        : 'e.g. Hope Grocery - Khaled'
                      : isRtl
                      ? 'مثال: شركة المراعي للتوزيع'
                      : 'e.g. Almarai Distribution Co.'
                  }
                  className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {t.partyPhone}
                  </label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+966 5x xxx xxxx"
                    className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    {isRtl ? 'الرصيد الافتتاحي' : 'Opening Balance'}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      step="any"
                      value={formOpeningBalance}
                      onChange={(e) => setFormOpeningBalance(e.target.value)}
                      placeholder="0"
                      className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 text-sm sm:text-xs rounded-xl ps-3.5 pe-12 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600 font-mono tabular-nums font-bold"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">
                      {currency}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.region}
                </label>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5 mb-1">
                  {popularRegions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setFormRegion(r);
                        if (!formAddress.trim()) setFormAddress(r);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                        formRegion === r
                          ? 'bg-cyan-700 text-white border-cyan-700'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={formRegion}
                  onChange={(e) => setFormRegion(e.target.value)}
                  placeholder={isRtl ? 'اسم الحي (مثال: حي الياسمين)' : 'e.g. Al-Yasmin District'}
                  className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.partyAddress}
                </label>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder={isRtl ? 'الشارع / رقم المبنى / المعلم' : 'Street / Building / Landmark'}
                  className="w-full min-h-[44px] bg-slate-50 focus:bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl px-3.5 py-2.5 border border-slate-200 focus:outline-none focus:border-cyan-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  {t.partyNotes}
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={
                    isRtl
                      ? 'ملاحظات الاتفاق على السداد أو شروط الآجل...'
                      : 'Payment terms or credit agreement...'
                  }
                  className="w-full bg-slate-50 focus:bg-white text-slate-900 placeholder-slate-400 text-sm sm:text-xs rounded-xl px-3.5 py-2 border border-slate-200 focus:outline-none focus:border-cyan-600 resize-none"
                />
              </div>

              <div className="pt-2 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-slate-100 text-slate-700 font-semibold text-xs hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 min-h-[44px] py-2.5 rounded-xl bg-cyan-700 hover:bg-cyan-800 text-white font-bold text-xs transition-colors cursor-pointer"
                >
                  {t.saveParty}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
