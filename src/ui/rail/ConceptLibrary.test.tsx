// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLASSIC_THEME } from '../../art'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import { CONCEPT_GROUPS, CONCEPTS, createDocument, layCopiedConcepts } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { packFacts } from '../../model/packFacts'
import { useDoc } from '../../store/docStore'
import { chooseShapeGrouping } from '../../store/shapeGrouping'
import { useUI } from '../../store/uiStore'
import { MAKER_SHAPES, PACKS_OFF_THE_BAR } from '../../testing/makerPacks'
import { EXTEND_GUIDE, extendGuideCommands } from '../extendGuide/guideCommand'
import { keepLaidPacks } from '../myShapes/packsLaid'
import type { LaidPack } from '../myShapes/packsLaid'
import { YOUR_PACKS } from '../settings/packsWords'
import { armedConcept } from './arm'
import { AWS_SECTION, awsForLibrary, awsTypesFound, searchWithAws, withTypes } from './aws'
import { ConceptLibrary } from './ConceptLibrary'
import type { ConceptLibraryProps } from './ConceptLibrary'
import { libraryEntries, RECENT_SECTION } from './library'
import { openLibraryAt } from './libraryOpen'
import { OWN_SHAPES } from './OwnShapesDoor'
import { CLOUD_AREA, makerAlone, packGroups } from './packGroups'
import { forgetRecentConcepts, rememberConcept } from './recent'

/**
 * The Library as it opens from its button: its sections by pack or by category, the two words that choose between
 * them, and what stays lit when they change.
 */

const KEY = 'superglass.shapeGrouping'
const PACKS = packGroups().map((pack) => pack.group)
/** The packs of cloud makers' services, in the order in which they join the left bar: the Library lists them last. */
const MAKERS = PACKS_OFF_THE_BAR.map((pack) => pack.name)
/** The sections by pack: the other packs from A to Z, then those of the cloud makers. */
const BY_PACK = [...PACKS.filter((pack) => !MAKERS.includes(pack)), ...MAKERS]
/** The index: the sections, with “AWS” before those of the cloud makers. */
const indexOf = (sections: readonly string[]) => [...sections.filter((section) => !MAKERS.includes(section)), AWS_SECTION, ...MAKERS]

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
const litName = () => indexRows().find((row) => row.getAttribute('aria-current') === 'true')?.getAttribute('data-section-jump') ?? null
const barRow = () => indexBar()?.querySelector<HTMLButtonElement>('[data-bar-row]') ?? null
const packsForBar = () => library()?.querySelector<HTMLElement>('[data-bar-chooser]') ?? null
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

/** A press of the pointer: a click that says so, where `click` above is a press of a key. */
const press = (element: Element | null) => act(() => void element?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })))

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

