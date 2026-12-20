// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { selectionColor } from '../../model/colors'
import { useUI } from '../../store/uiStore'
import { memoryStorage } from '../../store/testkit'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseGesture, resetGestures } from './choices'
import { chooseScroll, resetScroll } from './scrollChoices'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'
import { SKETCH_CANVAS } from './zoneWallSketch'

/**
 * The small picture under the three rows of "Mouse and track pad": which row and which gesture it shows, when
 * it plays and when it stands still, and that it rests while nobody sees it. What a browser tells it is stood in
 * for: what is in sight, the frames (a tenth of a second each), the 2D canvas that takes each painting down.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }
let lessMotion: boolean
/** Whether the page gives a 2D canvas. */
let canvasGiven: boolean
/** Each painting of the picture: everything that was asked of its canvas, from where a painting begins to the next. */
let paintings: string[][]
let sights: Set<{ tell(): void }>
let asked: Array<FrameRequestCallback | null>
let drawn: number
let clock: number

const picture = () => document.querySelector<HTMLCanvasElement>('canvas.settings__gesture')!
const says = () => [picture().dataset.action, picture().dataset.gesture, picture().dataset.plays]
const row = (at: number) => document.querySelectorAll<HTMLElement>('.settings__row')[at]
const choice = (at: number) => row(at).querySelector<HTMLElement>('.k-select')!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const framesAsked = (): number => asked.slice(drawn).filter(Boolean).length
const lastPainting = () => paintings[paintings.length - 1]

/** The pointer comes onto something from somewhere, or leaves it for somewhere. */
function pointer(kind: 'pointerover' | 'pointerout', on: Element, other: Element | null = document.body): void {
  act(() => void on.dispatchEvent(new MouseEvent(kind, { bubbles: true, relatedTarget: other })))
}

/** A person lets the key Tab go on a row: the keyboard has come there. */
function tabComesTo(at: number): void {
  act(() => {
    choice(at).focus()
    choice(at).dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))
  })
}

/** The browser says anew what is in sight; then time passes, a frame every tenth of a second, for as long as frames are asked. */
function secondsPass(seconds: number): void {
  act(() => sights.forEach((sight) => sight.tell()))
  for (let frame = 0; frame < seconds * 10; frame++) {
    act(() => {
      clock += 100
      for (const until = asked.length; drawn < until; drawn++) asked[drawn]?.(clock)
    })
  }
}

/** The heading of the picture's part: the line of the fold that the picture stands behind. */
const partsLine = () => button('Mouse and track pad')

