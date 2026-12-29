import { takesLoop } from '../../scene/interaction/create'
import { useVisuals } from '../../scene/interaction/visuals'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'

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

/**
 * The name that the stage draws on the zone that the connection being drawn would end on if it were let go now;
 * undefined over a shape that is no zone, over empty space and while no connection is drawn.
 */
export function useZoneAimedAt(): string | undefined {
  const targetId = useVisuals((s) => s.connection?.targetId)
  return usePartOnStage((drawn) => {
    const target = targetId ? drawn.nodes[targetId] : undefined
    return target?.kind === 'zone' ? target.label : undefined
  })
}
