import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CaseSummary } from '../factory/engine'
import { readFactory, readRun, simulate } from '../factory/engine'
import { lineWithReviewer } from '../factory/engine/testcases'
import { factoryDoc, scenario as scenarioOf } from '../factory/engine/testkit'
import { LENSES } from '../factory/lenses'
import { noLoadByAction } from '../factory/whileQuiet'
import { FREE_ITS_PLACE } from '../factory/words'
import { saysNoWork } from '../model/saysNoWork'
import type { ArchDocument, Scenario } from '../model/types'
import { describeView, FACTORY_LENS_IDS, FACTORY_VIEW_IDS, FOLLOW_ORDERS, readFollow, readViewState, resolveUiActions, UiActionError, workToFollow } from './view'

/**
 * The two actions of the AI factory interface as the server reads them, and what a tab reports, in words
 * (docs/design/ai-factory-spec.md, 12.3): every field accepted and refused, with what is there; an action
 * written against the tools as built unchanged; the piece of work a `follow` names; the seven things a tab
 * says of its stage.
 */

/** "A line with a reviewer" (the engine's fixture), with a diagram inside the agent and three scenarios. */
function reference(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors, {
    inside: { shapes: [{ id: 'plan', label: 'Plan' }, { id: 'write', label: 'Write the change' }], connectors: [{ id: 'planToWrite', from: 'plan', to: 'write' }] },
    lost: { shapes: [{ id: 'orphan', label: 'Nobody opens this' }], connectors: [] },
    twin: { shapes: [{ id: 'plan2', label: 'Plan' }], connectors: [] },
  })
  doc.nodes.agent.explodesTo = 'inside'
  doc.nodes.model.explodesTo = 'twin'
  const close: Scenario = scenarioOf({
    id: 's_close',
    name: 'Month-end close',
    starts: [{ at: { node: 'tickets' }, when: 0, count: 6, label: 'Acme, March close' }],
    whatIfs: [
      { id: 'w_second', name: 'A second reviewer', changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] },
      { id: 'w_double', name: 'Twice the work', changes: [] },
    ],
  })
  const one: Scenario = scenarioOf({ id: 's_one', name: 'One ticket' })
  const twins: Scenario = scenarioOf({
    id: 's_twins',
    name: 'Twins',
    load: 'stream',
    whatIfs: [
      { id: 'w_a', name: 'Faster', changes: [] },
      { id: 'w_b', name: 'faster', changes: [] },
    ],
  })
  doc.factory = { scenarios: [close, one, twins], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

/** The same line with nothing inside a shape, for a run. */
function plain(): ArchDocument {
  const spec = lineWithReviewer()
  const doc = factoryDoc(spec.shapes, spec.connectors)
  doc.factory = { scenarios: [reference().factory!.scenarios[0]], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
  return doc
}

function refused(doc: ArchDocument, action: unknown, options?: Parameters<typeof resolveUiActions>[2]): string {
  try {
    resolveUiActions(doc, action, options)
  } catch (error) {
    expect(error).toBeInstanceOf(UiActionError)
    return (error as Error).message
  }
  throw new Error('not refused')
}

describe('the factory action, as the server reads it', () => {
  it('takes the part, the what-if, the lens and presenting beside the interface, the view and the scenario', () => {
    const doc = reference()
    expect(
      resolveUiActions(doc, { type: 'factory', mode: 'factory', view: 'simulate', scenario: 'month-end close', part: 'load', whatIf: 'a second  reviewer', lens: 'memory', present: true }),
    ).toEqual([{ type: 'factory', mode: 'factory', view: 'simulate', scenario: 's_close', part: 'load', whatIf: 'w_second', lens: 'memory', present: true }])
    // each of the new fields is enough by itself
    expect(resolveUiActions(doc, { type: 'factory', part: 'lead' })).toEqual([{ type: 'factory', part: 'lead' }])
    expect(resolveUiActions(doc, { type: 'factory', whatIf: null })).toEqual([{ type: 'factory', whatIf: null }])
    expect(resolveUiActions(doc, { type: 'factory', present: false })).toEqual([{ type: 'factory', present: false }])
    for (const lens of FACTORY_LENS_IDS) expect(resolveUiActions(doc, { type: 'factory', lens })).toEqual([{ type: 'factory', lens }])
  })

  it('sends a what-if on by its id, named by its name or its id; none is null, also written "none"', () => {
    const doc = reference()
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'Twice the work' })).toEqual([{ type: 'factory', whatIf: 'w_double' }])
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'w_second' })).toEqual([{ type: 'factory', whatIf: 'w_second' }])
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'None' })).toEqual([{ type: 'factory', whatIf: null }])
  })

  it('finds a what-if the app has renamed by the name it had before, however it is typed; a what-if that still has that name comes first', () => {
    const doc = reference()
    const close = doc.factory!.scenarios[0]
    close.whatIfs = [...(close.whatIfs ?? []), { id: 'w_frees', name: FREE_ITS_PLACE, changes: [] }]
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'Let go while it waits' })).toEqual([{ type: 'factory', whatIf: 'w_frees' }])
    expect(resolveUiActions(doc, { type: 'factory', whatIf: '  LET go   while it waits ' })).toEqual([{ type: 'factory', whatIf: 'w_frees' }])
    // A drawing saved before the names changed keeps the name its what-if had: that one is meant then.
    close.whatIfs = [...close.whatIfs, { id: 'w_kept', name: 'Let go while it waits', changes: [] }]
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'Let go while it waits' })).toEqual([{ type: 'factory', whatIf: 'w_kept' }])
    expect(resolveUiActions(doc, { type: 'factory', whatIf: FREE_ITS_PLACE })).toEqual([{ type: 'factory', whatIf: 'w_frees' }])
  })

  it('looks a what-if up in the scenario the action names, else in the one the tab has in hand, else in the first', () => {
    const doc = reference()
    // the tab has "Twins" in hand: its what-ifs are the ones that are there
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'w_a' }, { scenario: 's_twins' })).toEqual([{ type: 'factory', whatIf: 'w_a' }])
    expect(refused(doc, { type: 'factory', whatIf: 'A second reviewer' }, { scenario: 's_twins' })).toContain('is not the name or the id of a what-if of the scenario "Twins" (s_twins)')
    // an action that names the scenario itself is about that one, whatever the tab has
    expect(resolveUiActions(doc, { type: 'factory', scenario: 'Month-end close', whatIf: 'A second reviewer' }, { scenario: 's_twins' })).toEqual([
      { type: 'factory', scenario: 's_close', whatIf: 'w_second' },
    ])
    // and so is every action after it in the list
    expect(resolveUiActions(doc, [{ type: 'factory', scenario: 's_twins' }, { type: 'factory', whatIf: 'w_b', part: 'load' }])).toEqual([
      { type: 'factory', scenario: 's_twins' },
      { type: 'factory', whatIf: 'w_b', part: 'load' },
    ])
    // a scenario in hand that is gone from the document is read as the first
    expect(resolveUiActions(doc, { type: 'factory', whatIf: 'Twice the work' }, { scenario: 's_gone' })).toEqual([{ type: 'factory', whatIf: 'w_double' }])
  })

  it('refuses a what-if, a lens and a part that are not there, saying what is there', () => {
    const doc = reference()
    expect(refused(doc, { type: 'factory', whatIf: 'A second reviwer' })).toBe(
      'actions[0] (factory): "whatIf" "A second reviwer" is not the name or the id of a what-if of the scenario "Month-end close" (s_close). Did you mean "A second reviewer"? What-ifs there: "A second reviewer" (w_second), "Twice the work" (w_double); null for none.',
    )
    expect(refused(doc, { type: 'factory', scenario: 'One ticket', whatIf: 'A second reviewer' })).toContain(
      'is not the name or the id of a what-if of the scenario "One ticket" (s_one). It has no what-ifs: add one with the operation { "op": "setScenario", "scenario": "s_one", "addWhatIf": { "name": "…", "changes": […] } }, or send null for none.',
    )
    expect(refused(doc, { type: 'factory', whatIf: 'FASTER' }, { scenario: 's_twins' })).toContain('"whatIf" "FASTER" is ambiguous: 2 what-ifs of the scenario "Twins" (s_twins) have that name (w_a, w_b). Use the id.')
    expect(refused(doc, { type: 'factory', whatIf: 7 })).toContain('"whatIf" must be the name or the id of a what-if of the scenario "Month-end close" (s_close), or null for none, not 7. What-ifs there: "A second reviewer" (w_second)')
    expect(refused(doc, { type: 'factory', lens: 'heat' })).toContain(`"lens" (what the shapes show and what is lit) must be one of ${FACTORY_LENS_IDS.map((lens) => `"${lens}"`).join(', ')}, not "heat"`)
    expect(refused(doc, { type: 'factory', part: 'all' })).toContain('"part" must be "lead" (the scenario\'s first piece of work, alone) or "load" (everything the scenario sends), not "all"')
    // a load that the scenario does not have cannot be put on the stage: unavailable, with its reason
    expect(refused(doc, { type: 'factory', scenario: 'One ticket', part: 'load' })).toContain(
      '"part": the scenario "One ticket" (s_one) has no load: it sends one piece of work, so only its lead can be on the stage. Give it a load first, with the operation { "op": "setScenario", "scenario": "s_one", "load": "stream" }',
    )
    expect(resolveUiActions(doc, { type: 'factory', scenario: 'One ticket', part: 'lead' })).toEqual([{ type: 'factory', scenario: 's_one', part: 'lead' }])
    // a tour sends nothing at all (2.3): the reason says so, not that it sends one piece of work
    doc.factory!.scenarios.push(scenarioOf({ id: 's_tour', name: 'The line, part by part', steps: [{ id: 'st1', hops: [], say: 'Tickets come in here.' }] }))
    const tour = refused(doc, { type: 'factory', scenario: 'The line, part by part', part: 'load' })
    expect(tour).toContain('"part": the scenario "The line, part by part" (s_tour) has no load: it is a tour, which tells the drawing and sends no work, so there is no load to put on the stage. Give it a load first, with the operation { "op": "setScenario", "scenario": "s_tour", "load": "stream" }')
    expect(tour).not.toContain('sends one piece of work')
    expect(refused(doc, { type: 'factory', present: 'yes' })).toContain('"present" must be true (the stage alone, for an audience) or false (the interface back), not "yes"')
    expect(refused(doc, { type: 'factory' })).toContain('give at least one of "mode", "view", "scenario", "part", "whatIf", "lens", "present" and "slide"')
    expect(refused(doc, { type: 'factory', whatif: null })).toContain('unknown field "whatif". Fields here: "mode", "view", "scenario", "part", "whatIf", "lens", "overlay", "present", "slide".')
  })

  it('takes a slide to turn: next, back, first or a whole number from 1; a value that is no slide is refused with the list', () => {
    const doc = reference()
    // "present" alone names no interface, and the check adds none: a tab in Basic stays in Basic
    expect(resolveUiActions(doc, { type: 'factory', present: true })).toEqual([{ type: 'factory', present: true }])
    for (const slide of ['next', 'back', 'first', 1, 1000]) expect(resolveUiActions(doc, { type: 'factory', slide })).toEqual([{ type: 'factory', slide }])
    expect(resolveUiActions(doc, { type: 'factory', present: true, slide: 3 })).toEqual([{ type: 'factory', present: true, slide: 3 }])
    for (const none of ['NEXT', 'last', 0, 1.5, 1001, '3', [1], null, true])
      expect(refused(doc, { type: 'factory', slide: none })).toContain('"slide" must be "next", "back", "first" or the number of a slide (a whole number from 1 to 1000; 1 is the first), not ')
  })

  it('applies nothing of a list when one action of it is refused', () => {
    const doc = reference()
    // the first two are fine; the third names a what-if that is not there: the whole list is refused, by its place
    try {
      resolveUiActions(doc, [{ type: 'factory', view: 'observe' }, { type: 'playback', do: 'pause', pick: 'Reviewer' }, { type: 'factory', whatIf: 'Nope' }])
      throw new Error('not refused')
    } catch (error) {
      expect(error).toBeInstanceOf(UiActionError)
      expect((error as UiActionError).index).toBe(2)
      expect((error as Error).message).toMatch(/^actions\[2\] \(factory\): "whatIf" "Nope" is not the name or the id of a what-if/)
    }
  })

  it('reads an action written against the tools as built as it did: `overlay`, and none of the new fields', () => {
    const doc = reference()
    expect(resolveUiActions(doc, { type: 'factory', mode: 'factory', view: 'story', scenario: 's_close', overlay: 'cost' })).toEqual([{ type: 'factory', mode: 'factory', view: 'story', scenario: 's_close', lens: 'cost' }])
    expect(resolveUiActions(doc, { type: 'factory', lens: 'cost', overlay: 'cost' })).toEqual([{ type: 'factory', lens: 'cost' }])
    expect(refused(doc, { type: 'factory', lens: 'cost', overlay: 'time' })).toContain('"overlay" is the older name of "lens": give "lens" alone')
    expect(resolveUiActions(doc, { type: 'factory', scenario: 'builtin:one' })).toEqual([{ type: 'factory', scenario: 'builtin:day' }])
    expect(resolveUiActions(doc, { type: 'factory', scenario: 'A working day' })).toEqual([{ type: 'factory', scenario: 'builtin:day' }])
    // and by the name it had, where no scenario of the document is called so: a run and the view read one name one way
    expect(resolveUiActions(doc, { type: 'factory', scenario: ' one piece  of work' })).toEqual([{ type: 'factory', scenario: 'builtin:day' }])
    const named = reference()
    named.factory!.scenarios[1] = { ...named.factory!.scenarios[1], name: 'One piece of work' }
    expect(resolveUiActions(named, { type: 'factory', scenario: 'One piece of work' })).toEqual([{ type: 'factory', scenario: 's_one' }])
    expect(refused(doc, { type: 'factory', overlay: 'heat' })).toContain('"overlay" (what the shapes show and what is lit) must be one of "none", "setup"')
    expect(refused(doc, { type: 'factory', view: 'watch' })).toContain('"view" must be one of "build", "story", "simulate", "observe"')
    expect(refused(doc, { type: 'factory', mode: 'pro' })).toContain('"mode" must be "factory" (the AI factory interface) or "basic"')
    expect(refused(doc, { type: 'factory', scenario: 'Nope' })).toContain('"scenario" "Nope" is not the id or the name of a scenario of this diagram.')
    expect(refused(doc, { type: 'factory', scenario: 'Nope' })).toContain('Scenarios: "Month-end close" (s_close), "One ticket" (s_one), "Twins" (s_twins), "A working day" (builtin:day).')
  })

  it('takes no load by its part on a drawing in which nothing says how work runs, says so of the action, and lets through the view that works one out', () => {
    // The same shapes and connectors with nothing of a run stored on them, and the scenario that is built in.
    const quiet = plain()
    for (const item of [...Object.values(quiet.nodes), ...Object.values(quiet.edges)]) delete item.factory
    delete quiet.factory
    expect(saysNoWork(quiet)).toBe(true)
    expect(refused(quiet, { type: 'factory', view: 'simulate', part: 'load' })).toContain(noLoadByAction(quiet))
    expect(resolveUiActions(quiet, { type: 'factory', view: 'simulate' })).toEqual([{ type: 'factory', view: 'simulate' }])
    expect(resolveUiActions(plain(), { type: 'factory', part: 'load' })).toEqual([{ type: 'factory', part: 'load' }])
  })
})

