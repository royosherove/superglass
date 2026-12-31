import { describe, expect, it } from 'vitest'
import { CATEGORIES } from '../categories'
import type { Category } from '../categories'
import { SAMPLES } from '../index'
import { BLANK, exampleCards, exampleTabs, START, tabsOf } from './catalog'
import { cardOf, ELEVEN_KINDS } from './testkit'

describe('the categories of the examples', () => {
  it('are twelve, in the order of their tabs', () => {
    expect(CATEGORIES.map(({ id, name }) => [id, name])).toEqual([
      ['ai-factories', 'AI factories'],
      ['factory-specs', 'Factory specs'],
      ['loop-engineering', 'Loop engineering'],
      ['architecture', 'Architecture'],
      ['c4', 'C4'],
      ['cloud', 'Cloud'],
      ['network', 'Network'],
      ['data', 'Data'],
      ['security', 'Security'],
      ['process', 'Process'],
      ['operations', 'Operations'],
      ['sankey', 'Sankey'],
    ])
  })

  it('mark five kinds for “Start here”: AI factories, Architecture, Data, Process and Operations', () => {
    expect(CATEGORIES.filter((category: Category) => category.startHere).map((category) => category.name)).toEqual(['AI factories', 'Architecture', 'Data', 'Process', 'Operations'])
  })

  it('are named by every example that has a card, and by no diagram kept for tests', () => {
    const ids: string[] = CATEGORIES.map((category) => category.id)
    for (const sample of SAMPLES) {
      if (sample.unlisted) expect(sample.category, sample.id).toBeUndefined()
      else expect(ids, sample.id).toContain(sample.category)
    }
  })

  it('each hold at least one example that has a card, so every kind has its tab', () => {
    const named = new Set(SAMPLES.filter((sample) => !sample.unlisted).map((sample) => sample.category))
    expect(CATEGORIES.filter((category) => !named.has(category.id)).map((category) => category.name)).toEqual([])
  })
})

describe('the tabs of the examples, by their rule', () => {
  it('show a category only while it holds a card', () => {
    const tabs = tabsOf(ELEVEN_KINDS, [cardOf('a', 'kind-3'), cardOf('b', 'kind-9'), cardOf('c', 'kind-3')])
    expect(tabs.map((tab) => [tab.id, tab.name, tab.cards.map((card) => card.id)])).toEqual([
      [START, 'Start here', ['a', 'b']],
      ['kind-3', 'Kind 3', ['a', 'c']],
      ['kind-9', 'Kind 9', ['b']],
    ])
  })

  it('begin with “Start here”: the first card of each category that is marked for it, in the categories’ order, its category said before its facts, then the card of no category', () => {
    const tabs = tabsOf(ELEVEN_KINDS, [cardOf('late', 'kind-11'), cardOf('blank', null, ''), cardOf('early', 'kind-1', '3 layers, 9 shapes'), cardOf('second', 'kind-1')])
    expect(tabs[0].cards.map((card) => [card.id, card.meta])).toEqual([
      ['early', 'Kind 1. 3 layers, 9 shapes'],
      ['late', 'Kind 11. 1 layer, 2 shapes'],
      ['blank', ''],
    ])
    // Under its own tab a card says its facts alone, and the card of no category is under none.
    expect(tabs.slice(1).map((tab) => tab.cards.map((card) => [card.id, card.meta]))).toEqual([
      [
        ['early', '3 layers, 9 shapes'],
        ['second', '1 layer, 2 shapes'],
      ],
      [['late', '1 layer, 2 shapes']],
    ])
  })

  it('give a category that is not marked for “Start here” its tab alone: its first card stands under its tab and not on “Start here”', () => {
    const [marked, { id, name }] = ELEVEN_KINDS
    const tabs = tabsOf([marked, { id, name }], [cardOf('a', marked.id), cardOf('b', id), cardOf('blank', null, '')])
    expect(tabs.map((tab) => [tab.name, tab.cards.map((card) => card.id)])).toEqual([
      ['Start here', ['a', 'blank']],
      ['Kind 1', ['a']],
      ['Kind 2', ['b']],
    ])
  })

  it('give eleven categories with a card each twelve tabs, in the categories’ order whatever the cards’ order', () => {
    const tabs = tabsOf(ELEVEN_KINDS, ELEVEN_KINDS.map((kind) => cardOf(`of-${kind.id}`, kind.id)).reverse())
    expect(tabs.map((tab) => tab.name)).toEqual(['Start here', ...ELEVEN_KINDS.map((kind) => kind.name)])
    expect(tabs[0].cards.map((card) => card.id)).toEqual(ELEVEN_KINDS.map((kind) => `of-${kind.id}`))
  })
})

