// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { RAISE_LAYER } from '../../commands/defs/layerRaise'
import { ONE_LAYER } from '../../commands/defs/reasons'
import { doc, press, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { installHotkeys, shortcutLabel } from '../../commands/registry'
import { layerElevation } from '../../model/layers'
import { useDoc } from '../../store/docStore'
import { invalidate } from '../bridge'
import { CLICK_SLOP } from '../stage/sheets/tabHit'
import { followLayerDrag, layerDragPointer } from './drag'
import type { NamePress } from './drag'
import { looksDownTheStack } from './fromAbove'
import { GIVE_MOST_PX, givePx } from './give'
import { sheetGive } from './sheetGive'

/*
 * A drag of a layer's name on the real stores: three layers, bottom to top Base, Mid and Top, in the 3D view.
 * The stage is stood in for by one line: a pixel up the page is a unit up the stage, wherever the pointer is.
 */

/** How many px up the page the stand-in stage shows a height: one a unit, but for a row that says otherwise. */
const stage = vi.hoisted(() => ({ shows: (height: number) => height }))

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), screenToVertical: (_x: number, clientY: number) => 1000 - clientY, worldToScreen: (p: { y: number }) => ({ x: 50, y: 1000 - stage.shows(p.y), behind: false }), invalidate: vi.fn() }))
vi.mock('./fromAbove', () => ({ looksDownTheStack: vi.fn(() => false) }))

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
  setSpread(240)
  vi.mocked(looksDownTheStack).mockReturnValue(false)
})

const AT = { x: 0, z: 0 }
const store = () => useDoc.getState()
const room = () => ({ ...store().layerGaps() })
const heights = () => doc().layers.map((layer) => layerElevation(doc(), layer.id))
const setSpread = (spread: number) => store().apply((draft) => void (draft.settings.layerSpacing = spread), { history: false })
const spread = () => doc().settings.layerSpacing
/** What Undo and the unsaved mark know. */
const kept = () => [store().past.length, store().dirty]
const down = (with_: Partial<NamePress> = {}): NamePress => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 500, shiftKey: true, altKey: false, ctrlKey: false, metaKey: false, ...with_ })
const send = (type: string, y: number, pointerId = 1, x = 50) => {
  const event = new window.MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: pointerId })
  window.dispatchEvent(event)
}
/** A press on the name of a layer at 500 px down the page; `held` says that the press had become a hold. */
const pressName = (layerId = 'mid', held = false, with_: Partial<NamePress> = {}) => followLayerDrag(down(with_), layerId, AT, () => held)
/** The pointer goes to that many px over the press, in that many moves. */
const dragUp = (px: number, moves = 4) => {
  for (let move = 1; move <= moves; move++) send('pointermove', 500 - (px * move) / moves)
}