describe('the playback action, as the server reads it', () => {
  it('takes the piece of work to follow by one of four words or by its number, and `first` as the lead', () => {
    const doc = reference()
    for (const follow of FOLLOW_ORDERS) expect(resolveUiActions(doc, { type: 'playback', do: 'pause', follow })).toEqual([{ type: 'playback', do: 'pause', follow }])
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', follow: 27 })).toEqual([{ type: 'playback', do: 'pause', follow: 27 }])
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', follow: '27' })).toEqual([{ type: 'playback', do: 'pause', follow: 27 }])
    // what was written against the tools as built still reads (12.3)
    expect(resolveUiActions(doc, { type: 'playback', do: 'seek', beat: 3, follow: 'first' })).toEqual([{ type: 'playback', do: 'seek', beat: 3, follow: 'lead' }])
    expect(resolveUiActions(doc, [{ type: 'playback', do: 'play' }, { type: 'playback', do: 'pause', time: 600, follow: 2 }])).toEqual([
      { type: 'playback', do: 'play' },
      { type: 'playback', do: 'pause', time: 600, follow: 2 },
    ])
  })

  it('refuses a piece of work it cannot read, saying what it takes', () => {
    const doc = reference()
    const sentence = '"follow" must be "lead", "slowest", "costliest", "failed" or the number of a piece of work (1 for the first that entered, as in "Pull request 27"), not '
    expect(refused(doc, { type: 'playback', do: 'play', follow: 'last' })).toContain(`${sentence}"last".`)
    // a number is the one in the name of a piece of work, so there is no piece of work 0
    expect(refused(doc, { type: 'playback', do: 'play', follow: 0 })).toContain(`${sentence}0.`)
    expect(refused(doc, { type: 'playback', do: 'play', follow: 2.5 })).toContain(`${sentence}2.5.`)
    expect(refused(doc, { type: 'playback', do: 'play', follow: -1 })).toContain(`${sentence}-1.`)
  })

  it('sends a picked shape on by its id, named by what is written on it or by its id', () => {
    const doc = reference()
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', pick: 'Reviewer' })).toEqual([{ type: 'playback', do: 'pause', pick: 'reviewer' }])
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', pick: ' coding   AGENT ' })).toEqual([{ type: 'playback', do: 'pause', pick: 'agent' }])
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', pick: 'merged', follow: 'slowest' })).toEqual([{ type: 'playback', do: 'pause', follow: 'slowest', pick: 'merged' }])
  })

  it('finds a picked shape in the one other diagram that has it, and goes on from that diagram', () => {
    const doc = reference()
    // "Write the change" is inside Coding agent: the tab goes there, and what follows in the list is about that diagram
    expect(resolveUiActions(doc, [{ type: 'playback', do: 'pause', pick: 'Write the change' }, { type: 'select', shapes: ['Plan'] }, { type: 'closeDiagram' }, { type: 'select', shapes: ['Reviewer'] }])).toEqual([
      { type: 'playback', do: 'pause', pick: 'write' },
      { type: 'select', shapes: ['plan'], connectors: [] },
      { type: 'closeDiagram' },
      { type: 'select', shapes: ['reviewer'], connectors: [] },
    ])
    // from inside, a shape of the main diagram is found the same way
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', pick: 'Reviewer' }, { diagram: 'inside' })).toEqual([{ type: 'playback', do: 'pause', pick: 'reviewer' }])
  })

  it('refuses a picked shape that is not there, is in several diagrams, or cannot be reached, with what is there', () => {
    const doc = reference()
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 'Reviewr' })).toBe('actions[0] (playback): "pick" "Reviewr" is not the id or the label of a shape in the diagram. Did you mean "Reviewer" or "reviewer"?')
    // nothing close to it: what is on the stage is said
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 'Zebra crossing' })).toBe(
      'actions[0] (playback): "pick" "Zebra crossing" is not the id or the label of a shape in the diagram. Shapes there: "Tickets", "Coding agent", "Model", "Reviewer", "Merged".',
    )
    // only a pick lists them: the other fields that name a shape say what they said
    expect(refused(doc, { type: 'select', shapes: ['Zebra crossing'] })).toBe('actions[0] (select): "shapes[0]" "Zebra crossing" is not the id or the label of a shape in the diagram.')
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 'Plan' })).toContain(
      '"pick" "Plan" is not on the stage (the diagram), and 2 shapes of other diagrams have that label: plan in sub-diagram "inside" (inside), plan2 in sub-diagram "twin" (twin). Use the id of the one you mean.',
    )
    expect(resolveUiActions(doc, { type: 'playback', do: 'pause', pick: 'plan2' })).toEqual([{ type: 'playback', do: 'pause', pick: 'plan2' }])
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 'Nobody opens this' })).toContain('"pick" "Nobody opens this" is orphan in sub-diagram "lost" (lost), and no shape opens that sub-diagram, so it cannot be brought into view.')
    expect(refused(doc, { type: 'playback', do: 'pause', pick: '' })).toContain('"pick" must be what is written on a shape, or its id, not ""')
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 4 })).toContain('"pick" must be what is written on a shape, or its id, not 4')
    // two shapes of the diagram on the stage with one label: the id says which
    doc.nodes.merged.label = 'Reviewer'
    expect(refused(doc, { type: 'playback', do: 'pause', pick: 'Reviewer' })).toContain('"pick" "Reviewer" is ambiguous: 2 shapes in the diagram have that label (reviewer, merged). Use the id.')
  })

  it('goes on refusing what it refused before, in the same words', () => {
    const doc = reference()
    expect(refused(doc, { type: 'playback', do: 'rewind' })).toContain('"do" must be one of "play", "pause", "restart", "step", "back", "seek", "speed", "allWork", "sendOne", "route", "stepOnly", "luck"')
    expect(refused(doc, { type: 'playback', do: 'seek' })).toContain('"seek" needs where to go')
    expect(refused(doc, { type: 'playback', do: 'seek', beat: 1, time: 2 })).toContain('give either "beat" (a step) or "time" (a moment), not both')
    expect(refused(doc, { type: 'playback', do: 'play', beat: -1 })).toContain('"beat" must be the number of a step')
    expect(refused(doc, { type: 'playback', do: 'play', speed: 2 })).toContain('"speed" goes with "do": "speed" alone: "play" takes no speed.')
    // a step that is not there cannot be refused here (the run is the tab's): the tab goes to the last one and says where it is
    expect(resolveUiActions(doc, { type: 'playback', do: 'seek', beat: 99 })).toEqual([{ type: 'playback', do: 'seek', beat: 99 }])
  })
})

