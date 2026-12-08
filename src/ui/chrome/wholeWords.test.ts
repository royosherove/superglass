// @vitest-environment jsdom
import { act, createElement, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { COMPACT, CROWDED, fitWords, useWholeWords, wordsAreAway, wordsAreCut, wordsOf } from './wholeWords'

/**
 * The decision, in a DOM without layout: the widths are handed in the way a browser would report them (the
 * badge at its full width while the title is being measured, and as the bar lays it out otherwise). That the
 * browser's own numbers lead to the right picture is checked against the running app.
 */

/** A title with a name and a badge, as DocumentTitle renders them. */
function titleWith({ whole, got, tone = 'quiet' }: { whole: number; got: number; tone?: string }): HTMLElement {
  const title = document.createElement('div')
  title.className = 'chrome-title'
  title.innerHTML =
    '<button class="chrome-title__name"><span>Delivery workflow in layers</span></button>' +
    `<button class="chrome-keeping" data-tone="${tone}"><span aria-hidden="true"></span><span>Kept in this browser</span></button>`
  const badge = title.querySelector<HTMLElement>('.chrome-keeping')!
  badge.getBoundingClientRect = () => ({ width: title.hasAttribute('data-measuring') ? whole : got }) as DOMRect
  document.body.append(title)
  return title
}

/** What the browser would report for the words beside the name and for the name, with the marks that are set. */
type Widths = (marks: { measuring: boolean; asking: boolean; crowded: boolean }) => { words: number; name: number }

/** A top bar with a title in it, as TopBar renders them. */
function barWith(widths: Widths): { bar: HTMLElement; title: HTMLElement } {
  const bar = document.createElement('div')
  bar.className = 'chrome-top'
  const title = titleWith({ whole: 0, got: 0 })
  bar.append(title)
  document.body.append(bar)
  const now = () => widths({ measuring: title.hasAttribute('data-measuring'), asking: bar.hasAttribute('data-asking'), crowded: bar.hasAttribute(CROWDED) })
  title.querySelector<HTMLElement>('.chrome-keeping')!.getBoundingClientRect = () => ({ width: now().words }) as DOMRect
  title.querySelector<HTMLElement>('.chrome-title__name')!.getBoundingClientRect = () => ({ width: now().name }) as DOMRect
  return { bar, title }
}

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'fonts')
})

