// Lazy-loaded Admin workspace mounted inside OfficeApp ONLY on the 11 migrated Admin routes (ADR-024).
// Keeps Camelo reports & StaffShell completely decoupled from Admin chunks, Recharts, and @dnd-kit.
import { Suspense, lazy, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router-dom'
import Spinner from '../components/Spinner'
import type { Editor } from '../components/useEditor'
import {
  AdminAuthProvider,
  AdminShellActionsProvider,
  useAdminAuthContext,
  type AdminShellActions,
} from './context/AdminAuthContext'
import { useRecentBookingsForPrefill } from './components/hooks/useAgreements'
import { usePolicySettings } from './components/hooks/usePolicySettings'
import { useStaff } from './components/hooks/useStaff'
import { createAdminBooking } from './lib/firestore'

const AdminLeadsPage = lazy(() => import('./pages/AdminLeadsPage'))
const AdminBookingsPage = lazy(() => import('./pages/AdminBookingsPage'))
const AdminAgreementsPage = lazy(() => import('./pages/AdminAgreementsPage'))
const AdminReviewsPage = lazy(() => import('./pages/AdminReviewsPage'))
const AdminGalleryPage = lazy(() => import('./pages/AdminGalleryPage'))
const AdminReportsPage = lazy(() => import('./pages/AdminReportsPage'))
const AdminStaffPage = lazy(() => import('./pages/AdminStaffPage'))
const AdminChecklistsPage = lazy(() => import('./pages/AdminChecklistsPage'))
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'))
const AdminTeamPage = lazy(() => import('./pages/AdminTeamPage'))
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage'))

const AdminBookingModal = lazy(() =>
  import('./components/AdminBookingModal').then((m) => ({ default: m.AdminBookingModal })),
)
const NewAgreementModal = lazy(() =>
  import('./components/agreements/NewAgreementModal').then((m) => ({ default: m.NewAgreementModal })),
)
const RegisterStaffModal = lazy(() =>
  import('./components/RegisterStaffModal').then((m) => ({ default: m.RegisterStaffModal })),
)

function AdminLoader() {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-20 text-text-muted">
      <Spinner className="size-10 text-slate-brand" />
      <p className="font-body text-base">{t('ops.common.loading')}</p>
    </div>
  )
}

function AdminRoutesContent() {
  const { isOwner, user, isAuthorized } = useAdminAuthContext()
  const [newBookingOpen, setNewBookingOpen] = useState(false)
  const [newAgreementOpen, setNewAgreementOpen] = useState(false)
  const [registerStaffOpen, setRegisterStaffOpen] = useState(false)

  const { registerStaff } = useStaff(isAuthorized && registerStaffOpen)
  const { policy } = usePolicySettings(isAuthorized && (newAgreementOpen || registerStaffOpen))
  const { data: prefillBookings = [] } = useRecentBookingsForPrefill(isAuthorized && newAgreementOpen)

  const actions = useMemo<AdminShellActions>(
    () => ({
      openCommandPalette: () => {},
      openNewBooking: () => setNewBookingOpen(true),
      openNewAgreement: () => setNewAgreementOpen(true),
      openRegisterStaff: () => setRegisterStaffOpen(true),
    }),
    [],
  )

  return (
    <AdminShellActionsProvider actions={actions}>
      <Suspense fallback={<AdminLoader />}>
        <Routes>
          <Route path="/leads" element={<AdminLeadsPage />} />
          <Route path="/leads/:leadId" element={<AdminLeadsPage />} />
          <Route path="/bookings" element={<AdminBookingsPage />} />
          <Route path="/bookings/:bookingId" element={<AdminBookingsPage />} />
          <Route path="/agreements" element={<AdminAgreementsPage />} />
          <Route path="/agreements/:id" element={<AdminAgreementsPage />} />
          <Route path="/reviews" element={<AdminReviewsPage />} />
          <Route path="/gallery" element={<AdminGalleryPage />} />
          <Route path="/reports" element={<AdminReportsPage />} />
          <Route path="/staff" element={<AdminStaffPage />} />
          <Route path="/checklists" element={<AdminChecklistsPage />} />
          <Route path="/settings" element={<AdminSettingsPage />} />
          <Route path="/team" element={isOwner ? <AdminTeamPage /> : <Navigate to="/today" replace />} />
          <Route path="/audit" element={<AdminAuditPage />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>

        {newBookingOpen && (
          <AdminBookingModal
            isOpen={newBookingOpen}
            onClose={() => setNewBookingOpen(false)}
            onSubmit={async (data, email) => {
              await createAdminBooking(data, email)
            }}
            adminEmail={user?.email || ''}
          />
        )}
        {newAgreementOpen && (
          <NewAgreementModal
            open={newAgreementOpen}
            onClose={() => setNewAgreementOpen(false)}
            onCreated={() => {}}
            bookings={prefillBookings}
            policy={policy}
          />
        )}
        {registerStaffOpen && (
          <RegisterStaffModal
            isOpen={registerStaffOpen}
            onClose={() => setRegisterStaffOpen(false)}
            onRegister={async (input) => {
              await registerStaff(input)
            }}
            policy={policy}
          />
        )}
      </Suspense>
    </AdminShellActionsProvider>
  )
}

export default function AdminWorkspace({ editor, onSignOut }: { editor: Editor; onSignOut: () => void }) {
  return (
    <AdminAuthProvider editor={editor} onSignOut={onSignOut}>
      <AdminRoutesContent />
    </AdminAuthProvider>
  )
}
