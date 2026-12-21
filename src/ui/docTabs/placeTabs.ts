import { wayToDiagram } from '../../api/view'
import { toast } from '../../commands/context'
import { isAlive, lit, placesOf, pruned, stageTrail, withoutPlace, withPlace } from '../../docTabs/places'
import type { PlaceTab } from '../../docTabs/places'
import { tabOf } from '../../docTabs/tabs'
import { noShapeOpens, WHY_NO_PLACE, WHY_NOT } from '../../docTabs/words'
import { canEnter, subDiagramsOf } from '../../model/diagrams'
import { opensItsLink } from '../../model/linkedDiagram'
import type { ArchDocument, ID } from '../../model/types'
import { inPractice } from '../../persistence/practice'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { sameWay } from '../../visited/history'
import { diagramAt, openWay } from '../../visited/standing'
import { goToDiagramAt } from '../visited/go'
import { useDocTabs } from './store'
import { bringToFront, stageIsHeld, whyStageIsHeld } from './swap'

/**
 * THE ONE ROAD TO A DIAGRAM INSIDE A SHAPE BY A TAB OF ITS OWN, and who gives and takes such a tab. A
 * place tab is a switch of the one stage: the drawing of the place comes to the front by the tabs' own road,
 * then the stage goes into the diagram as "Go back" would. Nothing here writes to a drawing, adds a step of
 * Undo or saves anything to the workspace (it hears which diagram is open, as at every press that goes into a
 * shape), and nothing moves the stage while it is held (`stageIsHeld`: something is in hand, or a run plays):
 * a press then says why, where the cause is not in the person's hand (`whyStageIsHeld`).
 * Which places there are, which is lit and which can be reached is asked of src/docTabs/places.ts.
 */

const stage = (): ArchDocument => useDoc.getState().doc

const placeOf = (key: string): PlaceTab | undefined => useDocTabs.getState().places.find((place) => place.key === key)

/** The document of a drawing that has a tab: the stage's own for the tab in front, else as its tab keeps it. */
function documentOf(drawing: ID): ArchDocument | undefined {
  const doc = stage()
  if (doc.id === drawing) return doc
  const { strip, kept } = useDocTabs.getState()
  const tab = tabOf(strip, drawing)
  return tab && kept[tab.key]?.doc
}

function aliveNow(place: PlaceTab): boolean {
  const doc = documentOf(place.drawing)
  return doc !== undefined && isAlive(place, doc)
}

/**
 * The shapes to go through to a place's diagram in `doc`: the way the person took while that still leads
 * there, else the shortest way that does. Null where no shape leads there any more.
 */
function wayNow(place: PlaceTab, doc: ArchDocument): readonly ID[] | null {
  return diagramAt(doc, place.way)?.id === place.diagram ? place.way : wayToDiagram(doc, place.diagram)
}

const stageIsFree = (): boolean => !stageIsHeld()

/** Whether a press finds the stage held: its cause is then said, once while the sentence stands, where there is one to say. */
function pressIsRefused(): boolean {
  if (stageIsFree()) return false
  const why = whyStageIsHeld()
  if (why !== null) toast(why)
  return true
}

/**
 * Takes the stage to the diagram at a way once it rests. Whether the stage is held is asked after the wait and
 * again before each move of the walk, out and in: where something came into the hand meanwhile, the stage stays
 * where it has come to and nothing in hand is touched.
 */
function travel(way: readonly ID[]): Promise<boolean> {
  return goToDiagramAt(way, stageIsFree)
}

/**
 * A press on a place tab: its drawing comes to the front where it is behind, then the stage goes into the
 * diagram. Nothing happens while the stage is held (`pressIsRefused`), and nothing happens or is said where no
 * shape leads to the diagram any more: the tab is then out of sight, and a step back brings both back. Where the
 * drawing came to the front as the workspace has it now, and no shape of it leads to the diagram, that is said.
 *
 * @returns whether the stage shows the place's diagram now
 */
export async function goToPlace(key: string): Promise<boolean> {
  const place = placeOf(key)
  if (!place || pressIsRefused()) return false
  const kept = documentOf(place.drawing)
  const tab = tabOf(useDocTabs.getState().strip, place.drawing)
  if (!kept || !tab || wayNow(place, kept) === null) return false
  if (!(await bringToFront(tab.key))) return false
  // Read anew: a diagram of the workspace comes back as the workspace has it now.
  const doc = stage()
  if (doc.id !== place.drawing) return false
  const way = wayNow(place, doc)
  if (way === null) {
    useUI.getState().toast(noShapeOpens(kept.diagrams?.[place.diagram]?.name ?? ''))
    return false
  }
  return sameWay(openWay(doc), way) || travel(way)
}

/**
 * A press on the tab of the drawing in front while one of its places is lit: the stage goes to the top of the
 * drawing. Nothing happens while the stage is held (`pressIsRefused`).
 *
 * @returns whether the stage is at the top now
 */
