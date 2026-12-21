import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing'
import { readFileSync } from 'fs'
import path from 'path'
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest'

// storage.rules — crew job photos (P11 Brenda photo proof) and the admin gallery (P3-E32).
// Runs against the Storage emulator via `npm run test:rules`.

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'freshnest-aa51e',
    storage: {
      rules: readFileSync(path.resolve(__dirname, '../../..', 'storage.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  })
})

afterAll(async () => {
  await testEnv.cleanup()
})

beforeEach(async () => {
  await testEnv.clearStorage()
})

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const photo = (staffId: string, photoId = 'p1', jobId = 'job1') => `jobs/${jobId}/photos/${staffId}/${photoId}`

const staff = (uid: string, role = 'staff') => testEnv.authenticatedContext(uid, { role }).storage()
type Storage = ReturnType<typeof staff>

// UploadTask is thenable but not a Promise; wrap it so the assert helpers accept it.
const upload = (storage: Storage, filePath: string, data = JPEG, contentType = 'image/jpeg') =>
  Promise.resolve(storage.ref(filePath).put(data, { contentType }))

async function seed(filePath: string) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.storage().ref(filePath).put(JPEG, { contentType: 'image/jpeg' })
  })
}

describe('crew job photos', () => {
  it('a staff member can upload a photo into their own folder', async () => {
    await assertSucceeds(upload(staff('brenda'), photo('brenda'), JPEG, 'image/jpeg'))
  })

  it('supervisors and admins can upload into their own folder too', async () => {
    await assertSucceeds(upload(staff('sam', 'supervisor'), photo('sam'), JPEG, 'image/jpeg'))
    await assertSucceeds(upload(staff('lauren', 'owner'), photo('lauren'), JPEG, 'image/jpeg'))
  })

  it("nobody can upload into another person's folder", async () => {
    await assertFails(upload(staff('brenda'), photo('carla'), JPEG, 'image/jpeg'))
  })

  it('customers and signed-out users cannot upload', async () => {
    await assertFails(upload(staff('diane', 'customer'), photo('diane'), JPEG, 'image/jpeg'))
    await assertFails(upload(testEnv.unauthenticatedContext().storage(), photo('anon'), JPEG, 'image/jpeg'))
  })

  it('only images, under 15 MB', async () => {
    await assertFails(upload(staff('brenda'), photo('brenda', 'doc'), JPEG, 'application/pdf'))
    const big = new Uint8Array(15 * 1024 * 1024)
    await assertFails(upload(staff('brenda'), photo('brenda', 'big'), big, 'image/jpeg'))
  })

  it('photo evidence cannot be overwritten or deleted from a phone', async () => {
    await seed(photo('brenda'))
    await assertFails(upload(staff('brenda'), photo('brenda'), JPEG, 'image/jpeg'))
    await assertFails(staff('brenda').ref(photo('brenda')).delete())
  })

  it('the uploader and admins can read; other staff cannot', async () => {
    await seed(photo('brenda'))
    await assertSucceeds(staff('brenda').ref(photo('brenda')).getMetadata())
    await assertSucceeds(staff('lauren', 'owner').ref(photo('brenda')).getMetadata())
    await assertFails(staff('carla').ref(photo('brenda')).getMetadata())
    await assertFails(testEnv.unauthenticatedContext().storage().ref(photo('brenda')).getMetadata())
  })

  it('the old flat path (jobs/{jobId}/photos/{photoId}) stays closed', async () => {
    await assertFails(upload(staff('brenda'), 'jobs/job1/photos/p1', JPEG, 'image/jpeg'))
  })
})

describe('gallery (P3-E32, unchanged)', () => {
  it('admins can upload JPEGs under 1 MB; staff cannot', async () => {
    await assertSucceeds(upload(staff('lauren', 'owner'), 'gallery/pair1/before.jpg', JPEG, 'image/jpeg'))
    await assertFails(upload(staff('brenda'), 'gallery/pair1/before.jpg', JPEG, 'image/jpeg'))
  })
})

