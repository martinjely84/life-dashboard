import { useState } from 'react'
import { useAuth, refreshGate } from '../lib/auth'
import { gateUnlock } from '../lib/gateClient'

// The front door: one password, checked on the server.
export default function SignIn() {
  const a = useAuth()
  const [password, setPassword] = useState('')
  const [state, setState] = useState({ sending: false, error: null })

  if (a.status === 'loading') {
    return <div className="gate"><div className="center">Loading…</div></div>
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!password) return
    setState({ sending: true, error: null })
    const r = await gateUnlock(password)
    if (r.ok) {
      setPassword('')
      await refreshGate()
      return
    }
    setState({ sending: false, error: r.error })
  }

  return (
    <div className="gate">
      <form onSubmit={submit}>
        <h1>Command centre</h1>
        <p>Enter the password to continue.</p>
        <input type="password" value={password} autoFocus autoComplete="current-password"
          aria-label="Password"
          onChange={(e) => { setPassword(e.target.value); setState((s) => ({ ...s, error: null })) }} />
        <button type="submit" disabled={state.sending}>{state.sending ? 'Checking…' : 'Enter'}</button>
        {state.error && <div className="bad">{state.error}</div>}
      </form>
    </div>
  )
}
