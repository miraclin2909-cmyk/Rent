import "dotenv/config";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import firebaseConfig from "../firebase-applet-config.json";

const pg = new PrismaClient();

const projectId =
  process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
  process.env.GCLOUD_PROJECT?.trim() ||
  firebaseConfig.projectId ||
  "ipixel-rental";
const databaseId =
  process.env.FIRESTORE_DATABASE_ID?.trim() ||
  firebaseConfig.firestoreDatabaseId ||
  "(default)";

const app = initializeApp({
  credential: applicationDefault(),
  projectId,
});
const db =
  databaseId === "(default)"
    ? getFirestore(app)
    : getFirestore(app, databaseId);
db.settings({ ignoreUndefinedProperties: true });

function serializeValue(val: unknown): unknown {
  if (val === undefined || val === null) return null;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === "object") {
    // Prisma Decimal objects have toNumber()
    if (typeof (val as any).toNumber === "function") {
      return Number((val as any).toNumber());
    }
    if (Array.isArray(val)) return val.map(serializeValue);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) out[k] = serializeValue(v);
    }
    return out;
  }
  return val;
}

async function copyCollection(
  collectionName: string,
  rows: Record<string, any>[],
  pk = "id"
) {
  if (rows.length === 0) {
    console.log(`  ${collectionName}: 0 rows (skipped)`);
    return;
  }
  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const batch = db.batch();
    const slice = rows.slice(i, i + chunkSize);
    for (const row of slice) {
      const id = String(row[pk]);
      const ref = db.collection(collectionName).doc(id);
      batch.set(ref, serializeValue(row) as Record<string, unknown>);
    }
    await batch.commit();
  }
  console.log(`  ${collectionName}: migrated ${rows.length} doc(s)`);
}

async function main() {
  console.log(
    `Migrating PostgreSQL -> Firestore Enterprise (${projectId} / ${databaseId})...`
  );

  await copyCollection("roles", await pg.role.findMany());
  await copyCollection("users", await pg.user.findMany());
  await copyCollection("addresses", await pg.address.findMany());
  await copyCollection("product_categories", await pg.productCategory.findMany());
  await copyCollection("products", await pg.product.findMany());
  await copyCollection("product_images", await pg.productImage.findMany());
  await copyCollection("product_features", await pg.productFeature.findMany());
  await copyCollection("inventory", await pg.inventory.findMany());
  await copyCollection("inventory_transactions", await pg.inventoryTransaction.findMany());
  await copyCollection("booking_requests", await pg.bookingRequest.findMany());
  await copyCollection("booking_items", await pg.bookingItem.findMany());
  await copyCollection("rental_details", await pg.rentalDetail.findMany());
  await copyCollection("quotations", await pg.quotation.findMany());
  await copyCollection("payments", await pg.payment.findMany());
  await copyCollection("payment_proofs", await pg.paymentProof.findMany());
  await copyCollection("shipments", await pg.shipment.findMany());
  await copyCollection("notifications", await pg.notification.findMany());
  await copyCollection("booking_status_history", await pg.bookingStatusHistory.findMany());
  await copyCollection("audit_logs", await pg.auditLog.findMany());
  await copyCollection("site_settings", await pg.siteSetting.findMany(), "key");
  await copyCollection("cart_items", await pg.cartItemRecord.findMany());

  // Ensure server-only session signing key exists in Firestore (no Secret Manager required on Starter Tier)
  const sessionRef = db.collection("_server_config").doc("session");
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) {
    await sessionRef.set({
      signingKey: crypto.randomBytes(32).toString("base64url"),
      createdAt: new Date().toISOString(),
    });
    console.log("  _server_config/session: generated persistent CSPRNG signing key");
  } else {
    console.log("  _server_config/session: existing key preserved");
  }

  console.log("Migration completed cleanly!");
}

main()
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pg.$disconnect();
  });