/** Settings opened anew, and the part of the mouse opened by its heading: the picture stands behind it. */
function openSettings(): void {
  act(() => useUI.getState().openDialog(null))
  act(() => useUI.getState().openDialog('settings'))
  press(partsLine())
  secondsPass(0)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  lessMotion = false
  canvasGiven = true
  vi.stubGlobal('matchMedia', () => ({ matches: lessMotion, addEventListener() {}, removeEventListener() {} }))

  sights = new Set()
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

  asked = []
  drawn = 0
  clock = 1000
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => asked.push(frame))
  vi.stubGlobal('cancelAnimationFrame', (id: number) => void (asked[id - 1] = null))

  paintings = []
  const takesDown = new Proxy({}, {
    get: (_, name: string) => (...given: unknown[]) => {
      if (name === 'setTransform') paintings.push([])
      lastPainting().push(`${name}(${given.join(',')})`)
    },
    set: (_, name: string, value) => {
      lastPainting().push(`${name}=${value}`)
      return true
    },
  })
  // The picture of the gestures alone is painted on: the pictures of the other parts stay without a canvas.
  const contextOf = function (this: HTMLCanvasElement) {
    return canvasGiven && this.matches('.settings__gesture') ? takesDown : null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(contextOf as unknown as HTMLCanvasElement['getContext'])
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetGestures())
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
  openSettings()
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => resetGestures())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture of the gesture that a row of the mouse has', () => {
  it('stands under the three rows, at the left of the line that says what a choice moved; it is no stop of Tab and says nothing to a screen reader', () => {
    const strip = picture().parentElement!
    expect(strip.previousElementSibling?.className).toBe('settings__rows')
    expect([...strip.children].map((one) => one.className)).toEqual(['settings__gesture', 'settings__moved'])
    expect([picture().getAttribute('aria-hidden'), picture().tabIndex, picture().style.width, picture().style.height]).toEqual(['true', -1, '176px', '72px'])
  })

  it('as its part opens it shows the pan with its gesture, painted once, and nothing moves: no play runs and no frame is asked', () => {
    expect(says()).toEqual(['pan', 'drag', 'no'])
    expect(paintings).toHaveLength(1)
    expect(framesAsked()).toBe(0)
    secondsPass(2)
    expect(paintings).toHaveLength(1)
  })

  it('while the pointer is on a row it plays that row’s gesture again and again; when the pointer leaves, the play runs to its end, goes on to the still moment and stands: no frame is asked any more', () => {
    const still = lastPainting()
    pointer('pointerover', choice(0))
    expect(says()).toEqual(['pan', 'drag', 'yes'])
    secondsPass(9)
    expect(says()).toEqual(['pan', 'drag', 'yes'])
    expect(framesAsked()).toBe(1)
    expect(lastPainting()).not.toEqual(still)

    pointer('pointerout', choice(0))
    secondsPass(1)
    expect(says()).toEqual(['pan', 'drag', 'yes'])
    secondsPass(5)
    expect(says()).toEqual(['pan', 'drag', 'no'])
    expect(framesAsked()).toBe(0)
    expect(lastPainting()).toEqual(still)
    const stood = paintings.length
    secondsPass(2)
    expect(paintings).toHaveLength(stood)
  })

  it('shows the row that lies under the pointer, with the gesture that the row has', () => {
    pointer('pointerover', row(1).querySelector('.k-field__label')!)
    expect(says()).toEqual(['orbit', 'rightDrag', 'yes'])
    // From the row's name to its choice the pointer stays on the row: the play goes on and does not begin anew.
    const began = paintings.length
    secondsPass(1)
    pointer('pointerout', row(1).querySelector('.k-field__label')!, choice(1))
    pointer('pointerover', choice(1), row(1).querySelector('.k-field__label')!)
    secondsPass(1)
    expect(paintings.length - began).toBe(20)
    pointer('pointerout', choice(1), choice(2))
    pointer('pointerover', choice(2), choice(1))
    expect(says()).toEqual(['box', 'modDrag', 'yes'])
    expect(lastPainting().some((asked) => asked.startsWith('fillText(Ctrl'))).toBe(true)
  })

  it('a pointer that leaves a row and is back on it before the page has drawn again is still on the row: the play goes on again and again', () => {
    pointer('pointerover', choice(0))
    act(() => {
      choice(0).dispatchEvent(new MouseEvent('pointerout', { bubbles: true, relatedTarget: document.body }))
      choice(0).dispatchEvent(new MouseEvent('pointerover', { bubbles: true, relatedTarget: document.body }))
    })
    secondsPass(9)
    expect(says()).toEqual(['pan', 'drag', 'yes'])
  })

  it('plays once when a person lets the key Tab go on a row, and then stands still', () => {
    tabComesTo(1)
    expect(says()).toEqual(['orbit', 'rightDrag', 'yes'])
    secondsPass(5)
    expect(says()).toEqual(['orbit', 'rightDrag', 'no'])
    expect(framesAsked()).toBe(0)
    // Another key that is let go on a row is no coming to it.
    act(() => void choice(2).dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true })))
    expect(says()).toEqual(['orbit', 'rightDrag', 'no'])
  })

  it('plays the new gesture once when the gesture of the row that it shows changes: by a pick in its list, by a swap that another row made, by "Reset this tab to defaults"', () => {
    press(choice(0))
    press([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((one) => one.textContent === 'Right-drag (now: Rotate the 3D view)')!)
    expect(says()).toEqual(['pan', 'rightDrag', 'yes'])
    secondsPass(5)
    expect(says()).toEqual(['pan', 'rightDrag', 'no'])

    act(() => void chooseGesture('orbit', 'rightDrag'))
    expect(says()).toEqual(['pan', 'drag', 'yes'])
    secondsPass(5)
    act(() => void chooseGesture('box', 'drag'))
    expect(says()).toEqual(['pan', 'modDrag', 'yes'])
    secondsPass(5)
    expect(framesAsked()).toBe(0)

    press(button(RESET))
    expect(says()).toEqual(['pan', 'drag', 'yes'])
  })

  it('where the system asks for less motion it never moves: it shows the still moment of the row in hand and follows the row and a choice at once', () => {
    const still = lastPainting()
    lessMotion = true
    openSettings()
    expect(lastPainting()).toEqual(still)
    pointer('pointerover', choice(1))
    expect(says()).toEqual(['orbit', 'rightDrag', 'no'])
    tabComesTo(2)
    expect(says()).toEqual(['box', 'modDrag', 'no'])
    act(() => void chooseGesture('box', 'drag'))
    expect(says()).toEqual(['box', 'drag', 'no'])
    expect(framesAsked()).toBe(0)
    secondsPass(2)
    // Painted as it opens and once for each of the three: nothing else.
    expect(paintings).toHaveLength(5)
  })

  it('rests while its part is closed: nothing is painted and no frame is asked; opened again it is painted with the row and the gesture in use', () => {
    pointer('pointerover', choice(1))
    secondsPass(1)
    press(partsLine())
    secondsPass(0)
    const resting = paintings.length
    expect(framesAsked()).toBe(0)
    act(() => void chooseGesture('orbit', 'drag'))
    secondsPass(2)
    expect(paintings).toHaveLength(resting)

    press(partsLine())
    secondsPass(0)
    expect(says()).toEqual(['orbit', 'drag', 'no'])
    expect(paintings).toHaveLength(resting + 1)
    expect(framesAsked()).toBe(0)
  })

  it('rests while another tab shows: nothing is painted and no frame is asked; back in sight it is painted with the row and the gesture in use', () => {
    pointer('pointerover', choice(1))
    secondsPass(1)
    press(tab('Look'))
    secondsPass(0)
    const resting = paintings.length
    expect(framesAsked()).toBe(0)
    act(() => void chooseGesture('orbit', 'drag'))
    secondsPass(2)
    expect(paintings).toHaveLength(resting)

    press(tab('General'))
    secondsPass(0)
    expect(says()).toEqual(['orbit', 'drag', 'no'])
    expect(paintings).toHaveLength(resting + 1)
    expect(framesAsked()).toBe(0)
  })

  it('where the page gives no 2D canvas it paints nothing, asks no frame and breaks nothing', () => {
    canvasGiven = false
    openSettings()
    paintings = []
    pointer('pointerover', choice(1))
    tabComesTo(2)
    secondsPass(1)
    expect(says()).toEqual(['box', 'modDrag', 'no'])
    expect(paintings).toEqual([])
    expect(framesAsked()).toBe(0)
  })
})

