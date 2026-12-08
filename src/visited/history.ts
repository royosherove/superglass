import type { ID } from '../model/types'

/**
 * The places a person visited, and the rule of going back and forward between them, as a browser keeps its
 * pages. Pure: no store and no
 * window. Who makes a visit, and what going to a place does on the stage, is src/ui/visited.
 *
 * A place is what was highlighted: one shape, one connector, or several selected together, in one diagram of
 * one drawing. The list is a line of places with the present one marked; a visit of another place drops what
 * was forward of it, as a new page does.
 */

export interface Place {
  /** The drawing: `doc.id`. */
  drawing: ID
  /** The shapes gone through from the top diagram down to the place's diagram; empty in the top diagram. */
  way: readonly ID[]
  nodeIds: readonly ID[]
  edgeIds: readonly ID[]
  /** What it was called when it was visited: said where it can no longer be read from the drawing. */
  said: string
}

export interface Visited {
  places: readonly Place[]
  /** Where the present place stands in `places`; -1 while nothing was visited. */
  at: number
}

export const NOWHERE: Visited = { places: [], at: -1 }

/** How many places are kept: the oldest give way. */
export const KEPT_PLACES = 100

/** Whether a hand still reaches an item of the present place: an item that is gone, hidden or locked does not count. */
type Reaches = (id: ID) => boolean

/**
 * What stands at a place now (src/visited/standing.ts). A press lands on what is `'there'` or `'elsewhere'` (in
 * another drawing, where it stood to go to when that drawing left the stage) and passes over the rest, each with
 * its own cause.
 */
export type Standing = 'there' | 'gone' | 'hidden' | 'dimmed' | 'out of reach' | 'elsewhere' | 'lost'

/**
 * Where the stage stands to the present place: ON it (its items are what is highlighted), or OFF it (nothing is
 * highlighted, a diagram was entered, another drawing is on the stage).
 */
export type Stage = 'on' | 'off'

export type By = 'back' | 'forward'

export interface Step {
  /** Where the press lands, in `places`; null where it lands nowhere. */
  to: number | null
  /** The places passed over on the way: they are not on the stage now. */
  passed: readonly Place[]
}

/** Whether two ways lead to the same diagram: through the same shapes, in their order. */
export function sameWay(a: readonly ID[], b: readonly ID[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/** Whether two places are in one diagram: the same drawing, entered through the same shapes. */
function sameDiagram(a: Pick<Place, 'drawing' | 'way'>, b: Pick<Place, 'drawing' | 'way'>): boolean {
  return a.drawing === b.drawing && sameWay(a.way, b.way)
}

const idsOf = (place: Pick<Place, 'nodeIds' | 'edgeIds'>): ID[] => [...place.nodeIds, ...place.edgeIds]

/**
 * What a selection is to a place of the same diagram: the place `'again'` (the same items in any order, the
 * place's own counted only where a hand still reaches them), the place `'grown'` (its items and more), or
 * `'another'`. A place none of whose items is reached any more is never the one a selection is.
 */
function against(place: Place, now: Pick<Place, 'nodeIds' | 'edgeIds'>, reaches: Reaches): 'again' | 'grown' | 'another' {
  const kept = idsOf(place).filter(reaches)
  const have = new Set(idsOf(now))
  if (kept.length === 0 || !kept.every((id) => have.has(id))) return 'another'
  return have.size === kept.length ? 'again' : 'grown'
}

/** Whether what is highlighted in a diagram is the place itself. */
export function standsOn(place: Place, now: Pick<Place, 'drawing' | 'way' | 'nodeIds' | 'edgeIds'>, reaches: Reaches): boolean {
  return sameDiagram(place, now) && against(place, now, reaches) === 'again'
}

/**
 * A person highlighted `place`. The present place again changes nothing; a place that only grows the present
 * one takes its seat; both keep what is forward. Any other place drops what was forward and is added.
 */
export function visit(visited: Visited, place: Place, reaches: Reaches): Visited {
  const present = visited.places[visited.at]
  const is = present && sameDiagram(present, place) ? against(present, place, reaches) : 'another'
  if (is === 'again') return visited
  if (is === 'grown') return { places: visited.places.map((kept, index) => (index === visited.at ? place : kept)), at: visited.at }
  const places = [...visited.places.slice(0, visited.at + 1), place].slice(-KEPT_PLACES)
  return { places, at: places.length - 1 }
}

/**
 * Where a press of "Go back" or "Go forward" lands: the nearest place that way that is there, or in another
 * drawing that can be opened again, and the places passed over. Off the present place the walk back begins AT
 * it: "Go back" then goes to the item highlighted last, and the list does not move.
 */
export function step(visited: Visited, by: By, standing: (place: Place) => Standing, stage: Stage): Step {
  const pace = by === 'back' ? -1 : 1
  const passed: Place[] = []
  for (let at = by === 'back' && stage === 'off' ? visited.at : visited.at + pace; at >= 0 && at < visited.places.length; at += pace) {
    const place = visited.places[at]
    const stands = standing(place)
    if (stands === 'there' || stands === 'elsewhere') return { to: at, passed }
    passed.push(place)
  }
  return { to: null, passed }
}

/** The list with the present place where a press landed. */
export function landed(visited: Visited, to: number): Visited {
  return to === visited.at ? visited : { places: visited.places, at: to }
}

/** The list after a drawing came back under another id (an example nobody changed, opened anew): its places are the new copy's. */
export function drawingRenamed(visited: Visited, from: ID, to: ID): Visited {
  if (from === to || !visited.places.some((place) => place.drawing === from)) return visited
  return { places: visited.places.map((place) => (place.drawing === from ? { ...place, drawing: to } : place)), at: visited.at }
}
