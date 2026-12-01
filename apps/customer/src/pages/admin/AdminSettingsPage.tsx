import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { SettingsTab } from '@/components/admin/SettingsTab'

export default function AdminSettingsPage() {
  const { isAuthorized, isOwner } = useAdminAuthContext()
  return <SettingsTab isAuthorized={isAuthorized} isOwner={isOwner} />
}
