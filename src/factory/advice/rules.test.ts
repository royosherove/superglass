import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import type { ArchDocument, EdgeFactory, ID, NodeFactory, SubDiagram } from '../../model/types'
import { readFactory, simulate } from '../engine'
import { NOT_CONNECTED, PROBLEM_LEVELS } from '../engine/problems'
import { factoryDoc } from '../engine/testkit'
import { adviseFactory } from './advice'
import { carriesWork, isEntry, LEVELS, RULES, scopesOf, standInOf, wayBackOf, worksHere } from './rules'
import type { Sighting } from './rules'
import { gapsDoc } from './testkit'
import type { BuildCode, Finding } from './types'

/* ------------------------------------------------------------------ helpers */

interface Drawn {
  id: ID
  concept?: string
  label?: string
  x?: number
  z?: number
  run?: Partial<NodeFactory>
  inside?: ID
}
type Joined = { from: ID; to: ID; run?: Partial<EdgeFactory> }

function fill(content: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: ID, theme: string, shapes: readonly Drawn[], connectors: readonly Joined[]): void {
  shapes.forEach((spec, index) => {
    const node = createNode({
      id: spec.id,
      layerId,
      x: spec.x ?? index * 240,
      z: spec.z ?? 0,
      theme,
      ...(spec.concept ? { concept: spec.concept } : { kind: 'roundedBox' as const }),
      ...(spec.label === undefined ? (spec.concept ? {} : { label: spec.id }) : { label: spec.label }),
    })
    if (spec.run) node.factory = spec.run
    if (spec.inside) node.explodesTo = spec.inside
    content.nodes[node.id] = node
  })
  for (const spec of connectors) {
    const edge = createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to })
    if (spec.run) edge.factory = spec.run
    content.edges[edge.id] = edge
  }
}

/** A document of concept shapes, left to right, with nothing stored but what `run` says. `inner`: the diagrams inside shapes. */
function drawn(shapes: readonly Drawn[], connectors: readonly Joined[], inner: Record<ID, { shapes: readonly Drawn[]; connectors: readonly Joined[] }> = {}): ArchDocument {
  const doc = createDocument('Drawn')
  fill(doc, doc.groundLayerId, doc.settings.shapeTheme, shapes, connectors)
  const diagrams: Record<ID, SubDiagram> = {}
  for (const [id, content] of Object.entries(inner)) {
    const sub: SubDiagram = { id, name: id, layers: [{ ...doc.layers[0], id: `${id}-layer` }], groundLayerId: `${id}-layer`, nodes: {}, edges: {}, views: [] }
    fill(sub, sub.groundLayerId, doc.settings.shapeTheme, content.shapes, content.connectors)
    diagrams[id] = sub
  }
  if (Object.keys(diagrams).length > 0) doc.diagrams = diagrams
  return doc
}

function rule(code: BuildCode): (doc: ArchDocument) => Sighting[] {
  const found = RULES.find((one) => one.code === code)
  if (!found) throw new Error(`no rule ${code}`)
  return (doc) => found.find(doc, readFactory(doc))
}

function rows(doc: ArchDocument, code: string): Finding[] {
  return adviseFactory(doc, readFactory(doc)).filter((finding) => finding.code === code)
}

/** "Not connected" is the engine's `unreached` at shapes with no connector that carries work: the rows of the list that say it. */
function notConnected(doc: ArchDocument): Finding[] {
  return rows(doc, 'unreached').filter((finding) => finding.title === 'Not connected')
}

/** The shapes "Not connected" names, of every diagram. */
function loose(doc: ArchDocument): ID[] {
  return notConnected(doc).flatMap((finding) => finding.all.map((ref) => ('node' in ref ? ref.node : '')))
}

/** "Starts nothing" is the engine's `sourceGoesNowhere`: the rows of the list that say it. */
function startsNothing(doc: ArchDocument): Finding[] {
  return rows(doc, 'sourceGoesNowhere')
}

