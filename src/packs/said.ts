import { NAME } from '../name.mjs'
import type { PackTaken } from './take'

const counted = (count: number, thing: string): string => `${String(count).replace(/\B(?=(\d{3})+$)/g, ',')} ${thing}${count === 1 ? '' : 's'}`

/** What File, Extensions says of the packs that come with the app: how many shapes in how many packs, and how many icon sets. */
export function comesWith(packs: readonly PackTaken<string, string>[]): string {
  const holding = packs.filter((pack) => pack.shapes.length > 0)
  const shapes = holding.reduce((sum, pack) => sum + pack.shapes.length, 0)
  const sets = packs.filter((pack) => pack.brings.includes('iconSet')).length
  const said = [holding.length > 0 ? `${counted(shapes, 'shape')} in ${counted(holding.length, 'pack')}` : '', sets > 0 ? counted(sets, 'icon set') : '']
  return `Comes with ${NAME.display}: ${said.filter((part) => part !== '').join(', and ')}`
}
