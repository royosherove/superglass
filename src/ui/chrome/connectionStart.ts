import { takesLoop } from '../../scene/interaction/create'
import { useVisuals } from '../../scene/interaction/visuals'
import { useDoc } from '../../store/docStore'

/**
 * Whether the shape a connection starts from can be connected to itself, while one is drawn: from its first press
 * until it ends, which for the Connect tool is the wait for the second click too. A zone cannot (`takesLoop`), and
 * the Connect tool's hint then promises no loop. Undefined while no connection is drawn, or its shape is gone.
 */
export function useFirstTakesLoop(): boolean | undefined {
  const firstId = useVisuals((s) => s.connection?.sourceId)
  return useDoc((s) => {
    const first = firstId === undefined ? undefined : s.doc.nodes[firstId]
    return first && takesLoop(first)
  })
}
