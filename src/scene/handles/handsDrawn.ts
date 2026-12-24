import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useUI } from '../../store/uiStore'
import { IDLE, useHandleState } from './handleStore'
import type { HandleState } from './handleStore'

/**
 * The store of handles as the handles that are drawn read it: at work what the person has in hand; in the film
 * of a recording that asked to show the tools of the canvas the store at rest. A film draws what a recording
 * holds, and it holds no handle in a drag, no carried end and no bend point in hand.
 */
export function useHandsDrawn<T>(read: (hands: HandleState) => T): T {
  const filmed = useUI(canvasToolsFilmed)
  return useHandleState((hands) => read(filmed ? IDLE : hands))
}
