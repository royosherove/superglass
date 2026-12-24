import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BENDS } from '../model/homeLoop'
import { applyOps } from './ops'
import { MILL_LOOP, mill, millAfter, millLoop } from './testing/millLoop'
import { refusal } from './testing/refusal'

/** What updateLoop refuses of the points of a side: each in one sentence that names the entry, and nothing is written. */

const { least, last } = HOME_LOOP_BENDS
const POINT = '{ "at": 0.5, "by": 2 }'
const refused = (fields: object): string => refusal(mill(), { op: 'updateLoop', loop: MILL_LOOP, ...fields })
const said = (sentence: string): string => `ops[0] (updateLoop): ${sentence}`
/** A point as a file of text gives it, so that a property named as the chain of an object is its own. */
const written = (json: string): unknown => JSON.parse(json)

describe('what is no list of points', () => {
  it.each([[7, '7'], ['wide', '"wide"'], [{ at: 0.5, by: 2 }, 'an object'], [true, 'true']])('%j is refused by the name of its field', (sent, shown) => {
    expect(refused({ outBends: sent })).toBe(said(`"outBends" must be a list of points like ${POINT}, or null, not ${shown}.`))
    expect(refused({ backBends: sent })).toBe(said(`"backBends" must be a list of points like ${POINT}, or null, not ${shown}.`))
  })
})

describe('an entry that is no point', () => {
  it.each([[3, '3'], ['0.5', '"0.5"'], [null, 'null'], [[0.5, 2], 'a list'], [false, 'false']])('%j is refused by its place', (entry, shown) => {
    expect(refused({ outBends: [{ at: 0.3, by: 1 }, entry] })).toBe(said(`"outBends[1]" must be a point like ${POINT}, not ${shown}.`))
  })

  it.each([
    [{ at: '0.5', by: 2 }, 'at', '"0.5"'],
    [{ at: 0.5, by: '2' }, 'by', '"2"'],
    [{ by: 2 }, 'at', 'nothing'],
    [{ at: 0.5 }, 'by', 'nothing'],
    [{ at: Number.NaN, by: 2 }, 'at', 'NaN'],
    [{ at: Number.POSITIVE_INFINITY, by: 2 }, 'at', 'Infinity'],
    [{ at: Number.NEGATIVE_INFINITY, by: 2 }, 'at', '-Infinity'],
    [{ at: 0.5, by: Number.NaN }, 'by', 'NaN'],
    [{ at: 0.5, by: Number.POSITIVE_INFINITY }, 'by', 'Infinity'],
    [{ at: 0.5, by: Number.NEGATIVE_INFINITY }, 'by', '-Infinity'],
  ])('%j is refused by the number that is none', (entry, key, shown) => {
    expect(refused({ backBends: [entry] })).toBe(said(`"backBends[0].${key}" must be a finite number, not ${shown}.`))
  })
})

