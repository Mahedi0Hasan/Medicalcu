/** localStorage wrapper that never throws (private mode, quota, disabled storage). */
export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

export function writeJSON(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export const KEYS = {
  draft: 'mcbd.draft.v1',
  bills: 'mcbd.bills.v1',
  manualMeds: 'mcbd.manualMedicines.v1',
  settings: 'mcbd.settings.v1',
  deletedBills: 'mcbd.deletedBills.v1',
  invoiceCounter: 'mcbd.invoiceCounter.v1',
} as const