describe('the picture of what scrolling does, for the row "Scrolling on the diagram"', () => {
  const scrollRow = () => [...document.querySelectorAll<HTMLElement>('.k-field__label')].find((one) => one.textContent === 'Scrolling on the diagram')!.closest<HTMLElement>('.settings__flag-row')!
  const scrollChoice = () => scrollRow().querySelector<HTMLElement>('.k-select')!
  const pick = (name: string): void => {
    press(scrollChoice())
    press([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((one) => one.textContent === name)!)
  }
  afterEach(() => act(() => resetScroll()))

  it('is the same picture at the same place: one canvas under the three rows, and the row of scrolling after it', () => {
    expect(document.querySelectorAll('canvas.settings__gesture')).toHaveLength(1)
    expect(picture().parentElement!.nextElementSibling).toBe(scrollRow())
    expect([picture().style.width, picture().style.height]).toEqual(['176px', '72px'])
  })

  it('while the pointer is on the row, on its name, its list or the line under it, it plays what a scroll does as chosen, again and again; when the pointer leaves, the play ends at the still moment and no frame is asked', () => {
    pointer('pointerover', scrollRow().querySelector('.k-field__label')!)
    expect(says()).toEqual(['scroll', 'zoom', 'yes'])
    const began = paintings.length
    secondsPass(1)
    pointer('pointerout', scrollRow().querySelector('.k-field__label')!, scrollChoice())
    pointer('pointerover', scrollChoice(), scrollRow().querySelector('.k-field__label')!)
    pointer('pointerout', scrollChoice(), scrollRow().querySelector('.k-field__hint')!)
    pointer('pointerover', scrollRow().querySelector('.k-field__hint')!, scrollChoice())
    secondsPass(1)
    expect(paintings.length - began).toBe(20)
    secondsPass(9)
    expect(says()).toEqual(['scroll', 'zoom', 'yes'])

    pointer('pointerout', scrollRow().querySelector('.k-field__hint')!)
    secondsPass(6)
    expect(says()).toEqual(['scroll', 'zoom', 'no'])
    expect(framesAsked()).toBe(0)
    const stood = paintings.length
    secondsPass(2)
    expect(paintings).toHaveLength(stood)
    // One of the three rows above shows that row again.
    pointer('pointerover', choice(0))
    expect(says()).toEqual(['pan', 'drag', 'yes'])
  })

  it('plays once when a person lets the key Tab go on its list, and then stands still', () => {
    act(() => {
      scrollChoice().focus()
      scrollChoice().dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))
    })
    expect(says()).toEqual(['scroll', 'zoom', 'yes'])
    secondsPass(5)
    expect(says()).toEqual(['scroll', 'zoom', 'no'])
    expect(framesAsked()).toBe(0)
  })

  it('plays the new choice once when the choice of the row changes while it shows that row: by a pick in its list and by "Reset this tab to defaults"; a choice made while it shows another row moves nothing', () => {
    act(() => chooseScroll('pan'))
    expect(says()).toEqual(['pan', 'drag', 'no'])
    act(() => resetScroll())

    pointer('pointerover', scrollChoice())
    pointer('pointerout', scrollChoice())
    secondsPass(6)
    pick('Pans, as on a track pad')
    expect(says()).toEqual(['scroll', 'pan', 'yes'])
    secondsPass(5)
    expect(says()).toEqual(['scroll', 'pan', 'no'])
    pick('Mouse zooms, track pad pans')
    expect(says()).toEqual(['scroll', 'byDevice', 'yes'])
    // Two halves: twice the time of one row.
    secondsPass(5)
    expect(says()).toEqual(['scroll', 'byDevice', 'yes'])
    secondsPass(3)
    expect(says()).toEqual(['scroll', 'byDevice', 'no'])
    expect(framesAsked()).toBe(0)

    press(button(RESET))
    expect(says()).toEqual(['scroll', 'zoom', 'yes'])
  })

  it('lights the wheel of the mouse at its still moment and holds no button and no key; a row of the three above keeps the wheel dark', () => {
    /** The colour that the wheel was filled with, and how many rounded outlines the painting has: a button that is held and a key are one each. */
    const wheelAndRounded = () => {
      const wheel = lastPainting().findIndex((asked) => asked.startsWith('roundRect(146.5,'))
      return [lastPainting().slice(0, wheel).findLast((asked) => asked.startsWith('fillStyle=')), lastPainting().filter((asked) => asked.startsWith('roundRect(')).length]
    }
    lessMotion = true
    openSettings()
    // The pan at its still moment: the left button lit, the body, the wheel.
    expect(wheelAndRounded()).toEqual([`fillStyle=${SKETCH_CANVAS}`, 3])
    pointer('pointerover', scrollChoice())
    expect(says()).toEqual(['scroll', 'zoom', 'no'])
    expect(wheelAndRounded()).toEqual([`fillStyle=${selectionColor(SKETCH_CANVAS)}`, 2])
    expect(lastPainting().some((asked) => asked.startsWith('fillText('))).toBe(false)
    act(() => chooseScroll('pan'))
    expect(wheelAndRounded()).toEqual([`fillStyle=${selectionColor(SKETCH_CANVAS)}`, 2])
  })

  it('where the system asks for less motion it shows the still moment of the row and follows a choice at once', () => {
    lessMotion = true
    openSettings()
    const opened = paintings.length
    pointer('pointerover', scrollChoice())
    expect(says()).toEqual(['scroll', 'zoom', 'no'])
    act(() => chooseScroll('byDevice'))
    expect(says()).toEqual(['scroll', 'byDevice', 'no'])
    expect(framesAsked()).toBe(0)
    secondsPass(2)
    expect(paintings).toHaveLength(opened + 2)
  })
})
