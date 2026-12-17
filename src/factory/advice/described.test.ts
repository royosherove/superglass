import { produce } from 'immer'
import { afterEach, describe, expect, it } from 'vitest'
import { applyOps } from '../../api/ops'
import type { Op } from '../../api/ops'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory } from '../engine'
import { adviseFactory } from './advice'
import { describedRule, whatItSees } from './described'
import type { DescribedRule, Seen } from './described'
import { diagramOf, intendedFact } from './read'
import { putInForce, takeBackAll } from './rulebook.testkit'
import { gapsDoc } from './testkit'
import type { Finding } from './types'
import { itByTheClock } from '../../testing/time'

/*
 * A rule that is described (described.ts): what it flags, the way it lights, the sentence of a row, the bound of
 * twelve rows, and what it sees where it flags nothing. On the document with gaps: Chat message hands work to
 * Coding agent, which calls RAG DB and hands on to Pull request, Unit tests, Evals, Deploy pipeline, Production.
 */

afterEach(takeBackAll)

/** "Flag every agent that writes to production": the rule most of these tests change one word of. */
const GATE: DescribedRule = {
  code: 'x-gate',
  title: 'Gate before production',
  level: 'warning',
  shapes: { does: ['agent'] },
  reaches: { concept: ['production'] },
  say: '{name} can write to {to} with no gate before it.',
}

/** The rows of a rule in a document, as the list has them once the rule is in force. */
function rowsOf(rule: DescribedRule, doc: ArchDocument = gapsDoc()): Finding[] {
  putInForce(describedRule(rule))
  return adviseFactory(doc, readFactory(doc)).filter((row) => row.code === rule.code)
}

const saidBy = (rule: DescribedRule, doc?: ArchDocument): string[] => rowsOf(rule, doc).map((row) => row.say)

function seenBy(rule: DescribedRule, doc: ArchDocument = gapsDoc()): Seen {
  return whatItSees(rule, doc, readFactory(doc))
}

/** A shipped drawing, with operations laid on it. */
function sample(id: string, ops: Op[] = []): ArchDocument {
  const doc = loadSample(id)
  if (!doc) throw new Error(`The sample "${id}" is not there.`)
  return applyOps(doc, ops).doc
}

/** The shapes of the way that makes the first flagged shape one, by name. */
const wayOf = (rule: DescribedRule, doc: ArchDocument): string[] | undefined => seenBy(rule, doc).flagged[0]?.reach?.stations.map((station) => station.label)

describe('a described rule with "shapes" alone', () => {
  it('flags every shape it names, one row a shape, in the order the drawing is read', () => {
    expect(saidBy({ ...GATE, shapes: { concept: ['production', 'chat-message'] }, reaches: undefined, say: '{name} is flagged.' })).toEqual(['Chat message is flagged.', 'Production is flagged.'])
  })

  it('has its rows under the level and the short name of the description', () => {
    expect(rowsOf({ ...GATE, level: 'hint', reaches: undefined, say: '{name} is flagged.' }).map((row) => [row.id, row.level, row.title])).toEqual([['x-gate:coder', 'hint', 'Gate before production']])
  })
})

