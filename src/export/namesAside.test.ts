import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import type { NameWay } from '../scene/stage/sheets/namePlate'
import { TAB } from '../scene/stage/sheets/tabSlide'
import { clearPlace, isClear, layNamesAside, READABLE, touches } from './namesAside'
import type { NamePlace, Pt } from './namesAside'

/** Where the names of the layers go in a picture of the whole diagram: clear of the shapes, the lines and each other. */

const box = (x: number, y: number, width: number, height: number): Pt[] => [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }]
const FRAME = { width: 400, height: 300 }
const NOTHING = { outlines: [], lines: [] }

describe('what a name keeps off', () => {
  it('is an outline that it lies on or comes nearer to than three pixels, whichever way that outline is turned', () => {
    const plate = box(100, 100, 60, 20)
    expect([touches(plate, box(150, 110, 50, 50)), touches(plate, box(162, 100, 50, 50)), touches(plate, box(164, 100, 50, 50))]).toEqual([true, true, false])
    // The box around this diamond reaches over the plate, and the diamond does not.
    const diamond = [{ x: 210, y: 60 }, { x: 270, y: 120 }, { x: 210, y: 180 }, { x: 150, y: 120 }]
    expect([touches(plate, diamond), touches(plate, diamond.map(({ x, y }) => ({ x: x + 5, y: y + 60 })))]).toEqual([true, false])
  })

  it('is a line that runs through it, and not the way on past the end of the line', () => {
    const plate = box(100, 100, 60, 20)
    const through = { outlines: [], lines: [[{ x: 130, y: 0 }, { x: 130, y: 60 }, { x: 130, y: 200 }]] }
    const short = { outlines: [], lines: [[{ x: 130, y: 0 }, { x: 130, y: 60 }]] }
    expect([isClear(plate, FRAME, through), isClear(plate, FRAME, short)]).toEqual([false, true])
  })

  it('is the edge of the frame: no place that the picture would cut is clear', () => {
    expect([isClear(box(0, 0, 60, 20), FRAME, NOTHING), isClear(box(-1, 0, 60, 20), FRAME, NOTHING), isClear(box(350, 0, 60, 20), FRAME, NOTHING)]).toEqual([true, false, false])
  })
})

describe('the place that a name takes', () => {
  /** A name 40 wide on an edge that runs 100 to the right. */
  const at = ({ along, times }: NamePlace): Pt[] => box(100 * along, 0, 40 * times, 10 * times)
  const off = (...outlines: Pt[][]) => (plate: readonly Pt[]) => isClear(plate, FRAME, { outlines, lines: [] })

  it('is its own where that is clear', () => {
    expect(clearPlace(at, { most: 1, least: 0.3 }, 4, off())).toEqual({ along: 0, times: 1 })
  })

  it('is the first clear one along its edge, at its whole size', () => {
    expect(clearPlace(at, { most: 1, least: 0.3 }, 4, off(box(0, 0, 45, 10)))).toEqual({ along: 0.5, times: 1 })
  })

  it('is its own at a smaller size where the edge has no room for the whole one, and at the least size where nothing is clear', () => {
    const narrow = clearPlace(at, { most: 1, least: 0.3 }, 4, off(box(30, 0, 300, 10)))
    expect(narrow.along).toBe(0)
    expect(narrow.times).toBeCloseTo(0.64, 9)
    expect(clearPlace(at, { most: 1, least: 0.3 }, 4, off(box(0, 0, 400, 300)))).toEqual({ along: 0, times: 0.3 })
  })
})

describe('the names of the layers of a picture', () => {
  /** A camera straight over the drawing that shows 400 by 300 units, one to a pixel, about the origin. */
  function over(): THREE.OrthographicCamera {
    const camera = new THREE.OrthographicCamera(-200, 200, 150, -150, 1, 1000)
    camera.position.set(0, 500, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    return camera
  }

  /** A name whose place is the top left corner of its plate, on an edge that runs 200 to the right. */
  function nameAt(x: number, z: number, scale: number, own = 1): THREE.Group {
    const name = new THREE.Group()
    name.name = 'sheet-tab'
    name.rotation.x = -Math.PI / 2
    name.scale.setScalar(scale)
    name.position.set(x, 0, z + TAB.height * scale)
    name.userData = { width: 60, height: TAB.height, way: { x, z, edgeX: 200, edgeZ: 0, own } satisfies NameWay }
    return name
  }

  function drawing(...places: [x: number, z: number][]): ArchDocument {
    const doc = createDocument('Bakery')
    places.forEach(([x, z], index) => {
      doc.nodes[`oven${index}`] = createNode({ id: `oven${index}`, kind: 'box', layerId: doc.layers[0].id, x, z, size: { width: 40, height: 20, depth: 40 } })
    })
    return doc
  }

  const lay = (doc: ArchDocument, ...names: THREE.Group[]) => {
    const scene = new THREE.Scene()
    scene.add(...names)
    scene.updateMatrixWorld(true)
    const camera = over()
    return layNamesAside(scene, camera, FRAME, camera.projectionMatrix.clone(), doc, new Set())
  }
  const standing = (name: THREE.Group) => [name.position.x, name.position.y, name.position.z, name.scale.x]

  it('leave a name that is clear and can be read as the stage has it, to the last digit', () => {
    const name = nameAt(-150.3, -0.1, 1.1)
    const before = standing(name)
    lay(drawing([150, 100]), name)
    expect(standing(name)).toEqual(before)
  })

  it('go along the edge of the sheet off a shape, at the same size, and stand where they stood once the picture is taken', () => {
    const name = nameAt(-150, 0, 1)
    const before = standing(name)
    const back = lay(drawing([-140, 10]), name)
    const [x, , z, scale] = standing(name)
    expect(x).toBeGreaterThan(-120)
    expect([z, scale]).toEqual([before[2], 1])
    back()
    expect(standing(name)).toEqual(before)
  })

  it('keep off each other: the second goes past the first', () => {
    const [first, second] = [nameAt(-150, 0, 1), nameAt(-140, 5, 1)]
    lay(drawing(), first, second)
    const [left, right] = [first.position.x, second.position.x].sort((a, b) => a - b)
    expect(right - left).toBeGreaterThanOrEqual(60)
  })

  it('are drawn as large as can be read where there is room, and smaller where there is none', () => {
    const small = nameAt(-150, 0, 0.5)
    lay(drawing(), small)
    expect(small.scale.x * TAB.fontSize).toBeCloseTo(READABLE, 6)
    // The whole edge is taken but for a strip that a name grown to be read is too high for.
    const grown = nameAt(-150, 0, 2)
    lay(drawing([-140, 58], [-100, 58], [-60, 58], [-20, 58], [20, 58], [60, 58], [100, 58]), grown)
    expect(grown.scale.x).toBeLessThan(2)
    expect(grown.scale.x).toBeGreaterThanOrEqual(1)
    expect(grown.position.x).toBe(-150)
  })

  it('pass over what is not drawn and what says no way to go', () => {
    const [hidden, plain] = [nameAt(-150, 0, 1), nameAt(-150, 0, 1)]
    hidden.visible = false
    delete plain.userData.way
    const before = [standing(hidden), standing(plain)]
    lay(drawing([-140, 10]), hidden, plain)
    expect([standing(hidden), standing(plain)]).toEqual(before)
  })
})
