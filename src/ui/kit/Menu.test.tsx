// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chordTokens } from '../../commands/registry'
import { ariaKeyShortcut } from './chord'
import { Button, ContextMenu, IconButton, MenuBar, MenuButton } from './index'
import type { MenuItem } from './index'

/**
 * `MenuButton` with `shortcut`: a menu that a chord opens says so the way every other kit control does, with key
 * caps for the eye and `aria-keyshortcuts` for a screen reader, and never in its name. Where the caps land in the
 * tooltip and how they look are checked in the running gallery (`?kit=1`).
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
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

const render = (node: ReactNode) => act(() => root.render(node))
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const caps = (el: Element | null) => [...(el?.querySelectorAll('.k-kbd__key') ?? [])].map((key) => key.textContent)
const tooltip = () => document.querySelector('[role="tooltip"]')

/** The mouse comes to rest on a control: its tooltip shows after the kit's short pause. */
function hover(el: Element): void {
  const enter = new MouseEvent('pointerover', { bubbles: true })
  Object.defineProperty(enter, 'pointerType', { value: 'mouse' })
  act(() => void el.dispatchEvent(enter))
  wait(500)
}

function leave(el: Element): void {
  const out = new MouseEvent('pointerout', { bubbles: true })
  Object.defineProperty(out, 'pointerType', { value: 'mouse' })
  act(() => void el.dispatchEvent(out))
}

const ITEMS: MenuItem[] = [
  { id: 'twice', label: 'Twice the work' },
  { id: 'slower', label: 'A slower model' },
]

