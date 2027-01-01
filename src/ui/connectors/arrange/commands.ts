import { countCrossings } from '../../../api/connectorCrossings'
import { connectorsThrough, isHandMade, writeRoute } from '../../../api/connectorTidy'
import type { TidyPlan } from '../../../api/connectorTidy'
import { sankeysStanding } from '../../../api/layout'
import type { LayoutDirection } from '../../../api/layout'
import { currentDoc, phaseForNew, reachableEdges, reachableNodes, toast } from '../../../commands/context'
import { inFactory } from '../../../commands/interface'
import type { CommandDef } from '../../../commands/meta'
import { runCommand, shortcutLabel } from '../../../commands/registry'
import { shortNameInMarks } from '../../../commands/shortNameInMarks'
import { useRun } from '../../../factory/runStore'
import { capital } from '../../../factory/story/captions'
import { isNodeEditable, layerById } from '../../../model/layers'
import { isLoop } from '../../../model/loopLogic'
import { drawnBefore } from '../../../model/phases'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../../model/types'
import { bridge } from '../../../scene/bridge'
import { bendsAsideAmong, laterPhaseInHand, moveStartsIn, placedFromPhaseOn, tidyRefusedSays } from '../../../scene/handles/laterShape'
import { landedInView } from '../../../scene/layerMotion/landing'
import { stageSeen } from '../../../scene/layerMotion/seen'
import { cameraHand } from '../../../scene/stage/rig/hand'
import { useDoc } from '../../../store/docStore'
import { isNodeShown } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { NAME_ROOM, NAME_ROOM_ALONE, shortName } from '../../phases/words'
import type { ArrangePlan, ArrangeRefusal } from './arrangeShapes'
import { whenPlanned } from './besidePage'
import { pictureCheckCommands } from './checkCommands'
import { shapesAsked } from './planAsked'
import type { ArrangementAsked } from './planAsked'
import { sayOfStep } from './saidOfStep'
import {
  ARRANGE_ALREADY,
  ARRANGE_CHANGED,
  ARRANGE_LEFT,
  ARRANGE_DOWN_TITLE,
  ARRANGE_HINT,
  ARRANGE_LAYER_DOWN_TITLE,
  ARRANGE_LAYER_HINT,
  ARRANGE_LAYER_NO_SHAPES,
  ARRANGE_LAYER_NONE_FREE,
  ARRANGE_LAYER_RIGHT_TITLE,
  ARRANGE_NEEDS_TWO,
  ARRANGE_NONE_FREE,
  ARRANGE_ZONES_TOO_DEEP,
  ARRANGE_NO_SHAPES,
  ARRANGE_RIGHT_TITLE,
  ARRANGE_SELECTION_LOCKED,
  arrangedFacts,
  arrangedLayerToast,
  arrangedShownToast,
  arrangedToast,
  arrangingNow,
  closeBy,
  inTheWay,
  leftConnectors,
  noRoom,
  pastTheDrawing,
  TIDY_ALREADY,
  TIDY_ALREADY_SELECTED,
  TIDY_CHANGED,
  TIDY_LEFT,
  TIDY_HINT,
  TIDY_LOOPS_STAY,
  TIDY_TITLE,
  TIDY_UNAVAILABLE,
  tidiedFacts,
  tidiedToast,
  tidyingNow,
  tooLong,
} from './sentences'
import type { ArrangeFacts, HeldBy } from './sentences'

/**
 * "Tidy the connectors" and "Arrange the shapes": the two things that "auto arrange" can mean. The shapes are
 * arranged all of them, a selection among themselves, or those of the layer in hand ("Arrange this layer"). None
 * ever runs by itself; each is one undo step, says what it did and names the way back, and Undo takes what it said
 * off the page (./saidOfStep.ts). The plans are pure (api/connectorTidy.ts,
 * ./arrangeShapes.ts), and one that may take long is reckoned beside the page (./besidePage.ts); this file asks what a
 * person can reach, writes the plan in one step and says the toasts.
 * It is the same in the flat view and in 3D, in Basic and in AI factory.
 *
 * With a later phase in hand the shapes are arranged as that phase draws them and stand so from that phase on
 * (`arranging`, `writeFromPhaseOn`): every earlier phase keeps its shapes and its connectors as they were.
 */

/* ---------------------------------------------------------------------- tidy */

