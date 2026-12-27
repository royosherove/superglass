import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BEND_BY_MOST } from '../model/homeLoop'
import { parseDocument } from '../model/validate'
import { applyOps } from './ops'
import { STEAM, bendOff, cannery, fileWith } from './testing/canneryFile'
import { unreadBendAnswer } from './unreadBend'

/** A file that says a bend that only the file says, beside a point of a loop that lies further out than a file keeps one. */

/** A `by` that no other number of the cannery's file says. */
const MARK = 2.0625
const WITH_LOOP = applyOps(cannery(), [
  { op: 'addShape', label: 'Press', id: 'press', position: { x: 0, z: 900 } },
  { op: 'addShape', label: 'Crate', id: 'crate', position: { x: 640, z: 900 } },
  { op: 'addLoop', id: 'h_vat', home: 'press', end: 'crate', outBends: [{ at: 0.5, by: MARK }] },
]).doc
/** The file of the cannery with its loop, the bend on `STEAM` that only the file says, and the point of the loop this far out. */
function fileWithBendAndPoint(by: number): string {
  const text = fileWith((file) => (file.edges[STEAM].bow = 12), WITH_LOOP)
  const [before, ...after] = text.split(`"by": ${MARK}`)
  if (after.length !== 1) throw new Error('the file says the mark of the point once')
  return `${before}"by": ${by}${after[0]}`
}
const BATCH = [bendOff(STEAM)]
const answered = (text: string) => unreadBendAnswer(BATCH, applyOps(parseDocument(text).doc, BATCH).results, parseDocument(text))

describe('a bend that only the file says, beside a point of a loop', () => {
  it('a point at the bound is read as written: the bend is cleared', () => {
    const read = parseDocument(fileWithBendAndPoint(HOME_LOOP_BEND_BY_MOST))
    expect([read.repairs, read.bendsLeftOut]).toEqual([1, [STEAM]])
    expect(answered(fileWithBendAndPoint(HOME_LOOP_BEND_BY_MOST))?.cleared).toBe(true)
  })

  it('a point above the bound is one thing more that was not read as written: the bend stays, as beside any one other repair', () => {
    const text = fileWithBendAndPoint(HOME_LOOP_BEND_BY_MOST * 2)
    const read = parseDocument(text)
    expect([read.repairs, read.bendsLeftOut]).toEqual([2, [STEAM]])
    const answer = answered(text)
    expect(answer?.cleared).toBe(false)
    expect(answer).toEqual(unreadBendAnswer(BATCH, applyOps(read.doc, BATCH).results, { repairs: 2, bendsLeftOut: [STEAM] }))
  })
})
