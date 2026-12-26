import { expect, test } from '@playwright/test'
import { DateTime } from 'luxon'

const longName = 'W'.repeat(120)
const department = { id: '1', name: longName, active: true }
const zone = 'Asia/Jakarta'
const starts = DateTime.now().setZone(zone).startOf('week').plus({ days: 2, hours: 8 })
const assignment = {
  id: '1', employee_id: '1', department_id: '1', shift_type_id: '2',
  starts_at: starts.toISO(), ends_at: starts.plus({ hours: 8 }).toISO(),
  status: 'SCHEDULED', version: 1, available_actions: ['edit', 'cancel'],
}
const list = (data) => ({ data, meta: { total: data.length } })

async function mockSession(page, role, overrides = {}) {
  const routes = {
    '/auth/me': { data: { id: '1', name: longName, business_name: longName,
      email: 'fixture@giliran.test', role, department_id: '1', organization_timezone: zone } },
    '/assignments': list([]),
    '/departments': list([]),
    '/users': list([{ id: '1', name: 'Karyawan Uji', active: true }]),
    '/shift-types': list([{ id: '2', name: 'Pagi', active: true }]),
    '/handovers': list([]),
    ...overrides,
  }
  await page.route('**/api/v1/**', (route) => {
    const resource = new URL(route.request().url()).pathname.replace('/api/v1', '')
    const response = routes[resource]
    if (typeof response === 'function') return response(route)
    return response ? route.fulfill({ json: response }) : route.fulfill({ status: 404, json: {} })
  })
}

test('Owner memuat katalog sekali, mengganti minggu dan filter, lalu menyegarkan semua halaman', async ({ page }) => {
  const requests = []
  page.on('request', request => {
    if (request.url().includes('/api/v1/')) requests.push(new URL(request.url()).pathname.split('/').pop())
  })
  const night = { ...assignment, starts_at: starts.plus({ hours: 14 }).toISO(), ends_at: starts.plus({ hours: 18 }).toISO() }
  await mockSession(page, 'ADMIN', {
    '/departments': list([department]),
    '/assignments': route => {
      const query = new URL(route.request().url()).searchParams
      const rows = query.get('page') === '1' ? [night] : [{ ...assignment, id: '2' }]
      return route.fulfill({ json: { data: rows, meta: { total: 2 } } })
    },
  })
  await page.goto('/')
  await expect(page.locator('.shift')).toHaveCount(3)
  await expect(page.locator('.shift-time').filter({ hasText: /22.00.*02.00/ })).toHaveCount(2)
  const catalog = ['departments', 'shift-types', 'users']
  expect(requests.splice(0).sort()).toEqual(['assignments', 'assignments', ...catalog, 'me'].sort())
  for (const action of [
    () => page.getByLabel('Minggu berikutnya').click(),
    () => page.getByLabel('Departemen', { exact: true }).selectOption('1'),
    () => page.getByLabel('Status', { exact: true }).selectOption('SCHEDULED'),
  ]) {
    await action()
    await expect(page.locator('.day')).toHaveCount(7)
    expect(requests.splice(0)).toEqual(['assignments', 'assignments'])
  }
  await page.getByRole('button', { name: 'Muat ulang' }).click()
  await expect(page.locator('.day')).toHaveCount(7)
  expect(requests.sort()).toEqual(['assignments', 'assignments', ...catalog])
})

