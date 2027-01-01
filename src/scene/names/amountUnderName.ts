import { convexHull } from '../../art/flatten'
import { shareInside } from '../../geometry/onOtherBody'
import type { ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { boxesMeet, boxMeetsDisc, boxMeetsQuad, NAME_AIR, NAME_AIR_MOVING, NAME_TOUCHES, overlapArea } from './nameRules'
import type { NamePut, NameStage } from './nameRules'

/**
 * The amount of a bar of a Sankey with its readable name, in the 3D view, where the words that lie beside the bar
 * step back for that name: on a line under the name, and where that has no room after the name's last word, as
 * beside a bar too short for two lines. It is looked at last, once every name of the drawing has its place, and at
 * the place that the name has: so no name goes, moves or waits for an amount. Where the block with the amount would
 * lie on a thing that the name alone leaves free, the name stands as it stood.
 */

/** How the larger block lies to the block of the name alone: about the same middle, down from the same top, or up from the same foot; 'in row': as high as the name, and wider by the amount. */
export type AmountLies = 'about' | 'down' | 'up' | 'in row'

/** A name that has an amount to say, and how large its block is with it under the name. */
export interface AmountAsk {
  id: ID
  width: number
  height: number
  /** How wide its block is with the amount on its last line; left out for a name that ends in another line than its own. */
  inRow?: number
  /** How its block lay with the amount in the drawing before; null where the amount was not there. */
  stood: AmountLies | null
}

/** The ways in which the block of a name that stands at this place may grow: under its shape and over it the edge toward the shape stays where it is. */
function waysAt(place: NamePut['place']): readonly AmountLies[] {
  if (place === 'under') return ['down', 'in row']
  return place === 'right' || place === 'left' || place === 'face' ? ['about', 'down', 'up', 'in row'] : ['up', 'in row']
}

/** Where the larger block stands; beside its shape it keeps the side toward the shape. */
export function blockAt({ place, box }: Pick<NamePut, 'place' | 'box'>, { width, height }: { width: number; height: number }, lies: AmountLies): Box {
  const x = place === 'right' || place === 'by-sign' ? box.x : place === 'left' ? box.x + box.width - width : Math.round(box.x + (box.width - width) / 2)
  const more = height - box.height
  return { x, y: box.y - (lies === 'down' ? 0 : lies === 'up' ? more : Math.round(more / 2)), width, height }
}

/**
 * The names whose amount has room, each with the box of its block with the amount and how that lies, in the order
 * asked: an amount keeps clear of those before it too. While the camera moves an amount that stood stays as it lay
 * until something comes to lie on it, and one comes only where names come (`refresh`).
 */
export function amountsWithRoom(asks: readonly AmountAsk[], names: ReadonlyMap<ID, NamePut>, stage: NameStage, { moving, refresh }: { moving: boolean; refresh: boolean }): Map<ID, { box: Box; lies: AmountLies }> {
  const stands = new Map<ID, { box: Box; lies: AmountLies }>()
  const outlines = new Map<ID, ReturnType<typeof convexHull>>()
  /** The name alone is clear of it, and the block with the amount is not. */
  const comesOn = (name: Box, block: Box, meets: (box: Box) => boolean): boolean => meets(block) && !meets(name)

  /** `under`: what it may lie under. */
  const hasRoom = (id: ID, name: Box, block: Box, air: number, under: readonly Box[]): boolean => {
    const { frame } = stage
    if (block.x < 0 || block.y < 0 || block.x + block.width > frame.width || block.y + block.height > frame.height) return false
    const on = (meets: (box: Box) => boolean): boolean => comesOn(name, block, meets)
    const boxes = [...stage.before.filter((box) => !under.includes(box)), ...(stage.piles ?? []), ...stage.lines.map((line) => line.box), ...(stage.words ?? []), ...(stage.tagsStand?.boxes ?? [])]
    if (boxes.some((other) => on((box) => boxesMeet(box, other, air)))) return false
    if (stage.signs.some((sign) => on((box) => boxMeetsDisc(box, sign.x, sign.y, sign.reach, air) || (!!sign.text && boxesMeet(box, sign.text, air))))) return false
    if ([...stage.tabs, ...(stage.asDrawn ?? [])].some((quad) => on((box) => boxMeetsQuad(box, quad, air)))) return false
    for (const other of names.values()) if (other.id !== id && boxesMeet(block, stands.get(other.id)?.box ?? other.box, air)) return false
    if (stage.covered && on((box) => stage.covered!(id, box))) return false
    return stage.shapes.every((shape) => {
      if (shape.id === id || overlapArea(block, shape.box) === 0 || stage.standsIn?.(id, shape.id)) return true
      if (!shape.body) return overlapArea(block, shape.box) <= overlapArea(name, shape.box)
      let outline = outlines.get(shape.id)
      if (!outline) outlines.set(shape.id, (outline = convexHull(shape.body)))
      const lies = (box: Box): number => shareInside(box, outline) * box.width * box.height
      return lies(block) - lies(name) <= NAME_TOUCHES * block.width * block.height
    })
  }

  const stand = (ask: AmountAsk, under: readonly Box[]): void => {
    const put = names.get(ask.id)
    if (!put || stands.has(ask.id) || put.forced || put.line || (moving && !refresh && !ask.stood)) return
    const air = !moving ? NAME_AIR : ask.stood ? 0 : NAME_AIR_MOVING
    for (const lies of moving && ask.stood ? [ask.stood] : waysAt(put.place)) {
      if (lies === 'in row' && ask.inRow === undefined) continue
      const box = blockAt(put, lies === 'in row' ? { width: ask.inRow!, height: put.box.height } : ask, lies)
      if (!hasRoom(ask.id, put.box, box, air, under)) continue
      stands.set(ask.id, { box, lies })
      return
    }
  }
  for (const ask of asks) stand(ask, [])
  // Those with no room clear of the boxes that a name avoids take it under one, as a name does.
  if (stage.avoided?.length) for (const ask of asks) stand(ask, stage.avoided)
  return stands
}
