import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'
import { matchedSaid, resolveUiActions, SHAPE_IS_FIELDS, SHOW_ONLY_FIELDS, UiActionError } from './view'

/**
 * The action `showOnly` with a rule in `where`: the shapes are chosen by what they are (concept, kind, family,
 * does) and by their state in the diagram on the stage, and what is sent on is the action as it always was, with the shapes by id.
 */

/**
 * Two agents, a model, a database and a plain cylinder; inside the planner a second diagram with one more agent.
 * The planner and the database are planned, the coder is built, the tank is Open and the helper inside is tested.
 */
function drawing(): ArchDocument {
  return applyOps(createDocument('Rule'), [
    { op: 'addShape', concept: 'orchestrator', label: 'Planner', state: 'planned' },
    { op: 'addShape', concept: 'ephemeral-agent', label: 'Coder', state: 'built' },
    { op: 'addShape', concept: 'llm-gateway', label: 'Model' },
    { op: 'addShape', concept: 'database', label: 'Orders DB', state: 'planned' },
    { op: 'addShape', kind: 'cylinder', label: 'Tank', state: 'Open' },
    { op: 'createSubDiagram', shape: 'Planner', name: 'Inside planner' },
    { op: 'addShape', concept: 'ephemeral-agent', label: 'Helper', diagram: 'Inside planner', state: 'tested' },
  ]).doc
}

const shown = (where: unknown, more: Record<string, unknown> = {}, diagram?: string) => resolveUiActions(drawing(), [{ type: 'showOnly', where, ...more }], { diagram })

/** What a refusal says. */
function refusal(actions: unknown, doc = drawing()): string {
  try {
    resolveUiActions(doc, actions)
  } catch (error) {
    if (error instanceof UiActionError) return error.message
    throw error
  }
  throw new Error('nothing was refused')
}
const refused = (where: unknown): string => refusal([{ type: 'showOnly', where }])

