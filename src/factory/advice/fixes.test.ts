import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { contentOf, subDiagramsOf, trailOf } from '../../model/diagrams'
import { BUILT_IN_SCENARIOS, connectDefaults, relookDefaults, resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import { madeToSayWork } from '../../model/testing/madeToSayWork'
import { scaledFontSize, SHAPE_TEXT_SIZE } from '../../model/textSize'
import type { ArchDocument, DiagramFrame, EdgeFactory, EdgeItem, ID, NodeFactory, Scenario } from '../../model/types'
import { loadSample } from '../../samples'
import { readFactory, simulate } from '../engine'
import { factoryDoc, scenario } from '../engine/testkit'
import { adviseFactory, fixesFor } from './advice'
import { fixesOfSeed, TRIGGER_CHOICES } from './fixes'
import { roomOf } from './place'
import { drawingLines, intendedFact, isIntended, nothingStarts } from './read'
import { gapsDoc, lineToFinishDoc, shapeNamed } from './testkit'
import type { Finding, Fix } from './types'

/* ------------------------------------------------------------------ helpers */

function advise(doc: ArchDocument, told?: Scenario): Finding[] {
  return adviseFactory(doc, readFactory(doc), told)
}

/** A fix applied as the store applies it: one recipe on a draft, the document it was made from left as it was. */
function applied(doc: ArchDocument, fix: Fix): { doc: ArchDocument; changed: { nodes: ID[]; edges: ID[] } } {
  let changed = { nodes: [] as ID[], edges: [] as ID[] }
  const next = produce(doc, (draft) => {
    changed = fix.apply(draft)
  })
  return { doc: next, changed }
}

function fixOf(list: readonly Finding[], code: string, id: string): Fix {
  const fix = list.find((finding) => finding.code === code)?.fixes.find((one) => one.id === id)
  if (!fix) throw new Error(`no fix ${id} for ${code}`)
  return fix
}

interface Drawn {
  id: ID
  concept?: string
  label?: string
  x?: number
  z?: number
  run?: Partial<NodeFactory>
}

/** A document of concept shapes, left to right, with nothing stored but what `run` says. */
function drawn(shapes: readonly Drawn[], connectors: ReadonlyArray<{ from: ID; to: ID; run?: Partial<EdgeFactory> }>): ArchDocument {
  const doc = createDocument('Drawn')
  shapes.forEach((spec, index) => {
    const node = createNode({
      id: spec.id,
      layerId: doc.groundLayerId,
      x: spec.x ?? index * 240,
      z: spec.z ?? 0,
      theme: doc.settings.shapeTheme,
      ...(spec.concept ? { concept: spec.concept } : { kind: 'roundedBox' as const }),
      ...(spec.label === undefined ? (spec.concept ? {} : { label: spec.id }) : { label: spec.label }),
    })
    if (spec.run) node.factory = spec.run
    doc.nodes[node.id] = node
  })
  for (const spec of connectors) {
    const edge = createEdge({ id: `${spec.from}-${spec.to}`, source: spec.from, target: spec.to })
    if (spec.run) edge.factory = spec.run
    doc.edges[edge.id] = edge
  }
  return doc
}

function opened(doc: ArchDocument, nodeId: ID): ArchDocument {
  const target = doc.nodes[nodeId].explodesTo as ID
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}

/** The connectors between two shapes, by the names of the shapes. */
function between(doc: ArchDocument, from: string, to: string): EdgeItem[] {
  const a = shapeNamed(doc, from).id
  const b = shapeNamed(doc, to).id
  return Object.values(doc.edges).filter((edge) => edge.source.nodeId === a && edge.target.nodeId === b)
}

function overlaps(doc: ArchDocument, id: ID): string[] {
  const node = doc.nodes[id]
  const hit: string[] = []
  for (const other of Object.values(doc.nodes)) {
    if (other.id === id || other.layerId !== node.layerId || other.kind === 'zone') continue
    const dx = Math.abs(other.position.x - node.position.x) - (other.size.width + node.size.width) / 2
    const dz = Math.abs(other.position.z - node.position.z) - (other.size.depth + node.size.depth) / 2
    if (dx < 0 && dz < 0) hit.push(other.label)
  }
  return hit
}

/**
 * What must hold for every fix of every finding of a document: applied to a copy, the finding is gone and
 * nothing new will not run; what it returns is there, and what it added is what it returns; the document it
 * was made from is untouched. A fix that is a place to go changes nothing. Returns how many fixes it tried.
 */
function holdForEveryFix(doc: ArchDocument, told?: Scenario): number {
  const before = advise(doc, told)
  const errorsBefore = new Set(before.filter((finding) => finding.level === 'error').map((finding) => finding.id))
  const frozen = JSON.stringify(doc)
  let tried = 0
  for (const finding of before) {
    expect(finding.fixes.length, `${finding.id} has a fix`).toBeGreaterThan(0)
    const all = finding.fixes.flatMap((fix) => [fix, ...(fix.choices ?? [])])
    for (const fix of all) {
      const what = `${finding.id} / ${fix.id}`
      const { doc: next, changed } = applied(doc, fix)
      tried += 1
      expect(JSON.stringify(doc), `${what} leaves the document it was made from alone`).toBe(frozen)
      expect(fix.label.length, what).toBeGreaterThan(3)
      expect(fix.say, what).toMatch(/^[^a-z].*[.]$/)
      // 8.5: a toast says what was done in one sentence.
      expect(fix.say, `${what} says it in one sentence`).not.toMatch(/[.!?]\s/)
      if (fix.go) {
        expect(next, `${what} is a place to go`).toBe(doc)
        expect(changed).toEqual({ nodes: [], edges: [] })
        continue
      }
      expect(next, `${what} changes the document`).not.toBe(doc)
      for (const id of changed.nodes) expect(Object.hasOwn(next.nodes, id), `${what} returns the shape ${id}`).toBe(true)
      for (const id of changed.edges) expect(Object.hasOwn(next.edges, id), `${what} returns the connector ${id}`).toBe(true)
      const addedNodes = Object.keys(next.nodes).filter((id) => !Object.hasOwn(doc.nodes, id))
      const addedEdges = Object.keys(next.edges).filter((id) => !Object.hasOwn(doc.edges, id))
      for (const id of addedNodes) expect(changed.nodes, `${what} returns what it added`).toContain(id)
      for (const id of addedEdges) expect(changed.edges, `${what} returns what it added`).toContain(id)
      for (const id of addedNodes) expect(overlaps(next, id), `${what} lands on no shape`).toEqual([])
      const scenarioNow = told && next.factory?.scenarios?.find((one) => one.id === told.id)
      const after = advise(next, told && (scenarioNow ?? told))
      expect(after.map((other) => other.id), `${what} takes its finding away`).not.toContain(finding.id)
      const errors = after.filter((other) => other.level === 'error' && !errorsBefore.has(other.id)).map((other) => other.say)
      expect(errors, `${what} leaves nothing new that will not run`).toEqual([])
    }
  }
  return tried
}

/* -------------------------------------------------------------------- walk 1 */

describe('a shape that a fix adds', () => {
  it('comes at the usual size of its kind in the share that the drawing says for the text on its shapes', () => {
    /** The size of the text on the reviewer that "Add a reviewer after Evals" adds. */
    const added = (doc: ArchDocument): number => {
      const { doc: next, changed } = applied(doc, fixOf(advise(doc), 'releaseWithoutReview', 'reviewer'))
      return next.nodes[changed.nodes[0]].style.fontSize
    }
    const at20 = gapsDoc()
    at20.settings.shapeFontSize = 20
    expect(added(at20)).toBe(scaledFontSize(added(gapsDoc()), SHAPE_TEXT_SIZE, 20))
    expect(added(at20)).not.toBe(added(gapsDoc()))
  })
})

describe('walk 1 on the document with its gaps', () => {
  it('step 4: "Add a reviewer after Evals", connector for connector', () => {
    const doc = gapsDoc()
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'reviewer')
    expect(fix.label).toBe('Add a reviewer after Evals')
    expect(fix.say).toBe('Added Reviewer after Evals: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.')
    const { doc: next, changed } = applied(doc, fix)

    // One new shape, between Evals and Deploy pipeline, on their layer, on no other shape.
    expect(changed.nodes).toHaveLength(1)
    const reviewer = next.nodes[changed.nodes[0]]
    expect(reviewer.concept).toBe('reviewer')
    expect(reviewer.label).toBe('Reviewer')
    expect(reviewer.layerId).toBe(next.nodes.evals.layerId)
    expect(reviewer.factory).toBeUndefined()
    expect(overlaps(next, reviewer.id)).toEqual([])

    // The old connector is gone; four new ones: Evals to Reviewer, approved on, changed back, gave up to the reviewer.
    expect(Object.hasOwn(next.edges, 'evals-deploy')).toBe(false)
    expect(Object.keys(next.edges)).toHaveLength(Object.keys(doc.edges).length + 3)
    expect(changed.edges).toHaveLength(4)
    const [into] = between(next, 'Evals', 'Reviewer')
    const [approved] = between(next, 'Reviewer', 'Deploy pipeline')
    const [back] = between(next, 'Reviewer', 'Coding agent')
    const [gaveUp] = between(next, 'Coding agent', 'Reviewer')
    expect(changed.edges).toEqual([into.id, approved.id, back.id, gaveUp.id])
    expect([into.factory?.role, into.factory?.on ?? '', into.label]).toEqual(['flow', '', ''])
    expect([approved.factory, approved.label]).toEqual([{ role: 'flow', on: 'approved' }, 'approved'])
    // The label is the product's saying of the outcome, the one a run tells it with.
    expect([back.factory, back.label]).toEqual([{ role: 'flow', on: 'changed' }, 'sent back with changes'])
    expect([gaveUp.factory, gaveUp.label]).toEqual([{ role: 'flow', on: 'gaveUp' }, 'gave up'])
    for (const edge of [into, approved, back, gaveUp]) expect([edge.style.dash, edge.style.arrowEnd]).toEqual(['solid', 'arrow'])
    // The way back and what gave up join the same two shapes: the second takes other sides, so that neither is drawn on the other.
    expect([back.source.side, back.target.side]).toEqual(['auto', 'auto'])
    expect([gaveUp.source.side, gaveUp.target.side]).toEqual(['n', 'n'])
    expect(next.nodes.coder.factory).toEqual({ laps: 3 })

    // The row is gone, the other is still there, and nothing new is to fix.
    const after = advise(next)
    expect(after.map((finding) => finding.id)).toEqual(['badEndsHere:unit:failed', 'unreached:*', 'sourceGoesNowhere:product', 'storeNeverRead:rag'])
    // One recipe, so one step of the history: the document it was made from is as it was.
    expect(advise(doc).map((finding) => finding.id)).toContain('releaseWithoutReview:prod')
  })

  it('step 9: "Add a CI fixer, 3 laps" leaves nothing worth fixing', () => {
    const first = applied(gapsDoc(), fixOf(advise(gapsDoc()), 'releaseWithoutReview', 'reviewer')).doc
    const row = advise(first)[0]
    expect(row.say).toBe('Unit tests and Evals can end as failed, and failed work has no way on: it would end there, failed.')
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Send failed work back to Coding agent', 'Send it to a person: Reviewer', 'Add a CI fixer, 3 laps', 'Let it end there'])
    // A fix the table of 8.5 lacks: after the table's.
    const fix = row.fixes[2]
    expect(fix.say).toBe('Added CI fixer: after 3 laps the work goes to Reviewer.')
    const { doc: next, changed } = applied(first, fix)

    expect(changed.nodes).toHaveLength(1)
    const fixer = next.nodes[changed.nodes[0]]
    expect([fixer.concept, fixer.label]).toEqual(['ci-fixer-agent', 'CI fixer'])
    // South of Unit tests, on its layer.
    expect(fixer.layerId).toBe(next.nodes.unit.layerId)
    expect(fixer.position.z).toBeGreaterThan(next.nodes.unit.position.z)
    expect(overlaps(next, fixer.id)).toEqual([])
    expect(resolveNodeFactory(next, fixer).laps).toBe(3)

    expect(between(next, 'Unit tests', 'CI fixer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['failed', 'failed']])
    expect(between(next, 'Evals', 'CI fixer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['failed', 'failed']])
    expect(between(next, 'CI fixer', 'Unit tests').map((edge) => [edge.factory?.on, edge.label])).toEqual([['', '']])
    expect(between(next, 'CI fixer', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['gaveUp', 'gave up']])
    expect(changed.edges).toHaveLength(4)

    const after = advise(next)
    expect(after.filter((finding) => finding.level !== 'hint')).toEqual([])
    expect(after.map((finding) => finding.code)).toEqual(['unreached', 'sourceGoesNowhere', 'storeNeverRead'])
    // What was written in the two steps: two shapes, eight connectors and one taken away, `on` on six of them.
    const base = gapsDoc()
    expect(Object.keys(next.nodes).length - Object.keys(base.nodes).length).toBe(2)
    const added = Object.values(next.edges).filter((edge) => !Object.hasOwn(base.edges, edge.id))
    expect(added).toHaveLength(8)
    expect(added.filter((edge) => resolveEdgeFactory(next, edge).on !== '')).toHaveLength(6)
  })

  it('every fix of every finding: the finding is gone, nothing new will not run, it returns what it added', () => {
    expect(holdForEveryFix(gapsDoc())).toBe(15)
    // And again after step 4, when a person is there to take what was given up.
    const second = applied(gapsDoc(), fixOf(advise(gapsDoc()), 'releaseWithoutReview', 'reviewer')).doc
    expect(holdForEveryFix(second)).toBeGreaterThanOrEqual(8)
  })

  it('"Add a reviewer agent, then a person": the two in a row, wired the same way', () => {
    const doc = gapsDoc()
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'reviewerAgent')
    expect(fix.label).toBe('Add a reviewer agent, then a person')
    expect(fix.say).toBe('Added Reviewer agent and Reviewer after Evals: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.')
    const { doc: next, changed } = applied(doc, fix)
    expect(changed.nodes.map((id) => next.nodes[id].concept)).toEqual(['reviewer-agent', 'reviewer'])
    for (const id of changed.nodes) expect(overlaps(next, id)).toEqual([])
    expect(Object.hasOwn(next.edges, 'evals-deploy')).toBe(false)
    expect(between(next, 'Evals', 'Reviewer agent').map((edge) => edge.factory?.on ?? '')).toEqual([''])
    expect(between(next, 'Reviewer agent', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['approved', 'approved']])
    expect(between(next, 'Reviewer', 'Deploy pipeline').map((edge) => [edge.factory?.on, edge.label])).toEqual([['approved', 'approved']])
    expect(between(next, 'Reviewer agent', 'Coding agent').map((edge) => [edge.factory?.on, edge.label])).toEqual([['changed', 'sent back with changes']])
    expect(between(next, 'Reviewer', 'Coding agent').map((edge) => [edge.factory?.on, edge.label])).toEqual([['changed', 'sent back with changes']])
    expect(between(next, 'Coding agent', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['gaveUp', 'gave up']])
    expect(changed.edges).toHaveLength(6)
    expect(next.nodes.coder.factory).toEqual({ laps: 3 })
    expect(advise(next).map((finding) => finding.id)).toEqual(['badEndsHere:unit:failed', 'unreached:*', 'sourceGoesNowhere:product', 'storeNeverRead:rag'])
  })

  it('"Route by risk": routine work goes on, risky work goes to a new reviewer first', () => {
    const doc = gapsDoc()
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'routeByRisk')
    expect(fix.label).toBe('Route by risk')
    expect(fix.say).toBe('Added Risk router and Reviewer after Evals: routine work goes on to Deploy pipeline, and risky work goes to Reviewer first.')
    const { doc: next, changed } = applied(doc, fix)
    expect(changed.nodes.map((id) => next.nodes[id].concept)).toEqual(['risk-router', 'reviewer'])
    for (const id of changed.nodes) expect(overlaps(next, id)).toEqual([])
    expect(Object.hasOwn(next.edges, 'evals-deploy')).toBe(false)
    expect(between(next, 'Evals', 'Risk router')).toHaveLength(1)
    expect(between(next, 'Risk router', 'Deploy pipeline').map((edge) => [edge.factory?.on, edge.label])).toEqual([['routine', 'routine']])
    expect(between(next, 'Risk router', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['risky', 'risky']])
    expect(between(next, 'Reviewer', 'Deploy pipeline').map((edge) => [edge.factory?.on, edge.label])).toEqual([['approved', 'approved']])
    expect(between(next, 'Reviewer', 'Coding agent').map((edge) => [edge.factory?.on, edge.label])).toEqual([['changed', 'sent back with changes']])
    expect(between(next, 'Coding agent', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['gaveUp', 'gave up']])
    expect(advise(next).map((finding) => finding.id)).toEqual(['badEndsHere:unit:failed', 'unreached:*', 'sourceGoesNowhere:product', 'storeNeverRead:rag'])
  })

  it('the other fixes of the row about Unit tests and Evals', () => {
    const doc = gapsDoc()
    const list = advise(doc)
    const sendBack = applied(doc, fixOf(list, 'badEndsHere', 'sendBack')).doc
    expect(between(sendBack, 'Unit tests', 'Coding agent').map((edge) => [edge.factory, edge.label])).toEqual([[{ role: 'flow', on: 'failed' }, 'failed']])
    expect(between(sendBack, 'Evals', 'Coding agent').map((edge) => [edge.factory, edge.label])).toEqual([[{ role: 'flow', on: 'failed' }, 'failed']])
    expect(sendBack.nodes.coder.factory).toEqual({ laps: 3 })
    expect(fixOf(list, 'badEndsHere', 'sendBack').say).toBe('Failed work at Unit tests and Evals goes back to Coding agent, which gives up after 3 laps.')

    // With no person in the drawing, "Send it to a person" makes one, who takes the work and ends it: nothing is
    // stored about how that person decides, and what they may send back is marked as meant to end there.
    const toPerson = applied(doc, fixOf(list, 'badEndsHere', 'toPerson'))
    const human = toPerson.doc.nodes[toPerson.changed.nodes[0]]
    expect([human.concept, human.label, human.factory]).toEqual([
      'human-in-the-loop',
      'Human in the loop',
      { facts: { [intendedFact('softOutcomeLost')]: 'yes', [intendedFact('badEndsHere')]: 'yes' } },
    ])
    expect(fixOf(list, 'badEndsHere', 'toPerson').say).toBe(
      'Added Human in the loop: failed work at Unit tests and Evals goes there, and whatever that person decides, the work ends there.',
    )
    expect(between(toPerson.doc, 'Unit tests', 'Human in the loop')).toHaveLength(1)
    expect(between(toPerson.doc, 'Evals', 'Human in the loop')).toHaveLength(1)
    expect(advise(toPerson.doc).filter((finding) => finding.level !== 'hint').map((finding) => finding.code)).toEqual([])
    // The new person stands 240 to the east of the first shape of the row, on its layer.
    expect(human.layerId).toBe(toPerson.doc.nodes.unit.layerId)
    expect(human.position.x).toBeGreaterThan(toPerson.doc.nodes.unit.position.x)

    // "Let it end there" marks both shapes of the row.
    const intended = applied(doc, fixOf(list, 'badEndsHere', 'intended'))
    expect(intended.changed).toEqual({ nodes: ['unit', 'evals'], edges: [] })
    expect(isIntended(intended.doc, { node: 'unit' }, 'badEndsHere')).toBe(true)
    expect(isIntended(intended.doc, { node: 'evals' }, 'badEndsHere')).toBe(true)
  })

  it('a fix that makes a connector a hand-off lays a hand-off’s ends over an end somebody chose, and the ends follow again', () => {
    const doc = gapsDoc()
    Object.assign(doc.edges['product-chat'].style, { arrowEnd: 'dot' })
    doc.edges['product-chat'].headsSaid = 'end'
    const on = applied(doc, fixOf(advise(doc), 'sourceGoesNowhere', 'handOn'))
    const edge = on.doc.edges['product-chat']
    expect([edge.style.arrowStart, edge.style.arrowEnd, edge.style.dash]).toEqual(['none', 'arrow', 'solid'])
    expect('headsSaid' in edge).toBe(false)
  })

  it('the ideas: leaving shapes out, letting requests go on, letting the agent read', () => {
    const doc = gapsDoc()
    const list = advise(doc)
    const out = applied(doc, fixOf(list, 'unreached', 'leaveOut'))
    expect(out.changed.nodes).toEqual(['flag', 'monitoring'])
    expect(out.doc.nodes.flag.factory).toEqual({ role: 'none' })
    expect(fixOf(list, 'unreached', 'leaveOut').say).toBe('Feature flag and Monitoring take no part in a run now.')

    const on = applied(doc, fixOf(list, 'sourceGoesNowhere', 'handOn'))
    expect(resolveEdgeFactory(on.doc, on.doc.edges['product-chat']).role).toBe('flow')
    expect(on.doc.edges['product-chat'].style.dash).toBe('solid')
    expect(on.doc.edges['product-chat'].flow?.enabled).not.toBe(false)
    expect(readFactory(on.doc).entries).toEqual(['product'])

    const read = applied(doc, fixOf(list, 'storeNeverRead', 'read'))
    const call = read.doc.edges[read.changed.edges[0]]
    expect([call.source.nodeId, call.target.nodeId, call.factory]).toEqual(['coder', 'rag', { role: 'call', on: '', carries: 'context' }])
    expect(call.style.width).toBe(1.75)
    expect(fixOf(list, 'storeNeverRead', 'read').say).toBe('Coding agent reads RAG DB now: a call for context.')
  })
})

/* ------------------------------------------------------------------ intended */

describe('"That is intended"', () => {
  it('writes the fact of its code at the shape and keeps the facts the shape has', () => {
    const doc = produce(gapsDoc(), (draft) => {
      draft.nodes.prod.factory = { workers: 2, facts: { owner: 'Ops', notes: 'Blue and green' } }
    })
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'intended')
    expect(fix.label).toBe('That is intended')
    const { doc: next, changed } = applied(doc, fix)
    expect(changed).toEqual({ nodes: ['prod'], edges: [] })
    expect(next.nodes.prod.factory).toEqual({ workers: 2, facts: { owner: 'Ops', notes: 'Blue and green', [intendedFact('releaseWithoutReview')]: 'yes' } })
    expect(advise(next).some((finding) => finding.code === 'releaseWithoutReview')).toBe(false)
    // Taken off again, the finding is back.
    const back = produce(next, (draft) => {
      delete draft.nodes.prod.factory?.facts?.[intendedFact('releaseWithoutReview')]
    })
    expect(advise(back).map((finding) => finding.id)).toContain('releaseWithoutReview:prod')
  })

  it('reads the facts of the shape from the draft: a fact the person took off since the list was made is not written back', () => {
    // The list is made while Production is marked "Built"; the person takes the mark off; the fix of that list is pressed.
    const marked = produce(gapsDoc(), (draft) => {
      draft.nodes.prod.factory = { facts: { status: 'built' } }
    })
    const fix = fixOf(advise(marked), 'releaseWithoutReview', 'intended')
    const since = produce(marked, (draft) => {
      delete draft.nodes.prod.factory
    })
    expect(applied(since, fix).doc.nodes.prod.factory).toEqual({ facts: { [intendedFact('releaseWithoutReview')]: 'yes' } })
    // And one the person wrote since is kept beside the mark.
    const more = produce(marked, (draft) => {
      draft.nodes.prod.factory = { facts: { owner: 'Ops' } }
    })
    expect(applied(more, fix).doc.nodes.prod.factory).toEqual({ facts: { owner: 'Ops', [intendedFact('releaseWithoutReview')]: 'yes' } })
  })

  it('is the last fix wherever a finding can be intended, and "Let it end there" for a bad end', () => {
    for (const finding of advise(gapsDoc())) {
      const last = finding.fixes[finding.fixes.length - 1]
      if (finding.intendedAt) expect([finding.code, last.id, last.label]).toEqual([finding.code, 'intended', finding.code === 'badEndsHere' ? 'Let it end there' : 'That is intended'])
      else expect(finding.fixes.some((fix) => fix.id === 'intended')).toBe(false)
    }
  })
})

/* ------------------------------------------------- the way back that is drawn already */

describe('"Take the way back to … when it ends as failed"', () => {
  const gate = (): ArchDocument =>
    drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
        { id: 'ci', concept: 'ci-pipeline', label: 'CI pipeline' },
        { id: 'merge', concept: 'pull-request', label: 'Merged' },
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 'ci' },
        { from: 'ci', to: 'merge' },
        { from: 'ci', to: 'agent' },
      ],
    )

  it('is the first fix when a shape has two hand-offs that ask for nothing and one leads back', () => {
    const doc = gate()
    const row = advise(doc).find((finding) => finding.code === 'badEndsHere') as Finding
    expect(row.fixes.map((fix) => fix.label)).toEqual([
      'Take the way back to Coding agent when it ends as failed',
      'Send failed work back to Coding agent',
      'Send it to a person',
      'Add a CI fixer, 3 laps',
      'Let it end there',
    ])
    const { doc: next, changed } = applied(doc, row.fixes[0])
    expect(changed).toEqual({ nodes: [], edges: ['ci-agent'] })
    expect(next.edges['ci-agent'].factory).toEqual({ on: 'failed' })
    expect(next.edges['ci-agent'].label).toBe('failed')
    expect(Object.keys(next.edges)).toHaveLength(4)
    expect(advise(next).some((finding) => finding.code === 'badEndsHere')).toBe(false)
  })

  it('keeps a label the connector has, and is not offered for a shape with one way on only', () => {
    const labelled = produce(gate(), (draft) => {
      draft.edges['ci-agent'].label = 'red build'
    })
    const fix = fixOf(advise(labelled), 'badEndsHere', 'takeWayBack')
    expect(applied(labelled, fix).doc.edges['ci-agent'].label).toBe('red build')

    const oneWay = produce(gate(), (draft) => {
      delete draft.edges['ci-merge']
    })
    const row = advise(oneWay).find((finding) => finding.code === 'badEndsHere') as Finding
    expect(row.fixes.some((one) => one.id === 'takeWayBack')).toBe(false)
  })
})

