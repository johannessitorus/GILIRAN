import { createRoot } from 'react-dom/client'
import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, errorMessage, read, write } from './api'
import type { User } from './api'
import { FeedbackNotice, FeedbackProvider, useFeedback } from './feedback'
import { accountHeadings, isAccountPage } from './accountRoutes'
import { Schedule } from './schedule'
import './style.css'

const Swaps = lazy(async () => ({ default: (await import('./swaps')).Swaps }))
const Handovers = lazy(async () => ({ default: (await import('./handovers')).Handovers }))
const AuditLog = lazy(async () => ({ default: (await import('./audit')).AuditLog }))
const Notifications = lazy(async () => ({ default: (await import('./notifications')).Notifications }))
const AccountForm = lazy(async () => ({ default: (await import('./accounts')).AccountForm }))
const Business = lazy(async () => ({ default: (await import('./accounts')).Business }))

class PageBoundary extends Component<{ children: React.ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <section>
      <h1>Halaman gagal dimuat</h1>
      <p role="alert">Periksa koneksi lalu muat ulang halaman.</p>
      <button className="primary" onClick={() => location.reload()}>Muat ulang halaman</button>
    </section>
    return <Suspense fallback={<p role="status">Memuat halaman…</p>}>{this.props.children}</Suspense>
  }
}

const roles = { ADMIN: 'Owner', SUPERVISOR: 'Supervisor', EMPLOYEE: 'Karyawan' }

function Brand({ signedIn }: { signedIn: boolean }) {
  return <a className="brand" href={signedIn ? '#jadwal' : '#masuk'} aria-label={signedIn ? 'GILIRAN, beranda' : 'GILIRAN, masuk'}>
    <span aria-hidden="true">G</span> GILIRAN
  </a>
}

