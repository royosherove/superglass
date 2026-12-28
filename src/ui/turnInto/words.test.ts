import { describe, expect, it } from 'vitest'
import { formatChord } from '../../commands/registry'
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

  it('says in one clause what a shape does not keep of its old kind, with the key of a Mac and of the others', () => {
    const undo = (['mac', 'other'] as const).map((platform) => formatChord('Mod+Z', platform))
    expect(undo.map((key) => changedToast(['Ledger'], 'Box', key, { how: 'everyPhase' }, { accountIds: ['123456789012'], documents: 0, pictures: 0 }))).toEqual([
      'Ledger changed to Box. The account id 123456789012 is not kept: only an account zone has one. ⌘Z turns it back.',
      'Ledger changed to Box. The account id 123456789012 is not kept: only an account zone has one. Ctrl+Z turns it back.',
    ])
    expect(changedToast(['Ledger'], 'Box', undefined, undefined, { accountIds: [''], documents: 0, pictures: 0 })).toBe('Ledger changed to Box. The account id is not kept: only an account zone has one. Undo turns it back.')
    expect(changedToast(['A', 'B', 'C'], 'Box', 'Ctrl+Z', undefined, { accountIds: ['1', '2'], documents: 0, pictures: 0 })).toBe('3 shapes changed to Box. 2 account ids are not kept: only an account zone has one. Ctrl+Z turns them back.')
    expect(changedToast(['Memo'], 'Box', 'Ctrl+Z', undefined, { accountIds: [], documents: 1, pictures: 0 })).toBe('Memo changed to Box. Its words are plain text now: only a sticky note is a document. Ctrl+Z turns it back.')
    expect(changedToast(['A', 'B'], 'Box', 'Ctrl+Z', undefined, { accountIds: [], documents: 2, pictures: 0 })).toBe('2 shapes changed to Box. 2 notes are plain text now: only a sticky note is a document. Ctrl+Z turns them back.')
    expect(changedToast(['A', 'B', 'C'], 'Box', 'Ctrl+Z', undefined, { accountIds: ['1'], documents: 2, pictures: 0 })).toBe('3 shapes changed to Box. Not kept: 1 account id, and 2 notes as documents. Ctrl+Z turns them back.')
    expect(changedToast(['Memo'], 'Box', 'Ctrl+Z', undefined, { accountIds: [], documents: 1, pictures: 1 })).toBe('Memo changed to Box. Its words are plain text now, and its picture is gone. Ctrl+Z turns it back.')
    expect(changedToast(['Memo'], 'Box', 'Ctrl+Z', undefined, { accountIds: [], documents: 1, pictures: 4 })).toBe('Memo changed to Box. Its words are plain text now, and its 4 pictures are gone. Ctrl+Z turns it back.')
    expect(changedToast(['A', 'B'], 'Box', 'Ctrl+Z', undefined, { accountIds: [], documents: 2, pictures: 5 })).toBe('2 shapes changed to Box. 2 notes are plain text now, and their 5 pictures are gone. Ctrl+Z turns them back.')
    expect(changedToast(['A', 'B', 'C'], 'Box', 'Ctrl+Z', undefined, { accountIds: ['1'], documents: 2, pictures: 3 })).toBe('3 shapes changed to Box. Not kept: 1 account id, and 2 notes as documents with 3 pictures. Ctrl+Z turns them back.')
  })

  it('says it in 120 letters at the most, whatever the name, the sort and the id', () => {
    const said = changedToast([LONG], LONG, 'Ctrl+Shift+Z', undefined, { accountIds: ['4'.repeat(40)], documents: 0, pictures: 0 })
    expect(said.length).toBeLessThanOrEqual(120)
    expect(said).toMatch(/ changed to .+\. The account id 4+… is not kept: only an account zone has one\. Ctrl\+Shift\+Z turns it back\.$/)
    const still = changedToast([LONG], LONG, 'Ctrl+Z', { how: 'everyPhase', still: { phase: FORTY, sort: LONG } }, { accountIds: ['4'.repeat(40)], documents: 0, pictures: 0 })
    expect(still).toContain(' is not kept: only an account zone has one. ')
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

  it('says before the key what the phase shown on gives no more', () => {
    const counts = { how: 'fromPhaseOn', phase: 'Pilot' } as const
    const said = (names: string[], now: string, gone: number, sizes: number): string => changedToast(names, 'Agent', 'Ctrl+Z', counts, undefined, { now, names: gone, sizes })
    expect(said(['Inner two'], 'Inner', 1, 0)).toBe('Inner two changed to Agent from “Pilot” on. Earlier phases keep it as it was. It is called Inner now. Ctrl+Z turns it back.')
    expect(said(['Inner'], 'Inner', 0, 1)).toContain(' as it was. The size this phase gave it is gone. Ctrl+Z ')
    expect(said(['Inner two'], 'Inner', 1, 1)).toContain(' It is called Inner now, and the size this phase gave it is gone. Ctrl+Z ')
    expect(said(['A', 'B'], 'A', 1, 0)).toContain(' The name this phase gave them is gone. Ctrl+Z ')
    expect(said(['A', 'B'], 'A', 2, 1)).toContain(' The 2 names and 1 size this phase gave them are gone. Ctrl+Z ')
    expect(said([LONG], LONG, 1, 1).length).toBeLessThanOrEqual(240)
  })
})
