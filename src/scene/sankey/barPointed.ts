import type { SankeyLaid } from '../../geometry/sankeyLaid'
import type { ID } from '../../model/types'
import { shapeDrawnHovered } from '../../store/canvasToolsHidden'
import { useUI } from '../../store/uiStore'

/** The bar of this Sankey that the canvas draws as under the pointer now, or null: in a capture never the one that the person points at. */
export function useBarPointed(laid: SankeyLaid | undefined): ID | null {
  return useUI((s) => laid?.bars.find((bar) => shapeDrawnHovered(s, bar.id))?.id ?? null)
}
