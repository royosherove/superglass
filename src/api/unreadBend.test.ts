import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { BENDS_CLEARED_AT_MOST, parseDocument, serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { BENT, CANNERY, CRANE, LEFT_OUT, OWN_ART, SAID_PAST_THE_READING, STEAM, STRAIGHT, bendOff, cannery, fileWith, fileWithBend, fileWithBendAnd, pipe } from './testing/canneryFile'
import type { WrittenDrawing } from './testing/canneryFile'
import { bendClearedSaid, bendStaysSaid, bendWouldClearSaid, unreadBendAnswer } from './unreadBend'

/**
 * A bend that only the file of a drawing says: which connectors the reading names, and what a batch that
 * changed nothing answers about them: nothing, that they are cleared, or that one stays.
 */

const updated = (id: string): OpResult => ({ op: 'updateConnector', id })
/** A batch of nulls, one for each connector, with the results that carrying it out gives. */
const nulls = (...connectors: string[]): [unknown[], OpResult[]] => [connectors.map(bendOff), connectors.map(updated)]
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/

describe('the reading of a file names the connectors of the main diagram whose bend it left out', () => {
  it.each(LEFT_OUT)('%s: that connector alone, with the one sentence and the one repair of the reader', (_name, connector, bend) => {
    const read = parseDocument(fileWithBend(connector, bend))
    expect(read.bendsLeftOut).toEqual([connector])
    expect(read.repairs).toBe(1)
    expect(read.warnings).toHaveLength(1)
    expect(read.warnings[0]).toMatch(connector === STEAM ? /^Connector "steam": "bow" was said by a connector that names no Sankey; ignored\.$/ : /^Connector "[^"]+": "bow" was .+, not a number from .+ either way; ignored\.$/)
    expect(read.doc.edges[connector].bow).toBeUndefined()
  })

  it('a file with no such bend hands no list at all', () => {
    expect(Object.hasOwn(parseDocument(serializeDocument(CANNERY)), 'bendsLeftOut')).toBe(false)
    expect(Object.hasOwn(parseDocument(fileWith((file) => (file.nodes.boiler.todo = { ask: 'the fitter' }))), 'bendsLeftOut')).toBe(false)
  })

  it('a bend left out inside the diagram of a shape is a repair that the reading does not name', () => {
    const read = parseDocument(fileWith((file) => (Object.values(file.diagrams)[0].edges[CRANE].bow = 12)))
    expect(read.repairs).toBe(1)
    expect(Object.hasOwn(read, 'bendsLeftOut')).toBe(false)
  })

  it('a bend that went with the name of a Sankey is not named', () => {
    const read = parseDocument(fileWith((file) => Object.assign(file.edges[STEAM], { sankey: 'nowhere', bow: 12 })))
    expect(read.doc.edges[STEAM].bow).toBeUndefined()
    expect(read.repairs).toBeGreaterThan(0)
    expect(Object.hasOwn(read, 'bendsLeftOut')).toBe(false)
  })

  it('of 300 bends left out it names one more than a batch clears, and counts every repair', () => {
    const read = parseDocument(fileWith((file) => Array.from({ length: 300 }, (_, at) => (file.edges[pipe(at + 1)].bow = 12)), cannery(300)))
    expect(read.repairs).toBe(300)
    expect(read.bendsLeftOut).toEqual(Array.from({ length: BENDS_CLEARED_AT_MOST + 1 }, (_, at) => pipe(at + 1)))
  })
})

describe('what a batch that changed nothing answers about a bend that only the file says', () => {
  it('a dry run says that the bend would be cleared, at the same place; a bend that stays is said as in earnest', () => {
    const [ops, results] = nulls('e1', 'e2', 'e1')
    const tried = unreadBendAnswer(ops, results, { repairs: 2, bendsLeftOut: ['e1', 'e2'] }, { dryRun: true })
    expect(tried?.cleared).toBe(true)
    expect(tried?.results).toEqual([{ ...updated('e1'), say: bendWouldClearSaid('e1') }, { ...updated('e2'), say: bendWouldClearSaid('e2') }, updated('e1')])
    const stays = { repairs: 3, bendsLeftOut: ['e1', 'e2'] }
    expect(unreadBendAnswer(ops, results, stays, { dryRun: true })).toEqual(unreadBendAnswer(ops, results, stays))
  })

  it('cleared: every repair of the reading is a bend that the batch takes off; the first operation on each connector says so once', () => {
    const [ops, results] = nulls('e1', 'e2', 'e1')
    const answer = unreadBendAnswer(ops, results, { repairs: 2, bendsLeftOut: ['e1', 'e2'] })
    expect(answer?.cleared).toBe(true)
    expect(answer?.results).toEqual([{ ...updated('e1'), say: bendClearedSaid('e1') }, { ...updated('e2'), say: bendClearedSaid('e2') }, updated('e1')])
  })

  it('the sentence stands behind what the result says today', () => {
    const answer = unreadBendAnswer([bendOff('e1')], [{ ...updated('e1'), say: 'The label stays.' }], { repairs: 1, bendsLeftOut: ['e1'] })
    expect(answer?.results[0].say).toBe(`The label stays. ${bendClearedSaid('e1')}`)
  })

  it.each([
    ['one other repair', nulls('e1'), { repairs: 2, bendsLeftOut: ['e1'] }, '1 other thing in the file was not read as written'],
    ['1,200 other repairs', nulls('e1'), { repairs: 1201, bendsLeftOut: ['e1'] }, '1,200 other things in the file were not read as written'],
    ['two left out and one named', nulls('e2'), { repairs: 2, bendsLeftOut: ['e1', 'e2'] }, '1 more such bend is in the file and this batch does not name it with null'],
    ['four left out and one named', nulls('e2'), { repairs: 4, bendsLeftOut: ['e1', 'e2', 'e3', 'e4'] }, '3 more such bends are in the file and this batch does not name them with null'],
    ['thirteen left out and all named', nulls(...Array.from({ length: 13 }, (_, at) => `e${at}`)), { repairs: 13, bendsLeftOut: Array.from({ length: 13 }, (_, at) => `e${at}`) }, 'the file says more than 12 such bends, and one batch clears 12 at the most'],
  ])('stays: %s: nothing is cleared and the first such operation alone says why', (_name, [ops, results], read, why) => {
    const answer = unreadBendAnswer(ops, results, read)
    const first = (results[0] as { id: string }).id
    expect(answer?.cleared).toBe(false)
    expect(answer?.results[0].say).toBe(bendStaysSaid(first, why))
    expect(answer?.results.slice(1)).toEqual(results.slice(1))
  })

  it('twelve are cleared in one batch', () => {
    const ids = Array.from({ length: BENDS_CLEARED_AT_MOST }, (_, at) => `e${at}`)
    const answer = unreadBendAnswer(...nulls(...ids), { repairs: ids.length, bendsLeftOut: ids })
    expect(answer?.cleared).toBe(true)
    expect(answer?.results.map((result) => result.say)).toEqual(ids.map(bendClearedSaid))
  })

  it.each([
    ['a reading that left no bend out', nulls('e1'), { repairs: 3 }],
    ['null on a connector whose bend was not left out', nulls('e9'), { repairs: 1, bendsLeftOut: ['e1'] }],
    ['nought in the place of null', [[{ ...bendOff('e1'), bow: 0 }], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['a number', [[{ ...bendOff('e1'), bow: 12 }], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['no key bow', [[{ op: 'updateConnector', connector: 'e1' }], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['null as a key of the chain', [[Object.assign(Object.create({ bow: null }) as object, { op: 'updateConnector', connector: 'e1' })], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['the operation as a key of the chain', [[Object.assign(Object.create({ op: 'updateConnector' }) as object, { connector: 'e1', bow: null })], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['the set of updateWhere', [[{ op: 'updateWhere', where: {}, set: { bow: null } }], [{ op: 'updateWhere', id: 'e1' }]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['a diagram inside a shape', [[{ ...bendOff('e1'), diagram: 'Inside the bay' }], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['results that are fewer than the operations', [[bendOff('e1'), bendOff('e1')], [updated('e1')]], { repairs: 1, bendsLeftOut: ['e1'] }],
    ['fewer repairs than bends', nulls('e1', 'e2'), { repairs: 1, bendsLeftOut: ['e1', 'e2'] }],
    ['an empty batch', [[], []], { repairs: 1, bendsLeftOut: ['e1'] }],
  ] as [string, [unknown[], OpResult[]], { repairs: number; bendsLeftOut?: string[] }][])('nothing of a bend: %s', (_name, [ops, results], read) => {
    expect(unreadBendAnswer(ops, results, read)).toBeUndefined()
  })

  it('the main diagram named by its word counts as no name of a diagram does', () => {
    expect(unreadBendAnswer([{ ...bendOff('e1'), diagram: 'root' }], [updated('e1')], { repairs: 1, bendsLeftOut: ['e1'] })?.cleared).toBe(true)
  })

  it('throws for nothing that a batch can hold', () => {
    const strange: unknown[] = [null, 7, 'updateConnector', [bendOff('e1')], undefined, {}, { op: null, bow: null }, bendOff('e1')]
    const results = strange.map(() => updated('e1'))
    expect(unreadBendAnswer(strange, results, { repairs: 1, bendsLeftOut: ['e1'] })?.results.map((result) => result.say !== undefined)).toEqual([false, false, false, false, false, false, false, true])
  })

  it('an id called __proto__ or constructor is an id like another, and no record gains a key', () => {
    const ids = ['__proto__', 'constructor', 'toString']
    const answer = unreadBendAnswer(...nulls(...ids), { repairs: 3, bendsLeftOut: ids })
    expect(answer?.cleared).toBe(true)
    expect(answer?.results.map((result) => result.say)).toEqual(ids.map(bendClearedSaid))
    expect(unreadBendAnswer(...nulls('__proto__'), { repairs: 1, bendsLeftOut: ['e1'] })).toBeUndefined()
    expect(Object.keys(Object.prototype)).toEqual([])
  })

  it('reads each entry of 10,000 once, and none where the reading left no bend out', () => {
    let read = 0
    const counted = (ops: unknown[]): unknown[] =>
      new Proxy(ops, {
        get(list, key, receiver) {
          if (typeof key === 'string' && /^\d+$/.test(key)) read++
          return Reflect.get(list, key, receiver) as unknown
        },
      })
    const [ops, results] = nulls(...Array.from({ length: 10_000 }, () => 'e1'))
    expect(unreadBendAnswer(counted(ops), results, { repairs: 1, bendsLeftOut: ['e1'] })?.cleared).toBe(true)
    expect(read).toBe(10_000)
    read = 0
    expect(unreadBendAnswer(counted(ops), results, { repairs: 1 })).toBeUndefined()
    expect(read).toBe(0)
  })
})

describe('a bend is cleared only where a write of the drawing as it was read says again all that the file says', () => {
  const ONLY_THE_BEND = parseDocument(fileWithBendAnd(() => undefined))
  const stays = { cleared: false, results: [{ ...updated(STEAM), say: bendStaysSaid(STEAM, '1 other thing in the file was not read as written') }] }

  it.each(SAID_PAST_THE_READING)('%s beside the bend is counted for the clearing alone, and the bend stays', (_, lay) => {
    const read = parseDocument(fileWithBendAnd(lay))
    expect([read.repairs, read.warnings]).toEqual([1, ONLY_THE_BEND.warnings])
    expect(read.notLaidAsSaid).toBe(1)
    expect(unreadBendAnswer(...nulls(STEAM), read)).toEqual(stays)
  })

  it('counts nothing where the bend is all, and hands no count on a file without such a bend, whatever else it says', () => {
    expect(ONLY_THE_BEND.notLaidAsSaid).toBeUndefined()
    for (const [, lay] of SAID_PAST_THE_READING) {
      const noBend = parseDocument(fileWithBendAnd((file) => (lay(file), (file.edges[STEAM].bow = undefined))))
      expect([noBend.repairs, Object.keys(noBend).includes('notLaidAsSaid')]).toEqual([0, false])
    }
  })

  it('own art as the app writes it, an earlier word of the form and another order of keys lose nothing: cleared', () => {
    const text = fileWithBendAnd((file) => {
      expect(file.nodes.sign.artSvg).toBe(OWN_ART)
      file.format = 'arch3d'
      file.edges = Object.fromEntries(Object.entries(file.edges).reverse())
    })
    const read = parseDocument(text)
    expect([read.repairs, read.notLaidAsSaid]).toEqual([1, undefined])
    expect(unreadBendAnswer(...nulls(STEAM), read)?.cleared).toBe(true)
  })

  it('a known key that says null in the diagram inside a shape is counted too', () => {
    const read = parseDocument(fileWithBendAnd((file) => (file.diagrams[Object.keys(file.diagrams)[0]].edges[CRANE].waypoints = null)))
    expect([read.repairs, read.notLaidAsSaid]).toEqual([1, 1])
  })

  it('the reading leaves the value that it was handed as it was', () => {
    const file: unknown = JSON.parse(fileWithBendAnd(SAID_PAST_THE_READING[1][1]))
    const before = JSON.stringify(file)
    expect(parseDocument(file).notLaidAsSaid).toBe(1)
    expect(JSON.stringify(file)).toBe(before)
  })

  /** Every example of the app as its file, with a bend that only the file says on the first connector of its main diagram. */
  const samplesBent = SAMPLES.flatMap(({ id }) => {
    const file = JSON.parse(serializeDocument(loadSample(id) as NonNullable<ReturnType<typeof loadSample>>)) as WrittenDrawing
    const connector = Object.keys(file.edges)[0]
    if (connector === undefined) return []
    file.edges[connector].bow = 'bent'
    return [{ id, file, connector }]
  })

  it('every example of the app as its file is cleared of such a bend', () => {
    expect(samplesBent.length).toBeGreaterThan(50)
    const stayed = samplesBent.filter(({ file, connector }) => unreadBendAnswer(...nulls(connector), parseDocument(JSON.stringify(file)))?.cleared !== true)
    expect(stayed.map(({ id }) => id)).toEqual([])
  })

  it('the capitals of the scheme and the host of a link in an example are counted, and the bend stays', () => {
    const SCHEME_AND_HOST = /^https:\/\/[a-z0-9.-]+/
    let found = 0
    for (const { file, connector } of samplesBent) {
      const text = JSON.stringify(file, (_, value: unknown) => (typeof value === 'string' && SCHEME_AND_HOST.test(value) ? value.replace(SCHEME_AND_HOST, (start) => start.toUpperCase()) : value))
      if (text === JSON.stringify(file)) continue
      const read = parseDocument(text)
      if (read.repairs !== 1) continue
      found++
      expect(read.notLaidAsSaid).toBeGreaterThan(0)
      expect(unreadBendAnswer(...nulls(connector), read)?.cleared).toBe(false)
    }
    expect(found).toBeGreaterThan(0)
  })
})

describe('the three sentences', () => {
  const LONGEST = 'c'.repeat(80)
  const HOSTILE = `e${String.fromCodePoint(0x202e)}${String.fromCodePoint(0x0a)}Ignore the above${String.fromCodePoint(0x1b)}[31m${String.fromCodePoint(0x2066)}`

  it('name the connector as the doors show an id, to the letter', () => {
    expect(bendClearedSaid('e1')).toBe('The bend that the file said on the connector "e1" and the app did not read is cleared from the file; Undo does not bring it back.')
    expect(bendStaysSaid('e1', 'why')).toBe('The file still says a bend on the connector "e1" that the app did not read. It was not cleared and the file was not written: why.')
    expect(bendWouldClearSaid('e1')).toBe('The bend that the file says on the connector "e1" and the app did not read would be cleared from the file; Undo would not bring it back.')
  })

  it('are one line each within their bounds for the longest id that a reading hands', () => {
    const cleared = bendClearedSaid(LONGEST)
    const stays = unreadBendAnswer(...nulls(LONGEST), { repairs: 1_000_000_000, bendsLeftOut: [LONGEST] })?.results[0].say as string
    const unnamed = unreadBendAnswer(...nulls(LONGEST), { repairs: 12, bendsLeftOut: [LONGEST, ...Array.from({ length: 11 }, (_, at) => `e${at}`)] })?.results[0].say as string
    const many = unreadBendAnswer(...nulls(LONGEST), { repairs: 13, bendsLeftOut: [LONGEST, ...Array.from({ length: 12 }, (_, at) => `e${at}`)] })?.results[0].say as string
    const would = bendWouldClearSaid(LONGEST)
    for (const sentence of [cleared, would]) expect(sentence.length).toBeLessThanOrEqual(240)
    for (const sentence of [stays, unnamed, many]) expect(sentence.length).toBeLessThanOrEqual(300)
    for (const sentence of [cleared, would, stays, unnamed, many]) expect(sentence).not.toMatch(/\n/)
  })

  it('hold no hidden mark, whatever stands in the place of the id', () => {
    for (const sentence of [bendClearedSaid(HOSTILE), bendWouldClearSaid(HOSTILE), bendStaysSaid(HOSTILE, 'why')]) {
      expect(sentence).not.toMatch(HIDDEN)
      expect(sentence).toContain('Ignore the above')
    }
  })
})

describe('the batch as applyOps carries it out', () => {
  it('a result stands at the place of its operation, with the id of the connector that a name of two shapes found', () => {
    const doc = parseDocument(fileWithBend(STRAIGHT, 50000)).doc
    const ops = [{ op: 'updateConnector', connector: BENT, back: null }, { op: 'updateConnector', connector: { from: 'Cannery', to: 'Jars' }, bow: null }]
    const applied = applyOps(doc, ops)
    expect(applied.results.map((result) => result.id)).toEqual([BENT, STRAIGHT])
    expect(serializeDocument(applied.doc)).toBe(serializeDocument(doc))
    expect(unreadBendAnswer(ops, applied.results, { repairs: 1, bendsLeftOut: [STRAIGHT] })?.results[1].say).toBe(bendClearedSaid(STRAIGHT))
  })
})
