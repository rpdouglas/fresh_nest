// E2E harness only (F5 / ADR-024): replaces apps/ops/src/lib/firebase.ts so the unified Ops Hub
// Staff Workspace runs against the local emulators (Firestore 8080, Auth 9099, Storage 9199)
// under the real security rules. Never imported by the app build.
import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendSignInLinkToEmail,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from 'firebase/functions'
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'

export const isFirebaseConfigured = true

export type ClaimRole = 'owner' | 'manager' | 'contractor' | 'staff' | 'supervisor'

export interface FirebaseSignInResult {
  uid: string
  idToken: string
  email: string
  claimRole: ClaimRole | null
}

const app = initializeApp({
  apiKey: 'demo-key',
  projectId: 'freshnest-aa51e',
  authDomain: 'localhost',
  storageBucket: 'freshnest-aa51e.appspot.com',
  appId: '1:1:web:1',
})

const db = getFirestore(app)
connectFirestoreEmulator(db, '127.0.0.1', 8080)

const auth = getAuth(app)
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })

const storage = getStorage(app)
connectStorageEmulator(storage, '127.0.0.1', 9199)

// No Functions emulator runs; seeded users already carry their role claim.
const functions = getFunctions(app)
connectFunctionsEmulator(functions, '127.0.0.1', 5999)

export function getOpsApp(): FirebaseApp {
  return app
}

export function getOpsAuth(): Auth {
  return auth
}

export function getOpsDatabaseId(): '(default)' | 'freshnest-dev' {
  return '(default)'
}

export function getOpsDb(): Firestore {
  return db
}

export function getOpsFunctions(): Functions {
  return functions
}

export function getOpsStorage(): FirebaseStorage {
  return storage
}

function parseClaimRole(raw: unknown): ClaimRole | null {
  if (raw === 'owner' || raw === 'manager' || raw === 'contractor' || raw === 'staff' || raw === 'supervisor') {
    return raw
  }
  return null
}

async function toResult(user: User): Promise<FirebaseSignInResult> {
  const tokenResult = await user.getIdTokenResult(true)
  const idToken = await user.getIdToken(true)
  return {
    uid: user.uid,
    idToken,
    email: (user.email ?? '').trim().toLowerCase(),
    claimRole: parseClaimRole(tokenResult.claims.role),
  }
}

export async function signInWithFirebaseGoogle(): Promise<FirebaseSignInResult> {
  const cred = await signInWithPopup(auth, new GoogleAuthProvider())
  return toResult(cred.user)
}

export async function signInWithFirebasePassword(email: string, password: string): Promise<FirebaseSignInResult> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return toResult(cred.user)
}

export async function sendFirebaseMagicLink(email: string): Promise<void> {
  await sendSignInLinkToEmail(auth, email.trim(), {
    url: `${window.location.origin}/login`,
    handleCodeInApp: true,
  })
}

export function isMagicLinkCallback(href: string = window.location.href): boolean {
  return isSignInWithEmailLink(auth, href)
}

export async function completeFirebaseMagicLink(email: string, href: string = window.location.href): Promise<FirebaseSignInResult> {
  const cred = await signInWithEmailLink(auth, email.trim(), href)
  return toResult(cred.user)
}

export async function refreshFirebaseToken(): Promise<string | null> {
  return auth.currentUser ? auth.currentUser.getIdToken(true) : null
}

export type TokenRefreshResult =
  | { status: 'ok'; token: string }
  | { status: 'offline' }
  | { status: 'revoked' }

export async function refreshFirebaseTokenDetailed(): Promise<TokenRefreshResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'offline' }
  }
  const user = auth.currentUser
  if (!user) return { status: 'revoked' }
  try {
    const token = await user.getIdToken(true)
    return { status: 'ok', token }
  } catch {
    return { status: 'revoked' }
  }
}

export function subscribeFirebaseSession(onSession: (res: FirebaseSignInResult | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      onSession(null)
      return
    }
    void user
      .getIdTokenResult(false)
      .then((tokenResult) => {
        onSession({
          uid: user.uid,
          idToken: tokenResult.token,
          email: (user.email ?? '').trim().toLowerCase(),
          claimRole: parseClaimRole(tokenResult.claims.role),
        })
      })
      .catch(() => {
        // ignore transient emulator error
      })
  })
}

export async function createPwaHandoffCode(): Promise<{ code: string; expiresAtMs: number }> {
  const fn = httpsCallable<{ databaseId: string }, { code: string; expiresAtMs: number }>(
    functions,
    'createPwaHandoffCode',
  )
  const result = await fn({ databaseId: getOpsDatabaseId() })
  return result.data
}

export async function exchangePwaHandoffCode(code: string): Promise<FirebaseSignInResult> {
  const fn = httpsCallable<{ code: string; databaseId: string }, { customToken: string }>(
    functions,
    'exchangePwaHandoffCode',
  )
  const { data } = await fn({ code: code.trim(), databaseId: getOpsDatabaseId() })
  const cred = await signInWithCustomToken(auth, data.customToken)
  return toResult(cred.user)
}

export async function signOutFirebase(): Promise<void> {
  try {
    await signOut(auth)
  } catch {
    // ignore
  }
}
