import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, ArrowHead } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { catalogue } from './catalogue'
import { OpError } from './fields'
import { applyOps, ARROW_HEADS } from './ops'
import type { Op } from './ops'
import { describeDocument } from './outline'

/**
 * A bar as a connector's end, for a script: an operation names a bar
 * wherever it names an end, and the outline says of each end what it is: "arrows both ways" only of two arrows.
 */

function blank(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return doc
}

const TWO: Op[] = [
  { op: 'addShape', label: 'Alpha' },
  { op: 'addShape', label: 'Beta' },
]

/** Two shapes and the connector e1 from the first to the second, with these ends. */
function drawn(start: ArrowHead = 'none', end: ArrowHead = 'arrow'): ArchDocument {
  return applyOps(blank(), [...TWO, { op: 'connect', from: 'Alpha', to: 'Beta', style: { arrowStart: start, arrowEnd: end } }]).doc
}

function refusal(ops: unknown[], from: ArchDocument): string {
  try {
    applyOps(from, ops)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  throw new Error('the ops were applied, but should have been refused')
}

/** The line of the outline that says the one connector. */
function line(doc: ArchDocument): string {
  return describeDocument(doc).split('\n').find((text) => text.includes('->'))?.trim() ?? ''
}

describe('a bar as an end, in an operation', () => {
  it('is one of the ends an operation and the catalogue name, as the app has them', () => {
    expect(ARROW_HEADS).toEqual(['none', 'arrow', 'dot', 'bar'])
    expect(catalogue().values.arrowHeads).toEqual(['none', 'arrow', 'dot', 'bar'])
  })

  it('connect draws a connector with a bar at either end, or at both', () => {
    expect(drawn('bar', 'bar').edges.e1.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
    expect(drawn('none', 'bar').edges.e1.style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar' })
    expect(drawn('bar', 'arrow').edges.e1.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'arrow' })
  })

  it('updateConnector and updateWhere give an end a bar and take it away again', () => {
    const barred = applyOps(drawn(), [{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bar' } }]).doc
    expect(barred.edges.e1.style).toMatchObject({ arrowStart: 'none', arrowEnd: 'bar' })
    const both = applyOps(barred, [{ op: 'updateConnector', connector: 'e1', style: { arrowStart: 'bar' } }]).doc
    expect(both.edges.e1.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
    expect(applyOps(both, [{ op: 'updateConnector', connector: 'e1', style: { arrowStart: 'none', arrowEnd: 'arrow' } }]).doc.edges.e1.style).toMatchObject({ arrowStart: 'none', arrowEnd: 'arrow' })
    const ruled = applyOps(drawn(), [{ op: 'updateWhere', connectors: {}, set: { style: { arrowEnd: 'bar' } } }])
    expect(ruled.results[0]).toMatchObject({ matched: 1, ids: ['e1'] })
    expect(ruled.doc.edges.e1.style.arrowEnd).toBe('bar')
  })

  it('takes the whole style of a connector that has bars written back with one thing changed', () => {
    const has = drawn('bar', 'bar')
    const again = applyOps(has, [{ op: 'updateConnector', connector: 'e1', style: { ...has.edges.e1.style, color: '#00ff00' } }]).doc
    expect(again.edges.e1.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar', color: '#00ff00' })
  })

  it('refuses a word that is no end in a sentence that lists the four', () => {
    expect(refusal([{ op: 'updateConnector', connector: 'e1', style: { arrowEnd: 'bars' } }], drawn())).toBe(
      'ops[0] (updateConnector): "style.arrowEnd" must be one of "none", "arrow", "dot", "bar", not "bars". Did you mean "bar"?',
    )
  })

  it('makes a file the app reads with no repair', () => {
    const read = parseDocument(JSON.parse(serializeDocument(drawn('bar', 'bar'))))
    expect(read.warnings).toEqual([])
    expect(read.doc.edges.e1.style).toMatchObject({ arrowStart: 'bar', arrowEnd: 'bar' })
  })
})

describe('the ends of a connector, in the outline', () => {
  it('says nothing more than it did of the plain ends: an arrow at the end, none at all, an arrow at each', () => {
    expect(line(drawn('none', 'arrow'))).toBe('-> n2 "Beta" (e1)')
    expect(line(drawn('none', 'none'))).toBe('-> n2 "Beta" (e1, no arrowheads)')
    expect(line(drawn('arrow', 'arrow'))).toBe('-> n2 "Beta" (e1, arrows both ways)')
  })

  it('says "arrows both ways" only where both ends are arrows', () => {
    const heads: ArrowHead[] = ['none', 'arrow', 'dot', 'bar']
    for (const start of heads) {
      for (const end of heads) {
        expect(line(drawn(start, end)).includes('arrows both ways'), `${start} > ${end}`).toBe(start === 'arrow' && end === 'arrow')
      }
    }
  })

  it('says every other end by its name, in the words an operation writes', () => {
    const said = (start: ArrowHead, end: ArrowHead) => /\(e1, (.*)\)$/.exec(line(drawn(start, end)))?.[1]
    expect(said('none', 'dot')).toBe('dot at its end')
    expect(said('none', 'bar')).toBe('bar at its end')
    expect(said('dot', 'arrow')).toBe('dot at its start')
    expect(said('bar', 'arrow')).toBe('bar at its start')
    expect(said('dot', 'dot')).toBe('dot at both ends')
    expect(said('bar', 'bar')).toBe('bar at both ends')
    expect(said('arrow', 'none')).toBe('arrow at its start, none at its end')
    expect(said('dot', 'none')).toBe('dot at its start, none at its end')
    expect(said('bar', 'none')).toBe('bar at its start, none at its end')
    expect(said('arrow', 'dot')).toBe('arrow at its start, dot at its end')
    expect(said('arrow', 'bar')).toBe('arrow at its start, bar at its end')
    expect(said('dot', 'bar')).toBe('dot at its start, bar at its end')
    expect(said('bar', 'dot')).toBe('bar at its start, dot at its end')
  })

  it('says the ends after the line and its way, before the data flow', () => {
    const doc = applyOps(drawn('bar', 'none'), [{ op: 'updateConnector', connector: 'e1', label: 'stops', routing: 'curved', style: { dash: 'dashed' }, flow: { enabled: false } }]).doc
    expect(line(doc)).toBe('-> n2 "Beta" (e1 "stops", dashed, curved, bar at its start, none at its end, no data flow)')
  })
})
