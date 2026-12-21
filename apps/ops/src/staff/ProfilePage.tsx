import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import {
  DEFAULT_POLICY_SETTINGS,
  centsToDollars,
  changeStamp,
  cn,
  formatCents,
  policySettingsDoc,
  staffCollection,
  toCents,
  type BlockedWindow,
  type TransportMode,
} from '@freshnest/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import Spinner from '../components/Spinner'
import { getOpsAuth, getOpsDb, isFirebaseConfigured } from '../lib/firebase'
import { AvailabilityTimeOffSection } from './AvailabilityTimeOffSection'
import { PwaHandoffCard } from './PwaHandoffCard'
import { useStaffProfile } from './StaffProfileContext'

export function ProfilePage() {
  const { t, i18n } = useTranslation()
  const { staffProfile, isDevMock } = useStaffProfile()
  // P3-E38: integer cents
  const [cautionThresholdCents, setCautionThresholdCents] = useState<number>(
    DEFAULT_POLICY_SETTINGS.earningsCautionThresholdCents,
  )

  useEffect(() => {
    if (!staffProfile || isDevMock || !isFirebaseConfigured || typeof onSnapshot !== 'function') return
    try {
      const ref = policySettingsDoc(getOpsDb())
      const unsub = onSnapshot(
        ref,
        (snap) => {
          if (snap.exists()) {
            setCautionThresholdCents(snap.data().earningsCautionThresholdCents)
          }
        },
        () => {
          // Ignore and keep DEFAULT_POLICY_SETTINGS.earningsCautionThresholdCents
        },
      )
      return () => unsub?.()
    } catch {
      return undefined
    }
  }, [staffProfile, isDevMock])

  // Profile fields state
  const [transportMode, setTransportMode] = useState<TransportMode>(
    () => staffProfile?.constraints?.transportMode || 'personal_vehicle',
  )
  const [transitBufferMinutes, setTransitBufferMinutes] = useState<number>(
    () => staffProfile?.constraints?.transitBufferMinutes ?? 60,
  )
  // The limit is typed in dollars and stored in cents (P3-E38)
  const [monthlyEarningsLimit, setMonthlyEarningsLimit] = useState<string>(() => {
    const cents = staffProfile?.financials?.monthlyEarningsLimitCents
    return cents !== null && cents !== undefined ? String(centsToDollars(cents)) : ''
  })
  const [blockedWindows, setBlockedWindows] = useState<BlockedWindow[]>(
    () => staffProfile?.constraints?.blockedWindows || [],
  )

  // Sync local form fields when Firestore profile finishes loading asynchronously
  const [hydratedId, setHydratedId] = useState<string | null>(staffProfile?.id ?? null)
  if (staffProfile && staffProfile.id !== hydratedId) {
    setHydratedId(staffProfile.id)
    setTransportMode(staffProfile.constraints?.transportMode || 'personal_vehicle')
    setTransitBufferMinutes(staffProfile.constraints?.transitBufferMinutes ?? 60)
    const cents = staffProfile.financials?.monthlyEarningsLimitCents
    setMonthlyEarningsLimit(cents !== null && cents !== undefined ? String(centsToDollars(cents)) : '')
    setBlockedWindows(staffProfile.constraints?.blockedWindows || [])
  }

  // Blocked Window Form State
  const [newDayOfWeek, setNewDayOfWeek] = useState<number>(1) // Monday
  const [newStartTime, setNewStartTime] = useState<string>('09:00')
  const [newEndTime, setNewEndTime] = useState<string>('17:00')
  const [newLabel, setNewLabel] = useState<string>('')
  const [blockedWindowError, setBlockedWindowError] = useState<string | null>(null)

  // Status & Feedback States
  const [saving, setSaving] = useState(false)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!staffProfile) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner className="size-10 text-slate-brand" />
      </div>
    )
  }

  const handleAddBlockedWindow = (e: FormEvent) => {
    e.preventDefault()
    setBlockedWindowError(null)

    const label = newLabel.trim()
    if (!label) {
      setBlockedWindowError(t('fsm.profile.validation.labelRequired'))
      return
    }

    if (!newStartTime || !newEndTime) {
      setBlockedWindowError(t('fsm.profile.validation.timesRequired'))
      return
    }

    if (newStartTime >= newEndTime) {
      setBlockedWindowError(t('fsm.profile.validation.startBeforeEnd'))
      return
    }

    const newWindow: BlockedWindow = {
      id: crypto.randomUUID(),
      dayOfWeek: newDayOfWeek as 0 | 1 | 2 | 3 | 4 | 5 | 6,
      startTime: newStartTime,
      endTime: newEndTime,
      recurring: true,
      label,
    }

    const hasOverlap = blockedWindows.some(
      (w) =>
        w.dayOfWeek === newWindow.dayOfWeek &&
        ((newStartTime >= w.startTime && newStartTime < w.endTime) ||
          (newEndTime > w.startTime && newEndTime <= w.endTime) ||
          (newStartTime <= w.startTime && newEndTime >= w.endTime)),
    )

    if (hasOverlap) {
      setBlockedWindowError(t('fsm.profile.validation.windowOverlap'))
      return
    }

    setBlockedWindows([...blockedWindows, newWindow])
    setNewLabel('')
    setBlockedWindowError(null)
  }

  const handleRemoveBlockedWindow = (id: string) => {
    setBlockedWindows(blockedWindows.filter((w) => w.id !== id))
  }

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setSuccessMsg(null)
    setErrorMsg(null)

    try {
      const parsedLimit = monthlyEarningsLimit.trim() === '' ? null : Number(monthlyEarningsLimit)
      if (parsedLimit !== null && (Number.isNaN(parsedLimit) || parsedLimit < 0)) {
        throw new Error(t('fsm.profile.validation.invalidLimit'))
      }

      if (!isDevMock && isFirebaseConfigured) {
        const db = getOpsDb()
        const auth = getOpsAuth()
        const staffRef = doc(staffCollection(db), staffProfile.id)
        await updateDoc(staffRef, {
          'constraints.transportMode': transportMode,
          'constraints.transitBufferMinutes': Number(transitBufferMinutes),
          'constraints.blockedWindows': blockedWindows,
          'financials.monthlyEarningsLimitCents': parsedLimit === null ? null : toCents(parsedLimit),
          lastChange: changeStamp(auth.currentUser?.email, 'staff_app'),
        })
      }

      setSuccessMsg(t('fsm.profile.saveSuccess'))
      setTimeout(() => setSuccessMsg(null), 3000)
    } catch (err) {
      console.error(err)
      const errorInstance = err as Error
      setErrorMsg(errorInstance.message || t('fsm.profile.saveError'))
    } finally {
      setSaving(false)
    }
  }

  // Calculate ODSP limit status (P3-E38: integer cents)
  const currentEarnings = staffProfile.financials?.currentMonthEarningsCents ?? 0
  const typedLimit = monthlyEarningsLimit.trim() === '' ? null : Number(monthlyEarningsLimit)
  const limitValue = typedLimit === null || Number.isNaN(typedLimit) ? null : toCents(typedLimit)
  const isCapConfigured = limitValue !== null && limitValue > 0
  const money = (cents: number) => formatCents(cents, i18n.language)

  let percentage = 0
  let safetyState: 'safe' | 'caution' | 'at_limit' = 'safe'

  if (isCapConfigured && limitValue) {
    percentage = Math.min((currentEarnings / limitValue) * 100, 100)
    const remaining = limitValue - currentEarnings
    if (percentage > 90 || remaining <= 0) {
      safetyState = 'at_limit'
    } else if (percentage >= 75 || remaining <= cautionThresholdCents) {
      safetyState = 'caution'
    } else {
      safetyState = 'safe'
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-display text-3xl font-bold text-charcoal">{t('fsm.profile.title')}</h2>
        <p className="mt-1 font-body text-base text-text-muted">{t('fsm.profile.subtitle')}</p>
      </div>

      {successMsg && (
        <div role="status" className="rounded border border-emerald-200 bg-emerald-50 p-4 font-body text-base text-emerald-800">
          {successMsg}
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="rounded border border-red-200 bg-red-50 p-4 font-body text-base text-red-800">
          {errorMsg}
        </div>
      )}

      <form
        onSubmit={(e) => {
          void handleSaveProfile(e)
        }}
        className="flex flex-col gap-6"
      >
        {/* Card 1: Read-Only Personal Details */}
        <div className="flex flex-col gap-5 rounded border border-sand bg-white p-6 shadow-soft">
          <h3 className="border-b border-sand pb-3 font-sub text-2xl text-charcoal">{t('fsm.profile.personalInfo')}</h3>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <span className="block font-body text-sm text-text-muted">{t('fsm.profile.firstName')}</span>
              <span className="font-body text-base font-medium text-charcoal">{staffProfile.firstName}</span>
            </div>
            <div>
              <span className="block font-body text-sm text-text-muted">{t('fsm.profile.lastName')}</span>
              <span className="font-body text-base font-medium text-charcoal">{staffProfile.lastName}</span>
            </div>
            <div>
              <span className="block font-body text-sm text-text-muted">{t('fsm.profile.email')}</span>
              <span className="font-body text-base font-medium text-charcoal">{staffProfile.email}</span>
            </div>
            <div>
              <span className="block font-body text-sm text-text-muted">{t('fsm.profile.phone')}</span>
              <span className="font-body text-base font-medium text-charcoal">{staffProfile.phone}</span>
            </div>
            <div>
              <span className="block font-body text-sm text-text-muted">{t('fsm.profile.role')}</span>
              <span className="mt-1 inline-flex items-center rounded bg-slate-pale px-2.5 py-0.5 text-sm font-medium text-slate-dark capitalize">
                {t(`fsm.profile.roles.${staffProfile.role}`)}
              </span>
            </div>
            {staffProfile.currentHourlyRateCents != null && (
              <div data-testid="profile-hourly-pay-rate">
                <span className="block font-body text-sm text-text-muted">
                  {t('masterRecords.profilePayRate.title')}
                </span>
                <span className="font-body text-base font-semibold tabular-nums text-charcoal">
                  {t('masterRecords.profilePayRate.value', {
                    rate: formatCents(staffProfile.currentHourlyRateCents, i18n.language),
                  })}
                </span>
                <p className="mt-0.5 font-body text-sm text-text-muted">
                  {t('masterRecords.profilePayRate.note')}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Cards 2–4: Transit, Blocked Windows, ODSP (hidden for lead-only contractors) */}
        {staffProfile.role !== 'contractor' && (
          <>
            <div className="flex flex-col gap-5 rounded border border-sand bg-white p-6 shadow-soft">
              <h3 className="border-b border-sand pb-3 font-sub text-2xl text-charcoal">
                {t('fsm.profile.transport.title')}
              </h3>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="transportMode" className="font-body text-base font-medium text-charcoal">
                    {t('fsm.profile.transport.mode')}
                  </label>
                  <select
                    id="transportMode"
                    value={transportMode}
                    onChange={(e) => setTransportMode(e.target.value as TransportMode)}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  >
                    <option value="personal_vehicle">{t('fsm.profile.transport.modes.personal_vehicle')}</option>
                    <option value="transit">{t('fsm.profile.transport.modes.transit')}</option>
                    <option value="rideshare">{t('fsm.profile.transport.modes.rideshare')}</option>
                    <option value="walk">{t('fsm.profile.transport.modes.walk')}</option>
                  </select>
                </div>

                {transportMode === 'transit' && (
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="transitBuffer" className="font-body text-base font-medium text-charcoal">
                      {t('fsm.profile.transport.buffer')}
                    </label>
                    <input
                      id="transitBuffer"
                      type="number"
                      min="0"
                      value={transitBufferMinutes}
                      onChange={(e) => setTransitBufferMinutes(Number(e.target.value))}
                      className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                    />
                    <p className="font-body text-sm text-text-muted">{t('fsm.profile.transport.bufferHelp')}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-5 rounded border border-sand bg-white p-6 shadow-soft">
              <div>
                <h3 className="border-b border-sand pb-3 font-sub text-2xl text-charcoal">
                  {t('fsm.profile.blockedWindows.title')}
                </h3>
                <p className="mt-2 font-body text-base text-text-muted">{t('fsm.profile.blockedWindows.subtitle')}</p>
              </div>

              <div className="flex flex-col gap-3">
                {blockedWindows.length === 0 ? (
                  <p className="py-2 font-body text-base text-text-muted italic">
                    {t('fsm.profile.blockedWindows.noWindows')}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {blockedWindows.map((w) => (
                      <li
                        key={w.id}
                        className="flex items-center justify-between rounded border border-sand bg-warm-white p-4"
                      >
                        <div className="flex flex-col">
                          <span className="font-body text-base font-medium text-charcoal">{w.label}</span>
                          <span className="font-body text-sm text-text-muted">
                            {t(`fsm.profile.blockedWindows.days.${w.dayOfWeek}`)}, {w.startTime} - {w.endTime}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveBlockedWindow(w.id)}
                          className={cn(
                            'min-h-[48px] rounded border border-transparent px-4 text-red-600 hover:bg-red-50',
                            'font-body text-base font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-red-500',
                          )}
                        >
                          {t('fsm.profile.blockedWindows.deleteBtn')}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-col gap-4 border-t border-sand pt-6">
                <h4 className="font-sub text-xl text-charcoal">{t('fsm.profile.blockedWindows.addBtn')}</h4>

                {blockedWindowError && (
                  <div role="alert" className="rounded border border-red-200 bg-red-50 p-3 font-body text-base text-red-700">
                    {blockedWindowError}
                  </div>
                )}

                <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="dayOfWeek" className="font-body text-base font-medium text-charcoal">
                      {t('fsm.profile.blockedWindows.day')}
                    </label>
                    <select
                      id="dayOfWeek"
                      value={newDayOfWeek}
                      onChange={(e) => setNewDayOfWeek(Number(e.target.value))}
                      className="min-h-[48px] rounded border border-sand bg-white px-3 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                    >
                      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
                        <option key={day} value={day}>
                          {t(`fsm.profile.blockedWindows.days.${day}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="startTime" className="font-body text-base font-medium text-charcoal">
                      {t('fsm.profile.blockedWindows.start')}
                    </label>
                    <input
                      id="startTime"
                      type="time"
                      value={newStartTime}
                      onChange={(e) => setNewStartTime(e.target.value)}
                      className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="endTime" className="font-body text-base font-medium text-charcoal">
                      {t('fsm.profile.blockedWindows.end')}
                    </label>
                    <input
                      id="endTime"
                      type="time"
                      value={newEndTime}
                      onChange={(e) => setNewEndTime(e.target.value)}
                      className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="label" className="font-body text-base font-medium text-charcoal">
                      {t('fsm.profile.blockedWindows.label')}
                    </label>
                    <input
                      id="label"
                      type="text"
                      placeholder={t('fsm.profile.blockedWindows.labelPlaceholder')}
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddBlockedWindow}
                  className={cn(
                    'mt-2 min-h-[48px] self-start rounded border border-slate-brand px-6 py-2 font-body text-base font-medium text-slate-brand transition-colors duration-200 hover:bg-slate-pale',
                    'focus:outline-none focus:ring-2 focus:ring-slate-brand',
                  )}
                >
                  {t('fsm.profile.blockedWindows.addBtn')}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-5 rounded border border-sand bg-white p-6 shadow-soft">
              <div>
                <h3 className="border-b border-sand pb-3 font-sub text-2xl text-charcoal">
                  {t('fsm.profile.odsp.title')}
                </h3>
                <p className="mt-2 font-body text-base text-text-muted">{t('fsm.profile.odsp.subtitle')}</p>
              </div>

              <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="monthlyEarningsLimit" className="font-body text-base font-medium text-charcoal">
                    {t('fsm.profile.odsp.limitLabel')}
                  </label>
                  <input
                    id="monthlyEarningsLimit"
                    type="number"
                    placeholder={t('fsm.profile.odsp.limitPlaceholder')}
                    value={monthlyEarningsLimit}
                    onChange={(e) => setMonthlyEarningsLimit(e.target.value)}
                    className="min-h-[48px] rounded border border-sand bg-white px-4 py-2 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
                  />
                </div>

                {isCapConfigured && (
                  <div className="flex flex-col items-center gap-4 rounded border border-sand bg-warm-white p-4">
                    <div className="text-center">
                      <span className="block font-body text-sm text-text-muted">
                        {t('fsm.profile.odsp.currentEarnings')}
                      </span>
                      <span className="font-display text-3xl font-bold text-charcoal">
                        {money(currentEarnings)} / {money(limitValue ?? 0)}
                      </span>
                    </div>

                    <div className="h-6 w-full overflow-hidden rounded border border-sand bg-slate-pale">
                      <div
                        className={cn(
                          'h-full transition-all duration-300',
                          safetyState === 'safe' && 'bg-emerald-500',
                          safetyState === 'caution' && 'bg-amber-500',
                          safetyState === 'at_limit' && 'bg-red-500',
                        )}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <div className="text-center font-body text-base font-semibold">
                      <span
                        className={cn(
                          safetyState === 'safe' && 'text-emerald-700',
                          safetyState === 'caution' && 'text-amber-700',
                          safetyState === 'at_limit' && 'text-red-700',
                        )}
                      >
                        {t(`fsm.profile.odsp.gauge.${safetyState}`)}
                      </span>
                      <p className="mt-1 font-body text-sm leading-relaxed font-normal text-text-muted">
                        {t(`fsm.profile.odsp.messages.${safetyState}`)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-4">
              <button
                type="submit"
                disabled={saving}
                className={cn(
                  'flex min-h-[48px] min-w-[160px] items-center justify-center gap-2 rounded bg-slate-brand px-8 py-3 font-body text-base font-medium text-white',
                  'transition-colors duration-200 hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand focus:ring-offset-2',
                  'disabled:pointer-events-none disabled:opacity-50',
                )}
              >
                {saving ? (
                  <>
                    <Spinner className="size-5 text-white" />
                    <span>{t('fsm.profile.saving')}</span>
                  </>
                ) : (
                  <span>{t('fsm.profile.saveBtn')}</span>
                )}
              </button>
            </div>
          </>
        )}
      </form>

      <AvailabilityTimeOffSection
        staffUid={staffProfile.id}
        initialAvailability={staffProfile.availability}
        isDevMock={isDevMock}
      />

      <PwaHandoffCard isDevMock={isDevMock} />
    </div>
  )
}

export default ProfilePage
