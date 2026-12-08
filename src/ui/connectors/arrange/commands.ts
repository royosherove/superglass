import type { LayoutDirection } from '../../../api/layout'
import { currentDoc, reachableEdges, reachableNodes, toast } from '../../../commands/context'
import type { CommandDef } from '../../../commands/meta'
import { runCommand, shortcutLabel } from '../../../commands/registry'
import { isNodeEditable } from '../../../model/layers'
import { isLoop } from '../../../model/loopLogic'
import type { EdgeItem, ID, NodeItem } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { isNodeShown } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { planArrangement } from './arrangeShapes'
import {
  ARRANGE_ALREADY,
  ARRANGE_DOWN_TITLE,
  ARRANGE_HINT,
  ARRANGE_NEEDS_TWO,
  ARRANGE_NONE_FREE,
  ARRANGE_NO_SHAPES,
  ARRANGE_RIGHT_TITLE,
  ARRANGE_SELECTION_LOCKED,
  arrangedFacts,
  arrangedShownToast,
  arrangedToast,
  inTheWay,
  leftConnectors,
  noRoom,
  TIDY_ALREADY,
  TIDY_HINT,
  TIDY_LOOPS_STAY,
  TIDY_TITLE,
  TIDY_UNAVAILABLE,
  tidiedFacts,
  tidiedToast,
} from './sentences'
import type { HeldBy } from './sentences'
import { planTidy } from './tidy'

/**
 * "Tidy the connectors" and "Arrange the shapes": the two things that "auto arrange" can mean. Neither ever runs
 * by itself; each is one undo step, says what it did and names the way back. The plans are pure (./tidy.ts,
 * ./arrangeShapes.ts); this file asks what a person can reach, writes the plan in one step and says the toasts.
 * It is the same in the flat view and in 3D, in Basic and in AI factory.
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

/** Writes the route a plan gives a connector: its bend points, its two sides and their places. Nothing else of it. */
function writeRoute(edge: EdgeItem, planned: EdgeItem): void {
  if (planned.waypoints === undefined) delete edge.waypoints
  else edge.waypoints = planned.waypoints.map((point) => ({ ...point }))
  for (const end of ['source', 'target'] as const) {
    edge[end].side = planned[end].side
    if (planned[end].offset === undefined) delete edge[end].offset
    else edge[end].offset = planned[end].offset
  }
}

export function tidyConnectors(): void {
  const { ids, whole, left } = tidySet()
  if (ids.length === 0) return
  const doc = currentDoc()
  const plan = planTidy(doc, ids, whole)
  const changed = Object.values(plan.edges)
  if (changed.length === 0) {
    // Nothing is put on the undo stack: this is what a second press meets.
    toast(ids.every((id) => isLoop(doc.edges[id])) ? TIDY_LOOPS_STAY : TIDY_ALREADY)
    if (left > 0) toast(leftConnectors(left))
    return
  }
  useDoc.getState().apply((draft) => {
    for (const planned of changed) writeRoute(draft.edges[planned.id], planned)
  })
  toast(tidiedToast(changed.length, plan.handMadeGone, shortcutLabel('edit.undo')), 'success')
  const facts = tidiedFacts({ kept: plan.handMadeKept, crossings: plan.after.crossings, crossingsBefore: plan.before.crossings, through: plan.through, freedOnly: plan.freedOnly, left })
  if (facts) toast(facts)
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

export function arrangeShapes(direction: LayoutDirection): void {
  if (whyNotArrange()) return
  const doc = currentDoc()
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
  const free = asked.filter((id) => movable.has(id)).length
  if (!everything && free < 2) {
    // One shape alone is not arranged: say what holds the others.
    toast(arrangedFacts({ handMade: 0, through: 0, stayed: selected.length - free }))
    return
  }
  const reach = new Set(reachableEdges().map((edge) => edge.id))
  let whole = everything && !shownOnly
  let plan = planArrangement(doc, { direction, selection: whole ? null : asked, movable, reach })
  // Where a shape that stays stands in the way of everything, the refusal's way out is to arrange a selection.
  // Somebody who then pressed "Select all" has taken it: those shapes are arranged among themselves, clear of
  // what stays, as any selection is, and the camera is left alone. (So too where everything is refused for
  // its zones: the selection moves no zone.)
  if (whole && holdsAll && plan.refusal) {
    whole = false
    plan = planArrangement(doc, { direction, selection: selected, movable, reach })
  }
  if (plan.refusal) {
    toast(plan.refusal.kind === 'in-the-way' ? inTheWay(plan.refusal.shapes, heldBy(plan.refusal.ids)) : noRoom(plan.refusal.shapes, plan.refusal.apart))
    return
  }
  const moved = Object.values(plan.nodes)
  if (moved.length === 0) {
    toast(ARRANGE_ALREADY)
    const stayed = arrangedFacts({ handMade: 0, through: 0, stayed: plan.stayed, held: plan.held })
    if (stayed) toast(stayed)
    return
  }
  useDoc.getState().apply((draft) => {
    for (const planned of moved) {
      const node = draft.nodes[planned.id]
      node.position = { x: planned.position.x, z: planned.position.z }
      // A zone is fitted round what is in it.
      if (node.kind === 'zone') {
        node.size = { ...node.size, width: planned.size.width, depth: planned.size.depth }
        node.rotation = planned.rotation
      }
    }
    for (const planned of Object.values(plan.edges)) writeRoute(draft.edges[planned.id], planned)
  })
  const undo = shortcutLabel('edit.undo')
  toast(shownOnly ? arrangedShownToast(free, direction, undo) : arrangedToast(moved.length, plan.layers, direction, undo), 'success')
  const facts = arrangedFacts({ handMade: plan.handMade, through: plan.through, throughOffStage: plan.throughOffStage, stayed: plan.stayed, held: plan.held })
  if (facts) toast(facts)
  // The arranged drawing may be far larger than the old one: when everything moved, show all of it.
  if (whole) runCommand('view.fit')
}

/* ------------------------------------------------------------------ commands */

const FOUND_BY = 'auto arrange layout untangle clean up reroute organise organize'

export function connectorArrangeCommands(): CommandDef[] {
  const arrange = (id: string, title: string, direction: LayoutDirection, words: string): CommandDef => ({
    id,
    title,
    group: 'Arrange',
    keywords: `${FOUND_BY} tidy ${words} flow columns rows automatic`,
    run: () => arrangeShapes(direction),
    enabled: () => whyNotArrange() === null,
    meta: { hint: ARRANGE_HINT, unavailable: () => whyNotArrange() ?? undefined },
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
    arrange('arrange.shapes.right', ARRANGE_RIGHT_TITLE, 'right', 'horizontal'),
    arrange('arrange.shapes.down', ARRANGE_DOWN_TITLE, 'down', 'vertical'),
  ]
}
