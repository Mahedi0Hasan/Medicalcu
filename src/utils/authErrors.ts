import type { StringKey } from '../i18n/strings'

/** Map Supabase Auth's English error messages to translated UI strings. */
export function authErrorKey(message: string): StringKey {
  const m = message.toLowerCase()
  if (m === 'not_configured') return 'cloudNotConfigured'
  if (m.includes('invalid login credentials')) return 'authInvalidLogin'
  if (m.includes('email not confirmed')) return 'authEmailNotConfirmed'
  if (m.includes('already registered') || m.includes('already been registered')) return 'authAlreadyRegistered'
  if (m.includes('different from the old') || (m.includes('same') && m.includes('password'))) return 'authSamePassword'
  if (m.includes('password') && (m.includes('at least') || m.includes('weak') || m.includes('pwned') || m.includes('leaked'))) return 'authWeakPassword'
  if (m.includes('rate limit') || m.includes('security purposes') || m.includes('too many')) return 'authRateLimited'
  if (m.includes('failed to fetch') || m.includes('network')) return 'authNetwork'
  if (m.includes('invalid') && m.includes('email')) return 'authInvalidEmail'
  return 'authGeneric'
}
