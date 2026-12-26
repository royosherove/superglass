// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BETWEEN_READS, betweenLists, FRAME_BOUND_MS, HELD_BOUND_MS, MOST_LISTS_ASIDE } from './betweenLists'
import type { BetweenLists } from './betweenLists'
import { drained, frames, MadeChannel, madeTurnsAndFrames, pageSeen, toTheEnd, turn } from './betweenListsTestkit'

/*
 * The rest between two lists by itself: turns of the thread and frames are counted and handed on by the row,
 * and the bound of a frame is held by the made clock. No row waits.
 */

/** What the stream brought and was heard, in the order of the hearing. */
let heard: string[] = []
const brings = (what: string) => (): void => void heard.push(what)

beforeEach(() => {
  vi.useFakeTimers()
  madeTurnsAndFrames()
  heard = []
})
afterEach(() => {
  pageSeen(true)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('what the stream brings while no rest stands', () => {
  it('is heard at once, with no turn of the thread, no frame and no timer asked', () => {
    const between = betweenLists()
    for (let at = 0; at < 200; at++) between.arrives(brings(`thing ${at}`))
    between.hearOn()
    expect([heard.length, MadeChannel.made, frames.asked, vi.getTimerCount()]).toEqual([200, 0, 0, 0])
  })
})

describe('the rest on a page that is seen', () => {
  it('is one turn of the thread, one frame and one turn behind the frame, each channel closed when its turn came', async () => {
    const between = betweenLists()
    let over = false
    void between.rest().then(() => (over = true))
    expect([MadeChannel.waiting.length, frames.asked]).toEqual([1, 0])
    await turn()
    expect([MadeChannel.waiting.length, frames.asked, over]).toEqual([0, 1, false])
    frames.draw()
    await drained()
    expect([MadeChannel.waiting.length, over, vi.getTimerCount()]).toEqual([1, false, 0])
    await turn()
    expect([over, MadeChannel.made, MadeChannel.open, frames.asked]).toEqual([true, 2, 0, 1])
  })

  it('ends by its bound where no frame comes, when the made clock has passed the bound and not before', async () => {
    const between = betweenLists()
    let over = false
    void between.rest().then(() => (over = true))
    await turn()
    await vi.advanceTimersByTimeAsync(FRAME_BOUND_MS - 1)
    expect([MadeChannel.waiting.length, frames.waiting.size]).toEqual([0, 1])
    await vi.advanceTimersByTimeAsync(1)
    expect([MadeChannel.waiting.length, frames.waiting.size, over]).toEqual([1, 0, false])
    await turn()
    expect([over, MadeChannel.open, vi.getTimerCount()]).toEqual([true, 0, 0])
  })
})

describe('the rest on a page in the background', () => {
  it('is one turn of the thread: no frame and no timer is asked', async () => {
    pageSeen(false)
    const between = betweenLists()
    let over = false
    void between.rest().then(() => (over = true))
    expect(vi.getTimerCount()).toBe(0)
    await turn()
    expect([over, frames.asked, vi.getTimerCount(), MadeChannel.made, MadeChannel.open]).toEqual([true, 0, 0, 1, 0])
  })
})

describe('what the stream brings during a rest', () => {
  it('is laid aside and heard behind the rest in its order, one in a turn of its own, and what arrives meanwhile is heard behind it', async () => {
    const between = betweenLists()
    const rest = between.rest()
    between.arrives(brings('a list'))
    between.arrives(brings('a live event'))
    await toTheEnd()
    await rest
    expect(heard).toEqual([])
    between.hearOn()
    between.arrives(brings('a change'))
    expect(heard).toEqual([])
    await turn()
    expect(heard).toEqual(['a list'])
    between.arrives(brings('a second list'))
    await turn()
    expect(heard).toEqual(['a list', 'a live event'])
    await toTheEnd()
    expect([heard, MadeChannel.open]).toEqual([['a list', 'a live event', 'a change', 'a second list'], 0])
    between.arrives(brings('a third list'))
    expect(heard).toHaveLength(5)
  })

  it('is not heard while a new rest stands: the hearing goes on behind that rest', async () => {
    const between = betweenLists()
    void between.rest()
    between.arrives(brings('first'))
    between.arrives(brings('second'))
    await toTheEnd()
    between.hearOn()
    await turn()
    const again = between.rest()
    await toTheEnd()
    await again
    expect(heard).toEqual(['first'])
    between.hearOn()
    await toTheEnd()
    expect(heard).toEqual(['first', 'second'])
  })

  it('is heard to its last where one of them throws as it is heard', async () => {
    const between = betweenLists()
    void between.rest()
    between.arrives(() => {
      throw new Error('This one cannot be read')
    })
    between.arrives(brings('the next'))
    await toTheEnd()
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    between.hearOn()
    await toTheEnd()
    expect([heard, said.mock.calls.length, MadeChannel.open]).toEqual([['the next'], 1, 0])
    said.mockRestore()
  })
})

describe('the end of the session during a rest', () => {
  it.each(['before its first turn', 'while its frame is asked', 'before the turn behind its frame'])('lets the rest go at once %s: nothing laid aside is heard then or later, and no channel, frame or timer is left', async (when) => {
    const between = betweenLists()
    let over = false
    void between.rest().then(() => (over = true))
    between.arrives(brings('a list'))
    if (when !== 'before its first turn') await turn()
    if (when === 'before the turn behind its frame') {
      frames.draw()
      await drained()
    }
    between.end()
    await drained()
    expect([over, MadeChannel.open, frames.waiting.size, vi.getTimerCount()]).toEqual([true, 0, 0, 0])
    between.hearOn()
    await toTheEnd()
    await vi.advanceTimersByTimeAsync(10 * FRAME_BOUND_MS)
    expect([heard, MadeChannel.open, frames.waiting.size]).toEqual([[], 0, 0])
  })
})

describe('the time that lists take to be carried out', () => {
  /** The made clock of these rows: it moves by the hand of the row alone, and counts its reads. */
  const clock = { at: 0, reads: 0 }
  const pageReads = BETWEEN_READS.now
  beforeEach(() => {
    Object.assign(clock, { at: 0, reads: 0 })
    BETWEEN_READS.now = () => {
      clock.reads++
      return clock.at
    }
  })
  afterEach(() => {
    BETWEEN_READS.now = pageReads
  })
  /** A list is carried out and takes `ms`; true where a rest is owed behind it. */
  const carriedIn = (between: BetweenLists, ms: number, triedARun = false): boolean => {
    between.begins()
    clock.at += ms
    return between.owesRest(triedARun)
  }

  it('owes a rest behind the list with which the sum passes the bound, and none at the bound itself', () => {
    const between = betweenLists()
    expect([carriedIn(between, HELD_BOUND_MS * 0.4), carriedIn(between, HELD_BOUND_MS * 0.6), carriedIn(between, 1)]).toEqual([false, false, true])
  })

  it('is summed anew behind a rest, whoever owed it', async () => {
    const between = betweenLists()
    expect(carriedIn(between, HELD_BOUND_MS, true)).toBe(true)
    void between.rest()
    await toTheEnd()
    expect([carriedIn(between, HELD_BOUND_MS), carriedIn(between, 1)]).toEqual([false, true])
  })

  it('is summed anew where a list begins later than the bound behind the list before it, and not where it begins at the bound', () => {
    const between = betweenLists()
    expect(carriedIn(between, HELD_BOUND_MS)).toBe(false)
    clock.at += HELD_BOUND_MS + 1
    expect(carriedIn(between, HELD_BOUND_MS)).toBe(false)
    clock.at += HELD_BOUND_MS
    expect(carriedIn(between, 1)).toBe(true)
  })

  it('owes a rest behind a list during which a run was tried, however short the list', () => {
    expect(carriedIn(betweenLists(), 0, true)).toBe(true)
  })

  it('is not counted for a list that never began: the clock is not read and no rest is owed', () => {
    const between = betweenLists()
    expect(carriedIn(between, HELD_BOUND_MS)).toBe(false)
    expect([between.owesRest(false), clock.reads]).toEqual([false, 2])
    expect(carriedIn(between, 1)).toBe(true)
  })
})

describe('the lists that stand aside during a rest', () => {
  const dropped = (list: number): string => `list ${list} is told that it was dropped`
  /** A list arrives: what hears it, and what tells its program that it was dropped. */
  const listArrives = (between: BetweenLists, list: number): void => between.arrives(brings(`list ${list}`), brings(dropped(list)))
  const lists = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, at) => `list ${from + at}`)

  it('are the most at the most: a list that arrives while as many stand aside is told at once that it was dropped and is never heard, and the others are heard in their order', async () => {
    const between = betweenLists()
    void between.rest()
    for (let list = 1; list <= MOST_LISTS_ASIDE; list++) listArrives(between, list)
    expect(heard).toEqual([])
    listArrives(between, MOST_LISTS_ASIDE + 1)
    listArrives(between, MOST_LISTS_ASIDE + 2)
    expect(heard).toEqual([dropped(MOST_LISTS_ASIDE + 1), dropped(MOST_LISTS_ASIDE + 2)])
    await toTheEnd()
    between.hearOn()
    await toTheEnd()
    expect([heard.slice(2), MadeChannel.open]).toEqual([lists(1, MOST_LISTS_ASIDE), 0])
  })

  it('are counted alone: a live event and a change that arrive beside them are laid aside and heard in their place', async () => {
    const between = betweenLists()
    void between.rest()
    between.arrives(brings('a live event'))
    for (let list = 1; list <= MOST_LISTS_ASIDE; list++) listArrives(between, list)
    between.arrives(brings('a change'))
    listArrives(between, MOST_LISTS_ASIDE + 1)
    expect(heard).toEqual([dropped(MOST_LISTS_ASIDE + 1)])
    await toTheEnd()
    between.hearOn()
    await toTheEnd()
    expect(heard.slice(1)).toEqual(['a live event', ...lists(1, MOST_LISTS_ASIDE), 'a change'])
  })

  it('leave their place when they are heard: as many lists as were heard find room again, and the next is dropped', async () => {
    const between = betweenLists()
    void between.rest()
    for (let list = 1; list <= MOST_LISTS_ASIDE; list++) listArrives(between, list)
    await toTheEnd()
    between.hearOn()
    await turn()
    await turn()
    expect(heard).toEqual(lists(1, 2))
    void between.rest()
    listArrives(between, MOST_LISTS_ASIDE + 1)
    listArrives(between, MOST_LISTS_ASIDE + 2)
    listArrives(between, MOST_LISTS_ASIDE + 3)
    expect(heard).toEqual([...lists(1, 2), dropped(MOST_LISTS_ASIDE + 3)])
    await toTheEnd()
    between.hearOn()
    await toTheEnd()
    expect(heard.slice(3)).toEqual(lists(3, MOST_LISTS_ASIDE + 2))
  })

  it('end with the session where the most stand aside: none is heard and none is told, and a list that arrives behind the end is heard at once', async () => {
    const between = betweenLists()
    void between.rest()
    for (let list = 1; list <= MOST_LISTS_ASIDE; list++) listArrives(between, list)
    between.end()
    listArrives(between, MOST_LISTS_ASIDE + 1)
    await toTheEnd()
    expect([heard, MadeChannel.open, frames.waiting.size]).toEqual([[`list ${MOST_LISTS_ASIDE + 1}`], 0, 0])
  })
})
