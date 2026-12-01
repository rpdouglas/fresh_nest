import { useCallback } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { useBookings } from '@/components/admin/hooks/useBookings'
import { useBookingById } from '@/components/admin/hooks/useRecordById'
import { BookingsTable } from '@/components/admin/BookingsTable'

const VALID_STATUSES = new Set(['all', 'pending', 'confirmed', 'completed', 'cancelled'])

export default function AdminBookingsPage() {
  const { user, isAuthorized } = useAdminAuthContext()
  const { bookingId } = useParams<{ bookingId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const rawStatus = searchParams.get('status') ?? 'all'
  const initialStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : 'all'

  const bookingsState = useBookings(isAuthorized, initialStatus)
  const inLoadedList = Boolean(bookingId && bookingsState.bookings.some((b) => b.id === bookingId))
  const fallbackQuery = useBookingById(bookingId, isAuthorized && Boolean(bookingId) && !inLoadedList)

  const handleSelectBooking = useCallback(
    (id: string | null) => {
      const qs = searchParams.toString()
      const suffix = qs ? `?${qs}` : ''
      void navigate(
        id ? `/admin/bookings/${encodeURIComponent(id)}${suffix}` : `/admin/bookings${suffix}`,
      )
    },
    [navigate, searchParams],
  )

  return (
    <BookingsTable
      {...bookingsState}
      adminEmail={user?.email ?? ''}
      selectedBookingId={bookingId ?? null}
      onSelectBooking={handleSelectBooking}
      fallbackBooking={fallbackQuery.data ?? null}
      fallbackBookingLoading={fallbackQuery.isLoading}
    />
  )
}
