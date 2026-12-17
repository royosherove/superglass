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

describe('the words under a picture of a step that lights shapes and connectors beside the work', () => {
  /** A line of five shapes; the one step hops from the first to the second, and `lights` is what it names beside that. */
  const answerFor = (lights: ScenarioStep['lights'], turn: (document: ReturnType<typeof createDocument>) => void = () => {}): string | null => {
    const document = applyOps(createDocument('Lit'), [
      { op: 'addShape', id: 'n1', label: 'Ticket', position: { x: 0, z: 0 } },
      { op: 'addShape', id: 'n2', label: 'Agent', position: { x: 300, z: 0 } },
      { op: 'addShape', id: 'n3', label: 'Controller', position: { x: 600, z: 0 } },
      { op: 'addShape', id: 'n4', label: 'Account A', position: { x: 900, z: 0 } },
      { op: 'addShape', id: 'n5', label: 'Ledger', position: { x: 1200, z: 0 } },
      { op: 'connect', id: 'e1', from: 'n1', to: 'n2' },
      { op: 'connect', id: 'e2', from: 'n3', to: 'n4' },
      { op: 'setScenario', scenario: 'S', steps: [{ hop: 'e1', say: 'one' }] },
    ]).doc
    if (lights) document.factory!.scenarios[0].steps[0].lights = lights
    turn(document)
    return stepCloseIn(document, { beat: 1, diagram: null })
  }
  const WORK_ALONE = 'Step 1 lights "Ticket" and "Agent": add "shapes": ["n1", "n2"] to close in on them.'

  it('names the shapes of the work, then the shapes that the step lights and the two ends of each lit connector, each once', () => {
    expect(answerFor(undefined)).toBe(WORK_ALONE)
    expect(answerFor([{ node: 'n5' }, { edge: 'e2' }, { node: 'n5' }, { node: 'n1' }, { edge: 'e1' }])).toBe(
      'Step 1 lights "Ticket", "Agent", "Ledger", "Controller" and "Account A": add "shapes": ["n1", "n2", "n5", "n3", "n4"] to close in on them.',
    )
  })

  it('a light of another diagram, an id that names nothing and a word that every object answers add no shape', () => {
    const nothing: ScenarioStep['lights'] = [{ node: 'n5', diagram: 'g9' }, { edge: 'e2', diagram: 'g9' }, { node: 'nope' }, { edge: 'nope' }, ...EVERY_OBJECT_ANSWERS.flatMap((word) => [{ node: word }, { edge: word }])]
    expect(answerFor(nothing)).toBe(WORK_ALONE)
    expect(answerFor([])).toBe(WORK_ALONE)
  })

  it('says the name of a lit shape as a quotation: a mark that a terminal or a model may obey does not stand as it is', () => {
    // A name as a file may hold it: a terminal's escape, a turn of the line's direction and a space of no width.
    const name = `Led${String.fromCodePoint(0x9b)}31mger${String.fromCodePoint(0x202e)}${String.fromCodePoint(0x200b)}`
    const answer = answerFor([{ node: 'n5' }], (document) => {
      document.nodes.n5.label = name
    })
    expect(answer).toContain('"Led\\u009b31mger\\u202e\\u200b"')
    for (const mark of [0x9b, 0x202e, 0x200b]) expect(answer).not.toContain(String.fromCodePoint(mark))
  })

  it('names a few of 200 lights and counts the others, as it does for the shapes of the work', () => {
    const many: ScenarioStep['lights'] = Array.from({ length: 200 }, (_, index) => ({ node: `n${(index % 5) + 1}` }))
    expect(answerFor(many)).toBe('Step 1 lights "Ticket", "Agent", "Controller", "Account A" and "Ledger": add "shapes": ["n1", "n2", "n3", "n4", "n5"] to close in on them.')
  })
})
