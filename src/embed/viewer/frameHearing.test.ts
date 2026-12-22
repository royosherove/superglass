// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { hearTheFrame } from './frameHearing'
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

  it('hears nothing once it is stopped, and whoever asks for less is told less', () => {
    const heard = listening()
    stop()
    stop = hearTheFrame(window, {})
    for (const kind of ['pointerenter', 'pointerleave', 'pointerdown', 'keydown', 'wheel']) happens(kind)
    expect(heard).toEqual([])
  })
})