test('satu halaman jadwal memakai satu GET per minggu dan katalog baru setelah pergantian akun', async ({ page }) => {
  const calls = []
  let role = 'ADMIN'
  await mockSession(page, role, {
    '/auth/me': route => route.fulfill({ json: { data: {
      id: role === 'ADMIN' ? '1' : '2', name: 'Tim Uji', role, organization_timezone: zone,
    } } }),
    '/shift-types': route => route.fulfill({ json: list([{ id: '2', name: role, active: true }]) }),
    '/assignments': route => {
      const from = new URL(route.request().url()).searchParams.get('from')
      const start = DateTime.fromISO(from).plus({ hours: 8 })
      return route.fulfill({ json: list([{ ...assignment, starts_at: start.toISO(), ends_at: start.plus({ hours: 8 }).toISO() }]) })
    },
  })
  page.on('request', request => {
    if (request.url().includes('/api/v1/')) calls.push(new URL(request.url()).pathname.split('/').pop())
  })
  await page.goto('/')
  await expect(page.locator('.shift strong')).toHaveText('ADMIN')
  expect(calls.splice(0).sort()).toEqual(['assignments', 'departments', 'me', 'shift-types', 'users'])
  await page.getByLabel('Minggu berikutnya').click()
  await expect(page.locator('.shift strong')).toHaveText('ADMIN')
  expect(calls.splice(0)).toEqual(['assignments'])
  await page.getByRole('button', { name: 'Muat ulang' }).click()
  await expect(page.locator('.shift strong')).toHaveText('ADMIN')
  expect(calls.splice(0).sort()).toEqual(['assignments', 'departments', 'shift-types', 'users'])
  role = 'EMPLOYEE'
  await page.reload()
  await expect(page.locator('.shift strong')).toHaveText('EMPLOYEE')
  expect(calls.sort()).toEqual(['assignments', 'me', 'shift-types'])
  await page.goto('/#usaha')
  await expect(page.locator('nav [aria-current=page]')).toHaveAttribute('href', '#jadwal')
  await expect(page.getByRole('link', { name: 'Kelola usaha' })).toHaveCount(0)
})

test('minggu lama yang terlambat tidak mengganti hasil terkini', async ({ page }) => {
  let release
  const held = new Promise(resolve => { release = resolve })
  let count = 0
  const calls = []
  await mockSession(page, 'ADMIN', {
    '/assignments': async route => {
      const sequence = ++count
      if (sequence === 2) await held
      const from = new URL(route.request().url()).searchParams.get('from')
      const start = DateTime.fromISO(from).plus({ hours: 8 })
      const prior = { ...assignment, starts_at: start.toISO(), ends_at: start.plus({ hours: 8 }).toISO() }
      await route.fulfill({ json: list(sequence === 3 ? [] : [prior]) })
    },
  })
  await page.goto('/')
  await expect(page.locator('.shift')).toHaveCount(1)
  page.on('request', request => calls.push(new URL(request.url()).pathname))
  const next = page.getByLabel('Minggu berikutnya')
  await next.click()
  await expect(page.getByText(/Memuat jadwal/)).toBeVisible()
  await expect.poll(() => count).toBe(2)
  await next.click()
  await expect(page.locator('.empty')).toHaveCount(7)
  release()
  expect(calls).toEqual(['/api/v1/assignments', '/api/v1/assignments'])
  await expect(page.locator('.empty')).toHaveCount(7)
})

test('katalog gagal mengunci editor sampai pulih dan sesi kedaluwarsa menghapus kalender', async ({ page }) => {
  let attempt = 0
  await mockSession(page, 'SUPERVISOR', {
    '/shift-types': route => ++attempt === 1 ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: list([{ id: '2', name: 'Pagi', active: true }]) }),
    '/assignments': route => attempt >= 2 && new URL(route.request().url()).searchParams.has('employee_id')
      ? route.fulfill({ status: 401, json: {} }) : route.fulfill({ json: list([assignment]) }),
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: /Tambah penugasan/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Muat ulang' }).click()
  await expect(page.locator('.shift')).toHaveCount(1)
  await page.getByLabel('Karyawan', { exact: true }).selectOption('1')
  await expect(page.locator('input[name=email]')).toBeVisible()
  await expect(page.locator('.shift')).toHaveCount(0)
})

test('form pemulihan menahan kiriman kedua dan tautan yang ditolak memberi alasan', async ({ page }) => {
  let release
  const held = new Promise(resolve => { release = resolve })
  let requests = 0
  await mockSession(page, 'ANON', {
    '/auth/me': route => route.fulfill({ status: 401, json: {} }),
    '/auth/forgot-password': async route => {
      requests++
      await held
      await route.fulfill({ status: 204 })
    },
    '/auth/links/reset-password': route => route.fulfill({ status: 404, json: {} }),
  })
  await page.route('**/sanctum/csrf-cookie', route => route.fulfill({
    status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=fixture; Path=/' },
  }))
  await page.goto('/#lupa-sandi')
  await page.getByLabel('Email').fill('uji@giliran.test')
  await page.keyboard.press('Enter')
  await expect.poll(() => requests).toBe(1)
  await expect(page.locator('fieldset button')).toBeDisabled()
  await page.keyboard.press('Enter')
  release()
  await expect(page.locator('.feedback-card')).toContainText('cek email')
  expect(requests).toBe(1)
  await page.goto('/#reset-password?token=' + 'a'.repeat(64))
  await page.locator('input[name=password]').fill('uji-reset-123')
  await page.locator('input[name=password_confirmation]').fill('uji-reset-123')
  await page.locator('fieldset button').click()
  await expect(page.getByRole('alert')).toContainText('kedaluwarsa')
})

