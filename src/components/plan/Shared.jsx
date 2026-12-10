import { useState } from 'react'
import { Modal } from '../Modal'

/** Small field-spec form in the app's own Modal. fields: [{ key, label, type, options, hint, placeholder }] */
export function FormModal({ title, fields, initial = {}, submitLabel = 'Save', onSubmit, onClose }) {
  const [v, setV] = useState(() => Object.fromEntries(fields.map((f) => [f.key, initial[f.key] ?? (f.type === 'checkbox' ? false : '')])))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k, val) => setV((o) => ({ ...o, [k]: val }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await onSubmit(v); onClose() } catch (ex) { setErr(ex.message || 'Could not save'); setBusy(false) }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} className="pl-form">
        {fields.map((f) => (
          <div key={f.key}>
            <label htmlFor={`f-${f.key}`}>{f.label}</label>
            {f.type === 'select' ? (
              <select id={`f-${f.key}`} value={v[f.key]} onChange={(e) => set(f.key, e.target.value)}>
                {f.options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}
              </select>
            ) : f.type === 'checkbox' ? (
              <label className="pl-check"><input id={`f-${f.key}`} type="checkbox" checked={!!v[f.key]} onChange={(e) => set(f.key, e.target.checked)} /> {f.hint}</label>
            ) : (
              <input id={`f-${f.key}`} type={f.type || 'text'} value={v[f.key]} placeholder={f.placeholder || ''} list={f.list ? `dl-${f.key}` : undefined}
                autoFocus={f === fields[0]} onChange={(e) => set(f.key, e.target.value)}
                inputMode={f.type === 'number' ? 'decimal' : undefined} step={f.type === 'number' ? 'any' : undefined} />
            )}
            {f.list && <datalist id={`dl-${f.key}`}>{f.list.map((o) => <option key={o} value={o} />)}</datalist>}
            {f.hint && f.type !== 'checkbox' && <div className="pl-hint">{f.hint}</div>}
          </div>
        ))}
        {err && <div className="pl-err">{err}</div>}
        <div className="pl-actions">
          <button type="button" className="btn-s" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-p" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </div>
      </form>
    </Modal>
  )
}

export function PageHead({ title, sub, children, headingId }) {
  return (
    <div className="pl-head">
      <div>
        <h2 id={headingId}>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <div className="pl-head-r">{children}</div>
    </div>
  )
}

export function Status({ state, error, reload, children }) {
  if (state === 'loading') return <div className="center">Loading…</div>
  if (state === 'offline') return <p className="empty">No database connected in this build.</p>
  if (state === 'error') return <div className="err"><strong>Could not load this section.</strong> {error} <button className="btn-s" onClick={reload}>Retry</button></div>
  return children
}

/** Run a write, then reload; surface errors in a banner string via setErr. */
export async function run(fn, reload, setErr) {
  try { setErr(''); await fn(); await reload() } catch (e) { setErr(e.message || 'Something went wrong') }
}
