import { describe, expect, it } from 'vitest'
import type { ArchDocument, ScenarioStep } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { describeDocument } from './outline'
import { describeScenario } from './factoryText'
import { applyOps, createFromOps } from './ops'
import { startsAgainRefused } from './steps'
import { SHOWS_ADDS, STARTS_AGAIN_MEANS, startsAgainBy } from './stepWords'

/** Two parts that no connector joins: a ticket goes to a reviewer, and a task board feeds a second agent. */
const drawing = (): ArchDocument =>
  createFromOps('Two parts', [
    { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
    { op: 'addShape', concept: 'claude-code', label: 'Coding agent' },
    { op: 'addShape', concept: 'reviewer', label: 'On-call' },
    { op: 'addShape', concept: 'reviewer', label: 'Task board' },
    { op: 'addShape', concept: 'claude-code', label: 'Second agent' },
    { op: 'addShape', concept: 'pull-request', label: 'Merged' },
    { op: 'connect', from: 'Ticket', to: 'Coding agent' },
    { op: 'connect', from: 'Coding agent', to: 'On-call' },
    { op: 'connect', from: 'Task board', to: 'Second agent' },
    { op: 'connect', from: 'Second agent', to: 'Merged' },
  ]).doc

const NAME = 'Walk'
const part1 = [{ hop: 'Ticket -> Coding agent', say: 'A ticket comes in.' }, { hop: 'Coding agent -> On-call', say: 'On-call looks at it.' }]
const part2 = (again?: unknown) => [{ hop: 'Task board -> Second agent', say: 'The board hands a task out.', ...(again === undefined ? {} : { startsAgain: again }) }, { hop: 'Second agent -> Merged', say: 'It is merged.' }]
const set = (doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; say: string; warnings: string[] } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  return { doc: applied.doc, say: applied.results[0].say ?? '', warnings: applied.warnings }
}
const refusal = (doc: ArchDocument, fields: Record<string, unknown>): string => {
  try {
    applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  } catch (error) {
    return (error as Error).message
  }
  return 'NOT REFUSED'
}
const steps = (doc: ArchDocument): ScenarioStep[] => doc.factory?.scenarios.find((scenario) => scenario.name === NAME)?.steps ?? []
const text = (doc: ArchDocument): string => describeScenario(doc, doc.factory!.scenarios.find((scenario) => scenario.name === NAME)!)
const CANNOT = 'Scenario "Walk": Step 3 cannot happen: it starts at Task board, which the work has not reached at that point of the story. Move the step, add the step that brings the work there, or start the work again there.'