describe('a described rule with "reaches"', () => {
  it('flags a shape from which a way of hand-offs leads to a shape it names, and says both names', () => {
    expect(saidBy(GATE)).toEqual(['Coding agent can write to Production with no gate before it.'])
  })

  it('lights the way: its shapes and its hand-offs, the flagged shape first', () => {
    expect(rowsOf(GATE)[0].involves).toEqual({ nodes: ['coder', 'pr', 'unit', 'evals', 'deploy', 'prod'], edges: ['coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'] })
  })

  it('reaches a shape by a call from the last shape of the way, and lights the call with it', () => {
    expect(rowsOf({ ...GATE, shapes: { concept: ['chat-message'] }, reaches: { concept: ['rag-db'] } })[0].involves).toEqual({ nodes: ['chat', 'coder', 'rag'], edges: ['chat-coder', 'coder-rag'] })
  })

  it('names the shape reached by the shortest way where it names several', () => {
    expect(saidBy({ ...GATE, reaches: { concept: ['production', 'pull-request'] } })).toEqual(['Coding agent can write to Pull request with no gate before it.'])
  })

  it('flags no shape for reaching itself', () => {
    expect(saidBy({ ...GATE, shapes: { concept: ['production'] } })).toEqual([])
  })

  // Product is joined to Chat message by a relation, which carries no work.
  it('walks no relation: a connector that carries no work is no way', () => {
    expect(saidBy({ ...GATE, shapes: { concept: ['product-person'] }, reaches: { concept: ['chat-message'] } })).toEqual([])
  })

  it('flags no shape from which no way leads there', () => {
    expect(saidBy({ ...GATE, shapes: { concept: ['production'] }, reaches: { concept: ['chat-message'] } })).toEqual([])
  })

  it('lays a shape\'s name into the sentence as it is: a name that reads like a place is not one', () => {
    const doc = produce(gapsDoc(), (draft) => void (draft.nodes.coder.label = '{to}'))
    expect(saidBy(GATE, doc)).toEqual(['{to} can write to Production with no gate before it.'])
  })
})

describe('a described rule with "without"', () => {
  it('flags no shape whose every way passes a shape it names', () => {
    expect(saidBy({ ...GATE, without: { concept: ['evals'] } })).toEqual([])
  })

  it('still flags a shape that it names itself: the two ends of a way are apart', () => {
    expect(saidBy({ ...GATE, without: { does: ['agent'] } })).toHaveLength(1)
  })

  it('reads the shape that calls the end as on the way', () => {
    expect(saidBy({ ...GATE, shapes: { concept: ['chat-message'] }, reaches: { concept: ['rag-db'] }, without: { does: ['agent'] } })).toEqual([])
  })
})

