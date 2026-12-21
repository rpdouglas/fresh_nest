import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Megaphone,
  Pencil,
  Plus,
  Users,
} from 'lucide-react'
import {
  isAnnouncementActive,
  matchesAnnouncementAudience,
  resolveAnnouncementCopy,
  type AnnouncementAudience,
  type AnnouncementPriority,
} from '@freshnest/shared'
import Spinner from '../../components/Spinner'
import { useAdminAuthContext } from '../context/AdminAuthContext'
import { AdminDialog } from '../components/ui/AdminDialog'
import {
  archiveAnnouncement,
  createAnnouncement,
  fetchActiveStaffForAnnouncements,
  fetchAnnouncementAcks,
  fetchAnnouncements,
  todayTorontoYmd,
  updateAnnouncement,
  type AnnouncementAckItem,
  type AnnouncementItem,
  type AudienceStaffMember,
} from '../lib/announcements'

export default function AdminAnnouncementsPage() {
  const { t, i18n } = useTranslation()
  const { isAuthorized } = useAdminAuthContext()
  const activeLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const todayYmd = useMemo(() => todayTorontoYmd(), [])

  const [items, setItems] = useState<AnnouncementItem[]>([])
  const [staff, setStaff] = useState<AudienceStaffMember[]>([])
  const [acksById, setAcksById] = useState<Record<string, AnnouncementAckItem[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // Modal state
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [titleEn, setTitleEn] = useState('')
  const [bodyEn, setBodyEn] = useState('')
  const [titleFr, setTitleFr] = useState('')
  const [bodyFr, setBodyFr] = useState('')
  const [priority, setPriority] = useState<AnnouncementPriority>('normal')
  const [audience, setAudience] = useState<AnnouncementAudience>('all')
  const [expiresAt, setExpiresAt] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Archive inline confirmation
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null)
  const [archivingId, setArchivingId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!isAuthorized) return
    setLoading(true)
    setError(null)
    try {
      const [announcements, activeStaff] = await Promise.all([
        fetchAnnouncements(),
        fetchActiveStaffForAnnouncements(),
      ])
      setItems(announcements)
      setStaff(activeStaff)

      // Load acks for all announcements in parallel so "Read by X of Y" is immediate.
      const ackEntries = await Promise.all(
        announcements.map(async (a) => {
          try {
            const list = await fetchAnnouncementAcks(a.id)
            return [a.id, list] as const
          } catch {
            return [a.id, [] as AnnouncementAckItem[]] as const
          }
        }),
      )
      setAcksById(Object.fromEntries(ackEntries))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('announcements.admin.loadError'))
    } finally {
      setLoading(false)
    }
  }, [isAuthorized, t])

  useEffect(() => {
    void reload()
  }, [reload])

  const visibleItems = useMemo(
    () =>
      items.filter((item) => {
        const active = isAnnouncementActive(
          { archivedAt: item.archivedAtMs, expiresAt: item.expiresAt },
          todayYmd,
        )
        return showArchived ? !active : active
      }),
    [items, showArchived, todayYmd],
  )

  const openCreateModal = () => {
    setModalMode('create')
    setEditingId(null)
    setTitleEn('')
    setBodyEn('')
    setTitleFr('')
    setBodyFr('')
    setPriority('normal')
    setAudience('all')
    setExpiresAt('')
    setFormError(null)
  }

  const openEditModal = (item: AnnouncementItem) => {
    setModalMode('edit')
    setEditingId(item.id)
    setTitleEn(item.titleEn)
    setBodyEn(item.bodyEn)
    setTitleFr(item.titleFr ?? '')
    setBodyFr(item.bodyFr ?? '')
    setPriority(item.priority)
    setAudience(item.audience)
    setExpiresAt(item.expiresAt ?? '')
    setFormError(null)
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!titleEn.trim() || !bodyEn.trim() || saving) {
      setFormError(t('announcements.admin.requiredEn'))
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const payload = {
        titleEn: titleEn.trim(),
        bodyEn: bodyEn.trim(),
        titleFr: titleFr.trim() || null,
        bodyFr: bodyFr.trim() || null,
        priority,
        audience,
        expiresAt: expiresAt.trim() || null,
      }
      if (modalMode === 'edit' && editingId) {
        await updateAnnouncement(editingId, payload)
      } else {
        await createAnnouncement(payload)
      }
      setModalMode(null)
      await reload()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('announcements.admin.saveError'))
    } finally {
      setSaving(false)
    }
  }

  const handleArchive = async (id: string) => {
    setArchivingId(id)
    setError(null)
    try {
      await archiveAnnouncement(id)
      setConfirmArchiveId(null)
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('announcements.admin.archiveError'))
    } finally {
      setArchivingId(null)
    }
  }

  const formatTimestamp = (ms: number) => {
    if (!ms) return ''
    return new Date(ms).toLocaleString(activeLang === 'fr' ? 'fr-CA' : 'en-CA', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold text-charcoal">
            <Megaphone className="h-6 w-6 text-slate-brand" aria-hidden="true" />
            {t('announcements.admin.title')}
          </h1>
          <p className="mt-1 font-body text-base text-text-muted">{t('announcements.admin.subtitle')}</p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white shadow-soft transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          {t('announcements.admin.newButton')}
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 border-b border-sand pb-3">
        <button
          type="button"
          onClick={() => setShowArchived(false)}
          className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            !showArchived
              ? 'bg-slate-pale text-slate-dark'
              : 'border border-sand bg-white text-text-muted hover:text-charcoal'
          }`}
        >
          {t('announcements.admin.filterActive')}
        </button>
        <button
          type="button"
          onClick={() => setShowArchived(true)}
          className={`min-h-[48px] rounded px-4 py-2 font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand ${
            showArchived
              ? 'bg-slate-pale text-slate-dark'
              : 'border border-sand bg-white text-text-muted hover:text-charcoal'
          }`}
        >
          {t('announcements.admin.filterArchived')}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div role="status" className="flex flex-col items-center gap-3 py-16 text-text-muted">
          <Spinner className="size-8 text-slate-brand" />
          <p className="font-body text-base">{t('ops.common.loading')}</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded border border-sand bg-white p-10 text-center shadow-soft">
          <Megaphone className="mx-auto mb-3 h-10 w-10 text-text-muted" aria-hidden="true" />
          <p className="font-body text-base font-medium text-charcoal">
            {showArchived ? t('announcements.admin.emptyArchived') : t('announcements.admin.emptyActive')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const copy = resolveAnnouncementCopy(item, activeLang)
            const targetStaff = staff.filter((s) => matchesAnnouncementAudience(item.audience, s.role))
            const acks = acksById[item.id] ?? []
            const ackUidSet = new Set(acks.map((a) => a.uid))
            const unreadStaff = targetStaff.filter((s) => !ackUidSet.has(s.uid))
            const isExpanded = expandedId === item.id
            const isActive = isAnnouncementActive(
              { archivedAt: item.archivedAtMs, expiresAt: item.expiresAt },
              todayYmd,
            )
            const hasFr = Boolean(item.titleFr || item.bodyFr)

            return (
              <article
                key={item.id}
                className="rounded border border-sand bg-white p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {item.priority === 'important' ? (
                        <span className="inline-flex items-center rounded bg-amber-100 px-2.5 py-1 font-body text-sm font-semibold text-amber-900">
                          {t('announcements.priority.important')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded bg-cream px-2.5 py-1 font-body text-sm font-medium text-charcoal">
                          {t('announcements.priority.normal')}
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1 rounded border border-sand bg-warm-white px-2.5 py-1 font-body text-sm text-charcoal">
                        <Users className="h-4 w-4 text-slate-brand" aria-hidden="true" />
                        {t(`announcements.audience.${item.audience}`)}
                      </span>

                      {item.expiresAt && (
                        <span className="inline-flex items-center gap-1 rounded border border-sand bg-warm-white px-2.5 py-1 font-body text-sm text-text-muted">
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          {t('announcements.admin.expiresOn', { date: item.expiresAt })}
                        </span>
                      )}

                      <span className="rounded border border-sand bg-white px-2 py-0.5 font-body text-xs font-medium text-text-muted">
                        {hasFr ? 'EN + FR' : 'EN'}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-bold text-charcoal">{copy.title}</h2>
                    <p className="whitespace-pre-line font-body text-base leading-relaxed text-charcoal">
                      {copy.body}
                    </p>
                    <p className="font-body text-sm text-text-muted">
                      {t('announcements.admin.postedMeta', {
                        date: formatTimestamp(item.createdAtMs),
                      })}
                    </p>
                  </div>

                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-sand bg-warm-white px-3.5 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        {t('announcements.admin.editButton')}
                      </button>

                      {confirmArchiveId === item.id ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={archivingId === item.id}
                            onClick={() => void handleArchive(item.id)}
                            className="inline-flex min-h-[48px] items-center rounded bg-red-700 px-3.5 py-2 font-body text-base font-medium text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            {t('announcements.admin.confirmArchive')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmArchiveId(null)}
                            className="inline-flex min-h-[48px] items-center rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal hover:bg-cream"
                          >
                            {t('announcements.admin.cancelButton')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmArchiveId(item.id)}
                          className="inline-flex min-h-[48px] items-center gap-1.5 rounded border border-sand bg-warm-white px-3.5 py-2 font-body text-base font-medium text-charcoal hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                        >
                          <Archive className="h-4 w-4" aria-hidden="true" />
                          {t('announcements.admin.archiveButton')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Read by X of Y drawer toggle */}
                <div className="mt-4 border-t border-sand pt-3">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : item.id)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <CheckCircle2 className="h-5 w-5 text-slate-brand" aria-hidden="true" />
                    <span>
                      {t('announcements.admin.readBySummary', {
                        read: acks.length,
                        total: targetStaff.length,
                      })}
                    </span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-text-muted" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-text-muted" aria-hidden="true" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-3 grid gap-4 rounded border border-sand bg-cream/60 p-4 sm:grid-cols-2">
                      <div>
                        <h3 className="font-body text-base font-semibold text-charcoal">
                          {t('announcements.admin.acknowledgedHeading', { count: acks.length })}
                        </h3>
                        {acks.length === 0 ? (
                          <p className="mt-2 font-body text-base text-text-muted">
                            {t('announcements.admin.noneAcknowledged')}
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5">
                            {acks.map((ack) => (
                              <li
                                key={ack.uid}
                                className="flex items-center justify-between gap-2 rounded bg-white px-3 py-2 font-body text-base text-charcoal"
                              >
                                <span className="font-medium">{ack.staffName}</span>
                                <span className="text-sm text-text-muted">
                                  {formatTimestamp(ack.acknowledgedAtMs)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 className="font-body text-base font-semibold text-charcoal">
                          {t('announcements.admin.notYetReadHeading', { count: unreadStaff.length })}
                        </h3>
                        {unreadStaff.length === 0 ? (
                          <p className="mt-2 font-body text-base text-text-muted">
                            {t('announcements.admin.allAcknowledged')}
                          </p>
                        ) : (
                          <ul className="mt-2 space-y-1.5">
                            {unreadStaff.map((member) => (
                              <li
                                key={member.uid}
                                className="rounded bg-white px-3 py-2 font-body text-base text-charcoal"
                              >
                                {member.name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Create / Edit dialog */}
      <AdminDialog
        open={modalMode !== null}
        onClose={() => !saving && setModalMode(null)}
        labelledBy="announcement-dialog-title"
        overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/40 p-4"
        panelClassName="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded border border-sand bg-white p-6 shadow-xl"
      >
        <h2 id="announcement-dialog-title" className="font-display text-2xl font-bold text-charcoal">
          {modalMode === 'edit'
            ? t('announcements.admin.editTitle')
            : t('announcements.admin.createTitle')}
        </h2>

        {modalMode === 'edit' && (
          <p className="mt-1 font-body text-base text-text-muted">
            {t('announcements.admin.editKeepsAcksNote')}
          </p>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="mt-5 space-y-4">
          {formError && (
            <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-800">
              {formError}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ann-priority" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.priorityLabel')}
              </label>
              <select
                id="ann-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value === 'important' ? 'important' : 'normal')}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <option value="normal">{t('announcements.priority.normal')}</option>
                <option value="important">{t('announcements.priority.important')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="ann-audience" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.audienceLabel')}
              </label>
              <select
                id="ann-audience"
                value={audience}
                onChange={(e) => {
                  const v = e.target.value
                  setAudience(v === 'cleaners' || v === 'contractors' ? v : 'all')
                }}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <option value="all">{t('announcements.audience.all')}</option>
                <option value="cleaners">{t('announcements.audience.cleaners')}</option>
                <option value="contractors">{t('announcements.audience.contractors')}</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ann-expires" className="block font-body text-base font-medium text-charcoal">
              {t('announcements.admin.expiresLabel')}
            </label>
            <input
              id="ann-expires"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand sm:w-64"
            />
          </div>

          <div className="space-y-3 rounded border border-sand bg-warm-white p-4">
            <h3 className="font-body text-base font-semibold text-charcoal">
              {t('announcements.admin.englishSection')}
            </h3>
            <div>
              <label htmlFor="ann-title-en" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.titleEnLabel')}
              </label>
              <input
                id="ann-title-en"
                type="text"
                required
                maxLength={160}
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>
            <div>
              <label htmlFor="ann-body-en" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.bodyEnLabel')}
              </label>
              <textarea
                id="ann-body-en"
                required
                rows={4}
                maxLength={4000}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                className="mt-1 w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>
          </div>

          <div className="space-y-3 rounded border border-sand bg-cream/50 p-4">
            <div>
              <h3 className="font-body text-base font-semibold text-charcoal">
                {t('announcements.admin.frenchSection')}
              </h3>
              <p className="font-body text-sm text-text-muted">{t('announcements.admin.frenchHint')}</p>
            </div>
            <div>
              <label htmlFor="ann-title-fr" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.titleFrLabel')}
              </label>
              <input
                id="ann-title-fr"
                type="text"
                maxLength={160}
                value={titleFr}
                onChange={(e) => setTitleFr(e.target.value)}
                className="mt-1 min-h-[48px] w-full rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>
            <div>
              <label htmlFor="ann-body-fr" className="block font-body text-base font-medium text-charcoal">
                {t('announcements.admin.bodyFrLabel')}
              </label>
              <textarea
                id="ann-body-fr"
                rows={4}
                maxLength={4000}
                value={bodyFr}
                onChange={(e) => setBodyFr(e.target.value)}
                className="mt-1 w-full rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal focus:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setModalMode(null)}
              className="min-h-[48px] rounded border border-sand bg-white px-5 py-2.5 font-body text-base font-medium text-charcoal hover:bg-cream disabled:opacity-50"
            >
              {t('announcements.admin.cancelButton')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] rounded bg-slate-brand px-5 py-2.5 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
            >
              {saving
                ? t('announcements.admin.savingButton')
                : modalMode === 'edit'
                  ? t('announcements.admin.saveChangesButton')
                  : t('announcements.admin.publishButton')}
            </button>
          </div>
        </form>
      </AdminDialog>
    </div>
  )
}
