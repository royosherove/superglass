// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'
import { DEFAULT_WALLS } from './zoneWallChoice'
import { chooseZoneWalls, resetZoneWalls, zoneWalls } from './zoneWallChoices'
import { RESET_WALLS, WALLS_NOT_SHOWN, ZONE_WALLS_WHOSE } from './ZoneWallPart'

/**
 * The part "Zone walls" as Settings draws it: one line as the dialog opens, its heading the button that opens
 * its rows and beside it the switch that shows or hides the walls; behind the line the slider worked by the
 * arrow keys, the picture that follows it and rests while it is not seen, the line that ends the rows, the reset.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const KEY = 'superglass.zoneWalls'
let page: { host: HTMLDivElement; root: Root }
let kept: ReturnType<typeof memoryStorage>

const part = () => document.querySelector<HTMLElement>('section[aria-label="Zone walls"]')!
/** The heading's line: the button that opens and closes the part's rows. */
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const rows = () => document.getElementById(line().getAttribute('aria-controls')!)!
/** The switch beside the heading: whether the walls show. */
const shown = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const slider = () => part().querySelector<HTMLElement>('[role="slider"]')!
const sizeSaid = () => part().querySelector('.k-slider__value')?.textContent
const picture = () => part().querySelector<HTMLCanvasElement>('canvas.settings__walls')!
const hints = () => [...part().querySelectorAll('.k-field__hint')].map((hint) => hint.textContent)
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())

function key(name: string, on: HTMLElement = slider()): void {
  act(() => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }))
    on.dispatchEvent(new KeyboardEvent('keyup', { key: name, bubbles: true }))
  })
}

beforeEach(() => {
  kept = memoryStorage()
  vi.stubGlobal('localStorage', kept)
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  // The page this test runs in has no 2D canvas to paint the picture on.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetZoneWalls())
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the part "Zone walls" of Settings', () => {
  it('is one line as Settings opens: its heading is a button that says its rows are closed, the switch stands beside it, and the rows are in the page, hidden', () => {
    expect(part().querySelector('.settings__part-head')?.textContent).toBe('Zone walls')
    expect([line().type, line().getAttribute('aria-expanded')]).toEqual(['button', 'false'])
    expect(part().querySelector('.settings__part-line')?.contains(shown())).toBe(true)
    expect([rows().hidden, rows().contains(slider()), rows().contains(picture()), rows().contains(button(RESET_WALLS)), rows().contains(shown())]).toEqual([true, true, true, true, false])
  })

  it('a press on the heading’s line opens its rows and a second press closes them; a fold of another part stays as it is', () => {
    const always = document.querySelector<HTMLButtonElement>('[data-settings-part="pointer"] .settings-fold__line')!
    press(always)
    press(line())
    expect([line().getAttribute('aria-expanded'), rows().hidden, always.getAttribute('aria-expanded')]).toEqual(['true', false, 'true'])
    press(line())
    expect([line().getAttribute('aria-expanded'), rows().hidden, always.getAttribute('aria-expanded')]).toEqual(['false', true, 'true'])
  })

  it('a press that opens the rows brings the part into sight by the least scroll; a press that closes them scrolls nothing', () => {
    const intoSight = vi.spyOn(Element.prototype, 'scrollIntoView')
    press(line())
    expect(intoSight.mock.instances).toEqual([part()])
    expect(intoSight).toHaveBeenCalledWith({ block: 'nearest' })
    press(line())
    expect(intoSight).toHaveBeenCalledTimes(1)
  })

  it('closed while one of its rows holds the keyboard, the heading’s line takes the keyboard', () => {
    press(tab('Look'))
    press(line())
    slider().focus()
    expect(document.activeElement).toBe(slider())
    press(line())
    expect(document.activeElement).toBe(line())
  })

  it('the switch is named "Zone walls: shown" and keeps "never" or "always" under the walls’ own key and nothing else; a press and Enter turn it, and neither opens the rows', () => {
    expect([shown().getAttribute('aria-label'), shown().checked]).toEqual(['Zone walls: shown', true])
    press(shown())
    expect([shown().checked, zoneWalls().shown]).toEqual([false, 'never'])
    expect([...kept.items]).toEqual([[KEY, JSON.stringify({ shown: 'never', size: 'large' })]])
    key('Enter', shown())
    expect([shown().checked, zoneWalls().shown]).toEqual([true, 'always'])
    expect([...kept.items]).toEqual([])
    expect([line().getAttribute('aria-expanded'), rows().hidden]).toEqual(['false', true])
  })

  it('opens on the usual walls: shown always, the slider on its third stop of four, which it calls "Large (usual)"', () => {
    expect(shown().checked).toBe(true)
    expect([slider().getAttribute('aria-valuemin'), slider().getAttribute('aria-valuenow'), slider().getAttribute('aria-valuemax')]).toEqual(['0', '2', '3'])
    expect(slider().getAttribute('aria-valuetext')).toBe('Large (usual)')
    expect(sizeSaid()).toBe('Large (usual)')
    expect(hints()).toEqual([])
    expect(picture().dataset.walls).toBe('1')
  })

  it('the arrow keys move the slider a size at a time; each holds at once, is kept, and the picture follows', () => {
    press(line())
    slider().focus()
    key('ArrowLeft')
    expect(sizeSaid()).toBe('Medium')
    expect(zoneWalls().size).toBe('medium')
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ shown: 'always', size: 'medium' })
    expect(picture().dataset.walls).toBe('0.5')
    key('End')
    expect(sizeSaid()).toBe('Extra large')
    expect(picture().dataset.walls).toBe('1.5')
    key('Home')
    expect(sizeSaid()).toBe('Small')
    expect(picture().dataset.walls).toBe('0.25')
  })

  it('never shown: the picture has no wall, the slider is greyed and says why', () => {
    press(shown())
    expect(zoneWalls().shown).toBe('never')
    expect(picture().dataset.walls).toBe('0')
    expect(slider().getAttribute('aria-disabled')).toBe('true')
    expect(hints()).toEqual([WALLS_NOT_SHOWN])
    expect(WALLS_NOT_SHOWN).toBe('The walls are not shown, so a zone is a flat frame.')
  })

  it('while the walls are not shown the slider keeps its size, and the walls have it again once they are shown', () => {
    act(() => chooseZoneWalls('size', 'small'))
    press(shown())
    expect([sizeSaid(), zoneWalls().size, picture().dataset.walls]).toEqual(['Small', 'small', '0'])
    press(shown())
    expect([sizeSaid(), slider().getAttribute('aria-disabled'), picture().dataset.walls]).toEqual(['Small', null, '0.25'])
    expect(hints()).toEqual([])
  })

  it('ends its open fold with one line: what a picture and a film show at the left, the part’s reset at the right', () => {
    const end = rows().lastElementChild!
    expect([...end.children].map((one) => `${one.tagName}: ${one.textContent}`)).toEqual([`P: ${ZONE_WALLS_WHOSE}`, `BUTTON: ${RESET_WALLS}`])
    expect(ZONE_WALLS_WHOSE).toMatch(/^Only a picture or a film of the stage shows the walls as you see them; /)
    expect(part().querySelectorAll('p')).toHaveLength(1)
  })

  it('"Reset the walls" brings the usual walls back and is greyed while they are the usual; the dialog’s reset brings them back too', () => {
    expect(button(RESET_WALLS).getAttribute('aria-disabled')).toBe('true')
    act(() => chooseZoneWalls('size', 'small'))
    expect(button(RESET_WALLS).getAttribute('aria-disabled')).toBeNull()
    press(button(RESET_WALLS))
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
    expect(localStorage.getItem(KEY)).toBeNull()
    act(() => chooseZoneWalls('shown', 'never'))
    press(tab('Look'))
    press(button(RESET))
    expect(zoneWalls()).toEqual(DEFAULT_WALLS)
  })
})

