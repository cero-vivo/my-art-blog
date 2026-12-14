import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

export const PROJECT_ID = "my-art-blog-6140d";
export const BUCKET = "my-art-blog-6140d.appspot.com";
export const AUTHOR_ID = "z7N9PDPdk10f19juqkAT";

export function adminFirebase() {
  const config = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;
  if (!config) throw new Error("Firebase Admin not configured");
  const account = JSON.parse(config);
  if (account.project_id !== PROJECT_ID) throw new Error("Unexpected Firebase project");
  const app = getApps().find((app) => app.name === "registros-admin") ??
    initializeApp({ credential: cert(account), projectId: PROJECT_ID, storageBucket: BUCKET }, "registros-admin");
  return { auth: getAuth(app), db: getFirestore(app), storage: getStorage(app) };
}
