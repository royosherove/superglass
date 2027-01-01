import { Group, Mesh, OrthographicCamera, PerspectiveCamera, Scene } from 'three'
import { describe, expect, it } from 'vitest'
import { MORE_NAMES } from '../scene/stage/sheets/namePlate'
import { TAB } from '../scene/stage/sheets/tabSlide'
import { layerNamesSeen } from './layerNamesSeen'

/** How high the names of layers are in a picture. The stage is made up: a sheet for each layer, with its name on a tab. */

const SIZE = { width: 400, height: 200 }

/** A camera before the sheets, that has 400 x 200 points of them in its frame. */
function ahead(): OrthographicCamera {
  const camera = new OrthographicCamera(-200, 200, 100, -100, 1, 1000)
  camera.position.z = 500
  camera.updateMatrixWorld()
  return camera
}

function stage(...sheets: { id: string; scale?: number; z?: number; tab?: boolean; sheet?: boolean }[]): Scene {
  const scene = new Scene()
  for (const { id, scale = 1, z = 0, tab = true, sheet = true } of sheets) {
    const group = new Group()
    group.visible = sheet
    group.position.z = z
    const name = new Mesh()
    name.name = 'sheet-tab'
    name.userData.layerId = id
    name.visible = tab
    name.scale.setScalar(scale)
    scene.add(group.add(name))
  }
  scene.updateMatrixWorld()
  return scene
}

describe('the names of the layers in a picture', () => {
  it('are told in the order of the layers, as high as the file has them', () => {
    const scene = stage({ id: 'street', scale: 0.5 }, { id: 'yard' })
    const [yard, street] = layerNamesSeen(scene, ahead(), SIZE, ['yard', 'street'])
    expect(yard).toEqual({ id: 'yard', high: expect.closeTo(TAB.fontSize, 3) })
    expect(street).toEqual({ id: 'street', high: expect.closeTo(TAB.fontSize / 2, 3) })
    expect(layerNamesSeen(scene, ahead(), { width: 800, height: 400 }, ['yard'])[0].high).toBeCloseTo(TAB.fontSize * 2, 3)
  })

  it('are smaller the farther their sheets are from the camera', () => {
    const camera = new PerspectiveCamera(40, 2, 1, 5000)
    camera.position.z = 1000
    camera.updateMatrixWorld()
    const [near, far] = layerNamesSeen(stage({ id: 'near' }, { id: 'far', z: -1000 }), camera, SIZE, ['near', 'far'])
    expect(near.high / far.high).toBeCloseTo(2, 3)
  })

  it('are 0 where the frame would cut a name, and where a column says that there are more', () => {
    const scene = stage({ id: 'yard' }, { id: 'street', tab: false })
    expect(layerNamesSeen(scene, ahead(), SIZE, ['yard', 'street', 'roof'])).toEqual([{ id: 'yard', high: expect.any(Number) }, { id: 'street', high: 0 }])
    const more = new Mesh()
    more.name = MORE_NAMES
    scene.add(more)
    expect(layerNamesSeen(scene, ahead(), SIZE, ['yard', 'street', 'roof']).map(({ id, high }) => high > 0 || id)).toEqual([true, 'street', 'roof'])
  })

  it('leave out a layer that the picture does not show, and a sheet out of sight', () => {
    expect(layerNamesSeen(stage({ id: 'yard' }, { id: 'street', sheet: false }), ahead(), SIZE, ['street'])).toEqual([])
  })
})
