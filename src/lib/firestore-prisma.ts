import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getAdminDb } from "@/lib/firebase-admin";
import seedData from "@/lib/firestore-seed-data.json";

type Doc = Record<string, any>;

interface RelationDef {
  type: "one" | "many" | "belongsTo";
  target: ModelKey;
  localField: string;
  foreignField: string;
}

type ModelKey =
  | "role"
  | "user"
  | "address"
  | "productCategory"
  | "product"
  | "productImage"
  | "productFeature"
  | "inventory"
  | "inventoryTransaction"
  | "bookingRequest"
  | "bookingItem"
  | "rentalDetail"
  | "quotation"
  | "payment"
  | "paymentProof"
  | "shipment"
  | "notification"
  | "bookingStatusHistory"
  | "auditLog"
  | "siteSetting"
  | "cartItemRecord";

const MODEL_META: Record<
  ModelKey,
  {
    collection: string;
    pk: string;
    hasCreatedAt?: boolean;
    hasUpdatedAt?: boolean;
    dateFields?: string[];
    defaults?: () => Doc;
    relations: Record<string, RelationDef>;
  }
> = {
  role: {
    collection: "roles",
    pk: "id",
    hasCreatedAt: true,
    dateFields: ["createdAt"],
    defaults: () => ({ description: null }),
    relations: {
      users: { type: "many", target: "user", localField: "id", foreignField: "roleId" },
    },
  },
  user: {
    collection: "users",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt"],
    defaults: () => ({ phone: null, companyName: null, isActive: true }),
    relations: {
      role: { type: "belongsTo", target: "role", localField: "roleId", foreignField: "id" },
      addresses: { type: "many", target: "address", localField: "id", foreignField: "userId" },
      bookings: { type: "many", target: "bookingRequest", localField: "id", foreignField: "userId" },
      approvedBookings: { type: "many", target: "bookingRequest", localField: "id", foreignField: "approvedById" },
      issuedQuotations: { type: "many", target: "quotation", localField: "id", foreignField: "issuedById" },
      verifiedPayments: { type: "many", target: "payment", localField: "id", foreignField: "verifiedById" },
      updatedShipments: { type: "many", target: "shipment", localField: "id", foreignField: "updatedById" },
      inventoryActions: { type: "many", target: "inventoryTransaction", localField: "id", foreignField: "performedById" },
      statusChanges: { type: "many", target: "bookingStatusHistory", localField: "id", foreignField: "changedById" },
      notifications: { type: "many", target: "notification", localField: "id", foreignField: "userId" },
      auditLogs: { type: "many", target: "auditLog", localField: "id", foreignField: "actorId" },
    },
  },
  address: {
    collection: "addresses",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt"],
    defaults: () => ({ label: "Primary", line2: null, country: "Country Placeholder", isDefault: false }),
    relations: {
      user: { type: "belongsTo", target: "user", localField: "userId", foreignField: "id" },
    },
  },
  productCategory: {
    collection: "product_categories",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt"],
    defaults: () => ({ description: null, imageUrl: null, isActive: true, sortOrder: 0 }),
    relations: {
      products: { type: "many", target: "product", localField: "id", foreignField: "categoryId" },
    },
  },
  product: {
    collection: "products",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt"],
    defaults: () => ({
      name: "<PRODUCT_NAME>",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      technicalSpecs: null,
      rentalConditions: null,
      termsConditions: null,
      buyPrice: null,
      rentPrice: null,
      rentalBasis: "DAILY",
      minRentalQty: 1,
      maxRentalQty: 10,
      securityDeposit: null,
      prepBufferDays: 1,
      condition: "NEW",
      buyEnabled: true,
      rentEnabled: true,
      isFeatured: false,
      isActive: true,
    }),
    relations: {
      category: { type: "belongsTo", target: "productCategory", localField: "categoryId", foreignField: "id" },
      images: { type: "many", target: "productImage", localField: "id", foreignField: "productId" },
      features: { type: "many", target: "productFeature", localField: "id", foreignField: "productId" },
      inventory: { type: "one", target: "inventory", localField: "id", foreignField: "productId" },
      bookingItems: { type: "many", target: "bookingItem", localField: "id", foreignField: "productId" },
      cartItems: { type: "many", target: "cartItemRecord", localField: "id", foreignField: "productId" },
    },
  },
  productImage: {
    collection: "product_images",
    pk: "id",
    defaults: () => ({ altText: "<PRODUCT_NAME>", isPrimary: false, sortOrder: 0 }),
    relations: {
      product: { type: "belongsTo", target: "product", localField: "productId", foreignField: "id" },
    },
  },
  productFeature: {
    collection: "product_features",
    pk: "id",
    defaults: () => ({ iconName: "CheckCircle2", title: "<FEATURES>", description: null, sortOrder: 0 }),
    relations: {
      product: { type: "belongsTo", target: "product", localField: "productId", foreignField: "id" },
    },
  },
  inventory: {
    collection: "inventory",
    pk: "id",
    hasUpdatedAt: true,
    dateFields: ["updatedAt"],
    defaults: () => ({
      totalQuantity: 0,
      availableQuantity: 0,
      reservedQuantity: 0,
      rentedQuantity: 0,
      soldQuantity: 0,
      damagedQuantity: 0,
      reorderThreshold: 3,
    }),
    relations: {
      product: { type: "belongsTo", target: "product", localField: "productId", foreignField: "id" },
      transactions: { type: "many", target: "inventoryTransaction", localField: "id", foreignField: "inventoryId" },
    },
  },
  inventoryTransaction: {
    collection: "inventory_transactions",
    pk: "id",
    hasCreatedAt: true,
    dateFields: ["createdAt"],
    defaults: () => ({ bookingRequestId: null, notes: null, performedById: null }),
    relations: {
      inventory: { type: "belongsTo", target: "inventory", localField: "inventoryId", foreignField: "id" },
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      performedBy: { type: "belongsTo", target: "user", localField: "performedById", foreignField: "id" },
    },
  },
  bookingRequest: {
    collection: "booking_requests",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt", "approvedAt", "confirmedAt"],
    defaults: () => ({
      status: "PENDING_ADMIN_VERIFICATION",
      paymentStatus: "NOT_INITIATED",
      eventLocation: null,
      notes: null,
      rejectionReason: null,
      idempotencyKey: null,
      approvedAt: null,
      approvedById: null,
      confirmedAt: null,
    }),
    relations: {
      user: { type: "belongsTo", target: "user", localField: "userId", foreignField: "id" },
      approvedBy: { type: "belongsTo", target: "user", localField: "approvedById", foreignField: "id" },
      items: { type: "many", target: "bookingItem", localField: "id", foreignField: "bookingRequestId" },
      rentalDetail: { type: "one", target: "rentalDetail", localField: "id", foreignField: "bookingRequestId" },
      quotation: { type: "one", target: "quotation", localField: "id", foreignField: "bookingRequestId" },
      payments: { type: "many", target: "payment", localField: "id", foreignField: "bookingRequestId" },
      shipment: { type: "one", target: "shipment", localField: "id", foreignField: "bookingRequestId" },
      notifications: { type: "many", target: "notification", localField: "id", foreignField: "bookingRequestId" },
      statusHistory: { type: "many", target: "bookingStatusHistory", localField: "id", foreignField: "bookingRequestId" },
      inventoryTransactions: { type: "many", target: "inventoryTransaction", localField: "id", foreignField: "bookingRequestId" },
    },
  },
  bookingItem: {
    collection: "booking_items",
    pk: "id",
    defaults: () => ({ unitPrice: null, securityDeposit: null, lineTotal: null }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      product: { type: "belongsTo", target: "product", localField: "productId", foreignField: "id" },
    },
  },
  rentalDetail: {
    collection: "rental_details",
    pk: "id",
    hasUpdatedAt: true,
    dateFields: ["startDate", "endDate", "returnDate", "updatedAt"],
    defaults: () => ({ bufferDays: 1, eventLocation: null, rentalStatus: "PENDING", returnDate: null, inspectionNotes: null }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
    },
  },
  quotation: {
    collection: "quotations",
    pk: "id",
    hasUpdatedAt: true,
    dateFields: ["paymentDeadline", "issuedAt", "updatedAt"],
    defaults: () => ({ taxAmount: 0, deliveryCharge: 0, securityDeposit: 0, discountAmount: 0, notes: null, issuedById: null, issuedAt: new Date() }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      issuedBy: { type: "belongsTo", target: "user", localField: "issuedById", foreignField: "id" },
    },
  },
  payment: {
    collection: "payments",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["verifiedAt", "createdAt", "updatedAt"],
    defaults: () => ({
      method: "MANUAL_TRANSFER",
      status: "AWAITING_PAYMENT",
      transactionReference: null,
      gatewayOrderId: null,
      gatewayPaymentId: null,
      remarks: null,
      verifiedById: null,
      verifiedAt: null,
    }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      verifiedBy: { type: "belongsTo", target: "user", localField: "verifiedById", foreignField: "id" },
      proofs: { type: "many", target: "paymentProof", localField: "id", foreignField: "paymentId" },
    },
  },
  paymentProof: {
    collection: "payment_proofs",
    pk: "id",
    dateFields: ["uploadedAt"],
    defaults: () => ({ uploadedAt: new Date() }),
    relations: {
      payment: { type: "belongsTo", target: "payment", localField: "paymentId", foreignField: "id" },
    },
  },
  shipment: {
    collection: "shipments",
    pk: "id",
    hasUpdatedAt: true,
    dateFields: ["dispatchDate", "expectedDeliveryDate", "deliveredDate", "updatedAt"],
    defaults: () => ({
      status: "ORDER_PROCESSING",
      shippingPartner: null,
      trackingNumber: null,
      dispatchDate: null,
      expectedDeliveryDate: null,
      deliveredDate: null,
      remarks: null,
      updatedById: null,
    }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      updatedBy: { type: "belongsTo", target: "user", localField: "updatedById", foreignField: "id" },
    },
  },
  notification: {
    collection: "notifications",
    pk: "id",
    hasCreatedAt: true,
    dateFields: ["readAt", "createdAt"],
    defaults: () => ({
      bookingRequestId: null,
      quotationRequestId: null,
      quotationRequestCode: null,
      channel: "IN_APP",
      deliveryStatus: "DELIVERED",
      isRead: false,
      readAt: null,
    }),
    relations: {
      user: { type: "belongsTo", target: "user", localField: "userId", foreignField: "id" },
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
    },
  },
  bookingStatusHistory: {
    collection: "booking_status_history",
    pk: "id",
    hasCreatedAt: true,
    dateFields: ["createdAt"],
    defaults: () => ({ fromStatus: null, changedById: null, note: null }),
    relations: {
      bookingRequest: { type: "belongsTo", target: "bookingRequest", localField: "bookingRequestId", foreignField: "id" },
      changedBy: { type: "belongsTo", target: "user", localField: "changedById", foreignField: "id" },
    },
  },
  auditLog: {
    collection: "audit_logs",
    pk: "id",
    hasCreatedAt: true,
    dateFields: ["createdAt"],
    defaults: () => ({ actorId: null, metadata: null, ipAddress: null }),
    relations: {
      actor: { type: "belongsTo", target: "user", localField: "actorId", foreignField: "id" },
    },
  },
  siteSetting: {
    collection: "site_settings",
    pk: "key",
    hasUpdatedAt: true,
    dateFields: ["updatedAt"],
    defaults: () => ({ value: {} }),
    relations: {},
  },
  cartItemRecord: {
    collection: "cart_items",
    pk: "id",
    hasCreatedAt: true,
    hasUpdatedAt: true,
    dateFields: ["createdAt", "updatedAt"],
    defaults: () => ({ userId: null, quantity: 1, startDate: null, endDate: null, eventLocation: null }),
    relations: {
      product: { type: "belongsTo", target: "product", localField: "productId", foreignField: "id" },
    },
  },
};

