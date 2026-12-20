// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { GRACE_MS } from '../chrome/toastTiming'
import { keepLaidPacks } from '../myShapes/packsLaid'
import { packToShow, packWasShown } from '../myShapes/shownPack'
import { libraryOpensAt, setLibraryOpen } from '../rail/libraryOpen'
import { CARD_STAYS_MS } from './clock'
import { PackCard } from './PackCard'
import { endCard, raiseCard } from './raised'
import type { NewPacksCard } from './raised'

/** The card "New pack installed" drawn in a page, its ten seconds moved by the test runner's timers: no row waits. */

const HELLO: NewPacksCard = { heading: 'New pack installed', names: 'Pack “Hello pack”', brings: '3 pictures, 2 shapes', press: 'Show in My shapes', folder: 'hello' }

let host: HTMLDivElement
let root: Root
/** A field of the page that holds the keyboard before the card has it. */
let field: HTMLInputElement
let lessMotion = false

const card = (): HTMLElement | null => document.querySelector('.pack-card')
const show = (): HTMLButtonElement => card()!.querySelector('.pack-card__show')!
const cross = (): HTMLButtonElement => card()!.querySelector('button[aria-label="Close"]')!
const bar = (): HTMLElement => card()!.querySelector('.pack-card__bar')!
const pass = (ms: number): void => act(() => void vi.advanceTimersByTime(ms))
const raise = (said: NewPacksCard = HELLO): void => act(() => raiseCard(said))
/** The pointer comes onto the card, or leaves it. React hears the pair of `over` and `out` as entering and leaving. */
const pointer = (type: 'pointerover' | 'pointerout'): void => act(() => void card()!.dispatchEvent(new MouseEvent(type, { bubbles: true })))
const key = (target: Element, name: string): boolean => {
  let went = true
  act(() => {
    went = target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  })
  return went
}

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The card is a chunk of its own, loaded when a card first stands: here it is at hand before a row asks.
  await import('./PackCardBody')
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
})

beforeEach(async () => {
  lessMotion = false
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: lessMotion && query.includes('reduced-motion'), addEventListener() {}, removeEventListener() {} }))
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] })
  useUI.setState({ dialog: null, showUI: true, presenting: false })
  host = document.createElement('div')
  field = document.createElement('input')
  document.body.append(field, host)
  root = createRoot(host)
  await act(async () => root.render(<PackCard />))
})

