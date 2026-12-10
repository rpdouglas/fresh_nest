// Unified Ctrl/⌘-K Command Palette across ALL ops.freshnestco.ca routes (P3-E44 PR 5 / ADR-024):
// - Operations (Camelo): Today, Live board, Schedule, Hours & pay, Billing, Feedback (all in-app!)
// - Admin & CRM: all 11 migrated routes, honoring Owner-only `/team` hiding (P16 Ryan Manager)
// - Quick Actions: New Booking, New Agreement, Register Staff, EN/FR toggle
// - Live Open Leads & Active Staff search (lazy-loaded ONLY when open with live Firebase config)
import { cn, inferPipelineStageFromBooking, isOpenPipelineStage, staffCollection, type Staff } from '@freshnest/shared'
import { useQuery } from '@tanstack/react-query'
import { getDocs, orderBy, query } from 'firebase/firestore'
import { CalendarRange, Globe, Kanban, Plus, Search, Users } from 'lucide-react'
import { useMemo, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { visibleOpsAdminNavGroups } from '../../admin/adminRoutes'
import { useRecentBookingsForPrefill } from '../../admin/components/hooks/useAgreements'
import { AdminDialog } from '../../admin/components/ui/AdminDialog'
import { getOpsDb, isFirebaseConfigured } from '../../lib/firebase'
import type { View } from '../../types'
import type { Editor } from '../useEditor'

interface OfficeCommandPaletteProps {
  open: boolean
  onClose: () => void
  editor: Editor
  isOwner: boolean
  onSelectView: (view: View) => void
  onNewBooking: () => void
  onNewAgreement: () => void
  onRegisterStaff: () => void
  onLogAbsence?: () => void
}

interface PaletteEntry {
  id: string
  group: 'opsHub' | 'sections' | 'actions' | 'leads' | 'staff'
  label: string
  subtitle?: string
  keywords: string
  onSelect: () => void
}

const OPS_VIEW_ENTRIES: ReadonlyArray<{
  id: string
  view: View
  labelKey: string
  pathHint: string
  keywords: string
}> = [
  { id: 'today', view: 'dashboard', labelKey: 'ops.palette.views.today', pathHint: '/today', keywords: 'today dashboard home accueil' },
  { id: 'live', view: 'live', labelKey: 'ops.palette.views.live', pathHint: '/live', keywords: 'live board today shifts en direct' },
  { id: 'teams', view: 'teams', labelKey: 'ops.palette.views.teams', pathHint: '/schedule', keywords: 'schedule daily teams horaire equipes' },
  { id: 'byStaff', view: 'staff', labelKey: 'ops.palette.views.byStaff', pathHint: '/schedule?view=staff', keywords: 'by staff cleaner schedule par employe' },
  { id: 'byClient', view: 'client', labelKey: 'ops.palette.views.byClient', pathHint: '/schedule?view=client', keywords: 'by client schedule par client' },
  { id: 'capacity', view: 'capacity', labelKey: 'ops.palette.views.capacity', pathHint: '/schedule?view=capacity', keywords: 'capacity availability open slots upcoming week draft unpublished capacite disponibilite' },
  { id: 'patterns', view: 'patterns', labelKey: 'ops.palette.views.patterns', pathHint: '/schedule?view=patterns', keywords: 'client patterns map routes carte' },
  { id: 'review', view: 'review', labelKey: 'ops.palette.views.review', pathHint: '/pay', keywords: 'unapproved timesheets review pay feuilles temps' },
  { id: 'payroll', view: 'payroll', labelKey: 'ops.palette.views.payroll', pathHint: '/pay?view=payroll', keywords: 'payroll hours pay period paie heures' },
  { id: 'schedvsactual', view: 'schedvsactual', labelKey: 'ops.palette.views.schedVsActual', pathHint: '/pay?view=schedvsactual', keywords: 'scheduled vs actual variance' },
  { id: 'punctuality', view: 'punctuality', labelKey: 'ops.palette.views.punctuality', pathHint: '/pay?view=punctuality', keywords: 'punctuality late on time ponctualite' },
  { id: 'clienthours', view: 'clienthours', labelKey: 'ops.palette.views.clientHours', pathHint: '/billing', keywords: 'client hours billing facturation' },
  { id: 'invoicing', view: 'invoicing', labelKey: 'ops.palette.views.invoicing', pathHint: '/billing?view=invoicing', keywords: 'invoicing billing wave invoices factures' },
  { id: 'pricing', view: 'pricing', labelKey: 'ops.palette.views.pricing', pathHint: '/billing?view=pricing', keywords: 'pricing client rates tarifs' },
  { id: 'feedback', view: 'feedback', labelKey: 'ops.palette.views.feedback', pathHint: '/feedback', keywords: 'client feedback commentaires' },
  { id: 'attendance', view: 'attendance', labelKey: 'ops.palette.views.attendance', pathHint: '/attendance', keywords: 'attendance absence sick callout assiduite maladie' },
]

export default function OfficeCommandPalette({
  open,
  onClose,
  editor,
  isOwner,
  onSelectView,
  onNewBooking,
  onNewAgreement,
  onRegisterStaff,
  onLogAbsence,
}: OfficeCommandPaletteProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [queryText, setQueryText] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const liveFirebase = open && isFirebaseConfigured && !editor.token.startsWith('dev:')
  const recentBookingsQuery = useRecentBookingsForPrefill(liveFirebase)
  const staffQuery = useQuery<Staff[]>({
    queryKey: ['paletteStaff'],
    queryFn: async () => {
      const snap = await getDocs(query(staffCollection(getOpsDb()), orderBy('createdAt', 'desc')))
      return snap.docs.map((d) => d.data())
    },
    staleTime: 2 * 60 * 1000,
    enabled: liveFirebase,
  })
  const staffList = useMemo(() => staffQuery.data ?? [], [staffQuery.data])

  const currentLang = i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'
  const nextLang = currentLang === 'fr' ? 'en' : 'fr'

  const entries = useMemo<PaletteEntry[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      setQueryText('')
      setActiveIndex(0)
      onClose()
      fn()
    }

    const opsItems: PaletteEntry[] = OPS_VIEW_ENTRIES.map((item) => {
      const label = t(item.labelKey)
      return {
        id: `ops-${item.id}`,
        group: 'opsHub',
        label,
        subtitle: item.pathHint,
        keywords: `${label} ${item.keywords} ${item.pathHint}`.toLowerCase(),
        onSelect: closeAnd(() => onSelectView(item.view)),
      }
    })

    const sectionItems: PaletteEntry[] = visibleOpsAdminNavGroups(isOwner)
      .flatMap((g) => g.items)
      .map((item) => {
        const label = t(item.labelKey)
        return {
          id: `section-${item.id}`,
          group: 'sections',
          label,
          subtitle: item.path,
          keywords: `${label} ${item.id} ${item.path}`.toLowerCase(),
          onSelect: closeAnd(() => {
            void navigate(item.path)
          }),
        }
      })

    const actionItems: PaletteEntry[] = [
      {
        id: 'action-new-booking',
        group: 'actions',
        label: t('admin.palette.actions.newBooking'),
        keywords: `${t('admin.palette.actions.newBooking')} booking reservation new`.toLowerCase(),
        onSelect: closeAnd(onNewBooking),
      },
      {
        id: 'action-new-agreement',
        group: 'actions',
        label: t('admin.palette.actions.newAgreement'),
        keywords: `${t('admin.palette.actions.newAgreement')} agreement contrat new`.toLowerCase(),
        onSelect: closeAnd(onNewAgreement),
      },
      {
        id: 'action-register-staff',
        group: 'actions',
        label: t('admin.palette.actions.registerStaff'),
        keywords: `${t('admin.palette.actions.registerStaff')} staff cleaner employee new`.toLowerCase(),
        onSelect: closeAnd(onRegisterStaff),
      },
      ...(onLogAbsence
        ? [
            {
              id: 'action-log-absence',
              group: 'actions' as const,
              label: t('ops.palette.actions.logAbsence'),
              keywords: `${t('ops.palette.actions.logAbsence')} sick callout absence attendance maladie`.toLowerCase(),
              onSelect: closeAnd(onLogAbsence),
            },
          ]
        : []),
      {
        id: 'action-open-user-guide',
        group: 'actions',
        label: t('ops.palette.actions.openUserGuide'),
        subtitle: '/docs/',
        keywords: `${t('ops.palette.actions.openUserGuide')} help docs documentation manual guide aide`.toLowerCase(),
        onSelect: closeAnd(() => {
          window.open('/docs/admin/getting-started.html', '_blank', 'noopener,noreferrer')
        }),
      },
      {
        id: 'action-open-staff-guide',
        group: 'actions',
        label: t('ops.palette.actions.openStaffGuide'),
        subtitle: currentLang === 'fr' ? '/docs/fr/staff/' : '/docs/staff/',
        keywords: `${t('ops.palette.actions.openStaffGuide')} staff cleaner contractor help docs guide personnel aide`.toLowerCase(),
        onSelect: closeAnd(() => {
          window.open(currentLang === 'fr' ? '/docs/fr/staff/' : '/docs/staff/', '_blank', 'noopener,noreferrer')
        }),
      },
      {
        id: 'action-toggle-lang',
        group: 'actions',
        label: t('admin.palette.actions.toggleLanguage'),
        keywords: 'language langue english french français anglais en fr'.toLowerCase(),
        onSelect: closeAnd(() => {
          void i18n.changeLanguage(nextLang)
        }),
      },
    ]

    const leadItems: PaletteEntry[] = (recentBookingsQuery.data ?? [])
      .filter((b) => Boolean(b.id) && isOpenPipelineStage(inferPipelineStageFromBooking(b)))
      .slice(0, 40)
      .map((lead) => {
        const name = `${lead.firstName} ${lead.lastName}`.trim()
        return {
          id: `lead-${lead.id}`,
          group: 'leads',
          label: name,
          subtitle: `${lead.email} · ${lead.preferredDate}`,
          keywords: `${name} ${lead.email} ${lead.phone} ${lead.address}`.toLowerCase(),
          onSelect: closeAnd(() => {
            void navigate(`/leads/${encodeURIComponent(lead.id!)}`)
          }),
        }
      })

    const staffItems: PaletteEntry[] = staffList
      .filter((s) => s.status === 'active')
      .map((member) => {
        const name = `${member.firstName} ${member.lastName}`.trim()
        return {
          id: `staff-${member.id}`,
          group: 'staff',
          label: name,
          subtitle: member.email,
          keywords: `${name} ${member.email} ${member.role}`.toLowerCase(),
          onSelect: closeAnd(() => {
            void navigate('/staff')
          }),
        }
      })

    return [...opsItems, ...sectionItems, ...actionItems, ...leadItems, ...staffItems]
  }, [
    currentLang,
    i18n,
    isOwner,
    navigate,
    nextLang,
    onClose,
    onNewAgreement,
    onNewBooking,
    onRegisterStaff,
    onLogAbsence,
    onSelectView,
    recentBookingsQuery.data,
    staffList,
    t,
  ])

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    if (!q) {
      return [
        ...entries.filter((e) => e.group === 'opsHub').slice(0, 5),
        ...entries.filter((e) => e.group === 'sections'),
        ...entries.filter((e) => e.group === 'actions'),
      ]
    }
    return entries.filter((item) => item.keywords.includes(q)).slice(0, 20)
  }, [entries, queryText])

  const clampedIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (filtered.length > 0) setActiveIndex((prev) => (prev + 1) % filtered.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filtered.length > 0) setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length)
    } else if (e.key === 'Enter' && filtered[clampedIndex]) {
      e.preventDefault()
      filtered[clampedIndex].onSelect()
    }
  }

  const groupOrder: Array<PaletteEntry['group']> = ['opsHub', 'sections', 'actions', 'leads', 'staff']

  const groupIcon = (group: PaletteEntry['group']) => {
    switch (group) {
      case 'opsHub':
        return <CalendarRange className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
      case 'actions':
        return <Plus className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
      case 'leads':
        return <Kanban className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
      case 'staff':
        return <Users className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
      default:
        return <Globe className="h-4 w-4 shrink-0 text-slate-brand" aria-hidden="true" />
    }
  }

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      labelledBy="office-command-palette-title"
      overlayClassName="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-charcoal/50 p-4 pt-16"
      panelClassName="flex w-full max-w-xl flex-col overflow-hidden rounded border border-sand bg-white shadow-xl"
      phoneLayout="fullscreen"
    >
      <div className="space-y-2 border-b border-sand p-4">
        <h2 id="office-command-palette-title" className="pr-14 font-display text-2xl font-bold text-charcoal md:pr-0">
          {t('admin.palette.title')}
        </h2>
        <label htmlFor="office-palette-input" className="sr-only">
          {t('admin.palette.inputLabel')}
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-text-muted"
            aria-hidden="true"
          />
          <input
            id="office-palette-input"
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls="office-palette-listbox"
            aria-activedescendant={filtered[clampedIndex]?.id}
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('admin.palette.placeholder')}
            className="min-h-[48px] w-full rounded border border-sand bg-warm-white py-2 pr-4 pl-10 font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
          />
        </div>
      </div>

      <div id="office-palette-listbox" role="listbox" className="max-h-[60vh] space-y-4 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <p className="p-6 text-center font-body text-base text-text-muted">{t('admin.palette.empty')}</p>
        ) : (
          groupOrder.map((group) => {
            const groupItems = filtered.filter((item) => item.group === group)
            if (groupItems.length === 0) return null
            return (
              <div key={group} className="space-y-1">
                <p className="px-3 font-body text-sm font-semibold tracking-wide text-text-muted uppercase">
                  {t(`admin.palette.groups.${group}`)}
                </p>
                {groupItems.map((item) => {
                  const globalIdx = filtered.indexOf(item)
                  const isActive = globalIdx === clampedIndex
                  return (
                    <button
                      key={item.id}
                      id={item.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(globalIdx)}
                      onClick={item.onSelect}
                      className={cn(
                        'flex min-h-[48px] w-full items-center justify-between gap-3 rounded px-3 py-2 text-left font-body text-base transition-colors',
                        'focus:outline-none focus:ring-2 focus:ring-slate-brand',
                        isActive ? 'bg-slate-pale font-semibold text-slate-dark' : 'text-charcoal hover:bg-cream',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        {groupIcon(item.group)}
                        <span className="min-w-0">
                          <span className="block truncate">{item.label}</span>
                          {item.subtitle && (
                            <span
                              className={cn(
                                'block truncate text-sm font-normal',
                                isActive ? 'text-slate-dark' : 'text-text-muted',
                              )}
                            >
                              {item.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )
          })
        )}
      </div>
    </AdminDialog>
  )
}