/**
 * What a browser tells the picture, stood in for (this page lays nothing out and paints nothing): a canvas is in
 * sight unless something round it is hidden; a frame comes when the test says so; the 2D context counts each
 * painting. The dialog is opened anew, so that the picture is drawn with them.
 */
function watchThePicture() {
  const sights = new Set<Sight>()
  class Sight {
    private watched: Element | null = null
    private readonly hears: (seen: Array<{ isIntersecting: boolean }>) => void
    constructor(hears: (seen: Array<{ isIntersecting: boolean }>) => void) {
      this.hears = hears
    }
    observe(watched: Element): void {
      this.watched = watched
      sights.add(this)
    }
    disconnect(): void {
      sights.delete(this)
    }
    tell(): void {
      this.hears([{ isIntersecting: !this.watched?.closest('[hidden]') }])
    }
  }
  vi.stubGlobal('IntersectionObserver', Sight)

  const asked: Array<FrameRequestCallback | null> = []
  let drawn = 0
  let clock = performance.now()
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => asked.push(frame))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void (asked[id - 1] = null))

  const paintings = vi.fn()
  const context = { setTransform() {}, clearRect: paintings, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {} }
  // The walls' picture alone is painted on: the pictures of the other parts stay without a canvas, as in every row above.
  const contextOf = function (this: HTMLCanvasElement) {
    return this.matches('.settings__walls') ? context : null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(contextOf as unknown as HTMLCanvasElement['getContext'])

  act(() => useUI.getState().openDialog(null))
  act(() => useUI.getState().openDialog('settings'))
  return {
    paintings: () => paintings.mock.calls.length,
    /** The browser says anew what is in sight, as it does after the page has changed; then the frames asked for by then are drawn, a second on. */
    aFramePasses: (): void => {
      act(() => sights.forEach((sight) => sight.tell()))
      act(() => {
        for (const until = asked.length; drawn < until; drawn++) asked[drawn]?.((clock += 1000))
      })
    },
  }
}

describe('the picture of the walls', () => {
  it('rests while it is not seen: nothing is painted while the part’s rows are closed or another tab shows; in sight it is painted at once and again with every frame', () => {
    const { paintings, aFramePasses } = watchThePicture()
    aFramePasses()
    press(tab('Look'))
    aFramePasses()
    expect(paintings()).toBe(0)

    // In sight: painted as it comes into sight, and once more by the frame that follows.
    press(line())
    aFramePasses()
    expect(paintings()).toBe(2)
    aFramePasses()
    expect(paintings()).toBe(3)

    press(tab('General'))
    aFramePasses()
    aFramePasses()
    expect(paintings()).toBe(3)

    press(tab('Look'))
    aFramePasses()
    expect(paintings()).toBe(5)
    press(line())
    aFramePasses()
    aFramePasses()
    expect(paintings()).toBe(5)
  })
})