describe('MenuButton with a shortcut', () => {
  it('as an icon: the chord is key caps in the tooltip and aria-keyshortcuts, exactly as on an icon button', () => {
    render(
      <>
        <MenuButton label="What if" icon={<i />} shortcut="Shift+6" items={ITEMS} />
        <IconButton label="Push it" icon={<i />} shortcut="Shift+6" />
      </>,
    )
    const [menu, plain] = [...host.querySelectorAll('button')]

    // A screen reader hears the label and nothing else: no chord in the name, none in the button's own text.
    expect(menu.getAttribute('aria-label')).toBe('What if')
    expect(menu.textContent).toBe('')
    expect(menu.querySelector('.k-kbd')).toBeNull()
    expect(menu.getAttribute('aria-keyshortcuts')).toBe(ariaKeyShortcut('Shift+6'))
    expect(menu.getAttribute('aria-keyshortcuts')).toBe(plain.getAttribute('aria-keyshortcuts'))
    expect(menu.getAttribute('aria-keyshortcuts')).toBe('Shift+6')
    // It is still a menu's trigger.
    expect(menu.getAttribute('aria-haspopup')).toBe('menu')
    expect(menu.getAttribute('aria-expanded')).toBe('false')

    hover(menu)
    expect(tooltip()?.querySelector('span')?.textContent).toBe('What if')
    expect(caps(tooltip())).toEqual(chordTokens('Shift+6'))
    // The tooltip says the label again, so it is not also a description: the name would be read twice.
    expect(menu.hasAttribute('aria-describedby')).toBe(false)
    const shown = tooltip()!.innerHTML
    leave(menu)
    expect(tooltip()).toBeNull()

    // The same bubble an icon button shows for the same chord.
    hover(plain)
    expect(tooltip()!.innerHTML).toBe(shown.replace('What if', 'Push it'))
  })

  it('as an icon without a shortcut it is what it was: a tooltip with the label, no caps, no attribute', () => {
    render(<MenuButton label="Layer options" icon={<i />} items={ITEMS} />)
    const button = host.querySelector('button')!
    expect(button.getAttribute('aria-label')).toBe('Layer options')
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false)
    hover(button)
    expect(tooltip()?.textContent).toBe('Layer options')
    expect(tooltip()?.querySelector('.k-kbd')).toBeNull()
  })

  it('with words: the caps stand after the words as on a button, and stay out of the name', () => {
    render(
      <>
        <MenuButton label="What if" shortcut="Shift+6" items={ITEMS} />
        <Button shortcut="Shift+6">What if</Button>
      </>,
    )
    const [menu, plain] = [...host.querySelectorAll('button')]
    // The words first, then the caps: the order a button has.
    expect(menu.firstChild?.nodeType).toBe(Node.TEXT_NODE)
    expect(menu.firstChild?.textContent).toBe('What if')
    expect(menu.lastElementChild?.classList.contains('k-menubtn__kbd')).toBe(true)
    expect(caps(menu)).toEqual(chordTokens('Shift+6'))
    expect(caps(menu)).toEqual(caps(plain))
    expect(menu.getAttribute('aria-keyshortcuts')).toBe(plain.getAttribute('aria-keyshortcuts'))
    expect(menu.getAttribute('aria-keyshortcuts')).toBe('Shift+6')
    // The name is computed from what is not hidden from assistive technology: the label alone.
    expect(menu.hasAttribute('aria-label')).toBe(false)
    expect(menu.querySelector('.k-kbd')?.closest('[aria-hidden="true"]')).not.toBeNull()
    const heard = [...menu.childNodes]
      .filter((node) => !(node instanceof Element && node.getAttribute('aria-hidden') === 'true'))
      .map((node) => node.textContent)
      .join('')
    expect(heard).toBe('What if')
    // No tooltip of its own: the words are on the button.
    hover(menu)
    expect(tooltip()).toBeNull()
  })

  it('with words and no shortcut the trigger holds its label and nothing else', () => {
    render(<MenuButton label="File" items={ITEMS} />)
    const button = host.querySelector('button')!
    expect(button.childNodes).toHaveLength(1)
    expect(button.textContent).toBe('File')
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false)
  })

  it('writes a platform chord in the attribute the way every kit control does', () => {
    render(<MenuButton label="Examples" icon={<i />} shortcut="Alt+Mod+O" items={ITEMS} />)
    expect(host.querySelector('button')!.getAttribute('aria-keyshortcuts')).toMatch(/^Alt\+(Meta|Control)\+O$/)
  })

  it('the chord only shows: the menu opens and closes as before, and the tooltip stays away while it is open', () => {
    const onSelect = vi.fn()
    render(<MenuButton label="What if" icon={<i />} shortcut="Shift+6" items={[{ id: 'twice', label: 'Twice the work', onSelect }]} />)
    const button = host.querySelector('button')!
    act(() => button.click())
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const rows = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    expect(rows.map((row) => row.textContent)).toEqual(['Twice the work'])
    hover(button)
    expect(tooltip()).toBeNull()
    act(() => rows[0].click())
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Shift+6')
  })

  it('in a menu bar the trigger is still a menu item of the bar, with its chord', () => {
    render(
      <MenuBar>
        <MenuButton label="File" items={ITEMS} />
        <MenuButton label="What if" shortcut="Shift+6" items={ITEMS} />
      </MenuBar>,
    )
    const [file, whatIf] = [...host.querySelectorAll('[role="menubar"] > button')]
    expect(file.getAttribute('role')).toBe('menuitem')
    expect(whatIf.getAttribute('role')).toBe('menuitem')
    expect(file.hasAttribute('aria-keyshortcuts')).toBe(false)
    expect(whatIf.getAttribute('aria-keyshortcuts')).toBe('Shift+6')
    expect(caps(whatIf)).toEqual(chordTokens('Shift+6'))
  })
})

