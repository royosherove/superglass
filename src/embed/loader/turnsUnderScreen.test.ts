import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_ATTRIBUTE, BLOCK_CLASS } from '../block/blockForm'
import { bodyOf } from '../block/blockTestkit'
import { loadBlocks } from './blockLoader'
import { LIVE_AT_ONCE } from './frameTurns'
import type { StageLaid } from './framePage'
import { FRAME_ATTRIBUTE, STATE_ATTRIBUTE, TOKEN_META, tokenSaid } from './loaderStates'
import type { FrameWord } from './loaderStates'

const STAGE: StageLaid = { script: 'void 0', hash: `sha256-${'A'.repeat(43)}=`, version: '0.0.0-row' }
const BLOCK = `<div class="${BLOCK_CLASS.read[0]}" ${BLOCK_ATTRIBUTE.read[0]}='${JSON.stringify({ diagram: { format: 'made-up', name: 'Kiln' } })}'>A sentence.</div>`

/** The word with which a browser says that the whole screen changed hands. */
const CHANGED = 'fullscreenchange'

/** The window of a page of these rows, with the kinds of its things. */
const viewOf = (page: Document) => page.defaultView as Window & typeof globalThis

/** The stand-ins for the browser's two watchers, in the order in which the turns make them: who is near, then who is seen. Each says to the turns what a row hands it. */
let watchers: ((near: boolean, ...blocks: Element[]) => void)[] = []

/** The page's end of the port that the loader made last: what the loader hears on it. */
let hears: { onmessage: ((event: { data: unknown }) => void) | null } = { onmessage: null }

beforeEach(() => {
  watchers = []
  vi.useFakeTimers()
  vi.stubGlobal(
    'MessageChannel',
    class {
      port1 = { onmessage: null, postMessage: (): void => {}, close: (): void => {} }
      port2 = {}
      constructor() {
        hears = this.port1
      }
    },
  )
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(hears: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
        watchers.push((near, ...blocks) => hears(blocks.map((target) => ({ target, isIntersecting: near }))))
      }
      observe(): void {}
      unobserve(): void {}
    },
  )
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const comeNear = (...blocks: Element[]): void => watchers[0](true, ...blocks)
/** The page was scrolled: the watcher of what is seen says so, and the turns walk once. */
const scrolled = (): void => watchers[1](true)

/**
 * From here on the browser of a page knows the whole screen, and nothing has it. The answer gives the screen
 * to an element, or takes it back with nothing, and says the change where a browser says it: at the element
 * that it is about.
 */
function wholeScreenOf(page: Document): (has: Element | null) => void {
  let now: Element | null = null
  Object.defineProperty(viewOf(page).Document.prototype, 'fullscreenElement', { configurable: true, get: () => now })
  return (has) => {
    const about = has ?? now ?? page
    now = has
    about.dispatchEvent(new (viewOf(page).Event)(CHANGED, { bubbles: true }))
  }
}

/** How often the loader has asked the document of a page to hear that the whole screen changed. */
function listenersLaidOn(page: Document): () => number {
  const laid = vi.spyOn(viewOf(page).EventTarget.prototype, 'addEventListener')
  return () => laid.mock.calls.filter(([word]) => word === CHANGED).length
}

/** A page of so many blocks whose browser has the two watchers, before the loader has run: with the whole screen, unless a row says that its browser knows none. */
function pageOf(count: number, knowsTheScreen = true, more = '') {
  const body = bodyOf(`<p>Before.</p>${BLOCK.repeat(count)}${more}<p>After.</p>`)
  const page = body.ownerDocument
  Object.defineProperty(viewOf(page).HTMLIFrameElement.prototype, 'contentWindow', { configurable: true, get: () => ({ postMessage: (): void => {} }) })
  const screenGoesTo = knowsTheScreen ? wholeScreenOf(page) : undefined
  const blocks = [...body.querySelectorAll('div')]
  return {
    body,
    page,
    blocks,
    screenGoesTo: (has: Element | null): void => screenGoesTo?.(has),
    frames: () => blocks.map((block) => block.querySelectorAll('iframe').length),
    frameOf: (block: Element) => block.querySelector('iframe') as HTMLIFrameElement,
  }
}

