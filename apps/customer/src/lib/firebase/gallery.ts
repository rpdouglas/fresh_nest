import { getDocs, query, where } from 'firebase/firestore'
import {
  galleryCaption,
  galleryPairsCollection,
  sortGalleryPairs,
  type GalleryPair,
  type GalleryPairDetails,
  type GalleryPhotoSlot,
} from '@freshnest/shared'
import { db } from '@/lib/firebase/firebase'

export { galleryCaption, sortGalleryPairs, type GalleryPairDetails, type GalleryPhotoSlot }

// Public read — sorted in the browser so no composite index (published + order) is needed.
export async function fetchPublishedGalleryPairs(): Promise<GalleryPair[]> {
  const snapshot = await getDocs(query(galleryPairsCollection(db), where('published', '==', true)))
  return sortGalleryPairs(snapshot.docs.map((d) => d.data()))
}