describe('MenuButton that picks one of its rows (startAtChecked)', () => {
  const rows = (ticked: string, off?: string): MenuItem[] =>
    ['One', 'Two', 'Three', 'Four', 'Five'].map((label) => ({ id: label, label, checked: label === ticked, disabled: label === off }))
  const trigger = () => host.querySelector('button')!
  const lit = () => {
    const menu = document.querySelector('[role="menu"]')!
    const id = menu.getAttribute('aria-activedescendant')
    return id ? document.getElementById(id)!.textContent : null
  }
  /** A real mouse opens a menu on the press, with no row highlighted. */
  const openWithMouse = () => {
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    Object.defineProperty(down, 'pointerType', { value: 'mouse' })
    act(() => void trigger().dispatchEvent(down))
    expect(lit()).toBeNull()
  }
  const arrow = (name: 'ArrowDown' | 'ArrowUp' | 'Escape') =>
    act(() => void document.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
  /** Opens with the mouse, presses one arrow, says which row is highlighted, and closes. */
  const first = (key: 'ArrowDown' | 'ArrowUp') => {
    openWithMouse()
    arrow(key)
    const row = lit()
    arrow('Escape')
    expect(document.querySelector('[role="menu"]')).toBeNull()
    return row
  }

  it('after a pointer open the first arrow steps from the ticked row, and goes on from there', () => {
    render(<MenuButton label="Scenario" startAtChecked items={rows('Three')} />)
    expect(first('ArrowDown')).toBe('Four')
    expect(first('ArrowUp')).toBe('Two')
    openWithMouse()
    arrow('ArrowDown')
    arrow('ArrowDown')
    expect(lit()).toBe('Five')
    arrow('ArrowDown')
    expect(lit()).toBe('One')
    arrow('Escape')
  })

  it('steps round the ends, and over a row that is switched off', () => {
    render(<MenuButton label="Scenario" startAtChecked items={rows('Five')} />)
    expect(first('ArrowDown')).toBe('One')
    render(<MenuButton label="Scenario" startAtChecked items={rows('One')} />)
    expect(first('ArrowUp')).toBe('Five')
    render(<MenuButton label="Scenario" startAtChecked items={rows('Three', 'Four')} />)
    expect(first('ArrowDown')).toBe('Five')
  })

  it('with no ticked row, or a ticked row that is switched off, it starts at the top and the bottom as any menu', () => {
    render(<MenuButton label="Scenario" startAtChecked items={rows('none')} />)
    expect(first('ArrowDown')).toBe('One')
    expect(first('ArrowUp')).toBe('Five')
    render(<MenuButton label="Scenario" startAtChecked items={rows('Three', 'Three')} />)
    expect(first('ArrowDown')).toBe('One')
    expect(first('ArrowUp')).toBe('Five')
  })

  it('opened from the keyboard the first row is highlighted, as always', () => {
    render(<MenuButton label="Scenario" startAtChecked items={rows('Three')} />)
    act(() => trigger().click())
    expect(lit()).toBe('One')
    arrow('ArrowDown')
    expect(lit()).toBe('Two')
    arrow('Escape')
  })

  it('a menu that does not ask for it is what it was: ticks are settings there, not a place', () => {
    render(<MenuButton label="View" items={rows('Three')} />)
    expect(first('ArrowDown')).toBe('One')
    expect(first('ArrowUp')).toBe('Five')
  })
})

describe('what a chosen row is handed', () => {
  it('the pointer’s click where a pointer chose it, and nothing where a key did', () => {
    const onSelect = vi.fn()
    render(<MenuButton label="What if" icon={<i />} items={[{ id: 'twice', label: 'Twice the work', onSelect }]} />)
    const open = () => act(() => host.querySelector('button')!.click())
    open()
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 60, detail: 1 })
    act(() => void document.querySelector('[role="menuitem"]')!.dispatchEvent(click))
    expect(onSelect.mock.calls).toEqual([[click]])

    open()
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!
    const key = (name: string) => act(() => void menu.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
    key('ArrowDown')
    key('Enter')
    expect(onSelect.mock.calls).toEqual([[click], [undefined]])
  })
})

