import { isAlive } from '../../docTabs/places'
import type { PlaceTab } from '../../docTabs/places'
import { isFull, tabOf } from '../../docTabs/tabs'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useDocTabs } from './store'

/**
 * The room of the strip: the tabs of drawings and those of diagrams inside shapes are counted together. A place
 * tab whose diagram no shape opens is out of sight, so it does not count, and it gives its room where every tab
 * is taken.
 */

/** The document of a drawing that has a tab: the stage's own for the tab in front, else as its tab keeps it. */
export function documentOf(drawing: ID): ArchDocument | undefined {
  const { doc } = useDoc.getState()
  if (doc.id === drawing) return doc
  const { strip, kept } = useDocTabs.getState()
  const tab = tabOf(strip, drawing)
  return tab && kept[tab.key]?.doc
}

/** Whether a shape of its drawing still leads to the place's diagram. */
export function aliveNow(place: PlaceTab): boolean {
  const doc = documentOf(place.drawing)
  return doc !== undefined && isAlive(place, doc)
}

/**
 * How many diagrams inside shapes have a tab that counts. The drawings are looked through only where every tab
 * would be taken. `left`: the diagram that has just left the stage, which no tab keeps yet.
 */
export function placesStanding(left?: ArchDocument): number {
  const { strip, places } = useDocTabs.getState()
  if (!isFull(strip, places.length)) return places.length
  return places.filter((place) => (left?.id === place.drawing ? isAlive(place, left) : aliveNow(place))).length
}

/** Whether every tab is taken. */
export const everyTabIsTaken = (): boolean => isFull(useDocTabs.getState().strip, placesStanding())
