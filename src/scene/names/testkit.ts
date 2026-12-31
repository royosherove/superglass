import type { ID } from '../../model/types'
import { countingList } from '../../testing/countingList'
import type { Box } from '../factory/plateLayout'
import { layOutNames, NAME_AIR, NAME_FAR, namePlaces } from './nameRules'
import type { NameAsk, NameLayout, NameOptions, NamePut, NameStage } from './nameRules'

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

/**
 * What a layout of a drawing costs, by a count and not by the clock: how many boxes it holds the places of its
 * names against. Each read of a shape's box, of a box that stands before every name and of a name that stands
 * already is counted, by the stage and the layout it is handed; the layout itself counts nothing. `shapes`: the
 * reads of the shapes' boxes alone. A tag that stays in a single picture is counted as a box that stands before a
 * name. The same figures on every machine.
 */
export function boxesHeld(asks: readonly NameAsk[], stage: NameStage, opts: NameOptions = {}): { all: number; shapes: number; layout: NameLayout } {
  let shapes = 0
  let others = 0
  const counted = stage.shapes.map(({ id, box: own }) => ({
    id,
    get box(): Box {
      shapes += 1
      return own
    },
  }))
  const names = new Map<ID, NamePut>()
  const standing = names.values.bind(names)
  names.values = function* (): Generator<NamePut, undefined> {
    for (const put of standing()) {
      others += 1
      yield put
    }
  }
  const before = countingList(stage.before, () => void (others += 1))
  const tagsStand = stage.tagsStand && { ...stage.tagsStand, boxes: countingList(stage.tagsStand.boxes, () => void (others += 1)) }
  const layout = layOutNames(asks, { ...stage, shapes: counted, before, tagsStand }, { ...opts, from: { names, cover: new Map(), why: new Map(), keptOff: new Map() } })
  return { all: shapes + others, shapes, layout }
}
