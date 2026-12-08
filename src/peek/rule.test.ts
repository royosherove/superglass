import { describe, expect, it } from 'vitest'
import { asleep, AWAY_MS, REST_MS, SLIP_MS, step, wakesAt, WAKE_PX } from './rule'
import type { Ask, Peek, PeekEvent, Place, Point } from './rule'

/** A hand over a card, with a clock: every event is stepped, and time passes as the driver lets it pass (a tick at each moment the rule asks to be woken). */
function hand(start: Peek = asleep()) {
  let peek = start
  let now = 0
  const asks: Ask[] = []
  const hears = (event: PeekEvent): void => {
    const next = step(peek, event)
    peek = next.peek
    asks.push(...next.asks)
  }
  const waits = (ms: number): void => {
    const until = now + ms
    for (let wake = wakesAt(peek); wake !== null && wake <= until; wake = wakesAt(peek)) {
      now = Math.max(now, wake)
      hears({ is: 'time', time: now })
    }
    now = until
  }
  return {
    hears,
    waits,
    moves: (at: Point, place: Place): void => hears({ is: 'moved', at, place, time: now }),
    /** The pointer leaves the card's box. */
    leaves: (): void => hears({ is: 'leftCard', time: now }),
    peek: () => peek,
    asks,
    now: () => now,
  }
}

const tile = (shape: string): Place => ({ on: 'tile', shape })
const MAP: Place = { on: 'map' }
const CARD: Place = { on: 'card' }

/** A hand that came to the card at (0, 0) and has moved onto the tile of `shape`, far enough to be followed. */
function onTile(shape = 'gateway') {
  const h = hand()
  h.moves({ x: 0, y: 0 }, MAP)
  h.moves({ x: 20, y: 0 }, tile(shape))
  return h
}

/** A hand whose rest on the tile of `shape` has sent the view there. */
function out(shape = 'gateway') {
  const h = onTile(shape)
  h.waits(REST_MS)
  return h
}

describe('what begins a peek', () => {
  it('marks the neighbour at the first move onto its tile that is far enough from where the pointer was first heard', () => {
    const h = hand()
    h.moves({ x: 0, y: 0 }, tile('gateway'))
    expect(h.peek().shape).toBeNull()
    h.moves({ x: WAKE_PX, y: 0 }, tile('gateway'))
    expect(h.peek().shape).toBeNull()
    h.moves({ x: WAKE_PX + 2, y: 0 }, tile('gateway'))

    expect(h.peek().shape).toBe('gateway')
    expect(h.asks).toEqual([])
  })

  it('takes a move to the place last heard for the page’s: no peek, and no other tile', () => {
    const h = onTile('gateway')
    h.moves({ x: 20.5, y: 0.5 }, tile('batch'))

    expect(h.peek().shape).toBe('gateway')
  })

  it('begins nothing after a press, a move to the same place and 400 ms: no peek, no keep', () => {
    const h = out('gateway')
    h.hears({ is: 'pressed', at: { x: 20, y: 0 } })
    h.moves({ x: 20, y: 0 }, tile('mail'))
    h.moves({ x: 23, y: 2 }, tile('mail'))
    h.waits(400)

    expect(h.peek()).toMatchObject({ shape: null, where: 'home' })
    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }, 'forget'])
  })

  it.each(['cutShort', 'taken'] as const)('wakes for the hand that comes back, in the next card, to the place it pointed at in a card that is gone (%s heard after the card had gone)', (is) => {
    // The key that sends the view home takes the pointer's card away too, and the card is gone before the peek hears the key.
    const h = out()
    h.hears({ is: 'cardGone' })
    h.hears({ is })
    h.moves({ x: 60, y: 0 }, CARD)
    h.moves({ x: 21, y: 0 }, tile('gateway'))

    expect(h.peek()).toMatchObject({ origin: { x: 60, y: 0 }, shape: 'gateway' })
  })

  it('takes the origin anew at a key in a card that stands: the hand that pressed the key drifts and begins nothing', () => {
    const h = out()
    h.hears({ is: 'cutShort' })
    h.moves({ x: 24, y: 0 }, tile('gateway'))

    expect(h.peek()).toMatchObject({ origin: { x: 20, y: 0 }, shape: null })
  })

  it('keeps the shape of a peek that lasts when the map scrolls under a pointer at rest', () => {
    const h = out('gateway')
    h.moves({ x: 20, y: 0 }, tile('batch'))
    h.waits(1000)

    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out', wentTo: 'gateway' })
    expect(h.asks).toHaveLength(1)
  })
})