/**
 * The connectors a tidy is about: the selected ones and every connector with a selected shape at an end; with
 * nothing selected every connector of the open diagram. Always only what a person can reach; `left` counts the rest.
 */
function tidySet(): { ids: ID[]; whole: boolean; left: number } {
  const doc = currentDoc()
  const { nodeIds, edgeIds } = useUI.getState().selection
  const whole = nodeIds.length + edgeIds.length > 0
  const asked = Object.values(doc.edges).filter((edge) => !whole || edgeIds.includes(edge.id) || nodeIds.includes(edge.source.nodeId) || nodeIds.includes(edge.target.nodeId))
  const reach = new Set(reachableEdges().map((edge) => edge.id))
  const ids = asked.filter((edge) => reach.has(edge.id)).map((edge) => edge.id)
  return { ids, whole, left: asked.length - ids.length }
}

export function tidyConnectors(): void | Promise<void> {
  const { ids, whole, left } = tidySet()
  if (ids.length === 0) return
  // The plan is made on the routes of the file and is written for every phase: nothing is tidied where the stage draws one of them on another route.
  const aside = bendsAsideAmong(ids)
  if (aside) {
    toast(tidyRefusedSays(aside))
    return
  }
  return whenPlanned({ of: 'tidy', doc: currentDoc(), ids, whole }, { underWay: tidyingNow(ids.length), changed: TIDY_CHANGED, left: TIDY_LEFT }, (plan) => writeTidy(plan, ids, left, whole && ids.length < reachableEdges().length ? TIDY_ALREADY_SELECTED : TIDY_ALREADY))
}

/**
 * Writes the plan of a tidy in one step and says what it did. `ids`: the connectors that were asked for, and `left` how
 * many of them are out of reach. `already`: what is said where nothing of them changes. `first` and `last`: what is said of
 * the shapes where an arrangement moved none.
 */
function writeTidy(plan: TidyPlan, ids: readonly ID[], left: number, already: string, first = '', last = ''): void {
  const doc = currentDoc()
  const changed = Object.values(plan.edges)
  if (changed.length === 0) {
    // Nothing is put on the undo stack: this is what a second press meets.
    toast(ids.every((id) => isLoop(doc.edges[id])) ? TIDY_LOOPS_STAY : already)
    if (left > 0) toast(leftConnectors(left))
    return
  }
  useDoc.getState().apply((draft) => {
    for (const planned of changed) writeRoute(draft.edges[planned.id], planned)
  }, { placesOfFile: true })
  // The store kept none of it and said why.
  if (currentDoc() === doc) return
  const facts = tidiedFacts({ kept: plan.handMadeKept, crossings: plan.after.crossings, crossingsBefore: plan.before.crossings, through: plan.through, freedOnly: plan.freedOnly, left })
  sayOfStep([`${first}${tidiedToast(changed.length, plan.handMadeGone, shortcutLabel('edit.undo'))}`, 'success'], [facts || last])
}

/* ------------------------------------------------------------------- arrange */

function selectedShapes(): NodeItem[] {
  const doc = currentDoc()
  return useUI.getState().selection.nodeIds.map((id) => doc.nodes[id]).filter((node) => !!node)
}

/** The shapes a person can reach and move: on the stage, on a layer that can be worked on, and not locked. */
function movableShapes(): NodeItem[] {
  return reachableNodes().filter((node) => !node.locked)
}

/** Why an arrangement cannot run right now, or null when it can. */
function whyNotArrange(): string | null {
  const doc = currentDoc()
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length + edgeIds.length > 0) {
    // One shape, or connectors alone: a person who has just worked on connectors stands so, and one press
    // must not then move every shape of the drawing.
    const shapes = selectedShapes()
    if (shapes.filter((node) => node.kind !== 'zone').length < 2) return ARRANGE_NEEDS_TWO
    return shapes.some((node) => isNodeEditable(doc, node)) ? null : ARRANGE_SELECTION_LOCKED
  }
  if (Object.keys(doc.nodes).length === 0) return ARRANGE_NO_SHAPES
  return movableShapes().length === 0 ? ARRANGE_NONE_FREE : null
}

/** What holds the shapes that stand in the way of an arrangement of everything: the sentence names a way out that works. */
function heldBy(ids: readonly ID[]): HeldBy {
  const doc = currentDoc()
  const lockedLayers = new Set(doc.layers.filter((layer) => layer.locked).map((layer) => layer.id))
  return ids.every((id) => doc.nodes[id].locked || lockedLayers.has(doc.nodes[id].layerId)) ? 'lock' : 'other'
}