describe('a menu with a pinned group (`pin` on a separator)', () => {
  const chosen = vi.fn()
  const days = (count = 4, ticked = 'Day 3'): MenuItem[] => [
    ...Array.from({ length: count }, (_, i) => ({ id: `day-${i + 1}`, label: `Day ${i + 1}`, checked: `Day ${i + 1}` === ticked })),
    { type: 'separator', pin: true },
    { id: 'new', label: 'New', onSelect: () => chosen('new') },
    { id: 'delete', label: 'Delete', danger: true, onSelect: () => chosen('delete') },
  ]
  const trigger = () => host.querySelector('button')!
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]')
  const labels = (within: Element | null | undefined) => [...(within?.querySelectorAll('[role^="menuitem"]') ?? [])].map((row) => row.textContent)
  const lit = () => {
    const id = menu()!.getAttribute('aria-activedescendant')
    return id ? document.getElementById(id)!.textContent : null
  }
  const key = (name: string) => act(() => void menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
  const openWithMouse = () => {
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    Object.defineProperty(down, 'pointerType', { value: 'mouse' })
    act(() => void trigger().dispatchEvent(down))
  }
  /** No layout here: say where the trigger stands in the window (768 px tall in jsdom). */
  const standAt = (top: number) => {
    trigger().getBoundingClientRect = () => new DOMRect(100, top, 120, 28)
  }

  beforeEach(() => chosen.mockClear())

  it('holds the rows before the line in a part that scrolls, and the line with the rows after it in one that does not', () => {
    render(<MenuButton label="Scenario" items={days()} />)
    openWithMouse()
    const list = menu()!
    expect(list.classList.contains('k-menu--pinned')).toBe(true)
    const [scroll, pinned] = [...list.children]
    expect(list.children).toHaveLength(2)
    expect(scroll.className).toBe('k-menu__scroll')
    expect(pinned.className).toBe('k-menu__pinned')
    expect(labels(scroll)).toEqual(['Day 1', 'Day 2', 'Day 3', 'Day 4'])
    expect(labels(pinned)).toEqual(['New', 'Delete'])
    // The line is the first thing of the part that stays, so it parts the two.
    expect(pinned.firstElementChild?.getAttribute('role')).toBe('separator')
    expect(scroll.querySelector('[role="separator"]')).toBeNull()

    // The two parts say nothing to a screen reader: every row is an item of the one menu, numbered as without the pin.
    expect([scroll, pinned].map((part) => part.getAttribute('role'))).toEqual(['none', 'none'])
    expect([...list.querySelectorAll('[role^="menuitem"]')].map((row) => row.id)).toEqual([0, 1, 2, 3, 5, 6].map((i) => `${list.id}-${i}`))
    expect(list.querySelector('[aria-checked="true"]')?.textContent).toBe('Day 3')
  })

  it('the keyboard walks every row in the order of the list, in and out of the pinned group', () => {
    render(<MenuButton label="Scenario" items={days()} />)
    act(() => trigger().click())
    expect(lit()).toBe('Day 1')
    const walked = []
    for (let i = 0; i < 6; i++) {
      key('ArrowDown')
      walked.push(lit())
    }
    expect(walked).toEqual(['Day 2', 'Day 3', 'Day 4', 'New', 'Delete', 'Day 1'])
    key('ArrowUp')
    expect(lit()).toBe('Delete')
    key('ArrowUp')
    key('ArrowUp')
    expect(lit()).toBe('Day 4')
    key('End')
    expect(lit()).toBe('Delete')
    key('Home')
    expect(lit()).toBe('Day 1')
    // Typing a word finds a pinned row like any other.
    key('n')
    expect(lit()).toBe('New')

    key('Enter')
    expect(menu()).toBeNull()
    expect(chosen.mock.calls).toEqual([['new']])
  })

  it('a pinned row opens its submenu like any other row, and Esc comes back to it', () => {
    const items = days().map((item) =>
      item.type !== 'separator' && item.type !== 'label' && item.id === 'new'
        ? { ...item, onSelect: undefined, submenu: [{ id: 'empty', label: 'Empty', onSelect: () => chosen('empty') }] }
        : item,
    )
    render(<MenuButton label="Scenario" items={items} />)
    act(() => trigger().click())
    key('End')
    key('ArrowUp')
    expect(lit()).toBe('New')
    key('ArrowRight')
    const [list, sub] = [...document.querySelectorAll<HTMLElement>('[role="menu"]')]
    expect(labels(sub)).toEqual(['Empty'])
    // A menu of its own beside the first, not a part of the pinned group.
    expect(list.contains(sub)).toBe(false)
    expect(list.querySelector('.k-menu__pinned [aria-haspopup="menu"]')?.getAttribute('aria-expanded')).toBe('true')
    act(() => void sub.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1)
    expect(lit()).toBe('New')
    key('ArrowRight')
    act(() => void document.querySelectorAll('[role="menu"]')[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    expect(menu()).toBeNull()
    expect(chosen.mock.calls).toEqual([['empty']])
  })

  it('a press on a pinned row chooses it', () => {
    render(<MenuButton label="Scenario" items={days()} />)
    openWithMouse()
    act(() => [...menu()!.querySelectorAll<HTMLElement>('.k-menu__pinned [role="menuitem"]')][1].click())
    expect(menu()).toBeNull()
    expect(chosen.mock.calls).toEqual([['delete']])
  })

  it('keeps to the room beside its trigger: below it, or above where there is more, and follows the window', () => {
    render(<MenuButton label="Scenario" items={days()} />)
    // Near the top: the room below, from 4 px under the trigger to 8 px short of the window's edge.
    standAt(100)
    openWithMouse()
    expect(menu()!.style.maxHeight).toBe('628px')
    // The window changes while the menu is open (the trigger moved down with its bar).
    standAt(300)
    act(() => void window.dispatchEvent(new Event('resize')))
    expect(menu()!.style.maxHeight).toBe('428px')
    key('Escape')

    // Near the bottom there is more room above: 600 less the gap of 4 and the margin of 8.
    standAt(600)
    openWithMouse()
    expect(menu()!.style.maxHeight).toBe('588px')
    key('Escape')

    // In a window too low for it the menu is not squeezed away: it keeps 240 px and lies over its trigger.
    const height = window.innerHeight
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true })
    try {
      standAt(140)
      openWithMouse()
      expect(menu()!.style.maxHeight).toBe('240px')
      key('Escape')
      // And never taller than the window less its margins, as every menu.
      Object.defineProperty(window, 'innerHeight', { value: 200, configurable: true })
      standAt(90)
      openWithMouse()
      expect(menu()!.style.maxHeight).toBe('184px')
      key('Escape')
    } finally {
      Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
    }
  })

  it('without the pin a menu is what it was: its rows are its children and it is placed whole', () => {
    const plain = days().map((item) => (item.type === 'separator' ? ({ type: 'separator' } as const) : item))
    render(<MenuButton label="Scenario" items={plain} />)
    standAt(100)
    openWithMouse()
    const list = menu()!
    expect(list.className).toBe('k-menu')
    expect([...list.children].map((child) => child.getAttribute('role'))).toEqual([
      'menuitemcheckbox',
      'menuitemcheckbox',
      'menuitemcheckbox',
      'menuitemcheckbox',
      'separator',
      'menuitem',
      'menuitem',
    ])
    expect(list.style.maxHeight).toBe('')
    key('Escape')

    // A pin with nothing before it, or nothing after it, pins nothing: it is a line like any other.
    for (const items of [
      [{ type: 'separator', pin: true }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
      [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { type: 'separator', pin: true }],
    ] satisfies MenuItem[][]) {
      render(<MenuButton label="Scenario" items={items} />)
      openWithMouse()
      expect(menu()!.className).toBe('k-menu')
      expect(menu()!.querySelectorAll(':scope > [role="menuitem"]')).toHaveLength(2)
      expect(menu()!.querySelectorAll(':scope > [role="separator"]')).toHaveLength(1)
      expect(menu()!.style.maxHeight).toBe('')
      key('Escape')
    }
  })

  it('a menu at a point pins its group too, and is placed whole there as before', () => {
    render(<ContextMenu items={days()} position={{ x: 300, y: 300 }} onClose={() => {}} />)
    expect(labels(menu()!.querySelector('.k-menu__scroll'))).toEqual(['Day 1', 'Day 2', 'Day 3', 'Day 4'])
    expect(labels(menu()!.querySelector('.k-menu__pinned'))).toEqual(['New', 'Delete'])
    expect(menu()!.style.maxHeight).toBe('')
  })

  describe('with startAtChecked, in a list longer than its room', () => {
    /** The layout jsdom does not do: rows of 26 px, under 4 px of padding, in a part 200 px tall that holds 30 of them. */
    const ROW = 26
    const PAD = 4
    const laid = ['scrollHeight', 'clientHeight', 'offsetHeight', 'offsetTop', 'offsetParent'] as const
    const proto = HTMLElement.prototype as unknown as Record<string, unknown>
    const before = laid.map((name) => Object.getOwnPropertyDescriptor(proto, name))
    const rowIndex = (el: Element) => Number(el.id.slice(el.id.lastIndexOf('-') + 1))
    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('k-menu__scroll') ? 30 * ROW : this.classList.contains('k-menu') ? 34 * ROW : 0
        },
      })
      Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('k-menu__scroll') ? 200 : this.classList.contains('k-menu') ? 304 : 0
        },
      })
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('k-menu__item') ? ROW : 0
        },
      })
      // Offsets are from the menu, the positioned box around the rows and around the part that scrolls.
      Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('k-menu__item') ? PAD + rowIndex(this) * ROW : this.classList.contains('k-menu__scroll') ? PAD : 0
        },
      })
      Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
        configurable: true,
        get(this: HTMLElement) {
          return this.classList.contains('k-menu') ? null : this.closest('.k-menu')
        },
      })
    })
    afterEach(() => {
      // What jsdom had of its own on this prototype comes back; what it inherits is uncovered again.
      laid.forEach((name, i) => {
        const was = before[i]
        if (was) Object.defineProperty(proto, name, was)
        else delete proto[name]
      })
    })

    it('opened with the pointer, the ticked row is brought to the middle of the part that scrolls', () => {
      render(<MenuButton label="Scenario" startAtChecked items={days(30, 'Day 21')} />)
      openWithMouse()
      // Row 21 begins 520 px down the part that scrolls; half of what is left of 200 px beside its 26 stands above it.
      expect(menu()!.querySelector<HTMLElement>('.k-menu__scroll')!.scrollTop).toBe(20 * ROW - (200 - ROW) / 2)
      expect(menu()!.scrollTop).toBe(0)
      // And the first arrow goes on from there.
      key('ArrowDown')
      expect(lit()).toBe('Day 22')
    })

    it('a menu with no pinned group scrolls itself to the ticked row', () => {
      const plain = days(30, 'Day 21').filter((item) => item.type !== 'separator')
      render(<MenuButton label="Scenario" startAtChecked items={plain} />)
      openWithMouse()
      // The menu is what scrolls here, and its padding scrolls with the rows.
      expect(menu()!.scrollTop).toBe(PAD + 20 * ROW - (304 - ROW) / 2)
    })

    it('a ticked row near the top leaves the list at its top', () => {
      render(<MenuButton label="Scenario" startAtChecked items={days(30, 'Day 2')} />)
      openWithMouse()
      expect(menu()!.querySelector<HTMLElement>('.k-menu__scroll')!.scrollTop).toBe(0)
    })

    it('opened from the keyboard, or without startAtChecked, the list stays at its top', () => {
      render(<MenuButton label="Scenario" startAtChecked items={days(30, 'Day 21')} />)
      act(() => trigger().click())
      expect(lit()).toBe('Day 1')
      expect(menu()!.querySelector<HTMLElement>('.k-menu__scroll')!.scrollTop).toBe(0)
      key('Escape')

      render(<MenuButton label="Scenario" items={days(30, 'Day 21')} />)
      openWithMouse()
      expect(menu()!.querySelector<HTMLElement>('.k-menu__scroll')!.scrollTop).toBe(0)
    })
  })
})

