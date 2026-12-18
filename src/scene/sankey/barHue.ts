import { shapeOutOfLook } from '../../look/palette'
import type { ArchDocument, NodeItem } from '../../model/types'

/**
 * The colour of a bar of a Sankey as it was drawn: its fill, taken out of the look that the whole drawing is
 * in. A look stores a fill of its own in a bar (Neon a near black one, with the hue in its line); the bands,
 * the words of the bar and the dots that leave it in a run are drawn from the hue, so they read as the bar's
 * under every look.
 */
export const barHue = (doc: Pick<ArchDocument, 'settings'>, bar: NodeItem): string => shapeOutOfLook(bar, doc.settings).style.fill
