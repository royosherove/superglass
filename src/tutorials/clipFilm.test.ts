import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../styles/testing/sheet'

/*
 * The film of a task as the recorder makes it (scripts/lib/tutorials-clip-film.mjs): which part of the window it
 * shows, by what a rehearsal saw, and that the card's sheet shows the film at the recorder's own sizes. The
 * recorder's file is a script and no module of the app, so it is read here as the recorder reads it: by its path.
 */

type Box = { left: number; top: number; right: number; bottom: number }
type Part = { x: number; y: number; width: number; height: number }

/** What a rehearsal saw of a task, as the recorder hands it to the rule. */
interface Seen {
  window: { width: number; height: number }
  /** What the ring stood round, and whether that is a shape. */
  ringed: { shape: boolean; box: Box | null }
  /** The shape that was in hand (marked) as the task began, where it stood then. */
  inHand: Box | null
  /** The shapes the task changed, as the task ends. */
  changed: Box[]
  /** For a run the task began or stepped: the two shapes the work goes between first. */
  first: Box[]
  /** Every shape, before and after. */
  all: Box[]
  /** The words of the open view’s card that the task turned: the card came, or says another thing. */
  said: Box[]
  /** The list of commands as it stood open with a title or a lesson’s word typed, its field and its rows, where an act went through it. */
  list: Box | null
  view: boolean
  run: boolean
  /** The words that stand inside what the ring stood round are others as the task ends. */
  ringTurned: boolean
  /** The field that held the keyboard as an act of the task typed a text; not the field of the list of commands. */
  typed?: Box | null
  /** Where the shape that was in hand as the task began stands as the task ends. */
  inHandAfter?: Box | null
  /** The words that came, as the task ends, to the part of the window its ring stood in; none on the stage. */
  beside?: Box[]
  /** For a task whose acts run one command by its key over and over: the shapes the mark stood on, one after each. */
  walked?: Box[]
  /** For a task that named, moved or made no shape: the shapes at the ends of every connector that came or that is another in its ends, its kind of line or its mark. */
  joined?: Box[]
  /** A window that an act of the task opened over the app, not the list of commands, and that is gone as the task ends: where it stood. */
  opened?: Box | null
  /** For shapes that are others in their layer alone, on a flat stage: the words that turned in a part of the window round the stage, far from the ring, with the words on their lines. */
  turned?: Box[]
  /** Between two acts of the task the stage was cut at another layer than as the task began (layers were off it), and the cut is as it began as the task ends. */
  away?: boolean
}

interface FilmFile {
  FILM: { width: number; height: number; shown: number }
  partFilmed: (seen: Seen) => Part
  filmShows: (seen: Seen) => Part[]
}

const { FILM, partFilmed, filmShows } = (await import(/* @vite-ignore */ new URL('../../scripts/lib/tutorials-clip-film.mjs', import.meta.url).href)) as FilmFile

const WINDOW = { width: 1280, height: 720 }
const box = (left: number, top: number, width = 120, height = 60): Box => ({ left, top, right: left + width, bottom: top + height })

/** A rehearsal that saw nothing happen, on a stage of three shapes in a row. */
const ORDER = box(200, 330)
const PACK = box(580, 330)
const SHIP = box(960, 330)
const seen = (over: Partial<Seen>): Seen => ({ window: WINDOW, ringed: { shape: false, box: null }, inHand: null, changed: [], first: [], all: [ORDER, PACK, SHIP], said: [], list: null, view: false, run: false, ringTurned: false, ...over })

const holds = (part: Part, inner: Box): boolean => part.x <= inner.left && part.y <= inner.top && part.x + part.width >= inner.right && part.y + part.height >= inner.bottom
const meets = (part: Part, other: Box): boolean => part.x < other.right && part.x + part.width > other.left && part.y < other.bottom && part.y + part.height > other.top
const middleOf = (part: Part): { x: number; y: number } => ({ x: part.x + part.width / 2, y: part.y + part.height / 2 })

