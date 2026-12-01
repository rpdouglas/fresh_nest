/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, type ReactNode } from 'react'
import { useAdminAuth } from '../hooks/useAdminAuth'

export type AdminAuthState = ReturnType<typeof useAdminAuth>

export interface AdminShellActions {
  openCommandPalette: () => void
  openNewBooking: () => void
  openNewAgreement: () => void
  openRegisterStaff: () => void
}

const AdminAuthContext = createContext<AdminAuthState | null>(null)
const AdminShellActionsContext = createContext<AdminShellActions | null>(null)

interface AdminAuthProviderProps {
  children: ReactNode
  /** Optional override for unit tests. */
  value?: AdminAuthState
}

function LiveAdminAuthProvider({ children }: { children: ReactNode }) {
  const hookValue = useAdminAuth()
  return (
    <AdminAuthContext.Provider value={hookValue}>
      {children}
    </AdminAuthContext.Provider>
  )
}

export function AdminAuthProvider({ children, value }: AdminAuthProviderProps) {
  if (value) {
    return (
      <AdminAuthContext.Provider value={value}>
        {children}
      </AdminAuthContext.Provider>
    )
  }
  return <LiveAdminAuthProvider>{children}</LiveAdminAuthProvider>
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
  return (
    <AdminShellActionsContext.Provider value={actions}>
      {children}
    </AdminShellActionsContext.Provider>
  )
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
