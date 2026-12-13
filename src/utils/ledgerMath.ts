import { DebtAgingBucket, Party, PartyType, Transaction, TransactionType } from '../types';

/**
 * Consistent 2-decimal currency rounding guarding against NaN/Infinity.
 */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value) || Number.isNaN(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Returns YYYY-MM-DD in the device's local timezone (avoids UTC midnight rollover bugs
 * in UTC+3 / MENA timezones where 00:00-02:59 AM local time falls on yesterday in UTC).
 */
export function getLocalDateString(dateInput: Date | string = new Date()): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) {
    if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
      return dateInput.slice(0, 10);
    }
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Checks whether an ISO timestamp falls on a given local YYYY-MM-DD calendar day.
 */
export function isSameLocalDate(isoTimestamp: string, localDateYYYYMMDD: string): boolean {
  if (!isoTimestamp || !localDateYYYYMMDD) return false;
  return getLocalDateString(isoTimestamp) === localDateYYYYMMDD;
}

/**
 * Returns inventory stock delta direction for a transaction type:
 * -1 = stock out (sales), +1 = stock in (supplies & sales returns), 0 = no stock effect.
 */
export function getInventoryDirectionForTransaction(type: TransactionType): -1 | 1 | 0 {
  if (type === 'SALE_CASH' || type === 'SALE_CREDIT') return -1;
  if (type === 'SUPPLY_CASH' || type === 'SUPPLY_CREDIT' || type === 'RETURN_SALE') return 1;
  return 0;
}

export interface PartyTransactionEffect {
  debit: number;
  credit: number;
  balanceDelta: number;
}

/**
 * Single source of truth for how any transaction affects a party's ledger debit/credit and balance.
 * Positive balance for CUSTOMER = customer owes merchant (receivable).
 * Positive balance for DISTRIBUTOR = merchant owes distributor (payable).
 */
export function computePartyTransactionEffect(
  partyType: PartyType,
  tx: Transaction
): PartyTransactionEffect {
  if (!tx || tx.isVoided || tx.type === 'QUOTATION') {
    return { debit: 0, credit: 0, balanceDelta: 0 };
  }

  const total = Number(tx.totalAmount) || 0;
  const paid = Number(tx.paidAmount) || 0;

  if (partyType === 'CUSTOMER') {
    if (tx.type === 'SALE_CREDIT' || tx.type === 'SALE_CASH') {
      const unpaid = roundCurrency(Math.max(0, total - paid));
      return { debit: unpaid, credit: 0, balanceDelta: unpaid };
    }
    if (tx.type === 'PAYMENT_RECEIVED') {
      const received = roundCurrency(Math.max(0, paid));
      return { debit: 0, credit: received, balanceDelta: -received };
    }
    if (tx.type === 'RETURN_SALE') {
      // Credit note / return reduces customer debt by the non-refunded (credited) portion
      const credited = roundCurrency(Math.max(0, total - paid));
      return { debit: 0, credit: credited, balanceDelta: -credited };
    }
    return { debit: 0, credit: 0, balanceDelta: 0 };
  }

  // DISTRIBUTOR
  if (tx.type === 'SUPPLY_CREDIT' || tx.type === 'SUPPLY_CASH') {
    const unpaid = roundCurrency(Math.max(0, total - paid));
    return { debit: 0, credit: unpaid, balanceDelta: unpaid };
  }
  if (tx.type === 'PAYMENT_PAID') {
    const disbursed = roundCurrency(Math.max(0, paid));
    return { debit: disbursed, credit: 0, balanceDelta: -disbursed };
  }

  return { debit: 0, credit: 0, balanceDelta: 0 };
}

/**
 * Deterministic Party Balance Calculation shared across Store, Ledger View, and Statement PDF.
 */
