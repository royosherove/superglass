import { describe, expect, it } from 'vitest'
import { parseDocument } from '../model/validate'
import { applyOps } from './ops'
import type { OpResult } from './ops'
import { STEAM, bendOff, cannery, fileWith } from './testing/canneryFile'
import { bendStaysSaid, unreadBendAnswer } from './unreadBend'

/*
 * A bend that only the file says, beside a look whose word `forThisStep` the reading left out: the word is a
 * repair of the reading, so the bend is not cleared and the answer counts one other thing.
 */

const SHIFT = applyOps(cannery(), [{ op: 'setScenario', scenario: 'A shift', steps: [{ hop: 'Cannery -> Boiler', say: 'Steam goes to the boiler.', looks: [{ node: 'boiler', label: 'Boiler: venting' }] }] }]).doc

/** The file of that cannery with a bend on the steam connector and this value under the word of its one look. */
function fileWithBendAndWord(word: unknown): string {
  return fileWith((file) => {
    file.edges[STEAM].bow = 12
    const { factory } = file as unknown as { factory: { scenarios: { steps: { looks: Record<string, unknown>[] }[] }[] } }
    factory.scenarios[0].steps[0].looks[0].forThisStep = word
  }, SHIFT)
}

const updated: OpResult = { op: 'updateConnector', id: STEAM }

describe('a bend that only the file says beside a look for one step', () => {
  it('stays where the word of the look was written as a text, and the answer says 1 other thing', () => {
    const read = parseDocument(fileWithBendAndWord('yes'))
    expect(read.bendsLeftOut).toEqual([STEAM])
    expect(read.repairs).toBe(2)
    expect(read.warnings.filter((warning) => warning.includes('"forThisStep"'))).toHaveLength(1)
    expect(unreadBendAnswer([bendOff(STEAM)], [updated], read)).toEqual({ cleared: false, results: [{ ...updated, say: bendStaysSaid(STEAM, '1 other thing in the file was not read as written') }] })
  })

  it('is cleared where the word says true: the reading left nothing else out', () => {
    const read = parseDocument(fileWithBendAndWord(true))
    expect(read.repairs).toBe(1)
    expect(unreadBendAnswer([bendOff(STEAM)], [updated], read)?.cleared).toBe(true)
  })
})