function genId(): string {
  return `fs_${Date.now().toString(36)}${crypto.randomBytes(6).toString("hex")}`;
}

const CATALOG_CACHE_TTL_MS = 60 * 60 * 1000; // 60 minutes (updated immediately on in-app writes)
const OPERATIONAL_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (updated immediately on in-app writes)
const QUOTA_BACKOFF_MS = 2 * 60 * 1000; // 2 minutes backoff when Firestore daily quota is exhausted

const CATALOG_MODELS = new Set<ModelKey>([
  "role",
  "productCategory",
  "product",
  "productImage",
  "productFeature",
  "siteSetting",
]);

function getModelCacheTtl(model: ModelKey): number {
  return CATALOG_MODELS.has(model) ? CATALOG_CACHE_TTL_MS : OPERATIONAL_CACHE_TTL_MS;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err) return false;
  const code = (err as { code?: unknown }).code;
  if (code === 8 || code === "RESOURCE_EXHAUSTED") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /RESOURCE_EXHAUSTED|Quota exceeded/i.test(msg);
}

export function isCollectionUsingFallback(model: ModelKey): boolean {
  return Boolean(colCache.get(model)?.isFallback);
}

interface CacheEntry {
  loadedAt: number;
  rows: Map<string, Doc>;
  isFallback?: boolean;
}

