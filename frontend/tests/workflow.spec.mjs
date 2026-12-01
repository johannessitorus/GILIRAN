import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { DateTime } from 'luxon'

const container = 'giliran-e2e-api'
const zone = 'Asia/Jakarta'

function docker(...args) {
  return execFileSync('docker', ['exec', '-w', '/srv/giliran', container, ...args], {
    encoding: 'utf8', timeout: 15_000, maxBuffer: 8 * 1024 * 1024,
  })
}

function mailLink(email, purpose) {
  const log = docker('cat', '/srv/giliran/storage/logs/laravel.log')
  const marker = 'To: ' + email
  const offset = log.lastIndexOf(marker)
  if (offset < 0) return null
  const following = log.slice(offset + marker.length).split(/\r?\nTo: /, 1)[0]
  const decoded = following.replace(/=\r?\n/g, '').replace(/=3D/gi, '=')
  return decoded.match(new RegExp('http://localhost:5174/#' + purpose + '\\?token=[a-f0-9]{64}'))?.[0] ?? null
}

async function confirmAccount(page, account, purpose, password) {
  let link
  await expect.poll(() => Boolean(link = mailLink(account.email, purpose)), {
    message: 'Tautan akun harus tersedia di log mailer lokal',
  }).toBe(true)
  await page.goto(link)
  if (purpose === 'accept-invite') await page.getByRole('textbox', { name: 'Nama', exact: true }).fill(account.name)
  await page.getByLabel('Kata sandi baru', { exact: true }).fill(password)
  await page.getByLabel('Ulangi kata sandi').fill(password)
  const submit = { 'verify-owner': 'Aktifkan akun Owner', 'accept-invite': 'Terima undangan',
    'reset-password': 'Buat kata sandi baru' }[purpose]
  await page.getByRole('button', { name: submit, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible()
}

async function login(page, account, password, heading) {
  await page.goto('/#masuk')
  await page.getByLabel('Email', { exact: true }).fill(account.email)
  await page.getByLabel('Kata sandi', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click()
}

async function logout(page) {
  await page.getByRole('button', { name: 'Keluar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible()
}

async function submit(page, method, path, status, action) {
  const responsePromise = page.waitForResponse((response) =>
    response.request().method() === method && new URL(response.url()).pathname === '/api/v1' + path)
  await action()
  const response = await responsePromise
  expect(response.status(), method + ' ' + path).toBe(status)
  await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click()
  return (await response.json()).data
}

test('Owner, Supervisor, dan Karyawan menyelesaikan alur utama lewat API Laravel lokal', async ({ page, request }) => {
  test.setTimeout(150_000)
  const health = await request.get('http://127.0.0.1:8002/up')
  expect(health.ok(), 'Jalankan API Docker pengujian seperti di frontend/README.md').toBe(true)
  expect(docker('printenv', 'GILIRAN_E2E_FIXTURES').trim()).toBe('1')
  expect(docker('printenv', 'MAIL_MAILER').trim()).toBe('log')

  const suffix = randomBytes(6).toString('hex')
  const password = randomBytes(16).toString('hex')
  const owner = { name: 'Owner Uji', email: `owner-${suffix}@giliran.test` }
  const invitees = [
    { name: 'Supervisor Uji', email: `supervisor-${suffix}@giliran.test`, role: 'SUPERVISOR' },
    { name: 'Karyawan Satu', email: `satu-${suffix}@giliran.test`, role: 'EMPLOYEE' },
    { name: 'Karyawan Dua', email: `dua-${suffix}@giliran.test`, role: 'EMPLOYEE' },
  ]
  const [supervisor, outgoing, recipient] = invitees
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Daftarkan usaha' }).click()
  await page.getByRole('textbox', { name: 'Nama', exact: true }).fill(owner.name)
  await page.getByRole('textbox', { name: 'Nama usaha' }).fill('Usaha Uji ' + suffix)
  await page.getByRole('textbox', { name: 'Email' }).fill(owner.email)
  await page.getByRole('button', { name: 'Kirim tautan' }).click()
  await expect(page.getByText(/cek email Anda untuk membuka tautan aktivasi/)).toBeVisible()
  await confirmAccount(page, owner, 'verify-owner', password)
  await login(page, owner, password, 'Jadwal organisasi')

  await page.getByRole('link', { name: 'Kelola usaha' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Utama' })).toBeVisible()
  await page.getByLabel('Nama cabang atau departemen').fill('Operasional Uji')
  const department = await submit(page, 'POST', '/departments', 201, () =>
    page.getByRole('button', { name: 'Tambahkan cabang atau departemen' }).click())
  for (const account of invitees) {
    await page.getByLabel('Email anggota').fill(account.email)
    await page.locator('select[name=role]').selectOption(account.role)
    await page.locator('select[name=department_id]').selectOption(department.id)
    await page.getByRole('button', { name: 'Kirim undangan' }).click()
    await expect(page.getByLabel('Email anggota')).toHaveValue('')
    await page.getByRole('button', { name: 'Tutup pemberitahuan' }).click()
  }
  await logout(page)
  for (const account of invitees) await confirmAccount(page, account, 'accept-invite', password)

  const fixture = JSON.parse(docker('php', 'tests/Fixtures/frontend_e2e.php', supervisor.email, outgoing.email, recipient.email))
  const nextWeek = DateTime.now().setZone(zone).startOf('week').plus({ weeks: 1 })
  await login(page, supervisor, password, 'Jadwal tim')
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  const future = []
  for (const [index, account] of [outgoing, recipient].entries()) {
    const day = nextWeek.plus({ days: index + 2 }).toISODate()
    await page.getByRole('button', { name: /Tambah penugasan/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('select[name=employee_id]').selectOption(fixture.employees[account.email])
    await dialog.locator('select[name=shift_type_id]').selectOption(fixture.type)
    await dialog.getByLabel('Tanggal mulai').fill(day)
    await dialog.getByLabel('Jam mulai').fill('08.00')
    await dialog.getByLabel('Tanggal selesai').fill(day)
    await dialog.getByLabel('Jam selesai').fill('16.00')
    future.push(await submit(page, 'POST', '/assignments', 201, () =>
      dialog.getByRole('button', { name: 'Simpan', exact: true }).click()))
    await expect(dialog).toBeHidden()
  }
  await expect(page.locator('.shift-time').filter({ hasText: '08.00' })).toHaveCount(2)
  await logout(page)

  await login(page, outgoing, password, 'Jadwal saya')
  await expect(page.getByRole('link', { name: 'Riwayat audit' })).toHaveCount(0)
  const forbiddenAudit = await page.request.get('/api/v1/audit-logs', {
    headers: { Accept: 'application/json', Referer: 'http://localhost:5174/' },
  })
  expect(forbiddenAudit.status()).toBe(403)
  await page.getByRole('link', { name: 'Tukar shift', exact: true }).click()
  await page.getByRole('button', { name: 'Ajukan pertukaran' }).click()
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  await page.getByLabel('Shift saya').selectOption(future[0].id)
  await page.getByLabel('Shift rekan').selectOption(future[1].id)
  await page.getByLabel('Alasan pertukaran').fill('Uji pertukaran melalui browser.')
  const swap = await submit(page, 'POST', '/swaps', 201, () =>
    page.getByRole('button', { name: 'Kirim permintaan' }).click())
  expect(swap.status).toBe('PENDING_PEER')
  await logout(page)

  await login(page, recipient, password, 'Jadwal saya')
  await page.goto('/#tukar-shift?id=' + swap.id)
  const accepted = await submit(page, 'POST', '/swaps/' + swap.id + '/accept', 200, () =>
    page.getByRole('button', { name: 'Terima', exact: true }).click())
  expect(accepted.status).toBe('PENDING_APPROVAL')
  await logout(page)

  await login(page, supervisor, password, 'Jadwal tim')
  await page.goto('/#tukar-shift?id=' + swap.id)
  const approved = await submit(page, 'POST', '/swaps/' + swap.id + '/approve', 200, () =>
    page.getByRole('button', { name: 'Setujui', exact: true }).click())
  expect(approved.status).toBe('APPROVED')
  await page.getByRole('link', { name: 'Jadwal tim' }).click()
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  for (const [index, account] of [recipient, outgoing].entries()) {
    const swapped = await page.request.get('/api/v1/assignments/' + future[index].id, {
      headers: { Accept: 'application/json', Referer: 'http://localhost:5174/' },
    })
    expect(swapped.status()).toBe(200)
    expect((await swapped.json()).data.employee_id).toBe(fixture.employees[account.email])
  }
  await logout(page)

  await login(page, outgoing, password, 'Jadwal saya')
  await page.getByRole('link', { name: 'Serah terima' }).click()
  await page.getByRole('button', { name: 'Buat draf' }).click()
  if (DateTime.fromISO(fixture.day, { zone }) < DateTime.now().setZone(zone).startOf('week')) {
    await page.getByRole('button', { name: 'Minggu sebelumnya' }).click()
  }
  await page.getByLabel('Shift keluar').selectOption(fixture.outgoing)
  await page.getByRole('textbox', { name: 'Ringkasan' }).fill('Stok pagi sudah diperiksa.')
  const report = await submit(page, 'POST', '/handovers', 201, () =>
    page.getByRole('button', { name: 'Simpan draf' }).click())
  expect(report.recipient_assignment_id).toBe(fixture.recipient)
  await page.getByText('Tambah tugas', { exact: true }).click()
  await page.getByLabel('Judul tugas').fill('Periksa stok rak kedua')
  const task = await submit(page, 'POST', '/handovers/' + report.id + '/tasks', 201, () =>
    page.getByRole('button', { name: 'Simpan tugas' }).click())
  const sent = await submit(page, 'POST', '/handovers/' + report.id + '/submit', 200, () =>
    page.getByRole('button', { name: 'Kirim laporan' }).click())
  expect(sent.status).toBe('SUBMITTED')
  await logout(page)

  await login(page, recipient, password, 'Jadwal saya')
  await page.getByRole('link', { name: 'Notifikasi' }).click()
  const notification = page.getByRole('link', { name: 'Buka laporan serah terima #' + report.id })
  await expect(notification).toBeVisible()
  await notification.click()
  const acknowledged = await submit(page, 'POST', '/handovers/' + report.id + '/acknowledge', 200, () =>
    page.getByRole('button', { name: 'Akui penerimaan' }).click())
  expect(acknowledged.status).toBe('ACKNOWLEDGED')
  await expect(page.getByText(/Periksa stok rak kedua.*Terbuka/)).toBeVisible()
  await page.locator('select[name=status]').selectOption('DONE')
  const completed = await submit(page, 'PATCH', '/handovers/' + report.id + '/tasks/' + task.id, 200, () =>
    page.getByRole('button', { name: 'Simpan status' }).click())
  expect(completed.status).toBe('DONE')
  await logout(page)

  await login(page, owner, password, 'Jadwal organisasi')
  await page.getByRole('link', { name: 'Riwayat audit' }).click()
  for (const title of [/Status tugas diubah/, /Penerimaan diakui/, /Pemilik shift ditukar/]) {
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible()
  }
  await logout(page)
  await page.getByRole('link', { name: 'Lupa kata sandi?' }).click()
  await page.getByRole('textbox', { name: 'Email' }).fill(owner.email)
  await page.getByRole('button', { name: 'Kirim tautan' }).click()
  await expect(page.getByText(/cek email Anda untuk membuka tautan reset/)).toBeVisible()
  const newPassword = randomBytes(16).toString('hex')
  await confirmAccount(page, owner, 'reset-password', newPassword)
  await login(page, owner, newPassword, 'Jadwal organisasi')
  await logout(page)
})
