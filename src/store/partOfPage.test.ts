import { beforeEach, describe, expect, it } from 'vitest'
import { bakeryStack } from '../model/testing/bakeryStack'
import { apartOnStage, downOnStage } from './apartOnStage'
import { useDoc } from './docStore'
import { layerOfPlace, placeInFile, takeLayerOfPlace } from './partOfPage'
import { useUI } from './uiStore'

const store = () => useDoc.getState()
/** The place of the page where the view draws the first shape of a layer. */
const shownAt = (layer: string) => apartOnStage(store().doc).nodes[`${layer}1`].position

beforeEach(() => {
  useUI.setState({ viewMode: '2d', activeLayerId: 'Kitchen' })
  store().setDocument(bakeryStack())
  useUI.setState({ activeLayerId: 'Kitchen' })
})

describe('the layer that a place of the page belongs to', () => {
  it('is the one whose part it lies in, whichever is in hand, and beside its shapes too', () => {
    for (const { id } of store().doc.layers) {
      const at = shownAt(id)
      expect([layerOfPlace(at), layerOfPlace({ x: at.x + 5000, z: at.z })]).toEqual([id, id])
    }
  })

  it('is the nearer one between two parts, the first above them all and the last below them all', () => {
    const { layers } = store().doc
    const [top, second] = [layers[layers.length - 1].id, layers[layers.length - 2].id]
    const bottoms = Object.values(apartOnStage(store().doc).nodes).filter((shape) => shape.layerId === top).map((shape) => shape.position.z + shape.size.depth / 2)
    const end = Math.max(...bottoms)
    expect([layerOfPlace({ x: 0, z: end + 10 }), layerOfPlace({ x: 0, z: end + 119 })]).toEqual([top, second])
    expect([layerOfPlace({ x: 0, z: -9000 }), layerOfPlace({ x: 0, z: 9000 })]).toEqual([top, layers[0].id])
  })

  it('is no hidden one: what is seen there is nothing', () => {
    const { layers } = store().doc
    const lowest = layers[0].id
    const at = shownAt(lowest)
    store().updateLayer(lowest, { visible: false })
    useUI.setState({ activeLayerId: layers[2].id })
    expect(layerOfPlace(at)).toBe(layers[1].id)
  })

  it('is the layer in hand in the 3D view and without the setting', () => {
    const at = shownAt(store().doc.layers[0].id)
    useUI.setState({ viewMode: '3d', activeLayerId: 'Shop' })
    expect([layerOfPlace(at), takeLayerOfPlace(at), placeInFile(at)]).toEqual(['Shop', 'Shop', { layer: 'Shop', at }])
    useUI.setState({ viewMode: '2d' })
    store().apply((draft) => void delete draft.settings.layersApart)
    expect(layerOfPlace(at)).toBe('Shop')
  })

  it('takes that layer in hand, and answers with it', () => {
    const [lowest] = store().doc.layers
    expect(takeLayerOfPlace(shownAt(lowest.id))).toBe(lowest.id)
    expect(useUI.getState().activeLayerId).toBe(lowest.id)
  })

  it('is a layer in hand that has no shape yet, which takes the thing over what it was let go beside', () => {
    const added = store().addLayer({ relativeTo: store().doc.layers[2].id, where: 'above' })
    useUI.setState({ activeLayerId: added })
    const [lowest] = store().doc.layers
    const at = shownAt(lowest.id)
    expect(takeLayerOfPlace(at)).toBe(added)
    const way = downOnStage(store().doc)!.get(lowest.id)!
    expect(way).toBeGreaterThan(0)
    const made = store().addNode({ layerId: added, x: at.x, z: at.z })
    expect(store().doc.nodes[made].position).toEqual({ x: at.x, z: at.z - way })
    expect(placeInFile(shownAt(lowest.id)).at.x).toBe(at.x)
  })
})
