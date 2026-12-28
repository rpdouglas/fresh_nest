import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing'
import {
  doc,
  getDoc,
  getDocs,
  addDoc,
  type Firestore,
  collection,
  query,
  where,
  orderBy,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore'
import { readFileSync } from 'fs'
import { bookingsCollection, reviewsCollection, type Booking, type Review } from '@freshnest/shared'
import path from 'path'
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'

const stampFor = (by: string, source: 'admin' | 'staff_app' | 'customer' | 'public_form') => ({
  lastChange: { by, at: serverTimestamp(), source, reason: null, overrideType: null },
})

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'freshnest-aa51e',
    firestore: {
      rules: readFileSync(path.resolve(__dirname, '../../..', process.env['RULES_FILE'] ?? 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})

afterAll(async () => {
  await testEnv.cleanup()
})

beforeEach(async () => {
  await testEnv.clearFirestore()
})

const validBooking = {
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
  phone: '6135550199',
  language: 'en',
  propertyType: 'apartment',
  bedrooms: 1,
  bathrooms: 1,
  frequency: 'one-time',
  pets: false,
  address: '123 Main St, Cornwall ON',
  serviceType: 'standard',
  preferredDate: '2026-07-15',
  leadSource: 'organic',
  status: 'pending',
  assignedTo: null,
  isAirbnb: false,
  photoConfirmation: false,
  createdAt: serverTimestamp(),
}

describe('Firestore Security Rules', () => {
  describe('Bookings Collection', () => {
    it('allows public creation of booking with valid fields', async () => {
      const db = testEnv.unauthenticatedContext().firestore()
      const ref = doc(db, 'bookings', 'new-booking')
      await assertSucceeds(setDoc(ref, { ...validBooking, ...stampFor('public', 'public_form') }))
    })

    it('blocks booking creation if required fields are missing', async () => {
      const db = testEnv.unauthenticatedContext().firestore()
      const ref = doc(db, 'bookings', 'invalid-booking')
      const invalidBooking = { ...validBooking }
      // @ts-expect-error - testing missing required field
      delete invalidBooking.firstName
      await assertFails(setDoc(ref, invalidBooking))
    })

    it('blocks booking creation if status is not pending', async () => {
      const db = testEnv.unauthenticatedContext().firestore()
      const ref = doc(db, 'bookings', 'invalid-status')
      await assertFails(setDoc(ref, { ...validBooking, status: 'confirmed' }))
    })

    // P3-E38 (ADR-020): an office booking's internal estimate is whole cents
    it('lets the office create a booking with an estimate in whole cents only', async () => {
      const officeDb = testEnv.authenticatedContext('owner-uid', { role: 'owner', email: 'lauren@freshnest.test' }).firestore()
      // 'confirmed' only passes the office branch (the public branch has no field allow-list yet, F13)
      const officeBooking = {
        ...validBooking,
        status: 'confirmed',
        createdBy: 'lauren@freshnest.test',
        ...stampFor('lauren@freshnest.test', 'admin'),
      }
      await assertSucceeds(setDoc(doc(officeDb, 'bookings', 'office-1'), { ...officeBooking, estimatedPriceCents: 18000 }))
      await assertFails(setDoc(doc(officeDb, 'bookings', 'office-2'), { ...officeBooking, estimatedPriceCents: 180.5 }))
    })

    it('blocks booking creation if cleaner is pre-assigned', async () => {
      const db = testEnv.unauthenticatedContext().firestore()
      const ref = doc(db, 'bookings', 'preassigned')
      await assertFails(setDoc(ref, { ...validBooking, assignedTo: 'cleaner-123' }))
    })

    it('allows admin to read all bookings', async () => {
      // Setup: Seed a booking as admin (without rules constraints using testEnv.withSecurityRulesDisabled)
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'bookings', 'booking-1'), { ...validBooking, email: 'john@example.com' })
      })

      const adminDb = testEnv.authenticatedContext('admin-user', { role: 'owner' }).firestore()
      await assertSucceeds(getDoc(doc(adminDb, 'bookings', 'booking-1')))
    })

    it('allows client to read their own booking, blocks others', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'bookings', 'booking-client'), { ...validBooking, email: 'client@test.com' })
      })

      const clientDb = testEnv.authenticatedContext('client-user', { email: 'client@test.com' }).firestore()
      await assertSucceeds(getDoc(doc(clientDb, 'bookings', 'booking-client')))

      const otherDb = testEnv.authenticatedContext('other-user', { email: 'other@test.com' }).firestore()
      await assertFails(getDoc(doc(otherDb, 'bookings', 'booking-client')))
    })

    it('allows client to cancel their own booking (updating only status to cancelled)', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'bookings', 'cancel-booking'), { ...validBooking, email: 'client@test.com' })
      })

      const clientDb = testEnv.authenticatedContext('client-user', { email: 'client@test.com' }).firestore()
      const ref = doc(clientDb, 'bookings', 'cancel-booking')
      await assertSucceeds(updateDoc(ref, { status: 'cancelled', ...stampFor('client@test.com', 'customer') }))
    })

    it('blocks client from changing other fields on update', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'bookings', 'edit-booking'), { ...validBooking, email: 'client@test.com' })
      })

      const clientDb = testEnv.authenticatedContext('client-user', { email: 'client@test.com' }).firestore()
      const ref = doc(clientDb, 'bookings', 'edit-booking')
      await assertFails(updateDoc(ref, { firstName: 'Hack' }))
    })
  })

  describe('Staff Collection', () => {
    it('allows admin to update staff profiles', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'staff', 'cleaner-1'), { firstName: 'Staff', lastName: 'Member', role: 'cleaner', status: 'onboarding' })
      })
      const adminDb = testEnv.authenticatedContext('admin-1', { role: 'owner', email: 'owner@freshnest.test' }).firestore()
      await assertSucceeds(updateDoc(doc(adminDb, 'staff', 'cleaner-1'), { status: 'active', ...stampFor('owner@freshnest.test', 'admin') }))
    })

    // P3-E27-A2: staff docs are created server-side only (onStaffRegistered CF)
    it('blocks client-side staff creation, even for admins', async () => {
      const adminDb = testEnv.authenticatedContext('admin-1', { role: 'owner' }).firestore()
      const ref = doc(adminDb, 'staff', 'cleaner-2')
      await assertFails(setDoc(ref, { firstName: 'Staff', lastName: 'Member', role: 'cleaner', status: 'active' }))
    })

    it('allows staff to update their own preferences and constraints but not financials earnings', async () => {
      const staffProfile = {
        firstName: 'Ahmed',
        lastName: 'ESL',
        role: 'cleaner',
        status: 'active',
        preferences: { language: 'fr' },
        constraints: { transportMode: 'transit', transitBufferMinutes: 60, blockedWindows: [] },
        financials: { monthlyEarningsLimitCents: 80000, currentMonthEarningsCents: 20000, earningsHistory: [] },
      }
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'staff', 'ahmed-uid'), staffProfile)
      })

      const staffDb = testEnv.authenticatedContext('ahmed-uid', { email: 'ahmed@freshnest.test' }).firestore()
      const ref = doc(staffDb, 'staff', 'ahmed-uid')

      // Update constraints and preferences (allowed)
      await assertSucceeds(updateDoc(ref, {
        preferences: { language: 'fr' },
        constraints: { transportMode: 'walk', transitBufferMinutes: 30, blockedWindows: [] },
        ...stampFor('ahmed@freshnest.test', 'staff_app'),
      }))

      // Attempt to modify financials currentMonthEarningsCents (blocked)
      await assertFails(updateDoc(ref, {
        'financials.currentMonthEarningsCents': 100000,
      }))
    })

    // P3-E38: the earnings total in cents and history are protected from staff self-modification.
    it('blocks staff from changing their earnings total in cents or earningsHistory', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), 'staff', 'carla-uid'), {
          firstName: 'Carla', lastName: 'M', role: 'cleaner', status: 'active',
          preferences: { language: 'en' },
          constraints: { transportMode: 'transit', transitBufferMinutes: 60, blockedWindows: [] },
          financials: { monthlyEarningsLimitCents: 100000, currentMonthEarningsCents: 95000, earningsHistory: [] },
        })
      })
      const ref = doc(testEnv.authenticatedContext('carla-uid').firestore(), 'staff', 'carla-uid')
      await assertFails(updateDoc(ref, { 'financials.currentMonthEarningsCents': 0 }))
      await assertFails(updateDoc(ref, { 'financials.earningsHistory': [{ month: '2026-09', totalCents: 0 }] }))
    })
  })

  describe('Jobs Collection', () => {
    const mockJob = {
      bookingId: 'booking-123',
      clientName: 'Jane Smith',
      clientAddress: '456 Riverdale, Cornwall ON',
      clientPhone: '6135559900',
      serviceType: 'deep',
      scheduledDate: '2026-06-20',
      scheduledStartTime: '09:00',
      scheduledEndTime: '11:30',
      status: 'assigned',
      assignedTo: 'mike-uid',
      checkedInAt: null,
      checkedInGeo: null,
      completedAt: null,
      payRateSnapshot: { rateId: 'rate-1', amount: 20, currency: 'CAD' },
      checklistTemplate: 'temp-1',
      checklistCompletions: [],
      photos: [],
      createdAt: new Date(),
    }

    it('allows assigned cleaner to update job checkin/checklist progress', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'jobs', 'job-1'), mockJob)
      })

      const staffDb = testEnv.authenticatedContext('mike-uid', { role: 'staff', email: 'mike@freshnest.test' }).firestore()
      const ref = doc(staffDb, 'jobs', 'job-1')
      await assertSucceeds(updateDoc(ref, {
        status: 'in_progress',
        checkedInAt: new Date(),
        checkedInGeo: { lat: 45.02, lng: -74.73 },
        ...stampFor('mike@freshnest.test', 'staff_app'),
      }))
    })

    it('blocks non-assigned cleaner from accessing or updating the job', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'jobs', 'job-1'), mockJob)
      })

      const otherDb = testEnv.authenticatedContext('other-uid', { role: 'staff' }).firestore()
      const ref = doc(otherDb, 'jobs', 'job-1')
      await assertFails(getDoc(ref))
      await assertFails(updateDoc(ref, { status: 'completed' }))
    })

    // Mirrors the exact queries issued by the FSM app hooks.
    describe('FSM query shapes', () => {
      beforeEach(async () => {
        await testEnv.withSecurityRulesDisabled(async (context) => {
          const db = context.firestore()
          await setDoc(doc(db, 'jobs', 'open-1'), { ...mockJob, status: 'unassigned', assignedTo: null })
          await setDoc(doc(db, 'jobs', 'open-2'), { ...mockJob, status: 'unassigned', assignedTo: null })
          await setDoc(doc(db, 'jobs', 'mine-1'), mockJob)
        })
      })

      // apps/fsm/src/hooks/useMyAssignedShifts.ts
      it('allows staff to list their own assigned jobs (My Jobs page)', async () => {
        const staffDb = testEnv.authenticatedContext('mike-uid', { role: 'staff' }).firestore()
        await assertSucceeds(getDocs(query(collection(staffDb, 'jobs'), where('assignedTo', '==', 'mike-uid'))))
      })

      it('allows admin to list unassigned jobs', async () => {
        const adminDb = testEnv.authenticatedContext('admin-uid', { role: 'owner' }).firestore()
        await assertSucceeds(getDocs(query(
          collection(adminDb, 'jobs'),
          where('status', '==', 'unassigned'),
          orderBy('createdAt', 'desc'),
        )))
      })

      // HOTFIX-02: by design, staff cannot query unassigned jobs directly — they hold client
      // PII. The Shift Board reads a PII-minimised projection from the listOpenShifts callable.
      it('blocks staff from listing unassigned jobs directly (served by listOpenShifts)', async () => {
        const staffDb = testEnv.authenticatedContext('mike-uid', { role: 'staff' }).firestore()
        await assertFails(getDocs(query(
          collection(staffDb, 'jobs'),
          where('status', '==', 'unassigned'),
          orderBy('createdAt', 'desc'),
        )))
      })

      it('blocks staff from reading a single unassigned job before claiming it', async () => {
        const staffDb = testEnv.authenticatedContext('mike-uid', { role: 'staff' }).firestore()
        await assertFails(getDoc(doc(staffDb, 'jobs', 'open-1')))
      })
    })
  })

  describe('Checklist Templates', () => {
    it('allows any staff member to read checklist templates, but blocks public access', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore()
        await setDoc(doc(db, 'checklistTemplates', 'temp-standard'), { name: 'Standard Cleaning', active: true })
      })

      const staffDb = testEnv.authenticatedContext('staff-1', { role: 'staff' }).firestore()
      await assertSucceeds(getDoc(doc(staffDb, 'checklistTemplates', 'temp-standard')))

      const publicDb = testEnv.unauthenticatedContext().firestore()
      await assertFails(getDoc(doc(publicDb, 'checklistTemplates', 'temp-standard')))
    })
  })

  describe('Gallery Pairs Collection (P3-E32)', () => {
    const pair = (published: boolean) => ({
      serviceKey: 'deep',
      captionEn: 'Kitchen deep clean',
      captionFr: 'Grand nettoyage de cuisine',
      beforePath: 'gallery/p/before-1.jpg',
      afterPath: 'gallery/p/after-1.jpg',
      beforeUrl: 'https://example.test/before.jpg',
      afterUrl: 'https://example.test/after.jpg',
      published,
      featured: false,
      order: 0,
      consentConfirmed: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      createdBy: 'admin-uid',
    })
    const admin = () =>
      testEnv.authenticatedContext('admin-uid', { role: 'owner', email: 'owner@freshnest.test' }).firestore() as unknown as Firestore
    const visitor = () => testEnv.unauthenticatedContext().firestore() as unknown as Firestore
    const cleaner = () => testEnv.authenticatedContext('staff-uid', { role: 'staff' }).firestore() as unknown as Firestore

    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore() as unknown as Firestore
        await setDoc(doc(db, 'galleryPairs', 'live'), pair(true))
        await setDoc(doc(db, 'galleryPairs', 'draft'), pair(false))
      })
    })

    it('lets a visitor read a published pair and run the public query', async () => {
      await assertSucceeds(getDoc(doc(visitor(), 'galleryPairs', 'live')))
      await assertSucceeds(getDocs(query(collection(visitor(), 'galleryPairs'), where('published', '==', true))))
    })

    it('hides unpublished pairs from visitors', async () => {
      await assertFails(getDoc(doc(visitor(), 'galleryPairs', 'draft')))
      await assertFails(getDocs(collection(visitor(), 'galleryPairs')))
    })

    it('blocks visitors and staff from writing', async () => {
      await assertFails(setDoc(doc(visitor(), 'galleryPairs', 'new'), pair(true)))
      await assertFails(updateDoc(doc(visitor(), 'galleryPairs', 'live'), { captionEn: 'x' }))
      await assertFails(setDoc(doc(cleaner(), 'galleryPairs', 'new'), pair(true)))
      await assertFails(updateDoc(doc(cleaner(), 'galleryPairs', 'draft'), { published: true }))
    })

    it('lets an admin read all pairs and create, update and delete', async () => {
      await assertSucceeds(getDocs(collection(admin(), 'galleryPairs')))
      await assertSucceeds(setDoc(doc(admin(), 'galleryPairs', 'new'), { ...pair(false), ...stampFor('owner@freshnest.test', 'admin') }))
      await assertSucceeds(updateDoc(doc(admin(), 'galleryPairs', 'new'), { published: true, ...stampFor('owner@freshnest.test', 'admin') }))
      await assertSucceeds(deleteDoc(doc(admin(), 'galleryPairs', 'new')))
    })
  })

  describe('Default Deny-All', () => {
    it('blocks write operations to undocumented collections', async () => {
      const adminDb = testEnv.authenticatedContext('admin-1', { role: 'owner' }).firestore()
      const ref = doc(adminDb, 'unregisteredCollection', 'secret')
      await assertFails(setDoc(ref, { data: 'stolen' }))
    })
  })
})

