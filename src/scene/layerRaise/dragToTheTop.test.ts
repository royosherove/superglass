// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { doc, press, resetApp, toasts, ui } from '../../commands/defs/testkit'
import { ROOM_FULL_FROM } from '../../model/layerRoom'
import { useDoc } from '../../store/docStore'
import { hiddenByPerson, useUI } from '../../store/uiStore'
import { TOP_BAND, TRAVEL_UP } from './atTheTop'
import { followLayerDrag, layerDragAtTheTop, layerDragPointer } from './drag'

/*
 * A layer's name that is dragged to the top of the stage, on the real stores: three layers, bottom to top Base,
 * Mid and Top, in the 3D view. The stage is stood in for by one line: a pixel up the page is a unit up the
 * stage. With no stage element the top edge of the stage is the top of the page, so a pointer no further than
 * the band down the page is at the top.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), screenToVertical: (_x: number, clientY: number) => 1000 - clientY }))
vi.mock('./fromAbove', () => ({ looksDownTheStack: () => false }))

const store = () => useDoc.getState()
const room = () => ({ ...store().layerGaps() })
const setSpread = (spread: number) => store().apply((draft) => void (draft.settings.layerSpacing = spread), { history: false })
/** The drawing to the letter, with what Undo and the unsaved mark know. */
const kept = () => [JSON.stringify(doc()), store().past.length, store().dirty]
const hidden = () => ui().asideLayerIds
const theirs = () => [...hiddenByPerson(ui())].sort()
const send = (type: string, y: number) => {
  const event = new window.MouseEvent(type, { clientX: 50, clientY: y, button: 0, bubbles: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}
/** A press on the name of a layer, 500 px down the page unless said otherwise. */
const pressName = (layerId = 'mid', clientY = 500) =>
  followLayerDrag({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: 50, clientY, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false }, layerId, { x: 0, z: 0 }, () => false)
/** The pointer goes up the page in three moves and ends that far down it: at the lower edge of the band unless said otherwise. */
const dragTo = (y = TOP_BAND) => {
  for (const at of [400, 200, y]) send('pointermove', at)
}
const letGo = () => send('pointerup', layerDragPointer()?.y ?? 0)
const layerAbove = (below: string, name: string) => store().addLayer({ relativeTo: below, where: 'above', name })

beforeEach(() => {
  resetApp()
  ui().setViewMode('3d')
  setSpread(240)
})

describe('a layer whose name is let go at the top of the stage', () => {
  it('is hidden in this window with the layer above it, as the person hides; the layer beneath is in hand, nothing is said, the drawing, Undo and the unsaved mark are as at the press, and no room is left', () => {
    const before = kept()
    pressName()
    dragTo()
    expect(layerDragAtTheTop()).toBe(true)
    letGo()
    expect([hidden(), theirs()]).toEqual([
      ['mid', 'top'],
      ['mid', 'top'],
    ])
    expect(ui().activeLayerId).toBe('base')
    expect(toasts()).toEqual([])
    expect(kept()).toEqual(before)
    expect(room()).toEqual({})
    expect([ui().gesture, layerDragPointer(), layerDragAtTheTop()]).toEqual([null, null, false])
  })

  it('leaves no room that the keys had laid under it, and does not touch the room under another layer', () => {
    store().setLayerGap('mid', 240)
    store().setLayerGap('top', 80)
    pressName()
    dragTo()
    letGo()
    expect(hidden()).toEqual(['mid', 'top'])
    expect(room()).toEqual({ top: 80 })
  })

  it('closes a Spread that the drag opened: the layers lie together again, with no step of Undo and no sentence', () => {
    setSpread(0)
    const before = kept()
    pressName()
    dragTo()
    expect(doc().settings.layerSpacing).toBe(ROOM_FULL_FROM)
    letGo()
    expect(hidden()).toEqual(['mid', 'top'])
    expect(kept()).toEqual(before)
    expect(toasts()).toEqual([])
    expect(room()).toEqual({})
  })

  it('takes with it only the layers above that are on the stage: one with a closed eye and one that an agent hid stay as they are', () => {
    const roof = layerAbove('top', 'Roof')
    const sky = layerAbove(roof, 'Sky')
    store().updateLayer('top', { visible: false })
    ui().setLayersAside([roof])
    pressName()
    dragTo()
    letGo()
    expect([hidden(), theirs()]).toEqual([['mid', roof, sky], ['mid', sky].sort()])
    expect(doc().layers.find((layer) => layer.id === 'top')?.visible).toBe(false)
  })

  it('goes alone when it is the top layer', () => {
    pressName('top')
    dragTo()
    letGo()
    expect([hidden(), ui().activeLayerId]).toEqual([['top'], 'mid'])
  })
})

describe('a layer whose name does not end at the top of the stage', () => {
  /** Raised as far as the pointer went, and nothing hidden. */
  const raisedAlone = () => [hidden(), theirs(), Object.keys(room())]

  it('is raised and not hidden when it is let go one pixel under the band', () => {
    pressName()
    dragTo(TOP_BAND + 1)
    expect(layerDragAtTheTop()).toBe(false)
    letGo()
    expect(raisedAlone()).toEqual([[], [], ['mid']])
  })

  it('is raised and not hidden when the pointer came into the band and went down again', () => {
    pressName()
    dragTo()
    send('pointermove', 300)
    expect(layerDragAtTheTop()).toBe(false)
    letGo()
    expect(hidden()).toEqual([])
    expect(room()).toEqual({ mid: 200 })
  })

  it('is raised and not hidden when its name was pressed near the top and went up less than the travel that hides', () => {
    pressName('mid', 100)
    for (const at of [80, 60, 100 - TRAVEL_UP + 1]) send('pointermove', at)
    expect(layerDragAtTheTop()).toBe(false)
    letGo()
    expect(raisedAlone()).toEqual([[], [], ['mid']])
  })

  it.each([
    ['Escape', () => void press('Escape')],
    ['a pointer that is cancelled', () => send('pointercancel', TOP_BAND)],
    ['a window that loses the focus', () => void window.dispatchEvent(new Event('blur'))],
  ])('is put back and not hidden by %s at the top, and a letting go after it does nothing', (_what, giveUp) => {
    const before = kept()
    pressName()
    dragTo()
    giveUp()
    letGo()
    expect([hidden(), room(), kept()]).toEqual([[], {}, before])
  })

  it.each([
    ['while someone presents', { presenting: true }],
    ['with the interface hidden', { showUI: false }],
    ['while a picture of the stage is made', { exporting: true }],
  ])('is raised and not hidden %s: the top of the stage hides nothing there', (_when, state) => {
    useUI.setState(state)
    pressName()
    dragTo()
    expect(layerDragAtTheTop()).toBe(false)
    letGo()
    expect(raisedAlone()).toEqual([[], [], ['mid']])
  })
})

describe('a layer held by its name when another drawing opens', () => {
  /** The drawing on the stage as another drawing: the same layers under the same ids. */
  const openACopy = () => store().setDocument({ ...structuredClone(doc()), id: 'another' })
  const atRest = () => [ui().gesture, layerDragPointer(), layerDragAtTheTop()]

  it('is let go of there: let go at the top of the stage, it hides no layer of the drawing that opened and changes nothing in it', () => {
    pressName()
    dragTo()
    openACopy()
    const opened = kept()
    expect(atRest()).toEqual([null, null, false])
    letGo()
    expect([hidden(), theirs(), room(), kept()]).toEqual([[], [], {}, opened])
    expect(toasts()).toEqual([])
  })

  it('lays no room in the drawing that opened where the pointer goes on up the page', () => {
    pressName()
    send('pointermove', 400)
    openACopy()
    const opened = kept()
    send('pointermove', 300)
    letGo()
    expect([room(), kept()]).toEqual([{}, opened])
  })

  it('says nothing of a Spread that the drag had opened, and leaves the drawing that opened as it came', () => {
    setSpread(0)
    pressName()
    send('pointermove', 400)
    openACopy()
    const opened = kept()
    letGo()
    expect([toasts(), kept()]).toEqual([[], opened])
  })

  it('ended inside the first write of its own beginning, it leaves nothing in hand: no word of a drag, no pointer, no room, no step of Undo and no sentence, at once and after two more moves and the release', () => {
    setSpread(0)
    // The drag begins by opening the Spread: whoever hears that write puts another drawing on the stage at once.
    const off = useDoc.subscribe(() => {
      off()
      openACopy()
    })
    pressName()
    send('pointermove', 400)
    const opened = kept()
    const left = () => [atRest(), room(), kept(), toasts()]
    const nothing = [[null, null, false], {}, opened, []]
    expect(left()).toEqual(nothing)
    send('pointermove', 300)
    send('pointermove', 200)
    letGo()
    expect(left()).toEqual(nothing)
  })

  it('is still held after a change of the same drawing: let go at the top, it is hidden', () => {
    pressName()
    dragTo()
    layerAbove('top', 'Roof')
    expect(layerDragAtTheTop()).toBe(true)
    letGo()
    expect(hidden()).toContain('mid')
  })
})