describe('fitWords', () => {
  it('leaves the words in while they get their full width', () => {
    const title = titleWith({ whole: 141, got: 141 })
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('marks the title when the words get less than they need, however little is missing', () => {
    const title = titleWith({ whole: 141, got: 140.5 })
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(true)
  })

  it('takes the mark away again once there is room', () => {
    let got = 60
    const title = titleWith({ whole: 141, got })
    const badge = title.querySelector<HTMLElement>('.chrome-keeping')!
    badge.getBoundingClientRect = () => ({ width: title.hasAttribute('data-measuring') ? 141 : got }) as DOMRect
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(true)
    got = 141
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('measures with the words in: a title already marked is judged afresh', () => {
    const title = titleWith({ whole: 141, got: 141 })
    title.setAttribute(COMPACT, '')
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('leaves a warning its words while they get their full width, however short the name is cut', () => {
    const title = titleWith({ whole: 153, got: 153, tone: 'risk' })
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('takes a warning down to its picture too once its words would be cut', () => {
    const title = titleWith({ whole: 153, got: 149, tone: 'risk' })
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(true)
  })

  it('leaves nothing behind from measuring', () => {
    const title = titleWith({ whole: 141, got: 60 })
    fitWords(title)
    expect(title.hasAttribute('data-measuring')).toBe(false)
  })

  it('does nothing to a title without a badge', () => {
    const title = document.createElement('div')
    title.setAttribute(COMPACT, '')
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })
})

describe('fitWords and the interface switch beside the name', () => {
  it('leaves the switch its words while the name and the words beside it fit whole next to them', () => {
    const { bar, title } = barWith(() => ({ words: 141, name: 200 }))
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(false)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('takes the switch’s words first: the bar is marked, and the words beside the name stay', () => {
    // Beside the switch's words the bar leaves 90 of the 141 px; with the switch down to its icons, all of them.
    const { bar, title } = barWith(({ measuring, crowded }) => ({ words: measuring || crowded ? 141 : 90, name: 200 }))
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('goes down to the picture only where that is not enough, and the switch keeps to its icons then', () => {
    const { bar, title } = barWith(({ measuring, crowded }) => ({ words: measuring ? 141 : crowded ? 120 : 30, name: 200 }))
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(title.hasAttribute(COMPACT)).toBe(true)
  })

  it('counts a name that is cut: a warning keeps its words, so it is the name that says the bar is short', () => {
    const { bar, title } = barWith(({ measuring, crowded }) => ({ words: 153, name: measuring || crowded ? 200 : 150 }))
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('asks as if the menus were as wide as the wider interface has them, and decides about the words as they are', () => {
    // In Basic the words fit as the bar is, and would not beside AI factory's wider menus.
    const { bar, title } = barWith(({ asking }) => ({ words: asking ? 130 : 141, name: 200 }))
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(true)
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('judges a bar already marked afresh, and leaves nothing behind from asking', () => {
    const { bar, title } = barWith(() => ({ words: 141, name: 200 }))
    bar.setAttribute(CROWDED, '')
    title.setAttribute(COMPACT, '')
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(false)
    expect(title.hasAttribute(COMPACT)).toBe(false)
    expect(bar.hasAttribute('data-asking')).toBe(false)
    expect(title.hasAttribute('data-measuring')).toBe(false)
  })

  it('does not ask about a name that is being typed: its field is as wide as what is in it', () => {
    const { bar, title } = barWith(() => ({ words: 141, name: 0 }))
    title.querySelector('.chrome-title__name')!.remove()
    fitWords(title)
    expect(bar.hasAttribute(CROWDED)).toBe(false)
  })
})

describe('the words of a button', () => {
  it('are what is in it besides its icon', () => {
    const title = titleWith({ whole: 141, got: 141 })
    expect(wordsOf(title.querySelector('.chrome-keeping'))?.textContent).toBe('Kept in this browser')
    expect(wordsOf(title.querySelector('.chrome-title__name'))?.textContent).toBe('Delivery workflow in layers')
    expect(wordsOf(null)).toBeNull()
  })

  it('are cut when they are wider than the room they have', () => {
    const title = titleWith({ whole: 141, got: 141 })
    const words = wordsOf(title.querySelector('.chrome-title__name'))!
    Object.defineProperty(words, 'scrollWidth', { value: 552, configurable: true })
    Object.defineProperty(words, 'clientWidth', { value: 284, configurable: true })
    expect(wordsAreCut(title.querySelector('.chrome-title__name'))).toBe(true)
    Object.defineProperty(words, 'clientWidth', { value: 552, configurable: true })
    expect(wordsAreCut(title.querySelector('.chrome-title__name'))).toBe(false)
    expect(wordsAreCut(null)).toBe(false)
  })

  it('are away when they take no box on the page', () => {
    const title = titleWith({ whole: 141, got: 141 })
    const badge = title.querySelector('.chrome-keeping')
    const words = wordsOf(badge)!
    words.getClientRects = () => [] as unknown as DOMRectList
    expect(wordsAreAway(badge)).toBe(true)
    words.getClientRects = () => [{ width: 103 }] as unknown as DOMRectList
    expect(wordsAreAway(badge)).toBe(false)
    expect(wordsAreAway(null)).toBe(false)
  })
})

describe('useWholeWords', () => {
  /** A top bar with a title in it that keeps itself marked, as DocumentTitle does. */
  function Bar() {
    const title = useRef<HTMLDivElement>(null)
    useWholeWords(title)
    return createElement(
      'div',
      { className: 'chrome-top' },
      createElement('div', { className: 'chrome-menu-area' }),
      createElement(
        'div',
        { className: 'chrome-title', ref: title },
        createElement('button', { className: 'chrome-keeping', 'data-tone': 'safe' }, 'Saved to a file'),
      ),
    )
  }

  /** The page's fonts as far as the hook uses them: something to wait for, and something that says when more arrive. */
  function fontsOfThePage(): EventTarget {
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() })
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    return fonts
  }

  function mount() {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    /** What the hook watches the size of, and what it does when one of them changes. */
    const watched: Element[] = []
    let resized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(whenResized: () => void) {
          resized = whenResized
        }
        observe(element: Element) {
          watched.push(element)
        }
        disconnect() {}
      },
    )
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() => root.render(createElement(Bar)))
    const title = host.querySelector<HTMLElement>('.chrome-title')!
    const badge = host.querySelector<HTMLElement>('.chrome-keeping')!
    return { root, host, title, badge, watched, resize: () => resized() }
  }

  it('asks again when the menus change width, as they do from one interface to the other, though the bar does not', () => {
    const { root, host, title, badge, watched, resize } = mount()
    expect(watched).toEqual([host.querySelector('.chrome-top'), host.querySelector('.chrome-menu-area')])
    // "Factory" where "Flow" was: the menus are wider, and the words get 94 of their 110 px.
    badge.getBoundingClientRect = () => ({ width: title.hasAttribute('data-measuring') ? 110 : 94 }) as DOMRect
    resize()
    expect(title.hasAttribute(COMPACT)).toBe(true)
    act(() => root.unmount())
  })

  it('asks again when a late part of the font arrives: the name was measured in a wider stand-in until then', () => {
    const fonts = fontsOfThePage()
    const { root, title, badge } = mount()
    // In the stand-in font the name leaves the words 60 of the 110 px they need.
    let got = 60
    badge.getBoundingClientRect = () => ({ width: title.hasAttribute('data-measuring') ? 110 : got }) as DOMRect
    fitWords(title)
    expect(title.hasAttribute(COMPACT)).toBe(true)

    // The real font is narrower. Nothing in the page changes when it arrives except what the letters measure.
    got = 110
    fonts.dispatchEvent(new Event('loadingdone'))
    expect(title.hasAttribute(COMPACT)).toBe(false)
    act(() => root.unmount())
  })

  it('stops listening for fonts when the title goes', () => {
    const fonts = fontsOfThePage()
    const { root, title, badge } = mount()
    act(() => root.unmount())
    badge.getBoundingClientRect = () => ({ width: title.hasAttribute('data-measuring') ? 110 : 60 }) as DOMRect
    fonts.dispatchEvent(new Event('loadingdone'))
    expect(title.hasAttribute(COMPACT)).toBe(false)
  })

  it('does without the fonts in a page that has none to ask', () => {
    const { root, title } = mount()
    expect(title.hasAttribute(COMPACT)).toBe(false)
    act(() => root.unmount())
  })
})