interface ConfirmedOverlay {
  upserts: Map<string, Doc>;
  deletes: Set<string>;
}

const globalCache = globalThis as unknown as {
  __fsColCache?: Map<ModelKey, CacheEntry>;
  __fsColInFlight?: Map<ModelKey, Promise<Map<string, Doc>>>;
  __fsConfirmedOverlay?: Map<ModelKey, ConfirmedOverlay>;
  __fsQuotaBackoffUntil?: number;
  __fsLastQuotaWarnAt?: number;
  __fsTxMutatedModels?: Set<ModelKey>;
  __fsTxQueue?: Promise<unknown>;
};
if (!globalCache.__fsColCache) {
  globalCache.__fsColCache = new Map();
}
if (!globalCache.__fsColInFlight) {
  globalCache.__fsColInFlight = new Map();
}
if (!globalCache.__fsConfirmedOverlay) {
  globalCache.__fsConfirmedOverlay = new Map();
}
const colCache = globalCache.__fsColCache;
const colInFlight = globalCache.__fsColInFlight;
const colOverlay = globalCache.__fsConfirmedOverlay;

function getOverlay(model: ModelKey): ConfirmedOverlay {
  let entry = colOverlay.get(model);
  if (!entry) {
    entry = { upserts: new Map(), deletes: new Set() };
    colOverlay.set(model, entry);
  }
  return entry;
}

function markQuotaBackoff(context: string): void {
  const now = Date.now();
  globalCache.__fsQuotaBackoffUntil = now + QUOTA_BACKOFF_MS;
  if (!globalCache.__fsLastQuotaWarnAt || now - globalCache.__fsLastQuotaWarnAt > 30_000) {
    globalCache.__fsLastQuotaWarnAt = now;
    console.warn(
      `[Firestore Quota] ${context} hit RESOURCE_EXHAUSTED. Serving cached/fallback reads for ${Math.round(
        QUOTA_BACKOFF_MS / 1000
      )}s.`
    );
  }
}

function isInQuotaBackoff(): boolean {
  return Boolean(globalCache.__fsQuotaBackoffUntil && Date.now() < globalCache.__fsQuotaBackoffUntil);
}

function buildSeedFallbackRows(model: ModelKey): Map<string, Doc> {
  const meta = MODEL_META[model];
  const rawList = (seedData as Record<string, Doc[]>)[meta.collection];
  const rows = new Map<string, Doc>();
  if (Array.isArray(rawList)) {
    for (const raw of rawList) {
      const data = hydrateDoc(model, raw);
      const id = String(data[meta.pk] ?? "");
      if (!id) continue;
      data[meta.pk] = id;
      rows.set(id, data);
    }
  }
  const overlay = colOverlay.get(model);
  if (overlay) {
    for (const deletedId of overlay.deletes) {
      rows.delete(deletedId);
    }
    for (const [id, doc] of overlay.upserts) {
      rows.set(id, { ...doc });
    }
  }
  return rows;
}

function toFirestoreValue(val: unknown): unknown {
  if (val === undefined) return null;
  if (val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object" && val !== null) {
    // Handle Prisma.JsonNull / DbNull objects gracefully
    if (val.constructor?.name === "NullTypes" || Object.keys(val).length === 0 && (val as any).toString?.() === "[object Object]") {
      if (Array.isArray(val)) return [];
    }
    if (Array.isArray(val)) return val.map(toFirestoreValue);
    const out: Doc = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) out[k] = toFirestoreValue(v);
    }
    return out;
  }
  return val;
}

function hydrateDoc(model: ModelKey, raw: Doc): Doc {
  const meta = MODEL_META[model];
  const out: Doc = { ...raw };
  for (const df of meta.dateFields ?? []) {
    const v = out[df];
    if (v === null || v === undefined) continue;
    if (v instanceof Date) continue;
    if (typeof v === "object" && typeof v.toDate === "function") {
      out[df] = v.toDate();
    } else if (typeof v === "string") {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) out[df] = d;
    }
  }
  return out;
}

