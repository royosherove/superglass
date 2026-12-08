import { create } from 'zustand'
import type { Selection } from '../../model/types'
import { useUI } from '../../store/uiStore'

/**
 * "Keep proportions" (`Geometry`, shapeBodies.tsx) is one switch for the page, whichever view shows it: not the
 * document's and in no file. It is on when the page loads and on again with each new selection, as it was when the
 * switch was the section's own: switched off for one shape, it is not found off for the next.
 */
export const useKeepProportions = create(() => true)

const told = ({ nodeIds, edgeIds }: Selection): string => `${nodeIds.join(' ')}|${edgeIds.join(' ')}`

useUI.subscribe((now, before) => {
  if (now.selection !== before.selection && told(now.selection) !== told(before.selection)) useKeepProportions.setState(true, true)
})