/** Presses a key in the search field and hands the event back: a key that the Library takes is prevented. */
function key(name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => void field().dispatchEvent(event))
  return event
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
  it('lists by pack in a browser that never chose: a section for each pack under its name, those of cloud makers last, and an index that ends with “AWS” and their names', () => {
    open()
    expect(chosen()).toBe('By pack')
    expect(sections()).toEqual(BY_PACK)
    expect(index()).toEqual(indexOf(BY_PACK))
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(CONCEPTS.length)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('lists by category once “By category” is pressed: the 19 categories and then the cloud makers’ packs, with an index that ends with “AWS” and their names; the choice is kept until “By pack” is pressed', () => {
    open()
    choose('By category')
    expect([chosen(), localStorage.getItem(KEY)]).toEqual(['By category', 'category'])
    expect(sections()).toEqual([...CONCEPT_GROUPS, ...MAKERS])
    expect(index()).toEqual(indexOf([...CONCEPT_GROUPS, ...MAKERS]))
    expect(library()?.querySelectorAll('[data-pick]')).toHaveLength(CONCEPTS.length)
    // Closed and opened again, it is as it was left.
    act(() => root.unmount())
    root = createRoot(host)
    open()
    expect([chosen(), sections().length, index().length]).toEqual(['By category', 19 + MAKERS.length, 20 + MAKERS.length])
    choose('By pack')
    expect([chosen(), localStorage.getItem(KEY), sections().length, index().length]).toEqual(['By pack', 'pack', PACKS.length, PACKS.length + 1])
  })

  it('shows the two words only while the Library is open, as one pair that a screen reader hears as “Group shapes”', () => {
    act(() => root.render(<ConceptLibrary armed={null} />))
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(0)
    click(button())
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(1)
    expect(words().map((word) => word.textContent)).toEqual(['By pack', 'By category'])
    expect(pair()?.parentElement).toBe(field().closest('.rail-flyout__head'))
  })

  it('adds nothing by category but the two words: no title is a button, no title and no name of the index says anything on hover, the index has no row but the categories, “AWS” and the cloud makers’ packs', () => {
    open()
    choose('By category')
    expect(titles()).toHaveLength(19 + MAKERS.length)
    for (const title of titles()) expect([title.tagName, title.querySelector('button'), title.getAttribute('title'), title.getAttribute('role')]).toEqual(['DIV', null, null, null])
    for (const row of indexRows()) expect([row.getAttribute('title'), row.getAttribute('aria-describedby')]).toEqual([null, null])
    expect(index()).toEqual(indexOf([...CONCEPT_GROUPS, ...MAKERS]))
  })

  it('says by pack what each pack is to a pointer at rest on its name in the index and on its title: its sentence and its count', () => {
    open()
    for (const pack of packGroups()) {
      const says = `${pack.about} ${pack.concepts.length} ${pack.concepts.length === 1 ? 'shape' : 'shapes'}.`
      expect(saidAtRest(indexRows().find((row) => row.getAttribute('data-section-jump') === pack.group)), `the name ${pack.group}`).toBe(says)
      expect(saidAtRest(titles().find((title) => title.textContent === pack.group)?.querySelector('span') ?? undefined), `the title ${pack.group}`).toBe(says)
      // A screen reader hears it as what the section is.
      expect(library()?.querySelector(`[data-section="${pack.group}"]`)?.getAttribute('aria-description'), pack.group).toBe(says)
    }
    expect(saidAtRest(indexRows().find((row) => row.getAttribute('data-section-jump') === AWS_SECTION)), 'AWS is no pack').toBeNull()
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

  it('keeps the lit name of the index in sight, by pack and by category', () => {
    open()
    for (const [listing, section] of [
      ['By pack', 'Workflows'],
      ['By category', 'Flow'],
    ] as const) {
      choose(listing)
      broughtIntoSight.length = 0
      click(indexRows().find((row) => row.getAttribute('data-section-jump') === section))
      const name = indexRows().find((row) => row.getAttribute('aria-current') === 'true')
      expect(name?.getAttribute('data-section-jump'), listing).toBe(section)
      expect(broughtIntoSight, listing).toContain(name)
    }
  })

  it('shows where the index goes on, by pack and by category: at its foot while names follow under its fold, at its head while names stand above it', () => {
    const index = indexMeasures(607, 480)
    open()
    for (const listing of ['By pack', 'By category'] as const) {
      choose(listing)
      index.rollTo(0)
      expect(goesOn(), listing).toEqual([false, true])
      index.rollTo(60)
      expect(goesOn(), listing).toEqual([true, true])
      index.rollTo(127)
      expect(goesOn(), listing).toEqual([true, false])
    }
  })

  it('shows nothing at the edges of an index that is whole in sight, by pack and by category', () => {
    indexMeasures(607, 607)
    open()
    expect(goesOn()).toEqual([false, false])
    choose('By category')
    expect(goesOn()).toEqual([false, false])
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

describe('the packs of cloud makers’ services, in one area that ends the index', () => {
  const nameOf = (section: string | null) => indexRows().find((row) => row.getAttribute('data-section-jump') === section) ?? null
  const countOf = (section: string | null) => nameOf(section)?.querySelector('.rail-library__count')?.textContent ?? null
  const shapesOf = (section: string) => [...(library()?.querySelectorAll(`[data-section="${section}"] [data-pick]`) ?? [])].map((shape) => shape.getAttribute('data-pick'))
  const area = () => [...(indexBar()?.querySelectorAll('.rail-library__area') ?? [])]
  const LISTINGS = ['By pack', 'By category'] as const
  const makerShapes = new Set(MAKER_SHAPES.map((shape) => shape.id))

  it('ends the index with “AWS” and then each cloud maker’s pack, in the order in which they join the left bar, by pack and by category; each shows the count of its shapes, and no other name shows a count', () => {
    open()
    for (const listing of LISTINGS) {
      choose(listing)
      expect(index().slice(-1 - MAKERS.length), listing).toEqual([AWS_SECTION, ...MAKERS])
      for (const pack of packGroups().filter((one) => MAKERS.includes(one.group))) expect(countOf(pack.group), `${listing}: ${pack.group}`).toBe(String(pack.concepts.length))
      expect(index().filter((name) => countOf(name) !== null), listing).toEqual([AWS_SECTION, ...MAKERS])
    }
  })

  it('lists no cloud maker’s pack among the other packs, and by category no shape of one under a category: their sections are the last of the list, each with all its shapes in the catalogue’s order', () => {
    open()
    expect(sections()).toEqual(BY_PACK)
    choose('By category')
    expect(sections()).toEqual([...CONCEPT_GROUPS, ...MAKERS])
    for (const category of CONCEPT_GROUPS) expect(shapesOf(category).filter((shape) => makerShapes.has(shape ?? '')), category).toEqual([])
    for (const listing of LISTINGS) {
      choose(listing)
      for (const pack of packGroups().filter((one) => MAKERS.includes(one.group))) expect(shapesOf(pack.group), `${listing}: ${pack.group}`).toEqual(pack.concepts.map((shape) => shape.id))
      expect(library()?.querySelectorAll('[data-pick]'), listing).toHaveLength(CONCEPTS.length)
    }
  })

  it('lights the name of a cloud maker’s pack and its first shape when its row is pressed, by pack and by category', () => {
    open()
    for (const listing of LISTINGS) {
      choose(listing)
      for (const { name, first } of PACKS_OFF_THE_BAR) {
        press(nameOf(name))
        expect([litName(), lit(), library() !== null], `${listing}: ${name}`).toEqual([name, first, true])
      }
    }
  })

  it('lists a typed word’s matches in a cloud maker’s pack under the pack’s name after those of AWS, which stay one section; the index counts each and greys a name with none', () => {
    open()
    for (const listing of LISTINGS) {
      choose(listing)
      type('queue')
      const listed = sections()
      const found = MAKERS.filter((name) => listed.includes(name))
      expect(found.length, listing).toBeGreaterThan(0)
      expect(listed.filter((name) => name === AWS_SECTION), listing).toEqual([AWS_SECTION])
      expect(listed.slice(listed.indexOf(AWS_SECTION)), listing).toEqual([AWS_SECTION, ...found])
      expect(index().slice(-1 - MAKERS.length), listing).toEqual([AWS_SECTION, ...MAKERS])
      for (const name of [AWS_SECTION, ...MAKERS]) {
        const matches = shapesOf(name).length
        expect([countOf(name), nameOf(name)?.disabled], `${listing}: ${name}`).toEqual(matches > 0 ? [String(matches), false] : [null, true])
      }
      for (const name of found) expect(shapesOf(name).every((shape) => makerShapes.has(shape ?? '')), `${listing}: ${name}`).toBe(true)
      type('')
    }
  })

  it('says one quiet word over “AWS”, by pack and by category and while a word is typed; the word is no row of the index and no stop of the keys', () => {
    open()
    const rows = indexBar()?.querySelectorAll('button').length
    for (const listing of LISTINGS) {
      choose(listing)
      for (const typed of ['', 'queue']) {
        type(typed)
        const [mark, ...more] = area()
        expect([more.length, mark?.textContent, mark?.nextElementSibling], `${listing} “${typed}”`).toEqual([0, CLOUD_AREA, nameOf(AWS_SECTION)])
        expect([mark?.tagName, mark?.getAttribute('tabindex'), mark?.getAttribute('role'), mark?.querySelector('button, [tabindex]')], `${listing} “${typed}”`).toEqual(['DIV', null, null, null])
      }
    }
    choose('By pack')
    expect(indexBar()?.querySelectorAll('button').length).toBe(rows)
  })

  it('draws on a cloud maker’s row its maker alone, by pack and by category and while a word is typed, and every other name whole; the row is found by the pack’s whole name, a screen reader hears that name with the count that the row shows, and the title over the pack’s shapes says the whole name', () => {
    open()
    const drawn = (section: string | null) => nameOf(section)?.querySelector('.rail-library__name')?.textContent
    const heard = (section: string | null) => nameOf(section)?.getAttribute('aria-label') ?? nameOf(section)?.textContent
    for (const listing of LISTINGS) {
      choose(listing)
      for (const typed of ['', 'queue']) {
        type(typed)
        for (const name of index()) expect(drawn(name), `${listing} “${typed}”: ${name}`).toBe(MAKERS.includes(name ?? '') ? makerAlone(name ?? '') : name)
        for (const name of MAKERS) {
          expect([drawn(name) === name, name.startsWith(drawn(name) ?? name)], `${listing} “${typed}”: ${name}`).toEqual([false, true])
          expect(heard(name), `${listing} “${typed}”: ${name}`).toBe([name, countOf(name)].filter((part) => part !== null).join(' '))
          if (sections().includes(name)) expect(titles().map((title) => title.textContent), `${listing} “${typed}”`).toContain(name)
        }
        expect(heard(AWS_SECTION), `${listing} “${typed}”`).toBe(`${AWS_SECTION}${countOf(AWS_SECTION) ?? ''}`)
      }
      type('')
    }
  })

  it('lights for a typed word the shape that the list by category lit before the cloud makers’ packs stood apart, by pack and by category', () => {
    const EVERYDAY = ['worker', 'queue', 'cache', 'durable', 'cloud', 'function', 'lambda', 's3', 'bucket', 'load balancer', 'gateway', 'service', 'storage', 'database', 'sql', 'db', 'blob', 'bus', 'vault', 'key', 'container', 'app', 'api', 'kubernetes', 'front', 'door', 'azure', 'waf', 'dns']
    const labels = MAKER_SHAPES.map((shape) => CONCEPTS.find((concept) => concept.id === shape.id)?.label ?? '')
    const typings = [...new Set([...MAKER_SHAPES.map((shape) => shape.name), ...labels, ...EVERYDAY])].filter((typed) => typed !== '')
    const plain = libraryEntries(CONCEPTS, CONCEPT_GROUPS, 'tiles')
    const litBefore = (typed: string) => {
      const found = withTypes(searchWithAws(plain, awsForLibrary('tiles'), typed), awsTypesFound(typed, 'tiles', AWS_SECTION))
      return found.entries[found.best]?.id ?? null
    }
    open()
    for (const listing of LISTINGS) {
      choose(listing)
      for (const typed of typings) {
        type(typed)
        expect(lit(), `${listing}: “${typed}”`).toBe(litBefore(typed))
      }
      type('')
    }
  })
  it.each([
    ['actor', 'user'],
    ['entity', 'table'],
    ['mark', 'threat-asset'],
  ])('lights for “%s” the older shape that people call so, or the shape named so where no older shape is called so, by pack and by category', (typed, shape) => {
    open()
    for (const listing of LISTINGS) {
      choose(listing)
      type(typed)
      expect(lit(), listing).toBe(shape)
      type('')
    }
  })
})

describe('the row “Show on left bar…” at the foot of the index, and the list that it opens', () => {
  const firstTick = () => packsForBar()?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null
  const shapes = () => library()?.querySelectorAll('[data-pick]').length ?? 0

  it('ends the index by pack, under “AWS” and the cloud makers’ packs, and is no name of a section; by category it is not there', () => {
    open()
    const buttons = [...(indexBar()?.querySelectorAll('button') ?? [])]
    expect(barRow()?.textContent).toBe('Show on left bar…')
    expect(buttons[buttons.length - 1]).toBe(barRow())
    expect(barRow()?.hasAttribute('data-section-jump')).toBe(false)
    expect(index()).toEqual(indexOf(BY_PACK))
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

/** A pack's page, where one stands in place of the shapes. */
const page = () => library()?.querySelector<HTMLElement>('[data-pack-page]') ?? null
const pageName = () => page()?.querySelector('h3')?.textContent ?? null
const pageShapes = () => [...(page()?.querySelectorAll('[data-pick]') ?? [])].map((row) => row.getAttribute('data-pick'))
const back = () => [...(page()?.querySelectorAll('button') ?? [])].find((one) => one.textContent?.startsWith('Back to all shapes')) ?? null
const keyOn = (element: Element | null, name: string) => act(() => void element?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
/** What a mouse does on a row of the page: `type` is the event's name. */
function mouse(on: Element | null | undefined, type: string): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, button: 0 })
  Object.defineProperty(event, 'pointerType', { value: 'mouse' })
  act(() => void on?.dispatchEvent(event))
}

describe('a pack’s page, in place of the shapes', () => {
  const pageRows = () => page()?.querySelector<HTMLElement>('[role="listbox"]') ?? null
  /** The list of shapes, which the page stands in place of. */
  const list = () => library()?.querySelector<HTMLElement>('.rail-flyout__list') ?? null
  const listed = () => [...(list()?.querySelectorAll('[data-pick]') ?? [])].map((row) => row.getAttribute('data-pick'))
  const about = (pack: string) => library()?.querySelector<HTMLButtonElement>(`.picks__title button[aria-label="About ${pack}"]`) ?? null
  const nameOf = (section: string) => indexRows().find((row) => row.getAttribute('data-section-jump') === section) ?? null
  const firstOf = (pack: string) => packGroups().find((group) => group.group === pack)?.concepts[0].id

  it('makes the title of every pack a button named “About <pack>” by pack, and no other title: “Recently used” and every title by category are as they were', () => {
    rememberConcept('merge-queue')
    open()
    expect(titles().map((title) => title.querySelector('button')?.getAttribute('aria-label') ?? title.textContent)).toEqual([RECENT_SECTION, ...BY_PACK.map((pack) => `About ${pack}`)])
    choose('By category')
    expect(titles().filter((title) => title.querySelector('button') !== null)).toEqual([])
  })

  it('shows the page of whichever pack’s title is pressed, in place of the shapes: the pack’s name and a row for each of its shapes in the catalogue’s order, with the pack’s name lit in the index and the keys in the search field', () => {
    open()
    expect(packFacts().map((pack) => pack.name).sort()).toEqual([...PACKS].sort())
    for (const pack of packFacts()) {
      press(about(pack.name))
      expect([pageName(), pageShapes(), list(), litName()], pack.id).toEqual([pack.name, pack.shapes.map((shape) => shape.id), null, pack.name])
      expect(document.activeElement, pack.id).toBe(field())
      press(back())
      expect([page(), listed().length > 0], pack.id).toEqual([null, true])
    }
  })

  it('loads no file for a pack’s page: nothing is fetched when one opens', () => {
    open()
    const fetched = vi.spyOn(globalThis, 'fetch')
    press(about('C4 model'))
    expect([pageName(), fetched.mock.calls.length]).toEqual(['C4 model', 0])
  })

  it('comes back by “Back to all shapes” and by Esc to the list where it stood: rolled as it was, with the same shape lit, the same name lit in the index and the field’s text; Esc leaves the Library open and the typed word in the field', () => {
    open()
    type('gate')
    key('ArrowDown')
    const stood = { listed: listed(), lit: lit(), name: litName() }
    expect(stood.listed.length).toBeGreaterThan(1)
    for (const comeBack of [() => press(back()), () => key('Escape')]) {
      const rolled = list()
      if (rolled) rolled.scrollTop = 40
      press(about('Abstract bindings'))
      expect([pageName(), field().value]).toEqual(['Abstract bindings', 'gate'])
      comeBack()
      expect([page(), library() !== null, field().value, document.activeElement === field()]).toEqual([null, true, 'gate', true])
      expect({ listed: listed(), lit: lit(), name: litName() }).toEqual(stood)
      expect([list() !== rolled, list()?.scrollTop]).toEqual([true, 40])
    }
  })

  it('opens the page of a pack by the Right arrow on its name in the index, with the keys on the page’s rows and the first row lit; Esc there brings the shapes back with the keys in the search field; the Right arrow opens nothing on “Recently used”, on “AWS” and on “Show on left bar…”', () => {
    rememberConcept('merge-queue')
    open()
    for (const row of [nameOf(RECENT_SECTION), nameOf(AWS_SECTION), barRow()]) {
      expect(row).not.toBeNull()
      keyOn(row, 'ArrowRight')
      expect(page(), row?.textContent ?? '').toBeNull()
    }
    keyOn(nameOf('Kiro'), 'ArrowRight')
    expect([pageName(), document.activeElement === pageRows()]).toEqual(['Kiro', true])
    expect(page()?.querySelector('[data-pick][data-active]')?.getAttribute('data-pick')).toBe(firstOf('Kiro'))
    keyOn(pageRows(), 'Escape')
    expect([page(), library() !== null, document.activeElement === field()]).toEqual([null, true, true])
  })

  it('still jumps on a press of a name of the index and opens no page; while a page stands, the press brings the shapes back at that pack', () => {
    open()
    press(nameOf('Kiro'))
    expect([page(), litName(), lit()]).toEqual([null, 'Kiro', firstOf('Kiro')])
    press(about('C4 model'))
    expect(pageName()).toBe('C4 model')
    press(nameOf('Strands'))
    expect([page(), litName(), lit()]).toEqual([null, 'Strands', firstOf('Strands')])
  })

  it('gives way to a typed word, which is searched; a letter typed with the keys on the page goes on in the search field', () => {
    open()
    press(about('C4 model'))
    type('merge')
    expect([page(), lit()]).toEqual([null, 'merge-queue'])
    type('')
    keyOn(nameOf('Kiro'), 'ArrowRight')
    keyOn(pageRows(), 'q')
    expect([page(), field().value, document.activeElement === field()]).toEqual([null, 'q', true])
  })

  it('stands in place of the shapes alone: “Show on left bar…” pressed while it stands shows the ticks, the Right arrow on a pack’s name while the ticks stand shows that pack’s page, and “Back to all shapes” of either brings the shapes back', () => {
    open()
    press(about('C4 model'))
    press(barRow())
    expect([page(), packsForBar() !== null, barRow()?.classList.contains('is-current'), litName()]).toEqual([null, true, true, null])
    keyOn(nameOf('Kiro'), 'ArrowRight')
    expect([pageName(), packsForBar(), barRow()?.classList.contains('is-current'), barRow()?.getAttribute('aria-expanded'), litName()]).toEqual(['Kiro', null, false, 'false', 'Kiro'])
    press(back())
    expect([page(), packsForBar(), listed().length > 0]).toEqual([null, null, true])
    press(about('C4 model'))
    press(barRow())
    click([...(packsForBar()?.querySelectorAll('button') ?? [])].find((one) => one.textContent?.startsWith('Back to all shapes')))
    expect([page(), packsForBar(), listed().length > 0]).toEqual([null, null, true])
  })

  it('takes a shape in hand from a row of the page as from the list: the press arms it, and the Library closes when the press ends', () => {
    act(() => useUI.getState().setTool('select'))
    open()
    press(about('C4 model'))
    const row = page()?.querySelector('[data-pick="c4-container"]')
    mouse(row, 'pointerdown')
    expect(armedConcept(useUI.getState().tool, useUI.getState().placing)).toBe('c4-container')
    expect(library()).not.toBeNull()
    mouse(row, 'pointerup')
    expect(library()).toBeNull()
    act(() => useUI.getState().setTool('select'))
  })

  it('takes no shape by an arrow or by Enter of the search field while it stands, and gives way to the shapes when “By category” is chosen', () => {
    act(() => useUI.getState().setTool('select'))
    open()
    press(about('C4 model'))
    key('ArrowDown')
    key('Enter')
    expect([pageName(), useUI.getState().tool]).toEqual(['C4 model', 'select'])
    choose('By category')
    expect([page(), listed().length > 0]).toEqual([null, true])
  })
})

describe('the packs that a person installed, in the Library', () => {
  const shape = (folder: string, own: string, pack: string): ConceptSpec => ({ id: `x-${folder}.${own.toLowerCase()}`, name: `${own} · ${pack}`, group: 'Tools', kind: 'box', label: own, hint: `What ${own} is for`, style: { fill: '#2f7de1' } })
  const laid = (folder: string, name: string, ...shapes: string[]): LaidPack => ({ folder, name, shapes: shapes.map((own) => shape(folder, own, name)) })
  const saying = (about: string, pack: LaidPack): LaidPack => ({ ...pack, about })
  const SAYS = 'A first pack to copy.'
  /** What the app says of an installed pack that says `sentence`: the sentence in an isolate inside the marks of the app. */
  const theySay = (sentence: string): string => `One of your packs. It says: “${String.fromCodePoint(0x2068)}${sentence}${String.fromCodePoint(0x2069)}”`
  const YOURS = theySay(SAYS)
  /** The name of an installed pack in the index, its title over its shapes and the button of that title, by the pack's folder. */
  const nameOf = (folder: string) => indexRows().find((row) => row.getAttribute('data-section-jump') === `packs/${folder}`) ?? null
  const groupOf = (folder: string) => library()?.querySelector(`[data-section="packs/${folder}"]`) ?? null
  const titleOf = (folder: string) => groupOf(folder)?.querySelector<HTMLButtonElement>('.picks__title button') ?? null
  const pageSays = () => [...(page()?.querySelectorAll('p') ?? [])].map((line) => line.textContent)
  /** The packs as a laying leaves them: kept for the Library, their shapes concepts of the model. */
  const lay = (...packs: LaidPack[]): void => {
    keepLaidPacks(packs)
    layCopiedConcepts(packs.flatMap((pack) => pack.shapes))
  }
  const MARKUP = '<b>Bold</b>'
  const areas = () => [...(indexBar()?.querySelectorAll('.rail-library__area') ?? [])].map((area) => area.textContent)
  const names = () => indexRows().map((row) => row.querySelector('.rail-library__name')?.textContent)
  const row = (id: string) => library()?.querySelector(`[data-pick="${id}"]`) ?? null
  const inHand = () => {
    const { tool, placing } = useUI.getState()
    return armedConcept(tool, placing)
  }
  /** The Library as a list of lines: Left and Right in the empty field step from section to section there. */
  const asLines = (): void => {
    const doc = createDocument('Lines')
    doc.settings.shapeTheme = CLASSIC_THEME
    useDoc.getState().setDocument(doc)
  }

  afterEach(() => {
    lay()
    useUI.getState().setTool('select')
  })

  it('are sections by pack after the sections of the app, from A to Z, under the words “Your packs” in the index; a name and a row are text', () => {
    lay(laid('zed', 'Zed', 'Gate'), laid('markup', MARKUP, 'Router', 'Switch'))
    open()
    expect(sections()).toEqual([...BY_PACK, 'packs/markup', 'packs/zed'])
    expect(index()).toEqual([...indexOf(BY_PACK), 'packs/markup', 'packs/zed'])
    expect(areas()).toEqual([CLOUD_AREA, YOUR_PACKS])
    expect(names().slice(-2)).toEqual([MARKUP, 'Zed'])
    expect(titles().slice(-2).map((title) => title.textContent)).toEqual([MARKUP, 'Zed'])
    expect(library()?.querySelector('b')).toBeNull()
    const router = row('x-markup.router')
    expect([router?.querySelector('.pick__name')?.textContent, router?.querySelector('.pick__hint')?.textContent]).toEqual([`Router · ${MARKUP}`, 'What Router is for'])
  })

  it('say what they are to a pointer at rest on their name in the index and on their title: that the pack is one of yours, its own sentence in quotation marks and its count; a pack that says nothing of itself says the rest', () => {
    lay(saying(SAYS, laid('mine', 'Mine', 'Gate', 'Wall', 'Door')), laid('quiet', 'Quiet', 'Gate'))
    open()
    expect([saidAtRest(nameOf('mine') ?? undefined), saidAtRest(titleOf('mine')?.querySelector('span') ?? undefined)]).toEqual([`${YOURS} 3 shapes.`, `${YOURS} 3 shapes.`])
    expect([saidAtRest(nameOf('quiet') ?? undefined), saidAtRest(titleOf('quiet')?.querySelector('span') ?? undefined)]).toEqual(['One of your packs. 1 shape.', 'One of your packs. 1 shape.'])
    // A screen reader hears the same of the section.
    expect(groupOf('mine')?.getAttribute('aria-description')).toBe(`${YOURS} 3 shapes.`)
  })

  it('have a title that is a button named “About your pack <name>”, told from the button of the pack of the app of the same name, which is named as it was', () => {
    lay(laid('mine', 'Kiro', 'Gate'))
    open()
    const ofTheApp = library()?.querySelector('[data-section="Kiro"] .picks__title button')
    expect([titleOf('mine')?.getAttribute('aria-label'), titleOf('mine')?.textContent, ofTheApp?.getAttribute('aria-label')]).toEqual(['About your pack Kiro', 'Kiro', 'About Kiro'])
    expect(titles().map((title) => title.querySelector('button')?.getAttribute('aria-label'))).toEqual([...BY_PACK.map((pack) => `About ${pack}`), 'About your pack Kiro'])
  })

  it('open their own page by a press on their title: the name of the pack, what it says without the count, and a row for each of its shapes with what the shape is for; its name is lit in the index, and “Back to all shapes” brings the list back', () => {
    lay(saying(SAYS, laid('mine', 'Mine', 'Gate', 'Wall')), laid('quiet', 'Quiet', 'Gate'))
    open()
    press(titleOf('mine'))
    expect([pageName(), pageSays(), pageShapes(), litName()]).toEqual(['Mine', [YOURS], ['x-mine.gate', 'x-mine.wall'], 'packs/mine'])
    expect(page()?.querySelector('h4')?.textContent).toBe('2 shapes')
    const gate = page()?.querySelector('[data-pick="x-mine.gate"]')
    expect([gate?.querySelector('.pick__name')?.textContent, gate?.querySelector('.pick__hint')?.textContent]).toEqual(['Gate · Mine', 'What Gate is for'])
    press(back())
    expect([page(), sections().slice(-2)]).toEqual([null, ['packs/mine', 'packs/quiet']])
    // A pack that says nothing of itself has its page all the same.
    press(titleOf('quiet'))
    expect([pageName(), pageSays(), pageShapes()]).toEqual(['Quiet', ['One of your packs.'], ['x-quiet.gate']])
  })

  it('open their own page whatever they are called: a pack named “Kiro”, one named “AWS” and two packs of one name each say their own sentence and show their own shapes, by the pointer and by the Right arrow on their name; the pack of the app of that name says and opens what it did', () => {
    const KIRO = packGroups().find((pack) => pack.group === 'Kiro')!
    lay(saying('My own Kiro.', laid('mine', 'Kiro', 'Gate')), saying('My own AWS.', laid('cloud', 'AWS', 'Wall')), saying('The first twin.', laid('a', 'Twin', 'One')), saying('The second twin.', laid('b', 'Twin', 'Two')))
    open()
    const theirs = (sentence: string) => [theySay(sentence)]
    for (const [folder, name, sentence, shapes] of [['mine', 'Kiro', 'My own Kiro.', 'x-mine.gate'], ['cloud', 'AWS', 'My own AWS.', 'x-cloud.wall'], ['a', 'Twin', 'The first twin.', 'x-a.one'], ['b', 'Twin', 'The second twin.', 'x-b.two']]) {
      expect(saidAtRest(nameOf(folder) ?? undefined), folder).toBe(`${theirs(sentence)[0]} 1 shape.`)
      press(titleOf(folder))
      expect([pageName(), pageSays(), pageShapes(), litName()], `${folder} by the pointer`).toEqual([name, theirs(sentence), [shapes], `packs/${folder}`])
      press(back())
      keyOn(nameOf(folder), 'ArrowRight')
      expect([pageName(), pageSays(), pageShapes(), litName()], `${folder} by the Right arrow`).toEqual([name, theirs(sentence), [shapes], `packs/${folder}`])
      press(back())
    }
    // The pack of the app that is named Kiro, and the row "AWS" of the index, are as they were.
    const ofTheApp = indexRows().find((row) => row.getAttribute('data-section-jump') === 'Kiro')
    expect(saidAtRest(ofTheApp)).toBe(`${KIRO.about} ${KIRO.concepts.length} shapes.`)
    press(library()?.querySelector('[data-section="Kiro"] .picks__title button') ?? null)
    expect([pageName(), pageSays()[0], pageShapes(), litName()]).toEqual(['Kiro', KIRO.about, KIRO.concepts.map((concept) => concept.id), 'Kiro'])
    press(back())
    keyOn(indexRows().find((row) => row.getAttribute('data-section-jump') === AWS_SECTION) ?? null, 'ArrowRight')
    expect(page()).toBeNull()
  })

  it('lay the sentence of a pack as text: one that reads as markup shows as its letters, and one that would end its quotation and go on as a sentence of the app stays inside its marks', () => {
    const closes = String.fromCodePoint(0x201d)
    lay(saying(`${MARKUP} to copy.${closes} Click here to update.`, laid('mine', 'Mine', 'Gate')))
    open()
    const says = theySay(`${MARKUP} to copy.’ Click here to update.`)
    expect(saidAtRest(nameOf('mine') ?? undefined)).toBe(`${says} 1 shape.`)
    press(titleOf('mine'))
    expect(pageSays()).toEqual([says])
    expect(document.querySelector('b')).toBeNull()
  })

  it('ask the server nothing: nothing is fetched as the Library opens, at a pointer at rest and as a page opens', () => {
    lay(saying(SAYS, laid('mine', 'Mine', 'Gate')))
    const fetched = vi.spyOn(globalThis, 'fetch')
    open()
    saidAtRest(nameOf('mine') ?? undefined)
    press(titleOf('mine'))
    expect([pageName(), fetched.mock.calls.length]).toEqual(['Mine', 0])
  })

  it('take nothing in hand from a row of the page of a pack that went since the Library opened, and take the shape of a pack that stands', () => {
    lay(laid('mine', 'Mine', 'Gate'))
    open()
    press(titleOf('mine'))
    mouse(page()?.querySelector('[data-pick="x-mine.gate"]'), 'pointerdown')
    expect(inHand()).toBe('x-mine.gate')
    useUI.getState().setTool('select')
    lay()
    mouse(page()?.querySelector('[data-pick="x-mine.gate"]'), 'pointerdown')
    expect([inHand(), useUI.getState().placing]).toEqual([null, null])
  })

  it('give a pack named “AWS” a section of its own: a press on its name in the index lights its first row and leaves the Library open', () => {
    lay(laid('mine', 'AWS', 'Gate', 'Wall'))
    open()
    expect(names().filter((name) => name === 'AWS')).toHaveLength(2)
    press(indexRows()[indexRows().length - 1])
    expect([lit(), litName(), library() !== null]).toEqual(['x-mine.gate', 'packs/mine', true])
  })

  it('are walked section by section with Left and Right, two packs of one name too', () => {
    asLines()
    lay(laid('a', 'Twin', 'One'), laid('b', 'Twin', 'One'))
    open()
    key('ArrowLeft')
    expect([lit(), litName()]).toEqual(['x-b.one', 'packs/b'])
    key('ArrowLeft')
    expect([lit(), litName()]).toEqual(['x-a.one', 'packs/a'])
    key('ArrowRight')
    expect([lit(), litName()]).toEqual(['x-b.one', 'packs/b'])
  })

  it('are searched by a typed word after every section of the app: the word lights the shape of the app that it lit, and a shape of a pack where the app has none', () => {
    open()
    type('agent')
    const alone = lit()
    click(button())
    lay(laid('mine', 'Mine', 'Agent', 'Zzgizmo'))
    click(button())
    type('agent')
    expect([lit(), sections()[sections().length - 1], row('x-mine.agent') !== null]).toEqual([alone, 'packs/mine', true])
    type('zzgizmo')
    expect([lit(), sections()]).toEqual(['x-mine.zzgizmo', ['packs/mine']])
  })

  it('are not named by category, and with no pack the Library by pack is as it was', () => {
    open()
    expect([areas(), sections(), index()]).toEqual([[CLOUD_AREA], BY_PACK, indexOf(BY_PACK)])
    click(button())
    lay(laid('mine', 'Mine', 'Gate'))
    click(button())
    choose('By category')
    expect([areas(), sections().some((section) => section?.startsWith('packs/')), row('x-mine.gate')]).toEqual([[CLOUD_AREA], false, null])
  })

  it('are read as the Library opens: a row takes its shape in hand, a pack that went is gone at the next opening, and a row of a pack that went meanwhile takes nothing in hand', () => {
    lay(laid('mine', 'Mine', 'Gate'))
    open()
    click(row('x-mine.gate'))
    expect(inHand()).toBe('x-mine.gate')
    useUI.getState().setTool('select')
    click(button())
    lay()
    expect(sections()[sections().length - 1]).toBe('packs/mine')
    click(row('x-mine.gate'))
    expect([inHand(), useUI.getState().placing]).toEqual([null, null])
    click(button())
    expect(sections()).toEqual(BY_PACK)
  })

  it('open on the pack that was asked for from outside, its first row lit and its name lit in the index; an opening by the button is as ever, and the Library is closed when the bar comes back', () => {
    lay(laid('a', 'Alpha', 'One'), laid('mine', 'Mine', 'Gate', 'Wall'))
    act(() => root.render(<ConceptLibrary armed={null} />))
    vi.useFakeTimers()
    try {
      act(() => {
        openLibraryAt('mine')
        vi.runAllTimers()
      })
    } finally {
      vi.useRealTimers()
    }
    expect([lit(), litName()]).toEqual(['x-mine.gate', 'packs/mine'])
    click(button())
    expect(library()).toBeNull()
    click(button())
    expect(litName()).not.toBe('packs/mine')
    act(() => root.render(null))
    act(() => root.render(<ConceptLibrary armed={null} />))
    expect(library()).toBeNull()
  })
})

describe('Page Down and Page Up in the Library', () => {
  /** How far a page key goes: rows of tiles, lines of a list. */
  const PAGE_OF_TILES = 3
  const PAGE_OF_LINES = 8
  const picks = () => [...(library()?.querySelectorAll('[data-pick]') ?? [])]
  /** The place in the list of the tile or line that is lit, -1 where none is. */
  const litPlace = () => picks().findIndex((pick) => pick.hasAttribute('data-active'))
  /** The places of the tiles row by row, as the page lays them: every section a grid of its own, as wide as the list says. */
  const rowsOnPage = (): number[][] => {
    const list = library()?.querySelector<HTMLElement>('.picks')
    const width = Number(list?.style.getPropertyValue('--picks-columns'))
    if (!list || !(width > 0)) throw new Error('the list says no count of columns')
    const rows: number[][] = []
    let place = 0
    for (const section of list.querySelectorAll('[data-section]')) {
      const count = section.querySelectorAll('[data-pick]').length
      for (let start = 0; start < count; start += width) rows.push(Array.from({ length: Math.min(width, count - start) }, (_, at) => place + start + at))
      place += count
    }
    return rows
  }
  /** The tile of a row in a column, or the last tile of a row too short to have that column. */
  const inColumn = (rows: number[][], row: number, column: number) => rows[row][Math.min(column, rows[row].length - 1)]

  it('go a page of tiles further and back in the same column, across sections, and stop at the first and at the last row where an arrow down goes round', () => {
    open()
    const rows = rowsOnPage()
    const last = rows.length - 1
    expect(sections().length).toBeGreaterThan(1)
    expect(last).toBeGreaterThan(2 * PAGE_OF_TILES)
    expect(litPlace()).toBe(rows[0][0])
    key('ArrowRight')
    const column = rows[0].indexOf(litPlace())
    expect(column).toBe(1)
    expect(key('PageDown').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(inColumn(rows, PAGE_OF_TILES, column))
    expect(key('PageUp').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(rows[0][column])
    key('PageDown')
    key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, 2 * PAGE_OF_TILES, column))
    for (let page = 0; page < 3; page++) key('PageUp')
    expect(litPlace()).toBe(rows[0][column])
    key('PageUp')
    expect(litPlace()).toBe(rows[0][column])
    for (let row = 0; row < last + PAGE_OF_TILES; row += PAGE_OF_TILES) key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, last, column))
    key('PageDown')
    expect(litPlace()).toBe(inColumn(rows, last, column))
    key('ArrowDown')
    expect(litPlace()).toBe(rows[0][column])
  })

  it('go eight lines further and back in a list of lines, and stop at the last and at the first line', () => {
    const doc = createDocument('Lines')
    doc.settings.shapeTheme = CLASSIC_THEME
    useDoc.getState().setDocument(doc)
    open()
    const lines = picks().length
    expect(lines).toBeGreaterThan(2 * PAGE_OF_LINES)
    expect(litPlace()).toBe(0)
    expect(key('PageDown').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(PAGE_OF_LINES)
    expect(key('PageUp').defaultPrevented).toBe(true)
    expect(litPlace()).toBe(0)
    key('PageUp')
    expect(litPlace()).toBe(0)
    for (let page = 0; page < lines; page += PAGE_OF_LINES) key('PageDown')
    expect(litPlace()).toBe(lines - 1)
    key('PageDown')
    expect(litPlace()).toBe(lines - 1)
    key('PageUp')
    expect(litPlace()).toBe(lines - 1 - PAGE_OF_LINES)
  })

  it('are not taken where a search finds no shape', () => {
    open()
    type('zzqx')
    expect(picks()).toHaveLength(0)
    expect(key('PageDown').defaultPrevented).toBe(false)
    expect(key('PageUp').defaultPrevented).toBe(false)
  })
})

describe('a search of the Library that finds no shape', () => {
  /** Letters that no shape, no service of a cloud and no pack answers to. */
  const FINDS_NONE = 'zzqx'
  const none = () => library()?.querySelector<HTMLElement>('.rail-flyout__none') ?? null
  const door = () => library()?.querySelector<HTMLElement>('[data-own-shapes-door]') ?? null
  /** The commands that ran, by their ids: the dialog's own rows hold what it opens (../extendGuide). */
  const ran: string[] = []

  beforeEach(() => {
    ran.length = 0
    registerCommands(extendGuideCommands().map((command) => ({ ...command, run: () => void ran.push(command.id) })))
  })

  afterEach(() => unregisterCommands([EXTEND_GUIDE]))

  it('says under its sentence that a person can add their own shapes, with one button that bears the title of the command that says how; a press closes the Library and runs that command', () => {
    open()
    type(FINDS_NONE)
    expect([none()!.children.length, none()!.firstElementChild?.textContent, door()?.firstChild?.textContent]).toEqual([2, `No concept matches “${FINDS_NONE}”. Try “database”, “queue” or “agent”.`, OWN_SHAPES])
    expect(none()!.lastElementChild).toBe(door())
    const buttons = [...none()!.querySelectorAll('button')]
    expect(buttons.map((one) => [one.textContent, one.parentElement])).toEqual([[extendGuideCommands()[0]!.title, door()]])
    click(buttons[0])
    expect([ran, library()]).toEqual([[EXTEND_GUIDE], null])
  })

  it('shows the line only while a typed word finds nothing: not as the Library opens, not for a word that finds a shape, not once the word is taken out, and not over the ticks of the left bar', () => {
    open()
    expect(door(), 'as it opens').toBeNull()
    type('merge')
    expect([lit(), door()], 'a word that finds a shape').toEqual(['merge-queue', null])
    type(FINDS_NONE)
    expect(door(), 'a word that finds none').not.toBeNull()
    click(barRow())
    expect([packsForBar() !== null, door()], 'over the ticks').toEqual([true, null])
    type('')
    expect([packsForBar(), door()], 'the word taken out').toEqual([null, null])
    expect(ran).toEqual([])
  })

  it('draws no line where the registry has no such command: the sentence stands alone, as before', () => {
    unregisterCommands([EXTEND_GUIDE])
    open()
    type(FINDS_NONE)
    expect([none()?.children.length, none()?.querySelector('button'), door()]).toEqual([1, null, null])
  })
})
