import { describe } from '../../src/extend/format'
import { byNumber } from '../../src/extend/packs/card'
import { formatCount } from '../../src/factory/words'
import { readTogether } from './look'
import type { FolderWeighed } from './look'
import { noRoomTogether } from './write'

/**
 * What one install of a folder of packs has room for, for a check of that folder: each pack was looked at alone,
 * and what an install reads and writes of all of them is counted by the look and by the writer of an install.
 * No file is opened here.
 */

/** A pack as it was looked at alone. */
export interface PackWeighed extends FolderWeighed {
  /** How many bytes an install writes of it; null where it writes none: such a pack has no name here. */
  writes: number | null
}

/** How many of the packs that one install writes no more of are named. */
const NAMED = 3

/** The first of these names, and how many more there are. */
function namesSaid(names: readonly string[]): string {
  const more = names.length - NAMED
  return `${names.slice(0, NAMED).map((name) => byNumber(describe(name))).join(', ')}${more > 0 ? ` and ${formatCount(more)} more` : ''}`
}

/**
 * In one line, that these packs do not all go into one install: how many do, and what an install says of the
 * others. Null where all go that an install writes at all: a pack with a fault is not counted among them. `beyond` is how many folders come after these.
 */
export function roomTogether(packs: readonly PackWeighed[], beyond: number): string | null {
  const { read, said } = readTogether(packs, beyond)
  const noRoom = noRoomTogether(packs.map(({ writes }, at) => (read[at] ? writes : null)))
  const each = packs.filter(({ writes }) => writes !== null).length
  const fits = packs.filter(({ writes }, at) => writes !== null && read[at] && noRoom[at] === null).length
  if (fits === each) return null
  const left = packs.flatMap(({ name }, at) => (name === null || noRoom[at] === null ? [] : [name]))
  const why = noRoom.find((one) => one !== null)
  const them = each === packs.length ? `these ${each} packs` : `the ${each} packs without a fault`
  return [`One install has room for ${fits} of ${them}.`, ...said, ...(why ? [`Of ${namesSaid(left)}: ${why}`] : [])].join(' ')
}