export async function goToTop(): Promise<boolean> {
  if (pressIsRefused()) return false
  return openWay(stage()).length === 0 || travel([])
}

/**
 * Takes a place tab off the strip. It asks nothing and loses nothing: the diagram stays in its drawing. Where
 * the tab is the lit one, the stage goes up to the diagram above the place's own, with the shape that opens it
 * selected; a lit tab stays while the stage is held (`pressIsRefused`).
 *
 * @returns whether the tab is gone
 */
export async function closePlace(key: string): Promise<boolean> {
  const place = placeOf(key)
  if (!place) return false
  const doc = stage()
  const { places } = useDocTabs.getState()
  const trail = stageTrail(doc)
  const isLit = place.drawing === doc.id && lit(places, doc.id, trail) === key
  if (isLit && pressIsRefused()) return false
  useDocTabs.setState({ places: withoutPlace(places, key) })
  if (isLit) await travel(openWay(doc).slice(0, trail.indexOf(place.diagram)))
  return true
}

/** What asking for a place tab came to: the key of the tab that stands, or why there is none (a greyed row's words). */
export type Opening = { key: string; why?: undefined } | { key?: undefined; why: string }

/** A diagram of the drawing on the stage that is asked a tab for, with the way to it; or why it can have none. */
type Asking = { diagram: ID; way: readonly ID[]; why?: undefined } | { why: string }

/** The places as they would stand with a tab for what is asked, and that tab's key; or why there is none. */
type Planned = { key: string; places: readonly PlaceTab[]; why?: undefined } | { why: string }

/** The diagram inside a shape of the open diagram: the way to it is the way the stage took, and this shape. */
function insideOf(nodeId: ID): Asking {
  const doc = stage()
  const node = doc.nodes[nodeId]
  if (node && opensItsLink(node)) return { why: WHY_NO_PLACE.linked }
  const diagram = canEnter(doc, nodeId) ? node?.explodesTo : undefined
  return diagram === undefined ? { why: WHY_NO_PLACE.noDiagram } : { diagram, way: [...openWay(doc), nodeId] }
}

/** The diagram that is open on the stage, by the way the stage took into it. */
function openHere(): Asking {
  const doc = stage()
  return doc.openDiagramId ? { diagram: doc.openDiagramId, way: openWay(doc) } : { why: WHY_NO_PLACE.atTop }
}

/** What giving the asked diagram its tab would come to. Nothing is laid. */
function planned(asking: Asking): Planned {
  if (asking.why !== undefined) return asking
  if (inPractice()) return { why: WHY_NOT.practice }
  const asked = withPlace(useDocTabs.getState().places, { drawing: stage().id, diagram: asking.diagram, way: asking.way }, aliveNow)
  return asked.key === null ? { why: WHY_NO_PLACE.full } : { key: asked.key, places: asked.places }
}

/** Lays the tab that was planned. The stage does not move. */
function lay(plan: Planned): Opening {
  if (plan.why !== undefined) return plan
  useDocTabs.setState({ places: plan.places })
  return { key: plan.key }
}

/** Gives the diagram inside a shape of the open diagram its tab. */
export function openPlaceOf(nodeId: ID): Opening {
  return lay(planned(insideOf(nodeId)))
}

/** Gives the diagram that is open on the stage its tab. */
export function openPlaceHere(): Opening {
  return lay(planned(openHere()))
}

/** Why the diagram inside a shape of the open diagram can get no tab now; undefined where it can. */
export function whyNoPlaceOf(nodeId: ID): string | undefined {
  return planned(insideOf(nodeId)).why
}

/** Why the diagram that is open on the stage can get no tab now; undefined where it can. */
export function whyNoPlaceHere(): string | undefined {
  return planned(openHere()).why
}

/** A place tab as the strip shows it: with the name of its diagram as it is now, and whether it is the lit one. */
export interface PlaceOnStrip {
  place: PlaceTab
  name: string
  lit: boolean
}

/**
 * The place tabs that the strip shows right of the tab of a drawing: those whose diagram a shape still opens.
 * `doc` is the document of that drawing, the stage's own for the tab in front (`onStage`: one of its places
 * may be lit) and as its tab keeps it for a tab behind.
 */
export function placesOnStrip(places: readonly PlaceTab[], doc: ArchDocument, onStage: boolean): PlaceOnStrip[] {
  const litKey = onStage ? lit(places, doc.id, stageTrail(doc)) : null
  return placesOf(places, doc.id)
    .filter((place) => isAlive(place, doc))
    .map((place) => ({ place, name: subDiagramsOf(doc)[place.diagram]?.name ?? '', lit: place.key === litKey }))
}

// The places go with the tab of their drawing: a tab that closes or takes another drawing takes them along.
useDocTabs.subscribe((now, before) => {
  if (now.strip === before.strip) return
  const places = pruned(now.strip, now.places)
  if (places !== now.places) useDocTabs.setState({ places })
})
