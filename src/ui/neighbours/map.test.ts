import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from '../../model/defaults'
import { neighboursOf } from '../../model/neighbours'
import type { ArchDocument, ArrowHead, NodeItem } from '../../model/types'
import { loadSample } from '../../samples'
import { declarations, sheet } from '../../styles/testing/sheet'
import type { Obstacle } from '../connectTo/words'
import { audienceSizes } from '../whatIs/sizes'
import { shapeName } from '../wrap/words'
import { besideTheMap, folds, LETTER_PX, listed, nextFit, notShown, notShownAmong, ROOM_PRESENTING, rowsFor, rowsWorthTrying, sidesOf } from './map'
import type { Beside, Fit } from './map'
import type { Side, Tile } from './map'
import { drawing, wire } from '../../model/testing/drawing'

const REACHED = (): Obstacle | null => null

/** The names on each side of a shape's map. */
const names = (sides: Record<Side, readonly Tile[]>): Record<Side, string[]> => ({ in: sides.in.map((tile) => shapeName(tile.other)), out: sides.out.map((tile) => shapeName(tile.other)) })

/** The map of the shape called `name` on an example, with every neighbour within reach unless `barred` says otherwise. */
function onSample(sample: string, name: string, barred: (shape: NodeItem, doc: ArchDocument) => Obstacle | null = REACHED) {
  const doc = loadSample(sample)
  const shape = Object.values(doc?.nodes ?? {}).find((node) => shapeName(node) === name)
  if (!doc || !shape) throw new Error(`${name} of ${sample} is gone`)
  return sidesOf(doc, neighboursOf(doc, shape.id), (other) => barred(other, doc))
}

describe('the two sides of a shape’s map', () => {
  it('puts what ends at the shape on the side that comes in and what starts at it on the side that goes out', () => {
    const doc = drawing(['hub', 'before', 'after'], [wire('in', 'before', 'hub'), wire('out', 'hub', 'after')])

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED))).toEqual({ in: ['before'], out: ['after'] })
  })

  it('goes by where a connector starts and ends, whatever heads a person drew: none, two, one at its start, a dot', () => {
    const heads: Array<{ arrowStart: ArrowHead; arrowEnd: ArrowHead }> = [
      { arrowStart: 'none', arrowEnd: 'none' },
      { arrowStart: 'arrow', arrowEnd: 'arrow' },
      { arrowStart: 'arrow', arrowEnd: 'none' },
      { arrowStart: 'none', arrowEnd: 'dot' },
    ]
    for (const drawn of heads) {
      const doc = drawing(['hub', 'peer'], [wire('w', 'hub', 'peer', '', undefined, drawn)])

      expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED))).toEqual({ in: [], out: ['peer'] })
    }
  })

  it('keeps a relation on the side its ends give, and a call the shape makes on the side that goes out', () => {
    const doc = drawing(['hub', 'kin', 'tool'], [wire('kin', 'kin', 'hub', '', { role: 'link' }), wire('asks', 'hub', 'tool', '', { role: 'call' })])

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED))).toEqual({ in: ['kin'], out: ['tool'] })
  })

  it('makes ONE tile of two connectors to one neighbour the same way, with both connectors in the document’s order', () => {
    const doc = drawing(['hub', 'peer'], [wire('first', 'hub', 'peer'), wire('second', 'hub', 'peer')])

    const { out } = sidesOf(doc, neighboursOf(doc, 'hub'), REACHED)

    expect(out).toHaveLength(1)
    expect(out[0].joined.map((one) => one.connector.id)).toEqual(['first', 'second'])
  })

  it('stands a shape that is joined both ways on both sides', () => {
    const doc = drawing(['hub', 'peer'], [wire('there', 'hub', 'peer'), wire('back', 'peer', 'hub')])

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED))).toEqual({ in: ['peer'], out: ['peer'] })
  })

  it('says of each neighbour what keeps it from being taken in hand', () => {
    const doc = drawing(['hub', 'near', 'far'], [wire('a', 'hub', 'near'), wire('b', 'hub', 'far')])

    const { out } = sidesOf(doc, neighboursOf(doc, 'hub'), (shape) => (shape.id === 'far' ? 'locked' : null))

    expect(out.map((tile) => tile.barred)).toEqual([null, 'locked'])
  })
})

