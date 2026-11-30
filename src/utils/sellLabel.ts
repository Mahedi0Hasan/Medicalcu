import type { BillItem } from '../types'
import { formatNumber } from './money'
import { unitWord } from './units'

/** "10 tablets" / "১০ ট্যাবলেট", or the pack size when sold by the whole pack. */
export function sellLabel(i: Pick<BillItem, 'sellUnits' | 'dosageForm' | 'packSize'>, lang: 'en' | 'bn', wholePack = 'Whole pack'): string {
  if (i.sellUnits) return `${formatNumber(i.sellUnits, lang)} ${unitWord(i.dosageForm, lang, i.sellUnits)}`
  return i.packSize || wholePack
}
