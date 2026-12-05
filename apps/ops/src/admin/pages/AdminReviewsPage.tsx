import { useAdminAuthContext } from '../context/AdminAuthContext'
import { ReviewsModerationTab } from '../components/ReviewsModerationTab'

export default function AdminReviewsPage() {
  const { isAuthorized } = useAdminAuthContext()
  return <ReviewsModerationTab isAuthorized={isAuthorized} />
}
