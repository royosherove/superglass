import { describe, expect, it } from 'vitest'
import { describeOps } from './activity'

/** The line that the chat writes for setFactory: the office hours, the first page of the design document, or both. */

const line = (...ops: object[]): string => describeOps(ops.map((op) => ({ op: 'setFactory', ...op }))).line

describe('the line of the chat for setFactory', () => {
  it('says what was sent', () => {
    expect(line({ cover: { for: 'Zebrawood' } })).toBe('Changed the first page of the design document')
    expect(line({ office: { from: 8 } })).toBe('Changed the office hours')
    expect(line({ office: { from: 8 }, cover: { for: 'Zebrawood' } })).toBe('Changed the office hours and the first page of the design document')
    expect(line({ cover: { for: 'Zebrawood' } }, { cover: { by: '' } })).toBe('Changed the first page of the design document')
  })

  it('says the office hours where "cover" is null, as where it is left out', () => {
    expect(line({ office: { from: 8 }, cover: null })).toBe('Changed the office hours')
    expect(line({ picture: true })).toBe('Changed the office hours')
  })
})
