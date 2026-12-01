import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { AuditLogsTable } from '@/components/admin/AuditLogsTable'

export default function AdminAuditPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <AuditLogsTable isAuthorized={isAuthorized} />
}
