import type { Camera } from 'three'
import { Vector3 } from 'three'
import { layerElevation } from '../../model/layers'
import { onSheet } from '../../model/sheetPlace'
import type { ArchDocument } from '../../model/types'
import { GHOST_THRESHOLD, layerPresence } from '../layerDive'
import { layerRimOf, layerSheet } from '../stage/sheets/sheetBox'
import type { NameStage } from './nameRules'

const looking = new Vector3()

/**
 * The sheets of the layers as this camera sees them, for the titles of zones (`NameStage.sheets`). `groundAt`: the
 * point of the drawing at a height that is seen at a point of the stage. Undefined where fewer than two sheets are
 * drawn: then none lies beside or over another.
 */
export function sheetsSeen(doc: ArchDocument, camera: Camera, groundAt: (x: number, y: number, height: number) => { x: number; z: number } | null): NameStage['sheets'] {
  if (!doc.settings.showLayerPlanes) return undefined
  const drawn = doc.layers.filter((layer) => layer.visible && layerPresence(layer.id) >= GHOST_THRESHOLD)
  if (drawn.length < 2) return undefined
  const fromAbove = camera.getWorldDirection(looking).y < 0
  // The nearest to the eye first.
  const sheets = drawn
    .map((layer) => ({ id: layer.id, height: layerElevation(doc, layer.id), rect: layerSheet(doc, layer.id), rim: layerRimOf(doc, layer) }))
    .sort((a, b) => (fromAbove ? b.height - a.height : a.height - b.height))
  return {
    at: (x, y) =>
      sheets.find((sheet) => {
        const ground = groundAt(x, y, sheet.height)
        return ground !== null && onSheet(sheet, ground.x, ground.z)
      })?.id ?? null,
    of: (id) => doc.nodes[id]?.layerId,
  }
}
