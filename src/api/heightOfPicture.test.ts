import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { poseOfCamera } from './fittedScale'
import { applyOps } from './index'
import { BENDS_TAKE_AT_MOST_MS, heightOfPicture } from './heightOfPicture'

/** The height of a picture that fits its drawing. */

const FLAT = { flat: true }
const IN_3D = { flat: false }
/** Without the names of the layers, which stand beside their sheets. */
const BARE = { ...IN_3D, layerNames: false }

const stalls = (count: number, place: (at: number) => { x: number; z: number }, more: unknown[] = []): ArchDocument =>
  applyOps(createDocument('Market'), [...Array.from({ length: count }, (_, at) => ({ op: 'addShape', kind: 'roundedBox', id: `s${at}`, label: `Stall ${at}`, position: place(at) })), ...more]).doc

const ROW = stalls(8, (at) => ({ x: at * 260, z: 0 }))
const COLUMN = stalls(8, (at) => ({ x: 0, z: at * 260 }))
const SQUARE = stalls(2, (at) => ({ x: at * 1000, z: at * 1000 }))

const view = (doc: ArchDocument, name: string, pose: Partial<CameraPose>): ArchDocument => ({
  ...doc,
  views: [{ id: 'v1', name, pose: { position: [0, 1000, 0], target: [0, 0, 0], projection: 'perspective', zoom: 1, ...pose } }],
})

