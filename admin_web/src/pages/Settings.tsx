import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createColumnHelper } from '@tanstack/react-table'
import { Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthContext'
import { DataTable } from '../components/DataTable'
import { ActionDialog, type ActionSpec, type Field } from '../components/Dialog'
import { Badge, ErrorText, PageHeader, ReadOnlyNote, Tabs, useTab } from '../components/ui'
import { api, patch, post } from '../lib/api'
import { formatINR, formatIST, IST_OFFSET_MS } from '../lib/format'
import { uploadCroppedImage } from '../lib/image'
import type { Coupon, Paged, Settings as SettingsData } from '../lib/types'

const TABS = ['fees', 'coupons', 'app', 'alerts'] as const
type NumKey = { [K in keyof SettingsData]: SettingsData[K] extends number ? K : never }[keyof SettingsData]
interface NumField { key: NumKey; label: string; hint: string; step?: string; max?: number }

const FEES: NumField[] = [
  { key: 'convenienceFeePct', label: 'Convenience fee (% of item total)', hint: 'Paid by the student, kept by Brunchy. 6% now; plan allows up to 10%.', step: '0.1', max: 25 },
  { key: 'canteenFeePerOrder', label: 'Canteen fee per order (₹)', hint: 'Flat fee per order, on top of the convenience fee. 0 = off.', step: '0.5' },
  { key: 'vendorCommissionPct', label: 'Vendor commission (%)', hint: 'Deducted from the vendor’s item total at settlement.', step: '0.1', max: 50 },
  { key: 'commissionGstPct', label: 'GST on commission (%)', hint: 'Charged on the Brunchy commission invoice and deducted from the payout with the commission. 18% now.', step: '0.1', max: 28 },
  { key: 'minOrderValue', label: 'Minimum order value (₹)', hint: 'Checkout is blocked below this. Canteens can set their own higher minimum.' },
]
const OFFERS: NumField[] = [
  { key: 'freeFeeOrders', label: 'First orders without convenience fee', hint: 'Default 2: a student’s 1st and 2nd paid orders are fee-free.' },
  { key: 'instagramFreeOrder', label: 'Order number free with Instagram follow', hint: 'Default 3: the 3rd order is fee-free if they follow Brunchy on Instagram. 0 = off.' },
]
const ALERTS: NumField[] = [
  { key: 'holdMinutes', label: 'Stock hold (minutes)', hint: 'How long checkout reserves stock before the order expires.' },
  { key: 'alertNewBillMinutes', label: 'Alert: order placed but not accepted for (min)', hint: 'Dashboard alert for a stuck order.' },
  { key: 'alertReadyBillMinutes', label: 'Alert: order ready, not picked up for (min)', hint: 'Dashboard alert when food waits for pickup.' },
  { key: 'alertPausedStallMinutes', label: 'Alert: stall paused for more than (min)', hint: 'During opening hours only.' },
  { key: 'alertPaymentFailurePct', label: 'Alert: payment failures above (%)', hint: 'Measured over the last 15 minutes.' },
  { key: 'alertVendorOfflineMinutes', label: 'Alert: vendor app offline for (min)', hint: 'Stall is open but its vendor app has not been seen.' },
  { key: 'adminIdleMinutes', label: 'Auto logout after idle (min)', hint: 'Panel accounts are signed out after this much inactivity.' },
]

/** What the apps show right now for the saved festival theme. */
function themeState(t: SettingsData['festivalTheme']) {
  const now = Date.now()
  if (!t.enabled) return 'off'
  if (t.startAt && Date.parse(t.startAt) > now) return 'scheduled'
  if (t.endAt && Date.parse(t.endAt) < now) return 'ended'
  return 'live now'
}

/** IST datetime-local ↔ ISO helpers. */
const toLocal = (iso: string | null) => (iso ? new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 16) : '')
const fromLocal = (v: FormDataEntryValue | null) => (v ? new Date(Date.parse(`${v}:00Z`) - IST_OFFSET_MS).toISOString() : null)

