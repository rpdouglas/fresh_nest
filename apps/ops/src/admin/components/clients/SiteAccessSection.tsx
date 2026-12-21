import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, EyeOff, Lock } from 'lucide-react'
import type { SitePrivateAccess } from '@freshnest/shared'
import { fetchSitePrivateAccess, upsertSiteAccessNote } from '../../lib/masterRecords'

interface SiteAccessSectionProps {
  siteId: string
}

export function SiteAccessSection({ siteId }: SiteAccessSectionProps) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(true)
  const [revealed, setRevealed] = useState(false)
  const [doorCode, setDoorCode] = useState('')
  const [alarmCode, setAlarmCode] = useState('')
  const [lockboxNote, setLockboxNote] = useState('')
  const [keyLocation, setKeyLocation] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setRevealed(false)
    setSavedMsg(null)
    setError(null)
    void fetchSitePrivateAccess(siteId)
      .then((data: SitePrivateAccess | null) => {
        if (!active) return
        setDoorCode(data?.doorCode ?? '')
        setAlarmCode(data?.alarmCode ?? '')
        setLockboxNote(data?.lockboxNote ?? '')
        setKeyLocation(data?.keyLocation ?? '')
      })
      .catch((err: unknown) => {
        if (!active) return
        setError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [siteId, t])

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSavedMsg(null)
    try {
      await upsertSiteAccessNote({
        siteId,
        doorCode: doorCode.trim() || null,
        alarmCode: alarmCode.trim() || null,
        lockboxNote: lockboxNote.trim() || null,
        keyLocation: keyLocation.trim() || null,
      })
      setSavedMsg(t('masterRecords.clients.access.saved'))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('masterRecords.clients.loadError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-4 rounded border border-sand bg-warm-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-slate-brand" aria-hidden="true" />
          <h4 className="font-sub text-lg text-charcoal">{t('masterRecords.clients.access.title')}</h4>
        </div>
        <button
          type="button"
          onClick={() => setRevealed((r) => !r)}
          className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-3.5 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
        >
          {revealed ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
          {revealed ? t('masterRecords.clients.access.hideCodes') : t('masterRecords.clients.access.showCodes')}
        </button>
      </div>
      <p className="mt-1 font-body text-sm text-text-muted">{t('masterRecords.clients.access.privacyNote')}</p>

      {loading ? (
        <p className="mt-3 font-body text-base text-text-muted">{t('ops.common.loading')}</p>
      ) : !revealed ? (
        <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 font-body text-base">
          <div>
            <dt className="text-sm text-text-muted">{t('masterRecords.clients.access.doorCode')}</dt>
            <dd data-testid="masked-door-code" className="font-medium text-charcoal">
              {doorCode ? t('masterRecords.clients.access.masked') : t('masterRecords.clients.access.none')}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-text-muted">{t('masterRecords.clients.access.alarmCode')}</dt>
            <dd data-testid="masked-alarm-code" className="font-medium text-charcoal">
              {alarmCode ? t('masterRecords.clients.access.masked') : t('masterRecords.clients.access.none')}
            </dd>
          </div>
        </dl>
      ) : (
        <form onSubmit={(e) => void handleSave(e)} className="mt-3 flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.access.doorCode')}</span>
              <input
                type="text"
                value={doorCode}
                onChange={(e) => setDoorCode(e.target.value)}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
              />
            </label>
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.clients.access.alarmCode')}</span>
              <input
                type="text"
                value={alarmCode}
                onChange={(e) => setAlarmCode(e.target.value)}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1 font-body text-base text-charcoal">
            <span>{t('masterRecords.clients.access.lockboxNote')}</span>
            <input
              type="text"
              value={lockboxNote}
              onChange={(e) => setLockboxNote(e.target.value)}
              className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
            />
          </label>
          <label className="flex flex-col gap-1 font-body text-base text-charcoal">
            <span>{t('masterRecords.clients.access.keyLocation')}</span>
            <input
              type="text"
              value={keyLocation}
              onChange={(e) => setKeyLocation(e.target.value)}
              className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base text-charcoal"
            />
          </label>
          {error && (
            <p role="alert" className="font-body text-base text-red-700">
              {error}
            </p>
          )}
          {savedMsg && (
            <p role="status" className="font-body text-base text-emerald-800">
              {savedMsg}
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
            >
              {saving ? t('masterRecords.clients.access.saving') : t('masterRecords.clients.access.save')}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