function serializeForStorage(doc: Doc): Doc {
  const clean: Doc = {};
  for (const [k, v] of Object.entries(doc)) {
    if (v === undefined) continue;
    clean[k] = toFirestoreValue(v);
  }
  return clean;
}

const seedGlobal = globalThis as unknown as {
  __fsSeeded?: boolean;
  __fsSeedPromise?: Promise<void>;
};

async function ensureFirestoreSeeded(): Promise<void> {
  if (seedGlobal.__fsSeeded) return;
  if (isInQuotaBackoff()) return;
  if (seedGlobal.__fsSeedPromise) return seedGlobal.__fsSeedPromise;

  seedGlobal.__fsSeedPromise = (async () => {
    try {
      const db = getAdminDb();
      const markerRef = db.collection("_server_config").doc("seeded");
      const marker = await markerRef.get();
      if (marker.exists) {
        seedGlobal.__fsSeeded = true;
        return;
      }

      const entries = Object.entries(seedData as Record<string, Doc[]>);
      const ops: Array<{ collection: string; id: string; doc: Doc }> = [];
      for (const [colName, rows] of entries) {
        if (!Array.isArray(rows)) continue;
        const pk = colName === "site_settings" ? "key" : "id";
        for (const row of rows) {
          const id = row?.[pk];
          if (!id) continue;
          ops.push({ collection: colName, id: String(id), doc: serializeForStorage(row) });
        }
      }

      const chunkSize = 200;
      for (let i = 0; i < ops.length; i += chunkSize) {
        const batch = db.batch();
        for (const op of ops.slice(i, i + chunkSize)) {
          batch.set(db.collection(op.collection).doc(op.id), op.doc, { merge: false });
        }
        await batch.commit();
      }

      // Persist initial CSPRNG session signing secret alongside marker
      const sessionRef = db.collection("_server_config").doc("session");
      const sessionSnap = await sessionRef.get();
      if (!sessionSnap.exists) {
        await sessionRef.set({
          signingKey: crypto.randomBytes(32).toString("base64url"),
          createdAt: new Date().toISOString(),
        });
      }

      await markerRef.set({
        seededAt: new Date().toISOString(),
        totalDocs: ops.length,
        version: 1,
      });
      seedGlobal.__fsSeeded = true;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        markQuotaBackoff("ensureFirestoreSeeded");
        return;
      }
      throw err;
    }
  })().finally(() => {
    seedGlobal.__fsSeedPromise = undefined;
  });

  return seedGlobal.__fsSeedPromise;
}

async function loadCollection(model: ModelKey, force = false): Promise<Map<string, Doc>> {
  const existing = colCache.get(model);
  const ttl = getModelCacheTtl(model);
  if (!force && existing && !existing.isFallback && Date.now() - existing.loadedAt < ttl) {
    return existing.rows;
  }

  if (!force && isInQuotaBackoff()) {
    if (existing) return existing.rows;
    const fallbackRows = buildSeedFallbackRows(model);
    colCache.set(model, { loadedAt: Date.now(), rows: fallbackRows, isFallback: true });
    return fallbackRows;
  }

  const inFlight = colInFlight.get(model);
  if (inFlight) return inFlight;

  const promise = (async () => {
    await ensureFirestoreSeeded();

    if (isInQuotaBackoff()) {
      if (existing) return existing.rows;
      const fallbackRows = buildSeedFallbackRows(model);
      colCache.set(model, { loadedAt: Date.now(), rows: fallbackRows, isFallback: true });
      return fallbackRows;
    }

    const meta = MODEL_META[model];
    try {
      const snap = await getAdminDb().collection(meta.collection).get();
      const rows = new Map<string, Doc>();
      for (const docSnap of snap.docs) {
        const data = hydrateDoc(model, docSnap.data());
        const id = String(data[meta.pk] ?? docSnap.id);
        data[meta.pk] = id;
        rows.set(id, data);
      }
      globalCache.__fsQuotaBackoffUntil = undefined;
      colOverlay.delete(model);
      colCache.set(model, { loadedAt: Date.now(), rows, isFallback: false });
      return rows;
    } catch (err) {
      if (isQuotaExceededError(err)) {
        markQuotaBackoff(`loadCollection(${meta.collection})`);
        if (existing) return existing.rows;
        const fallbackRows = buildSeedFallbackRows(model);
        colCache.set(model, { loadedAt: Date.now(), rows: fallbackRows, isFallback: true });
        return fallbackRows;
      }
      throw err;
    }
  })().finally(() => {
    colInFlight.delete(model);
  });

  colInFlight.set(model, promise);
  return promise;
}

function invalidateModel(model: ModelKey) {
  colCache.delete(model);
}

async function writeDoc(model: ModelKey, doc: Doc): Promise<void> {
  const meta = MODEL_META[model];
  const id = String(doc[meta.pk]);
  try {
    await getAdminDb().collection(meta.collection).doc(id).set(serializeForStorage(doc));
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markQuotaBackoff(`writeDoc(${meta.collection})`);
    }
    throw err;
  }
  globalCache.__fsTxMutatedModels?.add(model);
  const cached = colCache.get(model);
  if (cached) {
    cached.rows.set(id, { ...doc });
  }
  if (!cached || cached.isFallback) {
    const overlay = getOverlay(model);
    overlay.deletes.delete(id);
    overlay.upserts.set(id, { ...doc });
  }
}

async function removeDoc(model: ModelKey, id: string): Promise<void> {
  const meta = MODEL_META[model];
  try {
    await getAdminDb().collection(meta.collection).doc(id).delete();
  } catch (err) {
    if (isQuotaExceededError(err)) {
      markQuotaBackoff(`removeDoc(${meta.collection})`);
    }
    throw err;
  }
  globalCache.__fsTxMutatedModels?.add(model);
  const cached = colCache.get(model);
  if (cached) {
    cached.rows.delete(id);
  }
  if (!cached || cached.isFallback) {
    const overlay = getOverlay(model);
    overlay.upserts.delete(id);
    overlay.deletes.add(id);
  }
}

