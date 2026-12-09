import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { insertSteps, moveStep, noteStep } from '../factory/story/path'
import type { ArchDocument, RunSummary, Scenario, ScenarioStep } from '../model/types'
import { useDoc } from '../store/docStore'
import { describeScenario } from './factoryText'
import { applyOps, createFromOps } from './ops'
import type { SetScenarioOp } from './ops'

/*
 * ONE step of a story added, changed, moved or removed and ONE what-if taken away, as fields of `setScenario`
 * (src/api/steps.ts): which step a number or an id means, every refusal with its sentence, what is told back,
 * and that nothing the operation did not name is written. On the ticket line of the agent skill (six steps, one
 * row each) and on the same story with a step that is told with the one before it, where a step's number and
 * the row of the person's list part.
 */

const example = (file: string): unknown[] & Record<string, unknown> => JSON.parse(readFileSync(new URL(`../../skills/superglass/examples/${file}`, import.meta.url), 'utf8'))
const NAME = 'Ticket to merged pull request'

/** The ticket line with its story of six steps, st1 to st6. */
const ticketLine = (): ArchDocument => applyOps(createFromOps('Ticket line', example('ticket-line.ops.json')).doc, [{ ...example('ticket-line.scenario.json'), op: 'setScenario', scenario: NAME }]).doc

type Fields = Omit<SetScenarioOp, 'op' | 'scenario'>
const set = (doc: ArchDocument, fields: Fields, scenario = NAME): { doc: ArchDocument; say: string; warnings: string[] } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario, ...fields }])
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
const story = (doc: ArchDocument): Scenario => doc.factory?.scenarios.find((scenario) => scenario.name === NAME) as Scenario
const steps = (doc: ArchDocument): ScenarioStep[] => story(doc).steps
const ids = (doc: ArchDocument): string => steps(doc).map((step) => step.id).join(' ')

/** The ticket line with the caption taken off step 4: st4 is told with st3, so rows and numbers part from there. */
const folded = (): ArchDocument => set(ticketLine(), { setStep: { step: 4, say: '' } }).doc

