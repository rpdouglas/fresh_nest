import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { addDays, weekLabel } from '../lib/week'
import Spinner from './Spinner'

interface Props {
  title: string
  busy: boolean
  /** False while the first load of a week is still in progress. */
  hasData: boolean
  /** First day of the week or pay period on screen. */
  weekStart: string
  /** Where the "home" button goes, and what it is called. */
  thisWeek: string
  homeLabel: string
  /** Snaps a picked date to the start of its week or pay period. */
  snap: (date: string) => string
  onWeek: (weekStart: string) => void
  /** The account button (who is signed in, Refresh, Sign out), at the header's end. */
  account: ReactNode
  /** For a report that has its own date range instead of a week to step through. */
  hideDates?: boolean
  /** Set when this report can be sent to a Google Doc. */
  onExport?: () => void
  exporting?: boolean
  /** Show Print button only on printable report views (P3-E52). */
  printable?: boolean
  /** Optional quick-jump command palette trigger button (mobile/tablet; desktop lives in OfficeNav). */
  searchButton?: ReactNode
}

const btn =
  'flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-sand bg-white px-3 font-body text-base font-medium text-charcoal transition-colors hover:border-slate-brand hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand disabled:opacity-50'

export default function AppHeader(p: Props) {
  const { t } = useTranslation()

  return (
    <>
      <header className="border-b border-sand bg-warm-white pt-[env(safe-area-inset-top)] text-charcoal print:hidden">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded bg-slate-brand font-display text-lg font-bold text-white lg:hidden">
            FN
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-body text-sm font-semibold text-slate-dark lg:hidden">{t('ops.brand.name')}</span>
            <div className="flex items-center gap-2.5">
              <h1 className="truncate font-display text-2xl leading-tight font-bold text-charcoal">{p.title}</h1>
              {p.busy && (
                <span role="status" className="flex items-center gap-1.5 font-body text-sm text-text-muted">
                  <Spinner className="size-4" />
                  {p.hasData ? 'Updating…' : 'Loading…'}
                </span>
              )}
            </div>
          </div>
          {/* right after the title on a phone, at the far right on a laptop */}
          <div className="flex items-center gap-2 sm:order-last">
            {p.searchButton}
            {p.account}
          </div>
          {!p.hideDates && (
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <button className={btn} onClick={() => p.onWeek(addDays(p.weekStart, -7))} aria-label="Previous week" title="Back 7 days">
                ‹
              </button>
              <input
                type="date"
                aria-label="Jump to the week or pay period containing this date"
                value={p.weekStart}
                onChange={(e) => e.target.value && p.onWeek(p.snap(e.target.value))}
                className={`${btn} min-w-0 flex-1 sm:flex-none`}
              />
              <button className={btn} onClick={() => p.onWeek(addDays(p.weekStart, 7))} aria-label="Next week">
                ›
              </button>
              <button className={btn} disabled={p.weekStart === p.thisWeek} onClick={() => p.onWeek(p.thisWeek)}>
                {p.homeLabel}
              </button>
            </div>
          )}
          {(p.printable || p.onExport) && (
            <div className="hidden items-center gap-1.5 sm:flex">
              {p.printable && (
                <button type="button" className={btn} onClick={() => window.print()}>
                  {t('ops.common.print', { defaultValue: 'Print' })}
                </button>
              )}
              {p.onExport && (
                <button type="button" className={`${btn} gap-2`} disabled={p.exporting} onClick={p.onExport} aria-label="Export to Google Doc">
                  {p.exporting && <Spinner className="size-4" />}
                  Google Doc
                </button>
              )}
            </div>
          )}
          {p.onExport && (
            <button className={`${btn} gap-2 sm:hidden`} disabled={p.exporting} onClick={p.onExport} aria-label="Export to Google Doc">
              {p.exporting && <Spinner className="size-4" />}
              Google Doc
            </button>
          )}
        </div>
      </header>
      <div className="hidden border-b-2 border-black pb-2 print:block">
        <div className="font-display text-2xl font-bold">{p.title}</div>
        {!p.hideDates && <div className="text-sm">{weekLabel(p.weekStart)}</div>}
      </div>
    </>
  )
}
