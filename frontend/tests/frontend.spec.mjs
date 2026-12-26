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
  const first = Promise.withResolvers()
  await mockSession(page, 'ADMIN', {
    '/departments': async (route) => {
      if (route.request().method() === 'POST') return route.fulfill({ status: 201, json: { data: department } })
      attempt++
      if (attempt === 1) {
        await first.promise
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
    first.resolve()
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