describe('a point that cannot stand', () => {
  it.each([0, 1, least - 1e-9, last + 1e-9, -0.5, 0.1464, 0.8536])('"at" of %d is off the side, and the sentence says the bounds', (at) => {
    expect(refused({ outBends: [{ at, by: 2 }] })).toBe(said(`"outBends[0].at" must be from 0.1465 to 0.8535, not ${at}.`))
  })

  it('each bound that the sentence says is itself taken', () => {
    expect(millLoop(millAfter(mill(), { outBends: [{ at: 0.1465, by: 2 }, { at: 0.8535, by: 2 }] }).doc).outBends).toEqual([{ at: 0.1465, by: 2 }, { at: 0.8535, by: 2 }])
  })

  it.each([[0, '0'], [-0, '0'], [-2.5, '-2.5']])('"by" of %d is not above 0', (by, shown) => {
    expect(refused({ outBends: [{ at: 0.3, by: 1 }, { at: 0.6, by }] })).toBe(said(`"outBends[1].by" must be above 0, not ${shown}.`))
  })

  it('a point nearer to an earlier one than a side allows names both, and says what is far enough', () => {
    expect(refused({ outBends: [{ at: 0.5, by: 1 }, { at: 0.3, by: 1 }, { at: 0.52, by: 3 }] })).toBe(
      said('"outBends[2]" stands too near "outBends[0]": points of a side whose "at" differ by 0.131 or more are far enough apart.'),
    )
    expect(millAfter(mill(), { outBends: [{ at: 0.3, by: 1 }, { at: 0.431, by: 1 }, { at: 0.562, by: 1 }] }).results).toHaveLength(1)
  })

  it('seven points are refused by their count', () => {
    const seven = Array.from({ length: 7 }, (_, place) => ({ at: 0.2 + place * 0.09, by: 1 }))
    expect(refused({ backBends: seven })).toBe(said('"backBends" names 7 points: a side of a loop holds 6 at the most.'))
  })

  it('a list that claims 1,000,000 entries is refused by its count: none of them is read', () => {
    let read = 0
    const huge = new Proxy(new Array<unknown>(1_000_000), {
      get(list, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) read++
        return Reflect.get(list, key, receiver) as unknown
      },
    })
    expect(refused({ outBends: huge })).toBe(said('"outBends" names 1,000,000 points: a side of a loop holds 6 at the most.'))
    expect(read).toBe(0)
  })

  it('of a list of six, six entries are read and no more', () => {
    let last = -1
    const six = new Proxy([0.15, 0.29, 0.43, 0.57, 0.71, 0.85].map((at) => ({ at, by: 1 })), {
      get(list, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) last = Math.max(last, Number(key))
        return Reflect.get(list, key, receiver) as unknown
      },
    })
    expect(millAfter(mill(), { outBends: six }).results).toHaveLength(1)
    expect(last).toBe(5)
  })
})

describe('a point that says more than its two numbers', () => {
  it.each([
    ['{"at":0.5,"by":2,"colour":"red"}', '"colour"'],
    ['{"at":0.5,"by":2,"__proto__":{"at":0.2}}', '"__proto__"'],
    ['{"at":0.5,"by":2,"constructor":1}', '"constructor"'],
    ['{"at":0.5,"by":2,"AT":0.5}', '"AT"'],
  ])('%s is refused by the name of the third property', (json, shown) => {
    expect(refused({ outBends: [{ at: 0.3, by: 1 }, written(json)] })).toBe(said(`"outBends[1]" has the property ${shown}: a point holds "at" and "by" alone.`))
  })
})

describe('a refusal of points', () => {
  const LONG = 'bend'.repeat(75_000)

  it.each([
    [{ outBends: LONG }],
    [{ outBends: [LONG] }],
    [{ outBends: [{ at: LONG, by: 1 }] }],
    [{ outBends: [{ at: 0.5, by: LONG }] }],
    [{ outBends: [{ at: 0.5, by: 2, [LONG]: 1 }] }],
    [{ outBends: [{ at: 1.2345678901234567e-300, by: 2 }] }],
    [{ outBends: [{ at: 0.5, by: -1.2345678901234567e300 }] }],
  ])('stays under 400 letters whatever was sent (%#)', (fields) => {
    const sentence = refused(fields)
    expect(sentence.startsWith('ops[0] (updateLoop): "outBends')).toBe(true)
    expect(sentence.length).toBeLessThan(400)
  })

  it('writes nothing, and an earlier operation of its batch is not kept', () => {
    const doc = mill()
    const before = JSON.stringify(doc)
    expect(() => applyOps(doc, [{ op: 'updateLoop', loop: MILL_LOOP, color: '#ff8fb1' }, { op: 'updateLoop', loop: MILL_LOOP, outBends: [{ at: 0.3, by: 1 }, { at: 0.31, by: 1 }] }])).toThrow('ops[1] (updateLoop): "outBends[1]" stands too near "outBends[0]"')
    expect(JSON.stringify(doc)).toBe(before)
    expect(millLoop(doc).color).toBe('#3ddc97')
  })
})
