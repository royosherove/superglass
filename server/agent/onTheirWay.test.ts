import { describe, expect, it } from 'vitest'
import { messagesOnTheirWay } from './onTheirWay'
import type { Place } from './onTheirWay'

/** A message whose handler takes its place and then waits until the row lets it end. */
function waiting(): { handle: (place: Place) => Promise<void>; end: () => void } {
  let end = (): void => undefined
  const ended = new Promise<void>((resolve) => {
    end = resolve
  })
  return {
    handle: (place) => {
      place.take()
      return ended
    },
    end,
  }
}

describe('the messages on their way to a turn', () => {
  it('counts each message from the moment it takes its place until its handler ends', async () => {
    const onTheirWay = messagesOnTheirWay()
    const messages = [waiting(), waiting(), waiting()]
    const all = messages.map(({ handle }) => onTheirWay.during(handle))
    expect(onTheirWay.count()).toBe(3)
    messages[1].end()
    await all[1]
    expect(onTheirWay.count()).toBe(2)
    for (const { end } of messages) end()
    await Promise.all(all)
    expect(onTheirWay.count()).toBe(0)
  })

  it('gives the place back where the handler throws, and hands on what it threw', async () => {
    const onTheirWay = messagesOnTheirWay()
    const thrown = onTheirWay.during(async (place) => {
      place.take()
      throw new Error('made up')
    })
    await expect(thrown).rejects.toThrow('made up')
    expect(onTheirWay.count()).toBe(0)
  })

  it('counts no message that took no place, one place for a message that took twice, and none once it left', async () => {
    const onTheirWay = messagesOnTheirWay()
    const seen: number[] = []
    const answer = await onTheirWay.during(async (place) => {
      seen.push(onTheirWay.count())
      place.take()
      place.take()
      seen.push(onTheirWay.count())
      place.leave()
      place.leave()
      seen.push(onTheirWay.count())
      return 'answered'
    })
    expect([answer, seen, onTheirWay.count()]).toEqual(['answered', [0, 1, 0], 0])
  })
})
