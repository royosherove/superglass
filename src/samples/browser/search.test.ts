import { describe, expect, it, vi } from 'vitest'
import { phasesOf } from '../../model/phases'
import { CATEGORIES } from '../categories'
import { loadSample, SAMPLES } from '../index'
import { BLANK, exampleCards, exampleTabs, START } from './catalog'
import { findExamples, foundAmong, foundSays, searchedOf, TO_TRY } from './search'
import { cardOf } from './testkit'

// The app's own builder of an example, counted: the rows on what the search costs read how often it ran.
vi.mock('../index', async (original) => {
  const samples = await original<typeof import('../index')>()
  return { ...samples, loadSample: vi.fn(samples.loadSample) }
})

/** Cards of the tests' own, as the search reads them: no example of the app is among them. */
const REVIEW = searchedOf({ ...cardOf('review', 'kind-1'), name: 'Review becomes the bottleneck', description: 'Six coding agents and two reviewers for a week.' }, 'AI factories', ['Coding agent', 'Edge router'])
const STORE = searchedOf({ ...cardOf('store', 'kind-2', '3 phases, 1 layer, 7 shapes'), name: 'Files in a store', description: 'A producer writes what a consumer reads.' }, 'Cloud', ['S3 bucket', 'Review\nqueue'])
const TOLD = searchedOf({ ...cardOf('told', 'kind-3', '1 story, 1 layer, 6 shapes'), name: 'Unlocking, step by step', description: 'A rider unlocks a bike.' }, 'Architecture', ['Rider', 'Lock'])
const AMONG = [REVIEW, STORE, TOLD]

const ids = (typed: string, among = AMONG) => foundAmong(typed, among).map((card) => card.id)

describe('the rule of the examples’ search, on cards of the tests’ own', () => {
  it('finds a card where the typed word begins a word of its name or of its sentence, and not where it only stands inside one', () => {
    expect(ids('bottle')).toEqual(['review'])
    expect(ids('neck')).toEqual([])
    expect(ids('coding')).toEqual(['review'])
    expect(ids('producer')).toEqual(['store'])
    expect(ids('roducer')).toEqual([])
  })

  it('takes every typed word: each must begin a word of the card, in whatever order and wherever each is found', () => {
    expect(ids('week agents six')).toEqual(['review'])
    // One word in the name, one in the kind, one in a shape's name.
    expect(ids('files cloud bucket')).toEqual(['store'])
    expect(ids('files cloud rider')).toEqual([])
  })

  it('makes no difference between capitals and small letters, in what is typed and in what is read', () => {
    expect(ids('REVIEW Becomes')).toEqual(['review'])
    expect(ids('s3')).toEqual(['store'])
    expect(ids('S3')).toEqual(['store'])
  })

  it('finds a card by the name of a shape of its drawing, also where the name stands on two lines', () => {
    expect(ids('router')).toEqual(['review'])
    expect(ids('lock')).toEqual(['told'])
    expect(ids('queue')).toEqual(['store'])
  })

  it('finds a card by the name of its kind', () => {
    expect(ids('architecture')).toEqual(['told'])
    expect(ids('ai fact')).toEqual(['review'])
  })

  it('finds by “phases” the card whose facts say phases and by “stories” the one whose facts say a story; the layers, the shapes and the numbers of the facts find none', () => {
    expect(ids('phases')).toEqual(['store'])
    expect(ids('phase')).toEqual(['store'])
    expect(ids('stories')).toEqual(['told'])
    expect(ids('layer')).toEqual([])
    expect(ids('shapes')).toEqual([])
    expect(ids('7')).toEqual([])
  })

  it('lists what its name or its sentence finds first, then what its kind, its facts or a shape’s name finds, each in the order the cards came in', () => {
    // "Review" begins the first card's name; the second card has it in a shape's name alone.
    expect(ids('review')).toEqual(['review', 'store'])
    expect(ids('review', [STORE, REVIEW, TOLD])).toEqual(['review', 'store'])
    // "Step" is in the third card's name, "store" in the second's: both by what the card shows, in their order.
    expect(ids('st')).toEqual(['store', 'told'])
  })

  it('finds nothing for a typing with no letter and no digit in it', () => {
    expect(ids('...')).toEqual([])
    expect(ids('  ')).toEqual([])
  })
})

