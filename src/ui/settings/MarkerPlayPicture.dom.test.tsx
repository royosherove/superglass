// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Appears, Marker } from '../../hereMarker/choice'
import { APPEARS_ROW, COLOUR_ROW, MARKER_TITLE, PULSES_ROW, RESET_MARKER, SHAPE_ROW, SIZE_ROW } from '../../hereMarker/words'
import { selectionColor } from '../../model/colors'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { chooseMarker, resetMarker } from './markerChoices'
import { MARKER_SKETCH, markerPlayMs, markerStill } from './markerSketch'
import { FRAME, standInBrowser } from './pictureTestkit'
import type { PictureBrowser } from './pictureTestkit'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The small picture behind the heading "Marker on what is selected": what it says of the choices, when it plays
 * and when it stands still, that it shows no marker and plays nothing while the marker is not shown, and that it
 * rests while nobody sees it. What a browser tells it is stood in for (./pictureTestkit.ts).
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ROWS = [SHAPE_ROW, COLOUR_ROW, PULSES_ROW, SIZE_ROW, APPEARS_ROW]

let page: { host: HTMLDivElement; root: Root }
let browser: PictureBrowser

const part = () => document.querySelector<HTMLElement>(`section[aria-label="${MARKER_TITLE}"]`)!
const picture = () => part().querySelector<HTMLCanvasElement>('canvas.settings__marker-sketch')!
const says = () => [picture().dataset.pulses, picture().dataset.appears, picture().dataset.shown, picture().dataset.plays]
const line = () => part().querySelector<HTMLButtonElement>('.settings__part-head button')!
/** The switch beside the heading: whether the marker shows. */
const shown = () => part().querySelector<HTMLInputElement>('[role="switch"]')!
const row = (name: string) => [...part().querySelectorAll<HTMLElement>('.k-field')].find((one) => one.querySelector('.k-field__label')?.textContent === name)!
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find((one) => one.textContent === name)!
const button = (name: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
const press = (el: HTMLElement): void => act(() => el.click())
/** Whether a painting has a marker on it: its form alone is filled with a hole left out. */
const hasMarker = (painting: string[]): boolean => painting.includes('fill(evenodd)')
/** Whether a painting has a shape with the outline of the selection. */
const hasSelected = (painting: string[]): boolean => painting.includes(`strokeStyle=${selectionColor(useDoc.getState().doc.settings.background)}`)

/** The pointer comes onto something from somewhere, or leaves it for somewhere. */
function pointer(kind: 'pointerover' | 'pointerout', on: Element, other: Element | null = document.body): void {
  act(() => void on.dispatchEvent(new MouseEvent(kind, { bubbles: true, relatedTarget: other })))
}

/** How many frames one play takes, and how many more the way on to the still moment. */
const framesOf = (appears: Appears = 'selecting') => ({ play: markerPlayMs(appears) / FRAME, toStill: (markerPlayMs(appears) * markerStill(appears)) / FRAME })
/** Frames pass until a play that runs once has ended and the picture stands. */
const playEnds = (appears: Appears = 'selecting'): void => browser.framesPass(framesOf(appears).play + framesOf(appears).toStill + 2)

function showRows(): void {
  press(line())
  browser.framesPass(0)
}

/** Settings anew, on the tab "Look". */
function openOnLook(): void {
  act(() => useUI.getState().openDialog(null))
  act(() => useUI.getState().openDialog('settings'))
  press(tab('Look'))
  browser.framesPass(0)
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  browser = standInBrowser('settings__marker-sketch')
  Element.prototype.scrollIntoView ??= () => {}
  countWhatIsInThePageAsOnScreen()
  act(() => resetMarker())
  page = placeInPage()
  act(() => page.root.render(<SettingsDialog />))
  openOnLook()
})

