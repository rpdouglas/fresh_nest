import { useAdminAuthContext } from '../context/AdminAuthContext'
import { SettingsTab } from '../components/SettingsTab'

export default function AdminSettingsPage() {
  const { isAuthorized, isOwner } = useAdminAuthContext()
  return <SettingsTab isAuthorized={isAuthorized} isOwner={isOwner} />
}