/* ---------------------------------------------- every row of the two tables, every fix */

describe('every fix of every row of 7.1', () => {
  const cases: Array<{ name: string; doc: () => ArchDocument; told?: Scenario; fixes: number }> = [
    {
      name: 'noSource',
      doc: () => factoryDoc([{ id: 'Chief of staff' }, { id: 'Pull request' }], [{ id: 'e1', from: 'Chief of staff', to: 'Pull request' }]),
      fixes: 2 + TRIGGER_CHOICES.length + 1,
    },
    {
      name: 'unreached',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Triage' }, { id: 'Infra agent', by: 'agent', z: 240, x: 0 }, { id: 'Staging', z: 240, x: 200 }, { id: 'Store', z: 480, x: 0 }, { id: 'Tool', z: 480, x: 200 }],
          [
            { id: 'e1', from: 'Chat', to: 'Triage' },
            { id: 'e2', from: 'Infra agent', to: 'Staging' },
            { id: 'e3', from: 'Store', to: 'Tool' },
          ],
        ),
      fixes: 2 + TRIGGER_CHOICES.length + 4,
    },
    {
      name: 'badEndsHere, with a person in the drawing',
      doc: () =>
        drawn(
          [
            { id: 'chat', concept: 'chat-message' },
            { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
            { id: 'tests', concept: 'unit-tests' },
            { id: 'review', concept: 'reviewer' },
            { id: 'done', concept: 'pull-request', label: 'Merged' },
          ],
          [
            { from: 'chat', to: 'agent' },
            { from: 'agent', to: 'tests' },
            { from: 'tests', to: 'review' },
            { from: 'review', to: 'done', run: { on: 'approved' } },
            { from: 'review', to: 'agent', run: { on: 'changed' } },
          ],
        ),
      fixes: 4 + 4,
    },
    {
      name: 'outcomeNeverGiven',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Risk router', outcomes: { routine: 1 } }, { id: 'Queue' }, { id: 'Desk' }, { id: 'Agent', laps: 0 }],
          [
            { id: 'e1', from: 'Chat', to: 'Risk router' },
            { id: 'e2', from: 'Risk router', to: 'Queue', on: 'risky' },
            { id: 'e3', from: 'Risk router', to: 'Desk' },
            { id: 'e4', from: 'Desk', to: 'Agent' },
            { id: 'e5', from: 'Agent', to: 'Queue', on: 'gaveUp' },
          ],
        ),
      fixes: 6,
    },
    {
      name: 'loopWithoutLimit',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'CI pipeline' }, { id: 'Done' }],
          [
            { id: 'e1', from: 'Chat', to: 'Coding agent' },
            { id: 'e2', from: 'Coding agent', to: 'CI pipeline' },
            { id: 'e3', from: 'CI pipeline', to: 'Coding agent' },
            { id: 'e4', from: 'CI pipeline', to: 'Done' },
          ],
        ),
      fixes: 4,
    },
    {
      name: 'joinWithoutSplit',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Planning' }, { id: 'A' }, { id: 'B' }, { id: 'Join', joins: true }],
          [
            { id: 'e1', from: 'Chat', to: 'Planning' },
            { id: 'e2', from: 'Planning', to: 'A' },
            { id: 'e3', from: 'Planning', to: 'B' },
            { id: 'e4', from: 'A', to: 'Join' },
            { id: 'e5', from: 'B', to: 'Join' },
          ],
        ),
      fixes: 3,
    },
    {
      name: 'callIntoNothing',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'Sandbox', role: 'none' }, { id: 'Schedule', role: 'source' }, { id: 'Inbox', role: 'wait' }, { id: 'Next' }],
          [
            { id: 'e1', from: 'Chat', to: 'Coding agent' },
            { id: 'e2', from: 'Coding agent', to: 'Sandbox', role: 'call' },
            { id: 'e3', from: 'Coding agent', to: 'Schedule', role: 'call' },
            { id: 'e4', from: 'Coding agent', to: 'Inbox', role: 'call' },
            { id: 'e5', from: 'Schedule', to: 'Next' },
          ],
        ),
      fixes: 4,
    },
    {
      name: 'usesWithoutUnits',
      doc: () =>
        factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'Cloud computer' }],
          [
            { id: 'e1', from: 'Chat', to: 'Coding agent' },
            { id: 'e2', from: 'Coding agent', to: 'Cloud computer', role: 'uses' },
          ],
        ),
      fixes: 3,
    },
    {
      name: 'the problems of a scenario',
      doc: () => {
        const doc = factoryDoc(
          [{ id: 'Chat', role: 'source' }, { id: 'Router', outcomes: { small: 0.5, large: 0.5 } }, { id: 'Desk' }, { id: 'Queue' }, { id: 'Done' }, { id: 'Cost', role: 'none' }],
          [
            { id: 'e1', from: 'Chat', to: 'Router' },
            { id: 'e2', from: 'Router', to: 'Desk', on: 'small' },
            { id: 'e3', from: 'Router', to: 'Queue', on: 'large' },
            { id: 'e4', from: 'Desk', to: 'Done' },
            { id: 'e5', from: 'Done', to: 'Cost', role: 'link' },
          ],
        )
        doc.factory = { scenarios: [told], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
        return doc
      },
      told: undefined,
      // Three steps with two fixes each, and one more for the step that starts where the work is not: the work can start again there.
      fixes: 7,
    },
    {
      name: 'softOutcomeLost and storeNeverRead',
      doc: () =>
        drawn(
          [
            { id: 'chat', concept: 'chat-message' },
            { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
            { id: 'review', concept: 'reviewer' },
            { id: 'done', concept: 'pull-request', label: 'Merged' },
            { id: 'memory', concept: 'long-term-memory', z: 240 },
            { id: 'second', concept: 'ephemeral-agent', label: 'Helper', z: 240, x: 480 },
          ],
          [
            { from: 'chat', to: 'agent' },
            { from: 'agent', to: 'review' },
            { from: 'review', to: 'done' },
            { from: 'agent', to: 'memory', run: { role: 'call', carries: 'memory' } },
            { from: 'agent', to: 'second', run: { role: 'call' } },
          ],
        ),
      fixes: 2 + 2 + 2,
    },
  ]
  const told = scenario({
    id: 's1',
    steps: [
      { id: 't0', hops: [{ edge: 'e1' }, { edge: 'e3' }], say: 'A large one goes to the queue.' },
      { id: 't1', hops: [{ edge: 'e4' }], say: 'From the desk, where the work is not.' },
      { id: 't2', hops: [{ edge: 'e5' }], say: 'Along a relation.' },
      { id: 't3', hops: [{ edge: 'nowhere' }], say: 'Along a connector that is gone.' },
    ],
  })

  for (const one of cases) {
    it(one.name, () => {
      const doc = one.doc()
      const scenarioOf = one.name === 'the problems of a scenario' ? told : one.told
      // A call into a shape that only starts work is the engine's to say or to leave out: one fix more when it does.
      if (one.name === 'callIntoNothing') expect(holdForEveryFix(doc, scenarioOf)).toBeGreaterThanOrEqual(one.fixes - 1)
      else expect(holdForEveryFix(doc, scenarioOf)).toBe(one.fixes)
    })
  }

  it('says what each fix did, row by row', () => {
    const said: string[] = []
    for (const one of cases) {
      const doc = one.doc()
      for (const finding of advise(doc, one.name === 'the problems of a scenario' ? told : undefined)) {
        for (const fix of finding.fixes) said.push(`${finding.code} | ${fix.id} | ${fix.label} | ${fix.say}`)
      }
    }
    expect(said.filter((one) => !one.includes('from Coding agent to Schedule'))).toMatchInlineSnapshot(`
      [
        "noSource | trigger | Add a trigger in front of Chief of staff | Added Chat message in front of Chief of staff: work starts there now.",
        "noSource | makeStart | Make Chief of staff the start | Chief of staff is where work starts now, and it still works on what it starts.",
        "noSource | intended | That is intended | Marked as intended: nothing starts work, and Chief of staff stands in as the start.",
        "unreached | trigger | Add a trigger in front of it | Added Chat message in front of Infra agent: work starts there now.",
        "unreached | handFrom | Hand work to it from Chat | Chat hands work on to Infra agent now.",
        "unreached | intended | That is intended | Marked as intended: no work gets to Infra agent.",
        "unreached | handFrom | Hand work to Store from Triage | Triage hands work on to Store now.",
        "unreached | leaveOut | Leave them out of runs | Store and Tool take no part in a run now.",
        "unreached | intended | That is intended | Marked as intended: no work gets to Store.",
        "loopWithoutLimit | laps3 | Give up after 3 laps at Coding agent | Coding agent gives up after 3 laps.",
        "loopWithoutLimit | laps2 | After 2 | Coding agent gives up after 2 laps.",
        "loopWithoutLimit | laps5 | After 5 | Coding agent gives up after 5 laps.",
        "loopWithoutLimit | intended | That is intended | Marked as intended: nothing limits the laps at Coding agent.",
        "badEndsHere | sendBack | Send failed work back to Coding agent | Failed work at Unit tests goes back to Coding agent, which gives up after 3 laps.",
        "badEndsHere | toPerson | Send it to a person: Reviewer | Failed work at Unit tests goes to Reviewer now.",
        "badEndsHere | ciFixer | Add a CI fixer, 3 laps | Added CI fixer: after 3 laps the work goes to Reviewer.",
        "badEndsHere | intended | Let it end there | Marked as intended: failed work ends at Unit tests.",
        "outcomeNeverGiven | letEnd | Let Risk router end as risky, 10% of the time | Risk router ends as risky 10% of the time now.",
        "outcomeNeverGiven | anyOutcome | Take it for any outcome | The connector to Queue takes any outcome that is not bad now.",
        "outcomeNeverGiven | intended | That is intended | Marked as intended: Risk router never ends as risky.",
        "outcomeNeverGiven | letEnd | Let Agent give up after 3 laps | Agent gives up after 3 laps now.",
        "outcomeNeverGiven | anyOutcome | Take it for any outcome | The connector to Queue takes any outcome that is not bad now.",
        "outcomeNeverGiven | intended | That is intended | Marked as intended: Agent never ends as gave up.",
        "loopWithoutLimit | laps3 | Give up after 3 laps at Coding agent | Coding agent gives up after 3 laps.",
        "loopWithoutLimit | laps2 | After 2 | Coding agent gives up after 2 laps.",
        "loopWithoutLimit | laps5 | After 5 | Coding agent gives up after 5 laps.",
        "loopWithoutLimit | intended | That is intended | Marked as intended: nothing limits the laps at Coding agent.",
        "joinWithoutSplit | stopWaiting | Stop it waiting | Join no longer waits for every part.",
        "joinWithoutSplit | sendAll | Let Planning send to every way on | Planning sends a copy down every way on now, and Join waits for them all.",
        "joinWithoutSplit | intended | That is intended | Marked as intended: Join waits for every part.",
        "callIntoNothing | relation | Make it a relation | The connector from Coding agent to Inbox is a relation now: nothing travels along it.",
        "callIntoNothing | relation | Make it a relation | The connector from Coding agent to Sandbox is a relation now: nothing travels along it.",
        "callIntoNothing | takePart | Let Sandbox take part | Sandbox takes part in a run now: it answers what it is called for.",
        "usesWithoutUnits | units | Give it 10 at once | Cloud computer has 10 at once now, so work can be short of it.",
        "usesWithoutUnits | relation | Make it a relation | The connector from Coding agent to Cloud computer is a relation now: nothing travels along it.",
        "usesWithoutUnits | intended | That is intended | Marked as intended: Coding agent is never short of what it uses.",
        "stepWithoutConnector | openStep | Open the step in Story | Opens the step in Story.",
        "stepWithoutConnector | removeStep | Remove the step | Removed the step from the scenario.",
        "stepWithoutConnector | openStep | Open the step in Story | Opens the step in Story.",
        "stepWithoutConnector | removeStep | Remove the step | Removed the step from the scenario.",
        "stepCannotHappen | openStep | Open the step in Story | Opens the step in Story.",
        "stepCannotHappen | startAgain | Start the work again at Desk | Step 2 now starts the work again at Desk.",
        "stepCannotHappen | removeStep | Remove the step | Removed the step from the scenario.",
        "softOutcomeLost | sendBack | Send changed work back to Coding agent | Changed work at Reviewer goes back to Coding agent, which gives up after 3 laps.",
        "softOutcomeLost | intended | That is intended | Marked as intended: no connector takes changed work at Reviewer.",
        "storeNeverRead | read | Let Coding agent read it | Coding agent reads Long-term memory now: a call for context.",
        "storeNeverRead | intended | That is intended | Marked as intended: nothing reads Long-term memory.",
      ]
    `)
  })
})

