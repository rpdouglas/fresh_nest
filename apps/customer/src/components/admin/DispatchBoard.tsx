import React, { useState, useMemo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { query, where, getDocs } from 'firebase/firestore'
import { jobsCollection } from '@freshnest/shared'
import { DndContext, useDraggable, useDroppable, DragEndEvent } from '@dnd-kit/core'
import { db, auth } from '@/lib/firebase/firebase'
import { assignCleanerTransaction } from '@/lib/firebase/firestore'
import { useStaff } from './hooks/useStaff'
import { OverrideModal } from './OverrideModal'
import { ChecklistDialog } from './checklist/ChecklistDialog'
import { useChecklistTemplates } from './hooks/useChecklistTemplates'
import { usePolicySettings } from './hooks/usePolicySettings'
import { checkCleanerSchedulingConflicts, resolveBufferMinutes, timeToMinutes } from '@/lib/utils/scheduling'
import { addDays, dayOfWeek, formatCents, getShiftDurationHours, multiplyCents, startOfWeek, todayInZone } from '@freshnest/shared'
import type { Booking, Job } from '@/types'
import { cn } from '@/lib/utils/utils'
import { HistoryDialog } from './audit/HistoryDialog'
import { ExternalLink } from 'lucide-react'
import { OPS_HUB_URL } from './layout/adminNav'

// Re-map queryClient hook since we use queryClient.invalidateQueries
import { useQueryClient as useTanstackQueryClient } from '@tanstack/react-query'

interface DispatchBoardProps {
  isAuthorized: boolean
}

// Visual helpers for P7 Carla's Safe to Earn Meter
// P7 Carla meter colours; amounts in integer cents (P3-E38), amber within $100 of the limit
const CAUTION_CENTS = 10000

const getEarningsBgClass = (current: number, limit: number) => {
  const diff = limit - current
  if (diff <= 0) return 'bg-red-600'
  if (diff <= CAUTION_CENTS) return 'bg-amber-500'
  return 'bg-green-600'
}

const getEarningsColorClass = (current: number, limit: number) => {
  const diff = limit - current
  if (diff <= 0) return 'text-red-700'
  if (diff <= CAUTION_CENTS) return 'text-amber-600'
  return 'text-green-700'
}

// Mon–Sun bounds of the week containing a date (P3-E38: calendar dates, Toronto time)
const getWeekBounds = (dateStr: string) => {
  const start = startOfWeek(dateStr)
  return { start, end: addDays(start, 6) }
}

const getJobDurationHours = (job: Job): number =>
  getShiftDurationHours(job.scheduledStartTime, job.scheduledEndTime)

// Helper to translate a Job to a mock Booking for conflict checking
const jobToMockBooking = (job: Job): Booking => {
  return {
    id: job.bookingId,
    address: job.clientAddress,
    preferredDate: job.scheduledDate,
    jobId: job.id,
    firstName: job.clientName.split(' ')[0] || '',
    lastName: job.clientName.split(' ').slice(1).join(' ') || '',
    email: '',
    phone: job.clientPhone,
    language: 'en',
    propertyType: 'apartment',
    bedrooms: 1,
    bathrooms: 1,
    frequency: 'one-time',
    pets: false,
    serviceType: job.serviceType,
    addOns: [],
    leadSource: 'organic',
    status: 'pending',
    isAirbnb: false,
    photoConfirmation: false,
    createdAt: new Date(),
  }
}

// 1. Draggable Job Card Component
const DraggableJobCard: React.FC<{
  job: Job
  hasConflict: boolean
  conflictText?: string
  checklist: { name: string; count: number } | null
  onOpenChecklist: (job: Job) => void
  onOpenHistory: (job: Job) => void
}> = ({
  job,
  hasConflict,
  conflictText,
  checklist,
  onOpenChecklist,
  onOpenHistory,
}) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: job.id!,
  })
  const { t } = useTranslation()

  const style: React.CSSProperties = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        opacity: 0.8,
        zIndex: 50,
        cursor: 'grabbing',
      }
    : {
        cursor: 'grab',
      }

  // Position absolutely if assigned inside schedule grid
  const isAssigned = job.assignedTo !== null
  let gridStyle: React.CSSProperties = {}

  if (isAssigned) {
    const startMin = timeToMinutes(job.scheduledStartTime) - 480 // 8:00 AM represents 480 minutes
    const endMin = timeToMinutes(job.scheduledEndTime) - 480
    const clampedStart = Math.max(0, Math.min(600, startMin))
    const clampedEnd = Math.max(0, Math.min(600, endMin))

    const scale = 500 / 600 // 500px track represents 600 minutes
    const top = clampedStart * scale
    const height = (clampedEnd - clampedStart) * scale

    gridStyle = {
      position: 'absolute',
      left: '4px',
      right: '4px',
      top: `${top}px`,
      height: `${height}px`,
    }
  }

  const combinedStyle = { ...style, ...gridStyle }

  return (
    <div
      ref={setNodeRef}
      style={combinedStyle}
      {...listeners}
      {...attributes}
      className={cn(
        'bg-white border rounded p-3 shadow-sm select-none transition-colors group flex flex-col justify-between overflow-hidden',
        isDragging ? 'border-slate-brand border-2' : 'border-sand hover:border-slate-brand',
        hasConflict ? 'border-red-400 bg-red-50/20' : '',
        !isAssigned ? 'min-h-[120px]' : ''
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex justify-between items-start gap-1">
          <span className="font-body text-base font-semibold text-charcoal truncate">
            {job.clientName}
          </span>
          {hasConflict && (
            <span
              className="text-red-600 text-base shrink-0 cursor-help"
              title={conflictText}
            >
              ⚠️
            </span>
          )}
        </div>
        <p className="font-body text-sm text-text-muted truncate">
          {job.clientAddress}
        </p>
        <div className="flex flex-wrap gap-1 mt-1">
          <span className="bg-slate-pale text-slate-dark text-[10px] px-1.5 py-0.5 rounded font-body font-medium capitalize">
            {t(`services.${job.serviceType}.title`, { defaultValue: job.serviceType })}
          </span>
          {/* P3-E34: open the job's checklist without starting a drag */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={() => onOpenChecklist(job)}
            aria-label={t('admin.checklist.cardLabel', {
              client: job.clientName,
              name: checklist?.name ?? t('admin.checklist.none'),
              count: checklist?.count ?? 0,
            })}
            className="bg-white border border-sand text-slate-dark text-[10px] px-1.5 py-0.5 rounded font-body font-medium cursor-pointer hover:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            📋 {checklist?.count ?? 0}
          </button>
          {/* P3-E37: this visit's change history */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onClick={() => onOpenHistory(job)}
            aria-label={t('admin.audit.history.buttonLabel', { name: job.clientName })}
            className="bg-white border border-sand text-slate-dark text-[10px] px-1.5 py-0.5 rounded font-body font-medium cursor-pointer hover:border-slate-brand focus:outline-none focus:ring-2 focus:ring-slate-brand"
          >
            🕘
          </button>
        </div>
      </div>

      <div className="flex justify-between items-center mt-2 border-t border-sand/50 pt-2 font-body text-sm text-text-muted">
        <span>
          {job.scheduledStartTime} - {job.scheduledEndTime}
        </span>
        <span className="text-[10px] font-semibold uppercase text-slate-brand">
          {t(`booking.status.${job.status}`, { defaultValue: job.status })}
        </span>
      </div>
    </div>
  )
}

// 2. Droppable Staff Column Component
const DroppableStaffColumn: React.FC<{
  id: string
  title: string
  subtitle: string
  weeklyHours: number
  earningsLimit: number | null
  currentEarnings: number
  children: React.ReactNode
}> = ({
  id,
  title,
  subtitle,
  weeklyHours,
  earningsLimit,
  currentEarnings,
  children,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id,
  })
  const { t, i18n } = useTranslation()

  // Generate hourly lines for 8 AM to 6 PM
  const hourlySlots = Array.from({ length: 11 }, (_, i) => 8 + i) // [8, 9, ..., 18]

  return (
    <div className="w-[260px] shrink-0 flex flex-col gap-4 border border-sand bg-cream/30 rounded p-3">
      {/* Column Header */}
      <div className="bg-white border border-sand p-3 rounded flex flex-col gap-2 shadow-sm shrink-0">
        <div className="flex justify-between items-start">
          <div>
            <h4 className="font-sub text-base font-bold text-charcoal leading-tight truncate max-w-[140px]">
              {title}
            </h4>
            <p className="font-body text-sm text-text-muted capitalize">
              {subtitle}
            </p>
          </div>
          <span className="font-body text-sm font-semibold text-slate-brand bg-slate-pale/50 px-2 py-0.5 rounded shrink-0">
            {t('admin.operations.hours', { val: weeklyHours.toFixed(1) })}
          </span>
        </div>

        {/* P7 Carla Safe to Earn Monthly Progress Meter */}
        {earningsLimit !== null && (
          <div className="flex flex-col gap-1 mt-1 border-t border-sand/50 pt-1.5">
            <div className="flex justify-between text-[11px] font-body">
              <span className="text-text-muted">
                {t('admin.dispatch.earned', { defaultValue: 'Earned' })}: {formatCents(currentEarnings, i18n.language)} / {formatCents(earningsLimit, i18n.language)}
              </span>
              <span className={cn('font-semibold', getEarningsColorClass(currentEarnings, earningsLimit))}>
                {Math.round((currentEarnings / earningsLimit) * 100)}%
              </span>
            </div>
            <div className="w-full bg-slate-pale h-1.5 rounded overflow-hidden">
              <div
                className={cn('h-full rounded transition-all duration-300', getEarningsBgClass(currentEarnings, earningsLimit))}
                style={{ width: `${Math.min((currentEarnings / earningsLimit) * 100, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Column Body Droppable zone */}
      <div
        ref={setNodeRef}
        className={cn(
          'relative w-full h-[500px] border border-dashed rounded transition-colors duration-200 overflow-y-hidden',
          isOver ? 'bg-slate-pale/40 border-slate-brand border-2' : 'bg-white border-sand'
        )}
      >
        {/* Render background grid lines for hours */}
        <div className="absolute inset-0 pointer-events-none flex flex-col">
          {hourlySlots.map((hour, idx) => {
            const top = idx * 50 // 50px per hour
            return (
              <div
                key={hour}
                className="absolute left-0 right-0 border-t border-sand/20"
                style={{ top: `${top}px`, height: '50px' }}
              />
            )
          })}
        </div>

        {/* Child Draggable shifts */}
        {children}
      </div>
    </div>
  )
}

export const DispatchBoard: React.FC<DispatchBoardProps> = ({ isAuthorized }) => {
  const { t, i18n } = useTranslation()
  const queryClient = useTanstackQueryClient()

  // Selected Date State
  // Today in Toronto — the UTC date would jump to tomorrow after ~8 pm (P3-E38)
  const [selectedDate, setSelectedDate] = useState<string>(() => todayInZone())

  // Collapsible sidebar for unassigned jobs
  const [isSidebarOpen, setIsSidebarOpen] = useState(true)

  // State to handle visual drag updates before save
  const [localAssignments, setLocalAssignments] = useState<Record<string, string | null>>({})

  // Fetch active staff cleaners & supervisors
  const { staffList, isLoading: isStaffLoading, error: staffError } = useStaff(isAuthorized)
  const { templates: checklistTemplates } = useChecklistTemplates(isAuthorized)
  const { policy } = usePolicySettings(isAuthorized)
  const [checklistJob, setChecklistJob] = useState<Job | null>(null)
  const [historyJob, setHistoryJob] = useState<Job | null>(null)
  // Jobs created before P3-E34 have no copy of their tasks; describe them by their saved list.
  const checklistOf = (job: Job): { name: string; count: number } | null => {
    if (job.checklistTasks) return { name: job.checklistName ?? '', count: job.checklistTasks.length }
    const template = checklistTemplates.find((tpl) => tpl.id === job.checklistTemplate)
    return template ? { name: template.name, count: template.tasks.length } : null
  }
  const activeStaff = useMemo(() => {
    return staffList.filter((s) => s.status === 'active' && (s.role === 'cleaner' || s.role === 'lead'))
  }, [staffList])

  // Get week bounds for jobs query isolated to active week
  const weekBounds = useMemo(() => getWeekBounds(selectedDate), [selectedDate])

  // Fetch weekly jobs list to determine daily allocations and weekly totals
  const [weeklyJobs, setWeeklyJobs] = useState<Job[]>([])
  const [isJobsLoading, setIsJobsLoading] = useState(false)
  const [jobsError, setJobsError] = useState<string | null>(null)

  const fetchWeeklyJobs = React.useCallback(async () => {
    setIsJobsLoading(true)
    setJobsError(null)
    try {
      const q = query(
        jobsCollection(db),
        where('scheduledDate', '>=', weekBounds.start),
        where('scheduledDate', '<=', weekBounds.end)
      )
      const snap = await getDocs(q)
      const list = snap.docs.map((docSnap) => docSnap.data())
      setTimeout(() => {
        setWeeklyJobs(list)
        setLocalAssignments({})
      }, 0)
    } catch (err) {
      console.error('Error fetching weekly jobs:', err)
      setTimeout(() => {
        setJobsError(String(err))
      }, 0)
    } finally {
      setTimeout(() => {
        setIsJobsLoading(false)
      }, 0)
    }
  }, [weekBounds.start, weekBounds.end])

  useEffect(() => {
    if (isAuthorized) {
      void fetchWeeklyJobs()
    }
  }, [fetchWeeklyJobs, isAuthorized])

  // Map local changes to actual display jobs
  const jobs = useMemo<Job[]>(() => {
    return weeklyJobs.map((j) => {
      if (j.id && localAssignments[j.id] !== undefined) {
        return {
          ...j,
          assignedTo: localAssignments[j.id],
        }
      }
      return j
    })
  }, [weeklyJobs, localAssignments])

  // Filter jobs for selected date
  const dailyJobs = useMemo(() => {
    return jobs.filter((j) => j.scheduledDate === selectedDate && j.status !== 'cancelled')
  }, [jobs, selectedDate])

  const unassignedJobs = useMemo(() => {
    return dailyJobs.filter((j) => j.assignedTo === null)
  }, [dailyJobs])


  // Pre-calculate weekly hours for each cleaner on the active week
  const cleanerWeeklyHours = useMemo(() => {
    const hoursMap: Record<string, number> = {}
    activeStaff.forEach((s) => {
      hoursMap[s.id] = 0
    })

    jobs
      .filter((j) => j.status !== 'cancelled' && j.assignedTo !== null)
      .forEach((job) => {
        if (job.assignedTo && hoursMap[job.assignedTo] !== undefined) {
          hoursMap[job.assignedTo] += getJobDurationHours(job)
        }
      })

    return hoursMap
  }, [activeStaff, jobs])

  // Pre-calculate scheduling conflicts for all jobs currently displayed
  const dailyConflicts = useMemo(() => {
    const conflictsMap: Record<string, { hasConflict: boolean; text?: string }> = {}

    dailyJobs.forEach((job) => {
      conflictsMap[job.id!] = { hasConflict: false }
    })

    // Group assigned jobs by staff member for detail checks
    const assignedByStaff: Record<string, Job[]> = {}
    activeStaff.forEach((s) => {
      assignedByStaff[s.id] = []
    })

    dailyJobs.forEach((job) => {
      if (job.assignedTo && assignedByStaff[job.assignedTo]) {
        assignedByStaff[job.assignedTo].push(job)
      }
    })

    // Perform checks
    activeStaff.forEach((staff) => {
      const staffJobs = assignedByStaff[staff.id].sort((a, b) =>
        timeToMinutes(a.scheduledStartTime) - timeToMinutes(b.scheduledStartTime)
      )

      // 1. Earnings cap check (simple warnings check)
      const limit = staff.financials?.monthlyEarningsLimitCents ?? null
      const current = staff.financials?.currentMonthEarningsCents ?? 0

      const isOverMonthlyCap = limit !== null && current > limit

      staffJobs.forEach((job, idx) => {
        const warnings: string[] = []

        // Earnings cap overage warning
        if (isOverMonthlyCap) {
          warnings.push(t('admin.override.earningsWarning', { name: `${staff.firstName} ${staff.lastName}`, overage: formatCents(Math.max(0, current - limit), i18n.language) }))
        }

        // 2. Blocked Window check
        const blockedWindows = staff.constraints?.blockedWindows || []
        const shiftDayOfWeek = dayOfWeek(job.scheduledDate)
        const startS = timeToMinutes(job.scheduledStartTime)
        const endS = timeToMinutes(job.scheduledEndTime)

        for (const window of blockedWindows) {
          let isMatch = false
          if (window.recurring) {
            isMatch = window.dayOfWeek === shiftDayOfWeek
          } else if (window.date) {
            isMatch = window.date === job.scheduledDate
          }

          if (isMatch) {
            const startW = timeToMinutes(window.startTime)
            const endW = timeToMinutes(window.endTime)
            if (startS < endW && endS > startW) {
              warnings.push(t('admin.override.blockedWindowWarning', { name: `${staff.firstName} ${staff.lastName}` }))
              break
            }
          }
        }

        // 3. Overlap & travel buffer check with previous job
        if (idx > 0) {
          const prevJob = staffJobs[idx - 1]
          const endPrev = timeToMinutes(prevJob.scheduledEndTime)

          if (startS < endPrev) {
            warnings.push(t('admin.override.overlapWarning', { name: `${staff.firstName} ${staff.lastName}`, start: prevJob.scheduledStartTime, end: prevJob.scheduledEndTime }))
          } else {
            // Buffer check (P3-E36 / W0-2: uses policy default buffers when staff has no explicit override)
            const bufferMinutes = resolveBufferMinutes(staff.constraints || {}, policy)

            const gap = startS - endPrev
            const fsaC = extractPostalPrefix(job.clientAddress)
            const fsaP = extractPostalPrefix(prevJob.clientAddress)
            const sameFSA = fsaC && fsaP && fsaC === fsaP

            if (gap < bufferMinutes && !sameFSA) {
              warnings.push(t('admin.override.travelWarning', {
                name: `${staff.firstName} ${staff.lastName}`,
                buffer: bufferMinutes,
                start: prevJob.scheduledStartTime,
                end: prevJob.scheduledEndTime,
              }))
            }
          }
        }

        if (warnings.length > 0) {
          conflictsMap[job.id!] = {
            hasConflict: true,
            text: warnings.join('; '),
          }
        }
      })
    })

    return conflictsMap
  }, [activeStaff, dailyJobs, policy, t, i18n.language])

  // Extract postal prefix helper locally for formatting
  const extractPostalPrefix = (address: string): string | null => {
    if (!address) return null
    const match = address.match(/([A-Za-z]\d[A-Za-z])/i)
    return match ? match[1].toUpperCase() : null
  }

  // Droppable Unassigned sidebar zone
  const { setNodeRef: setSidebarDroppableRef, isOver: isSidebarOver } = useDroppable({
    id: 'unassigned',
  })

  // N-3: a blocking scheduling problem (overlap) — shown instead of the override dialog
  const [assignError, setAssignError] = useState<string | null>(null)

  // Override Modal States
  const [isOverrideOpen, setIsOverrideOpen] = useState(false)
  const [pendingAssignment, setPendingAssignment] = useState<{
    jobId: string
    bookingId: string
    cleanerId: string | null
    cleanerName: string | null
    oldCleanerId: string | null
    estimatedPayCents: number
    warnings: string[]
    overrideTypes: string[]
  } | null>(null)

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over) return

    const jobId = active.id as string
    const targetCleanerId = over.id === 'unassigned' ? null : (over.id as string)

    const jobToAssign = jobs.find((j) => j.id === jobId)
    if (!jobToAssign) return
    setAssignError(null)

    const currentlyAssignedCleanerId = jobToAssign.assignedTo

    // If dropped in the same column, do nothing
    if (currentlyAssignedCleanerId === targetCleanerId) return

    // P3-E38: cents; $25/h when the job has no rate snapshot
    const payRateCents = jobToAssign.payRateSnapshot?.amountCents || 2500
    const duration = getJobDurationHours(jobToAssign)
    const estPay = multiplyCents(payRateCents, duration)

    // 1. Unassignment Flow
    if (targetCleanerId === null) {
      try {
        setLocalAssignments((prev) => ({ ...prev, [jobId]: null }))
        await assignCleanerTransaction({
          bookingId: jobToAssign.bookingId,
          jobId: jobToAssign.id!,
          cleanerId: null,
          cleanerName: null,
          oldCleanerId: currentlyAssignedCleanerId,
          estimatedPayCents: estPay,
          changedByEmail: auth.currentUser?.email || 'admin@freshnest.ca',
        })
        await queryClient.invalidateQueries({ queryKey: ['jobs'] })
        void fetchWeeklyJobs()
      } catch (err) {
        console.error('Error unassigning cleaner:', err)
        // Revert local state
        setLocalAssignments((prev) => ({ ...prev, [jobId]: currentlyAssignedCleanerId }))
      }
      return
    }

    // 2. Assignment Flow
    const selectedStaff = staffList.find((s) => s.id === targetCleanerId)
    if (!selectedStaff) return

    const newCleanerName = `${selectedStaff.firstName} ${selectedStaff.lastName}`
    const mockBooking = jobToMockBooking(jobToAssign)

    // Check conflicts
    const conflictResult = await checkCleanerSchedulingConflicts({
      selectedStaff,
      booking: mockBooking,
      job: jobToAssign,
      estimatedPayCents: estPay,
      policy,
      language: i18n.language,
      t,
    })

    if (conflictResult.blockingErrors.length > 0) {
      setAssignError(conflictResult.blockingErrors.join(' '))
      return
    }

    if (conflictResult.warnings.length > 0) {
      // Trigger Override Dialog
      setPendingAssignment({
        jobId,
        bookingId: jobToAssign.bookingId,
        cleanerId: targetCleanerId,
        cleanerName: newCleanerName,
        oldCleanerId: currentlyAssignedCleanerId,
        estimatedPayCents: estPay,
        warnings: conflictResult.warnings,
        overrideTypes: conflictResult.overrideTypes,
      })
      setIsOverrideOpen(true)
    } else {
      // Save directly
      try {
        setLocalAssignments((prev) => ({ ...prev, [jobId]: targetCleanerId }))
        await assignCleanerTransaction({
          bookingId: jobToAssign.bookingId,
          jobId: jobToAssign.id!,
          cleanerId: targetCleanerId,
          cleanerName: newCleanerName,
          oldCleanerId: currentlyAssignedCleanerId,
          estimatedPayCents: estPay,
          changedByEmail: auth.currentUser?.email || 'admin@freshnest.ca',
        })
        await queryClient.invalidateQueries({ queryKey: ['jobs'] })
        void fetchWeeklyJobs()
      } catch (err) {
        console.error('Error assigning cleaner:', err)
        setLocalAssignments((prev) => ({ ...prev, [jobId]: currentlyAssignedCleanerId }))
      }
    }
  }

  const handleOverrideConfirm = async (reason: string) => {
    setIsOverrideOpen(false)
    if (!pendingAssignment) return

    const { jobId, bookingId, cleanerId, cleanerName, oldCleanerId, estimatedPayCents, overrideTypes } = pendingAssignment

    try {
      setLocalAssignments((prev) => ({ ...prev, [jobId]: cleanerId }))
      await assignCleanerTransaction({
        bookingId,
        jobId,
        cleanerId,
        cleanerName,
        oldCleanerId,
        estimatedPayCents,
        overrideReason: reason,
        overrideType: overrideTypes.join(','),
        changedByEmail: auth.currentUser?.email || 'admin@freshnest.ca',
      })
      await queryClient.invalidateQueries({ queryKey: ['jobs'] })
      void fetchWeeklyJobs()
    } catch (err) {
      console.error('Error executing override assignment:', err)
      // Revert local state
      setLocalAssignments((prev) => ({ ...prev, [jobId]: oldCleanerId }))
    } finally {
      setPendingAssignment(null)
    }
  }

  // Navigation helpers for dates
  const handlePrevDay = () => {
    setLocalAssignments({})
    setSelectedDate(addDays(selectedDate, -1))
  }

  const handleNextDay = () => {
    setLocalAssignments({})
    setSelectedDate(addDays(selectedDate, 1))
  }

  const isLoading = isStaffLoading || isJobsLoading

  return (
    <div className="flex flex-col gap-6">
      {/* P3-E43 / ADR-022 Phase 1-2 clarity banner */}
      <div
        role="note"
        className="bg-slate-pale border border-sand rounded px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        <p className="font-body text-base text-slate-dark">
          {t('admin.dispatch.opsBanner')}
        </p>
        <a
          href={`${OPS_HUB_URL}/?view=teams`}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[48px] px-4 rounded border border-slate-brand bg-white hover:bg-cream text-slate-dark font-body text-base font-medium inline-flex items-center gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-brand shrink-0"
        >
          <span>{t('admin.dispatch.opsBannerAction')}</span>
          <ExternalLink className="w-4 h-4 text-slate-brand" aria-hidden="true" />
        </a>
      </div>

      {/* Date Navigation & Control Panel */}
      <div className="bg-white border border-sand rounded p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-4xl text-charcoal">
            {t('admin.dispatch.title', { defaultValue: 'Visual Dispatch Board' })}
          </h2>
          <p className="font-body text-base text-text-muted mt-0.5">
            {t('admin.operations.subtitle')}
          </p>
        </div>

        {/* Date Selector Navigation */}
        {/* P3-E33: wraps on phones so the controls no longer widen the page (board itself is phase 3) */}
        <div className="flex items-center gap-3 self-start md:self-auto max-md:flex-wrap">
          <button
            onClick={handlePrevDay}
            className="min-h-[48px] px-4 border border-sand rounded font-body font-medium hover:bg-cream transition-colors duration-200"
          >
            ← {t('admin.dispatch.prevDay', { defaultValue: 'Previous Day' })}
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setLocalAssignments({})
              setSelectedDate(e.target.value)
            }}
            className="min-h-[48px] px-3 border border-sand rounded font-body text-base text-charcoal bg-transparent focus:outline-none focus:ring-2 focus:ring-slate-brand text-center"
          />
          <button
            onClick={handleNextDay}
            className="min-h-[48px] px-4 border border-sand rounded font-body font-medium hover:bg-cream transition-colors duration-200"
          >
            {t('admin.dispatch.nextDay', { defaultValue: 'Next Day' })} →
          </button>

          {/* Toggle Sidebar Button */}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="min-h-[48px] px-4 border border-slate-brand text-slate-brand rounded font-body font-medium hover:bg-slate-pale/30 transition-colors duration-200 ml-2"
          >
            {isSidebarOpen ? t('admin.dispatch.close', { defaultValue: 'Close' }) : t('admin.dispatch.unassigned', { defaultValue: 'Unassigned' })}
          </button>
        </div>
      </div>

      {assignError && (
        <div role="alert" className="flex items-start justify-between gap-3 p-4 bg-red-50 border border-red-200 text-red-800 rounded font-body text-base">
          <span>{assignError}</span>
          <button
            type="button"
            onClick={() => setAssignError(null)}
            className="min-h-[48px] min-w-[48px] px-3 shrink-0 rounded hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-400"
            aria-label={t('admin.dialog.close')}
          >
            ✕
          </button>
        </div>
      )}

      {isLoading && weeklyJobs.length === 0 ? (
        <div className="flex items-center justify-center p-12 bg-white border border-sand rounded">
          <div className="w-10 h-10 border-4 border-slate-brand border-t-transparent rounded animate-spin" />
        </div>
      ) : staffError || jobsError ? (
        <div className="p-6 bg-red-50 border border-red-200 text-red-800 rounded font-body text-base">
          {staffError ? String(staffError.message || staffError) : String(jobsError)}
        </div>
      ) : (
        <DndContext onDragEnd={(event) => { void handleDragEnd(event) }}>
          <div className="flex gap-6 items-start relative min-h-[600px] overflow-hidden">
            {/* 3. Collapsible Unassigned Sidebar */}
            {isSidebarOpen && (
              <div
                ref={setSidebarDroppableRef}
                className={cn(
                  'w-[280px] shrink-0 border border-sand bg-white rounded p-4 flex flex-col gap-4 shadow-sm h-[650px] transition-all duration-200',
                  isSidebarOver ? 'bg-red-50/20 border-red-400 border-2' : ''
                )}
              >
                <div className="border-b border-sand pb-3 shrink-0 flex justify-between items-center">
                  <h3 className="font-sub text-xl font-bold text-charcoal">
                    {t('admin.dispatch.unassigned', { defaultValue: 'Unassigned Jobs' })}
                  </h3>
                  <span className="bg-red-100 text-red-800 text-sm font-semibold px-2 py-0.5 rounded font-body shrink-0">
                    {unassignedJobs.length}
                  </span>
                </div>

                {/* Sidebar Cards Stack */}
                <div className="flex-1 overflow-y-auto flex flex-col gap-3 pr-1">
                  {unassignedJobs.length === 0 ? (
                    <p className="font-body text-base text-text-muted italic text-center py-8">
                      {t('admin.dispatch.empty', { defaultValue: 'No unassigned jobs today.' })}
                    </p>
                  ) : (
                    unassignedJobs.map((job) => (
                      <DraggableJobCard
                        key={job.id}
                        job={job}
                        hasConflict={dailyConflicts[job.id!]?.hasConflict || false}
                        conflictText={dailyConflicts[job.id!]?.text}
                        checklist={checklistOf(job)}
                        onOpenChecklist={setChecklistJob}
                        onOpenHistory={setHistoryJob}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {/* 4. Staff Columns Horizontal Grid */}
            <div className="flex-1 overflow-x-auto flex gap-4 pb-4 h-[650px]">
              {activeStaff.length === 0 ? (
                <div className="flex-1 bg-white border border-sand rounded p-8 text-center flex flex-col items-center justify-center">
                  <p className="font-body text-base text-text-muted italic">
                    {t('admin.dispatch.noCleaners', { defaultValue: 'No active cleaners found.' })}
                  </p>
                </div>
              ) : (
                activeStaff.map((cleaner) => {
                  const cleanerJobs = dailyJobs.filter((j) => j.assignedTo === cleaner.id)
                  const hours = cleanerWeeklyHours[cleaner.id] || 0

                  return (
                    <DroppableStaffColumn
                      key={cleaner.id}
                      id={cleaner.id}
                      title={`${cleaner.firstName} ${cleaner.lastName}`}
                      subtitle={t(`admin.staff.modal.roleOption.${cleaner.role}`, { defaultValue: cleaner.role })}
                      weeklyHours={hours}
                      earningsLimit={cleaner.financials?.monthlyEarningsLimitCents ?? null}
                      currentEarnings={cleaner.financials?.currentMonthEarningsCents ?? 0}
                    >
                      {cleanerJobs.map((job) => (
                        <DraggableJobCard
                          key={job.id}
                          job={job}
                          hasConflict={dailyConflicts[job.id!]?.hasConflict || false}
                          conflictText={dailyConflicts[job.id!]?.text}
                          checklist={checklistOf(job)}
                          onOpenChecklist={setChecklistJob}
                          onOpenHistory={setHistoryJob}
                        />
                      ))}
                    </DroppableStaffColumn>
                  )
                })
              )}
            </div>
          </div>
        </DndContext>
      )}

      {checklistJob && (
        <ChecklistDialog
          open
          onClose={() => setChecklistJob(null)}
          onSaved={() => { void fetchWeeklyJobs() }}
          job={checklistJob}
          booking={null}
        />
      )}

      {historyJob && (
        <HistoryDialog
          open
          onClose={() => setHistoryJob(null)}
          title={`${historyJob.clientName} · ${historyJob.scheduledDate}`}
          records={[
            { collection: 'jobs', id: historyJob.id! },
            ...(historyJob.bookingId ? [{ collection: 'bookings', id: historyJob.bookingId }] : []),
          ]}
        />
      )}

      {/* Override Reason Prompt modal dialog */}
      <OverrideModal
        isOpen={isOverrideOpen}
        cleanerName={pendingAssignment?.cleanerName || ''}
        warnings={pendingAssignment?.warnings || []}
        onConfirm={(reason) => { void handleOverrideConfirm(reason) }}
        onCancel={() => {
          setIsOverrideOpen(false)
          setPendingAssignment(null)
        }}
      />
    </div>
  )
}
