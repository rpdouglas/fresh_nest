import { useCallback } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { AgreementsTab } from '@/components/admin/agreements/AgreementsTab'
import { useAgreementById } from '@/components/admin/hooks/useRecordById'

export default function AdminAgreementsPage() {
  const { isAuthorized, isOwner } = useAdminAuthContext()
  const { id: agreementId } = useParams<{ id?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const rawStatus = searchParams.get('status')
  const initialStatus =
    rawStatus === 'awaiting' || rawStatus === 'sent'
      ? 'sent'
      : rawStatus === 'signed' || rawStatus === 'expired'
        ? rawStatus
        : 'all'

  const fallbackQuery = useAgreementById(agreementId, isAuthorized && Boolean(agreementId))

  const handleSelectAgreement = useCallback(
    (id: string | null) => {
      const qs = searchParams.toString()
      const suffix = qs ? `?${qs}` : ''
      void navigate(
        id ? `/admin/agreements/${encodeURIComponent(id)}${suffix}` : `/admin/agreements${suffix}`,
      )
    },
    [navigate, searchParams],
  )

  return (
    <AgreementsTab
      isAuthorized={isAuthorized}
      isOwner={isOwner}
      selectedAgreementId={agreementId ?? null}
      onSelectAgreement={handleSelectAgreement}
      fallbackAgreement={fallbackQuery.data ?? null}
      fallbackAgreementLoading={fallbackQuery.isLoading}
      initialStatus={initialStatus}
    />
  )
}
