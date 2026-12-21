import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { centsToDollars, formatCents, toCents, type Staff } from '@freshnest/shared'
import { linkStaffCameloId, setStaffPayRate } from '../lib/masterRecords'
import { AdminDialog } from './ui/AdminDialog'

interface StaffCompensationModalProps {
  staff: Staff | null
  isOwner: boolean
  onClose: () => void
}

function todayYmd(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
}

export function StaffCompensationModal({ staff, isOwner, onClose }: StaffCompensationModalProps) {
  const { t, i18n } = useTranslation()
  const [effectiveFrom, setEffectiveFrom] = useState(todayYmd)
  const [rateDollars, setRateDollars] = useState(() =>
    staff?.currentHourlyRateCents != null ? String(centsToDollars(staff.currentHourlyRateCents)) : '',
  )
  const [reason, setReason] = useState('')
  const [savingRate, setSavingRate] = useState(false)
  const [rateMsg, setRateMsg] = useState<string | null>(null)
  const [rateErr, setRateErr] = useState<string | null>(null)

  const [cameloId, setCameloId] = useState(() => staff?.cameloEmployeeId ?? '')
  const [savingLink, setSavingLink] = useState(false)
  const [linkMsg, setLinkMsg] = useState<string | null>(null)
  const [linkErr, setLinkErr] = useState<string | null>(null)

  if (!staff) return null

  const fullName = `${staff.firstName} ${staff.lastName}`.trim()
  const history = [...(staff.payRateHistory ?? [])].sort((a, b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom),
  )

  const handleSaveRate = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOwner) return
    const parsed = Number(rateDollars)
    if (!Number.isFinite(parsed) || parsed < 10 || parsed > 250) {
      setRateErr('Enter a valid hourly rate between $10.00 and $250.00.')
      return
    }
    setSavingRate(true)
    setRateErr(null)
    setRateMsg(null)
    try {
      await setStaffPayRate({
        staffUid: staff.id,
        effectiveFrom,
        hourlyRateCents: toCents(parsed),
        reason: reason.trim() || null,
      })
      setRateMsg(t('masterRecords.staffComp.rateSaved'))
      setReason('')
    } catch (err) {
      setRateErr(err instanceof Error ? err.message : 'Could not save pay rate.')
    } finally {
      setSavingRate(false)
    }
  }

  const handleSaveLink = async (e: FormEvent) => {
    e.preventDefault()
    setSavingLink(true)
    setLinkErr(null)
    setLinkMsg(null)
    try {
      await linkStaffCameloId({
        staffUid: staff.id,
        cameloEmployeeId: cameloId.trim() || null,
      })
      setLinkMsg(t('masterRecords.staffComp.linkSaved'))
    } catch (err) {
      setLinkErr(err instanceof Error ? err.message : 'Could not update Camelo link.')
    } finally {
      setSavingLink(false)
    }
  }

  return (
    <AdminDialog
      open
      onClose={onClose}
      labelledBy="staff-comp-modal-title"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-charcoal/50 p-4"
      panelClassName="relative my-8 w-full max-w-2xl rounded border border-sand bg-white shadow-xl"
    >
      <div className="flex flex-col gap-6 p-6">
        <h2 id="staff-comp-modal-title" className="font-sub text-2xl text-charcoal">
          {t('masterRecords.staffComp.modalTitle', { name: fullName })}
        </h2>

        {/* Hourly pay rate section */}
        <section className="rounded border border-sand bg-warm-white p-4">
          <h3 className="font-sub text-xl text-charcoal">{t('masterRecords.staffComp.payRateSection')}</h3>
          {!isOwner && (
            <p
              data-testid="owner-only-rate-note"
              className="mt-2 rounded border border-sand bg-white px-3 py-2 font-body text-base text-text-muted"
            >
              {t('masterRecords.staffComp.ownerOnlyNote')}
            </p>
          )}

          {isOwner && (
            <form onSubmit={(e) => void handleSaveRate(e)} className="mt-3 flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                  <span>{t('masterRecords.staffComp.effectiveFrom')}</span>
                  <input
                    type="date"
                    required
                    value={effectiveFrom}
                    onChange={(e) => setEffectiveFrom(e.target.value)}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
                  />
                </label>
                <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                  <span>{t('masterRecords.staffComp.hourlyRate')}</span>
                  <input
                    type="number"
                    step="0.01"
                    min="10"
                    max="250"
                    required
                    value={rateDollars}
                    onChange={(e) => setRateDollars(e.target.value)}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base tabular-nums"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1 font-body text-base text-charcoal">
                <span>{t('masterRecords.staffComp.reason')}</span>
                <input
                  type="text"
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
                />
              </label>
              {rateErr && (
                <p role="alert" className="font-body text-base text-red-700">
                  {rateErr}
                </p>
              )}
              {rateMsg && (
                <p role="status" className="font-body text-base text-emerald-800">
                  {rateMsg}
                </p>
              )}
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingRate}
                  className="min-h-[48px] rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
                >
                  {savingRate ? t('masterRecords.staffComp.saving') : t('masterRecords.staffComp.saveRate')}
                </button>
              </div>
            </form>
          )}

          <div className="mt-4 border-t border-sand pt-3">
            <h4 className="font-body text-base font-semibold text-charcoal">
              {t('masterRecords.staffComp.historyTitle')}
            </h4>
            {history.length === 0 ? (
              <p className="mt-1 font-body text-base text-text-muted">{t('masterRecords.staffComp.noHistory')}</p>
            ) : (
              <ul className="mt-2 divide-y divide-sand font-body text-base">
                {history.map((entry) => (
                  <li key={entry.effectiveFrom} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="font-medium tabular-nums text-charcoal">{entry.effectiveFrom}</span>
                    <span className="font-semibold tabular-nums text-slate-dark">
                      {t('masterRecords.staffComp.perHour', {
                        rate: formatCents(entry.hourlyRateCents, i18n.language),
                      })}
                    </span>
                    <span className="text-sm text-text-muted">
                      {[entry.setBy, entry.reason].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Camelo link section */}
        <section className="rounded border border-sand bg-warm-white p-4">
          <h3 className="font-sub text-xl text-charcoal">{t('masterRecords.staffComp.cameloSection')}</h3>
          <form onSubmit={(e) => void handleSaveLink(e)} className="mt-3 flex flex-col gap-3">
            <label className="flex flex-col gap-1 font-body text-base text-charcoal">
              <span>{t('masterRecords.staffComp.cameloIdLabel')}</span>
              <input
                type="text"
                value={cameloId}
                onChange={(e) => setCameloId(e.target.value)}
                placeholder={t('masterRecords.staffComp.cameloIdPlaceholder')}
                className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 font-body text-base"
              />
            </label>
            {linkErr && (
              <p role="alert" className="font-body text-base text-red-700">
                {linkErr}
              </p>
            )}
            {linkMsg && (
              <p role="status" className="font-body text-base text-emerald-800">
                {linkMsg}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingLink}
                className="min-h-[48px] rounded border border-slate-brand bg-white px-4 py-2 font-body text-base font-medium text-slate-brand hover:bg-slate-pale disabled:opacity-50"
              >
                {savingLink ? t('masterRecords.staffComp.saving') : t('masterRecords.staffComp.saveLink')}
              </button>
            </div>
          </form>
        </section>

        <div className="flex justify-end border-t border-sand pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] rounded border border-sand bg-warm-white px-5 py-2 font-body text-base font-medium text-charcoal hover:bg-cream"
          >
            {t('masterRecords.staffComp.close')}
          </button>
        </div>
      </div>
    </AdminDialog>
  )
}
