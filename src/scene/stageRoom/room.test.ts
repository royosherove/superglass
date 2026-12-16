import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { placeKey, placeRoom } from '../../stageRoom'
import type { Declared, FixedBox, Placed, RoomAnswer, RoomBox, RoomInput, RoomPoint, RoomSelection } from '../../stageRoom'
import { FOLD_HOLDS_MS } from './fold'
import { PRESS_HOLDS_MS, ROOM_HEARS, roomOf, SETTLE_FRAMES } from './room'
import type { Room, RoomHears, RoomRead, RoomScene } from './room'

const STAGE = { width: 932, height: 414 }
/** The shape the kit's room has in hand first. */
const SHAPE = { x: 400, y: 200, width: 120, height: 60 }

const BAR: Declared = {
  id: 'selection-bar',
  kind: 'selection',
  sizes: [
    { width: 817, height: 38 },
    { width: 583, height: 38 },
  ],
  keeps: 'asIs',
  pinRoom: 0,
  anchor: { at: 'selection' },
  sides: ['above', 'below'],
  gap: 28,
  gives: ['flip', 'slide', 'shrink', 'hide'],
  pressable: true,
  fit: 'over',
  names: 'keepOff',
}

function selected(id: string, shape: RoomBox): RoomSelection {
  return { ids: [id], box: shape, shape, name: null, marker: null, pin: null, own: [], ends: [] }
}

/** A room around a placing function that puts the bar 28 px over the selection, and counts its calls. */
function aRoom() {
  const page: RoomRead = {
    stage: STAGE,
    free: { x: 0, y: 0, ...STAGE },
    open: { dock: false, sidePanel: true },
    fixed: [],
    overlay: { x: 0, y: 0 },
  }
  const told = {
    page: page as RoomRead | null,
    scene: { selection: selected('a', SHAPE), drawing: { names: [], shapes: [], middles: [] } } as RoomScene,
    pointer: null as RoomPoint | null,
    /** The placing function finds no place for anything (a press on the only place left), or none for a thing of several sizes (`'whole'`). */
    hides: false as boolean | 'whole',
    books: new Map<RoomHears, readonly RoomBox[]>(),
  }
  const inputs: RoomInput[] = []
  const frames = { asked: 0 }
  const watch = { started: 0, stopped: 0 }
  const NONE: readonly RoomBox[] = []
  const place = (input: RoomInput): RoomAnswer => {
    inputs.push(input)
    const at = input.selection?.box
    const places = new Map<string, Placed>()
    for (const thing of input.things) {
      places.set(placeKey(thing), {
        box: { x: at?.x ?? 0, y: (at?.y ?? 0) - thing.gap - thing.sizes[0].height, ...thing.sizes[0] },
        side: 'above',
        size: 0,
        gave: '',
        hidden: !at || told.hides === true || (told.hides === 'whole' && thing.sizes.length > 1),
        said: null,
        stood: at ? { ids: input.selection?.ids ?? [], stage: input.stage, took: { x: at.x, y: at.y }, anchor: { x: at.x, y: at.y } } : null,
      })
    }
    return { places, fit: input.free }
  }
  const room: Room = roomOf({
    place,
    page: () => told.page,
    book: (owner) => told.books.get(owner) ?? NONE,
    pointer: () => told.pointer,
    askFrame: () => {
      frames.asked += 1
    },
    watch: () => {
      watch.started += 1
      return () => {
        watch.stopped += 1
      }
    },
  })
  room.sceneSays(() => told.scene)
  return { room, told, inputs, frames, watch }
}

/** Two drawings: the pass of the one in which the selection is made tells no place, the pass of the next tells. */
function twoPasses(room: Room): void {
  room.pass()
  room.pass()
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('what is in sight while the selection’s voice is off the page', () => {
  const IN_SIGHT: RoomScene = { selection: null, drawing: { names: [], shapes: [{ x: 60, y: 40, width: 100, height: 60 }], middles: [{ x: 110, y: 70 }] } }
  const NOTHING: RoomScene = { selection: null, drawing: { names: [], shapes: [], middles: [] } }
  const lastTold = (inputs: readonly RoomInput[]): RoomScene => ({ selection: inputs[inputs.length - 1].selection, drawing: inputs[inputs.length - 1].drawing })

  it('is told to the function once the selection’s voice is taken back; while that voice is there it alone is heard', () => {
    const { room, told, inputs } = aRoom()
    room.sightSays(() => IN_SIGHT)
    room.declare(BAR, () => {})
    room.pass()
    expect(lastTold(inputs)).toEqual(told.scene)
    room.sceneSays(() => told.scene)()
    room.pass()
    expect(lastTold(inputs)).toEqual(IN_SIGHT)
  })

  it('is nothing where nobody says it, and nothing again once its voice is taken back', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    room.sceneSays(() => told.scene)()
    room.pass()
    expect(lastTold(inputs)).toEqual(NOTHING)
    const leave = room.sightSays(() => IN_SIGHT)
    room.pass()
    expect(lastTold(inputs)).toEqual(IN_SIGHT)
    leave()
    room.pass()
    expect(lastTold(inputs)).toEqual(NOTHING)
  })

  it('asks for a frame when it begins to speak: what stands with nothing selected is placed by what is in sight', () => {
    const { room, frames } = aRoom()
    const asked = frames.asked
    room.sightSays(() => IN_SIGHT)
    expect(frames.asked).toBe(asked + 1)
  })
})