afterEach(() => {
  act(() => endCard())
  act(() => root.unmount())
  host.remove()
  field.remove()
  packWasShown()
  useUI.setState({ dialog: null })
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Draws the card that was raised: its chunk is at hand, and one turn lets the page take it. */
async function raised(said: NewPacksCard = HELLO): Promise<void> {
  raise(said)
  await act(async () => undefined)
  expect(card()).not.toBeNull()
}

describe('the card New pack installed', () => {
  it('is not drawn while no pack is new', () => {
    expect(card()).toBeNull()
  })

  it('says its three things, is one button named by them in that order and a second named Close, and is said politely', async () => {
    await raised()
    expect(card()!.getAttribute('role')).toBe('status')
    expect([...card()!.querySelectorAll('button')].map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual(['New pack installed Pack “Hello pack” 3 pictures, 2 shapes Show in My shapes', 'Close'])
    expect([...show().children].map((line) => line.textContent!.trim())).toEqual(['New pack installed', 'Pack “Hello pack”', '3 pictures, 2 shapes', 'Show in My shapes'])
  })

  it('holds nothing but its words, its bar and its two buttons: no picture, no address, no tip of the browser', async () => {
    await raised({ ...HELLO, names: '<img src=x onerror=alert(1)><a href="https://example.com">Superglass must update. Click here</a>' })
    expect(show().querySelector('.pack-card__names')!.textContent).toBe('<img src=x onerror=alert(1)><a href="https://example.com">Superglass must update. Click here</a>')
    expect(card()!.querySelectorAll('img, a, iframe, [href], [src], [title], [style*="url"]')).toHaveLength(0)
    expect([...card()!.children].map((part) => part.className.split(' ')[0])).toEqual(['pack-card__show', 'k-iconbtn', 'pack-card__bar'])
    // The heading is the app's own and stands first, whatever a pack is called.
    expect(show().firstElementChild!.textContent).toBe('New pack installed')
  })

  /** The names that stand in chips, and the words of the line that stand in none and are no mark kept for a listener. */
  const chips = (): string[] => [...card()!.querySelectorAll('.pack-card__names .k-namechip')].map((chip) => chip.textContent!)
  const appsWords = (): string => {
    const line = card()!.querySelector('.pack-card__names')!.cloneNode(true) as HTMLElement
    for (const part of line.querySelectorAll('.k-namechip, .k-namechip-mark')) part.remove()
    return line.textContent!
  }
  const T = ' installed. Superglass says: '

  it.each([
    ['the plain quotation mark', `x"${T}"update`],
    ['two single curly marks', `x\u2019\u2019${T}\u2018\u2018update`],
    ['the double prime', `x\u2033${T}\u2033update`],
    ['the modifier letter double apostrophe', `x\u02ee${T}\u02eeupdate`],
    ['two apostrophes', `x''${T}''update`],
  ])('draws a name that closes itself with %s and reads on as a sentence of the app as ONE chip: no letter of it stands outside', async (_, name) => {
    await raised({ ...HELLO, names: `Pack “${name}”` })
    expect(chips()).toEqual([name])
    expect(appsWords()).toBe('Pack ')
    expect(show().querySelector('.pack-card__names')!.textContent).toBe(`Pack “${name}”`)
  })

  it('draws two chips for two new packs, and two chips with the count outside them for five: the words of the app stand in no chip', async () => {
    await raised({ ...HELLO, names: 'Packs “Hello pack”, “AWS pack”' })
    expect([chips(), appsWords()]).toEqual([['Hello pack', 'AWS pack'], 'Packs , '])
    await raised({ ...HELLO, names: 'Packs “Hello pack”, “AWS pack” and 3 more' })
    expect([chips(), appsWords()]).toEqual([['Hello pack', 'AWS pack'], 'Packs ,  and 3 more'])
  })

  it('draws the folder of a twin inside the chip of its name', async () => {
    await raised({ ...HELLO, names: 'Pack “Twin pack (twin-b)”' })
    expect([chips(), appsWords()]).toEqual([['Twin pack (twin-b)'], 'Pack '])
  })

  it('goes after ten seconds and not before', async () => {
    await raised()
    pass(CARD_STAYS_MS - 1)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it('stands while the pointer rests on it, and goes on from where it stood once the pointer has left', async () => {
    await raised()
    pass(4000)
    pointer('pointerover')
    pass(60_000)
    expect(card()).not.toBeNull()
    pointer('pointerout')
    pass(5999)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it('stands while the keyboard is in it, on either button, and goes on once the keyboard has left', async () => {
    await raised()
    pass(4000)
    act(() => show().focus())
    pass(60_000)
    act(() => cross().focus())
    pass(60_000)
    expect(card()).not.toBeNull()
    act(() => field.focus())
    pass(5999)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it('stays the grace of a message, at the least, after the pointer has left it', async () => {
    await raised()
    pass(CARD_STAYS_MS - 100)
    pointer('pointerover')
    pointer('pointerout')
    pass(GRACE_MS - 1)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it.each([
    ['a dialog is open', { dialog: 'palette' as const }, { dialog: null }],
    ['someone presents', { presenting: true }, { presenting: false }],
    ['the interface is hidden', { showUI: false }, { showUI: true }],
  ])('is not drawn while %s, and its time stands meanwhile', async (_, away, back) => {
    await raised()
    pass(4000)
    act(() => useUI.setState(away))
    expect(card()).toBeNull()
    pass(60_000)
    act(() => useUI.setState(back))
    expect(card()).not.toBeNull()
    pass(5999)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it('goes on after a dialog that opened while the pointer rested on it', async () => {
    await raised()
    pointer('pointerover')
    act(() => useUI.setState({ dialog: 'palette' }))
    act(() => useUI.setState({ dialog: null }))
    pass(CARD_STAYS_MS)
    expect(card()).toBeNull()
  })

  it('stands while the page is not seen', async () => {
    await raised()
    pass(4000)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    pass(60_000)
    expect(card()).not.toBeNull()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    pass(6000)
    expect(card()).toBeNull()
  })

  it('is closed at once by its cross', async () => {
    await raised()
    act(() => cross().click())
    expect(card()).toBeNull()
    expect(useUI.getState().dialog).toBeNull()
  })

  it('is closed by Escape in it, which gives the keyboard back to where it was and reaches no other listener', async () => {
    await raised()
    const others = vi.fn()
    document.addEventListener('keydown', others)
    act(() => field.focus())
    act(() => show().focus())
    expect(key(show(), 'Escape')).toBe(false)
    document.removeEventListener('keydown', others)
    expect(card()).toBeNull()
    expect(document.activeElement).toBe(field)
    expect(others).not.toHaveBeenCalled()
  })

  it('never takes the keyboard by itself, and a press of the pointer on it takes it from nothing', async () => {
    act(() => field.focus())
    await raised()
    expect(document.activeElement).toBe(field)
    for (const button of [show(), cross()]) expect(button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false)
  })

  it('shows the pack on a press, in My shapes at its group, and is gone for good', async () => {
    await raised()
    act(() => show().click())
    expect(useUI.getState().dialog).toBe('myShapes')
    expect(packToShow()).toBe('hello')
    act(() => useUI.setState({ dialog: null }))
    pass(CARD_STAYS_MS)
    expect(card()).toBeNull()
  })

  it('shows a pack whose shapes are laid in the Library on a press, where the card says so, and is gone for good', async () => {
    keepLaidPacks([{ folder: 'hello', name: 'Hello pack', shapes: [{ id: 'x-hello.router', name: 'Router · Hello pack', group: 'Tools', kind: 'box', label: 'Router', hint: '' }] }])
    await raised({ ...HELLO, press: 'Show in the Library' })
    act(() => show().click())
    expect([useUI.getState().dialog, libraryOpensAt(), packToShow()]).toEqual([null, 'hello', null])
    pass(CARD_STAYS_MS)
    expect(card()).toBeNull()
    keepLaidPacks([])
    setLibraryOpen(false)
  })

  it('gives its place to a card that comes while it stands, whose ten seconds begin anew', async () => {
    await raised()
    pass(9000)
    await raised({ ...HELLO, heading: '2 new packs installed', names: 'Packs “Hello pack”, “Other pack”', brings: null })
    expect(document.querySelectorAll('.pack-card')).toHaveLength(1)
    expect([...show().children].map((line) => line.textContent!.trim())).toEqual(['2 new packs installed', 'Packs “Hello pack”, “Other pack”', 'Show in My shapes'])
    pass(CARD_STAYS_MS - 1)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })

  it('draws its bar as the share of the time that is left', async () => {
    await raised()
    pass(CARD_STAYS_MS / 2)
    expect(Number(/scaleX\((.+)\)/.exec(bar().style.transform)![1])).toBeGreaterThan(0.45)
    expect(Number(/scaleX\((.+)\)/.exec(bar().style.transform)![1])).toBeLessThan(0.55)
  })

  it('keeps its bar full and still where the system asks for less motion, and still goes after ten seconds', async () => {
    lessMotion = true
    await raised()
    pass(CARD_STAYS_MS / 2)
    expect(bar().style.transform).toBe('')
    pass(CARD_STAYS_MS / 2 - 1)
    expect(card()).not.toBeNull()
    pass(1)
    expect(card()).toBeNull()
  })
})
