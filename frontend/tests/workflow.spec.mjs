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
  return (await response.json()).data
}

test('Owner, Supervisor, dan Karyawan menyelesaikan alur utama lewat API Laravel lokal', async ({ page, request }) => {
  test.setTimeout(150_000)
  const health = await request.get('http://127.0.0.1:8002/up')
  expect(health.ok(), 'Jalankan API Docker pengujian seperti di frontend/README.md').toBe(true)
  expect(docker('printenv', 'GILIRAN_E2E_FIXTURES').trim()).toBe('1')
  expect(docker('printenv', 'MAIL_MAILER').trim()).toBe('log')
  expect(docker('printenv', 'DB_DATABASE').trim()).toMatch(/^giliran_test/)

  const suffix = randomBytes(6).toString('hex')
  const password = randomBytes(16).toString('hex')
  const owner = { name: 'Owner Uji', email: `owner-${suffix}@giliran.test` }
  const invitees = [
    { name: 'Supervisor Uji', email: `supervisor-${suffix}@giliran.test`, role: 'SUPERVISOR' },
    { name: 'Karyawan Satu', email: `satu-${suffix}@giliran.test`, role: 'EMPLOYEE' },
    { name: 'Karyawan Dua', email: `dua-${suffix}@giliran.test`, role: 'EMPLOYEE' },
  ]
  const replacement = { name: 'Karyawan Pengganti', email: `ganti-${suffix}@giliran.test`, role: 'EMPLOYEE' }
  invitees.push(replacement)
  const [supervisor, outgoing, recipient] = invitees
  await page.setViewportSize({ width: 375, height: 900 })
  await page.goto('/')
  await page.getByRole('link', { name: 'Daftarkan usaha' }).click()
  await page.getByRole('textbox', { name: 'Nama', exact: true }).fill(owner.name)
  await page.getByRole('textbox', { name: 'Nama usaha' }).fill('Usaha Uji ' + suffix)
  await page.getByRole('textbox', { name: 'Email' }).fill(owner.email)
  await page.getByRole('button', { name: 'Kirim tautan' }).click()
  await expect(page.locator('main .feedback-card')).toContainText('cek email Anda untuk membuka tautan aktivasi')
  await confirmAccount(page, owner, 'verify-owner', password)
  await login(page, owner, password, 'Jadwal usaha')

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
  }
  await logout(page)
  for (const account of invitees) await confirmAccount(page, account, 'accept-invite', password)

  const fixturePath = 'tests/Fixtures/frontend_e2e.php'
  const fixture = JSON.parse(docker('php', fixturePath, supervisor.email, outgoing.email, recipient.email, replacement.email))
  const nextWeek = DateTime.now().setZone(zone).startOf('week').plus({ weeks: 1 })
  await login(page, supervisor, password, 'Jadwal tim')
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  const future = []
  for (const [index, account] of [outgoing, recipient, outgoing, recipient, outgoing, recipient, outgoing].entries()) {
    const conflict = index === 6
    const day = conflict ? nextWeek.plus({ days: 2 }) : nextWeek.plus({ days: [2, 3, 4, 5, 9, 10][index] })
    if (conflict) {
      await expect(page.locator('.shift-time').filter({ hasText: '08.00' })).toHaveCount(2)
      await page.getByRole('button', { name: 'Minggu sebelumnya' }).click()
    }
    await page.getByRole('button', { name: /Tambah penugasan/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.locator('select[name=employee_id]').selectOption(fixture.employees[account.email])
    await dialog.locator('select[name=shift_type_id]').selectOption(fixture.type)
    await dialog.getByLabel('Tanggal mulai').fill(day.toISODate())
    await dialog.getByLabel('Jam mulai').fill('08.00')
    await dialog.getByLabel('Tanggal selesai').fill(day.toISODate())
    await dialog.getByLabel('Jam selesai').fill('16.00')
    const saved = await submit(page, 'POST', '/assignments', conflict ? 409 : 201, () =>
      dialog.getByRole('button', { name: 'Simpan', exact: true }).click())
    if (conflict) {
      await expect(dialog.getByRole('alert')).toHaveText('Penugasan bertumpang tindih dengan shift lain.')
      await dialog.getByLabel('Jam mulai').fill('18.00')
      await dialog.getByLabel('Jam selesai').fill('22.00')
      await submit(page, 'POST', '/assignments', 409, () =>
        dialog.getByRole('button', { name: 'Simpan', exact: true }).click())
      await expect(dialog.getByRole('alert')).toHaveText('Jeda istirahat antara penugasan terlalu pendek.')
      await dialog.getByRole('button', { name: 'Tutup', exact: true }).click()
    } else future.push(saved)
    await expect(dialog).toBeHidden()
    if (index === 4) await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  }
  await expect(page.locator('.shift-time').filter({ hasText: '08.00' })).toHaveCount(4)
  await page.getByRole('button', { name: /Tambah penugasan/ }).click()
  const extra = page.getByRole('dialog')
  await extra.locator('select[name=employee_id]').selectOption(fixture.employees[outgoing.email])
  await extra.locator('select[name=shift_type_id]').selectOption(fixture.type)
  await extra.getByLabel('Tanggal mulai').fill(nextWeek.plus({ days: 6 }).toISODate())
  await extra.getByLabel('Jam mulai').fill('22.00')
  await extra.getByLabel('Tanggal selesai').fill(nextWeek.plus({ days: 7 }).toISODate())
  await extra.getByLabel('Jam selesai').fill('06.00')
  const overnight = await submit(page, 'POST', '/assignments', 201, () =>
    extra.getByRole('button', { name: 'Simpan', exact: true }).click())
  const night = page.locator('.shift').filter({ hasText: '22.00' })
  await night.getByRole('button', { name: 'Ubah' }).click()
  await extra.getByLabel('Jam selesai').fill('05.30')
  await submit(page, 'PATCH', '/assignments/' + overnight.id, 200, () =>
    extra.getByRole('button', { name: 'Simpan', exact: true }).click())
  await expect(night).toContainText('05.30')
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  await expect(night).toContainText('05.30')
  await night.getByRole('button', { name: 'Batalkan' }).click()
  await submit(page, 'POST', '/assignments/' + overnight.id + '/cancel', 200, () =>
    extra.getByRole('button', { name: 'Ya, batalkan' }).click())
  await expect(night).toContainText('Dibatalkan')
  await logout(page)

  await login(page, outgoing, password, 'Jadwal saya')
  await expect(page.getByRole('link', { name: 'Riwayat audit' })).toHaveCount(0)
  const forbiddenAudit = await page.request.get('/api/v1/audit-logs', {
    headers: { Accept: 'application/json', Referer: 'http://localhost:5174/' },
  })
  expect(forbiddenAudit.status()).toBe(403)
  await page.getByRole('link', { name: 'Tukar shift', exact: true }).click()
  const swaps = []
  for (const index of [0, 0, 0, 2, 4]) {
    await page.getByRole('button', { name: 'Ajukan pertukaran' }).click()
    await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
    if (index === 4) await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
    await page.getByLabel('Shift saya').selectOption(future[index].id)
    await page.getByLabel('Shift rekan').selectOption(future[index + 1].id)
    await page.getByLabel('Alasan pertukaran').fill('Uji pertukaran melalui browser.')
    const created = await submit(page, 'POST', '/swaps', 201, () =>
      page.getByRole('button', { name: 'Kirim permintaan' }).click())
    expect(created.status).toBe('PENDING_PEER')
    if (swaps.length === 0) {
      docker('php', fixturePath, 'expire-swap', outgoing.email, created.id)
      await page.goto('/#tukar-shift?id=' + created.id)
      await expect(page.locator('section[aria-labelledby=swap-detail] dd').filter({ hasText: /^Kedaluwarsa$/ })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Batalkan permintaan' })).toHaveCount(0)
    } else if (swaps.length === 1) {
      await page.goto('/#tukar-shift?id=' + created.id)
      const cancelled = await submit(page, 'POST', '/swaps/' + created.id + '/cancel', 200, () =>
        page.getByRole('button', { name: 'Batalkan permintaan' }).click())
      expect(cancelled.status).toBe('CANCELLED')
    }
    swaps.push(created)
  }
  const [, , swap, refused, review] = swaps
  await page.goto('/#serah-terima')
  await page.getByRole('button', { name: 'Buat draf' }).click()
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  await page.getByLabel('Shift keluar').selectOption(future[4].id)
  await page.getByLabel('Ringkasan').fill('Periksa lemari sebelum penutupan.')
  const draft = await submit(page, 'POST', '/handovers', 201, () =>
    page.getByRole('button', { name: 'Simpan draf' }).click())
  expect(draft.recipient_assignment_id).toBe(future[5].id)
  await logout(page)

  await login(page, recipient, password, 'Jadwal saya')
  await page.goto('/#tukar-shift?id=' + refused.id)
  const rejected = await submit(page, 'POST', '/swaps/' + refused.id + '/peer-reject', 200, () =>
    page.getByRole('button', { name: 'Tolak', exact: true }).click())
  expect(rejected.status).toBe('REJECTED')
  await page.goto('/#tukar-shift?id=' + review.id)
  const pending = await submit(page, 'POST', '/swaps/' + review.id + '/accept', 200, () =>
    page.getByRole('button', { name: 'Terima', exact: true }).click())
  expect(pending.status).toBe('PENDING_APPROVAL')
  await page.goto('/#tukar-shift?id=' + swap.id)
  const accepted = await submit(page, 'POST', '/swaps/' + swap.id + '/accept', 200, () =>
    page.getByRole('button', { name: 'Terima', exact: true }).click())
  expect(accepted.status).toBe('PENDING_APPROVAL')
  await logout(page)

  await page.setViewportSize({ width: 1440, height: 900 })
  await login(page, supervisor, password, 'Jadwal tim')
  await page.goto('/#tukar-shift?id=' + review.id)
  const denied = await submit(page, 'POST', '/swaps/' + review.id + '/reject', 200, () =>
    page.getByRole('button', { name: 'Tolak', exact: true }).click())
  expect(denied.status).toBe('REJECTED')
  await page.goto('/#tukar-shift?id=' + swap.id)
  const approved = await submit(page, 'POST', '/swaps/' + swap.id + '/approve', 200, () =>
    page.getByRole('button', { name: 'Setujui', exact: true }).click())
  expect(approved.status).toBe('APPROVED')
  await page.getByRole('link', { name: 'Jadwal tim' }).click()
  await page.getByRole('button', { name: 'Minggu berikutnya' }).click()
  for (const [index, account] of [recipient, outgoing, outgoing, recipient, outgoing, recipient].entries()) {
    const swapped = await page.request.get('/api/v1/assignments/' + future[index].id, {
      headers: { Accept: 'application/json', Referer: 'http://localhost:5174/' },
    })
    expect(swapped.status()).toBe(200)
    expect((await swapped.json()).data.employee_id).toBe(fixture.employees[account.email])
  }
  const assignmentPath = '/api/v1/assignments/' + future[4].id
  const cookie = (await page.context().cookies()).find(entry => entry.name === 'XSRF-TOKEN')
  const changed = await page.request.patch(assignmentPath, {
    headers: { Accept: 'application/json', Referer: 'http://localhost:5174/', 'X-XSRF-TOKEN': decodeURIComponent(cookie.value) },
    data: { employee_id: fixture.employees[replacement.email], version: future[4].version },
  })
  expect(changed.status()).toBe(200)
  await logout(page)

  await page.setViewportSize({ width: 375, height: 900 })
  await login(page, replacement, password, 'Jadwal saya')
  await page.goto('/#serah-terima?id=' + draft.id)
  const adopted = await submit(page, 'POST', '/handovers/' + draft.id + '/adopt', 200, () =>
    page.getByRole('button', { name: 'Ambil alih draf' }).click())
  expect(adopted.summary).toBe(draft.summary)
  expect(adopted.draft_owner_id).toBe(fixture.employees[replacement.email])
  await logout(page)
  await login(page, outgoing, password, 'Jadwal saya')
  const hidden = await page.request.get('/api/v1/handovers/' + draft.id, {
    headers: { Accept: 'application/json', Referer: 'http://localhost:5174/' },
  })
  expect(hidden.status()).toBe(404)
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
  const addTask = page.getByText('Tambah tugas', { exact: true })
  await expect(addTask).toBeVisible()
  await expect(page.locator('main .feedback-card')).toContainText('Draf dibuat.')
  if (process.env.GILIRAN_AUDIT) await page.screenshot({ path: '../anti-slop/audit-002-bukti/tugas.png', fullPage: true })
  await addTask.click()
  await page.getByLabel('Judul tugas').fill('Periksa stok rak kedua')
  const task = await submit(page, 'POST', '/handovers/' + report.id + '/tasks', 201, () =>
    page.getByRole('button', { name: 'Simpan tugas' }).click())
  const sent = await submit(page, 'POST', '/handovers/' + report.id + '/submit', 200, () =>
    page.getByRole('button', { name: 'Kirim laporan' }).click())
  expect(sent.status).toBe('SUBMITTED')
  await expect(page.getByRole('heading', { name: 'Laporan #' + report.id + ' · Terkirim' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Akui penerimaan' })).toHaveCount(0)
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === 'XSRF-TOKEN')
  expect(csrf).toBeDefined()
  const forbiddenAcknowledgement = await page.request.post('/api/v1/handovers/' + report.id + '/acknowledge', {
    headers: { Accept: 'application/json', Referer: 'http://localhost:5174/', 'X-XSRF-TOKEN': decodeURIComponent(csrf.value) },
    data: { version: sent.version },
  })
  expect(forbiddenAcknowledgement.status()).toBe(403)
  await logout(page)

  await login(page, recipient, password, 'Jadwal saya')
  await page.getByRole('link', { name: 'Notifikasi' }).click()
  const notification = page.getByRole('link', { name: 'Buka laporan serah terima #' + report.id })
  await expect(notification).toBeVisible()
  const mark = page.getByRole('listitem').filter({ has: notification }).getByRole('button', { name: 'Tandai dibaca' })
  await mark.click()
  await expect(mark).toBeDisabled()
  await page.reload()
  await expect(mark).toBeDisabled()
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

  await login(page, owner, password, 'Jadwal usaha')
  await page.getByRole('link', { name: 'Riwayat audit' }).click()
  for (const title of [/Status tugas diubah/, /Penerimaan diakui/, /Pemilik shift ditukar/]) {
    await expect(page.getByRole('heading', { name: title }).first()).toBeVisible()
  }
  await logout(page)
  await page.getByRole('link', { name: 'Lupa kata sandi?' }).click()
  await expect(page.getByRole('heading', { name: 'Lupa kata sandi', exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: 'Email' }).fill(owner.email)
  await page.getByRole('button', { name: 'Kirim tautan' }).click()
  await expect(page.locator('main .feedback-card')).toContainText('cek email Anda untuk membuka tautan reset')
  const newPassword = randomBytes(16).toString('hex')
  await confirmAccount(page, owner, 'reset-password', newPassword)
  await page.goto(mailLink(owner.email, 'reset-password'))
  await page.getByLabel('Kata sandi baru', { exact: true }).fill(password)
  await page.getByLabel('Ulangi kata sandi').fill(password)
  await submit(page, 'POST', '/auth/links/reset-password', 404, () =>
    page.getByRole('button', { name: 'Buat kata sandi baru', exact: true }).click())
  await expect(page.getByRole('alert')).toContainText('kedaluwarsa')
  await login(page, owner, newPassword, 'Jadwal usaha')
  await expect(page.locator('.day')).toHaveCount(7)
  await page.context().clearCookies()
  await submit(page, 'GET', '/assignments', 401, () =>
    page.getByRole('button', { name: 'Minggu berikutnya' }).click())
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible()
  await expect(page.locator('.feedback-card')).toContainText('Sesi telah berakhir')
  await expect(page.locator('.day')).toHaveCount(0)
})
