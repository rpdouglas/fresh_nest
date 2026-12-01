import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { DispatchBoard } from '@/components/admin/DispatchBoard'

export default function AdminDispatchPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <DispatchBoard isAuthorized={isAuthorized} />
}
