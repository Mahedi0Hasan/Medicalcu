/**
 * Tolerant matching for medicine names:
 *  - Bangla script is transliterated to Latin ("নাপা" → "napa", "সেকলো" → "seklo").
 *  - Both sides are reduced to a consonant "skeleton" so spelling variants and
 *    common typos still match: Seclo/secloo/সেকলো → "skl", Paracetamol/প্যারাসিটামল → "prstml".
 */
const CONSONANTS: Record<string, string> = {
  'ক': 'k', 'খ': 'kh', 'গ': 'g', 'ঘ': 'gh', 'ঙ': 'ng', 'চ': 'ch', 'ছ': 'chh', 'জ': 'j', 'ঝ': 'jh', 'ঞ': 'n',
  'ট': 't', 'ঠ': 'th', 'ড': 'd', 'ঢ': 'dh', 'ণ': 'n', 'ত': 't', 'থ': 'th', 'দ': 'd', 'ধ': 'dh', 'ন': 'n',
  'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'v', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 'sh', 'ষ': 'sh',
  'স': 's', 'হ': 'h', 'ড়': 'r', 'ঢ়': 'r', 'য়': 'y', 'ৎ': 't', 'ং': 'ng', 'ঃ': 'h', 'ঁ': '',
}
const VOWELS: Record<string, string> = {
  'অ': 'o', 'আ': 'a', 'ই': 'i', 'ঈ': 'i', 'উ': 'u', 'ঊ': 'u', 'ঋ': 'ri', 'এ': 'e', 'ঐ': 'oi', 'ও': 'o', 'ঔ': 'ou',
  'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri', 'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou', '্': '',
}
const BN_DIGITS = '০১২৩৪৫৬৭৮৯'

export const hasBangla = (s: string) => /[ঀ-৿]/.test(s)

export function transliterate(s: string): string {
  let out = ''
  for (const ch of s.normalize('NFC')) {
    if (ch in CONSONANTS) out += CONSONANTS[ch]
    else if (ch in VOWELS) out += VOWELS[ch]
    else if (BN_DIGITS.includes(ch)) out += String(BN_DIGITS.indexOf(ch))
    else out += ch
  }
  // য-ফলা after a consonant (্য) is a vowel glide, e.g. প্যারা → "pyara"
  return out.replace(/([bcdfghjklmnpqrstvz])j(?=[aeiou])/g, '$1y')
}

/** Consonant skeleton of a Latin word: "Paracetamol" → "prstml". */
export function skeleton(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/c(?=[eiy])/g, 's') // soft c: "cet" → "set"
    .replace(/ck|c|q/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/([bdgjkprt])h/g, '$1') // kh → k, th → t, bh → b … (Bangla aspirates)
    .replace(/sh/g, 's')
    .replace(/[aeiouy]/g, '')
    .replace(/(.)\1+/g, '$1')
}
