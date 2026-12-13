import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { describeFactory } from './factoryText'
import { applyOps } from './ops'

/*
 * The text of the factory for a drawing that is marked as not meant to run as a factory: each shape that takes
 * part with who does the work there, and a number only where one was set on the shape, as under its name on the
 * stage. The usual numbers of a kind of shape say how a factory would run, which a marked drawing does not claim.
 */

const SHAPES = [
  { op: 'addShape', kind: 'roundedBox', label: 'Intake', concept: 'trigger', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Triage', concept: 'agent', position: { x: 300, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Review', concept: 'human-step', position: { x: 600, z: 0 } },
  { op: 'connect', from: 'Intake', to: 'Triage' },
  { op: 'connect', from: 'Triage', to: 'Review' },
]
const MARK = { op: 'setFactory', picture: true }
const drawn = (ops: readonly unknown[] = []): ArchDocument => applyOps(createDocument('Desk'), [...SHAPES, ...ops]).doc

/** The lines under "Parts", each by the name of its shape. */
function parts(doc: ArchDocument): Record<string, string> {
  const lines = describeFactory(doc).split('\n')
  const from = lines.indexOf('Parts')
  const said: Record<string, string> = {}
  for (const line of lines.slice(from + 1, lines.indexOf('', from))) {
    const name = /"([^"]+)"/.exec(line)?.[1]
    if (name) said[name] = line.slice(line.indexOf(': ') + 2)
  }
  return said
}

describe('the text of the factory, of a drawing marked as not meant to run as a factory', () => {
  it('says who does the work at each shape and no number that nobody set: no time, no count at once, no way to end and no cost', () => {
    expect(parts(drawn([MARK]))).toEqual({ Intake: 'a source', Triage: 'an agent', Review: 'a person' })
  })

  it('still says a number that was set on a shape, as under its name on the stage', () => {
    const said = parts(drawn([MARK, { op: 'updateShape', shape: 'Triage', factory: { takes: 300 } }]))
    expect(said.Triage).toContain('5 min')
    expect(said.Triage).toContain('set: ')
    expect(said.Intake).toBe('a source')
    expect(said.Review).toBe('a person')
  })

  it('says its office hours only where they are other than the usual ones', () => {
    expect(describeFactory(drawn([MARK]))).not.toContain('Office hours')
    expect(describeFactory(drawn([MARK, { op: 'setFactory', office: { from: 8, to: 20, weekends: true } }]))).toContain('\nOffice hours: Every day, 8 to 20\n')
  })

  it('says every number and the office hours again the moment the mark is taken off', () => {
    const runs = drawn()
    expect(describeFactory(drawn([MARK, { op: 'setFactory', picture: false }]))).toBe(describeFactory(runs))
    expect(parts(runs).Triage).toMatch(/^an agent · .*at once/)
    expect(parts(runs).Review).toMatch(/^a person · /)
    expect(describeFactory(runs)).toContain('\nOffice hours: Mon to Fri, 9 to 17\n')
  })
})
