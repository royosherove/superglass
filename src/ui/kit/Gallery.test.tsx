// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canonicalChord, chordTokens, IS_MAC } from '../../commands/registry'
import { ariaKeyShortcut } from './chord'
import Gallery from './Gallery'

/**
 * The kit's own half of "every chord in a tooltip is in the sheet" (the specification's check 30), over every
 * story of the gallery: a control that takes `shortcut` says its chord twice, from one chord: as key caps drawn
 * by `Kbd` (in the control or in its tooltip) and as `aria-keyshortcuts` written by `ariaKeyShortcut`, which is
 * what the cheat sheet's checker reads. And no control says a chord in its name or its words instead.
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom has no layout, so it leaves this out; an open menu calls it for its highlighted row.
  Element.prototype.scrollIntoView = () => {}
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<Gallery />))
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const CONTROL = [
  'button',
  'input',
  'textarea',
  'a[href]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="tab"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="combobox"]',
  '[role="slider"]',
  '[role="switch"]',
  '[role="checkbox"]',
].join(', ')

/**
 * A chord written into words, where key caps and `aria-keyshortcuts` belong: a modifier's sign or name before a
 * key ("⇧5", "Shift+5", "⌘K"), or a key in brackets at the end ("Zoom in (=)").
 */
const CHORD_IN_WORDS =
  /[⌘⇧⌥⌃]|\b(?:Ctrl|Control|Shift|Alt|Option|Cmd|Command|Mod|Meta)\s*\+|\((?:[A-Z0-9]|F\d{1,2}|Esc|Enter|Space|Tab|Del|Delete|Backspace|[←→↑↓⏎'";,./\\=\-[\]`])\)\s*$/

/** The registry chord an `aria-keyshortcuts` value was written from: `ariaKeyShortcut` backwards. */
function chordOfAttribute(value: string): string {
  const parts = value.split('+')
  const key = parts.pop() ?? ''
  const mods = parts.map((m) => (m === 'Meta' ? 'Mod' : m === 'Control' ? (IS_MAC ? 'Ctrl' : 'Mod') : m))
  return canonicalChord([...mods, key].join('+'))
}

const capsIn = (el: Element | null) => [...(el?.querySelectorAll('.k-kbd__key') ?? [])].map((key) => key.textContent ?? '')

/** What a control says in words of its own: its text without the key caps. */
function wordsOf(el: Element): string {
  const copy = el.cloneNode(true) as Element
  for (const kbd of copy.querySelectorAll('.k-kbd')) kbd.remove()
  return copy.textContent ?? ''
}

const nameOf = (el: Element) => el.getAttribute('aria-label') ?? wordsOf(el)

function pointer(type: 'pointerover' | 'pointerout', el: Element): void {
  const event = new MouseEvent(type, { bubbles: true })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void el.dispatchEvent(event))
}

/** Rests the mouse on a control and reports its tooltip: the words and the key caps, or null when it has none. */
function tooltipOf(el: Element): { words: string; caps: string[] } | null {
  pointer('pointerover', el)
  act(() => void vi.advanceTimersByTime(500))
  const bubble = document.querySelector('[role="tooltip"]')
  const seen = bubble ? { words: bubble.querySelector(':scope > span')?.textContent ?? '', caps: capsIn(bubble) } : null
  pointer('pointerout', el)
  expect(document.querySelector('[role="tooltip"]')).toBeNull()
  return seen
}

interface Seen {
  name: string
  /** `aria-keyshortcuts`, as written. */
  says: string | null
  /** Key caps inside the control. */
  inside: string[]
  /** Key caps in its tooltip. */
  inTooltip: string[]
  words: string[]
}

/** What one control says about its chord. A row of a menu has no tooltip to ask for. */
function see(el: Element, hover: boolean): Seen {
  const tip = hover ? tooltipOf(el) : null
  return {
    name: nameOf(el),
    says: el.getAttribute('aria-keyshortcuts'),
    inside: capsIn(el),
    inTooltip: tip?.caps ?? [],
    words: [el.getAttribute('aria-label') ?? '', wordsOf(el), tip?.words ?? ''],
  }
}

/** Every control that is on the page (or in `within`) right now. */
function look(within: ParentNode = document): Seen[] {
  return [...within.querySelectorAll(CONTROL)].map((el) => see(el, true))
}

function key(el: Element, name: string): void {
  act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
}

const menus = () => [...document.querySelectorAll('[role="menu"]')]

/** The rows of the open menu and of every submenu under it, each submenu opened in turn. */
function rowsOfOpenMenu(): Seen[] {
  const seen = new Map<Element, Seen>()
  const visit = (menu: Element) => {
    // Not only its children: a menu with a pinned group holds its rows in two parts.
    for (const row of menu.querySelectorAll('[role^="menuitem"]')) {
      if (seen.has(row)) continue
      seen.set(row, see(row, false))
      if (row.getAttribute('aria-haspopup') !== 'menu' || row.getAttribute('aria-disabled') === 'true') continue
      const before = new Set(menus())
      act(() => (row as HTMLElement).click())
      for (const opened of menus()) if (!before.has(opened)) visit(opened)
    }
  }
  visit(menus()[0])
  return [...seen.values()]
}

/** Opens every menu of the gallery in turn (the bar's, the buttons', the stage's own) and reads its rows. */
function everyMenuRow(): Seen[] {
  const rows: Seen[] = []
  const close = () => {
    key(menus()[0], 'Escape')
    expect(menus()).toEqual([])
  }
  for (const trigger of host.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]:not(:disabled)')) {
    act(() => trigger.click())
    expect(menus(), `the menu of ${nameOf(trigger)}`).toHaveLength(1)
    rows.push(...rowsOfOpenMenu())
    close()
  }
  const stage = host.querySelector('[data-testid="stage"]')!
  act(() => void stage.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })))
  expect(menus()).toHaveLength(1)
  rows.push(...rowsOfOpenMenu())
  close()
  return rows
}