export default function Settings() {
  const [tab, setTab] = useTab(TABS)
  const { can } = useAuth()
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsData>('/admin/settings') })
  return (
    <>
      <PageHeader title="Fees & app settings" subtitle="Numbers and switches the apps read live. No app release needed. Changes are audited." />
      <ReadOnlyNote show={!can('settings', 'edit')} what="settings" />
      <Tabs tabs={[{ id: 'fees', label: 'Fees & offers' }, { id: 'coupons', label: 'Coupons' }, { id: 'app', label: 'App switches & theme' }, { id: 'alerts', label: 'Alerts & security' }]} value={tab} onChange={setTab} />
      <ErrorText error={q.error} />
      {q.data && tab === 'fees' && <FeesForm s={q.data} />}
      {tab === 'coupons' && <Coupons />}
      {q.data && tab === 'app' && <AppForm s={q.data} />}
      {q.data && tab === 'alerts' && <AlertsForm s={q.data} />}
    </>
  )
}

/** One settings form: collects fields, PATCHes, shows the result. */
function SettingsForm({ children, toBody, confirm }: { children: ReactNode; toBody: (fd: FormData) => Promise<Partial<SettingsData>> | Partial<SettingsData>; confirm?: (b: Partial<SettingsData>) => string | null }) {
  const qc = useQueryClient()
  const { can } = useAuth()
  const [msg, setMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setMsg(null); setError(null)
    try {
      const body = await toBody(new FormData(e.currentTarget))
      const warn = confirm?.(body)
      if (warn && !window.confirm(warn)) return
      await patch('/admin/settings', body)
      await qc.invalidateQueries()
      setMsg('Saved. The apps pick this up on their next refresh.')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <form onSubmit={submit} className="card max-w-3xl space-y-4">
      <fieldset disabled={!can('settings', 'edit')} className="space-y-4">{children}</fieldset>
      {msg && <p role="status" className="text-sm text-[var(--good)]">{msg}</p>}
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      {can('settings', 'edit') && <button className="btn btn-primary">Save</button>}
    </form>
  )
}

function Numbers({ fields, s }: { fields: NumField[]; s: SettingsData }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((n) => (
        <label key={n.key} className="field">
          <span>{n.label}</span>
          <input name={n.key} type="number" min={0} max={n.max} step={n.step ?? '1'} required defaultValue={String(s[n.key])} />
          <small>{n.hint}</small>
        </label>
      ))}
    </div>
  )
}
const numbers = (fields: NumField[], fd: FormData) => Object.fromEntries(fields.map((n) => [n.key, Number(fd.get(n.key))]))

function FeesForm({ s }: { s: SettingsData }) {
  const example = 150
  return (
    <SettingsForm
      toBody={(fd) => numbers([...FEES, ...OFFERS], fd)}
      confirm={(b) => (b.convenienceFeePct !== s.convenienceFeePct || b.vendorCommissionPct !== s.vendorCommissionPct
        ? `Change convenience fee ${s.convenienceFeePct}% → ${b.convenienceFeePct}% and commission ${s.vendorCommissionPct}% → ${b.vendorCommissionPct}%? This affects every new order.`
        : null)}
    >
      <h2 className="font-semibold">Fees</h2>
      <Numbers fields={FEES} s={s} />
      <p className="text-sm text-[var(--muted)]">
        Example on a {formatINR(example)} order today: convenience fee {formatINR((example * s.convenienceFeePct) / 100)}
        {s.canteenFeePerOrder > 0 && ` + canteen fee ${formatINR(s.canteenFeePerOrder)}`}, vendor commission {formatINR((example * s.vendorCommissionPct) / 100)}.
      </p>
      <h2 className="pt-2 font-semibold">Offer rules</h2>
      <Numbers fields={OFFERS} s={s} />
      <p className="text-sm text-[var(--muted)]">
        Today: orders 1–{s.freeFeeOrders} fee-free{s.instagramFreeOrder ? `, order ${s.instagramFreeOrder} fee-free with an Instagram follow` : ''}, then the default fee from order {Math.max(s.freeFeeOrders, s.instagramFreeOrder) + 1}.
      </p>
    </SettingsForm>
  )
}

function Switch({ name, label, hint, value, danger }: { name: string; label: string; hint: string; value: boolean; danger?: boolean }) {
  return (
    <label className={`flex items-start gap-3 rounded-md border p-3 ${danger ? 'border-[color-mix(in_srgb,var(--danger)_40%,var(--border))]' : 'border-[var(--border)]'}`}>
      <input type="checkbox" name={name} defaultChecked={value} className="mt-1" />
      <span><span className="text-sm font-medium">{label}</span><br /><small className="text-[var(--muted)]">{hint}</small></span>
    </label>
  )
}