describe('a thing that has a folded form', () => {
  const BUTTON = { width: 38, height: 38 }
  const lastHeard = (heard: ReturnType<typeof vi.fn>): Placed => heard.mock.calls[heard.mock.calls.length - 1][0]

  it('is asked for once more, at its folded size alone, where the function hides it whole, and is told its folded place', () => {
    const { room, told, inputs } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard, BUTTON)
    told.hides = 'whole'
    twoPasses(room)
    expect(inputs).toHaveLength(2)
    expect(inputs[1].things[0].sizes).toEqual([BUTTON])
    expect(lastHeard(heard)).toMatchObject({ hidden: false, size: BAR.sizes.length, box: BUTTON })
  })

  it('is asked for once where it has a place whole, and a thing with no folded form is never asked for twice', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {}, BUTTON)
    room.pass()
    expect(inputs).toHaveLength(1)
    told.hides = 'whole'
    room.declare(BAR, () => {})
    room.pass()
    expect(inputs).toHaveLength(2)
  })

  it('stays folded while the room is told anew, and stands whole in the one frame the room asks for once it has rested', () => {
    const { room, told, frames } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard, BUTTON)
    told.hides = 'whole'
    room.pass()
    told.hides = false
    told.scene = { ...told.scene, selection: selected('a', { x: 300, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(lastHeard(heard).size).toBe(BAR.sizes.length)
    frames.asked = 0
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    expect(frames.asked).toBe(1)
    room.pass()
    expect(lastHeard(heard)).toMatchObject({ hidden: false, size: 0 })
    const told2 = heard.mock.calls.length
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    room.pass()
    expect(frames.asked).toBe(1)
    expect(heard.mock.calls.length).toBe(told2)
  })
})

