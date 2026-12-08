// @vitest-environment jsdom
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IS_MAC, registerCommands } from '../../commands/registry'
import { isAppChord } from './appChord'
import {
  ColorField,
  Dialog,
  Flyout,
  MenuButton,
  MessageList,
  NumberField,
  Section,
  Select,
  StatusLine,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
  TileGrid,
} from './index'

/**
 * The pieces added for the agent panel and the tool rail, in a DOM without layout: what they render and what keys
 * do. Sizes, scrolling, placement and focus rings are checked against the running gallery (`?kit=1`).
 */

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // jsdom has no layout, so it leaves this out; an open list calls it for its highlighted row.
  Element.prototype.scrollIntoView = () => {}
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = (node: ReactNode) => act(() => root.render(node))

function key(el: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  act(() => {
    el.dispatchEvent(event)
  })
  return event
}

describe('Tabs', () => {
  const tabs = [
    { value: 'design', label: 'Design' },
    { value: 'agent', label: 'Agent' },
    { value: 'off', label: 'Off', disabled: true },
  ]

  it('is a tab list tied to its panels, with one tab in the Tab order', () => {
    render(
      <>
        <Tabs id="side" aria-label="Side panel" value="agent" onChange={() => {}} tabs={tabs} />
        <TabPanel tabs="side" value="design" hidden />
        <TabPanel tabs="side" value="agent" />
      </>,
    )
    const list = host.querySelector('[role="tablist"]')!
    const [design, agent] = [...list.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    expect(list.getAttribute('aria-label')).toBe('Side panel')
    expect([design.getAttribute('aria-selected'), agent.getAttribute('aria-selected')]).toEqual(['false', 'true'])
    expect([design.tabIndex, agent.tabIndex]).toEqual([-1, 0])
    const panel = document.getElementById(agent.getAttribute('aria-controls')!)!
    expect(panel.getAttribute('role')).toBe('tabpanel')
    expect(panel.getAttribute('aria-labelledby')).toBe(agent.id)
    expect(document.getElementById(design.getAttribute('aria-controls')!)!.hidden).toBe(true)
  })

  it('arrows, Home and End choose the neighbouring tab, skip a disabled one and keep the key from the stage', () => {
    const onChange = vi.fn()
    const onWindow = vi.fn()
    window.addEventListener('keydown', onWindow)
    render(<Tabs value="design" onChange={onChange} tabs={tabs} />)
    const [design, agent] = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    design.focus()
    const right = key(design, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('agent')
    expect(document.activeElement).toBe(agent)
    expect(right.defaultPrevented).toBe(true)
    key(agent, { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('design')
    key(design, { key: 'End' })
    expect(onChange).toHaveBeenLastCalledWith('agent')
    expect(onWindow).not.toHaveBeenCalled()
    key(agent, { key: 'x' })
    expect(onWindow).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onWindow)
  })

  it('a click chooses a tab once', () => {
    const onChange = vi.fn()
    render(<Tabs value="design" onChange={onChange} tabs={tabs} />)
    const [design, agent] = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
    act(() => agent.click())
    act(() => design.click())
    expect(onChange.mock.calls).toEqual([['agent']])
  })
})

describe('TextArea as a message box', () => {
  it('Enter sends, Shift+Enter and an IME Enter do not', () => {
    const onSubmit = vi.fn()
    render(<TextArea aria-label="Message" value="hello" onChange={() => {}} onSubmit={onSubmit} rows={1} maxRows={6} />)
    const area = host.querySelector('textarea')!
    expect(area.classList.contains('k-textarea--grow')).toBe(true)
    expect(key(area, { key: 'Enter', shiftKey: true }).defaultPrevented).toBe(false)
    expect(key(area, { key: 'Enter', isComposing: true }).defaultPrevented).toBe(false)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(key(area, { key: 'Enter' }).defaultPrevented).toBe(true)
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith('hello')
  })

  it('without onSubmit, Enter is a new line as before', () => {
    const onCommit = vi.fn()
    render(<TextArea aria-label="Notes" value="hello" onChange={() => {}} onCommit={onCommit} />)
    const area = host.querySelector('textarea')!
    expect(area.classList.contains('k-textarea--grow')).toBe(false)
    expect(key(area, { key: 'Enter' }).defaultPrevented).toBe(false)
    expect(onCommit).not.toHaveBeenCalled()
    key(area, { key: 'Enter', metaKey: true })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('hello')
  })

  it('a handler that takes Esc for itself stops the kit from leaving the field', () => {
    const stop = vi.fn()
    render(
      <TextArea
        aria-label="Message"
        value=""
        onChange={() => {}}
        onSubmit={() => {}}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          stop()
        }}
      />,
    )
    const area = host.querySelector('textarea')!
    area.focus()
    key(area, { key: 'Escape' })
    expect(stop).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(area)
  })

  describe('fitted to its words again when the fonts arrive', () => {
    /** What the page's fonts tell: jsdom has none, so a stand-in that can say "loading done". */
    let fonts: EventTarget
    /** No layout here: how tall the words stand, as the browser would answer. */
    let wordsHeight = 0
    const row = { lineHeight: '18px' }

    beforeEach(() => {
      fonts = new EventTarget()
      Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
      Object.defineProperty(HTMLTextAreaElement.prototype, 'scrollHeight', { configurable: true, get: () => wordsHeight })
    })

    afterEach(() => {
      delete (document as { fonts?: unknown }).fonts
      delete (HTMLTextAreaElement.prototype as { scrollHeight?: unknown }).scrollHeight
    })

    it('words that wrapped in the stand-in font take one line once the font is in', () => {
      // Before the font is in, the wider stand-in wraps the placeholder onto a second line.
      wordsHeight = 36
      render(<TextArea aria-label="Message" value="" onChange={() => {}} rows={1} maxRows={6} style={row} placeholder="Ask the agent" />)
      const area = host.querySelector('textarea')!
      expect(area.style.height).toBe('36px')

      // The font arrives: nothing else changes (not the words, not the width), and the box is asked again.
      wordsHeight = 18
      act(() => void fonts.dispatchEvent(new Event('loadingdone')))
      expect(area.style.height).toBe('18px')

      // And the other way: a font whose words run longer makes the box grow, up to `maxRows` lines.
      wordsHeight = 200
      act(() => void fonts.dispatchEvent(new Event('loadingdone')))
      expect(area.style.height).toBe('108px')
      expect(area.style.overflowY).toBe('auto')
    })

    it('stops listening when it is gone, and a field that does not grow never listens', () => {
      const on = vi.spyOn(fonts, 'addEventListener')
      const off = vi.spyOn(fonts, 'removeEventListener')
      wordsHeight = 18
      render(<TextArea aria-label="Notes" value="" onChange={() => {}} rows={3} style={row} />)
      expect(on).not.toHaveBeenCalled()

      render(<TextArea aria-label="Message" value="" onChange={() => {}} rows={1} maxRows={6} style={row} />)
      expect(on.mock.calls.map(([type]) => type)).toEqual(['loadingdone'])
      const listener = on.mock.calls[0][1]
      render(null)
      expect(off.mock.calls).toEqual([['loadingdone', listener]])
    })

    it('is fitted as before where the page cannot tell about its fonts', () => {
      delete (document as { fonts?: unknown }).fonts
      wordsHeight = 36
      render(<TextArea aria-label="Message" value="" onChange={() => {}} rows={1} maxRows={6} style={row} />)
      expect(host.querySelector('textarea')!.style.height).toBe('36px')
    })
  })
})

describe('a key that belongs to an input method', () => {
  // While a word is being composed (Japanese, Chinese, Korean…) Enter accepts a candidate and Esc takes one back.
  // Chromium and Firefox mark those keys `isComposing`; Safari marks the one that ends a composition with 229.
  const composing: KeyboardEventInit[] = [{ isComposing: true }, { keyCode: 229 }]

  it('TextField: Esc does not leave the field and Enter does not commit', () => {
    const onCommit = vi.fn()
    render(<TextField aria-label="Name" value="にほ" onChange={() => {}} onCommit={onCommit} />)
    const input = host.querySelector('input')!
    input.focus()
    for (const init of composing) {
      expect(key(input, { key: 'Escape', ...init }).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(input)
      key(input, { key: 'Enter', ...init })
      expect(onCommit).not.toHaveBeenCalled()
    }
    // The same keys with no composition are the field's again.
    key(input, { key: 'Enter' })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('にほ')
    key(input, { key: 'Escape' })
    expect(document.activeElement).not.toBe(input)
  })

  it('TextArea: Esc stays, and neither Enter nor ⌘/Ctrl+Enter sends or commits', () => {
    const onCommit = vi.fn()
    const onSubmit = vi.fn()
    render(<TextArea aria-label="Message" value="にほ" onChange={() => {}} onCommit={onCommit} onSubmit={onSubmit} />)
    const area = host.querySelector('textarea')!
    area.focus()
    for (const init of composing) {
      key(area, { key: 'Escape', ...init })
      expect(document.activeElement).toBe(area)
      expect(key(area, { key: 'Enter', ...init }).defaultPrevented).toBe(false)
      expect(key(area, { key: 'Enter', metaKey: true, ...init }).defaultPrevented).toBe(false)
    }
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('NumberField: Enter does not commit what is half composed, and Esc does not throw the typing away', () => {
    const onChange = vi.fn()
    render(<NumberField aria-label="Width" value={150} onChange={onChange} />)
    const input = host.querySelector('input')!
    input.focus()
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '24')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    for (const init of composing) {
      key(input, { key: 'Enter', ...init })
      expect(onChange).not.toHaveBeenCalled()
      expect(key(input, { key: 'Escape', ...init }).defaultPrevented).toBe(false)
      expect(input.value).toBe('24')
    }
    key(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledExactlyOnceWith(24)
  })

  it('the colour palette stays open around its hex box, and takes Esc again once the word is done', () => {
    const onChange = vi.fn()
    render(<ColorField label="Fill" value="#f6a23c" onChange={onChange} swatches={[{ name: 'Amber', color: '#f6a23c' }]} />)
    act(() => host.querySelector('button')!.click())
    const palette = () => document.querySelector('.k-colorpop')
    const hex = document.querySelector<HTMLInputElement>('input[aria-label="Hex colour"]')!
    act(() => {
      hex.focus()
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(hex, 'F6A23Cあ')
      hex.dispatchEvent(new Event('input', { bubbles: true }))
    })
    for (const init of composing) {
      expect(key(hex, { key: 'Escape', ...init }).defaultPrevented).toBe(false)
      // Tab walks the input method's candidates: the palette does not move focus with it.
      expect(key(hex, { key: 'Tab', ...init }).defaultPrevented).toBe(false)
      key(hex, { key: 'Enter', ...init })
      expect(palette()).not.toBeNull()
      expect(document.activeElement).toBe(hex)
      expect(hex.value).toBe('F6A23Cあ')
    }
    // No composition: the first Esc undoes the typing, the next closes the palette.
    key(hex, { key: 'Escape' })
    expect(palette()).not.toBeNull()
    expect(hex.value).toBe('F6A23C')
    key(hex, { key: 'Escape' })
    expect(palette()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a dialog stays open around its field, keeps the key from the hotkeys, and takes Esc again afterwards', () => {
    const onClose = vi.fn()
    const hotkeys = vi.fn()
    window.addEventListener('keydown', hotkeys)
    render(
      <Dialog open onClose={onClose} title="Keyboard shortcuts">
        <TextField aria-label="Filter shortcuts" value="にほ" onChange={() => {}} />
      </Dialog>,
    )
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Filter shortcuts"]')!
    act(() => input.focus())
    for (const init of composing) {
      for (const name of ['Escape', 'Tab', 'PageDown', 'Enter']) {
        expect(key(input, { key: name, ...init }).defaultPrevented).toBe(false)
      }
      expect(onClose).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(input)
    }
    expect(hotkeys).not.toHaveBeenCalled()
    key(input, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', hotkeys)
  })
})

describe('a field hands over its draft before a keyboard command', () => {
  /** The modifier the registry reads as Mod here, and the other one (Ctrl on a Mac, where it moves the caret). */
  const mod: KeyboardEventInit = IS_MAC ? { metaKey: true } : { ctrlKey: true }
  const other: KeyboardEventInit = IS_MAC ? { ctrlKey: true } : { metaKey: true }

  beforeEach(() => {
    registerCommands([
      { id: 'kit-test.field-save', title: 'Save', group: 'Help', keys: ['Mod+S'], allowInInputs: true, run: () => {} },
      { id: 'kit-test.field-next', title: 'Next part', group: 'Help', keys: ['F6'], allowInInputs: true, run: () => {} },
      { id: 'kit-test.field-duplicate', title: 'Duplicate', group: 'Help', keys: ['Mod+D'], run: () => {} },
      { id: 'kit-test.field-paste', title: 'Paste', group: 'Help', keys: ['Mod+V'], allowInInputs: true, passthrough: true, run: () => {} },
    ])
  })

  it('TextField and TextArea commit on a chord that runs a command from a field, and on no other', () => {
    const onCommit = vi.fn()
    const field = (value: string) => <TextField aria-label="Name" value={value} onChange={() => {}} onCommit={onCommit} />
    render(field('Checkout'))
    const input = host.querySelector('input')!
    act(() => input.focus())
    render(field('Checkout flow'))
    // Text editing, a bare modifier, a caret key of the other modifier (Ctrl+E on a Mac is "end of line"), a
    // command that does not run while typing, and one the browser's own event runs.
    key(input, { key: 'a', code: 'KeyA', ...mod })
    key(input, { key: 'ArrowLeft', code: 'ArrowLeft', ...mod })
    key(input, { key: 'Home', code: 'Home', ...mod })
    key(input, { key: 'Control', code: 'ControlLeft', ctrlKey: true })
    key(input, { key: 'e', code: 'KeyE', ...other })
    key(input, { key: 's', code: 'KeyS', ...other })
    key(input, { key: 'd', code: 'KeyD', ...mod })
    key(input, { key: 'v', code: 'KeyV', ...mod })
    expect(onCommit).not.toHaveBeenCalled()
    key(input, { key: 's', code: 'KeyS', ...mod })
    expect(onCommit).toHaveBeenCalledExactlyOnceWith('Checkout flow')
    // Already handed over: a second chord does not commit the same text again.
    key(input, { key: 's', code: 'KeyS', ...mod })
    expect(onCommit).toHaveBeenCalledTimes(1)

    const onNotes = vi.fn()
    const area = (value: string) => <TextArea aria-label="Notes" value={value} onChange={() => {}} onCommit={onNotes} />
    render(area('one'))
    const textarea = host.querySelector('textarea')!
    act(() => textarea.focus())
    render(area('one two'))
    key(textarea, { key: 'k', code: 'KeyK', ...other })
    expect(onNotes).not.toHaveBeenCalled()
    // A command on a key that types nothing counts too.
    key(textarea, { key: 'F6', code: 'F6' })
    expect(onNotes).toHaveBeenCalledExactlyOnceWith('one two')
  })

  it('NumberField: after Enter on a number that was not changed, the next number typed is taken whole', () => {
    const onChange = vi.fn()
    render(<NumberField aria-label="Height" value={2} min={2} onChange={onChange} />)
    const input = host.querySelector('input')!
    act(() => input.focus())
    const type = (text: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    // "2" typed over the 2 that stood there: the field shows what it showed, the caret after it, nothing selected.
    input.setSelectionRange(1, 1)
    key(input, { key: 'Enter' })
    expect(onChange).not.toHaveBeenCalled()
    // The number is selected at once, for the next one typed over it…
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 1])
    // …and the first digit of that one is not selected in its turn, to be lost under the second.
    type('6')
    expect([input.selectionStart, input.selectionEnd]).toEqual([1, 1])
    type('64')
    key(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledExactlyOnceWith(64)
  })

  it('NumberField commits the typed number on such a chord, and keeps a half-typed one through caret keys', () => {
    const onChange = vi.fn()
    render(<NumberField aria-label="Width" value={160} min={60} onChange={onChange} />)
    const input = host.querySelector('input')!
    act(() => input.focus())
    const type = (text: string) =>
      act(() => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, text)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    // "1" on the way to "160": moving the caret must not commit it (it would be clamped to the minimum, 60).
    type('1')
    key(input, { key: 'e', code: 'KeyE', ...other })
    key(input, { key: 'f', code: 'KeyF', ...other })
    key(input, { key: 'End', code: 'End', ...mod })
    key(input, { key: 'z', code: 'KeyZ', ...mod })
    expect(onChange).not.toHaveBeenCalled()
    expect(input.value).toBe('1')
    type('240')
    key(input, { key: 's', code: 'KeyS', ...mod })
    expect(onChange).toHaveBeenCalledExactlyOnceWith(240)
  })
})

describe('options with a second line', () => {
  const options = [
    { value: 'claude', label: 'Claude Code', description: 'Installed' },
    { value: 'kiro', label: 'Kiro', description: 'Not installed', disabled: true },
    { value: 'plain', label: 'Plain' },
  ]

  it('Select shows the description in the list and only the label when closed', () => {
    render(<Select aria-label="Harness" value="claude" onChange={() => {}} options={options} />)
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    expect(trigger.textContent).toBe('Claude Code')
    act(() => trigger.click())
    const rows = [...document.querySelectorAll('[role="option"]')]
    expect(rows.map((r) => r.querySelector('.k-menu__desc')?.textContent)).toEqual(['Installed', 'Not installed', undefined])
    expect(rows.map((r) => r.classList.contains('k-menu__item--two'))).toEqual([true, true, false])
    expect(rows[0].querySelector('.k-menu__label')!.textContent).toBe('Claude Code')
  })

  it('menu items take a description too', () => {
    render(<MenuButton label="Harness" items={options.map((o) => ({ id: o.value, label: o.label, description: o.description }))} />)
    const trigger = host.querySelector<HTMLButtonElement>('button')!
    act(() => trigger.click())
    const rows = [...document.querySelectorAll('[role="menuitem"]')]
    expect(rows.map((r) => r.querySelector('.k-menu__desc')?.textContent)).toEqual(['Installed', 'Not installed', undefined])
  })
})

describe('Select: Esc after the mouse opened the list', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ]
  const list = () => document.querySelector('[role="listbox"]')
  const openWithMouse = () => {
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    act(() => trigger.click())
    expect(list()).not.toBeNull()
    expect(document.activeElement).toBe(trigger)
    return trigger
  }

  it('docked: the list closes and the keyboard goes back to the page', () => {
    render(<Select aria-label="Kind" value="a" onChange={() => {}} options={options} />)
    const trigger = openWithMouse()
    key(trigger, { key: 'Escape' })
    expect(list()).toBeNull()
    expect(document.activeElement).toBe(document.body)
  })

  it('inside a popover or dialog: the select keeps focus, and the next Esc is the surface\'s', () => {
    const onSurfaceEsc = vi.fn()
    render(
      <div role="dialog" onKeyDown={(e) => (e.key === 'Escape' ? onSurfaceEsc() : undefined)}>
        <Select aria-label="Kind" value="a" onChange={() => {}} options={options} />
      </div>,
    )
    const trigger = openWithMouse()
    key(trigger, { key: 'Escape' })
    expect(list()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(onSurfaceEsc).not.toHaveBeenCalled()
    key(trigger, { key: 'Escape' })
    expect(onSurfaceEsc).toHaveBeenCalledTimes(1)
  })
})

describe('Select: which way the list opens', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ]
  /** No layout here: say where the select stands in the window (768 px tall in jsdom), then open its list. */
  const openAt = (top: number) => {
    const trigger = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    trigger.getBoundingClientRect = () => new DOMRect(100, top, 120, 28)
    act(() => trigger.click())
    return document.querySelector<HTMLElement>('[role="listbox"]')!
  }

  it('below by default, as before', () => {
    render(<Select aria-label="Takes" value="a" onChange={() => {}} options={options} />)
    const list = openAt(400)
    expect(list.dataset.side).toBe('bottom')
    // 4 px under the select's lower edge.
    expect(list.style.top).toBe('432px')
  })

  it('side="top" opens it above the select, and it still flips when there is no room there', () => {
    render(<Select aria-label="Takes" side="top" value="a" onChange={() => {}} options={options} />)
    const list = openAt(400)
    expect(list.dataset.side).toBe('top')
    // 4 px over the select's upper edge (the list has no height without layout).
    expect(list.style.top).toBe('396px')
    act(() => host.querySelector<HTMLButtonElement>('[role="combobox"]')!.click())
    expect(document.querySelector('[role="listbox"]')).toBeNull()

    // At the top of the window there is no room above: below, as the default would.
    expect(openAt(2).dataset.side).toBe('bottom')
  })
})

describe('Flyout', () => {
  it('a press on the anchor or on another opener is not a press outside', () => {
    const onClose = vi.fn()
    const anchor = createRef<HTMLButtonElement>()
    const opener = createRef<HTMLButtonElement>()
    render(
      <>
        <button ref={anchor} type="button" />
        <button ref={opener} type="button" />
        <button id="elsewhere" type="button" />
        <Flyout open onClose={onClose} anchor={anchor} openers={[opener]} label="Family">
          <button id="inside" type="button" />
        </Flyout>
      </>,
    )
    const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    press(anchor.current!)
    press(opener.current!)
    press(document.getElementById('inside')!)
    expect(onClose).not.toHaveBeenCalled()
    press(document.getElementById('elsewhere')!)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('MessageList', () => {
  /** No layout here: say how tall the content and the box are, put the list somewhere and report the scroll. */
  const scrollTo = (scroller: HTMLElement, top: number, box: { scrollHeight: number; clientHeight: number }) => {
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: box.scrollHeight })
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: box.clientHeight })
    scroller.scrollTop = top
    act(() => {
      scroller.dispatchEvent(new Event('scroll'))
    })
  }
  const list = (
    <MessageList aria-label="Conversation">
      <p>One</p>
    </MessageList>
  )

  it('"Jump to latest" pressed from the keyboard leaves focus on the list', () => {
    render(list)
    const scroller = host.querySelector<HTMLDivElement>('.k-msglist__scroll')!
    scrollTo(scroller, 700, { scrollHeight: 900, clientHeight: 200 })
    expect(host.querySelector('.k-msglist__jump')).toBeNull()
    // The person scrolls up to read.
    scrollTo(scroller, 100, { scrollHeight: 900, clientHeight: 200 })
    const jump = host.querySelector<HTMLButtonElement>('.k-msglist__jump')!
    expect(jump).not.toBeNull()
    act(() => jump.focus())
    act(() => jump.click())
    expect(host.querySelector('.k-msglist__jump')).toBeNull()
    expect(scroller.scrollTop).toBe(900)
    expect(document.activeElement).toBe(scroller)
  })

  it('goes on following when its box shrinks or its content grows under it: only moving up is scrolling away', () => {
    render(list)
    const scroller = host.querySelector<HTMLDivElement>('.k-msglist__scroll')!
    scrollTo(scroller, 700, { scrollHeight: 900, clientHeight: 200 })
    // A notice appears under the list (the box loses 75px) before the list's own scroll event is delivered:
    // 75px short of the end, yet nobody scrolled.
    scrollTo(scroller, 700, { scrollHeight: 900, clientHeight: 125 })
    expect(host.querySelector('.k-msglist__jump')).toBeNull()
    expect(scroller.scrollTop).toBe(900)
    // Scrolled up, then part of the way down again: still away.
    scrollTo(scroller, 300, { scrollHeight: 900, clientHeight: 125 })
    expect(host.querySelector('.k-msglist__jump')).not.toBeNull()
    scrollTo(scroller, 500, { scrollHeight: 900, clientHeight: 125 })
    expect(host.querySelector('.k-msglist__jump')).not.toBeNull()
    expect(scroller.scrollTop).toBe(500)
    // Back at the end: following again.
    scrollTo(scroller, 775, { scrollHeight: 900, clientHeight: 125 })
    expect(host.querySelector('.k-msglist__jump')).toBeNull()
  })
})

describe('Section', () => {
  it('titles are h3 unless a level says otherwise', () => {
    render(
      <>
        <Section title="Layers" level={2} />
        <Section title="Position and size" />
      </>,
    )
    expect([...host.querySelectorAll('.k-section__title')].map((el) => `${el.tagName} ${el.textContent}`)).toEqual([
      'H2 Layers',
      'H3 Position and size',
    ])
    const [layers] = host.querySelectorAll('section')
    expect(layers.getAttribute('aria-labelledby')).toBe(layers.querySelector('h2')!.id)
  })
})

describe('StatusLine', () => {
  it('is a polite status with a spinner while busy and an icon otherwise', () => {
    render(<StatusLine busy>Adding 3 shapes</StatusLine>)
    expect(host.querySelector('[role="status"]')!.textContent).toBe('Adding 3 shapes')
    expect(host.querySelector('.k-spinner')!.getAttribute('aria-hidden')).toBe('true')
    render(
      <StatusLine tone="danger" icon={<svg data-mark />} action={<button type="button">Try again</button>}>
        The agent stopped
      </StatusLine>,
    )
    expect(host.querySelector('.k-spinner')).toBeNull()
    expect(host.querySelector('[data-mark]')).not.toBeNull()
    expect(host.querySelector('.k-status')!.classList.contains('k-status--danger')).toBe(true)
    // The action is not part of what a screen reader hears as the status.
    expect(host.querySelector('[role="status"]')!.textContent).toBe('The agent stopped')
  })
})

describe('TileGrid', () => {
  const tiles = ['Planner', 'Coder', 'Reviewer', 'Tester', 'Orchestrator'].map((label) => ({
    id: label.toLowerCase(),
    label,
    picture: <svg />,
    disabled: label === 'Reviewer',
  }))

  it('is a grid of rows with one tile in the Tab order: the current one', () => {
    render(<TileGrid aria-label="Agents" columns={3} tiles={tiles} value="tester" onSelect={() => {}} />)
    const grid = host.querySelector('[role="grid"]')!
    expect(grid.getAttribute('aria-label')).toBe('Agents')
    expect([...grid.querySelectorAll('[role="row"]')].map((r) => r.querySelectorAll('[role="gridcell"]').length)).toEqual([3, 2])
    const buttons = [...grid.querySelectorAll<HTMLButtonElement>('button')]
    expect(buttons.map((b) => b.tabIndex)).toEqual([-1, -1, -1, 0, -1])
    expect(buttons[3].getAttribute('aria-current')).toBe('true')
    expect(buttons[2].disabled).toBe(true)
  })

  it('arrows move focus and never reach the stage; a click, with its modifiers, selects', () => {
    const onSelect = vi.fn()
    const onWindow = vi.fn()
    window.addEventListener('keydown', onWindow)
    render(
      <TileGrid
        aria-label="Agents"
        columns={3}
        tiles={tiles}
        onSelect={(id, e) => onSelect(id, e.shiftKey)}
        tileProps={(tile) => ({ 'data-tile': tile.id })}
      />,
    )
    const buttons = [...host.querySelectorAll<HTMLButtonElement>('button')]
    expect(buttons[1].getAttribute('data-tile')).toBe('coder')
    buttons[0].focus()
    key(buttons[0], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(buttons[1])
    key(buttons[1], { key: 'ArrowRight' })
    expect(document.activeElement).toBe(buttons[3])
    key(buttons[3], { key: 'ArrowUp' })
    expect(document.activeElement).toBe(buttons[0])
    key(buttons[0], { key: 'ArrowUp' })
    key(buttons[0], { key: 'o' })
    expect(document.activeElement).toBe(buttons[4])
    expect(onWindow).not.toHaveBeenCalled()
    act(() => buttons[4].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true })))
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('orchestrator', true)
    window.removeEventListener('keydown', onWindow)
  })
})

describe('isAppChord', () => {
  it('is true for a modifier chord bound to a command, not for passthrough ones or text editing in a field', () => {
    registerCommands([
      { id: 'kit-test.save', title: 'Save', group: 'Help', keys: ['Mod+S'], run: () => {} },
      { id: 'kit-test.all', title: 'Select all', group: 'Help', keys: ['Mod+A'], run: () => {} },
      { id: 'kit-test.copy', title: 'Copy', group: 'Help', keys: ['Mod+C'], passthrough: true, run: () => {} },
      { id: 'kit-test.tool', title: 'Tool', group: 'Help', keys: ['V'], run: () => {} },
    ])
    const input = document.createElement('input')
    host.append(input)
    const chord = (target: Element, init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { bubbles: true, ...init })
      let result = false
      target.addEventListener('keydown', (e) => (result = isAppChord(e as KeyboardEvent)), { once: true })
      target.dispatchEvent(event)
      return result
    }
    expect(chord(host, { key: 's', code: 'KeyS', ctrlKey: true })).toBe(true)
    expect(chord(host, { key: 'a', code: 'KeyA', ctrlKey: true })).toBe(true)
    expect(chord(host, { key: 'c', code: 'KeyC', ctrlKey: true })).toBe(false)
    expect(chord(host, { key: 'v', code: 'KeyV' })).toBe(false)
    expect(chord(host, { key: 'q', code: 'KeyQ', ctrlKey: true })).toBe(false)
    expect(chord(input, { key: 's', code: 'KeyS', ctrlKey: true })).toBe(true)
    expect(chord(input, { key: 'a', code: 'KeyA', ctrlKey: true })).toBe(false)
  })
})
