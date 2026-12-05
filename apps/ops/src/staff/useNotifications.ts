import { collection, doc, onSnapshot, orderBy, query, writeBatch } from 'firebase/firestore'
import { toDate } from '@freshnest/shared'
import { useEffect, useMemo, useState } from 'react'
import { getOpsDb, isFirebaseConfigured } from '../lib/firebase'
import { useStaffProfile } from './StaffProfileContext'

export interface StaffNotification {
  id: string
  title: string
  body: string
  type: 'shift_assigned' | 'shift_unassigned' | 'shift_cancelled' | 'new_shift_board_posting' | 'lead_assigned'
  jobId: string | null
  bookingId: string | null
  read: boolean
  createdAt: Date
}

interface RawNotificationDoc {
  title: string
  body: string
  type: StaffNotification['type']
  jobId?: string | null
  bookingId?: string | null
  read?: boolean
  createdAt: unknown
}

export function useNotifications() {
  const { staffProfile, authReady, isDevMock } = useStaffProfile()
  const uid = !isDevMock && isFirebaseConfigured && authReady ? (staffProfile?.uid ?? staffProfile?.id) : undefined

  const [notifications, setNotifications] = useState<StaffNotification[]>([])
  const [loading, setLoading] = useState(Boolean(uid))

  useEffect(() => {
    if (!uid) return

    const messagesRef = collection(getOpsDb(), 'notifications', uid, 'messages')
    const q = query(messagesRef, orderBy('createdAt', 'desc'))

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: StaffNotification[] = []
        snapshot.forEach((docSnap) => {
          const docData = docSnap.data() as RawNotificationDoc
          list.push({
            id: docSnap.id,
            title: docData.title,
            body: docData.body,
            type: docData.type,
            jobId: docData.jobId ?? null,
            bookingId: docData.bookingId ?? null,
            read: docData.read ?? false,
            createdAt: toDate(docData.createdAt),
          })
        })
        setNotifications(list)
        setLoading(false)
      },
      (error) => {
        console.error('Error subscribing to notifications:', error)
        setLoading(false)
      },
    )

    return () => unsubscribe()
  }, [uid])

  const activeNotifications = useMemo(() => (uid ? notifications : []), [uid, notifications])
  const unreadCount = useMemo(() => activeNotifications.filter((n) => !n.read).length, [activeNotifications])

  const markAllAsRead = async (): Promise<void> => {
    if (!uid) return
    const unread = activeNotifications.filter((n) => !n.read)
    if (unread.length === 0) return

    const db = getOpsDb()
    const batch = writeBatch(db)
    for (const n of unread.slice(0, 50)) {
      batch.update(doc(db, 'notifications', uid, 'messages', n.id), { read: true })
    }

    try {
      await batch.commit()
    } catch (err) {
      console.error('Failed to mark notifications as read:', err)
    }
  }

  return { notifications: activeNotifications, unreadCount, loading: uid ? loading : false, markAllAsRead }
}
