import { describe, expect, it } from 'vitest'
import { contentOf } from '../model/diagrams'
import { threatsByTrust } from '../samples/bikeShare/threatsByTrust'
import { checkThreatModel, ROWS_BOUND } from './check'
import { made } from './testing'
import type { Made } from './testing'

/** The boundary "dc" with "api" in it, and "shop" and "desk" outside. */
function centre(): Made {
  const d = made()
  d.zone('dc', 'ground', [0, 0, 1000, 1000])
  d.shape('api', 'ground', 0, 0)
  d.shape('shop', 'ground', 2000, 0)
  d.shape('desk', 'ground', 2000, 400)
  return d
}

describe('the check of a threat model', () => {
  it('says what it read: the boundaries by their names, the other shapes, the flows and those that cross', () => {
    const d = centre()
    d.zone('frame', 'ground', [2000, 200, 600, 900], null)
    d.flow('shop', 'api')
    d.flow('shop', 'desk')
    expect(checkThreatModel(d.doc).read).toEqual({ boundaries: ['"dc"'], shapes: 4, flows: 2, crossing: 1 })
  })

  it('lists what is worth fixing before the ideas, each group in the order of the file', () => {
    const d = centre()
    d.zone('office', 'ground', [2000, 400, 300, 300])
    d.doc.edges[d.flow('shop', 'api')].label = 'orders'
    d.flow('desk', 'api')
    d.flow('desk', 'shop')
    expect(checkThreatModel(d.doc).rows.map((row) => [row.level, row.flows])).toEqual([
      ['warning', ['desk>api']],
      ['warning', ['desk>shop']],
      ['hint', ['shop>api']],
    ])
  })

  it('reads the main diagram, then each diagram inside a shape', () => {
    const main = centre()
    main.flow('shop', 'api')
    const inner = made()
    inner.zone('vault', 'ground', [0, 0, 600, 600])
    inner.shape('key', 'ground', 0, 0)
    inner.shape('clerk', 'ground', 2000, 0)
    inner.flow('clerk', 'key')
    main.doc.nodes.api.explodesTo = 'inside'
    main.doc.diagrams = { inside: { ...contentOf(inner.doc), id: 'inside', name: 'Inside api' } }
    const { read, rows, unlisted } = checkThreatModel(main.doc)
    expect(read).toEqual({ boundaries: ['"dc"', '"vault"'], shapes: 5, flows: 2, crossing: 2 })
    expect(rows.map((row) => [row.diagramId, row.sentence])).toEqual([
      [null, '"shop" to "api" crosses "dc" and does not say how it travels.'],
      ['inside', '"clerk" to "key" crosses "vault" and does not say how it travels.'],
    ])
    expect(unlisted).toBe(0)
  })

  it('lists the rows of every rule: the example of trust storeys', () => {
    expect(checkThreatModel(threatsByTrust()).rows.map((row) => [row.level, row.code])).toEqual([
      ['warning', 'level-skipped'],
      ['hint', 'crossing-words'],
      ['hint', 'store-outside-unmarked'],
    ])
  })

  it('a drawing with no trust boundary has no row', () => {
    const d = made()
    d.zone('frame', 'ground', [0, 0, 1000, 1000], null)
    d.shape('in', 'ground', 0, 0)
    d.shape('out', 'ground', 2000, 0)
    d.flow('out', 'in')
    expect(checkThreatModel(d.doc)).toEqual({ read: { boundaries: [], shapes: 3, flows: 1, crossing: 0 }, rows: [], unlisted: 0 })
  })

  it(`lists ${ROWS_BOUND} rows at the most and counts the rest`, () => {
    const d = made()
    d.shape('out', 'ground', -5000, 0)
    for (let at = 0; at < ROWS_BOUND + 3; at += 1) {
      d.zone(`z${at}`, 'ground', [at * 400, 0, 300, 300])
      d.shape(`s${at}`, 'ground', at * 400, 0)
      d.flow('out', `s${at}`)
    }
    const { rows, unlisted } = checkThreatModel(d.doc)
    expect(rows).toHaveLength(ROWS_BOUND)
    expect(rows.at(-1)?.flows).toEqual([`out>s${ROWS_BOUND - 1}`])
    expect(unlisted).toBe(3)
  })
})
