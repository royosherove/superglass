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
 * Of several presses the one made last has the stage (`asked`): the walk of an earlier one begins no further move.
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

/** The number of the press that asked for a place last. */
let lastPress = 0

/** The presses that asked for a place and have not answered yet. */
let underWay = 0

/** Whether the press of a tab is still on its way: its walk may yet move the stage. */
export const tabWalkIsUnderWay = (): boolean => underWay > 0

/**
 * The press that asked for a place last, while it is on its way: the tab it asked for (null where it asked for
 * none: the top, or the way up from a tab that went) and the end of its walk, however that ends.
 */
let lastWalk: { to: string | null; ended: Promise<void> } | null = null

const nothing = (): void => undefined

/**
 * A press that asks for a place: for the tab `to`, or for no tab. It takes its number at the press itself,
 * before anything is waited for, and `walk` is handed what to ask before each move: whether the stage is free
 * and no later press has asked for a place. At a no the stage stays where it has come to, nothing in hand is
 * touched and nothing is said.
 */
async function asked(to: string | null, walk: (mayGoOn: () => boolean) => Promise<boolean>): Promise<boolean> {
  const mine = ++lastPress
  underWay++
  const answer = walk(() => mine === lastPress && stageIsFree())
  lastWalk = { to, ended: answer.then(nothing, nothing) }
  try {
    return await answer
  } finally {
    underWay--
    if (mine === lastPress) lastWalk = null
  }
}

/**
 * A press on a place tab: its drawing comes to the front where it is behind, then the stage goes into the
 * diagram. Nothing happens while the stage is held (`pressIsRefused`), and nothing happens or is said where no
 * shape leads to the diagram any more: the tab is then out of sight, and a step back brings both back. Where the
 * drawing came to the front as the workspace has it now, and no shape of it leads to the diagram, that is said.
 * A press that is refused or finds no way asks for no place: the walk of an earlier press goes on.
 *
 * @returns whether the stage shows the place's diagram now
 */
export async function goToPlace(key: string): Promise<boolean> {
  const place = placeOf(key)
  if (!place || pressIsRefused()) return false
  const kept = documentOf(place.drawing)
  const tab = tabOf(useDocTabs.getState().strip, place.drawing)
  if (!kept || !tab || wayNow(place, kept) === null) return false
  return asked(key, async (mayGoOn) => {
    if (!(await bringToFront(tab.key))) return false
    // Read anew: a diagram of the workspace comes back as the workspace has it now.
    const doc = stage()
    if (doc.id !== place.drawing) return false
    const way = wayNow(place, doc)
    if (way === null) {
      useUI.getState().toast(noShapeOpens(kept.diagrams?.[place.diagram]?.name ?? ''))
      return false
    }
    return goToDiagramAt(way, mayGoOn)
  })
}

/**
 * A press on the tab of the drawing in front while one of its places is lit, or while the press of a tab is on
 * its way (`tabWalkIsUnderWay`): the stage goes to the top of the drawing. Nothing happens while the stage is
 * held (`pressIsRefused`).
 *
 * @returns whether the stage is at the top now
 */
export async function goToTop(): Promise<boolean> {
  if (pressIsRefused()) return false
  return asked(null, (mayGoOn) => goToDiagramAt([], mayGoOn))
}

/** Whether a place is the lit one of `places` where the stage stands now. */
function isLitNow(place: PlaceTab, places: readonly PlaceTab[]): boolean {
  const doc = stage()
  return place.drawing === doc.id && lit(places, doc.id, stageTrail(doc)) === place.key
}

/** The way to the diagram above a place's own, from where the stage stands inside that one. */
function wayAbove(place: PlaceTab): readonly ID[] {
  const doc = stage()
  return openWay(doc).slice(0, stageTrail(doc).indexOf(place.diagram))
}

/**
 * Takes a place tab off the strip. It asks nothing and loses nothing: the diagram stays in its drawing. Where
 * the tab is the lit one, the stage goes up to the diagram above the place's own, with the shape that opens it
 * selected. The cross of the tab that the press on its way asked for ends that walk as a later press does: the
 * stage stays where the walk has come to, and goes up from there where the tab that went would be the lit one,
 * so the stage does not end inside the diagram of a tab that the cross took. A lit tab, and the tab of the press
 * on its way, stay while the stage is held (`pressIsRefused`). The cross of any other tab asks for no place
 * while the press of a tab is on its way: the stage is left to that walk.
 *
 * @returns whether the tab is gone
 */
export async function closePlace(key: string): Promise<boolean> {
  const place = placeOf(key)
  if (!place) return false
  const { places } = useDocTabs.getState()
  const itsWalk = lastWalk?.to === key ? lastWalk.ended : null
  const isLit = isLitNow(place, places)
  if ((isLit || itsWalk) && pressIsRefused()) return false
  useDocTabs.setState({ places: withoutPlace(places, key) })
  if (itsWalk || (isLit && !tabWalkIsUnderWay())) {
    await asked(null, async (mayGoOn) => {
      if (itsWalk) await itsWalk
      return isLitNow(place, places) ? goToDiagramAt(wayAbove(place), mayGoOn) : true
    })
  }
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
