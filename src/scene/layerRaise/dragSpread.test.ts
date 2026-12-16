// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, press, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { layerElevation } from '../../model/layers'
import { ROOM_FULL_FROM } from '../../model/layerRoom'
import { useDoc } from '../../store/docStore'
import { raisedOf } from '../../ui/chrome/statusText'
import { followLayerDrag } from './drag'
import { givePx } from './give'
import { sheetGive } from './sheetGive'

/*
 * A drag of a layer's name where the layers lie together (a Spread of 0), on the real stores: three layers,
 * bottom to top Base, Mid and Top. A pixel up the page is a unit up the stage.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), screenToVertical: (_x: number, clientY: number) => 1000 - clientY, worldToScreen: (p: { y: number }) => ({ x: 50, y: 1000 - p.y, behind: false }) }))
vi.mock('./fromAbove', () => ({ looksDownTheStack: () => false }))

const store = () => useDoc.getState()
const room = () => ({ ...store().layerGaps() })
const heights = () => doc().layers.map((layer) => layerElevation(doc(), layer.id))
const spread = () => doc().settings.layerSpacing
const kept = (): [number, boolean] => [store().past.length, store().dirty]
const send = (type: string, y: number) => {
  const event = new window.MouseEvent(type, { clientX: 50, clientY: y, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}
const pressName = (held = false) =>
  followLayerDrag({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY: 500, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, 'mid', { x: 0, z: 0 }, () => held)
/** How far the opening of the Spread lifts Mid where no room is laid: its height once the layers stand apart. Asked while they lie together. */
const lifted = () => layerElevation({ ...doc(), settings: { ...doc().settings, layerSpacing: ROOM_FULL_FROM } }, 'mid')
const OPENED = `Spread is now ${ROOM_FULL_FROM} so that the layer has room to rise. Undo puts it back.`

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
  store().apply((draft) => void (draft.settings.layerSpacing = 0), { history: false })
  store().markSaved()
})

describe('a drag of the name of a layer where the layers lie together', () => {
  it('spreads the layers apart as it begins, and the layer follows the pointer from there', () => {
    expect(heights()).toEqual([0, 0, 0])
    const apart = doc().layers.map((layer) => layerElevation({ ...doc(), settings: { ...doc().settings, layerSpacing: ROOM_FULL_FROM } }, layer.id))
    expect(apart[2]).toBeGreaterThan(apart[1])
    pressName()
    send('pointermove', 490)
    expect(spread()).toBe(ROOM_FULL_FROM)
    expect(heights()).toEqual(apart)
    send('pointermove', 300)
    expect(room()).toEqual({ mid: 200 - apart[1] })
    expect(heights()).toEqual([apart[0], 200, apart[2] + 200 - apart[1]])
    send('pointerup', 300)
  })

  it('waits where the opening put it while the pointer has gone less far than the opening lifted it, and from there on stands as far over where it lay as the pointer has gone', () => {
    const storey = lifted()
    pressName()
    for (const up of [10, 60, storey - 1]) {
      send('pointermove', 500 - up)
      expect([room(), heights()[1]], `${up} up`).toEqual([{}, storey])
    }
    for (const up of [storey + 1, 200, 300]) {
      send('pointermove', 500 - up)
      expect([room(), heights()[1]], `${up} up`).toEqual([{ mid: up - storey }, up])
    }
    send('pointermove', 440)
    expect([room(), heights()[1]]).toEqual([{}, storey])
    send('pointerup', 440)
    expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, {}, [OPENED]])
  })

  it('does not give while it waits where the opening put it, and gives where the pointer is under where its name was pressed', () => {
    const storey = lifted()
    pressName()
    for (const up of [10, storey - 1, storey + 40, 0]) {
      send('pointermove', 500 - up)
      expect(sheetGive('mid'), `${up} up`).toBe(0)
    }
    send('pointermove', 540)
    expect([room(), heights()[1]]).toEqual([{}, storey])
    expect(sheetGive('mid')).toBeCloseTo(givePx(40), 9)
    send('pointerup', 540)
    expect(sheetGive('mid')).toBe(0)
  })

  it('never lets a layer down under the room that was laid under it before, while the pointer has not come as far as the opening lifted it', () => {
    const storey = lifted()
    store().setLayerGap('mid', 40)
    pressName()
    for (const y of [488, 400, 560]) {
      send('pointermove', y)
      expect([room(), heights()[1]], `at ${y}`).toEqual([{ mid: 40 }, storey + 40])
    }
    send('pointerup', 560)
  })

  it('is one step of Undo for the whole drag, sets the unsaved mark, and Undo brings the layers together again', () => {
    const before = kept()
    const storey = lifted()
    pressName()
    for (const y of [490, 460, 430, 400, 380]) send('pointermove', y)
    send('pointerup', 380)
    expect(kept()).toEqual([before[0] + 1, true])
    expect([spread(), room()]).toEqual([ROOM_FULL_FROM, { mid: 120 - storey }])
    store().undo()
    expect(spread()).toBe(0)
    expect(heights()).toEqual([0, 0, 0])
  })

  it('says at the letting go that the Spread was opened and how to put it back', () => {
    pressName()
    send('pointermove', 400)
    expect(toasts()).toEqual([])
    send('pointerup', 400)
    expect(toasts()).toEqual([OPENED])
    expect(OPENED.length).toBeLessThanOrEqual(120)
  })

  it('at Escape puts the Spread back to 0 with the room: no step of Undo, and the unsaved mark as it was', () => {
    const before = kept()
    pressName()
    send('pointermove', 400)
    press('Escape')
    expect([spread(), room(), kept(), ui().gesture]).toEqual([0, {}, before, null])
    send('pointermove', 300)
    send('pointerup', 300)
    expect([spread(), room(), kept()]).toEqual([0, {}, before])
    expect(toasts()).toEqual([])
  })

  it('at a window that loses the focus puts the Spread back with the room', () => {
    const before = kept()
    pressName()
    send('pointermove', 400)
    window.dispatchEvent(new window.Event('blur'))
    expect([spread(), room(), kept()]).toEqual([0, {}, before])
  })

  it('keeps the opened Spread and its one step where the layer ends back at its place', () => {
    const before = kept()
    pressName()
    send('pointermove', 400)
    send('pointermove', 520)
    send('pointerup', 520)
    expect([spread(), room(), kept()]).toEqual([ROOM_FULL_FROM, {}, [before[0] + 1, true]])
  })

  it('opens nothing at a press, a click, or a press that became a hold', () => {
    const before = kept()
    pressName()
    send('pointermove', 497)
    send('pointerup', 497)
    pressName(true)
    send('pointermove', 400)
    send('pointerup', 400)
    expect([spread(), room(), kept()]).toEqual([0, {}, before])
    expect(toasts()).toEqual([])
  })

  it('leaves a Spread over 0 as it is: 40 stays 40, with no step of Undo', () => {
    store().apply((draft) => void (draft.settings.layerSpacing = 40), { history: false })
    store().markSaved()
    const before = kept()
    pressName()
    send('pointermove', 400)
    send('pointerup', 400)
    expect([spread(), kept()]).toEqual([40, before])
    expect(toasts()).toEqual([])
  })
})

