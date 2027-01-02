// Helper CRUD generik untuk modul-modul baru Odoo tanpa padanan:
// Proyek, Timesheet, Maintenance, Repairs, Fleet, Helpdesk.
// Semua modul memakai getStore/setStore (localStorage) dan mulai
// kosong — tanpa data contoh. Satu key per modul.
import { getStore, setStore } from './erpModulesStore.js'
import { uid } from './store.js'

export const EXTRA_MODULE_KEYS = {
  projects: 'tk_projects',
  timesheets: 'tk_timesheets',
  maintenance: 'tk_maintenance',
  repairs: 'tk_repairs',
  fleet: 'tk_fleet',
  helpdesk: 'tk_helpdesk',
  outlets: 'tk_outlets',
}

export function loadList(key) {
  return getStore(key, [])
}

export function saveList(key, list) {
  setStore(key, list)
}

/** Tambah satu item (id dibuat otomatis bila belum ada). */
export function addItem(key, item, prefix = 'x') {
  const list = loadList(key)
  const next = { createdAt: new Date().toISOString(), ...item, id: item.id || uid(prefix) }
  const updated = [next, ...list]
  saveList(key, updated)
  return next
}

/** Ubah satu item berdasarkan id; mengembalikan item baru atau null. */
export function updateItem(key, id, patch) {
  const list = loadList(key)
  let changed = null
  const updated = list.map(it => {
    if (it.id !== id) return it
    changed = { ...it, ...patch }
    return changed
  })
  if (changed) saveList(key, updated)
  return changed
}

/** Hapus satu item berdasarkan id; mengembalikan true bila ada yang terhapus. */
export function removeItem(key, id) {
  const list = loadList(key)
  const updated = list.filter(it => it.id !== id)
  if (updated.length === list.length) return false
  saveList(key, updated)
  return true
}
