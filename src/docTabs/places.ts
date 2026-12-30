import { openedDiagrams, trailOf } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'
import { isFull, MAX_TABS, tabOf } from './tabs'
import type { Strip, Tab } from './tabs'

/**
 * The diagrams inside shapes that have a tab of their own on the strip. Such a tab is a place of its drawing:
 * it names a diagram and the way to it and holds nothing of it, so the drawing stays one document with one
 * Undo and one Save. Pure: no store and no window. THE ONE PLACE THAT ANSWERS which places there are, which
 * can still be reached, which one is lit and in what order the strip shows them.
 *
 * A place tab lives for the page alone: no drawing, no file and no step of Undo holds it.
 */

export interface PlaceTab {
  /** What tells this place tab from every other: never shown. */
  key: string
  /** The drawing it is a place of: it stands right of that drawing's tab and goes with it. */
  drawing: ID
  /** The diagram inside a shape that it goes to. */
  diagram: ID
  /** The shapes a person went through from the top of the drawing when they asked for the tab. */
  way: readonly ID[]
}

/** One a diagram of a drawing, so the two name the tab; as a list, since an id may hold any letter a separator could be. */
const keyOf = (drawing: ID, diagram: ID): string => JSON.stringify([drawing, diagram])

/** What asking for a place tab comes to: the places after it, and the key of the tab: null where there is no room for one more. */
export interface Asked {
  places: readonly PlaceTab[]
  key: string | null
}

/**
 * The places with a tab for a diagram of a drawing. A diagram that has its tab keeps it, with the way taken
 * now. Where every tab is taken, the places that are not `alive` give their room first; with none of those,
 * nothing changes.
 */
export function withPlace(strip: Strip, places: readonly PlaceTab[], asked: Omit<PlaceTab, 'key'>, alive: (place: PlaceTab) => boolean): Asked {
  const key = keyOf(asked.drawing, asked.diagram)
  const place: PlaceTab = { key, drawing: asked.drawing, diagram: asked.diagram, way: [...asked.way] }
  if (places.some((other) => other.key === key)) return { places: places.map((other) => (other.key === key ? place : other)), key }
  const room = isFull(strip, places.length) ? places.filter(alive) : places
  if (isFull(strip, room.length)) return { places, key: null }
  return { places: [...room, place], key }
}

export function withoutPlace(places: readonly PlaceTab[], key: string): readonly PlaceTab[] {
  return places.filter((place) => place.key !== key)
}

/** The places of one drawing, in the order they were asked for. */
export function placesOf(places: readonly PlaceTab[], drawing: ID): PlaceTab[] {
  return places.filter((place) => place.drawing === drawing)
}

/**
 * Whether a person can still get to the place's diagram in `doc`, the document of its drawing: some shape
 * leads there. A drawing keeps a diagram after the last shape that opened it is deleted, so that a step back
 * finds it: its tab is not alive meanwhile.
 */
export function isAlive(place: PlaceTab, doc: ArchDocument): boolean {
  return doc.id === place.drawing && openedDiagrams(doc).has(place.diagram)
}

/** The diagrams inside shapes that the stage went into, from the top of the drawing down, the open one last: empty at the top. */
export function stageTrail(doc: ArchDocument): ID[] {
  const under = trailOf(doc).flatMap((frame) => (frame.diagramId === null ? [] : [frame.diagramId]))
  return doc.openDiagramId ? [...under, doc.openDiagramId] : under
}

/**
 * The place tab that is lit while the stage shows `drawing` at the end of `trail` (`stageTrail`): the deepest
 * diagram of the trail that has a tab, so a person who goes further in from a place stays on its tab. Null
 * where none has: the drawing's own tab is the lit one.
 */
export function lit(places: readonly PlaceTab[], drawing: ID, trail: readonly ID[]): string | null {
  const own = placesOf(places, drawing)
  for (let depth = trail.length - 1; depth >= 0; depth--) {
    const place = own.find((other) => other.diagram === trail[depth])
    if (place) return place.key
  }
  return null
}

/** A tab as the strip shows it: a drawing's, or a place of that drawing. */
export type Shown = { tab: Tab; place?: undefined } | { tab: Tab; place: PlaceTab }

/** What the strip shows, left to right: each drawing's tab, and right of it the places of that drawing. */
export function shownOrder(strip: Strip, places: readonly PlaceTab[]): Shown[] {
  return strip.tabs.flatMap((tab) => [{ tab }, ...placesOf(places, tab.drawing).map((place) => ({ tab, place }))])
}

/**
 * The places whose drawing has a tab: a tab can close or take another drawing, and its places go with it. Where
 * a new tab of a drawing took the room of a place that is not `alive`, that one goes too: a step back would
 * bring it into sight as one tab too many. The very list it was given where none goes, so that who keeps the
 * list can tell.
 */
export function pruned(strip: Strip, places: readonly PlaceTab[], alive: (place: PlaceTab) => boolean): readonly PlaceTab[] {
  const withTheirDrawing = places.filter((place) => tabOf(strip, place.drawing) !== undefined)
  const tooMany = strip.tabs.length + withTheirDrawing.length > MAX_TABS
  const staying = tooMany ? withTheirDrawing.filter(alive) : withTheirDrawing
  return staying.length === places.length ? places : staying
}
