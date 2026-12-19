import { useLoopsAlone } from '../sim/loopsPlay'
import { useUI } from '../store/uiStore'
import { FlowCounters } from './flow/FlowCounters'
import { FlowDriver } from './flow/FlowDriver'
import { PacketCloud } from './flow/PacketCloud'

/**
 * The data flow in the scene: the clock that advances the simulation, the packets riding the connectors and
 * the per-shape counters. (Shapes pulse as data arrives too: they read `nodePulse` themselves.)
 *
 * All of it belongs to the Basic interface. In AI factory it stands down (docs/design/ai-factory-core.md, 1.5):
 * nothing is mounted, so no packet and no counter is drawn and nothing steps the packet engine. The run the
 * engine holds is kept as it was paused when Basic was left (`sim/simStore.ts`); when Basic comes back, the
 * packets are drawn again where they stood.
 *
 * While the flows of a drawing play alone in AI factory (`sim/loopsPlay.ts`) the clock and the packets are
 * mounted there too. The counters stay Basic's: a shape of AI factory says its own numbers.
 */
export function PacketsView() {
  const basic = useUI((s) => s.appMode === 'basic')
  const flowsAlone = useLoopsAlone((s) => s.flows)
  if (!basic && !flowsAlone) return null
  return (
    <>
      <FlowDriver />
      <PacketCloud />
      {basic && <FlowCounters />}
    </>
  )
}
