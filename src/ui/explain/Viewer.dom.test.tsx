// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { JPEG, PNG } from '../../model/testing/pictures'
import { inFloatingLayer } from '../kit/focus'
import { closeLarge, showLarge, useShownLarge } from './shownLarge'
import { ExplainViewer } from './Viewer'

/*
 * The one large viewer over the stage, in a DOM without layout: what it shows, where the keyboard is, and the
 * three ways out. How large the picture is drawn is measured in the running app (e2e/explain-rich.spec.ts).
 */


let root: Root
let host: HTMLElement
const dialogs = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"]')]
const large = () => document.querySelector<HTMLImageElement>('[data-testid="explain-large"]')
const key = (name: string) => act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<ExplainViewer />))
})

afterEach(() => {
  act(() => closeLarge())
  act(() => root.unmount())
  host.remove()
})

describe('the one large viewer over the stage', () => {
  it('is not on the page until something is shown large', () => {
    expect(dialogs()).toHaveLength(0)
    expect(large()).toBeNull()
  })

  it('shows the picture under what it shows, with the keyboard on "Close"', () => {
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    expect(dialogs()).toHaveLength(1)
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('The gate')
    expect(large()?.getAttribute('src')).toBe(PNG)
    expect(large()?.getAttribute('alt')).toBe('The gate')
    const close = document.activeElement as HTMLElement
    expect(close.tagName).toBe('BUTTON')
    expect(close.textContent).toContain('Close')
    expect(close.classList.contains('explain-viewer__close')).toBe(true)
    // It is a floating layer of the kit: the card that says what a shape is goes by its own rule while it is open.
    expect(inFloatingLayer(close)).toBe(true)
  })

  it('is headed "Picture" where a picture does not say what it shows', () => {
    act(() => showLarge([{ src: PNG, alt: '' }]))
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('Picture')
  })

  it('Esc closes it, and the key goes no further', () => {
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    let heard = 0
    const onKey = (): void => void (heard += 1)
    window.addEventListener('keydown', onKey)
    key('Escape')
    window.removeEventListener('keydown', onKey)
    expect(dialogs()).toHaveLength(0)
    expect(useShownLarge.getState().shown).toBeNull()
    // Presenting ends on Esc at the window: the viewer's Esc never reaches it.
    expect(heard).toBe(0)
  })

  it('"Close" closes it', () => {
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    act(() => (document.activeElement as HTMLElement).click())
    expect(dialogs()).toHaveLength(0)
  })

  it('a press beside it closes it, a press on the picture does not', () => {
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    const press = (el: Element) => act(() => void el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    press(large()!)
    expect(dialogs()).toHaveLength(1)
    press(document.querySelector('.k-scrim')!)
    expect(dialogs()).toHaveLength(0)
  })

  it('shows one at a time: the next takes the place of the last', () => {
    act(() => showLarge([{ src: PNG, alt: 'The gate' }]))
    act(() => showLarge([{ src: JPEG, alt: 'The review' }]))
    expect(dialogs()).toHaveLength(1)
    expect(document.querySelectorAll('[data-testid="explain-large"]')).toHaveLength(1)
    expect(large()?.getAttribute('src')).toBe(JPEG)
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('The review')
  })
})

describe('the pictures of one explanation in the viewer', () => {
  const TWO = [
    { src: PNG, alt: 'The gate' },
    { src: JPEG, alt: 'The review' },
  ]
  const buttons = () => [...dialogs()[0].querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')]
  const named = (words: string) => buttons().find((button) => button.textContent?.includes(words))

  it('the Right and Left arrows go from one to the next, and the heading says which is shown', () => {
    act(() => showLarge(TWO))
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('The gate (1 of 2)')
    key('ArrowRight')
    expect(large()?.getAttribute('src')).toBe(JPEG)
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('The review (2 of 2)')
    key('ArrowLeft')
    expect(large()?.getAttribute('src')).toBe(PNG)
  })

  it('stays at the last and at the first, and an arrow goes no further than the viewer', () => {
    act(() => showLarge(TWO, 1))
    let heard = 0
    const onKey = (): void => void (heard += 1)
    window.addEventListener('keydown', onKey)
    key('ArrowRight')
    expect(large()?.getAttribute('src')).toBe(JPEG)
    key('ArrowLeft')
    key('ArrowLeft')
    window.removeEventListener('keydown', onKey)
    expect(large()?.getAttribute('src')).toBe(PNG)
    // While presenting the arrows are the clicker's keys at the window: the viewer's never reach it.
    expect(heard).toBe(0)
  })

  it('an arrow with Shift, Alt or Mod held is not the viewer’s', () => {
    act(() => showLarge(TWO))
    act(() => void document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true })))
    expect(large()?.getAttribute('src')).toBe(PNG)
  })

  it('two buttons beside "Close" say the arrows, each greyed where there is no picture that way; the keyboard stays on "Close"', () => {
    act(() => showLarge(TWO))
    expect(buttons().map((button) => button.textContent)).toEqual([expect.stringContaining('Previous picture'), expect.stringContaining('Close'), expect.stringContaining('Next picture')])
    expect(named('Previous picture')?.disabled).toBe(true)
    expect(named('Next picture')?.disabled).toBe(false)
    act(() => named('Next picture')!.click())
    expect(large()?.getAttribute('src')).toBe(JPEG)
    expect(named('Next picture')?.disabled).toBe(true)
    expect(named('Previous picture')?.disabled).toBe(false)
  })

  it('one picture has "Close" alone, and its heading says no number', () => {
    act(() => showLarge(TWO.slice(0, 1)))
    expect(buttons()).toHaveLength(1)
    expect(dialogs()[0].querySelector('h2')?.textContent).toBe('The gate')
  })

  it('nothing is shown for an explanation without a picture', () => {
    act(() => showLarge([]))
    expect(dialogs()).toHaveLength(0)
  })
})