afterEach(() => {
  act(() => useUI.getState().openDialog(null))
  takeOutOfPage(page)
  act(() => resetMarker())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the picture of the marker, behind the heading "Marker on what is selected"', () => {
  it('stands under the five rows and over the line that ends the part; it is as wide as the picture of the card, no stop of Tab, and says nothing to a screen reader', () => {
    const behind = [...picture().parentElement!.children]
    expect(behind.map((one) => one.className)).toEqual(['settings__flag-rows settings__marker-rows', 'settings__marker-sketch', 'settings__part-end'])
    expect([...behind[0].querySelectorAll('.k-field__label')].map((label) => label.textContent)).toEqual(ROWS)
    expect([picture().getAttribute('aria-hidden'), picture().tabIndex, picture().style.width, picture().style.height]).toEqual(['true', -1, '176px', `${MARKER_SKETCH.height}px`])
    expect(part().querySelectorAll('canvas')).toHaveLength(1)
    expect(picture().textContent).toBe('')
  })

  it('rests while the heading is closed: nothing is painted and no frame is asked, whatever is chosen', () => {
    expect(line().getAttribute('aria-expanded')).toBe('false')
    act(() => chooseMarker('pulses', 'showing'))
    browser.framesPass(20)
    expect([browser.paintings, browser.framesAsked()]).toEqual([[], 0])
    expect(says()).toEqual(['showing', 'selecting', 'always', 'no'])
  })

  it('as the rows open nothing moves: it is painted once, a shape selected and the marker standing over it', () => {
    showRows()
    expect(says()).toEqual(['arriving', 'selecting', 'always', 'no'])
    expect([browser.paintings.length, hasMarker(browser.lastPainting()), hasSelected(browser.lastPainting()), browser.framesAsked()]).toEqual([1, true, true, 0])
    browser.framesPass(20)
    expect(browser.paintings).toHaveLength(1)
  })

  it('while the pointer is on one of the five rows it plays again and again: no marker, then the marker; when the pointer leaves, the play runs to its end, goes on to the still moment and stands: no frame is asked any more', () => {
    showRows()
    const still = browser.lastPainting()
    const { play, toStill } = framesOf()
    pointer('pointerover', row(PULSES_ROW))
    expect(says()).toEqual(['arriving', 'selecting', 'always', 'yes'])
    expect([hasMarker(browser.lastPainting()), hasSelected(browser.lastPainting())]).toEqual([false, false])
    browser.framesPass(play * 3)
    expect([says()[3], browser.framesAsked()]).toEqual(['yes', 1])
    // From one row to another the pointer stays on the picture's rows: it plays on, for every row alike.
    for (const [from, to] of [[PULSES_ROW, SHAPE_ROW], [SHAPE_ROW, APPEARS_ROW]]) {
      pointer('pointerout', row(from), row(to))
      pointer('pointerover', row(to), row(from))
      browser.framesPass(play * 2)
      expect(says()[3]).toBe('yes')
      expect(browser.paintings.slice(-play).map(hasMarker)).toContain(true)
      expect(browser.paintings.slice(-play).map(hasMarker)).toContain(false)
    }

    pointer('pointerout', row(APPEARS_ROW))
    browser.framesPass(play * 1.2 + toStill + 2)
    expect([says()[3], browser.framesAsked()]).toEqual(['no', 0])
    expect(browser.lastPainting()).toEqual(still)
    const stood = browser.paintings.length
    browser.framesPass(20)
    expect(browser.paintings).toHaveLength(stood)
  })

  it('plays once when a person lets the key Tab go on a row, and then stands still', () => {
    showRows()
    const list = row(SIZE_ROW).querySelector<HTMLElement>('.k-select')!
    act(() => {
      list.focus()
      list.dispatchEvent(new KeyboardEvent('keyup', { key: 'Tab', bubbles: true }))
    })
    expect(says()[3]).toBe('yes')
    playEnds()
    expect([says()[3], browser.framesAsked()]).toEqual(['no', 0])
  })

  it.each<[keyof Marker, Marker[keyof Marker]]>([['shape', 'pin'], ['colour', '#3b82f6'], ['pulses', 'off'], ['size', 'large'], ['appears', 'going']])('plays once when the choice of %s changes, shows the choice as it stands, and plays once more for the reset of the part', (field, value) => {
    showRows()
    const usual = browser.lastPainting()
    act(() => chooseMarker(field, value))
    expect(says()[3]).toBe('yes')
    const appears = picture().dataset.appears as Appears
    playEnds(appears)
    expect([says()[3], browser.framesAsked()]).toEqual(['no', 0])
    // "Never" stands as "When it arrives" stands: a still picture does not say how the marker pulses.
    expect([browser.lastPainting().join() === usual.join(), hasMarker(browser.lastPainting())]).toEqual([field === 'pulses', true])

    press(button(RESET_MARKER))
    expect(says()).toEqual(['arriving', 'selecting', 'always', 'yes'])
    playEnds()
    expect([says()[3], browser.lastPainting()]).toEqual(['no', usual])
  })

  it('plays once for "Reset this tab to defaults", which brings every choice back', () => {
    showRows()
    act(() => chooseMarker('pulses', 'showing'))
    act(() => chooseMarker('appears', 'going'))
    playEnds('going')
    expect(says()).toEqual(['showing', 'going', 'always', 'no'])
    press(button(RESET))
    expect(says()).toEqual(['arriving', 'selecting', 'always', 'yes'])
    playEnds()
    expect([says()[3], browser.framesAsked()]).toEqual(['no', 0])
  })

  it('while the marker is not shown the picture shows the selected shape with no marker and plays nothing: not at the turn of the switch, not for the pointer on a greyed row, not as the switch is turned on again', () => {
    showRows()
    const still = browser.lastPainting()
    press(shown())
    expect([says(), browser.framesAsked()]).toEqual([['arriving', 'selecting', 'never', 'no'], 0])
    expect([hasMarker(browser.lastPainting()), hasSelected(browser.lastPainting())]).toEqual([false, true])
    const off = browser.paintings.length

    pointer('pointerover', row(PULSES_ROW))
    expect([says()[3], browser.framesAsked()]).toEqual(['no', 0])
    pointer('pointerout', row(PULSES_ROW), row(SIZE_ROW))
    pointer('pointerover', row(SIZE_ROW), row(PULSES_ROW))
    browser.framesPass(20)
    expect([says()[3], browser.paintings.length]).toEqual(['no', off])

    // The pointer still rests on the greyed row as the switch is turned by its key: nothing plays.
    press(shown())
    expect([says(), browser.framesAsked()]).toEqual([['arriving', 'selecting', 'always', 'no'], 0])
    expect(browser.lastPainting()).toEqual(still)
    browser.framesPass(20)
    expect(browser.paintings).toHaveLength(off + 1)
    // A coming to a row plays again now.
    pointer('pointerout', row(SIZE_ROW))
    pointer('pointerover', row(APPEARS_ROW))
    expect(says()[3]).toBe('yes')
  })

  it('where the system asks for less motion it never moves: it shows the still moment and follows a choice at once', () => {
    browser.lessMotion = true
    openOnLook()
    showRows()
    const opened = browser.paintings.length
    const usual = browser.lastPainting()
    for (const name of ROWS) pointer('pointerover', row(name), document.body)
    expect(says()[3]).toBe('no')
    act(() => chooseMarker('size', 'large'))
    expect(says()[3]).toBe('no')
    expect([hasMarker(browser.lastPainting()), browser.lastPainting()]).not.toEqual([true, usual])
    expect(browser.framesAsked()).toBe(0)
    browser.framesPass(20)
    // Painted once for each coming of the pointer and once for the choice: nothing else.
    expect(browser.paintings).toHaveLength(opened + ROWS.length + 1)
  })

  it('rests when the heading closes and while another tab shows; back in sight it is painted with what is chosen', () => {
    showRows()
    pointer('pointerover', row(PULSES_ROW))
    browser.framesPass(5)
    press(line())
    browser.framesPass(0)
    const resting = browser.paintings.length
    expect(browser.framesAsked()).toBe(0)
    act(() => chooseMarker('appears', 'going'))
    browser.framesPass(20)
    expect(browser.paintings).toHaveLength(resting)

    showRows()
    expect([says(), browser.paintings.length, browser.framesAsked()]).toEqual([['arriving', 'going', 'always', 'no'], resting + 1, 0])
    press(tab('General'))
    browser.framesPass(20)
    expect(browser.paintings).toHaveLength(resting + 1)
    press(tab('Look'))
    browser.framesPass(0)
    expect([browser.paintings.length, browser.framesAsked()]).toEqual([resting + 2, 0])
  })

  it('where the page gives no 2D canvas it paints nothing, asks no frame and breaks nothing', () => {
    browser.canvasGiven = false
    showRows()
    pointer('pointerover', row(PULSES_ROW))
    act(() => chooseMarker('size', 'small'))
    browser.framesPass(10)
    expect([says(), browser.paintings, browser.framesAsked()]).toEqual([['arriving', 'selecting', 'always', 'no'], [], 0])
  })
})
