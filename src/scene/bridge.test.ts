import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { bridge, invalidate, stageOnPage, worldToScreen } from './bridge'
import { standInStage } from './overlay/testing/fakeStage'
import { drawnAtRest, registerRig } from './stage/Rig'
import type { Rig } from './stage/Rig'

/** The stage as a reader measured it at 1280 x 720: 932 x 614 px, its corner at 52, 80 of the page. */
const STAGE = { left: 52, top: 80, width: 932, height: 614 }

/** A scene on that stage, seen by a camera that looks straight down at the middle of the drawing, one pixel a unit. */
function mount(): void {
  const camera = new THREE.OrthographicCamera(-STAGE.width / 2, STAGE.width / 2, STAGE.height / 2, -STAGE.height / 2, 0.1, 10_000)
  camera.position.set(0, 1000, 0)
  camera.up.set(0, 0, -1)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  standInStage({ gl: { domElement: { getBoundingClientRect: () => ({ ...STAGE, right: STAGE.left + STAGE.width, bottom: STAGE.top + STAGE.height }) } }, camera })
}

afterEach(() => {
  bridge.store = null
})

describe('the stage on the page: the one place that adds the stage’s corner to a point of the stage', () => {
  it('turns pixels of the stage into pixels of the page, and says how large the stage is there', () => {
    mount()
    const stage = stageOnPage()!
    expect(stage.toPage(0, 0)).toEqual({ x: 52, y: 80 })
    expect(stage.toPage(466, 307)).toEqual({ x: 518, y: 387 })
    expect({ width: stage.width, height: stage.height }).toEqual({ width: 932, height: 614 })
  })

  it('is where a point of the diagram is drawn now: `worldToScreen` asks it', () => {
    mount()
    const stage = stageOnPage()!
    // The point the camera looks at is in the middle of the stage; 100 units east and 50 south of it, as many pixels on.
    const middle = worldToScreen({ x: 0, y: 0, z: 0 })!
    expect(middle.x).toBeCloseTo(stage.toPage(466, 307).x, 9)
    expect(middle.y).toBeCloseTo(stage.toPage(466, 307).y, 9)
    expect(middle.behind).toBe(false)
    const east = worldToScreen({ x: 100, y: 0, z: 50 })!
    expect(east.x).toBeCloseTo(618, 9)
    expect(east.y).toBeCloseTo(437, 9)
  })

  it('is where a move of the camera will leave a point: the rig’s `drawnAtRest` asks it, and a point behind the lens is at the stage’s corner', () => {
    mount()
    /** A rig on its way: every point of the ground will be drawn at its own x and z; what is north of the drawing, behind the lens. */
    const onItsWay = { atRest: () => (point: { x: number; z: number }) => (point.z < 0 ? null : { x: point.x, y: point.z }) } as unknown as Rig
    const forget = registerRig(onItsWay)
    try {
      const drawn = drawnAtRest()!
      expect(drawn({ x: 466, y: 0, z: 307 })).toEqual({ x: 518, y: 387, behind: false })
      expect(drawn({ x: 466, y: 0, z: -1 })).toEqual({ x: 52, y: 80, behind: true })
    } finally {
      forget()
    }
  })

  it('is null while the scene is not ready, and so are its two readers', () => {
    expect(stageOnPage()).toBeNull()
    expect(worldToScreen({ x: 0, y: 0, z: 0 })).toBeNull()
    const forget = registerRig({ atRest: () => () => ({ x: 0, y: 0 }) } as unknown as Rig)
    try {
      expect(drawnAtRest()).toBeNull()
    } finally {
      forget()
    }
  })
})

describe('a stand-in stage of a test', () => {
  it('answers a request for a frame and what the test gave it, and nothing more: no size and no `subscribe`; an `invalidate` that the test gave is the one that is called', () => {
    standInStage()
    expect(() => invalidate()).not.toThrow()
    expect(bridge.root?.size).toBeUndefined()
    expect(bridge.store).not.toHaveProperty('subscribe')

    let frames = 0
    standInStage({ size: STAGE, invalidate: () => (frames += 1) })
    invalidate()
    expect(bridge.root?.size).toBe(STAGE)
    expect(frames).toBe(1)
  })
})
