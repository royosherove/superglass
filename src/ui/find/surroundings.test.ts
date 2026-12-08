// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import type { FakeCamera } from '../../commands/defs/testkit'
import type { CameraPose } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { frameWithSurroundings, surroundingsOf } from './surroundings'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/**
 * The frame of a going, asked of the camera: on the commands' small document (a → b → c in a row on the base
 * layer, 240 apart) with its fourth shape, m, moved far off (a drawing that reaches well beyond the row), in
 * Basic's flat view, on a stage of 1000 x 600 seen from straight above at a tenth of its size: far zoomed out,
 * as a large drawing opens. What the frame is, case by case, is ./frame.test.ts; that the camera ends there is
 * the browser's (e2e/find-item.spec.ts).
 */

const STAGE = { width: 1000, height: 600 }

/** The stage as the scene keeps it for whoever asks its size. */
const stageOf = (size: { width: number; height: number }) => ({ getState: () => ({ size, invalidate: () => {} }) }) as unknown as typeof bridge.store

/** The camera straight above a place of the ground, a unit of the drawing that many pixels. */
const above = (x: number, z: number, pixels: number): CameraPose => ({ position: [x, 1000, z], target: [x, 0, z], projection: 'orthographic', zoom: pixels })

let camera: FakeCamera

/** What the rig's fit was asked: the shapes and the options of each asking. */
const fits = (): unknown[][] => camera.calls.filter(([name]) => name === 'fit').map(([, ...asked]) => asked)

beforeAll(() => registerAllCommands())

beforeEach(() => {
  camera = resetApp()
  useDoc.getState().updateNode('m', { position: { x: 6000, z: 4000 } })
  camera.getPose = () => above(240, 0, 0.1)
  bridge.store = stageOf(STAGE)
  useUI.setState({ appMode: 'basic' })
})

afterEach(() => {
  bridge.store = null
})

describe('the camera is asked for the shape with the shapes its connectors join it to', () => {
  it('by the rig’s own fit, into a part of the stage: one asking, and no least move', () => {
    frameWithSurroundings('b')
    expect(fits()).toHaveLength(1)
    const [ids, options] = fits()[0] as [string[], { into: { x: number; y: number; width: number; height: number }; least?: boolean }]
    expect([...ids].sort()).toEqual(['a', 'b', 'c'])
    expect(ids[0]).toBe('b')
    expect(options.least).toBeUndefined()
    expect(options.into.x).toBeGreaterThanOrEqual(0)
    expect(options.into.y).toBeGreaterThanOrEqual(0)
    expect(options.into.x + options.into.width).toBeLessThanOrEqual(STAGE.width)
    expect(options.into.y + options.into.height).toBeLessThanOrEqual(STAGE.height)
  })

  it('a shape at the end of the row with its one neighbour', () => {
    frameWithSurroundings('c')
    expect((fits()[0] as [string[]])[0]).toEqual(['c', 'b'])
  })

  it('a shape that no connector joins to another: by itself', () => {
    frameWithSurroundings('m')
    expect((fits()[0] as [string[]])[0]).toEqual(['m'])
  })

  it('a neighbour on a layer that is not shown is not looked for', () => {
    const far = useDoc.getState().addLayer({ name: 'Far' })
    useDoc.getState().updateNode('c', { layerId: far })
    useDoc.getState().updateLayer(far, { visible: false })
    frameWithSurroundings('b')
    expect([...(fits()[0] as [string[]])[0]].sort()).toEqual(['a', 'b'])
  })
})

describe('the two bounds, read from the picture', () => {
  it('a drawing that is its one frame: the whole drawing is fitted, as “Fit” does', () => {
    useDoc.getState().removeNodes(['m'])
    frameWithSurroundings('b')
    expect(fits()).toEqual([['all']])
  })

  it('a neighbour is held where the name is still read: one that stands far along the row is left to its connector', () => {
    useDoc.getState().updateNode('c', { position: { x: 3000, z: 0 } })
    frameWithSurroundings('b')
    expect((fits()[0] as [string[]])[0]).toEqual(['b', 'a'])
  })
})

describe('through a lens the name is still read', () => {
  /** The camera of the 3D view, looking down at the row from the south-east, a unit of the drawing that many pixels where it looks. */
  const fromAbove = (projection: CameraPose['projection'], pixels: number): CameraPose => ({ position: [240 + 600, 700, 600], target: [240, 0, 0], projection, zoom: pixels })

  /** The shapes the camera is asked to frame for the middle shape of the row, seen from that camera. */
  const framedFor = (pose: CameraPose): string[] => {
    camera.calls.length = 0
    camera.getPose = () => pose
    frameWithSurroundings('b')
    return (fits()[0] as [string[]])[0]
  }

  beforeEach(() => {
    useUI.setState({ viewMode: '3d' })
    // The row's last shape stands two layers up and well behind: near the eye it is drawn large.
    useDoc.getState().updateNode('c', { layerId: 'top', position: { x: 240, z: 700 } })
  })

  it('without a lens the sizes are as the picture has them: both neighbours are held', () => {
    expect(framedFor(fromAbove('orthographic', 0.1))).toEqual(['b', 'a', 'c'])
  })

  it('with one, the fit backs off for the neighbour near the eye: it is let go, and the nearer one is kept', () => {
    expect(framedFor(fromAbove('perspective', 1))).toEqual(['b', 'a'])
  })
})

describe('into a room the caller has free (the small map’s peek, beside its card)', () => {
  /** The stage less a card 300 px wide that hangs at its left. */
  const ROOM = { x: 300, y: 0, width: STAGE.width - 300, height: STAGE.height }

  it('the shape and what is held with it are fitted into that room, and the asking says so', () => {
    expect(frameWithSurroundings('b', ROOM)).toBe('framed')
    const [ids, options] = fits()[0] as [string[], { into: { x: number; width: number } }]
    expect(ids[0]).toBe('b')
    expect(options.into.x).toBeGreaterThanOrEqual(ROOM.x)
    expect(options.into.x + options.into.width).toBeLessThanOrEqual(ROOM.x + ROOM.width)
  })

  it('the whole drawing is fitted INTO it: a place the caller chose, not the automatic framing', () => {
    useDoc.getState().removeNodes(['m'])
    expect(frameWithSurroundings('b', ROOM)).toBe('whole')
    expect(fits()).toEqual([['all', { into: ROOM }]])
  })

  it('with no room handed the asking is as it was, and what it sent the camera to is said', () => {
    expect(frameWithSurroundings('b')).toBe('framed')
    expect(fits()).toHaveLength(1)
  })
})

describe('a going that is not sent yet says where the camera will go', () => {
  it('asks the camera nothing before it is sent, and one fit when it is', () => {
    const going = surroundingsOf('b')
    expect(going?.asks).toBe('framed')
    expect(fits()).toEqual([])
    going?.send()
    expect(fits()).toHaveLength(1)
    expect((fits()[0] as [string[]])[0][0]).toBe('b')
  })

  it('where there is no stage to measure there is no going', () => {
    bridge.store = null
    expect(surroundingsOf('b')).toBeNull()
  })
})

describe('nothing is asked', () => {
  it('where there is no stage to measure', () => {
    bridge.store = null
    expect(frameWithSurroundings('b')).toBeNull()
    expect(fits()).toEqual([])
  })

  it('of a stage that has no size yet', () => {
    bridge.store = stageOf({ width: 0, height: 0 })
    expect(frameWithSurroundings('b')).toBeNull()
    expect(fits()).toEqual([])
  })
})