describe('a described rule at a shape inside a diagram', () => {
  /**
   * "Ticket to merged pull request" where the coding agent also hands on to a Production, with the agent and
   * its pull request wrapped as "Dev team": the agent stands inside, and three hand-offs of the reviewers and
   * the pipeline lead BACK to the shape around it.
   */
  const withWayBack = (): ArchDocument =>
    sample('ticket-to-pull-request', [
      { op: 'addShape', label: 'Production', concept: 'production' },
      { op: 'connect', from: 'Coding agent', to: 'Production' },
      { op: 'wrapShapes', shapes: ['Coding agent', 'Pull request'], label: 'Dev team' },
    ])

  /** Ticket, Coder, Tests, Production in a line, with Coder and Tests wrapped as "Dev team": the way to Production leaves the diagram at Tests. */
  const inALine = (): ArchDocument =>
    sample('tiny', [
      { op: 'addShape', label: 'Ticket', concept: 'new-ticket' },
      { op: 'addShape', label: 'Coder', concept: 'ephemeral-agent' },
      { op: 'addShape', label: 'Tests', concept: 'ci-pipeline' },
      { op: 'addShape', label: 'Production', concept: 'production' },
      { op: 'connect', from: 'Ticket', to: 'Coder' },
      { op: 'connect', from: 'Coder', to: 'Tests' },
      { op: 'connect', from: 'Tests', to: 'Production' },
      { op: 'wrapShapes', shapes: ['Coder', 'Tests'], label: 'Dev team' },
    ])

  it('flags it where a hand-off that comes out of it leads on, though hand-offs lead back to the shape around it', () => {
    expect(saidBy(GATE, withWayBack())).toEqual(['Reviewer agent can write to Production with no gate before it.', 'Coding agent can write to Production with no gate before it.'])
  })

  it('begins the way at the flagged shape, and goes on outside from the shape a hand-off comes out of', () => {
    expect(wayOf(GATE, inALine())).toEqual(['Coder', 'Tests', 'Production'])
  })

  it('lights the way as far as it lies in the shape\'s own diagram: its shapes there and the hand-off between them', () => {
    const doc = inALine()
    const inside = diagramOf(doc, seenBy(GATE, doc).flagged[0].at.diagram)
    const { nodes, edges } = rowsOf(GATE, doc)[0].involves
    expect([nodes.map((id) => inside?.nodes[id].label), edges.map((id) => Object.hasOwn(inside?.edges ?? {}, id))]).toEqual([['Coder', 'Tests'], [true]])
  })

  it('reaches a shape outside by a call that comes out of it', () => {
    expect(wayOf({ ...GATE, shapes: { label: 'Coding agent' }, reaches: { label: 'Tools' } }, withWayBack())).toEqual(['Coding agent', 'Tools'])
  })

  it('passes no shape "without" names on its way out of the diagram', () => {
    expect(saidBy({ ...GATE, without: { label: 'Tests' } }, inALine())).toEqual([])
  })

  // A run carries on what ends inside a shape along the hand-offs of that shape that say no shape inside.
  it('goes on from the shape around it where no hand-off leads on from it: its work ends there and comes out', () => {
    const doc = sample('tiny', [
      { op: 'addShape', label: 'Ticket', concept: 'new-ticket' },
      { op: 'addShape', label: 'Coder', concept: 'ephemeral-agent' },
      { op: 'addShape', label: 'Notes', concept: 'step' },
      { op: 'addShape', label: 'Production', concept: 'production' },
      { op: 'connect', from: 'Ticket', to: 'Coder' },
      { op: 'connect', from: 'Coder', to: 'Notes' },
      { op: 'wrapShapes', shapes: ['Coder', 'Notes'], label: 'Dev team' },
      { op: 'connect', from: 'Dev team', to: 'Production' },
    ])
    expect(wayOf(GATE, doc)).toEqual(['Coder', 'Notes', 'Production'])
  })
})