const line = [
  { id: 'chat', concept: 'chat-message' },
  { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
]

/* -------------------------------------------------------------------- the list */

describe('the rules', () => {
  it('are A3, A5 and A6, in the order of the design\'s table: A1 and A2 are the engine\'s now', () => {
    expect(RULES.map((one) => `${one.number} ${one.code}`)).toEqual(['A3 releaseWithoutReview', 'A5 softOutcomeLost', 'A6 storeNeverRead', 'A15 startsInsideHoldsNothing', 'A16 wayInNotSaid', 'A17 leavesAsOnePart'])
  })

  it('are ideas, every one: nothing but the engine\'s codes stands under "Worth fixing"', () => {
    for (const one of RULES) expect(LEVELS[one.code], one.code).toBe('hint')
    const doc = gapsDoc()
    for (const one of RULES) for (const sight of one.find(doc, readFactory(doc))) expect(sight.level, sight.code).toBe('hint')
  })

  it('the group of every code is the level of 3.2, the same table the engine gives its problems their level by', () => {
    // One table in two places (docs/design/ai-factory-spec.md, 3.2, "Levels"): where they differ this says so.
    for (const [code, level] of Object.entries(PROBLEM_LEVELS)) expect(LEVELS[code as keyof typeof PROBLEM_LEVELS], code).toBe(level)
    // `unreached` at a shape with no connector that carries work is an idea, "Not connected", on both sides.
    expect(NOT_CONNECTED).toBe('hint')
    expect(Object.keys(LEVELS).sort()).toEqual([...Object.keys(PROBLEM_LEVELS), ...RULES.map((one) => one.code)].sort())
  })

  it('find, on the document with the gaps of walk 1, what the walk says', () => {
    const doc = gapsDoc()
    expect(RULES.map((one) => one.find(doc, readFactory(doc)).map((sight) => `${sight.code} ${'node' in sight.at ? sight.at.node : ''}`))).toEqual([
      ['releaseWithoutReview prod'],
      [],
      ['storeNeverRead rag'],
      [],
      [],
      [],
    ])
    expect(loose(doc)).toEqual(['flag', 'monitoring'])
    expect(startsNothing(doc).map((row) => row.at)).toEqual([{ node: 'product' }])
  })
})

/* ------------------------------------------------------------------------- A1 */

describe('"Not connected" (was A1): the engine\'s unreached at a shape with no connector that carries work', () => {
  const doc = (more: readonly Drawn[] = [], joined: readonly Joined[] = []): ArchDocument =>
    drawn([...line, { id: 'alone', concept: 'monitoring', z: 240 }, ...more], [{ from: 'chat', to: 'agent' }, ...joined])

  it('is an idea about a shape that takes part and has no hand-off, call or use at either end', () => {
    const [row] = notConnected(doc())
    expect(row.level).toBe('hint')
    expect(row.code).toBe('unreached')
    expect(row.title).toBe('Not connected')
    expect(row.say).toBe('Monitoring has no connector that carries work, so nothing in a run reaches it.')
    expect(row.intendedAt).toEqual({ node: 'alone' })
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Leave it out of runs', 'That is intended'])
  })

  it('counts a relation as no connector, and is silent once anything carries work to or from the shape', () => {
    expect(loose(doc([], [{ from: 'agent', to: 'alone', run: { role: 'link' } }]))).toHaveLength(1)
    expect(loose(doc([], [{ from: 'agent', to: 'alone', run: { role: 'call' } }]))).toHaveLength(0)
    expect(loose(doc([], [{ from: 'alone', to: 'agent', run: { role: 'uses' } }]))).toHaveLength(0)
  })

  it('leaves out what takes no part, and what starts work (A2 says that)', () => {
    expect(loose(doc([{ id: 'zone', concept: 'sandbox', z: 480 }, { id: 'budget', concept: 'budget', z: 480, x: 240 }, { id: 'schedule', concept: 'schedule', z: 480, x: 480 }]))).toEqual(['alone'])
  })

  it('is one row for all the shapes of a diagram: up to four by name, more by their number and then their names', () => {
    const many = (count: number): Drawn[] => Array.from({ length: count }, (_, index) => ({ id: `m${index}`, concept: 'monitoring', label: `Lone ${index + 1}`, z: 480, x: index * 240 }))
    expect(notConnected(doc(many(2))).map((row) => row.say)).toEqual([
      'Monitoring, Lone 1 and Lone 2 have no connector that carries work, so nothing in a run reaches them.',
    ])
    const [six] = notConnected(doc(many(5)))
    expect(six.say).toBe('6 shapes have no connector that carries work, so nothing in a run reaches them: Monitoring, Lone 1, Lone 2, Lone 3, Lone 4 and Lone 5.')
    expect(six.all).toHaveLength(6)
    expect(six.fixes[0].label).toBe('Leave them out of runs')
    const [twelve] = notConnected(doc(many(11)))
    expect(twelve.say).toBe('12 shapes have no connector that carries work, so nothing in a run reaches them: Monitoring, Lone 1, Lone 2, Lone 3, Lone 4, Lone 5, Lone 6, Lone 7 and 4 more.')
  })

  it('is a row of its own in each diagram, and never about the way into a diagram', () => {
    const nested = drawn([...line, { id: 'ci', concept: 'ci-pipeline', inside: 'inner' }, { id: 'alone', concept: 'monitoring', z: 240 }], [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'ci' }], {
      inner: { shapes: [{ id: 'lint', concept: 'unit-tests', label: 'Lint' }, { id: 'stray', concept: 'monitoring', label: 'Stray', z: 240 }], connectors: [] },
    })
    // Named by its diagram, so that the row keeps its id when its first shape is connected.
    expect(notConnected(nested).map((row) => [row.id, row.say])).toEqual([
      ['unreached:*', 'Monitoring has no connector that carries work, so nothing in a run reaches it.'],
      ['unreached:inner/*', 'Stray has no connector that carries work, so nothing in a run reaches it.'],
    ])
  })
})