describe('Undo of the step by which a drag spread the layers apart', () => {
  /** The layers that the status line and the button on the stage say are raised. */
  const saidRaised = () => raisedOf(doc().layers, store().layerGaps()).map((layer) => layer.name)
  /** Mid is dragged up where the layers lie together, 120 unless a test says further, and let go. */
  const dragApart = (up = 120) => {
    pressName()
    for (const y of [490, 500 - up]) send('pointermove', y)
    send('pointerup', 500 - up)
  }
  const rename = () => store().updateNode('a', { label: 'Renamed' })

  it('puts the whole drag back: the layers lie together, no layer has room or is said to be raised, and the sentence is taken down', () => {
    const storey = lifted()
    dragApart()
    expect([spread(), room(), saidRaised(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: 120 - storey }, ['Mid'], [OPENED]])
    store().undo()
    expect([spread(), room(), saidRaised(), toasts()]).toEqual([0, {}, [], []])
    expect(heights()).toEqual([0, 0, 0])
  })

  it('leaves under every layer the room that it had before the drag began', () => {
    const storey = lifted()
    store().setLayerGap('mid', 40)
    store().setLayerGap('top', 30)
    dragApart(200)
    expect(room()).toEqual({ mid: 200 - storey, top: 30 })
    store().undo()
    expect([spread(), room()]).toEqual([0, { mid: 40, top: 30 }])
  })

  it('leaves a layer as a drag at a Spread over 0 raised it, where Undo takes back an earlier step of the drawing', () => {
    store().apply((draft) => void (draft.settings.layerSpacing = ROOM_FULL_FROM), { history: false })
    rename()
    pressName()
    send('pointermove', 400)
    send('pointerup', 400)
    store().undo()
    expect(doc().nodes.a.label).toBe('Client')
    expect([spread(), room(), saidRaised()]).toEqual([ROOM_FULL_FROM, { mid: 100 }, ['Mid']])
  })

  it('waits behind a later step: Undo of that one leaves the raise and the sentence, the Undo after it puts the drag back', () => {
    const storey = lifted()
    dragApart()
    rename()
    store().undo()
    expect([spread(), room(), toasts()]).toEqual([ROOM_FULL_FROM, { mid: 120 - storey }, [OPENED]])
    store().undo()
    expect([spread(), room(), saidRaised(), toasts()]).toEqual([0, {}, [], []])
  })

  it('is taken back by Redo as far as the Spread: the layers stand apart again, no layer is raised and the sentence is not said again', () => {
    dragApart()
    store().undo()
    store().redo()
    expect([spread(), room(), saidRaised(), toasts()]).toEqual([ROOM_FULL_FROM, {}, [], []])
    store().undo()
    expect([spread(), room(), saidRaised()]).toEqual([0, {}, []])
  })
})
