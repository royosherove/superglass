// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hearTheFrame, tellFound } from './frameHearing'
import type { FrameHears } from './frameHearing'

let stop: () => void = () => {}
afterEach(() => stop())

/** Everything the frame hears, by its word, in the order heard. */
function listening(): string[] {
  const heard: string[] = []
  const words: (keyof FrameHears)[] = ['over', 'away', 'touch', 'press', 'key', 'wheel']
  stop = hearTheFrame(window, Object.fromEntries(words.map((word) => [word, () => void heard.push(word)])))
  return heard
}

const happens = (kind: string, more: object = {}, at: EventTarget = document.documentElement): void => void at.dispatchEvent(Object.assign(new Event(kind, { bubbles: true }), more))

describe('what the frame of an embedded diagram hears of its reader', () => {
  it('hears a mouse come, move and leave, a press, a key and a turn of the wheel, each by its word', () => {
    const heard = listening()
    happens('pointerenter')
    happens('pointermove', { pointerType: 'mouse' })
    happens('pointerleave')
    happens('pointerdown', { pointerType: 'pen' }, document.body)
    happens('keydown', {}, window)
    happens('wheel', {}, document.body)
    expect(heard).toEqual(['over', 'over', 'away', 'press', 'key', 'wheel'])
  })

  it('hears a finger as a touch alone: it is never over the frame and never leaves it, and its press is no press', () => {
    const heard = listening()
    for (const kind of ['pointerenter', 'pointermove', 'pointerdown', 'pointerleave']) happens(kind, { pointerType: 'touch' })
    expect(heard).toEqual(['touch'])
  })

  it('lays one set of listeners for all who ask, tells each what it asked in the order of asking, and takes the set away when the last one stops', () => {
    const laid = [vi.spyOn(document.documentElement, 'addEventListener'), vi.spyOn(window, 'addEventListener')]
    const taken = [vi.spyOn(document.documentElement, 'removeEventListener'), vi.spyOn(window, 'removeEventListener')]
    const count = (spies: { mock: { calls: unknown[] } }[]): number => spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0)
    const heard: string[] = []
    const stopBar = hearTheFrame(window, { over: () => void heard.push('bar over'), key: () => void heard.push('bar key') })
    const stopCard = hearTheFrame(window, { over: () => void heard.push('card over'), wheel: () => void heard.push('card wheel') })
    happens('pointermove', { pointerType: 'mouse' })
    happens('keydown', {}, window)
    happens('wheel', {}, document.body)
    expect(heard).toEqual(['bar over', 'card over', 'bar key', 'card wheel'])
    expect([count(laid), count(taken)]).toEqual([6, 0])
    stopBar()
    stopBar()
    happens('pointermove', { pointerType: 'mouse' })
    expect([heard.slice(4), count(taken)]).toEqual([['card over'], 0])
    stopCard()
    happens('pointermove', { pointerType: 'mouse' })
    expect([heard.length, count(taken)]).toEqual([5, 6])
    vi.restoreAllMocks()
  })

  it('tells whoever asks that the page has moved the frame in its window: whenever the share of the frame that the window shows changes', () => {
    const watched: { told: () => void; steps: number; of: Element | null; stopped: boolean }[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private readonly one: (typeof watched)[number]
        constructor(told: () => void, how: { threshold: number[] }) {
          this.one = { told, steps: how.threshold.length, of: null, stopped: false }
          watched.push(this.one)
        }
        observe(of: Element): void {
          this.one.of = of
        }
        disconnect(): void {
          this.one.stopped = true
        }
      },
    )
    const heard: string[] = []
    stop = hearTheFrame(window, { shifted: () => void heard.push('shifted') })
    const second = hearTheFrame(window, {})
    watched[0].told()
    expect([watched.length, watched[0].steps, watched[0].of, heard]).toEqual([1, 101, document.documentElement, ['shifted']])
    second()
    stop()
    expect(watched[0].stopped).toBe(true)
    vi.unstubAllGlobals()
  })

  it('hears nothing once it is stopped, and whoever asks for less is told less', () => {
    const heard = listening()
    stop()
    stop = hearTheFrame(window, {})
    for (const kind of ['pointerenter', 'pointerleave', 'pointerdown', 'keydown', 'wheel']) happens(kind)
    expect(heard).toEqual([])
  })

  it('tells whoever asks that the reader went to a shape by Find, each in the order of asking, and nobody once the last one has stopped', () => {
    const told: string[] = []
    const stops = [hearTheFrame(window, { found: (shape) => void told.push(`first ${shape}`) }), hearTheFrame(window, { key: () => {} }), hearTheFrame(window, { found: (shape) => void told.push(`third ${shape}`) })]
    tellFound(window, 'kiln')
    stops.forEach((stop) => stop())
    tellFound(window, 'oven')
    expect(told).toEqual(['first kiln', 'third kiln'])
  })
})
