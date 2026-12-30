import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { editCommands } from '../../../commands/defs/edit'
import { registerCommands, runCommand } from '../../../commands/registry'
import { layersDown } from '../../../model/layersApart'
import { createNode } from '../../../model/defaults'
import { bakeryStack } from '../../../model/testing/bakeryStack'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { setPosition } from '../../../ui/inspector/edits'
import { bridge } from '../../bridge'
import { viewGoesAlong } from '../../viewGoesAlong'
import type { Mods, PointerSample } from '../pointer'
import { useVisuals } from '../visuals'
import { ZONE_ELSEWHERE_SAYS } from '../zoneElsewhere'
import { createMoveGesture } from './move'

/*
 * A hand that moves shapes of the bakery in the flat view that draws its layers apart: the kitchen 440 and the
 * stores 880 further down the page than the file has them. The stage is a stand-in camera that looks straight down
 * with one pixel per world unit: a pointer at client (x, y) is over the point (x, z = y) of the page.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: { panBy: vi.fn(), getPose: () => ({ position: { x: 0, y: 5000, z: 0 }, target: { x: 0, y: 0, z: 0 }, projection: 'orthographic', zoom: 1 }) }, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({ stageOrigin: () => ({ left: 0, top: 0 }), isOverStage: () => true }))

const NONE: Mods = { shift: false, alt: false, mod: false }
/** The key that turns snapping off. */
const NO_SNAP: Partial<Mods> = { mod: true }
const doc = (): ArchDocument => useDoc.getState().doc
const place = (id: ID): Vec2 => ({ ...doc().nodes[id].position })
const seen = (id: ID): Vec2 => ({ ...withShapesOnStage(doc()).nodes[id].position })
const text = (): string => serializeDocument(doc())
const panned = vi.mocked(bridge.camera!.panBy)

/** A drag of that shape, pressed where it is seen: `held` is asked while the pointer is out. */
function drag(id: ID, by: Vec2, mods: Partial<Mods> = {}, held: () => void = () => {}, back = false): void {
  const from = seen(id)
  const at = (step: Vec2): PointerSample => ({ clientX: from.x + step.x, clientY: from.z + step.z, mods: { ...NONE, ...mods } })
  const gesture = createMoveGesture({ ...at({ x: 0, z: 0 }), pointerId: 1, pointerType: 'mouse' }, id, null)
  gesture.move(at({ x: by.x / 2, z: by.z / 2 }))
  gesture.move(at(by))
  held()
  const end = back ? { x: 0, z: 0 } : by
  if (back) gesture.move(at(end))
  gesture.release(at(end))
}

function open(change: (made: ArchDocument) => void = () => {}, view: '2d' | '3d' = '2d', apart = true): void {
  const made = bakeryStack(apart)
  made.settings.snapToGrid = false
  change(made)
  useUI.setState({ toasts: [], viewMode: view, gesture: null })
  useDoc.getState().setDocument(made)
  useUI.getState().clearSelection()
  panned.mockClear()
}

beforeAll(() => registerCommands(editCommands()))

let stop = (): void => {}
beforeEach(() => {
  open()
  stop = viewGoesAlong()
})
afterEach(() => {
  stop()
  useUI.getState().holdPhase(null)
  useDoc.getState().setPhaseForNew(null)
  useUI.setState({ viewMode: '2d' })
})