export function calculatePartyBalance(party: Party, partyTransactions: Transaction[]): number {
  let balance = Number(party.openingBalance) || 0;
  const sorted = [...partyTransactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  for (const tx of sorted) {
    const { balanceDelta } = computePartyTransactionEffect(party.type, tx);
    balance += balanceDelta;
  }

  return roundCurrency(balance);
}

export interface ComputedLedgerRow {
  transaction: Transaction;
  debit: number;
  credit: number;
  runningBalance: number;
}

export interface ComputedPartyLedger {
  carriedForwardBalance: number;
  rows: ComputedLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

/**
 * Builds an exact chronological ledger for a party, optionally filtered by local YYYY-MM-DD range.
 * Any transactions strictly prior to `startDate` are folded into `carriedForwardBalance` so the
 * running balance and closing balance remain 100% mathematically accurate.
 */
export function buildChronologicalLedger(
  party: Party,
  partyTransactions: Transaction[],
  startDate?: string,
  endDate?: string
): ComputedPartyLedger {
  const sortedAsc = [...partyTransactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  let rolling = Number(party.openingBalance) || 0;
  const inRange: Transaction[] = [];

  for (const tx of sortedAsc) {
    const localDay = getLocalDateString(tx.date);
    if (startDate && localDay < startDate) {
      const { balanceDelta } = computePartyTransactionEffect(party.type, tx);
      rolling = roundCurrency(rolling + balanceDelta);
      continue;
    }
    if (endDate && localDay > endDate) {
      continue;
    }
    inRange.push(tx);
  }

  const carriedForwardBalance = roundCurrency(rolling);
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: ComputedLedgerRow[] = inRange.map((tx) => {
    const { debit, credit, balanceDelta } = computePartyTransactionEffect(party.type, tx);
    rolling = roundCurrency(rolling + balanceDelta);
    totalDebit = roundCurrency(totalDebit + debit);
    totalCredit = roundCurrency(totalCredit + credit);

    return {
      transaction: tx,
      debit,
      credit,
      runningBalance: rolling,
    };
  });

  return {
    carriedForwardBalance,
    rows,
    totalDebit,
    totalCredit,
    closingBalance: roundCurrency(rolling),
  };
}

/**
 * True FIFO Debt Aging Analysis:
 * Allocates customer payments (PAYMENT_RECEIVED) and sales returns (RETURN_SALE) against the
 * oldest unpaid charges (opening balance + unpaid sales invoices) so paid customers never show
 * phantom overdue debt.
 */
export function calculateFifoDebtAging(
  parties: Party[],
  transactions: Transaction[],
  partyId?: string,
  nowMs: number = Date.now()
): DebtAgingBucket {
  const bucket: DebtAgingBucket = {
    current: 0,
    overdue30: 0,
    overdue60: 0,
    overdue90Plus: 0,
    total: 0,
  };

  const targetCustomers = parties.filter(
    (p) =>
      !p.isDeleted &&
      !p.isSystemWalkIn &&
      p.type === 'CUSTOMER' &&
      (!partyId || p.id === partyId)
  );

  for (const customer of targetCustomers) {
    const customerTxs = transactions
      .filter((tx) => tx.partyId === customer.id && !tx.isVoided && tx.type !== 'QUOTATION')
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Build chronological queue of positive debt chunks
    const debtChunks: Array<{ amount: number; refDateMs: number }> = [];
    let totalCredits = 0;

    const opening = roundCurrency(Number(customer.openingBalance) || 0);
    if (opening > 0) {
      const openingDateMs = new Date(customer.createdAt || nowMs).getTime();
      debtChunks.push({
        amount: opening,
        refDateMs: Number.isNaN(openingDateMs) ? nowMs : openingDateMs,
      });
    } else if (opening < 0) {
      totalCredits += Math.abs(opening);
    }

    for (const tx of customerTxs) {
      if (tx.type === 'SALE_CREDIT' || tx.type === 'SALE_CASH') {
        const unpaid = roundCurrency(Math.max(0, (Number(tx.totalAmount) || 0) - (Number(tx.paidAmount) || 0)));
        if (unpaid > 0) {
          const refRaw = tx.dueDate || tx.date;
          const refMs = new Date(refRaw).getTime();
          debtChunks.push({
            amount: unpaid,
            refDateMs: Number.isNaN(refMs) ? nowMs : refMs,
          });
        }
      } else if (tx.type === 'PAYMENT_RECEIVED') {
        totalCredits += roundCurrency(Math.max(0, Number(tx.paidAmount) || 0));
      } else if (tx.type === 'RETURN_SALE') {
        const credited = roundCurrency(
          Math.max(0, (Number(tx.totalAmount) || 0) - (Number(tx.paidAmount) || 0))
        );
        totalCredits += credited;
      }
    }

    // Apply total credits FIFO against oldest debt chunks
    let creditPool = roundCurrency(totalCredits);
    for (const chunk of debtChunks) {
      if (creditPool <= 0) break;
      const applied = Math.min(chunk.amount, creditPool);
      chunk.amount = roundCurrency(chunk.amount - applied);
      creditPool = roundCurrency(creditPool - applied);
    }

    // Bucket remaining unpaid chunks by age in calendar days
    const MS_PER_DAY = 1000 * 60 * 60 * 24;
    for (const chunk of debtChunks) {
      if (chunk.amount <= 0.005) continue;
      const diffDays = Math.max(0, Math.floor((nowMs - chunk.refDateMs) / MS_PER_DAY));
      if (diffDays <= 30) {
        bucket.current += chunk.amount;
      } else if (diffDays <= 60) {
        bucket.overdue30 += chunk.amount;
      } else if (diffDays <= 90) {
        bucket.overdue60 += chunk.amount;
      } else {
        bucket.overdue90Plus += chunk.amount;
      }
      bucket.total += chunk.amount;
    }
  }

  return {
    current: roundCurrency(bucket.current),
    overdue30: roundCurrency(bucket.overdue30),
    overdue60: roundCurrency(bucket.overdue60),
    overdue90Plus: roundCurrency(bucket.overdue90Plus),
    total: roundCurrency(bucket.total),
  };
}