describe('office roles (P3-E35)', () => {
  it('owners and managers manage the gallery and read crew photos; supervisors do not manage the gallery', async () => {
    await seed(photo('brenda'))
    for (const role of ['owner', 'manager']) {
      await assertSucceeds(upload(staff(`${role}-1`, role), `gallery/pair-${role}/after.jpg`, JPEG, 'image/jpeg'))
      await assertSucceeds(staff(`${role}-1`, role).ref(photo('brenda')).getMetadata())
    }
    await assertFails(upload(staff('sam', 'supervisor'), 'gallery/pair-s/after.jpg', JPEG, 'image/jpeg'))
  })

  it('the legacy admin claim is refused (P3-E35 cleanup)', async () => {
    await seed(photo('brenda'))
    await assertFails(upload(staff('old-1', 'admin'), 'gallery/pair-a/after.jpg', JPEG, 'image/jpeg'))
    await assertFails(staff('old-1', 'admin').ref(photo('brenda')).getMetadata())
    await assertFails(upload(staff('old-1', 'admin'), photo('old-1'), JPEG, 'image/jpeg'))
  })
})

describe('client e-agreement PDFs (P3-E39, ADR-021)', () => {
  const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])

  async function seedPdf(filePath: string) {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.storage().ref(filePath).put(PDF, { contentType: 'application/pdf' })
    })
  }

  it('allows owner and manager to read signed PDFs in prod and dev paths, and blocks all client writes', async () => {
    for (const filePath of ['agreements/agr-1/signed.pdf', 'agreements-dev/agr-1/signed.pdf']) {
      await seedPdf(filePath)
      for (const role of ['owner', 'manager']) {
        await assertSucceeds(staff(`${role}-1`, role).ref(filePath).getMetadata())
        await assertFails(upload(staff(`${role}-1`, role), filePath, PDF, 'application/pdf'))
        await assertFails(staff(`${role}-1`, role).ref(filePath).delete())
      }
    }
  })

  it('blocks signed-out users, customers, staff, supervisors, and legacy admin from reading or writing agreement PDFs', async () => {
    const filePath = 'agreements/agr-1/signed.pdf'
    await seedPdf(filePath)
    const denied = [
      testEnv.unauthenticatedContext().storage(),
      staff('c1', 'customer'),
      staff('b1', 'staff'),
      staff('s1', 'supervisor'),
      staff('a1', 'admin'),
    ]
    for (const s of denied) {
      await assertFails(s.ref(filePath).getMetadata())
      await assertFails(upload(s, filePath, PDF, 'application/pdf'))
    }
  })
})

describe('ops visit photos defense-in-depth (P3-E41, ADR-022)', () => {
  it('blocks all client reads, writes, and deletes under visits/ for every role including owner and manager', async () => {
    const filePath = 'visits/shift-1/before-1.jpg'
    await seed(filePath)
    const allContexts = [
      testEnv.unauthenticatedContext().storage(),
      staff('c1', 'customer'),
      staff('b1', 'staff'),
      staff('s1', 'supervisor'),
      staff('a1', 'admin'),
      staff('m1', 'manager'),
      staff('o1', 'owner'),
    ]
    for (const s of allContexts) {
      await assertFails(s.ref(filePath).getMetadata())
      await assertFails(upload(s, filePath, JPEG, 'image/jpeg'))
      await assertFails(s.ref(filePath).delete())
    }
  })
})

describe('P3-E58 visitPhotos (EXIF-stripped cleaner visit photos)', () => {
  it('allows staff/contractor create-only in own uid folder, office reads all, denies other staff', async () => {
    const ownPath = 'visitPhotos/camelo_shift-1/brenda-1/p1.jpg'
    await assertSucceeds(upload(staff('brenda-1', 'staff'), ownPath, JPEG, 'image/jpeg'))
    await assertSucceeds(staff('brenda-1', 'staff').ref(ownPath).getMetadata())
    await assertSucceeds(staff('lauren', 'owner').ref(ownPath).getMetadata())
    await assertSucceeds(staff('ryan', 'manager').ref(ownPath).getMetadata())

    // Another staff member cannot read or write Brenda's folder
    await assertFails(staff('mike-2', 'staff').ref(ownPath).getMetadata())
    await assertFails(upload(staff('mike-2', 'staff'), 'visitPhotos/camelo_shift-1/brenda-1/p2.jpg', JPEG, 'image/jpeg'))

    // Non-image rejected; staff cannot delete
    await assertFails(
      upload(staff('brenda-1', 'staff'), 'visitPhotos/camelo_shift-1/brenda-1/bad.pdf', new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'application/pdf'),
    )
    await assertFails(staff('brenda-1', 'staff').ref(ownPath).delete())
    await assertSucceeds(staff('lauren', 'owner').ref(ownPath).delete())
  })
})

describe('everything else stays closed', () => {
  it('denies reads and writes outside the matched paths', async () => {
    await assertFails(upload(staff('lauren', 'owner'), 'other/file.jpg', JPEG, 'image/jpeg'))
  })
})