describe('MenuButton: which way the menu opens (`side`)', () => {
  const trigger = () => host.querySelector('button')!
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]')
  const close = () => act(() => void menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
  /** No layout here: say where the trigger stands in the window (1024 x 768 in jsdom), then open with the mouse. */
  const openAt = (top: number) => {
    trigger().getBoundingClientRect = () => new DOMRect(100, top, 120, 28)
    const down = new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })
    Object.defineProperty(down, 'pointerType', { value: 'mouse' })
    act(() => void trigger().dispatchEvent(down))
    return menu()!
  }
  const pinned: MenuItem[] = [...ITEMS, { type: 'separator', pin: true }, { id: 'new', label: 'New' }]

  it('below by default, as before', () => {
    render(<MenuButton label="What if" items={ITEMS} />)
    const list = openAt(400)
    expect(list.dataset.side).toBe('bottom')
    // 4 px under the trigger's lower edge, its left edge on the trigger's.
    expect([list.style.left, list.style.top]).toEqual(['100px', '432px'])
  })

  it('side="top" opens it above the trigger, and it still flips when there is no room there', () => {
    render(<MenuButton label="What if" side="top" items={ITEMS} />)
    const list = openAt(400)
    expect(list.dataset.side).toBe('top')
    // 4 px over the trigger's upper edge (the menu has no height without layout).
    expect([list.style.left, list.style.top]).toEqual(['100px', '396px'])
    close()
    // At the top of the window there is no room above: below, as the default would.
    expect(openAt(2).dataset.side).toBe('bottom')
  })

  it('side="right" and "left" open it beside the trigger, top edges in line', () => {
    render(<MenuButton label="What if" side="right" items={ITEMS} />)
    let list = openAt(400)
    expect(list.dataset.side).toBe('right')
    expect([list.style.left, list.style.top]).toEqual(['224px', '400px'])
    close()

    render(<MenuButton label="What if" icon={<i />} side="left" items={ITEMS} />)
    list = openAt(400)
    expect(list.dataset.side).toBe('left')
    expect([list.style.left, list.style.top]).toEqual(['96px', '400px'])
  })

  it('a menu with a pinned group keeps to the room on the side it was asked for', () => {
    render(<MenuButton label="Scenario" side="top" items={pinned} />)
    // 300 px down the window: the room above, less the gap of 4 and the margin of 8, where the default takes the 428 below.
    expect(openAt(300).style.maxHeight).toBe('288px')
    close()
    // Too little above for a list and more below: the room below, as a menu that opens downwards goes above.
    expect(openAt(100).style.maxHeight).toBe('628px')
    close()

    // Beside its trigger it has the window's whole height and lies over nothing: placed whole, like a menu at a point.
    render(<MenuButton label="Scenario" side="right" items={pinned} />)
    const list = openAt(300)
    expect(list.classList.contains('k-menu--pinned')).toBe(true)
    expect(list.style.maxHeight).toBe('')
  })
})

