import { resolveAnnouncementCopy } from '@freshnest/shared'
import { Check, CheckCircle2, Megaphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Spinner from '../components/Spinner'
import type { StaffAnnouncement } from './useAnnouncements'

export interface AnnouncementsPageProps {
  announcements: StaffAnnouncement[]
  acknowledgedIds: Set<string>
  loading: boolean
  acknowledgingId: string | null
  onAcknowledge: (id: string) => Promise<void>
}

export default function AnnouncementsPage({
  announcements,
  acknowledgedIds,
  loading,
  acknowledgingId,
  onAcknowledge,
}: AnnouncementsPageProps) {
  const { t, i18n } = useTranslation()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
          <Megaphone className="h-6 w-6 text-slate-brand" aria-hidden="true" />
          {t('announcements.staff.title')}
        </h2>
        <p className="mt-1 font-body text-base text-text-muted">{t('announcements.staff.subtitle')}</p>
      </div>

      {loading ? (
        <div role="status" className="flex flex-col items-center gap-3 py-12 text-text-muted">
          <Spinner className="size-8 text-slate-brand" />
          <p className="font-body text-base">{t('ops.common.loading')}</p>
        </div>
      ) : announcements.length === 0 ? (
        <div className="rounded border border-sand bg-white p-8 text-center shadow-soft">
          <Megaphone className="mx-auto mb-3 h-10 w-10 text-text-muted" aria-hidden="true" />
          <p className="font-body text-base font-medium text-charcoal">{t('announcements.staff.empty')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {announcements.map((item) => {
            const copy = resolveAnnouncementCopy(item, activeLang)
            const isAcked = acknowledgedIds.has(item.id)
            const isImportant = item.priority === 'important'
            const postedDate = item.createdAtMs
              ? new Date(item.createdAtMs).toLocaleDateString(activeLang === 'fr' ? 'fr-CA' : 'en-CA', {
                  month: 'short',
                  day: 'numeric',
                })
              : ''

            return (
              <article
                key={item.id}
                className={`rounded border bg-white p-5 shadow-soft ${
                  isImportant && !isAcked ? 'border-amber-400 bg-amber-50/40' : 'border-sand'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {isImportant && (
                      <span className="inline-flex items-center rounded bg-amber-100 px-2.5 py-1 font-body text-sm font-semibold text-amber-900">
                        {t('announcements.priority.important')}
                      </span>
                    )}
                    {postedDate && (
                      <span className="font-body text-sm text-text-muted">{postedDate}</span>
                    )}
                  </div>

                  {isAcked && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2.5 py-1 font-body text-sm font-medium text-emerald-800">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {t('announcements.staff.acknowledgedBadge')}
                    </span>
                  )}
                </div>

                <h3 className="mt-2 font-display text-xl font-bold text-charcoal">{copy.title}</h3>
                <p className="mt-2 whitespace-pre-line font-body text-base leading-relaxed text-charcoal">
                  {copy.body}
                </p>

                {!isAcked && (
                  <div className="mt-4">
                    <button
                      type="button"
                      disabled={acknowledgingId === item.id}
                      onClick={() => void onAcknowledge(item.id)}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50 sm:w-auto"
                    >
                      <Check className="h-5 w-5" aria-hidden="true" />
                      {acknowledgingId === item.id
                        ? t('announcements.staff.acknowledging')
                        : t('announcements.staff.gotItButton')}
                    </button>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
