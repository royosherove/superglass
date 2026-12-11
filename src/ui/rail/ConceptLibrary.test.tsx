// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONCEPT_GROUPS, createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { AWS_SECTION } from './aws'
import { ConceptLibrary } from './ConceptLibrary'
import type { ConceptLibraryProps } from './ConceptLibrary'
import { packGroups } from './packGroups'
import { forgetRecentConcepts } from './recent'

/**
 * The Library as it opens from its button: its sections by pack or by category, the two words that choose between
 * them, and what stays lit when they change.
 */

const KEY = 'superglass.shapeGrouping'
const PACKS = packGroups().map((pack) => pack.group)

let host: HTMLDivElement
let root: Root
/** What asked to be brought into sight, in the order it asked. */
const broughtIntoSight: Element[] = []

beforeAll(() => {
  // No layout here: a row that is "kept in sight" only asks for it, and a frame is the next task.
  Element.prototype.scrollIntoView = function (this: Element) {
    broughtIntoSight.push(this)
  }
  Element.prototype.hasPointerCapture = () => false
  window.requestAnimationFrame = ((run: FrameRequestCallback) => window.setTimeout(() => run(0), 0)) as typeof window.requestAnimationFrame
})

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // A browser that never chose.
  chooseShapeGrouping('pack')
  localStorage.clear()
  forgetRecentConcepts()
  const doc = createDocument('The Library')
  doc.settings.shapeTheme = 'tiles'
  useDoc.getState().setDocument(doc)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

const button = () => document.querySelector<HTMLButtonElement>('[data-rail="library"]')!
const library = () => document.querySelector<HTMLElement>('.rail-library')
const titles = () => [...(library()?.querySelectorAll<HTMLElement>('.picks__title') ?? [])]
const sections = () => [...(library()?.querySelectorAll('[data-section]') ?? [])].map((section) => section.getAttribute('data-section'))
const indexRows = () => [...(library()?.querySelectorAll<HTMLButtonElement>('[data-section-jump]') ?? [])]
const index = () => indexRows().map((row) => row.getAttribute('data-section-jump'))
const pair = () => document.querySelector<HTMLElement>('[role="radiogroup"][aria-label="Group shapes"]')
const words = () => [...(pair()?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [])]
const chosen = () => words().find((word) => word.getAttribute('aria-checked') === 'true')?.textContent ?? null
const field = () => document.querySelector<HTMLInputElement>('input[aria-label="Search concepts"]')!
const lit = () => library()?.querySelector('[data-pick][data-active]')?.getAttribute('data-pick') ?? null

const indexBar = () => library()?.querySelector<HTMLElement>('.rail-library__index') ?? null
/** Which edges of the index say that it goes on: [its head, its foot]. */
const goesOn = () => [indexBar()?.hasAttribute('data-more-above'), indexBar()?.hasAttribute('data-more-below')]

/** No layout here: the index is given its length, its room and how far it has rolled by hand. */
function indexMeasures(content: number, shown: number): { rollTo: (scrolled: number) => void } {
  let rolled = 0
  const ofIndex = (el: Element, size: number) => (el.matches('.rail-library__index') ? size : 0)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    return ofIndex(this, content)
  })
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return ofIndex(this, shown)
  })
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
    return ofIndex(this, rolled)
  })
  return {
    rollTo(scrolled) {
      rolled = scrolled
      act(() => void indexBar()?.dispatchEvent(new Event('scroll')))
    },
  }
}

function click(element: Element | null | undefined): void {
  if (!element) throw new Error('nothing to click')
  act(() => (element as HTMLElement).click())
}

/** What a tooltip tells a mouse that rests on `element` for longer than the kit's pause: its words, or null where none comes. */
function saidAtRest(element: Element | undefined): string | null {
  if (!element) throw new Error('nothing to rest on')
  const mouse = (type: string) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'pointerType', { value: 'mouse' })
    act(() => void element.dispatchEvent(event))
  }
  vi.useFakeTimers()
  try {
    mouse('pointerover')
    act(() => void vi.advanceTimersByTime(500))
    return document.querySelector('[role="tooltip"]')?.textContent ?? null
  } finally {
    mouse('pointerout')
    vi.useRealTimers()
  }
}

