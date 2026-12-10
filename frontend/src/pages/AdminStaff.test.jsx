// @vitest-environment jsdom
// Phase 2 (Dec 2026): Admin operations center + Staff work queue +
// Ledger login structure. Numbers must come from API data only —
// these tests pin the real-data sections (KPI cards, oldest open,
// category donut, work queue) and the preserved section switching.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminPage from './AdminPage.jsx'
import StaffPage from './StaffPage.jsx'
import LoginPage from './LoginPage.jsx'
import { get } from '../api.js'

Element.prototype.scrollIntoView = vi.fn()

vi.mock('../api.js', async (importOriginal) => {
  const orig = await importOriginal()
  return { ...orig, get: vi.fn(), post: vi.fn(), patch: vi.fn() }
})
vi.mock('../components/MapPicker.jsx', () => ({ default: () => null }))

const AREAS = [
  { id: 1, name: 'Gulberg', city: 'Lahore' },
  { id: 2, name: 'Model Town', city: 'Lahore' },
]
const USERS = [
  { id: 1, fullName: 'Admin One', role: 'Admin', areaId: 1 },
  { id: 3, fullName: 'Ahmed Raza', role: 'Staff', areaId: 1, isActive: true },
]
const COMPLAINTS = [
  { id: 1, citizenId: 2, trackingCode: 'CFX-OLD111', title: 'Old pothole', description: 'x', category: 'Road Damage', status: 'Submitted', priorityScore: 5, areaId: 1, createdAt: '2026-11-20 09:00:00', updatedAt: '2026-11-20 09:00:00' },
  { id: 2, citizenId: 2, trackingCode: 'CFX-DONE22', title: 'Bins cleared', description: 'x', category: 'Garbage Collection', status: 'Resolved', priorityScore: 3, areaId: 2, createdAt: '2026-12-01 09:00:00', updatedAt: '2026-12-04 09:00:00' },
]
const STATS = {
  totalComplaints: 2, resolvedComplaints: 1, pendingComplaints: 1,
  totalUsers: 3, totalAreas: 2,
  byStatus: { Submitted: 1, Resolved: 1 },
  byCategory: { 'Road Damage': 1, 'Garbage Collection': 1 },
}

function routeAdmin() {
  get.mockImplementation((url) => {
    if (url === '/api/stats') return Promise.resolve(STATS)
    if (url === '/api/admin/actions') return Promise.resolve([])
    if (url.startsWith('/api/complaints')) return Promise.resolve(COMPLAINTS)
    if (url === '/api/queue') return Promise.resolve([COMPLAINTS[0]])
    if (url === '/api/me/assignments') return Promise.resolve([COMPLAINTS[0]])
    if (url === '/api/areas') return Promise.resolve(AREAS)
    return Promise.reject(new Error(`unexpected GET ${url}`))
  })
}

beforeEach(() => { vi.clearAllMocks(); routeAdmin() })
afterEach(() => cleanup())

describe('admin operations center (Phase 2)', () => {
  it('shows real KPI, oldest-open, donut and work queue from API data', async () => {
    render(<AdminPage currentUser={USERS[0]} users={USERS} areas={AREAS} />)
    await waitFor(() => expect(screen.getByText('Oldest open cases')).toBeTruthy())
    expect(screen.getByText('Work queue — highest priority first')).toBeTruthy()
    expect(screen.getByText('By category')).toBeTruthy()
    expect(screen.getByText('Team workload')).toBeTruthy()
    expect(screen.getAllByText(/CFX-OLD111/).length).toBeGreaterThan(0)
    // median close derived from the one resolved complaint (3 days)
    expect(screen.getByText(/3\.0d/)).toBeTruthy()
  })

  it('keeps section switching to complaints/team/actions', async () => {
    const user = userEvent.setup()
    render(<AdminPage currentUser={USERS[0]} users={USERS} areas={AREAS} />)
    await waitFor(() => expect(screen.getByText('Oldest open cases')).toBeTruthy())
    await user.click(screen.getByRole('tab', { name: 'Team' }))
    expect(screen.getByText(/Team — Staff members/)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Actions' }))
    expect(screen.getByText(/Admin actions/)).toBeTruthy()
  })
})

describe('staff work queue (Phase 2)', () => {
  it('shows hero stats, assignments and queue with preserved section ids', async () => {
    render(<StaffPage currentUser={USERS[1]} areas={AREAS} users={USERS} />)
    await waitFor(() => expect(screen.getByText(/Your work queue, Ahmed/)).toBeTruthy())
    expect(document.getElementById('work-queue-card')).toBeTruthy()
    expect(document.getElementById('active-complaints-card')).toBeTruthy()
    expect(screen.getAllByText(/CFX-OLD111/).length).toBeGreaterThan(0)
  })
})

describe('ledger login page (Phase 2)', () => {
  it('shows brand panel and login form, register toggle preserved', async () => {
    const user = userEvent.setup()
    render(<LoginPage onLoggedIn={() => {}} />)
    expect(screen.getByText('Your city, your record.')).toBeTruthy()
    expect(screen.getByLabelText(/email/i)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create one' }))
    expect(screen.getByLabelText(/full name/i)).toBeTruthy()
  })
})