describe('the one pass of the room', () => {
  it('does nothing while nothing is declared: no reading of the page is asked for, no frame, no place', () => {
    const { room, inputs, frames, watch } = aRoom()
    frames.asked = 0
    room.pass()
    room.settle()
    room.pressedAt({ x: 10, y: 10 })
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    expect(inputs).toHaveLength(0)
    expect(frames.asked).toBe(0)
    expect(watch.started).toBe(0)
    expect(room.last()).toBeNull()
  })

  it('tells its things anew at a second press on the same point: a press is one object, though it is where the last was', () => {
    const { room, inputs } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    room.pressedAt({ x: 460, y: 230 })
    twoPasses(room)
    const first = room.last()?.input.pressed
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    expect(inputs).toHaveLength(2)
    expect(heard).toHaveBeenCalledTimes(2)
    expect(room.last()?.input.pressed).not.toBe(first)
  })

  it('gives a declared thing its place by ONE call of the function and tells it once: the place, and the overlay it is written in', () => {
    const { room, inputs } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    twoPasses(room)
    expect(inputs).toHaveLength(1)
    expect(inputs[0].things).toEqual([BAR])
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard.mock.calls[0][0].box).toEqual({ x: 400, y: 134, width: 817, height: 38 })
    expect(heard.mock.calls[0][1]).toEqual({ x: 0, y: 0 })
  })

  it('returns where it is told what it was told last: the function is not called and nothing is written', () => {
    const { room, inputs, told } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    room.pass()
    // The same words in other objects, as a frame builds them anew.
    told.scene = { selection: selected('a', { x: 400, y: 200, width: 120, height: 60 }), drawing: { names: [], shapes: [], middles: [] } }
    told.page = { ...(told.page as RoomRead), fixed: [] }
    room.pass()
    room.pass()
    expect(inputs).toHaveLength(1)
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('hands the function its own last answer as `before`, and nothing before the first', () => {
    const { room, inputs, told } = aRoom()
    room.declare(BAR, () => {})
    room.pass()
    told.scene = { ...told.scene, selection: selected('a', { x: 401, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(inputs[0].before).toBeNull()
    expect(inputs[1].before).toBe(room.last()?.input.before)
    expect(inputs[1].before?.get('selection-bar')?.box.x).toBe(400)
  })

  it('keeps ONE frozen answer: a hearer cannot change the place another reads', () => {
    const { room } = aRoom()
    room.declare(BAR, () => {})
    twoPasses(room)
    const place = room.last()?.places.get('selection-bar') as Placed
    expect(Object.isFrozen(place)).toBe(true)
    expect(room.last()?.fit).toEqual({ x: 0, y: 0, ...STAGE })
    expect(room.last()?.fixed).toEqual([])
  })

  it('tells a thing anew, without the function, where the overlay alone has moved (the phases’ band came)', () => {
    const { room, inputs, told } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    twoPasses(room)
    told.page = { ...(told.page as RoomRead), overlay: { x: 0, y: 44 } }
    room.pass()
    expect(inputs).toHaveLength(1)
    expect(heard).toHaveBeenCalledTimes(2)
    expect(heard.mock.calls[1][1]).toEqual({ x: 0, y: 44 })
  })

  it('waits for a stage: with no reading of the page nothing is placed', () => {
    const { room, inputs, told } = aRoom()
    room.declare(BAR, () => {})
    told.page = null
    room.pass()
    expect(inputs).toHaveLength(0)
  })
})

describe('a selection is made: the pass of that drawing tells no place, the next one does', () => {
  const ELSEWHERE = { x: 100, y: 300, width: 120, height: 60 }

  it('asks the function in the pass and tells nothing; one frame is asked for, and the next pass tells every thing without asking the function again', () => {
    const { room, inputs, frames } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    frames.asked = 0
    room.pass()
    expect(inputs).toHaveLength(1)
    expect(heard).not.toHaveBeenCalled()
    expect(frames.asked).toBe(1)
    room.pass()
    room.pass()
    expect(inputs).toHaveLength(1)
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('tells the ONE place chosen anew where the selection’s box has moved by the next pass (its marker rose off the name in hand): the first place is the function’s `before` and is never told', () => {
    const { room, told, inputs } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    room.pass()
    told.scene = { ...told.scene, selection: selected('a', { x: 400, y: 181, width: 120, height: 79 }) }
    room.pass()
    expect(inputs).toHaveLength(2)
    expect(inputs[1].before?.get('selection-bar')?.box.y).toBe(134)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard.mock.calls[0][0].box.y).toBe(115)
  })

  it('is the last pass only once it has told: until then `last` answers the pass the page was told of, so nothing is held against places the page does not show', () => {
    const { room, told } = aRoom()
    room.declare(BAR, () => {})
    room.pass()
    expect(room.last()).toBeNull()
    room.pass()
    expect(room.last()?.input.selection?.ids).toEqual(['a'])
    told.scene = { ...told.scene, selection: selected('b', ELSEWHERE) }
    room.pass()
    expect(room.last()?.input.selection?.ids).toEqual(['a'])
    expect(room.last()?.places.get('selection-bar')?.box.y).toBe(134)
    room.pass()
    expect(room.last()?.input.selection?.ids).toEqual(['b'])
    expect(room.last()?.places.get('selection-bar')?.box.y).toBe(234)
  })

  it('holds for every selection that is made, also while a thing stands for the one before: it is told nothing in that pass and its own place in the next', () => {
    const { room, told } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    room.pass()
    room.pass()
    told.scene = { ...told.scene, selection: selected('b', ELSEWHERE) }
    room.pass()
    expect(heard).toHaveBeenCalledTimes(1)
    room.pass()
    expect(heard).toHaveBeenCalledTimes(2)
    expect(heard.mock.calls[1][0].box.y).toBe(234)
  })

  describe('but where its answer stands every thing at the very place the page was told last', () => {
    it('tells in that pass, and asks no frame: nothing moves, so a thing that stays is not kept waiting for a drawing', () => {
      const { room, told, frames } = aRoom()
      const heard = vi.fn()
      room.declare(BAR, heard)
      twoPasses(room)
      frames.asked = 0
      told.scene = { ...told.scene, selection: selected('b', SHAPE) }
      room.pass()
      expect(heard).toHaveBeenCalledTimes(2)
      expect(heard.mock.calls[1][0].box).toEqual(heard.mock.calls[0][0].box)
      expect(heard.mock.calls[1][0].stood.ids).toEqual(['b'])
      expect(room.last()?.input.selection?.ids).toEqual(['b'])
      expect(frames.asked).toBe(0)
    })

    it('holds its answer against what the page was TOLD, not against the pass before: a selection made anew before that pass has told is told at once, back at the told place', () => {
      const { room, told } = aRoom()
      const heard = vi.fn()
      room.declare(BAR, heard)
      twoPasses(room)
      told.scene = { ...told.scene, selection: selected('b', ELSEWHERE) }
      room.pass()
      told.scene = { ...told.scene, selection: selected('c', SHAPE) }
      room.pass()
      expect(heard).toHaveBeenCalledTimes(2)
      expect(heard.mock.calls[1][0].box.y).toBe(134)
      expect(room.last()?.input.selection?.ids).toEqual(['c'])
    })

    it('tells no thing in that pass where one of them stands otherwise, or no longer: every thing hears its place in one drawing', () => {
      const { room, told } = aRoom()
      const bar = vi.fn()
      const other = vi.fn()
      room.declare(BAR, bar)
      room.declare({ ...BAR, id: 'messages', kind: 'message', sizes: [{ width: 300, height: 38 }] }, other)
      twoPasses(room)
      told.hides = 'whole'
      told.scene = { ...told.scene, selection: selected('b', SHAPE) }
      room.pass()
      expect(bar).toHaveBeenCalledTimes(1)
      expect(other).toHaveBeenCalledTimes(1)
      room.pass()
      expect(bar.mock.calls[1][0].hidden).toBe(true)
      expect(other).toHaveBeenCalledTimes(2)
    })

    it('tells nothing in that pass where the overlay has moved since the page was told: every thing would move on the page', () => {
      const { room, told } = aRoom()
      const heard = vi.fn()
      room.declare(BAR, heard)
      twoPasses(room)
      told.page = { ...(told.page as RoomRead), overlay: { x: 0, y: 44 } }
      told.scene = { ...told.scene, selection: selected('b', SHAPE) }
      room.pass()
      expect(heard).toHaveBeenCalledTimes(1)
      room.pass()
      expect(heard).toHaveBeenCalledTimes(2)
      expect(heard.mock.calls[1][1]).toEqual({ x: 0, y: 44 })
    })

    it('costs this: where the selection’s box has moved by the next pass (its marker rose off the name in hand), a thing told in the pass of the press stands that one drawing where it stood, and is told the place chosen anew in the next', () => {
      const { room, told } = aRoom()
      const heard = vi.fn()
      room.declare(BAR, heard)
      twoPasses(room)
      told.scene = { ...told.scene, selection: selected('b', SHAPE) }
      room.pass()
      told.scene = { ...told.scene, selection: selected('b', { x: 400, y: 181, width: 120, height: 79 }) }
      room.pass()
      expect(heard.mock.calls.map(([place]) => place.box.y)).toEqual([134, 134, 115])
    })
  })

  it('tells at once where a selection is let go: nothing is made then', () => {
    const { room, told } = aRoom()
    const heard = vi.fn()
    room.declare(BAR, heard)
    room.pass()
    room.pass()
    told.scene = { ...told.scene, selection: null }
    room.pass()
    expect(heard).toHaveBeenCalledTimes(2)
    expect(heard.mock.calls[1][0].hidden).toBe(true)
  })

  it('forgets the pass it kept for `last` with the last thing declared', () => {
    const { room, told } = aRoom()
    const leave = room.declare(BAR, () => {})
    room.pass()
    room.pass()
    told.scene = { ...told.scene, selection: selected('b', ELSEWHERE) }
    room.pass()
    leave()
    expect(room.last()).toBeNull()
  })
})

describe('what is declared', () => {
  it('asks a frame when a thing comes, when it says other sizes and when it goes; the same words again ask none', () => {
    const { room, frames, inputs } = aRoom()
    frames.asked = 0
    const leave = room.declare(BAR, () => {})
    expect(frames.asked).toBe(1)
    room.declare({ ...BAR }, () => {})
    expect(frames.asked).toBe(1)
    const smaller = room.declare({ ...BAR, sizes: [{ width: 700, height: 38 }] }, () => {})
    expect(frames.asked).toBe(2)
    room.pass()
    expect(inputs[0].things[0].sizes).toEqual([{ width: 700, height: 38 }])
    // The pass in which the selection is made asks for the frame whose pass tells it.
    expect(frames.asked).toBe(3)
    // A thing that was said anew is taken back by its last word alone.
    leave()
    expect(frames.asked).toBe(3)
    smaller()
    expect(frames.asked).toBe(4)
  })

  it('reads the page only while something is declared, and forgets its answer with the last thing', () => {
    const { room, watch } = aRoom()
    const first = room.declare(BAR, () => {})
    const second = room.declare({ ...BAR, id: 'messages', kind: 'message' }, () => {})
    expect(watch).toEqual({ started: 1, stopped: 0 })
    room.pass()
    first()
    expect(watch.stopped).toBe(0)
    second()
    expect(watch).toEqual({ started: 1, stopped: 1 })
    expect(room.last()).toBeNull()
    room.declare(BAR, () => {})
    expect(watch.started).toBe(2)
  })

  it('keeps the reading for a reader of the page with nothing declared: it starts once, places nothing, asks for no frame, and ends with the last reader', () => {
    const { room, inputs, frames, watch } = aRoom()
    frames.asked = 0
    const first = room.readsPage()
    const second = room.readsPage()
    expect(watch).toEqual({ started: 1, stopped: 0 })
    room.pass()
    room.settle()
    expect([inputs.length, frames.asked, room.last()]).toEqual([0, 0, null])
    first()
    first()
    expect(watch.stopped).toBe(0)
    second()
    expect(watch).toEqual({ started: 1, stopped: 1 })
  })

  it('a reader of the page keeps the reading after the last declared thing is gone, and a declared thing keeps it after the last reader', () => {
    const { room, watch } = aRoom()
    const reads = room.readsPage()
    const bar = room.declare(BAR, () => {})
    expect(watch.started).toBe(1)
    bar()
    expect(watch.stopped).toBe(0)
    const again = room.declare(BAR, () => {})
    reads()
    expect(watch.stopped).toBe(0)
    again()
    expect(watch).toEqual({ started: 1, stopped: 1 })
  })

  it('tells each thing its own place, and null to a thing the function gave none', () => {
    const { room, told } = aRoom()
    const bar = vi.fn()
    const other = vi.fn()
    room.declare(BAR, bar)
    room.declare({ ...BAR, id: 'messages', kind: 'message', gap: 0 }, other)
    twoPasses(room)
    expect(bar.mock.calls[0][0].box.y).toBe(134)
    expect(other.mock.calls[0][0].box.y).toBe(162)
    const unplaced = vi.fn()
    const silent = roomOf({ place: (input) => ({ places: new Map(), fit: input.free }), page: () => told.page, book: () => [], pointer: () => null, askFrame: () => {}, watch: () => () => {} })
    silent.declare(BAR, unplaced)
    silent.pass()
    expect(unplaced).toHaveBeenCalledWith(null, { x: 0, y: 0 })
  })

  it('keeps several things of one row apart by their keys (each link’s plate), each told its own place', () => {
    const { room, inputs } = aRoom()
    const plate: Declared = { ...BAR, id: 'rim-plate', kind: 'drawing', sizes: [{ width: 120, height: 24 }], gap: 0 }
    const first = vi.fn()
    const second = vi.fn()
    room.declare({ ...plate, key: 'to RAG DB' }, first)
    room.declare({ ...plate, key: 'to Pull request', gap: 10 }, second)
    twoPasses(room)
    expect(inputs[0].things).toHaveLength(2)
    expect(first.mock.calls[0][0].box.y).toBe(176)
    expect(second.mock.calls[0][0].box.y).toBe(166)
  })
})

describe('the press and the resting pointer', () => {
  it('holds a press for 700 ms and until the pointer has left it by more than 16 px; then one frame is asked', () => {
    const { room, told, inputs, frames } = aRoom()
    room.declare(BAR, () => {})
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    expect(inputs[0].pressed).toEqual({ x: 460, y: 230 })
    // The hand leaves at once: the press is too young to end.
    told.pointer = { x: 700, y: 300 }
    room.pointerMoved(told.pointer)
    vi.advanceTimersByTime(PRESS_HOLDS_MS - 1)
    room.pass()
    expect(inputs).toHaveLength(1)
    frames.asked = 0
    vi.advanceTimersByTime(1)
    expect(frames.asked).toBe(1)
    room.pass()
    expect(inputs[1].pressed).toBeNull()
  })

  it('writes `rested` ANEW where the pointer is as a press ends, where the press hid a thing: what comes back never arrives under the hand', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    told.hides = true
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    expect(inputs.at(-1)).toMatchObject({ pressed: { x: 460, y: 230 }, rested: null })
    told.hides = false
    told.pointer = { x: 700, y: 300 }
    room.pointerMoved(told.pointer)
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    room.pass()
    expect(inputs.at(-1)).toMatchObject({ pressed: null, rested: { x: 700, y: 300 } })
  })

  it('writes no `rested` as a press ends where every thing stands: the hand that came for a button finds the button', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    told.pointer = { x: 430, y: 150 }
    room.pointerMoved(told.pointer)
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    room.pass()
    expect(inputs.at(-1)).toMatchObject({ pressed: null, rested: null })
  })

  it('writes where the hand is LET GO as `rested`, for a selection made on the way of a frame dragged: not where the hand was as it was made', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.scene = { ...told.scene, selection: null }
    room.pressedAt({ x: 349, y: 431 })
    room.pass()
    told.pointer = { x: 420, y: 380 }
    told.scene = { ...told.scene, selection: selected('a', { x: 400, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(inputs.at(-1)?.rested).toEqual({ x: 420, y: 380 })
    room.letGoAt({ x: 587, y: 266 })
    room.pass()
    expect(inputs.at(-1)?.rested).toEqual({ x: 587, y: 266 })
  })

  it('writes no `rested` for a press let go where it fell, nor for a hand let go with a selection made before the press (a pan)', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    room.letGoAt({ x: 462, y: 231 })
    room.pass()
    room.pressedAt({ x: 100, y: 100 })
    room.letGoAt({ x: 300, y: 300 })
    room.pass()
    expect(inputs.map((input) => input.rested)).toEqual(inputs.map(() => null))
  })

  it('says where the hand rests ANEW when the bar comes back: a second frame over the same shapes, let go elsewhere, is not held to the first', () => {
    const { room, told, inputs } = aRoom()
    // As the app does it: the bar is off the page while a frame is dragged (ui/SelectionToolbar.tsx) and says itself again once the hand is let go.
    const frameLetGoAt = (point: RoomPoint): void => {
      room.pressedAt({ x: 349, y: 431 })
      room.letGoAt(point)
      told.pointer = point
      const barGoes = room.declare(BAR, () => {})
      room.pass()
      barGoes()
    }
    frameLetGoAt({ x: 535, y: 229 })
    expect(inputs.at(-1)?.rested).toEqual({ x: 535, y: 229 })
    frameLetGoAt({ x: 535, y: 186 })
    expect(inputs.at(-1)?.rested).toEqual({ x: 535, y: 186 })
  })

  it('holds for as long as the hand stays within 16 px, however long; a pointer that is elsewhere has left', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    vi.advanceTimersByTime(5000)
    told.pointer = { x: 476, y: 214 }
    room.pointerMoved(told.pointer)
    room.pass()
    expect(inputs[0].pressed).toEqual({ x: 460, y: 230 })
    told.pointer = { x: 477, y: 230 }
    room.pointerMoved(told.pointer)
    room.pass()
    expect(inputs[1].pressed).toBeNull()
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    room.pass()
    expect(inputs[2].pressed).toEqual({ x: 460, y: 230 })
    told.pointer = null
    room.pointerMoved(told.pointer)
    room.pass()
    expect(inputs[3].pressed).toBeNull()
  })

  it('ends an old press by the place the move itself says: the scene knows the pointer one move late', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    // One last jump, heard before the stage's handler has written it: `told.pointer` is still at the press.
    room.pointerMoved({ x: 560, y: 230 })
    room.pass()
    expect(inputs[0].pressed).toBeNull()
  })

  it('counts the 700 ms from the LAST press: a double press holds until its second press is old', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 700, y: 300 }
    room.pressedAt({ x: 460, y: 230 })
    vi.advanceTimersByTime(300)
    room.pressedAt({ x: 460, y: 230 })
    vi.advanceTimersByTime(PRESS_HOLDS_MS - 1)
    room.pass()
    expect(inputs[0].pressed).toEqual({ x: 460, y: 230 })
    vi.advanceTimersByTime(1)
    room.pass()
    expect(inputs[1].pressed).toBeNull()
  })

  it('writes `rested` ONCE as a selection is made with no press, and never a pointer that moves', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 300, y: 120 }
    room.pass()
    expect(inputs[0].rested).toEqual({ x: 300, y: 120 })
    // The pointer goes away and the shape is nudged: the same selection, the same `rested`.
    told.pointer = { x: 20, y: 20 }
    told.scene = { ...told.scene, selection: selected('a', { x: 410, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(inputs[1].rested).toEqual({ x: 300, y: 120 })
    // Another selection, by a key: where the pointer rests now.
    told.scene = { ...told.scene, selection: selected('b', { x: 100, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(inputs[2].rested).toEqual({ x: 20, y: 20 })
  })

  it('writes no `rested` for a selection a press made, nor after that press has ended', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    expect(inputs[0].rested).toBeNull()
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    told.pointer = { x: 800, y: 40 }
    room.pointerMoved(told.pointer)
    room.pass()
    expect(inputs[1].pressed).toBeNull()
    expect(inputs[1].rested).toBeNull()
  })

  it('writes `rested` where a frame is let go, though the press of its first corner still holds: a quick drag', () => {
    const { room, told, inputs } = aRoom()
    told.scene = { ...told.scene, selection: null }
    room.declare(BAR, () => {})
    told.pointer = { x: 100, y: 500 }
    room.pressedAt({ x: 100, y: 500 })
    room.pass()
    // 300 ms later the hand is 400 px away and the frame holds two shapes: the press is too young to end.
    vi.advanceTimersByTime(300)
    told.pointer = { x: 420, y: 250 }
    room.pointerMoved(told.pointer)
    told.scene = { ...told.scene, selection: { ...selected('a', { x: 300, y: 300, width: 200, height: 60 }), ids: ['a', 'b'] } }
    room.pass()
    expect(inputs[1].pressed).toEqual({ x: 100, y: 500 })
    expect(inputs[1].rested).toEqual({ x: 420, y: 250 })
    // The press ends and the hand rests where it let go: the function is still told where.
    vi.advanceTimersByTime(PRESS_HOLDS_MS)
    room.pass()
    expect(inputs[2].pressed).toBeNull()
    expect(inputs[2].rested).toEqual({ x: 420, y: 250 })
  })

  it('writes no `rested` for a selection made while the hand is still on its press', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    told.pointer = { x: 460, y: 230 }
    room.pressedAt({ x: 460, y: 230 })
    room.pass()
    told.pointer = { x: 470, y: 240 }
    told.scene = { ...told.scene, selection: selected('b', { x: 100, y: 200, width: 120, height: 60 }) }
    room.pass()
    expect(inputs[1].rested).toBeNull()
  })
})

describe('after a frame: the books the pass was told from', () => {
  /**
   * A frame: the pass, then what the scene writes after it, then the after-frame effect and its microtask. The cases count the frames the BOOKS ask
   * for from the second frame on: the pass of the first, in which the selection is made, asks one of its own.
   */
  async function frame(room: Room, writes: () => void = () => {}): Promise<void> {
    room.pass()
    writes()
    room.settle()
    await Promise.resolve()
  }

  it('hears the marker with its pin, the name in hand AS IT IS DRAWN and the marks of breakpoints, each once', () => {
    expect([...ROOM_HEARS]).toEqual(expect.arrayContaining(['here', 'handAsDrawn', 'breaks']))
    // The book 'hand' is the names' first layout: a name in hand may be drawn elsewhere (the second layout takes it off a line).
    expect([...ROOM_HEARS]).not.toContain('hand')
    expect(new Set(ROOM_HEARS).size).toBe(ROOM_HEARS.length)
    expect(SETTLE_FRAMES).toBe(2)
  })

  it('asks ONE more frame where a book changed after the pass, and none after the second pass: it ends', async () => {
    const { room, told, frames } = aRoom()
    room.declare(BAR, () => {})
    await frame(room)
    frames.asked = 0
    await frame(room, () => told.books.set('breaks', [{ x: 400, y: 150, width: 24, height: 24 }]))
    expect(frames.asked).toBe(1)
    // The marks stand where they stood: no book answers the room.
    await frame(room)
    await frame(room)
    expect(frames.asked).toBe(1)
  })

  it('asks no frame at rest: the books are what the pass read', async () => {
    const { room, told, frames } = aRoom()
    told.books.set('here', [{ x: 440, y: 140, width: 40, height: 52 }])
    room.declare(BAR, () => {})
    await frame(room)
    frames.asked = 0
    await frame(room)
    expect(frames.asked).toBe(0)
  })

  it('never asks a third frame in a row for the books alone: a ring is stopped, never followed', async () => {
    const { room, told, frames } = aRoom()
    room.declare(BAR, () => {})
    await frame(room)
    frames.asked = 0
    let at = 0
    const ring = (): void => {
      at += 1
      told.books.set('handAsDrawn', [{ x: 400 + at, y: 270, width: 90, height: 16 }])
    }
    for (let i = 0; i < 6; i++) await frame(room, ring)
    expect(frames.asked).toBe(SETTLE_FRAMES)
  })

  it('counts anew when something else changed (a zoom): the last frame of a move still gets its one more frame', async () => {
    const { room, told, frames } = aRoom()
    room.declare(BAR, () => {})
    await frame(room)
    frames.asked = 0
    for (let zoom = 1; zoom <= 5; zoom++) {
      // The camera's frame: the shape stands elsewhere, and the marks follow it after the pass.
      told.scene = { ...told.scene, selection: selected('a', { x: 400 + zoom, y: 200, width: 120, height: 60 }) }
      await frame(room, () => told.books.set('breaks', [{ x: 400 + zoom, y: 150, width: 24, height: 24 }]))
    }
    expect(frames.asked).toBe(5)
    await frame(room)
    expect(frames.asked).toBe(5)
  })
})

describe('the room moves, and rests: a sign is asked afresh only then', () => {
  const SIGN: Declared = { ...BAR, id: 'voice-sign', kind: 'sign', sizes: [{ width: 460, height: 171 }, { width: 235, height: 66 }], anchor: { at: 'edge', edge: 'left', along: 'start' }, sides: ['left'], gap: 12, gives: ['slide', 'shrink'], names: 'pass' }
  const PAGE: RoomRead = { stage: STAGE, free: { x: 0, y: 0, ...STAGE }, open: { dock: false, sidePanel: true }, fixed: [], overlay: { x: 0, y: 0 } }
  /** The phases' window where a person moved it, over the sign's corner. */
  const WINDOW: FixedBox = { id: 'phases-window-moved', box: { x: 12, y: 0, width: 500, height: 120 }, pressable: true, inSight: true, fit: 'over', names: 'keepOff' }

  /** A room around the one function itself, the sign declared and placed with nothing else on the stage. */
  function aRoomWithTheSign() {
    const told = { page: PAGE }
    const moved: Array<boolean | undefined> = []
    const frames = { asked: 0 }
    const place = (input: RoomInput): RoomAnswer => {
      moved.push(input.moving)
      return placeRoom(input)
    }
    const room = roomOf({ place, page: () => told.page, book: () => [], pointer: () => null, askFrame: () => (frames.asked += 1), watch: () => () => undefined })
    room.declare(SIGN, () => undefined)
    room.pass()
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    room.pass()
    const sign = (): Placed => room.last()!.places.get('voice-sign')!
    /** The window comes over the sign: the room is told anew. */
    const windowComes = (): void => {
      told.page = { ...PAGE, fixed: [WINDOW] }
      room.pass()
    }
    return { room, moved, frames, sign, windowComes }
  }

  it('tells the function that the room moves while it is told anew and for the hold after, and asks it once more when the hold has passed', () => {
    const { room, moved, frames, sign, windowComes } = aRoomWithTheSign()
    expect(sign()).toMatchObject({ box: { x: 12, y: 12 }, size: 0 })
    windowComes()
    expect(moved[moved.length - 1]).toBe(true)
    expect(sign()).toMatchObject({ box: { x: 12, y: 12 }, stood: { unrested: 'kept' } })
    frames.asked = 0
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    expect(frames.asked).toBe(1)
    room.pass()
    expect(moved[moved.length - 1]).toBe(false)
    expect(sign().box.y).toBeGreaterThan(WINDOW.box.height)
    expect(sign().stood?.unrested).toBeUndefined()
  })

  it('does not rest while a hand holds a thing of the page that is not the drawing: the sign waits under a window that is held still', () => {
    const { room, moved, sign, windowComes } = aRoomWithTheSign()
    room.heldOffCanvas()
    windowComes()
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    room.pass()
    expect(moved[moved.length - 1]).toBe(true)
    expect(sign()).toMatchObject({ box: { x: 12, y: 12 } })
    room.letGoAt(null)
    vi.advanceTimersByTime(FOLD_HOLDS_MS)
    room.pass()
    expect(moved[moved.length - 1]).toBe(false)
    expect(sign().box.y).toBeGreaterThan(WINDOW.box.height)
  })
})

describe("what the drawing declares: a link's plates, stood before anything is placed", () => {
  const HOME: RoomBox = { x: 563.7, y: 236.8, width: 123, height: 20 }
  const LEGEND: FixedBox = { id: 'legend', box: { x: 520, y: 220, width: 200, height: 60 }, pressable: true, inSight: true, fit: 'out', names: 'keepOff' }
  /** A wish that says one plate at `home.box`, and counts its calls. */
  const aWish = (box: RoomBox = HOME) => {
    const home = { box, calls: 0 }
    const wish = () => {
      home.calls += 1
      return [{ key: 'e1.target', home: home.box }]
    }
    return { home, wish }
  }

  it('with a wish alone: the reader runs, the wish is called once a pass, the function is not called and no book is asked; the plate is answered and the last pass holds it, and no thing', () => {
    const { room, told, inputs, watch } = aRoom()
    const asked = vi.spyOn(told.books, 'get')
    const { home, wish } = aWish()
    room.declareOnDrawing('rim-plate', wish)
    expect(watch.started).toBe(1)
    expect(room.onDrawing('rim-plate', 'e1.target')).toBeNull()
    room.pass()
    room.pass()
    expect(home.calls).toBe(2)
    expect(inputs).toEqual([])
    expect(asked).not.toHaveBeenCalled()
    expect(room.onDrawing('rim-plate', 'e1.target')).toMatchObject({ box: HOME, gave: '', hidden: false })
    expect(room.onDrawing('rim-plate', 'another')).toBeNull()
    const last = room.last()!
    expect([...last.places.keys()]).toEqual(['rim-plate:e1.target'])
    expect(last.input).toMatchObject({ selection: null, drawing: { names: [], shapes: [], middles: [] }, things: [], before: null, free: told.page!.free })
    expect(last.fit).toEqual(told.page!.free)
    expect(last.fixed).toEqual([{ id: 'rim-plate', box: HOME, pressable: true, inSight: true, fit: 'over', names: 'keepOff' }])
  })

  it("with the bar: the function is handed the plate where the first step stood it, never the book's box of the frame before; no plate among its things; the bar's answer is the tip's", () => {
    const { room, told, inputs } = aRoom()
    told.page = { ...told.page!, fixed: [LEGEND, { ...LEGEND, id: 'rim-plate', box: { x: 10, y: 10, width: 123, height: 20 } }] }
    const heard = vi.fn()
    room.declareOnDrawing('rim-plate', aWish().wish)
    room.declare(BAR, heard)
    twoPasses(room)
    const stands = room.onDrawing('rim-plate', 'e1.target')!
    expect(stands.gave).toBe('sent')
    expect(inputs).toHaveLength(1)
    expect(inputs[0].fixed).toEqual([LEGEND, { id: 'rim-plate', box: stands.box, pressable: true, inSight: true, fit: 'over', names: 'keepOff' }])
    expect(inputs[0].things).toEqual([BAR])
    expect(heard.mock.calls[0][0].box).toEqual({ x: 400, y: 134, width: 817, height: 38 })
    expect([...room.last()!.places.keys()]).toEqual(['selection-bar', 'rim-plate:e1.target'])
    expect(room.last()!.places.get('rim-plate:e1.target')).toBe(stands)
  })

  it('with no wish the function is handed the page’s own list, the same object', () => {
    const { room, told, inputs } = aRoom()
    room.declare(BAR, () => {})
    room.pass()
    expect(inputs[0].fixed).toBe(told.page!.fixed)
  })

  it('the last thing of the page leaves while a wish stands: the reader goes on, the plates are stood, and the next bar is placed anew', () => {
    const { room, inputs, watch } = aRoom()
    room.declareOnDrawing('rim-plate', aWish().wish)
    const barGoes = room.declare(BAR, () => {})
    room.pass()
    barGoes()
    expect(watch.stopped).toBe(0)
    room.pass()
    expect(room.last()!.input.things).toEqual([])
    expect(room.onDrawing('rim-plate', 'e1.target')).not.toBeNull()
    room.declare(BAR, () => {})
    room.pass()
    expect(inputs).toHaveLength(2)
    expect(inputs[1].before).toBeNull()
  })

  it('the wish taken back with nothing else declared: the reader stops, no plate is answered and the last pass is null', () => {
    const { room, watch } = aRoom()
    const taken = room.declareOnDrawing('rim-plate', aWish().wish)
    room.pass()
    taken()
    expect(watch.stopped).toBe(1)
    expect(room.onDrawing('rim-plate', 'e1.target')).toBeNull()
    expect(room.last()).toBeNull()
    room.pass()
    expect(room.last()).toBeNull()
  })

  it('declared, taken back, declared: the stop of the first takes nothing of the second', () => {
    const { room, watch } = aRoom()
    const first = aWish()
    const second = aWish({ ...HOME, y: 300 })
    const takeFirst = room.declareOnDrawing('rim-plate', first.wish)
    room.declareOnDrawing('rim-plate', second.wish)
    takeFirst()
    room.pass()
    expect(watch.stopped).toBe(0)
    expect(first.home.calls).toBe(0)
    expect(room.onDrawing('rim-plate', 'e1.target')?.box.y).toBe(300)
  })

  it('with no reading of the page the wish is not called and no plate is answered', () => {
    const { room, told } = aRoom()
    const { home, wish } = aWish()
    room.declareOnDrawing('rim-plate', wish)
    room.pass()
    told.page = null
    room.pass()
    expect(home.calls).toBe(1)
    expect(room.onDrawing('rim-plate', 'e1.target')).toBeNull()
  })

  it('a plate does not move for a press inside it, a pointer resting on it, a selection over it or a book that changed', () => {
    const { room, told } = aRoom()
    told.page = { ...told.page!, fixed: [LEGEND] }
    room.declareOnDrawing('rim-plate', aWish().wish)
    room.declare(BAR, () => {})
    room.pass()
    const stood = room.onDrawing('rim-plate', 'e1.target')!.box
    const middle = { x: stood.x + stood.width / 2, y: stood.y + stood.height / 2 }
    room.pressedAt(middle)
    room.pass()
    told.pointer = middle
    told.scene = { ...told.scene, selection: selected('b', stood) }
    told.books.set('here', [stood])
    room.pass()
    expect(room.onDrawing('rim-plate', 'e1.target')!.box).toEqual(stood)
  })

  it('a press that selects nothing while a wish stands is held while the hand rests within 16 px of it, however long, and ends once the hand has left', () => {
    const { room, told, inputs } = aRoom()
    told.scene = { ...told.scene, selection: null }
    room.declareOnDrawing('rim-plate', aWish().wish)
    room.pressedAt({ x: 100, y: 100 })
    room.letGoAt({ x: 100, y: 100 })
    told.pointer = { x: 110, y: 104 }
    vi.advanceTimersByTime(PRESS_HOLDS_MS * 3)
    room.pointerMoved(told.pointer)
    room.declare(BAR, () => {})
    room.pass()
    expect(inputs.at(-1)?.pressed).toEqual({ x: 100, y: 100 })
    told.pointer = { x: 140, y: 100 }
    room.pointerMoved(told.pointer)
    room.pass()
    expect(inputs.at(-1)?.pressed).toBeNull()
  })

  it('a home that moves tells the room anew; the same homes do not', () => {
    const { room, inputs } = aRoom()
    const { home, wish } = aWish()
    room.declareOnDrawing('rim-plate', wish)
    room.declare(BAR, () => {})
    room.pass()
    room.pass()
    expect(inputs).toHaveLength(1)
    home.box = { ...HOME, x: HOME.x + 4 }
    room.pass()
    expect(inputs).toHaveLength(2)
    expect(inputs[1].fixed[0].box).toEqual(home.box)
  })
})
