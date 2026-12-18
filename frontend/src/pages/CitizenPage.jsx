import { useEffect, useMemo, useState } from 'react'
import { CATEGORIES, apiUrl, get, post } from '../api.js'
import { STATUS_STEPS, areaShort, matchesSearch } from '../utils.js'
import ComplaintDetails from '../components/ComplaintDetails.jsx'
import EmptyState from '../components/EmptyState.jsx'
import Feedback from '../components/Feedback.jsx'
import MapPicker from '../components/MapPicker.jsx'
import { LedgerButton, LedgerField } from '../components/ledger/Ledger.jsx'

// Citizen dashboard — approved Civic Ledger design (Phase 1, Dec 2026).
// Every number and list below comes from the citizen's own complaints
// as returned by the API. Sections that would need data the API does
// not return (service notices, duplicate neighbours, before/after
// photos, city-wide stats) are omitted, never faked.
// Public track-by-code shows ONLY trackingCode / status / updatedAt;
// full details stay in the authenticated My complaints list.

const AREA_COORDS = {
  Gulberg: [31.5101, 74.3441],
  'Model Town': [31.4852, 74.3248],
  'Johar Town': [31.4697, 74.3006],
  'DHA Phase 5': [31.4750, 74.4200],
  'Faisal Town': [31.4700, 74.3500],
  'F-7': [33.7200, 73.0550],
  'F-8': [33.7100, 73.0400],
  'E-7': [33.7300, 73.0500],
  'Bahria Town': [33.5250, 73.1150],
  'DHA Islamabad': [33.5300, 73.1600],
  Askari: [33.5800, 73.0500],
}

const CATEGORY_ICONS = {
  'Garbage Collection': 'M4 7h16M6 7l1 13h10l1-13M9 7V4h6v3M10 11v6M14 11v6',
  'Road Damage': 'M5 21 9 3M19 21 15 3M12 6v3M12 12v3M12 18v2',
  'Water Supply': 'M12 3s6 6.5 6 11a6 6 0 1 1-12 0c0-4.5 6-11 6-11Z',
  Drainage: 'M3 17c3-2 6-2 9 0s6 2 9 0M3 21c3-2 6-2 9 0s6 2 9 0M7 13V5a2 2 0 0 1 4 0M13 13V5a2 2 0 0 1 4 0',
  Streetlight: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.4 1 2.3h6c0-.9.4-1.8 1-2.3A7 7 0 0 0 12 2Z',
  Other: 'M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z|circle:12,10,2.6',
}

function CatIcon({ category }) {
  const parts = (CATEGORY_ICONS[category] || CATEGORY_ICONS.Other).split('|')
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {parts.map((part, i) => part.startsWith('circle:')
        ? (() => { const [cx, cy, r] = part.slice(7).split(','); return <circle key={i} cx={cx} cy={cy} r={r} /> })()
        : <path key={i} d={part} />)}
    </svg>
  )
}

const UR = {
  heroSub: 'شکایت درج کریں، ٹریکنگ کوڈ لیں، اور ہر قدم دیکھیں — وصولی سے حل تک۔',
  submit: 'شکایت درج کریں',
  track: 'شکایت ٹریک کریں',
  mine: 'میری شکایات',
  total: 'کل درج', open: 'جاری', resolved: 'حل شدہ', rate: 'حل کی شرح',
}

const PAGE_SIZE = 5

