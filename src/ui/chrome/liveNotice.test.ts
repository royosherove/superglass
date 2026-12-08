import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLiveFeed } from '../../sim/liveFeed'
import { useUI } from '../../store/uiStore'
import { LIVE_NOTICE_MS, liveNoticeDrawn, liveNoticeIsUp, liveNoticeText, onLiveNotice, resetLiveNotice } from './liveNotice'

/** One more live event shown on the diagram, as the feed publishes it. */
function show(): void {
  useLiveFeed.setState({ shown: useLiveFeed.getState().shown + 1 })
}

let told = 0
let stop: () => void = () => {}

beforeEach(() => {
  vi.useFakeTimers()
  resetLiveNotice()
  told = 0
  useLiveFeed.setState({ shown: 0, ignored: 0, messages: 0 })
  useUI.setState({ appMode: 'factory', showUI: true })
  stop = onLiveNotice(() => told++)
})

afterEach(() => {
  stop()
  resetLiveNotice()
  vi.useRealTimers()
  useUI.setState({ appMode: 'factory', showUI: true })
})

describe('the sentence about live events (the specification, 2.10)', () => {
  it('reads as the specification has it, with the way to Basic as the registry prints it', () => {
    expect(liveNoticeText('Shift+0')).toBe('Live events light the drawing here. Basic (Shift+0) plays them as packets.')
    expect(liveNoticeText('⇧0')).toBe('Live events light the drawing here. Basic (⇧0) plays them as packets.')
    // The command has no key right now (single keys are off, or it is not registered).
    expect(liveNoticeText()).toBe('Live events light the drawing here. Basic plays them as packets.')
  })

  it('comes up with the first live event shown in AI factory and stands for six seconds', () => {
    expect(liveNoticeIsUp()).toBe(false)
    show()
    expect(liveNoticeIsUp()).toBe(true)
    expect(told).toBe(1)
    vi.advanceTimersByTime(LIVE_NOTICE_MS - 1)
    expect(liveNoticeIsUp()).toBe(true)
    vi.advanceTimersByTime(1)
    expect(liveNoticeIsUp()).toBe(false)
    expect(told).toBe(2)
    expect(LIVE_NOTICE_MS).toBe(6000)
  })

  it('counts its six seconds from when the bar has drawn it, once: a busy page draws it a moment after the event', () => {
    show()
    // The bar gets round to drawing it 450 ms later.
    vi.advanceTimersByTime(450)
    liveNoticeDrawn()
    vi.advanceTimersByTime(LIVE_NOTICE_MS - 1)
    expect(liveNoticeIsUp()).toBe(true)
    // Drawn again meanwhile (the bar draws at every change): the count is not started over.
    liveNoticeDrawn()
    vi.advanceTimersByTime(1)
    expect(liveNoticeIsUp()).toBe(false)
    expect(told).toBe(2)
    // Nothing to count once it is gone, and it does not come back.
    liveNoticeDrawn()
    expect(liveNoticeIsUp()).toBe(false)
    vi.advanceTimersByTime(LIVE_NOTICE_MS)
    expect(told).toBe(2)
  })

  it('is said once in a session: a second event, then or later, says nothing', () => {
    show()
    show()
    expect(told).toBe(1)
    vi.advanceTimersByTime(LIVE_NOTICE_MS)
    show()
    show()
    expect(liveNoticeIsUp()).toBe(false)
    expect(told).toBe(2)
  })

  it('is never said in Basic, where a live event is a packet', () => {
    useUI.setState({ appMode: 'basic' })
    show()
    show()
    expect(liveNoticeIsUp()).toBe(false)
    expect(told).toBe(0)
    // And is still to be said the first time an event is shown in AI factory.
    useUI.setState({ appMode: 'factory' })
    show()
    expect(liveNoticeIsUp()).toBe(true)
  })

  it('says nothing for an event that could not be shown, nor when a new connection starts the count over', () => {
    useLiveFeed.setState({ ignored: 3, messages: 3 })
    expect(liveNoticeIsUp()).toBe(false)
    useLiveFeed.setState({ shown: 5 })
    resetLiveNotice()
    useLiveFeed.setState({ shown: 0 })
    expect(liveNoticeIsUp()).toBe(false)
  })

  it('waits for the next event while the interface is hidden: there is no bar to say it in', () => {
    useUI.setState({ showUI: false })
    show()
    expect(liveNoticeIsUp()).toBe(false)
    useUI.setState({ showUI: true })
    show()
    expect(liveNoticeIsUp()).toBe(true)
  })

  it('stops watching the feed when nobody listens', () => {
    stop()
    show()
    expect(liveNoticeIsUp()).toBe(false)
    expect(told).toBe(0)
  })
})