/**
 * The drawing that a press of Arrange plans on, and whether its places count from the phase in hand on. With a
 * later phase in hand it is the drawing as the stage draws it: each shape is kept in the zone that the phase
 * draws it in and set down clear of what stays where that phase draws it. Else the file, for every phase.
 */
interface Arranging {
  fromPhaseOn: boolean
  doc: ArchDocument
}

function arranging(): Arranging {
  const fromPhaseOn = laterPhaseInHand()
  return { fromPhaseOn, doc: fromPhaseOn ? moveStartsIn(true) : currentDoc() }
}

/** Plans an arrangement and hands the plan to `write`; one that may take long says how many shapes it arranges. */
function arranged(asked: Omit<ArrangementAsked, 'of'>, write: (plan: ArrangePlan, asAsked: boolean) => void): void | Promise<void> {
  const request = laterPhaseInHand() ? { ...asked.request, shapesAlone: true } : asked.request
  const whole: ArrangementAsked = { of: 'arrangement', ...asked, request }
  return whenPlanned(whole, { underWay: arrangingNow(shapesAsked(whole)), changed: ARRANGE_CHANGED, left: ARRANGE_LEFT }, ({ plan, asAsked }) => write(plan, asAsked))
}

export function arrangeShapes(direction: LayoutDirection): void | Promise<void> {
  if (whyNotArrange()) return
  const at = arranging()
  const { doc } = at
  const selected = selectedShapes()
    .filter((node) => node.kind !== 'zone')
    .map((node) => node.id)
  const canMove = movableShapes()
  const movable = new Set(canMove.map((node) => node.id))
  const showOnly = useUI.getState().shownNodeIds !== null
  // A selection that holds every shape that can move means the drawing (somebody pressed "Select all" first):
  // it is arranged as everything is, each zone carried with what is in it and the view fitted.
  // Not while "Show only" is on, where nothing that is off the stage may move.
  const shapesFree = canMove.filter((node) => node.kind !== 'zone')
  const holdsAll = !showOnly && shapesFree.length >= 2 && shapesFree.every((node) => selected.includes(node.id))
  const everything = selected.length === 0 || holdsAll
  // While "Show only" is on, "everything" is what is shown: those shapes are arranged as a selection is, clear
  // of what stays, so that nothing off the stage moves and nothing unseen stands in the way.
  const shownOnly = everything && showOnly
  const asked = shownOnly
    ? Object.values(doc.nodes)
        .filter((node) => node.kind !== 'zone' && isNodeShown(node.id))
        .map((node) => node.id)
    : selected
  const sankeys = sankeysStanding(doc)
  const free = asked.filter((id) => movable.has(id) && !sankeys.isBar(id)).length
  if (!everything && free < 2) {
    // One shape alone is not arranged: say what holds the others.
    const bars = sankeys.barsAmong(selected)
    toast(arrangedFacts({ handMade: 0, through: 0, stayed: selected.filter((id) => !movable.has(id) && !sankeys.isBar(id)).length, bars }))
    return
  }
  // Everything is every shape a person can reach; a selection, and what "Show only" shows, is those shapes.
  const reach = new Set(reachableEdges().map((edge) => edge.id))
  const whole = everything && !shownOnly
  // Where a shape that stays stands in the way of everything, the refusal's way out is to arrange a selection.
  // Somebody who then pressed "Select all" has taken it: those shapes are arranged among themselves, clear of
  // what stays, as any selection is, and the camera is left alone. (So too where everything is refused for
  // its zones, or for zones that stand too deep inside one another: the selection moves no zone.)
  const instead = whole && holdsAll ? selected : null
  return arranged({ doc, request: { direction, selection: whole ? null : asked, movable, reach }, instead }, (plan, asAsked) => {
    const undo = shortcutLabel('edit.undo')
    const moved = carryOut(plan, at, direction, (shapes) => (shownOnly ? arrangedShownToast(free, direction, undo) : arrangedToast(shapes, plan.layers, direction, undo)))
    if (!moved) return
    // The arranged drawing may be far larger than the old one: when everything moved, show all of it.
    if (whole && asAsked) runCommand('view.fit')
    else keepInSight(asked.filter((id) => movable.has(id)))
  })
}

