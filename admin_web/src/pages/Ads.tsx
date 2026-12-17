import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { useCanteens } from '../components/Filters'
import { Badge, Empty, ErrorText, PageHeader, ReadOnlyNote } from '../components/ui'
import { api, del, patch, post, put, qs } from '../lib/api'
import { formatCount, formatINR, formatIST, formatPct, IST_OFFSET_MS } from '../lib/format'
import { cropImage, cropRect, loadImage, uploadBlob } from '../lib/image'
import type { Ad, AdSlot, Paged, ProductRow } from '../lib/types'

/** The cart page has one 16:7 featured banner and two 1:1 squares (PDF 10). */
const SLOTS: Record<AdSlot, { label: string; w: number; h: number }> = {
  featured: { label: 'Featured banner (16:7)', w: 1600, h: 700 },
  square1: { label: 'Square 1 (1:1)', w: 800, h: 800 },
  square2: { label: 'Square 2 (1:1)', w: 800, h: 800 },
}
const SLOT_IDS = Object.keys(SLOTS) as AdSlot[]
const toLocal = (iso: string | null | undefined) => (iso ? new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 16) : '')
const fromLocal = (v: string) => new Date(Date.parse(`${v}:00Z`) - IST_OFFSET_MS).toISOString()

export default function Ads() {
  const qc = useQueryClient()
  const { can } = useAuth()
  const canEdit = can('ads', 'edit')
  const q = useQuery({ queryKey: ['ads'], queryFn: () => api<Paged<Ad> & { fallback: Record<AdSlot, 'admob' | 'default'> }>('/admin/ads') })
  const [editing, setEditing] = useState<Partial<Ad> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ads = q.data?.items ?? []
  const canteens = useCanteens()
  const products = useQuery({ queryKey: ['products', 'all'], queryFn: () => api<Paged<ProductRow>>(`/admin/products${qs({ pageSize: 500, approvalStatus: 'published' })}`) })
  const target = (a: Ad) => a.linkType === 'url' ? a.linkTarget
    : a.linkType === 'canteen' ? canteens.data?.items.find((c) => String(c.id) === a.linkTarget)?.name ?? `canteen #${a.linkTarget}`
      : products.data?.items.find((p) => String(p.id) === a.linkTarget)?.name ?? `item #${a.linkTarget}`
  const done = () => qc.invalidateQueries({ queryKey: ['ads'] })

  const setFallback = async (slot: AdSlot, value: string) => {
    setError(null)
    try { await put('/admin/ads/fallback', { [slot]: value }); await done() } catch (e) { setError((e as Error).message) }
  }
  const remove = async (a: Ad) => {
    if (!window.confirm(`Delete the ad from ${a.advertiser}?`)) return
    setError(null)
    try { await del(`/admin/ads/${a.id}`); await done() } catch (e) { setError((e as Error).message) }
  }
  const live = (slot: AdSlot) => ads.find((a) => a.slot === slot && a.state === 'live')

  return (
    <div className="space-y-6">
      <PageHeader title="Ad slots" subtitle="Cart page: one large featured banner and two squares. Ads switch on and off by their schedule.">
        {canEdit && <button className="btn btn-primary" onClick={() => setEditing({ slot: 'featured', linkType: 'url', status: 'draft' })}><Plus size={16} /> New ad</button>}
      </PageHeader>
      <ReadOnlyNote show={!canEdit} what="ads" />
      <ErrorText error={error ? new Error(error) : q.error} />

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          {SLOT_IDS.map((slot) => {
            const list = ads.filter((a) => a.slot === slot)
            return (
              <section key={slot} className="card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold">{SLOTS[slot].label}</h2>
                  <label className="field flex-row items-center gap-2">
                    <span>When empty show</span>
                    <select value={q.data?.fallback[slot] ?? 'default'} disabled={!canEdit} onChange={(e) => setFallback(slot, e.target.value)}>
                      <option value="default">Default Brunchy banner</option>
                      <option value="admob">AdMob</option>
                    </select>
                  </label>
                </div>
                {list.length === 0 && <Empty>No ads booked for this slot.</Empty>}
                <ul className="divide-y divide-[var(--border)]">
                  {list.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-4 py-3">
                      <img src={a.imageUrl} alt={`${a.advertiser} ad`} className={`${slot === 'featured' ? 'h-14 w-32' : 'h-16 w-16'} rounded object-cover`} />
                      <div className="min-w-48 flex-1 text-sm">
                        <div className="font-medium">{a.advertiser} <Badge status={a.state} /></div>
                        <div className="text-xs text-[var(--muted)]">{formatIST(a.startAt)} → {formatIST(a.endAt)} · opens {a.linkType === 'product' ? 'food item' : a.linkType}: {target(a)}</div>
                        <div className="text-xs text-[var(--muted)]">Paid {formatINR(a.amountPaid)}{a.contractFrom && ` · contract ${a.contractFrom} to ${a.contractTo}`}</div>
                      </div>
                      <div className="grid grid-cols-3 gap-4 text-right text-sm tabular-nums">
                        <div><div className="text-xs text-[var(--muted)]">Impressions</div>{formatCount(a.impressions)}</div>
                        <div><div className="text-xs text-[var(--muted)]">Clicks</div>{formatCount(a.clicks)}</div>
                        <div><div className="text-xs text-[var(--muted)]">CTR</div>{formatPct(a.ctr)}</div>
                      </div>
                      {canEdit && (
                        <div className="flex gap-1">
                          <button className="btn btn-sm" onClick={() => setEditing(a)}>Edit</button>
                          <button className="btn btn-sm btn-danger" onClick={() => remove(a)}>Delete</button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
        <section className="card self-start">
          <h2 className="card-title">Cart page now</h2>
          <CartPreview featured={live('featured')?.imageUrl} sq1={live('square1')?.imageUrl} sq2={live('square2')?.imageUrl} fallback={q.data?.fallback} />
        </section>
      </div>
      {editing && <AdEditor ad={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void done() }} />}
    </div>
  )
}

function Fallback({ kind }: { kind?: 'admob' | 'default' }) {
  return <div className="grid h-full w-full place-items-center bg-[var(--hover)] text-[10px] text-[var(--muted)]">{kind === 'admob' ? 'AdMob' : 'Brunchy banner'}</div>
}

function CartPreview({ featured, sq1, sq2, fallback }: { featured?: string; sq1?: string; sq2?: string; fallback?: Record<AdSlot, 'admob' | 'default'> }) {
  return (
    <div className="mx-auto w-56 rounded-2xl border-4 border-[var(--text)] bg-[var(--surface)] p-2 text-[10px]">
      <div className="mb-1 font-semibold">Your cart</div>
      <div className="mb-2 space-y-1">{['Masala Dosa ×1', 'Filter Coffee ×2'].map((t) => <div key={t} className="rounded bg-[var(--hover)] px-1 py-0.5">{t}</div>)}</div>
      <div className="aspect-[16/7] overflow-hidden rounded">{featured ? <img src={featured} alt="Featured slot" className="h-full w-full object-cover" /> : <Fallback kind={fallback?.featured} />}</div>
      <div className="mt-1 grid grid-cols-2 gap-1">
        <div className="aspect-square overflow-hidden rounded">{sq1 ? <img src={sq1} alt="Square 1" className="h-full w-full object-cover" /> : <Fallback kind={fallback?.square1} />}</div>
        <div className="aspect-square overflow-hidden rounded">{sq2 ? <img src={sq2} alt="Square 2" className="h-full w-full object-cover" /> : <Fallback kind={fallback?.square2} />}</div>
      </div>
      <div className="mt-2 rounded bg-[var(--accent)] py-1 text-center text-[var(--on-accent)]">Pay ₹170</div>
    </div>
  )
}

/** Crop tool: the frame has the slot's exact ratio; zoom and move pick the area. Output is exactly the slot size. */
function Cropper({ img, slot, zoom, x, y }: { img: HTMLImageElement; slot: AdSlot; zoom: number; x: number; y: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { w, h } = SLOTS[slot]
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const r = cropRect(img.naturalWidth, img.naturalHeight, w / h, zoom, x, y)
    canvas.getContext('2d')!.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height)
  }, [img, w, h, zoom, x, y])
  return <canvas ref={ref} width={w / 4} height={h / 4} className="w-full rounded border border-[var(--border)]" aria-label="Cropped preview" />
}

function AdEditor({ ad, onClose, onSaved }: { ad: Partial<Ad>; onClose: () => void; onSaved: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null)
  const canteens = useCanteens()
  const products = useQuery({ queryKey: ['products', 'all'], queryFn: () => api<Paged<ProductRow>>(`/admin/products${qs({ pageSize: 500, approvalStatus: 'published' })}`) })
  const [slot, setSlot] = useState<AdSlot>(ad.slot ?? 'featured')
  const [linkType, setLinkType] = useState(ad.linkType ?? 'url')
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [x, setX] = useState(0.5)
  const [y, setY] = useState(0.5)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(ad.imageUrl)

  useEffect(() => { dlg.current?.showModal() }, [])
  useEffect(() => {
    // Re-render the preview of the crop whenever it changes.
    if (!img) return
    let cancelled = false
    cropImage(img, SLOTS[slot].w / 4, SLOTS[slot].h / 4, zoom, x, y).then((b) => { if (!cancelled) setPreviewUrl(URL.createObjectURL(b)) })
    return () => { cancelled = true }
  }, [img, slot, zoom, x, y])

  const pick = async (file: File | undefined) => {
    setError(null)
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Pick an image file.')
    const url = URL.createObjectURL(file)
    const image = await loadImage(url).catch((e: Error) => { setError(e.message); return null })
    if (!image) return
    const { w, h } = SLOTS[slot]
    if (image.naturalWidth < w / 2 || image.naturalHeight < h / 2) setError(`Image is small (${image.naturalWidth}×${image.naturalHeight}). Use at least ${w / 2}×${h / 2} for a sharp ${SLOTS[slot].label}.`)
    setImg(image); setZoom(1); setX(0.5); setY(0.5)
  }

  const save = async (form: HTMLFormElement, status: 'draft' | 'published') => {
    const fd = new FormData(form)
    setBusy(true); setError(null)
    try {
      let imageUrl = ad.imageUrl
      // A new image or a new slot ratio needs a fresh crop at the slot's exact size.
      if (img) imageUrl = await uploadBlob(await cropImage(img, SLOTS[slot].w, SLOTS[slot].h, zoom, x, y), `ad-${slot}.jpg`)
      else if (ad.slot && ad.slot !== slot && SLOTS[ad.slot].w / SLOTS[ad.slot].h !== SLOTS[slot].w / SLOTS[slot].h) throw new Error('This slot has a different ratio. Upload the image again to crop it.')
      if (!imageUrl) throw new Error('Upload an image.')
      if (fd.get('contractFrom') && fd.get('contractTo') && String(fd.get('contractTo')) < String(fd.get('contractFrom'))) throw new Error('Contract end must be on or after its start.')
      const body = {
        slot, imageUrl, linkType, linkTarget: String(fd.get('linkTarget') ?? ''), advertiser: String(fd.get('advertiser')),
        amountPaid: Number(fd.get('amountPaid') || 0), contractFrom: String(fd.get('contractFrom') || '') || null, contractTo: String(fd.get('contractTo') || '') || null,
        startAt: fromLocal(String(fd.get('startAt'))), endAt: fromLocal(String(fd.get('endAt'))), status,
      }
      if (ad.id) await patch(`/admin/ads/${ad.id}`, body)
      else await post('/admin/ads', body)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const formRef = useRef<HTMLFormElement>(null)
  const ratio = SLOTS[slot]

  return (
    <dialog ref={dlg} onClose={onClose} className="modal w-[min(56rem,calc(100vw-2rem))]" aria-labelledby="ad-title">
      <form ref={formRef} onSubmit={(e) => { e.preventDefault(); void save(e.currentTarget, 'published') }} className="space-y-4">
        <div className="flex items-start justify-between">
          <h2 id="ad-title" className="text-lg font-semibold">{ad.id ? `Edit ad · ${ad.advertiser}` : 'New ad'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <label className="field">
              <span>Slot *</span>
              <select value={slot} onChange={(e) => setSlot(e.target.value as AdSlot)}>
                {SLOT_IDS.map((s) => <option key={s} value={s}>{SLOTS[s].label}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Image * (cropped to {ratio.w}×{ratio.h})</span>
              <input type="file" accept="image/*" onChange={(e) => pick(e.target.files?.[0])} />
            </label>
            {img ? (
              <div className="space-y-2">
                <Cropper img={img} slot={slot} zoom={zoom} x={x} y={y} />
                <label className="field"><span>Zoom</span><input type="range" min={1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} /></label>
                <label className="field"><span>Move left / right</span><input type="range" min={0} max={1} step={0.01} value={x} onChange={(e) => setX(Number(e.target.value))} /></label>
                <label className="field"><span>Move up / down</span><input type="range" min={0} max={1} step={0.01} value={y} onChange={(e) => setY(Number(e.target.value))} /></label>
              </div>
            ) : ad.imageUrl && <img src={ad.imageUrl} alt="Current ad" className="w-full rounded" />}
          </div>
          <div className="space-y-3">
            <label className="field"><span>Advertiser name *</span><input name="advertiser" required defaultValue={ad.advertiser} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                <span>Opens</span>
                <select value={linkType} onChange={(e) => setLinkType(e.target.value as Ad['linkType'])}>
                  <option value="url">A web link</option><option value="canteen">A canteen</option><option value="product">A food item</option>
                </select>
              </label>
              {linkType === 'url' && <label className="field"><span>URL *</span><input key="url" name="linkTarget" type="url" required placeholder="https://" defaultValue={ad.linkType === 'url' ? ad.linkTarget : ''} /></label>}
              {linkType === 'canteen' && (
                <label className="field"><span>Canteen *</span>
                  <select key="canteen" name="linkTarget" required defaultValue={ad.linkType === 'canteen' ? ad.linkTarget : ''}>
                    {canteens.data?.items.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              )}
              {linkType === 'product' && (
                <label className="field"><span>Food item *</span>
                  <select key="product" name="linkTarget" required defaultValue={ad.linkType === 'product' ? ad.linkTarget : ''}>
                    {products.data?.items.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.stallName}</option>)}
                  </select>
                </label>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="field"><span>Show from (IST) *</span><input name="startAt" type="datetime-local" required defaultValue={toLocal(ad.startAt)} /></label>
              <label className="field"><span>Show until (IST) *</span><input name="endAt" type="datetime-local" required defaultValue={toLocal(ad.endAt)} /></label>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <label className="field"><span>Amount paid ₹</span><input name="amountPaid" type="number" min={0} step="1" defaultValue={ad.amountPaid ?? 0} /></label>
              <label className="field"><span>Contract from</span><input name="contractFrom" type="date" defaultValue={ad.contractFrom ?? ''} /></label>
              <label className="field"><span>Contract to</span><input name="contractTo" type="date" defaultValue={ad.contractTo ?? ''} /></label>
            </div>
            <p className="text-xs text-[var(--muted)]">The ad turns on and off by itself between these times. Two published ads cannot overlap in one slot.</p>
            {preview && (
              <div className="rounded-md border border-[var(--border)] p-3">
                <div className="mb-2 text-xs text-[var(--muted)]">Preview in the cart</div>
                <CartPreview featured={slot === 'featured' ? previewUrl : undefined} sq1={slot === 'square1' ? previewUrl : undefined} sq2={slot === 'square2' ? previewUrl : undefined} />
              </div>
            )}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn" onClick={() => setPreview((p) => !p)}>{preview ? 'Hide preview' : 'Preview'}</button>
          <button type="button" className="btn" disabled={busy} onClick={() => { if (formRef.current?.reportValidity()) void save(formRef.current, 'draft') }}>Save draft</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Publish'}</button>
        </div>
      </form>
    </dialog>
  )
}
