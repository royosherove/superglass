import { glowOf, haloWearers } from '../../look/glow'
import type { HaloIds } from '../../look/glow'
import { haloReadsAsLight } from '../../look/haloLight'
import { backgroundOf } from '../../model/backgroundOf'
import { resolveEdgeColor } from '../../model/colors'
import { visibleEdges, visibleNodes } from '../../model/layers'
import type { ArchDocument, Selection } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { shapeHaloInk, wearsHalo } from './haloOfShape'

/** The parts of a drawing that say which things glow, and in which colour on which canvas. */
type Glowing = Pick<ArchDocument, 'nodes' | 'edges' | 'layers' | 'settings'>

/**
 * Which things of a drawing wear their standing halo: of the shapes and connectors on shown layers whose style
 * says glow and whose colour reads as light on the canvas, the selected first, up to the bound (`haloWearers`).
 */
export function haloWearersOf(doc: ArchDocument, selection: Selection): HaloIds<ReadonlySet<string>> {
  const canvas = backgroundOf(doc)
  const shapes = visibleNodes(doc).filter((node) => wearsHalo(node) && haloReadsAsLight(shapeHaloInk(node, canvas), canvas))
  const connectors = visibleEdges(doc).filter((edge) => glowOf(edge.style) > 0 && haloReadsAsLight(resolveEdgeColor(edge, canvas), canvas))
  return haloWearers(
    { shapes: shapes.map((node) => node.id), connectors: connectors.map((edge) => edge.id) },
    { shapes: new Set(selection.nodeIds), connectors: new Set(selection.edgeIds) },
  )
}

let chosen: { of: Glowing; selection: Selection; worn: HaloIds<ReadonlySet<string>> } | null = null

/**
 * The wearers of the drawing and the selection in hand, chosen once for each change of either: every glowing
 * thing asks here, so a drawing of many glowing things pays one walk for a change and nothing for a frame.
 */
export function haloWearersNow(): HaloIds<ReadonlySet<string>> {
  const { doc } = useDoc.getState()
  const { selection } = useUI.getState()
  const same = chosen !== null && chosen.selection === selection && chosen.of.nodes === doc.nodes && chosen.of.edges === doc.edges && chosen.of.layers === doc.layers && chosen.of.settings === doc.settings
  if (!same) chosen = { of: doc, selection, worn: haloWearersOf(doc, selection) }
  return chosen!.worn
}