function comparable(v: unknown): number | string | boolean | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.getTime();
  if (typeof v === "boolean" || typeof v === "number" || typeof v === "string") return v;
  return String(v);
}

function compareValues(a: unknown, b: unknown): number {
  const ca = comparable(a);
  const cb = comparable(b);
  if (ca === cb) return 0;
  if (ca === null) return 1;
  if (cb === null) return -1;
  if (typeof ca === "number" && typeof cb === "number") return ca - cb;
  if (typeof ca === "boolean" && typeof cb === "boolean") return Number(ca) - Number(cb);
  return String(ca).localeCompare(String(cb));
}

async function matchFilterValue(
  actual: unknown,
  cond: unknown,
  _model?: ModelKey
): Promise<boolean> {
  if (cond === undefined) return true;
  if (cond === null) return actual === null || actual === undefined;
  if (cond instanceof Date) {
    return actual instanceof Date
      ? actual.getTime() === cond.getTime()
      : new Date(String(actual)).getTime() === cond.getTime();
  }
  if (typeof cond !== "object" || Array.isArray(cond)) {
    return comparable(actual) === comparable(cond);
  }

  const op = cond as Doc;
  const insensitive = op.mode === "insensitive";

  if ("equals" in op && op.equals !== undefined) {
    if (op.equals === null) {
      if (actual !== null && actual !== undefined) return false;
    } else if (insensitive && typeof actual === "string" && typeof op.equals === "string") {
      if (actual.toLowerCase() !== op.equals.toLowerCase()) return false;
    } else if (comparable(actual) !== comparable(op.equals)) {
      return false;
    }
  }
  if ("in" in op && Array.isArray(op.in)) {
    const ok = op.in.some((v) => comparable(v) === comparable(actual));
    if (!ok) return false;
  }
  if ("notIn" in op && Array.isArray(op.notIn)) {
    const hit = op.notIn.some((v) => comparable(v) === comparable(actual));
    if (hit) return false;
  }
  if ("not" in op && op.not !== undefined) {
    const matched = await matchFilterValue(actual, op.not);
    if (matched) return false;
  }
  if ("contains" in op && op.contains !== undefined) {
    const a = String(actual ?? "");
    const b = String(op.contains);
    const hit = insensitive ? a.toLowerCase().includes(b.toLowerCase()) : a.includes(b);
    if (!hit) return false;
  }
  if ("startsWith" in op && op.startsWith !== undefined) {
    const a = String(actual ?? "");
    const b = String(op.startsWith);
    const hit = insensitive ? a.toLowerCase().startsWith(b.toLowerCase()) : a.startsWith(b);
    if (!hit) return false;
  }
  if ("endsWith" in op && op.endsWith !== undefined) {
    const a = String(actual ?? "");
    const b = String(op.endsWith);
    const hit = insensitive ? a.toLowerCase().endsWith(b.toLowerCase()) : a.endsWith(b);
    if (!hit) return false;
  }
  if ("gt" in op && op.gt !== undefined) {
    if (actual === null || actual === undefined) return false;
    if (compareValues(actual, op.gt) <= 0) return false;
  }
  if ("gte" in op && op.gte !== undefined) {
    if (actual === null || actual === undefined) return false;
    if (compareValues(actual, op.gte) < 0) return false;
  }
  if ("lt" in op && op.lt !== undefined) {
    if (actual === null || actual === undefined) return false;
    if (compareValues(actual, op.lt) >= 0) return false;
  }
  if ("lte" in op && op.lte !== undefined) {
    if (actual === null || actual === undefined) return false;
    if (compareValues(actual, op.lte) > 0) return false;
  }
  return true;
}

async function matchesWhere(model: ModelKey, row: Doc, where?: Doc): Promise<boolean> {
  if (!where) return true;
  const meta = MODEL_META[model];

  for (const [key, val] of Object.entries(where)) {
    if (val === undefined) continue;
    if (key === "AND") {
      const list = Array.isArray(val) ? val : [val];
      for (const sub of list) {
        if (!(await matchesWhere(model, row, sub))) return false;
      }
      continue;
    }
    if (key === "OR") {
      const list = Array.isArray(val) ? val : [val];
      let any = false;
      for (const sub of list) {
        if (await matchesWhere(model, row, sub)) {
          any = true;
          break;
        }
      }
      if (!any) return false;
      continue;
    }
    if (key === "NOT") {
      const list = Array.isArray(val) ? val : [val];
      for (const sub of list) {
        if (await matchesWhere(model, row, sub)) return false;
      }
      continue;
    }

    // Composite unique key support (e.g. cartToken_itemKey)
    if (key === "cartToken_itemKey" && typeof val === "object" && val !== null) {
      if (row.cartToken !== val.cartToken || row.itemKey !== val.itemKey) return false;
      continue;
    }

    const rel = meta.relations[key];
    if (rel) {
      const targetRows = await loadCollection(rel.target);
      if (rel.type === "many") {
        const children = Array.from(targetRows.values()).filter(
          (c) => c[rel.foreignField] === row[rel.localField]
        );
        if (val && typeof val === "object") {
          if ("some" in val) {
            let found = false;
            for (const c of children) {
              if (await matchesWhere(rel.target, c, val.some)) {
                found = true;
                break;
              }
            }
            if (!found) return false;
          }
          if ("none" in val) {
            for (const c of children) {
              if (await matchesWhere(rel.target, c, val.none)) return false;
            }
          }
          if ("every" in val) {
            for (const c of children) {
              if (!(await matchesWhere(rel.target, c, val.every))) return false;
            }
          }
        }
        continue;
      }

      // one / belongsTo
      let related: Doc | undefined;
      if (rel.type === "belongsTo") {
        const fk = row[rel.localField];
        related = fk ? targetRows.get(String(fk)) : undefined;
      } else {
        related = Array.from(targetRows.values()).find(
          (c) => c[rel.foreignField] === row[rel.localField]
        );
      }
      if (val === null) {
        if (related) return false;
        continue;
      }
      if (val && typeof val === "object") {
        if ("is" in val) {
          if (val.is === null) {
            if (related) return false;
          } else {
            if (!related) return false;
            if (!(await matchesWhere(rel.target, related, val.is))) return false;
          }
          continue;
        }
        if ("isNot" in val) {
          if (val.isNot === null) {
            if (!related) return false;
          } else if (related && (await matchesWhere(rel.target, related, val.isNot))) {
            return false;
          }
          continue;
        }
        if (!related) return false;
        if (!(await matchesWhere(rel.target, related, val))) return false;
      }
      continue;
    }

    if (!(await matchFilterValue(row[key], val, model))) return false;
  }
  return true;
}

