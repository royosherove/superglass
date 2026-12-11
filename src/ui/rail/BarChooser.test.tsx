// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useKeeping } from '../../persistence/status'
import { BarChooser } from './BarChooser'
import type { BarChooserProps } from './BarChooser'
import { packGroups } from './packGroups'

/**
 * "On the left bar": the list that stands in the Library in place of the shapes, a tick for each pack that ships
 * shapes. What a tick does to the bar itself is held where the bar is drawn (src/ui/ToolRail.test.tsx).
 */

const KEY = 'superglass.railPacks'
const PACKS = packGroups()

let host: HTMLDivElement
let root: Root
const onBack = vi.fn()
const onType = vi.fn()

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.clearAllMocks()
  // The ticks are in use until they are read anew over a browser that keeps none, as a practice session reads them.
  localStorage.clear()
  act(() => useKeeping.setState({ browserCopy: 'practice' }))
  act(() => useKeeping.setState({ browserCopy: 'kept' }))
})

function show(props: Partial<BarChooserProps> = {}): void {
  act(() => root.render(<BarChooser takesKeys={false} onBack={onBack} onType={onType} {...props} />))
}

const list = () => host.querySelector<HTMLElement>('[role="group"]')!
const ticks = () => [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
const rows = () => ticks().map((tick) => [...(tick.closest('label')?.querySelectorAll('.k-check__label > span') ?? [])].map((part) => part.textContent))
const ticked = () => ticks().flatMap((tick, at) => (tick.checked ? [PACKS[at].group] : []))
const button = (words: string) => [...host.querySelectorAll('button')].find((one) => one.textContent?.startsWith(words))
const click = (element: Element | undefined) => act(() => (element as HTMLElement).click())
const key = (on: Element, name: string) => act(() => void on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))

describe('the list “On the left bar”', () => {
  it('names every pack that ships shapes, from A to Z, under its title, each with a tick and the count of its shapes; before a choice every pack is ticked but Flow and Architecture', () => {
    show()
    expect(list().getAttribute('aria-labelledby')).toBe(host.querySelector('h3')?.id)
    expect(host.querySelector('h3')?.textContent).toBe('On the left bar')
    expect(rows()).toEqual(PACKS.map((pack) => [pack.group, String(pack.concepts.length)]))
    expect([rows()[0][0], rows()[3][0]]).toEqual(['Abstract bindings', 'Agents'])
    // A screen reader hears the count in words.
    expect(ticks().map((tick) => tick.getAttribute('aria-label'))).toEqual(PACKS.map((pack) => `${pack.group}, ${pack.concepts.length} shapes`))
    expect(PACKS.map((pack) => pack.group).filter((name) => !ticked().includes(name))).toEqual(['Architecture', 'Flow'])
  })

  it('keeps a tick the moment it is taken off or put on, under the pack’s folder', () => {
    show()
    const at = (name: string) => ticks()[PACKS.findIndex((pack) => pack.group === name)]
    click(at('Agents'))
    expect(at('Agents').checked).toBe(false)
    expect(localStorage.getItem(KEY)).toBe('{"agents":false}')
    click(at('C4 model'))
    click(at('Flow'))
    expect([at('C4 model').checked, at('Flow').checked]).toEqual([false, true])
    expect(localStorage.getItem(KEY)).toBe('{"agents":false,"c4":false,"flow":true}')
    click(at('Agents'))
    expect(PACKS.map((pack) => pack.group).filter((name) => !ticked().includes(name))).toEqual(['Architecture', 'C4 model'])
  })

  it('takes every tick off by “Untick all”, which then reads “Tick all” and puts every tick on', () => {
    show()
    expect([button('Untick all') !== undefined, button('Tick all')]).toEqual([true, undefined])
    click(button('Untick all'))
    expect(ticked()).toEqual([])
    expect([button('Untick all'), button('Tick all') !== undefined]).toEqual([undefined, true])
    // One tick, and the row offers to take it off again.
    click(ticks()[5])
    expect([ticked(), button('Untick all') !== undefined]).toEqual([[PACKS[5].group], true])
    click(button('Untick all'))
    click(button('Tick all'))
    expect(ticked()).toEqual(PACKS.map((pack) => pack.group))
  })

  it('asks for the shapes by “Back to all shapes” and by Esc, which goes no further; shows Esc as that button’s key', () => {
    show()
    const back = button('Back to all shapes')
    expect(back?.querySelector('kbd')?.textContent).toMatch(/^Esc/)
    click(back)
    expect(onBack).toHaveBeenCalledTimes(1)
    // The Library around the list closes on an Esc that reaches it.
    const reached = vi.fn()
    document.body.addEventListener('keydown', reached)
    key(ticks()[2], 'Escape')
    document.body.removeEventListener('keydown', reached)
    expect(onBack).toHaveBeenCalledTimes(2)
    expect(reached).not.toHaveBeenCalled()
    expect(onType).not.toHaveBeenCalled()
  })

  it('hands a typed character on to the search; Space, Tab, an arrow and a letter with Ctrl or Cmd stay with the list', () => {
    show()
    for (const name of [' ', 'Tab', 'ArrowDown', 'Enter']) key(ticks()[0], name)
    act(() => void ticks()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'a', metaKey: true, bubbles: true, cancelable: true })))
    act(() => void ticks()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true })))
    expect(onType).not.toHaveBeenCalled()
    key(ticks()[0], 'k')
    key(ticks()[0], '4')
    expect(onType.mock.calls).toEqual([['k'], ['4']])
    expect(onBack).not.toHaveBeenCalled()
  })

  it('takes the keys at its first tick where the keys opened it, and leaves them where they are where a pointer did', () => {
    const elsewhere = document.body.appendChild(document.createElement('input'))
    elsewhere.focus()
    show()
    expect(document.activeElement).toBe(elsewhere)
    act(() => root.unmount())
    root = createRoot(host)
    show({ takesKeys: true })
    expect(document.activeElement).toBe(ticks()[0])
    elsewhere.remove()
  })
})
