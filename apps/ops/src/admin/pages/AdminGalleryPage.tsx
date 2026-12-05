import { useAdminAuthContext } from '../context/AdminAuthContext'
import { GalleryManagerTab } from '../components/GalleryManagerTab'

export default function AdminGalleryPage() {
  const { user, isAuthorized } = useAdminAuthContext()
  return <GalleryManagerTab isAuthorized={isAuthorized} adminUid={user?.uid ?? ''} />
}
