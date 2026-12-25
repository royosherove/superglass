import { quoted } from '../api/labelSaid'
import { DID, named, RAISE_VERBS, refusedBecause } from '../api/view'
import { PUT_ALL_LAYERS_BACK, stepLayer } from '../commands/defs/layerRaise'
import { commandUnavailable } from '../commands/meta'
import { runCommand } from '../commands/registry'
import { roomThatShows } from '../model/layerRoom'
import { useDoc } from '../store/docStore'
import { hiddenByPerson, useUI } from '../store/uiStore'
import { raisedOf } from '../ui/chrome/statusText'
import { heldNow } from './doneAtOnce'

/*
 * A `raiseLayer` action on the page: one layer of the drawing on the stage goes up a step or comes down a step,
 * or every layer is put back, each by the road of the person's own command. It is a way of looking: nothing is
 * written into the drawing, the layer in hand stays, and the answer is always a sentence that says where the
 * layer stands then, or why nothing was done. A list that holds one is judged as it arrives and again as the
 * action is obeyed (./doneAtOnce.ts): it is done at once or not at all.
 */

/** What the action answers of its own; where a layer stands and why it stays are the words of the commands. */
export const RAISE_SAID = {
  lieTogether: refusedBecause('The layers lie together on this page (a Spread of 0), so no room would show under a raised layer, and a raise writes nothing into the drawing. The operation "setSettings" spreads them apart ("layerSpacing").'),
  cameDown: (count: number): string => `${count} raised ${count === 1 ? 'layer' : 'layers'} came down`,
  hiddenHere: 'the layer itself is hidden on this page',
  hiddenByDrawing: 'the drawing itself hides the layer',
  back: (names: readonly string[]): string => `${named(names.map((name) => quoted(name)))} ${names.length === 1 ? 'is' : 'are'} back on the screen`,
} as const

/** The clause for a stepped layer that does not show: the drawing hides it, or else this page does. None for a layer that shows. */
function hiddenSaid(layer: string): string[] {
  if (useDoc.getState().doc.layers.find((one) => one.id === layer)?.visible === false) return [RAISE_SAID.hiddenByDrawing]
  return useUI.getState().asideLayerIds.includes(layer) ? [RAISE_SAID.hiddenHere] : []
}

/** One step for the layer that the action names; false for a layer that is none of the drawing on the stage. */
function step(layer: unknown, direction: 1 | -1): string | false {
  if (typeof layer !== 'string') return false
  const stepped = stepLayer(layer, direction, false)
  if (stepped === null) return false
  if (stepped.came === 'stepped') return [DID.done, stepped.says, ...hiddenSaid(layer)].join('; ')
  if (stepped.came === 'lieTogether') return RAISE_SAID.lieTogether
  return stepped.came === 'atItsPlace' ? `${DID.nothing}; ${stepped.why}` : refusedBecause(stepped.why)
}

/**
 * Every raised layer comes down and every layer hidden on this page is back, by the command of the person. The
 * answer counts the layers that came down and names the ones that are back; `theirsSaid` says the ones that the
 * person had hidden themselves, in the words of the action that shows everything again.
 */
function putAllBack(theirsSaid: (names: readonly string[]) => string[]): string | false {
  const { doc } = useDoc.getState()
  const raised = raisedOf(doc.layers, roomThatShows(doc)).length
  const ui = useUI.getState()
  const theirs = new Set(hiddenByPerson(ui))
  const back = doc.layers.filter((layer) => ui.asideLayerIds.includes(layer.id))
  const namesOf = (byPerson: boolean): string[] => back.filter((layer) => theirs.has(layer.id) === byPerson).map((layer) => layer.name)
  if (!runCommand(PUT_ALL_LAYERS_BACK)) {
    const why = commandUnavailable(PUT_ALL_LAYERS_BACK)
    return why === undefined ? false : `${DID.nothing}; ${why}`
  }
  return [DID.done, ...(raised > 0 ? [RAISE_SAID.cameDown(raised)] : []), ...(namesOf(false).length > 0 ? [RAISE_SAID.back(namesOf(false))] : []), ...theirsSaid(namesOf(true))].join('; ')
}

/**
 * Obeys a `raiseLayer` action, judged again here because it came over the network: false for a verb that is
 * none of the three, and for a layer that the drawing on the stage does not have. Where the hand of the person
 * is busy at this moment, or a window stands, nothing is done and the answer says so.
 */
export function applyRaise(a: Record<string, unknown>, theirsSaid: (names: readonly string[]) => string[]): string | false {
  const verb = RAISE_VERBS.find((id) => id === a.do)
  if (verb === undefined) return false
  const held = heldNow()
  if (held !== null) return held
  if (verb === 'putAllBack') return a.layer === undefined ? putAllBack(theirsSaid) : false
  return step(a.layer, verb === 'raise' ? 1 : -1)
}
