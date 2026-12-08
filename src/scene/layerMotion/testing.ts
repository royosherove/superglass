import { planSend } from '../../commands/layerSend'
import type { ID } from '../../model/types'
import { getDoc } from '../../store/docStore'
import { useLayerCarry } from '../layerCarry/carry'

/**
 * For the tests of whoever hears the carry of a shape along the stack (./follow.ts): a carry of this shape,
 * bound this many layers up the stack, is in hand and is let go. As the carry does it itself
 * (scene/layerCarry/carry.ts), its store is cleared BEFORE the shapes are sent: the test sends them next, in
 * the same task. Past the top of the stack the carry showed the dashed outline of a layer to be.
 */
export function letGoOfACarry(nodeId: ID, steps: number): void {
  const plan = planSend(getDoc(), [nodeId], steps, [nodeId], false)
  if (!plan) throw new Error(`a carry of "${nodeId}" ${steps} layers up has no plan`)
  useLayerCarry.setState({ carry: { nodeId, plan, wordsAt: { x: 0, y: 0, z: 0 } } })
  useLayerCarry.setState({ carry: null })
}