function applyOrderBy(rows: Doc[], orderBy?: Doc | Doc[]): Doc[] {
  if (!orderBy) return rows;
  const list = Array.isArray(orderBy) ? orderBy : [orderBy];
  return [...rows].sort((a, b) => {
    for (const spec of list) {
      for (const [k, dir] of Object.entries(spec)) {
        const order = dir === "desc" ? -1 : 1;
        const cmp = compareValues(a[k], b[k]);
        if (cmp !== 0) return cmp * order;
      }
    }
    return 0;
  });
}

async function projectDoc(model: ModelKey, row: Doc, args?: { select?: Doc; include?: Doc }): Promise<Doc> {
  const meta = MODEL_META[model];
  const select = args?.select;
  const include = args?.include;

  if (!select && !include) {
    return { ...row };
  }

  const out: Doc = {};
  if (select) {
    for (const [k, spec] of Object.entries(select)) {
      if (!spec) continue;
      if (k === "_count" && typeof spec === "object" && spec.select) {
        const counts: Doc = {};
        for (const [rk, rv] of Object.entries(spec.select)) {
          if (!rv) continue;
          const rel = meta.relations[rk];
          if (rel && rel.type === "many") {
            const tr = await loadCollection(rel.target);
            counts[rk] = Array.from(tr.values()).filter(
              (c) => c[rel.foreignField] === row[rel.localField]
            ).length;
          }
        }
        out._count = counts;
        continue;
      }
      const rel = meta.relations[k];
      if (rel) {
        out[k] = await resolveRelation(rel, row, spec === true ? undefined : spec);
      } else {
        out[k] = row[k];
      }
    }
    return out;
  }

  // include mode: copy all scalar fields + requested relations
  Object.assign(out, row);
  if (include) {
    for (const [k, spec] of Object.entries(include)) {
      if (!spec) continue;
      if (k === "_count" && typeof spec === "object" && spec.select) {
        const counts: Doc = {};
        for (const [rk, rv] of Object.entries(spec.select)) {
          if (!rv) continue;
          const rel = meta.relations[rk];
          if (rel && rel.type === "many") {
            const tr = await loadCollection(rel.target);
            counts[rk] = Array.from(tr.values()).filter(
              (c) => c[rel.foreignField] === row[rel.localField]
            ).length;
          }
        }
        out._count = counts;
        continue;
      }
      const rel = meta.relations[k];
      if (rel) {
        out[k] = await resolveRelation(rel, row, spec === true ? undefined : spec);
      }
    }
  }
  return out;
}

async function resolveRelation(
  rel: RelationDef,
  parentRow: Doc,
  subArgs?: Doc
): Promise<Doc | Doc[] | null> {
  const targetRows = await loadCollection(rel.target);
  if (rel.type === "many") {
    let matches = Array.from(targetRows.values()).filter(
      (c) => c[rel.foreignField] === parentRow[rel.localField]
    );
    if (subArgs?.where) {
      const filtered: Doc[] = [];
      for (const m of matches) {
        if (await matchesWhere(rel.target, m, subArgs.where)) filtered.push(m);
      }
      matches = filtered;
    }
    matches = applyOrderBy(matches, subArgs?.orderBy);
    if (typeof subArgs?.skip === "number") matches = matches.slice(subArgs.skip);
    if (typeof subArgs?.take === "number") matches = matches.slice(0, subArgs.take);
    return Promise.all(matches.map((m) => projectDoc(rel.target, m, subArgs)));
  }

  let match: Doc | undefined;
  if (rel.type === "belongsTo") {
    const fk = parentRow[rel.localField];
    match = fk ? targetRows.get(String(fk)) : undefined;
  } else {
    match = Array.from(targetRows.values()).find(
      (c) => c[rel.foreignField] === parentRow[rel.localField]
    );
  }
  if (!match) return null;
  return projectDoc(rel.target, match, subArgs);
}

async function cascadeDeleteChildren(model: ModelKey, row: Doc): Promise<void> {
  const meta = MODEL_META[model];
  const cascadeMap: Partial<Record<ModelKey, string[]>> = {
    product: ["images", "features", "inventory", "cartItems"],
    bookingRequest: ["items", "rentalDetail", "quotation", "payments", "shipment", "statusHistory"],
    payment: ["proofs"],
    inventory: ["transactions"],
  };
  const relNames = cascadeMap[model];
  if (!relNames) return;
  for (const rn of relNames) {
    const rel = meta.relations[rn];
    if (!rel) continue;
    const tRows = await loadCollection(rel.target);
    const children = Array.from(tRows.values()).filter(
      (c) => c[rel.foreignField] === row[rel.localField]
    );
    for (const c of children) {
      await cascadeDeleteChildren(rel.target, c);
      await removeDoc(rel.target, String(c[MODEL_META[rel.target].pk]));
    }
  }
}