/* ------------------------------------------------------------------------- A2 */

describe('"Starts nothing" (was A2): the engine\'s sourceGoesNowhere', () => {
  it('is an idea about a shape that starts work by what it is and has no hand-off out', () => {
    const doc = drawn([...line, { id: 'alarm', concept: 'alarm', z: 240 }], [{ from: 'chat', to: 'agent' }])
    const [row] = startsNothing(doc)
    expect(row.level).toBe('hint')
    expect(row.title).toBe('Starts nothing')
    expect(row.id).toBe('sourceGoesNowhere:alarm')
    expect(row.say).toBe('Alarm starts incidents, but no hand-off leads on from it, so it sends nothing.')
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Leave it out of runs', 'That is intended'])
    expect(row.intendedAt).toEqual({ node: 'alarm' })
    // Said once, whether the engine says it, the reading here, or both.
    expect(startsNothing(doc)).toHaveLength(1)
  })

  it('offers the one relation that leads on, and only when there is exactly one', () => {
    const one = drawn([...line, { id: 'product', concept: 'product-person', z: 240 }], [{ from: 'chat', to: 'agent' }, { from: 'product', to: 'chat', run: { role: 'link' } }])
    expect(startsNothing(one)[0].say).toBe('Product starts requests, but no hand-off leads on from it, so it sends nothing.')
    expect(startsNothing(one)[0].fixes.map((fix) => fix.label)).toEqual(['Leave it out of runs', 'Let its requests go to Chat message', 'That is intended'])
    const two = drawn(
      [...line, { id: 'product', concept: 'product-person', z: 240 }],
      [{ from: 'chat', to: 'agent' }, { from: 'product', to: 'chat', run: { role: 'link' } }, { from: 'product', to: 'agent', run: { role: 'link' } }],
    )
    expect(startsNothing(two)[0].fixes.map((fix) => fix.label)).toEqual(['Leave it out of runs', 'That is intended'])
  })

  it('is silent for a start that hands work on, and for the shape that only stands in as the start', () => {
    expect(startsNothing(drawn(line, [{ from: 'chat', to: 'agent' }]))).toHaveLength(0)
    const standIn = factoryDoc([{ id: 'Only' }], [])
    expect(standInOf(readFactory(standIn))?.label).toBe('Only')
    expect(startsNothing(standIn)).toHaveLength(0)
    expect(notConnected(standIn)).toHaveLength(0)
  })
})

/* ------------------------------------------------------------------------- A3 */

