import crypto from "node:crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import { isQuotaExceededError } from "@/lib/firestore-prisma";

export type QuotationRequestType = "PURCHASE" | "RENTAL";

export type QuotationRequestStatus =
  | "PENDING_ADMIN_REVIEW"
  | "APPROVED_QUOTED"
  | "REJECTED";

export interface QuotationRequestRecord {
  id: string;
  requestCode: string;
  requestType: QuotationRequestType;
  status: QuotationRequestStatus;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  companyName: string | null;
  productId: string;
  productSlug: string;
  productSku: string;
  productName: string;
  productImageUrl: string;
  quantity: number;
  // Purchase pricing
  requestedUnitPrice: number;
  confirmedUnitPrice: number | null;
  // Rental fields (null for PURCHASE)
  startDate: string | null;
  endDate: string | null;
  rentalDays: number | null;
  eventLocation: string | null;
  deliveryAddress?: string | null;
  pincode?: string | null;
  standardWidthFt: number | null;
  standardHeightFt: number | null;
  measurementUnit: "ft" | "mm" | null;
  requestedWidth: number | null;
  requestedHeight: number | null;
  standardUnitsCount: number | null;
  dailyRatePerStandardUnit: number | null;
  confirmedDailyRate: number | null;
  // Shared totals (no security deposit ever for PURCHASE)
  estimatedSubtotal: number;
  taxRatePercent: number;
  estimatedTaxAmount: number;
  estimatedTotal: number;
  confirmedSubtotal: number | null;
  confirmedDiscountType?: "AMOUNT" | "PERCENT" | null;
  confirmedDiscountValue?: number | null;
  confirmedDiscountAmount?: number | null;
  confirmedTaxAmount: number | null;
  confirmedSecurityDeposit: number | null;
  confirmedTotal: number | null;
  customerNotes: string | null;
  adminRemarks: string | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  customerDecision?: "ACCEPTED" | "DECLINED" | null;
  customerDecisionAt?: string | null;
  customerDeclineReason?: string | null;
  bookingRequestId?: string | null;
  bookingRequestCode?: string | null;
  createdAt: string;
  updatedAt: string;
}

const COLLECTION = "quotation_requests";
const CACHE_TTL_MS = 30 * 60 * 1000;
const QUOTA_BACKOFF_MS = 2 * 60 * 1000;

interface CacheState {
  loadedAt: number;
  rows: Map<string, QuotationRequestRecord>;
  isFallback: boolean;
}

const g = globalThis as unknown as {
  __qrCache?: CacheState;
  __qrInFlight?: Promise<Map<string, QuotationRequestRecord>>;
  __qrOverlayUpserts?: Map<string, QuotationRequestRecord>;
  __qrOverlayDeletes?: Set<string>;
  __qrQuotaBackoffUntil?: number;
};

if (!g.__qrOverlayUpserts) g.__qrOverlayUpserts = new Map();
if (!g.__qrOverlayDeletes) g.__qrOverlayDeletes = new Set();

function isInBackoff(): boolean {
  return Boolean(g.__qrQuotaBackoffUntil && Date.now() < g.__qrQuotaBackoffUntil);
}

function applyOverlay(base: Map<string, QuotationRequestRecord>): Map<string, QuotationRequestRecord> {
  const out = new Map(base);
  if (g.__qrOverlayDeletes) {
    for (const id of g.__qrOverlayDeletes) out.delete(id);
  }
  if (g.__qrOverlayUpserts) {
    for (const [id, rec] of g.__qrOverlayUpserts) out.set(id, { ...rec });
  }
  return out;
}

async function loadAll(): Promise<Map<string, QuotationRequestRecord>> {
  const existing = g.__qrCache;
  if (existing && !existing.isFallback && Date.now() - existing.loadedAt < CACHE_TTL_MS) {
    return existing.rows;
  }

  if (isInBackoff()) {
    if (existing) return existing.rows;
    const fallback = applyOverlay(new Map());
    g.__qrCache = { loadedAt: Date.now(), rows: fallback, isFallback: true };
    return fallback;
  }

  if (g.__qrInFlight) return g.__qrInFlight;

  g.__qrInFlight = (async () => {
    try {
      const snap = await getAdminDb().collection(COLLECTION).get();
      const rows = new Map<string, QuotationRequestRecord>();
      for (const docSnap of snap.docs) {
        const raw = docSnap.data() as QuotationRequestRecord;
        const id = raw.id || docSnap.id;
        rows.set(id, { ...raw, id });
      }
      g.__qrQuotaBackoffUntil = undefined;
      g.__qrOverlayUpserts?.clear();
      g.__qrOverlayDeletes?.clear();
      g.__qrCache = { loadedAt: Date.now(), rows, isFallback: false };
      return rows;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        g.__qrQuotaBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
        console.warn("[Firestore Quota] quotation_requests read exhausted; using cache/overlay.");
        if (existing) return existing.rows;
        const fallback = applyOverlay(new Map());
        g.__qrCache = { loadedAt: Date.now(), rows: fallback, isFallback: true };
        return fallback;
      }
      throw err;
    }
  })().finally(() => {
    g.__qrInFlight = undefined;
  });

  return g.__qrInFlight;
}