describe('addStep: one step added, the others left alone', () => {
  it('adds after a number and tells the step, its place, its id and the ids of all', () => {
    const before = ticketLine()
    const { doc, say } = set(before, { addStep: { say: 'The reviewer reads the diff', at: 'Reviewer', after: 5 } })
    expect(ids(doc)).toBe('st1 st2 st3 st4 st5 st7 st6')
    expect(say).toBe('Step 6 of 7 (st7) added after “CI is green: a reviewer gets the pull request.”: “The reviewer reads the diff”, at Reviewer. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7, 7 st6.')
    // No step the operation did not name was written.
    expect(steps(doc).filter((step) => step.id !== 'st7')).toEqual(steps(before))
  })

  it('adds after the last when "after" is absent, first with 0, and after an id', () => {
    expect(ids(set(ticketLine(), { addStep: { say: 'Done.' } }).doc)).toBe('st1 st2 st3 st4 st5 st6 st7')
    const first = set(ticketLine(), { addStep: { say: 'A ticket comes in.', at: 'Ticket', after: 0 } })
    expect(ids(first.doc)).toBe('st7 st1 st2 st3 st4 st5 st6')
    expect(first.say).toContain('Step 1 of 7 (st7) added first: “A ticket comes in.”, at Ticket.')
    expect(ids(set(ticketLine(), { addStep: { say: 'CI starts.', after: 'st1' } }).doc)).toBe('st1 st7 st2 st3 st4 st5 st6')
  })

  it('writes what "Add a step" in the app writes for the same words and place, but for the id', () => {
    const before = ticketLine()
    const reviewer = Object.values(before.nodes).find((node) => node.label === 'Reviewer')
    const byHand = insertSteps(story(before), 4, [noteStep({ node: reviewer?.id ?? '' }, 'The reviewer reads the diff')])
    const byAgent = steps(set(before, { addStep: { say: 'The reviewer reads the diff', at: 'Reviewer', after: 5 } }).doc)
    const withoutId = ({ id: _id, ...rest }: ScenarioStep): Omit<ScenarioStep, 'id'> => rest
    expect(byAgent.map(withoutId)).toEqual(byHand.steps.map(withoutId))
    expect(byAgent[5].id).toBe('st7')
  })

  it('tells both the connector a new step travels and the shape it points at', () => {
    const { doc, say } = set(ticketLine(), { addStep: { say: 'The reviewer gets it.', at: 'Reviewer', hop: 'CI -> Reviewer' } })
    expect(steps(doc)[6].at).toBeDefined()
    expect(steps(doc)[6].hops).toHaveLength(1)
    expect(say).toContain('“The reviewer gets it.”, along CI to Reviewer, at Reviewer.')
  })

  it('takes a text alone as a hop, as "steps" does', () => {
    const { doc, say } = set(ticketLine(), { addStep: 'Reviewer -> Merged' })
    expect(steps(doc)[6]).toEqual({ id: 'st7', hops: steps(doc)[5].hops, say: '' })
    expect(say).toContain("Step 7 of 7 (st7, told on row 6 of the person's list with the step before it) added after “The reviewer approves, and it is merged.”: Reviewer to Merged, with no caption.")
  })

  it('keeps the id given, and refuses one that is taken', () => {
    expect(ids(set(ticketLine(), { addStep: { say: 'Done.', id: 'end' } }).doc)).toBe('st1 st2 st3 st4 st5 st6 end')
    expect(refusal(ticketLine(), { addStep: { say: 'Done.', id: 'st2' } })).toContain('"addStep.id" "st2" is the id of a step of this scenario: step ids are unique within a scenario.')
  })

  it('refuses a hop that is no connector of the drawing by the check "steps" runs, naming its own field', () => {
    const said = refusal(ticketLine(), { addStep: { hop: 'Nope -> CI' } })
    const whole = refusal(ticketLine(), { steps: [{ hop: 'Nope -> CI' }] })
    expect(said).toContain('"addStep.hop.from" "Nope" is not the id or the label of a shape in the diagram.')
    expect(said).toBe(whole.replace('"steps[0].hop.from"', '"addStep.hop.from"'))
  })

  it('makes a scenario that is not there, and copies a built-in one into the document first and says so', () => {
    const made = set(ticketLine(), { addStep: { say: 'It begins.' } }, 'A new one')
    expect(made.say).toBe('Step 1 of 1 (st1) added as the first step: “It begins.”. Steps now: 1 st1.')
    const copied = set(ticketLine(), { addStep: { say: 'The day begins.' } }, 'builtin:day')
    expect(copied.say).toMatch(/^“A working day” is built in: it was copied into this diagram first, as s\d+\. Step 1 of 1 \(st1\) added as the first step/)
    expect(copied.doc.factory?.scenarios.map((scenario) => scenario.name)).toEqual([NAME, 'A working day'])
  })
})