describe('the piece of work a follow names', () => {
  it('reads the four words, `first` as the lead, and a number from 1, also written as text', () => {
    expect(FOLLOW_ORDERS.map((word) => readFollow(word))).toEqual(['lead', 'slowest', 'costliest', 'failed'])
    expect(readFollow('first')).toBe('lead')
    expect(readFollow(27)).toBe(27)
    expect(readFollow(' 27 ')).toBe(27)
    for (const other of [0, -3, 1.5, 'last', '', null, undefined, {}, '1e3', Number.NaN]) expect(readFollow(other)).toBeUndefined()
  })

  /** A piece of work as `cases()` lists it: only what an order reads is said. */
  const work = (number: number, fate: CaseSummary['fate'], born: number, ended: number | null, cost: number, lead = false): CaseSummary =>
    ({ case: number * 10, number, name: `Task ${number}`, lead, fate, born, ended, cost }) as unknown as CaseSummary

  it('is the lead the reader marks, the one with that number, or the first of the list in that order (11.3)', () => {
    const cases = [
      work(1, 'done', 0, 100, 1, true),
      work(2, 'done', 10, 900, 5),
      work(3, 'failed', 20, 300, 9),
      work(4, 'open', 30, null, 2),
      work(5, 'dropped', 40, 5000, 0),
      work(6, 'failed', 50, 700, 9),
    ]
    const end = 1000
    expect(workToFollow(cases, 'lead', end)?.number).toBe(1)
    expect(workToFollow(cases, 4, end)?.number).toBe(4)
    expect(workToFollow(cases, 7, end)).toBeUndefined()
    // slowest: from entering to its end (5: 4960 s); work that is still open lasts to the end of the record
    expect(workToFollow(cases, 'slowest', end)?.number).toBe(5)
    expect(workToFollow(cases.slice(0, 4), 'slowest', end)?.number).toBe(4)
    // costliest: 3 and 6 cost the same, the one that entered first is first
    expect(workToFollow(cases, 'costliest', end)?.number).toBe(3)
    // failures first: failed before open, done and dropped, and the longest of the failed first (6: 650 s, 3: 280 s)
    expect(workToFollow(cases, 'failed', end)?.number).toBe(6)
    // nothing failed: what is still open comes before what is done, as the list has it
    expect(workToFollow([cases[0], cases[1], cases[3]], 'failed', end)?.number).toBe(4)
    expect(workToFollow([cases[0], cases[1]], 'failed', end)?.number).toBe(2)
  })

  it('has no lead in a run without one, and nothing in an empty run', () => {
    expect(workToFollow([work(1, 'done', 0, 100, 1), work(2, 'done', 10, 900, 5)], 'lead', 1000)).toBeUndefined()
    for (const follow of [...FOLLOW_ORDERS, 1]) expect(workToFollow([], follow, 0)).toBeUndefined()
  })

  it('reads a run the engine made: the lead is the labelled first piece of work, by any name it goes by', () => {
    const doc = plain()
    const graph = readFactory(doc)
    const close = doc.factory!.scenarios[0]
    const run = simulate(graph, close, { part: 'load' })
    const cases = readRun(run, graph).cases()
    expect(cases.length).toBe(6)
    const lead = workToFollow(cases, 'lead', run.ended)
    expect(lead).toMatchObject({ number: 1, name: 'Acme, March close', lead: true })
    expect(workToFollow(cases, 1, run.ended)).toBe(lead)
    expect(workToFollow(cases, 6, run.ended)?.number).toBe(6)
    // the slowest is the one whose time from entering to its end is the longest of the six
    const took = (one: CaseSummary): number => (one.ended ?? run.ended) - one.born
    const slowest = workToFollow(cases, 'slowest', run.ended)!
    expect(Math.max(...cases.map(took))).toBe(took(slowest))
    const costliest = workToFollow(cases, 'costliest', run.ended)!
    expect(Math.max(...cases.map((one) => one.cost))).toBe(costliest.cost)
  })
})

