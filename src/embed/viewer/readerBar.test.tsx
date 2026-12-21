// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUI } from '../../store/uiStore'
import { SENTENCES } from '../loader/viewerSentences'
import { ReaderBar } from './readerBar'
import { TOUCH_STANDS } from './readerBarShows'
import { BAR_NAME } from './readerBarWords'
import { StageBoundary } from './stageBoundary'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root

/** The bar drawn in a page, beside whatever stands for the stage. */
function drawn(stage: React.ReactNode = <p>A drawing.</p>): void {
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() =>
    root.render(
      <StageBoundary why={() => 'no diagram'} failed={() => {}}>
        {stage}
        <ReaderBar />
      </StageBoundary>,
    ),
  )
}

const bar = () => document.querySelector<HTMLElement>('[role="toolbar"]')
const controls = () => [...document.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')]
const stands = () => bar()?.style.opacity === '1'
/** What stands in the frame beside the stage, by its role. */
const beside = () => [...(bar()?.parentElement?.children ?? [])].map((part) => part.getAttribute('role'))
/** A wheel turned in the frame with no key held, and whether its default was refused by the time it left the frame. */
function wheelRefused(): boolean {
  const wheel = new Event('wheel', { bubbles: true, cancelable: true })
  act(() => void document.body.dispatchEvent(wheel))
  return wheel.defaultPrevented
}

/** The frame hears a thing of its reader: on its root, or on its window where `at` says so. */
function heard(kind: string, more: object = {}, at: EventTarget = document.documentElement): void {
  act(() => void at.dispatchEvent(Object.assign(new Event(kind, { bubbles: true, cancelable: true }), more)))
}
/** A finger comes down on the frame. */
const touched = () => heard('pointerdown', { pointerType: 'touch' }, window)
const keyDown = (typed: string, code: string) => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: typed, code, cancelable: true })))

