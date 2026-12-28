import { describe, expect, it } from 'vitest'
import { describeOps } from './activity'

/** The line that the chat writes for saveView: a view that is added, one that is renamed or changed, and the start view. */

const line = (...ops: object[]): string => describeOps(ops.map((op) => ({ op: 'saveView', ...op }))).line

describe('the line of the chat for saveView', () => {
  it('says that a view was renamed where "view" gives it a new name, and that one was changed where it gives none', () => {
    expect(line({ view: 'v1', name: 'Opening' })).toBe('Renamed 1 saved view')
    expect(line({ view: 'v1', name: 'Opening' }, { view: 'v2', name: 'Close' })).toBe('Renamed 2 saved views')
    expect(line({ view: 'v1', look: 'top' })).toBe('Changed 1 saved view')
    expect(line({ view: 'v1', name: 'Opening' }, { view: 'v2', slowTurn: false }, { name: 'New' })).toBe('Added 1 saved view, changed 1 saved view and renamed 1 saved view')
  })

  it('says the start view alone where "start" is sent, and an added view where "view" is left out or null', () => {
    expect(line({ view: 'v1', name: 'Opening', start: true })).toBe('Changed the start view')
    expect(line({ name: 'New' }, { view: null, name: 'Another' })).toBe('Added 2 saved views')
  })
})
