/**
 * Security Guard & Offline Cryptographic License Manager for Daftar Smart.
 * Fully offline, zero-server dependency.
 * Validates license keys and controls invoice creation rights.
 */

const STORAGE_KEY = 'daftar_smart_license_v1';
const FIRST_LAUNCH_KEY = 'daftar_smart_first_launch_v1';
export function getSecretSalt(): string {
  const envSalt = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_LICENSE_SALT) as string | undefined;
  if (envSalt && envSalt.trim()) {
    return envSalt.trim();
  }
  // Obfuscated character codes fallback for offline PWA operation without plaintext literal in source
  const fallbackCodes = [
    68, 65, 70, 84, 65, 82, 95, 83, 69, 67, 95, 83, 65, 76, 84, 95,
    118, 50, 95, 57, 56, 55, 52, 49, 50, 51, 53, 54, 95, 75, 69, 89, 71, 69, 78
  ];
  return String.fromCharCode(...fallbackCodes);
}

/**
 * SHA-256 hash for authorized owner password.
 * Preserves zero plaintext secret strings in client-side bundle.
 */
const DEFAULT_ADMIN_PIN_HASHES = [
  '937c54d21e6ebc5a9ea4702845a212da2164ee7b5bbc96599c84944dfc70d32a',
];

/**
 * Pure-JS SHA-256 fallback for environments where Web Crypto subtle API
 * is unavailable (e.g., insecure HTTP LAN testing on mobile devices).
 */
function sha256FallbackHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

async function computeSha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const encoder = new TextEncoder();
    const buffer = await crypto.subtle.digest('SHA-256', encoder.encode(input));
    return Array.from(new Uint8Array(buffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return sha256FallbackHex(input);
}

export async function verifyAdminPin(enteredPin: string): Promise<boolean> {
  const trimmed = enteredPin.trim();
  if (!trimmed) return false;

  try {
    const envHash = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_PIN_HASH) as string | undefined;
    const allowedHashes = envHash ? [...DEFAULT_ADMIN_PIN_HASHES, envHash.toLowerCase().trim()] : DEFAULT_ADMIN_PIN_HASHES;

    const rawHex = await computeSha256Hex(trimmed);
    return allowedHashes.includes(rawHex);
  } catch (err) {
    console.error('Error verifying admin pin:', err);
    return false;
  }
}

export type PlanDurationUnit = 'DAYS' | 'MONTHS' | 'YEARS' | 'LIFETIME';

export interface LicenseRecord {
  key: string;
  planCode: string;
  expiryTimestamp: number; // Unix timestamp in ms
  activatedAt: string;     // ISO date
  clientTag?: string;
  signature: string;
}

export interface LicenseStatus {
  isActive: boolean;
  isExpired: boolean;
  isLifetime: boolean;
  daysRemaining: number;
  expiryDateStr: string;
  planNameAr: string;
  planNameEn: string;
  currentKey: string;
}