test('notifikasi menampilkan pemuatan, kegagalan dan navigasi dua halaman setelah pulih', async ({ page }) => {
  let release
  const held = new Promise(resolve => { release = resolve })
  let attempt = 0
  await mockSession(page, 'EMPLOYEE', {
    '/notifications': async route => {
      if (++attempt === 1) {
        await held
        return route.fulfill({ status: 503, json: {} })
      }
      const query = new URL(route.request().url()).searchParams
      const number = Number(query.get('page'))
      const size = Number(query.get('per_page'))
      const entries = Array.from({ length: number === 1 ? size : 1 }, (_, index) => ({
        id: String(index + 1), event: 'HANDOVER_SUBMITTED', subject_id: String((number - 1) * size + index + 1),
        created_at: starts.toISO(), read_at: null,
      }))
      return route.fulfill({ json: { data: entries, meta: { total: size + 1 } } })
    },
  })
  await page.goto('/#notifikasi')
  try {
    await expect(page.getByText(/Memuat notifikasi/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Muat ulang' })).toBeDisabled()
  } finally {
    release()
  }
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: 'Muat ulang' }).click()
  const next = page.getByRole('button', { name: 'Berikutnya' })
  const previous = page.getByRole('button', { name: 'Sebelumnya' })
  await expect(previous).toBeDisabled()
  await next.click()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(next).toBeDisabled()
  await previous.click()
  await expect(page.getByRole('link', { name: /#1$/ })).toBeVisible()
  await expect(previous).toBeDisabled()
})

for (const [hash, path, loaded] of [
  ['jadwal', '/assignments', '.day'],
  ['tukar-shift', '/swaps', 'text=Belum ada permintaan tukar shift.'],
  ['serah-terima', '/handovers', 'text=Belum ada laporan serah terima.'],
  ['notifikasi', '/notifications', 'text=Belum ada notifikasi.'],
  ['audit', '/audit-logs', 'text=Belum ada aktivitas yang tercatat'],
]) {
  test(hash + ' memulihkan daftar setelah gangguan pada lima ukuran layar', async ({ page }) => {
    test.setTimeout(90_000)
    let release
    let pending
    let failing = true
    await mockSession(page, 'SUPERVISOR', {
      [path]: async route => {
        if (!failing) return route.fulfill({ json: list([]) })
        await pending
        return route.fulfill({ status: 503, json: {} })
      },
    })
    for (const width of [320, 375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      failing = true
      pending = new Promise(resolve => { release = resolve })
      await page.goto('/?width=' + width + '#' + hash)
      try {
        await expect(page.getByRole('status').filter({ hasText: /^Memuat (jadwal|permintaan|laporan|notifikasi|riwayat audit)/ })).toBeVisible()
      } finally {
        release()
      }
      await expect(page.getByRole('alert')).toContainText(/tersedia/)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      failing = false
      await page.getByRole('button', { name: 'Muat ulang', exact: true }).click()
      await expect(page.locator(loaded).first()).toBeVisible()
      await expect(page.getByRole('alert')).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  })
}

test('semua halaman sesuai peran pada lima lebar Chromium', async ({ page }) => {
  test.setTimeout(120_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', event => {
    if (event.type() === 'error' && !event.text().includes('401')) errors.push(event.text())
  })
  page.on('response', response => {
    if (response.status() >= 400 && response.status() !== 401) errors.push(new URL(response.url()).pathname)
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(new URL(request.url()).pathname)
  })
  const widths = [320, 375, 768, 1024, 1440]
  for (const role of ['ADMIN', 'SUPERVISOR', 'EMPLOYEE', 'ANON']) {
    await page.unrouteAll({ behavior: 'wait' })
    await mockSession(page, role, {
      '/swaps': list([]), '/notifications': list([]), '/audit-logs': list([]),
      '/departments': list([department]),
      ...(role === 'ANON' ? { '/auth/me': route => route.fulfill({ status: 401, json: {} }) } : {}),
    })
    const routes = role === 'ANON'
      ? ['masuk', 'daftar', 'lupa-sandi', 'verify-owner', 'accept-invite', 'reset-password']
      : ['jadwal', 'tukar-shift', 'serah-terima', 'notifikasi']
    if (['ADMIN', 'SUPERVISOR'].includes(role)) routes.push('audit')
    if (role === 'ADMIN') routes.push('usaha')
    for (const route of routes) {
      const url = '/?fixture=' + role + '-' + route + '#' + route
      await page.goto(url)
      await expect(page.locator('h1')).toHaveCount(1)
      if (role !== 'ANON') await expect(page.locator('nav [aria-current=page]')).toHaveAttribute('href', '#' + route)
      else await expect(page.locator('nav')).toHaveCount(0)
      await expect(page.locator('main [role=status]')).toHaveCount(0)
      const linkPage = ['verify-owner', 'accept-invite', 'reset-password'].includes(route)
      if (linkPage) {
        await expect(page.getByRole('alert')).toContainText('Tautan tidak lengkap')
      } else await expect(page.getByRole('alert')).toHaveCount(0)
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 })
        if (linkPage) {
          await page.goto(url)
          await expect(page.getByRole('alert')).toContainText('Tautan tidak lengkap')
          await page.goto(url + '?token=' + 'b'.repeat(64))
          await expect(page.locator('input[name=password]')).toBeVisible()
        }
        await page.locator('.brand').focus()
        await page.keyboard.press('Tab')
        await expect(page.locator(':focus-visible')).toHaveCount(1)
        await page.keyboard.press('Shift+Tab')
        await expect(page.locator('.brand')).toBeFocused()
        const small = await page.locator('button, a[href], select, input:not([type=hidden]), textarea').evaluateAll(nodes =>
          nodes.filter(node => {
            const rect = node.getBoundingClientRect()
            return rect.width && (rect.width < 44 || rect.height < 44)
          }).map(node => [node.tagName, node.textContent.slice(0, 25)]))
        if (process.env.GILIRAN_AUDIT) {
          console.log(role, route, width, JSON.stringify(small))
          if ([320, 1440].includes(width)) await page.screenshot({
            path: '../anti-slop/audit-002-bukti/' + role + '-' + route + '-' + width + '.png', fullPage: true,
          })
        }
        expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), role + route + width).toBe(width)
        expect.soft(small, role + route + width).toEqual([])
        if (width === 320) {
          await page.locator('html').evaluate(root => { root.style.fontSize = '200%' })
          if (process.env.GILIRAN_AUDIT && role === 'ANON') await page.screenshot({
            path: '../anti-slop/audit-002-bukti/teks-200-' + route + '.png', fullPage: true,
          })
          expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), '200% ' + role + route).toBe(width)
          await page.locator('html').evaluate(root => { root.style.removeProperty('font-size') })
        }
      }
    }
  }
  expect(errors).toEqual([])
})

