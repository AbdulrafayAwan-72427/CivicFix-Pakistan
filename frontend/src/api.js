// All data in this app comes from the C++ REST API.
// React never talks to SQLite, and never talks to any ML service.
//
// API base URL:
//   - Set VITE_API_URL to override it, e.g. VITE_API_URL=http://localhost:8080
//   - In `npm run dev` with no override, requests use the Vite proxy
//     (see vite.config.js), so the browser calls /api/... on port 5173
//     and Vite forwards them to http://localhost:8080.
//   - In a production build with no override, the default is
//     http://localhost:8080. That works from any origin now: the
//     C++ server sends CORS headers (8 Nov 2026) and answers
//     preflight OPTIONS requests, so a deployed frontend can call
//     it directly without a proxy.

// Auth (real login, added 5 Nov 2026): after logging in at
// POST /api/auth/login the server returns a token, stored in
// localStorage. Every request sends it as
// "Authorization: Bearer <token>"; the C++ server looks the token
// up in the sessions table and enforces the stored role
// server-side. No user id or role from the browser is trusted.
// Tokens expire after 24 hours; logging out deletes the token
// on the server and here.
const TOKEN_KEY = 'civicfix_token'
export function getAuthToken() { return localStorage.getItem(TOKEN_KEY) }
export function setAuthToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}
export function clearAuthToken() { localStorage.removeItem(TOKEN_KEY) }

const configured = import.meta.env.VITE_API_URL
const API_BASE = configured !== undefined
  ? configured
  : '' // same origin: Vite proxy in dev, Caddy /api proxy in production (Render). Never default to localhost — a deployed visitor's browser would call their own machine.

export function apiUrl(endpoint) {
  if (API_BASE === '') return endpoint
  const base = API_BASE.replace(/\/$/, '')
  // Baseline fix, 9 Nov 2026 (handoff-2 phase 1): the old code stripped
  // the first 4 characters of EVERY endpoint when the base ended in
  // '/api', which is only right for '/api/...' endpoints. A photo path
  // '/uploads/demo.png' became '/apioads/demo.png' and the photo never
  // loaded on a deployed frontend. Only strip the '/api' prefix from
  // endpoints that actually start with it; anything else is appended
  // to the server root as-is.
  if (base.endsWith('/api') && endpoint.startsWith('/api/'))
    return base + endpoint.slice(4)
  if (base.endsWith('/api')) return base.slice(0, -4) + endpoint
  return base + endpoint
}

// Cold-start handling (12 Dec 2026): the free demo host sleeps when
// idle and can take ~1 minute to wake. The old flat 10-second timeout
// made the FIRST visitor see a developer-worded failure — it looked
// like the site had crashed. Now: safe (GET) requests retry with
// backoff while the server wakes, a "waking" event lets the UI show
// a friendly state, and errors explain the wake-up in plain words.
// Writes (POST/PATCH) are never auto-retried — a retry could submit
// a complaint twice — but they get a long single timeout instead.
function setWaking(on) {
  try { window.dispatchEvent(new CustomEvent('civicfix:waking', { detail: on })) } catch { /* non-browser */ }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function apiOnce(endpoint, options, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const wakingTimer = setTimeout(() => setWaking(true), 4000)
  let response
  try {
    response = await fetch(apiUrl(endpoint), {
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(getAuthToken() ? { Authorization: `Bearer ${getAuthToken()}` } : {}),
        ...(options.headers || {}),
      },
      ...options,
    })
  } catch (err) {
    const e = new Error(err.name === 'AbortError'
      ? 'The server is waking up (server jaag raha hai) — please wait a moment and try again.'
      : 'Could not reach the service. The server may be waking up — wait a moment and try again.')
    e.retryable = true
    throw e
  } finally {
    clearTimeout(timer)
    clearTimeout(wakingTimer)
    setWaking(false)
  }
  let data = null
  try { data = await response.json() } catch { data = null }
  if (!response.ok) {
    if (response.status === 401) {
      clearAuthToken()
      window.dispatchEvent(new Event('civicfix:unauthorized'))
    }
    const err = new Error((data && data.error) || `API request failed (${response.status})`)
    err.status = response.status
    // 502/503/504 from the proxy usually mean "still waking".
    err.retryable = [502, 503, 504].includes(response.status)
    throw err
  }
  return data
}

export async function api(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  if (method !== 'GET') return apiOnce(endpoint, options, 60000)
  let lastErr
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await apiOnce(endpoint, options, 25000)
    } catch (err) {
      lastErr = err
      if (!err.retryable || attempt === 3) throw err
      setWaking(true)
      await sleep([2000, 4000, 8000][attempt])
    }
  }
  throw lastErr
}

export const get = (endpoint) => api(endpoint)
export const post = (endpoint, body) =>
  api(endpoint, { method: 'POST', body: JSON.stringify(body) })
export const patch = (endpoint, body) =>
  api(endpoint, { method: 'PATCH', body: JSON.stringify(body) })

// Phase 3 (11 Nov 2026, handoff-2): the operational lifecycle.
// Notes are the progress thread (staff updates, citizen follow-ups);
// duplicates and escalation are Admin-only; notifications are the
// in-app inbox (no email/SMS is configured — nothing is faked as sent).
export const getNotes = (complaintId) => get(`/api/complaints/${complaintId}/notes`)
export const addNote = (complaintId, body) => post(`/api/complaints/${complaintId}/notes`, { body })
export const markDuplicate = (complaintId, duplicateOfCode, changedByUserId, notes) =>
  post(`/api/complaints/${complaintId}/duplicate`, { duplicateOfCode, changedByUserId, notes: notes || '' })
export const escalateComplaint = (complaintId, reason, changedByUserId) =>
  post(`/api/complaints/${complaintId}/escalate`, { reason, changedByUserId })
export const getNotifications = () => get('/api/me/notifications')
export const markNotificationRead = (notificationId) =>
  post(`/api/me/notifications/${notificationId}/read`, {})

export const CATEGORIES = [
  'Garbage Collection',
  'Road Damage',
  'Water Supply',
  'Drainage',
  'Streetlight',
  'Other',
]

export const STATUSES = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
  'Rejected',
]

// The transitions the C++ API allows (see documentation/API.md).
// The API still validates them and returns 400 on a bad transition,
// so this list is only for showing sensible choices in the dropdown.
export const NEXT_STATUSES = {
  Submitted: ['Under Review', 'Rejected'],
  'Under Review': ['Assigned', 'Rejected'],
  Assigned: ['In Progress', 'Rejected'],
  'In Progress': ['Resolved', 'Rejected'],
  // Reopen (9 Nov 2026, handoff-2 phase 2): Admin only, back to
  // triage. The API enforces the Admin role; this list only decides
  // what the dropdown offers.
  Resolved: ['Under Review'],
  Rejected: ['Under Review'],
}
