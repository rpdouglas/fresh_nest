import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { GalleryManagerTab } from '@/components/admin/GalleryManagerTab'

export default function AdminGalleryPage() {
  const { user, isAuthorized } = useAdminAuthContext()
  return <GalleryManagerTab isAuthorized={isAuthorized} adminUid={user?.uid ?? ''} />
}
