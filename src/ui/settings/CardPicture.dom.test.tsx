// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { CARD_STAYS } from '../whatIs/staysFor'
import type { CardStay } from '../whatIs/staysFor'
import { chooseCardAppears, resetCardAppears } from './cardAppearsChoices'
import { cardPlayMs, cardStill } from './cardSketch'
import { chooseCardStay, resetCardStay } from './cardStayChoices'
import { CARD_APPEARS_ROW, CARD_STAY_ROW, CARD_STAY_TITLE } from './CardStayPart'
import { OPEN_CARD_STAY, settingsCommands } from './commands'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The small picture behind the heading "Card of a shape": what it says of the two choices, when it plays and when
 * it stands still, and that it rests while nobody sees it. What a browser tells it is stood in for: what is in
 * sight, the frames (a tenth of a second each), the 2D canvas that takes each painting down.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** A frame of the stand-in, in milliseconds. */
const FRAME = 100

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

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${CARD_STAY_TITLE}"]`)!
const picture = () => part().querySelector<HTMLCanvasElement>('canvas.settings__card-sketch')!
const says = () => [picture().dataset.stays, picture().dataset.appears, picture().dataset.plays]
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
const row = (name: string) => [...part().querySelectorAll<HTMLElement>('.k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === name)!
const choice = (name: string) => row(name).querySelector<HTMLElement>('.k-select')!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
const framesAsked = (): number => asked.slice(drawn).filter(Boolean).length
const lastPainting = () => paintings[paintings.length - 1]
/** Whether a painting has the plate of a card on it. */
const hasCard = (painting: string[]): boolean => painting.some((one) => one.startsWith('roundRect('))

/** The pointer comes onto something from somewhere, or leaves it for somewhere. */
function pointer(kind: 'pointerover' | 'pointerout', on: Element, other: Element | null = document.body): void {
  act(() => void on.dispatchEvent(new MouseEvent(kind, { bubbles: true, relatedTarget: other })))
}

/** The browser says anew what is in sight; then frames pass, a tenth of a second each, for as long as frames are asked. */
function framesPass(frames: number): void {
  act(() => sights.forEach((sight) => sight.tell()))
  for (let frame = 0; frame < frames; frame++) {
    act(() => {
      clock += FRAME
      for (const until = asked.length; drawn < until; drawn++) asked[drawn]?.(clock)
    })
  }
}

/** How many frames one play of a time takes, and how many more the way on to the still moment. */
const framesOf = (stay: CardStay) => ({ play: cardPlayMs(stay) / FRAME, toStill: (cardPlayMs(stay) * cardStill(stay)) / FRAME })

function showRows(): void {
  press(line())
  framesPass(0)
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
  // The picture of the card alone is painted on: the pictures of the other parts stay without a canvas.
  const contextOf = function (this: HTMLCanvasElement) {
    return canvasGiven && this.matches('.settings__card-sketch') ? takesDown : null
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(contextOf as unknown as HTMLCanvasElement['getContext'])
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => {
    resetCardStay()
    resetCardAppears()
  })
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
  act(() => useUI.getState().openDialog('settings'))
  framesPass(0)
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => useUI.getState().openDialog(null))
  act(() => {
    resetCardStay()
    resetCardAppears()
  })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture of the card of a shape, behind the heading "Card of a shape"', () => {
  it('stands under the two rows, at the left; it is as large as the picture of the gestures, no stop of Tab, and says nothing to a screen reader', () => {
    const under = [...picture().parentElement!.querySelectorAll('.settings__flag-row, canvas')]
    expect(under.map((one) => one.querySelector('.k-field__label')?.textContent ?? one.className)).toEqual([CARD_STAY_ROW, CARD_APPEARS_ROW, 'settings__card-sketch'])
    expect([picture().getAttribute('aria-hidden'), picture().tabIndex, picture().style.width, picture().style.height]).toEqual(['true', -1, '176px', '72px'])
    expect(part().querySelectorAll('canvas')).toHaveLength(1)
  })

  it('rests while the heading is closed: nothing is painted and no frame is asked, whatever is chosen', () => {
    expect(line().getAttribute('aria-expanded')).toBe('false')
    act(() => chooseCardStay('five'))
    framesPass(20)
    expect([paintings, framesAsked()]).toEqual([[], 0])
    expect(says()).toEqual(['five', 'corner', 'no'])
  })

  it('as the rows open nothing moves: it is painted once, the pointer just off the shape and the card standing; by a press on the heading and by the command that opens Settings at this part alike', () => {
    showRows()
    expect(says()).toEqual(['one', 'corner', 'no'])
    expect([paintings.length, hasCard(lastPainting()), framesAsked()]).toEqual([1, true, 0])
    framesPass(20)
    expect(paintings).toHaveLength(1)
    const still = lastPainting()

    act(() => useUI.getState().openDialog(null))
    act(() => void settingsCommands().find((command) => command.id === OPEN_CARD_STAY)!.run())
    framesPass(20)
    expect(line().getAttribute('aria-expanded')).toBe('true')
    expect([says(), paintings.length, framesAsked()]).toEqual([['one', 'corner', 'no'], 2, 0])
    expect(lastPainting()).toEqual(still)
  })

  it('while the pointer is on one of the two rows it plays again and again: the card comes, stays and is gone; when the pointer leaves, the play runs to its end, goes on to the still moment and stands: no frame is asked any more', () => {
    showRows()
    const still = lastPainting()
    const { play, toStill } = framesOf('one')
    pointer('pointerover', choice(CARD_STAY_ROW))
    expect(says()).toEqual(['one', 'corner', 'yes'])
    expect(hasCard(lastPainting())).toBe(false)
    framesPass(play * 3)
    expect([says(), framesAsked()]).toEqual([['one', 'corner', 'yes'], 1])
    // From the one row to the other the pointer stays on the picture's rows: the play goes on.
    pointer('pointerout', choice(CARD_STAY_ROW), choice(CARD_APPEARS_ROW))
    pointer('pointerover', choice(CARD_APPEARS_ROW), choice(CARD_STAY_ROW))
    framesPass(play * 2)
    expect(says()).toEqual(['one', 'corner', 'yes'])
    expect(paintings.slice(-play).map(hasCard)).toContain(true)
    expect(paintings.slice(-play).map(hasCard)).toContain(false)

    pointer('pointerout', choice(CARD_APPEARS_ROW))
    framesPass(play * 1.2 + toStill + 2)
    expect([says(), framesAsked()]).toEqual([['one', 'corner', 'no'], 0])
    expect(lastPainting()).toEqual(still)
    const stood = paintings.length
    framesPass(20)
    expect(paintings).toHaveLength(stood)
  })

  it('plays once when a person lets the key Tab go on a row, and then stands still', () => {
    showRows()
    act(() => {
      choice(CARD_APPEARS_ROW).focus()
      choice(CARD_APPEARS_ROW).dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))
    })
    expect(says()).toEqual(['one', 'corner', 'yes'])
    framesPass(framesOf('one').play + framesOf('one').toStill + 2)
    expect([says(), framesAsked()]).toEqual([['one', 'corner', 'no'], 0])
  })

  it.each(CARD_STAYS.filter(({ ms }) => ms !== null).map(({ value, ms }) => [value, ms] as [CardStay, number]))('a choice of %s plays once, and the card stays for %i milliseconds by the clock, counted from when the pointer left the shape', (stay, ms) => {
    showRows()
    act(() => chooseCardStay(stay === 'one' ? 'two' : 'one'))
    framesPass(200)
    const began = paintings.length
    act(() => chooseCardStay(stay))
    expect(says()).toEqual([stay, 'corner', 'yes'])
    const { play, toStill } = framesOf(stay)
    framesPass(play - 1)
    expect(says()).toEqual([stay, 'corner', 'yes'])
    // The first painting is the beginning and the first frame paints it again; from then one painting a frame. The pointer has left the shape at the still moment.
    const withCard = paintings.slice(began, began + play).map(hasCard)
    const [left, gone] = [toStill + 1, withCard.lastIndexOf(true) + 1]
    expect(withCard[left]).toBe(true)
    expect((gone - left) * FRAME).toBe(ms)
    framesPass(toStill + 3)
    expect([says(), framesAsked()]).toEqual([[stay, 'corner', 'no'], 0])
  })

  it('plays once when the place changes and once for "Reset this tab to defaults", which brings both back', () => {
    showRows()
    press(choice(CARD_APPEARS_ROW))
    press([...document.querySelectorAll<HTMLElement>('[role="option"]')].find((one) => one.textContent === 'Beside the shape')!)
    expect(says()).toEqual(['one', 'beside', 'yes'])
    framesPass(framesOf('one').play + framesOf('one').toStill + 2)
    expect([says(), framesAsked()]).toEqual([['one', 'beside', 'no'], 0])
    const beside = lastPainting()

    act(() => chooseCardStay('untilMovedOn'))
    expect(says()).toEqual(['untilMovedOn', 'beside', 'yes'])
    framesPass(framesOf('untilMovedOn').play + framesOf('untilMovedOn').toStill + 2)
    expect([says(), framesAsked()]).toEqual([['untilMovedOn', 'beside', 'no'], 0])
    // The still moment does not say the time: it is the same for every time.
    expect(lastPainting()).toEqual(beside)

    press(button(RESET))
    expect(says()).toEqual(['one', 'corner', 'yes'])
    framesPass(framesOf('one').play + framesOf('one').toStill + 2)
    expect(lastPainting()).not.toEqual(beside)
  })

  it('where the system asks for less motion it never moves: it shows the still moment and follows a choice at once', () => {
    lessMotion = true
    act(() => useUI.getState().openDialog(null))
    act(() => useUI.getState().openDialog('settings'))
    showRows()
    const opened = paintings.length
    const corner = lastPainting()
    pointer('pointerover', choice(CARD_STAY_ROW))
    expect(says()).toEqual(['one', 'corner', 'no'])
    act(() => chooseCardAppears('beside'))
    expect(says()).toEqual(['one', 'beside', 'no'])
    expect([hasCard(lastPainting()), lastPainting()]).not.toEqual([true, corner])
    expect(framesAsked()).toBe(0)
    framesPass(20)
    // Painted once for the coming of the pointer and once for the choice: nothing else.
    expect(paintings).toHaveLength(opened + 2)
  })

  it('rests when the heading closes and while another tab shows; back in sight it is painted with what is chosen', () => {
    showRows()
    pointer('pointerover', choice(CARD_STAY_ROW))
    framesPass(5)
    press(line())
    framesPass(0)
    const resting = paintings.length
    expect(framesAsked()).toBe(0)
    act(() => chooseCardAppears('beside'))
    framesPass(20)
    expect(paintings).toHaveLength(resting)

    showRows()
    expect([says(), paintings.length, framesAsked()]).toEqual([['one', 'beside', 'no'], resting + 1, 0])
    press(tab('Look'))
    framesPass(20)
    expect(paintings).toHaveLength(resting + 1)
    press(tab('General'))
    framesPass(0)
    expect([paintings.length, framesAsked()]).toEqual([resting + 2, 0])
  })

  it('where the page gives no 2D canvas it paints nothing, asks no frame and breaks nothing', () => {
    canvasGiven = false
    showRows()
    pointer('pointerover', choice(CARD_STAY_ROW))
    act(() => chooseCardStay('half'))
    framesPass(10)
    expect([says(), paintings, framesAsked()]).toEqual([['half', 'corner', 'no'], [], 0])
  })
})