describe('what stands in the place of the tabs while a word is typed', () => {
  it('counts what is found: “8 examples match”, “1 example matches”', () => {
    expect(foundSays(8, 'agent')).toBe('8 examples match')
    expect(foundSays(1, 'blank')).toBe('1 example matches')
  })

  it('says where nothing is found what was typed and three words to try', () => {
    expect(foundSays(0, 'xyz')).toBe('No example matches "xyz". Try "aws", "phases" or "review".')
  })

  it('says a long typing cut, on one line', () => {
    const said = foundSays(0, `one  two\tthree ${'x'.repeat(80)}`)
    expect(said).toMatch(/^No example matches "one two three x{34}…"\. Try /)
  })
})

describe('the search of the app’s examples', () => {
  const found = (typed: string) => findExamples(typed).map((card) => card.id)
  const listed = SAMPLES.filter((sample) => !sample.unlisted)

  it.each(TO_TRY)('finds an example by “%s”, a word that the browser offers to try', (word) => {
    expect(found(word).length).toBeGreaterThan(0)
  })

  it('finds by “phases” the examples whose drawing has phases, those that say the word on their card first', () => {
    const withPhases = listed.filter((sample) => phasesOf(loadSample(sample.id)!).length > 0).map((sample) => sample.id)
    expect(withPhases.length).toBeGreaterThan(1)
    expect(found('phases').toSorted()).toEqual(withPhases.toSorted())
    expect(found('phases')[0]).toBe('ticket-in-three-phases')
  })

  it('finds the blank diagram by “blank”', () => {
    expect(found('blank')).toEqual([BLANK])
  })

  it('finds examples by the shapes of their drawings, with no list of words kept by hand: “router” and “reviewer” each find one that does not say the word on its card', () => {
    for (const word of ['router', 'reviewer']) {
      const silent = findExamples(word).filter((card) => !new RegExp(`\\b${word}`, 'i').test(`${card.name} ${card.description}`))
      expect(silent.length, word).toBeGreaterThan(0)
    }
  })

  it('looks through every tab: an example of each kind that has a tab is found by its kind’s name', () => {
    for (const tab of exampleTabs().filter((one) => one.id !== START)) expect(found(tab.name), tab.name).toEqual(expect.arrayContaining(tab.cards.map((card) => card.id)))
  })

  it('shows a found card with its kind said before its facts, as “Start here” does, and the blank diagram with none', () => {
    const kinds = new Map<string, string>(CATEGORIES.map((kind) => [kind.id, kind.name]))
    for (const card of findExamples('a')) expect(card.meta, card.id).toBe(card.category === null ? '' : `${kinds.get(card.category)}. ${exampleCards().find((one) => one.id === card.id)!.meta}`)
    expect(found('a')).toContain(BLANK)
  })

  it('builds the examples’ drawings for the names of their shapes once, at the first search: none as the cards and the tabs are worked out, none at a later search', async () => {
    vi.resetModules()
    const samples = await import('../index')
    const catalog = await import('./catalog')
    const search = await import('./search')
    const built = vi.mocked(samples.loadSample)
    built.mockClear()
    const cards = catalog.exampleTabs().flatMap((tab) => tab.cards)
    expect(cards.length).toBeGreaterThan(0)
    // What the browser builds as it opens: each example once, for its card.
    expect(built).toHaveBeenCalledTimes(listed.length)
    search.findExamples('a')
    expect(built).toHaveBeenCalledTimes(2 * listed.length)
    search.findExamples('ab')
    search.findExamples('phases')
    expect(built).toHaveBeenCalledTimes(2 * listed.length)
  })
})