// Regression (P3-E29 preview review): the app writes through the shared withConverter()
// collections. Their toFirestore() used to copy serverTimestamp() into a plain map, so
// `createdAt == request.time` failed and every public booking, admin booking and review
// was denied. These tests write through the real converters, exactly like the app.
describe('Writes through shared converters (serverTimestamp preserved)', () => {
  // rules-unit-testing returns the compat type; it is the same modular instance at runtime.
  const publicDb = () => testEnv.unauthenticatedContext().firestore() as unknown as Firestore

  it('accepts a public quote request written via bookingsCollection()', async () => {
    await assertSucceeds(addDoc(bookingsCollection(publicDb()), {
      ...validBooking,
      preferredDate: '2026-10-20',
      addOns: [],
      preferredCleaner: null,
      notes: '',
      fsmAppointmentId: null,
      squareFootage: undefined, // stripped by the converter
      createdAt: serverTimestamp(),
      ...stampFor('public', 'public_form'),
    } as unknown as Booking))
  })

  it('accepts a public review written via reviewsCollection()', async () => {
    await assertSucceeds(addDoc(reviewsCollection(publicDb()), {
      name: 'Margaret S.', location: 'Cornwall', language: 'en', rating: 5, text: 'Wonderful',
      approved: false, rejected: false, jobId: 'job-1', createdAt: serverTimestamp(),
      ...stampFor('public', 'public_form'),
    } as unknown as Review))
  })
})

