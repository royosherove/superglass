// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MIN_HEIGHT } from '../../commands/arrange'
import { createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID, SankeyHand } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { IDLE, useHandleState } from './handleStore'
import { startHeight } from './nodeDrags'

/**
 * The handle of the height pulled on bars of a Sankey: the budget of the model's tests, laid out by the store,
 * with a plain box beside it and the grid off, so that a pull of so many pixels is as many units.
 *
 * The scene is a stand-in camera under which a pointer one pixel further up the screen is one unit further up
 * the upright through the handle.
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: () => null,
  screenToPlane: () => null,
  screenToVertical: (_x: number, y: number) => 1000 - y,
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../interaction', () => ({ interaction: { claimPointer: vi.fn() } }))

const BOX = 'box'
const PRESSED = { x: 300, y: 400 }
const AT = { x: 0, y: 0, z: 0 }

const store = () => useDoc.getState()
const doc = (): ArchDocument => store().doc
const height = (id: ID): number => doc().nodes[id].size.height
const hand = (): Record<ID, SankeyHand> | undefined => doc().sankeys!.sk1.hand

const pointer = (up: number) => ({ bubbles: true, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: PRESSED.x, clientY: PRESSED.y - up })

/** The handle of these shapes pressed: the first is the one that it stands at. */
function press(ids: readonly ID[]): void {
  const native = new PointerEvent('pointerdown', pointer(0))
  startHeight({ clientX: PRESSED.x, clientY: PRESSED.y, button: 0, pointerId: 1, pointerType: 'mouse', nativeEvent: native, stopPropagation: () => {} } as unknown as ThreeEvent<PointerEvent>, ids, AT, 'ns-resize')
}

/** The pointer taken so many pixels up the screen from where it pressed, or let go there. */
const fire = (type: 'pointermove' | 'pointerup', up: number): boolean => window.dispatchEvent(new PointerEvent(type, pointer(up)))

/** Everything of a shape but how tall it is. */
const butHeight = (from: ArchDocument, id: ID) => ({ ...from.nodes[id], size: { ...from.nodes[id].size, height: 0 } })

beforeEach(() => {
  const file = budget()
  file.nodes[BOX] = createNode({ id: BOX, layerId: file.layers[0].id, kind: 'box', x: 0, z: 700, label: 'Box' })
  file.settings = { ...file.settings, snapToGrid: false }
  store().setDocument(file)
  useUI.setState({ toasts: [], gesture: null })
  useHandleState.setState({ ...IDLE })
})

describe('the handle of the height pulled on a bar of a Sankey', () => {
  it('makes the bar that much taller by hand and changes nothing else of it: the record says the height at every step and once let go, and one Undo gives the drawing back', () => {
    const before = doc()
    const stood = height('Rent')
    press(['Rent'])
    fire('pointermove', 30)
    expect(height('Rent')).toBe(stood + 30)
    expect(hand()).toEqual({ Rent: { height: stood + 30 } })
    fire('pointermove', 42)
    fire('pointerup', 42)
    expect(height('Rent')).toBe(stood + 42)
    expect(hand()).toEqual({ Rent: { height: stood + 42 } })
    expect(butHeight(doc(), 'Rent')).toEqual(butHeight(before, 'Rent'))
    for (const other of ['Budget', 'Food', 'Salary', BOX]) expect(doc().nodes[other]).toEqual(before.nodes[other])
    expect(store().past).toHaveLength(1)
    store().undo()
    expect(doc()).toBe(before)
  })

  it('pulled down holds at the least height of a shape, and the record says that height', () => {
    press(['Rent'])
    fire('pointermove', -(height('Rent') + 60))
    fire('pointerup', -(height('Rent') + 60))
    expect(height('Rent')).toBe(MIN_HEIGHT)
    expect(hand()).toEqual({ Rent: { height: MIN_HEIGHT } })
  })

  it('puts the bar and the record back at Escape, and leaves no step of Undo', () => {
    const before = doc()
    press(['Rent'])
    fire('pointermove', 50)
    expect(height('Rent')).not.toBe(before.nodes.Rent.size.height)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(doc()).toBe(before)
    expect(store().past).toHaveLength(0)
    expect(useHandleState.getState().pressed).toBeNull()
  })

  it('keeps the place that the record says of the bar by hand, and adds the height to it', () => {
    store().apply((draft) => void (draft.nodes.Rent.position.x -= 120), { byHand: true })
    const said = hand()!.Rent
    expect(said.x).toBe(-120)
    const put = { ...doc().nodes.Rent.position }
    press(['Rent'])
    fire('pointermove', 20)
    fire('pointerup', 20)
    expect(hand()).toEqual({ Rent: { ...said, height: height('Rent') } })
    expect(doc().nodes.Rent.position).toEqual(put)
  })

  it('makes several bars and a box under one handle taller by as much: the record says each bar, in one step of Undo', () => {
    const before = doc()
    const stood = { Rent: height('Rent'), Budget: height('Budget'), [BOX]: height(BOX) }
    press(['Rent', 'Budget', BOX])
    fire('pointermove', 25)
    fire('pointerup', 25)
    expect({ Rent: height('Rent'), Budget: height('Budget'), [BOX]: height(BOX) }).toEqual({ Rent: stood.Rent + 25, Budget: stood.Budget + 25, [BOX]: stood[BOX] + 25 })
    expect(hand()).toEqual({ Rent: { height: stood.Rent + 25 }, Budget: { height: stood.Budget + 25 } })
    expect(butHeight(doc(), 'Budget')).toEqual(butHeight(before, 'Budget'))
    expect(store().past).toHaveLength(1)
  })

  it('leaves the drawing of before and no step where the pull ends at the height it began with', () => {
    const before = doc()
    press(['Rent'])
    fire('pointermove', 30)
    fire('pointermove', 0)
    fire('pointerup', 0)
    expect(doc()).toBe(before)
    expect(store().past).toHaveLength(0)
  })
})