beforeEach(() => {
  vi.useFakeTimers()
  useUI.getState().setViewMode('2d')
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

describe('the bar of a reader over an embedded diagram', () => {
  it('is a toolbar with a name and five controls, each named by what it does, with its key in its hint', () => {
    drawn()
    expect([bar()?.getAttribute('aria-label'), controls().map((control) => control.textContent)]).toEqual([BAR_NAME, ['2D', '3D', 'Fit', '−', '+']])
    expect(controls().map((control) => [control.getAttribute('aria-label'), control.title, control.getAttribute('aria-keyshortcuts')])).toEqual([
      ['2D view', '2D view (2)', '2'],
      ['3D view', '3D view (3)', '3'],
      ['Fit the diagram', 'Fit the diagram (1)', '1'],
      ['Zoom out', 'Zoom out (-)', '-'],
      ['Zoom in', 'Zoom in (=)', '= Shift+='],
    ])
  })

  it('is not drawn and meets no press until the pointer is over the frame, and goes when the pointer leaves', () => {
    drawn()
    const before = [stands(), bar()?.style.pointerEvents]
    heard('pointerenter')
    const over = [stands(), bar()?.style.pointerEvents]
    heard('pointerleave')
    expect([before, over, stands()]).toEqual([[false, 'none'], [true, 'auto'], false])
  })

  it('stands for a pointer that was over the frame before the bar was, at its first move', () => {
    drawn()
    heard('pointermove')
    expect(stands()).toBe(true)
  })

  it.each([
    ['the keyboard', true],
    ['a press', false],
  ])('a control that %s gave the focus holds the bar: %s; and the bar goes when the focus leaves it', (_, ringed) => {
    drawn()
    // The browser says which focus it shows with a ring; these rows say it in its place.
    vi.spyOn(Element.prototype, 'matches').mockImplementation((asked) => asked === ':focus-visible' && ringed)
    act(() => controls()[0].focus())
    const held = stands()
    act(() => controls()[0].blur())
    expect([held, stands()]).toEqual([ringed, false])
  })

  it('in a browser that does not know which focus it shows with a ring, any focus on a control holds the bar', () => {
    drawn()
    vi.spyOn(Element.prototype, 'matches').mockImplementation(() => {
      throw new SyntaxError('The selector is not known.')
    })
    act(() => controls()[0].focus())
    expect(stands()).toBe(true)
  })

  it('stands after a touch for a while and no longer; the pointer that a touch brings is no pointer over the frame', () => {
    drawn()
    heard('pointerenter', { pointerType: 'touch' })
    const entered = stands()
    heard('pointerdown', { pointerType: 'touch' }, window)
    act(() => void vi.advanceTimersByTime(TOUCH_STANDS - 1))
    const touched = stands()
    act(() => void vi.advanceTimersByTime(1))
    expect([entered, touched, stands()]).toEqual([false, true, false])
  })

  it('the touch that brings the bar presses no control: its press on 3D leaves the view as it was, and the press of the next touch turns it', () => {
    drawn()
    touched()
    act(() => controls()[1].click())
    const first = [stands(), useUI.getState().viewMode]
    touched()
    act(() => controls()[1].click())
    expect([first, useUI.getState().viewMode]).toEqual([[true, '2d'], '3d'])
  })

  it('one press is let go and no more: the press that follows it without a touch, as a key on a control makes it, is taken', () => {
    drawn()
    touched()
    act(() => controls()[1].click())
    act(() => controls()[1].click())
    expect(useUI.getState().viewMode).toBe('3d')
  })

  it.each([
    ['a mouse that comes over the frame', () => heard('pointermove')],
    ['a control that the keyboard gave the focus', () => act(() => controls()[2].focus())],
    ['the rest of the bar', () => act(() => void vi.advanceTimersByTime(TOUCH_STANDS))],
  ])('after the touch that brought the bar and %s, a press on a control is taken', (_, then) => {
    drawn()
    touched()
    then()
    act(() => controls()[1].click())
    expect(useUI.getState().viewMode).toBe('3d')
  })

  it('says which view is in use to a screen reader, and a press on 3D and on 2D turns it', () => {
    drawn()
    const pressed = () => controls().map((control) => control.getAttribute('aria-pressed'))
    const first = pressed()
    act(() => controls()[1].click())
    const turned = [useUI.getState().viewMode, pressed()]
    act(() => controls()[0].click())
    expect([first, turned, useUI.getState().viewMode]).toEqual([['true', 'false', null, null, null], ['3d', ['false', 'true', null, null, null]], '2d'])
  })

  it('hears its keys at the window of the frame, and takes them from the browser', () => {
    drawn()
    const pressed = new KeyboardEvent('keydown', { key: '3', code: 'Digit3', cancelable: true })
    const other = new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', cancelable: true })
    act(() => void window.dispatchEvent(pressed))
    act(() => void window.dispatchEvent(other))
    expect([useUI.getState().viewMode, pressed.defaultPrevented, other.defaultPrevented]).toEqual(['3d', true, false])
  })

  it('leaves Space and the keys that scroll a page to the browser, and listens to no other word of a key than its coming down', () => {
    const listened = vi.spyOn(window, 'addEventListener')
    drawn()
    const words = listened.mock.calls.map(([word]) => word).filter((word) => word.startsWith('key'))
    const left = [' ', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown', 'ArrowUp'].map((typed) => {
      const pressed = new KeyboardEvent('keydown', { key: typed, code: typed === ' ' ? 'Space' : typed, cancelable: true })
      act(() => void window.dispatchEvent(pressed))
      return pressed.defaultPrevented
    })
    expect([words, left, useUI.getState().viewMode]).toEqual([['keydown'], [false, false, false, false, false, false, false], '2d'])
  })

  it('keeps the page from scrolling under a plain wheel for as long as it stands, and says nothing at any wheel: the bar stands alone', () => {
    drawn()
    const refused = [wheelRefused(), wheelRefused()]
    expect([refused, beside()]).toEqual([[true, true], ['toolbar']])
  })

  it('goes with a stage that throws: the sentence stands alone, a wheel is left to the page and a key turns nothing', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    drawn(<Throws />)
    const refused = wheelRefused()
    keyDown('3', 'Digit3')
    expect([document.body.textContent, bar(), refused, useUI.getState().viewMode]).toEqual([SENTENCES['no diagram'], null, false, '2d'])
  })
})

function Throws(): never {
  throw new Error('The stage threw.')
}
