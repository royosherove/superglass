import { describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { serializeDocument } from '../model/validate'
import { applyOps } from './ops'
import { MILL_LOOP, mill } from './testing/millLoop'
import { refusal } from './testing/refusal'

/** What addLoop refuses of the points of a side: the sentences of updateLoop under its own name, and no loop is added. */

const MILL = mill()
const NEW = { op: 'addLoop', id: 'h_bay', home: 'loom', end: 'dock' }
const byAdd = (fields: object): string => refusal(MILL, { ...NEW, ...fields })
const byUpdate = (fields: object): string => refusal(MILL, { op: 'updateLoop', loop: MILL_LOOP, ...fields })
const said = (sentence: string): string => `ops[0] (addLoop): ${sentence}`
/** A point as a file of text gives it, so that a property named as the chain of an object is its own. */
const written = (json: string): unknown => JSON.parse(json)
/** A name with a mark that turns the line, an escape and a blank of no width, each made from its number. */
const MARKED = `${String.fromCodePoint(0x202e)}at${String.fromCodePoint(0x1b)}[31m${String.fromCodePoint(0x200b)}`
/** Whether a sign is one that a reader does not see: below a blank, a control, a blank of no width, a mark that turns or breaks the line. */
const isHidden = (sign: string): boolean => {
  const code = sign.codePointAt(0) as number
  return code < 0x20 || (code >= 0x7f && code <= 0x9f) || (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202e) || code === 0xfeff
}
const LONG = 'kiln'.repeat(25_000)
const seven = Array.from({ length: 7 }, (_, place) => ({ at: 0.2 + place * 0.09, by: 1 }))
const holes = (): unknown[] => {
  const list = new Array<unknown>(3)
  list[1] = { at: 0.5, by: 2 }
  return list
}

const WRONG: [string, object, string][] = [
  ['no list', { outBends: 7 }, '"outBends" must be a list of points like { "at": 0.5, "by": 2 }, or null, not 7.'],
  ['a point in the place of a list', { backBends: { at: 0.5, by: 2 } }, '"backBends" must be a list of points like { "at": 0.5, "by": 2 }, or null, not an object.'],
  ['seven points', { backBends: seven }, '"backBends" names 7 points: a side of a loop holds 6 at the most.'],
  ['a point off the side', { outBends: [{ at: 0.9, by: 2 }] }, '"outBends[0].at" must be from 0.1465 to 0.8535, not 0.9.'],
  ['a point that lies nowhere', { outBends: [{ at: 0.3, by: 1 }, { at: 0.6, by: 0 }] }, '"outBends[1].by" must be above 0, not 0.'],
  ['two points too near', { outBends: [{ at: 0.5, by: 1 }, { at: 0.52, by: 3 }] }, '"outBends[1]" stands too near "outBends[0]": points of a side whose "at" differ by 0.131 or more are far enough apart.'],
  ['a third property', { outBends: [written('{"at":0.5,"by":2,"colour":"red"}')] }, '"outBends[0]" has the property "colour": a point holds "at" and "by" alone.'],
  ['a third property named as the chain of an object', { outBends: [written('{"at":0.5,"by":2,"__proto__":{"at":0.2}}')] }, '"outBends[0]" has the property "__proto__": a point holds "at" and "by" alone.'],
  ['a third property named as the maker of an object', { backBends: [written('{"at":0.5,"by":2,"constructor":1}')] }, '"backBends[0]" has the property "constructor": a point holds "at" and "by" alone.'],
  ['a list with holes', { outBends: holes() }, '"outBends[0]" must be a point like { "at": 0.5, "by": 2 }, not nothing.'],
]

const ALSO: [string, object][] = [
  ['a text of 100,000 letters in the place of a number', { outBends: [{ at: LONG, by: 1 }] }],
  ['a text of 100,000 letters in the place of the list', { backBends: LONG }],
  ['a third property with hidden marks', { outBends: [{ at: 0.5, by: 2, [MARKED]: 1 }] }],
  ['a number that is none', { backBends: [{ at: Number.NaN, by: 2 }] }],
  ['a list of lists', { outBends: [[0.5, 2]] }],
]

describe('addLoop refuses a wrong list of points', () => {
  it.each(WRONG)('%s: in the sentence of updateLoop, under its own name', (_name, fields, sentence) => {
    expect(byAdd(fields)).toBe(said(sentence))
    expect(byUpdate(fields)).toBe(said(sentence).replace('(addLoop)', '(updateLoop)'))
  })

  it.each([...WRONG.map(([name, fields]) => [name, fields] as [string, object]), ...ALSO])('%s: one line under 400 letters with no hidden mark, as updateLoop says it, and no loop is added', (_name, fields) => {
    const before = serializeDocument(MILL)
    const sentence = byAdd(fields)
    expect(sentence).toBe(byUpdate(fields).replace('(updateLoop)', '(addLoop)'))
    expect(sentence.startsWith('ops[0] (addLoop): "')).toBe(true)
    expect(sentence.length).toBeLessThan(400)
    // Every sign of the sentence is a letter that prints: nothing below a blank, no mark that turns or hides.
    expect([...sentence].filter(isHidden)).toEqual([])
    expect(homeLoopsOf(MILL)).toHaveLength(1)
    expect(serializeDocument(MILL)).toBe(before)
  })

  it('a list that claims 1,000,000 entries is refused by its count: none of them is read', () => {
    let read = 0
    const huge = new Proxy(new Array<unknown>(1_000_000), {
      get(list, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) read++
        return Reflect.get(list, key, receiver) as unknown
      },
    })
    expect(byAdd({ outBends: huge })).toBe(said('"outBends" names 1,000,000 points: a side of a loop holds 6 at the most.'))
    expect(read).toBe(0)
  })

  it('the points are judged before the loop is: a wrong list beside two shapes that have a loop already says the list', () => {
    expect(refusal(MILL, { op: 'addLoop', home: 'kiln', end: 'loom', outBends: 7 })).toContain('"outBends" must be a list of points')
  })

  it('a refused addLoop late in a batch of many leaves the drawing as it was', () => {
    const before = serializeDocument(MILL)
    const good = ['kiln', 'loom', 'dock'].flatMap((home) => ['kiln', 'loom', 'dock'].filter((end) => end !== home && !(home === 'kiln' && end === 'loom')).map((end) => ({ op: 'addLoop', home, end, outBends: [{ at: 0.4, by: 2 }] })))
    const labels = Array.from({ length: 40 }, (_, place) => ({ op: 'updateShape', shape: 'dock', label: `Dock ${place}` }))
    const batch = [...good, ...labels, { op: 'addLoop', home: 'loom', end: 'kiln', backBends: [{ at: 0.3, by: 1 }, { at: 0.31, by: 1 }] }]
    expect(() => applyOps(MILL, batch)).toThrow(`ops[${batch.length - 1}] (addLoop): "backBends[1]" stands too near "backBends[0]"`)
    expect(homeLoopsOf(MILL)).toHaveLength(1)
    expect(serializeDocument(MILL)).toBe(before)
    expect(homeLoopsOf(applyOps(MILL, batch.slice(0, -1)).doc)).toHaveLength(1 + good.length)
  })
})