/** Why nothing was arranged, and what to do. */
function refusalSays(refusal: ArrangeRefusal, direction: LayoutDirection): string {
  switch (refusal.kind) {
    case 'in-the-way':
      return inTheWay(refusal.shapes, heldBy(refusal.ids))
    case 'too-long':
      return tooLong(refusal.shapes)
    case 'outside':
      return pastTheDrawing(refusal.shapes, refusal.zones, refusal.large)
    case 'too-deep':
      return ARRANGE_ZONES_TOO_DEEP
    case 'no-room':
      return noRoom(refusal, direction)
  }
}

/** Writes where the plan sets its shapes, and for a zone the size and the turn that it is fitted to. */
function writePlaces(draft: ArchDocument, plan: ArrangePlan): void {
  for (const planned of Object.values(plan.nodes)) {
    const node = draft.nodes[planned.id]
    node.position = { x: planned.position.x, z: planned.position.z }
    // A zone is fitted round what is in it.
    if (node.kind === 'zone') {
      node.size = { ...node.size, width: planned.size.width, depth: planned.size.depth }
      node.rotation = planned.rotation
    }
  }
}

/** What the second message counts of the connectors. */
type RouteFacts = Pick<ArrangeFacts, 'handMade' | 'through' | 'throughOffStage' | 'crossings'> & Pick<ArrangePlan, 'ranInto'>

/** Writes the plan for every phase, in one step of Undo: its places and every route of it. */
function writeInEveryPhase(plan: ArrangePlan): RouteFacts {
  useDoc.getState().apply((draft) => {
    writePlaces(draft, plan)
    for (const planned of Object.values(plan.edges)) writeRoute(draft.edges[planned.id], planned)
  }, { placesOfFile: true })
  return plan
}

/**
 * The routes of the plan that are written with a later phase in hand, asked once the places are: those of the
 * connectors that no earlier phase draws and whose two ends stand, as `drawn` has them, where the file has them.
 * Every other connector keeps its route in the file: an earlier phase draws it there, or the stage works its
 * route out because an end stands elsewhere.
 */
function routesOfThePhase(plan: ArrangePlan, drawn: ArchDocument): EdgeItem[] {
  const doc = currentDoc()
  const phase = phaseForNew()
  const earlier = new Set(phase === undefined ? [] : drawnBefore(doc, phase).flatMap(({ connectors }) => connectors))
  const whereTheFileHasIt = (id: ID): boolean => {
    const [file, seen] = [doc.nodes[id].position, drawn.nodes[id].position]
    return file.x === seen.x && file.z === seen.z
  }
  return Object.values(plan.edges).filter((planned) => !earlier.has(planned.id) && whereTheFileHasIt(planned.source.nodeId) && whereTheFileHasIt(planned.target.nodeId))
}

/**
 * Writes the plan from the phase in hand on, in one step of Undo: the places through the one writer, so that
 * every earlier phase keeps each shape where it was, then the routes that are of that phase alone
 * (`routesOfThePhase`). `was` is the drawing that the plan was made on. What it counts is what was written and
 * what is then drawn: a hand-made route that stays in the file has not gone.
 */
function writeFromPhaseOn(plan: ArrangePlan, was: ArchDocument): RouteFacts {
  return placedFromPhaseOn(Object.keys(plan.nodes), (draft) => writePlaces(draft, plan), () => {
    const drawn = moveStartsIn(true)
    const routes = routesOfThePhase(plan, drawn)
    if (routes.length > 0) {
      useDoc.getState().apply((draft) => {
        for (const planned of routes) writeRoute(draft.edges[planned.id], planned)
      }, { placesOfFile: true })
    }
    const ranThrough = connectorsThrough(was)
    const reach = new Set(reachableEdges().map((edge) => edge.id))
    const then = { ...drawn, edges: { ...drawn.edges, ...Object.fromEntries(routes.map((planned) => [planned.id, planned])) } }
    const through = [...connectorsThrough(then)].filter((id) => !ranThrough.has(id))
    return {
      handMade: routes.filter((planned) => isHandMade(was.edges[planned.id]) && !isHandMade(planned)).length,
      through: through.length,
      throughOffStage: through.filter((id) => !reach.has(id)).length,
      // What a tidy does was asked of the plan for every phase.
      ...(plan.ranInto && through.includes(plan.ranInto.connector) && { ranInto: { ...plan.ranInto, tidies: false } }),
      ...(plan.crossings && { crossings: { now: countCrossings(then), before: plan.crossings.before } }),
    }
  }, true)
}

