import { afterEach, describe, expect, it } from 'vitest'
import { framedPoints } from '../export/capture'
import { sheetRect } from '../model/geometry'
import { layerElevation } from '../model/layers'
import type { ArchDocument } from '../model/types'
import { clipVolume, fitBox, TAB_REACH } from '../scene/stage/bounds'
import { layerSheet, stackSheet } from '../scene/stage/sheets/sheetBox'
import { fitSheetsToOwnShapes } from '../scene/stage/sheets/sheetFit'
import { loadSample, SAMPLES } from './index'

/**
 * The layer sheets of every example of the registry, both ways a person can have them (Settings, "Look"): each
 * sheet around the shapes of its own layer, as the app opens, and every sheet as large as the whole drawing.
 */

afterEach(() => fitSheetsToOwnShapes(true))

/** The least and the most of some points along each axis. */
function spanOf(points: ReadonlyArray<{ x: number; y: number; z: number }>) {
  const along = (axis: 'x' | 'y' | 'z') => [Math.min(...points.map((point) => point[axis])), Math.max(...points.map((point) => point[axis]))]
  return { x: along('x'), y: along('y'), z: along('z') }
}

/** What a view of the stack in 3D is reckoned from: the fit, the clip of the camera and the points a picture frames. */
const viewOf = (doc: ArchDocument) => ({ fit: fitBox(doc, undefined, true), clip: clipVolume(doc), picture: spanOf(framedPoints(doc, true)) })

describe('the layer sheets of every example', () => {
  it('with every sheet as large as the whole drawing: each layer has the one sheet around all the shapes, and the fit, the clip of the camera and the frame of a picture reach around that one sheet', () => {
    fitSheetsToOwnShapes(false)
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const one = sheetRect(doc)
      for (const layer of doc.layers) expect(layerSheet(doc, layer.id), `${id}, ${layer.name}`).toEqual(one)
      expect(stackSheet(doc), id).toEqual(one)
      const shown = doc.layers.filter((layer) => layer.visible)
      if (shown.length === 0 || !doc.settings.showLayerPlanes) continue
      const { fit, clip, picture } = viewOf(doc)
      expect([fit.min.x <= one.minX, fit.max.x >= one.maxX, fit.min.z <= one.minZ, fit.max.z >= one.maxZ + TAB_REACH], `${id}: the fit`).toEqual([true, true, true, true])
      const clipped = spanOf(clip.corners)
      expect([clipped.x[0] <= one.minX - TAB_REACH, clipped.x[1] >= one.maxX + TAB_REACH, clipped.z[0] <= one.minZ - TAB_REACH, clipped.z[1] >= one.maxZ + TAB_REACH], `${id}: the clip`).toEqual([true, true, true, true])
      const corners = framedPoints(doc, true)
      for (const layer of shown) {
        const y = layerElevation(doc, layer.id)
        for (const [x, z] of [[one.minX, one.minZ], [one.minX, one.maxZ], [one.maxX, one.minZ], [one.maxX, one.maxZ]]) {
          expect(corners.some((point) => point.x === x && point.y === y && point.z === z), `${id}, ${layer.name}: a corner of its sheet in the picture`).toBe(true)
        }
      }
      expect([picture.x[0] <= one.minX, picture.x[1] >= one.maxX], `${id}: the picture`).toEqual([true, true])
    }
  })

  it('with each sheet around its own shapes: an example whose sheets all lie inside the one sheet around all its shapes is fitted and clipped as with that one sheet, to the number, and its picture is framed within the frame of that sheet', () => {
    const reachPast: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const own = { stack: stackSheet(doc), ...viewOf(doc) }
      fitSheetsToOwnShapes(false)
      const whole = viewOf(doc)
      fitSheetsToOwnShapes(true)
      if (JSON.stringify(own.stack) !== JSON.stringify(sheetRect(doc))) {
        reachPast.push(id)
        continue
      }
      expect(own.fit, `${id}: the fit`).toEqual(whole.fit)
      expect(own.clip, `${id}: the clip`).toEqual(whole.clip)
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(own.picture[axis][0], `${id}: the picture, ${axis}`).toBeGreaterThanOrEqual(whole.picture[axis][0])
        expect(own.picture[axis][1], `${id}: the picture, ${axis}`).toBeLessThanOrEqual(whole.picture[axis][1])
      }
    }
    // The examples in which a least sheet reaches past the one sheet: their stack is the larger box, and they are fitted to it.
    // The tokens of an agent run hold one column of slim bars on each layer: the least sheet of a layer is wider than its column.
    expect(reachPast).toEqual(['agent-run-tokens'])
  })
})