describe('A3 releaseWithoutReview', () => {
  const way = (middle: readonly Drawn[], joined: readonly Joined[] = [], more: readonly Drawn[] = []): ArchDocument => {
    const ids = ['chat', 'agent', ...middle.map((shape) => shape.id), 'prod']
    return drawn(
      [...line, ...middle, { id: 'prod', concept: 'production' }, ...more],
      [...ids.slice(0, -1).map((id, index) => ({ from: id, to: ids[index + 1] })), ...joined],
    )
  }

  it('is an idea: a way from a start to a release point with no review on it, said at the release point', () => {
    const [row] = rows(way([{ id: 'tests', concept: 'unit-tests' }]), 'releaseWithoutReview')
    expect(row.level).toBe('hint')
    expect(row.at).toEqual({ node: 'prod' })
    expect(row.say).toBe('Work can reach Production without a review: nobody, agent or person, judges it on the way from Chat message.')
    expect(row.involves.nodes).toEqual(['chat', 'agent', 'tests', 'prod'])
    expect(row.intendedAt).toEqual({ node: 'prod' })
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Add a reviewer after Unit tests', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'])
  })

  it('puts the reviewer before the release point when no check comes before it', () => {
    const [row] = rows(way([{ id: 'pr', concept: 'pull-request' }]), 'releaseWithoutReview')
    expect(row.fixes[0].label).toBe('Add a reviewer before Production')
    expect(row.fixes[0].say).toBe('Added Reviewer before Production: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.')
  })

  it('is silent when a person, a reviewer agent or an evaluator judges the work on the way', () => {
    for (const concept of ['reviewer', 'reviewer-agent', 'evaluator', 'code-review', 'approval-gate']) {
      expect(rule('releaseWithoutReview')(way([{ id: 'judge', concept }])), concept).toHaveLength(0)
    }
    // A check worked by code is not a review.
    expect(rule('releaseWithoutReview')(way([{ id: 'judge', concept: 'unit-tests' }]))).toHaveLength(1)
  })

  it('is silent when a shape on the way asks a person, through an inbox somebody serves', () => {
    const asks = way(
      [{ id: 'tests', concept: 'unit-tests' }],
      [{ from: 'agent', to: 'inbox' }, { from: 'inbox', to: 'approver' }],
      [{ id: 'inbox', concept: 'inbox', z: 240 }, { id: 'approver', concept: 'approval-gate', z: 240, x: 240 }],
    )
    expect(rule('releaseWithoutReview')(asks)).toHaveLength(0)
  })

  it('takes a risk router for a judge when what it singles out goes to a review, and not otherwise', () => {
    const routed = (to: string): ArchDocument =>
      way([{ id: 'router', concept: 'risk-router' }], [{ from: 'router', to: 'side', run: { on: 'risky' } }, { from: 'side', to: 'prod' }], [{ id: 'side', concept: to, z: 240 }])
    expect(rule('releaseWithoutReview')(routed('reviewer'))).toHaveLength(0)
    expect(rule('releaseWithoutReview')(routed('pull-request'))).toHaveLength(1)
  })

  it('still speaks when one of two ways goes round the review, and lights that way', () => {
    const doc = way([{ id: 'review', concept: 'reviewer' }], [{ from: 'agent', to: 'hotfix' }, { from: 'hotfix', to: 'prod' }], [{ id: 'hotfix', concept: 'pull-request', label: 'Hotfix', z: 240 }])
    const [sight] = rule('releaseWithoutReview')(doc)
    expect(sight.involves.nodes).toEqual(['chat', 'agent', 'hotfix', 'prod'])
  })

  it('is said once for a way, at its last release point, and the fix goes in front of its first', () => {
    const doc = way([{ id: 'tests', concept: 'unit-tests' }, { id: 'merge', concept: 'merge-queue' }, { id: 'deploy', concept: 'cd-pipeline' }])
    const found = rows(doc, 'releaseWithoutReview')
    expect(found.map((row) => row.at)).toEqual([{ node: 'prod' }])
    expect(found[0].fixes[0].label).toBe('Add a reviewer after Unit tests')
  })

  it('says a release point before the review, and not the one behind it', () => {
    const doc = way([{ id: 'merge', concept: 'merge-queue' }, { id: 'review', concept: 'reviewer' }])
    expect(rule('releaseWithoutReview')(doc).map((sight) => sight.at)).toEqual([{ node: 'merge' }])
  })

  it('takes a basic shape for a release point by the whole word in its name', () => {
    const named = (label: string): ArchDocument => drawn([...line, { id: 'end', label }], [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'end' }])
    expect(rule('releaseWithoutReview')(named('Deploy to production'))).toHaveLength(1)
    expect(rule('releaseWithoutReview')(named('Released notes'))).toHaveLength(0)
  })

  it('does not take a shape for a review by what stands in the diagram inside it (walk 1: the way through CI pipeline)', () => {
    const inner = (concept: string, more: readonly Joined[] = []): ArchDocument =>
      drawn([...line, { id: 'ci', concept: 'ci-pipeline', inside: 'inner' }, { id: 'prod', concept: 'production' }], [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'ci' }, { from: 'ci', to: 'prod' }], {
        inner: {
          shapes: [{ id: 'lint', concept: 'unit-tests', label: 'Lint' }, { id: 'judge', concept }, { id: 'pack', label: 'Package' }],
          connectors: [{ from: 'lint', to: 'judge' }, { from: 'judge', to: 'pack' }, ...more],
        },
      })
    // As in "AI software factory": every way through the inside of CI pipeline ends at an evaluator, "All green?".
    for (const concept of ['evaluator', 'reviewer', 'evals']) {
      const found = rule('releaseWithoutReview')(inner(concept))
      expect(found.map((sight) => sight.say), concept).toEqual(['Work can reach Production without a review: nobody, agent or person, judges it on the way from Chat message.'])
      expect(found[0].involves.nodes, concept).toEqual(['chat', 'agent', 'ci', 'prod'])
    }
    // The pipeline itself made a review, by who works it, is one.
    const reviewed = inner('evaluator')
    reviewed.nodes.ci.factory = { by: 'agent' }
    expect(rule('releaseWithoutReview')(reviewed)).toHaveLength(0)
  })

  it('takes a shape with a release point in the diagram inside it for a release point, and puts the fix in front of that shape', () => {
    const doc = drawn(
      [...line, { id: 'ci', concept: 'ci-pipeline', inside: 'inner', run: { outcomes: { passed: 1 } } }, { id: 'prod', concept: 'production' }],
      [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'ci' }, { from: 'ci', to: 'prod' }],
      { inner: { shapes: [{ id: 'build', concept: 'unit-tests', label: 'Build', run: { outcomes: { passed: 1 } } }, { id: 'canary', concept: 'production', label: 'Canary production' }], connectors: [{ from: 'build', to: 'canary' }] } },
    )
    const [row] = rows(doc, 'releaseWithoutReview')
    // Said once, at the last release point of the way; CI pipeline is the first, so the reviewer goes before it.
    expect(row.at).toEqual({ node: 'prod' })
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Add a reviewer before CI pipeline', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'])
  })

  // Two starts, the second drawn nearer the release point: Chat message (north-west) reads first.
  const twoStarts = (): ArchDocument =>
    drawn(
      [
        { id: 'chat', concept: 'chat-message', x: 0, z: 0 },
        { id: 'agent', concept: 'always-on-agent', label: 'Coding agent', x: 240, z: 0 },
        { id: 'pr', concept: 'pull-request', x: 480, z: 0 },
        { id: 'tests', concept: 'unit-tests', x: 720, z: 400 },
        { id: 'prod', concept: 'production', x: 960, z: 400 },
        { id: 'timer', concept: 'schedule', x: 480, z: 400 },
      ],
      [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'pr' }, { from: 'pr', to: 'tests' }, { from: 'tests', to: 'prod' }, { from: 'timer', to: 'tests' }],
    )

  it('names the first start in reading order that has such a way, though a later start is nearer the release point', () => {
    const [sight] = rule('releaseWithoutReview')(twoStarts())
    expect(sight.say).toBe('Work can reach Production without a review: nobody, agent or person, judges it on the way from Chat message.')
    expect(sight.involves.nodes).toEqual(['chat', 'agent', 'pr', 'tests', 'prod'])
    // With a review on the first start's way the next start is named, and its way lit.
    const reviewed = twoStarts()
    reviewed.nodes.pr = createNode({ id: 'pr', concept: 'reviewer', layerId: reviewed.groundLayerId, x: 480, z: 0, theme: reviewed.settings.shapeTheme })
    const [next] = rule('releaseWithoutReview')(reviewed)
    expect(next.say).toBe('Work can reach Production without a review: nobody, agent or person, judges it on the way from Schedule.')
    expect(next.involves.nodes).toEqual(['timer', 'tests', 'prod'])
  })

  it('is an idea, listed after what is worth fixing, whatever shape its way starts at', () => {
    const list = adviseFactory(twoStarts(), readFactory(twoStarts()))
    expect(list.filter((finding) => finding.level === 'warning').map((finding) => finding.id)).toEqual(['badEndsHere:tests:failed'])
    expect(list.filter((finding) => finding.level === 'hint').map((finding) => finding.id)).toEqual(['releaseWithoutReview:prod'])
    expect(list.map((finding) => finding.id)).toEqual(['badEndsHere:tests:failed', 'releaseWithoutReview:prod'])
  })
})

