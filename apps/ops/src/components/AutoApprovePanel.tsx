import { AUTO_APPROVE_BOUNDS } from '@freshnest/shared'
import { type FormEvent, useState } from 'react'
import { isSignInError, runAutoApproveDryRun, saveAutoApproveSettings } from '../api'
import { settingsChanged } from '../lib/queries'
import { TZ } from '../lib/week'
import type { AutoApproveLastRun, AutoApproveMode, AutoApproveSettings } from '../types'
import Spinner from './Spinner'

interface Props {
  periodStart: string
  token: string
  isOwner: boolean
  settings: AutoApproveSettings
  lastRun: AutoApproveLastRun | null
  onExpired: (message: string) => void
  onUpdated?: () => void
}

const MODE_LABELS: Record<AutoApproveMode, string> = {
  off: 'Off (manual only)',
  dry_run: 'Dry-run (preview only)',
  live: 'Live (hourly 8 AM–9 PM)',
}

const MODE_BADGE: Record<AutoApproveMode, string> = {
  off: 'border-sand bg-cream text-charcoal',
  dry_run: 'border-amber-300 bg-amber-50 text-amber-900',
  live: 'border-emerald-300 bg-emerald-50 text-emerald-900',
}

function formatRunTime(at: number): string {
  return new Date(at).toLocaleString('en-US', {
    timeZone: TZ,
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function AutoApprovePanel({ periodStart, token, isOwner, settings, lastRun, onExpired, onUpdated }: Props) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<AutoApproveMode>(settings.mode)
  const [scheduleToleranceMinutes, setScheduleToleranceMinutes] = useState(settings.scheduleToleranceMinutes)
  const [teamSpreadMinutes, setTeamSpreadMinutes] = useState(settings.teamSpreadMinutes)
  const [coolOffMinutes, setCoolOffMinutes] = useState(settings.coolOffMinutes)
  const [saving, setSaving] = useState(false)
  const [runningDry, setRunningDry] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const syncFromSettings = () => {
    setMode(settings.mode)
    setScheduleToleranceMinutes(settings.scheduleToleranceMinutes)
    setTeamSpreadMinutes(settings.teamSpreadMinutes)
    setCoolOffMinutes(settings.coolOffMinutes)
  }

  const toggleOpen = () => {
    if (!open) {
      syncFromSettings()
      setStatusMsg(null)
    }
    setOpen(!open)
  }

  const dirty =
    mode !== settings.mode ||
    scheduleToleranceMinutes !== settings.scheduleToleranceMinutes ||
    teamSpreadMinutes !== settings.teamSpreadMinutes ||
    coolOffMinutes !== settings.coolOffMinutes

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    if (!isOwner || saving) return
    setSaving(true)
    setStatusMsg(null)
    try {
      await saveAutoApproveSettings(
        {
          mode,
          scheduleToleranceMinutes,
          teamSpreadMinutes,
          coolOffMinutes,
        },
        token,
      )
      settingsChanged()
      onUpdated?.()
      setStatusMsg({
        kind: 'ok',
        text:
          mode === 'live'
            ? 'Saved. Live auto-approval will run hourly (8 AM–9 PM) for visits completed after activation.'
            : mode === 'dry_run'
              ? 'Saved. Dry-run mode will preview eligible visits hourly without changing Camelo.'
              : 'Saved. Background auto-approval is off; 1-click "Approve clean" remains available.',
      })
    } catch (err) {
      if (isSignInError(err)) {
        onExpired('Your Google sign-in has expired. Sign in again to make changes.')
        return
      }
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Could not save auto-approve settings.' })
    } finally {
      setSaving(false)
    }
  }

  const handleDryRunNow = async () => {
    if (!isOwner || runningDry) return
    setRunningDry(true)
    setStatusMsg(null)
    try {
      const { run } = await runAutoApproveDryRun(periodStart, token)
      settingsChanged()
      onUpdated?.()
      setStatusMsg({
        kind: run?.error ? 'error' : 'ok',
        text: run?.error
          ? run.error
          : `Dry-run complete: ${run?.eligibleCount ?? 0} eligible (past cool-off), ${run?.heldCount ?? 0} held.`,
      })
    } catch (err) {
      if (isSignInError(err)) {
        onExpired('Your Google sign-in has expired. Sign in again to make changes.')
        return
      }
      setStatusMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Dry-run check failed.' })
    } finally {
      setRunningDry(false)
    }
  }

  return (
    <section
      aria-label="Automated timesheet approval"
      className="mb-4 rounded border border-sand bg-white text-base text-charcoal shadow-xs print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            data-testid="auto-approve-mode-badge"
            className={`inline-flex items-center rounded border px-2.5 py-0.5 text-sm font-semibold ${MODE_BADGE[settings.mode]}`}
          >
            Auto-approve: {MODE_LABELS[settings.mode]}
          </span>
          <span className="text-sm text-text-muted">
            ±{settings.scheduleToleranceMinutes}m schedule · ±{settings.teamSpreadMinutes}m team spread · {settings.coolOffMinutes}m cool-off
          </span>
          {lastRun && (
            <span className="text-sm text-text-muted">
              ·{' '}
              {lastRun.error
                ? `Last run (${formatRunTime(lastRun.at)}): error`
                : lastRun.mode === 'live'
                  ? `Last run (${formatRunTime(lastRun.at)}): ${lastRun.approvedCount} approved, ${lastRun.heldCount} held`
                  : `Last dry-run (${formatRunTime(lastRun.at)}): ${lastRun.eligibleCount} clean, ${lastRun.heldCount} held`}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className="min-h-[48px] rounded border border-sand bg-warm-white px-4 py-2 text-sm font-medium text-charcoal hover:border-slate-brand"
        >
          {open ? 'Hide rules' : isOwner ? 'Configure auto-approve' : 'View rules'}
        </button>
      </div>

      {open && (
        <div className="border-t border-sand bg-warm-white/60 px-4 py-4">
          {isOwner ? (
            <form onSubmit={handleSave} className="space-y-4">
              <fieldset>
                <legend className="mb-2 text-base font-semibold text-charcoal">Background hourly sweep (8 AM–9 PM Toronto)</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ['off', 'Off', 'Manual 1-click only. Zero background Camelo calls.'],
                      ['dry_run', 'Dry-run preview', 'Logs what would approve each hour without changing Camelo.'],
                      ['live', 'Live auto-approve', 'Approves clean visits automatically after cool-off.'],
                    ] as const
                  ).map(([value, title, desc]) => (
                    <label
                      key={value}
                      className={`flex min-h-[48px] cursor-pointer items-start gap-2.5 rounded border p-3 ${
                        mode === value ? 'border-slate-brand bg-slate-pale/40' : 'border-sand bg-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="autoApproveMode"
                        value={value}
                        checked={mode === value}
                        onChange={() => setMode(value)}
                        className="mt-1 size-4 accent-slate-brand"
                      />
                      <span>
                        <span className="block text-base font-semibold text-charcoal">{title}</span>
                        <span className="block text-base text-charcoal">{desc}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {mode === 'live' && (
                <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-base text-amber-950">
                  Camelo cannot un-approve an entry once approved. Live mode only evaluates visits completed{' '}
                  <strong>after Live mode is enabled</strong> in the current pay period — older backlog is never retroactively auto-approved.
                </p>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-base font-medium text-charcoal">
                  Schedule tolerance (± min)
                  <input
                    type="number"
                    min={AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.min}
                    max={AUTO_APPROVE_BOUNDS.scheduleToleranceMinutes.max}
                    value={scheduleToleranceMinutes}
                    onChange={(e) => setScheduleToleranceMinutes(Number(e.target.value))}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 text-base tabular-nums text-charcoal"
                  />
                  <span className="text-base font-normal text-text-muted">Applies to start, end, and duration</span>
                </label>

                <label className="flex flex-col gap-1 text-base font-medium text-charcoal">
                  Team spread (± min)
                  <input
                    type="number"
                    min={AUTO_APPROVE_BOUNDS.teamSpreadMinutes.min}
                    max={AUTO_APPROVE_BOUNDS.teamSpreadMinutes.max}
                    value={teamSpreadMinutes}
                    onChange={(e) => setTeamSpreadMinutes(Number(e.target.value))}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 text-base tabular-nums text-charcoal"
                  />
                  <span className="text-base font-normal text-text-muted">Max gap across 2+ cleaners on a job</span>
                </label>

                <label className="flex flex-col gap-1 text-base font-medium text-charcoal">
                  Background cool-off (min)
                  <input
                    type="number"
                    min={AUTO_APPROVE_BOUNDS.coolOffMinutes.min}
                    max={AUTO_APPROVE_BOUNDS.coolOffMinutes.max}
                    value={coolOffMinutes}
                    onChange={(e) => setCoolOffMinutes(Number(e.target.value))}
                    className="min-h-[48px] rounded border border-sand bg-white px-3 py-2 text-base tabular-nums text-charcoal"
                  />
                  <span className="text-base font-normal text-text-muted">Wait after visit ends (background only)</span>
                </label>
              </div>

              <p className="text-base text-text-muted">
                <strong>Always held for manual review:</strong> incomplete checklists (&lt;100%), cleaner/office notes or human comments,
                hand-entered timesheets, unlinked shifts, missing partner clock-outs, overlaps, and whole visits when any partner is flagged.
                {settings.liveEnabledAt && settings.mode === 'live' && (
                  <span> Live cutoff active since {formatRunTime(settings.liveEnabledAt)}.</span>
                )}
              </p>

              {statusMsg && (
                <p
                  role={statusMsg.kind === 'error' ? 'alert' : 'status'}
                  className={`rounded border px-3 py-2 text-base ${
                    statusMsg.kind === 'error'
                      ? 'border-red-300 bg-red-50 text-red-800'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={saving || !dirty}
                  className="min-h-[48px] rounded bg-slate-brand px-5 py-2 text-base font-medium text-white hover:bg-slate-dark disabled:opacity-50"
                >
                  {saving ? 'Saving…' : 'Save settings'}
                </button>
                <button
                  type="button"
                  disabled={runningDry || saving}
                  onClick={() => void handleDryRunNow()}
                  className="min-h-[48px] rounded border border-slate-brand bg-white px-4 py-2 text-base font-medium text-slate-brand hover:bg-slate-pale/40 disabled:opacity-50"
                >
                  {runningDry ? 'Running preview…' : 'Run dry-run preview now'}
                </button>
                {(saving || runningDry) && <Spinner className="size-4" />}
                {settings.updatedBy && settings.updatedAt && (
                  <span className="ml-auto text-sm text-text-muted">
                    Updated by {settings.updatedBy} on {formatRunTime(settings.updatedAt)}
                  </span>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-2 text-base text-charcoal">
              <p>
                <strong>Active rules:</strong> clock-in, clock-out, and duration within <strong>±{settings.scheduleToleranceMinutes} min</strong>{' '}
                of schedule; multi-cleaner jobs within <strong>±{settings.teamSpreadMinutes} min</strong> across all scheduled partners;{' '}
                <strong>{settings.coolOffMinutes} min</strong> cool-off for hourly background sweeps.
              </p>
              <p className="text-text-muted">
                <strong>Always held:</strong> incomplete checklists (&lt;100%), cleaner/office notes, hand-entered timesheets, unlinked shifts,
                missing partner clock-outs, overlaps, and whole visits when any partner is flagged.
              </p>
              <p className="font-medium text-text-muted" data-testid="auto-approve-readonly-note">
                Managed by Owner — contact Lauren to change auto-approval mode or thresholds. You can still use 1-click &ldquo;Approve clean&rdquo;.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