describe('the order on a side', () => {
  it('lists hand-offs, then calls, then uses, then relations, by each tile’s first connector', () => {
    const doc = drawing(
      ['hub', 'kin', 'unit', 'tool', 'next'],
      [wire('k', 'hub', 'kin', '', { role: 'link' }), wire('u', 'hub', 'unit', '', { role: 'uses' }), wire('t', 'hub', 'tool', '', { role: 'call' }), wire('n', 'hub', 'next', '', { role: 'flow' })],
    )

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED)).out).toEqual(['next', 'tool', 'unit', 'kin'])
  })

  it('lists the hand-off that waits for no outcome before those that wait for one', () => {
    const doc = drawing(['hub', 'retry', 'next'], [wire('r', 'hub', 'retry', '', { on: 'failed' }), wire('n', 'hub', 'next')])

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED)).out).toEqual(['next', 'retry'])
  })

  it('lists connectors of one sort as a person reads the diagram: the top layer first, then row by row', () => {
    const doc = drawing(['hub', 'east', 'west', 'above'], [wire('e', 'hub', 'east'), wire('w', 'hub', 'west'), wire('a', 'hub', 'above')])
    const top = createLayer('Top', 1, 'top')
    doc.layers.push(top)
    doc.nodes.above = { ...doc.nodes.above, layerId: top.id }
    doc.nodes.west = { ...doc.nodes.west, position: { x: -400, z: 0 } }

    expect(names(sidesOf(doc, neighboursOf(doc, 'hub'), REACHED)).out).toEqual(['above', 'west', 'east'])
  })

  it('is, on “Coding agent” of “Ticket to merged pull request”, the order the owner is shown first', () => {
    expect(names(onSample('ticket-to-pull-request', 'Coding agent'))).toEqual({
      in: ['New ticket', 'Reviewer', 'CI pipeline', 'Reviewer agent'],
      out: ['Pull request', 'Reviewer', 'Conversation', 'Checkpoint', 'LLM gateway', 'Tools', 'Cloud computers'],
    })
  })

  it('is, on “Lead agent” of the reference, one that comes in and seven that go out', () => {
    expect(names(onSample('agent-platform-2027', 'Lead agent'))).toEqual({
      in: ['Conversation'],
      out: ['Task board', 'Session', 'Post to conversation', 'Ask a person', 'LLM gateway', 'Tool gateway', 'Cloud computers'],
    })
  })
})

describe('how many rows a side gets', () => {
  const atRest = (most: number, ...beside: Beside[]) => rowsFor({ most, presenting: false, beside })
  /** In front of a room a card's room is the same in its letters on every stage: `most` is not read. */
  const forARoom = (...beside: Beside[]) => rowsFor({ most: 0, presenting: true, beside })
  /** The rows of a card that shows nothing beside its map, of one with the row of the diagram inside, and of one with a person's words too. */
  const three = (rows: (...beside: Beside[]) => number) => [rows(), rows('inside'), rows('inside', 'words')]

  it('is four, three beside the row of the diagram inside and two beside a person’s words too, where a card may be 368 px high (Build at 1280 x 720)', () => {
    expect(three((...beside) => atRest(368, ...beside))).toEqual([4, 3, 2])
  })

  it('is two, and none beside the row of the diagram inside, where a card may be 248 px high (Observe at 1280 x 720)', () => {
    expect(three((...beside) => atRest(248, ...beside))).toEqual([2, 0, 0])
  })

  it('is three, two and none in front of a room, on every stage: the head and a person’s words are a quarter larger there', () => {
    expect(three(forARoom)).toEqual([3, 2, 0])
  })

  it('is one fewer beside a person’s words alone', () => {
    expect(atRest(368, 'words')).toBe(3)
  })

  it('leaves room for the two lines of the keys’ way under the map of a card that keys brought', () => {
    expect([atRest(368, 'keys'), atRest(248, 'keys')]).toEqual([4, 1])
  })

  it('is one fewer within a diagram inside a shape, where the line over a side names that diagram and what leads there from outside is said', () => {
    expect(atRest(368, 'within')).toBe(3)
  })

  it('is none where the shape itself, with its own name on two lines, would not stand whole: a row needs less than that', () => {
    const overTheRows = (besideTheMap({ presenting: false, beside: [] }) + 2.2) * LETTER_PX

    expect([atRest(overTheRows + 4.9 * LETTER_PX), atRest(overTheRows + 5.01 * LETTER_PX)]).toEqual([0, 1])
  })

  it('is never more than four, and never fewer than none', () => {
    expect(atRest(1080)).toBe(4)
    expect(atRest(60, 'inside', 'words')).toBe(0)
  })

  it('leaves the card, beside the map’s box, what stands over the map and what each thing beside it takes', () => {
    expect(besideTheMap({ presenting: false, beside: [] })).toBe(7.45)
    expect(besideTheMap({ presenting: false, beside: ['inside', 'words', 'keys', 'within'] })).toBeCloseTo(7.45 + 6.5 + 5.4 + 3 + 5.7, 5)
  })

  it('leaves more in front of a room: a quarter of a letter for the head, and six tenths for a person’s words where the card shows them', () => {
    expect(besideTheMap({ presenting: true, beside: [] })).toBeCloseTo(7.7, 5)
    expect(besideTheMap({ presenting: true, beside: ['words'] })).toBeCloseTo(7.7 + 6, 5)
  })

  it('counts a card’s letters at rest by the size the page’s token gives them', () => {
    expect(declarations(sheet('styles/tokens.css'), ':root').get('--text-sm')).toBe(`${LETTER_PX}px`)
  })

  it('counts a card’s room in front of a room as the least that 60 per cent of a stage is in a caption’s letters, from 640 px up', () => {
    /** How high a card may be on a stage, in the letters the card has there. */
    const room = (stage: number) => Math.floor(0.6 * stage) / Number.parseFloat(String((audienceSizes(stage) as Record<string, string>)['--whatis-sentence']))
    const least = Math.min(...Array.from({ length: 1561 }, (_, at) => room(640 + at)))

    expect([room(720), room(1080)]).toEqual([27, 27])
    expect(least).toBeGreaterThanOrEqual(ROOM_PRESENTING)
    expect(least - ROOM_PRESENTING).toBeLessThan(0.2)
  })
})

