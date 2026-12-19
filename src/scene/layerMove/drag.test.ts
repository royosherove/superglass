// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { registerAllCommands } from '../../commands/defs'
import { doc, press, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { installHotkeys } from '../../commands/registry'
import { createEdge } from '../../model/defaults'
import { layerElevation } from '../../model/layers'
import { keepSheetBox } from '../../model/layerSheet'
import type { Vec2 } from '../../model/types'
import { parseDocument, serializeDocument, WORLD } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import type { NamePress } from '../layerRaise/drag'
import { nameDragged } from '../stage/sheets/nameInHand'
import { layerSheet } from '../stage/sheets/sheetBox'
import { fitSheetsToOwnShapes, sheetsFitOwnShapes } from '../stage/sheets/sheetFit'
import { CLICK_SLOP } from '../stage/sheets/tabHit'
import { followLayerMove, layerMoveTravel } from './drag'

/*
 * A drag of a layer's name across its plane on the real stores: the sample drawing, bottom to top Base (three
 * shapes and two connectors), Mid (one shape) and Top (none), in the 3D view. The stage is stood in for by one
 * rule: a pixel across the page is a unit along x, a pixel down the page is a unit along z. Where `stage.lost`
 * is set, the pointer has a place on the plane that is no number.
 */

const stage = vi.hoisted(() => ({ lost: false }))

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), screenToPlane: (clientX: number, clientY: number, planeY: number) => ({ x: stage.lost ? Number.NaN : clientX, y: planeY, z: clientY }) }))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
  stage.lost = false
})

/** The press: 500 px across and down the page, which the stand-in stage shows as that point of the plane. */
const AT = { x: 500, y: 0, z: 500 }
const store = () => useDoc.getState()
const step = () => doc().settings.gridSize
const places = (...ids: string[]) => ids.map((id) => ({ ...doc().nodes[id].position }))
/** What Undo and the unsaved mark know. */
const kept = (): [number, boolean] => [store().past.length, store().dirty]
const down = (with_: Partial<NamePress> = {}): NamePress => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: AT.x, clientY: AT.z, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...with_ })
/** An event of the pointer that many px from the press. */
const send = (type: string, by: Vec2 = { x: 0, z: 0 }, pointerId = 1) => {
  const event = new window.MouseEvent(type, { clientX: AT.x + by.x, clientY: AT.z + by.z, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: pointerId })
  window.dispatchEvent(event)
}
const pressName = (layerId = 'base', held = false, with_: Partial<NamePress> = {}) => followLayerMove(down(with_), layerId, AT, () => held)
/** The pointer goes that far from the press, in two moves. */
const dragBy = (by: Vec2) => {
  send('pointermove', { x: by.x / 2, z: by.z / 2 })
  send('pointermove', by)
}