describe('the rest that sends the view', () => {
  it('goes after a rest with moves of 1 and 2 px every 50 ms', () => {
    const h = onTile('gateway')
    const tremble = [1, 2, 0, 2, 1, 0, 2, 1]
    for (const by of tremble) {
      h.moves({ x: 20 + by, y: by % 2 }, tile('gateway'))
      h.waits(50)
    }

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
    expect(h.peek().where).toBe('out')
  })

  it('goes once for one rest, however long', () => {
    const h = out('gateway')
    h.waits(5000)

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
  })

  /** The least-jerk curve of a pointer that crosses `px` in `ms`, a point every 8 ms: slow, fast, slow. */
  const crossing = (px: number, ms: number): { at: number; time: number }[] =>
    Array.from({ length: Math.floor(ms / 8) + 1 }, (_, n) => {
      const t = Math.min(1, (n * 8) / ms)
      return { at: px * (10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5), time: n * 8 }
    })

  it.each([2500, 1500, 850, 460])('does not go for a tile the pointer only crosses, at %i ms for four tiles', (ms) => {
    const h = hand()
    const ROW = 27
    for (const { at, time } of crossing(4 * ROW, ms)) {
      h.waits(time - h.now())
      h.moves({ x: 0, y: at }, tile(`tile-${Math.min(3, Math.floor(at / ROW))}`))
    }

    expect(h.asks.filter((ask) => typeof ask === 'object' && ask.go !== 'tile-3')).toEqual([])
    expect(h.peek().shape).toBe('tile-3')
  })

  it('goes on from tile to tile after a rest on each, never home in between', () => {
    const h = out('gateway')
    h.moves({ x: 20, y: 30 }, tile('batch'))
    expect(h.peek()).toMatchObject({ shape: 'batch', where: 'out', wentTo: 'gateway' })
    h.waits(REST_MS)

    expect(h.asks).toEqual([
      { go: 'gateway', atOnce: false },
      { go: 'batch', atOnce: false },
    ])
  })
})

describe('the way home', () => {
  it('stays out with its mark for a second after the pointer has left the card, and then comes home by itself: a view is not held out by a card nobody points in', () => {
    const h = out()
    h.leaves()
    h.waits(AWAY_MS - 1)

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out', still: null, slipped: null })

    h.waits(1)
    expect(h.asks.at(-1)).toBe('home')
    expect(h.peek()).toMatchObject({ shape: null, where: 'comingHome', leftAt: null })
    expect(wakesAt(h.peek())).toBeNull()
  })

  it('stays out for the hand that is back on the tile before that second is over, for as long as it rests there', () => {
    const h = out()
    h.leaves()
    h.waits(AWAY_MS - 1)
    h.moves({ x: 24, y: 0 }, tile('gateway'))
    h.waits(20 * AWAY_MS)

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out' })
  })

  it('takes a move of the page’s in the card for a pointer back in it all the same: the second is forgotten', () => {
    const h = out()
    h.leaves()
    h.moves({ x: 20, y: 0 }, tile('gateway'))
    h.waits(20 * AWAY_MS)

    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out' })
  })

  it('goes home when the card goes, and the mark with it', () => {
    const h = out()
    h.leaves()
    h.hears({ is: 'cardGone' })

    expect(h.asks.at(-1)).toBe('home')
    expect(h.peek()).toMatchObject({ shape: null, where: 'comingHome' })
  })

  it('a neighbour that was only marked is marked no longer when the pointer leaves the card: the view was at home and stays there', () => {
    const h = onTile('gateway')
    h.leaves()

    expect(h.asks).toEqual([])
    expect(h.peek()).toMatchObject({ shape: null, where: 'home' })
  })

  it('back in the card off the map, the hand has slipped: the view goes home as it does for any slip', () => {
    const h = out()
    h.leaves()
    h.moves({ x: 20, y: 60 }, CARD)
    h.waits(SLIP_MS)

    expect(h.asks.at(-1)).toBe('home')
  })

  it('is home once home has landed', () => {
    const h = out()
    h.hears({ is: 'cardGone' })
    h.hears({ is: 'homeLanded' })

    expect(h.peek()).toMatchObject({ where: 'home', wentTo: null })
  })

  it('lasts while the hand crosses the middle of the map, and ends once the hand has rested there', () => {
    const h = out('gateway')
    for (let x = 30; x <= 110; x += 10) {
      h.moves({ x, y: 0 }, MAP)
      h.waits(40)
    }
    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out' })
    h.waits(REST_MS)

    expect(h.asks.at(-1)).toBe('home')
    expect(h.peek().shape).toBeNull()
  })

  it('takes the mark away at once off the map, and the view home only after the slip’s time', () => {
    const h = out()
    h.moves({ x: 20, y: -8 }, CARD)
    expect(h.peek()).toMatchObject({ shape: null, where: 'out' })
    h.waits(SLIP_MS - 1)
    expect(h.asks).toHaveLength(1)
    h.waits(1)

    expect(h.asks.at(-1)).toBe('home')
  })

  it('stays out for a slip that comes back onto the tile in time', () => {
    const h = out()
    h.moves({ x: 20, y: -8 }, CARD)
    h.waits(SLIP_MS - 50)
    h.moves({ x: 20, y: 0 }, tile('gateway'))
    h.waits(2000)

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
    expect(h.peek()).toMatchObject({ shape: 'gateway', where: 'out' })
  })

  it('sends the view out again at once for a hand back on the tile last peeked at while the view comes home', () => {
    const h = out()
    h.moves({ x: 20, y: -8 }, CARD)
    h.waits(SLIP_MS)
    h.moves({ x: 20, y: 0 }, tile('gateway'))

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }, 'home', { go: 'gateway', atOnce: true }])
    expect(h.peek().where).toBe('out')
  })

  it('waits for a rest on any other tile while the view comes home', () => {
    const h = out()
    h.hears({ is: 'tileGone' })
    h.moves({ x: 20, y: 30 }, tile('batch'))
    expect(h.asks).toHaveLength(2)
    h.waits(REST_MS)

    expect(h.asks.at(-1)).toEqual({ go: 'batch', atOnce: false })
  })

  it.each(['tileGone', 'pressedPlate', 'cardGone'] as const)('goes home when %s', (is) => {
    const h = out()
    h.hears({ is })

    expect(h.asks.at(-1)).toBe('home')
    expect(h.peek()).toMatchObject({ shape: null, where: 'comingHome' })
  })
})

