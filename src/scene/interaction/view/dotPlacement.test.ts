import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../../model/defaults'
import type { ArchDocument, NodeItem } from '../../../model/types'
import { noteNamesUnder } from '../../names'
import { nameRoom } from '../../nodes/labelLayout'
import { DOT_OFFSET_PX, DOT_SIDES } from '../dots'
import type { DotSide } from '../dots'
import { placeDot } from './dotPlacement'
import { flatCamera, STAGE } from './testing'

/**
 * Where a connection dot stands on the stage, for a real camera. The stage is 1280 x 720; the flat camera looks
 * straight down with one pixel a unit, so the plan's point (x, z) is seen at (640 + x, 360 + z).
 */

/** Looks at the drawing from the south, half-way down: the south side of a shape faces down the screen. */
function tilted(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 10000)
  camera.position.set(250, 700, 800)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

function drawing(rotation = 0): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument('Test')
  // A person has its name written under it.
  const node = createNode({ id: 'p', layerId: doc.layers[0].id, kind: 'person', x: 0, z: 0, rotation })
  doc.nodes[node.id] = node
  return { doc, node }
}

/** Where a side's dot is seen, in pixels of the stage, with the scale `placeDot` answers. */
function seen(doc: ArchDocument, node: NodeItem, side: DotSide, camera: THREE.Camera): { x: number; y: number; scale: number } {
  const out = new THREE.Vector3()
  const scale = placeDot(doc, node, side, camera, STAGE, out)
  out.project(camera)
  return { x: ((out.x + 1) / 2) * STAGE.width, y: ((1 - out.y) / 2) * STAGE.height, scale }
}

afterEach(() => noteNamesUnder(new Map()))

describe('the south dot of a shape whose readable name stands under it', () => {
  it('stands 14 px under the small name as ever while no readable name shows', () => {
    const { doc, node } = drawing()
    const at = seen(doc, node, 's', flatCamera())
    expect(at.x).toBeCloseTo(640, 3)
    expect(at.y).toBeCloseTo(360 + nameRoom(node)!.bottom + DOT_OFFSET_PX, 3)
    expect(at.scale).toBeCloseTo(1, 6)
  })

  it('stands 14 px under the foot of that name, in the middle of it', () => {
    const { doc, node } = drawing()
    const before = DOT_SIDES.map((side) => seen(doc, node, side, flatCamera()))
    // Larger than the small name it stands in for: today's dot would lie in it.
    const box = { x: 584, y: 360 + nameRoom(node)!.top, width: 112, height: 40 }
    expect(before[2].y).toBeLessThan(box.y + box.height)
    noteNamesUnder(new Map([[node.id, box]]))
    const at = seen(doc, node, 's', flatCamera())
    expect(at.x).toBeCloseTo(640, 3)
    expect(at.y).toBeCloseTo(box.y + box.height + DOT_OFFSET_PX, 3)
    expect(at.scale).toBeCloseTo(1, 6)
    // The three other dots stand where they stood.
    for (const [i, side] of DOT_SIDES.entries()) {
      if (side === 's') continue
      const now = seen(doc, node, side, flatCamera())
      expect(now.x).toBeCloseTo(before[i].x, 6)
      expect(now.y).toBeCloseTo(before[i].y, 6)
    }
  })

  it('stands under it in the 3D view too, as far from the eye as the spot it hangs from otherwise', () => {
    const { doc, node } = drawing()
    const camera = tilted()
    const was = new THREE.Vector3()
    placeDot(doc, node, 's', camera, STAGE, was)
    const box = { x: 600, y: 380, width: 96, height: 28 }
    noteNamesUnder(new Map([[node.id, box]]))
    const out = new THREE.Vector3()
    const scale = placeDot(doc, node, 's', camera, STAGE, out)
    const at = out.clone().project(camera)
    expect(((at.x + 1) / 2) * STAGE.width).toBeCloseTo(box.x + box.width / 2, 3)
    expect(((1 - at.y) / 2) * STAGE.height).toBeCloseTo(box.y + box.height + DOT_OFFSET_PX, 3)
    // A pixel there is what a pixel was at the old spot, within a tenth: the dot keeps its size.
    const before = placeDot(doc, node, 's', camera, STAGE, was)
    expect(Math.abs(scale / before - 1)).toBeLessThan(0.1)
  })

  it('stands under the readable name of a rotated shape too: the name stays level under the south of the stage', () => {
    for (const rotation of [90, 180, 270]) {
      const { doc, node } = drawing(rotation)
      const box = { x: 584, y: 400, width: 112, height: 40 }
      noteNamesUnder(new Map([[node.id, box]]))
      const now = seen(doc, node, 's', flatCamera())
      expect(now.x, `turned ${rotation}`).toBeCloseTo(box.x + box.width / 2, 3)
      expect(now.y, `turned ${rotation}`).toBeCloseTo(box.y + box.height + DOT_OFFSET_PX, 3)
      noteNamesUnder(new Map())
    }
  })
})