test('unduhan halaman yang gagal bisa dipulihkan dari tautan langsung', async ({ page }) => {
  await mockSession(page, 'EMPLOYEE', { '/notifications': list([]) })
  await page.route('**/src/notifications.tsx*', route => route.abort(), { times: 1 })
  await page.goto('/#notifikasi')
  await page.getByRole('button', { name: /Muat ulang halaman/ }).click()
  await expect(page.getByText('Belum ada notifikasi.')).toBeVisible()
  await expect(page).toHaveURL(/#notifikasi$/)
})

test('nama 120 karakter tidak membuat Kelola usaha melebar, dan kontrol dapat disentuh', async ({ page }) => {
  await mockSession(page, 'ADMIN', { '/departments': list([department]) })
  await page.goto('/#usaha')
  await expect(page.getByRole('listitem').filter({ hasText: longName })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Kirim undangan' })).toBeEnabled()
  const departmentControl = page.locator('select[name=department_id]')
  await expect(departmentControl).toHaveCSS('cursor', 'pointer')
  const contrast = await departmentControl.evaluate((control) => {
    const context = document.createElement('canvas').getContext('2d')
    const styles = getComputedStyle(control)
    function luminance(color) {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const rgb = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
      return rgb.map((byte) => byte / 255)
        .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, channel) => sum + value * [0.2126, 0.7152, 0.0722][channel], 0)
    }
    const values = [styles.borderTopColor, styles.backgroundColor].map(luminance)
    return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05)
  })
  expect(contrast).toBeGreaterThanOrEqual(3)
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const dimensions = await page.locator('.topbar nav a, .account button, #invite-department + select').evaluateAll(
      (controls) => controls.map((control) => {
        const rect = control.getBoundingClientRect()
        return [rect.width, rect.height]
      }),
    )
    expect(dimensions.every(([w, h]) => w >= 44 && h >= 44)).toBe(true)
  }
  await page.getByRole('link', { name: 'Jadwal usaha' }).click()
  await expect(page.getByRole('link', { name: 'Jadwal usaha' })).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveTitle('Jadwal usaha | GILIRAN')
  const next = page.getByRole('button', { name: 'Minggu berikutnya' })
  await expect(next).toHaveCSS('cursor', 'pointer')
  const rect = await next.boundingBox()
  expect(rect.width).toBeGreaterThanOrEqual(44)
  expect(rect.height).toBeGreaterThanOrEqual(44)
  await next.click()
})