describe('a drag of the name of a layer with no key held', () => {
  it('moves the shapes of the layer across its plane in whole steps of the grid, and leaves every other layer', () => {
    const [a, b, c, m] = places('a', 'b', 'c', 'm')
    const heights = doc().layers.map((layer) => layerElevation(doc(), layer.id))
    const wasMoved = pressName()
    dragBy({ x: 3 * step() + 4, z: -2 * step() - 3 })
    const by = { x: 3 * step(), z: -2 * step() }
    expect(places('a', 'b', 'c')).toEqual([a, b, c].map((at) => ({ x: at.x + by.x, z: at.z + by.z })))
    expect(places('m')).toEqual([m])
    expect([wasMoved(), ui().gesture, ui().activeLayerId, nameDragged()]).toEqual([true, 'layerMove', 'base', 'base'])
    // The name goes as far as the pointer has, between two steps of the grid too.
    expect(layerMoveTravel()).toEqual({ x: 3 * step() + 4, z: -2 * step() - 3 })
    send('pointerup', by)
    expect(places('a', 'm')).toEqual([{ x: a.x + by.x, z: a.z + by.z }, m])
    expect([ui().gesture, layerMoveTravel(), nameDragged(), toasts()]).toEqual([null, null, null, []])
    // No room is laid under any layer: the move is across the plane alone.
    expect(store().layerGaps()).toEqual({})
    expect(doc().layers.map((layer) => layerElevation(doc(), layer.id))).toEqual(heights)
  })

  it('is one step of Undo, however many steps of the grid it went', () => {
    const before = places('a', 'b', 'c')
    const was = kept()
    pressName()
    dragBy({ x: 2 * step(), z: 0 })
    dragBy({ x: 5 * step(), z: 3 * step() })
    send('pointerup', { x: 5 * step(), z: 3 * step() })
    expect(kept()).toEqual([was[0] + 1, true])
    press('Mod+Z')
    expect(places('a', 'b', 'c')).toEqual(before)
  })

  it('takes the bend points between two shapes of the layer along, and leaves those of a connector to another layer', () => {
    store().apply((draft) => {
      draft.edges.ab.waypoints = [{ x: 120, z: 80 }]
      draft.edges.am = { ...createEdge({ id: 'am', source: 'a', target: 'm' }), waypoints: [{ x: 0, z: 100 }] }
    })
    pressName()
    dragBy({ x: step(), z: step() })
    send('pointerup', { x: step(), z: step() })
    expect(doc().edges.ab.waypoints).toEqual([{ x: 120 + step(), z: 80 + step() }])
    expect(doc().edges.am.waypoints).toEqual([{ x: 0, z: 100 }])
  })

  it('leaves a locked shape where it is, and says how many stayed once the layer is let go', () => {
    store().apply((draft) => void (draft.nodes.c.locked = true))
    const [a, c] = places('a', 'c')
    pressName()
    dragBy({ x: 2 * step(), z: 0 })
    expect(toasts()).toEqual([])
    send('pointerup', { x: 2 * step(), z: 0 })
    expect(places('a', 'c')).toEqual([{ x: a.x + 2 * step(), z: a.z }, c])
    expect(toasts()).toEqual(['1 locked shape stayed where it was'])
  })

  it('Escape puts the layer back, leaves nothing for Undo and is heard by nothing else', () => {
    const before = places('a', 'b', 'c')
    const was = kept()
    select(['m'])
    pressName()
    dragBy({ x: 4 * step(), z: step() })
    press('Escape')
    expect(places('a', 'b', 'c')).toEqual(before)
    expect([kept(), ui().gesture, layerMoveTravel(), ui().selection.nodeIds]).toEqual([was, null, null, ['m']])
    // The drag is over: the pointer moves nothing more.
    send('pointermove', { x: 8 * step(), z: 0 })
    expect(places('a', 'b', 'c')).toEqual(before)
  })

  it.each(['pointercancel', 'blur'])('%s puts the layer back', (type) => {
    const before = places('a', 'b', 'c')
    const was = kept()
    pressName()
    dragBy({ x: 4 * step(), z: step() })
    if (type === 'blur') window.dispatchEvent(new window.Event('blur'))
    else send(type)
    expect([places('a', 'b', 'c'), kept(), ui().gesture]).toEqual([before, was, null])
  })

  it('a move that ends where it began leaves nothing for Undo', () => {
    const was = kept()
    pressName()
    dragBy({ x: 2 * step(), z: 0 })
    dragBy({ x: 0, z: CLICK_SLOP + 1 })
    send('pointerup')
    expect([kept(), toasts()]).toEqual([was, []])
  })

  it.each<[string, (draft: ReturnType<typeof doc>) => void, string, string]>([
    ['a locked layer', (draft) => void (draft.layers[0].locked = true), 'base', '“Base” is locked: unlock it to move it'],
    ['a hidden layer', (draft) => void (draft.layers[0].visible = false), 'base', '“Base” is hidden: show it to move it'],
    ['a layer whose every shape is locked', (draft) => void (draft.nodes.m.locked = true), 'mid', 'Every shape of “Mid” is locked: unlock one to move the layer'],
  ])('%s is not moved, and one sentence says why', (_what, change, layerId, says) => {
    store().apply(change)
    const before = [places('a', 'b', 'c', 'm'), kept()]
    const wasMoved = pressName(layerId)
    dragBy({ x: 3 * step(), z: 0 })
    send('pointerup', { x: 3 * step(), z: 0 })
    expect([places('a', 'b', 'c', 'm'), kept()]).toEqual(before)
    // The press was a drag all the same: it is no click on the name.
    expect([wasMoved(), ui().gesture, toasts()]).toEqual([true, null, [says]])
  })

  it('a layer with nothing on it moves by the box of its sheet, and the box that a layer keeps goes with its shapes', () => {
    pressName('top')
    dragBy({ x: 3 * step(), z: 0 })
    send('pointerup', { x: 3 * step(), z: 0 })
    const top = doc().layers.find((layer) => layer.id === 'top')
    expect([typeof top?.sheetX, top?.sheetWidth !== undefined, toasts()]).toEqual(['number', true, []])
    const before = top?.sheetX ?? 0
    pressName('top')
    dragBy({ x: -2 * step(), z: step() })
    send('pointerup', { x: -2 * step(), z: step() })
    expect(doc().layers.find((layer) => layer.id === 'top')?.sheetX).toBe(before - 2 * step())
    store().undo()
    expect(doc().layers.find((layer) => layer.id === 'top')?.sheetX).toBe(before)
  })

  it('does nothing until the pointer has gone further than a click may, and stays a hold once the press has become one', () => {
    const before = places('a')
    const wasMoved = pressName()
    send('pointermove', { x: CLICK_SLOP, z: 0 })
    expect([wasMoved(), ui().gesture]).toEqual([false, null])
    send('pointerup', { x: CLICK_SLOP, z: 0 })
    const wasHeld = pressName('base', true)
    dragBy({ x: 3 * step(), z: 0 })
    expect([wasHeld(), ui().gesture, places('a')]).toEqual([false, null, before])
  })

  it.each<[string, Partial<NamePress>]>([
    ['Shift', { shiftKey: true }],
    ['Alt', { altKey: true }],
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['a finger', { pointerType: 'touch' }],
    ['a pen', { pointerType: 'pen' }],
    ['another button', { button: 2 }],
  ])('is not followed with %s', (_what, with_) => {
    const before = places('a')
    const wasMoved = pressName('base', false, with_)
    dragBy({ x: 3 * step(), z: 0 })
    expect([wasMoved(), ui().gesture, places('a')]).toEqual([false, null, before])
  })

  it('does not hear another pointer', () => {
    const before = places('a')
    pressName()
    send('pointermove', { x: 3 * step(), z: 0 }, 2)
    send('pointerup', { x: 3 * step(), z: 0 }, 2)
    expect([ui().gesture, places('a')]).toEqual([null, before])
    dragBy({ x: 3 * step(), z: 0 })
    expect(ui().gesture).toBe('layerMove')
    send('pointerup', { x: 3 * step(), z: 0 })
  })

  it('ends where another drawing comes onto the stage, and writes nothing in it', () => {
    pressName()
    dragBy({ x: 3 * step(), z: 0 })
    const other = sampleDocument()
    store().setDocument(other)
    const before = places('a', 'b', 'c')
    expect([ui().gesture, layerMoveTravel()]).toEqual([null, null])
    send('pointermove', { x: 6 * step(), z: 0 })
    send('pointerup', { x: 6 * step(), z: 0 })
    expect([places('a', 'b', 'c'), kept()]).toEqual([before, [0, false]])
  })
})

