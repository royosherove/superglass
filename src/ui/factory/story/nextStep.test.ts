import { describe, expect, it } from 'vitest'
import type { WayOn } from '../../../factory/engine/types'
import type { LinkRole, ScenarioStep } from '../../../model/types'
import { NEW_WORK, nextStep } from './nextStep'
import type { Selected, StepAsk } from './nextStep'
import { ALSO_CHOOSE } from './storyWords'

/**
 * A drawing as the function is handed it: connectors by id, "A>B" a hand-off from A to B, "C~D" a call. A way
 * is named the same way; `kind` says how the engine offers it.
 */
const role = (edge: string): LinkRole => (edge.includes('~') ? 'call' : 'flow')
const ends = (edge: string): { from: string; to: string } => {
  const [from, to] = edge.split(/[>~]/)
  return { from, to }
}

function way(edge: string, kind: WayOn['kind'] = 'next'): WayOn {
  const to = ends(edge).to
  return { hop: { edge }, to: { node: to }, role: role(edge), on: '', kind, label: kind === 'newWork' ? `${to}, from ${ends(edge).from}` : to }
}

const step = (edge: string | null, id = edge ?? 'words'): ScenarioStep => ({ id, hops: edge === null ? [] : [{ edge }], say: 'said' })

function ask(from: string, ways: readonly WayOn[], steps: readonly ScenarioStep[] = [], more: Partial<StepAsk> = {}): StepAsk {
  return { recording: false, tour: false, from, ways, steps, roleOf: (hop) => role(hop.edge), endsOf: (one) => ends(one.hop.edge), selected: null, ...more }
}

const shape = (node: string): Selected => ({ node, diagram: null, name: node })

