import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { ReviewsModerationTab } from '@/components/admin/ReviewsModerationTab'

export default function AdminReviewsPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <ReviewsModerationTab isAuthorized={isAuthorized} />
}