describe('setScenario: a step that says the work starts again at the shape it leaves', () => {
  it('without the field the step cannot happen, and the warning names the way and, for an agent, the operation', () => {
    const { doc, warnings } = set(drawing(), { steps: [...part1, ...part2()] })
    const story = doc.factory!.scenarios.find((scenario) => scenario.name === NAME)!
    expect(warnings.filter((warning) => warning.includes('Step 3'))).toEqual([`${CANNOT} ${startsAgainBy(story.id, story.steps[2].id)}`])
    expect(startsAgainBy('s2', 'st3')).toBe('To start the work again there: { "op": "setScenario", "scenario": "s2", "setStep": { "step": "st3", "startsAgain": true } }.')
    // Sent as it is printed, it lets the step happen.
    const sent = JSON.parse(startsAgainBy(story.id, story.steps[2].id).replace('To start the work again there: ', '').slice(0, -1)) as { op: string }
    expect(applyOps(doc, [sent]).warnings).toEqual([])
  })

  it('with the field the story has no step that cannot happen, the step keeps the field and the answer says where the work starts again', () => {
    const { doc, say, warnings } = set(drawing(), { steps: [...part1, ...part2(true)] })
    expect(warnings.filter((warning) => warning.includes('cannot happen'))).toEqual([])
    expect(steps(doc).map((step) => step.startsAgain)).toEqual([undefined, undefined, true, undefined])
    expect(say).toMatch(/^The work starts again at \S+ "Task board" \(step 3\)\.$/)
  })

  it('false and null are the same as leaving it out', () => {
    for (const off of [false, null]) {
      const { doc, say } = set(drawing(), { steps: [...part1, ...part2(off)] })
      expect(steps(doc).some((step) => 'startsAgain' in step)).toBe(false)
      expect(say).toBe('')
    }
  })

  it('a value that is not true, false or null is refused in one sentence that never repeats a long value', () => {
    expect(refusal(drawing(), { steps: [...part1, ...part2('yes')] })).toContain(`"steps[2].startsAgain" must be true (${STARTS_AGAIN_MEANS}), or false or null to take it off, not "yes".`)
    expect(refusal(drawing(), { steps: [...part1, ...part2(1)] })).toContain('or false or null to take it off, not 1.')
    expect(refusal(drawing(), { steps: [...part1, ...part2([true])] })).toContain('not a list.')
    const long = refusal(drawing(), { steps: [...part1, ...part2('x'.repeat(100_000))] })
    expect(long).toContain('"steps[2].startsAgain" must be true')
    expect(long.length).toBeLessThan(600)
  })

  it('a caption starts nothing: the field is refused there with where to put it', () => {
    expect(refusal(drawing(), { steps: [...part1, { say: 'Meanwhile.', at: 'Task board', startsAgain: true }] })).toContain(
      '"steps[2]" says "startsAgain" and travels no connector, so nothing starts: put "startsAgain" on the step that leaves the shape.',
    )
    expect(refusal(set(drawing(), { steps: part1 }).doc, { addStep: { say: 'Meanwhile.', startsAgain: true } })).toContain('"addStep" says "startsAgain" and travels no connector')
  })

  it('inside the diagram of a shape it is refused: the work starts again only at a shape of the main diagram', () => {
    expect(startsAgainRefused({ hops: [{ edge: 'e1', diagram: 'g_in' }], startsAgain: true }, 'steps[0]')).toBe(
      '"steps[0]" says "startsAgain" on a step inside the diagram of a shape: the work starts again only at a shape of the main diagram.',
    )
    expect(startsAgainRefused({ hops: [{ edge: 'e1' }], startsAgain: true }, 'steps[0]')).toBeNull()
    expect(startsAgainRefused({ hops: [], say: '' } as unknown as ScenarioStep, 'steps[0]')).toBeNull()
  })

  it('setStep lays it on one step and takes it off with null or false; addStep takes it too', () => {
    const before = set(drawing(), { steps: [...part1, ...part2()] }).doc
    const laid = set(before, { setStep: { step: 3, startsAgain: true } })
    expect(steps(laid.doc)[2].startsAgain).toBe(true)
    expect(laid.warnings.filter((warning) => warning.includes('cannot happen'))).toEqual([])
    expect(laid.say).toContain('has its start of the work again as given')
    expect(laid.say).toMatch(/The work starts again at \S+ "Task board" \(step 3\)\./)
    // What is not given stays, and the sentence names it among what the step keeps.
    const reworded = set(laid.doc, { setStep: { step: 3, say: 'The board hands out a task.' } })
    expect(steps(reworded.doc)[2].startsAgain).toBe(true)
    expect(reworded.say).toContain('shown shapes and start of the work again are unchanged.')
    expect(reworded.say).not.toContain('The work starts again at')
    for (const off of [null, false]) {
      const taken = set(laid.doc, { setStep: { step: 3, startsAgain: off } })
      expect('startsAgain' in steps(taken.doc)[2]).toBe(false)
      expect(taken.warnings.filter((warning) => warning.includes('Step 3 cannot happen'))).toHaveLength(1)
    }
    const added = set(set(drawing(), { steps: part1 }).doc, { addStep: { hop: 'Task board -> Second agent', say: 'A task.', startsAgain: true } })
    expect(steps(added.doc)[2].startsAgain).toBe(true)
    expect(added.say).toMatch(/The work starts again at \S+ "Task board" \(step 3\)\.$/)
  })

  it('a step that never had the field is told by setStep as before, to the letter', () => {
    const before = set(drawing(), { steps: [...part1, ...part2()] }).doc
    expect(set(before, { setStep: { step: 1, say: 'A ticket.' } }).say).toContain('. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged. Steps now:')
  })

  it('setStep that takes the connectors off a step that starts again is refused; rewording a step keeps it', () => {
    const laid = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    expect(refusal(laid, { setStep: { step: 3, hops: [] } })).toContain('"setStep" says "startsAgain" and travels no connector')
  })

  it('goes on a step of one hop and no other: a step of several hops refuses it in one sentence, in steps, addStep and setStep, and nothing is written', () => {
    const two = { hops: ['Task board -> Second agent', 'Second agent -> Merged'], say: 'Both at once.' }
    const why = (field: string, hops: number): string =>
      `"${field}" says "startsAgain" on a step of ${hops} hops, and the work starts again at one shape and leaves it by one connector: make it a step of its own, with the one connector that leaves the shape where the work starts again.`
    const none = drawing()
    expect(refusal(none, { steps: [...part1, { ...two, startsAgain: true }] })).toContain(why('steps[2]', 2))
    const walk = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    const before = JSON.stringify(walk)
    expect(refusal(walk, { addStep: { ...two, startsAgain: true } })).toContain(why('addStep', 2))
    // A step that says it takes no second hop, and a step of two hops does not take the field.
    expect(refusal(walk, { setStep: { step: 3, hops: two.hops } })).toContain(why('setStep', 2))
    expect(refusal(walk, { setStep: { step: 3, ...two, startsAgain: true } })).toContain(why('setStep', 2))
    const joined = set(drawing(), { steps: [...part1, two] }).doc
    expect(refusal(joined, { setStep: { step: 3, startsAgain: true } })).toContain(why('setStep', 2))
    expect(JSON.stringify(walk)).toBe(before)
    // With the field taken off in the same operation the step takes its second hop.
    const taken = set(walk, { setStep: { step: 3, hops: two.hops, startsAgain: null } }).doc
    expect(steps(taken)[2].hops).toHaveLength(2)
    expect('startsAgain' in steps(taken)[2]).toBe(false)
    expect(steps(set(drawing(), { steps: [...part1, { ...two, startsAgain: false }] }).doc)[2].hops).toHaveLength(2)
  })

  it('a story of 399 steps of 100 hops that say it is refused at its first such step, and the document is as it was', () => {
    const wide = createFromOps('Wide', [
      { op: 'addShape', concept: 'new-ticket', label: 'Ticket' },
      { op: 'addShape', concept: 'reviewer', label: 'Hub' },
      ...Array.from({ length: 100 }, (_, i) => ({ op: 'addShape', concept: 'reviewer', label: `Desk ${i}` })),
      { op: 'connect', from: 'Ticket', to: 'Hub' },
      ...Array.from({ length: 100 }, (_, i) => ({ op: 'connect', from: 'Hub', to: `Desk ${i}` })),
    ]).doc
    const split = Array.from({ length: 100 }, (_, i) => `Hub -> Desk ${i}`)
    const before = JSON.stringify(wide)
    const from = performance.now()
    const said = refusal(wide, { steps: ['Ticket -> Hub', ...Array.from({ length: 399 }, () => ({ hops: split, say: 'All desks.', startsAgain: true }))] })
    expect(said).toContain('"steps[1]" says "startsAgain" on a step of 100 hops, and the work starts again at one shape')
    expect(JSON.stringify(wide)).toBe(before)
    // Read and refused: no run of the story is made. A second on a busy machine is room enough.
    expect(performance.now() - from).toBeLessThan(1000)
  })

  it('a step that loses its last connector no longer says it: what removeConnector and removeShape leave is read again with no sentence and written as it was', () => {
    const laid = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    for (const op of [{ op: 'removeConnector', connector: { from: 'Task board', to: 'Second agent' } }, { op: 'removeShape', shape: 'Task board' }]) {
      const { doc } = applyOps(laid, [op])
      expect(steps(doc)[2]).toMatchObject({ hops: [], say: 'The board hands a task out.' })
      expect('startsAgain' in steps(doc)[2]).toBe(false)
      const text = serializeDocument(doc)
      const read = parseDocument(text)
      expect(read.warnings).toEqual([])
      expect(read.repairs).toBe(0)
      expect(serializeDocument(read.doc)).toBe(text)
    }
    // A step that keeps its connector keeps the field.
    const other = applyOps(laid, [{ op: 'removeConnector', connector: { from: 'Coding agent', to: 'On-call' } }]).doc
    expect(steps(other).map((step) => [step.hops.length, step.startsAgain])).toEqual([[1, undefined], [0, undefined], [1, true], [1, undefined]])
  })

  it('a step whose connector goes inside a shape no longer says it: what wrapShapes leaves is read again with no sentence and written as it was', () => {
    const laid = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    const { doc } = applyOps(laid, [{ op: 'wrapShapes', shapes: ['Task board', 'Second agent'], label: 'Team' }])
    expect(steps(doc)[2].hops).toHaveLength(1)
    expect(steps(doc)[2].hops[0].diagram).toBeDefined()
    expect('startsAgain' in steps(doc)[2]).toBe(false)
    const text = serializeDocument(doc)
    const read = parseDocument(text)
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(serializeDocument(read.doc)).toBe(text)
    // Shapes wrapped elsewhere leave the step and its field as they were.
    const other = applyOps(laid, [{ op: 'wrapShapes', shapes: ['Ticket', 'Coding agent'], label: 'Front' }]).doc
    expect(steps(other)[2]).toEqual(steps(laid)[2])
  })

  it('more than six such steps are named six and counted', () => {
    const many = Array.from({ length: 8 }, () => ({ hop: 'Task board -> Second agent', startsAgain: true, say: 'Again.' }))
    expect(set(drawing(), { steps: many }).say).toMatch(/\(step 6\), and at 2 more steps\.$/)
  })
})

