import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils/utils'
import { useAdminAuthContext } from '@/components/admin/layout/AdminAuthContext'
import { useAdminAnalytics } from '@/components/admin/hooks/useAdminAnalytics'

const AnalyticsDashboard = lazy(() =>
  import('@/components/admin/AnalyticsDashboard').then((m) => ({ default: m.AnalyticsDashboard })),
)
const OperationsDashboard = lazy(() =>
  import('@/components/admin/OperationsDashboard').then((m) => ({ default: m.OperationsDashboard })),
)

export default function AdminReportsPage() {
  const { t } = useTranslation()
  const { isAuthorized } = useAdminAuthContext()
  const [subTab, setSubTab] = useState<'marketing' | 'operations'>('marketing')
  const analyticsState = useAdminAnalytics(isAuthorized && subTab === 'marketing')

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap border-b border-sand gap-2 self-start">
        <button
          type="button"
          onClick={() => setSubTab('marketing')}
          className={cn(
            'min-h-[48px] py-2 px-4 font-body font-medium text-base border-b-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand',
            subTab === 'marketing'
              ? 'border-slate-brand text-slate-brand'
              : 'border-transparent text-text-muted hover:text-charcoal',
          )}
        >
          {t('admin.dashboard.analytics.subtabs.marketing')}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('operations')}
          className={cn(
            'min-h-[48px] py-2 px-4 font-body font-medium text-base border-b-2 transition-colors inline-flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-slate-brand',
            subTab === 'operations'
              ? 'border-slate-brand text-slate-brand'
              : 'border-transparent text-text-muted hover:text-charcoal',
          )}
        >
          <span>{t('admin.dashboard.analytics.subtabs.operations')}</span>
          <span className="px-1.5 py-0.5 rounded border border-sand bg-cream text-charcoal text-sm font-medium">
            {t('admin.nav.fsmBadge')}
          </span>
        </button>
      </div>

      <Suspense
        fallback={
          <div className="min-h-[30vh] flex items-center justify-center">
            <div className="w-8 h-8 border-4 border-slate-brand border-t-transparent rounded animate-spin" />
          </div>
        }
      >
        {subTab === 'marketing' ? (
          <AnalyticsDashboard {...analyticsState} />
        ) : (
          <OperationsDashboard isAuthorized={isAuthorized} />
        )}
      </Suspense>
    </div>
  )
}
