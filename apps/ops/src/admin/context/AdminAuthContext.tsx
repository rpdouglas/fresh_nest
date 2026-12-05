import { onAuthStateChanged, type User } from 'firebase/auth'
import { officeRoleOf, type OfficeRole } from '@freshnest/shared'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Editor } from '../../components/useEditor'
import { getOpsAuth, isFirebaseConfigured } from '../lib/firebase'

export interface AdminAuthState {
  user: User | null
  loading: boolean
  checkingAccess: boolean
  isAuthorized: boolean
  officeRole: OfficeRole | null
  isOwner: boolean
  authError: string | null
  handleSignIn: () => Promise<void>
  handleSignOut: () => Promise<void>
}

export interface AdminShellActions {
  openCommandPalette: () => void
  openNewBooking: () => void
  openNewAgreement: () => void
  openRegisterStaff: () => void
}

const AdminAuthContext = createContext<AdminAuthState | null>(null)
const AdminShellActionsContext = createContext<AdminShellActions | null>(null)

function editorOfficeRole(editor: Editor): OfficeRole {
  return editor.claimRole === 'manager' ? 'manager' : 'owner'
}

export function AdminAuthProvider({
  editor,
  onSignOut,
  value,
  children,
}: {
  editor?: Editor
  onSignOut?: () => void
  /** Optional override for unit tests. */
  value?: AdminAuthState
  children: ReactNode
}) {
  const isDevMock = !editor || !isFirebaseConfigured || editor.token.startsWith('dev:')
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null)
  const [resolvedRole, setResolvedRole] = useState<OfficeRole | null>(() =>
    editor ? editorOfficeRole(editor) : null,
  )

  useEffect(() => {
    if (value || isDevMock) return
    let active = true
    const unsub = onAuthStateChanged(getOpsAuth(), (u) => {
      if (!active) return
      setFirebaseUser(u)
      if (!u) return
      void u
        .getIdTokenResult()
        .then((res) => {
          if (!active) return
          const claim = officeRoleOf(res.claims.role)
          if (claim) setResolvedRole(claim)
        })
        .catch(() => {})
    })
    return () => {
      active = false
      unsub()
    }
  }, [isDevMock, value])

  const computed = useMemo<AdminAuthState>(() => {
    if (value) return value
    const role: OfficeRole = resolvedRole ?? (editor ? editorOfficeRole(editor) : 'manager')
    const mockUser = editor
      ? ({ uid: editor.uid ?? 'dev-admin', email: editor.email } as unknown as User)
      : null
    return {
      user: isDevMock ? mockUser : (firebaseUser ?? mockUser),
      loading: false,
      checkingAccess: false,
      isAuthorized: Boolean(editor),
      officeRole: editor ? role : null,
      isOwner: Boolean(editor) && role === 'owner',
      authError: null,
      handleSignIn: async () => {},
      handleSignOut: async () => {
        onSignOut?.()
      },
    }
  }, [editor, firebaseUser, isDevMock, onSignOut, resolvedRole, value])

  return <AdminAuthContext.Provider value={computed}>{children}</AdminAuthContext.Provider>
}

export function useAdminAuthContext(): AdminAuthState {
  const ctx = useContext(AdminAuthContext)
  if (!ctx) {
    throw new Error('useAdminAuthContext must be used inside AdminAuthProvider')
  }
  return ctx
}

export function AdminShellActionsProvider({
  actions,
  children,
}: {
  actions: AdminShellActions
  children: ReactNode
}) {
  return <AdminShellActionsContext.Provider value={actions}>{children}</AdminShellActionsContext.Provider>
}

export function useAdminShellActions(): AdminShellActions {
  const ctx = useContext(AdminShellActionsContext)
  if (!ctx) {
    return {
      openCommandPalette: () => {},
      openNewBooking: () => {},
      openNewAgreement: () => {},
      openRegisterStaff: () => {},
    }
  }
  return ctx
}
