import { Group, OrthographicCamera, PerspectiveCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { SIZE_PX } from '../../hereMarker/outline'
import { standingOf, TIP_GAP } from '../../hereMarker/place'
import { createDocument, createNode } from '../../model/defaults'
import { shapeCorners } from './corners'
import { EDGE_LABEL } from '../edges/look'
import { connectorTextSize } from '../../model/textSize'
import { lineWidth } from '../names/nameRules'
import { fontVariant } from '../nodes/textFit'
import { boxSeen, labelSeen } from './measure'

const STAGE = { width: 932, height: 614 }
/** The size of the text on a connector while neither it nor its drawing says one. */
const USUAL = connectorTextSize(undefined, {})

/** The flat view: a camera straight over the diagram, `zoom` pixels of the stage for a unit of the diagram. */
function flat(zoom: number): OrthographicCamera {
  const camera = new OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 1, 5000)
  camera.zoom = zoom
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return camera
}

/** The 3D view: a lens that looks down at the diagram from the south. */
function lens(far: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(35, STAGE.width / STAGE.height, 1, 20000)
  camera.position.set(0, far * 0.7, far)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return camera
}

function oneShape() {
  const doc = createDocument('measure')
  const node = createNode({ id: 'a', kind: 'box', x: 0, z: 0, layerId: doc.layers[0].id })
  node.size.width = 100
  node.size.depth = 100
  doc.nodes.a = node
  const root = new Group()
  root.updateMatrixWorld(true)
  return { corners: shapeCorners(doc, node, 0), root }
}

describe('the room a shape takes on the screen', () => {
  it('is, flat, the shape\'s footprint at the zoom: 8 px far out, 21 px as the example opens, 100 px at 100 per cent', () => {
    const { corners, root } = oneShape()
    for (const [zoom, px] of [[0.08, 8], [0.212, 21.2], [1, 100]] as const) {
      const box = boxSeen(corners, root, flat(zoom), STAGE)
      expect(box?.width).toBeCloseTo(px, 6)
      expect(box?.height).toBeCloseTo(px, 6)
      expect((box?.x ?? 0) + px / 2).toBeCloseTo(STAGE.width / 2, 6)
    }
  })

  it('is a box of no size at one point: where a connector bears its marker', () => {
    const { root } = oneShape()
    const box = boxSeen([{ x: 0, y: 0, z: 0 }], root, flat(1), STAGE)
    expect([box?.width, box?.height]).toEqual([0, 0])
    expect(box?.x).toBeCloseTo(STAGE.width / 2, 6)
    expect(box?.y).toBeCloseTo(STAGE.height / 2, 6)
  })

  it('is none for what is behind the camera, and for no points', () => {
    const { root } = oneShape()
    expect(boxSeen([{ x: 0, y: 0, z: 9000 }], root, lens(1500), STAGE)).toBeNull()
    expect(boxSeen([], root, flat(1), STAGE)).toBeNull()
  })

  it('follows the stage\'s content when it is moved', () => {
    const { corners, root } = oneShape()
    const before = boxSeen(corners, root, flat(1), STAGE)
    root.position.set(40, 0, 0)
    root.updateMatrixWorld(true)
    expect(boxSeen(corners, root, flat(1), STAGE)?.x).toBeCloseTo((before?.x ?? 0) + 40, 6)
  })
})

describe('the room the words on a connector take on the screen', () => {
  const AT = { x: 40, y: 0, z: -20 }
  const WORDS = 'approved'
  const wide = lineWidth(WORDS, USUAL, fontVariant(false, false)) + 2 * EDGE_LABEL.padX
  const high = USUAL * EDGE_LABEL.lineHeight + 2 * EDGE_LABEL.padY

  it('is the words\' width with the plate\'s padding, round where the label stands, as large as the zoom draws a unit', () => {
    const { root } = oneShape()
    for (const zoom of [0.212, 1, 2]) {
      const box = labelSeen(AT, WORDS, USUAL, root, flat(zoom), STAGE)
      expect(box?.width).toBeCloseTo(wide * zoom, 6)
      expect(box?.height).toBeCloseTo(high * zoom, 6)
      expect((box?.x ?? 0) + (box?.width ?? 0) / 2).toBeCloseTo(STAGE.width / 2 + AT.x * zoom, 6)
      expect((box?.y ?? 0) + (box?.height ?? 0) / 2).toBeCloseTo(STAGE.height / 2 + AT.z * zoom, 6)
    }
  })

  it('is as wide as its widest line and as high as its lines', () => {
    const { root } = oneShape()
    const box = labelSeen(AT, `${WORDS}\nok`, USUAL, root, flat(1), STAGE)
    expect(box?.width).toBeCloseTo(wide, 6)
    expect(box?.height).toBeCloseTo(high + USUAL * EDGE_LABEL.lineHeight, 6)
  })

  it('at twice the size of the text is as wide as its words at that size and as high as its lines at that size, with the same padding of the plate', () => {
    const { root } = oneShape()
    const box = labelSeen(AT, WORDS, USUAL * 2, root, flat(1), STAGE)
    expect(box?.width).toBeCloseTo(lineWidth(WORDS, USUAL * 2, fontVariant(false, false)) + 2 * EDGE_LABEL.padX, 6)
    expect(box?.height).toBeCloseTo(USUAL * 2 * EDGE_LABEL.lineHeight + 2 * EDGE_LABEL.padY, 6)
  })

  it('is upright and of the screen\'s size in 3D too: smaller the further the camera stands', () => {
    const { root } = oneShape()
    const near = labelSeen(AT, WORDS, USUAL, root, lens(700), STAGE)
    const far = labelSeen(AT, WORDS, USUAL, root, lens(6000), STAGE)
    expect((near?.width ?? 0) / (near?.height ?? 1)).toBeCloseTo(wide / high, 6)
    expect(near?.width).toBeGreaterThan((far?.width ?? 0) * 4)
  })

  it('is none for a connector that says nothing, or one behind the camera', () => {
    const { root } = oneShape()
    expect(labelSeen(AT, '', USUAL, root, flat(1), STAGE)).toBeNull()
    expect(labelSeen(AT, '  ', USUAL, root, flat(1), STAGE)).toBeNull()
    expect(labelSeen({ x: 0, y: 0, z: 9000 }, WORDS, USUAL, root, lens(1500), STAGE)).toBeNull()
  })
})

describe('the marker over a shape, flat and in 3D, at three zooms', () => {
  it('stands at one size, its tip 8 px over the middle of the shape\'s upper edge on the screen, however large the shape is there', () => {
    const { corners, root } = oneShape()
    const cameras = [flat(0.08), flat(0.212), flat(1), lens(6000), lens(2500), lens(700)]
    const widths: number[] = []
    for (const camera of cameras) {
      const item = boxSeen(corners, root, camera, STAGE)
      if (!item) throw new Error('the shape is not seen')
      widths.push(item.width)
      const standing = standingOf({ item, own: null, ring: 0, marks: [], sign: null, size: SIZE_PX.medium, stage: STAGE, was: null })
      expect(standing?.side).toBe('down')
      expect(standing?.tip.x).toBeCloseTo(item.x + item.width / 2, 6)
      expect(standing?.tip.y).toBeCloseTo(item.y - TIP_GAP, 6)
      expect([standing?.box.width, standing?.box.height]).toEqual([32, 42])
    }
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(8)
  })
})
