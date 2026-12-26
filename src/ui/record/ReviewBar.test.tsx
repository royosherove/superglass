// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import * as recording from '../../export/recording'
import { createDocument } from '../../model/defaults'
import { saveTake, takeTime, useTake } from '../../record/takeSession'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { ModesOnStage } from '../modes/mount'
import { LOOK_TIPS, MOMENT } from './recordWords'
import { TRACK_STEP_MS } from './ReviewBar'

let page: ReturnType<typeof placeInPage>
let clock = 0
let frames: FrameRequestCallback[] = []

const corner = () => document.querySelector<HTMLElement>('.record-corner')
const bar = () => document.querySelector<HTMLElement>('.record-review')
const track = () => bar()?.querySelector<HTMLElement>('[role="slider"]') ?? null
const buttons = () => [...(corner()?.querySelectorAll('button') ?? [])]
const button = (says: string) => buttons().find((one) => one.textContent?.startsWith(says))!
const reads = () => buttons().map((one) => one.textContent)
const press = (says: string) => act(() => void button(says).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
const key = (on: Element, name: string, kind: 'keydown' | 'keyup' = 'keydown') => act(() => void on.dispatchEvent(new KeyboardEvent(kind, { key: name, bubbles: true, cancelable: true })))
const frameAt = (ms: number) =>
  act(() => {
    clock = ms
    frames.shift()?.(0)
    vi.advanceTimersByTime(250)
  })
/** The corner is a part of the app that is loaded late: the page is given the time to load it. */
const loaded = async () => {
  for (let turn = 0; turn < 50 && !corner(); turn += 1) await act(async () => void (await vi.dynamicImportSettled()))
}

/** A take of `length` ms at rest in the corner, with the clock at 50,000 from then on. */
async function taken(length = 12_000): Promise<void> {
  act(() => useUI.setState({ record: true }))
  await loaded()
  press('Record')
  act(() => useDoc.getState().apply((draft) => void (draft.nodes.winch.position.x += 3)))
  frameAt(length)
  press('Stop')
  clock = 50_000
}

/** What a button says at a rest of the pointer: its words, and the key on the cap after them. */
function atRest(on: Element): { says: string | null; cap: string | null } {
  act(() => void on.dispatchEvent(new MouseEvent('pointerover', { bubbles: true })))
  act(() => void vi.advanceTimersByTime(1000))
  const tip = document.querySelector('[role="tooltip"]')
  const cap = tip?.querySelector('kbd')?.textContent ?? null
  const says = tip?.textContent ?? null
  act(() => void on.dispatchEvent(new MouseEvent('pointerout', { bubbles: true })))
  act(() => void vi.advanceTimersByTime(1000))
  return { says: says !== null && cap !== null && says.endsWith(cap) ? says.slice(0, -cap.length) : says, cap }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
  clock = 0
  frames = []
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  useDoc.getState().setDocument(applyOps(createDocument('Harbour'), [{ op: 'addShape', id: 'winch', kind: 'box', label: 'Winch' }]).doc)
  useUI.setState({ appMode: 'basic', record: false, presenting: false, exporting: false, showUI: true, viewMode: '2d' })
  page = placeInPage()
  act(() => page.root.render(<ModesOnStage />))
})

