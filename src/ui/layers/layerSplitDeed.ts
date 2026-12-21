import { toast } from '../../commands/context'
import { shortcutLabel } from '../../commands/registry'
import { layerById } from '../../model/layers'
import { planLayerSplit } from '../../model/layerSplit'
import type { LayerSplit, LayerSplitRefused } from '../../model/layerSplit'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { runOr } from '../rail/run'
import { splitGoesLine, splitMessage } from './layerMath'
import { activateLayer } from './layerOps'

/**
 * "Split layer": the selected shapes of a layer go to a new layer beside it, at the same height. One
 * implementation behind the row of a layer's menu and the command (`layer.split` of commands/defs/layers.ts).
 */

/** What the row and the command are called. */
export const SPLIT_LAYER = 'Split layer'

/** What a split of the layer would do with the shapes that are selected now, or why it cannot be done. */
function splitPlanned(id: ID): LayerSplit | LayerSplitRefused {
  return planLayerSplit(useDoc.getState().doc, id, useUI.getState().selection.nodeIds)
}

/** Why the layer (the active one unless another is named) cannot be split, or null where it can. */
export function splitRefusalFor(id: ID = useUI.getState().activeLayerId): string | null {
  const plan = splitPlanned(id)
  return 'refusal' in plan ? plan.refusal : null
}

/** The line under the row of a layer's menu: what would go to the new layer, or, `refused`, why the layer cannot be split. */
export function splitRowSays(id: ID): { line: string; refused: boolean } {
  const plan = splitPlanned(id)
  return 'refusal' in plan ? { line: plan.refusal, refused: true } : { line: splitGoesLine(plan.goes.length, plan.locked), refused: false }
}

/**
 * Splits a layer (the active one unless another is named), in one undo step. The new layer is the one being
 * worked on afterwards, the shapes that went stay selected, and a toast says what went where and that it can be
 * undone.
 */
export function splitLayerNow(id: ID = useUI.getState().activeLayerId): void {
  const plan = splitPlanned(id)
  const from = layerById(useDoc.getState().doc, id)
  if ('refusal' in plan || !from) return
  const half = useDoc.getState().splitLayer(id, useUI.getState().selection.nodeIds)
  if (!half) return
  activateLayer(half)
  toast(splitMessage(plan.goes.length, plan.name, from, plan.locked, shortcutLabel('edit.undo')))
}

/**
 * "Split layer" in a row's menu. The command works on the active layer, so the row becomes that first, as for
 * every action of a row that has a command (./layerOps).
 */
export function splitFrom(id: ID): void {
  if (splitRefusalFor(id)) return
  activateLayer(id)
  runOr('layer.split', () => splitLayerNow(id))
}