async function applyFieldUpdate(current: Doc, patch: Doc): Promise<Doc> {
  const next = { ...current };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      if ("increment" in v) {
        next[k] = Number(next[k] ?? 0) + Number((v as Doc).increment);
        continue;
      }
      if ("decrement" in v) {
        next[k] = Number(next[k] ?? 0) - Number((v as Doc).decrement);
        continue;
      }
      if ("set" in v) {
        next[k] = (v as Doc).set;
        continue;
      }
    }
    next[k] = v;
  }
  return next;
}

async function handleCreate(model: ModelKey, args: Doc): Promise<Doc> {
  const meta = MODEL_META[model];
  const rawData: Doc = args.data ?? {};
  const scalarData: Doc = {};
  const nestedOps: Array<[string, Doc]> = [];

  for (const [k, v] of Object.entries(rawData)) {
    if (v === undefined) continue;
    if (meta.relations[k]) {
      nestedOps.push([k, v as Doc]);
    } else if (v && typeof v === "object" && v.constructor?.name === "NullTypes") {
      scalarData[k] = null;
    } else {
      scalarData[k] = v;
    }
  }

  const now = new Date();
  const doc: Doc = {
    ...(meta.defaults ? meta.defaults() : {}),
    ...scalarData,
  };
  if (!doc[meta.pk]) {
    doc[meta.pk] = genId();
  }
  if (meta.hasCreatedAt && !doc.createdAt) doc.createdAt = now;
  if (meta.hasUpdatedAt) doc.updatedAt = now;

  // Handle belongsTo connect before saving doc
  for (const [rk, op] of nestedOps) {
    const rel = meta.relations[rk];
    if (rel.type === "belongsTo" && op && typeof op === "object" && op.connect) {
      const targetRows = await loadCollection(rel.target);
      const found = Array.from(targetRows.values()).find((r) =>
        Object.entries(op.connect).every(([ck, cv]) => r[ck] === cv)
      );
      if (found) doc[rel.localField] = found[rel.foreignField];
    }
  }

  await writeDoc(model, doc);

  // Handle nested creates for one/many child relations
  for (const [rk, op] of nestedOps) {
    const rel = meta.relations[rk];
    if (rel.type === "belongsTo" || !op || typeof op !== "object") continue;

    if (rel.type === "one" && op.create) {
      await handleCreate(rel.target, {
        data: { ...op.create, [rel.foreignField]: doc[rel.localField] },
      });
    } else if (rel.type === "many") {
      if (op.create) {
        const list = Array.isArray(op.create) ? op.create : [op.create];
        for (const item of list) {
          await handleCreate(rel.target, {
            data: { ...item, [rel.foreignField]: doc[rel.localField] },
          });
        }
      }
      if (op.createMany?.data) {
        const list = Array.isArray(op.createMany.data) ? op.createMany.data : [op.createMany.data];
        for (const item of list) {
          await handleCreate(rel.target, {
            data: { ...item, [rel.foreignField]: doc[rel.localField] },
          });
        }
      }
    }
  }

  return projectDoc(model, doc, args);
}

async function handleUpdateRow(model: ModelKey, current: Doc, args: Doc): Promise<Doc> {
  const meta = MODEL_META[model];
  const rawData: Doc = args.data ?? {};
  const scalarPatch: Doc = {};
  const nestedOps: Array<[string, Doc]> = [];

  for (const [k, v] of Object.entries(rawData)) {
    if (v === undefined) continue;
    if (meta.relations[k]) {
      nestedOps.push([k, v as Doc]);
    } else if (v && typeof v === "object" && v.constructor?.name === "NullTypes") {
      scalarPatch[k] = null;
    } else {
      scalarPatch[k] = v;
    }
  }

  const next = await applyFieldUpdate(current, scalarPatch);
  if (meta.hasUpdatedAt) next.updatedAt = new Date();
  await writeDoc(model, next);

  for (const [rk, op] of nestedOps) {
    const rel = meta.relations[rk];
    if (!op || typeof op !== "object") continue;
    if (rel.type === "many") {
      if (op.deleteMany !== undefined) {
        const tRows = await loadCollection(rel.target);
        const delWhere = typeof op.deleteMany === "object" ? op.deleteMany : {};
        for (const c of Array.from(tRows.values())) {
          if (
            c[rel.foreignField] === next[rel.localField] &&
            (await matchesWhere(rel.target, c, delWhere))
          ) {
            await removeDoc(rel.target, String(c[MODEL_META[rel.target].pk]));
          }
        }
      }
      if (op.create) {
        const list = Array.isArray(op.create) ? op.create : [op.create];
        for (const item of list) {
          await handleCreate(rel.target, {
            data: { ...item, [rel.foreignField]: next[rel.localField] },
          });
        }
      }
      if (op.createMany?.data) {
        const list = Array.isArray(op.createMany.data) ? op.createMany.data : [op.createMany.data];
        for (const item of list) {
          await handleCreate(rel.target, {
            data: { ...item, [rel.foreignField]: next[rel.localField] },
          });
        }
      }
    } else if (rel.type === "one") {
      const tRows = await loadCollection(rel.target);
      const existing = Array.from(tRows.values()).find(
        (c) => c[rel.foreignField] === next[rel.localField]
      );
      if (op.update && existing) {
        await handleUpdateRow(rel.target, existing, { data: op.update });
      } else if (op.upsert) {
        if (existing) {
          await handleUpdateRow(rel.target, existing, { data: op.upsert.update });
        } else {
          await handleCreate(rel.target, {
            data: { ...op.upsert.create, [rel.foreignField]: next[rel.localField] },
          });
        }
      } else if (op.create) {
        await handleCreate(rel.target, {
          data: { ...op.create, [rel.foreignField]: next[rel.localField] },
        });
      }
    }
  }

  return projectDoc(model, next, args);
}

