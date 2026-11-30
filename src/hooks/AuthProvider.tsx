import type { User } from '@supabase/supabase-js'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { forgetAccountBills } from '../services/billingService'
import { supabase } from '../services/supabase'
import { AuthContext } from './auth'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(!!supabase)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      recovering,
      signIn: async (email: string, password: string) => {
        if (!supabase) return 'not_configured'
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        return error?.message ?? null
      },
      signUp: async (email: string, password: string) => {
        if (!supabase) return 'not_configured'
        // Confirmation links must return to this app, not the project's default Site URL.
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
        return error?.message ?? null
      },
      sendPasswordReset: async (email: string) => {
        if (!supabase) return 'not_configured'
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/settings` })
        return error?.message ?? null
      },
      updatePassword: async (password: string) => {
        if (!supabase) return 'not_configured'
        const { error } = await supabase.auth.updateUser({ password })
        if (!error) setRecovering(false)
        return error?.message ?? null
      },
      signOut: async () => {
        if (user) forgetAccountBills(user.id) // a shared phone must not keep showing this account's bills
        await supabase?.auth.signOut()
      },
    }),
    [user, loading, recovering],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
