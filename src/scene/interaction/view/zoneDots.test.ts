import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { zoneWallThick, zoneWallTop } from '../../../geometry/zoneWall'
import { createDocument, createNode, KINDS } from '../../../model/defaults'
import { nodeBaseY, nodeTopY, rotateLocal } from '../../../model/geometry'
import type { ArchDocument, NodeItem, ShapeKind } from '../../../model/types'
import type { Ray3 } from '../../handles/axisMath'
import { DOT_GRAB_PX, DOT_SIDES, sideAnchor } from '../dots'
import type { DotSide } from '../dots'
import { placeDot } from './dotPlacement'
import { askDot, askDotAtRest } from './dotTake'
import type { DotView } from './dotTake'
import { flatCamera, STAGE } from './testing'

/**
 * A zone's connection dots and its wall. A press on the wall takes the zone (a person presses a wall to take
 * it), so no dot may reach onto the wall's top: on a side seen from within the zone, where the wall's top lies
 * beyond the side on the screen, the dot stands level with that top, 14 px outside it as it is seen.
 */

/** Looks at the origin from `turn` degrees round it and `tilt` degrees over the ground, about 1.4 px a unit. */
function cameraAt(turn: number, tilt: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(40, STAGE.width / STAGE.height, 1, 10000)
  const [around, up] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180]
  camera.position.set(700 * Math.cos(up) * Math.sin(around), 700 * Math.sin(up), 700 * Math.cos(up) * Math.cos(around))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  return camera
}

/** From every quarter and between, at three tilts. Turn 0 looks from the south: the north side is seen from within the zone. */
const CAMERAS = [30, 45, 60].flatMap((tilt) => [0, 45, 90, 135, 180, 225, 270, 315].map((turn) => ({ turn, tilt, camera: cameraAt(turn, tilt) })))

function drawing(kind: ShapeKind, rotation = 0, size: Partial<NodeItem['size']> = {}): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument('Test')
  const node = createNode({ id: 'n', layerId: doc.layers[0].id, kind, x: 0, z: 0, rotation, size })
  doc.nodes[node.id] = node
  return { doc, node }
}

/** The ray a pointer on the world's point `at` is seen along. */
function rayOnto(camera: THREE.Camera, at: THREE.Vector3): Ray3 {
  if (camera instanceof THREE.OrthographicCamera) return { origin: { x: at.x, y: at.y + 1000, z: at.z }, direction: { x: 0, y: -1, z: 0 } }
  const { x, y, z } = at.clone().sub(camera.position).normalize()
  return { origin: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, direction: { x, y, z } }
}

/** True where `camera` stands on the outer side of `side` of `node`: it sees that side's wall from outside. */
function seenFromOutside(node: NodeItem, side: DotSide, camera: THREE.Camera): boolean {
  const { point, normal } = sideAnchor(node, side)
  return (camera.position.x - point.x) * normal.x + (camera.position.z - point.z) * normal.z > 0
}

/** Places on the top of the wall of `side`, `inset` in from its outer edge, along the middle quarter of the side. */
function onWallTop(doc: ArchDocument, node: NodeItem, side: DotSide, inset: number): THREE.Vector3[] {
  const { point, normal } = sideAnchor(node, side)
  const northSouth = side === 'n' || side === 's'
  const along = rotateLocal(node, northSouth ? 1 : 0, northSouth ? 0 : 1)
  const length = northSouth ? node.size.width : node.size.depth
  const top = nodeBaseY(doc, node) + zoneWallTop(node.size)
  return [-0.12, -0.06, -0.03, 0, 0.03, 0.06, 0.12].map(
    (part) => new THREE.Vector3(point.x + along.x * length * part - normal.x * inset, top, point.z + along.z * length * part - normal.z * inset),
  )
}

/** The dots that would take a press on the top of a wall, `inset` in from its outer edge, as `cameras` see the zone: each named. */
function dotsUnderWallTops(inset: number, cameras: Array<{ turn: number; tilt: number; camera: THREE.Camera }>): string[] {
  const taken: string[] = []
  for (const rotation of [0, 30]) {
    const { doc, node } = drawing('zone', rotation)
    for (const { turn, tilt, camera } of cameras) {
      const view: DotView = { camera, viewport: STAGE, grabPx: DOT_GRAB_PX }
      for (const wall of DOT_SIDES) {
        for (const at of onWallTop(doc, node, wall, inset)) {
          for (const side of DOT_SIDES) {
            if (askDot(doc, node, side, rayOnto(camera, at), view)) taken.push(`the ${side} dot on the ${wall} wall, from ${turn} at ${tilt}, turned ${rotation}`)
          }
        }
      }
    }
  }
  return taken
}