function AppForm({ s }: { s: SettingsData }) {
  const t = s.festivalTheme
  return (
    <SettingsForm
      toBody={async (fd) => {
        const startAt = fromLocal(fd.get('themeStart'))
        const endAt = fromLocal(fd.get('themeEnd'))
        if (fd.has('themeEnabled') && (!startAt || !endAt)) throw new Error('Give the festival theme a start and an end.')
        if (startAt && endAt && Date.parse(endAt) <= Date.parse(startAt)) throw new Error('The festival theme must end after it starts.')
        // Same size as the featured ad banner: 1600×700 (16:7), centre crop.
        const bannerUrl = await uploadCroppedImage(fd.get('banner') ?? undefined, 1600, 700)
        return {
          maintenanceMode: fd.has('maintenanceMode'), orderingPaused: fd.has('orderingPaused'), forceUpdate: fd.has('forceUpdate'),
          minAppVersion: String(fd.get('minAppVersion')),
          festivalTheme: {
            enabled: fd.has('themeEnabled'), name: String(fd.get('themeName')), primaryColor: String(fd.get('themeColor')),
            bannerUrl: bannerUrl ?? t.bannerUrl, startAt, endAt,
          },
        }
      }}
      confirm={(b) => (b.maintenanceMode && !s.maintenanceMode ? 'Maintenance mode closes the student and vendor apps for everyone. Continue?' : null)}
    >
      <h2 className="font-semibold">Global switches</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Switch name="maintenanceMode" label="App off (maintenance)" hint="Student and vendor apps show a maintenance screen." value={s.maintenanceMode} danger />
        <Switch name="orderingPaused" label="Ordering paused" hint="Apps stay open for browsing, checkout is disabled." value={s.orderingPaused} danger />
        <Switch name="forceUpdate" label="Force update" hint="Apps older than the minimum version must update to continue." value={s.forceUpdate} />
        <label className="field">
          <span>Minimum app version</span>
          <input name="minAppVersion" required pattern="\d+\.\d+\.\d+" defaultValue={s.minAppVersion} />
          <small>Format 1.4.0.</small>
        </label>
      </div>
      <h2 className="pt-2 font-semibold">Festival theme</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Switch name="themeEnabled" label="Use the festival theme" hint="Applies only between the start and end below." value={t.enabled} />
        <label className="field"><span>Theme name</span><input name="themeName" defaultValue={t.name} required /></label>
        <label className="field"><span>Primary colour</span><input name="themeColor" type="color" defaultValue={t.primaryColor} /></label>
        <label className="field"><span>Banner image (cropped to 16:7 from the centre)</span><input name="banner" type="file" accept="image/*" />{t.bannerUrl && <img src={t.bannerUrl} alt="Current festival banner" className="mt-1 h-16 w-auto rounded" />}</label>
        <label className="field"><span>Start (IST)</span><input name="themeStart" type="datetime-local" defaultValue={toLocal(t.startAt)} /></label>
        <label className="field"><span>End (IST)</span><input name="themeEnd" type="datetime-local" defaultValue={toLocal(t.endAt)} /></label>
      </div>
      <div className="rounded-md p-3 text-sm" style={{ background: `color-mix(in srgb, ${t.primaryColor} 18%, var(--surface))`, borderLeft: `4px solid ${t.primaryColor}` }}>
        Saved theme: <strong>{t.name}</strong> · {themeState(t)}{t.enabled && ` · ${t.startAt ? formatIST(t.startAt) : 'now'} – ${t.endAt ? formatIST(t.endAt) : 'no end'}`}
      </div>
      <p className="text-xs text-[var(--muted)]">Delivery, Brunchy Pass, promotions and the cash booking fee are planned for later (PDF 11) and not built yet.</p>
    </SettingsForm>
  )
}

function AlertsForm({ s }: { s: SettingsData }) {
  return (
    <SettingsForm
      toBody={(fd) => ({
        ...numbers(ALERTS, fd),
        allowedEmailDomains: String(fd.get('allowedEmailDomains')).split(/[\s,]+/).map((d) => d.trim().replace(/^@/, '')).filter(Boolean),
      })}
    >
      <Numbers fields={ALERTS} s={s} />
      <label className="field">
        <span>Allowed student email domains</span>
        <input name="allowedEmailDomains" defaultValue={s.allowedEmailDomains.join(', ')} />
        <small>Comma separated. Only Google accounts on these domains can sign up in the student app.</small>
      </label>
    </SettingsForm>
  )
}

