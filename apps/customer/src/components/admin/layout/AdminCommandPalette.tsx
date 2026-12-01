import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Globe, Kanban, Plus, Search, Users } from 'lucide-react'
import { inferPipelineStageFromBooking, isOpenPipelineStage } from '@freshnest/shared'
import { cn } from '@/lib/utils/utils'
import { AdminDialog } from '../ui/AdminDialog'
import { useRecentBookingsForPrefill } from '../hooks/useAgreements'
import { useStaff } from '../hooks/useStaff'
import { OPS_HUB_LINKS, visibleInternalAdminNavItems } from './adminNav'

interface AdminCommandPaletteProps {
  open: boolean
  onClose: () => void
  isOwner: boolean
  onNewBooking: () => void
  onNewAgreement: () => void
  onRegisterStaff: () => void
}

interface PaletteEntry {
  id: string
  group: 'sections' | 'actions' | 'opsHub' | 'leads' | 'staff'
  label: string
  subtitle?: string
  keywords: string
  external?: boolean
  onSelect: () => void
}

/**
 * P3-E43 (Slice 4): Zero-dependency `Ctrl/⌘-K` command palette built on `AdminDialog`.
 * Respects `isOwner` so `Team & Roles` never appears for Managers (P16 Ryan).
 * Lazy-loads open leads and active staff only while open.
 */