/* -------------------------------------------------------- what the fixes write */

describe('what the fixes write', () => {
  it('"Add a trigger in front of …": 240 to the west, a hand-off, and the start is the trigger', () => {
    const doc = factoryDoc([{ id: 'Chief of staff', x: 400 }, { id: 'Pull request', x: 640 }], [{ id: 'e1', from: 'Chief of staff', to: 'Pull request' }])
    const fix = fixOf(advise(doc), 'noSource', 'trigger')
    expect(fix.choices?.map((choice) => choice.label)).toEqual(['Chat message', 'New ticket', 'Schedule', 'Webhook', 'Alarm'])
    const { doc: next, changed } = applied(doc, fix)
    const trigger = next.nodes[changed.nodes[0]]
    expect(trigger.concept).toBe('chat-message')
    expect(trigger.position).toEqual({ x: 160, z: 0 })
    expect(next.edges[changed.edges[0]].factory).toEqual({ role: 'flow', on: '' })
    expect(readFactory(next).entries).toEqual([trigger.id])
    const alarm = applied(doc, fix.choices?.[4] as Fix)
    expect(alarm.doc.nodes[alarm.changed.nodes[0]].concept).toBe('alarm')
  })

  it('"Make it a relation": the look of a relation, and the data flow left as it is', () => {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent' }, { id: 'Cloud computer' }, { id: 'Sandbox', role: 'none' }],
      [
        { id: 'e1', from: 'Chat', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'Cloud computer', role: 'uses' },
        { id: 'e3', from: 'Coding agent', to: 'Sandbox', role: 'call' },
      ],
    )
    // As a person left them: the use carries packets in Basic (turned on by hand), the call was made in AI factory.
    doc.edges.e2.flow = { ...doc.edges.e2.flow, enabled: true, speed: 300, size: 9 }
    const made = connectDefaults(doc, doc.edges.e3)
    doc.edges.e3.style = made.style
    if (made.flow) doc.edges.e3.flow = made.flow
    const list = advise(doc)
    for (const [code, id] of [['usesWithoutUnits', 'e2'], ['callIntoNothing', 'e3']] as const) {
      const { doc: next, changed } = applied(doc, fixOf(list, code, 'relation'))
      expect(changed).toEqual({ nodes: [], edges: [id] })
      const edge = next.edges[id]
      expect(edge.factory?.role, code).toBe('link')
      // It is drawn as the rules draw a relation.
      expect(edge.style, code).toEqual(connectDefaults(next, edge).style)
      // 3.2 turns the data flow off when a connector is made, not when its role changes: what it was, it is.
      expect(edge.flow, code).toEqual(doc.edges[id].flow)
      expect(advise(next).some((finding) => finding.code === code), code).toBe(false)
    }
    expect(applied(doc, fixOf(list, 'usesWithoutUnits', 'relation')).doc.edges.e2.flow).toEqual({ enabled: true, speed: 300, size: 9 })
  })

  it('a fix that draws a connector lays the look of what the others are now over them, in the same edit', () => {
    // Drawn one after the other in AI factory, nothing stored: Planner asks Approver (a call, thin, while nothing
    // leaves Approver). "Send rejected work back to Coding agent" gives Approver a hand-off to another shape,
    // so Planner's connector is a hand-off in a run from then on.
    const doc = drawn(
      [
        { id: 'ticket', concept: 'new-ticket' },
        { id: 'planner', concept: 'ephemeral-agent', label: 'Planner' },
        { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'pr', concept: 'pull-request' },
        { id: 'gate', concept: 'human-in-the-loop', label: 'Approver' },
      ],
      [],
    )
    const draw = (to: ArchDocument, from: ID, target: ID): void => {
      const edge = createEdge({ id: `${from}-${target}`, source: from, target })
      to.edges[edge.id] = edge
      const look = connectDefaults(to, edge)
      edge.style = look.style
      if (look.flow) edge.flow = look.flow
    }
    for (const [from, to] of [['ticket', 'planner'], ['planner', 'coder'], ['coder', 'pr'], ['pr', 'gate'], ['planner', 'gate']] as const) draw(doc, from, to)
    const roleOf = (d: ArchDocument, id: ID): string => resolveEdgeFactory(d, d.edges[id]).role
    expect(roleOf(doc, 'planner-gate')).toBe('call')
    const thin = doc.edges['planner-gate'].style.width
    const fix = advise(doc).find((finding) => finding.id === 'badEndsHere:gate:rejected')?.fixes[0] as Fix
    expect(fix.label).toBe('Send rejected work back to Coding agent')
    const { doc: next, changed } = applied(doc, fix)
    // One recipe, so one undo step; what the fix selects is the connector it drew, not the one that followed.
    expect(changed.edges).toHaveLength(1)
    expect(roleOf(next, 'planner-gate')).toBe('flow')
    expect(next.edges['planner-gate'].style.width).toBeGreaterThan(thin)
    expect(next.edges['planner-gate'].style).toEqual(next.edges['pr-gate'].style)
    // Nothing is left for the model to name: every connector that reads otherwise has the look of what it is.
    expect(relookDefaults(doc, next)).toEqual({})
    // A look a person gave the connector is kept, whatever it reads as.
    const styled = produce(doc, (draft) => {
      draft.edges['planner-gate'].style.dash = 'dotted'
    })
    const kept = applied(styled, advise(styled).find((finding) => finding.id === 'badEndsHere:gate:rejected')?.fixes[0] as Fix).doc
    expect(roleOf(kept, 'planner-gate')).toBe('flow')
    expect(kept.edges['planner-gate'].style).toEqual(styled.edges['planner-gate'].style)
    // A fix that draws no connector and changes no role leaves every look alone.
    const marked = applied(doc, advise(doc).find((finding) => finding.id === 'badEndsHere:gate:rejected')?.fixes.at(-1) as Fix).doc
    expect(marked.edges).toBe(doc.edges)
  })

  /** What the lead does in a run of "A working day": how it ends, and what the shape with that id did for it. */
  const leadAt = (doc: ArchDocument, nodeId: ID): { done: number; failed: number; cost: number; ended: number; worked: number; calls: number } => {
    const graph = readFactory(doc)
    const run = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    const at = [...graph.stations.values()].find((station) => station.nodeId === nodeId)?.id
    const visits = run.spans.filter((span) => span.kind === 'work' && span.at === at)
    return {
      done: run.totals.done,
      failed: run.totals.failed,
      cost: run.totals.cost,
      ended: run.ended,
      worked: visits.reduce((sum, span) => sum + (span.end - span.start), 0),
      calls: run.spans.filter((span) => span.kind === 'move' && graph.links.get(span.at)?.role === 'call').length,
    }
  }

  // The checker's drawing: an agent that asks a model, a pull request, a reviewer, and no trigger. Nothing stored.
  const noTrigger = (): ArchDocument =>
    drawn(
      [
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'pr', concept: 'pull-request' },
        { id: 'rev', concept: 'reviewer' },
        { id: 'gateway', concept: 'llm-gateway', x: 0, z: 240 },
      ],
      [{ from: 'agent', to: 'pr' }, { from: 'pr', to: 'rev' }, { from: 'agent', to: 'gateway' }],
    )

  it('"Make … the start": the shape goes on standing in, and a run is what it was', () => {
    const doc = noTrigger()
    const before = leadAt(doc, 'agent')
    // Standing in, the agent works on what it starts: its time, its cost and its calls.
    expect(before.done).toBe(1)
    expect(before.worked).toBeGreaterThan(0)
    expect(before.cost).toBeGreaterThan(0)
    expect(before.calls).toBeGreaterThan(0)
    const fix = fixOf(advise(doc), 'noSource', 'makeStart')
    expect(fix.label).toBe('Make Coding agent the start')
    expect(fix.say).toBe('Coding agent is where work starts now, and it still works on what it starts.')
    const { doc: next, changed } = applied(doc, fix)
    expect(changed).toEqual({ nodes: ['agent'], edges: [] })
    // No role is stored (a shape whose role as a source is stored only sends): the person has said it is meant to start.
    expect(next.nodes.agent.factory?.role).toBeUndefined()
    expect(isIntended(next, { node: 'agent' }, 'noSource')).toBe(true)
    // The same run: the agent's visit, the cost and the calls are all there.
    expect(leadAt(next, 'agent')).toEqual(before)
    // The row is gone, nothing else came, and the drawing reads as one that starts there.
    expect(advise(next).map((finding) => finding.id)).toEqual(advise(doc).map((finding) => finding.id).filter((id) => id !== 'noSource:agent'))
    expect(nothingStarts(doc, readFactory(doc))).toBe(true)
    expect(drawingLines(doc, readFactory(doc))[1]).toBe('Nothing starts work yet.')
    expect(nothingStarts(next, readFactory(next))).toBe(false)
    expect(drawingLines(next, readFactory(next))[1]).toBe('Work starts at Coding agent and ends at Reviewer.')
    // Applied again it changes nothing, and "That is intended" would have done the same.
    expect(applied(next, fix).doc).toBe(next)
    expect(applied(doc, fixOf(advise(doc), 'noSource', 'intended')).doc.nodes.agent.factory).toEqual(next.nodes.agent.factory)
  })

  it('"Add a trigger in front of …" lays none where the drawing was turned to a notation since', () => {
    const doc = drawn([{ id: 'baker', concept: 'agent' }], [])
    const fix = fixOf(advise(doc), 'noSource', 'trigger')
    const once = applied(doc, fix).doc
    const turned = produce(once, (draft) => {
      for (const node of Object.values(draft.nodes)) Object.assign(node, { was: node.concept, concept: 'c4-container' })
    })
    expect(applied(turned, fix).changed).toEqual({ nodes: [], edges: [] })
  })

  it('"Add a trigger in front of …" leaves the agent its work too: the lead costs and takes what it did', () => {
    const doc = noTrigger()
    const before = leadAt(doc, 'agent')
    const after = leadAt(applied(doc, fixOf(advise(doc), 'noSource', 'trigger')).doc, 'agent')
    expect([after.done, after.cost, after.worked, after.calls]).toEqual([before.done, before.cost, before.worked, before.calls])
  })

  it('"Make … the start" where no shape can stand in: a source, and the toast, the idea and the run say the same', () => {
    // Two shapes that only answer each other: nothing can stand in, and no run does anything.
    const doc = factoryDoc(
      [{ id: 'a' }, { id: 'b' }],
      [
        { id: 'e1', from: 'a', to: 'b', role: 'call' },
        { id: 'e2', from: 'b', to: 'a', role: 'call' },
      ],
    )
    expect(readFactory(doc).entries).toEqual([])
    expect(simulate(readFactory(doc), BUILT_IN_SCENARIOS[0], { part: 'lead' }).totals.started).toBe(0)
    const fix = fixOf(advise(doc), 'noSource', 'makeStart')
    // No hand-off leaves the shape, so there is nowhere to send the work on to: the toast does not say it does.
    expect(fix.say).toBe('a is where work starts now, but no hand-off leads on from it yet, so what it starts ends there.')
    const next = applied(doc, fix).doc
    const graph = readFactory(next)
    const station = graph.stations.get('a')
    expect([station?.role, station?.every, station?.makes]).toEqual(['source', 600, 'task'])
    expect(graph.entries).toEqual(['a'])
    expect(graph.problems.some((problem) => problem.code === 'noSource')).toBe(false)
    // The engine says nothing of a shape somebody made a source (3.2, a, is about a source by default), and a
    // run starts work there, which ends at once. The one idea left says that, in the toast's words: never
    // "it sends nothing" of a shape a run starts work at.
    expect(graph.problems).toEqual([])
    const after = advise(next)
    expect(after.map((finding) => [finding.level, finding.id, finding.say])).toEqual([
      ['hint', 'sourceGoesNowhere:a', 'a starts tasks, but no hand-off leads on from it, so what it starts ends there.'],
    ])
    expect(after[0].fixes.map((one) => [one.label, one.say])).toEqual([
      ['Leave it out of runs', 'a takes no part in a run now.'],
      ['That is intended', 'Marked as intended: what a starts ends there.'],
    ])
    const run = simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    expect([run.totals.started, run.totals.done]).toEqual([1, 1])
    expect(run.spans.filter((span) => span.kind === 'work').map((span) => span.at)).toEqual(['a'])
  })

  it('"Make … the start" is not offered where the shape has no room for one more fact', () => {
    const doc = noTrigger()
    const facts: Record<string, string> = {}
    for (let i = 0; i < 24; i++) facts[`fact ${i}`] = 'x'
    doc.nodes.agent.factory = { facts }
    const row = advise(doc).find((finding) => finding.code === 'noSource') as Finding
    expect(row.fixes.map((fix) => fix.id)).toEqual(['trigger'])
    expect(row.intendedAt).toBeNull()
  })

  it('"Hand work to it from …": from the nearest shape work stands at, never from one the shape itself leads to', () => {
    // Devices leads to Stream, which work reaches from Checkout: handing work from Stream to Devices would make a loop.
    const doc = factoryDoc(
      [{ id: 'Checkout', role: 'source', x: 0 }, { id: 'Stream', x: 600 }, { id: 'Devices', x: 500, z: 200 }],
      [
        { id: 'e1', from: 'Checkout', to: 'Stream' },
        { id: 'e2', from: 'Devices', to: 'Stream' },
      ],
    )
    const list = advise(doc)
    const fix = fixOf(list, 'unreached', 'handFrom')
    // Not worked by an agent: the row names it (8.5, "No way in").
    expect(fix.label).toBe('Hand work to Devices from Checkout')
    const { doc: next, changed } = applied(doc, fix)
    expect(next.edges[changed.edges[0]].factory).toEqual({ role: 'flow', on: '' })
    expect([next.edges[changed.edges[0]].source.nodeId, next.edges[changed.edges[0]].target.nodeId]).toEqual(['Checkout', 'Devices'])
    expect(advise(next)).toEqual([])
  })

  it('"Give up after 3 laps at …": the laps and nothing more; what gave up is a finding of its own, with its own fix', () => {
    const doc = drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'agent', concept: 'always-on-agent', label: 'Coding agent' },
        { id: 'ci', concept: 'pull-request', label: 'Draft' },
        { id: 'lead', concept: 'reviewer', label: 'Tech lead', z: 240, run: { outcomes: { done: 1 } } },
      ],
      [
        { from: 'chat', to: 'agent' },
        { from: 'agent', to: 'ci' },
        { from: 'ci', to: 'agent' },
        { from: 'ci', to: 'lead' },
      ],
    )
    const list = advise(doc)
    const fix = fixOf(list, 'loopWithoutLimit', 'laps3')
    expect(fix.label).toBe('Give up after 3 laps at Coding agent')
    expect(fix.say).toBe('Coding agent gives up after 3 laps.')
    const { doc: next, changed } = applied(doc, fix)
    expect(next.nodes.agent.factory).toEqual({ laps: 3 })
    expect(changed).toEqual({ nodes: ['agent'], edges: [] })
    expect(Object.keys(next.edges)).toEqual(Object.keys(doc.edges))
    // The new row, as it should be: what the agent gives up on has no way on, and a person is there to take it.
    const gaveUp = advise(next).filter((finding) => finding.level !== 'hint')
    expect(gaveUp.map((finding) => [finding.id, finding.say])).toEqual([['badEndsHere:agent:gaveUp', 'Coding agent can give up, and what it gave up on has no way on.']])
    expect(gaveUp[0].fixes[0].label).toBe('Send it to a person: Tech lead')
    const handed = applied(next, gaveUp[0].fixes[0])
    expect(handed.doc.edges[handed.changed.edges[0]].factory).toEqual({ role: 'flow', on: 'gaveUp' })
    expect(handed.doc.edges[handed.changed.edges[0]].target.nodeId).toBe('lead')
    expect(advise(handed.doc).filter((finding) => finding.level !== 'hint')).toEqual([])
    expect(applied(doc, fixOf(list, 'loopWithoutLimit', 'laps5')).doc.nodes.agent.factory).toEqual({ laps: 5 })
  })

  it('"Let … end as risky, 10% of the time": the other outcomes give way and the shares still add up', () => {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Risk router', outcomes: { routine: 0.75, urgent: 0.25 } }, { id: 'Queue' }],
      [
        { id: 'e1', from: 'Chat', to: 'Risk router' },
        { id: 'e2', from: 'Risk router', to: 'Queue', on: 'risky' },
      ],
    )
    const next = applied(doc, fixOf(advise(doc), 'outcomeNeverGiven', 'letEnd')).doc
    const outcomes = next.nodes['Risk router'].factory?.outcomes ?? {}
    expect(outcomes).toEqual({ routine: 0.675, urgent: 0.225, risky: 0.1 })
    expect(Object.values(outcomes).reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 6)
    const any = applied(doc, fixOf(advise(doc), 'outcomeNeverGiven', 'anyOutcome')).doc
    expect(any.edges.e2.factory?.on).toBe('')
  })

  it('"Remove the step" takes the step out of the scenario and nothing else', () => {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Router', outcomes: { small: 0.5, large: 0.5 } }, { id: 'Desk' }, { id: 'Queue' }, { id: 'Done' }],
      [
        { id: 'e1', from: 'Chat', to: 'Router' },
        { id: 'e2', from: 'Router', to: 'Desk', on: 'small' },
        { id: 'e3', from: 'Router', to: 'Queue', on: 'large' },
        { id: 'e4', from: 'Desk', to: 'Done' },
      ],
    )
    const told = scenario({
      id: 's1',
      steps: [
        { id: 't1', hops: [{ edge: 'e1' }, { edge: 'e3' }], say: 'A large one goes to the queue.' },
        { id: 't2', hops: [{ edge: 'e4' }], say: 'From the desk, where the work is not.' },
      ],
    })
    doc.factory = { scenarios: [told], kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [] }
    const list = advise(doc, told)
    const fix = fixOf(list, 'stepCannotHappen', 'removeStep')
    const { doc: next, changed } = applied(doc, fix)
    expect(changed).toEqual({ nodes: [], edges: [] })
    expect(next.factory?.scenarios[0].steps.map((step) => step.id)).toEqual(['t1'])
    expect(next.nodes).toBe(doc.nodes)
  })
})