describe('a row with a note (`note` on an item)', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')]
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]')!
  const key = (name: string) => act(() => void menu().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
  const lit = () => {
    const id = menu().getAttribute('aria-activedescendant')
    return id ? document.getElementById(id)!.querySelector('.k-menu__label')!.textContent : null
  }
  const SCENARIOS: MenuItem[] = [
    { id: 'close', label: 'Month-end close', note: 'told in 12 steps', description: 'Acme closes its books.', checked: true },
    { id: 'budget', label: 'A budget runs out', note: '40 at once', checked: false },
    { id: 'day', label: 'A working day', description: 'Built in.', checked: false },
    { id: 'plain', label: 'Tidy up', checked: false },
  ]

  it('stands on the label\'s line, before the second line, and is read in that order', () => {
    render(<MenuButton label="Scenario" items={SCENARIOS} />)
    act(() => host.querySelector('button')!.click())
    const [both, noteOnly] = rows()

    // With a second line: the label and the note share the first line of the text, the description is under them.
    const text = both.querySelector('.k-menu__text')!
    expect([...text.children].map((child) => child.className)).toEqual(['k-menu__head', 'k-menu__desc'])
    expect([...text.firstElementChild!.children].map((child) => [child.className, child.textContent])).toEqual([
      ['k-menu__label', 'Month-end close'],
      ['k-menu__note', 'told in 12 steps'],
    ])
    expect(both.className).toBe('k-menu__item k-menu__item--two')
    // What a screen reader hears of the row: the name, the note, then what it is about.
    expect([...both.querySelectorAll('.k-menu__label, .k-menu__note, .k-menu__desc')].map((part) => part.textContent)).toEqual([
      'Month-end close',
      'told in 12 steps',
      'Acme closes its books.',
    ])

    // Without one: the two stand where the label alone would, in a row that may grow by a line.
    expect(noteOnly.querySelector('.k-menu__text')).toBeNull()
    expect([...noteOnly.querySelector('.k-menu__head')!.children].map((child) => child.textContent)).toEqual(['A budget runs out', '40 at once'])
    expect(noteOnly.className).toBe('k-menu__item k-menu__item--note')
  })

  it('a row without a note is what it was', () => {
    render(<MenuButton label="Scenario" items={SCENARIOS} />)
    act(() => host.querySelector('button')!.click())
    const [, , described, plain] = rows()
    expect(described.className).toBe('k-menu__item k-menu__item--two')
    expect([...described.querySelector('.k-menu__text')!.children].map((child) => child.className)).toEqual(['k-menu__label', 'k-menu__desc'])
    expect(plain.className).toBe('k-menu__item')
    expect([...plain.children].map((child) => child.className)).toEqual(['k-menu__lead', 'k-menu__label'])
    expect(menu().querySelectorAll('.k-menu__head')).toHaveLength(2)
  })

  it('typing a word finds a row by its label, never by its note', () => {
    render(<MenuButton label="Scenario" items={SCENARIOS} />)
    act(() => host.querySelector('button')!.click())
    expect(lit()).toBe('Month-end close')
    // "told in 12 steps" and "40 at once" are notes: no label begins with t or with 4.
    key('t')
    expect(lit()).toBe('Tidy up')
    wait(1200)
    key('4')
    expect(lit()).toBe('Tidy up')
    wait(1200)
    key('a')
    expect(lit()).toBe('A budget runs out')
  })

  it('a note on a row of a submenu and on a row that is switched off', () => {
    render(
      <MenuButton
        label="New"
        items={[
          { id: 'ways', label: 'New', submenu: [{ id: 'day', label: 'With a load', note: 'a working day' }] },
          { id: 'off', label: 'From the selection', note: 'nothing selected', disabled: true },
        ]}
      />,
    )
    act(() => host.querySelector('button')!.click())
    const off = rows()[1]
    expect(off.getAttribute('aria-disabled')).toBe('true')
    expect(off.querySelector('.k-menu__note')?.textContent).toBe('nothing selected')
    key('ArrowRight')
    const sub = document.querySelectorAll('[role="menu"]')[1]
    expect(sub.querySelector('.k-menu__note')?.textContent).toBe('a working day')
  })
})

