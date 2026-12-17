// Browser-side image handling: resize + compress before upload (PDF 8) and fixed-ratio
// cropping for ad slots (PDF 10). Canvas is native, so no image library is needed.
import { api } from './api'

/** Source rectangle for a crop of `ratio` (w/h) from a w×h image. zoom ≥ 1; x/y in 0..1 pick the position. */
export function cropRect(w: number, h: number, ratio: number, zoom = 1, x = 0.5, y = 0.5) {
  let cw = w
  let ch = w / ratio
  if (ch > h) { ch = h; cw = h * ratio }
  cw /= zoom
  ch /= zoom
  return { sx: (w - cw) * x, sy: (h - ch) * y, sw: cw, sh: ch }
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('This file is not an image the browser can read.'))
    img.src = src
  })
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode image.'))), 'image/jpeg', quality))

/** Shrink to fit maxSide and re-encode as JPEG ~0.8. Keeps the menu fast on campus Wi-Fi. */
export async function compressImage(file: File, maxSide = 1200, quality = 0.8): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) })
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return await toBlob(canvas, quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Draw the crop at exactly outW×outH (the slot's size) and encode. */
export async function cropImage(img: HTMLImageElement, outW: number, outH: number, zoom: number, x: number, y: number): Promise<Blob> {
  const r = cropRect(img.naturalWidth, img.naturalHeight, outW / outH, zoom, x, y)
  const canvas = Object.assign(document.createElement('canvas'), { width: outW, height: outH })
  canvas.getContext('2d')!.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, outW, outH)
  return toBlob(canvas, 0.85)
}

export async function uploadBlob(blob: Blob, name = 'image.jpg'): Promise<string> {
  const fd = new FormData()
  fd.append('file', blob, name)
  return (await api<{ url: string }>('/admin/uploads', { method: 'POST', body: fd })).url
}

/** Form file field → centre crop at exactly w×h → upload → URL; undefined when no file was picked. */
export async function uploadCroppedImage(file: FormDataEntryValue | boolean | undefined, w: number, h: number): Promise<string | undefined> {
  if (!(file instanceof File) || file.size === 0) return undefined
  if (!file.type.startsWith('image/')) throw new Error('Pick an image file (JPG, PNG or WebP).')
  const url = URL.createObjectURL(file)
  try {
    return await uploadBlob(await cropImage(await loadImage(url), w, h, 1, 0.5, 0.5), file.name.replace(/\.\w+$/, '.jpg'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Form file field → compressed upload → URL; undefined when no file was picked. */
export async function uploadImage(file: FormDataEntryValue | boolean | undefined, maxSide = 1200): Promise<string | undefined> {
  if (!(file instanceof File) || file.size === 0) return undefined
  if (!file.type.startsWith('image/')) throw new Error('Pick an image file (JPG, PNG or WebP).')
  return uploadBlob(await compressImage(file, maxSide), file.name.replace(/\.\w+$/, '.jpg'))
}
