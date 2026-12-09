// Top Action & Business KPI Pulse Strip on /today (P3-E45):
// Combines Quick Actions (+ New Booking, + New Agreement, + Register Staff, Quick jump)
// with 4 cross-domain Business KPI tiles spanning Sales/CRM AND Camelo Operations.
import { CalendarCheck, CalendarOff, CalendarPlus, Clock, FileSignature, Kanban, ReceiptText, Search, UserPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { money } from '../../lib/billing'
import type { View } from '../../types'
import type { TodayCrmData } from './useTodayCrmData'

export interface TodayQuickActions {
  onOpenPalette: () => void
  onNewBooking: () => void
  onNewAgreement: () => void
  onRegisterStaff: () => void
  onLogAbsence?: () => void
}

interface TodayKpiStripProps {
  crm: TodayCrmData
  unapprovedTimesheets: number | null
  billedThisPeriod: number | null
  toInvoiceAmount: number | null
  toInvoiceDays: number | null
  onOpen: (view: View, start?: string) => void
  actions?: TodayQuickActions
}

export function TodayKpiStrip({
  crm,
  unapprovedTimesheets,
  billedThisPeriod,
  toInvoiceAmount,
  toInvoiceDays,
  onOpen,
  actions,
}: TodayKpiStripProps) {
  const { t } = useTranslation()

  return (
    <section aria-label={t('ops.home.pulseAria')} className="space-y-4 print:hidden">
      {/* Header + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-body text-base text-text-muted">{t('ops.home.subtitle')}</p>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={actions.onNewBooking}
              className="inline-flex min-h-[48px] items-center gap-2 rounded bg-slate-brand px-4 py-2 font-body text-base font-medium text-white transition-colors hover:bg-slate-dark focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <CalendarPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('admin.home.quickActions.newBooking')}</span>
            </button>
            <button
              type="button"
              onClick={actions.onNewAgreement}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <FileSignature className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('admin.home.quickActions.newAgreement')}</span>
            </button>
            <button
              type="button"
              onClick={actions.onRegisterStaff}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <UserPlus className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('admin.home.quickActions.registerStaff')}</span>
            </button>
            {actions.onLogAbsence && (
              <button
                type="button"
                onClick={actions.onLogAbsence}
                className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-white px-4 py-2 font-body text-base font-medium text-charcoal transition-colors hover:bg-cream focus:outline-none focus:ring-2 focus:ring-slate-brand"
              >
                <CalendarOff className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
                <span>{t('ops.attendance.logBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={actions.onOpenPalette}
              className="inline-flex min-h-[48px] items-center gap-2 rounded border border-sand bg-warm-white px-4 py-2 font-body text-base font-medium text-slate-dark transition-colors hover:bg-slate-pale focus:outline-none focus:ring-2 focus:ring-slate-brand"
            >
              <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{t('ops.palette.quickJump')}</span>
              <kbd className="hidden rounded border border-sand bg-white px-1.5 py-0.5 font-body text-xs text-text-muted sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>
        )}
      </div>

      {/* 4 Cross-Domain Business KPI Tiles */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Open & Overdue Leads */}
        <Link
          to="/leads"
          className="flex min-h-[48px] flex-col justify-between gap-2 rounded border border-sand bg-white p-4 shadow-soft transition-colors hover:border-slate-brand hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-sm font-semibold text-text-muted">{t('ops.home.kpi.leadsTitle')}</span>
            <Kanban className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-display text-2xl font-bold text-charcoal tabular-nums">
              {crm.live ? (crm.loading ? '…' : crm.openPipeline) : '—'}
            </span>
            {crm.live && crm.overdueLeads > 0 && (
              <span className="inline-flex items-center rounded bg-red-100 px-2 py-0.5 font-body text-xs font-bold text-red-800">
                {t('ops.home.kpi.overdueCount', { count: crm.overdueLeads })}
              </span>
            )}
          </div>
          <span className="font-body text-sm text-text-muted">
            {crm.live
              ? crm.newLeads > 0
                ? t('ops.home.kpi.newLeadsSub', { count: crm.newLeads })
                : t('ops.home.kpi.allLeadsContacted')
              : t('ops.home.kpi.openLeadsLink')}
          </span>
        </Link>

        {/* 2. Pending Quote Requests & Agreements */}
        <Link
          to="/bookings?status=pending"
          className="flex min-h-[48px] flex-col justify-between gap-2 rounded border border-sand bg-white p-4 shadow-soft transition-colors hover:border-slate-brand hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-sm font-semibold text-text-muted">{t('ops.home.kpi.quotesTitle')}</span>
            <CalendarCheck className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-display text-2xl font-bold text-charcoal tabular-nums">
              {crm.live ? (crm.loading ? '…' : crm.pendingBookings) : '—'}
            </span>
            {crm.live && crm.unsyncedWonLeads > 0 && (
              <span className="inline-flex items-center rounded bg-amber-100 px-2 py-0.5 font-body text-xs font-bold text-amber-900">
                {t('ops.home.kpi.cameloSyncCount', { count: crm.unsyncedWonLeads })}
              </span>
            )}
          </div>
          <span className="font-body text-sm text-text-muted">
            {crm.live
              ? t('ops.home.kpi.awaitingAgreementsSub', { count: crm.awaitingAgreements })
              : t('ops.home.kpi.openBookingsLink')}
          </span>
        </Link>

        {/* 3. Timesheets & Live Shifts */}
        <button
          type="button"
          onClick={() => onOpen(unapprovedTimesheets && unapprovedTimesheets > 0 ? 'review' : 'live')}
          className="flex min-h-[48px] flex-col justify-between gap-2 rounded border border-sand bg-white p-4 text-left shadow-soft transition-colors hover:border-slate-brand hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-sm font-semibold text-text-muted">{t('ops.home.kpi.opsTitle')}</span>
            <Clock className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-display text-2xl font-bold text-charcoal tabular-nums">
              {unapprovedTimesheets === null ? '…' : unapprovedTimesheets}
            </span>
            {unapprovedTimesheets !== null && unapprovedTimesheets > 0 && (
              <span className="inline-flex items-center rounded bg-amber-100 px-2 py-0.5 font-body text-xs font-bold text-amber-900">
                {t('ops.home.kpi.toApproveChip')}
              </span>
            )}
          </div>
          <span className="font-body text-sm text-text-muted">
            {unapprovedTimesheets === null
              ? t('ops.common.loading')
              : unapprovedTimesheets > 0
                ? t('ops.home.kpi.reviewTimesheetsSub')
                : t('ops.home.kpi.allApprovedSub')}
          </span>
        </button>

        {/* 4. Billed This Period & Uninvoiced */}
        <button
          type="button"
          onClick={() => onOpen(toInvoiceDays && toInvoiceDays > 0 ? 'invoicing' : 'clienthours')}
          className="flex min-h-[48px] flex-col justify-between gap-2 rounded border border-sand bg-white p-4 text-left shadow-soft transition-colors hover:border-slate-brand hover:bg-warm-white focus:outline-none focus:ring-2 focus:ring-slate-brand"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-body text-sm font-semibold text-text-muted">{t('ops.home.kpi.billingTitle')}</span>
            <ReceiptText className="h-5 w-5 shrink-0 text-slate-brand" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="font-display text-2xl font-bold text-charcoal tabular-nums">
              {billedThisPeriod === null ? '…' : money(billedThisPeriod)}
            </span>
          </div>
          <span className="font-body text-sm text-text-muted">
            {toInvoiceAmount === null
              ? t('ops.common.loading')
              : toInvoiceDays && toInvoiceDays > 0
                ? t('ops.home.kpi.uninvoicedSub', { amount: money(toInvoiceAmount) })
                : t('ops.home.kpi.allInvoicedSub')}
          </span>
        </button>
      </div>
    </section>
  )
}
