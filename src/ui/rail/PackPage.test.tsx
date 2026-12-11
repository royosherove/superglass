// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { packFacts } from '../../model/packFacts'
import type { PackFacts } from '../../model/packFacts'
import { plural } from '../chrome/statusText'
import { PackPage } from './PackPage'
import type { PackPageProps } from './PackPage'
import type { PickEntry } from './pick'

/**
 * A pack's page in the Library: what the pack's own files say of it and of each of its shapes, as plain text,
 * with a row for each shape that takes the shape in hand.
 */

const rowsOf = (pack: PackFacts): PickEntry[] => pack.shapes.map(({ id, name, hint }) => ({ id, name, hint, kind: 'box' }))
const [FIRST] = packFacts()
const SHAPES = rowsOf(FIRST)

let host: HTMLDivElement
let root: Root
const heard = { onPress: vi.fn(), onCarry: vi.fn(), onPick: vi.fn(), onBack: vi.fn(), onType: vi.fn() }

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // No layout here: a row that is kept in sight only asks for it.
  Element.prototype.scrollIntoView = () => undefined
  Element.prototype.hasPointerCapture = () => false
  for (const one of Object.values(heard)) one.mockClear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function show(props: Partial<PackPageProps> = {}): void {
  act(() => root.render(<PackPage facts={FIRST} shapes={SHAPES} armed={null} takesKeys={false} {...heard} {...props} />))
}

const page = () => host.querySelector<HTMLElement>('[data-pack-page]')!
const texts = (selector: string) => [...page().querySelectorAll(selector)].map((one) => one.textContent)
const rows = () => [...page().querySelectorAll<HTMLElement>('[data-pick]')]
const list = () => page().querySelector<HTMLElement>('[role="listbox"]')!
const lit = () => rows().filter((row) => row.hasAttribute('data-active')).map((row) => row.getAttribute('data-pick'))
const back = () => [...page().querySelectorAll('button')].find((one) => one.textContent?.startsWith('Back to all shapes'))

function key(on: Element, name: string, more: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })
  act(() => void on.dispatchEvent(event))
  return event
}

/** What a mouse does on a row: `type` is the event's name. */
function mouse(on: Element, type: string, more: MouseEventInit = {}): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...more })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void on.dispatchEvent(event))
}

it('shows of each pack that ships its name, its sentence, when to use it, how its shapes go together, its count and a row for each shape with its name and what it means, in the pack’s own words', () => {
  for (const pack of packFacts()) {
    show({ facts: pack, shapes: rowsOf(pack) })
    expect(texts('h3'), pack.id).toEqual([pack.name])
    expect(texts('h4'), pack.id).toEqual([
      ...(pack.use === undefined ? [] : ['When to use it']),
      ...(pack.together === undefined ? [] : ['How the shapes go together']),
      plural(pack.shapes.length, 'shape'),
    ])
    expect(texts('p'), pack.id).toEqual([pack.about, pack.use, pack.together].filter((text) => text !== undefined))
    expect(rows().map((row) => [row.getAttribute('data-pick'), row.querySelector('.pick__name')?.textContent, row.querySelector('.pick__hint')?.textContent]), pack.id).toEqual(
      pack.shapes.map(({ id, name, hint }) => [id, name, hint]),
    )
    expect(back(), pack.id).toBeDefined()
  }
})

it('lays every word of a pack as text: a name, a sentence or a hint with markup in it shows as its letters and makes no element', () => {
  const markup = '<img src="x" onerror="alert(1)"> <b>bold</b> <a href="x">a link</a> [a link](x) `code` # no heading'
  const facts = { name: `Name ${markup}`, about: `About ${markup}`, use: `Use ${markup}`, together: `Together ${markup}` }
  show({ facts, shapes: [{ id: 'one', name: `Shape ${markup}`, hint: `Hint ${markup}`, kind: 'box' }] })
  expect(page().querySelectorAll('img, b, a, code, script, iframe, h1, h2')).toHaveLength(0)
  expect(texts('h3')).toEqual([facts.name])
  expect(texts('p')).toEqual([facts.about, facts.use, facts.together])
  expect([texts('.pick__name'), texts('.pick__hint')]).toEqual([[`Shape ${markup}`], [`Hint ${markup}`]])
})

it('leaves out a heading whose text the pack does not say, and says “1 shape” of a pack of one', () => {
  show({ facts: { name: 'Small', about: 'One shape and no more.' }, shapes: SHAPES.slice(0, 1) })
  expect(texts('h4')).toEqual(['1 shape'])
  expect(texts('p')).toEqual(['One shape and no more.'])
})

it('names itself and its rows for a screen reader with the pack’s own words: the page by the pack’s name, the rows by the name and the count, described by the pack’s sentence', () => {
  show()
  const said = (ids: string | null) => (ids ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)
  expect([page().getAttribute('role'), said(page().getAttribute('aria-labelledby'))]).toEqual(['group', [FIRST.name]])
  expect(said(list().getAttribute('aria-labelledby'))).toEqual([FIRST.name, plural(SHAPES.length, 'shape')])
  expect(said(list().getAttribute('aria-describedby'))).toEqual([FIRST.about])
})

