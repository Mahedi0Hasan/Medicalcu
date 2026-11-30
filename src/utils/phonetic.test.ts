import { describe, expect, it } from 'vitest'
import { hasBangla, skeleton, transliterate } from './phonetic'

describe('Bangla transliteration and tolerant matching', () => {
  it('transliterates Bangla script', () => {
    expect(transliterate('নাপা')).toBe('napa')
    expect(transliterate('সেকলো')).toBe('seklo')
    expect(transliterate('৫০০')).toBe('500')
    expect(hasBangla('নাপা')).toBe(true)
    expect(hasBangla('napa')).toBe(false)
  })
  it.each([
    ['Napa', 'নাপা'], ['Seclo', 'সেকলো'], ['Seclo', 'secloo'], ['Paracetamol', 'প্যারাসিটামল'],
    ['Ciprocin', 'সিপ্রোসিন'], ['Omeprazole', 'omiprazol'], ['Fexo', 'ফেক্সো'], ['Monas', 'মোনাস'],
  ])('%s matches %s', (name, query) => {
    const q = skeleton(hasBangla(query) ? transliterate(query) : query)
    expect(skeleton(name).startsWith(q)).toBe(true)
  })
  it('does not match unrelated names', () => {
    expect(skeleton('Napa').startsWith(skeleton('seclo'))).toBe(false)
  })
})