describe('setStep: only the fields given are replaced', () => {
  /** Step 3 with notes, a camera and shown shapes, as a person sets them in the app. */
  const dressed = (): ArchDocument => {
    const doc = structuredClone(ticketLine())
    Object.assign(steps(doc)[2], { title: 'CI goes red', notes: 'Say why it fails.', shot: 'whole', shows: [{ node: Object.keys(doc.nodes)[2] }] })
    return doc
  }

  it('changes the words alone: the rest of that step and every other step are as they were', () => {
    const before = dressed()
    const { doc, say } = set(before, { setStep: { step: 'st3', say: 'CI fails on a flaky test.' } })
    expect(steps(doc)[2]).toEqual({ ...steps(before)[2], say: 'CI fails on a flaky test.' })
    expect(steps(doc).filter((_, index) => index !== 2)).toEqual(steps(before).filter((_, index) => index !== 2))
    expect(say).toBe('Step 3 (st3) now says: “CI fails on a flaky test.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st6.')
  })

  it('takes a field off when it is given as null', () => {
    const { doc, say } = set(dressed(), { setStep: { step: 3, notes: null, title: null } as unknown as Fields['setStep'] })
    expect(steps(doc)[2].notes).toBeUndefined()
    expect(steps(doc)[2].title).toBeUndefined()
    expect(steps(doc)[2].shot).toBe('whole')
    expect(say).toContain('Step 3 (st3) has its title and notes as given. Its connectors, shape pointed at, camera and shown shapes are unchanged.')
  })

  it('replaces the hop, read by the check "steps" runs', () => {
    const { doc } = set(ticketLine(), { setStep: { step: 6, hop: 'Coding agent -> CI' } })
    expect(steps(doc)[5].hops).toEqual(steps(doc)[1].hops)
    expect(steps(doc)[5].say).toBe('The reviewer approves, and it is merged.')
    expect(refusal(ticketLine(), { setStep: { step: 6, hop: 'Nope -> CI' } })).toContain('"setStep.hop.from" "Nope" is not the id or the label of a shape')
  })

  it('rewords a step whose connector is gone: the connectors a step keeps are not read again', () => {
    const before = structuredClone(ticketLine())
    steps(before)[1].hops = [{ edge: 'gone' }]
    const { doc } = set(before, { setStep: { step: 2, say: 'CI runs.' } })
    expect(steps(doc)[1]).toEqual({ id: 'st2', hops: [{ edge: 'gone' }], say: 'CI runs.' })
    // And its caption can be taken off, though the check wants a hop or a caption of every step it reads.
    expect(steps(set(before, { setStep: { step: 2, say: '' } }).doc)[1]).toEqual({ id: 'st2', hops: [{ edge: 'gone' }], say: '' })
    expect(steps(set(before, { setStep: { step: 2, say: null } as unknown as Fields['setStep'] }).doc)[1].say).toBe('')
    // What is read beside a caption taken off is kept as read, and nothing stands in the stored step for the caption.
    expect(steps(set(before, { setStep: { step: 2, say: '', notes: 'Say nothing here.' } }).doc)[1]).toEqual({ id: 'st2', hops: [{ edge: 'gone' }], say: '', notes: 'Say nothing here.' })
    // A caption that is no text is refused by the check itself, also on a step that keeps its connectors.
    expect(refusal(before, { setStep: { step: 2, say: ['CI runs.'] } })).toContain('"setStep.say" must be text, not a list.')
  })

  it('refuses a step left with neither a hop nor a caption, in the words of "steps"', () => {
    const noted = set(ticketLine(), { addStep: { say: 'A note.' } }).doc
    expect(refusal(noted, { setStep: { step: 7, say: '' } })).toContain('"setStep" has neither a hop nor anything to say')
  })

  it('moves a step: the stored step itself, as moveStep repeated moves it', () => {
    const before = ticketLine()
    const { doc, say } = set(before, { setStep: { step: 6, after: 2 } })
    expect(ids(doc)).toBe('st1 st2 st6 st3 st4 st5')
    expect(say).toContain('Step 6 (st6) is step 3 now. Steps now: 1 st1, 2 st2, 3 st6, 4 st3, 5 st4, 6 st5.')
    let byHand = story(before)
    for (let times = 0; times < 3; times++) byHand = moveStep(byHand, 'st6', -1)
    expect(steps(doc)).toEqual(byHand.steps)
    expect(ids(set(before, { setStep: { step: 3, after: 5 } }).doc)).toBe('st1 st2 st4 st5 st3 st6')
    expect(ids(set(before, { setStep: { step: 3, after: 0 } }).doc)).toBe('st3 st1 st2 st4 st5 st6')
  })

  it('leaves the document as it was when a step is moved onto its own place', () => {
    const before = ticketLine()
    const { doc, say } = set(before, { setStep: { step: 3, after: 2 } })
    expect(doc).toEqual(before)
    expect(say).toContain('Step 3 (st3) already stands there: nothing moved.')
  })

  it('changes and moves in one: told in the numbers after the change', () => {
    const { doc, say } = set(ticketLine(), { setStep: { step: 'st5', say: 'Green at last.', after: 'st1' } })
    expect(ids(doc)).toBe('st1 st5 st2 st3 st4 st6')
    expect(say).toContain('Step 2 (st5) now says: “Green at last.”.')
    expect(say).toContain('Step 5 (st5) is step 2 now.')
  })
})

