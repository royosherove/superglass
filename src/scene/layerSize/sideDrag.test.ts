// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { Rect2 } from '../../model/geometry'
import { keepSheetBox, sheetBoxKept } from '../../model/layerSheet'
import { rectSheetBox } from '../../model/sheetPlace'
import type { ArchDocument, Layer } from '../../model/types'
import { EXTENT, parseDocument, serializeDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { IDLE, useHandleState } from '../handles/handleStore'
import { GIVE_MOST_PX } from '../layerRaise/give'
import { layerSheet } from '../stage/sheets/sheetBox'
import { useSideBeyond } from './sideBeyond'
import { beginSideDrag, sideHandleId } from './sideDrag'
import { sideGive } from './sideGive'
import type { Side } from './sides'

/*
 * A drag of a side of a sheet on the real stores. The stage is stood in for by one rule: a pixel across the
 * page is a unit along x, a pixel down the page is a unit along z. Where `stage.lost` is set, the pointer has a
 * place on the plane that is no number.
 */

const stage = vi.hoisted(() => ({ lost: false }))

vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  screenToPlane: (clientX: number, clientY: number, planeY: number) => ({ x: stage.lost ? Number.NaN : clientX, y: planeY, z: stage.lost ? Number.NaN : clientY }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

/** Two layers: two shapes on the ground, none on the upper one. */
function drawing(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Ground', 0, 'ground'), createLayer('Upper', 1, 'upper')]
  doc.groundLayerId = 'ground'
  doc.nodes.a = createNode({ id: 'a', layerId: 'ground', x: -300, z: -100 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'ground', x: 500, z: 260 })
  return doc
}

const store = () => useDoc.getState()
const layer = (id = 'ground'): Layer => store().doc.layers.find((l) => l.id === id)!
const sheet = (id = 'ground'): Rect2 => layerSheet(store().doc, id)
const toasts = () => useUI.getState().toasts.map((t) => t.message)

/** Where the pointer is on the page: the press, and each move after it. */
let pointer = { x: 0, y: 0 }

/** A press of the main mouse button on that side of the sheet of a layer, at the middle of the sheet across the other way. */
function press(side: Side, layerId = 'ground', keys: Partial<Record<'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey', boolean>> = {}): boolean {
  const at = sheet(layerId)
  const x = side.endsWith('X') ? at[side] : (at.minX + at.maxX) / 2
  const z = side.endsWith('Z') ? at[side] : (at.minZ + at.maxZ) / 2
  pointer = { x, y: z }
  const native = new PointerEvent('pointerdown', { button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: z })
  const event = { clientX: x, clientY: z, button: 0, pointerId: 1, pointerType: 'mouse', shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...keys, point: { x, y: 0, z }, nativeEvent: native, stopPropagation: () => {} }
  return beginSideDrag(event as unknown as ThreeEvent<PointerEvent>, layerId, side, 'ew-resize')
}

/** The pointer goes that many px on from where it is, in two moves. */
function dragBy(x: number, y: number): void {
  for (const share of [0.5, 1]) {
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: pointer.x + x * share, clientY: pointer.y + y * share }))
  }
  pointer = { x: pointer.x + x, y: pointer.y + y }
}

const letGo = () => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: pointer.x, clientY: pointer.y }))
const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

beforeEach(() => {
  store().setDocument(drawing())
  useUI.setState({ activeLayerId: 'ground', viewMode: '3d', gesture: null, toasts: [], selection: { nodeIds: [], edgeIds: [] }, pickedHomeLoopId: null })
  useHandleState.setState({ ...IDLE })
  stage.lost = false
})