export default function CitizenPage({ currentUser, areas, users = [], urdu = false }) {
  const [form, setForm] = useState({ title: '', description: '', category: 'Garbage Collection', severity: 'normal', areaId: '' })
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitMsg, setSubmitMsg] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [submitBusy, setSubmitBusy] = useState(false)
  const [submittedCode, setSubmittedCode] = useState('')
  const [copied, setCopied] = useState(false)
  const [location, setLocation] = useState({ latitude: 0, longitude: 0 })
  const [photo, setPhoto] = useState({ base64: '', ext: '', preview: '' })

  const [code, setCode] = useState('')
  const [tracked, setTracked] = useState(null)
  const [trackError, setTrackError] = useState('')
  const [trackBusy, setTrackBusy] = useState(false)

  const [mine, setMine] = useState([])
  const [mineLoading, setMineLoading] = useState(true)
  const [mineSearchInput, setMineSearchInput] = useState('')
  const [mineSearch, setMineSearch] = useState('')
  const [mineError, setMineError] = useState('')
  const [tab, setTab] = useState('all')
  const [page, setPage] = useState(1)
  const [expandedId, setExpandedId] = useState(null)

  function onPhotoFile(file) {
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setSubmitError('Photo must be a JPG or PNG.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setSubmitError('Photo must be under 5 MB.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result)
      setPhoto({ base64: dataUrl.split(',')[1] || '', ext: file.type === 'image/png' ? 'png' : 'jpg', preview: dataUrl })
      setSubmitError('')
    }
    reader.readAsDataURL(file)
  }

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    setFieldErrors((e) => ({ ...e, [field]: '' }))
  }

  function validate() {
    const errors = {}
    if (!form.title.trim()) errors.title = 'Enter a short title for the problem'
    if (!form.description.trim()) errors.description = 'Describe the problem — what is wrong, and where exactly?'
    if (!form.areaId) errors.areaId = 'Choose the area where the problem is'
    setFieldErrors(errors)
    return errors
  }

  async function submit(event) {
    event.preventDefault()
    if (submitBusy) return
    const errors = validate()
    if (Object.keys(errors).length > 0) {
      document.getElementById('submit-error-summary')?.focus()
      return
    }
    // Stale-receipt fix: a new valid submission clears the previous
    // success card first, so a failure can never leave the old
    // tracking code on screen looking like the new result.
    setSubmittedCode('')
    setCopied(false)
    setSubmitMsg('')
    setSubmitError('')
    setSubmitBusy(true)
    try {
      const created = await post('/api/complaints', {
        citizenId: currentUser.id,
        title: form.title,
        description: form.description,
        category: form.category,
        severity: form.severity,
        areaId: Number(form.areaId),
        latitude: location.latitude || undefined,
        longitude: location.longitude || undefined,
        photoBase64: photo.base64 || undefined,
        photoExt: photo.ext || undefined,
      })
      const aiNote = created.aiSuggestedCategory
        ? `Suggested category: ${created.aiSuggestedCategory}${created.aiConfidence ? ` (${Math.round(created.aiConfidence * 100)}% sure)` : ''}.`
        : 'We could not check the category automatically. An admin will review it.'
      setSubmitMsg(aiNote)
      setSubmittedCode(created.trackingCode)
      setCopied(false)
      setForm({ title: '', description: '', category: 'Garbage Collection', severity: 'normal', areaId: '' })
      setLocation({ latitude: 0, longitude: 0 })
      setPhoto({ base64: '', ext: '', preview: '' })
      loadMine()
    } catch (err) {
      setSubmitError(err.message)
    } finally {
      setSubmitBusy(false)
    }
  }

  async function copyCode() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(submittedCode)
      } else {
        const el = document.getElementById('ledger-submitted-code')
        el?.select()
        document.execCommand('copy')
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setSubmitError('Could not copy the code. Select it and copy it manually.')
    }
  }

  async function track(event, codeOverride) {
    if (event) event.preventDefault()
    if (trackBusy) return
    const lookupCode = (codeOverride ?? code).trim()
    if (!lookupCode) return
    setCode(lookupCode)
    setTracked(null)
    setTrackError('')
    setTrackBusy(true)
    try {
      setTracked(await get(`/api/complaints/track/${encodeURIComponent(lookupCode)}`))
    } catch (err) {
      setTrackError(err.message)
    } finally {
      setTrackBusy(false)
    }
    document.getElementById('track-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function loadMine() {
    setMineLoading(true)
    setMineError('')
    try {
      const all = await get('/api/complaints')
      setMine(all.filter((c) => c.citizenId === currentUser.id))
    } catch (err) {
      setMineError(err.message)
    } finally {
      setMineLoading(false)
    }
  }

  useEffect(() => { loadMine() }, [currentUser.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setTimeout(() => { setMineSearch(mineSearchInput); setPage(1) }, 250)
    return () => clearTimeout(t)
  }, [mineSearchInput])

  const isOpen = (c) => c.status !== 'Resolved' && c.status !== 'Rejected'
  const myOpen = mine.filter(isOpen)
  const myResolved = mine.filter((c) => c.status === 'Resolved')
  const resolutionRate = mine.length ? Math.round((myResolved.length / mine.length) * 100) : 0
  const firstName = String(currentUser.fullName || '').trim().split(/\s+/)[0]

  const tabbed = useMemo(() => mine.filter((c) => {
    if (tab === 'open') return isOpen(c)
    if (tab === 'resolved') return c.status === 'Resolved'
    return true
  }), [mine, tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const filteredMine = tabbed.filter((c) => matchesSearch(c, mineSearch))
  const pageCount = Math.max(1, Math.ceil(filteredMine.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const pageRows = filteredMine.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const errorList = Object.entries(fieldErrors).filter(([, v]) => v)

  function pickCategory(category) {
    update('category', category)
    document.getElementById('submit-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setTimeout(() => document.getElementById('citizen-title')?.focus(), 450)
  }

  const skeleton = (
    <div className="skeleton-list" aria-busy="true" aria-label="Loading">
      <div className="skeleton-row" /><div className="skeleton-row" /><div className="skeleton-row" />
    </div>
  )

  const trackStepIndex = tracked ? STATUS_STEPS.indexOf(tracked.status) : -1

  return (
    <>
      <section className="hero">
        <div>
          <h1>Assalam-o-Alaikum, {firstName}. Your city, your record.</h1>
          <p>{urdu ? <span lang="ur" dir="rtl">{UR.heroSub}</span> : 'Report a problem, get a tracking code, and watch every step — received to resolved.'}</p>
          <p className="urdu-line" dir="rtl" lang="ur">آپ کی شکایت، ہماری ذمہ داری</p>
          <div className="cta">
            <button type="button" className="btn light" onClick={() => document.getElementById('submit-card')?.scrollIntoView({ behavior: 'smooth' })}>
              {urdu ? <span lang="ur" dir="rtl">{UR.submit}</span> : 'Submit a complaint'}
            </button>
            <button type="button" className="btn outline" onClick={() => document.getElementById('track-card')?.scrollIntoView({ behavior: 'smooth' })}>
              {urdu ? <span lang="ur" dir="rtl">{UR.track}</span> : 'Track by code'}
            </button>
          </div>
        </div>
        <div className="hero-stats" aria-label="Your numbers">
          <div><b>{mine.length}</b><span>Filed by you</span></div>
          <div><b>{myOpen.length}</b><span>Still open</span></div>
          <div><b>{myResolved.length}</b><span>Resolved</span></div>
        </div>
      </section>

      <nav className="tiles" aria-label="Report by category">
        {CATEGORIES.map((category) => {
          const openCount = myOpen.filter((c) => c.category === category).length
          return (
            <button key={category} type="button" className="tile" onClick={() => pickCategory(category)}>
              <CatIcon category={category} />
              <b>{category}</b>
              <span>{openCount === 0 ? 'Report this' : `${openCount} of yours open`}</span>
            </button>
          )
        })}
      </nav>

      <section className="stat-grid" aria-label="Your summary">
        <div className="stat">
          <div className="label">{urdu ? <span lang="ur" dir="rtl">{UR.total}</span> : 'Total filed'}</div>
          <strong>{mine.length}</strong><span className="sub">complaints on your record</span>
          <div className="mini-bar"><span style={{ width: mine.length ? '100%' : '0%' }} /></div>
        </div>
        <div className="stat">
          <div className="label">{urdu ? <span lang="ur" dir="rtl">{UR.open}</span> : 'In progress'}</div>
          <strong>{myOpen.length}</strong><span className="sub">waiting on the city</span>
          <div className="mini-bar"><span style={{ width: mine.length ? `${(myOpen.length / mine.length) * 100}%` : '0%' }} /></div>
        </div>
        <div className="stat">
          <div className="label">{urdu ? <span lang="ur" dir="rtl">{UR.resolved}</span> : 'Resolved'}</div>
          <strong>{myResolved.length}</strong><span className="sub">closed with a fix</span>
          <div className="mini-bar"><span style={{ width: `${resolutionRate}%` }} /></div>
        </div>
        <div className="stat">
          <div className="label">{urdu ? <span lang="ur" dir="rtl">{UR.rate}</span> : 'Resolution rate'}</div>
          <strong>{mine.length ? `${resolutionRate}%` : '—'}</strong>
          <span className="sub">{mine.length ? 'of your complaints resolved' : 'file your first complaint'}</span>
          <div className="mini-bar"><span style={{ width: `${resolutionRate}%` }} /></div>
        </div>
      </section>

      <div className="grid-2">
        <div className="col">
          <section className="card civic-ledger" id="submit-card" aria-labelledby="submit-h">
            <h2 id="submit-h">{urdu ? <span lang="ur" dir="rtl">{UR.submit}</span> : 'Submit a complaint'}</h2>
            <p className="hint">Pin the place, add a photo, done. You will get a tracking code when you submit. Fields marked (required) must be filled.</p>
            {errorList.length > 0 && (
              <div className="err-summary" role="alert" id="submit-error-summary" tabIndex={-1}>
                <b>There is a problem</b>
                {errorList.map(([field, msg]) => (
                  <div key={field}><a href={`#citizen-${field}`}>{msg}</a></div>
                ))}
              </div>
            )}
            <form onSubmit={submit} noValidate>
              <label htmlFor="citizen-title">Title (required)</label>
              <input id="citizen-title" placeholder="e.g. Broken road in Gulberg"
                value={form.title} onChange={(e) => update('title', e.target.value)}
                required aria-invalid={fieldErrors.title ? true : undefined}
                className={fieldErrors.title ? 'field-error' : ''} />
              {fieldErrors.title && <p className="error-msg" role="alert">{fieldErrors.title}</p>}

              <label htmlFor="citizen-description">Describe the problem (required)</label>
              <textarea id="citizen-description" rows="4" placeholder="What is wrong, and where exactly?"
                value={form.description} onChange={(e) => update('description', e.target.value)}
                required aria-invalid={fieldErrors.description ? true : undefined}
                className={fieldErrors.description ? 'field-error' : ''} />
              <p className="char-count">{form.description.length} characters</p>
              {fieldErrors.description && <p className="error-msg" role="alert">{fieldErrors.description}</p>}

              <div className="row-2">
                <div>
                  <label htmlFor="ledger-category">Category</label>
                  <select id="ledger-category" value={form.category} onChange={(e) => update('category', e.target.value)}>
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="ledger-severity">How urgent is this?</label>
                  <select id="ledger-severity" value={form.severity} onChange={(e) => update('severity', e.target.value)}>
                    <option value="low">Not urgent — it can wait</option>
                    <option value="normal">Normal</option>
                    <option value="high">Urgent — it is unsafe or blocking people</option>
                  </select>
                </div>
              </div>

              <label htmlFor="citizen-areaId">Area (required)</label>
              <select id="citizen-areaId" value={form.areaId} required
                aria-invalid={fieldErrors.areaId ? true : undefined}
                className={fieldErrors.areaId ? 'field-error' : ''}
                onChange={(e) => {
                  update('areaId', e.target.value)
                  const picked = areas.find((a) => String(a.id) === e.target.value)
                  if (picked && AREA_COORDS[picked.name] && !location.latitude) {
                    setLocation({ latitude: AREA_COORDS[picked.name][0], longitude: AREA_COORDS[picked.name][1] })
                  }
                }}>
                <option value="">Choose an area…</option>
                {areas.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.city}</option>)}
              </select>
              {fieldErrors.areaId && <p className="error-msg" role="alert">{fieldErrors.areaId}</p>}

              <label htmlFor="ledger-photo">Photo of the problem (optional, JPG/PNG, under 5 MB)</label>
              <input id="ledger-photo" type="file" accept="image/jpeg,image/png"
                onChange={(e) => onPhotoFile(e.target.files && e.target.files[0])} />
              {photo.preview && (
                <img src={photo.preview} alt="Complaint preview"
                  style={{ width: '100%', maxHeight: 240, objectFit: 'cover', borderRadius: 12, marginTop: 10 }} />
              )}

              <label>Where is it? (optional — click the map)</label>
              <MapPicker latitude={location.latitude} longitude={location.longitude}
                onChange={(lat, lng) => setLocation({ latitude: lat, longitude: lng })} />

              <div style={{ marginTop: 16 }}>
                <LedgerButton type="submit" busy={submitBusy} busyLabel="Submitting…">
                  Submit complaint
                </LedgerButton>
              </div>
            </form>
            <Feedback error={submitError} message="" onClearMessage={() => setSubmitMsg('')} />
          </section>

          {submittedCode && (
            <section className="card civic-ledger" aria-labelledby="submitted-h">
              <h2 id="submitted-h">Complaint submitted</h2>
              <p className="hint">Save this code — you need it to track your complaint.</p>
              <LedgerField label="Your tracking code" id="ledger-submitted-code" value={submittedCode} readOnly />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <LedgerButton variant="secondary" type="button" onClick={copyCode}>
                  {copied ? 'Copied' : 'Copy code'}
                </LedgerButton>
                <LedgerButton type="button" onClick={() => track(null, submittedCode)}>
                  Track this complaint
                </LedgerButton>
              </div>
              {submitMsg && <p className="ledger-note" role="status" style={{ marginTop: 12 }}>{submitMsg}</p>}
            </section>
          )}
        </div>

        <div className="col">
          <section className="card civic-ledger" id="track-card" aria-labelledby="track-h">
            <h2 id="track-h">{urdu ? <span lang="ur" dir="rtl">{UR.track}</span> : 'Track a complaint'}</h2>
            <p className="hint">Enter the code you received when you submitted your report. No login needed for the public lookup.</p>
            <form onSubmit={track}>
              <LedgerField
                label="Tracking code"
                hint="Codes look like CFX-AB12CD."
                id="ledger-track-code"
                placeholder="e.g. CFX-AB12CD"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                error={trackError}
                required
              />
              <LedgerButton type="submit" busy={trackBusy} busyLabel="Looking up complaint…">
                Track complaint
              </LedgerButton>
            </form>

            {tracked && (
              <div style={{ marginTop: 20 }}>
                <h3>Complaint {tracked.trackingCode}</h3>
                <p className="ledger-note" role="status">
                  Status: <strong>{tracked.status}</strong>
                  {tracked.updatedAt ? ` — last updated ${tracked.updatedAt}.` : '.'}
                </p>
                {tracked.status === 'Rejected' ? (
                  <ol className="timeline" aria-label="Complaint progress">
                    <li className="tstep rejected">
                      <span className="tdot" aria-hidden="true">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
                      </span>
                      <div><b>Rejected</b><span>This report is closed. Log in and open My complaints for the reason.</span></div>
                    </li>
                  </ol>
                ) : (
                  <ol className="timeline" aria-label="Complaint progress">
                    {STATUS_STEPS.map((step, i) => {
                      const state = i < trackStepIndex ? 'done' : i === trackStepIndex ? 'current' : 'waiting'
                      return (
                        <li key={step} className={`tstep ${state}`}>
                          <span className="tdot" aria-hidden="true">
                            {state === 'done' && (
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                            )}
                            {state === 'current' && (
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
                            )}
                            {state === 'waiting' && (i + 1)}
                          </span>
                          <div>
                            <b>{step}{state === 'current' ? ' — current step' : ''}</b>
                            <span>{state === 'done' ? 'Completed' : state === 'current' ? 'The city is working on this step' : 'Not started yet'}</span>
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )}
                <LedgerButton variant="secondary" type="button"
                  onClick={() => { setTracked(null); document.getElementById('ledger-track-code')?.focus() }}>
                  Track another code
                </LedgerButton>
                {/* Privacy: the public lookup returns only
                    trackingCode, status and updatedAt. It never goes
                    through ComplaintDetails; full details stay in the
                    authenticated My complaints list below. */}
              </div>
            )}
          </section>

          <section className="card" aria-labelledby="before-h">
            <h2 id="before-h">Before you start</h2>
            <p className="hint">Having these ready makes your complaint move faster.</p>
            <ul className="checklist">
              {[
                'The exact spot — street name or a nearby landmark',
                'A photo of the problem, if you can take one safely',
                'Your tracking code from any earlier report on the same spot',
              ].map((item) => (
                <li key={item}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card" aria-labelledby="how-h">
          <h2 id="how-h">How CivicFix works</h2>
          <p className="hint">Four steps, every one written in the ledger.</p>
          <div className="steps-4" style={{ gridTemplateColumns: '1fr 1fr', gap: '16px 6px' }}>
            {[
              ['Report', 'Pin the place, add a photo. Two minutes, no office visit.'],
              ['Get your code', 'A tracking code is issued at once — your receipt.'],
              ['Team assigned', 'The right department gets it and works the queue.'],
              ['Verify & close', 'Status history and notes stay on the record.'],
            ].map(([title, text], i) => (
              <div className="fstep" key={title}>
                <div className="n" aria-hidden="true">{i + 1}</div>
                <b>{title}</b><span>{text}</span>
              </div>
            ))}
          </div>
          </section>
        </div>
      </div>

      <section className="card" id="my-complaints-card" aria-labelledby="mine-h" style={{ padding: 0, overflow: 'hidden' }}>
        <div className="card-head" style={{ padding: '19px 22px 13px' }}>
          <h2 id="mine-h">{urdu ? <span lang="ur" dir="rtl">{UR.mine}</span> : 'My complaints'}</h2>
          <div className="refresh-row">
            <input className="search-input" placeholder="Search my complaints…" aria-label="Search my complaints"
              value={mineSearchInput} onChange={(e) => setMineSearchInput(e.target.value)} />
            <button className="secondary small" type="button" onClick={loadMine} aria-label="Refresh my complaints">Refresh</button>
          </div>
        </div>
        <div style={{ padding: '0 22px 13px', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="tabs" role="tablist" aria-label="Filter my complaints">
            {[['all', `All (${mine.length})`], ['open', `Open (${myOpen.length})`], ['resolved', `Resolved (${myResolved.length})`]].map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key}
                onClick={() => { setTab(key); setPage(1) }}>{label}</button>
            ))}
          </div>
        </div>
        <div style={{ padding: '0 22px' }}>
          <Feedback error={mineError} message="" />
        </div>
        {mineLoading ? (
          <div style={{ padding: '0 22px 22px' }}>{skeleton}</div>
        ) : filteredMine.length === 0 ? (
          <EmptyState
            stamp={mine.length === 0}
            title={mine.length === 0 ? `No complaints for ${currentUser.fullName} yet` : 'No complaints match this view'}
            hint={mine.length === 0 ? 'Submit one above — it will appear here with its tracking code.' : 'Try a different tab or search.'}
          />
        ) : (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Tracking code</th><th scope="col">Complaint</th>
                    <th scope="col">Area</th><th scope="col">Priority</th>
                    <th scope="col">Status</th><th scope="col">Updated</th><th scope="col">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((c) => (
                    <tr key={c.id}>
                      <td className="code">{c.trackingCode}</td>
                      <td>
                        <div className="cell-main">
                          {c.photoPath && (
                            <img className="thumb" src={apiUrl(`/${c.photoPath}`)} alt="" aria-hidden="true" />
                          )}
                          <span><b>{c.title}</b><br /><span className="small">{c.category}</span></span>
                        </div>
                      </td>
                      <td>{areaShort(areas, c.areaId)}</td>
                      <td><span className={`pill-priority p${c.priorityScore}`}>P{c.priorityScore}</span></td>
                      <td>
                        <span className={`pill ${c.status === 'Resolved' ? 'ok' : c.status === 'Rejected' ? 'bad' : ''}`}>
                          <span className="dot" />{c.status}
                        </span>
                      </td>
                      <td>{String(c.updatedAt || '').slice(0, 10)}</td>
                      <td>
                        <button type="button" className="secondary small"
                          aria-expanded={expandedId === c.id}
                          onClick={() => setExpandedId(expandedId === c.id ? null : c.id)}>
                          {expandedId === c.id ? 'Hide details' : 'View details'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageRows.filter((c) => c.id === expandedId).map((c) => (
              <div key={`detail-${c.id}`} style={{ padding: '16px 22px 4px' }}>
                <ComplaintDetails complaint={c} areas={areas} users={users} currentUser={currentUser} />
              </div>
            ))}
            <div className="pagination" style={{ padding: '0 22px 18px' }}>
              <span>Showing <b>{(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredMine.length)}</b> of {filteredMine.length} complaints</span>
              <span className="spacer">
                <button type="button" className="secondary small" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Previous</button>
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" className={n === safePage ? 'small' : 'secondary small'}
                    aria-current={n === safePage ? 'page' : undefined} onClick={() => setPage(n)}>{n}</button>
                ))}
                <button type="button" className="secondary small" disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>Next</button>
              </span>
            </div>
          </>
        )}
      </section>

      <div className="grid-2">
        <section className="card" aria-labelledby="faq-h">
          <h2 id="faq-h">Common questions</h2>
          <p className="hint">Straight answers, no office rounds.</p>
          <details>
            <summary>How do I follow my complaint?</summary>
            <p>Use your tracking code above, or open My complaints — the status, history and progress notes are all on the record.</p>
          </details>
          <details>
            <summary>Do I need an account to track?</summary>
            <p>No. Your tracking code works without login and shows only the status — your personal details stay private.</p>
          </details>
          <details>
            <summary>What if my complaint is rejected?</summary>
            <p>The reason is written on your complaint in My complaints, for example when it duplicates an earlier report.</p>
          </details>
          <details>
            <summary>Is my phone number shown publicly?</summary>
            <p>Never. The public lookup shows only the tracking code, status and last update.</p>
          </details>
        </section>
      {myResolved.length > 0 && (
        <section className="card" aria-labelledby="recent-h">
          <h2 id="recent-h">Recently resolved on your record</h2>
          <p className="hint">Your closed complaints, newest first.</p>
          <ul className="resolved-list">
            {[...myResolved]
              .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
              .slice(0, 3)
              .map((c) => (
                <li key={c.id}>
                  {c.photoPath && <img className="thumb" src={apiUrl(`/${c.photoPath}`)} alt="" aria-hidden="true" />}
                  <span>
                    <b>{c.title}</b> · {areaShort(areas, c.areaId)}<br />
                    <span className="small">{c.trackingCode} · updated {String(c.updatedAt || '').slice(0, 10)}</span>
                  </span>
                  <span className="pill ok" style={{ marginLeft: 'auto' }}><span className="dot" />Resolved</span>
                </li>
              ))}
          </ul>
        </section>
      )}
      </div>
    </>
  )
}