describe('the height of a picture that fits its drawing', () => {
  it('is small for a row and large for a column in the flat view, within its bounds', () => {
    expect(heightOfPicture(ROW, null, 1600, FLAT)).toBe(320)
    expect(heightOfPicture(COLUMN, null, 1600, FLAT)).toBe(3200)
    expect(heightOfPicture(stalls(3, (at) => ({ x: at * 260, z: 0 })), null, 1600, FLAT)).toBeLessThan(500)
  })

  it('grows with the width', () => {
    expect(heightOfPicture(SQUARE, null, 800, FLAT)! * 2).toBeCloseTo(heightOfPicture(SQUARE, null, 1600, FLAT)!, -1)
  })

  it('goes by the direction of the camera in 3D', () => {
    const bare = { ...ROW, settings: { ...ROW.settings, showLayerPlanes: false } }
    const [iso, front, side] = ['iso', 'front', 'side'].map((camera) => heightOfPicture(bare, null, 1600, { ...IN_3D, camera })!)
    expect(iso).toBeGreaterThan(front)
    expect(side).toBeGreaterThan(front)
    expect(iso).toBeLessThan(1600)
  })

  const BAKERY = stalls(2, (at) => ({ x: at * 300, z: 0 }), [{ op: 'updateShape', shape: 's0', label: 'The large oven that bakes the rye bread of the whole street' }, { op: 'setSettings', showLayerPlanes: false }])
  const short = applyOps(BAKERY, [{ op: 'updateShape', shape: 's0', label: 'Oven' }]).doc
  const turned = (doc: ArchDocument): ArchDocument => ({ ...doc, settings: { ...doc.settings, labelMode: 'billboard' } })

  it.each(['front', 'side'])('counts the names that stand up over their shapes from the %s, by all their lines', (camera) => {
    expect(heightOfPicture(BAKERY, null, 1600, { ...BARE, camera })).toBeGreaterThan(heightOfPicture(short, null, 1600, { ...BARE, camera })!)
  })

  it.each(['iso', 'top'])('counts names from %s where the drawing turns them to the camera, and not where they lie', (camera) => {
    const asked = { ...BARE, camera }
    expect(heightOfPicture(BAKERY, null, 1600, asked)).toBe(heightOfPicture(short, null, 1600, asked))
    expect(heightOfPicture(turned(BAKERY), null, 1600, asked)).toBeGreaterThan(heightOfPicture(turned(short), null, 1600, asked)!)
  })

  it('counts no name that stands up in the flat view', () => {
    expect(heightOfPicture(turned(BAKERY), null, 1600, FLAT)).toBe(heightOfPicture(BAKERY, null, 1600, FLAT))
  })

  it.each(['iso', 'top', 'front', 'side'])('is from the named camera %s what it is from a saved view that looks as the stage does by that name', (camera) => {
    const storeys = applyOps(SQUARE, [{ op: 'addLayer', name: 'Cellar', where: 'below' }, { op: 'addLayer', name: 'Loft' }]).doc
    const pose = poseOfCamera(storeys, camera, undefined, { width: 1600, height: 1000 })!
    const kept: ArchDocument = { ...storeys, views: [{ id: 'kept', name: 'Kept', pose }] }
    expect(heightOfPicture(storeys, null, 1600, { ...IN_3D, camera })).toBe(heightOfPicture(kept, null, 1600, { ...IN_3D, camera: 'kept' }))
  })

  it('counts the sheets of the layers where they are drawn', () => {
    const two = applyOps(stalls(2, (at) => ({ x: at * 260, z: 0 })), [{ op: 'addLayer', name: 'Cellar', where: 'below' }]).doc
    const bare = { ...two, settings: { ...two.settings, showLayerPlanes: false } }
    expect(heightOfPicture(two, null, 1600, { ...BARE, camera: 'front' })).toBeGreaterThan(heightOfPicture(bare, null, 1600, { ...BARE, camera: 'front' })!)
  })

  it('takes a saved view by its id or its name: one from straight above has the shape of the flat view', () => {
    const above = view(SQUARE, 'From above', { projection: 'orthographic' })
    const bare = { ...above, settings: { ...above.settings, showLayerPlanes: false } }
    for (const camera of ['v1', 'from ABOVE']) expect(heightOfPicture(bare, null, 1600, { ...BARE, camera })).toBe(heightOfPicture(bare, null, 1600, FLAT))
  })

  it('has room for the line under a shape that links to a diagram, and for a name that is drawn no smaller than it can be read', () => {
    const linked = stalls(0, () => ({ x: 0, z: 0 }), [0, 3].map((at) => ({ op: 'addShape', concept: 'linked-diagram', id: `l${at}`, label: '', position: { x: at * 100, z: 0 }, linkedDiagram: './plan.superglass.json' })))
    const shapesAlone = ({ nodes }: ArchDocument): number => Object.values(nodes).reduce((most, { size }) => Math.max(most, size.depth), 0)
    // 0.93 of the width holds the two shapes, 300 apart; what is over the shapes is the room for the names, on both sides.
    for (const [width, least] of [[1600, 1], [400, 11]] as const) {
      const [first] = Object.values(linked.nodes)
      const unit = width / (300 + first.size.width)
      expect(heightOfPicture(linked, null, width, FLAT)!).toBeGreaterThan(shapesAlone(linked) * unit + 2 * least)
    }
  })

  it('counts the line under a shape as wide as it is drawn: a long name of a file widens the picture and does not lose its ends', () => {
    const linking = (file: string): ArchDocument =>
      stalls(0, () => ({ x: 0, z: 0 }), [0, 1, 2, 3].map((at) => ({ op: 'addShape', concept: 'linked-diagram', id: `l${at}`, label: 'Plan', position: { x: (at % 2) * 300, z: at < 2 ? 0 : 300 }, linkedDiagram: file })))
    expect(heightOfPicture(linking('./the-long-plan-of-the-harbour-and-its-warehouses.superglass.json'), null, 1600, FLAT)!).toBeLessThan(heightOfPicture(linking('./plan.superglass.json'), null, 1600, FLAT)!)
  })

  it('leaves the ways of the connectors out where they are not found in time, and asks the clock for each', () => {
    const joined = stalls(8, (at) => ({ x: at * 260, z: 0 }), Array.from({ length: 6 }, (_, at) => ({ op: 'connect', from: `s${at}`, to: `s${at + 2}` })))
    let asked = 0
    const clockOf = (step: number) => () => step * asked++
    const whole = heightOfPicture(joined, null, 1600, FLAT, clockOf(0))!
    const askedWhole = asked
    asked = 0
    expect(heightOfPicture(joined, null, 1600, FLAT, clockOf(BENDS_TAKE_AT_MOST_MS + 1))).toBe(heightOfPicture(ROW, null, 1600, FLAT))
    expect(asked).toBeLessThan(askedWhole)
    expect(whole).toBeGreaterThanOrEqual(heightOfPicture(ROW, null, 1600, FLAT)!)
  })

  it('takes a camera of no known name as the usual one, whatever the name', () => {
    for (const camera of ['constructor', '__proto__', 'nowhere']) expect(heightOfPicture(SQUARE, null, 1600, { ...IN_3D, camera })).toBe(heightOfPicture(SQUARE, null, 1600, { ...IN_3D, camera: 'iso' }))
  })

  it('is of the diagram inside a shape where one is named, and of none where nothing is shown', () => {
    const inside = applyOps(ROW, [{ op: 'createSubDiagram', shape: 's0', name: 'Inside' }, { op: 'addShape', kind: 'roundedBox', label: 'A', diagram: 'g1' }, { op: 'addShape', kind: 'roundedBox', label: 'B', diagram: 'g1', position: { x: 0, z: 900 } }]).doc
    expect(heightOfPicture(inside, 'g1', 1600, FLAT)).toBeGreaterThan(1600)
    expect(heightOfPicture(createDocument('Empty'), null, 1600, FLAT)).toBeNull()
    expect(heightOfPicture(inside, 'g9', 1600, FLAT)).toBeNull()
  })
})
