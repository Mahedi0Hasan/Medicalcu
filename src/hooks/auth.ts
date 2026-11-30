import type { User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

/** Auth calls resolve to null on success, or a raw error message (translate with authErrorKey). */
export interface AuthCtx {
  user: User | null
  loading: boolean
  /** true after the user opened a password-reset link: show the "set new password" form. */
  recovering: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  sendPasswordReset: (email: string) => Promise<string | null>
  updatePassword: (password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const notConfigured = async () => 'not_configured'
export const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: false,
  recovering: false,
  signIn: notConfigured,
  signUp: notConfigured,
  sendPasswordReset: notConfigured,
  updatePassword: notConfigured,
  signOut: async () => {},
})

export const useAuth = () => useContext(AuthContext)