/* ------------------------------------------------------------------------- A5 */

describe('A5 softOutcomeLost', () => {
  const reviewed = (joined: readonly Joined[]): ArchDocument =>
    drawn([...line, { id: 'review', concept: 'reviewer' }, { id: 'done', concept: 'pull-request', label: 'Merged' }], [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'review' }, ...joined])

  it('is an idea: changed work that goes on as if approved', () => {
    const [row] = rows(reviewed([{ from: 'review', to: 'done' }]), 'softOutcomeLost')
    expect(row.level).toBe('hint')
    expect(row.id).toBe('softOutcomeLost:review:changed')
    expect(row.say).toBe('Reviewer can send work back as changed, but no connector takes changed work, so it goes on as if approved.')
    expect(row.outcome).toBe('changed')
    expect(row.intendedAt).toEqual({ node: 'review' })
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Send changed work back to Coding agent', 'That is intended'])
  })

  it('says the work would end there when no hand-off takes whatever comes', () => {
    const [row] = rows(reviewed([{ from: 'review', to: 'done', run: { on: 'approved' } }]), 'softOutcomeLost')
    expect(row.say).toBe('Reviewer can send work back as changed, but no connector takes changed work, so the work would end there as if it were done.')
  })

  it('is silent when a hand-off asks for the outcome, and for a reviewer that is only called', () => {
    expect(rule('softOutcomeLost')(reviewed([{ from: 'review', to: 'done', run: { on: 'approved' } }, { from: 'review', to: 'agent', run: { on: 'changed' } }]))).toHaveLength(0)
    const called = drawn([...line, { id: 'review', concept: 'reviewer-agent' }], [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'review', run: { role: 'call' } }])
    expect(worksHere(readFactory(called), readFactory(called).stations.get('review') as never)).toBe(false)
    expect(rule('softOutcomeLost')(called)).toHaveLength(0)
  })

  it('makes one row of two reviewers behind the same agent', () => {
    const doc = drawn(
      [...line, { id: 'r1', concept: 'reviewer' }, { id: 'r2', concept: 'domain-owner', label: 'Domain owner' }, { id: 'done', concept: 'pull-request', label: 'Merged' }],
      [{ from: 'chat', to: 'agent' }, { from: 'agent', to: 'r1' }, { from: 'r1', to: 'r2' }, { from: 'r2', to: 'done' }],
    )
    expect(rows(doc, 'softOutcomeLost').map((row) => row.say)).toEqual(['Reviewer and Domain owner can send work back as changed, but no connector takes changed work, so it goes on as if approved.'])
  })
})

