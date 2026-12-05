import * as Sentry from '@sentry/react'
import { onAuthStateChanged } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { staffCollection, type Staff } from '@freshnest/shared'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Editor } from '../components/useEditor'
import { getOpsAuth, getOpsDb, isFirebaseConfigured } from '../lib/firebase'

export interface StaffProfileContextValue {
  staffProfile: Staff | null
  authReady: boolean
  loading: boolean
  error: string | null
  isDevMock: boolean
}

const StaffProfileContext = createContext<StaffProfileContextValue | undefined>(undefined)

function buildDevProfile(editor: Editor): Staff {
  const currentTermsVersion = (import.meta.env.VITE_CURRENT_TERMS_VERSION as string | undefined) || '2.1'
  const localPart = editor.email.split('@')[0] || 'Staff'
  const prettyFirst = localPart.charAt(0).toUpperCase() + localPart.slice(1)
  return {
    id: editor.uid ?? 'dev-staff',
    uid: editor.uid ?? 'dev-staff',
    firstName: editor.name?.split(' ')[0] || prettyFirst,
    lastName: editor.name?.split(' ').slice(1).join(' ') || 'Fresh Nest',
    email: editor.email,
    phone: '',
    role: editor.claimRole === 'contractor' ? 'contractor' : editor.claimRole === 'supervisor' ? 'supervisor' : 'cleaner',
    status: 'active',
    preferences: { language: 'en' },
    constraints: {
      transportMode: 'personal_vehicle',
      transitBufferMinutes: 15,
      blockedWindows: [],
    },
    financials: {
      monthlyEarningsLimitCents: null,
      currentMonthEarningsCents: 0,
      earningsHistory: [],
    },
    compliance: {
      acceptedTermsVersion: currentTermsVersion,
      termsHistory: [],
    },
    onboardingChecklist: {},
    createdAt: new Date(),
  }
}

export function StaffProfileProvider({
  editor,
  onNoProfile,
  children,
}: {
  editor: Editor
  onNoProfile?: () => void
  children: ReactNode
}) {
  const isDevMock = !isFirebaseConfigured || editor.token.startsWith('dev:')
  const devProfile = useMemo(() => (isDevMock ? buildDevProfile(editor) : null), [editor, isDevMock])

  const [remoteProfile, setRemoteProfile] = useState<Staff | null>(null)
  const [remoteAuthReady, setRemoteAuthReady] = useState<boolean>(false)
  const [remoteLoading, setRemoteLoading] = useState<boolean>(true)
  const [remoteError, setRemoteError] = useState<string | null>(null)

  useEffect(() => {
    if (isDevMock) return

    let unsubProfile: (() => void) | null = null
    let cancelled = false

    const auth = getOpsAuth()
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      if (cancelled) return
      if (unsubProfile) {
        unsubProfile()
        unsubProfile = null
      }

      const uid = currentUser?.uid ?? editor.uid
      if (!currentUser || !uid) {
        setRemoteProfile(null)
        setRemoteAuthReady(false)
        setRemoteLoading(false)
        return
      }

      setRemoteAuthReady(true)
      const staffRef = doc(staffCollection(getOpsDb()), uid)
      unsubProfile = onSnapshot(
        staffRef,
        (snap) => {
          if (cancelled) return
          if (snap.exists()) {
            const data = snap.data()
            setRemoteProfile({ ...data, id: data.id || snap.id, uid: data.uid || snap.id })
            setRemoteError(null)
            setRemoteLoading(false)
          } else {
            Sentry.captureMessage(
              `[P3-E27-A2] No staff doc at staff/${uid} after login — unexpected post-A2`,
              { level: 'warning', extra: { uid, email: currentUser.email } },
            )
            setRemoteProfile(null)
            setRemoteError('ops.staff.noProfileError')
            setRemoteLoading(false)
            onNoProfile?.()
          }
        },
        (err) => {
          if (cancelled) return
          console.error('Error subscribing to staff profile:', err)
          setRemoteError('ops.staff.noProfileError')
          setRemoteLoading(false)
        },
      )
    })

    return () => {
      cancelled = true
      unsubAuth()
      unsubProfile?.()
    }
  }, [editor.uid, isDevMock, onNoProfile])

  const value = useMemo<StaffProfileContextValue>(
    () =>
      isDevMock
        ? { staffProfile: devProfile, authReady: true, loading: false, error: null, isDevMock: true }
        : {
            staffProfile: remoteProfile,
            authReady: remoteAuthReady,
            loading: remoteLoading,
            error: remoteError,
            isDevMock: false,
          },
    [devProfile, isDevMock, remoteAuthReady, remoteError, remoteLoading, remoteProfile],
  )

  return <StaffProfileContext.Provider value={value}>{children}</StaffProfileContext.Provider>
}

export function useStaffProfile(): StaffProfileContextValue {
  const ctx = useContext(StaffProfileContext)
  if (!ctx) {
    throw new Error('useStaffProfile must be used within a StaffProfileProvider')
  }
  return ctx
}
