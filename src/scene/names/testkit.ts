import type { Box } from '../factory/plateLayout'
import { NAME_AIR, NAME_FAR, namePlaces } from './nameRules'
import type { NameAsk, NameLayout } from './nameRules'

/**
 * Plates that leave a name no room further out: one beyond each of its places, from where the name's air ends
 * as far as a name in hand may stand (`NAME_FAR`). They lie on none of its places, so with them on the stage a
 * test asks where a name in hand lies when it is drawn all the same.
 */
export function walledIn(ask: NameAsk): Box[] {
  const walls: Box[] = []
  for (const { place, box } of namePlaces(ask, true)) {
    if (place === 'under') walls.push({ x: box.x, y: box.y + box.height + NAME_AIR, width: box.width, height: NAME_FAR })
    else if (place === 'over') walls.push({ x: box.x, y: box.y - NAME_AIR - NAME_FAR, width: box.width, height: NAME_FAR })
    else if (place === 'right') walls.push({ x: box.x + box.width + NAME_AIR, y: box.y, width: NAME_FAR, height: box.height })
    else if (place === 'left') walls.push({ x: box.x - NAME_AIR - NAME_FAR, y: box.y, width: NAME_FAR, height: box.height })
  }
  return walls
}

/**
 * Everything a layout answers, as two layouts of one drawing are held against each other: the names, the reasons
 * and what a line took as lists in their order, and the cover shape by shape (the order of its shapes says nothing).
 */
export function layoutSaid(layout: NameLayout): { names: unknown[]; why: unknown[]; taken: unknown[] | null; cover: unknown[] } {
  const cover = [...layout.cover].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return { names: [...layout.names], why: [...layout.why], taken: layout.taken ? [...layout.taken] : null, cover }
}
