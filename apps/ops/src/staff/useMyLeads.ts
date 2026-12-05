import { useCallback, useEffect, useState } from 'react'
import type { StaffLeadSummary } from '@freshnest/shared'
import { listMyLeads } from './leads'
import { useStaffProfile } from './StaffProfileContext'

export function useMyLeads() {
  const { staffProfile, authReady, isDevMock } = useStaffProfile()
  const enabled = Boolean(staffProfile) && authReady && !isDevMock

  const [leads, setLeads] = useState<StaffLeadSummary[]>([])
  const [openCount, setOpenCount] = useState(0)
  const [loading, setLoading] = useState(enabled)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!enabled) return
    setLoading(true)
    setError(null)
    try {
      const res = await listMyLeads()
      setLeads(res.leads)
      setOpenCount(res.openCount)
    } catch {
      setError('load_error')
    } finally {
      setLoading(false)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    let active = true
    void listMyLeads()
      .then((res) => {
        if (!active) return
        setLeads(res.leads)
        setOpenCount(res.openCount)
        setError(null)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setError('load_error')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [enabled])

  return {
    leads: enabled ? leads : [],
    openCount: enabled ? openCount : 0,
    loading: enabled ? loading : false,
    error: enabled ? error : null,
    reload,
  }
}