describe('removeSteps: all found, or none removed', () => {
  it('removes one and says what went and how many are left', () => {
    const { doc, say } = set(ticketLine(), { removeSteps: ['st6'] })
    expect(ids(doc)).toBe('st1 st2 st3 st4 st5')
    expect(say).toBe('Removed step 6 (st6): “The reviewer approves, and it is merged.”, along Reviewer to Merged. 5 steps are left. Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5.')
  })

  it('removes several, by number and by id, the numbers meaning the story as it was', () => {
    expect(ids(set(ticketLine(), { removeSteps: [1, 'st3', 2] }).doc)).toBe('st4 st5 st6')
  })

  it('removes all: a scenario with no story is left, as the app leaves it', () => {
    const { doc, say } = set(ticketLine(), { removeSteps: [1, 2, 3, 4, 5, 6] })
    expect(steps(doc)).toEqual([])
    expect(say).toContain('No steps are left: the work finds its own way by the rules of the shapes.')
    expect(say).not.toContain('Steps now')
  })

  it('removes nothing when one of them is not there, and names the count and the ids', () => {
    const before = ticketLine()
    expect(refusal(before, { removeSteps: ['st2', 15] })).toBe(
      'ops[0] (setScenario): "removeSteps[1]" 15: This scenario has 6 steps (st1, st2, st3, st4, st5, st6): there is no step 15. A step is named by its number (1 the first, as the scenario\'s text numbers them) or by its id.',
    )
    expect(refusal(before, { removeSteps: ['st9'] })).toContain('there is no step with the id "st9".')
    expect(refusal(before, { removeSteps: [0] })).toContain('there is no step 0.')
  })

  it('says what was told with a row\'s head that went, and where it is told now', () => {
    const { doc, say } = set(folded(), { removeSteps: ['st3'] })
    expect(ids(doc)).toBe('st1 st2 st4 st5 st6')
    expect(say).toContain('Removed step 3 (st3): “CI is red: the change goes back to the agent.”, along CI to Coding agent. st4, which was told with st3, is now told with step 2. 5 steps are left.')
  })
})