describe('Staff notifications (N-2: mark as read)', () => {
  const message = { title: 'New shift', body: 'You have a new shift', type: 'shift_assigned', jobId: 'job-1', read: false, createdAt: new Date() }
  const msgPath = (uid: string) => `notifications/${uid}/messages/m1`

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), msgPath('brenda')), message)
    })
  })

  const staffDb = (uid: string) => testEnv.authenticatedContext(uid, { role: 'staff' }).firestore()

  it('the recipient can mark their own message read', async () => {
    await assertSucceeds(updateDoc(doc(staffDb('brenda'), msgPath('brenda')), { read: true }))
  })

  it('the recipient cannot change anything else, or mark it unread', async () => {
    await assertFails(updateDoc(doc(staffDb('brenda'), msgPath('brenda')), { read: true, title: 'Edited' }))
    await assertFails(updateDoc(doc(staffDb('brenda'), msgPath('brenda')), { body: 'Edited' }))
    await assertFails(updateDoc(doc(staffDb('brenda'), msgPath('brenda')), { read: false }))
  })

  it("another staff member cannot touch someone else's messages", async () => {
    await assertFails(updateDoc(doc(staffDb('carla'), msgPath('brenda')), { read: true }))
    await assertFails(getDoc(doc(staffDb('carla'), msgPath('brenda'))))
  })

  it('messages still cannot be created or deleted from the app', async () => {
    await assertFails(setDoc(doc(staffDb('brenda'), 'notifications/brenda/messages/m2'), message))
    await assertFails(deleteDoc(doc(staffDb('brenda'), msgPath('brenda'))))
  })
})

