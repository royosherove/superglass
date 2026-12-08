// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chordTokens } from '../../commands/registry'
import { Kbd } from './Kbd'

/**
 * An arrow key's cap shows a DRAWN arrow. A text font draws "←" as low as its hyphen (7 by 4 px of ink in the
 * cap's font at one to one, measured in the running app, where a letter is 8 px tall), and the caps of "Back"
 * and "Next" on the presenting line, of every menu and of the shortcut sheet are read from across a room. The
 * key's own character stays in the cap, taking no room, for whoever reads the text: a screen reader, a test
 * that reads a cap's words, a copy. The sheet's half is held by src/styles/keyCaps.css.test.ts.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const capsOf = (chord: string): HTMLElement[] => {
  act(() => root.render(<Kbd chord={chord} />))
  return [...host.querySelectorAll<HTMLElement>('.k-kbd__key')]
}

describe('the cap of an arrow key', () => {
  it.each(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])('draws %s and keeps its character for whoever reads the text', (key) => {
    const [cap] = capsOf(key)
    const drawn = cap.querySelector('svg.k-kbd__arrow')
    expect(drawn, 'the arrow is drawn').not.toBeNull()
    expect(drawn?.getAttribute('aria-hidden')).toBe('true')
    expect(drawn?.querySelector('path')?.getAttribute('d')).toBeTruthy()
    expect(cap.textContent).toBe(chordTokens(key)[0])
    expect(cap.querySelector('.k-kbd__char')?.textContent).toBe(chordTokens(key)[0])
  })

  it('draws four different arrows', () => {
    const paths = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((key) => capsOf(key)[0].querySelector('path')?.getAttribute('d'))
    expect(new Set(paths).size).toBe(4)
  })

  it('draws the arrow of a chord and leaves its other caps as words', () => {
    const caps = capsOf('Alt+ArrowLeft')
    expect(caps.map((cap) => cap.textContent)).toEqual(chordTokens('Alt+ArrowLeft'))
    expect(caps.map((cap) => cap.querySelector('svg') !== null)).toEqual([false, true])
  })

  it('draws each arrow of a cap that lists the four, as the shortcut sheet folds them, and the cap’s text is what it was', () => {
    act(() => root.render(<Kbd chord="Shift+← → ↑ ↓" />))
    const cap = [...host.querySelectorAll<HTMLElement>('.k-kbd__key')].at(-1)!
    expect(cap.textContent).toBe('← → ↑ ↓')
    expect(cap.querySelectorAll('svg.k-kbd__arrow')).toHaveLength(4)
    expect([...cap.querySelectorAll('.k-kbd__char')].map((char) => char.textContent)).toEqual(['←', '→', '↑', '↓'])
  })

  it.each(['V', 'Escape', 'Enter', 'Mod+K', 'Shift+7'])('draws nothing on the caps of %s: their words are their caps', (chord) => {
    const caps = capsOf(chord)
    expect(caps.map((cap) => cap.textContent)).toEqual(chordTokens(chord))
    expect(caps.some((cap) => cap.querySelector('svg') !== null)).toBe(false)
  })
})