afterEach(() => {
  takeOutOfPage(page)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the bar of a take that is looked at', () => {
  it('is in the page while the take plays and in no other phase: not at Record, while recording, at rest after Stop, or while a film is made', async () => {
    vi.spyOn(recording, 'saveTakeFilm').mockImplementation((_take, _name, hears) => new Promise((_done, refuse) => hears?.signal?.addEventListener('abort', () => refuse(new DOMException('ended', 'AbortError')))))
    const seen: Array<[string, boolean]> = []
    const look = (): void => void seen.push([useTake.getState().phase, bar() !== null])
    act(() => useUI.setState({ record: true }))
    await loaded()
    look()
    press('Record')
    look()
    frameAt(4_000)
    press('Stop')
    look()
    press('Play')
    look()
    press('Stop')
    look()
    let saved: Promise<unknown> = Promise.resolve()
    act(() => void (saved = saveTake(recording.TAKE_FILM_FIRST)))
    look()
    press('Cancel')
    await act(async () => void (await saved))
    expect(seen).toEqual([
      ['idle', false],
      ['recording', false],
      ['taken', false],
      ['playing', true],
      ['taken', false],
      ['saving', false],
    ])
  })

  it('reads Pause while the take runs and Play while it stands, by the word of the session; a press turns the session once, and the time stands', async () => {
    await taken()
    press('Play')
    frameAt(52_000)
    expect([reads(), useTake.getState().stands]).toEqual([['Stop0:02', 'Pause', 'Discard'], false])
    press('Pause')
    expect([reads(), useTake.getState().stands]).toEqual([['Stop0:02', 'Play', 'Discard'], true])
    frameAt(58_000)
    expect([reads(), useTake.getState().phase]).toEqual([['Stop0:02', 'Play', 'Discard'], 'playing'])
    press('Play')
    expect([reads(), useTake.getState().stands]).toEqual([['Stop0:02', 'Pause', 'Discard'], false])
    frameAt(59_000)
    expect(reads()).toEqual(['Stop0:03', 'Pause', 'Discard'])
    act(() => useTake.setState({ stands: true }))
    expect(reads()).toEqual(['Stop0:03', 'Play', 'Discard'])
  })

  it('holds the track at the share of the time, from the press to the length of the take, named and timed in words for a screen reader, with no number beside it', async () => {
    await taken()
    press('Play')
    frameAt(53_000)
    const at = (name: string) => track()?.getAttribute(name)
    expect([at('aria-label'), at('aria-valuemin'), at('aria-valuemax'), at('aria-valuenow'), at('aria-valuetext')]).toEqual([MOMENT, '0', '12000', '3000', '0:03 of 0:12'])
    expect([track()?.style.getPropertyValue('--k-ratio'), bar()?.querySelector('output')]).toEqual(['0.25', null])
  })

  it('a change of the track is one pull: an arrow moves the look by one step and the time on the button is read at once', async () => {
    await taken()
    press('Play')
    frameAt(53_000)
    press('Pause')
    key(track()!, 'ArrowRight')
    expect([frames.length, takeTime()]).toEqual([1, 3_000 + TRACK_STEP_MS])
    key(track()!, 'ArrowRight', 'keyup')
    key(track()!, 'End')
    key(track()!, 'End', 'keyup')
    frameAt(53_100)
    expect([reads(), useTake.getState().phase, useTake.getState().stands, track()?.getAttribute('aria-valuenow')]).toEqual([['Stop0:12', 'Play', 'Discard'], 'playing', true, '12000'])
    key(track()!, 'Home')
    expect(reads()).toEqual(['Stop0:00', 'Play', 'Discard'])
  })

  it('a look that ran is pulled under the hand and runs on when the key is let go: the button reads Pause throughout', async () => {
    await taken()
    press('Play')
    frameAt(53_000)
    key(track()!, 'PageUp')
    frameAt(57_000)
    expect([reads(), useTake.getState().stands]).toEqual([['Stop0:04', 'Pause', 'Discard'], false])
    key(track()!, 'PageUp', 'keyup')
    frameAt(58_000)
    expect(reads()).toEqual(['Stop0:05', 'Pause', 'Discard'])
  })
})

describe('the keyboard and the bar', () => {
  it('on the one button at Play it stands on Pause when the bar is there, and on the one button again when the look has ended', async () => {
    await taken()
    button('Play').focus()
    press('Play')
    expect(document.activeElement).toBe(button('Pause'))
    press('Pause')
    expect(document.activeElement?.textContent).toBe('Play')
    key(document.body, 'Escape')
    expect([useTake.getState().phase, document.activeElement, bar()]).toEqual(['taken', button('Play'), null])
  })

  it('on the track when the look ends it goes back to the one button', async () => {
    await taken()
    button('Play').focus()
    press('Play')
    track()!.focus()
    press('Stop')
    expect(document.activeElement).toBe(button('Play'))
  })

  it('outside the corner it is not moved, when the bar comes and when it goes', async () => {
    await taken()
    const elsewhere = document.createElement('button')
    document.body.append(elsewhere)
    elsewhere.focus()
    press('Play')
    expect(document.activeElement).toBe(elsewhere)
    press('Stop')
    expect([document.activeElement, useTake.getState().phase]).toEqual([elsewhere, 'taken'])
    elsewhere.remove()
  })
})

describe('the tips while a take is looked at', () => {
  it('Pause, Play and Stop each say what the press does in words that the button does not say, and name the key that does the same', async () => {
    await taken()
    expect(atRest(button('Play'))).toEqual({ says: null, cap: null })
    press('Play')
    const said = { stop: atRest(button('Stop')), pause: atRest(button('Pause')) }
    press('Pause')
    expect({ ...said, play: atRest(button('Play')) }).toEqual({
      stop: { says: LOOK_TIPS.stop, cap: 'Esc' },
      pause: { says: LOOK_TIPS.pause, cap: 'Space' },
      play: { says: LOOK_TIPS.play, cap: 'Space' },
    })
    expect([button('Stop').getAttribute('aria-keyshortcuts'), button('Play').getAttribute('aria-keyshortcuts'), corner()?.querySelectorAll('kbd').length]).toEqual(['Escape', 'Space', 0])
    for (const [word, tip] of [['Pause', LOOK_TIPS.pause], ['Play', LOOK_TIPS.play], ['Stop', LOOK_TIPS.stop]]) expect(tip.toLowerCase()).not.toContain(word.toLowerCase())
  })
})
