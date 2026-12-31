import { keepShown } from '../../commands/context'
import { getCommand, shortcutLabel } from '../../commands/registry'
import { layerById } from '../../model/layers'
import type { ID } from '../../model/types'
import { isLayerUnrevealed } from '../../scene/layerDive'
import { nodeUnderFloor } from '../../scene/stage/sheets/floorView'
import { cutNow } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { isNodeShown } from '../../store/selectors'
import { shapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { outOfReach } from '../connectTo/outOfReach'
import { aboveCutMessage } from '../layers/layerMath'
import { toggleLayerVisible } from '../layers/layerOps'
import { shapeName } from '../wrap/words'

/**
 * THE ONE DOOR "a press shows a shape that is not shown, and says so": for a press on a neighbour in a shape's
 * card (./hop.ts) and for a click on a connector that fades into a layer that is not shown. It works out what
 * it will do BEFORE anything changes (`planShowing`, pure): all of its steps or none. Its sentences stand here
 * and nowhere else.
 */

/** What the door asks of the drawing and the interface before it does anything. */
export interface ShowFacts {
  /** What the shape is called. */
  name: string
  /** What its layer is called; empty where the layer has no name. */
  layer: string
  /** The layer that "Show this layer and those beneath" stands at, where the shape's layer is above it; null where no cut takes it away. */
  aboveCut: string | null
  /** The layers that stand beside the layer of that cut and show, by their names. */
  cutMates?: readonly string[]
  /** Its layer's eye is closed. */
  eyeClosed: boolean
  /** Some layers are in focus ("Focus on this layer", "Focus on the ticked layers"): a layer shown by hand ends that. */
  focus: boolean
  /** "Show only" left the shape out. */
  leftOut: boolean
  /** Its layer waits for the zoom, or lies under a solid layer: no step of the door brings it onto the stage. */
  outOfSight: boolean
  /** The key that takes a step back, as a person reads it; absent where it has none. */
  undo?: string
  /** What brings back the layers a focus hid, as a person reads it: the command's own title, with its key where it has one. */
  showAll: string
}

/** What the door will do, and what the app says of it. */
export type Showing =
  | { shows: false; says: string }
  | {
      shows: true
      /** Its layer's eye is opened: an edit, one undo step. */
      opensEye: boolean
      /** The shape joins what "show only" shows. */
      joinsShown: boolean
      says: string
    }

/** What the door says where it opened a layer's eye: which layer, for which shape, and how the picture from before comes back. */
function eyeSentence({ name, layer, focus, undo, showAll }: ShowFacts): string {
  const shown = `${layer ? `The layer ${layer}` : 'Its layer'} is shown again, to show ${name}.`
  if (focus) return `${shown} ${showAll} brings back the rest.`
  return undo ? `${shown} ${undo} hides it again.` : shown
}

/**
 * What a press does for a shape that is not on the stage, asked in this order. ABOVE "Show this layer and those
 * beneath" (also where the layer's eye is closed too): nothing, and the Layers pane's own sentence: the cut is a
 * way of looking that no undo knows. WHERE NO STEP SHOWS IT: nothing, and why. ELSE its layer's eye is opened
 * where it is closed, and the shape joins what "show only" shows where that left it out: both where both keep
 * it away, with the eye's sentence.
 */
export function planShowing(facts: ShowFacts): Showing {
  if (facts.aboveCut !== null) return { shows: false, says: aboveCutMessage(facts.layer, facts.aboveCut, facts.cutMates) }
  if (facts.outOfSight || !(facts.eyeClosed || facts.leftOut)) return { shows: false, says: `${outOfReach('away', facts.name, facts.layer).why}.` }
  return { shows: true, opensEye: facts.eyeClosed, joinsShown: facts.leftOut, says: facts.eyeClosed ? eyeSentence(facts) : `${facts.name} is shown again.` }
}

/** A command as a sentence names it: its own title in quotes, with its key where it has one. */
function named(commandId: string): string {
  const key = shortcutLabel(commandId)
  return `“${getCommand(commandId)?.title}”${key ? ` (${key})` : ''}`
}

/** The door's facts for a shape of the open diagram, as the drawing and the interface stand now; null for a shape that is gone. */
function showFactsOf(id: ID): (ShowFacts & { layerId: ID }) | null {
  const { doc } = useDoc.getState()
  const node = doc.nodes[id]
  const layer = node && layerById(doc, node.layerId)
  if (!node || !layer) return null
  const cut = cutNow()
  const aboveCut = cut?.above.includes(layer.id) ? cut.name : null
  return {
    layerId: layer.id,
    name: shapeName(shapeOnStage(doc, node)),
    layer: layer.name.trim(),
    aboveCut,
    cutMates: cut?.mates,
    eyeClosed: !layer.visible,
    focus: useUI.getState().soloRestore !== null,
    leftOut: !isNodeShown(id),
    outOfSight: (aboveCut === null && isLayerUnrevealed(layer.id)) || nodeUnderFloor(doc, node),
    undo: shortcutLabel('edit.undo'),
    showAll: named('layer.showAll'),
  }
}

/**
 * Whether a press WOULD show a shape that is not on the stage, as the drawing and the interface stand now: the
 * door's plan, worked out and not carried out. A tile says in its name what a press will do before anyone
 * presses. False for a shape that is gone.
 */
export function wouldShow(id: ID): boolean {
  const facts = showFactsOf(id)
  return facts !== null && planShowing(facts).shows
}

/**
 * Shows a shape that is not on the stage where one step shows it, and says what it did; where none does, it
 * says why and changes nothing. The eye is opened by the eye's own door (`toggleLayerVisible`: an edit, one undo
 * step, which ends a focus as a click on an eye does).
 * @returns whether the shape is on the stage now
 */
export function showShape(id: ID): boolean {
  const facts = showFactsOf(id)
  if (!facts) return false
  const plan = planShowing(facts)
  if (plan.shows) {
    if (plan.opensEye) toggleLayerVisible(facts.layerId)
    if (plan.joinsShown) keepShown([id])
  }
  useUI.getState().toast(plan.says)
  return plan.shows
}
