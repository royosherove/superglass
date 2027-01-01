import { describe, expect, it } from 'vitest'
import type { Finding, FindingKind } from '../../../api/check'
import { bicycleShop } from './bicycleShopTestkit'
import { fixedToast, foundAt, foundSaid, leftToast } from './foundSaid'

const shop = bicycleShop()
const said = (kind: FindingKind, about: Partial<Finding>): string => foundSaid(shop, { kind, message: 'updateConnector "fromSide"', shapes: [], connectors: [], ...about })

describe('what the check finds, said to a person', () => {
  it.each<[FindingKind, Partial<Finding>, string]>([
    ['overlap', { shapes: ['pumps', 'tyres'] }, '“Pumps” and “Tyres” overlap.'],
    ['overlap', { shapes: ['pumps', 'yard'] }, '“Pumps” stands across the edge of “Yard”.'],
    ['stacked', { shapes: ['pumps', 'tyres'] }, '“Pumps” and “Tyres” hide each other in the flat view: they are on two layers.'],
    ['through', { shapes: ['stand'], connectors: ['card'] }, '“job card” runs through “Repair stand”.'],
    ['through', { shapes: ['stand', 'till', 'desk'], connectors: ['card'] }, '“job card” runs through “Repair stand” and 2 more shapes.'],
    ['shared', { connectors: ['card', 'bill'] }, '“job card” and “bill” run on top of each other.'],
    ['label', { shapes: ['stand'], connectors: ['card'] }, 'The label “job card” lies on “Repair stand”.'],
    ['words-over', { connectors: ['card', 'bill'] }, 'The labels “job card” and “bill” lie on each other.'],
    ['empty-zone', { shapes: ['yard'] }, '“Yard” has nothing in it.'],
    ['tight-label', { shapes: ['till'] }, 'The name “Till” does not fit its shape.'],
    ['name-covered', { shapes: ['till', 'desk'] }, '“Front desk” covers the name under “Till”.'],
    ['loop', { connectors: ['bill'] }, '“bill” turns back over itself.'],
    ['crowded-loop', { shapes: ['desk'] }, 'A loop at “Front desk” has no room.'],
    ['sankey-crowded', {}, 'A Sankey has more bars in one column than its frame has room to name.'],
    ['empty-layer', { layers: ['floor'] }, 'The layer “Shop floor” is empty.'],
    ['name-unread', { shapes: ['till'] }, '“Till” cannot be read in its colour.'],
    ['name-unread', { connectors: ['bill'] }, '“bill” cannot be read in its colour.'],
    ['copy-behind', { shapes: ['till'] }, 'The diagram inside “Till” is behind its original.'],
    ['copy-behind', {}, 'The diagram inside a shape is behind its original.'],
    ['too-large', {}, 'This diagram is too large to check whole. The rest of this list was found before the check stopped.'],
  ])('says %s about %o', (kind, about, sentence) => {
    expect(said(kind, about)).toBe(sentence)
  })

  it('names a connector with no label by its two ends, and a shape with no name plainly', () => {
    const quiet = structuredClone(shop)
    quiet.edges.card.label = ' '
    quiet.nodes.bench.label = ''
    expect(foundSaid(quiet, { kind: 'through', message: '', shapes: ['stand'], connectors: ['card'] })).toBe('The line from “Front desk” to a shape with no name runs through “Repair stand”.')
  })

  it('keeps the longest names within the line of the simple UI', () => {
    const long = structuredClone(shop)
    for (const item of [...Object.values(long.nodes), ...Object.values(long.edges)]) item.label = 'Saddles and handlebars '.repeat(20)
    expect(foundAt(98, 100, foundSaid(long, { kind: 'stacked', message: '', shapes: ['pumps', 'tyres'], connectors: [] })).length).toBeLessThanOrEqual(120)
  })
})

describe('what a fix says', () => {
  it.each([
    [{ before: 6, left: 3, ended: false }, 'Fixed 3 things. No shape moved. Ctrl+Z takes it back.', '3 left: “Check the picture” shows them.'],
    [{ before: 1, left: 0, ended: false }, 'Fixed 1 thing. No shape moved. Ctrl+Z takes it back.', ''],
    [{ before: 0, left: 0, ended: false }, 'Nothing to fix in this diagram.', ''],
    [{ before: 1, left: 1, ended: false }, 'The one thing found cannot be fixed without you: nothing was changed.', '1 left: “Check the picture” shows it.'],
    [{ before: 2, left: 2, ended: false }, 'None of the 2 things found can be fixed without you: nothing was changed.', '2 left: “Check the picture” shows them.'],
    [{ before: 9, left: 4, ended: true }, 'Fixed 5 things. No shape moved. Ctrl+Z takes it back.', 'The diagram is large and not all of it was looked at: “Fix lines and layers” goes on.'],
    [{ before: 0, left: 0, ended: true }, 'This diagram is too large to fix whole, and nothing was changed.', ''],
  ])('of %o', (facts, first, second) => {
    expect([fixedToast(facts, 'Ctrl+Z'), leftToast(facts)]).toEqual([first, second])
  })
})
