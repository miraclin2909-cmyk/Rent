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

  const projectId =
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    firebaseConfig.projectId;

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
    const db = getFirestore(initAdminApp(), firebaseConfig.firestoreDatabaseId);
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
  return firebaseConfig.firestoreDatabaseId;
}

export function getFirebaseProjectId(): string {
  return firebaseConfig.projectId;
}
