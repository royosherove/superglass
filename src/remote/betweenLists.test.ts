// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { betweenLists, FRAME_BOUND_MS } from './betweenLists'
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
