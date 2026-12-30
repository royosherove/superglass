import { describe, expect, it } from 'vitest'
import { equalJoined } from './equalWarnings'
import type { OpResult } from './ops'

/** Warnings that say the same of several things become one, with a count and the first few of them. */

const made = (...ids: string[]): OpResult[] => ids.map((id) => ({ op: 'addShape', id }))
const says = (index: number, sentence: string, op = 'addShape'): string => `ops[${index}] (${op}): ${sentence}`

describe('equal warnings of a batch', () => {
  it('become the first of them, with how many more and the first three', () => {
    const ids = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']
    const joined = equalJoined(ids.map((id, at) => says(at, `"Loaf" (${id}) stands on no layer.`)), made(...ids))
    expect(joined).toEqual([`${says(0, '"Loaf" (n1) stands on no layer.')} The same goes for 5 more: n2, n3, n4 and 2 more.`])
  })

  it('are equal whatever each thing is called, and stand where the first stood', () => {
    const joined = equalJoined([says(0, '"Rye \\"dark\\"" (n1) is locked.'), 'Another line.', says(1, '"Spelt" (n2) is locked.')], made('n1', 'n2'))
    expect(joined).toEqual([`${says(0, '"Rye \\"dark\\"" (n1) is locked.')} The same goes for 1 more: n2.`, 'Another line.'])
  })

  it('name the operation where the sentence says no thing', () => {
    expect(equalJoined([says(0, 'too dark.'), says(1, 'too dark.')], made('n1', 'n2'))).toEqual([`${says(0, 'too dark.')} The same goes for 1 more: ops[1].`])
  })

  it('stay apart where anything else differs: another shape in the sentence, another operation, the same operation twice', () => {
    const apart = [says(0, 'n1 lies on n9.'), says(1, 'n2 lies on n8.'), says(2, 'n3 lies on n9.', 'updateShape'), says(3, 'left out.'), says(3, 'left out.'), 'left out.', 'left out.']
    expect(equalJoined(apart, made('n1', 'n2', 'n3', 'n4'))).toEqual(apart)
  })

  it('are one with no count where each is about the same thing', () => {
    expect(equalJoined([says(0, 'n1 is not drawn there.'), says(2, 'n1 is not drawn there.')], made('n1', 'n2', 'n1'))).toEqual([says(0, 'n1 is not drawn there.')])
  })

  it('find an id as a whole word alone', () => {
    const apart = [says(0, 'n1 is beside n10.'), says(1, 'n10 is beside n1.')]
    expect(equalJoined(apart, made('n1', 'n10'))).toEqual(apart)
  })
})
