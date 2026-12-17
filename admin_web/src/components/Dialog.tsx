import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface Field {
  name: string
  label: string
  type?: 'text' | 'textarea' | 'select' | 'number' | 'email' | 'time' | 'datetime-local' | 'date' | 'checkbox' | 'color' | 'file'
  options?: { value: string; label: string }[]
  required?: boolean
  defaultValue?: string | number | boolean | null
  placeholder?: string
  step?: string
  min?: number
  hint?: string
}

export interface ActionSpec {
  title: string
  description?: ReactNode
  confirmLabel: string
  danger?: boolean
  fields?: Field[]
  /** The user must type this exact text to enable the confirm button. */
  confirmText?: string
  onSubmit(values: Record<string, FormDataEntryValue | boolean>): Promise<unknown>
}

/** Modal form for every action and edit: native <dialog> gives focus trap and Esc to close. */
export function ActionDialog({ spec, onClose }: { spec: ActionSpec | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')

  useEffect(() => {
    if (spec) {
      setError(null)
      setTyped('')
      ref.current?.showModal()
    } else ref.current?.close()
  }, [spec])

  if (!spec) return <dialog ref={ref} />

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const values: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(fd)
    for (const f of spec.fields ?? []) if (f.type === 'checkbox') values[f.name] = fd.has(f.name)
    setBusy(true)
    setError(null)
    try {
      await spec.onSubmit(values)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={ref} onClose={onClose} className="modal" aria-labelledby="dlg-title">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <h2 id="dlg-title" className="text-lg font-semibold">{spec.title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {spec.description && <div className="text-sm text-[var(--muted)]">{spec.description}</div>}
        {spec.fields?.map((f) => <FieldInput key={f.name} f={f} />)}
        {spec.confirmText && (
          <label className="field">
            <span>Type <strong className="text-[var(--text)]">{spec.confirmText}</strong> to confirm</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="submit"
            className={`btn ${spec.danger ? 'btn-danger' : 'btn-primary'}`}
            disabled={busy || (!!spec.confirmText && typed !== spec.confirmText)}
          >
            {busy ? 'Working…' : spec.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function FieldInput({ f }: { f: Field }) {
  const common = { name: f.name, required: f.required, placeholder: f.placeholder, id: `f-${f.name}` }
  const dv = f.defaultValue == null ? undefined : String(f.defaultValue)
  if (f.type === 'checkbox') {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name={f.name} defaultChecked={!!f.defaultValue} /> {f.label}
      </label>
    )
  }
  return (
    <label className="field" htmlFor={common.id}>
      <span>{f.label}{f.required && ' *'}</span>
      {f.type === 'textarea' ? <textarea {...common} defaultValue={dv} rows={3} />
        : f.type === 'select' ? (
          <select {...common} defaultValue={dv}>
            {!f.required && <option value="">—</option>}
            {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : f.type === 'file' ? <input {...common} type="file" accept="image/*" />
        : <input {...common} type={f.type ?? 'text'} defaultValue={dv} step={f.step} min={f.min} />}
      {f.hint && <small>{f.hint}</small>}
    </label>
  )
}

/** Right-side panel for record details. */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: ReactNode; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) ref.current?.showModal()
    else ref.current?.close()
  }, [open])
  return (
    // React passes a nested action dialog's "close" event up to this one; only react to our own.
    <dialog ref={ref} onClose={(e) => e.target === e.currentTarget && onClose()} className="drawer" onClick={(e) => e.target === ref.current && onClose()}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{open && children}</div>
      </div>
    </dialog>
  )
}