describe('a drag in the flat view that draws the layers apart', () => {
  it('a shape lands where it is let go, the file has that step on its own layer, and one Undo takes it back', () => {
    const before = text()
    drag('Stores2', { x: 47, z: 33 })
    expect(place('Stores2')).toEqual({ x: 347, z: 33 })
    expect(seen('Stores2')).toEqual({ x: 347, z: 913 })
    expect(doc().nodes.Stores2.layerId).toBe('Stores')
    expect(useUI.getState().toasts).toEqual([])
    expect(useDoc.getState().past).toHaveLength(1)
    expect(panned).not.toHaveBeenCalled()
    useDoc.getState().undo()
    expect(text()).toBe(before)
  })

  it('over the part of another layer a shape stays on its own, and while it is held nothing else moves', () => {
    const stood = ['Shop1', 'Kitchen1', 'Stores2'].map(seen)
    drag('Stores1', { x: 137, z: -391 }, NO_SNAP, () => {
      expect(seen('Stores1')).toEqual({ x: 137, z: 489 })
      expect(['Shop1', 'Kitchen1', 'Stores2'].map(seen)).toEqual(stood)
    })
    expect(doc().nodes.Stores1).toMatchObject({ layerId: 'Stores', position: { x: 137, z: -391 } })
  })

  it('a layer that begins higher then lies further down, and the view goes along by as much; a step back takes the view back', () => {
    drag('Stores1', { x: 137, z: -391 }, NO_SNAP)
    const further = seen('Stores1').z - 489
    expect(further).toBe(layersDown(doc()).get('Stores')! - 880)
    expect(further).toBeGreaterThan(0)
    expect(panned.mock.calls).toEqual([[0, further, { animate: false }]])
    useDoc.getState().undo()
    expect(panned).toHaveBeenLastCalledWith(0, -further, { animate: false })
  })

  it('shapes of two layers go by one step, and the bends between them go along in the file', () => {
    open((made) => void (made.edges['Kitchen1-Stores1'].waypoints = [{ x: -120, z: 40 }]))
    useUI.getState().select({ nodeIds: ['Kitchen1', 'Stores1'] })
    drag('Stores1', { x: 60, z: 25 })
    expect(['Kitchen1', 'Stores1'].map(place)).toEqual([{ x: 60, z: 25 }, { x: 60, z: 25 }])
    expect(doc().edges['Kitchen1-Stores1'].waypoints).toEqual([{ x: -60, z: 65 }])
  })

  it('a shape lines up with its neighbours where they are seen, and with the grid', () => {
    drag('Kitchen1', { x: 40, z: 203 }, {}, () => expect(useVisuals.getState().guides.length).toBeGreaterThan(0))
    expect(place('Kitchen1')).toEqual({ x: 40, z: 200 })
    open((made) => void (made.settings.snapToGrid = true))
    drag('Kitchen2', { x: 611, z: 67 })
    expect([place('Kitchen2').x % doc().settings.gridSize, place('Kitchen2').z % doc().settings.gridSize].map(Math.abs)).toEqual([0, 0])
  })

  it('a pointer that comes back to its press has moved nothing, whatever digits the place has', () => {
    open((made) => void (made.nodes.Kitchen2.position = { x: 300, z: 1 / 3 }))
    const before = doc()
    drag('Kitchen2', { x: 50, z: 70 }, {}, () => {}, true)
    expect(doc()).toBe(before)
    expect(useDoc.getState().past).toHaveLength(0)
  })

  it('with Option a copy goes and the shape stays', () => {
    drag('Kitchen1', { x: -300, z: 20 }, { alt: true })
    const [copy] = Object.values(doc().nodes).filter((shape) => !bakeryStack().nodes[shape.id])
    expect(copy).toMatchObject({ layerId: 'Kitchen', position: { x: -300, z: 20 } })
    expect(place('Kitchen1')).toEqual({ x: 0, z: 0 })
  })

  it('a zone takes what stands in it on its own layer', () => {
    open((made) => void (made.nodes.Room = createNode({ id: 'Room', kind: 'zone', layerId: 'Kitchen', x: 150, z: 100, size: { width: 520, depth: 380 } })))
    drag('Room', { x: 33, z: 41 })
    expect(['Kitchen1', 'Kitchen4', 'Shop1', 'Stores1'].map(place)).toEqual([{ x: 33, z: 41 }, { x: 333, z: 241 }, { x: 0, z: 0 }, { x: 0, z: 0 }])
  })

  it('over a zone of another layer a shape stays on its own, and one sentence says so; in a zone of its own nothing is said', () => {
    const benches = (made: ArchDocument): void => {
      for (const layerId of ['Kitchen', 'Shop']) made.nodes[`Bench${layerId}`] = createNode({ id: `Bench${layerId}`, kind: 'zone', layerId, x: 900, z: 100, size: { width: 300, depth: 300 } })
    }
    const said = (): string[] => useUI.getState().toasts.map(({ message }) => message)
    open(benches)
    const bench = seen('BenchKitchen')
    drag('Shop1', { x: bench.x, z: bench.z })
    expect(doc().nodes.Shop1.layerId).toBe('Shop')
    expect(said()).toEqual([ZONE_ELSEWHERE_SAYS])
    open(benches)
    drag('Kitchen1', { x: bench.x, z: bench.z - seen('Kitchen1').z })
    expect(said()).toEqual([])
    open(benches, '2d', false)
    drag('Shop1', { x: 900, z: 100 })
    expect(said()).toEqual([])
  })

  it('with a later phase in hand the step counts from that phase on', () => {
    open((made) => {
      made.phases = [
        { id: 'now', name: 'Now' },
        { id: 'spring', name: 'Spring' },
      ]
    })
    useUI.getState().holdPhase({ phase: 'spring', shapes: Object.keys(doc().nodes), gone: [] })
    useDoc.getState().setPhaseForNew('spring')
    drag('Kitchen1', { x: -70, z: 35 })
    expect(doc().nodes.Kitchen1).toMatchObject({ position: { x: 0, z: 0 }, later: [{ from: 'spring', position: { x: -70, z: 35 } }] })
    expect(seen('Kitchen1')).toEqual({ x: -70, z: 475 })
  })

  it.each(['2d', '3d'] as const)('the same drag writes the same in the 3D view as with the switch off (%s)', (view) => {
    const after = (apart: boolean): ArchDocument => {
      open(() => {}, view === '2d' ? (apart ? '3d' : '2d') : '3d', apart)
      drag('Kitchen2', { x: 71, z: -43 })
      return doc()
    }
    const [on, off] = [after(true), after(false)]
    expect(on.nodes).toEqual(off.nodes)
    expect(on.edges).toEqual(off.edges)
  })
})

describe('the other hands that move shapes there', () => {
  it('an arrow key moves by a step in the file, and presses in a row are one step of Undo', () => {
    open((made) => void (made.settings.snapToGrid = true))
    const before = text()
    useUI.getState().select({ nodeIds: ['Kitchen1'] })
    runCommand('edit.nudge.up')
    runCommand('edit.nudge.up')
    expect(place('Kitchen1')).toEqual({ x: 0, z: -2 * doc().settings.gridSize })
    expect(panned.mock.calls.reduce((sum, [, down]) => sum + down, 0)).toBe(seen('Kitchen1').z - 440 + 2 * doc().settings.gridSize)
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(text()).toBe(before)
  })

  it('X and Y are those of the page', () => {
    setPosition(['Kitchen1'], 'x', 90)
    setPosition(['Kitchen1'], 'z', 470)
    expect(place('Kitchen1')).toEqual({ x: 90, z: 30 })
    expect(useUI.getState().toasts).toEqual([])
  })
})
