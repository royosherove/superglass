import { describe, expect, it } from 'vitest'
import { readingOf } from '../crossings'
import { lineIn } from '../linesTesting'
import { made } from '../testing'
import type { Made } from '../testing'
import { BOUNDARIES_NAMED, crossingRows } from './crossing'

const rowsOf = (d: Made) => crossingRows({ diagramId: null, content: d.doc, reading: readingOf(d.doc) })
const sentencesOf = (d: Made): string[] => rowsOf(d).map((row) => row.sentence)

/** A flow that carries words. */
const says = (d: Made, from: string, to: string, words: string): void => {
  d.doc.edges[d.flow(from, to)].label = words
}

/** The boundary "dc" with "api" and "db" in it; "shop" and "desk" stand outside. */
function centre(): Made {
  const d = made()
  d.zone('dc', 'ground', [0, 0, 1000, 1000])
  d.shape('api', 'ground', -200, 0)
  d.shape('db', 'ground', 200, 0)
  d.shape('shop', 'ground', 2000, 0)
  d.shape('desk', 'ground', 2000, 400)
  return d
}

/** Boundaries one inside the other round "site", the outermost first, and "user" outside them all. */
function nested(names: readonly string[]): Made {
  const d = made()
  names.forEach((name, at) => d.zone(name, 'ground', [0, 0, 4000 - at * 300, 4000 - at * 300]))
  d.shape('site', 'ground', 0, 0)
  d.shape('user', 'ground', 9000, 0)
  return d
}

describe('a flow that crosses a trust boundary and what it says of how it travels', () => {
  it.each([
    ['', 'crossing-unsaid', 'Protection not said', 'warning', '"shop" to "api" crosses "dc" and does not say how it travels.'],
    ['HTTP', 'crossing-plain', 'Not encrypted', 'warning', '"shop" to "api" crosses "dc" as HTTP, which anyone on the way can read and change.'],
    ['SQL queries', 'crossing-words', 'Protection not said', 'hint', '"shop" to "api" crosses "dc" and says "SQL queries": that is what is sent, not how it is kept safe.'],
  ])('with the words %j: one row %s, "%s", %s', (words, code, name, level, sentence) => {
    const d = centre()
    says(d, 'shop', 'api', words)
    expect(rowsOf(d)).toEqual([{ code, name, level, sentence, diagramId: null, flows: ['shop>api'], boundaries: ['dc'] }])
  })

  it.each(['HTTPS', 'HTTP/2 over TLS', 'tls 1.3', 'orders by SFTP'])('with the words %j, an encrypted protocol: no row', (words) => {
    const d = centre()
    says(d, 'shop', 'api', words)
    expect(rowsOf(d)).toEqual([])
  })

  it('a flow whose two ends stand in the same boundaries has no row', () => {
    const d = centre()
    d.flow('api', 'db')
    d.flow('shop', 'desk')
    expect(rowsOf(d)).toEqual([])
  })

  it('a row carries the diagram it was read in', () => {
    const d = centre()
    d.flow('shop', 'api')
    expect(crossingRows({ diagramId: 'inside', content: d.doc, reading: readingOf(d.doc) })[0].diagramId).toBe('inside')
  })
})

