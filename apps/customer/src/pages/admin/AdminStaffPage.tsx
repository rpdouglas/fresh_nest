import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { StaffTable } from '@/components/admin/StaffTable'

export default function AdminStaffPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <StaffTable isAuthorized={isAuthorized} />
}
