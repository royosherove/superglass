import { checkContent } from '../../../api/check'
import type { CommandDef } from '../../../commands/meta'
import { getCommand } from '../../../commands/registry'
import type { ArchDocument, EdgeItem, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { removeBendInHand } from '../../../scene/handles/bendRemoval'
import { useHandleState } from '../../../scene/handles/handleStore'
import { pullRefusedSays } from '../../../scene/handles/laterShape'
import { keepsBends, showsBends } from './shownBends'

/**
 * The two commands of a connector's bend points ("remove dots from a line").
 *
 * `edge.clearBends`, "Remove all bend points", takes every bend point that is seen off the selected connectors
 * in one undo step (`showsBends`: a connector that a later phase draws without its bend points keeps them). Their sides and their places along a side stay: that is "Attach ends automatically". It never promises
 * a clean line, so when a connector it changed then runs through a shape and did not before, a toast says the
 * way out. Its chord is Alt+Shift+B.
 *
 * `edge.bend.remove` is Delete and Backspace while a bend point is in hand (handles/handleStore.ts `inHand`):
 * the key then removes that bend point and never the connector. It stands before the edit commands in the
 * registry, so it is heard before "Delete" while it can run, and it is hidden: a command that needs a click on
 * the stage first is not listed in the palette or the cheat sheet.
 *
 * This file imports the handle store and the pure half, never the interaction module.
 */

function selectedConnectors(): EdgeItem[] {
  const { doc } = useDoc.getState()
  return useUI
    .getState()
    .selection.edgeIds.map((id) => doc.edges[id])
    .filter((edge): edge is EdgeItem => !!edge)
}

/** Why "Remove all bend points" cannot run right now, as the palette says it on the greyed row. */
export function whyNotClearBends(): string | undefined {
  const edges = selectedConnectors()
  if (edges.length === 0) return 'Select a connector first'
  if (edges.some(showsBends)) return undefined
  // None shows a bend point. The first that keeps some which the phase shown does not draw says where they are.
  const unseen = edges.find(keepsBends)
  if (unseen) return pullRefusedSays(unseen.id)
  return edges.length === 1 ? 'This connector has no bend points' : 'These connectors have no bend points'
}

/** The connectors that run through a shape, as the check of a diagram finds them. */
function runningThrough(doc: ArchDocument): Set<ID> {
  const found = new Set<ID>()
  for (const finding of checkContent(doc, doc, doc.openDiagramId ?? null)) {
    if (finding.kind === 'through') for (const id of finding.connectors) found.add(id)
  }
  return found
}

/** What the toast says when connectors run through a shape that did not before. */
export function throughToast(count: number, tidyIsThere: boolean): string {
  const first = count === 1 ? '1 connector now runs through a shape.' : `${count} connectors now run through a shape.`
  if (!tidyIsThere) return first
  return `${first} “Tidy the connectors” chooses ${count === 1 ? 'its' : 'their'} sides anew.`
}

/** Takes every bend point that is seen off the selected connectors: one undo step. Their ends stay on their sides. */
export function clearBends(): void {
  const before = useDoc.getState().doc
  const ids = selectedConnectors()
    .filter(showsBends)
    .map((edge) => edge.id)
  if (ids.length === 0) return
  const was = runningThrough(before)
  useDoc.getState().apply((d) => {
    for (const id of ids) delete d.edges[id]?.waypoints
  }, { placesOfStage: true })
  useHandleState.setState({ inHand: null })
  const now = runningThrough(useDoc.getState().doc)
  const fresh = ids.filter((id) => now.has(id) && !was.has(id)).length
  if (fresh > 0) useUI.getState().toast(throughToast(fresh, getCommand('arrange.tidyConnectors') !== undefined))
}

/** Heard before the edit commands: Delete and Backspace remove the bend point in hand, and not the selection. */
export function connectorKeyCommands(): CommandDef[] {
  return [
    {
      id: 'edge.bend.remove',
      title: 'Remove the bend point in hand',
      group: 'Style',
      keys: ['Backspace', 'Delete'],
      hidden: true,
      run: () => {
        removeBendInHand()
      },
      enabled: () => useHandleState.getState().inHand !== null,
      meta: { hint: 'The bend point you last clicked, dragged or made', unavailable: 'Click a bend point first' },
    },
  ]
}

/** After the style commands: "Remove all bend points" stands at the foot of Style in the palette. */
export function connectorHandlingCommands(): CommandDef[] {
  return [
    {
      id: 'edge.clearBends',
      title: 'Remove all bend points',
      group: 'Style',
      keys: ['Alt+Shift+B'],
      keywords: 'dots clear bends waypoints corners straighten reset route again',
      run: clearBends,
      enabled: () => selectedConnectors().some(showsBends),
      meta: { hint: 'Takes its bend points off. Its ends stay on their sides.', unavailable: whyNotClearBends },
    },
  ]
}
