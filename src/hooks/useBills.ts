import { useCallback, useEffect, useState } from 'react'
import { deleteCloudBill, deleteLocalBill, listLocalBills, syncBills } from '../services/billingService'
import { supabase } from '../services/supabase'
import type { Bill } from '../types'
import { useAuth } from './auth'
import { useOnline } from './useOnline'

/** Saved bills: always readable offline from the device; synced with Supabase when signed in. */
export function useBills() {
  const { user } = useAuth()
  const online = useOnline()
  const visible = useCallback(
    (all: Bill[]) => all.filter((b) => b.userId === null || b.userId === (user?.id ?? null) || !b.synced),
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
    void refresh()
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

  return { bills, syncing, syncError, refresh, remove }
}
