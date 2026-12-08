import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { shapeRoom } from './freeSpot'
import { landingSpot } from './landing'

describe('where a picture lands on the stage as it is now', () => {
  let layer = ''
  /** A flat picture, 200 by 120. */
  const picture = () => ({ kind: 'image' as const, layerId: layer, size: { width: 200, depth: 120 } })

  beforeEach(() => {
    const doc = createDocument('Test')
    doc.settings.snapToGrid = false
    useDoc.setState({ doc })
    layer = doc.layers[0].id
    useUI.setState({ activeLayerId: layer, viewMode: '2d', shownNodeIds: null })
  })

  it('is where it was asked to when nothing is there', () => {
    expect(landingSpot(picture(), { x: 40, z: -30 })).toEqual({ x: 40, z: -30 })
    useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 900, z: 0 })
    expect(landingSpot(picture(), { x: 40, z: -30 })).toEqual({ x: 40, z: -30 })
  })

  it('steps a flat picture aside, clear of the shape that is there, and not far', () => {
    const id = useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 40, z: -30, size: { width: 160, depth: 80, height: 40 } })
    const spot = landingSpot(picture(), { x: 40, z: -30 })
    const box = shapeRoom(useDoc.getState().doc.nodes[id])
    const clear =
      spot.x - 100 >= box.maxX + 20 || spot.x + 100 <= box.minX - 20 || spot.z - 60 >= box.maxZ + 20 || spot.z + 60 <= box.minZ - 20
    expect(clear).toBe(true)
    expect(Math.hypot(spot.x - 40, spot.z + 30)).toBeLessThan(220)
  })

  it('counts a shape on another layer only where the layers are drawn on one sheet', () => {
    const other = useDoc.getState().addLayer({ name: 'Above' })
    useDoc.getState().addNode({ layerId: other, kind: 'box', x: 40, z: -30 })
    expect(landingSpot(picture(), { x: 40, z: -30 })).not.toEqual({ x: 40, z: -30 })
    useUI.setState({ viewMode: '3d' })
    expect(landingSpot(picture(), { x: 40, z: -30 })).toEqual({ x: 40, z: -30 })
  })

  it('takes no notice of a zone, nor of a shape that "show only" has put out of sight', () => {
    useDoc.getState().addNode({ layerId: layer, kind: 'zone', x: 40, z: -30, size: { width: 600, depth: 400, height: 2 } })
    expect(landingSpot(picture(), { x: 40, z: -30 })).toEqual({ x: 40, z: -30 })
    const kept = useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 900, z: 0 })
    useDoc.getState().addNode({ layerId: layer, kind: 'box', x: 40, z: -30 })
    expect(landingSpot(picture(), { x: 40, z: -30 })).not.toEqual({ x: 40, z: -30 })
    useUI.setState({ shownNodeIds: [kept] })
    expect(landingSpot(picture(), { x: 40, z: -30 })).toEqual({ x: 40, z: -30 })
  })
})