describe('Office roles (P3-E35: owner and manager; the legacy admin claim is refused)', () => {
  const as = (role: string, uid = `${role}-uid`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'payRates/r1'), { role: 'cleaner', amount: 22, currency: 'CAD', effectiveFrom: new Date(), effectiveTo: null, createdBy: 'x', createdAt: new Date() })
      await setDoc(doc(db, 'auditLog/a1'), { collection: 'jobs', documentId: 'j1', field: 'assignedTo', changedBy: 'x', changedAt: new Date(), reason: 'r', overrideType: 't' })
      await setDoc(doc(db, 'admins/owner@freshnest.test'), { role: 'owner' })
      await setDoc(doc(db, 'jobs/j1'), { assignedTo: 'brenda', status: 'assigned', bookingId: 'b1' })
      await setDoc(doc(db, 'staff/brenda'), { firstName: 'Brenda', role: 'lead' })
    })
  })

  for (const role of ['owner', 'manager']) {
    it(`${role}: full office access — pay rates, audit log, office list, any job, staff profiles`, async () => {
      const db = as(role)
      await assertSucceeds(getDoc(doc(db, 'payRates/r1')))
      await assertSucceeds(getDoc(doc(db, 'auditLog/a1')))
      await assertSucceeds(getDocs(collection(db, 'admins')))
      await assertSucceeds(getDoc(doc(db, 'jobs/j1')))
      await assertSucceeds(getDoc(doc(db, 'staff/brenda')))
      await assertSucceeds(updateDoc(doc(db, 'jobs/j1'), { status: 'unassigned', ...stampFor(`${role}@freshnest.test`, 'admin') }))
    })
  }

  for (const role of ['admin', 'staff', 'supervisor', 'customer']) {
    it(`${role}: no office data`, async () => {
      const db = as(role)
      await assertFails(getDoc(doc(db, 'payRates/r1')))
      await assertFails(getDoc(doc(db, 'auditLog/a1')))
      await assertFails(getDocs(collection(db, 'admins')))
      await assertFails(getDoc(doc(db, 'jobs/j1')))
    })
  }

  it('nobody can write the office allowlist from an app (only the setUserRole function)', async () => {
    await assertFails(setDoc(doc(as('owner'), 'admins/new@freshnest.test'), { role: 'manager' }))
    await assertFails(setDoc(doc(as('manager'), 'admins/new@freshnest.test'), { role: 'owner' }))
  })

  it('a non-office user can still check their own allowlist entry', async () => {
    await assertSucceeds(getDoc(doc(as('customer', 'c1', 'owner@freshnest.test'), 'admins/owner@freshnest.test')))
  })
})

describe('Operational Settings & Policy (P3-E36 / W0-2)', () => {
  const as = (role: string, uid = `${role}-uid`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'settings/policy'), {
        defaultVehicleBufferMinutes: 30,
        defaultTransitBufferMinutes: 60,
        version: 1,
        updatedBy: 'owner@freshnest.test',
        updatedAt: new Date(),
      })
      await setDoc(doc(db, 'settings/policy/history/1'), {
        version: 1,
        changedBy: 'owner@freshnest.test',
        changedAt: new Date(),
        reason: 'Initial policy',
        changes: [],
        snapshot: { defaultVehicleBufferMinutes: 30, defaultTransitBufferMinutes: 60 },
      })
    })
  })

  for (const role of ['owner', 'manager', 'supervisor', 'staff']) {
    it(`${role}: can read settings/policy`, async () => {
      await assertSucceeds(getDoc(doc(as(role), 'settings/policy')))
    })
  }

  for (const role of ['customer', 'admin']) {
    it(`${role} and unauthenticated: cannot read settings/policy`, async () => {
      await assertFails(getDoc(doc(as(role), 'settings/policy')))
      await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'settings/policy')))
    })
  }

  for (const role of ['owner', 'manager']) {
    it(`${role}: can read settings/policy/history/{version}`, async () => {
      await assertSucceeds(getDoc(doc(as(role), 'settings/policy/history/1')))
      await assertSucceeds(getDocs(collection(as(role), 'settings/policy/history')))
    })
  }

  for (const role of ['supervisor', 'staff', 'customer']) {
    it(`${role}: cannot read settings/policy/history/{version}`, async () => {
      await assertFails(getDoc(doc(as(role), 'settings/policy/history/1')))
    })
  }

  it('nobody can write directly to settings/policy or settings/policy/history from client SDKs', async () => {
    await assertFails(setDoc(doc(as('owner'), 'settings/policy'), { defaultVehicleBufferMinutes: 45 }))
    await assertFails(setDoc(doc(as('owner'), 'settings/policy/history/2'), { version: 2 }))
  })
})