function App() {
  const showFeedback = useFeedback()
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [pending, setPending] = useState(false)
  const [authError, setAuthError] = useState('')
  const [startupError, setStartupError] = useState('')
  const [route, setRoute] = useState(() => location.hash.slice(1))
  const [page, search] = route.split('?')
  const params = new URLSearchParams(search)
  const swapPage = page === 'tukar-shift'
  const handoverPage = page === 'serah-terima'
  const notificationsPage = page === 'notifikasi'
  const detailId = params.get('id') ?? ''
  const selectedId = /^[1-9][0-9]*$/.test(detailId) ? detailId : undefined
  const auditPage = page === 'audit' && user !== null && user.role !== 'EMPLOYEE'
  const businessPage = page === 'usaha' && user?.role === 'ADMIN'
  const scheduleTitle = user ? { ADMIN: 'Jadwal usaha', SUPERVISOR: 'Jadwal tim', EMPLOYEE: 'Jadwal saya' }[user.role] : 'Masuk'
  const title = checking ? 'Memeriksa sesi' : startupError ? 'Sesi tidak dapat diperiksa'
    : isAccountPage(page) ? accountHeadings[page] : !user ? 'Masuk'
    : businessPage ? 'Kelola usaha' : auditPage ? 'Riwayat audit' : notificationsPage ? 'Notifikasi'
    : swapPage ? 'Tukar shift' : handoverPage ? 'Serah terima shift' : scheduleTitle

  useEffect(() => { document.title = title + ' | GILIRAN' }, [title])

  useEffect(() => {
    function updatePage() { setRoute(location.hash.slice(1)) }
    window.addEventListener('hashchange', updatePage)
    return () => window.removeEventListener('hashchange', updatePage)
  }, [])

  const restore = useCallback(async () => {
    setChecking(true)
    setStartupError('')
    try {
      setUser(await read<User>('/auth/me'))
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setUser(null)
      else setStartupError(errorMessage(error))
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => { void restore() }, [restore])

  const expire = useCallback(() => {
    setUser(null)
    setAuthError('')
    showFeedback('Sesi telah berakhir. Masuk kembali untuk melanjutkan.', 'info')
  }, [showFeedback])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setPending(true)
    showFeedback(null)
    setAuthError('')
    try {
      const account = await write<User>('/auth/login', 'POST', { email: fields.get('email'), password: fields.get('password') })
      setUser(account ?? await read<User>('/auth/me'))
      showFeedback('Anda sudah masuk.')
      const invite = params.get('undangan')
      if (invite && /^[a-f0-9]{64}$/.test(invite)) location.hash = `accept-invite?token=${invite}`
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) await restore()
      else setAuthError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }

  if (!checking && !startupError && isAccountPage(page)) {
    const token = params.get('token') ?? ''
    return <main className="login" tabIndex={-1}><section className="login-panel">
      <Brand signedIn={Boolean(user)} />
      <FeedbackNotice />
      <PageBoundary key={route}>
        <AccountForm mode={page} token={token} user={user} onComplete={(message) => {
          location.hash = user ? 'jadwal' : 'masuk'
          showFeedback(message)
          setAuthError('')
          if (user && page === 'reset-password') void restore()
        }} />
      </PageBoundary>
      {user && page === 'accept-invite' && <button disabled={pending} onClick={() => void logout()}>Keluar untuk ganti akun</button>}
      {authError && <p role="alert" className="error">{authError}</p>}
    </section></main>
  }

  async function logout() {
    setPending(true)
    showFeedback(null)
    setAuthError('')
    try {
      await write('/auth/logout', 'POST', {})
      setUser(null)
      showFeedback('Anda sudah keluar.')
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setUser(null)
      else setAuthError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }

  if (checking || startupError || !user) {
    return <main className="login" tabIndex={-1}>
      <section className="login-panel">
        <Brand signedIn={Boolean(user)} />
        <FeedbackNotice />
        {checking ? <p role="status">Memeriksa sesi…</p> : startupError ? <>
          <h1>{title}</h1>
          <p role="alert" className="error">{startupError}</p>
          <button className="primary" onClick={() => void restore()}>Periksa sesi lagi</button>
        </> : <>
          <h1>Masuk</h1>
          <p className="muted">Masuk dengan akun kerja untuk membuka jadwal shift.</p>
          <form onSubmit={login} className="grid gap-4">
            <label>Email<input name="email" type="email" autoComplete="username" required /></label>
            <label>Kata sandi<input name="password" type="password" autoComplete="current-password" required /></label>
            {authError && <p role="alert" className="error">{authError}</p>}
            <button className="primary" disabled={pending}>{pending ? 'Memeriksa…' : 'Masuk'}</button>
          </form>
          <div className="flex flex-wrap justify-between gap-2 text-sm text-blue-800 underline">
            <a href="#daftar">Daftarkan usaha</a>
            <a href="#lupa-sandi">Lupa kata sandi?</a>
          </div>
        </>}
      </section>
    </main>
  }

  return <>
    <header className="topbar">
      <div className="frame topbar-inner">
        <Brand signedIn />
        <nav aria-label="Navigasi utama">
          <a href="#jadwal" aria-current={swapPage || handoverPage || businessPage || auditPage || notificationsPage ? undefined : 'page'}>{scheduleTitle}</a>
          <a href="#tukar-shift" aria-current={swapPage ? 'page' : undefined}>Tukar shift</a>
          <a href="#serah-terima" aria-current={handoverPage ? 'page' : undefined}>Serah terima</a>
          <a href="#notifikasi" aria-current={notificationsPage ? 'page' : undefined}>Notifikasi</a>
          {user.role !== 'EMPLOYEE' && <a href="#audit" aria-current={auditPage ? 'page' : undefined}>Riwayat audit</a>}
          {user.role === 'ADMIN' && <a href="#usaha" aria-current={businessPage ? 'page' : undefined}>Kelola usaha</a>}
        </nav>
        <div className="account">
          <div><strong>{user.name}</strong><span>{[roles[user.role], user.business_name].filter(Boolean).join(' · ')}</span></div>
          <button disabled={pending} onClick={() => void logout()}>{pending ? 'Keluar…' : 'Keluar'}</button>
        </div>
      </div>
    </header>
    <main className="frame workspace" tabIndex={-1}>
      <FeedbackNotice />
      {authError && <p role="alert" className="error">{authError}</p>}
      <PageBoundary key={[user.id, user.role, user.organization_timezone, route].join(':')}>
        {businessPage ? <Business onExpired={expire} /> : swapPage
          ? <Swaps user={user} onExpired={expire} initialId={selectedId} />
          : handoverPage ? <Handovers user={user} onExpired={expire} initialId={selectedId} />
          : notificationsPage ? <Notifications zone={user.organization_timezone} onExpired={expire} />
          : auditPage ? <AuditLog zone={user.organization_timezone} onExpired={expire} />
          : <Schedule user={user} title={scheduleTitle} onExpired={expire} />}
      </PageBoundary>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<FeedbackProvider><App /></FeedbackProvider>)