describe('a drag of a side of the sheet of the layer in hand', () => {
  it('writes the four numbers of the sheet at its first step, in steps of the grid, as one step of Undo', () => {
    const before = sheet()
    const steps = store().past.length
    expect(sheetBoxKept(layer())).toBeNull()
    expect(press('maxX')).toBe(true)
    dragBy(64, 9)
    expect(useUI.getState().gesture).toBe('layerSize')
    expect(useHandleState.getState().pressed).toBe(sideHandleId('ground', 'maxX'))
    const after = { ...before, maxX: before.maxX + 60 }
    expect(sheetBoxKept(layer())).toEqual(rectSheetBox(after))
    expect(sheet()).toEqual(after)
    letGo()
    expect(useUI.getState().gesture).toBeNull()
    expect(store().past.length).toBe(steps + 1)
    store().undo()
    expect(sheetBoxKept(layer())).toBeNull()
    expect(sheet()).toEqual(before)
  })

  it('stops at the shapes of the layer with the margin around them, and gives a little there until it is let go', () => {
    press('maxX')
    dragBy(400, 0)
    const wide = sheet()
    letGo()
    press('maxX')
    dragBy(-5000, 0)
    const b = store().doc.nodes.b
    const grid = store().doc.settings.gridSize
    expect(sheet()).toEqual({ ...wide, maxX: Math.ceil((b.position.x + b.size.width / 2 + grid) / grid) * grid })
    expect(sideGive('ground', 'maxX')).toBeGreaterThan(0)
    expect(sideGive('ground', 'maxX')).toBeLessThanOrEqual(GIVE_MOST_PX)
    letGo()
    expect(sideGive('ground', 'maxX')).toBe(0)
    // No shape is outside the sheet that is kept: the sheet is drawn as it is written.
    expect(sheet()).toEqual({ ...wide, maxX: sheet().maxX })
    expect(rectSheetBox(sheet())).toEqual(sheetBoxKept(layer()))
  })

  it('is put back by Escape, with nothing to undo', () => {
    const before = store().doc
    const steps = store().past.length
    press('minZ')
    dragBy(0, -200)
    expect(sheetBoxKept(layer())).not.toBeNull()
    escape()
    expect(store().doc).toBe(before)
    expect(store().past.length).toBe(steps)
    expect(useUI.getState().gesture).toBeNull()
  })

  it('that ends where it began writes nothing and is no step of Undo', () => {
    const before = store().doc
    const steps = store().past.length
    press('minX')
    dragBy(-120, 0)
    dragBy(120, 0)
    expect(sheetBoxKept(layer())).toBeNull()
    letGo()
    expect(store().doc).toBe(before)
    expect(store().past.length).toBe(steps)
  })

  it('let go where it was pressed is a click on empty space: what was selected is selected no more, and nothing is written', () => {
    const before = store().doc
    const steps = store().past.length
    useUI.getState().select({ nodeIds: ['a'] })
    press('minZ')
    letGo()
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(store().doc).toBe(before)
    expect(store().past.length).toBe(steps)
  })

  it('let go where it was pressed lets a picked loop go', () => {
    useUI.getState().pickHomeLoop('h1')
    press('minZ')
    letGo()
    expect(useUI.getState().pickedHomeLoopId).toBeNull()
  })

  it('that travels keeps what is selected and the loop that is picked', () => {
    useUI.getState().select({ nodeIds: ['a'] })
    press('maxX')
    dragBy(64, 0)
    letGo()
    expect(useUI.getState().selection.nodeIds).toEqual(['a'])
    useUI.getState().pickHomeLoop('h1')
    press('maxX')
    dragBy(64, 0)
    letGo()
    expect(useUI.getState().pickedHomeLoopId).toBe('h1')
  })

  it('sizes the sheet of a layer with no shape down to its least size', () => {
    useUI.setState({ activeLayerId: 'upper' })
    press('maxX', 'upper')
    dragBy(600, 0)
    letGo()
    press('maxX', 'upper')
    dragBy(-5000, 0)
    letGo()
    const kept = sheetBoxKept(layer('upper'))!
    expect(kept.width).toBe(320)
    expect(Object.values(kept).every(Number.isInteger)).toBe(true)
  })

  it('pulled 900,000 units out writes whole numbers that a file reads back as written', () => {
    press('maxZ')
    dragBy(0, 900_000)
    letGo()
    const kept = sheetBoxKept(layer())!
    expect(kept.depth).toBe(EXTENT)
    expect(Object.values(kept).every(Number.isInteger)).toBe(true)
    const read = parseDocument(JSON.parse(serializeDocument(store().doc)))
    expect(read.repairs).toBe(0)
    expect(sheetBoxKept(read.doc.layers[0])).toEqual(kept)
  })

  it('waits where it is while the pointer has no place on the plane that is a number', () => {
    press('maxX')
    dragBy(100, 0)
    const held = sheet()
    stage.lost = true
    dragBy(300, 0)
    expect(sheet()).toEqual(held)
    letGo()
    expect(sheet()).toEqual(held)
  })

  it.each(['shiftKey', 'altKey', 'ctrlKey', 'metaKey'] as const)('is not begun by a press with %s held: that press is the stage’s', (key) => {
    const before = store().doc
    expect(press('maxX', 'ground', { [key]: true })).toBe(false)
    dragBy(100, 0)
    letGo()
    expect(store().doc).toBe(before)
    expect(useHandleState.getState().pressed).toBeNull()
  })

  it('takes no side of a locked layer in hand: the press says why once and is no drag of a side', () => {
    store().updateLayer('ground', { locked: true })
    const before = store().doc
    expect(press('maxX')).toBe(false)
    dragBy(100, 0)
    expect(useUI.getState().gesture).toBeNull()
    expect(useHandleState.getState().pressed).toBeNull()
    dragBy(100, 0)
    letGo()
    expect(store().doc).toBe(before)
    expect(toasts()).toEqual(['“Ground” is locked: unlock it to size its sheet'])
  })

  it('ends the moment another hand locks its layer: no more is written, what was sized and the lock stay, and it says why once', () => {
    const steps = store().past.length
    press('maxX')
    dragBy(100, 0)
    const sized = sheetBoxKept(layer())
    expect(sized).not.toBeNull()
    store().updateLayer('ground', { locked: true })
    dragBy(200, 0)
    expect(sheetBoxKept(layer())).toEqual(sized)
    expect(useUI.getState().gesture).toBeNull()
    expect(useHandleState.getState().pressed).toBeNull()
    dragBy(60, 0)
    letGo()
    expect(sheetBoxKept(layer())).toEqual(sized)
    expect(layer().locked).toBe(true)
    expect(toasts()).toEqual(['“Ground” is locked: unlock it to size its sheet'])
    expect(store().past.length).toBe(steps + 1)
  })

  it('says a layer of a long name cut, on one line, with no mark that turns the text after it', () => {
    const turn = String.fromCodePoint(0x202e)
    store().updateLayer('ground', { locked: true, name: `${turn}Ground ${'x'.repeat(300)}` })
    press('maxX')
    const [said] = toasts()
    expect(said).not.toContain(turn)
    expect(said.startsWith('“Ground xxx')).toBe(true)
    expect(said.length).toBeLessThan(90)
  })

  it('says, while its pull would give a sheet that a file cannot say, that the side waits: until the pull comes back or ends', () => {
    store().apply((d) => keepSheetBox(d.layers[1], { x: 1_000_000, z: 0, width: 100_000, depth: 1000 }))
    const before = store().doc
    const beyond = () => useSideBeyond.getState().beyond
    press('minX', 'upper')
    expect(beyond()).toBe(false)
    dragBy(2000, 0)
    expect(beyond()).toBe(true)
    expect(store().doc).toBe(before)
    dragBy(-2000, 0)
    expect(beyond()).toBe(false)
    dragBy(2000, 0)
    letGo()
    expect(beyond()).toBe(false)
    expect(store().doc).toBe(before)
  })
})
