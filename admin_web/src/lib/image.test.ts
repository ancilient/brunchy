import { expect, test } from 'vitest'
import { cropRect } from './image'

test('cropRect keeps the slot ratio and stays inside the image', () => {
  // 16:7 banner from a 4000×3000 photo: full width, centred vertically.
  const r = cropRect(4000, 3000, 16 / 7)
  expect(r.sw / r.sh).toBeCloseTo(16 / 7)
  expect(r).toMatchObject({ sx: 0, sw: 4000 })
  expect(r.sy).toBeCloseTo((3000 - 1750) / 2)
  // 1:1 from a portrait image, zoomed 2× at the top-left corner.
  const s = cropRect(1000, 2000, 1, 2, 0, 0)
  expect(s).toEqual({ sx: 0, sy: 0, sw: 500, sh: 500 })
  // Bottom-right never leaves the image.
  const e = cropRect(1000, 2000, 1, 2, 1, 1)
  expect(e.sx + e.sw).toBe(1000)
  expect(e.sy + e.sh).toBe(2000)
})
