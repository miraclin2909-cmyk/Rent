import { initializeApp, getApps, getApp, applicationDefault, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth, type Auth } from "firebase-admin/auth";
import firebaseConfig from "../../firebase-applet-config.json";

const globalForFirebase = globalThis as unknown as {
  fbAdminApp?: App;
  fbAdminDb?: Firestore;
  fbAdminAuth?: Auth;
};

function initAdminApp(): App {
  if (globalForFirebase.fbAdminApp) return globalForFirebase.fbAdminApp;
  if (getApps().length > 0) {
    globalForFirebase.fbAdminApp = getApp();
    return globalForFirebase.fbAdminApp;
  }

  const projectId = getFirebaseProjectId();

  let app: App;
  try {
    app = initializeApp({
      credential: applicationDefault(),
      projectId,
    });
  } catch {
    app = initializeApp({ projectId });
  }
  globalForFirebase.fbAdminApp = app;
  return app;
}

export function getAdminDb(): Firestore {
  if (!globalForFirebase.fbAdminDb) {
    const app = initAdminApp();
    const databaseId = getFirestoreDatabaseId();
    const db =
      databaseId === "(default)"
        ? getFirestore(app)
        : getFirestore(app, databaseId);
    db.settings({ ignoreUndefinedProperties: true });
    globalForFirebase.fbAdminDb = db;
  }
  return globalForFirebase.fbAdminDb;
}

export function getAdminAuth(): Auth {
  if (!globalForFirebase.fbAdminAuth) {
    globalForFirebase.fbAdminAuth = getAuth(initAdminApp());
  }
  return globalForFirebase.fbAdminAuth;
}

export function getFirestoreDatabaseId(): string {
  return (
    process.env.FIRESTORE_DATABASE_ID?.trim() ||
    firebaseConfig.firestoreDatabaseId ||
    "(default)"
  );
}

export function getFirebaseProjectId(): string {
  return (
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.GCLOUD_PROJECT?.trim() ||
    firebaseConfig.projectId ||
    "ipixel-rental"
  );
}
