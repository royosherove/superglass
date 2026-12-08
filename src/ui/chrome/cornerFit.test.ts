// @vitest-environment jsdom
import { act, createElement, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chooseTextSize, resetTextSize } from '../settings/textSizeChoices'
import { fitCorner, useFitted, WORDINGS } from './cornerFit'

/**
 * The rule, in a DOM without layout: the widths are handed in the way a browser would report them (the
 * sentence gets what the bar has left beside whatever the corner says at that moment). That the browser's own
 * numbers lead to the right bar is measured in the running app.
 */

/** What the fake browser lays out: the bar's room for the sentence and the corner together, and what each takes. */
type Layout = { room: number; sentence: number; long: number; short?: number }

const LONG = 'Press / for commands and shapes'
const SHORT = '/ commands'

/** The status bar as StatusBar renders it, AI factory's with both wordings, Basic's (no `short`) with the long one alone. */
function barWith(layout: Layout): HTMLElement {
  const bar = document.createElement('div')
  bar.className = 'chrome-status'
  bar.innerHTML =
    '<p class="chrome-status__hint">Drag from one shape to another.</p>' +
    `<div class="chrome-status__facts"><button class="chrome-status__palette"><span class="${WORDINGS.long}">${LONG}</span>` +
    `${layout.short === undefined ? '' : `<span class="${WORDINGS.short}">${SHORT}</span>`}</button></div>`
  document.body.append(bar)
  lay(bar, layout)
  return bar
}

/** Lays the bar out anew: the sentence gets the room that the corner, as it stands, leaves. */
function lay(bar: HTMLElement, layout: Layout): void {
  const corner = bar.querySelector<HTMLElement>('.chrome-status__palette')!
  const taken = () => (corner.hidden ? 0 : (['long', 'short'] as const).reduce((sum, which) => sum + (corner.querySelector<HTMLElement>(`.${WORDINGS[which]}`)?.hidden === false ? (layout[which] ?? 0) : 0), 0))
  bar.querySelector<HTMLElement>('.chrome-status__hint')!.getBoundingClientRect = () => ({ width: Math.max(0, layout.room - taken()) }) as DOMRect
  Range.prototype.getBoundingClientRect = () => ({ width: layout.sentence }) as DOMRect
}

/** What the corner says: the words a person reads on it, or null where it is off the bar. */
function said(bar: HTMLElement): string | null {
  const corner = bar.querySelector<HTMLElement>('.chrome-status__palette')!
  if (corner.hidden) return null
  return [...corner.querySelectorAll<HTMLElement>('span')].filter((wording) => !wording.hidden).map((wording) => wording.textContent).join(' + ')
}

const rangeRect = Range.prototype.getBoundingClientRect

afterEach(() => {
  document.body.replaceChildren()
  Range.prototype.getBoundingClientRect = rangeRect
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'fonts')
})