describe('what makes the view the person’s, and what a key does', () => {
  it('forgets the kept view at a press after the view has gone, and asks nothing at a press before', () => {
    const gone = out()
    gone.hears({ is: 'pressed', at: { x: 20, y: 0 } })
    const before = onTile()
    before.hears({ is: 'pressed', at: { x: 20, y: 0 } })

    expect(gone.asks.at(-1)).toBe('forget')
    expect(before.asks).toEqual([])
    expect(gone.peek()).toEqual(asleep({ x: 20, y: 0 }, { x: 20, y: 0 }))
  })

  it('is home at once at a key, before the key’s command runs', () => {
    const h = out()
    h.hears({ is: 'cutShort' })

    expect(h.asks.at(-1)).toBe('homeAtOnce')
    expect(h.peek()).toMatchObject({ shape: null, where: 'home' })
  })

  it('asks nothing when the person takes the camera: the view is theirs and nothing goes home', () => {
    const h = out()
    h.hears({ is: 'taken' })
    h.waits(2000)

    expect(h.asks).toEqual([{ go: 'gateway', atOnce: false }])
    expect(h.peek()).toMatchObject({ shape: null, where: 'home' })
  })
})

describe('any walk of events', () => {
  /** A generator of whole numbers from a seed (mulberry32): the same walk in every run. */
  function seeded(seed: number): (below: number) => number {
    let state = seed
    return (below) => {
      state = (state + 0x6d2b79f5) | 0
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * below)
    }
  }

  const PLACES: Place[] = [tile('a'), tile('b'), tile('c'), MAP, CARD]
  /** What else happens to a peek, at that moment. */
  const others = (time: number): PeekEvent[] => [{ is: 'leftCard', time }, { is: 'pressed', at: null }, { is: 'pressedPlate' }, { is: 'cutShort' }, { is: 'cardGone' }, { is: 'tileGone' }, { is: 'taken' }, { is: 'homeLanded' }]

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('keeps a view only after a rest, and gives each kept view up exactly once (seed %i)', (seed) => {
    const pick = seeded(seed)
    let peek = asleep()
    let now = 0
    let kept = false
    for (let n = 0; n < 4000; n++) {
      now += pick(120)
      const roll = pick(10)
      const other = others(now)
      const event: PeekEvent =
        roll < 6 ? { is: 'moved', at: { x: pick(60), y: pick(60) }, place: PLACES[pick(PLACES.length)], time: now } : roll < 8 ? { is: 'time', time: now } : other[pick(other.length)]
      const before = peek
      const next = step(peek, event)
      peek = next.peek
      for (const ask of next.asks) {
        if (typeof ask === 'object') {
          // A view goes out for a rest that has lasted, or at once for a hand back on the tile it was at.
          if (ask.atOnce) expect(before).toMatchObject({ where: 'comingHome', wentTo: ask.go })
          else expect(now - before.still!.since).toBeGreaterThanOrEqual(REST_MS)
          kept = true
        } else {
          // The way home is asked of a view that is out, once; a way home in the air may be cut short or made the person's.
          if (ask === 'home') expect(before.where).toBe('out')
          else expect(before.where).not.toBe('home')
          kept = false
        }
      }
      if (event.is === 'taken') kept = false
      // Never a view out that nobody keeps, and never a mark with the hand asleep.
      expect(peek.where === 'out').toBe(kept)
      if (!peek.awake) expect(peek.shape).toBeNull()
    }
  })
})