describe('the rows of a card that gave way in height, by what the page measured', () => {
  /*
   * The card that Tab brought to “Coding agent” of “Ticket to merged pull request” at 1280 x 720, as the look at
   * the map's cut found it and as it was measured on that build: it may be 207 px high and holds 91.6 px beside
   * its map; the map is 23.2 px as its one line (no row, and one row, which would leave a side its “and N more”
   * alone), 85.1 px with two rows a side, 105.3 px with three and 154.5 px with four.
   */
  const HAS = 207 - 91.6
  const NEEDS = [23.2, 23.2, 85.1, 105.3, 154.5]
  /** The rows the page comes to rest at, from `rows` on, where its map may be `has` px high. */
  function restsAt(rows: number, has = HAS): number {
    let fit: Fit = { rows, tooMany: Infinity }
    for (let tries = 0; tries < 12; tries++) {
      const next = nextFit(fit, { has, needs: NEEDS[fit.rows] }, 4)
      if (next === fit) return fit.rows
      fit = next
    }
    throw new Error('the count never rests')
  }

  it('is none by the count from the parts at their tallest, on a card that may be 207 px high: the look’s own case', () => {
    expect(rowsFor({ most: 207, presenting: false, beside: ['keys'] })).toBe(0)
  })

  it('is three there by what the parts measure: the card holds three rows a side, and a fourth would be cut', () => {
    expect(restsAt(0)).toBe(3)
  })

  it('is a row fewer where the map as it is drawn does not fit, and that count is never tried again', () => {
    expect(nextFit({ rows: 4, tooMany: Infinity }, { has: HAS, needs: NEEDS[4] }, 4)).toEqual({ rows: 3, tooMany: 4 })
    expect(restsAt(4)).toBe(3)
  })

  it('goes no higher than one row, which a hub draws as its one line, where the card does not hold two', () => {
    expect(restsAt(0, 80)).toBe(1)
  })

  it('stays as it is where not even the one line fits: there is no row to give', () => {
    const none: Fit = { rows: 0, tooMany: Infinity }

    expect(nextFit(none, { has: 10, needs: 23.2 }, 4)).toBe(none)
  })

  it('keeps a pixel free: the page says its heights to the whole pixel', () => {
    const two: Fit = { rows: 2, tooMany: Infinity }

    expect([nextFit(two, { has: 100, needs: 99.5 }, 4).rows, nextFit(two, { has: 100, needs: 99 }, 4).rows]).toEqual([1, 3])
  })

  it('tries no more rows than draw something: as many as the longer side has neighbours, four at the most', () => {
    const one: Fit = { rows: 1, tooMany: Infinity }

    expect(nextFit(one, { has: 400, needs: 60 }, 1)).toBe(one)
    expect([rowsWorthTrying(onSample('ticket-to-pull-request', 'Main branch')), rowsWorthTrying(onSample('ticket-to-pull-request', 'Coding agent'))]).toEqual([1, 4])
  })
})