/* ------------------------------------------------------- inside a shape's diagram */

describe('a finding in the diagram inside a shape', () => {
  const base = (): ArchDocument =>
    factoryDoc(
      [
        { id: 'Chat', role: 'source' },
        { id: 'CI pipeline', inside: 'ci' },
      ],
      [{ id: 'e1', from: 'Chat', to: 'CI pipeline' }],
      {
        ci: {
          shapes: [{ id: 'Lint' }, { id: 'Unit tests' }, { id: 'Report' }],
          connectors: [
            { id: 'i1', from: 'Lint', to: 'Unit tests' },
            { id: 'i2', from: 'Unit tests', to: 'Report', on: 'risky' },
          ],
        },
      },
    )

  it('is fixed in that diagram, once it is the one on the stage', () => {
    const inside = opened(base(), 'CI pipeline')
    const row = advise(inside)[0]
    expect(row.id).toBe('outcomeNeverGiven:ci/i2:risky')
    expect(row.intendedAt).toEqual({ node: 'Unit tests', diagram: 'ci' })
    const fix = row.fixes.find((one) => one.id === 'anyOutcome') as Fix
    const { doc: next, changed } = applied(inside, fix)
    expect(changed).toEqual({ nodes: [], edges: ['i2'] })
    expect(next.edges.i2.factory?.on).toBe('')
    expect(advise(next).some((finding) => finding.id === row.id)).toBe(false)
  })

  it('changes nothing while another diagram is on the stage', () => {
    const main = base()
    const row = advise(main).find((finding) => finding.id === 'outcomeNeverGiven:ci/i2:risky') as Finding
    for (const fix of row.fixes) {
      const { doc: next, changed } = applied(main, fix)
      expect(next).toBe(main)
      expect(changed).toEqual({ nodes: [], edges: [] })
    }
  })
})