/** The controls of the two dialogs, which are not on the page until they are opened. */
function everyDialogControl(): Seen[] {
  const found: Seen[] = []
  for (const opener of ['demo-export', 'demo-confirm']) {
    act(() => document.getElementById(opener)!.click())
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog, opener).not.toBeNull()
    found.push(...look(dialog))
    act(() => dialog.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  }
  return found
}

describe('the gallery: every chord is said the same two ways', () => {
  it('tells a chord written into words from a name that merely has brackets', () => {
    for (const bad of ['What if (⇧5)', 'What if (Shift+5)', 'Export ⌘E', 'Zoom in (=)', 'Play (P)', 'Save Ctrl+S', 'Next step (\')']) {
      expect(CHORD_IN_WORDS.test(bad), bad).toBe(true)
    }
    for (const good of ['What if', 'High (2×)', '3D model (GLB)', 'Send to back', 'Shift the layer up', 'Delete layer…', '100%']) {
      expect(CHORD_IN_WORDS.test(good), good).toBe(false)
    }
  })

  it('reads an attribute back to the chord it was written from', () => {
    for (const chord of ['Mod+E', 'Shift+Mod+Z', 'Alt+Mod+O', 'Shift+6', 'V', 'Backspace', 'Shift+/', 'Mod+\\', 'Shift+Mod+ArrowLeft']) {
      expect(chordOfAttribute(ariaKeyShortcut(chord)), chord).toBe(canonicalChord(chord))
    }
  })

  it('a control that takes a shortcut shows it as key caps and carries aria-keyshortcuts, and none writes it into its name', () => {
    const all = [...look(), ...everyMenuRow(), ...everyDialogControl()]
    const label = (s: Seen) => `${s.name} [${s.says ?? 'no attribute'}]`

    // 1. What a control says to a screen reader is what the kit writes, and the key caps are that same chord.
    const speaking = all.filter((s) => s.says !== null)
    for (const s of speaking) {
      const chord = chordOfAttribute(s.says!)
      expect(ariaKeyShortcut(chord), label(s)).toBe(s.says)
      const shown = s.inside.length > 0 ? s.inside : s.inTooltip
      expect(shown, `the key caps of ${label(s)}`).toEqual(chordTokens(chord))
      // Never in both places: a control with caps of its own has no tooltip that repeats them.
      expect(s.inside.length > 0 && s.inTooltip.length > 0, label(s)).toBe(false)
    }

    // 2. And the other way round: key caps inside a control, or in its tooltip, come with the attribute.
    expect(all.filter((s) => s.inside.length > 0 && s.says === null).map(label)).toEqual([])
    // A bare `Tooltip` shows a chord for whatever it is put around and leaves the saying to that control: the one
    // story that shows it ("Tooltip sides") is the only place where caps in a tooltip have no attribute.
    expect(all.filter((s) => s.inTooltip.length > 0 && s.says === null).map((s) => s.name)).toEqual(['Bottom'])

    // 3. No chord in a name, in a control's own words or in the words of its tooltip.
    expect(all.filter((s) => s.words.some((w) => CHORD_IN_WORDS.test(w))).map(label)).toEqual([])

    // The stories that must have been seen, one for each control that takes `shortcut`.
    const says = (name: string) => speaking.filter((s) => s.name === name).map((s) => s.says)
    const mod = IS_MAC ? 'Meta' : 'Control'
    expect(says('Export')).toContain(`${mod}+E`) // Button: caps after the label
    expect(says('Duplicate')).toContain(`${mod}+D`) // IconButton: caps in the tooltip
    expect(says('Save')).toEqual([`${mod}+S`]) // a menu's row
    expect(says('PNG image')).toEqual([`Shift+${mod}+E`]) // a row of a submenu
    expect(says('Close')).toEqual(['Escape', 'Escape']) // the two dialogs
    expect(says('2D')).toEqual(['2']) // Segmented
    expect(says('Agent')).toEqual(['J']) // Tabs
    // MenuButton: two icon triggers (caps in the tooltip) and two with words (caps after the words).
    const whatIf = speaking.filter((s) => s.name === 'What if')
    expect(whatIf.map((s) => s.says)).toEqual(['Shift+6', 'Shift+6', 'Shift+6', 'Shift+6'])
    expect(whatIf.map((s) => (s.inside.length > 0 ? 'after the words' : 'in the tooltip'))).toEqual([
      'in the tooltip',
      'in the tooltip',
      'after the words',
      'after the words',
    ])
    // Not a handful: the bar's menus, the rail, the floating bars, the panel, the states board and the dialogs.
    expect(speaking.length).toBeGreaterThan(80)
    expect(speaking.filter((s) => s.inside.length > 0).length).toBeGreaterThan(40)
    expect(speaking.filter((s) => s.inTooltip.length > 0).length).toBeGreaterThan(30)
  })
})