/** A shape by its name as a message has room for it. */
function called(id: ID): string {
  const label = currentDoc().nodes[id]?.label ?? ''
  return label.trim() ? shortNameInMarks(label, NAME_ROOM) : 'a shape with no name'
}

/** The sentence of the two shapes that a selection left close together. */
function closeSays({ close }: ArrangePlan): string | undefined {
  return close && closeBy(capital(called(close.placed)), called(close.stays), close.gap)
}

/** The connector that runs through a shape since the press, by the names of its two ends. */
function ranIntoSays({ ranInto }: RouteFacts): ArrangeFacts['ranInto'] {
  const edge = ranInto && currentDoc().edges[ranInto.connector]
  return edge && { from: called(edge.source.nodeId), to: called(edge.target.nodeId), shape: called(ranInto.shape), tidies: ranInto.tidies }
}

/**
 * What a press does with its plan. Where nothing is planned it says why, or that the shapes are arranged
 * already, and writes nothing: nothing is put on the undo stack. Where the shapes stand and their connectors can be
 * led better, those alone are written. Else it writes the plan in one undo step, for
 * every phase or from the phase in hand on (`at`), says what was done (`done`, told how many shapes moved) and
 * what is so afterwards. True where shapes moved.
 */
function carryOut(plan: ArrangePlan, at: Arranging, direction: LayoutDirection, done: (shapes: number) => string): boolean {
  if (plan.refusal) {
    const { refusal } = plan
    toast(refusalSays(refusal, direction))
    return false
  }
  const moved = Object.values(plan.nodes)
  if (moved.length === 0) {
    const stayed = arrangedFacts({ handMade: 0, through: 0, stayed: plan.stayed, held: plan.held, bars: plan.bars, close: closeSays(plan) })
    if (plan.atRest) {
      writeTidy(plan.atRest.tidy, plan.atRest.ids, 0, TIDY_ALREADY, `${ARRANGE_ALREADY} `, stayed)
      return false
    }
    toast(ARRANGE_ALREADY)
    if (stayed) toast(stayed)
    return false
  }
  const before = currentDoc()
  const routes = at.fromPhaseOn ? writeFromPhaseOn(plan, at.doc) : writeInEveryPhase(plan)
  // The store kept none of it and said why.
  if (currentDoc() === before) return false
  const facts = arrangedFacts({ handMade: routes.handMade, through: routes.through, throughOffStage: routes.throughOffStage, ranInto: ranIntoSays(routes), crossings: routes.crossings, stayed: plan.stayed, held: plan.held, bars: plan.bars, close: closeSays(plan) })
  sayOfStep([done(moved.length), 'success'], [facts])
  return true
}

/** Those of the shapes that are on the stage, where one of them does not stand whole in view; none where all do, and where there is no stage to measure. */
function outOfSight(doc: ArchDocument, ids: readonly ID[]): ID[] {
  const stage = stageSeen()
  const shown = ids.filter(isNodeShown)
  return stage && !landedInView(doc, shown, stage) ? shown : []
}

/**
 * The shapes of a selection stay in sight once they are arranged: where one of them is not whole in view, the camera
 * makes its least move to them all, at the zoom in hand where that holds them, as it does for a layer that is brought back. No word is
 * said of it: what was arranged is there to be seen. While a story or a run holds the view, it stays.
 */
function keepInSight(ids: readonly ID[]): void {
  if (cameraHand(useRun.getState(), inFactory(), useUI.getState().exporting) !== 'free') return
  const away = outOfSight(arranging().doc, ids)
  if (away.length > 0) bridge.camera?.fit(away, { least: true })
}

/* ----------------------------------------------------------------- one layer */

/** Those of `nodes` that are on a layer: the one in hand unless another is named, which "Select everything on this layer" reads in the same place. */
function onLayerInHand(nodes: readonly NodeItem[], layerId = useUI.getState().activeLayerId): NodeItem[] {
  return nodes.filter((node) => node.layerId === layerId)
}

/** Why the layer in hand cannot be arranged right now, or null when it can: one shape that can move is enough. */
function whyNotArrangeLayer(): string | null {
  if (onLayerInHand(Object.values(currentDoc().nodes)).length === 0) return ARRANGE_LAYER_NO_SHAPES
  return onLayerInHand(movableShapes()).length === 0 ? ARRANGE_LAYER_NONE_FREE : null
}