/* ------------------------------------------------- where a hand-off must not arrive */

describe('a way back may lead into the way in of a diagram; no other hand-off a fix draws does', () => {
  it('inside a shape: changed work is sent back to the first shape, which stays the way in', () => {
    const base = factoryDoc(
      [
        { id: 'Chat', role: 'source' },
        { id: 'Coding agent', inside: 'inner' },
      ],
      [{ id: 'e1', from: 'Chat', to: 'Coding agent' }],
      {
        inner: {
          shapes: [{ id: 'Write code', by: 'agent' }, { id: 'Run tests', outcomes: { passed: 0.8, changed: 0.2 } }],
          connectors: [{ id: 'i1', from: 'Write code', to: 'Run tests' }],
        },
      },
    )
    const wayIn = (doc: ArchDocument): readonly string[] => readFactory(doc).stations.get('Coding agent')?.inner?.entries ?? []
    // With the main diagram on the stage and with the inner one: the list is the same, and so is what it offers.
    for (const stage of [base, opened(base, 'Coding agent')]) {
      const row = advise(stage).find((finding) => finding.code === 'softOutcomeLost') as Finding
      expect(row.id).toBe('softOutcomeLost:inner/Run tests:changed')
      // The agent upstream is the way into the diagram. A way back is no arrival when the first shape is chosen.
      expect(row.fixes.map((fix) => fix.label)).toEqual(['Send changed work back to Write code', 'That is intended'])
    }
    const inside = opened(base, 'Coding agent')
    expect(holdForEveryFix(inside)).toBeGreaterThan(0)
    expect(wayIn(inside)).toEqual(['Coding agent/Write code'])
    const sent = applied(inside, fixOf(advise(inside), 'softOutcomeLost', 'sendBack')).doc
    expect(wayIn(sent)).toEqual(['Coding agent/Write code'])
    expect(readFactory(sent).problems.map((problem) => problem.code)).not.toContain('innerWithoutEntry')
    expect(advise(sent).some((finding) => finding.code === 'softOutcomeLost')).toBe(false)
    // And it holds wherever the shapes stand: a hand-off that asks for a bad outcome or a warning is a way back
    // and no arrival when the first shape is chosen, so with the agent drawn east of the tests the fix is
    // offered just the same and leaves the way in where it was.
    const tested = produce(inside, (draft) => {
      draft.nodes['Write code'].position.x = draft.nodes['Run tests'].position.x + 240
    })
    expect(wayIn(tested)).toEqual(['Coding agent/Write code'])
    expect(wayIn(applied(tested, fixOf(advise(tested), 'softOutcomeLost', 'sendBack')).doc)).toEqual(['Coding agent/Write code'])
  })

  it('in the main diagram: failed work is sent back to the shape that stands in as the start, which goes on standing in', () => {
    const doc = factoryDoc(
      [{ id: 'Coding agent', by: 'agent' }, { id: 'Run tests', outcomes: { passed: 0.8, failed: 0.2 } }],
      [{ id: 'e1', from: 'Coding agent', to: 'Run tests' }],
    )
    const row = advise(doc).find((finding) => finding.code === 'badEndsHere') as Finding
    // The table of 8.5 has it first; every other hand-off a fix draws still keeps off the shape that stands in.
    expect(row.fixes.map((fix) => fix.id)).toEqual(['sendBack', 'toPerson', 'intended'])
    expect(row.fixes[0].label).toBe('Send failed work back to Coding agent')
    expect(holdForEveryFix(doc)).toBeGreaterThan(0)
    const next = applied(doc, row.fixes[0]).doc
    const graph = readFactory(next)
    expect(graph.entries).toEqual(['Coding agent'])
    expect(graph.problems.filter((problem) => problem.code === 'noSource').map((problem) => problem.at)).toEqual([{ node: 'Coding agent' }])
    expect(next.nodes['Coding agent'].factory?.laps).toBe(3)
    // What the agent gives up on is the next finding, as on "A line to finish".
    expect(advise(next).map((finding) => finding.id)).toEqual(['noSource:Coding agent', 'badEndsHere:Coding agent:gaveUp'])
  })

  it('the same answer with a diagram inside a shape open: the main diagram is read where the document keeps it then', () => {
    const base = factoryDoc(
      [{ id: 'Coding agent', by: 'agent', inside: 'inner' }, { id: 'Run tests', outcomes: { passed: 0.8, failed: 0.2 } }],
      [{ id: 'e1', from: 'Coding agent', to: 'Run tests' }],
      { inner: { shapes: [{ id: 'Plan' }, { id: 'Write' }], connectors: [{ id: 'i1', from: 'Plan', to: 'Write' }] } },
    )
    expect(readFactory(base).entries).toEqual(['Coding agent'])
    const offered = (doc: ArchDocument): string[] => (advise(doc).find((finding) => finding.id === 'badEndsHere:Run tests:failed') as Finding).fixes.map((fix) => fix.label)
    expect(offered(base)).toEqual(['Send failed work back to Coding agent', 'Send it to a person', 'Let it end there'])
    expect(offered(opened(base, 'Coding agent'))).toEqual(offered(base))
  })

  it('not where the way in would move: the engine is asked about the drawing as it would be', () => {
    // A second line no hand-off arrives at. Whether a way back into Coding agent leaves it standing in there is
    // the engine's to say (`firstFree`): today Docs agent would stand in, and the lead would never come to the
    // coding agent. The fix is offered exactly where the engine keeps the start.
    const doc = factoryDoc(
      [
        { id: 'Coding agent', by: 'agent' },
        { id: 'Run tests', outcomes: { passed: 0.8, failed: 0.2 } },
        { id: 'Docs agent', by: 'agent', z: 480 },
        { id: 'Wiki', z: 480 },
      ],
      [
        { id: 'e1', from: 'Coding agent', to: 'Run tests' },
        { id: 'e2', from: 'Docs agent', to: 'Wiki' },
      ],
    )
    expect(readFactory(doc).entries).toEqual(['Coding agent'])
    const drawnBack = produce(doc, (draft) => {
      const edge = createEdge({ id: 'back', source: 'Run tests', target: 'Coding agent' })
      edge.factory = { role: 'flow', on: 'failed' }
      draft.edges.back = edge
    })
    const stays = readFactory(drawnBack).entries.join() === 'Coding agent'
    const row = advise(doc).find((finding) => finding.code === 'badEndsHere') as Finding
    expect(row.fixes.map((fix) => fix.id)).toEqual(stays ? ['sendBack', 'toPerson', 'intended'] : ['toPerson', 'intended'])
    // Whatever is offered, no fix of the drawing moves the start.
    for (const finding of advise(doc)) {
      for (const fix of finding.fixes.flatMap((one) => [one, ...(one.choices ?? [])])) {
        if (fix.id.startsWith('trigger') || fix.id === 'handFrom' || fix.id === 'leaveOut') continue
        expect(readFactory(applied(doc, fix).doc).entries, `${finding.id} / ${fix.id}`).toEqual(['Coding agent'])
      }
    }
    expect(holdForEveryFix(doc)).toBeGreaterThan(0)
  })

  it('fixesFor at a shape with two bad outcomes and no way on: each outcome has the fixes of its own row', () => {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Coding agent', by: 'agent', laps: 3 }, { id: 'Checks', outcomes: { passed: 0.7, failed: 0.2, timedOut: 0.1 } }, { id: 'Reviewer', by: 'person' }],
      [
        { id: 'e1', from: 'Chat', to: 'Coding agent' },
        { id: 'e2', from: 'Coding agent', to: 'Checks' },
        { id: 'e3', from: 'Checks', to: 'Reviewer', on: 'passed' },
        { id: 'e4', from: 'Coding agent', to: 'Reviewer', on: 'gaveUp' },
        { id: 'e5', from: 'Coding agent', to: 'Coding agent' },
      ],
    )
    const graph = readFactory(doc)
    const list = adviseFactory(doc, graph)
    expect(list.filter((finding) => finding.code === 'badEndsHere').map((finding) => finding.id)).toEqual(['badEndsHere:Checks:failed', 'badEndsHere:Checks:timedOut'])
    const at = { node: 'Checks' }
    // With no outcome: the first row's, as before.
    expect(fixesFor('badEndsHere', at, doc, graph)[0].label).toBe('Send failed work back to Coding agent')
    expect(fixesFor('badEndsHere', at, doc, graph, 'failed')).toBe(fixesFor('badEndsHere', at, doc, graph))
    expect(fixesFor('badEndsHere', at, doc, graph, 'timedOut')[0].label).toBe('Send work that timed out back to Coding agent')
    // An outcome that has its way on has no row there, and gets no other outcome's fix.
    expect(fixesFor('badEndsHere', at, doc, graph, 'passed')).toEqual([])
    // A code whose rows are about no outcome answers as it does without one.
    const loop = list.find((finding) => finding.code === 'loopWithoutLimit')
    if (loop && 'node' in loop.at) expect(fixesFor('loopWithoutLimit', loop.at, doc, graph, 'failed')).toBe(loop.fixes)
    // The fix of the second outcome settles its own row and leaves the first.
    const next = applied(doc, fixesFor('badEndsHere', at, doc, graph, 'timedOut')[0]).doc
    expect(advise(next).filter((finding) => finding.code === 'badEndsHere').map((finding) => finding.id)).toEqual(['badEndsHere:Checks:failed'])
  })

  it('"Let … end as …" is not offered for a shape that has its eight outcomes', () => {
    const outcomes = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((name) => [`way ${name}`, 0.125]))
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Router', outcomes }, { id: 'Queue' }],
      [
        { id: 'e1', from: 'Chat', to: 'Router' },
        { id: 'e2', from: 'Router', to: 'Queue', on: 'risky' },
      ],
    )
    const row = advise(doc).find((finding) => finding.code === 'outcomeNeverGiven') as Finding
    expect(row.fixes.map((fix) => fix.id)).toEqual(['anyOutcome', 'intended'])
  })
})

