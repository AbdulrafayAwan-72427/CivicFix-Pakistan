import { useEffect, useState } from 'react'
import { get, post, clearAuthToken, getAuthToken } from './api.js'
import LoginPage from './pages/LoginPage.jsx'
import CitizenPage from './pages/CitizenPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import StaffPage from './pages/StaffPage.jsx'
import NotificationsBell from './components/NotificationsBell.jsx'

// Role-based sidebar (RBAC): the sidebar no longer lists Citizen,
// Admin and Staff together. The page and the sidebar are driven by
// the LOGGED-IN user's role — Admin sees only admin tools, Staff
// sees only staff tools, Citizen sees only citizen tools. The C++
// API enforces the same roles server-side with the login token
// (see api.js); the sidebar hiding is the UI half, not the
// security half. Nobody sees the app at all without logging in.
const PAGES = {
  citizen: { title: 'Citizen workspace', subtitle: 'Report a civic problem, track it, and follow it to resolution.' },
  admin: { title: 'Operations Center', subtitle: 'Complaints, assignments, and the admin action history.' },
  staff: { title: 'Staff workspace', subtitle: 'Your work queue and every complaint still open.' },
}

// Inline SVG icons (approved design: no emoji icons anywhere).
const ICON_PATHS = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5',
  submit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  track: 'circle:11,11,7|M21 21l-4.3-4.3',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  queue: 'circle:12,12,9|M12 7v5l3 3',
  shield: 'M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6Z',
  team: 'circle:9,8,3.5|M2.5 20c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5M16 4.6a3.5 3.5 0 0 1 0 6.8',
  undo: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z',
  sun: 'circle:12,12,4|M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  search: 'circle:11,11,7|M21 21l-4.3-4.3',
}
function Icon({ name, size = 19 }) {
  const parts = ICON_PATHS[name].split('|')
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {parts.map((part, i) => part.startsWith('circle:')
        ? (() => { const [cx, cy, r] = part.slice(7).split(','); return <circle key={i} cx={cx} cy={cy} r={r} /> })()
        : <path key={i} d={part} />)}
    </svg>
  )
}
function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
}

