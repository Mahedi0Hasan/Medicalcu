import type { User } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface AuthCtx {
  user: User | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: false,
  signIn: async () => 'Cloud sync not configured',
  signUp: async () => 'Cloud sync not configured',
  signOut: async () => {},
})

export const useAuth = () => useContext(AuthContext)