/* ------------------------------------------------------------- reading the draft */

describe('a fix reads what is there from the draft it is given', () => {
  it('places the new shape by where the shapes are now, not where they were when the list was made', () => {
    const doc = gapsDoc()
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'reviewer')
    const moved = produce(doc, (draft) => {
      draft.nodes.evals.position = { x: 4000, z: 4000 }
      draft.nodes.deploy.position = { x: 4480, z: 4000 }
    })
    const { doc: next, changed } = applied(moved, fix)
    expect(next.nodes[changed.nodes[0]].position).toEqual({ x: 4240, z: 4000 })
  })

  it('does nothing when the shape it is about is gone', () => {
    const doc = gapsDoc()
    const fix = fixOf(advise(doc), 'releaseWithoutReview', 'reviewer')
    const gone = produce(doc, (draft) => {
      delete draft.nodes.evals
      delete draft.edges['unit-evals']
      delete draft.edges['evals-deploy']
    })
    const { doc: next, changed } = applied(gone, fix)
    expect(next).toBe(gone)
    expect(changed).toEqual({ nodes: [], edges: [] })
  })

  it('gives the same fixes for a finding asked again', () => {
    const doc = gapsDoc()
    const graph = readFactory(doc)
    for (const finding of adviseFactory(doc, graph)) {
      const { fixes, ...seed } = finding
      expect(fixesOfSeed(seed, doc, graph).map((fix) => [fix.id, fix.label, fix.say])).toEqual(fixes.map((fix) => [fix.id, fix.label, fix.say]))
    }
  })
})

describe('what the checker found', () => {
  const lineTo = (more: readonly Drawn[], joined: ReadonlyArray<{ from: ID; to: ID; run?: Partial<EdgeFactory> }> = []): ArchDocument =>
    drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'unit', concept: 'unit-tests' }, ...more],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'unit' }, ...joined],
    )
  const row = (doc: ArchDocument, code = 'badEndsHere'): Finding => {
    const found = advise(doc).find((finding) => finding.code === code)
    if (!found) throw new Error(`no row ${code}`)
    return found
  }
  const toFix = (doc: ArchDocument): string[] => advise(doc).filter((finding) => finding.level !== 'hint').map((finding) => finding.id)

  it('"the nearest person": a reviewer who stands by is taken, and the way back for what they send back is drawn with it', () => {
    const doc = lineTo([{ id: 'rev', concept: 'reviewer', x: 480, z: 240 }])
    const fixes = row(doc).fixes
    const toPerson = fixes.find((fix) => fix.id === 'toPerson') as Fix
    expect(toPerson.say).toBe('Failed work at Unit tests goes to Reviewer now, and changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.')
    const next = applied(doc, toPerson)
    expect(next.changed.nodes).toEqual([])
    expect(Object.keys(next.doc.nodes)).toHaveLength(Object.keys(doc.nodes).length)
    expect(between(next.doc, 'Unit tests', 'Reviewer').map((edge) => edge.factory?.on)).toEqual(['failed'])
    expect(between(next.doc, 'Reviewer', 'Coding agent').map((edge) => [edge.factory?.on, edge.label])).toEqual([['changed', 'sent back with changes']])
    expect(between(next.doc, 'Coding agent', 'Reviewer').map((edge) => edge.factory?.on)).toEqual(['gaveUp'])
    expect(toFix(next.doc)).toEqual([])
    const sendBack = fixes.find((fix) => fix.id === 'sendBack') as Fix
    // The send-back sets the laps and draws nothing more: what the agent gives up on is a row of its own.
    expect(sendBack.say).toBe('Failed work at Unit tests goes back to Coding agent, which gives up after 3 laps.')
    expect(toFix(applied(doc, sendBack).doc)).toEqual(['badEndsHere:coder:gaveUp'])
    expect(toFix(applied(doc, fixes.find((fix) => fix.id === 'ciFixer') as Fix).doc)).toEqual([])
  })

  it('"the nearest person or inbox": an inbox somebody serves is taken before the person behind it, however far that person stands', () => {
    const doc = lineTo(
      [{ id: 'inbox', concept: 'inbox', x: 240, z: 240 }, { id: 'boss', concept: 'on-call', label: 'On call', x: 1200, z: 240 }],
      [{ from: 'inbox', to: 'boss', run: { role: 'flow' } }],
    )
    const says = row(doc).fixes.map((fix) => fix.say)
    expect(says.slice(0, 3)).toEqual([
      'Failed work at Unit tests goes back to Coding agent, which gives up after 3 laps.',
      'Failed work at Unit tests goes to Inbox now.',
      'Added CI fixer: after 3 laps the work goes to Inbox.',
    ])
    // A person who stands nearer and is served by no inbox is taken first: people and inboxes are looked at together.
    const near = lineTo(
      [{ id: 'inbox', concept: 'inbox', x: 240, z: 480 }, { id: 'boss', concept: 'on-call', label: 'On call', x: 1200, z: 480 }, { id: 'dev', concept: 'on-call', label: 'Developer', x: 480, z: 240 }],
      [{ from: 'inbox', to: 'boss', run: { role: 'flow' } }],
    )
    expect((row(near).fixes.find((fix) => fix.id === 'toPerson') as Fix).say).toBe('Failed work at Unit tests goes to Developer now.')
  })

  it('a new shape lands clear of the shape south of it, its own name included', () => {
    for (const z of [320, 340, 360, 380, 400, 420, 440]) {
      const doc = madeToSayWork(drawn(
        [{ id: 'hook', concept: 'webhook' }, { id: 'guard', concept: 'guardrail', x: 240 }, { id: 'db', concept: 'database', x: 480 }, { id: 'gate', concept: 'approval-gate', label: 'Approval', x: 240, z }],
        [{ from: 'hook', to: 'guard' }, { from: 'guard', to: 'db' }],
      ))
      const found = advise(doc).find((finding) => finding.code === 'badEndsHere' && 'node' in finding.at && finding.at.node === 'guard')
      const fix = found?.fixes.find((one) => one.id === 'toPerson')
      if (!fix) throw new Error('no fix')
      const next = applied(doc, fix)
      const made = next.doc.nodes[next.changed.nodes[0]]
      const room = roomOf(made)
      for (const other of Object.values(next.doc.nodes)) {
        if (other.id === made.id) continue
        const taken = roomOf(other)
        const hit = room.minX < taken.maxX && room.maxX > taken.minX && room.minZ < taken.maxZ && room.maxZ > taken.minZ
        expect(hit, `Approval at z ${z}: the new shape at (${made.position.x}, ${made.position.z}) and ${other.label}`).toBe(false)
      }
    }
  })

  it('A3 with nothing to send changed work back to: the fix settles its row and leaves no new one', () => {
    const doc = madeToSayWork(drawn([{ id: 'hook', concept: 'webhook' }, { id: 'prod', concept: 'production' }], [{ from: 'hook', to: 'prod' }]))
    expect(advise(doc).map((finding) => finding.id)).toEqual(['releaseWithoutReview:prod'])
    for (const id of ['reviewer', 'reviewerAgent', 'routeByRisk']) {
      const fix = row(doc, 'releaseWithoutReview').fixes.find((one) => one.id === id) as Fix
      const next = applied(doc, fix)
      expect(advise(next.doc).map((finding) => finding.id), id).toEqual([])
      // What a new reviewer sends back ends there, and the shape says so: nothing is stored about how it decides.
      const reviewers = next.changed.nodes.map((node) => next.doc.nodes[node]).filter((node) => node.concept !== 'risk-router')
      for (const node of reviewers) expect(node.factory, id).toEqual({ facts: { [intendedFact('softOutcomeLost')]: 'yes' } })
    }
    expect((row(doc, 'releaseWithoutReview').fixes[0] as Fix).say).toBe(
      'Added Reviewer before Production: approved work goes on to Production, and changed work ends there, as nothing before it does the work again.',
    )
  })

  it('a connector that asked for an outcome and showed no label shows the outcome on the connector that replaces it', () => {
    const doc = drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent', run: { laps: 2 } }, { id: 'unit', concept: 'unit-tests' }, { id: 'prod', concept: 'production' }],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'unit' }, { from: 'unit', to: 'prod', run: { role: 'flow', on: 'passed' } }],
    )
    const next = applied(doc, row(doc, 'releaseWithoutReview').fixes[0]).doc
    expect(between(next, 'Unit tests', 'Reviewer').map((edge) => [edge.factory?.on, edge.label])).toEqual([['passed', 'passed']])
  })

  it('a fix that replaces a connector changes nothing when that connector is gone: a second press adds nothing', () => {
    const doc = gapsDoc()
    for (const id of ['reviewer', 'reviewerAgent', 'routeByRisk']) {
      const fix = fixOf(advise(doc), 'releaseWithoutReview', id)
      const once = applied(doc, fix).doc
      const twice = applied(once, fix)
      expect(twice.changed, id).toEqual({ nodes: [], edges: [] })
      expect(twice.doc, id).toBe(once)
    }
  })

  it('says outcomes of two words after the noun, on the button and in the toast', () => {
    const doc = drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'gate', concept: 'approval-gate', label: 'Approval', run: { patience: 3600 } }, { id: 'prod', concept: 'production' }],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'gate' }, { from: 'gate', to: 'prod', run: { role: 'flow', on: 'approved' } }],
    )
    const list = advise(doc).filter((finding) => finding.code === 'badEndsHere')
    expect(list.map((finding) => [finding.id, finding.fixes.map((fix) => fix.label)])).toEqual([
      // A person's own rejection is not sent to a person.
      ['badEndsHere:gate:rejected', ['Send rejected work back to Coding agent', 'Let it end there']],
      ['badEndsHere:gate:timedOut', ['Send work that timed out back to Coding agent', 'Send it to a person', 'Let it end there']],
    ])
    const timedOut = list[1].fixes
    expect(timedOut.map((fix) => fix.say)).toEqual([
      'Work that timed out at Approval goes back to Coding agent, which gives up after 3 laps.',
      'Added Human in the loop: work that timed out at Approval goes there, and whatever that person decides, the work ends there.',
      'Marked as intended: work that timed out ends at Approval.',
    ])
    // The row that is still there keeps its id when the row beside it is fixed.
    const next = applied(doc, list[0].fixes[0]).doc
    expect(advise(next).filter((finding) => finding.code === 'badEndsHere' && finding.outcome === 'timedOut').map((finding) => finding.id)).toEqual(['badEndsHere:gate:timedOut'])
  })

  it('offers no send-back and no CI fixer for a shape that gave up', () => {
    const doc = drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'build', concept: 'unit-tests', label: 'Build', run: { laps: 2, outcomes: { passed: 1 } } }, { id: 'done', label: 'Done' }],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'build' }, { from: 'build', to: 'done' }],
    )
    const found = row(doc)
    expect(found.outcome).toBe('gaveUp')
    expect(found.fixes.map((fix) => fix.label)).toEqual(['Send it to a person', 'Let it end there'])
    expect(found.fixes.map((fix) => fix.say)[1]).toBe('Marked as intended: work that gave up ends at Build.')
  })
})