export function generateQuotationCode(type: QuotationRequestType): string {
  const prefix = type === "PURCHASE" ? "PQ" : "RQ";
  const year = new Date().getFullYear();
  const stamp = Date.now().toString(36).slice(-3).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${year}-${stamp}${rand}`;
}

export function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export async function createQuotationRequest(
  input: Omit<QuotationRequestRecord, "id" | "createdAt" | "updatedAt">
): Promise<QuotationRequestRecord> {
  const now = new Date().toISOString();
  const id = `qr_${Date.now().toString(36)}${crypto.randomBytes(6).toString("hex")}`;
  const record: QuotationRequestRecord = {
    ...input,
    id,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await getAdminDb().collection(COLLECTION).doc(id).set(record);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      g.__qrQuotaBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
    }
    throw err;
  }

  if (g.__qrCache) {
    g.__qrCache.rows.set(id, { ...record });
  }
  if (!g.__qrCache || g.__qrCache.isFallback) {
    g.__qrOverlayDeletes?.delete(id);
    g.__qrOverlayUpserts?.set(id, { ...record });
  }
  return record;
}

export async function updateQuotationRequest(
  id: string,
  patch: Partial<QuotationRequestRecord>
): Promise<QuotationRequestRecord | null> {
  const all = await loadAll();
  const current = all.get(id);
  if (!current) return null;

  const updated: QuotationRequestRecord = {
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt,
    updatedAt: new Date().toISOString(),
  };

  try {
    await getAdminDb().collection(COLLECTION).doc(id).set(updated);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      g.__qrQuotaBackoffUntil = Date.now() + QUOTA_BACKOFF_MS;
    }
    throw err;
  }

  if (g.__qrCache) {
    g.__qrCache.rows.set(id, { ...updated });
  }
  if (!g.__qrCache || g.__qrCache.isFallback) {
    g.__qrOverlayDeletes?.delete(id);
    g.__qrOverlayUpserts?.set(id, { ...updated });
  }
  return updated;
}

export async function getQuotationRequestById(
  id: string
): Promise<QuotationRequestRecord | null> {
  const all = await loadAll();
  return all.get(id) ?? null;
}

export async function listQuotationRequests(filters?: {
  userId?: string;
  requestType?: QuotationRequestType;
  status?: QuotationRequestStatus;
  q?: string;
}): Promise<QuotationRequestRecord[]> {
  const all = await loadAll();
  let list = Array.from(all.values());

  if (filters?.userId) {
    list = list.filter((r) => r.userId === filters.userId);
  }
  if (filters?.requestType) {
    list = list.filter((r) => r.requestType === filters.requestType);
  }
  if (filters?.status) {
    list = list.filter((r) => r.status === filters.status);
  }
  if (filters?.q) {
    const needle = filters.q.toLowerCase();
    list = list.filter(
      (r) =>
        r.requestCode.toLowerCase().includes(needle) ||
        r.customerName.toLowerCase().includes(needle) ||
        r.customerEmail.toLowerCase().includes(needle) ||
        r.productName.toLowerCase().includes(needle) ||
        r.productSku.toLowerCase().includes(needle)
    );
  }

  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getQuotationRequestByCode(
  requestCode: string
): Promise<QuotationRequestRecord | null> {
  const needle = requestCode.trim().toUpperCase();
  if (!needle) return null;
  const all = await loadAll();
  for (const rec of all.values()) {
    if (rec.requestCode.toUpperCase() === needle) return rec;
  }
  return null;
}

const QUOTATION_CODE_REGEX = /\b((?:PQ|RQ)-\d{4}-[A-Z0-9]+)\b/i;

export function extractQuotationCode(text: string | null | undefined): string | null {
  if (!text) return null;
  const m = text.match(QUOTATION_CODE_REGEX);
  return m ? m[1].toUpperCase() : null;
}

export function isQuotationNotificationType(type: string | null | undefined): boolean {
  if (!type) return false;
  return type.toUpperCase().includes("QUOTATION");
}

export function resolveQuotationForNotification(
  notification: {
    type?: string | null;
    title?: string | null;
    message?: string | null;
    quotationRequestId?: string | null;
    quotationRequestCode?: string | null;
  },
  byId: Map<string, QuotationRequestRecord>,
  byCode: Map<string, QuotationRequestRecord>
): QuotationRequestRecord | null {
  if (notification.quotationRequestId) {
    const found = byId.get(notification.quotationRequestId);
    if (found) return found;
  }
  if (notification.quotationRequestCode) {
    const found = byCode.get(notification.quotationRequestCode.toUpperCase());
    if (found) return found;
  }
  const codeFromTitle = extractQuotationCode(notification.title);
  if (codeFromTitle) {
    const found = byCode.get(codeFromTitle);
    if (found) return found;
  }
  const codeFromMsg = extractQuotationCode(notification.message);
  if (codeFromMsg) {
    const found = byCode.get(codeFromMsg);
    if (found) return found;
  }
  return null;
}

