import { useCallback, useEffect, useState } from 'react'
import { claimDeviceBills, deleteCloudBill, deleteLocalBill, listLocalBills, syncBills, visibleBills } from '../services/billingService'
import { supabase } from '../services/supabase'
import type { Bill } from '../types'
import { useAuth } from './auth'
import { useOnline } from './useOnline'

/** Saved bills: always readable offline from the device; synced with Supabase when signed in. */
export function useBills() {
  const { user } = useAuth()
  const online = useOnline()
  const visible = useCallback(
    (all: Bill[]) => visibleBills(all, user?.id ?? null),
    [user],
  )
  const [bills, setBills] = useState<Bill[]>(() => visible(listLocalBills()))
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setBills(visible(listLocalBills()))
    if (!user || !supabase || !online) return
    setSyncing(true)
    try {
      const { bills: synced, errors } = await syncBills(user.id)
      setBills(synced)
      setSyncError(errors[0] ?? null)
    } catch (e) {
      setSyncError(e instanceof Error ? e.message : String(e))
    } finally {
      setSyncing(false)
    }
  }, [user, online, visible])

  useEffect(() => {
    // Start the sync on the next task, so the effect itself never sets state synchronously.
    const id = window.setTimeout(() => void refresh(), 0)
    return () => window.clearTimeout(id)
  }, [refresh])

  const remove = useCallback(
    async (bill: Bill) => {
      const cloud = bill.synced && !!supabase
      deleteLocalBill(bill.id, cloud && !online)
      setBills((bs) => bs.filter((b) => b.id !== bill.id))
      if (cloud && online) {
        try {
          await deleteCloudBill(bill.id)
        } catch (e) {
          // Remember it so the next sync retries the deletion.
          deleteLocalBill(bill.id, true)
          setSyncError(e instanceof Error ? e.message : String(e))
        }
      }
    },
    [online],
  )

  /** Bills on this device that belong to no account (saved while signed out). */
  const deviceBillCount = user ? bills.filter((b) => b.userId === null).length : 0
  const claimDevice = useCallback(async () => {
    if (!user) return
    setSyncing(true)
    const { errors } = await claimDeviceBills(user.id)
    setSyncing(false)
    setSyncError(errors[0] ?? null)
    await refresh()
  }, [user, refresh])

  return { bills, syncing, syncError, refresh, remove, deviceBillCount, claimDevice }
}