describe('the part of the window a film shows', () => {
  it('is what the open view’s card says anew, where the task changed no shape and its ring stood round none', () => {
    const button = box(330, 181, 24, 24)
    const words = [box(77, 185, 120, 18), box(88, 216, 200, 40)]
    const part = partFilmed(seen({ ringed: { shape: false, box: button }, said: words }))
    expect(words.every((word) => holds(part, word))).toBe(true)
    expect(part.width).toBeLessThanOrEqual(FILM.width)
    // A run that the task began does not take the film to its two shapes: the card says what the run came to.
    expect(partFilmed(seen({ ringed: { shape: false, box: button }, said: words, run: true, first: [ORDER, PACK] }))).toEqual(part)
  })

  it('is the head of those words, one to one, where they are taller than the file', () => {
    const card = box(64, 121, 342, 428)
    const part = partFilmed(seen({ said: [card] }))
    expect(part).toEqual({ x: 43, y: 105, width: FILM.width, height: FILM.height })
  })

  it('stays with the shapes where the task changed one or its ring stood round one, whatever the card says', () => {
    const words = [box(77, 185, 120, 18)]
    expect(partFilmed(seen({ ringed: { shape: true, box: PACK }, said: words }))).toEqual(partFilmed(seen({ ringed: { shape: true, box: PACK } })))
    expect(partFilmed(seen({ changed: [SHIP], said: words }))).toEqual(partFilmed(seen({ changed: [SHIP] })))
  })

  it('is the shapes the task changed with the shape the ring stood round, where they fit in the file one to one', () => {
    const came = box(740, 330)
    const part = partFilmed(seen({ ringed: { shape: true, box: PACK }, changed: [came] }))
    expect(holds(part, PACK) && holds(part, came)).toBe(true)
    expect(part.width).toBeLessThanOrEqual(FILM.width)
  })

  it('keeps to the ringed shape where the changed shapes are wider than the file', () => {
    const part = partFilmed(seen({ ringed: { shape: true, box: PACK }, changed: [ORDER, SHIP] }))
    expect(middleOf(part)).toEqual({ x: (PACK.left + PACK.right) / 2, y: (PACK.top + PACK.bottom) / 2 })
    expect(holds(part, ORDER) || holds(part, SHIP)).toBe(false)
  })

  it('keeps to the shape that was in hand as the task began where the changed shapes are wider than the file, wherever the ring stands', () => {
    // A task done from a menu has its ring on the menu's button. "First steps", the shape joined to Pack: the view
    // slid as the new shape came, so Pack ends where Order stood and the new shape where Pack stood.
    const menu = box(121, 5, 55, 34)
    const fromMenu = partFilmed(seen({ ringed: { shape: false, box: menu }, inHand: PACK, changed: [ORDER, PACK] }))
    expect(middleOf(fromMenu)).toEqual({ x: (PACK.left + PACK.right) / 2, y: (PACK.top + PACK.bottom) / 2 })
    expect(holds(fromMenu, ORDER)).toBe(false)
    // What the task is done to comes before where its ring happens to stand.
    const ringElsewhere = partFilmed(seen({ ringed: { shape: true, box: SHIP }, inHand: PACK, changed: [ORDER, SHIP] }))
    expect(middleOf(ringElsewhere).x).toBe((PACK.left + PACK.right) / 2)
  })

  it('is the other changed shapes where they are wider than the file and the shape in hand still stands on its place', () => {
    // "A factory from the keyboard", the shape joined to Customer: the view slid less than a shape, so the place of
    // the shape in hand shows that shape again and nothing of the answer; the new shape stands beside it.
    const button = box(8, 612, 36, 36)
    for (const now of [ORDER, box(160, 330)]) {
      const part = partFilmed(seen({ ringed: { shape: false, box: button }, inHand: ORDER, changed: [now, SHIP], inHandAfter: now }))
      expect(holds(part, SHIP)).toBe(true)
      expect(meets(part, now)).toBe(false)
    }
    // A view that slid a whole shape has put the answer where the shape in hand stood: as before.
    const joined = { ringed: { shape: false, box: button }, inHand: PACK, changed: [ORDER, PACK] }
    const slid = partFilmed(seen({ ...joined, inHandAfter: ORDER }))
    expect(slid).toEqual(partFilmed(seen(joined)))
    expect(middleOf(slid).x).toBe((PACK.left + PACK.right) / 2)
    // Nor where a run began: the shape in hand is not what such a task is done to.
    const began = { ...joined, changed: [PACK, SHIP], run: true, first: [ORDER, PACK] }
    expect(partFilmed(seen({ ...began, inHandAfter: PACK }))).toEqual(partFilmed(seen(began)))
  })

  it('keeps to the first changed shape where they are wider than the file, no shape was in hand and the ring stood round no shape', () => {
    const part = partFilmed(seen({ ringed: { shape: false, box: box(20, 20, 40, 40) }, changed: [SHIP, ORDER] }))
    expect(holds(part, SHIP)).toBe(true)
    expect(holds(part, ORDER)).toBe(false)
  })

  it('is, for a run the task began, the way between the two shapes the work goes between first', () => {
    const part = partFilmed(seen({ run: true, first: [ORDER, PACK], ringed: { shape: false, box: box(20, 20, 40, 40) } }))
    expect(part.width).toBe(FILM.width)
    expect(middleOf(part).x).toBe((ORDER.left + PACK.right) / 2)
  })

  it('is what the ring stood round for a task that changed no shape, no run and not the view', () => {
    const button = box(900, 12, 80, 28)
    const part = partFilmed(seen({ ringed: { shape: false, box: button } }))
    expect(holds(part, button)).toBe(true)
    expect(part.width).toBe(FILM.shown)
  })

  it('is the ring with the words that came beside it, from their head, for a task that changed nothing else', () => {
    // A key that adds a row to a list: the ring is on the button that does the same, the new row comes under it.
    const button = { shape: false, box: box(1222, 116, 24, 24) }
    const rows = [box(1016, 150, 54, 16), box(1037, 172, 143, 28)]
    const part = partFilmed(seen({ ringed: button, beside: rows }))
    expect(holds(part, button.box) && rows.every((row) => holds(part, row))).toBe(true)
    expect(part.width).toBeGreaterThan(FILM.shown)
    // A ring whose own words turned keeps to the ring.
    expect(partFilmed(seen({ ringed: button, beside: rows, ringTurned: true }))).toEqual(partFilmed(seen({ ringed: button, ringTurned: true })))
  })

  it('is what holds the end shapes of every connector the task made, marked or turned, however wide, where it changed no other shape', () => {
    const menu = { shape: false, box: box(200, 8, 49, 28) }
    const part = partFilmed(seen({ ringed: menu, joined: [ORDER, PACK] }))
    expect(holds(part, ORDER) && holds(part, PACK)).toBe(true)
    expect(part.width / part.height).toBe(FILM.width / FILM.height)
    expect(part.width).toBeGreaterThan(FILM.width)
    // The shapes that lost the mark as their connectors took it stand at those ends: the same part.
    expect(partFilmed(seen({ ringed: menu, joined: [ORDER, PACK], changed: [ORDER] }))).toEqual(part)
    // A changed shape at no such end, a ring round a shape, a ring whose words turned and the card of the view come first.
    for (const first of [{ changed: [SHIP] }, { ringed: { shape: true, box: PACK } }, { ringTurned: true }, { said: [box(64, 121, 342, 428)] }]) {
      const other = seen({ ringed: menu, ...first })
      expect(partFilmed({ ...other, joined: [ORDER, PACK] })).toEqual(partFilmed(other))
    }
  })

  it('is, for a task that opened a window and closed it and changed nothing, that window from its head, one to one', () => {
    const button = { shape: false, box: box(1144, 8, 28, 28) }
    const opened = box(268, 37, 745, 646)
    const part = partFilmed(seen({ ringed: button, opened }))
    expect(part).toEqual({ x: opened.left - 16, y: opened.top - 16, width: FILM.width, height: FILM.height })
    expect(meets(part, button.box)).toBe(false)
    // A changed shape, the whole drawing of a changed view and a ring whose words turned come first.
    for (const first of [{ changed: [SHIP] }, { view: true }, { ringTurned: true }]) {
      const other = seen({ ringed: button, ...first })
      expect(partFilmed({ ...other, opened })).toEqual(partFilmed(other))
    }
  })

  it('is, for shapes that went to another layer on a flat stage, the words that turned far from the ring, with their lines', () => {
    const menu = { shape: false, box: box(313, 8, 54, 28) }
    const rows = [box(1037, 172, 143, 28), box(1189, 180, 6, 12), box(1037, 201, 143, 28), box(1189, 209, 6, 12)]
    const part = partFilmed(seen({ ringed: menu, changed: [ORDER, PACK], inHand: ORDER, turned: rows }))
    expect(rows.every((row) => holds(part, row))).toBe(true)
    expect(meets(part, ORDER) || meets(part, PACK) || meets(part, menu.box)).toBe(false)
    expect(part.width).toBe(FILM.shown)
    // A ring round a shape keeps the film with the shapes.
    const round = seen({ ringed: { shape: true, box: PACK }, changed: [ORDER, PACK] })
    expect(partFilmed({ ...round, turned: rows })).toEqual(partFilmed(round))
  })

  it('is every shape, however wide, for a task that took layers off the stage for a while, so that what stayed is seen beside what went', () => {
    const menu = { shape: false, box: box(313, 8, 54, 28) }
    const part = partFilmed(seen({ ringed: menu, changed: [SHIP], inHand: SHIP, away: true }))
    expect(holds(part, ORDER) && holds(part, PACK) && holds(part, SHIP)).toBe(true)
    expect(part.width).toBeGreaterThan(FILM.width)
    // A ring round a shape keeps the film with the shapes.
    const round = seen({ ringed: { shape: true, box: PACK }, changed: [SHIP] })
    expect(partFilmed({ ...round, away: true })).toEqual(partFilmed(round))
  })

  it('is the whole drawing, however wide, for a task that changed the view and nothing else', () => {
    const part = partFilmed(seen({ view: true, ringed: { shape: false, box: box(900, 12, 80, 28) } }))
    expect(holds(part, ORDER) && holds(part, SHIP)).toBe(true)
    expect(part.width).toBeGreaterThan(FILM.width)
  })

  it('is what holds every shape the mark stood on in turn, however wide, for a task that walks the mark by one key', () => {
    // "A factory from the keyboard": the key that marks the next shape, pressed along the line.
    const walked = [ORDER, PACK, SHIP]
    const part = partFilmed(seen({ ringed: { shape: true, box: ORDER }, inHand: SHIP, walked }))
    expect(walked.every((shape) => holds(part, shape))).toBe(true)
    expect(part.width).toBeGreaterThan(FILM.width)
    expect(part.width / part.height).toBe(FILM.width / FILM.height)
    expect(part.x >= 0 && part.y >= 0 && part.x + part.width <= WINDOW.width && part.y + part.height <= WINDOW.height).toBe(true)
    // A mark that stood on one shape, or on none, walked nowhere: as before.
    const ringed = { ringed: { shape: true, box: ORDER } }
    for (const still of [[ORDER], []]) expect(partFilmed(seen({ ...ringed, walked: still }))).toEqual(partFilmed(seen(ringed)))
  })

  describe('for a task that turned the words inside what its ring stood round', () => {
    /** A control over the drawing that names what is in hand, far from the shapes the work goes between first. */
    const CHOOSER = box(520, 96, 260, 30)
    const atChooser = { ringed: { shape: false, box: CHOOSER }, ringTurned: true }
    const untouched = partFilmed(seen({ ringed: { shape: false, box: CHOOSER } }))

    it('is what the ring stood round, though the task stepped a run or moved the view', () => {
      const stepped = partFilmed(seen({ ...atChooser, run: true, first: [ORDER, PACK] }))
      expect(holds(stepped, CHOOSER)).toBe(true)
      expect(holds(stepped, ORDER) || holds(stepped, PACK)).toBe(false)
      expect(stepped.width / stepped.height).toBe(FILM.width / FILM.height)
      expect(stepped.width >= FILM.shown && stepped.width <= FILM.width).toBe(true)
      expect(stepped.x >= 0 && stepped.y >= 0 && stepped.x + stepped.width <= WINDOW.width && stepped.y + stepped.height <= WINDOW.height).toBe(true)
      expect(partFilmed(seen({ ...atChooser, view: true }))).toEqual(stepped)
      // Where neither a run nor the view moved, the ring's place was the film's already.
      expect(stepped).toEqual(untouched)
    })

    it('is as before where the rehearsal did not see those words turn', () => {
      const still = { ringed: { shape: false, box: CHOOSER } }
      expect(partFilmed(seen({ ...still, run: true, first: [ORDER, PACK] }))).toEqual(partFilmed(seen({ run: true, first: [ORDER, PACK] })))
      expect(partFilmed(seen({ ...still, view: true }))).toEqual(partFilmed(seen({ view: true })))
    })

    it('stays with the shapes and with the open view’s card where the task is answered there', () => {
      expect(partFilmed(seen({ ...atChooser, changed: [SHIP], run: true, first: [ORDER, PACK] }))).toEqual(partFilmed(seen({ changed: [SHIP], run: true, first: [ORDER, PACK] })))
      expect(partFilmed(seen({ ringed: { shape: true, box: PACK }, ringTurned: true, view: true }))).toEqual(partFilmed(seen({ ringed: { shape: true, box: PACK }, view: true })))
      const words = [box(77, 185, 120, 18)]
      expect(partFilmed(seen({ ...atChooser, said: words, view: true }))).toEqual(partFilmed(seen({ said: words })))
    })
  })

  describe('for a task whose ring stood round a shape while it began or stepped a run', () => {
    /** A fourth shape, far from the two that the work goes between first. */
    const WEIGH = box(1010, 560)
    const stepped = { ringed: { shape: true, box: WEIGH }, run: true, first: [ORDER, PACK], all: [ORDER, PACK, SHIP, WEIGH] }
    const alone = partFilmed(seen(stepped))
    const MIDDLE = { x: (WEIGH.left + WEIGH.right) / 2, y: (WEIGH.top + WEIGH.bottom) / 2 }

    it('is the ringed shape, whole, and neither of the two shapes the work goes between first', () => {
      expect(holds(alone, WEIGH)).toBe(true)
      expect(meets(alone, ORDER) || meets(alone, PACK)).toBe(false)
      expect(middleOf(alone)).toEqual(MIDDLE)
    })

    it('is the ringed shape alone, whatever shape was in hand and however far apart the changed shapes lie', () => {
      expect(middleOf(partFilmed(seen({ ...stepped, inHand: SHIP })))).toEqual(MIDDLE)
      const apart = partFilmed(seen({ ...stepped, inHand: SHIP, changed: [ORDER, WEIGH] }))
      expect(middleOf(apart)).toEqual(MIDDLE)
      expect(meets(apart, ORDER) || meets(apart, SHIP)).toBe(false)
    })

    it('holds the shapes the task changed with the ringed one, where all fit in the file one to one', () => {
      const came = box(830, 560)
      const part = partFilmed(seen({ ...stepped, changed: [came] }))
      expect(holds(part, WEIGH) && holds(part, came)).toBe(true)
      expect(part.width).toBeLessThanOrEqual(FILM.width)
      expect(meets(part, ORDER) || meets(part, PACK)).toBe(false)
    })
  })

  describe('for a task that typed a text into a field', () => {
    /** A field of a panel at the side, far from the open view’s card, which says a thing anew; the ring on a button. */
    const NOTE = box(1010, 420, 240, 56)
    const COUNT = box(77, 185, 120, 18)
    const answered = { ringed: { shape: false, box: box(330, 181, 24, 24) }, said: [COUNT] }
    const typedIn = { ...answered, typed: NOTE }

    it('is the field that held the keyboard, where the ring stood round no shape and no shape changed, whatever the card says', () => {
      const part = partFilmed(seen(typedIn))
      expect(holds(part, NOTE)).toBe(true)
      expect(meets(part, COUNT)).toBe(false)
      expect(partFilmed(seen({ ...typedIn, run: true, first: [ORDER, PACK] }))).toEqual(part)
    })

    it('is the head of a field that is taller or wider than the file, one to one', () => {
      expect(partFilmed(seen({ typed: box(900, 100, 360, 500) }))).toEqual({ x: 884, y: 84, width: FILM.width, height: FILM.height })
      expect(partFilmed(seen({ typed: box(300, 300, 900, 30) }))).toEqual({ x: 284, y: 207, width: FILM.width, height: FILM.height })
    })

    it('stays with the shapes where the ring stood round one or the task changed one, with a field that does not fit in the file with them as without it', () => {
      const onShapes = [{ ringed: { shape: true, box: PACK } }, { changed: [ORDER] }, { ringed: { shape: true, box: PACK }, changed: [ORDER, SHIP], run: true, first: [ORDER, PACK] }]
      for (const one of onShapes) expect(partFilmed(seen({ ...one, typed: NOTE }))).toEqual(partFilmed(seen(one)))
    })

    it('holds the field with what is kept of the shapes where both fit in the file one to one: the name typed under a shape that came', () => {
      const came = box(740, 330)
      const name = box(760, 470, 80, 24)
      const onShapes = { ringed: { shape: true, box: PACK }, changed: [came] }
      const part = partFilmed(seen({ ...onShapes, typed: name }))
      expect(holds(part, PACK) && holds(part, came) && holds(part, name)).toBe(true)
      expect(part.width).toBeLessThanOrEqual(FILM.width)
      expect(holds(partFilmed(seen(onShapes)), name)).toBe(false)
      // The view slid, so the new shape stands where the ringed one stood: that place with the name under it.
      const slid = partFilmed(seen({ ringed: { shape: true, box: PACK }, inHand: PACK, changed: [ORDER, PACK], typed: box(600, 400, 80, 24) }))
      expect(holds(slid, PACK) && holds(slid, box(600, 400, 80, 24))).toBe(true)
      expect(holds(slid, ORDER)).toBe(false)
    })

    it('is as before where the rehearsal answered no typed field', () => {
      const before = partFilmed(seen(answered))
      expect(holds(before, COUNT)).toBe(true)
      expect(partFilmed(seen({ ...answered, typed: null }))).toEqual(before)
    })
  })

  it('is in the film’s own shape, no wider than the file and inside the window, for a ringed shape with a run and for a typed field', () => {
    const corner = box(1236, 4, 40, 20)
    const parts = [
      partFilmed(seen({ ringed: { shape: true, box: corner }, run: true, first: [ORDER, SHIP] })),
      partFilmed(seen({ ringed: { shape: true, box: ORDER }, changed: [box(4, 4, 30, 30)], run: true, first: [PACK, SHIP] })),
      partFilmed(seen({ typed: corner })),
      partFilmed(seen({ typed: box(0, 600, 1280, 120) })),
    ]
    for (const part of parts) {
      expect(part.width / part.height).toBe(FILM.width / FILM.height)
      expect(part.width >= FILM.shown && part.width <= FILM.width).toBe(true)
      expect(part.x >= 0 && part.y >= 0 && part.x + part.width <= WINDOW.width && part.y + part.height <= WINDOW.height).toBe(true)
    }
  })

  it('is always in the film’s own shape, never narrower than the card shows it, and inside the window', () => {
    const corner = box(1230, 690, 40, 20)
    const parts = [
      partFilmed(seen({ ringed: { shape: false, box: corner } })),
      partFilmed(seen({ ringed: { shape: true, box: ORDER }, changed: [box(4, 4, 30, 30)] })),
      partFilmed(seen({ view: true })),
      partFilmed(seen({ run: true, first: [ORDER, SHIP] })),
    ]
    for (const part of parts) {
      expect(part.width / part.height).toBe(FILM.width / FILM.height)
      expect(part.width).toBeGreaterThanOrEqual(FILM.shown)
      expect(part.x >= 0 && part.y >= 0 && part.x + part.width <= WINDOW.width && part.y + part.height <= WINDOW.height).toBe(true)
    }
  })
})

