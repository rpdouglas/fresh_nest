// Fresh Nest (`freshnest-aa51e`) Firebase client for unified Ops Hub (ADR-022 / ADR-024).
// Lazily initialized only when VITE_FIREBASE_API_KEY & VITE_FIREBASE_PROJECT_ID are set so local dev
// and pretend-Camelo E2E tests work with zero external Firebase network calls.
import { getSharedAuth, getSharedFirebaseApp } from '@freshnest/shared'
import type { FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth'
import { getFirestore, type Firestore } from 'firebase/firestore'
import { getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import { getStorage, type FirebaseStorage } from 'firebase/storage'

const config = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim(),
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '').trim(),
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '').trim(),
  appId: (import.meta.env.VITE_FIREBASE_APP_ID ?? '').trim(),
}

export const isFirebaseConfigured = Boolean(config.apiKey && config.projectId)

export type ClaimRole = 'owner' | 'manager' | 'contractor' | 'staff' | 'supervisor'

export interface FirebaseSignInResult {
  uid: string
  idToken: string
  email: string
  claimRole: ClaimRole | null
}

let cachedApp: FirebaseApp | null = null
let cachedDb: Firestore | null = null

export function getOpsApp(): FirebaseApp {
  if (!isFirebaseConfigured) {
    throw new Error('Firebase Auth is not configured for this build (VITE_FIREBASE_API_KEY / VITE_FIREBASE_PROJECT_ID missing).')
  }
  if (!cachedApp) {
    cachedApp = getSharedFirebaseApp(config)
  }
  return cachedApp
}

export function getOpsAuth(): Auth {
  return getSharedAuth(getOpsApp())
}

/** Active Firestore database ID routed via VITE_FIRESTORE_DB_ID (freshnest-dev on previews, (default) in prod). */
export function getOpsDatabaseId(): '(default)' | 'freshnest-dev' {
  return (import.meta.env.VITE_FIRESTORE_DB_ID ?? '').trim() === 'freshnest-dev' ? 'freshnest-dev' : '(default)'
}

/** Lazy Firestore handle routed via VITE_FIRESTORE_DB_ID (freshnest-dev on previews, (default) in prod). */
export function getOpsDb(): Firestore {
  if (!cachedDb) {
    cachedDb = getFirestore(getOpsApp(), getOpsDatabaseId())
  }
  return cachedDb
}

export function getOpsFunctions(): Functions {
  return getFunctions(getOpsApp())
}

export function getOpsStorage(): FirebaseStorage {
  return getStorage(getOpsApp())
}

function parseClaimRole(raw: unknown): ClaimRole | null {
  if (raw === 'owner' || raw === 'manager' || raw === 'contractor' || raw === 'staff' || raw === 'supervisor') {
    return raw
  }
  return null
}

async function reconcileUserRole(app: FirebaseApp, user: User): Promise<FirebaseSignInResult> {
  let tokenResult = await user.getIdTokenResult(true)
  let claimRole = parseClaimRole(tokenResult.claims.role)

  if (!claimRole) {
    try {
      const syncMyRole = httpsCallable<Record<string, never>, { role?: unknown; updated?: boolean }>(getFunctions(app), 'syncMyRole')
      await syncMyRole({})
      tokenResult = await user.getIdTokenResult(true)
      claimRole = parseClaimRole(tokenResult.claims.role)
    } catch {
      // Non-fatal: functions-ops also verifies `admins/{email}` live on the server for office roles.
    }
  }

  const idToken = await user.getIdToken(true)
  return {
    uid: user.uid,
    idToken,
    email: (user.email ?? '').trim().toLowerCase(),
    claimRole,
  }
}

/** Signs in with Google via Fresh Nest Firebase Auth (`freshnest-aa51e`) and reconciles role claims via `syncMyRole`. */
export async function signInWithFirebaseGoogle(): Promise<FirebaseSignInResult> {
  const app = getOpsApp()
  const auth = getSharedAuth(app)
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  const cred = await signInWithPopup(auth, provider)
  return reconcileUserRole(app, cred.user)
}

/** Signs in a Staff or Contractor user with email and password via Firebase Auth and reconciles role claims. */
export async function signInWithFirebasePassword(email: string, password: string): Promise<FirebaseSignInResult> {
  const app = getOpsApp()
  const auth = getSharedAuth(app)
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return reconcileUserRole(app, cred.user)
}

/** Sends a passwordless magic sign-in link to a Staff or Contractor email via Firebase Auth. */
export async function sendFirebaseMagicLink(email: string): Promise<void> {
  const auth = getOpsAuth()
  await sendSignInLinkToEmail(auth, email.trim(), {
    url: `${window.location.origin}/login`,
    handleCodeInApp: true,
  })
}

/** True when the current browser URL is a Firebase email sign-in link callback. */
export function isMagicLinkCallback(href: string = window.location.href): boolean {
  if (!isFirebaseConfigured) return false
  try {
    return isSignInWithEmailLink(getOpsAuth(), href)
  } catch {
    return false
  }
}

/** Completes a Firebase email magic-link sign-in and reconciles role claims via `syncMyRole`. */
export async function completeFirebaseMagicLink(email: string, href: string = window.location.href): Promise<FirebaseSignInResult> {
  const app = getOpsApp()
  const auth = getSharedAuth(app)
  const cred = await signInWithEmailLink(auth, email.trim(), href)
  return reconcileUserRole(app, cred.user)
}

/** Silently refreshes the current Firebase user's ID token before its 1-hour expiry, or returns null. */
export async function refreshFirebaseToken(): Promise<string | null> {
  if (!isFirebaseConfigured || !cachedApp) return null
  const user = getOpsAuth().currentUser
  if (!user) return null
  try {
    return await user.getIdToken(true)
  } catch {
    return null
  }
}

/** Signs out of Firebase Auth if initialized. */
export async function signOutFirebase(): Promise<void> {
  if (!isFirebaseConfigured || !cachedApp) return
  try {
    await signOut(getOpsAuth())
  } catch {
    // ignore sign-out errors when offline
  }
}
