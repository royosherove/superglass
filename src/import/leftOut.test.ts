import { describe, expect, it } from 'vitest'
import { SHARED_KINDS, leaveOut, leftOutOf, type Tally } from './leftOut'

/** A tally of this row's own make: each kind with its count, in the order given. */
function tallyOf(...counts: ReadonlyArray<[kind: string, count?: number]>): Tally {
  const tally: Tally = new Map()
  for (const [kind, count] of counts) leaveOut(tally, kind, count)
  return tally
}

describe('what a diagram does not carry of a file of another tool', () => {
  it('has eight kinds that every format shares, in the order in which two equal counts are said', () => {
    expect(SHARED_KINDS).toEqual(['icons', 'pictures', 'otherShapes', 'styles', 'looseConnectors', 'links', 'merged', 'notRead'])
  })

  it('says nothing of a file of which nothing was left out', () => {
    expect(leftOutOf(new Map())).toEqual([])
  })

  it('counts one where no count is given, and adds the counts of one kind', () => {
    expect(leftOutOf(tallyOf(['icons'], ['icons'], ['icons', 3]))).toEqual([{ kind: 'icons', count: 5 }])
  })

  it('says the largest count first; of equal counts the shared kinds in their order, then the kinds of the format as they came', () => {
    const tally = tallyOf(['rows', 5], ['links', 2], ['members', 2], ['icons', 2], ['notRead', 5], ['drawings', 2], ['styles', 9])
    expect(leftOutOf(tally)).toEqual([
      { kind: 'styles', count: 9 },
      { kind: 'notRead', count: 5 },
      { kind: 'rows', count: 5 },
      { kind: 'icons', count: 2 },
      { kind: 'links', count: 2 },
      { kind: 'members', count: 2 },
      { kind: 'drawings', count: 2 },
    ])
  })

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])('counts a kind named %s as any kind', (kind) => {
    expect(leftOutOf(tallyOf([kind, 3], ['icons'], [kind]))).toEqual([
      { kind, count: 4 },
      { kind: 'icons', count: 1 },
    ])
    expect(Object.keys({})).toEqual([])
  })

  it.each([0, -1, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 2 ** 53])('counts nothing for the count %s', (count) => {
    expect(leftOutOf(tallyOf(['icons', count]))).toEqual([])
    expect(leftOutOf(tallyOf(['icons', 2], ['icons', count]))).toEqual([{ kind: 'icons', count: 2 }])
  })

  it('never counts past the largest whole number that is exact', () => {
    expect(leftOutOf(tallyOf(['icons', Number.MAX_SAFE_INTEGER], ['icons', 5]))).toEqual([{ kind: 'icons', count: Number.MAX_SAFE_INTEGER }])
  })

  it('says nothing of a kind whose count another hand set to no whole number above nought', () => {
    const tally: Tally = new Map([
      ['icons', -3],
      ['links', 1.5],
      ['merged', Number.NaN],
      ['styles', 2],
    ])
    expect(leftOutOf(tally)).toEqual([{ kind: 'styles', count: 2 }])
  })
})