describe('what the film of a task done through the list of commands shows', () => {
  /** A list as a rehearsal measured it, wider and taller than the file, and a task that is answered far from it. */
  const LIST = box(340, 96, 600, 420)
  const ANSWERED = seen({ changed: [SHIP] })
  const boxOf = (part: Part): Box => box(part.x, part.y, part.width, part.height)
  const inForm = (part: Part): boolean =>
    part.width / part.height === FILM.width / FILM.height && part.width >= FILM.shown && part.width <= FILM.width && part.x >= 0 && part.y >= 0 && part.x + part.width <= WINDOW.width && part.y + part.height <= WINDOW.height
  /** The recorder's hand and its rehearsal. The file drives a browser: read as text. */
  const HAND = readFileSync(new URL('../../scripts/lib/tutorials-clip.mjs', import.meta.url), 'utf8')

  it('is the head of the list from its top left corner, and then the part that shows the answer', () => {
    const parts = filmShows({ ...ANSWERED, list: LIST })
    expect(parts).toEqual([{ x: LIST.left - 16, y: LIST.top - 16, width: FILM.width, height: FILM.height }, partFilmed(ANSWERED)])
    expect(parts.every(inForm)).toBe(true)
  })

  it('shows a list that is wider than the file from its head, not from its middle', () => {
    const wide = box(100, 60, 1000, 500)
    const [first] = filmShows({ ...ANSWERED, list: wide })
    expect(holds(first, box(wide.left, wide.top, 300, 150))).toBe(true)
    expect(holds(first, box((wide.left + wide.right) / 2, (wide.top + wide.bottom) / 2, 1, 1))).toBe(false)
    // A list that stands in the corner of the window: its head, moved inside the window.
    const [corner] = filmShows({ ...ANSWERED, list: box(0, 0, 700, 400) })
    expect(corner).toEqual({ x: 0, y: 0, width: FILM.width, height: FILM.height })
  })

  it('is one part and no cut where the list and the answer fit in the file together', () => {
    const small = box(560, 300, 200, 80)
    // Answered beside its ring: a task that the rehearsal saw nothing of has the list alone.
    const near = seen({ ringed: { shape: false, box: box(600, 400, 80, 28) }, beside: [box(690, 404, 60, 16)] })
    const parts = filmShows({ ...near, list: small })
    expect(parts).toHaveLength(1)
    expect(holds(parts[0], small) && holds(parts[0], boxOf(partFilmed(near)))).toBe(true)
    expect(inForm(parts[0])).toBe(true)
  })

  it('answers, where the task changed nothing but words beside its ring, with the ring and those words from their head', () => {
    // "Add layer above" typed into the list: the ring is on the button that does the same, the new row comes under it.
    const button = box(1222, 152, 24, 24)
    const rows = [box(1016, 187, 70, 16), box(1040, 214, 46, 18)]
    const onButton = { ringed: { shape: false, box: button }, list: LIST }
    const [, answer] = filmShows(seen({ ...onButton, beside: rows }))
    expect(holds(answer, button) && rows.every((row) => holds(answer, row))).toBe(true)
    expect(inForm(answer)).toBe(true)
    // No second part where no words came; the same answer for a task that pressed a key and did not go through the list.
    expect(filmShows(seen(onButton))).toHaveLength(1)
    expect(partFilmed(seen({ ringed: onButton.ringed, beside: rows }))).toEqual(answer)
    // What the open view’s card says, a changed shape and the whole drawing of a changed view come first.
    for (const first of [{ said: [box(64, 121, 342, 428)] }, { changed: [SHIP] }, { view: true }]) {
      expect(filmShows(seen({ ...onButton, ...first, beside: rows }))[1]).toEqual(partFilmed(seen({ ringed: onButton.ringed, ...first })))
    }
  })

  it('is the list alone, with no cut, where the rehearsal saw nothing change once it had closed', () => {
    const onButton = { ringed: { shape: false, box: box(8, 612, 36, 36) }, list: LIST }
    expect(filmShows(seen(onButton))).toEqual([filmShows(seen({ ...onButton, changed: [SHIP] }))[0]])
    // Anything that the rehearsal saw gives the film its second part.
    const somethings: Partial<Seen>[] = [{ changed: [SHIP] }, { view: true }, { run: true, first: [ORDER, PACK] }, { said: [box(64, 121, 342, 428)] }, { beside: [box(60, 600, 70, 16)] }, { ringTurned: true }, { joined: [ORDER, PACK] }, { opened: box(268, 37, 745, 646) }, { away: true }]
    for (const some of somethings) expect(filmShows(seen({ ...onButton, ...some }))).toHaveLength(2)
  })

  it('is the one part of every other film where no act went through the list', () => {
    const others = [ANSWERED, seen({ view: true }), seen({ run: true, first: [ORDER, PACK] }), seen({ ringed: { shape: true, box: PACK }, changed: [ORDER, SHIP] }), seen({ said: [box(64, 121, 342, 428)] })]
    for (const other of others) expect(filmShows(other)).toEqual([partFilmed(other)])
  })

  it('tells the caps of the key of the list before it goes down, for a command that has no key of its own', () => {
    // The caps are asked of the page by the key: the command’s, else the list’s.
    expect(HAND).toMatch(/if \('run' in one\) \{\n\s+await expectCaps\(page, \(await keysFor\(page, one\.run\)\)\[0\] \?\? \(await keysFor\(page, COMMANDS\.palette\)\)\[0\] \?\? null\)/)
  })

  it('answers the list for a word that an act of the lesson types into it, as for a title that the recorder types, and no typed field', () => {
    expect(HAND).toMatch(/if \(!\(await page\.evaluate\(listStands, true\)\)\) typed = \(await page\.evaluate\(typedField\)\) \?\? typed\n\s+else \{\n[^}]*await sleep\(PACE\.opened\)\n\s+await watched\.whenTyped\(\)/)
  })

  it('answers the end shapes of the connectors that came or are others, where the task named, moved or made no shape', () => {
    expect(HAND).toMatch(/lines: Object\.fromEntries\(Object\.values\(doc\.edges\)\.map\(\(edge\) => \[edge\.id, \[doc\.nodes\[edge\.source\.nodeId\]\?\.label, doc\.nodes\[edge\.target\.nodeId\]\?\.label, edge\.routing, ui\.selection\.edgeIds\.includes\(edge\.id\)\]\]\)\)/)
    expect(HAND).toMatch(/const ends = sameShapes \? Object\.entries\(after\.lines\)\.filter\(\(\[id, line\]\) => JSON\.stringify\(before\.lines\[id\]\) !== JSON\.stringify\(line\)\)\.flatMap\(\(\[, \[from, to\]\]\) => \[from, to\]\) : \[\]/)
    expect(HAND).toMatch(/joined: await boxesOf\(page, \[\.\.\.new Set\(ends\)\], tables\),/)
  })

  it('marks each further shape of an act that selects several by the pointer with Shift held, its cap told first, and leaves a marked one alone', () => {
    // One name is pressed as it always was, whatever is marked.
    expect(HAND).toMatch(/const adds = several && marked\.length > 0 && marked\.every\(\(other\) => names\.includes\(other\)\)\n\s+if \(adds && marked\.includes\(name\)\) continue/)
    expect(HAND).toMatch(/if \(adds\) \{\n\s+await expectCaps\(page, 'Shift'\)\n\s+await page\.keyboard\.down\('Shift'\)\n\s+\}\n\s+await page\.mouse\.down\(\)\n\s+await sleep\(FILM\.press\)\n\s+await page\.mouse\.up\(\)\n\s+if \(adds\) await page\.keyboard\.up\('Shift'\)/)
  })

  it('answers a window that an act opened, measured once it has rested, where it is gone as the task ends', () => {
    expect(HAND).toMatch(/if \(await page\.evaluate\(windowBox\)\) \{\n\s+await sleep\(PACE\.opened\)\n\s+opened = await page\.evaluate\(windowBox\)\n\s+\}/)
    expect(HAND).toMatch(/opened: \(await page\.evaluate\(windowBox\)\) === null \? opened : null,/)
    // The list of commands is no such window.
    expect(HAND).toMatch(/const box = open !== null && open !== 'palette' \? document\.querySelector\('\[role="dialog"\]'\)\?\.getBoundingClientRect\(\) : null/)
  })

  it('answers the words that turned far from the ring, with their lines, for shapes that are others in their layer alone on a flat stage', () => {
    expect(HAND).toMatch(/const lifted = after\.view\.startsWith\('2d'\) && shapesNow\.some\(\(\[id, shape\]\) => before\.shapes\[id\]\?\.at !== shape\.at\) && shapesNow\.every\(\(\[id, shape\]\) => before\.shapes\[id\]\?\.label === shape\.label && before\.shapes\[id\]\?\.place === shape\.place && before\.marked\.includes\(id\) === after\.marked\.includes\(id\)\)/)
    expect(HAND).toMatch(/for \(const selector of lifted \? far : \[\]\) \{\n\s+const says = await page\.evaluate\(saysIn, selector\)\n\s+const fresh = says\.filter\(\(words\) => !farBefore\.has\(wordAt\(words\)\) && inWindow\(words\)\)\n\s+if \(fresh\.length === 0\) continue\n[^}]*turned = says\.filter\(\(words\) => fresh\.some\(\(one\) => onOneLine\(one, words\)\)\)\n\s+break/)
    // A part of the window may be scrolled: words that turned under the window's foot are in no picture.
    expect(HAND).toMatch(/const inWindow = \(words\) => words\.left >= 0 && words\.top >= 0 && words\.right <= view\.width && words\.bottom <= view\.height/)
  })

  it('answers whether the stage was cut at another layer between two acts than as the task began, where the cut is as it began as the task ends', () => {
    expect(HAND).toMatch(/cut: ui\.layerCutHeldId \?\? ui\.layerCutId \?\? null,/)
    expect(HAND).toMatch(/if \(at < task\.keys\.length - 1\) away \|\|= \(await page\.evaluate\(stageIn\)\)\.cut !== before\.cut/)
    expect(HAND).toMatch(/away: away && after\.cut === before\.cut,/)
  })

  it('takes the caps down as an act of the lesson types into the list, and cuts to the answer once a key of the lesson has closed it', () => {
    expect(HAND).toMatch(/if \('type' in one && \(await page\.evaluate\(listStands, true\)\)\) await page\.evaluate\(\(\) => window\.__clip\.clear\(\)\)/)
    expect(HAND).toMatch(/const closes = \(await page\.evaluate\(listStands, true\)\) \? holds\(page, listStands, false, FILM\.answer\)\.then\(\(closed\) => closed && shown\.listClosed\(\)\) : null/)
  })
})

describe('the tasks of the filmed lessons, as one rehearsal answered each', () => {
  /** A task with what its rehearsal answered and the part or parts its film was made at. */
  interface Rehearsed {
    lesson: string
    task: string
    seen: Seen
    parts: Part[]
  }
  const REHEARSED: Rehearsed[] = JSON.parse(readFileSync(new URL('./clipFilm.rehearsed.json', import.meta.url), 'utf8'))
  const count = (test: (one: Rehearsed) => boolean): number => REHEARSED.filter(test).length

  it('are shown the part or parts their films were made at', () => {
    const moved = REHEARSED.filter((one) => JSON.stringify(filmShows(one.seen)) !== JSON.stringify(one.parts)).map((one) => `${one.lesson}/${one.task}`)
    expect(moved).toEqual([])
  })

  it('are 76, of eleven lessons', () => {
    const lessons = [...new Set(REHEARSED.map((one) => one.lesson))]
    expect(lessons.map((lesson) => count((one) => one.lesson === lesson))).toEqual([9, 11, 6, 4, 6, 6, 5, 5, 6, 11, 7])
    expect(REHEARSED).toHaveLength(76)
  })

  it('hold one whose ring stood round a shape while a run began or was stepped, and two that typed into a field with no ring round a shape and no shape changed', () => {
    expect(count((one) => one.seen.ringed.shape && one.seen.run)).toBe(1)
    expect(count((one) => Boolean(one.seen.typed) && !one.seen.ringed.shape && one.seen.changed.length === 0)).toBe(2)
  })
})

describe('the film’s size', () => {
  const CSS = sheet('ui/tutorials/clip.css')

  it('is, on the card, the width the recorder sizes its key caps and its pointer for', () => {
    expect(declarations(CSS, '.tutorial-card:has(> .tutorial-clip)').get('--clip-w')).toBe(`${FILM.shown}px`)
  })

  it('is, in the file, twice that: sharp on the card, and one to one in the larger look', () => {
    expect(FILM.width).toBe(2 * FILM.shown)
  })

  it('has the shape the card’s picture has', () => {
    const [wide, high] = (declarations(CSS, '.tutorial-clip__picture').get('aspect-ratio') ?? '').split('/').map(Number)
    expect(wide / high).toBe(FILM.width / FILM.height)
  })
})

describe('what a film leaves out', () => {
  it('takes the card and the ring out of the picture see-through, which the stage’s fit does not read', () => {
    // The stage keeps the drawing clear of the cards it finds on it, and it finds none that is hidden by
    // `visibility` or not displayed (`stageBars` of src/scene/factory/stageText.ts): hidden so, the card's room is
    // given away and the film shows the drawing where no person sees it. The file drives a browser: read as text.
    const page = readFileSync(new URL('../../scripts/lib/tutorials-clip.mjs', import.meta.url), 'utf8')
    expect(/\$\{hooks\.anyRing\}\{([^}]*)\}/.exec(page)?.[1]).toBe('opacity:0 !important')
  })
})