test('daftar departemen membedakan memuat, gagal, kosong, dan siap', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 })
  let attempt = 0
  let release
  const first = new Promise(resolve => { release = resolve })
  await mockSession(page, 'ADMIN', {
    '/departments': async (route) => {
      if (route.request().method() === 'POST') return route.fulfill({ status: 201, json: { data: department } })
      attempt++
      if (attempt === 1) {
        await first
        return route.fulfill({ status: 503, json: {} })
      }
      return route.fulfill({ json: list(attempt === 2 ? [] : [department]) })
    },
    '/auth/invitations': (route) => route.fulfill({ status: 204 }),
  })
  await page.route('**/sanctum/csrf-cookie', (route) => route.fulfill({
    status: 204, headers: { 'Set-Cookie': 'XSRF-TOKEN=fixture; Path=/' },
  }))
  await page.goto('/#usaha')
  const invite = page.getByRole('button', { name: 'Kirim undangan' })
  const availability = page.locator('#invite-availability')
  try {
    await expect(availability.getByRole('status')).toHaveText(/Memuat daftar/)
    await expect(invite).toBeDisabled()
  } finally {
    release()
  }
  await expect(availability.getByRole('alert')).toHaveText(/gagal dimuat/)
  await expect(invite).toBeDisabled()
  await page.getByRole('button', { name: 'Muat ulang daftar' }).click()
  await expect(availability.getByRole('status')).toHaveText(/Tambahkan satu/)
  await expect(invite).toBeDisabled()
  await page.getByRole('textbox', { name: 'Nama cabang atau departemen' }).fill('Cabang Uji')
  await page.getByRole('button', { name: 'Tambahkan cabang atau departemen' }).click()
  const notice = page.locator('main .feedback-card')
  await expect(notice).toContainText('Cabang atau departemen ditambahkan.')
  if (process.env.GILIRAN_AUDIT) await page.screenshot({ path: '../anti-slop/audit-002-bukti/undangan.png', fullPage: true })
  await page.getByRole('textbox', { name: 'Email anggota' }).fill('anggota@giliran.test')
  await page.locator('select[name=department_id]').selectOption(department.id)
  await invite.click()
  await expect(notice).toContainText('Undangan dikirim.')
  await expect(page.getByRole('status').filter({ hasText: 'Undangan dikirim.' })).toHaveCount(1)
  const dismiss = page.getByRole('button', { name: 'Tutup pemberitahuan' })
  await dismiss.focus()
  await page.keyboard.press('Enter')
  await expect(notice).toHaveCount(0)
  await expect(page.getByRole('main')).toBeFocused()
})

test('dialog tambah, ubah, dan batalkan mengembalikan fokus ke tombol pemicu', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 })
  await mockSession(page, 'SUPERVISOR', { '/assignments': list([assignment]) })
  await page.goto('/#jadwal')
  const dialog = page.getByRole('dialog')
  for (const name of [/Tambah penugasan/, /^Ubah$/, /^Batalkan$/]) {
    const trigger = page.getByRole('button', { name })
    await expect(trigger).toBeEnabled()
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    await trigger.click()
    await dialog.getByRole('button', { name: 'Tutup' }).click()
    await expect(trigger).toBeFocused()
  }
})