describe('what a side lists in its rows', () => {
  const sevenOut = () => onSample('ticket-to-pull-request', 'Coding agent').out

  it('lists every neighbour where they fit', () => {
    const { in: four } = onSample('ticket-to-pull-request', 'Coding agent')

    expect(listed(four, 4)).toMatchObject({ more: 0, moreNotShown: 0 })
    expect(listed(four, 4).tiles).toHaveLength(4)
  })

  it('lists one row fewer of them and the row for the rest where they are more than its rows: three and “and 4 more” of seven in four rows', () => {
    const rows = listed(sevenOut(), 4)

    expect(rows.tiles.map((tile) => shapeName(tile.other))).toEqual(['Pull request', 'Reviewer', 'Conversation'])
    expect(rows.more).toBe(4)
  })

  it('lists every one in the card that is open, however many', () => {
    expect(listed(sevenOut(), Infinity)).toMatchObject({ more: 0 })
    expect(listed(sevenOut(), Infinity).tiles).toHaveLength(7)
  })

  it('counts, behind the row for the rest, the neighbours that are not on the stage: with “Models and tools” hidden, 3 of the 4 behind “Lead agent”’s row', () => {
    const hidden = (shape: NodeItem, doc: ArchDocument): Obstacle | null => (doc.layers.find((layer) => layer.id === shape.layerId)?.name === 'Models and tools' ? 'hidden' : null)
    const { out } = onSample('agent-platform-2027', 'Lead agent', hidden)

    const rows = listed(out, 4)

    expect(rows.tiles.map((tile) => [shapeName(tile.other), notShown(tile)])).toEqual([
      ['Task board', false],
      ['Session', false],
      ['Post to conversation', true],
    ])
    expect(rows).toMatchObject({ more: 4, moreNotShown: 3 })
  })
})

describe('a neighbour that is not on the stage', () => {
  const tile = (barred: Obstacle | null): Tile => ({ other: createNode({ id: 'n', layerId: 'l', kind: 'box' }), joined: [], barred })

  it('is one on a hidden layer and one that is not showing for another reason', () => {
    expect(notShown(tile('hidden'))).toBe(true)
    expect(notShown(tile('away'))).toBe(true)
  })

  it('is not one on a locked, a dimmed or a faded layer: that one is on the stage; nor one within reach', () => {
    expect(notShown(tile('locked'))).toBe(false)
    expect(notShown(tile('dimmed'))).toBe(false)
    expect(notShown(tile('faded'))).toBe(false)
    expect(notShown(tile(null))).toBe(false)
  })

  it('is counted once where it stands on both sides', () => {
    const doc = drawing(['hub', 'peer', 'other'], [wire('there', 'hub', 'peer'), wire('back', 'peer', 'hub'), wire('o', 'hub', 'other')])

    expect(notShownAmong(sidesOf(doc, neighboursOf(doc, 'hub'), (shape) => (shape.id === 'peer' ? 'hidden' : null)))).toBe(1)
  })
})

describe('when the map is its one line', () => {
  const sides = (comeIn: number, goOut: number): Record<Side, Tile[]> => {
    const some = (count: number): Tile[] => Array.from({ length: count }, (_, at) => ({ other: createNode({ id: `n${at}`, layerId: 'l', kind: 'box' }), joined: [], barred: null }))
    return { in: some(comeIn), out: some(goOut) }
  }

  it('folds where no row fits', () => {
    expect(folds(sides(1, 1), 0)).toBe(true)
  })

  it('folds where a side would be left its row for the rest alone: one row and two neighbours on a side', () => {
    expect(folds(sides(1, 2), 1)).toBe(true)
  })

  it('does not fold where each side’s one neighbour fits the one row, nor where two rows hold one and the rest', () => {
    expect(folds(sides(1, 1), 1)).toBe(false)
    expect(folds(sides(0, 1), 1)).toBe(false)
    expect(folds(sides(4, 7), 2)).toBe(false)
  })
})