describe('a drag of the name of a layer', () => {
  it('raises the layer as far as the pointer goes up, with the layers above it, and leaves every layer beneath', () => {
    const before = heights()
    pressName()
    dragUp(120)
    expect(room()).toEqual({ mid: 120 })
    expect(heights()).toEqual([before[0], before[1] + 120, before[2] + 120])
    send('pointerup', 380)
    expect(room()).toEqual({ mid: 120 })
  })

  it('brings it down again with the layers above it, and no lower than where the drawing has it', () => {
    const before = heights()
    pressName()
    dragUp(120)
    send('pointermove', 440)
    expect(heights()).toEqual([before[0], before[1] + 60, before[2] + 60])
    send('pointermove', 700)
    expect(room()).toEqual({})
    expect(heights()).toEqual(before)
    send('pointerup', 700)
    expect(heights()).toEqual(before)
  })

  it('takes a layer that the keys raised first down to where the drawing has it and no further', () => {
    store().setLayerGap('mid', 240)
    pressName()
    dragUp(-100)
    expect(room()).toEqual({ mid: 140 })
    dragUp(-600)
    send('pointerup', 1100)
    expect(room()).toEqual({})
  })

  it('at a Spread that shows room in part lays the room that shows as the travel of the pointer, and leaves the Spread', () => {
    setSpread(40)
    const before = heights()
    pressName()
    dragUp(60)
    send('pointerup', 440)
    expect(room()).toEqual({ mid: 120 })
    expect(heights()[1] - before[1]).toBeCloseTo(60, 6)
    expect(spread()).toBe(40)
  })

  it('is a way of looking: no step of Undo and no unsaved mark, let go or put back', () => {
    const before = kept()
    pressName()
    dragUp(120)
    expect(kept()).toEqual(before)
    send('pointerup', 380)
    expect(kept()).toEqual(before)
    pressName()
    dragUp(200)
    press('Escape')
    expect(kept()).toEqual(before)
  })

  it('makes the layer the active one as it begins, is the gesture of the stage while the button is down, and is no click', () => {
    ui().setActiveLayer('base')
    const wasDragged = pressName()
    expect([ui().activeLayerId, ui().gesture, wasDragged()]).toEqual(['base', null, false])
    dragUp(30)
    expect([ui().activeLayerId, ui().gesture, wasDragged()]).toEqual(['mid', 'layerRaise', true])
    send('pointerup', 500)
    expect([ui().gesture, wasDragged()]).toEqual([null, true])
  })

  it('writes the store once for each move of the pointer, and not at all where the room stays as it is', () => {
    pressName()
    send('pointermove', 490)
    let writes = 0
    const stop = useDoc.subscribe(() => writes++)
    dragUp(120, 10)
    expect(writes).toBe(10)
    send('pointermove', 380)
    send('pointermove', 380)
    expect(writes).toBe(10)
    // Under the outset the first move lays no room, and the moves after it lay nothing.
    send('pointermove', 520)
    send('pointermove', 560)
    send('pointermove', 600)
    expect(writes).toBe(11)
    stop()
    send('pointerup', 600)
  })

  it('says where its pointer is on the page at each move and asks the stage for a frame, to the side too; it says nothing before the drag begins, after the letting go, after Escape and after a window that lost the focus', () => {
    expect(layerDragPointer()).toBeNull()
    pressName()
    send('pointermove', 500 - CLICK_SLOP)
    expect(layerDragPointer()).toBeNull()
    send('pointermove', 440)
    expect(layerDragPointer()).toEqual({ x: 50, y: 440 })
    const frames = vi.mocked(invalidate).mock.calls.length
    const laid = room()
    send('pointermove', 440, 1, 90)
    expect([layerDragPointer(), room()]).toEqual([{ x: 90, y: 440 }, laid])
    expect(vi.mocked(invalidate).mock.calls.length).toBe(frames + 1)
    send('pointerup', 440, 1, 90)
    expect(layerDragPointer()).toBeNull()

    pressName()
    send('pointermove', 440)
    press('Escape')
    expect(layerDragPointer()).toBeNull()
    send('pointerup', 440)

    pressName()
    send('pointermove', 440)
    window.dispatchEvent(new window.Event('blur'))
    expect(layerDragPointer()).toBeNull()

    // The lowest layer raises nothing: its press is no drag.
    pressName('base')
    send('pointermove', 440)
    expect(layerDragPointer()).toBeNull()
  })

  it('puts the room back at Escape, which nothing else hears, and the drag is over', () => {
    store().setLayerGap('mid', 80)
    select(['a'])
    const wasDragged = pressName()
    dragUp(120)
    expect(room()).toEqual({ mid: 200 })
    press('Escape')
    expect(room()).toEqual({ mid: 80 })
    expect(ui().gesture).toBeNull()
    expect(ui().selection.nodeIds).toEqual(['a'])
    send('pointermove', 300)
    send('pointerup', 300)
    expect(room()).toEqual({ mid: 80 })
    expect(wasDragged()).toBe(true)
  })

  it.each([
    ['a pointer that is cancelled', () => send('pointercancel', 380)],
    ['a window that loses the focus', () => window.dispatchEvent(new window.Event('blur'))],
  ])('puts the room back at %s', (_what, lose) => {
    pressName()
    dragUp(120)
    lose()
    expect(room()).toEqual({})
    expect(ui().gesture).toBeNull()
    send('pointermove', 300)
    expect(room()).toEqual({})
  })
})

