import { describe, expect, it } from 'vitest'
import { placeRoom } from './place'
import { BAR, barOf, emptyRoom, fixed, middleOf, SIGN, touched } from './testkit'
import type { Declared, RoomBox, RoomInput } from './types'

/**
 * THE TOOLS OF SEVERAL SELECTED SHAPES LIE ON NONE OF THEM while one of their sizes has a place off them all.
 * The room is the page's own: two neighbours of the example "AI software factory" selected together in a window
 * of 1280 x 720, in the flat view. They stand at the stage's top, so the marker of the selection hangs under them
 * and the tools have no room over them. While the room was told nothing of the two shapes it sent the tools just
 * left of the marker, onto the first of the two, and a right click on that shape met the toolbar.
 */

const box = ([x, y, width, height]: readonly number[]): RoomBox => ({ x, y, width, height })
const lies = (a: RoomBox, b: RoomBox): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

const STAGE = { width: 932, height: 584 }
const CHAT_MESSAGE = box([458.8, 72.1, 24.2, 22.2])
const PRODUCT = box([518.4, 69.3, 23.7, 27.7])
/** The 38 other shapes in sight, row by row. */
const OTHERS = [
  [607.3, 69.3, 23.7, 27.7], [280.7, 120.2, 24.7, 24.7], [340, 120.2, 24.7, 24.7], [399.3, 120.2, 24.7, 24.7], [571, 119.5, 37.1, 26.2], [631, 119.2, 35.6, 26.7],
  [221.6, 185.7, 24.2, 22.2], [221.6, 235.1, 24.2, 22.2], [280.2, 183.2, 25.7, 27.2], [335.1, 182.7, 34.6, 28.2], [397.3, 182.7, 28.7, 28.2], [454.1, 184, 33.6, 25.7],
  [424.5, 233.4, 33.6, 25.7], [513.4, 233.4, 33.6, 25.7], [547, 183.2, 25.7, 27.2], [606.3, 183.2, 25.7, 27.2], [665.6, 183.2, 25.7, 27.2], [279.5, 289.5, 27.2, 22.2],
  [338.8, 289.5, 27.2, 22.2], [401.3, 287.8, 20.8, 25.7], [460.6, 287.8, 20.8, 25.7], [518.1, 286, 24.2, 29.2], [578.3, 286.9, 22.5, 27.4], [632.5, 339.6, 32.6, 20.8],
  [695.8, 288.2, 24.7, 24.7], [577.2, 387.1, 24.7, 24.7], [636.5, 387.1, 24.7, 24.7], [695.8, 387.1, 24.7, 24.7], [277.2, 449.1, 31.6, 19.3], [336.5, 449.1, 31.6, 19.3],
  [397.3, 447.4, 28.7, 22.7], [446.2, 449.8, 49.4, 17.8], [517.9, 446.4, 24.7, 24.7], [577.2, 446.4, 24.7, 24.7], [624.1, 449.8, 49.4, 17.8], [685.4, 445.9, 45.5, 25.7],
  [685.4, 495.3, 45.5, 25.7], [626.1, 495.3, 45.5, 25.7],
].map(box)
/** The toolbar as the page declares it for these two: three whole forms of one width, and its shortest. */
const TOOLS: Declared = { ...BAR, sizes: [{ width: 681, height: 38 }, { width: 681, height: 38 }, { width: 681, height: 38 }, { width: 477, height: 38 }] }

/** The room of the two neighbours; `several`: what it is told of the two shapes themselves, or nothing (null). */
function twoNeighbours(several: readonly RoomBox[] | null, things: readonly Declared[] = [TOOLS]): RoomInput {
  return {
    ...emptyRoom(STAGE),
    free: { x: 0, y: 0, width: 932, height: 534 },
    fixed: [fixed('view-bar', box([588, 534, 68, 38])), fixed('view-bar', box([662, 534, 258, 38])), fixed('playback-bar', box([393, 534, 146, 38])), fixed('legend', box([12, 492, 154, 34]))],
    selection: { ids: ['chat-message', 'product'], box: box([458.8, 69.3, 83.3, 73.7]), shape: null, name: box([440, 50, 108, 19]), marker: null, pin: box([514.2, 105, 32, 42]), own: [], ends: [], ...(several ? { several } : {}) },
    drawing: { names: [], shapes: OTHERS, middles: OTHERS.map(middleOf) },
    things: [...things],
  }
}

describe('the tools of several selected shapes', () => {
  it('lay on the first of two neighbours while the room was told nothing of the two shapes (the place the page had)', () => {
    const tools = barOf(twoNeighbours(null))
    expect(tools.box).toEqual({ x: 37, y: 82, width: 477, height: 38 })
    expect(lies(tools.box, CHAT_MESSAGE)).toBe(true)
  })

  it('lie on neither of two selected neighbours once the room is told the two shapes', () => {
    const room = twoNeighbours([CHAT_MESSAGE, PRODUCT])
    const tools = barOf(room)
    expect(tools.hidden).toBe(false)
    expect([CHAT_MESSAGE, PRODUCT].filter((shape) => lies(tools.box, shape))).toEqual([])
    expect(touched(tools.box, room)).toEqual([])
  })

  it('keep the place they took off their shapes: the same answer in the next call', () => {
    const room = twoNeighbours([CHAT_MESSAGE, PRODUCT])
    const first = placeRoom(room).places
    expect(barOf({ ...room, before: first }).box).toEqual(first.get('selection-bar')?.box)
  })

  it('stand where they stood before the shapes were told, never hidden, where none of their sizes has a place off every shape of theirs', () => {
    const halves = [box([0, 0, 466, 584]), box([466, 0, 466, 584])]
    const tools = barOf(twoNeighbours(halves))
    expect(tools.hidden).toBe(false)
    expect(tools).toEqual(barOf(twoNeighbours(null)))
  })

  it('are told of several shapes alone: a sign stands where it stood, on a selected shape or not', () => {
    const sign = (room: RoomInput) => placeRoom(room).places.get('voice-sign')
    const underTheSign = [box([12, 12, 60, 60]), PRODUCT]
    expect(sign(twoNeighbours(underTheSign, [TOOLS, SIGN]))).toEqual(sign(twoNeighbours(null, [TOOLS, SIGN])))
  })
})