describe('Audit everywhere (P3-E37 / W0-3): locked audit log and the lastChange stamp', () => {
  const as = (role: string, uid = `${role}-uid`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()
  const stamp = (by: string, source: string, extra: Record<string, unknown> = {}) => ({
    lastChange: { by, at: serverTimestamp(), source, reason: null, overrideType: null, ...extra },
  })

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'auditLog/a1'), { collection: 'jobs', documentId: 'j1', field: 'status', changedBy: 'x', changedAt: new Date(), reason: null, overrideType: null })
      await setDoc(doc(db, 'jobs/j1'), {
        assignedTo: 'brenda', status: 'assigned', bookingId: 'b1',
        lastChange: { by: 'owner@freshnest.test', at: new Date('2026-01-01'), source: 'admin' },
      })
      await setDoc(doc(db, 'bookings/b1'), { ...validBooking, email: 'client@test.com', createdAt: new Date() })
      await setDoc(doc(db, 'galleryPairs/g1'), { captionEn: 'Kitchen', published: false })
    })
  })

  it('no app can create, edit or delete audit entries — not even the Owner', async () => {
    for (const role of ['owner', 'manager', 'staff', 'customer']) {
      await assertFails(setDoc(doc(as(role), 'auditLog/new'), { collection: 'jobs', documentId: 'j1', field: 'x', changedBy: `${role}@freshnest.test`, changedAt: new Date(), reason: null, overrideType: null }))
    }
    await assertFails(updateDoc(doc(as('owner'), 'auditLog/a1'), { reason: 'edited' }))
    await assertFails(deleteDoc(doc(as('owner'), 'auditLog/a1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'auditLog/a1')))
  })

  it('an office save with a stamp naming the signed-in person (and an override reason) is accepted', async () => {
    await assertSucceeds(updateDoc(doc(as('owner'), 'jobs/j1'), {
      status: 'unassigned', ...stamp('owner@freshnest.test', 'admin', { reason: 'Short drive', overrideType: 'travel_conflict_exceeded' }),
    }))
  })

  it('a stamp naming someone else, with the wrong time, or with extra fields is rejected', async () => {
    const ref = doc(as('manager'), 'jobs/j1')
    await assertFails(updateDoc(ref, { status: 'unassigned', ...stamp('owner@freshnest.test', 'admin') }))
    await assertFails(updateDoc(ref, { status: 'unassigned', lastChange: { by: 'manager@freshnest.test', at: new Date('2020-01-01'), source: 'admin' } }))
    await assertFails(updateDoc(ref, { status: 'unassigned', ...stamp('manager@freshnest.test', 'admin', { extra: 1 }) }))
    await assertFails(updateDoc(ref, { status: 'unassigned', ...stamp('manager@freshnest.test', 'admin', { reason: 'x'.repeat(501) }) }))
  })

  it('the assigned cleaner can stamp their own job update as staff_app, but cannot claim to be the office', async () => {
    const db = testEnv.authenticatedContext('brenda', { role: 'staff', email: 'brenda@freshnest.test' }).firestore()
    await assertSucceeds(updateDoc(doc(db, 'jobs/j1'), { status: 'in_progress', ...stamp('brenda@freshnest.test', 'staff_app') }))
    await assertFails(updateDoc(doc(db, 'jobs/j1'), { status: 'completed', ...stamp('brenda@freshnest.test', 'admin') }))
  })

  it('F18: saves without a stamp, or reusing an unchanged stale stamp, are rejected', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'jobs/j1'), { status: 'unassigned' }))
    await assertFails(updateDoc(doc(as('owner'), 'bookings/b1'), { status: 'confirmed' }))
    await assertFails(setDoc(doc(testEnv.unauthenticatedContext().firestore(), 'bookings/no-stamp'), validBooking))
  })

  it('a customer cancels their own booking with a customer stamp; an office stamp is refused', async () => {
    const db = testEnv.authenticatedContext('c1', { role: 'customer', email: 'client@test.com' }).firestore()
    await assertFails(updateDoc(doc(db, 'bookings/b1'), { status: 'cancelled', ...stamp('client@test.com', 'admin') }))
    await assertSucceeds(updateDoc(doc(db, 'bookings/b1'), { status: 'cancelled', ...stamp('client@test.com', 'customer') }))
  })

  it('a signed-out quote request may be stamped only as the public form', async () => {
    const db = testEnv.unauthenticatedContext().firestore()
    await assertSucceeds(setDoc(doc(db, 'bookings/q1'), { ...validBooking, ...stamp('public', 'public_form') }))
    await assertFails(setDoc(doc(db, 'bookings/q2'), { ...validBooking, ...stamp('lauren@freshnest.test', 'admin') }))
  })

  it('gallery: stamped saves, then delete (stamp-then-delete) still work for the office', async () => {
    const db = as('owner')
    await assertSucceeds(updateDoc(doc(db, 'galleryPairs/g1'), { published: true, ...stamp('owner@freshnest.test', 'admin') }))
    await assertSucceeds(deleteDoc(doc(db, 'galleryPairs/g1')))
  })
})

describe('Client E-Agreements (P3-E39, ADR-021)', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'agreements/a1'), {
        family: 'client',
        type: 'residential',
        language: 'en',
        status: 'sent',
        tokenHash: 'abc',
      })
      await setDoc(doc(db, 'agreements/a1/signatures/s1'), {
        signedName: 'Margaret Storey',
        documentHash: 'def',
      })
      await setDoc(doc(db, 'agreements/a1/private/access'), {
        doorCode: '4321',
        alarmCode: '9999',
      })
      await setDoc(doc(db, 'agreementTemplates/client-residential'), {
        family: 'client',
        type: 'residential',
        currentVersionId: 'v1',
      })
      await setDoc(doc(db, 'agreementTemplates/client-residential/versions/v1'), {
        version: 'v1',
        status: 'published',
        bodyEn: '# Terms',
        bodyFr: '# Conditions',
      })
    })
  })

  const as = (role: string) =>
    testEnv.authenticatedContext(`${role}-1`, { role, email: `${role}@freshnest.test` }).firestore()

  const paths = [
    'agreements/a1',
    'agreements/a1/signatures/s1',
    'agreements/a1/private/access',
    'agreementTemplates/client-residential',
    'agreementTemplates/client-residential/versions/v1',
  ]

  it('denies reads and writes for signed-out visitors, customers, staff, supervisors, and legacy admin', async () => {
    const contexts = [
      testEnv.unauthenticatedContext().firestore(),
      as('customer'),
      as('staff'),
      as('supervisor'),
      as('admin'),
    ]
    for (const db of contexts) {
      for (const p of paths) {
        await assertFails(getDoc(doc(db, p)))
        await assertFails(setDoc(doc(db, p), { hacked: true }))
        await assertFails(updateDoc(doc(db, p), { hacked: true }))
        await assertFails(deleteDoc(doc(db, p)))
      }
    }
  })

  it('allows office (owner & manager) to read all agreement collections, but blocks every client write', async () => {
    for (const role of ['owner', 'manager']) {
      const db = as(role)
      for (const p of paths) {
        await assertSucceeds(getDoc(doc(db, p)))
        await assertFails(setDoc(doc(db, p), { tampered: true }))
        await assertFails(updateDoc(doc(db, p), { tampered: true }))
        await assertFails(deleteDoc(doc(db, p)))
      }
    }
  })
})

