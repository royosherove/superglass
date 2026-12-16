import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/api/ops'
import { createDocument } from '../src/model/defaults'
import type { ScenarioStep } from '../src/model/types'
import { pictureLines, stepCloseIn } from './server'

/**
 * The words under a picture of a step ask the drawing for the connector of the step's hop and for the shape that
 * the step stands at by the drawing's own ids: a word that every object answers ("constructor", "toString") is
 * a connector or a shape only where the drawing keeps one under it.
 */

const EVERY_OBJECT_ANSWERS = ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']
const NOTHING_LIT = 'Step 1 is small in a picture of the whole drawing: add "shapes" with the ids of the step\'s shapes to close in on it.'

describe.each([
  ['the main diagram', null],
  ['a diagram inside a shape', 'g1'],
])('the words under a picture of a step in %s', (_title, diagram) => {
  /** The answer for the one step of a drawing made in memory, after `turn` has written the step. */
  const answerFor = (turn: (step: ScenarioStep) => void): string | null => {
    const document = applyOps(createDocument('Nested'), [
      { op: 'addShape', id: 'n1', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'n2', position: { x: 300, z: 0 } },
      { op: 'connect', id: 'e1', from: 'n1', to: 'n2' },
      { op: 'createSubDiagram', shape: 'n1', name: 'Inside' },
      { op: 'setScenario', scenario: 'S', steps: [{ hop: 'e1', say: 'one' }] },
    ]).doc
    expect(Object.keys(document.diagrams ?? {})).toEqual(['g1'])
    turn(document.factory!.scenarios[0].steps[0])
    return stepCloseIn(document, { beat: 1, diagram })
  }
  const withHop = (edge: string): string | null => answerFor((step) => Object.assign(step.hops[0], diagram === null ? { edge } : { edge, diagram }))
  const standingAt = (node: string): string | null =>
    answerFor((step) => {
      step.hops = []
      step.at = diagram === null ? { node } : { node, diagram }
    })

  it.each(EVERY_OBJECT_ANSWERS)('answer a hop along the connector %s as a hop along any connector that the drawing does not hold', (word) => {
    expect(withHop('nope')).toBe(NOTHING_LIT)
    expect(withHop(word)).toBe(NOTHING_LIT)
  })

  it.each(EVERY_OBJECT_ANSWERS)('answer a step at the shape %s as a step at any shape that the drawing does not hold', (word) => {
    expect(standingAt('nope')).toBe(NOTHING_LIT)
    expect(standingAt(word)).toBe(NOTHING_LIT)
  })
})

describe('the lines under a picture of a diagram inside a shape', () => {
  /** The lines under a picture of the diagram "Inside", where the row of the check that shows it names `diagram` as its id. */
  const linesFor = (diagram: string): string[] => {
    const document = applyOps(createDocument('Nested'), [
      { op: 'addShape', id: 'n1', position: { x: 0, z: 0 } },
      { op: 'createSubDiagram', shape: 'n1', name: 'Inside' },
    ]).doc
    expect(Object.keys(document.diagrams ?? {})).toEqual(['g1'])
    const row = { diagram, name: 'Inside', shapes: 0, connectors: 0, findings: 0 }
    return pictureLines('Nested', { view: '3d', diagram: 'Inside' }, { width: 1600, height: 1000 }, false, { labelMode: 'billboard' }, { findings: [], checked: [row], notChecked: [] }, { document })
  }

  it.each(EVERY_OBJECT_ANSWERS)('are, for a row that names %s, the lines for a row that names a diagram that the drawing does not hold', (word) => {
    expect(linesFor('nope')[0]).toContain('in the 3D view')
    expect(linesFor(word)).toEqual(linesFor('nope').map((line) => line.replaceAll('nope', word)))
  })
})