describe('the tabs of the examples, as they are today', () => {
  const tabs = exampleTabs()

  it('are “Start here” with the first example of each kind that is marked for it and the blank diagram, then AI factories, Factory specs, Loop engineering, Architecture, C4, Cloud, Network, Data, Security, Process, Operations and Sankey', () => {
    expect(tabs.map((tab) => [tab.name, tab.cards.map((card) => card.id)])).toEqual([
      ['Start here', ['agent-platform-2027', 'layered-system', 'event-pipeline', 'workflow-3d', 'release-in-steps', BLANK]],
      [
        'AI factories',
        [
          'agent-platform-2027',
          'ticket-to-pull-request',
          'review-bottleneck',
          'emails-filtered',
          'alarm-at-night',
          'agentcore-on-aws',
          'ticket-in-three-phases',
          'built-the-old-way',
          'built-the-fast-lane',
          'factory-pack',
          'ai-software-factory',
          'line-to-finish',
        ],
      ],
      ['Factory specs', ['abstract-one-station', 'abstract-factory', 'open-factory-ticket-line', 'open-factory-page-line']],
      ['Loop engineering', ['five-loops', 'inner-loop', 'failed-run', 'review-by-risk', 'from-production']],
      ['Architecture', ['layered-system', 'bike-share-at-night']],
      ['C4', ['c4-three-levels', 'c4-deployment', 'c4-in-layers']],
      ['Cloud', ['one-server-to-two-regions', 'moving-to-the-cloud', 'booking-site-in-layers']],
      ['Network', ['stations-on-the-network', 'office-network-in-layers']],
      ['Data', ['event-pipeline', 'when-an-event-fails', 'recordings-to-tables', 'apps-to-warehouse']],
      ['Security', ['threats-and-fixes', 'threats-in-layers', 'threats-by-trust', 'attack-tree', 'data-flows', 'ride-request', 'stolen-access-key', 'ransomware-in-a-cloud-account', 'data-leaves-through-a-staff-account', 'six-threats-and-responses']],
      ['Process', ['workflow-3d', 'dev-workflow', 'whiteboard-workflow']],
      ['Operations', ['release-in-steps', 'watched-service-in-layers']],
      ['Sankey', ['household-budget', 'energy-balance', 'shop-funnel', 'agent-run-tokens']],
    ])
  })

  it('hold every card of an example under its category’s tab, once, and the blank diagram on “Start here” alone', () => {
    const underKinds = tabs.slice(1).flatMap((tab) => tab.cards)
    expect(underKinds.map((card) => card.id).toSorted()).toEqual(
      exampleCards()
        .filter((card) => card.id !== BLANK)
        .map((card) => card.id)
        .toSorted(),
    )
    for (const card of underKinds) expect(exampleCards(), card.id).toContain(card)
  })

  it('say a card’s category before its facts on “Start here”, and nothing before the blank diagram’s', () => {
    expect(tabs[0].cards.map((card) => card.meta.replace(/\d+ shapes/, 'N shapes'))).toEqual([
      'AI factories. 8 layers, N shapes',
      'Architecture. 3 layers, N shapes',
      'Data. 2 layers, N shapes',
      'Process. 3 layers, N shapes, 3 diagrams inside',
      'Operations. 4 phases, 1 layer, N shapes',
      '',
    ])
  })

  it('are worked out once', () => {
    expect(exampleTabs()).toBe(tabs)
  })
})