describe('what the second checker found', () => {
  const toFix = (doc: ArchDocument): string[] => advise(doc).filter((finding) => finding.level !== 'hint').map((finding) => finding.id)
  const everyFix = (doc: ArchDocument): Array<{ finding: Finding; fix: Fix }> =>
    advise(doc).flatMap((finding) => finding.fixes.flatMap((fix) => [fix, ...(fix.choices ?? [])]).map((fix) => ({ finding, fix })))

  // The block "Ask a person through the inbox": the agent hands to a shape that calls an inbox a person serves.
  const asking = (): ArchDocument =>
    drawn(
      [
        { id: 'ticket', concept: 'new-ticket' },
        { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'pr', concept: 'pull-request' },
        { id: 'ask', concept: 'ask-person', x: 240, z: 240 },
        { id: 'inbox', concept: 'inbox', x: 480, z: 240 },
        { id: 'approver', concept: 'human-in-the-loop', label: 'Approver', x: 720, z: 240 },
      ],
      [
        { from: 'ticket', to: 'coder', run: { role: 'flow' } },
        { from: 'coder', to: 'pr', run: { role: 'flow' } },
        { from: 'coder', to: 'ask', run: { role: 'flow' } },
        { from: 'ask', to: 'inbox', run: { role: 'call' } },
        { from: 'inbox', to: 'approver', run: { role: 'flow' } },
      ],
    )

  it('a fix never hands work to the inbox of a person who can say no and has no way back: nothing but what gave up is new afterwards', () => {
    const doc = asking()
    expect(toFix(doc)).toEqual(['badEndsHere:ask:rejected'])
    const sendBack = fixOf(advise(doc), 'badEndsHere', 'sendBack')
    // The send-back draws the way back and sets the laps, and hands nothing to the inbox of the person who said no.
    expect(sendBack.say).toBe('Rejected work at Ask a person goes back to Coding agent, which gives up after 3 laps.')
    const next = applied(doc, sendBack).doc
    expect(between(next, 'Ask a person', 'Coding agent').map((edge) => edge.factory?.on)).toEqual(['rejected'])
    expect(between(next, 'Coding agent', 'Inbox')).toHaveLength(0)
    expect(between(next, 'Inbox', 'Coding agent')).toHaveLength(0)
    // What the agent gives up on is the one new row, as it should be, and its first fix leaves nothing to fix:
    // not to the inbox of a person who can say no and has no way back, so to a new person.
    expect(toFix(next)).toEqual(['badEndsHere:coder:gaveUp'])
    const gaveUp = advise(next).find((finding) => finding.id === 'badEndsHere:coder:gaveUp') as Finding
    expect(toFix(applied(next, gaveUp.fixes[0]).doc)).toEqual([])
  })

  it('"Send it to a person" never hands work back to the person who turned it down', () => {
    const doc = asking()
    const toPerson = fixOf(advise(doc), 'badEndsHere', 'toPerson')
    expect(toPerson.say).toBe('Added Human in the loop: rejected work at Ask a person goes there, and whatever that person decides, the work ends there.')
    const next = applied(doc, toPerson)
    expect(next.changed.nodes).toHaveLength(1)
    expect(between(next.doc, 'Ask a person', 'Inbox').map((edge) => edge.factory?.role)).toEqual(['call'])
    expect(toFix(next.doc)).toEqual([])
  })

  it('an inbox whose person can say no is passed over where the fix cannot draw the way back', () => {
    // Nothing upstream takes a hand-off: the start is a trigger, so the failed work of the check goes to a new person.
    const doc = drawn(
      [{ id: 'hook', concept: 'webhook' }, { id: 'unit', concept: 'unit-tests' }, { id: 'inbox', concept: 'inbox', x: 240, z: 240 }, { id: 'approver', concept: 'human-in-the-loop', label: 'Approver', x: 480, z: 240 }],
      [{ from: 'hook', to: 'unit', run: { role: 'flow' } }, { from: 'inbox', to: 'approver', run: { role: 'flow' } }],
    )
    const toPerson = fixOf(advise(doc), 'badEndsHere', 'toPerson')
    expect(toPerson.say).toBe('Added Human in the loop: failed work at Unit tests goes there, and whatever that person decides, the work ends there.')
    expect(toFix(applied(doc, toPerson).doc).filter((id) => id.includes('approver'))).toEqual([])
  })

  it('A3 where the first release point is a shape with a release point inside: one fix settles the way', () => {
    const doc = drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'ci', concept: 'ci-pipeline', run: { outcomes: { passed: 1 } } }, { id: 'prod', concept: 'production' }],
      [{ from: 'chat', to: 'coder', run: { role: 'flow' } }, { from: 'coder', to: 'ci', run: { role: 'flow' } }, { from: 'ci', to: 'prod', run: { role: 'flow' } }],
    )
    const layer = { ...doc.layers[0], id: 'in-ci-layer' }
    const build = createNode({ id: 'build', concept: 'unit-tests', label: 'Build', layerId: layer.id, x: 0, z: 0, theme: doc.settings.shapeTheme })
    build.factory = { outcomes: { passed: 1 } }
    const canary = createNode({ id: 'canary', concept: 'production', label: 'Canary production', layerId: layer.id, x: 240, z: 0, theme: doc.settings.shapeTheme })
    const into = createEdge({ id: 'build-canary', source: 'build', target: 'canary' })
    into.factory = { role: 'flow' }
    doc.diagrams = { 'in-ci': { id: 'in-ci', name: 'Inside CI', layers: [layer], groundLayerId: layer.id, nodes: { build, canary }, edges: { 'build-canary': into }, views: [] } }
    doc.nodes.ci.explodesTo = 'in-ci'

    const ids = (of: ArchDocument): string[] => advise(of).map((finding) => finding.id)
    expect(ids(doc)).toEqual(['releaseWithoutReview:prod'])
    const fixes = advise(doc)[0].fixes
    expect(fixes[0].label).toBe('Add a reviewer before CI pipeline')
    for (const fix of fixes) expect(ids(applied(doc, fix).doc), fix.id).toEqual([])
    const next = applied(doc, fixes[0]).doc
    // The hand-off that led to CI pipeline leads to the Reviewer now, beside what Coding agent gave up on.
    expect(between(next, 'Coding agent', 'Reviewer').map((edge) => edge.factory?.on)).toEqual(['', 'gaveUp'])
    expect(between(next, 'Coding agent', 'CI pipeline')).toHaveLength(0)
    expect(between(next, 'Reviewer', 'CI pipeline').map((edge) => edge.factory?.on)).toEqual(['approved'])
  })

  it('a stale fix pressed a second time changes nothing, whichever fix it is', () => {
    const lost = drawn(
      [{ id: 'chat', concept: 'chat-message' }, { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'rev', concept: 'reviewer' }, { id: 'done', label: 'Merged' }, { id: 'infra', concept: 'ephemeral-agent', label: 'Infra agent', z: 400 }, { id: 'stage', concept: 'staging', x: 240, z: 400 }],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'rev' }, { from: 'rev', to: 'done' }, { from: 'infra', to: 'stage' }],
    )
    const round = drawn(
      [{ id: 'a', concept: 'ephemeral-agent', label: 'Coding agent' }, { id: 'b', concept: 'ci-pipeline' }, { id: 'boss', concept: 'on-call', label: 'On call', z: 240 }],
      [{ from: 'a', to: 'b', run: { role: 'flow' } }, { from: 'b', to: 'a', run: { role: 'flow' } }],
    )
    let tried = 0
    for (const doc of [gapsDoc(), lost, round]) {
      for (const { finding, fix } of everyFix(doc)) {
        if (fix.go) continue
        const once = applied(doc, fix)
        const twice = applied(once.doc, fix)
        expect(twice.doc, `${finding.id} / ${fix.id}: the second press`).toBe(once.doc)
        tried += 1
      }
    }
    // gapsDoc alone has thirteen fixes and one choice; the two others add the triggers, the hand-off and the laps.
    expect(tried).toBeGreaterThanOrEqual(30)
    // What was pressed twice: one pair of connectors, one CI fixer, one person, one call.
    const doc = gapsDoc()
    const twice = (id: string, code = 'badEndsHere'): ArchDocument => {
      const fix = fixOf(advise(doc), code, id)
      return applied(applied(doc, fix).doc, fix).doc
    }
    expect(between(twice('sendBack'), 'Unit tests', 'Coding agent')).toHaveLength(1)
    expect(Object.values(twice('ciFixer').nodes).filter((node) => node.concept === 'ci-fixer-agent')).toHaveLength(1)
    expect(Object.values(twice('toPerson').nodes).filter((node) => node.concept === 'human-in-the-loop')).toHaveLength(1)
    expect(between(twice('read', 'storeNeverRead'), 'Coding agent', 'RAG DB')).toHaveLength(2)
  })

  it('"That is intended" keeps a shape within the facts a file holds: not offered at the limit, and nothing written past it', () => {
    const facts = (count: number): Record<string, string> => Object.fromEntries(Array.from({ length: count }, (_, i) => [`fact${i}`, 'x']))
    const withFacts = (count: number): ArchDocument =>
      produce(gapsDoc(), (draft) => {
        draft.nodes.rag.factory = { facts: facts(count) }
      })
    const store = (doc: ArchDocument): Finding => advise(doc).find((finding) => finding.code === 'storeNeverRead') as Finding
    // 24 is what a file keeps (FACTORY_LIMITS.facts): a 25th would be gone after a reload, and the mark with it.
    expect(store(withFacts(24)).fixes.map((fix) => fix.id)).toEqual(['read'])
    // "Where it would be written; null when it cannot be": the row names no place for a mark it cannot offer.
    expect(store(withFacts(24)).intendedAt).toBeNull()
    expect(store(withFacts(23)).intendedAt).toEqual({ node: 'rag' })
    const room = withFacts(23)
    const fix = store(room).fixes.find((one) => one.id === 'intended') as Fix
    const marked = applied(room, fix).doc
    expect(Object.keys(marked.nodes.rag.factory?.facts ?? {})).toHaveLength(24)
    expect(isIntended(marked, { node: 'rag' }, 'storeNeverRead')).toBe(true)
    // The list was made while there was room, and the shape was filled since: nothing is written.
    const full = withFacts(24)
    const late = applied(full, fix)
    expect(late.doc).toBe(full)
    expect(late.changed).toEqual({ nodes: [], edges: [] })
  })

  it('walk 1 the other way round: with a CI fixer in the line, changed work still goes back to Coding agent', () => {
    const doc = gapsDoc()
    const fixer = applied(doc, fixOf(advise(doc), 'badEndsHere', 'ciFixer')).doc
    const reviewer = fixOf(advise(fixer), 'releaseWithoutReview', 'reviewer')
    expect(reviewer.label).toBe('Add a reviewer after Evals')
    expect(reviewer.say).toBe('Added Reviewer after Evals: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.')
    const next = applied(fixer, reviewer).doc
    expect(between(next, 'Reviewer', 'Coding agent').map((edge) => edge.factory?.on)).toEqual(['changed'])
    expect(between(next, 'Reviewer', 'CI fixer')).toHaveLength(0)
    expect(between(next, 'Coding agent', 'Reviewer').map((edge) => edge.factory?.on)).toEqual(['gaveUp'])
    expect(next.nodes.coder.factory?.laps).toBe(3)
  })

  it('"Send … work back to …" names the agent that did the work, not a CI fixer that stands in the line', () => {
    // A reviewer behind a check whose failures a CI fixer mends: the fixer is one hand-off back from the check,
    // the agent that did the work two.
    const doc = drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'review', concept: 'reviewer' },
        { id: 'prod', concept: 'production' },
        { id: 'fixer', concept: 'ci-fixer-agent', x: 480, z: 240 },
      ],
      [
        { from: 'chat', to: 'coder' },
        { from: 'coder', to: 'tests' },
        { from: 'tests', to: 'review', run: { on: 'passed' } },
        { from: 'review', to: 'prod', run: { on: 'approved' } },
        { from: 'tests', to: 'fixer', run: { on: 'failed' } },
        { from: 'fixer', to: 'tests' },
      ],
    )
    const list = advise(doc)
    const changed = list.find((finding) => finding.code === 'softOutcomeLost') as Finding
    expect(changed.say).toBe('Reviewer can send work back as changed, but no connector takes changed work, so the work would end there as if it were done.')
    expect(changed.fixes[0].label).toBe('Send changed work back to Coding agent')
    expect(changed.fixes[0].say).toBe('Changed work at Reviewer goes back to Coding agent, which gives up after 3 laps.')
    const next = applied(doc, changed.fixes[0]).doc
    expect(between(next, 'Reviewer', 'Coding agent').map((edge) => edge.factory?.on)).toEqual(['changed'])
    expect(between(next, 'Reviewer', 'CI fixer')).toHaveLength(0)
    expect(advise(next).some((finding) => finding.code === 'softOutcomeLost')).toBe(false)
  })
})

