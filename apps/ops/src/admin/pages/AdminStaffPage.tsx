import { useAdminAuthContext } from '../context/AdminAuthContext'
import { StaffTable } from '../components/StaffTable'

export default function AdminStaffPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <StaffTable isAuthorized={isAuthorized} />
}