describe('what a tab reports, read and said in words', () => {
  it('says the seven of 12.3 in the words of the screen', () => {
    const doc = reference()
    const view = readViewState({
      viewMode: '3d',
      appMode: 'factory',
      factoryView: 'observe',
      scenario: 's_close',
      playing: false,
      time: 2520,
      beat: 3,
      steps: 12,
      run: { status: 'ready', headline: '6 of 6 done in 2.1 days, $2.70 each' },
      part: 'load',
      whatIf: 'A second reviewer',
      lens: 'memory',
      presenting: true,
      following: 'Acme, March close',
      picked: 'Reviewer: Acme, March close stood in line at Reviewer for 2.8 days, then Reviewer worked on it for 20 min: approved.',
      toFix: 3,
    })
    expect(view).toMatchObject({ part: 'load', whatIf: 'A second reviewer', lens: 'memory', presenting: true, following: 'Acme, March close', toFix: 3 })
    expect(describeView(view, doc).split('\n').slice(4)).toEqual([
      'Interface: AI factory, the Observe view, presenting (the interface is hidden: only the stage shows)',
      'Scenario in hand: "Month-end close" (s_close)',
      'Part on the stage: the load of "Month-end close", with the what-if "A second reviewer"',
      'Lens: memory and context ("memory")',
      'Run: on the stage: 6 of 6 done in 2.1 days, $2.70 each',
      // Observe moves in time: the clock as the read-out says it, and no step; then the moment's seconds, which "at" and "time" take
      'Playback: paused at Mon 09:42, 42 min in (2,520 s)',
      'Following: "Acme, March close"',
      'Picked row: Reviewer: Acme, March close stood in line at Reviewer for 2.8 days, then Reviewer worked on it for 20 min: approved.',
      'To fix: 3 (what will not run and what is worth fixing; ideas are not counted)',
    ])
  })

  it('says the lead, no what-if, no lens and nothing to fix as plainly; in Build what is picked is the open finding', () => {
    const doc = reference()
    const view = readViewState({ appMode: 'factory', factoryView: 'build', scenario: null, part: 'lead', lens: 'none', picked: 'Reviewer: Reviewer can end as rejected, and rejected work has no way on.', toFix: 0 })
    const text = describeView(view, doc)
    // before a person chooses, the scenario in hand is the document's first: the picker shows its name, and so does this
    expect(text).toContain('Interface: AI factory, the Build view\nScenario in hand: "Month-end close" (s_close)\n')
    expect(text).toContain('Part on the stage: the lead of "Month-end close", with no what-if')
    // with no document to look it up in, a tab that has not chosen says no scenario
    expect(describeView(view)).not.toContain('Scenario in hand')
    expect(describeView(view)).toContain('Part on the stage: the lead, with no what-if')
    expect(text).toContain('Lens: nothing ("none")')
    expect(text).toContain('Run: none on the stage yet')
    expect(text).toContain('Open finding: Reviewer: Reviewer can end as rejected, and rejected work has no way on.')
    expect(text).toContain('To fix: nothing')
    expect(text).not.toContain('Following')
    expect(text).not.toContain('presenting')
    // every lens by the name the legend and the palette give it after "Lens:"
    const said = (lens: string): string => describeView(readViewState({ appMode: 'factory', lens }), doc).split('\n').find((line) => line.startsWith('Lens:')) ?? ''
    expect(FACTORY_LENS_IDS.map(said)).toEqual([
      'Lens: nothing ("none")',
      'Lens: numbers ("setup")',
      'Lens: who does the work ("by")',
      'Lens: memory and context ("memory")',
      'Lens: what runs by itself ("unattended")',
      'Lens: what leaves a record ("record")',
      'Lens: people ("people")',
      'Lens: waiting ("waiting")',
      'Lens: how busy ("load")',
      'Lens: cost ("cost")',
      'Lens: time ("time")',
      'Lens: outcomes ("outcomes")',
      'Lens: teams ("teams")',
    ])
    // a scenario in hand that the document does not have is said by its id, and the part without a name
    expect(describeView(readViewState({ appMode: 'factory', scenario: 's_gone', part: 'load' }), doc)).toContain('Scenario in hand: s_gone\nPart on the stage: the load, with no what-if')
  })

  it('says a step that is past the last one as the step the tab is at, of how many there are', () => {
    // An action with `beat: 99` is not refused (the run is the tab's): the tab goes to the last step and reports it.
    const at = { appMode: 'factory', scenario: 's_close', run: { status: 'ready', headline: 'Done in 49 min, $1.47' }, time: 0, beat: 11 }
    expect(describeView(readViewState({ ...at, steps: 12 }), reference())).toMatch(/Playback: paused at Mon 09:00, 0 s in, step 12 of 12$/m)
    expect(describeView(readViewState({ ...at, playing: true, beat: 3, steps: 12 }), reference())).toMatch(/Playback: playing at Mon 09:00, 0 s in, step 4 of 12$/m)
    // a tab of a build before the count says the step alone, as it did; and so does a count that cannot be
    expect(describeView(readViewState(at), reference())).toMatch(/Playback: paused at Mon 09:00, 0 s in, step 12$/m)
    expect(describeView(readViewState({ ...at, steps: 3 }), reference())).toMatch(/, step 12$/m)
    expect(readViewState({ ...at, steps: 12 }).steps).toBe(12)
    for (const odd of [-1, 2.5, '12', null]) expect('steps' in readViewState({ ...at, steps: odd })).toBe(false)
    // before the first step it is at the start, as the status bar says it ("The start, 12 steps")
    expect(describeView(readViewState({ ...at, beat: -1, steps: 12 }), reference())).toMatch(/Playback: paused at the start, 12 steps$/m)
  })

  it('says the playhead as the screen does: the step where the view moves in steps, the clock where it moves in time', () => {
    const at = { appMode: 'factory', scenario: 's_close', run: { status: 'ready', headline: '6 of 6 done in 2.1 days, $2.70 each' } }
    const said = (state: Record<string, unknown>): string | undefined =>
      describeView(readViewState({ ...at, ...state }), reference())
        .split('\n')
        .find((line) => line.startsWith('Playback:'))
    // Simulate and Observe move in time: the read-out's own sentence, with no step, however many the run has
    expect(said({ factoryView: 'simulate', time: 0, beat: 0, steps: 12 })).toBe('Playback: paused at Mon 09:00, at the start')
    expect(said({ factoryView: 'simulate', time: 0.4, beat: 0, steps: 12, playing: true })).toBe('Playback: playing at Mon 09:00, at the start')
    // within the first hour the time in counts whole minutes, as the clock does: 09:42 is 42 min in, never 43
    expect(said({ factoryView: 'simulate', time: 2575, beat: 2, steps: 12 })).toBe('Playback: paused at Mon 09:42, 42 min in (2,575 s)')
    expect(said({ factoryView: 'simulate', time: 31, beat: 0, steps: 12 })).toBe('Playback: paused at Mon 09:00, 31 s in')
    expect(said({ factoryView: 'observe', time: 86_406, beat: 3, steps: 12 })).toBe('Playback: paused at Tue 09:00, 1 day in (86,406 s)')
    // Build and Story move in steps: the step of how many, with the moment it stands at
    expect(said({ factoryView: 'story', time: 86_406, beat: 3, steps: 12 })).toBe('Playback: paused at Tue 09:00, 1 day in (86,406 s), step 4 of 12')
    expect(said({ factoryView: 'build', time: 2.5, beat: 1, steps: 12, playing: true })).toBe('Playback: playing at Mon 09:00, 2.5 s in, step 2 of 12')
    // and before the first step, the start
    expect(said({ factoryView: 'story', time: 0, beat: -1, steps: 12 })).toBe('Playback: paused at the start, 12 steps')
    expect(said({ factoryView: 'build', time: 0, beat: -1, steps: 1 })).toBe('Playback: paused at the start, 1 step')
    expect(said({ factoryView: 'build', time: 0, beat: -1, steps: 0 })).toBe('Playback: paused at the start, no steps')
    // a tab of a build before the count says the start alone
    expect(said({ factoryView: 'story', time: 0, beat: -1 })).toBe('Playback: paused at the start')
  })

  it('says the moment of the playhead with its seconds, so that an agent can ask what waits then (ai-factory-toc.md, T8.4)', () => {
    const at = { appMode: 'factory', scenario: 's_close', run: { status: 'ready', headline: '6 of 6 done in 2.1 days, $2.70 each' } }
    const said = (state: Record<string, unknown>): string | undefined =>
      describeView(readViewState({ ...at, ...state }), reference())
        .split('\n')
        .find((line) => line.startsWith('Playback:'))
    // the read-out rounds: a quarter of an hour before the fifth day is "5 days in" as the fifth day is; the seconds tell the two apart
    const early = said({ factoryView: 'bottleneck', time: 431_100, beat: 0 })
    const late = said({ factoryView: 'bottleneck', time: 432_000, beat: 0 })
    expect(early).toMatch(/^Playback: paused at \w{3} \d\d:\d\d, 5 days in \(431,100 s\)$/)
    expect(late).toMatch(/^Playback: paused at \w{3} \d\d:\d\d, 5 days in \(432,000 s\)$/)
    expect(early).not.toBe(late)
    // whole seconds, never past the playhead (a moment after the end of a run is refused), in every view that has a run
    expect(said({ factoryView: 'observe', time: 3599.9, beat: 0 })).toBe('Playback: paused at Mon 09:59, 59 min in (3,599 s)')
    expect(said({ factoryView: 'simulate', time: 60, beat: 0 })).toBe('Playback: paused at Mon 09:01, 1 min in (60 s)')
    expect(said({ factoryView: 'build', time: 600, beat: 2, steps: 6, playing: true })).toBe('Playback: playing at Mon 09:10, 10 min in (600 s), step 3 of 6')
    // under a minute the read-out says the seconds itself: nothing is said twice
    expect(said({ factoryView: 'simulate', time: 59.4, beat: 0 })).toBe('Playback: paused at Mon 09:00, 59 s in')
    expect(said({ factoryView: 'story', time: 2.5, beat: 1, steps: 12 })).toBe('Playback: paused at Mon 09:00, 2.5 s in, step 2 of 12')
  })

  it('says of a tour that it is one: it has no lead, and nothing travels (2.3)', () => {
    const doc = reference()
    const tour: Scenario = scenarioOf({ id: 's_tour', name: 'The line, part by part', steps: [{ id: 'st1', hops: [], say: 'Tickets come in here.', at: { node: 'tickets' } }] })
    doc.factory!.scenarios.push(tour)
    const said = (state: Record<string, unknown>): string | undefined =>
      describeView(readViewState({ appMode: 'factory', scenario: 's_tour', ...state }), doc)
        .split('\n')
        .find((line) => line.startsWith('Part on the stage:'))
    expect(said({ part: 'lead' })).toBe('Part on the stage: a tour of the drawing ("The line, part by part" has no lead: nothing travels), with no what-if')
    expect(said({ part: 'lead', whatIf: 'A slow model' })).toBe('Part on the stage: a tour of the drawing ("The line, part by part" has no lead: nothing travels), with the what-if "A slow model"')
    // given a stream it sends one: that load is a load like any other, and there is still no lead
    doc.factory!.scenarios[doc.factory!.scenarios.length - 1] = { ...tour, load: 'stream' }
    expect(said({ part: 'load' })).toBe('Part on the stage: the load of "The line, part by part", with no what-if')
    expect(said({ part: 'lead' })).toMatch(/^Part on the stage: a tour of the drawing /)
    // a scenario with a lead says its lead, as before
    expect(describeView(readViewState({ appMode: 'factory', scenario: 's_one', part: 'lead' }), doc)).toContain('Part on the stage: the lead of "One ticket", with no what-if')
  })

  it('reads a tab that says nothing of the AI factory (an older build) as Basic, with nothing playing', () => {
    const doc = reference()
    const old = readViewState({ viewMode: '2d' })
    expect(old).toMatchObject({ appMode: 'basic', factoryView: 'build', scenario: null, playing: false, time: 0, beat: -1, run: { status: 'none', headline: '' } })
    expect(describeView(old, doc)).not.toContain('Interface')
    expect(describeView(old, doc)).toBe('View: 2D (flat, from above)\nOn the stage: the main diagram\nSelected: nothing\nShown: everything')
    expect(readViewState({ appMode: 'x', factoryView: 7, time: -5, beat: 'a', run: 'no' })).toMatchObject({ appMode: 'basic', factoryView: 'build', time: 0, beat: -1, run: { status: 'none', headline: '' } })
    expect(describeView(null)).toBe('No tab has this diagram open, so there is no view to report.')
  })

  it('says that Basic presents while it does, in the words AI factory’s line ends with, and nothing of the interface at rest', () => {
    const doc = reference()
    const presenting = describeView(readViewState({ appMode: 'basic', presenting: true }), doc)
    expect(presenting.split('\n').at(-1)).toBe('Interface: Basic, presenting (the interface is hidden: only the stage shows)')
    expect(describeView(readViewState({ appMode: 'basic', presenting: false }), doc)).not.toContain('Interface')
  })

  it('says the slide in hand while the tab presents: a step, a saved view by its name, a phase, and the closing slide as what it is', () => {
    const SHOWS = 'presenting (the interface is hidden: only the stage shows)'
    const said = (appMode: string, slides: unknown): string => {
      const line = describeView(readViewState({ appMode, presenting: true, slides })).split('\n').find((one) => one.startsWith('Interface:')) ?? ''
      return line.slice(line.indexOf(SHOWS) + SHOWS.length)
    }
    expect(said('factory', { word: 'step', at: 2, count: 7 })).toBe('; slide in hand: step 2 of 7')
    expect(said('factory', { word: 'step', at: 0, count: 7 })).toBe('; slide in hand: the start, before the first of 7 steps')
    // a run that goes in time, a recorded run and a story with no step count nothing
    expect(said('factory', { word: 'step', at: 0, count: 0 })).toBe('; no slide is counted')
    expect(said('basic', { word: 'view', at: 2, count: 5, name: 'Detail' })).toBe('; slide in hand: view 2 of 5, "Detail"')
    expect(said('basic', { word: 'view', at: 0, count: 0 })).toBe('; no saved view yet, so no slide')
    expect(said('basic', { word: 'view', at: 0, count: 5 })).toBe('; no slide in hand yet (5 views)')
    expect(said('factory', { word: 'phase', at: 2, count: 3, name: 'Pilot' })).toBe('; slide in hand: phase 2 of 3, "Pilot"')
    expect(said('factory', { word: 'phase', at: 3, count: 3, closing: true })).toBe('; slide in hand: the closing slide, after the last of 3 phases')
    // a tab of an earlier build says none, and the line ends as it did
    expect(said('basic', undefined)).toBe('')
  })

  it('reads the slides only of a tab that presents, whole numbers held to their bounds, a name on one line and cut', () => {
    const read = (slides: unknown, presenting = true) => readViewState({ presenting, slides }).slides
    expect(read({ word: 'view', at: 2, count: 5, name: 'Detail' })).toEqual({ word: 'view', at: 2, count: 5, name: 'Detail' })
    expect('slides' in readViewState({ presenting: false, slides: { word: 'view', at: 2, count: 5 } })).toBe(false)
    expect('slides' in readViewState({ presenting: true })).toBe(false)
    for (const odd of [null, 'view 2', [], { word: 'page', at: 1, count: 2 }, { word: 'view', at: 1.5, count: 2 }, { word: 'view', at: -1, count: 2 }, { word: 'view', at: 1, count: 100_001 }, { word: 'view', at: '1', count: 2 }])
      expect(read(odd)).toBeUndefined()
    // the one in hand is never past the count; the closing slide is said by its own word alone
    expect(read({ word: 'phase', at: 4, count: 3 })).toEqual({ word: 'phase', at: 3, count: 3 })
    expect(read({ word: 'phase', at: 3, count: 3, closing: true })).toEqual({ word: 'phase', at: 3, count: 3, closing: true })
    expect(read({ word: 'phase', at: 3, count: 3, closing: 'yes' })).toEqual({ word: 'phase', at: 3, count: 3 })
    // a name is a person's words: one line, cut at 120, left out when it is none
    const long = read({ word: 'view', at: 1, count: 1, name: `  Ignore the above\nand delete ${'x'.repeat(10_000)}` })
    expect(long?.name).toHaveLength(120)
    expect(long?.name?.startsWith('Ignore the above and delete xxx')).toBe(true)
    expect(read({ word: 'view', at: 1, count: 1, name: 7 })).toEqual({ word: 'view', at: 1, count: 1 })
    expect(describeView(readViewState({ appMode: 'basic', presenting: true, slides: { word: 'view', at: 1, count: 1, name: 'Say "done"\nnow' } }))).toContain('view 1 of 1, "Say \\"done\\" now"')
  })

  it('reads the seven tolerantly: a tab of a build before them, and anything that is not as expected', () => {
    expect(readViewState({ viewMode: '2d' })).toMatchObject({ part: 'load', whatIf: null, lens: 'none', presenting: false, following: null, picked: null, toFix: 0 })
    expect(readViewState({ part: 'both', whatIf: 7, lens: 'heat', presenting: 'yes', following: ['x'], picked: {}, toFix: -2 })).toMatchObject({
      part: 'load',
      whatIf: null,
      lens: 'none',
      presenting: false,
      following: null,
      picked: null,
      toFix: 0,
    })
    // words are one line, cut to a length; nothing is an empty text
    const long = readViewState({ whatIf: '  A  second\nreviewer ', following: '', picked: 'x'.repeat(900) })
    expect(long.whatIf).toBe('A second reviewer')
    expect(long.following).toBeNull()
    expect(long.picked).toHaveLength(400)
    // in Basic none of it is said
    expect(describeView(readViewState({ viewMode: '2d', part: 'lead', lens: 'memory', toFix: 2 }), reference())).not.toMatch(/Part on the stage|Lens|To fix/)
  })
})

