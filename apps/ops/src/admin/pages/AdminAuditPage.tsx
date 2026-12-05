import { useAdminAuthContext } from '../context/AdminAuthContext'
import { AuditLogsTable } from '../components/AuditLogsTable'

export default function AdminAuditPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <AuditLogsTable isAuthorized={isAuthorized} />
}