function makeDelegate(model: ModelKey) {
  const meta = MODEL_META[model];

  async function findMatching(where?: Doc): Promise<Doc[]> {
    const rows = await loadCollection(model);
    const matched: Doc[] = [];
    for (const r of rows.values()) {
      if (await matchesWhere(model, r, where)) {
        matched.push(r);
      }
    }
    return matched;
  }

  return {
    async findMany(args: Doc = {}) {
      let matched = await findMatching(args.where);
      matched = applyOrderBy(matched, args.orderBy);
      if (typeof args.skip === "number") matched = matched.slice(args.skip);
      if (typeof args.take === "number") matched = matched.slice(0, args.take);
      return Promise.all(matched.map((r) => projectDoc(model, r, args)));
    },
    async findFirst(args: Doc = {}) {
      let matched = await findMatching(args.where);
      matched = applyOrderBy(matched, args.orderBy);
      if (typeof args.skip === "number") matched = matched.slice(args.skip);
      if (!matched[0]) return null;
      return projectDoc(model, matched[0], args);
    },
    async findUnique(args: Doc = {}) {
      const rows = await loadCollection(model);
      if (args.where && typeof args.where[meta.pk] === "string" && Object.keys(args.where).length === 1) {
        const hit = rows.get(args.where[meta.pk]);
        return hit ? projectDoc(model, hit, args) : null;
      }
      const matched = await findMatching(args.where);
      return matched[0] ? projectDoc(model, matched[0], args) : null;
    },
    async create(args: Doc = {}) {
      return handleCreate(model, args);
    },
    async createMany(args: Doc = {}) {
      const list = Array.isArray(args.data) ? args.data : [args.data];
      let count = 0;
      for (const item of list) {
        await handleCreate(model, { data: item });
        count += 1;
      }
      return { count };
    },
    async update(args: Doc = {}) {
      const matched = await findMatching(args.where);
      if (!matched[0]) {
        const err: any = new Error(`Record to update not found in ${meta.collection}.`);
        err.code = "P2025";
        throw err;
      }
      return handleUpdateRow(model, matched[0], args);
    },
    async updateMany(args: Doc = {}) {
      const matched = await findMatching(args.where);
      for (const r of matched) {
        await handleUpdateRow(model, r, { data: args.data });
      }
      return { count: matched.length };
    },
    async upsert(args: Doc = {}) {
      const matched = await findMatching(args.where);
      if (matched[0]) {
        return handleUpdateRow(model, matched[0], { ...args, data: args.update });
      }
      return handleCreate(model, { ...args, data: args.create });
    },
    async delete(args: Doc = {}) {
      const matched = await findMatching(args.where);
      if (!matched[0]) {
        const err: any = new Error(`Record to delete not found in ${meta.collection}.`);
        err.code = "P2025";
        throw err;
      }
      await cascadeDeleteChildren(model, matched[0]);
      await removeDoc(model, String(matched[0][meta.pk]));
      return projectDoc(model, matched[0], args);
    },
    async deleteMany(args: Doc = {}) {
      const matched = await findMatching(args.where);
      for (const r of matched) {
        await cascadeDeleteChildren(model, r);
        await removeDoc(model, String(r[meta.pk]));
      }
      return { count: matched.length };
    },
    async count(args: Doc = {}) {
      const matched = await findMatching(args.where);
      return matched.length;
    },
    async aggregate(args: Doc = {}) {
      const matched = await findMatching(args.where);
      const out: Doc = {};
      if (args._count) {
        out._count = matched.length;
      }
      if (args._sum && typeof args._sum === "object") {
        const sums: Doc = {};
        for (const [k, on] of Object.entries(args._sum)) {
          if (!on) continue;
          sums[k] = matched.reduce((s, r) => s + (Number(r[k]) || 0), 0);
        }
        out._sum = sums;
      }
      return out;
    },
  };
}

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const prev = (globalCache.__fsTxQueue ?? Promise.resolve()) as Promise<unknown>;
  const next = prev.then(fn, fn);
  globalCache.__fsTxQueue = next.catch(() => undefined);
  return next;
}

export function createFirestorePrismaClient(): PrismaClient {
  const client: Doc = {};
  for (const key of Object.keys(MODEL_META) as ModelKey[]) {
    client[key] = makeDelegate(key);
  }

  client.$queryRaw = async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join(" ");
    if (/FROM\s+inventory/i.test(sql) && values[0]) {
      const productId = String(values[0]);
      const invRows = await loadCollection("inventory", false);
      const found = Array.from(invRows.values()).find((r) => r.productId === productId);
      return found ? [found] : [];
    }
    if (/FROM\s+booking_requests/i.test(sql) && values[0]) {
      const id = String(values[0]);
      const bRows = await loadCollection("bookingRequest", false);
      const found = bRows.get(id);
      return found ? [{ id: found.id }] : [];
    }
    return [];
  };

  client.$transaction = async (fnOrOps: any) => {
    if (Array.isArray(fnOrOps)) {
      return runSerialized(() => Promise.all(fnOrOps));
    }
    return runSerialized(async () => {
      const mutated = new Set<ModelKey>();
      globalCache.__fsTxMutatedModels = mutated;
      try {
        return await fnOrOps(client);
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          // Only invalidate collections that actually wrote before failing
          for (const key of mutated) {
            invalidateModel(key);
          }
        }
        throw err;
      } finally {
        globalCache.__fsTxMutatedModels = undefined;
      }
    });
  };

  client.$disconnect = async () => undefined;
  client.$connect = async () => undefined;

  return client as PrismaClient;
}