export default function App() {
  const [tab, setTab] = useState('citizen')
  const [activeNav, setActiveNav] = useState('home')
  const [adminSection, setAdminSection] = useState('overview')
  const [users, setUsers] = useState([])
  const [areas, setAreas] = useState([])
  const [currentUser, setCurrentUser] = useState(null)
  const [apiOk, setApiOk] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [waking, setWaking] = useState(false)
  // Night mode + Urdu labels (approved design). Both persist locally.
  const [night, setNight] = useState(() => localStorage.getItem('civicfix_theme') === 'night')
  const [urdu, setUrdu] = useState(() => localStorage.getItem('civicfix_urdu') === '1')
  useEffect(() => {
    document.documentElement.dataset.theme = night ? 'night' : 'day'
    localStorage.setItem('civicfix_theme', night ? 'night' : 'day')
  }, [night])
  useEffect(() => { localStorage.setItem('civicfix_urdu', urdu ? '1' : '0') }, [urdu])
  // The API-down banner used to show a Windows-only command to
  // everyone; show the right one for this machine instead.
  const isWindows = typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows')
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // If a token is saved from an earlier visit, check it with the
  // API (GET /api/auth/me). If it is missing or expired, the login
  // page is shown instead of the app.
  useEffect(() => {
    async function load() {
      try {
        const health = await get('/api/health')
        setApiOk(health.status === 'ok')
        if (!getAuthToken()) return
        const me = await get('/api/auth/me')
        setCurrentUser(me)
        const [loadedUsers, loadedAreas] = await Promise.all([get('/api/users'), get('/api/areas')])
        setUsers(loadedUsers)
        setAreas(loadedAreas)
      } catch (err) {
        setApiOk(false)
        setLoadError(err.message)
        console.error('API load failed:', err)
        if (err.status === 401) { clearAuthToken(); setCurrentUser(null) }
      }
    }
    load()
  }, [])

  // A token can also die mid-session (24-hour expiry, or logged
  // out elsewhere). api.js fires this event on any 401, so the
  // app returns to the login page instead of erroring on every
  // action until the next refresh.
  useEffect(() => {
    const onWaking = (e) => setWaking(Boolean(e.detail))
    window.addEventListener('civicfix:waking', onWaking)
    return () => window.removeEventListener('civicfix:waking', onWaking)
  }, [])
  useEffect(() => {
    const onUnauthorized = () => { clearAuthToken(); setCurrentUser(null) }
    window.addEventListener('civicfix:unauthorized', onUnauthorized)
    return () => window.removeEventListener('civicfix:unauthorized', onUnauthorized)
  }, [])

  const page = PAGES[tab]

  // RBAC: the visible page follows the logged-in user's role. A
  // Citizen can never land on the Admin or Staff page through this
  // app, even by picking a sidebar item — because those items are
  // not rendered for them.
  useEffect(() => {
    if (!currentUser) return
    const role = (currentUser.role || 'Citizen').toLowerCase()
    if (['citizen', 'admin', 'staff'].includes(role)) setTab(role)
    setActiveNav('home')
    setAdminSection('overview')
    window.scrollTo({ top: 0 })
  }, [currentUser]) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleLoggedIn(user) {
    setCurrentUser(user)
    try {
      const [loadedUsers, loadedAreas] = await Promise.all([get('/api/users'), get('/api/areas')])
      setUsers(loadedUsers)
      setAreas(loadedAreas)
    } catch (err) {
      setLoadError(err.message)
    }
  }

  async function logout() {
    try { await post('/api/auth/logout', {}) } catch { /* token may already be expired */ }
    clearAuthToken()
    setCurrentUser(null)
    setUsers([])
    setAreas([])
  }

  // Sidebar shortcuts. These are NOT fake pages — the earlier
  // reference had Map, Reports, Analytics and Settings, which this
  // app does not have, so every shortcut below goes to a real
  // section that already exists on the current role's page.
  // The role never changes here: goTo only scrolls within the
  // current role's page.
  function goTo(targetId, navKey) {
    setActiveNav(navKey)
    const behavior = reduceMotion ? 'auto' : 'smooth'
    let attempts = 0
    const scroll = () => {
      if (targetId) {
        const el = document.getElementById(targetId)
        if (el) { el.scrollIntoView({ behavior, block: 'start' }); return }
        if (attempts < 10) { attempts += 1; setTimeout(scroll, 150) }
      } else {
        window.scrollTo({ top: 0, behavior })
      }
    }
    setTimeout(scroll, 100)
  }

  // Admin sidebar buttons switch the admin tab (Overview /
  // Complaints / Team / Actions) instead of scrolling.
  function goAdminSection(sectionKey, navKey) {
    setAdminSection(sectionKey)
    setActiveNav(navKey)
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  // Header search jumps to the real list search on this role's page
  // and focuses it — it is a shortcut, not a separate search page.
  function jumpToSearch() {
    const target = tab === 'citizen' ? 'my-complaints-card' : tab === 'staff' ? 'active-complaints-card' : null
    if (target) goTo(target, tab === 'citizen' ? 'mine' : 'active')
    setTimeout(() => document.querySelector('.search-input')?.focus(), 450)
  }
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); jumpToSearch() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  // Re-fetch users after Admin creates a staff member, so the new
  // staff user appears in the Admin staff list and the assignment
  // dropdown without a page refresh.
  async function reloadUsers() {
    try { setUsers(await get('/api/users')) } catch { /* banner already shows API errors */ }
  }

  if (apiOk === null && !currentUser) {
    return (
      <div className="app-shell">
        <div className="loading-screen">
          <div className="spinner" aria-hidden="true" />
          <p className="small">{waking
            ? 'Server jaag raha hai — the free demo server sleeps when idle and can take up to a minute to wake. Please wait…'
            : 'Connecting to the service…'}</p>
        </div>
      </div>
    )
  }
  if (!currentUser) return <LoginPage onLoggedIn={handleLoggedIn} />

  const navBtn = (key, icon, label, onClick) => (
    <button key={key} className={`nav-btn ${activeNav === key ? 'active' : ''}`} onClick={onClick}>
      <Icon name={icon} />{label}
    </button>
  )

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-bar">
          <div className="brand">
            <div className="seal" aria-hidden="true">CF</div>
            <div>
              <div className="brand-title">CivicFix Pakistan</div>
              <p>Municipal Complaints</p>
            </div>
          </div>
          <button type="button" className="header-search" onClick={jumpToSearch} aria-label="Search complaints">
            <Icon name="search" size={17} />
            <span>Search code, area…</span>
            <kbd>Ctrl K</kbd>
          </button>
          <NotificationsBell />
          <button type="button" className="icon-btn" onClick={() => setNight((n) => !n)}
            aria-label={night ? 'Switch to day mode' : 'Switch to night mode'} aria-pressed={night}>
            <Icon name={night ? 'sun' : 'moon'} />
          </button>
          <button type="button" className="icon-btn" style={{ width: 'auto', padding: '0 14px' }}
            onClick={() => setUrdu((u) => !u)} aria-pressed={urdu}
            aria-label={urdu ? 'Show English labels' : 'Show Urdu labels'}>
            {urdu ? 'EN' : 'اردو'}
          </button>
          <div className="avatar" title={`${currentUser.fullName} (${currentUser.role})`} aria-label={`Logged in as ${currentUser.fullName}, ${currentUser.role}`}>
            {initials(currentUser.fullName)}
          </div>
          <button className="btn ghost" type="button" onClick={logout}>Log out</button>
        </div>
        <nav className="role-nav" aria-label="Sections">
          <div className="role-nav-inner">
            {/* One role only, per the logged-in user. Other roles'
                links are absent from the page, not just hidden.
                Every shortcut goes to a real section — no fake
                Map/Reports/Settings pages. */}
            {tab === 'citizen' && (<>
              {navBtn('home', 'home', 'Citizen', () => goTo(null, 'home'))}
              {navBtn('submit', 'submit', 'Submit a report', () => goTo('submit-card', 'submit'))}
              {navBtn('track', 'track', 'Track a report', () => goTo('track-card', 'track'))}
              {navBtn('mine', 'list', 'My complaints', () => goTo('my-complaints-card', 'mine'))}
            </>)}
            {tab === 'staff' && (<>
              {navBtn('home', 'home', 'Work queue', () => goTo(null, 'home'))}
              {navBtn('queue', 'queue', 'Work queue', () => goTo('work-queue-card', 'queue'))}
              {navBtn('active', 'list', 'Active complaints', () => goTo('active-complaints-card', 'active'))}
            </>)}
            {tab === 'admin' && (<>
              {navBtn('home', 'shield', 'Operations Center', () => goAdminSection('overview', 'home'))}
              {navBtn('complaints', 'list', 'Complaints', () => goAdminSection('complaints', 'complaints'))}
              {navBtn('team', 'team', 'Team', () => goAdminSection('team', 'team'))}
              {navBtn('actions', 'undo', 'Admin actions', () => goAdminSection('actions', 'actions'))}
            </>)}
            {apiOk === true && <span className="pill ok api-pill"><span className="dot" /> API connected</span>}
            {apiOk === false && <span className="pill bad api-pill"><span className="dot" /> API not reachable</span>}
          </div>
        </nav>
      </header>

      <div className="main-area">
        <main className="content">
          <div className="page-head">
            <h3>{page.title}</h3>
            <p>{page.subtitle} Logged in as <strong>{currentUser.fullName}</strong> ({currentUser.role}).</p>
          </div>
          {apiOk === false && (
            <div className="banner error" role="alert">
              <div>
                <strong>Cannot reach the service right now.</strong>{' '}
                {import.meta.env.DEV ? (
                  <>Start the backend, then refresh:{' '}
                  <code>{isWindows
                    ? 'backend-cpp\\civicfix_api.exe 8080 database\\api_test.db'
                    : './backend-cpp/civicfix_api 8080 database/api_test.db'}</code></>
                ) : (
                  <>The server may be waking up — wait a moment and refresh the page.</>
                )}
                {loadError ? <span> ({loadError})</span> : null}
              </div>
            </div>
          )}

          {tab === 'citizen' && <CitizenPage currentUser={currentUser} areas={areas} users={users} urdu={urdu} />}
          {tab === 'admin' && <AdminPage currentUser={currentUser} users={users} areas={areas} onUsersChanged={reloadUsers} section={adminSection} onSectionChange={setAdminSection} urdu={urdu} />}
          {tab === 'staff' && <StaffPage currentUser={currentUser} areas={areas} users={users} urdu={urdu} />}
        </main>
      </div>

      <footer className="big-footer">
        <div className="inner">
          <div>
            <div className="brand" style={{ marginBottom: 12 }}>
              <div className="seal" aria-hidden="true">CF</div>
              <div>
                <div className="brand-title">CivicFix Pakistan</div>
                <p>Municipal Complaints</p>
              </div>
            </div>
            <p style={{ fontSize: '.95rem', maxWidth: 340, margin: 0 }}>
              A citizen record, kept honestly. Report, track, and verify — every step on the ledger.
            </p>
            <p dir="rtl" lang="ur" style={{ color: '#ead9a8', marginTop: 12, textAlign: 'left' }}>آپ کی شکایت، ہماری ذمہ داری</p>
          </div>
          <nav aria-label="Citizen">
            <h3>Citizen</h3>
            <button type="button" onClick={() => tab === 'citizen' && goTo('submit-card', 'submit')}>Submit a complaint</button>
            <button type="button" onClick={() => tab === 'citizen' && goTo('track-card', 'track')}>Track by code</button>
            <button type="button" onClick={() => tab === 'citizen' && goTo('my-complaints-card', 'mine')}>My complaints</button>
          </nav>
          <nav aria-label="Workspace">
            <h3>Workspace</h3>
            <button type="button" onClick={() => goTo(null, 'home')}>{page.title}</button>
            {tab === 'admin' && <button type="button" onClick={() => goAdminSection('complaints', 'complaints')}>Complaints</button>}
            {tab === 'admin' && <button type="button" onClick={() => goAdminSection('team', 'team')}>Team</button>}
            {tab === 'staff' && <button type="button" onClick={() => goTo('work-queue-card', 'queue')}>Work queue</button>}
          </nav>
          <nav aria-label="Account">
            <h3>Account</h3>
            <button type="button" onClick={() => setNight((n) => !n)}>{night ? 'Day mode' : 'Night mode'}</button>
            <button type="button" onClick={() => setUrdu((u) => !u)}>{urdu ? 'English labels' : 'اردو labels'}</button>
            <button type="button" onClick={logout}>Log out</button>
          </nav>
        </div>
        <div className="base">
          <span>© 2026 CivicFix Pakistan</span>
          <span>WCAG AA contrast · 44px targets · keyboard friendly · reduced-motion respected</span>
        </div>
      </footer>
    </div>
  )
}