describe('A5 softOutcomeLost, where the verdict is not lost (CORE R9, R10)', () => {
  // A person who is only reached by a call through an inbox: Reply agent calls the Inbox, which hands the call on.
  const asked = (more: readonly Joined[] = []): ArchDocument =>
    drawn(
      [
        { id: 'mail', concept: 'chat-message', label: 'Incoming email' },
        { id: 'agent', concept: 'always-on-agent', label: 'Reply agent' },
        { id: 'sent', label: 'Reply sent' },
        { id: 'again', label: 'Rewritten' },
        { id: 'inbox', concept: 'inbox', z: 240 },
        { id: 'owner', concept: 'human-in-the-loop', label: 'Account owner', z: 240 },
        { id: 'other', concept: 'always-on-agent', label: 'Mail agent', z: 480 },
      ],
      [
        { from: 'mail', to: 'agent', run: { role: 'flow' } },
        { from: 'agent', to: 'sent', run: { role: 'flow' } },
        { from: 'agent', to: 'again', run: { role: 'flow', on: 'changed' } },
        { from: 'agent', to: 'inbox', run: { role: 'call' } },
        { from: 'inbox', to: 'owner', run: { role: 'flow' } },
        { from: 'mail', to: 'other', run: { role: 'flow' } },
        ...more,
      ],
    )

  it('says nothing at a person who only answers a call that an inbox passes on: the verdict goes back to the caller', () => {
    const doc = asked()
    const g = readFactory(doc)
    expect(worksHere(g, g.stations.get('owner') as never)).toBe(false)
    expect(worksHere(g, g.stations.get('inbox') as never)).toBe(false)
    expect(rule('softOutcomeLost')(doc)).toHaveLength(0)
    // Whether or not the engine lists the person's rejection as ending there: in a run it goes back to the caller, whose row says it.
    expect(adviseFactory(doc, g).filter((finding) => finding.code === 'badEndsHere').map((finding) => finding.id)).toEqual(['badEndsHere:agent:rejected'])
  })

  it('still speaks when work is handed to that inbox as well: then some work does stand at the person', () => {
    const doc = asked([{ from: 'other', to: 'inbox', run: { role: 'flow' } }])
    const g = readFactory(doc)
    expect(worksHere(g, g.stations.get('owner') as never)).toBe(true)
    expect(rows(doc, 'softOutcomeLost').map((row) => row.say)).toEqual([
      'Account owner can send work back as changed, but no connector takes changed work, so the work would end there as if it were done.',
    ])
  })

  // Block B8: review lanes in front of a shape that waits for every part and reads what they agreed on.
  const lanes = (more: readonly Joined[] = []): ArchDocument =>
    drawn(
      [
        ...line,
        { id: 'fan', label: 'Fan out', run: { sends: 'all' } },
        { id: 'a', concept: 'reviewer-agent', label: 'Correctness', z: -200 },
        { id: 'b', concept: 'reviewer-agent', label: 'Security', z: 200 },
        { id: 'join', label: 'Join', run: { joins: true } },
        { id: 'merged', label: 'Merged' },
        { id: 'gate', label: 'Gate' },
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 'fan' },
        { from: 'fan', to: 'a' },
        { from: 'fan', to: 'b' },
        { from: 'a', to: 'join' },
        { from: 'b', to: 'join' },
        { from: 'join', to: 'merged', run: { on: 'approved' } },
        { from: 'join', to: 'gate' },
        ...more,
      ],
    )

  it('says nothing at lanes in front of a join that hands the verdict on: one hand-off asks for approved, a plain one takes the rest', () => {
    expect(rule('softOutcomeLost')(lanes())).toHaveLength(0)
  })

  // The same lanes, and what leaves the join: `out` replaces its two hand-offs.
  const behind = (out: readonly Joined[]): ArchDocument => {
    const doc = lanes(out)
    delete doc.edges['join-merged']
    delete doc.edges['join-gate']
    for (const spec of out) doc.edges[`${spec.from}-${spec.to}`] = Object.assign(createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to }), spec.run ? { factory: spec.run } : {})
    return doc
  }

  it('speaks at the lanes when the join only hands on whatever comes: changed work goes on as if approved (R10, R11)', () => {
    expect(rows(behind([{ from: 'join', to: 'merged' }]), 'softOutcomeLost').map((row) => [row.id, row.say])).toEqual([
      ['softOutcomeLost:a:changed', 'Correctness and Security can send work back as changed, but no connector takes changed work, so it goes on as if approved.'],
    ])
  })

  it('speaks at the lanes when the join asks for approved only: changed work would end at the join, counted as done', () => {
    const doc = behind([{ from: 'join', to: 'merged', run: { on: 'approved' } }])
    const [row, ...more] = rows(doc, 'softOutcomeLost')
    expect(more).toHaveLength(0)
    expect(row.say).toBe('Correctness and Security can send work back as changed, but no connector takes changed work, so the work would end at Join as if it were done.')
    expect(row.all).toEqual([{ node: 'a' }, { node: 'b' }])
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Send changed work back to Coding agent', 'That is intended'])
  })

  it('speaks at the join about mixed when it asks for what its lanes say and not for mixed, and is silent once it does', () => {
    const asked: Joined[] = [{ from: 'join', to: 'merged', run: { on: 'approved' } }, { from: 'join', to: 'gate', run: { on: 'changed' } }]
    const [row, ...more] = rows(behind(asked), 'softOutcomeLost')
    expect(more).toHaveLength(0)
    expect(row.id).toBe('softOutcomeLost:join:mixed')
    expect(row.say).toBe('Join can leave as mixed when its parts disagree, but no connector takes mixed work, so the work would end there as if it were done.')
    expect(row.intendedAt).toEqual({ node: 'join' })
    // Mixed work goes back to whoever did the work, upstream of the lanes, never to a lane.
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Send mixed work back to Coding agent', 'That is intended'])
    expect(rule('softOutcomeLost')(behind([...asked, { from: 'join', to: 'agent', run: { on: 'mixed' } }]))).toHaveLength(0)
    // Lanes that can only agree make nothing mixed.
    const agreed = behind(asked)
    agreed.nodes.a.factory = { outcomes: { approved: 1 } }
    agreed.nodes.b.factory = { outcomes: { approved: 1 } }
    expect(rule('softOutcomeLost')(agreed)).toHaveLength(0)
  })

  it('says nothing of mixed at a join with outcomes of its own, which never leaves as mixed: an idea says what a run can do', () => {
    // "All green?" of the examples: it waits for every part and then passes or fails by its own shares.
    const asked: Joined[] = [{ from: 'join', to: 'merged', run: { on: 'approved' } }, { from: 'join', to: 'gate', run: { on: 'changed' } }]
    const mixedAt = (doc: ArchDocument): number => {
      const graph = readFactory(doc)
      const run = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'load' })
      return run.spans.filter((span) => span.kind === 'work' && span.at === 'join' && span.outcome === 'mixed').length
    }
    // With no outcomes of its own the join leaves with what its parts agreed on, and a run does end visits there as mixed.
    const agreed = behind(asked)
    expect(rows(agreed, 'softOutcomeLost').map((row) => row.id)).toEqual(['softOutcomeLost:join:mixed'])
    expect(mixedAt(agreed)).toBeGreaterThan(0)
    // With outcomes of its own it ends as they say, and both have a way on: nothing is said of the join.
    const own = behind(asked)
    own.nodes.join.factory = { joins: true, outcomes: { approved: 0.85, changed: 0.15 } }
    expect(mixedAt(own)).toBe(0)
    expect(rows(own, 'softOutcomeLost').map((row) => [row.id, row.say])).toEqual([
      // What a lane sends back goes no further than such a join: it is said of the lanes, as at any other shape.
      ['softOutcomeLost:a:changed', 'Correctness and Security can send work back as changed, but no connector takes changed work, so it goes on as if approved.'],
    ])
  })

  it('still speaks at a lane that also hands on past the join', () => {
    const found = rule('softOutcomeLost')(lanes([{ from: 'a', to: 'gate' }]))
    expect(found.map((sight) => sight.at)).toEqual([{ node: 'a' }])
  })
})

