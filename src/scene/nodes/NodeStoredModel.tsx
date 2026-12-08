import type { NodeItem } from '../../model/types'
import { NodeModel } from './NodeModel'
import type { NodeModelProps } from './NodeModel'
import { plateSays, useStageModel } from './stageModels'

/**
 * The body of a shape that names a stored 3D model: the model once the stage has it in hand, and until then, or
 * where it cannot be drawn, its plate, which says why where there is something to say.
 */
export function NodeStoredModel({ node, ...drawn }: { node: NodeItem } & Omit<NodeModelProps, 'parts' | 'model' | 'says'>) {
  const shown = useStageModel(node)
  return <NodeModel {...drawn} parts={null} model={shown?.state === 'here' ? shown : null} says={shown ? plateSays(shown) : undefined} />
}
