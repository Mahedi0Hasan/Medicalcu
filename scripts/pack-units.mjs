// Plain-JS copy of parsePackUnits / isCountableForm from src/utils/units.ts for the Node import script.
// Kept in sync by src/utils/units.test.ts ("import script parser matches").
const COUNTABLE = /tablet|capsule|suppositor|lozenge|pessar/i
export const isCountableForm = (form) => !!form && COUNTABLE.test(form)
const check = (n) => (Number.isInteger(n) && n > 0 && n <= 5000 ? n : null)
export function parsePackUnits(pack) {
  const s = (pack ?? '').replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase()
  if (!s || /[/|]| or /.test(s)) return null
  let m = s.match(/^(\d{1,4}) ?[x×] ?(\d{1,4}) ?'? ?s?\b/)
  if (m) return check(Number(m[1]) * Number(m[2]))
  m = s.match(/^(\d{1,4}) ?(?:'s|'|s\b|tabs?\b|caps?\b|tablets?\b|capsules?\b)/)
  if (m) return check(Number(m[1]))
  m = s.match(/[x×] ?(\d{1,4}) ?'? ?s\b[^x×]*$/)
  if (m) return check(Number(m[1]))
  return null
}
