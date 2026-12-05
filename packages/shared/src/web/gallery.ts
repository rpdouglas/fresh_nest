import type { GalleryPair } from '../types/common'
import type { ServiceType } from '../types/booking'

export type GalleryPhotoSlot = 'before' | 'after'

export interface GalleryPairDetails {
  serviceKey: ServiceType
  captionEn: string
  captionFr: string
  consentConfirmed: boolean
}

export function sortGalleryPairs(pairs: GalleryPair[]): GalleryPair[] {
  return [...pairs].sort((a, b) => a.order - b.order)
}

/** Caption in the visitor's language. */
export function galleryCaption(pair: GalleryPair, language: string): string {
  return language.startsWith('fr') ? pair.captionFr : pair.captionEn
}
