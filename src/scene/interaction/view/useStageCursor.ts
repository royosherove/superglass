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
  const panHeld = useUI((s) => s.panHeld)
  const gesture = useUI((s) => s.gesture)
  const hovering = useUI((s) => s.hoveredNodeId !== null || s.hoveredEdgeId !== null)
  const pressed = useVisuals((s) => s.stagePressed)
  const overDot = useVisuals((s) => s.hotDot !== null)
  const overEnd = useVisuals((s) => s.hotEnd !== null)
  const onWork = useVisuals((s) => s.onWork)
  const pull = useVisuals((s) => s.pullCursor)
  const cursor = cursorFor({ exporting, tool, panHeld, gesture, hovering, pressed, overDot, overEnd, onWork, pull })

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