it('hands a press on a row on as the list of shapes does: the press takes the shape in hand, with Shift to keep it, and a click chooses it', () => {
  show()
  const [first, second] = rows()
  mouse(first, 'pointerdown')
  mouse(second, 'pointerdown', { shiftKey: true })
  mouse(second, 'click')
  expect(heard.onPress.mock.calls).toEqual([[SHAPES[0], false], [SHAPES[1], true]])
  expect(heard.onPick.mock.calls).toEqual([[SHAPES[1], false]])
})

it('opened by the pointer, takes no keys and lights no row until the pointer is on one; the row of the shape in hand is marked', () => {
  show({ armed: SHAPES[1].id })
  expect([page().contains(document.activeElement), lit(), list().getAttribute('aria-activedescendant')]).toEqual([false, [], null])
  expect(rows().filter((row) => row.classList.contains('is-armed')).map((row) => row.getAttribute('data-pick'))).toEqual([SHAPES[1].id])
  mouse(rows()[2], 'pointermove')
  expect(lit()).toEqual([SHAPES[2].id])
})

it('opened by a key, has the keys on its rows with the first lit: Down and Up walk them, Enter takes the lit shape, a typed letter goes on to the search field, and Esc asks for the shapes and goes no further', () => {
  const beyond = vi.fn()
  document.addEventListener('keydown', beyond)
  try {
    show({ takesKeys: true })
    expect(document.activeElement).toBe(list())
    expect([lit(), list().getAttribute('aria-activedescendant')]).toEqual([[SHAPES[0].id], rows()[0].id])
    key(list(), 'ArrowDown')
    expect([lit(), list().getAttribute('aria-activedescendant')]).toEqual([[SHAPES[1].id], rows()[1].id])
    key(list(), 'ArrowUp')
    key(list(), 'ArrowUp')
    expect(lit(), 'up from the first row is the last one').toEqual([SHAPES.at(-1)?.id])
    key(list(), 'Enter')
    key(list(), 'Enter', { shiftKey: true })
    expect(heard.onPick.mock.calls).toEqual([[SHAPES.at(-1), false], [SHAPES.at(-1), true]])

    expect(key(list(), 'd').defaultPrevented).toBe(true)
    // Space presses the button that the keyboard is on.
    expect(key(back()!, ' ').defaultPrevented).toBe(false)
    expect(heard.onType.mock.calls).toEqual([['d']])

    beyond.mockClear()
    key(back()!, 'Escape')
    expect([heard.onBack.mock.calls.length, beyond.mock.calls.length]).toEqual([1, 0])
  } finally {
    document.removeEventListener('keydown', beyond)
  }
})

it('shows where the keys are only while its rows have them: the keys that come to the rows of a page that the pointer opened light its first row, and going on to “Back to all shapes” takes the keyboard’s mark off the lit row', () => {
  show()
  const marked = () => list().hasAttribute('data-keyboard')
  expect([lit(), marked()]).toEqual([[], false])
  act(() => list().focus())
  expect([lit(), marked(), list().getAttribute('aria-activedescendant')]).toEqual([[SHAPES[0].id], true, rows()[0].id])
  key(list(), 'ArrowDown')
  act(() => back()?.focus())
  expect([lit(), marked()]).toEqual([[SHAPES[1].id], false])
  // Back on the rows, the keys are where they were.
  act(() => list().focus())
  expect([lit(), marked()]).toEqual([[SHAPES[1].id], true])
})

it('takes the keys without rolling: a page that a key asked for stands at its head, with what the pack says over its rows', () => {
  const focused = vi.spyOn(HTMLElement.prototype, 'focus')
  try {
    show({ takesKeys: true })
    expect(document.activeElement).toBe(list())
    expect(focused.mock.calls).toEqual([[{ preventScroll: true }]])
  } finally {
    focused.mockRestore()
  }
})

it('stands at its head again when the keys come back to its first row, and stays as it is rolled for any other row', () => {
  show({ takesKeys: true })
  const rolls = page().querySelector<HTMLElement>('.rail-pack__body')!
  key(list(), 'ArrowDown')
  key(list(), 'ArrowDown')
  rolls.scrollTop = 200
  key(list(), 'ArrowUp')
  expect([lit(), rolls.scrollTop]).toEqual([[SHAPES[1].id], 200])
  key(list(), 'ArrowUp')
  expect([lit(), rolls.scrollTop]).toEqual([[SHAPES[0].id], 0])
})

it('brings the shapes back by its button “Back to all shapes”, which says the key Esc', () => {
  show()
  expect(back()?.textContent).toBe('Back to all shapesEsc')
  act(() => back()?.click())
  expect(heard.onBack).toHaveBeenCalledTimes(1)
})