const cc = createColumnHelper<Coupon>()
const toLocalDate = (iso: string) => toLocal(iso)

function Coupons() {
  const qc = useQueryClient()
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api<SettingsData>('/admin/settings') })
  const { can } = useAuth()
  const canEdit = can('settings', 'edit')
  const q = useQuery({ queryKey: ['coupons'], queryFn: () => api<Paged<Coupon>>('/admin/coupons') })
  const [action, setAction] = useState<ActionSpec | null>(null)
  const done = () => qc.invalidateQueries({ queryKey: ['coupons'] })
  const fields = (x?: Coupon): Field[] => [
    ...(x ? [] : [{ name: 'code', label: 'Code', required: true, placeholder: 'WELCOME20' }]),
    { name: 'discountType', label: 'Discount', type: 'select', required: true, defaultValue: x?.discountType ?? 'pct', options: [{ value: 'pct', label: 'Percent off' }, { value: 'flat', label: 'Flat ₹ off' }] },
    { name: 'value', label: 'Value (% or ₹)', type: 'number', step: '0.5', min: 0, required: true, defaultValue: x?.value },
    { name: 'maxDiscount', label: 'Max discount ₹ (percent coupons)', type: 'number', min: 0, defaultValue: x?.maxDiscount ?? '' },
    { name: 'minOrder', label: 'Minimum order ₹', type: 'number', min: 0, defaultValue: x?.minOrder ?? settings.data?.minOrderValue },
    { name: 'maxUses', label: 'Total uses limit (0 = unlimited)', type: 'number', min: 0, defaultValue: x?.maxUses ?? 100 },
    { name: 'perUserLimit', label: 'Uses per student', type: 'number', min: 1, defaultValue: x?.perUserLimit ?? 1 },
    { name: 'expiresAt', label: 'Expires (IST)', type: 'datetime-local', required: true, defaultValue: x ? toLocalDate(x.expiresAt) : '' },
    { name: 'active', label: 'Active', type: 'checkbox', defaultValue: x?.active ?? true },
  ]
  const body = (v: Record<string, FormDataEntryValue | boolean>) => ({
    ...v, value: Number(v.value), maxDiscount: v.maxDiscount === '' ? null : Number(v.maxDiscount), minOrder: Number(v.minOrder),
    maxUses: Number(v.maxUses), perUserLimit: Number(v.perUserLimit), expiresAt: fromLocal(v.expiresAt as string),
  })
  const columns = [
    cc.accessor('code', { header: 'Code', cell: (i) => <span className="font-mono font-medium">{i.getValue()}</span> }),
    cc.display({ id: 'discount', header: 'Discount', cell: ({ row: { original: x } }) => (x.discountType === 'pct' ? `${x.value}%${x.maxDiscount ? ` up to ${formatINR(x.maxDiscount)}` : ''}` : formatINR(x.value)) }),
    cc.accessor('minOrder', { header: 'Min order', cell: (i) => formatINR(i.getValue()) }),
    cc.display({ id: 'uses', header: 'Used / limit', cell: ({ row: { original: x } }) => `${x.usedCount} / ${x.maxUses || '∞'}` }),
    cc.accessor('perUserLimit', { header: 'Per student' }),
    cc.accessor('expiresAt', { header: 'Expires', cell: (i) => formatIST(i.getValue()) }),
    cc.accessor('state', { header: 'Status', cell: (i) => <Badge status={i.getValue()} /> }),
    cc.display({ id: 'actions', header: '', cell: ({ row: { original: x } }) => canEdit && <button className="btn btn-sm" onClick={() => setAction({ title: `Edit ${x.code}`, confirmLabel: 'Save', fields: fields(x), onSubmit: (v) => patch(`/admin/coupons/${x.id}`, body(v)).then(done) })}>Edit</button> }),
  ]
  return (
    <>
      <DataTable
        columns={columns} data={q.data} loading={q.isLoading} error={q.error}
        toolbar={canEdit && <button className="btn btn-primary" onClick={() => setAction({ title: 'New coupon', confirmLabel: 'Create', fields: fields(), onSubmit: (v) => post('/admin/coupons', body(v)).then(done) })}><Plus size={16} /> New coupon</button>}
      />
      <ActionDialog spec={action} onClose={() => setAction(null)} />
    </>
  )
}
