// Lazy-loaded Admin workspace mounted inside OfficeApp ONLY on the 11 migrated Admin routes (ADR-024).
// Keeps Camelo reports & StaffShell completely decoupled from Admin chunks, Recharts, and @dnd-kit.
import { Suspense, lazy } from 'react'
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

const AdminLeadsPage = lazy(() => import('./pages/AdminLeadsPage'))
const AdminBookingsPage = lazy(() => import('./pages/AdminBookingsPage'))
const AdminAgreementsPage = lazy(() => import('./pages/AdminAgreementsPage'))
const AdminClientsPage = lazy(() => import('./pages/AdminClientsPage'))
const AdminPlannerPage = lazy(() => import('./pages/AdminPlannerPage'))
const AdminReviewsPage = lazy(() => import('./pages/AdminReviewsPage'))
const AdminGalleryPage = lazy(() => import('./pages/AdminGalleryPage'))
const AdminReportsPage = lazy(() => import('./pages/AdminReportsPage'))
const AdminStaffPage = lazy(() => import('./pages/AdminStaffPage'))
const AdminTimeOffPage = lazy(() => import('./pages/AdminTimeOffPage'))
const AdminAnnouncementsPage = lazy(() => import('./pages/AdminAnnouncementsPage'))
const AdminChecklistsPage = lazy(() => import('./pages/AdminChecklistsPage'))
const AdminSettingsPage = lazy(() => import('./pages/AdminSettingsPage'))
const AdminTeamPage = lazy(() => import('./pages/AdminTeamPage'))
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage'))

function AdminLoader() {
  const { t } = useTranslation()
  return (
    <div role="status" className="flex flex-col items-center gap-4 py-20 text-text-muted">
      <Spinner className="size-10 text-slate-brand" />
      <p className="font-body text-base">{t('ops.common.loading')}</p>
    </div>
  )
}

function AdminRoutesContent({ actions }: { actions: AdminShellActions }) {
  const { isOwner } = useAdminAuthContext()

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
          <Route path="/clients" element={<AdminClientsPage />} />
          <Route path="/planner" element={<AdminPlannerPage />} />
          <Route path="/reviews" element={<AdminReviewsPage />} />
          <Route path="/gallery" element={<AdminGalleryPage />} />
          <Route path="/reports" element={<AdminReportsPage />} />
          <Route path="/staff" element={<AdminStaffPage />} />
          <Route path="/time-off" element={<AdminTimeOffPage />} />
          <Route path="/announcements" element={<AdminAnnouncementsPage />} />
          <Route path="/checklists" element={<AdminChecklistsPage />} />
          <Route path="/settings" element={<AdminSettingsPage />} />
          <Route path="/team" element={isOwner ? <AdminTeamPage /> : <Navigate to="/today" replace />} />
          <Route path="/audit" element={<AdminAuditPage />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </Suspense>
    </AdminShellActionsProvider>
  )
}

export default function AdminWorkspace({
  editor,
  onSignOut,
  actions,
}: {
  editor: Editor
  onSignOut: () => void
  actions: AdminShellActions
}) {
  return (
    <AdminAuthProvider editor={editor} onSignOut={onSignOut}>
      <AdminRoutesContent actions={actions} />
    </AdminAuthProvider>
  )
}