/**
 * The layer in hand stays in sight after it was arranged: its shapes may have gone clear of the layers that stay,
 * far from where the view was. Where one of them that is on the stage is not whole in view (the question a shape
 * that was sent to another layer is asked, scene/layerMotion/landing.ts), the view goes where "Zoom to fit" takes
 * it, once; where every one is, and where there is no stage to measure, the view stays exactly where it is.
 * The shapes are asked for where the stage draws them.
 */
function keepLayerInSight(layerId: ID): void {
  const { doc } = arranging()
  if (outOfSight(doc, onLayerInHand(Object.values(doc.nodes), layerId).map((node) => node.id)).length > 0) runCommand('view.fit')
}

/**
 * Arranges the shapes of the layer in hand and no other, whatever is selected: lined up with the shapes they
 * connect to on the other layers, which stay where they are. The selection is left alone, and so is the camera
 * while the layer can be seen whole (`keepLayerInSight`).
 */
export function arrangeLayer(direction: LayoutDirection): void | Promise<void> {
  if (whyNotArrangeLayer()) return
  const at = arranging()
  const { doc } = at
  const { activeLayerId, shownNodeIds } = useUI.getState()
  const movable = new Set(movableShapes().map((node) => node.id))
  const reach = new Set(reachableEdges().map((edge) => edge.id))
  // While "Show only" is on, the shapes of the layer that are shown are arranged as a selection is: among
  // themselves and clear of what stays, so that nothing off the stage moves and nothing unseen stands in the way.
  const shown =
    shownNodeIds === null
      ? null
      : onLayerInHand(Object.values(doc.nodes))
          .filter((node) => node.kind !== 'zone' && isNodeShown(node.id))
          .map((node) => node.id)
  const name = shortName((layerById(doc, activeLayerId)?.name ?? '').trim(), NAME_ROOM_ALONE)
  return arranged({ doc, request: { direction, selection: shown, layer: activeLayerId, movable, reach }, instead: null }, (plan) => {
    const undo = shortcutLabel('edit.undo')
    const moved = carryOut(plan, at, direction, (shapes) => arrangedLayerToast(shown ? shown.filter((id) => movable.has(id)).length : shapes, name, direction, undo, shown !== null))
    if (moved) keepLayerInSight(activeLayerId)
  })
}

/* ------------------------------------------------------------------ commands */

const FOUND_BY = 'auto arrange layout untangle clean up reroute organise organize'

/** What is arranged by a press: its hint, the press, why it cannot run, and the words that find it beside the shared ones. */
interface Arranged {
  hint: string
  run: (direction: LayoutDirection) => void | Promise<void>
  why: () => string | null
  words: string
}
const EVERYTHING: Arranged = { hint: ARRANGE_HINT, run: arrangeShapes, why: whyNotArrange, words: '' }
const ONE_LAYER: Arranged = { hint: ARRANGE_LAYER_HINT, run: arrangeLayer, why: whyNotArrangeLayer, words: ' one active' }

export function connectorArrangeCommands(): CommandDef[] {
  const arrange = (id: string, title: string, direction: LayoutDirection, words: string, what: Arranged = EVERYTHING): CommandDef => ({
    id,
    title,
    group: 'Arrange',
    keywords: `${FOUND_BY} tidy ${words} flow columns rows automatic${what.words}`,
    run: () => what.run(direction),
    enabled: () => what.why() === null,
    meta: { hint: what.hint, unavailable: () => what.why() ?? undefined },
  })
  return [
    {
      id: 'arrange.tidyConnectors',
      title: TIDY_TITLE,
      group: 'Arrange',
      keys: ['Alt+Shift+T'],
      keywords: `${FOUND_BY} lines routes bend points straighten neat crossings`,
      run: tidyConnectors,
      enabled: () => tidySet().ids.length > 0,
      meta: { hint: TIDY_HINT, unavailable: TIDY_UNAVAILABLE },
    },
    ...pictureCheckCommands(),
    arrange('arrange.shapes.right', ARRANGE_RIGHT_TITLE, 'right', 'horizontal'),
    arrange('arrange.shapes.down', ARRANGE_DOWN_TITLE, 'down', 'vertical'),
    arrange('arrange.layer.right', ARRANGE_LAYER_RIGHT_TITLE, 'right', 'horizontal', ONE_LAYER),
    arrange('arrange.layer.down', ARRANGE_LAYER_DOWN_TITLE, 'down', 'vertical', ONE_LAYER),
  ]
}