describe('a press on a name that is no drag', () => {
  it('stays a press while the pointer is within the reach of a click', () => {
    const wasDragged = pressName()
    send('pointermove', 500 - CLICK_SLOP)
    send('pointerup', 500 - CLICK_SLOP)
    expect([wasDragged(), ui().gesture, room()]).toEqual([false, null, {}])
    send('pointermove', 300)
    expect(room()).toEqual({})
  })

  it('stays a hold once the press has become one', () => {
    const wasDragged = pressName('mid', true)
    dragUp(120)
    expect([wasDragged(), ui().gesture, room()]).toEqual([false, null, {}])
  })

  it.each<[string, Partial<NamePress>]>([
    ['no key held', { shiftKey: false }],
    ['Shift and Alt', { altKey: true }],
    ['Shift and Ctrl', { ctrlKey: true }],
    ['Shift and Cmd', { metaKey: true }],
    ['a finger', { pointerType: 'touch' }],
    ['a pen', { pointerType: 'pen' }],
    ['another button', { button: 2 }],
  ])('is not followed with %s', (_what, with_) => {
    const wasDragged = pressName('mid', false, with_)
    dragUp(120)
    expect([wasDragged(), ui().gesture, room()]).toEqual([false, null, {}])
  })

  it('does not hear another pointer', () => {
    const wasDragged = pressName()
    send('pointermove', 300, 2)
    expect([wasDragged(), room()]).toEqual([false, {}])
    send('pointerup', 500)
  })
})

describe('where nothing can be raised, nothing moves and one sentence says why', () => {
  it('the lowest layer, in the words of the key, once for a drag', () => {
    ui().setActiveLayer('mid')
    const wasDragged = pressName('base')
    dragUp(120, 6)
    send('pointerup', 380)
    expect(toasts()).toEqual(['The bottom layer stays where it is. Raise a layer above it'])
    expect([room(), ui().gesture, ui().activeLayerId, wasDragged()]).toEqual([{}, null, 'mid', true])
  })

  it('the lowest layer where the layers lie together: the Spread is not opened', () => {
    setSpread(0)
    const before = kept()
    pressName('base')
    dragUp(120)
    send('pointerup', 380)
    expect([spread(), kept()]).toEqual([0, before])
    expect(toasts()).toEqual(['The bottom layer stays where it is. Raise a layer above it'])
  })

  it('a drawing of one layer', () => {
    const one = sampleDocument()
    one.layers = [one.layers[0]]
    for (const id of Object.keys(one.nodes)) one.nodes[id].layerId = 'base'
    resetApp(one)
    ui().setViewMode('3d')
    pressName('base')
    dragUp(120)
    expect(toasts()).toEqual([ONE_LAYER])
    expect(room()).toEqual({})
  })

  it('from above, with the keys of Raise layer, once for a page', () => {
    vi.mocked(looksDownTheStack).mockReturnValue(true)
    const wasDragged = pressName()
    dragUp(120)
    send('pointerup', 380)
    const says = `From above a drag cannot raise a layer. Tilt the view, or press ${shortcutLabel(RAISE_LAYER)}.`
    expect(toasts()).toEqual([says])
    expect(says.length).toBeLessThanOrEqual(120)
    expect([room(), ui().gesture, wasDragged()]).toEqual([{}, null, true])
    pressName()
    dragUp(120)
    send('pointerup', 380)
    expect(toasts()).toEqual([says])
    expect(room()).toEqual({})
  })
})

