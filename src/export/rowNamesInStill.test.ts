import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { bakeryStack } from '../model/testing/bakeryStack'
import { useDoc } from '../store/docStore'
import { withShapesOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'
import { keepLayerNames } from '../scene/stage/sheets/nameTabs'
import { namesOfRows } from '../scene/stage/bounds'
import { ROW_NAME, rowNameGrowth, rowNamesBox } from '../scene/stage/sheets/rowNames'
import { stagePoints, stillFit } from './capture'

/** What a picture and a clip of the flat view count of the names of the layers, where that view lays the layers apart. */

const STAGE = { width: 400, height: 300 }

/** A camera that looks straight down at the page, with so many pixels to a world unit. */
function fromAbove(zoom: number): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 1, 10000)
  camera.position.set(0, 5000, 500)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 500)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

function drawing(apart = true) {
  const doc = bakeryStack(apart)
  doc.layers[1].name = 'The bakehouse behind the shop'
  useDoc.getState().setDocument(doc)
  useUI.setState({ viewMode: '2d', shownNodeIds: null })
}

/** Where the left edge of the names lands in the fitted picture, that many times as wide as the stage (-1 is the edge of it), and how high their letters are in it, in its pixels. */
function namesIn(camera: THREE.OrthographicCamera, times: number): { left: number; letters: number } {
  const { names, left } = namesOfRows(withShapesOnStage(useDoc.getState().doc))!
  const { zoom, x } = stillFit(camera, STAGE, 0, undefined, false, STAGE.width * times)!
  const pixels = camera.zoom * zoom * times
  const growth = rowNameGrowth(names, pixels)
  const { minX } = rowNamesBox(names, left, growth)!
  return { left: new THREE.Vector3(minX, 0, 500).project(camera).x * zoom + x, letters: ROW_NAME.fontSize * growth * pixels }
}

afterEach(() => {
  keepLayerNames(true)
  useUI.setState({ viewMode: '3d', shownNodeIds: null })
  useDoc.getState().setDocument(createDocument())
})

describe('the names beside the rows, in a picture of the flat view', () => {
  it.each([0.1, 0.3, 1.5])('are whole in a still of everything and large enough to read in it, taken where a unit covers %s pixels', (zoom) => {
    drawing()
    for (const times of [1, 2, 6]) {
      const { left, letters } = namesIn(fromAbove(zoom), times)
      expect(left).toBeGreaterThan(-1)
      expect(letters).toBeGreaterThan(11.9)
    }
    // In a large picture they are as large beside the shapes as they are in the drawing, and no larger.
    expect(namesIn(fromAbove(zoom), 6).letters).toBeLessThan(ROW_NAME.fontSize * 2)
  })

  it('take no room where they are left out, with some shapes shown alone, and where the layers lie over one another', () => {
    const camera = fromAbove(0.3)
    drawing()
    const named = stillFit(camera, STAGE)
    keepLayerNames(false)
    const bare = stillFit(camera, STAGE)
    expect(bare).not.toEqual(named)
    keepLayerNames(true)
    useUI.setState({ shownNodeIds: ['Shop1', 'Shop2'] })
    const alone = stillFit(camera, STAGE)
    keepLayerNames(false)
    expect(stillFit(camera, STAGE)).toEqual(alone)
    keepLayerNames(true)
    drawing(false)
    const over = stillFit(camera, STAGE)
    keepLayerNames(false)
    expect(stillFit(camera, STAGE)).toEqual(over)
  })

  it('are counted for a clip as well', () => {
    drawing()
    const camera = fromAbove(0.3)
    const least = (points: THREE.Vector3[]) => Math.min(...points.map(({ x }) => x))
    expect(least(stagePoints({ camera, stage: STAGE }))).toBeLessThan(least(stagePoints()) - 200)
  })
})
