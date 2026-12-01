import { Navigate } from 'react-router-dom'
import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { TeamRolesTab } from '@/components/admin/TeamRolesTab'

/** P3-E35 / P3-E43: Owner-only route guard. Managers (P16 Ryan) redirect safely to `/admin`. */
export default function AdminTeamPage() {
  const { user, isOwner } = useAdminAuthContext()
  if (!isOwner) {
    return <Navigate to="/admin" replace />
  }
  return <TeamRolesTab currentEmail={user?.email ?? ''} />
}
