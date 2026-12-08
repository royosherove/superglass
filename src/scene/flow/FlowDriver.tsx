import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { flowIsAnimating } from '../../sim/pulse'
import { advanceFlow } from '../../sim/simStore'
import { useUI } from '../../store/uiStore'

/**
 * The simulation's clock. This `useFrame` is the only place the data flow moves forward: by the frame's delta,
 * so an exporter that steps the scene frame by frame gets exactly the motion it asked for.
 *
 * The canvas renders on demand, so while anything is still moving this asks for the next frame; when the flow
 * comes to rest it stops asking and the scene goes back to sleep.
 */
export function FlowDriver() {
  // Priority -2: ahead of the packet buffers (-1) and of everything that reads pulses (0).
  // Negative priorities keep react-three-fiber's own rendering on; only positive ones take it over.
  useFrame((state, delta) => {
    // With the frame loop set to 'never' an exporter is stepping the scene: its delta is exact, not measured.
    advanceFlow(delta, state.frameloop === 'never')
    if (flowIsAnimating()) state.invalidate()
  }, -2)

  // Packets and counters read the layers in focus as they are drawn, not through React: a change of focus
  // changes no scene property of theirs that would ask for a frame by itself.
  const focus = useUI((s) => s.focusLayerIds)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [focus, invalidate])

  return null
}