/* ------------------------------------------------------------------------- A6 */

describe('A6 storeNeverRead', () => {
  const stored = (concept: string, joined: readonly Joined[]): ArchDocument =>
    drawn([...line, { id: 'store', concept, z: 240 }], [{ from: 'chat', to: 'agent' }, ...joined])
  const write: Joined = { from: 'agent', to: 'store', run: { role: 'call', carries: 'memory' } }

  it('is an idea, also for a memory that is written and never read', () => {
    const [row] = rows(stored('long-term-memory', [write]), 'storeNeverRead')
    expect(row.level).toBe('hint')
    expect(row.say).toBe('Nothing reads Long-term memory: work is written to it and never used.')
    expect(row.involves).toEqual({ nodes: ['store', 'agent'], edges: ['agent-store'] })
    expect(row.intendedAt).toEqual({ node: 'store' })
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Let Coding agent read it', 'That is intended'])
  })

  it('is an idea for another store', () => {
    const [row] = rows(stored('rag-db', [write]), 'storeNeverRead')
    expect(row.level).toBe('hint')
    expect(row.say).toBe('Nothing reads RAG DB: work is written to it and never used.')
  })

  it('is silent once something reads the store, and for a store nothing writes that is not a memory', () => {
    expect(rule('storeNeverRead')(stored('long-term-memory', [write, { from: 'chat', to: 'store', run: { role: 'call', carries: 'context' } }]))).toHaveLength(0)
    expect(rule('storeNeverRead')(stored('rag-db', [{ from: 'agent', to: 'store', run: { role: 'uses' } }]))).toHaveLength(0)
  })

  it('says a memory that is neither read nor written, and leaves a store with no connector to "Not connected"', () => {
    // A connector that carries work at the memory and neither reads nor writes it: a call the memory itself makes.
    const [sight] = rule('storeNeverRead')(stored('long-term-memory', [{ from: 'store', to: 'agent', run: { role: 'call' } }]))
    expect(sight.say).toBe('Nothing reads Long-term memory, and nothing writes to it.')
    // By the lenses' rule (2.7) every connector into a store that does not write it reads it: a use, too.
    expect(rule('storeNeverRead')(stored('long-term-memory', [{ from: 'agent', to: 'store', run: { role: 'uses' } }]))).toHaveLength(0)
    const alone = stored('long-term-memory', [])
    expect(rule('storeNeverRead')(alone)).toHaveLength(0)
    expect(loose(alone)).toEqual(['store'])
  })
})

