import type { EdgeItem } from '../../../model/types'
import { bentDrawing } from '../../../scene/handles/bendRemoval'
import { bendsAsideOf, pullRefusedSays } from '../../../scene/handles/laterShape'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/*
 * The bend points of a connector that a person sees. While a phase is shown that draws the shape at one of its
 * ends elsewhere, the stage draws the connector on the route that is worked out and the file keeps its bend
 * points (scene/handles/laterShape.ts). "Remove all bend points" is of the bend points that are seen: whoever
 * offers it and whoever runs it asks here, and the status line asks here why the selected line shows none.
 */

/** True where the file has bend points for that connector in this view, seen or not: the flat view that lays the layers apart has some of its own for a connector between two of them. */
export function keepsBends(edge: EdgeItem): boolean {
  return (bentDrawing().edges[edge.id]?.waypoints?.length ?? 0) > 0
}

/** THE ONE ANSWER to whether "Remove all bend points" has something to take from a connector: the file has bend points for this view and the stage draws the line through them. */
export function showsBends(edge: EdgeItem): boolean {
  return keepsBends(edge) && bendsAsideOf(edge.id) === undefined
}

/** An answer for a component, asked again whenever the drawing changes and whenever a phase is pressed: the component is drawn anew only where the answer differs. */
function useAsked<Answer>(ask: () => Answer): Answer {
  useUI(ask)
  return useDoc(ask)
}

/** True while one of those connectors shows bend points (`showsBends`), for a component. */
export function useShowBends(edges: readonly EdgeItem[]): boolean {
  return useAsked(() => edges.some(showsBends))
}

/**
 * Why the selected line shows no bend point, for the status line: the sentence that a pull on it says, while
 * that connector alone is selected and the stage draws it without the bend points of the file. Null otherwise.
 */
export function useBendsAsideVoice(): string | null {
  return useAsked(() => {
    const { nodeIds, edgeIds } = useUI.getState().selection
    return nodeIds.length === 0 && edgeIds.length === 1 ? (pullRefusedSays(edgeIds[0]) ?? null) : null
  })
}
