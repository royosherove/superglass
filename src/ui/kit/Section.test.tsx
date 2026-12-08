// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasOpenPopup, releasePointerFocus } from './focus'
import { Button, Section, Select, TextField } from './index'

/**
 * `Section` folded from outside (`open`, `onOpenChange`) beside the section that keeps its own state. What a
 * folded section looks like, and the real keys on its header, are checked in the running gallery (`?kit=1`).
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
const header = () => host.querySelector<HTMLButtonElement>('.k-section__toggle')!
const bodyOf = () => host.querySelector<HTMLElement>('.k-section__body')!
const expanded = () => header().getAttribute('aria-expanded')
const press = (el: HTMLElement) => act(() => el.click())

/** Types into a kit text field the way React hears it. */
function type(input: HTMLInputElement, text: string): void {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

/** Something with a state of its own inside a section: it must survive a fold. */
function Counter() {
  const [n, setN] = useState(0)
  return (
    <button type="button" data-counter onClick={() => setN(n + 1)}>
      Pressed {n}
    </button>
  )
}

describe('Section that keeps its own state (no `open`)', () => {
  it('starts open, folds and unfolds at its header, and keeps what is inside mounted', () => {
    render(
      <Section title="Load" collapsible>
        <Counter />
      </Section>,
    )
    const counter = host.querySelector<HTMLButtonElement>('[data-counter]')!
    press(counter)
    expect(expanded()).toBe('true')
    expect(bodyOf().hidden).toBe(false)

    press(header())
    expect(expanded()).toBe('false')
    expect(bodyOf().hidden).toBe(true)
    // Still the same element, with its count.
    expect(host.querySelector('[data-counter]')).toBe(counter)
    expect(counter.textContent).toBe('Pressed 1')

    press(header())
    expect(expanded()).toBe('true')
    expect(bodyOf().hidden).toBe(false)
    expect(counter.textContent).toBe('Pressed 1')
  })

  it('defaultOpen={false} starts folded, and is read once', () => {
    render(<Section title="Load" collapsible defaultOpen={false} />)
    expect(expanded()).toBe('false')
    expect(bodyOf().hidden).toBe(true)
    render(<Section title="Load" collapsible defaultOpen />)
    expect(expanded()).toBe('false')
  })

  it('tells onOpenChange once for each press, and still folds by itself', () => {
    const onOpenChange = vi.fn()
    render(<Section title="Load" collapsible onOpenChange={onOpenChange} />)
    press(header())
    expect(onOpenChange.mock.calls).toEqual([[false]])
    expect(expanded()).toBe('false')
    press(header())
    expect(onOpenChange.mock.calls).toEqual([[false], [true]])
    expect(expanded()).toBe('true')
  })

  it('the header is the button it was: in the heading, tied to the body, a kit control', () => {
    render(<Section title="Load" collapsible actions={<button type="button">Reset</button>} />)
    const toggle = header()
    expect(toggle.parentElement?.tagName).toBe('H3')
    expect(toggle.closest('header')?.classList.contains('k-section__head')).toBe(true)
    expect(toggle.getAttribute('type')).toBe('button')
    expect(toggle.getAttribute('aria-controls')).toBe(bodyOf().id)
    expect(toggle.hasAttribute('data-k-control')).toBe(true)
    expect(toggle.querySelector('.k-section__name')?.textContent).toBe('Load')
    expect(toggle.querySelector('.k-section__chevron')).not.toBeNull()
    expect(host.querySelector('section')!.getAttribute('aria-labelledby')).toBe(toggle.parentElement!.id)
    expect(host.querySelector('.k-section__actions')?.textContent).toBe('Reset')
  })
})

describe('Section folded from outside (`open`)', () => {
  it('shows what `open` says, and a press on the header only asks', () => {
    const onOpenChange = vi.fn()
    const section = (open: boolean) => (
      <Section title="What if" collapsible open={open} onOpenChange={onOpenChange}>
        <Counter />
      </Section>
    )
    render(section(true))
    expect(expanded()).toBe('true')
    expect(bodyOf().hidden).toBe(false)

    // The press is reported once and nothing folds: the owner has not answered.
    press(header())
    expect(onOpenChange.mock.calls).toEqual([[false]])
    expect(expanded()).toBe('true')
    expect(bodyOf().hidden).toBe(false)

    // The owner folds it.
    render(section(false))
    expect(expanded()).toBe('false')
    expect(bodyOf().hidden).toBe(true)

    // A press while folded asks to open, once, and again nothing moves by itself.
    press(header())
    expect(onOpenChange.mock.calls).toEqual([[false], [true]])
    expect(expanded()).toBe('false')
    render(section(true))
    expect(expanded()).toBe('true')
  })

  it('`open` wins over defaultOpen', () => {
    render(<Section title="What if" collapsible open={false} defaultOpen />)
    expect(expanded()).toBe('false')
    expect(bodyOf().hidden).toBe(true)
  })

  it('keeps what is inside mounted, with its state, however often it is folded from outside', () => {
    const section = (open: boolean) => (
      <Section title="What if" collapsible open={open}>
        <Counter />
      </Section>
    )
    render(section(true))
    const counter = host.querySelector<HTMLButtonElement>('[data-counter]')!
    press(counter)
    press(counter)
    render(section(false))
    render(section(true))
    render(section(false))
    expect(host.querySelector('[data-counter]')).toBe(counter)
    expect(counter.textContent).toBe('Pressed 2')
  })

  it('wired to a state of its owner it folds at the header and from a control beside it alike', () => {
    function Owner() {
      const [open, setOpen] = useState(true)
      return (
        <>
          <button type="button" data-outside onClick={() => setOpen(!open)}>
            Fold from outside
          </button>
          <Section title="What if" collapsible open={open} onOpenChange={setOpen} />
        </>
      )
    }
    render(<Owner />)
    const outside = host.querySelector<HTMLButtonElement>('[data-outside]')!
    press(header())
    expect(expanded()).toBe('false')
    press(outside)
    expect(expanded()).toBe('true')
    press(outside)
    expect(expanded()).toBe('false')
    press(header())
    expect(expanded()).toBe('true')
  })

  it('a change from outside does not steal the keyboard', () => {
    const section = (open: boolean) => (
      <>
        <input data-elsewhere />
        <Section title="What if" collapsible open={open}>
          <input data-inside />
        </Section>
      </>
    )
    render(section(true))
    // Nothing has the keyboard: nothing takes it.
    render(section(false))
    expect(document.activeElement).toBe(document.body)
    render(section(true))
    expect(document.activeElement).toBe(document.body)

    // The keyboard is in a field elsewhere: it stays there through a fold and an unfold.
    const elsewhere = host.querySelector<HTMLInputElement>('[data-elsewhere]')!
    act(() => elsewhere.focus())
    render(section(false))
    expect(document.activeElement).toBe(elsewhere)
    render(section(true))
    expect(document.activeElement).toBe(elsewhere)

    // The keyboard is on the header itself: it stays there too.
    act(() => header().focus())
    render(section(false))
    expect(document.activeElement).toBe(header())
    render(section(true))
    expect(document.activeElement).toBe(header())
  })

  it('folded while the keyboard is in a field inside: the header takes it and the field hands over what was typed', () => {
    const onCommit = vi.fn()
    function Owner({ open }: { open: boolean }) {
      const [name, setName] = useState('Twice the work')
      return (
        <Section title="What if" collapsible open={open}>
          <TextField aria-label="Name" value={name} onChange={setName} onCommit={onCommit} />
        </Section>
      )
    }
    render(<Owner open />)
    const input = host.querySelector('input')!
    act(() => input.focus())
    type(input, 'Three times the work')
    expect(onCommit).not.toHaveBeenCalled()

    render(<Owner open={false} />)
    // Not lost to the page: on the header, where Enter unfolds the section again.
    expect(document.activeElement).toBe(header())
    expect(onCommit.mock.calls).toEqual([['Three times the work']])
    // And the field is still there, with its text, when the section comes back.
    render(<Owner open />)
    expect(host.querySelector('input')).toBe(input)
    expect(input.value).toBe('Three times the work')
    expect(document.activeElement).toBe(header())
  })

  it('means nothing on a section that cannot be folded', () => {
    const onOpenChange = vi.fn()
    render(
      <Section title="Saved views" open={false} onOpenChange={onOpenChange}>
        <p>Front</p>
      </Section>,
    )
    expect(host.querySelector('.k-section__toggle')).toBeNull()
    expect(bodyOf().hidden).toBe(false)
    expect(host.querySelector('.k-section__title')?.textContent).toBe('Saved views')
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})

describe('the header of a section is a control like any other, open or folded', () => {
  /** A key from the keyboard, as the page hears it: the kit's rule first, then the app's hotkeys on the window. */
  const esc = (el: HTMLElement) => {
    const reached = vi.fn()
    window.addEventListener('keydown', reached)
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    act(() => void el.dispatchEvent(event))
    window.removeEventListener('keydown', reached)
    return { left: document.activeElement !== el, taken: event.defaultPrevented, reachedTheHotkeys: reached.mock.calls.length > 0 }
  }

  it('Esc leaves the header of an open section, as it leaves the header of a folded one', () => {
    for (const open of [true, false]) {
      render(
        <Section key={String(open)} title="Worth a look" collapsible defaultOpen={open}>
          <Counter />
        </Section>,
      )
      expect(expanded()).toBe(String(open))
      act(() => header().focus())
      expect(document.activeElement).toBe(header())
      // The keyboard goes back to the stage, and this Esc is not a hotkey's as well.
      expect(esc(header()), `open: ${open}`).toEqual({ left: true, taken: true, reachedTheHotkeys: false })
      expect(document.activeElement).toBe(document.body)
      // Leaving is all it does: the section is as it was.
      expect(expanded()).toBe(String(open))
    }
  })

  it('a control whose own list is open still keeps its Esc: that one closes the list', () => {
    render(
      <Select
        aria-label="Takes"
        value="a"
        onChange={() => {}}
        options={[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ]}
      />,
    )
    const select = host.querySelector<HTMLButtonElement>('[role="combobox"]')!
    act(() => select.focus())
    act(() => void select.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })))
    expect(select.getAttribute('aria-expanded')).toBe('true')
    expect(hasOpenPopup(select)).toBe(true)
    expect(document.querySelector('[role="listbox"]')).not.toBeNull()
    esc(select)
    expect(document.querySelector('[role="listbox"]')).toBeNull()
    expect(document.activeElement).toBe(select)
  })

  it('tells a popup that is open from a part of the page that is unfolded', () => {
    render(
      <>
        <Section title="Load" collapsible>
          <Counter />
        </Section>
        <Button id="fold" aria-expanded={true} aria-controls="inline">
          More
        </Button>
        <div id="inline" />
        <Button id="rail" aria-haspopup="dialog" aria-expanded={true}>
          Agents
        </Button>
        <Button id="shut" aria-haspopup="menu" aria-expanded={false}>
          File
        </Button>
        <Button id="points" aria-expanded={true} aria-controls="other layer">
          Grid
        </Button>
        <div id="layer" data-k-layer="1">
          <Button id="inside" aria-expanded={true} aria-controls="part">
            Details
          </Button>
          <div id="part" />
        </div>
      </>,
    )
    const says = (id: string) => hasOpenPopup(document.getElementById(id))
    expect(hasOpenPopup(header())).toBe(false)
    expect(says('fold')).toBe(false)
    expect(says('rail')).toBe(true)
    expect(says('shut')).toBe(false)
    // No `aria-haspopup`, but what it controls is a floating layer of the kit.
    expect(says('points')).toBe(true)
    // A fold inside a layer controls a part of that layer: still no popup.
    expect(says('inside')).toBe(false)
    expect(hasOpenPopup(null)).toBe(false)
  })

  it('a press with the pointer does not leave the keyboard on the header of the section it unfolded', () => {
    render(
      <>
        <Section title="Load" collapsible defaultOpen={false}>
          <Counter />
        </Section>
        <Button id="rail" aria-haspopup="dialog" aria-expanded={true}>
          Agents
        </Button>
      </>,
    )
    // jsdom has no `:focus-visible`: what it stands for here is "the keyboard put the focus there", never true.
    const matches = HTMLElement.prototype.matches
    const spy = vi.spyOn(HTMLElement.prototype, 'matches').mockImplementation(function (this: HTMLElement, selector: string) {
      return selector === ':focus-visible' ? false : matches.call(this, selector)
    })
    try {
      act(() => header().focus())
      press(header())
      expect(expanded()).toBe('true')
      act(() => releasePointerFocus())
      expect(document.activeElement).toBe(document.body)

      // The button of an open flyout keeps it: the flyout's keys are its own.
      const rail = document.getElementById('rail')!
      act(() => rail.focus())
      act(() => releasePointerFocus())
      expect(document.activeElement).toBe(rail)
    } finally {
      spy.mockRestore()
    }
  })
})