function open(props: Partial<ConceptLibraryProps> = {}): void {
  act(() => root.render(<ConceptLibrary armed={null} {...props} />))
  click(button())
  if (!library()) throw new Error('the Library did not open')
}

const choose = (word: 'By pack' | 'By category') => click(words().find((option) => option.textContent === word))

function key(name: string): void {
  act(() => void field().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
}

function type(text: string): void {
  const input = field()
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    set?.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('the Library by pack and by category', () => {
  it('lists by pack in a browser that never chose: a section for each of the 24 packs under its name, and “AWS” as the 25th row of the index', () => {
    open()
    expect(chosen()).toBe('By pack')
    expect(sections()).toEqual(PACKS)
    expect(sections()).toHaveLength(24)
    expect(index()).toEqual([...PACKS, AWS_SECTION])
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(253)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('lists by category as before once “By category” is pressed: 19 sections and 20 rows of the index; the choice is kept until “By pack” is pressed', () => {
    open()
    choose('By category')
    expect([chosen(), localStorage.getItem(KEY)]).toEqual(['By category', 'category'])
    expect(sections()).toEqual([...CONCEPT_GROUPS])
    expect(index()).toEqual([...CONCEPT_GROUPS, AWS_SECTION])
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(253)
    // Closed and opened again, it is as it was left.
    act(() => root.unmount())
    root = createRoot(host)
    open()
    expect([chosen(), sections().length, index().length]).toEqual(['By category', 19, 20])
    choose('By pack')
    expect([chosen(), localStorage.getItem(KEY), sections().length, index().length]).toEqual(['By pack', 'pack', 24, 25])
  })

  it('shows the two words only while the Library is open, as one pair that a screen reader hears as “Group shapes”', () => {
    act(() => root.render(<ConceptLibrary armed={null} />))
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(0)
    click(button())
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(1)
    expect(words().map((word) => word.textContent)).toEqual(['By pack', 'By category'])
    expect(pair()?.parentElement).toBe(field().closest('.rail-flyout__head'))
  })

  it('adds nothing by category but the two words: no title is a button, no title and no name of the index says anything on hover, the index has no row more', () => {
    open()
    choose('By category')
    expect(titles()).toHaveLength(19)
    for (const title of titles()) expect([title.tagName, title.querySelector('button'), title.getAttribute('title'), title.getAttribute('role')]).toEqual(['DIV', null, null, null])
    for (const row of indexRows()) expect([row.getAttribute('title'), row.getAttribute('aria-describedby')]).toEqual([null, null])
    expect(index()).toEqual([...CONCEPT_GROUPS, AWS_SECTION])
  })

  it('says by pack what each of the 24 packs is to a pointer at rest on its name in the index and on its title: its sentence and its count', () => {
    open()
    for (const pack of packGroups()) {
      const says = `${pack.about} ${pack.concepts.length} shapes.`
      expect(saidAtRest(indexRows().find((row) => row.getAttribute('data-section-jump') === pack.group)), `the name ${pack.group}`).toBe(says)
      expect(saidAtRest(titles().find((title) => title.textContent === pack.group)?.querySelector('span') ?? undefined), `the title ${pack.group}`).toBe(says)
      // A screen reader hears it as what the section is.
      expect(library()?.querySelector(`[data-section="${pack.group}"]`)?.getAttribute('aria-description'), pack.group).toBe(says)
    }
    expect(saidAtRest(indexRows().at(-1)), 'AWS is no pack').toBeNull()
    expect(document.querySelectorAll('[title]')).toHaveLength(0)
  })

  it('says nothing by category to a pointer at rest on a name of the index or on a title', () => {
    open()
    choose('By category')
    for (const row of indexRows()) expect(saidAtRest(row), row.textContent ?? '').toBeNull()
    for (const title of titles()) expect([saidAtRest(title), title.innerHTML], title.textContent ?? '').toEqual([null, title.textContent])
    expect(library()?.querySelectorAll('[data-section][aria-description]')).toHaveLength(0)
  })

  it('says on each of the two words what it groups: the shapes of the Library and of the left bar; “By category” adds that the bar then shows the categories, not the packs you ticked', () => {
    open()
    expect(words().map(saidAtRest)).toEqual([
      'Groups the shapes by pack, in the Library and on the left bar.',
      'Groups the shapes by category, in the Library and on the left bar. The bar then shows the categories, not the packs you ticked.',
    ])
    expect(words().map((word) => [word.textContent, word.getAttribute('aria-label'), word.getAttribute('title')])).toEqual([
      ['By pack', null, null],
      ['By category', null, null],
    ])
  })

  it('keeps the lit shape lit, by its id, when the two words change', () => {
    open()
    click(indexRows().find((row) => row.getAttribute('data-section-jump') === 'C4 model'))
    key('ArrowRight')
    key('ArrowRight')
    const shape = lit()
    expect(shape).toBe(packGroups().find((pack) => pack.group === 'C4 model')?.concepts[2].id)
    choose('By category')
    expect(lit()).toBe(shape)
    expect(indexRows().find((row) => row.getAttribute('aria-current') === 'true')?.getAttribute('data-section-jump')).toBe('Architecture')
    choose('By pack')
    expect(lit()).toBe(shape)
    expect(indexRows().find((row) => row.getAttribute('aria-current') === 'true')?.getAttribute('data-section-jump')).toBe('C4 model')
    // The keys go on in the list from the search field.
    expect(document.activeElement).toBe(field())
  })

  it('keeps the lit name of the index in sight by pack; by category the index rolls only by a person’s hand', () => {
    open()
    broughtIntoSight.length = 0
    click(indexRows().find((row) => row.getAttribute('data-section-jump') === 'Workflows'))
    const name = indexRows().find((row) => row.getAttribute('aria-current') === 'true')
    expect(name?.getAttribute('data-section-jump')).toBe('Workflows')
    expect(broughtIntoSight).toContain(name)

    choose('By category')
    broughtIntoSight.length = 0
    click(indexRows().find((row) => row.getAttribute('data-section-jump') === 'Flow'))
    expect(indexRows().find((row) => row.getAttribute('aria-current') === 'true')?.getAttribute('data-section-jump')).toBe('Flow')
    expect(broughtIntoSight.filter((element) => element.matches('[data-section-jump]'))).toEqual([])
  })

  it('shows by pack where the index goes on: at its foot while names follow under its fold, at its head while names stand above it', () => {
    const index = indexMeasures(607, 480)
    open()
    expect(goesOn()).toEqual([false, true])
    index.rollTo(60)
    expect(goesOn()).toEqual([true, true])
    index.rollTo(127)
    expect(goesOn()).toEqual([true, false])
  })

  it('shows nothing at the edges of an index that is whole in sight, and nothing by category however many names its fold cuts off', () => {
    indexMeasures(607, 607)
    open()
    expect(goesOn()).toEqual([false, false])
    act(() => root.unmount())
    root = createRoot(host)
    const index = indexMeasures(507, 480)
    open()
    expect(goesOn()).toEqual([false, true])
    choose('By category')
    expect(goesOn()).toEqual([false, false])
    index.rollTo(27)
    expect(goesOn()).toEqual([false, false])
    choose('By pack')
    expect(goesOn()).toEqual([true, false])
  })

  it('finds and lights the same shape for a typed word either way', () => {
    open()
    type('merge')
    expect(lit()).toBe('merge-queue')
    const found = library()?.querySelectorAll('[data-pick]').length
    choose('By category')
    expect([lit(), library()?.querySelectorAll('[data-pick]').length]).toEqual(['merge-queue', found])
  })

  it('lights its button for an armed shape that stands on no icon of the bar: a shape of Flow or Architecture, or whatever `onBar` leaves out', () => {
    const pressed = (props: Partial<ConceptLibraryProps>) => {
      act(() => root.render(<ConceptLibrary armed={null} {...props} />))
      return button().getAttribute('aria-pressed') === 'true'
    }
    expect([pressed({ armed: 'c4-person' }), pressed({ armed: 'claude-code' }), pressed({ armed: null })]).toEqual([true, false, false])
    expect([pressed({ armed: 'c4-person', onBar: () => true }), pressed({ armed: 'claude-code', onBar: () => false })]).toEqual([false, true])
  })
})

describe('the row “Show on left bar…” at the foot of the index, and the list that it opens', () => {
  const barRow = () => indexBar()?.querySelector<HTMLButtonElement>('[data-bar-row]') ?? null
  const packsForBar = () => library()?.querySelector<HTMLElement>('[data-bar-chooser]') ?? null
  const firstTick = () => packsForBar()?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null
  const shapes = () => library()?.querySelectorAll('[data-pick]').length ?? 0
  const litName = () => indexRows().find((row) => row.getAttribute('aria-current') === 'true')?.getAttribute('data-section-jump') ?? null
  /** A press of the pointer: a click that says so, where `click` above is a press of a key. */
  const press = (element: Element | null) => act(() => void element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))

  it('ends the index by pack, under “AWS”, and is no name of a section; by category it is not there', () => {
    open()
    const buttons = [...(indexBar()?.querySelectorAll('button') ?? [])]
    expect(barRow()?.textContent).toBe('Show on left bar…')
    expect(buttons[buttons.length - 1]).toBe(barRow())
    expect(barRow()?.hasAttribute('data-section-jump')).toBe(false)
    expect(index()).toEqual([...PACKS, AWS_SECTION])
    choose('By category')
    expect(barRow()).toBeNull()
    choose('By pack')
    expect(barRow()).not.toBeNull()
  })

  it('opens “On the left bar” in place of the shapes and is lit while that list stands, with the index where it was; “Back to all shapes” brings the shapes back with the keys in the search field', () => {
    open()
    const all = shapes()
    expect([packsForBar(), all > 0]).toEqual([null, true])
    broughtIntoSight.length = 0
    press(barRow())
    expect(broughtIntoSight).toEqual([])
    expect(packsForBar()?.querySelector('h3')?.textContent).toBe('On the left bar')
    expect(shapes()).toBe(0)
    expect([barRow()?.getAttribute('aria-expanded'), barRow()?.classList.contains('is-current'), litName()]).toEqual(['true', true, null])
    click([...(packsForBar()?.querySelectorAll('button') ?? [])].find((one) => one.textContent?.startsWith('Back to all shapes')))
    expect([packsForBar(), shapes(), barRow()?.getAttribute('aria-expanded')]).toEqual([null, all, 'false'])
    expect(document.activeElement).toBe(field())
  })

  it('brings the shapes back by Esc and leaves the Library open; no arrow and no Enter of the search field takes a shape while the list stands', () => {
    act(() => useUI.getState().setTool('select'))
    open()
    press(barRow())
    key('ArrowDown')
    key('Enter')
    expect([packsForBar() !== null, useUI.getState().tool]).toEqual([true, 'select'])
    key('Escape')
    expect([packsForBar(), library() !== null, shapes() > 0]).toEqual([null, true, true])
    key('Enter')
    expect(useUI.getState().tool).toBe('place')
    act(() => useUI.getState().setTool('select'))
  })

  it('brings the shapes back at the pack whose name is pressed in the index, and for a typed word, which is searched', () => {
    open()
    press(barRow())
    expect(packsForBar()).not.toBeNull()
    click(indexRows().find((row) => row.getAttribute('data-section-jump') === 'Kiro'))
    expect([packsForBar(), litName()]).toEqual([null, 'Kiro'])
    expect(lit()).toBe(packGroups().find((pack) => pack.group === 'Kiro')?.concepts[0].id)
    press(barRow())
    type('merge')
    expect([packsForBar(), lit()]).toEqual([null, 'merge-queue'])
  })

  it('hands the keys to the first tick where a key chose the row, and leaves them in the search field where the pointer pressed it; a letter typed on a tick is searched from the search field', () => {
    open()
    press(barRow())
    expect(document.activeElement).toBe(field())
    key('Escape')
    click(barRow())
    expect(firstTick()).not.toBeNull()
    expect(document.activeElement).toBe(firstTick())
    act(() => void firstTick()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(field())
    expect([field().value, packsForBar(), shapes() > 0]).toEqual(['m', null, true])
  })

  it('gives way to the shapes when “By category” is chosen while it stands', () => {
    open()
    const all = shapes()
    press(barRow())
    expect(packsForBar()).not.toBeNull()
    choose('By category')
    expect([packsForBar(), barRow(), shapes()]).toEqual([null, null, all])
  })

  it('names the Library’s button “Library. Search every shape” by pack, and as before by category', () => {
    act(() => root.render(<ConceptLibrary armed={null} />))
    expect(button().getAttribute('aria-label')).toBe('Library. Search every shape')
    act(() => chooseShapeGrouping('category'))
    expect(button().getAttribute('aria-label')).toBe('Library. Search every shape, with the flow and architecture sets')
  })
})
