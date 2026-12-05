import { deleteDoc, doc, onSnapshot, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage'
import {
  changeStamp,
  galleryCaption,
  galleryPairsCollection,
  sortGalleryPairs,
  type GalleryPair,
  type GalleryPairDetails,
  type GalleryPhotoSlot,
} from '@freshnest/shared'
import { getOpsAuth, getOpsDb, getOpsStorage, isFirebaseConfigured } from './firebase'

export { galleryCaption, sortGalleryPairs, type GalleryPairDetails, type GalleryPhotoSlot }

const adminStamp = () => changeStamp(isFirebaseConfigured ? getOpsAuth().currentUser?.email : undefined, 'admin')

export function subscribeToAllGalleryPairs(
  isAuthorized: boolean,
  callback: (pairs: GalleryPair[]) => void,
  onError: (err: Error) => void,
): () => void {
  if (!isAuthorized || !isFirebaseConfigured) return () => {}
  return onSnapshot(
    galleryPairsCollection(getOpsDb()),
    (snapshot) => callback(sortGalleryPairs(snapshot.docs.map((d) => d.data()))),
    onError,
  )
}

async function uploadGalleryPhoto(pairId: string, slot: GalleryPhotoSlot, blob: Blob) {
  const path = `gallery/${pairId}/${slot}-${Date.now()}.jpg`
  const storageRef = ref(getOpsStorage(), path)
  await uploadBytes(storageRef, blob, { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000' })
  return { path, url: await getDownloadURL(storageRef) }
}

async function deleteGalleryPhoto(path: string): Promise<void> {
  try {
    await deleteObject(ref(getOpsStorage(), path))
  } catch (err) {
    console.error(`Failed to delete gallery photo ${path}:`, err)
  }
}

export async function createGalleryPair(
  details: GalleryPairDetails,
  before: Blob,
  after: Blob,
  adminUid: string,
  order: number,
): Promise<string> {
  const docRef = doc(galleryPairsCollection(getOpsDb()))
  const [beforePhoto, afterPhoto] = await Promise.all([
    uploadGalleryPhoto(docRef.id, 'before', before),
    uploadGalleryPhoto(docRef.id, 'after', after),
  ])
  const now = new Date()
  await setDoc(docRef, {
    ...details,
    beforePath: beforePhoto.path,
    beforeUrl: beforePhoto.url,
    afterPath: afterPhoto.path,
    afterUrl: afterPhoto.url,
    published: false,
    featured: false,
    order,
    createdAt: now,
    updatedAt: now,
    createdBy: adminUid,
    lastChange: adminStamp(),
  })
  return docRef.id
}

export async function updateGalleryPair(
  pair: GalleryPair,
  details: GalleryPairDetails,
  photos: { before?: Blob; after?: Blob },
): Promise<void> {
  const patch: Partial<GalleryPair> = { ...details, updatedAt: new Date(), lastChange: adminStamp() }
  const replaced: string[] = []
  if (photos.before) {
    const photo = await uploadGalleryPhoto(pair.id!, 'before', photos.before)
    patch.beforePath = photo.path
    patch.beforeUrl = photo.url
    replaced.push(pair.beforePath)
  }
  if (photos.after) {
    const photo = await uploadGalleryPhoto(pair.id!, 'after', photos.after)
    patch.afterPath = photo.path
    patch.afterUrl = photo.url
    replaced.push(pair.afterPath)
  }
  await updateDoc(doc(galleryPairsCollection(getOpsDb()), pair.id), patch)
  await Promise.all(replaced.map(deleteGalleryPhoto))
}

export async function setGalleryPairFlag(
  pairId: string,
  flag: 'published' | 'featured',
  value: boolean,
): Promise<void> {
  await updateDoc(doc(galleryPairsCollection(getOpsDb()), pairId), {
    [flag]: value,
    updatedAt: new Date(),
    lastChange: adminStamp(),
  })
}

export async function swapGalleryPairOrder(a: GalleryPair, b: GalleryPair): Promise<void> {
  const db = getOpsDb()
  const batch = writeBatch(db)
  const now = new Date()
  batch.update(doc(galleryPairsCollection(db), a.id), { order: b.order, updatedAt: now, lastChange: adminStamp() })
  batch.update(doc(galleryPairsCollection(db), b.id), { order: a.order, updatedAt: now, lastChange: adminStamp() })
  await batch.commit()
}

export async function deleteGalleryPair(pair: GalleryPair): Promise<void> {
  const db = getOpsDb()
  await updateDoc(doc(galleryPairsCollection(db), pair.id), { lastChange: adminStamp() })
  await deleteDoc(doc(galleryPairsCollection(db), pair.id))
  await Promise.all([deleteGalleryPhoto(pair.beforePath), deleteGalleryPhoto(pair.afterPath)])
}