describe('a row that is ticked and has a picture (`checked` with `icon`)', () => {
  const sample = (name: string) => <i data-sample={name} />
  const COLOURS: MenuItem[] = [
    { id: 'blueprint', label: 'Blueprint', icon: sample('blueprint'), checked: true },
    { id: 'paper', label: 'Paper', icon: sample('paper'), checked: false },
    { id: 'plain', label: 'No colour', checked: true },
  ]
  /** What stands in a row, in its order: a picture, a tick, or its words. */
  const parts = (row: Element) =>
    [...row.children].map((part) => (part.querySelector('[data-sample]') ? 'picture' : part.querySelector('svg') ? 'tick' : part.textContent))
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menu"] [role^="menuitem"]')]

  beforeEach(() => {
    render(<MenuButton label="Canvas colour" items={COLOURS} />)
    act(() => host.querySelector('button')!.click())
  })

  it('shows both: the picture where every row has it, and the tick after its words', () => {
    expect(parts(rows()[0])).toEqual(['picture', 'Blueprint', 'tick'])
  })

  it('a row with a picture that is not ticked shows the picture alone', () => {
    expect(parts(rows()[1])).toEqual(['picture', 'Paper'])
  })

  it('a ticked row without a picture is ticked where it always was, before its words', () => {
    expect(parts(rows()[2])).toEqual(['tick', 'No colour'])
  })
})