describe("a zone's connection dots stand clear of its wall", () => {
  it('level with the top of the wall on a side seen from within the zone, level with the floor as ever on a side seen from outside', () => {
    const { doc, node } = drawing('zone')
    for (const { turn, tilt, camera } of CAMERAS) {
      for (const side of DOT_SIDES) {
        const out = new THREE.Vector3()
        placeDot(doc, node, side, camera, STAGE, out)
        const level = seenFromOutside(node, side, camera) ? nodeTopY(doc, node) : nodeBaseY(doc, node) + zoneWallTop(node.size)
        expect(out.y, `${side} from ${turn} at ${tilt}`).toBeCloseTo(level, 6)
      }
    }
  })

  it('so a press on the top of a wall, from its middle line inward, is out of every dot’s reach from wherever the zone is seen', () => {
    const everywhere = [...CAMERAS, { turn: 0, tilt: 90, camera: flatCamera() }]
    const { node } = drawing('zone')
    expect(dotsUnderWallTops(zoneWallThick(node.size) / 2, everywhere)).toEqual([])
    expect(dotsUnderWallTops(zoneWallThick(node.size), everywhere)).toEqual([])
  })

  it('and so is a press on the very edge of that top, seen from 45 degrees over the ground or more', () => {
    expect(dotsUnderWallTops(0, CAMERAS.filter(({ tilt }) => tilt >= 45))).toEqual([])
  })

  it('and a dot is still taken where it is drawn', () => {
    const { doc, node } = drawing('zone')
    for (const { turn, tilt, camera } of CAMERAS) {
      for (const side of DOT_SIDES) {
        const out = new THREE.Vector3()
        placeDot(doc, node, side, camera, STAGE, out)
        const asked = askDot(doc, node, side, rayOnto(camera, out), { camera, viewport: STAGE, grabPx: DOT_GRAB_PX })
        expect(asked, `${side} from ${turn} at ${tilt}`).toMatchObject({ takes: true })
      }
    }
  })

  it('seen from straight above with nothing leaning (the test kit’s flat camera) they stand where they stood: 14 px outside the middle of each side', () => {
    const { doc, node } = drawing('zone')
    const out = new THREE.Vector3()
    placeDot(doc, node, 'n', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([0, -node.size.depth / 2 - 14])
    placeDot(doc, node, 'e', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([node.size.width / 2 + 14, 0])
  })
})

/** The kinds whose shape stands taller than 32 units at its catalogue size: their dots come down on the sides that are seen. */
const TALL_KINDS = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => KINDS[kind].size.height > 32)

describe('the dots of every other kind of shape that stands no taller than 32 units', () => {
  it('stand level with the top face (the south dot of a shape named underneath: on its sheet), from wherever it is seen', () => {
    for (const kind of (Object.keys(KINDS) as ShapeKind[]).filter((k) => k !== 'zone' && !TALL_KINDS.includes(k))) {
      const { doc, node } = drawing(kind)
      for (const { turn, tilt, camera } of CAMERAS) {
        for (const side of DOT_SIDES) {
          const out = new THREE.Vector3()
          placeDot(doc, node, side, camera, STAGE, out)
          const level = sideAnchor(node, side).belowName ? nodeBaseY(doc, node) : nodeTopY(doc, node)
          expect(out.y, `${kind} ${side} from ${turn} at ${tilt}`).toBe(level)
        }
      }
    }
  })
})

describe('the dots of a shape that stands tall: over 32 units', () => {
  /** A box 120 across, so that from a quarter no wall is within a degree of end-on, made `height` tall. */
  const boxMade = (height: number) => drawing('box', 0, { width: 120, depth: 120, height })

  /** Where the dot of `side` is expected: at the foot of a wall the camera sees from outside (and under a name), else at the top. */
  function levelSeen(doc: ArchDocument, node: NodeItem, side: DotSide, camera: THREE.Camera): number {
    return sideAnchor(node, side).belowName || seenFromOutside(node, side, camera) ? nodeBaseY(doc, node) : nodeTopY(doc, node)
  }

  /** The level of each of the four dots as `camera` sees the shape. */
  function levels(doc: ArchDocument, node: NodeItem, camera: THREE.Camera): number[] {
    return DOT_SIDES.map((side) => {
      const out = new THREE.Vector3()
      placeDot(doc, node, side, camera, STAGE, out)
      return out.y
    })
  }

  it('at its catalogue size that is a database, a queue and a standing figure, and no other kind', () => {
    expect([...TALL_KINDS].sort()).toEqual(['actor', 'cylinder', 'pipe'])
  })

  it('stand at the foot of the wall on a side that faces the eye, where a line leaves the shape, and at the top on a far side', () => {
    for (const [what, { doc, node }] of [['a database', drawing('cylinder')], ['a box made 120 tall', boxMade(120)]] as const) {
      for (const { turn, tilt, camera } of CAMERAS) {
        for (const side of DOT_SIDES) {
          const out = new THREE.Vector3()
          placeDot(doc, node, side, camera, STAGE, out)
          expect(out.y, `${what} ${side} from ${turn} at ${tilt}`).toBe(levelSeen(doc, node, side, camera))
        }
      }
    }
  })

  it('a standing figure’s south dot stays on its sheet under its name, from wherever it is seen', () => {
    const { doc, node } = drawing('actor')
    expect(sideAnchor(node, 's').belowName).toBe(true)
    for (const { turn, tilt, camera } of CAMERAS) {
      const out = new THREE.Vector3()
      placeDot(doc, node, 's', camera, STAGE, out)
      expect(out.y, `from ${turn} at ${tilt}`).toBe(nodeBaseY(doc, node))
    }
  })

  it('seen from lower than its own top, a wall that faces the eye still has its dot at its foot and a far side at its top', () => {
    const { doc, node } = boxMade(160)
    const low = cameraAt(45, 8)
    expect(low.position.y).toBeLessThan(nodeTopY(doc, node))
    expect(levels(doc, node, low)).toEqual(DOT_SIDES.map((side) => levelSeen(doc, node, side, low)))
    expect(levels(doc, node, low)).toEqual([160, 0, 0, 160])
  })

  it('a box 32 tall keeps all four at its top; one 40 tall brings down those of the sides that face the eye', () => {
    const fromSouthEast = cameraAt(45, 45)
    const low = boxMade(32)
    expect(levels(low.doc, low.node, fromSouthEast)).toEqual([32, 32, 32, 32])
    const taller = boxMade(40)
    expect(levels(taller.doc, taller.node, fromSouthEast)).toEqual([40, 0, 0, 40])
  })

  it('seen from straight above with nothing leaning (the test kit’s flat camera) they stand where they stood: 14 px outside the middle of each side', () => {
    const { doc, node } = boxMade(120)
    const out = new THREE.Vector3()
    placeDot(doc, node, 'n', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([0, -node.size.depth / 2 - 14])
    placeDot(doc, node, 'e', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([node.size.width / 2 + 14, 0])
    placeDot(doc, node, 's', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([0, node.size.depth / 2 + 14])
    placeDot(doc, node, 'w', flatCamera(), STAGE, out)
    expect([out.x, out.z]).toEqual([-node.size.width / 2 - 14, 0])
  })

  it('a dot at the foot that would be seen on a neighbour standing close before that wall is not offered at rest, as a dot on any other face; the far side’s is', () => {
    const { doc, node } = boxMade(120)
    const fromSouth = cameraAt(0, 45)
    const atRest = (side: DotSide) => {
      const out = new THREE.Vector3()
      placeDot(doc, node, side, fromSouth, STAGE, out)
      return askDotAtRest(doc, node, side, rayOnto(fromSouth, out), { camera: fromSouth, viewport: STAGE, grabPx: DOT_GRAB_PX })
    }
    expect(atRest('s')).toMatchObject({ takes: true })
    const close = createNode({ id: 'close', layerId: node.layerId, kind: 'box', x: 0, z: 124, size: { width: 120, depth: 120 } })
    doc.nodes[close.id] = close
    expect(atRest('s')).toMatchObject({ takes: false })
    expect(atRest('n')).toMatchObject({ takes: true })
  })

  it('and a dot is taken where it is drawn, at the foot as at the top', () => {
    for (const { doc, node } of [drawing('cylinder'), boxMade(120)]) {
      for (const { turn, tilt, camera } of [...CAMERAS, { turn: 45, tilt: 8, camera: cameraAt(45, 8) }]) {
        for (const side of DOT_SIDES) {
          const out = new THREE.Vector3()
          placeDot(doc, node, side, camera, STAGE, out)
          const asked = askDot(doc, node, side, rayOnto(camera, out), { camera, viewport: STAGE, grabPx: DOT_GRAB_PX })
          expect(asked, `${node.kind} ${side} from ${turn} at ${tilt}`).toMatchObject({ takes: true })
        }
      }
    }
  })
})
