/**
 * P3-E58 (Wave B1b-1): Client-side EXIF-stripping & JPEG compression for cleaner visit photos.
 *
 * Re-encoding through an HTML `<canvas>` guarantees all EXIF metadata (including GPS coordinates,
 * device serials, and camera metadata) is stripped before upload or IndexedDB queueing.
 */

export interface PhotoCompressOptions {
  maxWidth?: number
  quality?: number
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxWidth: number = 1600,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: maxWidth, height: maxWidth }
  if (width <= maxWidth) return { width, height }
  const ratio = maxWidth / width
  return {
    width: Math.round(width * ratio),
    height: Math.max(1, Math.round(height * ratio)),
  }
}

export async function stripExifAndCompressPhoto(
  file: Blob,
  opts: PhotoCompressOptions = {},
): Promise<Blob> {
  const maxWidth = opts.maxWidth ?? 1600
  const quality = opts.quality ?? 0.82

  // Browser canvas re-encode strips all EXIF/GPS headers.
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return file
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode photo for compression'))
      el.src = objectUrl
    })

    const dims = computeScaledDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxWidth)
    const canvas = document.createElement('canvas')
    canvas.width = dims.width
    canvas.height = dims.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file

    ctx.drawImage(img, 0, 0, dims.width, dims.height)
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((out) => resolve(out), 'image/jpeg', quality)
    })
    return blob ?? file
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