describe('the two numberings', () => {
  it('gives the row of the person\'s list beside a step\'s number wherever the two differ', () => {
    const { say } = set(folded(), { setStep: { step: 5, say: 'Green.' } })
    expect(say).toContain("Step 5 (st5, row 4 of the person's list) now says: “Green.”.")
    expect(say).toContain('Steps now: 1 st1, 2 st2, 3 st3, 4 st4 (on row 3), 5 st5 (row 4), 6 st6 (row 5).')
    expect(say).toContain("A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })

  it('counts rows as the scenario\'s own text indents them', () => {
    const doc = folded()
    // st4 has a hop and no caption: the text indents it under st3, and that is what makes it "on row 3".
    const lines = describeScenario(doc, story(doc)).split('\n')
    expect(lines.filter((line) => /^ {4}\d+\. /.test(line))).toHaveLength(5)
    expect(lines.find((line) => line.startsWith('       4. '))).toBeDefined()
    expect(set(doc, { setStep: { step: 6, notes: 'x' } }).say).toContain('3 st3, 4 st4 (on row 3), 5 st5 (row 4)')
  })

  it('says no row where every step has its own', () => {
    expect(set(ticketLine(), { setStep: { step: 5, say: 'Green.' } }).say).not.toContain('row')
  })
})

describe('the three together, and what does not go together', () => {
  it('removes, then changes, then adds, every number meaning the story as it was', () => {
    const { doc, say } = set(ticketLine(), { addStep: { say: 'Done.', after: 5 }, setStep: { step: 2, notes: 'Slow today.' }, removeSteps: [6] })
    expect(ids(doc)).toBe('st1 st2 st3 st4 st5 st7')
    expect(steps(doc)[1].notes).toBe('Slow today.')
    expect(say).toBe(
      'Removed step 6 (st6): “The reviewer approves, and it is merged.”, along Reviewer to Merged. 5 steps are left. ' +
        'Step 2 (st2) has its notes as given. Its connectors, title, shape pointed at, camera and shown shapes are unchanged. ' +
        'Step 6 of 6 (st7) added after “CI is green: a reviewer gets the pull request.”: “Done.”. ' +
        'Steps now: 1 st1, 2 st2, 3 st3, 4 st4, 5 st5, 6 st7.',
    )
  })

  it('refuses a step that is both removed and named again in the same operation', () => {
    expect(refusal(ticketLine(), { removeSteps: [3], setStep: { step: 3, say: 'x' } })).toContain('"setStep.step" names st3, which this same operation removes')
    expect(refusal(ticketLine(), { removeSteps: [3], addStep: { say: 'x', after: 3 } })).toContain('"addStep.after" names st3, which this same operation removes')
  })

  it('refuses each beside the whole list, in the words "addWhatIf" is refused in beside "whatIfs"', () => {
    const whole = { steps: [{ hop: 'Ticket -> Coding agent' }] }
    expect(refusal(ticketLine(), { ...whole, addStep: { say: 'x' } })).toContain('"addStep" adds one step and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.')
    expect(refusal(ticketLine(), { ...whole, setStep: { step: 1, say: 'x' } })).toContain('"setStep" changes one step and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.')
    expect(refusal(ticketLine(), { ...whole, removeSteps: [1] })).toContain('"removeSteps" takes steps away and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.')
    expect(refusal(ticketLine(), { whatIfs: [], removeWhatIf: 'x' })).toContain('"removeWhatIf" takes one what-if away and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.')
  })

  it('refuses what is no step, a step after itself, a change that says nothing and more than fifty removals', () => {
    expect(refusal(ticketLine(), { setStep: { say: 'x' } })).toContain('"setStep" must name one step and the fields to replace')
    expect(refusal(ticketLine(), { setStep: { step: 2 } })).toContain('"setStep" names st2 and says nothing to change')
    expect(refusal(ticketLine(), { setStep: { step: 2, after: 'st2' } })).toContain('"setStep.after" names the step itself (st2)')
    expect(refusal(ticketLine(), { setStep: { step: true, say: 'x' } })).toContain('"setStep.step" must be a step: its number (1 the first) or its id ("st4"), not true.')
    expect(refusal(ticketLine(), { removeSteps: Array.from({ length: 51 }, () => 1) })).toContain('"removeSteps" names 51 steps; one operation takes 50 away at most.')
    expect(refusal(ticketLine(), { addStep: 7 })).toContain('"addStep" must be one step')
  })

  it('names the four fields where an unknown field is refused', () => {
    const said = refusal(ticketLine(), { addSteps: [] })
    for (const field of ['"addStep"', '"setStep"', '"removeSteps"', '"removeWhatIf"']) expect(said).toContain(field)
  })

  it('says among the warnings what cannot happen in the story as the operation leaves it', () => {
    expect(set(ticketLine(), { setStep: { step: 6, after: 2 } }).warnings.join('\n')).toContain(`Scenario "${NAME}": Step 3`)
  })
})

describe('what a file may not hold', () => {
  it('refuses a step added or changed that would take the document past 200,000 hops in all, with the count', () => {
    // The ticket line's own story and five long ones hold 200,000 hops between them: the last long step is as much shorter as the ticket line's story is long.
    const own = steps(ticketLine()).reduce((sum, step) => sum + step.hops.length, 0)
    const long = (hops: number): Array<{ hops: Array<{ edge: string }> }> => Array.from({ length: 400 }, (_, index) => ({ hops: Array.from({ length: index === 399 ? hops : 100 }, () => ({ edge: 'e1' })) }))
    const full = applyOps(ticketLine(), Array.from({ length: 5 }, (_, i) => ({ op: 'setScenario' as const, scenario: `Long ${i + 1}`, steps: long(i === 4 ? 100 - own : 100) }))).doc
    expect(full.factory?.scenarios.reduce((sum, scenario) => sum + scenario.steps.reduce((hops, step) => hops + step.hops.length, 0), 0)).toBe(200_000)

    expect(refusal(full, { addStep: 'Reviewer -> Merged' })).toContain(`"addStep" would bring the scenarios of this document to 200,001 hops in all (${own + 1} of them in "${NAME}" (s1)); a document holds 200,000 at most`)
    // A step that travels nothing more is still taken, and so is a rewording; a hop given to a step that had none is one too many.
    const noted = set(full, { addStep: { say: 'A note.' } }).doc
    expect(ids(set(noted, { setStep: { step: 1, say: 'Reworded.' } }).doc)).toBe('st1 st2 st3 st4 st5 st6 st7')
    expect(refusal(noted, { setStep: { step: 'st7', hop: 'Reviewer -> Merged' } })).toContain(`"setStep" would bring the scenarios of this document to 200,001 hops in all (${own + 1} of them in "${NAME}" (s1)); a document holds 200,000 at most`)
    expect(steps(noted)).toHaveLength(7)
  })
})

describe('removeWhatIf: one what-if taken away, the others and every kept run left alone', () => {
  const withWhatIfs = (): ArchDocument => {
    const doc = structuredClone(
      set(ticketLine(), {
        whatIfs: [
          { name: 'A second reviewer', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] },
          { name: 'Faster CI', changes: [{ shape: 'CI', set: { workers: 4 } }] },
          { name: 'Three agents', changes: [{ shape: 'Coding agent', set: { workers: 3 } }] },
        ],
      }).doc,
    )
    const first = story(doc).whatIfs?.[0]
    // A run kept with the first what-if, as a run's "keep" writes one.
    if (doc.factory && first) doc.factory.kept = [{ id: 'k1', name: 'With two', scenarioId: story(doc).id, scenarioName: NAME, whatIf: { id: first.id, name: first.name } } as unknown as RunSummary]
    return doc
  }

  it('removes one by its name and says how many are left', () => {
    const before = withWhatIfs()
    const { doc, say } = set(before, { removeWhatIf: 'a second  REVIEWER' })
    expect(story(doc).whatIfs).toEqual(story(before).whatIfs?.slice(1))
    expect(say).toBe('Removed the what-if “A second reviewer”. 2 what-ifs are left.')
    // The run kept under that what-if's name stays, and so does the story.
    expect(doc.factory?.kept).toEqual(before.factory?.kept)
    expect(steps(doc)).toEqual(steps(before))
  })

  it('writes what "Delete the what-if" in the app writes', () => {
    const before = withWhatIfs()
    const whatIf = story(before).whatIfs?.[1]
    useDoc.getState().setDocument(structuredClone(before))
    useDoc.getState().removeWhatIf(story(before).id, whatIf?.id ?? '')
    const inApp = useDoc.getState().doc.factory
    expect(set(before, { removeWhatIf: whatIf?.id }).doc.factory).toEqual(inApp)
  })

  it('removes a list, and the last one leaves a scenario with no list of what-ifs', () => {
    const { doc, say } = set(withWhatIfs(), { removeWhatIf: ['Faster CI', 'A second reviewer', 'Three agents'] })
    expect(story(doc).whatIfs).toBeUndefined()
    expect(say).toBe('Removed the what-ifs “Faster CI”, “A second reviewer” and “Three agents”. No what-ifs are left.')
  })

  it('removes nothing when one of them is not there, and names the ones that are', () => {
    const before = withWhatIfs()
    const said = refusal(before, { removeWhatIf: ['Faster CI', 'A third reviewer'] })
    expect(said).toContain('"removeWhatIf" "A third reviewer" is not the id or the name of a what-if of "Ticket to merged pull request"')
    expect(said).toContain('Its what-ifs: "A second reviewer" (')
    expect(said).toContain('Nothing was removed.')
    expect(refusal(ticketLine(), { removeWhatIf: 'Faster CI' })).toContain('It has no what-ifs. Nothing was removed.')
  })

  it('goes before "addWhatIf" in one operation: one taken away, one added', () => {
    const { doc } = set(withWhatIfs(), { removeWhatIf: 'Faster CI', addWhatIf: { name: 'Faster CI', changes: [{ shape: 'CI', set: { workers: 8 } }] } })
    expect(story(doc).whatIfs?.map((one) => one.name)).toEqual(['A second reviewer', 'Three agents', 'Faster CI'])
    expect(story(doc).whatIfs?.[2].by).toBe('agent')
  })
})