test('draf membedakan minggu kosong, shift yang sudah dilaporkan, dan kegagalan pemuatan', async ({ page }) => {
  let attempt = 0
  await mockSession(page, 'EMPLOYEE', {
    '/handovers': list([{ id: '3', source_assignment_id: assignment.id, status: 'DRAFT' }]),
    '/assignments': (route) => {
      attempt++
      return attempt === 3 ? route.fulfill({ status: 503, json: {} })
        : route.fulfill({ json: list(attempt === 1 ? [] : [assignment]) })
    },
  })
  await page.goto('/#serah-terima')
  await page.getByRole('button', { name: 'Buat draf' }).click()
  const status = page.locator('#draft-outgoing-status')
  const next = page.getByRole('button', { name: 'Minggu berikutnya' })
  await expect(status).toHaveText(/Tidak ada shift keluar/)
  await expect(page.getByRole('button', { name: 'Simpan draf' })).toBeDisabled()
  await next.click()
  await expect(status).toHaveText(/sudah punya laporan/)
  await expect(page.getByRole('button', { name: 'Simpan draf' })).toBeDisabled()
  await next.click()
  await expect(status.getByRole('alert')).toHaveText(/Shift keluar gagal dimuat/)
  await page.getByRole('button', { name: 'Coba lagi' }).click()
  await expect(status).toHaveText(/sudah punya laporan/)
})

test('rincian serah terima menjelaskan isian kosong dan menampilkan isi yang ada', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 })
  const report = {
    id: '3', source_assignment_id: '1', recipient_assignment_id: '2', draft_owner_id: '1',
    status: 'DRAFT', summary: null, issues: ' \n ', version: 1, tasks: [],
  }
  const completeReport = { ...report, id: '4', source_assignment_id: '2',
    recipient_assignment_id: '5', summary: 'Stok sudah diperiksa.', issues: 'Satu stok belum tercatat.' }
  await mockSession(page, 'ADMIN', {
    '/handovers': list([report, completeReport]),
    '/handovers/3': { data: report },
    '/handovers/4': { data: completeReport },
    '/assignments/1': { data: assignment },
    '/assignments/2': { data: { ...assignment, id: '2' } },
    '/assignments/5': { data: { ...assignment, id: '5' } },
  })
  await page.goto('/#serah-terima?id=3')
  const detail = page.getByRole('region', { name: 'Rincian laporan' })
  await expect(detail.getByText('Ringkasan belum diisi.', { exact: true })).toBeVisible()
  await expect(detail.getByText('Tidak ada kendala yang dicatat.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Laporan #4/ }).click()
  await expect(detail.getByText('Stok sudah diperiksa.', { exact: true })).toBeVisible()
  await expect(detail.getByText('Satu stok belum tercatat.', { exact: true })).toBeVisible()
})

test('kegagalan pemeriksaan sesi memiliki judul dan bisa dipulihkan', async ({ page }) => {
  let attempt = 0
  await mockSession(page, 'ADMIN', {
    '/auth/me': (route) => route.fulfill({ status: attempt++ === 0 ? 503 : 401, json: {} }),
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sesi tidak dapat diperiksa' })).toBeVisible()
  await expect(page).toHaveTitle('Sesi tidak dapat diperiksa | GILIRAN')
  await expect(page.getByRole('alert')).toHaveText('Layanan sedang tidak tersedia. Coba lagi.')
  await page.getByRole('button', { name: 'Periksa sesi lagi' }).click()
  await expect(page.getByRole('heading', { name: 'Masuk' })).toBeVisible()
})

test('Tukar shift memuat ulang daftar dari kepala halaman pada HP dan desktop', async ({ page }) => {
  let attempt = 0
  await mockSession(page, 'SUPERVISOR', {
    '/swaps': (route) => ++attempt === 1 ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: list([]) }),
  })
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/#tukar-shift')
  await expect(page.getByRole('alert')).toHaveText(/^Daftar permintaan gagal dimuat\./)
  const reload = page.locator('main header').getByRole('button', { name: 'Muat ulang', exact: true })
  await reload.click()
  await expect(page.getByText('Belum ada permintaan tukar shift.')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  const reloaded = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/swaps')
  await reload.click()
  expect((await reloaded).status()).toBe(200)
  await expect(page.getByRole('region', { name: 'Daftar permintaan' })).toHaveCSS('box-shadow', 'none')
})