describe('a drag of the name of a layer, where the world ends and where nothing is written', () => {
  const far = { x: 5_000_000, z: 0 }

  it('a pointer that runs far out leaves the layer at the bound of the world, whole, and the layer comes back with the pointer', () => {
    const before = places('a', 'b', 'c')
    pressName()
    dragBy(far)
    const out = places('a', 'b', 'c')
    const went = out[0].x - before[0].x
    expect(out).toEqual(before.map((at) => ({ x: at.x + went, z: at.z })))
    expect(Math.max(...out.map((at) => at.x))).toBe(WORLD)
    // What the move wrote is what a file gives back.
    const text = serializeDocument(doc())
    const read = parseDocument(text)
    expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], text])
    send('pointermove', { x: 2 * step(), z: 0 })
    send('pointerup', { x: 2 * step(), z: 0 })
    expect(places('a', 'b', 'c')).toEqual(before.map((at) => ({ x: at.x + 2 * step(), z: at.z })))
    expect(kept()).toEqual([1, true])
  })

  it('a pointer whose place on the plane is no number moves nothing, and one sentence says so once', () => {
    const before = [places('a', 'b', 'c'), kept()]
    pressName()
    stage.lost = true
    dragBy({ x: 3 * step(), z: 0 })
    dragBy({ x: 5 * step(), z: 0 })
    expect([layerMoveTravel(), places('a', 'b', 'c')]).toEqual([null, before[0]])
    send('pointerup', { x: 5 * step(), z: 0 })
    expect([places('a', 'b', 'c'), kept(), toasts()]).toEqual([...before, ['That distance is not a number: the layer stays where it is']])
  })

  it('a layer with nothing on it that is brought back where it began keeps no box and leaves nothing for Undo', () => {
    const was = [doc().layers, kept()]
    pressName('top')
    dragBy({ x: 2 * step(), z: 0 })
    expect(doc().layers.find((layer) => layer.id === 'top')?.sheetX).toBeTypeOf('number')
    dragBy({ x: 0, z: CLICK_SLOP + 1 })
    send('pointerup')
    expect([doc().layers, kept(), toasts()]).toEqual([...was, []])
  })

  it.each([
    ['the shapes of their own layer', true],
    ['the whole drawing', false],
  ])('the sheet of a layer with nothing on it is as large after its first move as before, where sheets fit %s', (_fit, own) => {
    const chosen = sheetsFitOwnShapes()
    fitSheetsToOwnShapes(own)
    try {
      const before = layerSheet(doc(), 'top')
      pressName('top')
      dragBy({ x: 3 * step(), z: -step() })
      send('pointerup', { x: 3 * step(), z: -step() })
      expect(layerSheet(doc(), 'top')).toEqual({ minX: before.minX + 3 * step(), maxX: before.maxX + 3 * step(), minZ: before.minZ - step(), maxZ: before.maxZ - step() })
    } finally {
      fitSheetsToOwnShapes(chosen)
    }
  })
})

