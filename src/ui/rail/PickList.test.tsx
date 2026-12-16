// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PickSection } from './pick'
import { PickList } from './PickList'
import type { PickListProps } from './PickList'

/**
 * The title over a section of a pick list. It is only read, unless the list hands `onTitle`: then the words of a
 * section that says what it is are a button that asks for more of it.
 */

const SECTIONS: PickSection[] = [
  { title: 'Recently used', rows: [{ entry: { id: 'box', name: 'Box', hint: 'A plain box', kind: 'box' }, index: 0 }] },
  { title: 'C4 model', about: 'The C4 model as shapes. 10 shapes.', rows: [{ entry: { id: 'c4-person', name: 'C4 person', hint: 'Someone using the system', kind: 'ellipse' }, index: 1 }] },
]

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView = () => undefined
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function titles(props: Partial<PickListProps> = {}): HTMLElement[] {
  const nothing = () => undefined
  act(() => root.render(<PickList id="list" sections={SECTIONS} active={0} keyboard onHover={nothing} onPress={nothing} onCarry={nothing} onPick={nothing} {...props} />))
  return [...host.querySelectorAll<HTMLElement>('.picks__title')]
}

it('makes the words of a title a button named “About <title>”, with a chevron after them, where the list hands `onTitle` and the section says what it is; a press says the title and whether a key made it', () => {
  const onTitle = vi.fn()
  const [recent, pack] = titles({ onTitle })
  // A section that says nothing of itself has nothing more to show.
  expect(recent.outerHTML).toBe('<div class="picks__title" aria-hidden="true">Recently used</div>')

  const button = pack.querySelector('button')
  expect([pack.getAttribute('aria-hidden'), pack.children.length, button?.type, button?.getAttribute('aria-label'), button?.textContent]).toEqual([null, 1, 'button', 'About C4 model', 'C4 model'])
  expect([...(button?.children ?? [])].map((part) => [part.tagName.toLowerCase(), part.getAttribute('aria-hidden')])).toEqual([['span', null], ['svg', 'true']])
  // The list is driven from its search field: its titles add no stops to the Tab key.
  expect(button?.tabIndex).toBe(-1)

  act(() => void button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))
  act(() => button?.click())
  expect(onTitle.mock.calls).toEqual([['C4 model', false], ['C4 model', true]])
})

it('leaves a title as it was in a list that hands no `onTitle`: read only, hidden from a screen reader, with no button and no chevron', () => {
  expect(titles().map((title) => title.outerHTML)).toEqual([
    '<div class="picks__title" aria-hidden="true">Recently used</div>',
    '<div class="picks__title" aria-hidden="true"><span>C4 model</span></div>',
  ])
})

it('says the key of a section where it has one, not its title, so that two sections of one title are told apart; the button is named as the section says, and “About <title>” where it says nothing', () => {
  const onTitle = vi.fn()
  const row = (id: string, index: number) => ({ entry: { id, name: id, hint: '', kind: 'box' as const }, index })
  const sections: PickSection[] = [
    { title: 'Kiro', key: 'Kiro', about: 'A pack of the app.', rows: [row('a', 0)] },
    { title: 'Kiro', key: 'packs/mine', about: 'One of your packs.', buttonName: 'About your pack Kiro', rows: [row('b', 1)] },
  ]
  const buttons = titles({ sections, onTitle }).map((title) => title.querySelector('button'))
  expect(buttons.map((button) => [button?.getAttribute('aria-label'), button?.textContent])).toEqual([['About Kiro', 'Kiro'], ['About your pack Kiro', 'Kiro']])
  for (const button of buttons) act(() => button?.click())
  expect(onTitle.mock.calls).toEqual([['Kiro', true], ['packs/mine', true]])
})