/* ----------------------------------------------------------- what the rules read */

describe('what the rules read of the graph', () => {
  it('every diagram once, the main one first, also when two shapes share the diagram inside', () => {
    const doc = factoryDoc(
      [
        { id: 'Chat', role: 'source' },
        { id: 'One', inside: 'shared' },
        { id: 'Two', inside: 'shared' },
      ],
      [
        { id: 'e1', from: 'Chat', to: 'One' },
        { id: 'e2', from: 'One', to: 'Two' },
      ],
      { shared: { shapes: [{ id: 'Lint' }, { id: 'Loose' }], connectors: [] } },
    )
    const graph = readFactory(doc)
    expect(scopesOf(graph).map((scope) => [scope.scope, scope.diagram, scope.stations.map((s) => s.nodeId)])).toEqual([
      ['', null, ['Chat', 'One', 'Two']],
      ['One', 'shared', ['Lint', 'Loose']],
    ])
    // The shape that is in the shared diagram twice is said once.
    expect(adviseFactory(doc, graph).filter((finding) => finding.title === 'Not connected').map((finding) => finding.all)).toEqual([[{ node: 'Loose', diagram: 'shared' }]])
    const lint = graph.stations.get('One/Lint')
    expect(lint && isEntry(graph, lint)).toBe(true)
    expect(lint && carriesWork(graph, lint)).toBe(false)
  })

  it('the way back of a shape: a hand-off that asks for nothing and leads to a shape the work has passed', () => {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Agent', by: 'agent' }, { id: 'Gate' }, { id: 'Next' }],
      [
        { id: 'e1', from: 'Chat', to: 'Agent' },
        { id: 'e2', from: 'Agent', to: 'Gate' },
        { id: 'e3', from: 'Gate', to: 'Next' },
        { id: 'e4', from: 'Gate', to: 'Agent' },
      ],
    )
    const graph = readFactory(doc)
    const back = wayBackOf(graph.stations.get('Gate') as never, graph)
    expect([back?.link.edgeId, back?.to.nodeId]).toEqual(['e4', 'Agent'])
    expect(wayBackOf(graph.stations.get('Agent') as never, graph)).toBeNull()
  })
})
