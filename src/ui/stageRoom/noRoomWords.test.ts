import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RoomSaid } from '../../stageRoom'
import { HIDE_DOCK } from '../factory/shellWords'
import { SIDE_PANEL } from '../sidePanel/words'
import type { RoomLast } from '../../scene/stageRoom/room'
import type { Placed, RoomBox, RoomPoint } from '../../stageRoom'
import { NO_ROOM_HOLDS_MS, noRoomSayer, noRoomWords } from './noRoomWords'

const keys = vi.hoisted(() => new Map<string, string>([['factory.dock', 'Y']]))
vi.mock('../../commands/registry', () => ({ shortcutLabel: (id: string) => keys.get(id) }))
// The sayer is given its room and its voice by each case: the app's own room is not loaded here.
vi.mock('../../scene/stageRoom/room', () => ({ room: { last: () => null } }))

const CLOSES: RoomSaid['close'][] = ['dock', 'sidePanel', 'window']

describe('the sentence of no room', () => {
  it('says what happened and what makes room, by the control’s own name and its key', () => {
    expect(noRoomWords({ close: 'dock', also: null })).toBe(`No room here for this selection’s tools. To make room, choose “${HIDE_DOCK}” (Y).`)
    expect(noRoomWords({ close: 'sidePanel', also: null })).toBe(`No room here for this selection’s tools. To make room, choose “${SIDE_PANEL.hide}”.`)
    expect(noRoomWords({ close: 'window', also: null })).toBe('No room here for this selection’s tools. To make room, make the window larger.')
  })

  it('never names a thing that is closed: only what the room said to close', () => {
    const names: Record<RoomSaid['close'], string> = { dock: HIDE_DOCK, sidePanel: SIDE_PANEL.hide, window: 'window' }
    for (const close of CLOSES) {
      const words = noRoomWords({ close, also: 'sidePanel' })
      for (const other of CLOSES) expect(words.includes(names[other]), `${close} names ${other}`).toBe(other === close)
    }
  })

  it('reads a control’s key from its command: a key that is set anew is said anew', () => {
    keys.set(SIDE_PANEL.command, '⌘.')
    expect(noRoomWords({ close: 'sidePanel', also: null })).toContain(`“${SIDE_PANEL.hide}” (⌘.)`)
    keys.delete(SIDE_PANEL.command)
  })
})