const FIRST_PICTURE: FrameWord = 'first picture'

/** The frame of a block loads, says the token of its own page and then its first picture: the frame stands, its turn is free, and the next block that is near is laid. */
function shows(block: Element): void {
  const frame = block.querySelector('iframe') as HTMLIFrameElement
  frame.dispatchEvent(new (viewOf(block.ownerDocument).Event)('load'))
  const token = new RegExp(`<meta name="${TOKEN_META}" content="([^"]*)">`).exec(frame.getAttribute('srcdoc') ?? '')?.[1] ?? ''
  for (const word of [tokenSaid(token), FIRST_PICTURE]) hears.onmessage?.({ data: word })
}

/** A page of three blocks: the frame of the first stands and holds no turn. */
function oneStands() {
  const made = pageOf(3)
  loadBlocks(made.page, STAGE)
  comeNear(made.blocks[0])
  shows(made.blocks[0])
  return made
}

describe('the turns of the loader while a diagram has the whole screen', () => {
  it('the mark of a frame is the one that the loader gives: the frame that it laid bears it', () => {
    const { blocks, frameOf } = oneStands()
    expect(frameOf(blocks[0]).hasAttribute(FRAME_ATTRIBUTE)).toBe(true)
  })

  it('while a frame of the loader has the screen, a block that comes into sight gets no frame, and a frame that loads finishes; given back, the block gets its frame in one walk', () => {
    const { blocks, frames, frameOf, screenGoesTo } = oneStands()
    comeNear(blocks[1])
    expect(frames()).toEqual([1, 1, 0])
    screenGoesTo(frameOf(blocks[0]))
    comeNear(blocks[2])
    shows(blocks[1])
    scrolled()
    expect([frames(), blocks[1].getAttribute(STATE_ATTRIBUTE)]).toEqual([[1, 1, 0], 'shown'])
    screenGoesTo(null)
    expect(frames()).toEqual([1, 1, 1])
  })

  it('a page that stops the word of the change at its frame does not stop the walk', () => {
    const { blocks, frames, frameOf, screenGoesTo } = oneStands()
    const has = frameOf(blocks[0])
    has.addEventListener(CHANGED, (event) => event.stopPropagation())
    screenGoesTo(has)
    comeNear(blocks[1])
    screenGoesTo(null)
    expect(frames()).toEqual([1, 1, 0])
  })

  it.each([
    ['a paragraph of the page', (body: HTMLElement) => body.querySelector('p') as Element],
    ['the page itself', (body: HTMLElement) => body.ownerDocument.documentElement],
    ['a frame of the page that bears no mark', (body: HTMLElement) => body.appendChild(body.ownerDocument.createElement('iframe'))],
    ['a block of the loader, around its frame', (body: HTMLElement) => body.querySelector('div') as Element],
    ['a form with a field that is named like the way to read a mark', (body: HTMLElement) => body.querySelector('form') as Element],
  ])('%s has the screen: a block that comes into sight gets its frame, as before', (_what, element) => {
    const { body, blocks, frames, screenGoesTo } = oneStands()
    body.insertAdjacentHTML('beforeend', '<form><input name="hasAttribute"></form>')
    screenGoesTo(element(body))
    comeNear(blocks[1])
    expect(frames()).toEqual([1, 1, 0])
  })

  it('the frame that has the screen is never taken away, however far its block measures; given back, the farthest frame goes as before', () => {
    const { blocks, frames, frameOf, screenGoesTo } = pageOf(LIVE_AT_ONCE + 1)
    loadBlocks(blocks[0].ownerDocument, STAGE)
    const [first, seventh] = [blocks[0], blocks[LIVE_AT_ONCE]]
    const six = blocks.slice(0, LIVE_AT_ONCE)
    comeNear(...six)
    six.forEach(shows)
    const has = frameOf(first)
    first.getBoundingClientRect = () => ({ top: -3000, bottom: -2900, left: 0, right: 100 }) as DOMRect
    screenGoesTo(has)
    comeNear(seventh)
    expect([frames(), frameOf(first)]).toEqual([[1, 1, 1, 1, 1, 1, 0], has])
    screenGoesTo(null)
    expect(frames()).toEqual([0, 1, 1, 1, 1, 1, 1])
  })

  it('two changes in a row walk once each, as a scroll does, and none while a frame of the loader has the screen; one listener hears them all', () => {
    const made = pageOf(3)
    const listeners = listenersLaidOn(made.page)
    loadBlocks(made.page, STAGE)
    const { body, blocks, frameOf, screenGoesTo } = made
    comeNear(...blocks)
    let measured = 0
    for (const waits of blocks.slice(1)) {
      waits.getBoundingClientRect = () => {
        measured += 1
        return { top: 0, bottom: 100, left: 0, right: 100 } as DOMRect
      }
    }
    /** How often the blocks that wait were measured by this: a walk measures them, and the turns do nothing else here. */
    const measuredBy = (act: () => void): number => {
      const before = measured
      act()
      return measured - before
    }
    const aWalk = measuredBy(scrolled)
    const theirs = body.querySelector('p') as Element
    expect(aWalk).toBeGreaterThan(0)
    expect([theirs, null, frameOf(blocks[0]), null].map((has) => measuredBy(() => screenGoesTo(has)))).toEqual([aWalk, aWalk, 0, aWalk])
    expect(measuredBy(scrolled)).toBe(aWalk)
    expect(listeners()).toBe(1)
  })

  it('a loader that runs twice on one page, and takes the blocks that came since, has one listener', () => {
    const { body, page } = pageOf(2)
    const listeners = listenersLaidOn(page)
    loadBlocks(page, STAGE)
    body.insertAdjacentHTML('beforeend', BLOCK)
    loadBlocks(page, STAGE)
    expect(listeners()).toBe(1)
  })

  it.each([
    ['knows no whole screen', ''],
    ['knows no whole screen, on a page that names two pictures like the word for what has it', '<img name="fullscreenElement"><img name="fullscreenElement">'],
  ])('a browser that %s: the blocks get their frames as before', (_what, more) => {
    const { blocks, frames } = pageOf(2, false, more)
    loadBlocks(blocks[0].ownerDocument, STAGE)
    comeNear(...blocks)
    shows(blocks[0])
    expect(frames()).toEqual([1, 1])
  })

  it('a page that lets nothing hear that the screen changed gets no error, and its blocks get their frames as before', () => {
    const { page, blocks, frames } = pageOf(2)
    const things = viewOf(page).EventTarget.prototype
    const hear = things.addEventListener
    things.addEventListener = function (this: EventTarget, ...asked: Parameters<typeof hear>): void {
      if (asked[0] === CHANGED) throw new Error('not on this page')
      hear.apply(this, asked)
    }
    try {
      expect(() => loadBlocks(page, STAGE)).not.toThrow()
      comeNear(...blocks)
      shows(blocks[0])
      expect(frames()).toEqual([1, 1])
    } finally {
      things.addEventListener = hear
    }
  })

  it('a page that throws when it is asked what has the screen gets no error, and its blocks get their frames as before', () => {
    const { page, blocks, frames } = pageOf(2, false)
    Object.defineProperty(viewOf(page).Document.prototype, 'fullscreenElement', {
      configurable: true,
      get: () => {
        throw new Error('not told')
      },
    })
    expect(() => loadBlocks(page, STAGE)).not.toThrow()
    expect(() => {
      comeNear(...blocks)
      shows(blocks[0])
      scrolled()
    }).not.toThrow()
    expect(frames()).toEqual([1, 1])
  })

  it('a browser that knows no whole screen is asked to hear nothing', () => {
    const { page } = pageOf(2, false)
    const listeners = listenersLaidOn(page)
    loadBlocks(page, STAGE)
    expect(listeners()).toBe(0)
  })
})