export function AdminCommandPalette({
  open,
  onClose,
  isOwner,
  onNewBooking,
  onNewAgreement,
  onRegisterStaff,
}: AdminCommandPaletteProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [queryText, setQueryText] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  const recentBookingsQuery = useRecentBookingsForPrefill(open)
  const { staffList } = useStaff(open)

  const currentLang = i18n.language.startsWith('fr') ? 'fr' : 'en'
  const nextLang = currentLang === 'fr' ? 'en' : 'fr'

  const entries = useMemo<PaletteEntry[]>(() => {
    const closeAnd = (fn: () => void) => () => {
      onClose()
      fn()
    }

    const sectionItems: PaletteEntry[] = visibleInternalAdminNavItems(isOwner).map((item) => {
      const label = t(item.labelKey)
      return {
        id: `section-${item.id}`,
        group: 'sections',
        label,
        subtitle: item.path,
        keywords: `${label} ${item.id} ${item.path ?? ''}`.toLowerCase(),
        onSelect: closeAnd(() => {
          void navigate(item.path!)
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

    const opsItems: PaletteEntry[] = OPS_HUB_LINKS.map((hub) => {
      const label = t(hub.labelKey)
      return {
        id: `ops-${hub.id}`,
        group: 'opsHub',
        label,
        subtitle: 'ops.freshnestco.ca',
        keywords: `${label} ops camelo schedule payroll invoice live`.toLowerCase(),
        external: true,
        onSelect: closeAnd(() => {
          window.open(hub.href, '_blank', 'noopener,noreferrer')
        }),
      }
    })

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
            void navigate(`/admin/leads/${encodeURIComponent(lead.id!)}`)
          }),
        }
      })

    const staffItems: PaletteEntry[] = staffList
      .filter((s) => s.status === 'active')
      .map((member) => {
        const name = `${member.firstName} ${member.lastName}`.trim()
        const roleLabel = t(`admin.staff.modal.roleOption.${member.role}`, {
          defaultValue: member.role,
        })
        return {
          id: `staff-${member.id ?? member.email}`,
          group: 'staff',
          label: name,
          subtitle: `${member.email} · ${roleLabel}`,
          keywords: `${name} ${member.email} ${member.phone} ${member.role} ${roleLabel}`.toLowerCase(),
          onSelect: closeAnd(() => {
            void navigate('/admin/staff')
          }),
        }
      })

    return [...sectionItems, ...actionItems, ...opsItems, ...leadItems, ...staffItems]
  }, [
    isOwner,
    t,
    navigate,
    onClose,
    onNewBooking,
    onNewAgreement,
    onRegisterStaff,
    i18n,
    nextLang,
    recentBookingsQuery.data,
    staffList,
  ])

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    if (!q) {
      // Without a query, show sections, quick actions, and Ops Hub links first (plus top 5 leads)
      return [
        ...entries.filter((e) => e.group === 'sections'),
        ...entries.filter((e) => e.group === 'actions'),
        ...entries.filter((e) => e.group === 'opsHub'),
        ...entries.filter((e) => e.group === 'leads').slice(0, 5),
      ]
    }
    return entries.filter((e) => e.keywords.includes(q))
  }, [entries, queryText])

  const clampedIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % filtered.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      filtered[clampedIndex]?.onSelect()
    }
  }

  const groupOrder: PaletteEntry['group'][] = ['sections', 'actions', 'opsHub', 'leads', 'staff']

  const groupIcon = (group: PaletteEntry['group']) => {
    switch (group) {
      case 'actions':
        return <Plus className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
      case 'opsHub':
        return <ExternalLink className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
      case 'leads':
        return <Kanban className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
      case 'staff':
        return <Users className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
      default:
        return <Globe className="w-4 h-4 text-slate-brand shrink-0" aria-hidden="true" />
    }
  }

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      labelledBy="admin-command-palette-title"
      overlayClassName="fixed inset-0 z-50 bg-charcoal/50 flex items-start justify-center p-4 pt-16 overflow-y-auto"
      panelClassName="bg-white border border-sand rounded shadow-xl max-w-xl w-full flex flex-col overflow-hidden"
      phoneLayout="fullscreen"
    >
      <div className="p-4 border-b border-sand space-y-2">
        <h2 id="admin-command-palette-title" className="font-display text-2xl font-bold text-charcoal pr-14 md:pr-0">
          {t('admin.palette.title')}
        </h2>
        <label htmlFor="admin-palette-input" className="sr-only">
          {t('admin.palette.inputLabel')}
        </label>
        <div className="relative">
          <Search
            className="w-5 h-5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="admin-palette-input"
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls="admin-palette-listbox"
            aria-activedescendant={filtered[clampedIndex]?.id}
            value={queryText}
            onChange={(e) => {
              setQueryText(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('admin.palette.placeholder')}
            className="w-full min-h-[48px] pl-10 pr-4 border border-sand rounded bg-warm-white font-body text-base text-charcoal focus:outline-none focus:ring-2 focus:ring-slate-brand"
          />
        </div>
      </div>

      <div
        id="admin-palette-listbox"
        role="listbox"
        className="max-h-[60vh] overflow-y-auto p-3 space-y-4"
      >
        {filtered.length === 0 ? (
          <p className="p-6 text-center font-body text-base text-text-muted">
            {t('admin.palette.empty')}
          </p>
        ) : (
          groupOrder.map((group) => {
            const groupItems = filtered.filter((item) => item.group === group)
            if (groupItems.length === 0) return null
            return (
              <div key={group} className="space-y-1">
                <p className="px-3 font-body text-sm font-semibold uppercase tracking-wide text-text-muted">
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
                        'w-full min-h-[48px] px-3 py-2 rounded font-body text-base text-left flex items-center justify-between gap-3 transition-colors',
                        'focus:outline-none focus:ring-2 focus:ring-slate-brand',
                        isActive ? 'bg-slate-pale text-slate-dark font-semibold' : 'text-charcoal hover:bg-cream',
                      )}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        {groupIcon(item.group)}
                        <span className="min-w-0">
                          <span className="block truncate">{item.label}</span>
                          {item.subtitle && (
                            <span
                              className={cn(
                                'block text-base font-normal truncate',
                                isActive ? 'text-slate-dark' : 'text-text-muted',
                              )}
                            >
                              {item.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                      {item.external && (
                        <ExternalLink className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
                      )}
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
