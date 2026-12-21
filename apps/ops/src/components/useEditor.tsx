// Unified sign-in state for ops.freshnestco.ca (ADR-024):
// - Office (`owner` / `manager` -> role: 'office'): renders lazy OfficeShell
// - Staff & Contractors (`contractor` / `staff` / `supervisor` -> role: 'staff'): renders lazy StaffShell (/me/*)
// - Legacy dev/E2E cleaner harness (`role: 'cleaner'`): unreachable in prod while SCHEDULE_STAFF="off"
// Camelo 6-digit cleaner code sessions (c1. in localStorage) were deliberately removed per ADR-024 §4.3.
import { useCallback, useEffect, useState } from 'react'
import {
  isFirebaseConfigured,
  refreshFirebaseTokenDetailed,
  signOutFirebase,
  subscribeFirebaseSession,
  type ClaimRole,
} from '../lib/firebase'

export type EditorRole = 'office' | 'staff' | 'cleaner'

export interface Editor {
  token: string
  email: string
  role: EditorRole
  /** Firebase Auth UID when signed in via Firebase Auth. */
  uid?: string
  /** Granular Fresh Nest Firebase Auth custom-claim role when signed in via Firebase Auth. */
  claimRole?: ClaimRole
  /** Display name (e.g. from Camelo or staff profile). */
  name?: string
}

const KEY = 'schedule.signin'
const EXPIRED = 'Your Google sign-in has expired. Sign in again to continue.'
const MAX_TIMEOUT_MS = 2_147_483_647

/** Seconds since 1970 when a JWT ID token stops being accepted, or null if unreadable. */
export function tokenExpiry(token: string): number | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const exp = JSON.parse(atob(part)).exp
    return typeof exp === 'number' ? exp : null
  } catch {
    return null
  }
}

/** The sign-in kept for this browser tab (sessionStorage only; zero PII persisted in localStorage). */
function readStored(now = Date.now()): Editor | null {
  try {
    // Clean up any legacy c1. localStorage entry left from before ADR-024.
    localStorage.removeItem(KEY)
    const raw = sessionStorage.getItem(KEY) ?? 'null'
    const e = JSON.parse(raw) as Editor | null
    if (!e?.token || !e.email) return null
    if (e.role !== 'cleaner' && e.role !== 'staff') e.role = 'office'
    const exp = tokenExpiry(e.token)
    return exp === null || exp * 1000 > now + 60_000 ? e : null
  } catch {
    return null
  }
}

function store(e: Editor | null) {
  try {
    sessionStorage.removeItem(KEY)
    localStorage.removeItem(KEY)
    if (!e) return
    sessionStorage.setItem(KEY, JSON.stringify(e))
  } catch {
    // storage unavailable: the sign-in just won't survive a reload
  }
}

/** Who is signed in, and the ways that ends. Any 401 or 403 from the server should call `expire`. */
export function useEditor() {
  const [editor, setEditor] = useState<Editor | null>(readStored)
  const [note, setNote] = useState<string | null>(null)

  const signIn = useCallback((e: Editor) => {
    store(e)
    setEditor(e)
    setNote(null)
  }, [])

  /** Call when a request comes back refused because the sign-in is missing, expired or not allowed. */
  const expire = useCallback((message: string) => {
    store(null)
    setEditor(null)
    setNote(message)
  }, [])

  const signOut = useCallback(() => {
    store(null)
    setEditor(null)
    setNote(null)
    void signOutFirebase()
  }, [])

  // P3-E57: Restore persisted Firebase Auth session from IndexedDB on PWA launch/reload
  // (zero PII in localStorage). Never overwrites local dev/E2E `dev:` sessions.
  useEffect(() => {
    if (!isFirebaseConfigured) return
    return subscribeFirebaseSession((res) => {
      if (!res || !res.email || !res.claimRole) return
      setEditor((prev) => {
        if (prev?.token.startsWith('dev:')) return prev
        if (prev && prev.uid === res.uid && prev.token === res.idToken) return prev
        const role: EditorRole =
          res.claimRole === 'contractor' || res.claimRole === 'staff' || res.claimRole === 'supervisor'
            ? 'staff'
            : 'office'
        const next: Editor = {
          token: res.idToken,
          email: res.email,
          uid: res.uid,
          role,
          claimRole: res.claimRole ?? undefined,
          name: prev?.name,
        }
        store(next)
        return next
      })
    })
  }, [])

  // Firebase ID tokens last 1 hour: silently refresh just before expiry.
  // P3-E57: Offline-safe — if offline (e.g. Akwesasne/Snye dead zone), keep the user signed in
  // and silently refresh as soon as connectivity returns instead of logging them out.
  useEffect(() => {
    const exp = editor && tokenExpiry(editor.token)
    if (!exp || !editor) return
    let pendingOnlineRefresh = false

    const attemptRefresh = () => {
      if (editor.token.startsWith('dev:')) {
        expire(EXPIRED)
        return
      }
      void refreshFirebaseTokenDetailed().then((res) => {
        if (res.status === 'ok') {
          pendingOnlineRefresh = false
          const next = { ...editor, token: res.token }
          store(next)
          setEditor(next)
        } else if (res.status === 'offline') {
          pendingOnlineRefresh = true
        } else {
          expire(EXPIRED)
        }
      })
    }

    const onOnline = () => {
      if (pendingOnlineRefresh) attemptRefresh()
    }
    window.addEventListener('online', onOnline)

    const delay = Math.min(MAX_TIMEOUT_MS, Math.max(0, exp * 1000 - Date.now() - 60_000))
    const t = setTimeout(attemptRefresh, delay)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', onOnline)
    }
  }, [editor, expire])

  return { editor, note, signIn, expire, signOut }
}