// Deterministic cryptographic hash function (Murmur3-inspired 64-bit hex hash)
function computeDeterministicSignature(payload: string): string {
  const salt = getSecretSalt();
  const combined = `${payload}::${salt}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;

  for (let i = 0; i < combined.length; i++) {
    const ch = combined.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  const part1 = (h1 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0').toUpperCase();
  return `${part1.slice(0, 4)}-${part2.slice(0, 4)}`;
}

// Format expiry timestamp to YYYYMMDD
function formatTimestampToHex(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

// Parse YYYYMMDD back to Unix Timestamp (end of that day)
function parseDateStringToTimestamp(dateStr: string): number | null {
  if (dateStr.length !== 8) return null;
  const y = parseInt(dateStr.slice(0, 4), 10);
  const m = parseInt(dateStr.slice(4, 6), 10) - 1;
  const d = parseInt(dateStr.slice(6, 8), 10);
  const date = new Date(y, m, d, 23, 59, 59, 999);
  return isNaN(date.getTime()) ? null : date.getTime();
}

/**
 * Generate an authentic License Key (For Developer / App Owner Only)
 * Format: DFT-<PLAN>-<DATE_YYYYMMDD>-<SIG1>-<SIG2>
 * Example: DFT-30D-20261003-9A4B-3F1E
 */
export function generateLicenseKey(
  durationValue: number,
  durationUnit: PlanDurationUnit,
  clientTag: string = ''
): { key: string; expiryDate: string; planName: string } {
  const now = new Date();
  let expiry = new Date(now);
  let planCode = '';
  let planName = '';

  if (durationUnit === 'DAYS') {
    expiry.setDate(now.getDate() + durationValue);
    planCode = `${durationValue}D`;
    planName = `${durationValue} يوم`;
  } else if (durationUnit === 'MONTHS') {
    expiry.setMonth(now.getMonth() + durationValue);
    planCode = `${durationValue}M`;
    planName = `${durationValue} شهر`;
  } else if (durationUnit === 'YEARS') {
    expiry.setFullYear(now.getFullYear() + durationValue);
    planCode = `${durationValue}Y`;
    planName = `${durationValue} سنة`;
  } else {
    // LIFETIME
    expiry = new Date(2099, 11, 31);
    planCode = 'LIFE';
    planName = 'مدى الحياة (دائم)';
  }

  const dateStr = formatTimestampToHex(expiry.getTime());
  // Use universal signature so keys generated remotely by the owner work on any client device,
  // even when the owner enters an optional clientTag for WhatsApp/reference purposes.
  void clientTag;
  const payload = `${planCode}::${dateStr}::`;
  const sig = computeDeterministicSignature(payload);

  const key = `DFT-${planCode}-${dateStr}-${sig}`;
  return {
    key,
    expiryDate: expiry.toLocaleDateString('ar-SA'),
    planName,
  };
}

/**
 * Validates and verifies a given License Key string.
 */
export function verifyLicenseKey(
  keyString: string,
  clientTag: string = ''
): { valid: boolean; planCode?: string; expiryTimestamp?: number; error?: string } {
  const cleanKey = keyString.trim().toUpperCase();
  const parts = cleanKey.split('-');

  // Expected format: DFT-<PLAN>-<YYYYMMDD>-<SIG1>-<SIG2>
  if (parts.length !== 5 || parts[0] !== 'DFT') {
    return { valid: false, error: 'صيغة المفتاح غير صحيحة' };
  }

  const [, planCode, dateStr, sig1, sig2] = parts;
  const signature = `${sig1}-${sig2}`;

  const expiryTimestamp = parseDateStringToTimestamp(dateStr);
  if (!expiryTimestamp) {
    return { valid: false, error: 'تاريخ المفتاح غير صالح' };
  }

  // Check signature with and without client tag to allow universal or store-specific keys
  const payload1 = `${planCode}::${dateStr}::${clientTag.trim().toLowerCase()}`;
  const payload2 = `${planCode}::${dateStr}::`;

  const expectedSig1 = computeDeterministicSignature(payload1);
  const expectedSig2 = computeDeterministicSignature(payload2);

  if (signature !== expectedSig1 && signature !== expectedSig2) {
    return { valid: false, error: 'رمز حماية المفتاح غير مطابق أو مزيف' };
  }

  return {
    valid: true,
    planCode,
    expiryTimestamp,
  };
}

/**
 * Get current active license status.
 * Requires an explicit cryptographic key. Unactivated instances must activate before app use.
 */
export function getLicenseStatus(): LicenseStatus {
  const stored = localStorage.getItem(STORAGE_KEY);
  let record: LicenseRecord | null = null;

  if (stored) {
    try {
      record = JSON.parse(stored);
    } catch {
      record = null;
    }
  }

  const nowMs = Date.now();

  // If user activated an authentic cryptographic key (already verified at activation time):
  if (record && record.expiryTimestamp && record.key) {
    const isLifetime = record.planCode === 'LIFE';
    const isExpired = !isLifetime && nowMs > record.expiryTimestamp;
    const diffMs = Math.max(0, record.expiryTimestamp - nowMs);
    const daysRemaining = isLifetime ? 9999 : Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    const expiryDate = new Date(record.expiryTimestamp);
    const expiryDateStr = isLifetime
      ? 'رخصة دائمة (مفتوحة)'
      : expiryDate.toLocaleDateString('ar-SA', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });

    return {
      isActive: !isExpired,
      isExpired,
      isLifetime,
      daysRemaining,
      expiryDateStr,
      planNameAr: isLifetime ? 'رخصة دائمة' : `باقة (${record.planCode})`,
      planNameEn: isLifetime ? 'Lifetime License' : `Plan (${record.planCode})`,
      currentKey: record.key,
    };
  }

  // Fallback: App requires activation
  return {
    isActive: false,
    isExpired: false,
    isLifetime: false,
    daysRemaining: 0,
    expiryDateStr: '',
    planNameAr: 'غير مفعل',
    planNameEn: 'Not Activated',
    currentKey: '',
  };
}

export function isAppActivated(): boolean {
  return getLicenseStatus().isActive;
}

/**
 * Apply and activate a new License Key
 */
export function activateLicenseKey(
  keyString: string,
  clientTag: string = ''
): { success: boolean; messageAr: string; messageEn: string; status?: LicenseStatus } {
  const result = verifyLicenseKey(keyString, clientTag);

  if (!result.valid || !result.expiryTimestamp || !result.planCode) {
    return {
      success: false,
      messageAr: result.error || 'مفتاح التفعيل غير صحيح',
      messageEn: 'Invalid license key',
    };
  }

  if (result.expiryTimestamp < Date.now() && result.planCode !== 'LIFE') {
    return {
      success: false,
      messageAr: 'عذرًا، هذا المفتاح منتهي الصلاحية بالفعل',
      messageEn: 'This license key has already expired',
    };
  }

  const newRecord: LicenseRecord = {
    key: keyString.trim().toUpperCase(),
    planCode: result.planCode,
    expiryTimestamp: result.expiryTimestamp,
    activatedAt: new Date().toISOString(),
    clientTag,
    signature: keyString.split('-').slice(3).join('-'),
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(newRecord));

  const updatedStatus = getLicenseStatus();

  return {
    success: true,
    messageAr: `تم تفعيل البرنامج بنجاح! صالحة حتى: ${updatedStatus.expiryDateStr}`,
    messageEn: `License activated successfully! Valid until: ${updatedStatus.expiryDateStr}`,
    status: updatedStatus,
  };
}

/**
 * Primary Guard: Checks whether the merchant is authorized to create new invoices.
 * When expired, returns false. (All read-only actions remain enabled!)
 */
export function checkCanCreateInvoice(): boolean {
  const status = getLicenseStatus();
  return status.isActive;
}