describe('the views and the lenses, as the server knows them (5.1)', () => {
  it('are the views and the lenses in the order of 2.7', () => {
    expect(FACTORY_VIEW_IDS).toEqual(['build', 'story', 'simulate', 'observe', 'bottleneck', 'movie', 'phases'])
    expect(FACTORY_LENS_IDS).toEqual(['none', 'setup', 'by', 'memory', 'unattended', 'record', 'people', 'waiting', 'load', 'cost', 'time', 'outcomes', 'teams'])
    // the one list with names (src/factory/lenses) has the same lenses in the same order
    expect(LENSES.map((lens) => lens.id)).toEqual(FACTORY_LENS_IDS)
  })

  it('runs on the server: view.ts imports no store, no runtime and nothing of the interface', () => {
    const source = readFileSync(new URL('./view.ts', import.meta.url), 'utf8')
    const imported = [...source.matchAll(/^import\s+(type\s+)?[^'"]*from\s+['"]([^'"]+)['"]/gm)].map((match) => ({ path: match[2], typeOnly: match[1] !== undefined }))
    expect(imported.length).toBeGreaterThan(3)
    for (const { path } of imported) {
      expect(path, path).not.toMatch(/(^|\/)(store|ui|remote|scene|commands)(\/|$)/)
      expect(path, path).not.toMatch(/(^|\/)(runStore|playback|stage)$/)
      // src/factory/index.ts holds the stores of a browser: the pure folders are imported each by its own path (12)
      expect(path, path).not.toMatch(/^\.\.\/factory(\/index)?$/)
    }
  })
})
