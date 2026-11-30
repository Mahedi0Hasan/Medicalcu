import { describe, expect, it } from 'vitest'
import { STRINGS } from '../i18n/strings'
import { authErrorKey } from './authErrors'

describe('auth error translation', () => {
  it.each([
    ['Invalid login credentials', 'authInvalidLogin'],
    ['Email not confirmed', 'authEmailNotConfirmed'],
    ['User already registered', 'authAlreadyRegistered'],
    ['Password should be at least 6 characters.', 'authWeakPassword'],
    ['For security purposes, you can only request this after 42 seconds.', 'authRateLimited'],
    ['Email rate limit exceeded', 'authRateLimited'],
    ['TypeError: Failed to fetch', 'authNetwork'],
    ['New password should be different from the old password.', 'authSamePassword'],
    ['Some brand new error', 'authGeneric'],
    ['not_configured', 'cloudNotConfigured'],
  ])('%s → %s', (msg, key) => expect(authErrorKey(msg)).toBe(key))

  it('has Bangla for every auth message', () => {
    for (const k of Object.keys(STRINGS.en).filter((x) => x.startsWith('auth'))) {
      expect(STRINGS.bn[k as keyof typeof STRINGS.bn]).toMatch(/[ঀ-৿]/)
    }
  })
})
