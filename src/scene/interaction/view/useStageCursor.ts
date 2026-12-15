import { useEffect } from 'react'
import { useUI } from '../../../store/uiStore'
import { cursorFor } from '../cursor'
import { stageElement } from '../stage'
import { useVisuals } from '../visuals'

/**
 * Keeps the stage element's cursor in step with the tool, the gesture and what is under the pointer.
 * Must be called after the controller has been attached (it is what knows the stage element).
 */
export function useStageCursor(): void {
  const exporting = useUI((s) => s.exporting)
  const tool = useUI((s) => s.tool)
  const gesture = useUI((s) => s.gesture)
  const hovering = useUI((s) => s.hoveredNodeId !== null || s.hoveredEdgeId !== null)
  const pressed = useVisuals((s) => s.stagePressed)
  const overDot = useVisuals((s) => s.hotDot !== null)
  const overEnd = useVisuals((s) => s.hotEnd !== null)
  // The line of a loop that a click would pick is pointed at as a connector is.
  const overLoop = useVisuals((s) => s.litHomeLoopId !== null)
  const onWork = useVisuals((s) => s.onWork)
  const pull = useVisuals((s) => s.pullCursor)
  const cursor = cursorFor({ exporting, tool, gesture, hovering: hovering || overLoop, pressed, overDot, overEnd, onWork, pull })

  useEffect(() => {
    stageElement()?.style.setProperty('cursor', cursor)
  }, [cursor])

  useEffect(() => {
    const stage = stageElement()
    return () => {
      stage?.style.removeProperty('cursor')
    }
  }, [])
}
