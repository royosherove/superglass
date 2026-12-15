import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import { standInStage } from '../scene/overlay/testing/fakeStage'
import { addConnectedCopy } from '../scene/interaction/create'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { revealNodes } from './context'

/** A stage 1000 x 800 px at the window's top left-hand corner. */
const STAGE = { left: 0, top: 0, right: 1000, bottom: 800, width: 1000, height: 800 }
const POSE: CameraPose = { position: [600, 800, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }

/** Straight down on the origin, a pixel to the unit: the flat view. */
function parallel(): THREE.Camera {
  const camera = new THREE.OrthographicCamera(-500, 500, 400, -400, 1, 5000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** The 3D view through its lens, over the south-east corner. */
function lens(): THREE.Camera {
  const camera = new THREE.PerspectiveCamera(35, STAGE.width / STAGE.height, 1, 10000)
  camera.position.set(...POSE.position)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  return camera
}

/** A shape in the middle of the stage and one far off it to the east. */
function twoShapes(): ArchDocument {
  const doc = createDocument('Test')
  for (const [id, x] of [['here', 0], ['far', 3000]] as const) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z: 0 })
  return doc
}

const camera = { fit: vi.fn(), panBy: vi.fn(), setPose: vi.fn(async () => {}), getPose: () => POSE }

/** What was asked of the camera, call by call. */
function asked() {
  return { fit: camera.fit.mock.calls, panBy: camera.panBy.mock.calls, setPose: camera.setPose.mock.calls }
}

function stageWith(view: THREE.Camera, appMode: 'factory' | 'basic'): void {
  standInStage({ camera: view, gl: { domElement: { getBoundingClientRect: () => STAGE } } })
  bridge.camera = camera as unknown as CameraApi
  useUI.setState({ appMode })
}

beforeEach(() => {
  useDoc.getState().setDocument(twoShapes())
  useUI.setState({ selection: { nodeIds: [], edgeIds: [] }, editing: null })
  vi.clearAllMocks()
})

afterEach(() => {
  bridge.store = null
  bridge.camera = null
  useUI.setState({ appMode: 'factory', editing: null })
})

describe('bringing shapes into view from a command', () => {
  it('in the AI factory interface asks the camera’s rig for the least move: the new shapes first, the one they were added beside last', () => {
    for (const view of [parallel(), lens()]) {
      vi.clearAllMocks()
      stageWith(view, 'factory')
      revealNodes(['far'], 'here')
      expect(asked()).toEqual({ fit: [[['far', 'here'], { least: true }]], panBy: [], setPose: [] })
    }
  })

  it('names the shapes alone where none stands beside them', () => {
    stageWith(parallel(), 'factory')
    revealNodes(['far', 'here'])
    expect(asked().fit).toEqual([[['far', 'here'], { least: true }]])
  })

  it('in Basic pans the flat view itself, just far enough, and asks the rig for nothing', () => {
    stageWith(parallel(), 'basic')
    revealNodes(['far'], 'here')
    // the shape's east edge is 3080 units, and pixels, from the middle: 56 px inside the stage's right edge it has travelled 2636 px
    expect(asked()).toEqual({ fit: [], panBy: [[2636, -0]], setPose: [] })
  })

  it('in Basic slides the camera over the ground through the lens: its height is kept', () => {
    stageWith(lens(), 'basic')
    revealNodes(['far'], 'here')
    const { fit, panBy, setPose } = asked()
    expect(fit).toEqual([])
    expect(panBy).toEqual([])
    expect(setPose).toHaveLength(1)
    const pose = (setPose[0] as unknown as [CameraPose])[0]
    expect(pose.position[1]).toBe(POSE.position[1])
    expect(pose.position[0]).toBeGreaterThan(POSE.position[0] + 1000)
  })

  it('asks nothing for no shapes, and nothing before the stage is there', () => {
    stageWith(parallel(), 'factory')
    revealNodes([])
    bridge.camera = null
    revealNodes(['far'])
    expect(asked()).toEqual({ fit: [], panBy: [], setPose: [] })
  })
})

describe('a shape pulled out of a dot is brought into view as a command brings one', () => {
  for (const [name, view, appMode] of [
    ['Basic, the flat view', parallel, 'basic'],
    ['Basic, through the lens', lens, 'basic'],
    ['the AI factory interface, the flat view', parallel, 'factory'],
    ['the AI factory interface, through the lens', lens, 'factory'],
  ] as const) {
    it(`${name}: what the pointer asks of the camera is what revealNodes([new], source) asks`, () => {
      stageWith(view(), appMode)
      const added = addConnectedCopy('here', 'e', { x: 3000, z: 400 })
      if (!added) throw new Error('a shape was added')
      const byPointer = structuredClone(asked())
      expect(byPointer.fit.length + byPointer.panBy.length + byPointer.setPose.length).toBe(1)
      vi.clearAllMocks()
      revealNodes([added], 'here')
      expect(asked()).toEqual(byPointer)
    })
  }
})
