import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { notMeantToRun } from '../model/notMeantToRun'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument } from '../model/types'
import { describeFactory } from './factoryText'
import { applyOps } from './ops'

/*
 * The text of the factory for a drawing in which nothing says how work runs (src/model/saysWork.ts): each shape
 * that takes part with who does the work there and no number, since nobody set one. The usual numbers of a kind
 * of shape say how a factory would run, which such a drawing does not claim. One number set on a shape, a story
 * or a kind of work of its own, and the drawing says how work runs: every part says its numbers.
 */

const SHAPES = [
  { op: 'addShape', kind: 'roundedBox', label: 'Intake', concept: 'trigger', position: { x: 0, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Triage', concept: 'reviewer', position: { x: 300, z: 0 } },
  { op: 'addShape', kind: 'roundedBox', label: 'Review', concept: 'reviewer', position: { x: 600, z: 0 } },
  { op: 'connect', from: 'Intake', to: 'Triage' },
  { op: 'connect', from: 'Triage', to: 'Review' },
]
/** The key of an older script: taken, and it decides nothing. */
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

describe('the text of the factory, of a drawing in which nothing says how work runs', () => {
  it('says who does the work at each shape and no number that nobody set: no time, no count at once, no way to end and no cost', () => {
    expect(notMeantToRun(drawn())).toBe(true)
    expect(parts(drawn())).toEqual({ Intake: 'a source', Triage: 'a person', Review: 'a person' })
    expect(parts(drawn([MARK]))).toEqual(parts(drawn()))
  })

  it('says the numbers of every part once one number is set on a shape: the drawing says how work runs', () => {
    const said = parts(drawn([{ op: 'updateShape', shape: 'Triage', factory: { takes: 300 } }]))
    expect(said.Triage).toContain('5 min')
    expect(said.Triage).toContain('set: ')
    expect(said.Intake).not.toBe('a source')
    expect(said.Intake.startsWith('a source')).toBe(true)
    expect(said.Review).toBe(parts(madeToSayWork(drawn())).Review)
  })

  it('says its office hours only where they are other than the usual ones', () => {
    expect(describeFactory(drawn())).not.toContain('Office hours')
    expect(describeFactory(drawn([{ op: 'setFactory', office: { from: 8, to: 20, weekends: true } }]))).toContain('\nOffice hours: Every day, 8 to 20\n')
  })

  it('goes from its first sentence to its parts: no line reads the drawing as a factory, and no blank line stands double', () => {
    const text = describeFactory(drawn())
    expect(text).not.toMatch(/This drawing runs as|Work starts at|Nothing starts work yet|No shape takes part in a run yet/)
    expect(text.split('\n').slice(0, 3)).toEqual([expect.stringMatching(/^Nothing in this drawing says how work runs: /), '', 'Parts'])
    expect(text).not.toContain('\n\n\n')
    expect(describeFactory(madeToSayWork(drawn()))).toMatch(/^This drawing runs as 3 shapes that take part and 2 hand-offs\.\nWork starts at Intake and ends at Review\.\n\nParts\n/)
  })

  it('lists under "Scenarios" its own scenarios and not the built-in one, whose load nobody set; with none of its own one line says so', () => {
    const scenarios = (doc: ArchDocument, only?: 'scenarios'): string[] => {
      const lines = describeFactory(doc, only ? { only } : {}).split('\n')
      const from = lines.indexOf('Scenarios')
      return lines.slice(from + 1, lines.indexOf('', from))
    }
    const STORY = { op: 'setScenario', scenario: 'A ticket', starts: ['Intake'], steps: [{ hop: 'Intake -> Triage' }] }
    expect(scenarios(drawn())).toEqual(['  none of its own'])
    expect(scenarios(drawn(), 'scenarios')).toEqual(['  none of its own'])
    // A story of its own says how work runs: the scenario every drawing has is listed after it, whatever key of an older script came with it.
    expect(scenarios(drawn([STORY, MARK]))).toEqual([expect.stringMatching(/^  "A ticket" \(\w+\): /), '  "A working day" (builtin:day, built in): a stream for a working day'])
    expect(scenarios(drawn([STORY, MARK]), 'scenarios')).toEqual(scenarios(drawn([STORY, MARK])))
    expect(scenarios(drawn([STORY]))).toEqual(scenarios(drawn([STORY, MARK])))
    expect(scenarios(madeToSayWork(drawn()))).toEqual(['  "A working day" (builtin:day, built in): a stream for a working day'])
  })

  it('says every number and the office hours the moment the drawing says how work runs; the key of an older script changes no line', () => {
    const runs = madeToSayWork(drawn())
    expect(describeFactory(drawn([MARK, { op: 'setFactory', picture: false }]))).toBe(describeFactory(drawn()))
    expect(parts(runs).Triage).toMatch(/^a person · .*at once/)
    expect(parts(runs).Review).toMatch(/^a person · /)
    expect(describeFactory(runs)).toContain('\nOffice hours: Mon to Fri, 9 to 17\n')
  })
})
