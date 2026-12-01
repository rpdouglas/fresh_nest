import { useCallback, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { PIPELINE_STAGES, type PipelineStage } from '@freshnest/shared'
import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { PipelineTab } from '@/components/admin/PipelineTab'
import { useBookingById } from '@/components/admin/hooks/useRecordById'
import { LEADS_BADGE_QUERY_KEY } from '@/components/admin/hooks/useAdminNavBadges'
import type {
  PipelineOwnerFilter,
  PipelineQuickFilter,
  UsePipelineInitialFilters,
} from '@/components/admin/hooks/usePipeline'

export default function AdminLeadsPage() {
  const { user, isAuthorized } = useAdminAuthContext()
  const { leadId } = useParams<{ leadId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const initialFilters = useMemo<UsePipelineInitialFilters>(() => {
    const rawFilter = searchParams.get('filter')
    const quickFilter: PipelineQuickFilter =
      rawFilter === 'overdue' || rawFilter === 'unsynced' ? rawFilter : 'none'

    const rawStage = searchParams.get('stage')
    const validStages = new Set<string>(['open', 'all', ...PIPELINE_STAGES])
    const stageFilter: PipelineStage | 'open' | 'all' =
      rawStage && validStages.has(rawStage) ? (rawStage as PipelineStage | 'open' | 'all') : 'open'

    const rawOwner = searchParams.get('owner')
    const ownerFilter: PipelineOwnerFilter =
      rawOwner === 'all' || rawOwner === 'unassigned' || rawOwner === 'my'
        ? rawOwner
        : quickFilter !== 'none' || rawStage
          ? 'all'
          : 'my'

    return { ownerFilter, stageFilter, quickFilter }
  }, [searchParams])

  const fallbackQuery = useBookingById(leadId, isAuthorized && Boolean(leadId))

  const handleSelectLead = useCallback(
    (id: string | null) => {
      const qs = searchParams.toString()
      const suffix = qs ? `?${qs}` : ''
      void navigate(id ? `/admin/leads/${encodeURIComponent(id)}${suffix}` : `/admin/leads${suffix}`)
    },
    [navigate, searchParams],
  )

  const handleAttentionCountChange = useCallback(
    (count: number) => {
      queryClient.setQueryData(LEADS_BADGE_QUERY_KEY, count)
    },
    [queryClient],
  )

  return (
    <PipelineTab
      isAuthorized={isAuthorized}
      adminEmail={user?.email ?? ''}
      selectedLeadId={leadId ?? null}
      onSelectLead={handleSelectLead}
      fallbackLead={fallbackQuery.data ?? null}
      fallbackLeadLoading={fallbackQuery.isLoading}
      initialFilters={initialFilters}
      onAttentionCountChange={handleAttentionCountChange}
    />
  )
}