describe('showOnly with a rule', () => {
  it('shows the shapes of a family, of a concept, of a kind or with a doer, as the action with their ids', () => {
    expect(shown({ family: 'Agents' })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'] }])
    expect(shown({ family: ['agents', 'Models'] })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2', 'n3'] }])
    expect(shown({ concept: 'Database' })).toEqual([{ type: 'showOnly', shapes: ['n4'] }])
    expect(shown({ kind: 'cylinder' })).toEqual([{ type: 'showOnly', shapes: ['n5'] }])
    expect(shown({ does: 'agent' })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'] }])
    expect(shown({ family: 'Agents' }, { evenPresenting: true })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n2'], evenPresenting: true }])
  })

  it('takes a shape only where every field of the rule holds', () => {
    expect(shown({ family: 'Agents', concept: 'orchestrator' })).toEqual([{ type: 'showOnly', shapes: ['n1'] }])
    expect(refused({ family: 'Agents', concept: 'database' })).toMatch(/matched no shape/)
  })

  it('asks the diagram on the stage and no other: the one that is named, or the one an action before it opened', () => {
    const inside = shown({ family: 'Agents' }, {}, 'Inside planner')
    expect(inside).toHaveLength(1)
    expect(inside[0]).toMatchObject({ type: 'showOnly' })
    const helper = (inside[0] as { shapes: string[] }).shapes
    expect(helper).toHaveLength(1)
    expect(['n1', 'n2']).not.toContain(helper[0])
    const opened = resolveUiActions(drawing(), [{ type: 'openDiagram', shape: 'Planner' }, { type: 'showOnly', where: { family: 'Agents' } }])
    expect(opened[1]).toEqual({ type: 'showOnly', shapes: helper })
  })

  it('finds the agents of the software factory example by their family', () => {
    const doc = aiSoftwareFactory()
    const [action] = resolveUiActions(doc, [{ type: 'showOnly', where: { family: 'Agents' } }]) as Array<{ shapes: string[] }>
    expect(action.shapes.length).toBeGreaterThan(0)
    expect(new Set(action.shapes).size).toBe(action.shapes.length)
    for (const id of action.shapes) expect(doc.nodes[id], id).toBeDefined()
  })

  it('refuses both a list and a rule, and neither, in one sentence each', () => {
    expect(refusal([{ type: 'showOnly', shapes: ['Planner'], where: { family: 'Agents' } }])).toBe(
      'actions[0] (showOnly): give "shapes" or "where", not both: "shapes" names the shapes one by one, "where" is a rule such as { "family": "Agents" }.',
    )
    expect(refusal([{ type: 'showOnly' }])).toBe(
      'actions[0] (showOnly): give "shapes" (a list of shape ids or labels) or "where" (a rule such as { "family": "Agents" }). { "type": "showAll" } shows everything again.',
    )
  })

  it('refuses a field that is not one of the five, and a rule with no field', () => {
    expect(SHAPE_IS_FIELDS).toEqual(['concept', 'kind', 'family', 'does'])
    expect(SHOW_ONLY_FIELDS).toEqual([...SHAPE_IS_FIELDS, 'state'])
    expect(refused({ layer: 'Agents' })).toBe(
      'actions[0] (showOnly): "where.layer" is not a field of this rule. It takes "concept", "kind", "family", "does" and "state"; name any other shape in "shapes".',
    )
    for (const field of ['label', 'locked']) expect(refused({ state: 'planned', [field]: 'x' }), field).toMatch(new RegExp(`"where\\.${field}" is not a field of this rule\\.`))
    expect(refused({ not: { state: 'planned' } })).toMatch(/^actions\[0\] \(showOnly\): "where\.not" is not a field of this rule\./)
    expect(refused({ family: 'Agents', not: { kind: 'cylinder' } })).toMatch(/^actions\[0\] \(showOnly\): "where\.not" is not a field of this rule\./)
    const empty = 'actions[0] (showOnly): "where" is empty: give at least one of "concept", "kind", "family", "does" and "state". A rule with no field would show everything: that is { "type": "showAll" }.'
    expect(refused({})).toBe(empty)
    expect(refused({ family: null })).toBe('actions[0] (showOnly): "where.family" must not be null: leave it out.')
  })

  it('refuses what the catalogue does not have, in the sentences of a rule of updateWhere', () => {
    expect(refused({ family: 'Robots' })).toMatch(/^actions\[0\] \(showOnly\): "where\.family" "Robots" is not one of "/)
    expect(refused({ kind: 'blob' })).toMatch(/"where\.kind" "blob" is not one of "/)
    expect(refused({ does: 'robot' })).toMatch(/"where\.does" "robot" is not one of "agent", "code", "person", "system"\./)
    expect(refused({ concept: 'databse' })).toMatch(/"concept" "databse" is not in the catalogue\. Did you mean "database"/)
  })

  it('shows the shapes of a state, one word or a list, case and white space ignored', () => {
    expect(shown({ state: 'planned' })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n4'] }])
    expect(shown({ state: '  PLANNED ' })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n4'] }])
    expect(shown({ state: ['built', 'open'] })).toEqual([{ type: 'showOnly', shapes: ['n2', 'n5'] }])
    expect(shown({ state: ['planned', 'planned'] }, { evenPresenting: true })).toEqual([{ type: 'showOnly', shapes: ['n1', 'n4'], evenPresenting: true }])
    expect(shown({ state: 'planned', family: 'Agents' })).toEqual([{ type: 'showOnly', shapes: ['n1'] }])
    expect(shown({ state: 'tested' }, {}, 'Inside planner')[0]).toMatchObject({ type: 'showOnly', shapes: [expect.any(String)] })
  })

  it('refuses a state that no shape of the diagram has, with the states that are there', () => {
    const said = 'actions[0] (showOnly): "where.state" "plannd" is not the state of a shape in the diagram. Did you mean "planned"? States there: "planned", "built", "Open".'
    expect(refused({ state: 'plannd' })).toBe(said)
    expect(refused({ state: ['planned', 'plannd', 'nowhere'] })).toBe(said)
    expect(refused({ state: 'done', family: 'Agents' })).toBe('actions[0] (showOnly): "where.state" "done" is not the state of a shape in the diagram. States there: "planned", "built", "Open".')
    // A state of the inner diagram is not one of the main diagram, and the other way round.
    expect(refused({ state: 'tested' })).toMatch(/"where\.state" "tested" is not the state of a shape in the diagram\. States there: "planned", "built", "Open"\.$/)
    expect(refusal([{ type: 'openDiagram', shape: 'Planner' }, { type: 'showOnly', where: { state: 'planned' } }])).toMatch(
      /^actions\[1\] \(showOnly\): "where\.state" "planned" is not the state of a shape in sub-diagram "Inside planner" \(\w+\)\. States there: "tested"\.$/,
    )
    for (const word of ['constructor', '__proto__', 'toString']) expect(refused({ state: word }), word).toMatch(/is not the state of a shape in the diagram\. States there: /)
  })

  it('says that no shape has a state where none has, and the first twelve states of many with how many more', () => {
    const plain = applyOps(createDocument('Plain'), [{ op: 'addShape', concept: 'service' }]).doc
    const asked = [{ type: 'showOnly', where: { state: 'planned' } }]
    expect(refusal(asked, plain)).toBe('actions[0] (showOnly): "where.state" "planned" is not the state of a shape in the diagram. No shape there has a state.')
    const many = applyOps(createDocument('Many'), Array.from({ length: 15 }, (_, at) => ({ op: 'addShape', concept: 'service', state: `stage ${at}` }))).doc
    expect(refusal(asked, many)).toBe(
      `actions[0] (showOnly): "where.state" "planned" is not the state of a shape in the diagram. States there: ${Array.from({ length: 12 }, (_, at) => `"stage ${at}"`).join(', ')} and 3 more.`,
    )
  })

  it('gathers the states of a diagram once for a rule, however many words the rule holds', () => {
    const doc = drawing()
    let read = 0
    for (const node of Object.values(doc.nodes)) {
      const { state } = node
      Object.defineProperty(node, 'state', { get: () => (read++, state), enumerable: true })
    }
    const words = Array.from({ length: 200 }, (_, at) => (at % 2 === 0 ? 'planned' : 'built'))
    resolveUiActions(doc, [{ type: 'showOnly', where: { state: words } }])
    const forOneWord = read
    read = 0
    resolveUiActions(doc, [{ type: 'showOnly', where: { state: 'planned' } }])
    expect(forOneWord).toBe(read)
  })

  it.each([
    ['a word past the bound', 'x'.repeat(25), '"where.state" is too long (25 characters; the limit is 24).'],
    ['a word past the bound in a list, by its place', ['planned', 'x'.repeat(100_000)], '"where.state[1]" is too long (100000 characters; the limit is 24).'],
    ['201 words', Array.from({ length: 201 }, (_, at) => `s${at}`), '"where.state" holds 201 texts; a filter takes 200 at most.'],
    ['an empty list', [], '"where.state" must be a text or a list of texts (any of them matches), not an empty list.'],
    ['an empty word', '', '"where.state" must be a text or a list of texts (any of them matches), not "".'],
    ['a word of blanks', '  ', '"where.state" must be a text or a list of texts (any of them matches), not "  ".'],
    ['a number', 3, '"where.state" must be a text or a list of texts (any of them matches), not 3.'],
    ['a list inside a list', [['planned']], '"where.state" must be a text or a list of texts (any of them matches), not a list that holds a list.'],
    ['nothing', null, '"where.state" must not be null: leave it out.'],
  ])('refuses the state of a rule before any shape is asked: %s', (_what, state, sentence) => {
    expect(refused({ state })).toBe(`actions[0] (showOnly): ${sentence}`)
  })

  it('refuses a rule that matches no shape, and says where it looked and that the view was left', () => {
    expect(refused({ state: 'planned', family: 'Models' })).toBe(
      'actions[0] (showOnly): the rule matched no shape in the diagram, so the view was left as it is. Read the outline for the concepts and kinds that are there.',
    )
    expect(refused({ family: 'Harnesses' })).toBe(
      'actions[0] (showOnly): the rule matched no shape in the diagram, so the view was left as it is. Read the outline for the concepts and kinds that are there.',
    )
    expect(refusal([{ type: 'openDiagram', shape: 'Planner' }, { type: 'showOnly', where: { family: 'Models' } }])).toMatch(
      /^actions\[1\] \(showOnly\): the rule matched no shape in sub-diagram "Inside planner" \(\w+\), so the view was left as it is\./,
    )
  })

  it('refuses a rule that is no object, a name of the language, and what is past the bounds of a rule', () => {
    for (const where of [['Agents'], 'Agents', 7, null, true]) {
      expect(refused(where), JSON.stringify(where)).toMatch(/^actions\[0\] \(showOnly\): "where" must be a rule such as \{ "family": "Agents" \}, not /)
    }
    expect(refused(JSON.parse('{ "__proto__": { "family": "Agents" } }'))).toMatch(/"where\.__proto__" is not a field of this rule\./)
    expect(refused({ constructor: 'Agents' })).toMatch(/"where\.constructor" is not a field of this rule\./)
    expect(refused({ family: Array.from({ length: 201 }, () => 'Agents') })).toMatch(/"where\.family" holds 201 texts; a filter takes 200 at most\./)
    expect(refused({ concept: 'x'.repeat(201) })).toMatch(/"where\.concept" is too long \(201 characters; the limit is 200\)\./)
    expect(refused({ family: { family: 'Agents' } })).toMatch(/"where\.family" must be a text or a list of texts/)
  })

  it('says back no more than sixty letters of a field that somebody wrote, and nothing of a long value', () => {
    const long = refused({ ['f'.repeat(100_000)]: 'Agents' })
    expect(long.length).toBeLessThan(260)
    expect(refused({ concept: 'y'.repeat(100_000) })).not.toContain('yyyy')
  })

  it('refuses a rule that matches more shapes than a list may name, and says how many', () => {
    const many = applyOps(createDocument('Many'), Array.from({ length: 10 }, () => ({ op: 'addShape', concept: 'service' }))).doc
    const [first] = Object.values(many.nodes)
    for (let i = 0; i < 5000; i++) many.nodes[`m${i}`] = { ...first, id: `m${i}` }
    expect(refusal([{ type: 'showOnly', where: { concept: 'service' } }], many)).toBe(
      'actions[0] (showOnly): the rule matched 5010 shapes, and one action shows 5000 at most. Narrow the rule: add a field, or name a concept.',
    )
  })

  it('says what matched in one way: the count, twelve ids at the most, and how many more', () => {
    expect(matchedSaid(['n1'])).toBe('the 1 shape that matches the rule: n1')
    expect(matchedSaid(['n1', 'n2', 'n7', 'n9'])).toBe('the 4 shapes that match the rule: n1, n2, n7, n9')
    expect(matchedSaid(Array.from({ length: 30 }, (_, i) => `n${i + 1}`))).toBe('the 30 shapes that match the rule: n1, n2, n3, n4, n5, n6, n7, n8, n9, n10, n11, n12 and 18 more')
  })
})