describe('what the check after the repair found', () => {
  const ids = (doc: ArchDocument): string[] => advise(doc).map((finding) => finding.id)
  const into = (doc: ArchDocument, id: ID): string[] =>
    Object.values(doc.edges)
      .filter((edge) => edge.target.nodeId === id)
      .map((edge) => `${doc.nodes[edge.source.nodeId].label.replace(/\s+/g, ' ')}${edge.factory?.on ? ` [${edge.factory.on}]` : ''}`)

  // Two ways to Production with no review on either: through the tests, and through a step beside them.
  const twoWays = (): ArchDocument =>
    drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'prod', concept: 'production' },
        { id: 'docs', label: 'Write docs', x: 480, z: 240 },
      ],
      [{ from: 'chat', to: 'coder' }, { from: 'coder', to: 'tests' }, { from: 'tests', to: 'prod' }, { from: 'coder', to: 'docs' }, { from: 'docs', to: 'prod' }],
    )

  it('a review in front of a release point takes its row away at once: every hand-off that brought work nobody had judged leads through the one new shape', () => {
    const doc = twoWays()
    const row = advise(doc).find((finding) => finding.code === 'releaseWithoutReview') as Finding
    expect(row.id).toBe('releaseWithoutReview:prod')
    expect(row.involves.nodes).toEqual(['chat', 'coder', 'tests', 'prod'])
    // Two hand-offs lead into Production, so the reviewer stands before it and not "after Unit tests".
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Add a reviewer before Production', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'])
    expect(row.fixes.map((fix) => fix.say)).toEqual([
      'Added Reviewer before Production, for the 2 hand-offs that led there without a review: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.',
      'Added Reviewer agent and Reviewer before Production, for the 2 hand-offs that led there without a review: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.',
      'Added Risk router and Reviewer before Production, for the 2 hand-offs that led there without a review: routine work goes on to Production, and risky work goes to Reviewer first.',
      'Marked as intended: work reaches Production without a review.',
    ])
    const { doc: next, changed } = applied(doc, row.fixes[0])
    // One reviewer, and both hand-offs lead to it: the one on the way the row names first.
    expect(changed.nodes.map((id) => next.nodes[id].concept)).toEqual(['reviewer'])
    expect(Object.values(next.nodes).filter((node) => node.concept === 'reviewer')).toHaveLength(1)
    expect(into(next, 'prod')).toEqual(['Reviewer [approved]'])
    expect(into(next, changed.nodes[0])).toEqual(['Unit tests', 'Write docs', 'Coding agent [gaveUp]'])
    expect(changed.edges.slice(0, 2).map((id) => next.edges[id].source.nodeId)).toEqual(['tests', 'docs'])
    expect(Object.hasOwn(next.edges, 'tests-prod') || Object.hasOwn(next.edges, 'docs-prod')).toBe(false)
    // The row is gone after one press of any of its fixes, and no other row of that rule comes.
    for (const fix of row.fixes) {
      const after = advise(applied(doc, fix).doc)
      expect(after.some((finding) => finding.code === 'releaseWithoutReview'), fix.id).toBe(false)
    }
    // A second press from the same list changes nothing.
    expect(applied(next, row.fixes[0]).doc).toBe(next)
    expect(holdForEveryFix(doc)).toBeGreaterThan(0)
  })

  it('where a way passes round the place after the check, the reviewer stands straight before the release point', () => {
    // The way the row names goes through Unit tests and Staging; a longer one goes round both.
    const doc = drawn(
      [
        { id: 'chat', concept: 'chat-message' },
        { id: 'coder', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'tests', concept: 'unit-tests' },
        { id: 'stage', concept: 'staging' },
        { id: 'prod', concept: 'production' },
        { id: 'one', label: 'Step one', x: 480, z: 240 },
        { id: 'two', label: 'Step two', x: 720, z: 240 },
        { id: 'three', label: 'Step three', x: 960, z: 240 },
      ],
      [
        { from: 'chat', to: 'coder' },
        { from: 'coder', to: 'tests' },
        { from: 'tests', to: 'stage' },
        { from: 'stage', to: 'prod' },
        { from: 'coder', to: 'one' },
        { from: 'one', to: 'two' },
        { from: 'two', to: 'three' },
        { from: 'three', to: 'prod' },
      ],
    )
    const row = advise(doc).find((finding) => finding.code === 'releaseWithoutReview') as Finding
    expect(row.involves.nodes).toEqual(['chat', 'coder', 'tests', 'stage', 'prod'])
    expect(row.fixes[0].label).toBe('Add a reviewer before Production')
    const { doc: next, changed } = applied(doc, row.fixes[0])
    expect(into(next, 'prod')).toEqual(['Reviewer [approved]'])
    expect(into(next, changed.nodes[0]).slice(0, 2)).toEqual(['Staging', 'Step three'])
    expect(between(next, 'Unit tests', 'Staging')).toHaveLength(1)
    for (const fix of row.fixes) expect(advise(applied(doc, fix).doc).some((finding) => finding.code === 'releaseWithoutReview'), fix.id).toBe(false)
  })

  it('one way alone: the reviewer stands after the check as before, and its sentence names no other hand-off', () => {
    const fix = fixOf(advise(gapsDoc()), 'releaseWithoutReview', 'reviewer')
    expect([fix.label, fix.say]).toEqual(['Add a reviewer after Evals', 'Added Reviewer after Evals: changed work goes back to Coding agent, which gives up after 3 laps and hands it to Reviewer.'])
  })

  it('on the shipped example "Whiteboard workflow" three hand-offs lead into PROD PIPELINE: one press, one reviewer, and the row is gone', () => {
    const doc = loadSample('whiteboard-workflow') as ArchDocument
    const row = advise(doc).find((finding) => finding.code === 'releaseWithoutReview') as Finding
    expect(row.id).toBe('releaseWithoutReview:n_prod_pipeline')
    expect(into(doc, 'n_prod_pipeline')).toEqual(['DEV CODE REVIEW', 'AGENT', 'PERSON UI FEEDBACK'])
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Add a reviewer before PROD PIPELINE', 'Add a reviewer agent, then a person', 'Route by risk', 'That is intended'])
    expect(row.fixes[0].say).toBe('Added Reviewer before PROD PIPELINE, for the 3 hand-offs that led there without a review: changed work goes back to AGENT, which gives up after 3 laps and hands it to Reviewer.')
    const added: Record<string, string[]> = {}
    for (const fix of row.fixes.slice(0, 3)) {
      const { doc: next, changed } = applied(doc, fix)
      added[fix.id] = changed.nodes.map((id) => next.nodes[id].concept ?? '')
      expect(ids(next), fix.id).not.toContain(row.id)
      expect(advise(next).filter((finding) => finding.level !== 'hint'), fix.id).toEqual([])
      // Whatever came into PROD PIPELINE comes through what the fix added now.
      for (const edge of Object.values(next.edges)) {
        if (edge.target.nodeId === 'n_prod_pipeline') expect(changed.nodes, fix.id).toContain(edge.source.nodeId)
      }
      for (const id of changed.nodes) expect(overlaps(next, id), `${fix.id} lands on no shape`).toEqual([])
    }
    expect(added).toEqual({ reviewer: ['reviewer'], reviewerAgent: ['reviewer-agent', 'reviewer'], routeByRisk: ['risk-router', 'reviewer'] })
  })

  it('with a CI fixer in "A line to finish", changed work at Reviewer goes back to Coding agent, not to the fixer whose gave-up hand-off leads to Reviewer', () => {
    const base = lineToFinishDoc()
    const fixer = fixOf(advise(base), 'badEndsHere', 'ciFixer')
    expect(fixer.say).toBe('Added CI fixer: after 3 laps the work goes to Reviewer.')
    const withFixer = applied(base, fixer).doc
    expect(between(withFixer, 'CI fixer', 'Reviewer').map((edge) => edge.factory?.on)).toEqual(['gaveUp'])
    // Reviewer's own way back is taken away, so that what it sends back has nowhere to go.
    const bare = produce(withFixer, (draft) => {
      for (const edge of between(withFixer, 'Reviewer', 'Coding agent')) delete draft.edges[edge.id]
    })
    const lost = advise(bare).find((finding) => finding.code === 'softOutcomeLost') as Finding
    expect(lost.id).toBe('softOutcomeLost:n_reviewer:changed')
    expect(lost.fixes.map((fix) => fix.label)).toEqual(['Send changed work back to Coding agent', 'That is intended'])
    const next = applied(bare, lost.fixes[0]).doc
    expect(between(next, 'Reviewer', 'Coding agent').map((edge) => edge.factory?.on)).toEqual(['changed'])
    expect(between(next, 'Reviewer', 'CI fixer')).toHaveLength(0)
    expect(ids(next)).not.toContain(lost.id)
  })

  // Two lines and no trigger: Coding agent stands in as the start, and nothing starts Docs agent.
  const twoLines = (): ArchDocument =>
    drawn(
      [
        { id: 'agent', concept: 'ephemeral-agent', label: 'Coding agent' },
        { id: 'pr', concept: 'pull-request' },
        { id: 'main', concept: 'source-control', label: 'Main branch' },
        { id: 'docs', concept: 'ephemeral-agent', label: 'Docs agent', x: 0, z: 240 },
        { id: 'wiki', concept: 'source-control', label: 'Wiki', x: 240, z: 240 },
      ],
      [{ from: 'agent', to: 'pr' }, { from: 'pr', to: 'main' }, { from: 'docs', to: 'wiki' }],
    )

  it('"Add a trigger in front of it" is the first fix of an agent nothing starts, also while another shape stands in (8.5)', () => {
    const doc = twoLines()
    expect(readFactory(doc).entries).toEqual(['agent'])
    expect(ids(doc)).toEqual(['noSource:agent', 'unreached:docs'])
    const row = advise(doc).find((finding) => finding.id === 'unreached:docs') as Finding
    expect(row.say).toBe('Nothing starts Docs agent: no trigger and no hand-off leads to it.')
    expect(row.fixes.map((fix) => fix.label)).toEqual(['Add a trigger in front of it', 'Hand work to it from Coding agent', 'That is intended'])
    expect(row.fixes[0].choices?.map((choice) => choice.label)).toEqual(['Chat message', 'New ticket', 'Schedule', 'Webhook', 'Alarm'])
    // The toast says what else it does: a shape stands in only while nothing starts work.
    expect(row.fixes[0].say).toBe('Added Chat message in front of Docs agent: work starts there now, and no longer at Coding agent.')
    // The trigger in front of the shape that stands in says nothing of the kind.
    expect(fixOf(advise(doc), 'noSource', 'trigger').say).toBe('Added Chat message in front of Coding agent: work starts there now.')

    // Shift+Z: the second line gets its own trigger and the two lines stay two.
    const { doc: next, changed } = applied(doc, row.fixes[0])
    expect(changed.nodes.map((id) => next.nodes[id].concept)).toEqual(['chat-message'])
    expect(between(next, 'Coding agent', 'Docs agent')).toHaveLength(0)
    expect(readFactory(next).entries).toEqual(changed.nodes)
    // Its row is gone and nothing new will not run. Coding agent no longer stands in: its line says so in the
    // place of "Nothing starts work", with the same first fix.
    const after = advise(next)
    expect(after.map((finding) => [finding.level, finding.id, finding.say, finding.fixes[0].label])).toEqual([
      ['warning', 'unreached:agent', 'Nothing starts Coding agent: no trigger and no hand-off leads to it.', 'Add a trigger in front of it'],
    ])
    const both = applied(next, after[0].fixes[0]).doc
    expect(ids(both)).toEqual([])
    expect(readFactory(both).entries).toHaveLength(2)
    expect(holdForEveryFix(doc)).toBeGreaterThan(0)
  })
})
