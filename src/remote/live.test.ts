import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../sim/liveFeed', () => ({ receiveFeedMessage: vi.fn(), passOverFeedMessage: vi.fn() }))

import { LIVE_BUSY, LIVE_LONGEST_WAIT, LIVE_MOST_WAITING } from '../api/liveMessage'
import { passOverFeedMessage, receiveFeedMessage } from '../sim/liveFeed'
import { liveFromServer } from './live'

const shown = vi.mocked(receiveFeedMessage)
const passedOver = vi.mocked(passOverFeedMessage)

const frame = (events: unknown[], by = 'cli'): string => JSON.stringify({ id: 'line', events, by })
const noReload = (): null => null

/** A promise the test ends by hand: a view action that is still at work, or a reload that is under way. */
function held(): { promise: Promise<void>; end: () => void } {
  let end = (): void => undefined
  const promise = new Promise<void>((resolve) => {
    end = resolve
  })
  return { promise, end }
}

/** Lets every step of a chain that can run now run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

beforeEach(() => {
  vi.useFakeTimers()
  shown.mockReset()
  passedOver.mockReset()
})

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
})

describe('liveFromServer', () => {
  it('hands the events and who sent them to the feed, one message after another in the order they came', async () => {
    let chain = Promise.resolve()
    chain = liveFromServer(frame([{ from: 'A', to: 'B' }], 'cli'), chain, noReload)
    chain = liveFromServer(frame([{ node: 'C' }, { node: 'D' }], 'mcp'), chain, noReload)
    await chain
    expect(shown.mock.calls).toEqual([
      [[{ from: 'A', to: 'B' }], 'cli'],
      [[{ node: 'C' }, { node: 'D' }], 'mcp'],
    ])
    expect(passedOver).not.toHaveBeenCalled()
  })

  it('reads an event after the view action that was sent before it: an inner diagram is open by then', async () => {
    const opening = held()
    const chain = liveFromServer(frame([{ node: 'Inside' }]), opening.promise, noReload)
    await settle()
    expect(shown).not.toHaveBeenCalled()
    opening.end()
    await chain
    expect(shown).toHaveBeenCalledWith([{ node: 'Inside' }], 'cli')
  })

  it('waits for a change of the diagram that is on its way, and for the one that follows it', async () => {
    const first = held()
    const second = held()
    let reload: Promise<void> | null = first.promise
    const chain = liveFromServer(frame([{ node: 'Just drawn' }]), Promise.resolve(), () => reload)
    await settle()
    expect(shown).not.toHaveBeenCalled()
    reload = second.promise
    first.end()
    await settle()
    expect(shown).not.toHaveBeenCalled()
    reload = null
    second.end()
    await chain
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('passes over what waits too long, with the sentence: after a held drag live events do not strike together', async () => {
    const reload = held()
    const chain = liveFromServer(frame([{ node: 'A' }]), Promise.resolve(), () => reload.promise)
    await vi.advanceTimersByTimeAsync(LIVE_LONGEST_WAIT * 1000 - 1)
    expect(passedOver).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(passedOver.mock.calls).toEqual([[LIVE_BUSY, 'cli']])
    // The drag ends: the moment the event spoke of is long gone, so nothing is shown now.
    reload.end()
    await chain
    expect(shown).not.toHaveBeenCalled()
    expect(passedOver).toHaveBeenCalledTimes(1)
  })

  it('lets no more than twenty messages wait: the next is passed over at once, and counted', async () => {
    const reload = held()
    let chain = Promise.resolve()
    for (let i = 0; i < LIVE_MOST_WAITING; i++) chain = liveFromServer(frame([{ node: `n${i}` }]), chain, () => reload.promise)
    expect(passedOver).not.toHaveBeenCalled()
    const before = chain
    chain = liveFromServer(frame([{ node: 'one too many' }], 'mcp'), chain, () => reload.promise)
    expect(chain).toBe(before)
    expect(passedOver.mock.calls).toEqual([[LIVE_BUSY, 'mcp']])

    // A reload that never ends: all twenty are passed over when their time is up, and there is room again.
    await vi.advanceTimersByTimeAsync(LIVE_LONGEST_WAIT * 1000)
    expect(passedOver).toHaveBeenCalledTimes(LIVE_MOST_WAITING + 1)
    expect(shown).not.toHaveBeenCalled()
    void liveFromServer(frame([{ node: 'later' }]), Promise.resolve(), noReload)
    await settle()
    expect(shown.mock.calls).toEqual([[[{ node: 'later' }], 'cli']])
  })

  it('drops a frame that is not what the server writes, and leaves the chain as it was', async () => {
    const chain = Promise.resolve()
    for (const data of ['not json', '7', 'null', '{"events":"x","by":"cli"}', '{"events":[]}', '{"events":[],"by":7}']) {
      expect(liveFromServer(data, chain, noReload), data).toBe(chain)
    }
    await settle()
    expect(shown).not.toHaveBeenCalled()
    expect(passedOver).not.toHaveBeenCalled()
  })

  it('never rejects, and the message after one that failed is shown', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    shown.mockImplementationOnce(() => {
      throw new Error('the stage is gone')
    })
    let chain = liveFromServer(frame([{ node: 'A' }]), Promise.resolve(), noReload)
    chain = liveFromServer(frame([{ node: 'B' }]), chain, noReload)
    await expect(chain).resolves.toBeUndefined()
    expect(shown).toHaveBeenCalledTimes(2)
    expect(said).toHaveBeenCalledOnce()
    said.mockRestore()
  })
})