describe('what a press on "Add a step" does, and what the button and its line say', () => {
  it('1: while Record is on the press is the recorder\'s and the line is left to the recording', () => {
    const next = nextStep(ask('A', [way('A>B')], [], { recording: true }))
    expect(next.press).toEqual({ does: 'record' })
    expect(next).toMatchObject({ command: 'story.addStep', line: '', rows: [] })
  })

  it('1: in a tour the button adds a caption and says that nothing travels', () => {
    const next = nextStep(ask('', [], [step(null)], { tour: true }))
    expect(next).toMatchObject({ press: { does: 'words' }, command: 'story.note', button: 'Add a caption', line: 'Nothing travels in a tour. This step is words alone.', rows: [] })
  })

  it('2: takes the way that leads to the one selected shape, though several lead on', () => {
    const toD = way('B>D')
    const next = nextStep(ask('B', [way('B>C'), toD], [step('A>B')], { selected: shape('D') }))
    expect(next.press).toEqual({ does: 'way', way: toD })
    expect(next.button).toBe('Add a step')
    expect(next.line).toBe('The work is at B. This step moves it to D.')
    expect(next.rows).toEqual([{ way: way('B>C'), name: 'C', before: ALSO_CHOOSE }])
  })

  it('2: takes the selected connector, and a selected way of another kind: a new piece of work is started only when it is chosen', () => {
    const fresh = way('S>B', 'newWork')
    expect(nextStep(ask('B', [way('B>C'), fresh], [step('A>B')], { selected: { edge: 'S>B', diagram: null, name: 'B' } }))).toMatchObject({
      press: { does: 'way', way: fresh },
      line: 'This step starts a new piece of work: B from S.',
    })
  })

  it('3: with no step yet and one way on, the first step goes along it and the line says where the work starts', () => {
    const next = nextStep(ask('A', [way('A>B')]))
    expect(next).toMatchObject({ press: { does: 'way', way: way('A>B') }, command: 'story.addStep', button: 'Add the first step', line: 'The work starts at A. This step moves it to B.', rows: [] })
  })

  it('3: a selection that no way leads to is not heeded where one way counts', () => {
    const next = nextStep(ask('B', [way('B>C')], [step('A>B')], { selected: shape('A') }))
    expect(next.press).toEqual({ does: 'way', way: way('B>C') })
    expect(next.line).toBe('The work is at B. This step moves it to C.')
    expect(next.aside).toBeUndefined()
  })

  it('3: a call is said as a call: the work stays where it is', () => {
    expect(nextStep(ask('C', [way('C~D')], [step('A>C')])).line).toBe('This step has C call D. The work stays at C.')
  })

  it('4: with a second piece of work on its way the line names no shape: the ways leave more than one', () => {
    const told = [step('S>A'), step('A>B'), step('S>A', 'again')]
    const both = nextStep(ask('B', [way('B>C'), way('A>B')], told))
    // The two ways leave two shapes: each says which it leaves.
    expect(both.press).toMatchObject({ does: 'choose', among: 'C from B or B from A' })
    expect(both.line).toBe('The work can go to:')
    // The first piece of work is at the end of its line: every way on is the second one's, and the line names its shape.
    expect(nextStep(ask('C', [way('A>B'), way('A>D')], told)).line).toBe('From A the work can go to:')
  })

  it('4: where several ways count nothing is added and every way is a row, new work under its own line', () => {
    const ways = [way('B>C'), way('B>D'), way('S>X', 'newWork')]
    const next = nextStep(ask('B', ways, [step('A>B')]))
    expect(next.press).toEqual({ does: 'choose', ways: [{ way: ways[0], name: 'C' }, { way: ways[1], name: 'D' }], among: 'C or D' })
    expect(next.line).toBe('From B the work can go to:')
    expect(next.aside).toBeUndefined()
    expect(next.rows).toEqual([{ way: ways[0], name: 'C' }, { way: ways[1], name: 'D' }, { way: ways[2], name: 'X from S', before: NEW_WORK }])
  })

  it('4: the ways that count are named as a sentence lists them, in the rows\' order: all of up to four, of more the first three and how many more', () => {
    const among = (...edges: string[]) => {
      const { press } = nextStep(ask('B', edges.map((edge) => way(edge)), [step('A>B')]))
      return press.does === 'choose' ? press.among : press.does
    }
    expect(among('B>Slack', 'B>Teams')).toBe('Slack or Teams')
    expect(among('B>Slack', 'B>Teams', 'B>Email')).toBe('Slack, Teams or Email')
    expect(among('B>Slack', 'B>Teams', 'B>Email', 'B>Pager')).toBe('Slack, Teams, Email or Pager')
    expect(among('B>Slack', 'B>Teams', 'B>Email', 'B>Pager', 'B>Phone')).toBe('Slack, Teams, Email or 2 more')
    // A way that does not count is a row and no part of the question: a new piece of work is never where this work goes.
    expect(nextStep(ask('B', [way('B>C'), way('B>D'), way('S>X', 'newWork')], [step('A>B')])).press).toMatchObject({ does: 'choose', among: 'C or D' })
  })

  it('4: with one thing selected that no way leads to, that is said once above the rows', () => {
    const next = nextStep(ask('B', [way('B>C'), way('B>D')], [step('A>B')], { selected: shape('A') }))
    expect(next.press).toMatchObject({ does: 'choose', among: 'C or D' })
    expect(next.aside).toBe('No connector leads from B to A.')
  })

  it('5: at the end of a line the step is words alone, after the last step', () => {
    const next = nextStep(ask('D', [], [step('A>B'), step('B>D')]))
    expect(next).toMatchObject({ press: { does: 'words' }, command: 'story.addStep', button: 'Add a step', line: 'No connector leads on from D. This step is words alone.', rows: [] })
  })

  it('6: with no connector and no step nothing can be added, and the reason names the shape', () => {
    const next = nextStep(ask('A', []))
    expect(next.press).toEqual({ does: 'nothing', why: 'Join A to another shape first: a step moves the work along a connector' })
    expect(next.button).toBe('Add the first step')
    expect(next.line).toBe('Join A to another shape first: a step moves the work along a connector.')
  })

  it('a line that starts at a true source ends in words alone: the new work a source could send is a row, never the press', () => {
    const fresh = way('Ticket>Agent', 'newWork')
    const next = nextStep(ask('Review', [fresh], [step('Ticket>Agent'), step('Agent>Review')]))
    expect(next.press).toEqual({ does: 'words' })
    expect(next.line).toBe('No connector leads on from Review. This step is words alone.')
    expect(next.rows).toEqual([{ way: fresh, name: 'Agent from Ticket', before: NEW_WORK }])
  })

  it('a call the story has made since the work arrived is not counted again: the next press is words alone, and the call is a row', () => {
    const call = way('C~D')
    const next = nextStep(ask('C', [call], [step('A>C'), step('C~D')]))
    expect(next.press).toEqual({ does: 'words' })
    expect(next.line).toBe('Nothing else leads on from C. This step is words alone.')
    expect(next.rows).toEqual([{ way: call, name: 'a call to D', before: ALSO_CHOOSE }])
  })

  it('a call already made is not made again because the shape it called is still selected', () => {
    const call = way('C~D')
    const next = nextStep(ask('C', [call], [step('A>C'), step('C~D')], { selected: shape('D') }))
    expect(next.press).toEqual({ does: 'words' })
    expect(next.line).toBe('Nothing else leads on from C. This step is words alone.')
  })

  it('two calls out of one shape are each made once: after the first the press makes the second, after both it is words alone', () => {
    const ways = [way('C~D'), way('C~E')]
    expect(nextStep(ask('C', ways, [step('A>C')])).press).toMatchObject({ does: 'choose', among: 'a call to D or a call to E' })
    const second = nextStep(ask('C', ways, [step('A>C'), step('C~D')]))
    expect(second.press).toEqual({ does: 'way', way: ways[1] })
    expect(second.line).toBe('This step has C call E. The work stays at C.')
    expect(nextStep(ask('C', ways, [step('A>C'), step('C~D'), step('C~E')])).press).toEqual({ does: 'words' })
  })

  it('a call made before the work last moved counts again where the work now is', () => {
    const call = way('C~D')
    expect(nextStep(ask('C', [call], [step('C~D'), step('B>C')])).press).toEqual({ does: 'way', way: call })
  })

  it('where the person must choose, what counts comes first: Enter on the first row never makes a call a second time', () => {
    const ways = [way('C~D'), way('C~E'), way('C~F')]
    const next = nextStep(ask('C', ways, [step('A>C'), step('C~D')]))
    expect(next.rows.map((row) => row.way.hop.edge)).toEqual(['C~E', 'C~F', 'C~D'])
  })
})

