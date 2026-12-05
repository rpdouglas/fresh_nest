import { useAdminAuthContext } from '../context/AdminAuthContext'
import { ChecklistTemplateManager } from '../components/ChecklistTemplateManager'

export default function AdminChecklistsPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <ChecklistTemplateManager isAuthorized={isAuthorized} />
}