describe('a layer that is pulled lower than it can go', () => {
  /** The pointer goes to that many px under the press. */
  const pull = (px: number) => send('pointermove', 500 + px)
  /** How far the sheet of each layer gives, bottom to top. */
  const gives = () => doc().layers.map((layer) => sheetGive(layer.id))

  afterEach(() => {
    vi.unstubAllGlobals()
    stage.shows = (height) => height
  })

  it('gives by the px that the pointer is under the stop, its sheet alone, and nothing once the pointer is back at the stop or over it', () => {
    pressName()
    for (const under of [40, 10, 70]) {
      pull(under)
      expect(gives()[1], `${under} px under`).toBeCloseTo(givePx(under), 9)
      expect([gives()[0], gives()[2], room()]).toEqual([0, 0, {}])
    }
    pull(0)
    expect(gives()).toEqual([0, 0, 0])
    dragUp(40)
    expect(gives()).toEqual([0, 0, 0])
    send('pointerup', 460)
  })

  it('gives no more than its most for a pull of any length', () => {
    pressName()
    pull(5000)
    expect(gives()[1]).toBeCloseTo(GIVE_MOST_PX, 9)
    send('pointerup', 5500)
  })

  it('gives a layer that was raised before only from where its room is used up', () => {
    store().setLayerGap('mid', 240)
    pressName()
    pull(240)
    expect([room(), gives()]).toEqual([{}, [0, 0, 0]])
    pull(280)
    expect(gives()[1]).toBeCloseTo(givePx(40), 9)
    send('pointerup', 780)
  })

  it('gives a layer with no room of its own that rests on a raised layer, and leaves the raised layer', () => {
    store().setLayerGap('mid', 240)
    pressName('top')
    pull(40)
    expect([gives()[0], gives()[1], room()]).toEqual([0, 0, { mid: 240 }])
    expect(gives()[2]).toBeCloseTo(givePx(40), 9)
    send('pointerup', 540)
  })

  it('at a Spread that shows room in part gives the same for the same pull under the stop', () => {
    setSpread(40)
    store().setLayerGap('mid', 120)
    pressName()
    pull(60)
    expect([room(), gives()]).toEqual([{}, [0, 0, 0]])
    pull(100)
    expect(gives()[1]).toBeCloseTo(givePx(40), 9)
    send('pointerup', 600)
  })

  it('stands the sheet lower by the px of the curve where the stage shows a unit as more px near the stop than far under it', () => {
    stage.shows = (height) => (height * height) / 500
    pressName()
    for (const under of [10, 100]) {
      pull(under)
      const pulled = stage.shows(500) - stage.shows(500 - under)
      expect(stage.shows(500) - stage.shows(500 - gives()[1]), `${under} units under`).toBeCloseTo(givePx(pulled), 2)
    }
    send('pointerup', 600)
  })

  it.each<[string, () => void]>([
    ['the letting go', () => send('pointerup', 540)],
    ['Escape', () => press('Escape')],
    ['a pointer that is lost', () => send('pointercancel', 540)],
    ['a window that loses the focus', () => window.dispatchEvent(new window.Event('blur'))],
    ['another drawing that comes onto the stage', () => store().newDocument('another')],
  ])('stands at its place again at %s, and the stage is asked for that frame', (_end, end) => {
    pressName()
    pull(40)
    expect(gives()[1]).toBeGreaterThan(0)
    const frames = vi.mocked(invalidate).mock.calls.length
    end()
    expect(sheetGive('mid')).toBe(0)
    expect(vi.mocked(invalidate).mock.calls.length).toBeGreaterThan(frames)
  })

  it('gives nothing while no name is dragged: before a press, at a press that stays a click, and on the lowest layer', () => {
    expect(gives()).toEqual([0, 0, 0])
    pressName()
    send('pointermove', 500 + CLICK_SLOP)
    expect(gives()).toEqual([0, 0, 0])
    send('pointerup', 500 + CLICK_SLOP)
    pressName('base')
    pull(40)
    expect(gives()).toEqual([0, 0, 0])
  })

  it('gives nothing where less motion is asked: the layer stops', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    pressName()
    pull(40)
    expect([room(), gives()]).toEqual([{}, [0, 0, 0]])
    send('pointerup', 540)
  })
})