describe('the sentence of no room on the screen (noRoomSayer)', () => {
  const HIDDEN: Placed = { box: { x: 0, y: 0, width: 0, height: 0 }, side: null, size: 0, gave: 'hide', hidden: true, said: { close: 'window', also: null }, stood: null }
  const STANDS: Placed = { ...HIDDEN, box: { x: 100, y: 100, width: 400, height: 38 }, side: 'above', gave: '', hidden: false, said: null }
  const WORDS = noRoomWords({ close: 'window', also: null })

  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  /** The answer holds: the room is told nothing more for as long as the sayer waits. */
  const rest = () => vi.advanceTimersByTime(NO_ROOM_HOLDS_MS)

  /** A sayer with the room's last pass as the case sets it; `up` is what its voice has on the screen. */
  function sayer() {
    const now: { ids: string[]; box: RoomBox; pressed: RoomPoint | null } = { ids: ['a'], box: { x: 300, y: 200, width: 200, height: 120 }, pressed: null }
    const said: string[] = []
    const up: string[] = []
    const { placed: tell, away } = noRoomSayer(() => ({ input: { selection: { ids: now.ids, box: now.box }, pressed: now.pressed } }) as unknown as RoomLast, {
      say: (words) => {
        said.push(words)
        up.push(words)
      },
      takeBack: (words) => void up.splice(0, up.length, ...up.filter((shown) => shown !== words)),
    })
    return { now, said, up, tell, away }
  }

  it('speaks once the tools have been hidden for the hold, and not again while the view moves or a press ends', () => {
    const { now, said, tell } = sayer()
    now.pressed = { x: 10, y: 10 }
    tell(HIDDEN)
    expect(said).toEqual([])
    rest()
    tell(HIDDEN)
    now.pressed = null
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS])
  })

  // A case met in the running app: "Reviewer agent" twelve steps of the wheel in. On its way to the size at which the tools
  // may stand on the shape, the view passed through a room that hid them, and the sentence was said beside tools in sight.
  it('says nothing of a room the view only passes through on its way to tools that stand on the shape', () => {
    const { said, tell } = sayer()
    tell(STANDS)
    tell(HIDDEN)
    vi.advanceTimersByTime(NO_ROOM_HOLDS_MS - 1)
    tell({ ...STANDS, gave: 'onShape' })
    vi.advanceTimersByTime(10 * NO_ROOM_HOLDS_MS)
    expect(said).toEqual([])
  })

  it('says nothing beside tools in sight, whatever they were given: a first wish, on the shape, shorter, sent', () => {
    const shown: Placed['gave'][] = ['', 'onShape', 'shrink', 'sent']
    for (const gave of shown) {
      const { said, tell } = sayer()
      // A place that still names what is open is in sight all the same: only a hidden thing is spoken for.
      tell({ ...STANDS, gave, said: { close: 'sidePanel', also: null } })
      rest()
      expect(said, gave).toEqual([])
    }
  })

  it('takes the sentence back the moment the tools stand again', () => {
    const { said, up, tell } = sayer()
    tell(HIDDEN)
    rest()
    expect(up).toEqual([WORDS])
    tell({ ...STANDS, gave: 'shrink' })
    expect(up).toEqual([])
    expect(said).toEqual([WORDS])
  })

  it('speaks again each time the tools go from shown to hidden for the same selection, with no press', () => {
    const { said, up, tell } = sayer()
    tell(HIDDEN)
    rest()
    tell(STANDS)
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS, WORDS])
    expect(up).toEqual([WORDS])
  })

  it('speaks again at each press on the drawing that finds no bar, though it is at the same point', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    rest()
    now.pressed = { x: 10, y: 10 }
    tell(HIDDEN)
    tell(HIDDEN)
    rest()
    now.pressed = { x: 10, y: 10 }
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS, WORDS, WORDS])
  })

  it('speaks again for another selection, and for the first one when it is selected again', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    rest()
    now.ids = ['b']
    tell(HIDDEN)
    rest()
    now.ids = ['a']
    tell(HIDDEN)
    rest()
    expect(said).toHaveLength(3)
  })

  // The panel under the drawing sliding shut gives the bar a place, takes it for a frame and gives it back.
  it('says nothing more of a place that is taken for a frame and given back', () => {
    const { now, said, up, tell } = sayer()
    now.pressed = { x: 10, y: 10 }
    tell(HIDDEN)
    rest()
    tell(STANDS)
    tell(null)
    tell(HIDDEN)
    tell(STANDS)
    rest()
    expect(said).toEqual([WORDS])
    expect(up).toEqual([])
  })

  it('speaks at a press that finds no bar, though the bar had nothing to stand at in the pass before', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    rest()
    now.pressed = { x: 10, y: 10 }
    tell(null)
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS, WORDS])
  })

  it('names what is open at the moment it speaks, not what was open when the tools went', () => {
    const { said, tell } = sayer()
    tell({ ...HIDDEN, said: { close: 'dock', also: null } })
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS])
  })

  it('takes the sentence back the moment the tools have nothing to stand at: it stands for as long as it is so and no longer', () => {
    const { up, tell } = sayer()
    tell(HIDDEN)
    rest()
    expect(up).toEqual([WORDS])
    tell(null)
    expect(up).toEqual([])
  })

  it('says nothing once the selection is let go before the hold is over', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    now.ids = []
    rest()
    expect(said).toEqual([])
  })

  it('says nothing of a bar that has a place, or of one with nothing to stand at', () => {
    const { said, tell } = sayer()
    tell(STANDS)
    tell(null)
    rest()
    expect(said).toEqual([])
  })

  // A case met in the running app: in 3D, a step of the wheel out each 300 ms, the view glided
  // into a room that hid the tools and left it at the next step, 330 to 360 ms in all: the sentence flashed beside tools.
  it('says nothing of rooms the view glides through, however long: the wait begins anew each time the selection is told elsewhere', () => {
    const { now, said, tell } = sayer()
    tell(STANDS)
    for (let frame = 1; frame <= 10; frame++) {
      now.box = { ...now.box, x: now.box.x - 4, width: now.box.width + 8 }
      tell(HIDDEN)
      vi.advanceTimersByTime(NO_ROOM_HOLDS_MS - 100)
    }
    tell(STANDS)
    rest()
    expect(said).toEqual([])
  })

  it('speaks once the view has come to rest in a room with no place: the hold counts from the selection’s last move', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    vi.advanceTimersByTime(NO_ROOM_HOLDS_MS - 100)
    now.box = { ...now.box, y: now.box.y + 30 }
    tell(HIDDEN)
    vi.advanceTimersByTime(NO_ROOM_HOLDS_MS - 1)
    expect(said).toEqual([])
    vi.advanceTimersByTime(1)
    expect(said).toEqual([WORDS])
  })

  it('takes a selection told a fraction of a pixel elsewhere as at rest', () => {
    const { now, said, tell } = sayer()
    tell(HIDDEN)
    vi.advanceTimersByTime(NO_ROOM_HOLDS_MS - 100)
    now.box = { ...now.box, x: now.box.x + 0.4 }
    tell(HIDDEN)
    vi.advanceTimersByTime(100)
    expect(said).toEqual([WORDS])
  })

  // The bar over a selection is off the page whenever nothing is selected, a shape is dragged, a name is typed, a
  // diagram is on its way or another tool is in hand: the look met the sentence beside the next selection's tools.
  it('takes the sentence back when the tools leave the page, and says nothing for another selection whose tools then stand', () => {
    const { now, said, up, tell, away } = sayer()
    tell(HIDDEN)
    rest()
    expect(up).toEqual([WORDS])
    away()
    expect(up).toEqual([])
    now.ids = ['b']
    tell(STANDS)
    rest()
    expect(up).toEqual([])
    expect(said).toEqual([WORDS])
  })

  it('says nothing once the tools left the page before the hold is over', () => {
    const { said, tell, away } = sayer()
    tell(HIDDEN)
    away()
    rest()
    expect(said).toEqual([])
  })

  it('speaks again when the tools come back to the page and still find no room', () => {
    const { said, up, tell, away } = sayer()
    tell(HIDDEN)
    rest()
    away()
    tell(HIDDEN)
    rest()
    expect(said).toEqual([WORDS, WORDS])
    expect(up).toEqual([WORDS])
  })
})
