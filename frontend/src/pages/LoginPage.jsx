import { useEffect, useState } from 'react'
import { get, post, setAuthToken } from '../api.js'

// Login / register page. Shown instead of the whole app until the
// user has a token. On success it hands the logged-in user + token
// back to App.jsx, which then loads the role's workspace.
export default function LoginPage({ onLoggedIn }) {
  const [mode, setMode] = useState('login') // 'login' | 'register'
  const [fullName, setFullName] = useState('')
  // Remember the last email used on this device (email only, never
  // the password) so returning users do not retype it (27 Dec 2026).
  const [email, setEmail] = useState(() => {
    try { return localStorage.getItem('civicfix_last_email') || '' } catch { return '' }
  })
  const [password, setPassword] = useState('')
  const [areas, setAreas] = useState([])
  const [areaId, setAreaId] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [trackCode, setTrackCode] = useState('')
  const [tracked, setTracked] = useState(null)
  const [trackError, setTrackError] = useState('')
  const [trackBusy, setTrackBusy] = useState(false)

  // Areas are public (GET /api/areas needs no login), so the register
  // form can offer a real choice. Before this, every new citizen was
  // silently put in area 1 (Gulberg) with no way to pick another.
  // If the list fails to load, the form still works with area 1.
  useEffect(() => {
    get('/api/areas').then(setAreas).catch(() => { /* keep area 1 fallback */ })
  }, [])

  async function submit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
      const body = mode === 'login'
        ? { email, password }
        : { fullName, email, password, areaId }
      const result = await post(endpoint, body)
      setAuthToken(result.token)
      try { localStorage.setItem('civicfix_last_email', email.trim()) } catch { /* private mode */ }
      // This is a single-page app: login does not navigate, so Chrome
      // often never shows its "Save password?" prompt on its own.
      // Ask explicitly through the Credential Management API; the
      // browser still decides and the user still confirms. The
      // password goes to the browser's password manager only — it
      // is never stored by this app.
      try {
        if (window.PasswordCredential && navigator.credentials?.store) {
          const cred = new window.PasswordCredential({ id: email.trim(), password, name: result.user?.fullName || email.trim() })
          await navigator.credentials.store(cred)
        }
      } catch { /* user declined or browser unsupported — login already succeeded */ }
      onLoggedIn(result.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Public track-by-code (12 Dec 2026): the API endpoint needs no
  // login and returns ONLY trackingCode / status / updatedAt, so a
  // citizen with a code never hits a login wall to check progress.
  async function trackPublic(event) {
    event.preventDefault()
    const code = trackCode.trim().toUpperCase()
    if (!code || trackBusy) return
    setTrackBusy(true); setTrackError(''); setTracked(null)
    try {
      setTracked(await get(`/api/complaints/track/${encodeURIComponent(code)}`))
    } catch (err) {
      setTrackError(err.status === 404
        ? 'No complaint found with that code. Check the code and try again.'
        : err.message)
    } finally { setTrackBusy(false) }
  }

  const check = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
  )
  return (
    <div className="login-wrap">
      <div className="login-split">
        <section className="login-panel" aria-label="About CivicFix Pakistan">
          <div className="brand">
            <div className="seal" aria-hidden="true">CF</div>
            <div>
              <div className="brand-title">CivicFix Pakistan</div>
              <p>Municipal complaints</p>
            </div>
          </div>
          <h1>Your city, your record.</h1>
          <p>Report a civic problem, get a tracking code, and watch every step — received to resolved.</p>
          <p className="urdu-line" dir="rtl" lang="ur">آپ کی شکایت، ہماری ذمہ داری</p>
          <ul>
            <li>{check}<span>A tracking code for every report — your receipt</span></li>
            <li>{check}<span>Status history and notes on the record, nothing hidden</span></li>
            <li>{check}<span>Track by code any time, even without logging in</span></li>
          </ul>
          <p className="coverage">
            Demo service for selected areas of Lahore and Islamabad: Gulberg, Model Town,
            Johar Town, DHA Phase 5 and Faisal Town in Lahore; Bahria Town, DHA, F-7, F-8
            and E-7 in Islamabad. This is a demonstration, not an official government service.
          </p>
        </section>
        <div className="login-form-side">
      <div className="card login-card">
        <h2 style={{ margin: '8px 0 4px' }}>{mode === 'login' ? 'Log in' : 'Create an account'}</h2>
        <p className="small" style={{ marginTop: 0 }}>
          {mode === 'login'
            ? 'Log in with your email and password to report and track civic problems.'
            : 'New here? Create a citizen account — it takes a minute.'}
        </p>
        <form onSubmit={submit} className="form-grid">
          {mode === 'register' && (
            <label>Full name
              <input id="fullName" name="fullName" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} required placeholder="e.g. Ali Khan" />
            </label>
          )}
          <label>Email
            <input id="email" name="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
          </label>
          <label>Password
            <input id="password" name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} placeholder={mode === 'login' ? 'Your password' : 'At least 6 characters'} />
          </label>
          {mode === 'register' && (
            <label>Area
              <select value={areaId} onChange={(e) => setAreaId(Number(e.target.value))} required>
                {areas.length === 0
                  ? <option value={1}>Gulberg — Lahore</option>
                  : areas.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.city}</option>)}
              </select>
            </label>
          )}
          {error && <div className="banner error">{error}</div>}
          <button className="btn-primary" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
        <p className="small" style={{ textAlign: 'center' }}>
          {mode === 'login' ? (
            <>No account yet? <button className="link-btn" type="button" onClick={() => { setMode('register'); setError('') }}>Create one</button></>
          ) : (
            <>Already have an account? <button className="link-btn" type="button" onClick={() => { setMode('login'); setError('') }}>Log in</button></>
          )}
        </p>
      </div>
        <div className="card login-card track-card" style={{ marginTop: 16 }}>
          <h2 style={{ margin: '8px 0 4px' }}>Track a complaint</h2>
          <p className="small" style={{ marginTop: 0 }}>
            Have a tracking code? Check its status here — no account or login needed.
          </p>
          <form onSubmit={trackPublic} className="form-grid">
            <label>Tracking code
              <input value={trackCode} onChange={(e) => setTrackCode(e.target.value)}
                required placeholder="e.g. CFX-AB12CD" autoComplete="off" />
            </label>
            {trackError && <div className="banner error">{trackError}</div>}
            {tracked && (
              <div className="banner" role="status">
                <strong>{tracked.trackingCode}</strong> — Status: <strong>{tracked.status}</strong>
                {tracked.updatedAt ? <> · Last updated {tracked.updatedAt}</> : null}
              </div>
            )}
            <button className="btn-primary" type="submit" disabled={trackBusy}>
              {trackBusy ? 'Looking up…' : 'Track'}
            </button>
          </form>
        </div>
        </div>
      </div>
    </div>
  )
}