describe('a described rule where a way comes to a shape with a diagram inside', () => {
  const AGENT: DescribedRule = { ...GATE, shapes: { label: 'Coding agent' } }

  /** "Ticket to merged pull request" where the coding agent hands on to a Production with a Monitor after it, the two wrapped as "Live". */
  const productionInside = (): ArchDocument =>
    sample('ticket-to-pull-request', [
      { op: 'addShape', label: 'Production', concept: 'production' },
      { op: 'addShape', label: 'Monitor', concept: 'step' },
      { op: 'connect', from: 'Coding agent', to: 'Production' },
      { op: 'connect', from: 'Production', to: 'Monitor' },
      { op: 'wrapShapes', shapes: ['Production', 'Monitor'], label: 'Live' },
    ])

  /** The same drawing where an approval gate and a sign-off note stand between the agent and Production, the two wrapped as "Sign-off". */
  const gateInside = (): ArchDocument =>
    sample('ticket-to-pull-request', [
      { op: 'addShape', label: 'Production', concept: 'production' },
      { op: 'addShape', label: 'Approval gate', concept: 'approval-gate' },
      { op: 'addShape', label: 'Sign-off note', concept: 'step' },
      { op: 'connect', from: 'Coding agent', to: 'Approval gate' },
      { op: 'connect', from: 'Approval gate', to: 'Sign-off note' },
      { op: 'connect', from: 'Sign-off note', to: 'Production' },
      { op: 'wrapShapes', shapes: ['Approval gate', 'Sign-off note'], label: 'Sign-off' },
    ])

  it('goes in where its connector says: a shape inside is reached, through the shape around it', () => {
    expect(wayOf(AGENT, productionInside())).toEqual(['Coding agent', 'Live', 'Production'])
  })

  it('lights the way as far as the shape around the one reached, where that stands in the flagged shape\'s diagram', () => {
    const doc = productionInside()
    const { nodes } = rowsOf(AGENT, doc)[0].involves
    expect(nodes.map((id) => doc.nodes[id].label)).toEqual(['Coding agent', 'Live'])
  })

  it('goes through the diagram and on along the hand-off that comes out of a shape inside', () => {
    expect(wayOf(AGENT, gateInside())).toEqual(['Coding agent', 'Sign-off', 'Approval gate', 'Sign-off note', 'Production'])
  })

  it('is barred by a shape inside that "without" names: all that goes in passes it', () => {
    expect(seenBy({ ...AGENT, without: { concept: ['approval-gate'] } }, gateInside())).toMatchObject({ flagged: [], barred: true })
  })

  it('is barred by the shape around a diagram that "without" names: the way does not go in', () => {
    expect(saidBy({ ...AGENT, without: { label: 'Sign-off' } }, gateInside())).toEqual([])
  })

  // "AI software factory": Source control hands on to CI pipeline, whose diagram runs from PR event to Ready for
  // review; no connector says a shape inside, and CI pipeline hands on to Unit tests.
  it('goes in at the diagram\'s ways in where its connector says none, and comes out where the work ends inside', () => {
    const fromSourceControl: DescribedRule = { ...GATE, shapes: { label: 'Source control' }, reaches: { label: 'Evals' } }
    expect(wayOf(fromSourceControl, sample('ai-software-factory'))).toEqual(['Source control', 'CI pipeline', 'PR event', 'Lint', 'All green?', 'Ready for review', 'Unit tests', 'Evals'])
  })

  // There every way to a Production leads through "Deploy pipeline", whose diagram has an approval before it.
  it('flags no agent of a shipped drawing whose every way to production passes the approval inside a shape', () => {
    expect(saidBy({ ...GATE, without: { concept: ['approval-gate'] } }, sample('ai-software-factory'))).toEqual([])
  })

  it('reads the shape it looks at as one shape, whatever is inside it: every connector that leaves it leads on', () => {
    expect(wayOf({ ...GATE, shapes: { label: 'Coding agent' }, reaches: { label: 'Pull request' } }, sample('ai-software-factory'))).toEqual(['Coding agent', 'Pull request'])
  })
})

describe('a described rule where it was marked as intended', () => {
  const marked = (): ArchDocument =>
    produce(gapsDoc(), (draft) => {
      const coder = draft.nodes.coder
      coder.factory = { ...coder.factory, facts: { ...coder.factory?.facts, [intendedFact(GATE.code)]: 'yes' } }
    })

  it('has no row at that shape', () => {
    expect(saidBy(GATE, marked())).toEqual([])
  })

  it('counts the shape as one it would flag', () => {
    expect(seenBy(GATE, marked())).toMatchObject({ flagged: [], marked: 1 })
  })
})

describe('a described rule that flags more than twelve shapes', () => {
  const MANY: DescribedRule = { code: 'x-many', title: 'Many', level: 'hint', shapes: { connected: true }, say: '{name} has a connector.' }
  const factory = (): ArchDocument => sample('ai-software-factory')
  const flagged = (): number => seenBy(MANY, factory()).flagged.length

  it('has a row for each of the first twelve and one row for the rest', () => {
    expect(rowsOf(MANY, factory())).toHaveLength(13)
  })

  it('says of the rest how many they are, eight of them by name and the others by their number', () => {
    const rest = flagged() - 12
    expect(rowsOf(MANY, factory()).at(-1)?.say).toMatch(new RegExp(`^And ${rest} more shapes: ([^,]+, ){7}[^,]+ and ${rest - 8} more\\.$`))
  })

  it('names the row for the rest by the rule, and offers no mark for it: a mark is one shape\'s', () => {
    expect(rowsOf(MANY, factory()).at(-1)).toMatchObject({ id: 'x-many:more', fixes: [], intendedAt: null })
  })
})

