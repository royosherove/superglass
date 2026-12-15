import { describe, expect, it } from 'vitest'
import { changedToast } from './words'

const LONG = 'A very long name of a thing '.repeat(20)
const FORTY = 'A name of a phase that is forty letters.'
/** A closing mark, forty times: no name can close the marks it is said in. */
const MARKS = String.fromCodePoint(0x201d).repeat(40)

describe('the message after "Change shape…"', () => {
  it('says what changed and the key that turns it back, as it always did', () => {
    expect(changedToast(['Review'], 'Queue', 'Ctrl+Z')).toBe('Review changed to Queue. Ctrl+Z turns it back.')
    expect(changedToast(['Review', 'Build', 'Ticket'], 'Queue', undefined)).toBe('3 shapes changed to Queue. Undo turns them back.')
    expect(changedToast(['Review'], 'Queue', 'Ctrl+Z', { how: 'everyPhase' })).toBe('Review changed to Queue. Ctrl+Z turns it back.')
  })

  it('says that the change counts from the phase shown on and that earlier phases keep the shape', () => {
    expect(changedToast(['Review'], 'Database', 'Ctrl+Z', { how: 'fromPhaseOn', phase: 'Pilot' })).toBe('Review changed to Database from “Pilot” on. Earlier phases keep it as it was. Ctrl+Z turns it back.')
    expect(changedToast(['Review', 'Build', 'Ticket'], 'Database', 'Ctrl+Z', { how: 'fromPhaseOn', phase: 'Pilot' })).toBe('3 shapes changed to Database from “Pilot” on. Earlier phases keep them as they were. Ctrl+Z turns them back.')
  })

  it('says that the shape is the same in every phase again where a pick took the change away', () => {
    expect(changedToast(['Review'], 'Reviewer', 'Ctrl+Z', { how: 'sameAgain' })).toBe('Review is the same in every phase again. Ctrl+Z turns it back.')
    expect(changedToast(['Review', 'Build', 'Ticket'], 'Reviewer', 'Ctrl+Z', { how: 'sameAgain' })).toBe('3 shapes are the same in every phase again. Ctrl+Z turns them back.')
  })

  it('says one sentence more where a later phase still draws the one shape as another', () => {
    expect(changedToast(['Review'], 'Queue', 'Ctrl+Z', { how: 'everyPhase', still: { phase: 'Pilot', sort: 'Database' } })).toBe('Review changed to Queue. From “Pilot” on it is still Database. Ctrl+Z turns it back.')
  })

  it.each([
    ['from the phase on, one shape', [LONG], { how: 'fromPhaseOn', phase: FORTY }],
    ['from the phase on, several', [LONG, LONG, LONG], { how: 'fromPhaseOn', phase: LONG }],
    ['from the phase on, hostile marks', [MARKS], { how: 'fromPhaseOn', phase: MARKS }],
    ['the same again', [LONG], { how: 'sameAgain' }],
    ['still another from a later phase on', [LONG], { how: 'everyPhase', still: { phase: FORTY, sort: LONG } }],
    ['still another, hostile marks', [MARKS], { how: 'everyPhase', still: { phase: MARKS, sort: MARKS } }],
  ] as const)('is 120 letters at the most with the key written out, whatever the names: %s', (_name, names, counts) => {
    for (const undo of ['Ctrl+Z', 'Ctrl+Shift+Alt+Z', undefined]) {
      const said = changedToast(names, LONG, undo, counts)
      expect(said.length, said).toBeLessThanOrEqual(120)
      expect(said.endsWith(`${undo ?? 'Undo'} turns ${names.length === 1 ? 'it' : 'them'} back.`), said).toBe(true)
    }
  })

  it('gives a short name its whole room and cuts only the long ones', () => {
    expect(changedToast(['Review'], LONG, 'Ctrl+Z', { how: 'fromPhaseOn', phase: 'Pilot' })).toBe('Review changed to A very long name of a thing… from “Pilot” on. Earlier phases keep it as it was. Ctrl+Z turns it back.')
  })
})