describe('Sales Pipeline & Lead Notes Rules (P3-E40)', () => {
  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'bookings', 'lead-1'), {
        ...validBooking,
        createdAt: new Date(),
        pipeline: { stage: 'new', ownerEmail: 'lauren@freshnest.test', ownerRole: 'owner', needsSiteVisit: false },
      })
      await setDoc(doc(db, 'bookings/lead-1/leadNotes/n1'), {
        kind: 'call',
        body: 'Left voicemail',
        by: 'lauren@freshnest.test',
        at: new Date(),
      })
    })
  })

  it('blocks public intake from forging pipeline fields on booking create', async () => {
    const publicDb = testEnv.unauthenticatedContext().firestore()
    await assertFails(setDoc(doc(publicDb, 'bookings', 'forged-1'), {
      ...validBooking,
      createdAt: serverTimestamp(),
      pipeline: { stage: 'won', ownerEmail: 'hacker@evil.test', ownerRole: 'owner', needsSiteVisit: false },
    }))
  })

  it('blocks public intake from forging camelo sync metadata on booking create (P3-E42)', async () => {
    const publicDb = testEnv.unauthenticatedContext().firestore()
    await assertFails(setDoc(doc(publicDb, 'bookings', 'forged-camelo-1'), {
      ...validBooking,
      createdAt: serverTimestamp(),
      camelo: { clientId: 'cam-fake', jobSiteId: 'site-fake' },
    }))
  })

  it('allows office to read and append leadNotes, but forbids update, delete, or staff/public access', async () => {
    const ownerDb = testEnv.authenticatedContext('owner-1', { role: 'owner', email: 'lauren@freshnest.test' }).firestore()
    const managerDb = testEnv.authenticatedContext('mgr-1', { role: 'manager', email: 'ryan@freshnest.test' }).firestore()
    const staffDb = testEnv.authenticatedContext('staff-1', { role: 'staff', email: 'cleaner@freshnest.test' }).firestore()
    const publicDb = testEnv.unauthenticatedContext().firestore()

    await assertSucceeds(getDoc(doc(ownerDb, 'bookings/lead-1/leadNotes/n1')))
    await assertSucceeds(getDoc(doc(managerDb, 'bookings/lead-1/leadNotes/n1')))
    await assertFails(getDoc(doc(staffDb, 'bookings/lead-1/leadNotes/n1')))
    await assertFails(getDoc(doc(publicDb, 'bookings/lead-1/leadNotes/n1')))

    // Append-only create with matching actor email & request.time
    await assertSucceeds(setDoc(doc(managerDb, 'bookings/lead-1/leadNotes/n2'), {
      kind: 'sms',
      body: 'Sent follow-up text',
      by: 'ryan@freshnest.test',
      at: serverTimestamp(),
    }))
    // Spoofed actor rejected
    await assertFails(setDoc(doc(managerDb, 'bookings/lead-1/leadNotes/n3'), {
      kind: 'call',
      body: 'Spoofed',
      by: 'lauren@freshnest.test',
      at: serverTimestamp(),
    }))
    // Staff cannot write leadNotes directly (must use addMyLeadNote callable)
    await assertFails(setDoc(doc(staffDb, 'bookings/lead-1/leadNotes/n4'), {
      kind: 'call',
      body: 'Direct staff write',
      by: 'cleaner@freshnest.test',
      at: serverTimestamp(),
    }))
    // Append-only: update and delete forbidden even for Owner
    await assertFails(updateDoc(doc(ownerDb, 'bookings/lead-1/leadNotes/n1'), { body: 'Edited' }))
    await assertFails(deleteDoc(doc(ownerDb, 'bookings/lead-1/leadNotes/n1')))
  })
})

describe('Ops & Wave B Collections (P3-E41, ADR-022; P3-E47; P3-E54 PR 2): server-only collections & F15 rules parity', () => {
  const opsCollections = [
    'scheduleAttendance',
    'scheduleChangeLog',
    'scheduleCleanerTokens',
    'scheduleClientRates',
    'scheduleFeedback',
    'scheduleInvoiced',
    'scheduleLiveHandled',
    'scheduleMirrorRuns',
    'scheduleParity',
    'schedulePlaces',
    'scheduleSettings',
    'scheduleSnapshots',
    'scheduleSoloOk',
    'scheduleVisitPhotos',
    'assignments',
  ] as const

  it('F15: firestore.dev.rules is an exact mirror of firestore.rules', () => {
    const prodRules = readFileSync(path.resolve(__dirname, '../../../firestore.rules'), 'utf8')
    const devRules = readFileSync(path.resolve(__dirname, '../../../firestore.dev.rules'), 'utf8')
    expect(devRules).toBe(prodRules)
  })

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      for (const col of opsCollections) {
        await setDoc(doc(db, col, 'sample-1'), { seeded: true })
      }
    })
  })

  const as = (role: string) =>
    testEnv.authenticatedContext(`${role}-ops-1`, { role, email: `${role}@freshnest.test` }).firestore()

  it('denies all client reads, lists, creates, updates, and deletes across all 11 schedule* collections for every role including owner and manager', async () => {
    const contexts = [
      testEnv.unauthenticatedContext().firestore(),
      as('customer'),
      as('staff'),
      as('supervisor'),
      as('admin'),
      as('manager'),
      as('owner'),
    ]

    for (const db of contexts) {
      for (const col of opsCollections) {
        await assertFails(getDoc(doc(db, col, 'sample-1')))
        await assertFails(getDocs(collection(db, col)))
        await assertFails(setDoc(doc(db, col, 'client-write'), { hacked: true }))
        await assertFails(updateDoc(doc(db, col, 'sample-1'), { hacked: true }))
        await assertFails(deleteDoc(doc(db, col, 'sample-1')))
      }
    }
  })
})

describe('Master Records (P3-E56 PR 1): clients, sites, sites/{id}/private/access & staff pay-rate lock', () => {
  const as = (role: string, uid = `${role}-m1`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'clients/c1'), { name: 'Cedar Lodge', rev: 1 })
      await setDoc(doc(db, 'sites/s1'), { clientId: 'c1', name: 'Cedar Lodge', rev: 1 })
      await setDoc(doc(db, 'sites/s1/private/access'), { doorCode: '4829#', alarmCode: '9911' })
      await setDoc(doc(db, 'staff/brenda'), {
        firstName: 'Brenda',
        role: 'lead',
        currentHourlyRateCents: 2100,
        payRateHistory: [{ effectiveFrom: '2026-01-01', hourlyRateCents: 2100 }],
      })
    })
  })

  it('allows office (owner & manager) to read clients, sites, and private/access, but blocks all client writes', async () => {
    for (const role of ['owner', 'manager']) {
      const db = as(role)
      await assertSucceeds(getDoc(doc(db, 'clients/c1')))
      await assertSucceeds(getDoc(doc(db, 'sites/s1')))
      await assertSucceeds(getDoc(doc(db, 'sites/s1/private/access')))
      await assertFails(setDoc(doc(db, 'clients/c2'), { name: 'Direct' }))
      await assertFails(updateDoc(doc(db, 'sites/s1'), { name: 'Hacked' }))
      await assertFails(setDoc(doc(db, 'sites/s1/private/access'), { doorCode: '0000' }))
    }
  })

  it('denies non-office roles from reading or writing clients, sites, and private/access', async () => {
    const contexts = [
      testEnv.unauthenticatedContext().firestore(),
      as('customer'),
      as('staff'),
      as('supervisor'),
      as('admin'),
    ]
    for (const db of contexts) {
      await assertFails(getDoc(doc(db, 'clients/c1')))
      await assertFails(getDoc(doc(db, 'sites/s1')))
      await assertFails(getDoc(doc(db, 'sites/s1/private/access')))
      await assertFails(setDoc(doc(db, 'clients/c2'), { name: 'Hacked' }))
    }
  })

  it('blocks direct client writes to staff.payRateHistory and currentHourlyRateCents even for owner & manager', async () => {
    for (const role of ['owner', 'manager']) {
      const db = as(role)
      await assertFails(
        updateDoc(doc(db, 'staff/brenda'), {
          currentHourlyRateCents: 9999,
          ...stampFor(`${role}@freshnest.test`, 'admin'),
        }),
      )
      await assertFails(
        updateDoc(doc(db, 'staff/brenda'), {
          payRateHistory: [{ effectiveFrom: '2026-12-21', hourlyRateCents: 9999 }],
          ...stampFor(`${role}@freshnest.test`, 'admin'),
        }),
      )
    }
  })
})