describe('a drag of the name of a layer and the operation that moves a layer', () => {
  it('give one drawing from one drawing, to the byte of the saved file', () => {
    // A locked shape, a bend between two shapes that go, a place from a later phase on and a kept box.
    store().apply((draft) => {
      draft.nodes.c.locked = true
      draft.phases = [
        { id: 'p1', name: 'Today' },
        { id: 'p2', name: 'Pilot' },
      ]
      draft.nodes.a.later = [{ from: 'p2', position: { x: draft.nodes.a.position.x + 40, z: draft.nodes.a.position.z + 80 } }]
      const between = Object.values(draft.edges).find((edge) => edge.source.nodeId === 'a' && edge.target.nodeId === 'b') ?? draft.edges[Object.keys(draft.edges)[0]]
      between.waypoints = [{ x: 100, z: 60 }]
      keepSheetBox(draft.layers[0], { x: 100, z: 0, width: 1200, depth: 800 })
    })
    const from = doc()
    const by = { x: 3 * step(), z: -2 * step() }
    pressName()
    dragBy(by)
    send('pointerup', by)
    const byOperation = applyOps(from, [{ op: 'updateLayer', layer: 'base', moveBy: by }])
    expect(byOperation.results[0]).toMatchObject({ movedBy: by, moved: 2, stayed: 1 })
    expect(serializeDocument(doc())).not.toBe(serializeDocument(from))
    expect(serializeDocument(byOperation.doc)).toBe(serializeDocument(doc()))
  })
})
