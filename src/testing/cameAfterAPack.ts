import { CAME_LATER } from '../model/arrivals'
import { SHIPPED_PACKS } from '../model/defaults'

/**
 * Says of a shape whether it came with a pack that came after this one: the shapes of every pack of the app that the order of arrival (`CAME_LATER`)
 * names after the folder, as one set made at the call. A row about the place of a pack asks it for the pack's own folder, so a pack that is new is
 * named in that order and turns no row of an older pack. A folder that the order does not name stands at no place in it: that is an error, never
 * "every pack came after it".
 */
export function ofAPackAfter(folder: string): (shape: string) => boolean {
  const place = CAME_LATER.indexOf(folder)
  if (place < 0) throw new Error(`"${folder}" is no pack that came later: the order of arrival names ${CAME_LATER.join(', ')}`)
  const later = new Set(CAME_LATER.slice(place + 1))
  const shapes = new Set(SHIPPED_PACKS.filter((pack) => later.has(pack.id)).flatMap((pack) => pack.shapes.map((shape) => shape.id)))
  return (shape) => shapes.has(shape)
}
