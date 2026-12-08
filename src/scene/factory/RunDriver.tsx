import { useFrame, useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { advancePlayback, playbackIsAnimating } from '../../factory/stage'
import { useUI } from '../../store/uiStore'

/**
 * The playback's clock (docs/design/ai-factory-core.md, 5.1 and 5.2). This `useFrame` is the only place the
 * playhead of a run moves forward: by the frame's delta, so an exporter that steps the scene frame by frame
 * gets exactly the motion it asked for.
 *
 * The canvas renders on demand, so while the run plays, a step glides or a pulse fades this asks for the next
 * frame; when the playback comes to rest it stops asking and the scene goes back to sleep.
 */
export function RunDriver() {
  // Priority -2, like the flow's driver: ahead of the buffers of the work (-1) and of everything that reads
  // the looks of shapes and connectors (0). Negative priorities keep react-three-fiber's own rendering on.
  useFrame((state, delta) => {
    // With the frame loop set to 'never' an exporter is stepping the scene: its delta is exact, not measured.
    advancePlayback(delta, state.frameloop === 'never')
    if (playbackIsAnimating()) state.invalidate()
  }, -2)

  // The work, what shapes show and the tags on connectors read these as they are drawn, not through React: a
  // change of them changes no scene property of theirs that would ask for a frame by itself. The lens, the
  // view, presenting, the selection and the shape under the pointer decide where a line and a tag show (6.3).
  const focus = useUI((s) => s.focusLayerIds)
  const shown = useUI((s) => s.shownNodeIds)
  const lens = useUI((s) => s.lens)
  const view = useUI((s) => s.factoryView)
  const exporting = useUI((s) => s.exporting)
  const presenting = useUI((s) => s.presenting)
  const selection = useUI((s) => s.selection)
  const pointedAt = useUI((s) => s.hoveredNodeId)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    invalidate()
  }, [focus, shown, lens, view, exporting, presenting, selection, pointedAt, invalidate])

  return null
}