describe('Wave B1a (P3-E57 PR 1): pwaHandoffCodes & announcements + acks', () => {
  const as = (role: string, uid = `${role}-b1a`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'pwaHandoffCodes/hash1'), { uid: 'staff-1', expiresAtMs: Date.now() + 300000 })
      await setDoc(doc(db, 'announcements/ann-1'), { titleEn: 'Hello', bodyEn: 'World', priority: 'important', audience: 'all' })
      await setDoc(doc(db, 'announcements/ann-1/acks/staff-1'), { uid: 'staff-1', staffName: 'Brenda', acknowledgedAt: new Date() })
    })
  })

  it('denies all client reads and writes on pwaHandoffCodes for every role', async () => {
    for (const db of [testEnv.unauthenticatedContext().firestore(), as('staff'), as('manager'), as('owner')]) {
      await assertFails(getDoc(doc(db, 'pwaHandoffCodes/hash1')))
      await assertFails(setDoc(doc(db, 'pwaHandoffCodes/hash2'), { uid: 'x' }))
    }
  })

  it('allows office, staff, and contractors to read announcements, blocks client writes, and restricts acks to own append-only create', async () => {
    for (const role of ['owner', 'manager', 'staff', 'supervisor', 'contractor']) {
      await assertSucceeds(getDoc(doc(as(role), 'announcements/ann-1')))
      await assertFails(setDoc(doc(as(role), 'announcements/ann-2'), { titleEn: 'Hack' }))
    }
    await assertFails(getDoc(doc(as('customer'), 'announcements/ann-1')))
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'announcements/ann-1')))

    // Staff can create own ack once, cannot spoof another uid, cannot edit or delete ack
    const brendaDb = as('staff', 'staff-2', 'brenda@freshnest.test')
    await assertSucceeds(
      setDoc(doc(brendaDb, 'announcements/ann-1/acks/staff-2'), {
        uid: 'staff-2',
        staffName: 'Brenda Côté',
        acknowledgedAt: serverTimestamp(),
      }),
    )
    await assertFails(
      setDoc(doc(brendaDb, 'announcements/ann-1/acks/staff-3'), {
        uid: 'staff-3',
        staffName: 'Other',
        acknowledgedAt: serverTimestamp(),
      }),
    )
    await assertFails(updateDoc(doc(brendaDb, 'announcements/ann-1/acks/staff-2'), { staffName: 'Edited' }))
    await assertFails(deleteDoc(doc(brendaDb, 'announcements/ann-1/acks/staff-2')))

    // Office can read all acks; staff cannot read someone else's ack
    await assertSucceeds(getDoc(doc(as('owner'), 'announcements/ann-1/acks/staff-1')))
    await assertFails(getDoc(doc(brendaDb, 'announcements/ann-1/acks/staff-1')))
  })
})