describe('a mouse’s press on a MenuButton and its release (press, drag onto a row, release)', () => {
  const chosen = vi.fn()
  const rows: MenuItem[] = ['Set a breakpoint', 'Delete'].map((label) => ({ id: label, label, onSelect: () => chosen(label) }))
  const PRESSED = { x: 100, y: 100 }
  /** The mouse's event at a point of the window, on what lies under the pointer there. */
  const mouse = (type: 'pointerdown' | 'pointerup', under: Element, at: { x: number; y: number }) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void under.dispatchEvent(event))
  }
  const row = (label: string) => [...document.querySelectorAll('[role="menuitem"]')].find((item) => item.textContent === label)!
  const menu = () => document.querySelector('[role="menu"]')

  beforeEach(() => {
    chosen.mockClear()
    // Every press an earlier case of this file left held is let go, over nothing: a release is heard by each press still held.
    window.dispatchEvent(new Event('pointerup'))
    render(<MenuButton label="Tools for this selection" icon={<i />} items={rows} />)
    mouse('pointerdown', host.querySelector('button')!, PRESSED)
  })

  it('held half a second and let go where it was pressed, on a row the menu laid under the pointer: the menu stands open and no row ran', () => {
    wait(500)
    mouse('pointerup', row('Set a breakpoint'), PRESSED)
    expect(chosen).not.toHaveBeenCalled()
    expect(menu()).not.toBeNull()
  })

  it('let go on a row the pointer travelled to: that row runs and the menu closes', () => {
    mouse('pointerup', row('Delete'), { x: PRESSED.x, y: PRESSED.y + 40 })
    expect(chosen.mock.calls).toEqual([['Delete']])
    expect(menu()).toBeNull()
  })
})