describe('what a described rule sees where it flags nothing', () => {
  it('is no shape to look at, where "shapes" names none', () => {
    expect(seenBy({ ...GATE, shapes: { concept: ['approval-gate'] } })).toMatchObject({ looked: [], flagged: [] })
  })

  it('is no shape to reach, where "reaches" names none', () => {
    expect(seenBy({ ...GATE, reaches: { concept: ['approval-gate'] } })).toMatchObject({ ends: [], flagged: [], barred: false })
  })

  it('is no way at all, where none leads to a shape "reaches" names', () => {
    expect(seenBy({ ...GATE, reaches: { concept: ['chat-message'] } })).toMatchObject({ flagged: [], barred: false })
  })

  it('is a way that is barred, where every way passes a shape "without" names', () => {
    expect(seenBy({ ...GATE, without: { concept: ['evals'] } })).toMatchObject({ flagged: [], barred: true })
  })

  it('is a shape to reach that takes no part in a run, where "reaches" names no other', () => {
    const doc = applyOps(gapsDoc(), [{ op: 'addShape', label: 'Customer data', concept: 'shared-filesystem' }]).doc
    expect(seenBy({ ...GATE, reaches: { label: '*data*' } }, doc).apart.map((station) => station.label)).toEqual(['Customer data'])
  })

  it('names no shape that takes no part where a way has a shape to reach', () => {
    const doc = applyOps(gapsDoc(), [{ op: 'addShape', label: 'Production data', concept: 'shared-filesystem' }]).doc
    expect(seenBy({ ...GATE, reaches: { label: 'production*' } }, doc).apart).toEqual([])
  })

  it('has no shapes to reach for a rule that says no "reaches"', () => {
    expect(seenBy({ ...GATE, reaches: undefined, say: '{name} is flagged.' }).ends).toBeNull()
  })
})

describe('how long one look of a described rule takes', () => {
  /** A line of shapes with a way back every twenty and an agent every ten: no diagram inside, so every shape stands in one diagram. */
  const line = (shapes: number): ArchDocument => {
    const ops: Op[] = []
    for (let i = 0; i < shapes; i++) ops.push({ op: 'addShape', label: `S${i}`, concept: i % 10 === 3 ? 'ephemeral-agent' : 'step' })
    for (let i = 0; i + 1 < shapes; i++) ops.push({ op: 'connect', from: `S${i}`, to: `S${i + 1}` })
    for (let i = 20; i < shapes; i += 20) ops.push({ op: 'connect', from: `S${i}`, to: `S${i - 15}` })
    return sample('tiny', ops)
  }

  /** A rule that looks at every connected shape, each of them one to reach. */
  const wide: DescribedRule = { ...GATE, shapes: { connected: true }, reaches: { connected: true } }

  it('flags over 190 of two hundred shapes, each of them one to reach', () => {
    const doc = line(200)
    expect(whatItSees(wide, doc, readFactory(doc)).flagged.length).toBeGreaterThan(190)
  })

  // One search for each pair of a shape looked at and a shape to reach took a second here, and eight times as
  // long for each doubling of the drawing: a rule is asked at every change of a drawing (the specification's
  // 5.5: 5 ms for 100 shapes).
  itByTheClock('looks at two hundred shapes, each of them one to reach, in under 10 ms', () => {
    const doc = line(200)
    const graph = readFactory(doc)
    // The typical look of forty, and the best of three such rounds: a bound on the clock is never read from one
    // go on a machine many test runs share.
    const typical = (): number => {
      const times: number[] = []
      for (let run = 0; run < 40; run++) {
        const start = performance.now()
        whatItSees(wide, doc, graph)
        times.push(performance.now() - start)
      }
      times.sort((a, b) => a - b)
      return times[Math.floor(times.length / 2)]
    }
    expect(Math.min(typical(), typical(), typical())).toBeLessThan(10)
  })
})