describe('the text of a scenario and the outline', () => {
  it('say of each such step where the work starts again; a step without the field reads as before', () => {
    const doc = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    const lines = text(doc).split('\n')
    expect(lines.find((line) => line.trim().startsWith('3.'))).toMatch(/^\s+3\. the work starts again at (\S+) "Task board"; \1 "Task board" -> \S+ "Second agent" \(\S+\): The board hands a task out\.$/)
    expect(lines.find((line) => line.trim().startsWith('2.'))).toMatch(/^\s+2\. \S+ "Coding agent" -> \S+ "On-call" \(\S+\): On-call looks at it\.$/)
    expect(describeDocument(doc)).toMatch(/3\. the work starts again at \S+ "Task board"; /)
    expect(text(doc)).not.toContain('Cannot happen')
  })

  it('under a step that cannot happen because the work is elsewhere, an agent reads the operation', () => {
    const doc = set(drawing(), { steps: [...part1, ...part2()] }).doc
    expect(text(doc)).toContain(`    - Step 3 starts at Task board, but the work is at Coding agent then.\n`)
    expect(text(doc)).toContain('To start the work again there: { "op": "setScenario"')
  })

  it('say once what "shows" does, under a scenario that has a step with "shows", and nowhere else', () => {
    expect(SHOWS_ADDS.split(/\s+/).length).toBeLessThanOrEqual(60)
    const plain = set(drawing(), { steps: [...part1, ...part2(true)] }).doc
    expect(text(plain)).not.toContain(SHOWS_ADDS)
    expect(describeDocument(plain)).not.toContain(SHOWS_ADDS)
    const shown = set(drawing(), { steps: [{ ...part1[0], shows: ['Ticket', 'Coding agent'] }, { ...part1[1], shows: ['On-call'] }] }).doc
    expect(text(shown).split(SHOWS_ADDS)).toHaveLength(2)
    expect(describeDocument(shown).split(SHOWS_ADDS)).toHaveLength(2)
  })
})
