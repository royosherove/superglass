import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bandDrawnSays, barAddedSays } from '../../../commands/sankeyConnect'
import { createNode } from '../../../model/defaults'
import { readSankeys } from '../../../model/sankey'
import { budget } from '../../../model/testing/sankeys'
import type { ArchDocument, ID, NodeItem } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { Mods, PointerSample, PressInfo } from '../pointer'
import { useVisuals } from '../visuals'
import { createConnectGesture } from './connect'

/**
 * A hand at a bar of a Sankey, against a stand-in camera that looks straight down with one pixel per world
 * unit: a pointer at client (x, y) is over the layer-plane point (x, z = y). The stores, the picking and the
 * settle step are the real ones.
 */
vi.mock('../../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../stage', () => ({
  stageOrigin: () => ({ left: 0, top: 0 }),
  isOverStage: () => true,
}))
vi.mock('../view/dotsLearned', () => ({ dotWasPulled: vi.fn() }))

const NONE: Mods = { shift: false, alt: false, mod: false }
const at = (x: number, y: number): PointerSample => ({ clientX: x, clientY: y, mods: NONE })
const press = (x: number, y: number): PressInfo => ({ ...at(x, y), pointerId: 1, pointerType: 'mouse' })

const doc = (): ArchDocument => useDoc.getState().doc
const bar = (id: ID): NodeItem => doc().nodes[id]
const steps = (): number => useDoc.getState().past.length
const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const bands = () => readSankeys(doc()).bandsOf('sk1')
/** The pointer over the middle of a shape. */
const over = (id: ID): PointerSample => at(bar(id).position.x, bar(id).position.z)
/** A press on the dot at the right of a shape. */
const onRightDot = (id: ID): PressInfo => press(bar(id).position.x + bar(id).size.width / 2 + 10, bar(id).position.z)

beforeEach(() => {
  const drawing = budget()
  drawing.settings.shapeTheme = 'classic'
  // A shape that is no bar, clear of the Sankey's frame.
  drawing.nodes.Plain = createNode({ id: 'Plain', layerId: drawing.layers[0].id, x: 900, z: 200, label: 'Plain' })
  useDoc.getState().setDocument(drawing)
  useUI.setState({ tool: 'select', placing: null, selection: { nodeIds: [], edgeIds: [] }, activeLayerId: drawing.layers[0].id, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, editing: null, gesture: null, toasts: [], dialog: null })
  useVisuals.setState({ marquee: null, guides: [], ghost: null, connection: null, dotHostId: null, hotDot: null, carriedTo: null })
})

describe('a connector pulled out of the dot of a bar', () => {
  it('is a band where it is let go on another bar of the same Sankey, picked, in one undo step', () => {
    const before = doc()
    const pull = createConnectGesture(onRightDot('Rent'), { nodeId: 'Rent', side: 'e' })
    pull.move(over('Food'))
    expect(useVisuals.getState().connection?.targetId).toBe('Food')
    pull.release(over('Food'))
    expect(bands()).toHaveLength(9)
    const band = bands().at(-1)!
    expect(band).toMatchObject({ value: 30, source: { nodeId: 'Rent', side: 'e' }, target: { nodeId: 'Food', side: 'w' }, routing: 'curved' })
    expect(useUI.getState().selection.edgeIds).toEqual([band.id])
    expect(toasts()).toEqual([bandDrawnSays('30', true)])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })

  it('is the plain connector of every drawing where it is let go on a shape that is no bar', () => {
    const pull = createConnectGesture(onRightDot('Rent'), { nodeId: 'Rent', side: 'e' })
    pull.move(over('Plain'))
    pull.release(over('Plain'))
    const made = Object.values(doc().edges).find((edge) => edge.target.nodeId === 'Plain')!
    expect(made.source.nodeId).toBe('Rent')
    expect(made).not.toHaveProperty('sankey')
    expect(bands()).toHaveLength(8)
    expect(toasts()).toEqual([])
  })
})

describe('a click on the dot of a bar', () => {
  it('adds a bar with a band of what the bar had left over, in one undo step', () => {
    const before = doc()
    const click = createConnectGesture(onRightDot('Rent'), { nodeId: 'Rent', side: 'e' })
    click.release(onRightDot('Rent'))
    expect(bands()).toHaveLength(9)
    const added = bands().at(-1)!.target.nodeId
    expect(bands().at(-1)).toMatchObject({ value: 30, source: { nodeId: 'Rent' } })
    expect(readSankeys(doc()).sankeyOfBar(added)?.id).toBe('sk1')
    expect(useUI.getState().editing).toEqual({ type: 'node', id: added })
    expect(toasts()).toEqual([barAddedSays('30', true)])
    expect(steps()).toBe(1)
    useDoc.getState().undo()
    expect(doc()).toBe(before)
  })
})

describe('the Connect tool from one bar to another of the same Sankey', () => {
  it('draws a band', () => {
    useUI.setState({ tool: 'connect' })
    const drag = createConnectGesture(press(bar('Rent').position.x, bar('Rent').position.z), { nodeId: 'Rent', side: null })
    drag.move(over('Food'))
    drag.release(over('Food'))
    expect(bands().at(-1)).toMatchObject({ value: 30, source: { nodeId: 'Rent' }, target: { nodeId: 'Food' } })
    expect(steps()).toBe(1)
  })
})