describe('a way has one name, as a person says it: in the question, on its row and on the stage card (the look of 5 December 2026: "Unit tests or Coding agent, on failed.")', () => {
  /** A way whose connector asks for an outcome, as the engine lists it. */
  const onOutcome = (edge: string, on: string): WayOn => ({ ...way(edge), on, label: `${ends(edge).to}, on ${on}` })
  const told = [step('A>B')]

  it('a way whose connector asks for an outcome says it after its shape, in marks, and a comma sets it off before "or"', () => {
    const two = nextStep(ask('B', [way('B>Unit tests'), onOutcome('B>Coding agent', 'failed')], told))
    expect(two.press).toMatchObject({ does: 'choose', among: 'Unit tests, or Coding agent if “failed”' })
    expect(two.rows.map((row) => row.name)).toEqual(['Unit tests', 'Coding agent if “failed”'])
    const three = nextStep(ask('B', [way('B>Pull request'), way('B>RAG DB'), onOutcome('B>Developer', 'gave_up')], told))
    expect(three.press).toMatchObject({ does: 'choose', among: 'Pull request, RAG DB, or Developer if “gave up”' })
  })

  it('a call is named as a call, and a row that does not leave the shape the work is at says the shape it leaves', () => {
    const next = nextStep(ask('B', [way('B>CI pipeline'), way('B~Model'), way('G~Vault', 'nested'), way('S>X', 'newWork')], told))
    expect(next.press).toMatchObject({ does: 'choose', among: 'CI pipeline or a call to Model' })
    // The press holds the rows of the ways that count, for whoever offers them to press: the stage card.
    expect(next.press).toMatchObject({ ways: next.rows.slice(0, 2) })
    expect(next.rows.map((row) => row.name)).toEqual(['CI pipeline', 'a call to Model', 'a call to Vault from G', 'X from S'])
  })

  it('no name holds the comma of a list: a sentence can join any of them with commas and "or"', () => {
    const ways = [way('B>C'), onOutcome('B~D', 'timedOut'), way('G>H', 'pickUp'), way('S>X', 'newWork')]
    for (const row of nextStep(ask('B', ways, told)).rows) expect(row.name).not.toContain(',')
  })
})
