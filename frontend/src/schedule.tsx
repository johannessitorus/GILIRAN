import { DateTime } from 'luxon'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, errorMessage, list, write } from './api'
import type { Assignment, Option, User } from './api'
import { useFeedback } from './feedback'
import { formatLocalTime, zoneLabel } from './time'

const statuses = { SCHEDULED: 'Terjadwal', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan' }
type Catalog = { employees: Option[]; departments: Option[]; types: Option[] }
type Editor = { action: 'create' | 'edit' | 'cancel'; trigger: HTMLButtonElement; row?: Assignment }
const localDateTimeFormat = "yyyy-MM-dd'T'HH:mm"

export function Schedule({ user, title, onExpired }: { user: User; title: string; onExpired: () => void }) {
  const zone = user.organization_timezone
  const supervisor = user.role === 'SUPERVISOR'
  const admin = user.role === 'ADMIN'
  const today = DateTime.now().setZone(zone).setLocale('id')
  const [week, setWeek] = useState(() => today.startOf('week'))
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [rows, setRows] = useState<Assignment[] | null>(null)
  const [scope, setScope] = useState('')
  const [status, setStatus] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState('')
  const [catalogError, setCatalogError] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const showFeedback = useFeedback()

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    setCatalog(null)
    setCatalogError('')
    Promise.all([
      admin || supervisor ? list<Option>('/users', { role: 'EMPLOYEE' }, options) : [],
      admin ? list<Option>('/departments', {}, options) : [],
      list<Option>('/shift-types', {}, options),
    ]).then(([employees, departments, types]) => {
      if (controller.signal.aborted) return
      const available = admin ? departments : employees
      setScope(current => available.some(option => option.id === current) ? current : '')
      setCatalog({ employees, departments, types })
    }).catch((failure) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onExpired()
      else setCatalogError(errorMessage(failure))
    })
    return () => controller.abort()
  }, [admin, supervisor, onExpired, refresh])

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const filters: Record<string, string> = {
      from: week.toUTC().toISO()!,
      to: week.plus({ days: 7 }).toUTC().toISO()!,
    }
    if (scope) filters[admin ? 'department_id' : 'employee_id'] = scope
    if (status) filters.status = status
    setRows(null)
    setError('')

    async function load() {
      try {
        const assignments = await list<Assignment>('/assignments', filters, options)
        if (controller.signal.aborted) return
        setRows(assignments)
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onExpired()
        else setError(errorMessage(failure))
      }
    }

    void load()
    return () => controller.abort()
  }, [week, scope, status, admin, onExpired, refresh])

  const days = Array.from({ length: 7 }, (_, index) => week.plus({ days: index }))
  const boundaries = [...days, week.plus({ days: 7 })].map(day => day.toMillis())
  const grouped = days.map((): Assignment[] => [])
  for (const row of rows ?? []) {
    const start = DateTime.fromISO(row.starts_at).toMillis()
    const end = DateTime.fromISO(row.ends_at).toMillis()
    grouped.forEach((items, index) => {
      if (start < boundaries[index + 1] && end > boundaries[index]) items.push(row)
    })
  }
  const employees = new Map(catalog?.employees.map((entry) => [entry.id, entry.name]))
  const types = new Map(catalog?.types.map((entry) => [entry.id, entry.name]))
  const scopeOptions = admin ? catalog?.departments : catalog?.employees

  function reloaded(message: string) {
    closeEditor(true)
    if (message) showFeedback(message)
    setRefresh((value) => value + 1)
  }

  function closeEditor(reloading = false) {
    const focusTarget = reloading && editor?.row ? heading.current : editor?.trigger
    setEditor(null)
    if (focusTarget?.isConnected) focusTarget.focus()
    else heading.current?.focus()
  }

  return <>
    <section className="page-heading">
      <div><h1 ref={heading} tabIndex={-1}>{title}</h1><p className="muted">Kalender mingguan · {zoneLabel(zone)}</p></div>
      {supervisor && <button className="primary" disabled={!catalog} onClick={(event) => {
        setEditor({ action: 'create', trigger: event.currentTarget })
      }}>+ Tambah penugasan</button>}
    </section>
    <section className="schedule" aria-label="Kalender shift">
      <div className="toolbar">
        <div className="period">
          <strong>{week.toFormat('d LLL yyyy')} – {days[6].toFormat('d LLL yyyy')}</strong>
          <div className="week-buttons">
            <button aria-label="Minggu sebelumnya" onClick={() => setWeek(week.minus({ days: 7 }))}>‹</button>
            <button onClick={() => setWeek(today.startOf('week'))}>Minggu ini</button>
            <button aria-label="Minggu berikutnya" onClick={() => setWeek(week.plus({ days: 7 }))}>›</button>
          </div>
        </div>
        <div className="filters">
          {(admin || supervisor) && <label><span id="schedule-scope">{admin ? 'Departemen' : 'Karyawan'}</span>
            <select aria-labelledby="schedule-scope" disabled={!catalog} value={scope} onChange={(event) => setScope(event.target.value)}>
              <option value="">Semua</option>
              {scopeOptions?.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
            </select>
          </label>}
          <label><span id="schedule-status">Status</span>
            <select aria-labelledby="schedule-status" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">Semua status</option>
              {Object.entries(statuses).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <button onClick={() => setRefresh((value) => value + 1)}>Muat ulang</button>
        </div>
      </div>
      {catalogError || error ? <p role="alert" className="error schedule-state">{catalogError || error}</p> : !rows || !catalog
        ? <p role="status" className="schedule-state muted">Memuat jadwal…</p>
        : days.map((day, index) => {
          const items = grouped[index]
          return <section className="day" key={day.toISODate()}>
            <h2 className={day.hasSame(today, 'day') ? 'today' : ''}>
              {day.toFormat('cccc')} <span>{day.toFormat('d LLL')}</span>
            </h2>
            {items.length === 0 ? <p className="muted empty">Tidak ada shift</p> : <ul>
              {items.map((row) => <li className="shift" key={row.id}>
                <div>
                  <strong>{types.get(row.shift_type_id) ?? `Tipe shift #${row.shift_type_id}`}</strong>
                  {user.role !== 'EMPLOYEE' && <span>{employees.get(row.employee_id) ?? `Karyawan #${row.employee_id}`}</span>}
                </div>
                <div className="shift-time">{formatLocalTime(row.starts_at, zone, 'd LLL, HH.mm')} – {formatLocalTime(row.ends_at, zone, 'd LLL, HH.mm')}</div>
                <span className={`status ${row.status.toLowerCase()}`}>{statuses[row.status]}</span>
                {supervisor && row.available_actions?.length > 0 && <div className="actions">
                  {row.available_actions.includes('edit') && <button onClick={(event) => {
                    setEditor({ action: 'edit', row, trigger: event.currentTarget })
                  }}>Ubah</button>}
                  {row.available_actions.includes('cancel') && <button onClick={(event) => {
                    setEditor({ action: 'cancel', row, trigger: event.currentTarget })
                  }}>Batalkan</button>}
                </div>}
              </li>)}
            </ul>}
          </section>
        })}
    </section>
    {supervisor && editor && catalog && <AssignmentDialog editor={editor} zone={zone} catalog={catalog}
      onClose={closeEditor} onExpired={onExpired} onReload={reloaded} />}
  </>
}

function AssignmentDialog({ editor, zone, catalog, onClose, onExpired, onReload }: {
  editor: Editor
  zone: string
  catalog: Catalog
  onClose: () => void
  onExpired: () => void
  onReload: (message: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const showFeedback = useFeedback()
  const [stale, setStale] = useState(false)
  const { row, action } = editor
  const title = { create: 'Tambah penugasan', edit: 'Ubah penugasan', cancel: 'Batalkan penugasan' }[action]
  const starts = row ? DateTime.fromISO(row.starts_at, { zone }) : null
  const ends = row ? DateTime.fromISO(row.ends_at, { zone }) : null

  useEffect(() => { dialog.current?.showModal() }, [])

  function close() {
    dialog.current?.close()
    onClose()
  }

  function reload(message: string) {
    dialog.current?.close()
    onReload(message)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    showFeedback(null)
    const form = new FormData(event.currentTarget)
    const employee = String(form.get('employee_id') ?? '')
    const type = String(form.get('shift_type_id') ?? '')
    const changes: Record<string, string | number> = {}
    setError('')

    if (action !== 'cancel') {
      if (employee !== row?.employee_id) changes.employee_id = employee
      if (type !== row?.shift_type_id) changes.shift_type_id = type
      for (const { field, prefix, label, original } of [
        { field: 'starts_at', prefix: 'start', label: 'mulai', original: starts },
        { field: 'ends_at', prefix: 'end', label: 'selesai', original: ends },
      ]) {
        const date = String(form.get(prefix + '_date') ?? '')
        const clock = String(form.get(prefix + '_time') ?? '').trim().replace(/[.,]/, ':')
        const endOfDay = prefix === 'end' && clock === '24:00'
        if (!endOfDay && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
          setError(`Isi jam ${label} dengan format 24 jam, misalnya 08.30.`)
          return
        }
        const local = date + 'T' + (endOfDay ? '00:00' : clock)
        const time = DateTime.fromISO(local, { zone })
        if (!time.isValid || time.toFormat(localDateTimeFormat) !== local || time.getPossibleOffsets().length > 1) {
          setError(`Pilih tanggal dan jam ${label} yang valid.`)
          return
        }
        const instant = endOfDay ? time.plus({ days: 1 }) : time
        if (instant.toFormat(localDateTimeFormat) !== original?.toFormat(localDateTimeFormat)) {
          changes[field] = instant.toUTC().toISO()!
        }
      }
      if (Object.keys(changes).length === 0) {
        setError('Ubah setidaknya satu kolom sebelum menyimpan.')
        return
      }
    }

    setBusy(true)
    try {
      if (!row) await write('/assignments', 'POST', changes)
      else if (action === 'cancel') await write(`/assignments/${row.id}/cancel`, 'POST', { version: row.version })
      else await write(`/assignments/${row.id}`, 'PATCH', { ...changes, version: row.version })
      reload(action === 'cancel' ? 'Penugasan dibatalkan.' : 'Penugasan disimpan.')
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired()
      else if (!(failure instanceof ApiError) || failure.status >= 500 || ['VERSION_CONFLICT', 'INVALID_TRANSITION', 'NOT_FOUND'].includes(failure.code)) {
        setStale(true)
        setError(`${errorMessage(failure)} Periksa jadwal terbaru sebelum mencoba lagi.`)
      } else setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function choices(values: Option[], selected?: string) {
    return values.filter((entry) => entry.active || entry.id === selected)
      .map((entry) => <option key={entry.id} value={entry.id}>{entry.name}{entry.active ? '' : ' (nonaktif)'}</option>)
  }

  return <dialog ref={dialog} aria-labelledby="editor-title" onCancel={(event) => {
    event.preventDefault()
    if (!busy) close()
  }}>
    <h2 id="editor-title">{title}</h2>
    <form onSubmit={save}>
      {action === 'cancel' ? <p>Batalkan penugasan ini? Statusnya akan berubah menjadi dibatalkan.</p> : <>
        <label><span id="assignment-employee">Karyawan</span>
          <select aria-labelledby="assignment-employee" name="employee_id" defaultValue={row?.employee_id ?? ''} required>
            <option value="" disabled>Pilih karyawan</option>{choices(catalog.employees, row?.employee_id)}
          </select>
        </label>
        <label><span id="assignment-type">Tipe shift</span>
          <select aria-labelledby="assignment-type" name="shift_type_id" defaultValue={row?.shift_type_id ?? ''} required>
            <option value="" disabled>Pilih tipe shift</option>{choices(catalog.types, row?.shift_type_id)}
          </select>
        </label>
        <p id="assignment-time-help" className="muted text-sm">
          {zoneLabel(zone)}. Gunakan format 24 jam, misalnya 08.30. Jam selesai 24.00 berarti tengah malam pada akhir tanggal yang dipilih.
        </p>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <label>Tanggal mulai<input name="start_date" type="date" defaultValue={starts?.toISODate() ?? ''} required /></label>
          <label>Jam mulai<input name="start_time" type="text" inputMode="decimal" placeholder="08.00"
            aria-describedby="assignment-time-help" maxLength={5} defaultValue={starts?.toFormat('HH.mm')} required /></label>
          <label>Tanggal selesai<input name="end_date" type="date" defaultValue={ends?.toISODate() ?? ''} required /></label>
          <label>Jam selesai<input name="end_time" type="text" inputMode="decimal" placeholder="16.00"
            aria-describedby="assignment-time-help" maxLength={5} defaultValue={ends?.toFormat('HH.mm')} required /></label>
        </div>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" disabled={busy} onClick={close}>Tutup</button>
        {stale ? <button type="button" className="primary" onClick={() => reload('')}>Muat ulang jadwal</button>
          : <button className={action === 'cancel' ? 'danger' : 'primary'} disabled={busy}>
            {busy ? 'Memproses…' : action === 'cancel' ? 'Ya, batalkan' : 'Simpan'}
          </button>}
      </div>
    </form>
  </dialog>
}
