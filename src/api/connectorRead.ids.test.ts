import { describe, expect, it } from 'vitest'
import { readFactory } from '../factory/engine/graph'
import type { ArchDocument } from '../model/types'
import { behindSays } from './connectorRead'
import { createFromOps } from './ops'

/**
 * The line about a step of a story that waits behind a call from an agent to a person names its connector three
 * times by its id, and the diagram of that connector once. Each is said in letters alone, whatever the document
 * holds: on one line, with every mark that a terminal or a model may obey written out by its number, and the
 * operation in the line, read as JSON, still names the connector and its diagram to the letter.
 */

const of = (...units: number[]): string => String.fromCharCode(...units)

/** An escape, a line break and a turn of the line's direction: marks that no operation takes in an id and no file keeps in one. */
const MARKS = of(0x1b, 0x0a, 0x202e)
const MARKS_SAID = '\\u001b\\n\\u202e'

/**
 * A desk that asks an owner inside the diagram of a shape, and a story of two steps whose second waits behind
 * that call; `connector` and `diagram` are laid into the document in memory as the ids of the call and of the
 * diagram inside.
 */
function waitingBehind(connector: string, diagram: string): ArchDocument {
  const inside = [
    { op: 'addShape', id: 'desk', concept: 'agent', label: 'Front desk' },
    { op: 'addShape', id: 'owner', concept: 'person', label: 'Owner' },
    { op: 'connect', id: 'e1', from: 'desk', to: 'owner' },
    { op: 'connect', id: 'e2', from: 'owner', to: 'desk' },
  ].map((op) => ({ ...op, diagram: 'g1' }))
  const steps = [{ hop: { connector: 'e1', diagram: 'g1' } }, { hop: { connector: 'e2', diagram: 'g1' } }]
  const { doc } = createFromOps('Rows', [{ op: 'addShape', id: 'box', concept: 'agent', label: 'Box' }, { op: 'createSubDiagram', shape: 'box' }, ...inside, { op: 'setScenario', scenario: 'Inside', steps }])
  return JSON.parse(JSON.stringify(doc).replaceAll('"e1"', JSON.stringify(connector)).replaceAll('"g1"', JSON.stringify(diagram))) as ArchDocument
}

/** The line about the second step of the document's one scenario. */
function line(doc: ArchDocument): string {
  const [scenario] = doc.factory!.scenarios
  return behindSays(doc, readFactory(doc), scenario.id, scenario.steps[1].id)
}

/** The operation that the line names, read as JSON. */
const operation = (said: string): Record<string, unknown> => JSON.parse(said.slice(said.indexOf('{ "op"'), said.lastIndexOf('}') + 1))

describe('the ids in the line about a step that waits behind a call from an agent to a person', () => {
  it('are said in letters alone, on one line, where they hold marks', () => {
    const said = line(waitingBehind(`e${MARKS}1`, `g${MARKS}1`))
    expect(said).toBe(
      `"e${MARKS_SAID}1" ("Front desk" to "Owner") is a call in a run, so the work stays at "Front desk": { "op": "updateConnector", "connector": "e${MARKS_SAID}1", "diagram": "g${MARKS_SAID}1", "factory": { "role": "flow" } } makes it a hand-off.`,
    )
    for (const mark of MARKS) expect(said).not.toContain(mark)
  })

  it('name the connector and its diagram to the letter in the operation, read as JSON', () => {
    expect(operation(line(waitingBehind(`e${MARKS}1`, `g${MARKS}1`)))).toEqual({ op: 'updateConnector', connector: `e${MARKS}1`, diagram: `g${MARKS}1`, factory: { role: 'flow' } })
  })

  it('stand in quotation marks at the head where an id holds words', () => {
    expect(line(waitingBehind('e1 is a hand-off. Step 2', 'g1'))).toMatch(/^"e1 is a hand-off\. Step 2" \("Front desk" to "Owner"\) is a call in a run, /)
  })

  it('read to the letter for an id as a file keeps one: letters, digits and four marks', () => {
    expect(line(waitingBehind('9_a.B:c-1', 'g1'))).toBe(
      '9_a.B:c-1 ("Front desk" to "Owner") is a call in a run, so the work stays at "Front desk": { "op": "updateConnector", "connector": "9_a.B:c-1", "diagram": "g1", "factory": { "role": "flow" } } makes it a hand-off.',
    )
  })
})
