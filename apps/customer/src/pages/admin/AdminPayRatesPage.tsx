import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { PayRatesManager } from '@/components/admin/PayRatesManager'

export default function AdminPayRatesPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <PayRatesManager isAuthorized={isAuthorized} />
}
