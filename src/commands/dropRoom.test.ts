import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { shapeRoom } from '../scene/overlay/freeSpot'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { roomNear } from './dropRoom'

/*
 * A click with a shape in hand does not drop it on top of another (AI factory). The stage of the tests is the
 * flat view of a drawing of two layers with one shape, "Triage agent", in the middle of the lower one.
 */

const s = () => useDoc.getState()
let lower = ''
let upper = ''
let triage = ''

/** The shape in hand, as it will land. */
const queue = (): NodeItem => createNode({ concept: 'queue', layerId: '' })
const ON_TRIAGE = { x: 3, z: -7 }

/** Whether a shape like `like` standing at `at` keeps clear of the shape `id` and of the name under it. */
function clearOf(id: string, like: NodeItem, at: { x: number; z: number }): boolean {
  const there = shapeRoom(s().doc.nodes[id])
  const here = shapeRoom({ ...like, position: at })
  return here.maxX <= there.minX || here.minX >= there.maxX || here.maxZ <= there.minZ || here.minZ >= there.maxZ
}

beforeEach(() => {
  const doc = createDocument('Test')
  doc.settings.snapToGrid = false
  useDoc.setState({ doc })
  lower = doc.layers[0].id
  upper = s().addLayer({ relativeTo: lower, where: 'above' })
  triage = s().addNode({ layerId: lower, concept: 'agent', label: 'Triage agent', x: 0, z: 0 })
  useUI.setState({ appMode: 'factory', activeLayerId: lower, viewMode: '2d', shownNodeIds: null })
})

afterEach(() => useUI.setState({ appMode: 'factory', viewMode: '2d' }))

describe('where a shape that is clicked onto the stage lands', () => {
  it('is exactly where it was clicked on empty space, to the unit', () => {
    expect(roomNear(lower, { x: 413, z: -207 }, queue())).toEqual({ x: 413, z: -207 })
    // right beside a shape is empty space too: only a click ON a shape finds room
    const { maxX } = shapeRoom(s().doc.nodes[triage])
    expect(roomNear(lower, { x: maxX + 1, z: 0 }, queue())).toEqual({ x: maxX + 1, z: 0 })
  })

  it('is beside the shape that was clicked on, on nothing, and near', () => {
    const at = roomNear(lower, ON_TRIAGE, queue())
    expect(at).not.toEqual(ON_TRIAGE)
    expect(clearOf(triage, queue(), at)).toBe(true)
    expect(Math.hypot(at.x - ON_TRIAGE.x, at.z - ON_TRIAGE.z)).toBeLessThan(400)
  })

  it('finds room again for each click of a shape that stays armed', () => {
    const first = roomNear(lower, ON_TRIAGE, queue())
    const landed = s().addNode({ layerId: lower, concept: 'queue', x: first.x, z: first.z })
    const second = roomNear(lower, first, queue())
    expect(second).not.toEqual(first)
    expect(clearOf(landed, queue(), second)).toBe(true)
    expect(clearOf(triage, queue(), second)).toBe(true)
  })

  it('stays on a zone that was clicked on: a zone is where shapes are put', () => {
    s().addNode({ layerId: lower, kind: 'zone', x: 600, z: 0, size: { width: 400, depth: 300 } })
    expect(roomNear(lower, { x: 610, z: 20 }, queue())).toEqual({ x: 610, z: 20 })
  })

  it('leaves a zone in hand where it was clicked, on a shape and in another zone', () => {
    const zone = createNode({ kind: 'zone', layerId: '' })
    s().addNode({ layerId: lower, kind: 'zone', x: 600, z: 0, size: { width: 400, depth: 300 } })
    expect(roomNear(lower, ON_TRIAGE, zone)).toEqual(ON_TRIAGE)
    expect(roomNear(lower, { x: 610, z: 20 }, zone)).toEqual({ x: 610, z: 20 })
  })

  it('counts a shape of another layer in the flat view, where the layers lie on one another, and not in 3D', () => {
    const flat = roomNear(upper, ON_TRIAGE, queue())
    expect(clearOf(triage, queue(), flat)).toBe(true)
    useUI.setState({ viewMode: '3d' })
    expect(roomNear(upper, ON_TRIAGE, queue())).toEqual(ON_TRIAGE)
    // on its own layer a shape is in the way in 3D as well
    expect(roomNear(lower, ON_TRIAGE, queue())).not.toEqual(ON_TRIAGE)
  })

  it('is where it was clicked in Basic, on a shape too', () => {
    useUI.setState({ appMode: 'basic' })
    expect(roomNear(lower, ON_TRIAGE, queue())).toEqual(ON_TRIAGE)
  })
})