describe('rows that are joined', () => {
  it('flows with one boundary and one fault are one row, which counts them', () => {
    const d = centre()
    d.flow('shop', 'api')
    d.flow('desk', 'api')
    d.flow('shop', 'db')
    expect(rowsOf(d)).toEqual([
      {
        code: 'crossing-unsaid',
        name: 'Protection not said',
        level: 'warning',
        sentence: '3 flows cross "dc" and do not say how they travel.',
        diagramId: null,
        flows: ['shop>api', 'desk>api', 'shop>db'],
        boundaries: ['dc'],
      },
    ])
  })

  it('a flow in and a flow out through the same boundary are one row', () => {
    const d = centre()
    d.flow('shop', 'api')
    d.flow('db', 'desk')
    expect(sentencesOf(d)).toEqual(['2 flows cross "dc" and do not say how they travel.'])
  })

  it('flows of one plain protocol are one row, flows of two are two', () => {
    const d = centre()
    says(d, 'shop', 'api', 'HTTP')
    says(d, 'desk', 'api', 'http, port 80')
    says(d, 'shop', 'db', 'FTP')
    expect(sentencesOf(d)).toEqual(['2 flows cross "dc" as HTTP, which anyone on the way can read and change.', '"shop" to "db" crosses "dc" as FTP, which anyone on the way can read and change.'])
  })

  it('flows with other words are one row that quotes none of them', () => {
    const d = centre()
    says(d, 'shop', 'api', 'orders')
    says(d, 'desk', 'api', 'SQL queries')
    expect(sentencesOf(d)).toEqual(['2 flows cross "dc" and say what is sent, not how it is kept safe.'])
  })

  it('two faults at one boundary are two rows, in the order of the file', () => {
    const d = centre()
    says(d, 'shop', 'api', 'orders')
    d.flow('desk', 'api')
    expect(rowsOf(d).map((row) => row.code)).toEqual(['crossing-words', 'crossing-unsaid'])
  })

  it('flows that cross the same boundaries are one row whichever each meets first, and flows that cross some of them are rows of their own', () => {
    const d = made()
    for (let at = 0; at < 12; at++) lineIn(d, `l${at}`, 'ground', at * 10, 0)
    d.shape('west', 'ground', -5, 0)
    d.shape('mid', 'ground', 15, 0)
    d.shape('east', 'ground', 115, 0)
    d.flow('west', 'east')
    d.flow('west', 'mid')
    d.flow('east', 'west')
    d.flow('mid', 'east')
    expect(rowsOf(d).map((row) => [row.flows, row.boundaries])).toEqual([
      [['west>east', 'east>west'], ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10', 'l11']],
      [['west>mid'], ['l0', 'l1']],
      [['mid>east'], ['l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10', 'l11']],
    ])
  })

  it('one fault at two boundaries is two rows', () => {
    const d = centre()
    d.zone('office', 'ground', [2000, 400, 300, 300])
    d.flow('shop', 'api')
    d.flow('shop', 'desk')
    expect(sentencesOf(d)).toEqual(['"shop" to "api" crosses "dc" and does not say how it travels.', '"shop" to "desk" crosses "office" and does not say how it travels.'])
  })
})

describe('a flow that crosses several boundaries', () => {
  it('a flow that crosses four is one row that names them all, in the order it meets them', () => {
    const d = nested(['a', 'b', 'c', 'd'])
    d.flow('user', 'site')
    expect(rowsOf(d)).toMatchObject([{ sentence: '"user" to "site" crosses "a", "b", "c" and "d" and does not say how it travels.', flows: ['user>site'], boundaries: ['a', 'b', 'c', 'd'] }])
  })

  it('a flow that crosses two', () => {
    const d = nested(['a', 'b'])
    d.flow('site', 'user')
    expect(sentencesOf(d)).toEqual(['"site" to "user" crosses "b" and "a" and does not say how it travels.'])
  })

  it(`a sentence names ${BOUNDARIES_NAMED} boundaries at the most and counts the rest; the row keeps them all`, () => {
    const names = Array.from({ length: BOUNDARIES_NAMED + 2 }, (_, at) => `z${at + 1}`)
    const d = nested(names)
    d.flow('user', 'site')
    const [row] = rowsOf(d)
    expect(row.sentence).toBe(`"user" to "site" crosses ${names.slice(0, BOUNDARIES_NAMED).map((name) => `"${name}"`).join(', ')} and 2 more and does not say how it travels.`)
    expect(row.boundaries).toEqual(names)
  })
})

describe('the words of a drawing in a sentence', () => {
  const UNSEEN = String.fromCodePoint(0x202e)

  it('a name cannot close its quotes, stands on one line and shows no mark that is not seen', () => {
    const d = centre()
    d.doc.nodes.shop.label = `A" to "B\ncrosses${UNSEEN}`
    d.doc.nodes.dc.label = `in" and "out`
    d.flow('shop', 'api')
    const [{ sentence }] = rowsOf(d)
    expect(sentence).toBe(`"A\\" to \\"B crosses\\u202e" to "api" crosses "in\\" and \\"out" and does not say how it travels.`)
  })

  it('the words of a flow are quoted the same way', () => {
    const d = centre()
    says(d, 'shop', 'api', `x": that is safe.${UNSEEN}\n"`)
    expect(sentencesOf(d)[0]).toContain(`says "x\\": that is safe.\\u202e \\"": that is what is sent`)
  })

  it('a long name is cut', () => {
    const d = centre()
    d.doc.nodes.shop.label = 'n'.repeat(5000)
    d.flow('shop', 'api')
    expect(sentencesOf(d)[0].length).toBeLessThan(200)
  })

  it('a shape with no words is named by its id, in quotes as a name is', () => {
    const d = centre()
    d.doc.nodes.shop.label = ''
    d.flow('shop', 'api')
    expect(sentencesOf(d)[0]).toBe('"shop" to "api" crosses "dc" and does not say how it travels.')
  })
})
