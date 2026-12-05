// Global quick-action modals (New Booking, New Agreement, Register Staff) lazy-loaded ONLY when
// opened from `/today`, Ctrl/⌘-K Command Palette, or any Admin screen (P3-E44 PR 5).
import { Suspense, lazy } from 'react'
import type { Editor } from '../components/useEditor'
import { useRecentBookingsForPrefill } from './components/hooks/useAgreements'
import { usePolicySettings } from './components/hooks/usePolicySettings'
import { useStaff } from './components/hooks/useStaff'
import { createAdminBooking } from './lib/firestore'
import { isFirebaseConfigured } from './lib/firebase'

const AdminBookingModal = lazy(() =>
  import('./components/AdminBookingModal').then((m) => ({ default: m.AdminBookingModal })),
)
const NewAgreementModal = lazy(() =>
  import('./components/agreements/NewAgreementModal').then((m) => ({ default: m.NewAgreementModal })),
)
const RegisterStaffModal = lazy(() =>
  import('./components/RegisterStaffModal').then((m) => ({ default: m.RegisterStaffModal })),
)

export interface OfficeQuickModalsProps {
  editor: Editor
  newBookingOpen: boolean
  newAgreementOpen: boolean
  registerStaffOpen: boolean
  onCloseNewBooking: () => void
  onCloseNewAgreement: () => void
  onCloseRegisterStaff: () => void
}

export default function OfficeQuickModals({
  editor,
  newBookingOpen,
  newAgreementOpen,
  registerStaffOpen,
  onCloseNewBooking,
  onCloseNewAgreement,
  onCloseRegisterStaff,
}: OfficeQuickModalsProps) {
  const liveFirebase = isFirebaseConfigured && !editor.token.startsWith('dev:')
  const { registerStaff } = useStaff(liveFirebase && registerStaffOpen)
  const { policy } = usePolicySettings(liveFirebase && (newAgreementOpen || registerStaffOpen))
  const { data: prefillBookings = [] } = useRecentBookingsForPrefill(liveFirebase && newAgreementOpen)

  return (
    <Suspense fallback={null}>
      {newBookingOpen && (
        <AdminBookingModal
          isOpen={newBookingOpen}
          onClose={onCloseNewBooking}
          onSubmit={async (data, email) => {
            await createAdminBooking(data, email)
          }}
          adminEmail={editor.email}
        />
      )}
      {newAgreementOpen && (
        <NewAgreementModal
          open={newAgreementOpen}
          onClose={onCloseNewAgreement}
          onCreated={() => {}}
          bookings={prefillBookings}
          policy={policy}
        />
      )}
      {registerStaffOpen && (
        <RegisterStaffModal
          isOpen={registerStaffOpen}
          onClose={onCloseRegisterStaff}
          onRegister={async (input) => {
            await registerStaff(input)
          }}
          policy={policy}
        />
      )}
    </Suspense>
  )
}