describe('fitCorner: the sentence first', () => {
  it('says the long wording where the sentence is whole beside it', () => {
    const bar = barWith({ room: 700, sentence: 455, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBe(LONG)
  })

  it('says the short wording where the sentence is whole beside that and not beside the long one', () => {
    const bar = barWith({ room: 670, sentence: 537, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBe(SHORT)
  })

  it('leaves the bar where the sentence is whole beside neither: a carried end’s 700 px in a window of 1024 px', () => {
    const bar = barWith({ room: 760, sentence: 700, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBeNull()
  })

  it('gives way however little the sentence would lose', () => {
    const bar = barWith({ room: 675.5, sentence: 455, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBe(SHORT)
  })

  it('stays where the sentence gets exactly its words’ width', () => {
    const bar = barWith({ room: 676, sentence: 455, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBe(LONG)
  })

  it('leaves the bar to a sentence that is cut even alone: its room is the most the bar has', () => {
    const bar = barWith({ room: 600, sentence: 700, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBeNull()
  })

  it('asks afresh every time: a corner that left the bar is back, in its long wording, once there is room', () => {
    const bar = barWith({ room: 760, sentence: 700, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBeNull()
    lay(bar, { room: 760, sentence: 352, long: 221, short: 111 })
    fitCorner(bar)
    expect(said(bar)).toBe(LONG)
  })

  it('gives Basic’s corner, which has the long wording alone, that or nothing', () => {
    const bar = barWith({ room: 900, sentence: 720, long: 159 })
    fitCorner(bar)
    expect(said(bar)).toBe(LONG)
    lay(bar, { room: 878, sentence: 720, long: 159 })
    fitCorner(bar)
    expect(said(bar)).toBeNull()
  })

  it('does nothing on a bar without a corner: no key opens the list', () => {
    const bar = barWith({ room: 700, sentence: 455, long: 221 })
    bar.querySelector('.chrome-status__palette')!.remove()
    expect(() => fitCorner(bar)).not.toThrow()
  })
})

describe('useFitted with the corner’s rule: when the question is asked again', () => {
  function Bar() {
    const bar = useRef<HTMLDivElement>(null)
    useFitted(bar, fitCorner)
    return createElement(
      'div',
      { className: 'chrome-status', ref: bar },
      createElement('p', { className: 'chrome-status__hint' }, 'Drag from one shape to another.'),
      createElement('button', { className: 'chrome-status__palette' }, createElement('span', { className: WORDINGS.long }, LONG), createElement('span', { className: WORDINGS.short }, SHORT)),
    )
  }

  /** The page's fonts as far as the hook uses them: something to wait for, and something that says when more arrive. */
  function fontsOfThePage(): EventTarget {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() })
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    return fonts
  }

  /** What the hook watches the size of, and what it does when one of them changes. */
  let watched: Element[] = []
  let resize = () => {}

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    watched = []
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(whenResized: () => void) {
          resize = whenResized
        }
        observe(element: Element) {
          watched.push(element)
        }
        disconnect() {}
      },
    )
  })

  function mount(layout: Layout) {
    Range.prototype.getBoundingClientRect = () => ({ width: layout.sentence }) as DOMRect
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() => root.render(createElement(Bar)))
    const bar = host.querySelector<HTMLElement>('.chrome-status')!
    lay(bar, layout)
    return { root, bar }
  }

  /** Lets the page tell its observers what changed: they hear of it before the browser paints. */
  const told = () => act(async () => {})

  it('watches the bar’s width alone, which nothing decided here changes, and asks when it changes', () => {
    const { root, bar } = mount({ room: 700, sentence: 455, long: 221, short: 111 })
    expect(watched).toEqual([bar])
    lay(bar, { room: 600, sentence: 455, long: 221, short: 111 })
    resize()
    expect(said(bar)).toBe(SHORT)
    act(() => root.unmount())
  })

  it('asks when the sentence says something else, though the bar keeps its width', async () => {
    const { root, bar } = mount({ room: 760, sentence: 352, long: 221, short: 111 })
    resize()
    expect(said(bar)).toBe(LONG)
    lay(bar, { room: 760, sentence: 700, long: 221, short: 111 })
    bar.querySelector('.chrome-status__hint')!.textContent = 'Drag along a shape’s edge to choose where the end attaches.'
    await told()
    expect(said(bar)).toBeNull()
    act(() => root.unmount())
  })

  it('asks when something comes to stand beside the corner: the corner of a mode', async () => {
    const { root, bar } = mount({ room: 700, sentence: 455, long: 221, short: 111 })
    resize()
    expect(said(bar)).toBe(LONG)
    lay(bar, { room: 463, sentence: 455, long: 221, short: 111 })
    bar.append(Object.assign(document.createElement('span'), { className: 'modes-status', textContent: 'Distraction-free build' }))
    await told()
    expect(said(bar)).toBeNull()
    act(() => root.unmount())
  })

  it('does not call itself: what it writes is no change it listens for', async () => {
    const { root, bar } = mount({ room: 600, sentence: 455, long: 221, short: 111 })
    let asked = 0
    const rect = bar.querySelector<HTMLElement>('.chrome-status__hint')!.getBoundingClientRect
    bar.querySelector<HTMLElement>('.chrome-status__hint')!.getBoundingClientRect = () => {
      asked += 1
      return rect()
    }
    resize()
    const once = asked
    await told()
    await told()
    expect(asked).toBe(once)
    act(() => root.unmount())
  })

  it('asks afresh when a font arrives, though nothing on the bar says so: the wording that is not shown was measured in a wider stand-in', () => {
    const fonts = fontsOfThePage()
    const { root, bar } = mount({ room: 600, sentence: 455, long: 221, short: 111 })
    resize()
    expect(said(bar)).toBe(SHORT)
    lay(bar, { room: 600, sentence: 455, long: 140, short: 111 })
    fonts.dispatchEvent(new Event('loadingdone'))
    expect(said(bar)).toBe(LONG)
    act(() => root.unmount())
  })

  it('asks about a corner that is made anew, though the sentence has no room with it or without it', async () => {
    const none = { room: 0, sentence: 455, long: 221, short: 111 }
    const { root, bar } = mount(none)
    resize()
    expect(said(bar)).toBeNull()
    const anew = document.createElement('button')
    anew.className = 'chrome-status__palette'
    anew.innerHTML = bar.querySelector('.chrome-status__palette')!.innerHTML.replaceAll(' hidden=""', '')
    bar.querySelector('.chrome-status__palette')!.replaceWith(anew)
    lay(bar, none)
    await told()
    expect(said(bar)).toBeNull()
    act(() => root.unmount())
  })

  it('does not lay the bar out again for a change that leaves the sentence its words and its room: a run’s digits change many times a second', async () => {
    const { root, bar } = mount({ room: 600, sentence: 455, long: 221, short: 111 })
    const digits = bar.appendChild(Object.assign(document.createElement('span'), { textContent: 'Step 9 of 12' }))
    resize()
    await told()
    expect(said(bar)).toBe(SHORT)
    let laidOut = 0
    const shown = new MutationObserver((changes) => void (laidOut += changes.length))
    shown.observe(bar, { subtree: true, attributes: true })
    digits.textContent = 'Step 10 of 12'
    await told()
    shown.disconnect()
    expect(laidOut).toBe(0)
    expect(said(bar)).toBe(SHORT)
    act(() => root.unmount())
  })

  it('asks again when the words of something the bar hides change, though they take no room: what went may fit again', async () => {
    const { root, bar } = mount({ room: 600, sentence: 455, long: 221, short: 111 })
    const gone = bar.appendChild(Object.assign(document.createElement('span'), { textContent: '51 shapes, 56 connectors', hidden: true }))
    resize()
    await told()
    let laidOut = 0
    const shown = new MutationObserver((changes) => void (laidOut += changes.length))
    shown.observe(bar, { subtree: true, attributes: true })
    gone.textContent = '1 shape selected'
    await told()
    shown.disconnect()
    expect(laidOut).toBeGreaterThan(0)
    act(() => root.unmount())
  })

  it('fits the corner again when the size of the interface text changes, which changes no box and no word of the bar: at 130 per cent the same words take more of the same bar', () => {
    const { root, bar } = mount({ room: 700, sentence: 455, long: 221, short: 111 })
    resize()
    expect(said(bar)).toBe(LONG)
    lay(bar, { room: 700, sentence: 540, long: 262, short: 132 })
    act(() => chooseTextSize('130'))
    expect(said(bar)).toBe(SHORT)
    act(() => root.unmount())
    lay(bar, { room: 700, sentence: 300, long: 221, short: 111 })
    act(() => resetTextSize())
    expect(said(bar), 'off the page it no longer listens').toBe(SHORT)
  })
})
