import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { ChecklistTemplateManager } from '@/components/admin/ChecklistTemplateManager'

export default function AdminChecklistsPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <ChecklistTemplateManager isAuthorized={isAuthorized} />
}