describe('Wave B1b-1 (P3-E58 PR 1): timeEvents & visitPhotos', () => {
  const as = (role: string, uid = `${role}-b1b`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'timeEvents/staff-1_ev1'), {
        uid: 'staff-1',
        visitKey: 'camelo:shift-1',
        eventType: 'arrive',
      })
      await setDoc(doc(db, 'visitPhotos/photo-1'), {
        photoId: 'photo-1',
        visitKey: 'camelo:shift-1',
        uid: 'staff-1',
        staffName: 'Brenda',
        category: 'before',
        storagePath: 'visitPhotos/camelo:shift-1/staff-1/photo-1.jpg',
        capturedAtMs: Date.now(),
        uploadedAt: new Date(),
      })
    })
  })

  it('allows office and own staff to read timeEvents, blocks all client writes', async () => {
    const brendaDb = as('staff', 'staff-1', 'brenda@freshnest.test')
    const mikeDb = as('staff', 'staff-2', 'mike@freshnest.test')
    await assertSucceeds(getDoc(doc(brendaDb, 'timeEvents/staff-1_ev1')))
    await assertSucceeds(getDoc(doc(as('owner'), 'timeEvents/staff-1_ev1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'timeEvents/staff-1_ev1')))
    await assertFails(getDoc(doc(mikeDb, 'timeEvents/staff-1_ev1')))
    await assertFails(getDoc(doc(as('customer'), 'timeEvents/staff-1_ev1')))

    for (const db of [brendaDb, as('owner'), as('manager')]) {
      await assertFails(setDoc(doc(db, 'timeEvents/staff-1_ev2'), { uid: 'staff-1', eventType: 'depart' }))
    }
  })

  it('allows staff to create own visitPhotos metadata and blocks spoofing/edits by staff', async () => {
    const brendaDb = as('staff', 'staff-1', 'brenda@freshnest.test')
    const mikeDb = as('staff', 'staff-2', 'mike@freshnest.test')

    await assertSucceeds(getDoc(doc(brendaDb, 'visitPhotos/photo-1')))
    await assertSucceeds(getDoc(doc(as('owner'), 'visitPhotos/photo-1')))
    await assertFails(getDoc(doc(mikeDb, 'visitPhotos/photo-1')))

    await assertSucceeds(
      setDoc(doc(brendaDb, 'visitPhotos/photo-2'), {
        photoId: 'photo-2',
        visitKey: 'camelo:shift-1',
        uid: 'staff-1',
        staffName: 'Brenda Côté',
        category: 'after',
        caption: 'Kitchen done',
        storagePath: 'visitPhotos/camelo:shift-1/staff-1/photo-2.jpg',
        capturedAtMs: Date.now(),
        uploadedAt: serverTimestamp(),
      }),
    )

    // Cannot spoof another uid or path
    await assertFails(
      setDoc(doc(brendaDb, 'visitPhotos/photo-3'), {
        photoId: 'photo-3',
        visitKey: 'camelo:shift-1',
        uid: 'staff-2',
        staffName: 'Mike',
        category: 'after',
        storagePath: 'visitPhotos/camelo:shift-1/staff-2/photo-3.jpg',
        capturedAtMs: Date.now(),
        uploadedAt: serverTimestamp(),
      }),
    )
    // Staff cannot update or delete; office can delete
    await assertFails(updateDoc(doc(brendaDb, 'visitPhotos/photo-1'), { caption: 'Edited' }))
    await assertFails(deleteDoc(doc(brendaDb, 'visitPhotos/photo-1')))
    await assertSucceeds(deleteDoc(doc(as('owner'), 'visitPhotos/photo-1')))
  })
})

describe('Wave B1b-2 (P3-E59 PR 1): timeOffRequests, timesheets & notificationDeliveries', () => {
  const as = (role: string, uid = `${role}-b1b2`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'timeOffRequests/req-1'), { uid: 'staff-1', status: 'pending' })
      await setDoc(doc(db, 'timesheets/staff-1_camelo_s1'), { uid: 'staff-1', status: 'submitted' })
      await setDoc(doc(db, 'notificationDeliveries/del-1'), { channel: 'sms', status: 'failed' })
    })
  })

  it('scopes reads on timeOffRequests & timesheets to office + own uid, notificationDeliveries to office only, and blocks all client writes', async () => {
    const sylvieDb = as('staff', 'staff-1', 'sylvie@freshnest.test')
    const mikeDb = as('staff', 'staff-2', 'mike@freshnest.test')

    await assertSucceeds(getDoc(doc(sylvieDb, 'timeOffRequests/req-1')))
    await assertSucceeds(getDoc(doc(as('owner'), 'timeOffRequests/req-1')))
    await assertFails(getDoc(doc(mikeDb, 'timeOffRequests/req-1')))

    await assertSucceeds(getDoc(doc(sylvieDb, 'timesheets/staff-1_camelo_s1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'timesheets/staff-1_camelo_s1')))
    await assertFails(getDoc(doc(mikeDb, 'timesheets/staff-1_camelo_s1')))

    await assertSucceeds(getDoc(doc(as('owner'), 'notificationDeliveries/del-1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'notificationDeliveries/del-1')))
    await assertFails(getDoc(doc(sylvieDb, 'notificationDeliveries/del-1')))

    for (const db of [sylvieDb, as('owner'), as('manager')]) {
      await assertFails(setDoc(doc(db, 'timeOffRequests/req-2'), { uid: 'staff-1' }))
      await assertFails(setDoc(doc(db, 'timesheets/sheet-2'), { uid: 'staff-1' }))
      await assertFails(setDoc(doc(db, 'notificationDeliveries/del-2'), { status: 'sent' }))
    }
  })
})

describe('Wave B2a (P3-E60 PR 1): visits & series', () => {
  const as = (role: string, uid = `${role}-b2a`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'visits/visit-1'), {
        siteName: 'Maison Lafleur',
        assignedUids: ['staff-1'],
        status: 'published',
      })
      await setDoc(doc(db, 'series/series-1'), {
        siteName: 'Maison Lafleur',
        cadence: 'biweekly',
        status: 'active',
      })
    })
  })

  it('allows office and assigned cleaners to read visits, office-only read on series, and blocks all client writes', async () => {
    const brendaDb = as('staff', 'staff-1', 'brenda@freshnest.test')
    const mikeDb = as('staff', 'staff-2', 'mike@freshnest.test')

    await assertSucceeds(getDoc(doc(brendaDb, 'visits/visit-1')))
    await assertSucceeds(getDoc(doc(as('owner'), 'visits/visit-1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'visits/visit-1')))
    await assertFails(getDoc(doc(mikeDb, 'visits/visit-1')))

    await assertSucceeds(getDoc(doc(as('owner'), 'series/series-1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'series/series-1')))
    await assertFails(getDoc(doc(brendaDb, 'series/series-1')))

    for (const db of [brendaDb, as('owner'), as('manager')]) {
      await assertFails(setDoc(doc(db, 'visits/visit-2'), { siteName: 'Hack' }))
      await assertFails(setDoc(doc(db, 'series/series-2'), { siteName: 'Hack' }))
    }
  })
})

describe('Wave B2b (P3-E61 PR 1): scheduleSettings/writeThrough', () => {
  const as = (role: string, uid = `${role}-b2b`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'scheduleSettings/writeThrough'), {
        mode: 'off',
        updatedBy: 'lauren@freshnestco.ca',
      })
    })
  })

  it('allows office read on scheduleSettings/writeThrough, denies staff/public, and blocks all client writes', async () => {
    await assertSucceeds(getDoc(doc(as('owner'), 'scheduleSettings/writeThrough')))
    await assertSucceeds(getDoc(doc(as('manager'), 'scheduleSettings/writeThrough')))
    await assertFails(getDoc(doc(as('staff'), 'scheduleSettings/writeThrough')))
    await assertFails(getDoc(doc(as('customer'), 'scheduleSettings/writeThrough')))
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'scheduleSettings/writeThrough')))

    for (const db of [as('owner'), as('manager'), as('staff')]) {
      await assertFails(setDoc(doc(db, 'scheduleSettings/writeThrough'), { mode: 'live' }))
      await assertFails(updateDoc(doc(db, 'scheduleSettings/writeThrough'), { mode: 'live' }))
    }
  })
})

describe('P3-E62: shiftCascades collection', () => {
  const as = (role: string, uid = `${role}-e62`, email = `${role}@freshnest.test`) =>
    testEnv.authenticatedContext(uid, { role, email }).firestore()

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'shiftCascades/cascade-1'), {
        dateYmd: '2026-12-28',
        sourceVisitId: 'v1',
        status: 'pending_undo',
      })
    })
  })

  it('allows office read on shiftCascades, denies staff/public, and blocks all client writes', async () => {
    await assertSucceeds(getDoc(doc(as('owner'), 'shiftCascades/cascade-1')))
    await assertSucceeds(getDoc(doc(as('manager'), 'shiftCascades/cascade-1')))
    await assertFails(getDoc(doc(as('staff'), 'shiftCascades/cascade-1')))
    await assertFails(getDoc(doc(as('customer'), 'shiftCascades/cascade-1')))
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'shiftCascades/cascade-1')))

    for (const db of [as('owner'), as('manager'), as('staff')]) {
      await assertFails(setDoc(doc(db, 'shiftCascades/cascade-2'), { status: 'applied' }))
      await assertFails(updateDoc(doc(db, 'shiftCascades/cascade-1'), { status: 'undone' }))
    }
  })
})
