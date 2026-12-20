import { describe, expect, it, vi } from 'vitest'
import { beAGoodGuest, oneFingerScrollsThePage, RIGHT_DRAG } from './guestManners'

/** A made-up window of a frame: what was laid on it, by kind, and how each listener was laid. */
function frame() {
  const laid = new Map<string, { hears: (event: never) => void; how: unknown }>()
  const window = {
    addEventListener: (kind: string, hears: (event: never) => void, how: unknown) => void laid.set(kind, { hears, how }),
    removeEventListener: (kind: string, hears: (event: never) => void) => void (laid.get(kind)?.hears === hears && laid.delete(kind)),
  }
  const first = vi.fn()
  const stop = beAGoodGuest(window as unknown as Window, first)
  /** Hands the frame an event, and answers with what the frame did with it. */
  const hand = (kind: string, held: object = {}) => {
    const event = { ...held, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    laid.get(kind)?.hears(event as never)
    return { refused: event.preventDefault.mock.calls.length, stopped: event.stopPropagation.mock.calls.length }
  }
  return { laid, first, stop, hand }
}

const LEFT_TO_THE_PAGE = { refused: 0, stopped: 1 }
const THE_STAGES = { refused: 1, stopped: 0 }

describe('a diagram as a guest in a page', () => {
  it('hears the wheel on its way down, and may refuse it', () => {
    expect(frame().laid.get('wheel')?.how).toEqual({ capture: true, passive: false })
  })

  it.each([
    ['a plain wheel', {}],
    ['a wheel with Shift', { shiftKey: true }],
    ['a wheel with Alt', { altKey: true }],
  ])('%s is the page’s: nothing under the window hears it and nobody refuses it', (_what, held) => {
    expect(frame().hand('wheel', held)).toEqual(LEFT_TO_THE_PAGE)
  })

  it.each([
    ['Ctrl, as a pinch comes too', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Ctrl and Shift', { ctrlKey: true, shiftKey: true }],
  ])('a wheel with %s is the stage’s: it goes on down, and the page is kept from zooming', (_what, held) => {
    expect(frame().hand('wheel', held)).toEqual(THE_STAGES)
  })

  it('says the first wheel that it left to the page, once', () => {
    const { first, hand } = frame()
    hand('wheel', { ctrlKey: true })
    expect(first).toHaveBeenCalledTimes(0)
    for (let turn = 0; turn < 5; turn += 1) hand('wheel')
    expect(first).toHaveBeenCalledTimes(1)
  })

  it('a right press that did not drag gives the menu of the browser: nothing under the window hears the ask', () => {
    const { hand } = frame()
    hand('pointerdown', { button: 2, clientX: 100, clientY: 100 })
    expect(hand('contextmenu', { clientX: 100 + RIGHT_DRAG, clientY: 100 })).toEqual({ refused: 0, stopped: 1 })
  })

  it('the ask for a menu without a right press, as a keyboard makes it, gives the menu of the browser', () => {
    const { hand } = frame()
    hand('pointerdown', { button: 0, clientX: 0, clientY: 0 })
    expect(hand('contextmenu', { clientX: 300, clientY: 300 })).toEqual({ refused: 0, stopped: 1 })
  })

  it('a right drag stays the camera’s: the ask after it goes on down to whoever refuses it, and the next press is weighed anew', () => {
    const { hand } = frame()
    hand('pointerdown', { button: 2, clientX: 100, clientY: 100 })
    expect(hand('contextmenu', { clientX: 100, clientY: 101 + RIGHT_DRAG })).toEqual({ refused: 0, stopped: 0 })
    expect(hand('contextmenu', { clientX: 400, clientY: 400 })).toEqual({ refused: 0, stopped: 1 })
  })

  it('stops hearing when it is told to', () => {
    const { laid, stop } = frame()
    expect([...laid.keys()].sort()).toEqual(['contextmenu', 'pointerdown', 'wheel'])
    stop()
    expect([...laid.keys()]).toEqual([])
  })
})

describe('one finger on a diagram in a page', () => {
  /** A made-up page whose window makes style sheets this way, with the sheets that it has adopted. */
  const pageWith = (Sheet: unknown, adopted: unknown = []) => ({ defaultView: { CSSStyleSheet: Sheet }, adoptedStyleSheets: adopted }) as unknown as Document
  class Sheet {
    rules = ''
    replaceSync(rules: string): void {
      this.rules = rules
    }
  }

  it('is handed to the browser for its up and down by one sheet of the page, after the sheets that the page has', () => {
    const before = new Sheet()
    const page = pageWith(Sheet, [before])
    oneFingerScrollsThePage(page)
    expect(page.adoptedStyleSheets).toEqual([before, { rules: '* { touch-action: pan-y !important }' }])
  })

  it.each([
    ['has no way to make a style sheet', pageWith(undefined)],
    ['refuses to make one', pageWith(class { constructor() { throw new TypeError('Illegal constructor') } })],
    ['adopts none', pageWith(Sheet, null)],
    ['has no window', { defaultView: null } as unknown as Document],
  ])('throws nothing in a browser that %s', (_what, page) => {
    expect(() => oneFingerScrollsThePage(page)).not.toThrow()
  })
})
