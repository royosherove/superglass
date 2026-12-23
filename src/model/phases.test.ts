import { describe, expect, it } from 'vitest'
import { describeChanges } from '../api/diff'
import { runScenario } from '../api/factory'
import { checkScenario, readFactory } from '../factory/engine/graph'
import { whatChanged } from '../flags/whatChanged'
import { createDocument, createEdge, createNode } from './defaults'
import { contentOf, flattenToRoot } from './diagrams'
import { changesFrom } from './laterSaid'
import {
  copyMarks,
  docAsOf,
  drawnInHand,
  earliestOf,
  inSeveralPhases,
  isNoMoment,
  layPhases,
  layRemoval,
  newsOf,
  noSuchPhase,
  phaseNamed,
  phaseOfNew,
  phasesOf,
  planRemovePhase,
  planSetPhaseOf,
  planSetPhases,
  ranksOf,
  shapeAsOf,
  thereAsOf,
  thereIn,
} from './phases'
import type { MergeInto, Phased, PhasePlan, RemovalPlanned } from './phases'
import { FIXTURE_INSIDE, FIXTURE_MOVED, FIXTURE_PHASES, FIXTURE_TURNED, phasesFixture, phasesFixtureMoved, phasesFixtureTurned } from './phasesFixture'
import { phasesFixtureScaleSays, SCALE_SAYS } from './testing/phaseEdits'
import type { ArchDocument, ID } from './types'
import { LIMITS, parseDocument, serializeDocument } from './validate'

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const EACH = [TODAY, PILOT, SCALE]

/** The fixture with the diagram inside the reviewer agent open on the stage. */
function insideOpen(doc: ArchDocument): ArchDocument {
  const inside = doc.diagrams![FIXTURE_INSIDE]
  return { ...doc, ...contentOf(inside), openDiagramId: FIXTURE_INSIDE, trail: [{ ...contentOf(doc), diagramId: null, viaNodeId: 'n_reviewer_agent' }] }
}

/** A document with a plan laid, as the store lays one. */
function laid(doc: ArchDocument, plan: PhasePlan): ArchDocument {
  const draft: ArchDocument = structuredClone(doc)
  layPhases(draft, plan)
  return draft
}

type Removal = Extract<RemovalPlanned, { ok: true }>

/** The plan of one way of removing a phase, which the model must not refuse. */
function wayPlanned(doc: ArchDocument, id: ID, into: MergeInto): Removal {
  const plan = planRemovePhase(doc, id, into)
  if (!plan.ok) throw new Error(plan.why)
  return plan
}

/** A document with a removal laid, as the store lays one. */
function removed(doc: ArchDocument, plan: Removal): ArchDocument {
  const draft: ArchDocument = structuredClone(doc)
  layRemoval(draft, plan)
  return draft
}

/** What is drawn as of a phase, in every diagram, by id; `but` leaves out the things an answer counted. */
function drawnAsOf(doc: ArchDocument, phase: ID, but: readonly ID[] = []): Record<string, string[]> {
  const asOf = flattenToRoot(docAsOf(doc, phase))
  const ids = (items: Record<ID, unknown>): string[] => Object.keys(items).filter((id) => !but.includes(id)).sort()
  const out: Record<string, string[]> = { main: [...ids(asOf.nodes), ...ids(asOf.edges)] }
  for (const [id, diagram] of Object.entries(asOf.diagrams ?? {})) out[id] = [...ids(diagram.nodes), ...ids(diagram.edges)]
  return out
}

function countOfThings(doc: ArchDocument): number {
  const flat = flattenToRoot(doc)
  return [flat, ...Object.values(flat.diagrams ?? {})].reduce((sum, content) => sum + Object.keys(content.nodes).length + Object.keys(content.edges).length, 0)
}

describe('the rule: what is there as of a phase', () => {
  const ranks = ranksOf(phasesFixture().phases!)

  it('an item is there from the phase it comes in with until the phase it is gone from', () => {
    const there = (item: { phase?: ID; until?: ID }): boolean[] => [0, 1, 2].map((rank) => thereAsOf(item, rank, ranks))
    expect(there({})).toEqual([true, true, true])
    expect(there({ phase: PILOT })).toEqual([false, true, true])
    expect(there({ until: PILOT })).toEqual([true, false, false])
    expect(there({ phase: PILOT, until: SCALE })).toEqual([false, true, false])
    expect(there({ until: SCALE })).toEqual([true, true, false])
    expect(there({ phase: SCALE })).toEqual([false, false, true])
  })

  it('reads the main diagram of the fixture as of each phase', () => {
    const doc = phasesFixture()
    expect(thereIn(doc, TODAY, null)).toEqual({
      shapes: ['n_ticket', 'n_build', 'n_review', 'n_manual_deploy', 'n_production'],
      connectors: ['e_ticket_build', 'e_build_review', 'e_review_manual_deploy', 'e_manual_deploy_production'],
      gone: [],
    })
    expect(thereIn(doc, PILOT, null)).toEqual({
      shapes: ['n_ticket', 'n_build', 'n_reviewer_agent', 'n_review', 'n_manual_deploy', 'n_production'],
      connectors: ['e_ticket_build', 'e_build_reviewer_agent', 'e_reviewer_agent_review', 'e_review_manual_deploy', 'e_manual_deploy_production'],
      gone: ['e_build_review'],
    })
    // The two connectors of the manual deploy say nothing of phases: they go because an end of theirs is gone.
    expect(thereIn(doc, SCALE, null)).toEqual({
      shapes: ['n_ticket', 'n_build', 'n_reviewer_agent', 'n_review', 'n_deploy_pipeline', 'n_production'],
      connectors: ['e_ticket_build', 'e_build_reviewer_agent', 'e_reviewer_agent_review', 'e_review_deploy_pipeline', 'e_deploy_pipeline_production'],
      gone: ['e_build_review'],
    })
  })

  it('of a diagram inside a shape that is not there yet, nothing is there', () => {
    const doc = phasesFixture()
    expect(thereIn(doc, TODAY, FIXTURE_INSIDE)).toEqual({ shapes: [], connectors: [], gone: [] })
    expect(thereIn(doc, PILOT, FIXTURE_INSIDE)).toEqual({ shapes: ['n_reviewer_agent_read', 'n_reviewer_agent_checklist'], connectors: ['e_reviewer_agent_read_checklist'], gone: [] })
    expect(thereIn(doc, SCALE, FIXTURE_INSIDE)).toEqual({ shapes: ['n_reviewer_agent_read', 'n_reviewer_agent_rules'], connectors: ['e_reviewer_agent_read_rules'], gone: [] })
  })

  it('reads the same whichever diagram is open', () => {
    const open = insideOpen(phasesFixture())
    for (const phase of EACH) {
      expect(thereIn(open, phase, null)).toEqual(thereIn(phasesFixture(), phase, null))
      expect(thereIn(open, phase, FIXTURE_INSIDE)).toEqual(thereIn(phasesFixture(), phase, FIXTURE_INSIDE))
    }
  })

  it('a diagram held by two shapes is there as soon as one of them is', () => {
    const doc = phasesFixture()
    doc.nodes.n_build.explodesTo = FIXTURE_INSIDE
    expect(thereIn(doc, TODAY, FIXTURE_INSIDE).shapes).toEqual(['n_reviewer_agent_read'])
  })

  it('a word that is no phase answers the whole diagram', () => {
    const doc = phasesFixture()
    expect(thereIn(doc, 'p_none', null).shapes).toHaveLength(7)
    expect(thereIn(doc, 'p_none', null).gone).toEqual([])
  })
})

describe('the document as of a phase', () => {
  it('as of Today the reviewer agent, its two connectors and what is inside it are not in the document', () => {
    const asOf = docAsOf(phasesFixture(), TODAY)
    expect(Object.keys(asOf.nodes)).toEqual(['n_ticket', 'n_build', 'n_review', 'n_manual_deploy', 'n_production'])
    expect(Object.keys(asOf.edges)).toEqual(['e_ticket_build', 'e_build_review', 'e_review_manual_deploy', 'e_manual_deploy_production'])
    expect(asOf.diagrams![FIXTURE_INSIDE].nodes).toEqual({})
    expect(asOf.diagrams![FIXTURE_INSIDE].edges).toEqual({})
  })

  it('keeps the phases and the two fields, so that it can be asked again', () => {
    const doc = phasesFixture()
    const asOf = docAsOf(doc, PILOT)
    expect(asOf.phases).toEqual(doc.phases)
    expect(asOf.nodes.n_reviewer_agent.phase).toBe(PILOT)
    expect(docAsOf(asOf, PILOT)).toEqual(asOf)
  })

  it('holds a story for each phase that runs as of its phase with every step and no problem: the first is named for the whole line (its numbers stand under every phase), each later one by its phase', () => {
    const doc = phasesFixture()
    phasesOf(doc).forEach((phase, at) => {
      const asOf = docAsOf(doc, phase.id)
      const scenario = asOf.factory!.scenarios[at]
      expect(scenario.name.startsWith(`${phase.name}: `)).toBe(at > 0)
      expect(scenario.steps.map((step) => step.hops.length)).toEqual(scenario.steps.map(() => 1))
      expect(runScenario(asOf, { scenario: scenario.id }).problems).toEqual([])
    })
  })

  it('cleans what the scenarios say of what is not there: a story keeps its caption and loses the hop', () => {
    const doc = phasesFixture()
    for (const phase of EACH) {
      const asOf = docAsOf(doc, phase)
      const scenario = asOf.factory!.scenarios[0]
      expect(checkScenario(readFactory(asOf), scenario).filter((problem) => problem.level === 'error')).toEqual([])
      for (const step of scenario.steps) for (const hop of step.hops) expect(Object.keys(asOf.edges)).toContain(hop.edge)
    }
    const told = docAsOf(doc, PILOT).factory!.scenarios[0].steps
    expect(told[1]).toMatchObject({ title: 'A person reviews it', hops: [] })
    expect(doc.factory!.scenarios[0].steps[1].hops).toEqual([{ edge: 'e_build_review' }])
  })

  it('lays the changes of every phase up to this one, and leaves the document it was given as it was', () => {
    const doc = phasesFixture()
    expect(docAsOf(doc, PILOT).nodes.n_review.factory?.workers).toBe(doc.nodes.n_review.factory?.workers)
    expect(docAsOf(doc, SCALE).nodes.n_review.factory?.workers).toBe(6)
    expect(doc).toEqual({ ...phasesFixture(), id: doc.id })
  })

  it('a later phase wins over an earlier one on the same property, and a change of what is not there is passed over', () => {
    const doc = phasesFixture()
    doc.phases![1].changes = [
      { target: { node: 'n_review' }, set: { workers: 2 } },
      { target: { node: 'n_deploy_pipeline' }, set: { workers: 3 } },
    ]
    expect(docAsOf(doc, PILOT).nodes.n_review.factory?.workers).toBe(2)
    expect(docAsOf(doc, PILOT).nodes.n_deploy_pipeline).toBeUndefined()
    expect(docAsOf(doc, SCALE).nodes.n_review.factory?.workers).toBe(6)
  })

  it('a run of the document as of each phase answers, each with other totals, and as of Scale Review has 6 at once', () => {
    const doc = phasesFixture()
    const reports = EACH.map((phase) => runScenario(docAsOf(doc, phase)))
    for (const report of reports) {
      expect(report.problems.filter((problem) => /not in the diagram/.test(problem))).toEqual([])
      expect(report.totals.done).toBeGreaterThan(0)
    }
    const totals = reports.map((report) => JSON.stringify(report.totals))
    expect(new Set(totals).size).toBe(3)
    const review = [...readFactory(docAsOf(doc, SCALE)).stations.values()].find((station) => station.nodeId === 'n_review' && station.diagram === null)
    expect(review?.workers).toBe(6)
  })

  it('is the document itself where there is no phase to be as of', () => {
    const plain = createDocument()
    expect(docAsOf(plain, 'p_none')).toBe(plain)
    const doc = phasesFixture()
    expect(docAsOf(doc, null)).toBe(doc)
    expect(docAsOf(doc, 'p_none')).toBe(doc)
  })

  it('with the diagram inside open it is, put back under the main diagram, what it is with the main diagram open', () => {
    const doc = phasesFixture()
    for (const phase of EACH) expect(flattenToRoot(docAsOf(insideOpen(doc), phase))).toEqual(docAsOf(doc, phase))
  })

  it('where nothing is gone from a phase and no phase changes a number, the last phase is the whole drawing', () => {
    const doc = phasesFixture()
    doc.phases = doc.phases!.map(({ changes: _changes, ...phase }) => phase)
    for (const content of [doc, doc.diagrams![FIXTURE_INSIDE]]) {
      for (const item of [...Object.values(content.nodes), ...Object.values(content.edges)]) delete item.until
    }
    expect(isNoMoment(doc)).toBe(false)
    expect(docAsOf(doc, SCALE)).toEqual(doc)
  })

  it('the whole drawing is the factory of no phase when something is gone from one or a phase changes a number', () => {
    expect(isNoMoment(phasesFixture())).toBe(true)
    expect(isNoMoment(createDocument())).toBe(false)
    const growing = createDocument()
    growing.phases = [{ id: 'p_a', name: 'Now' }, { id: 'p_b', name: 'Next' }]
    growing.nodes.n_a = { ...createNode({ id: 'n_a', layerId: growing.groundLayerId }), phase: 'p_b' }
    expect(isNoMoment(growing)).toBe(false)
    growing.phases[1].changes = [{ target: { node: 'n_a' }, set: { workers: 2 } }]
    expect(isNoMoment(growing)).toBe(true)
  })
})

describe('what a phase brings', () => {
  const names = (list: Array<{ name: string }>): string[] => list.map((item) => item.name)

  it('the first phase brings what is there from the first, and takes nothing away', () => {
    const news = newsOf(phasesFixture(), TODAY)
    expect(names(news.comes.shapes)).toEqual(['Ticket', 'Build', 'Review', 'Manual deploy', 'Production'])
    expect(names(news.comes.connectors)).toEqual(['Ticket to Build', 'Build to Review', 'Review to Manual deploy', 'Manual deploy to Production'])
    expect(news.leaves).toEqual({ shapes: [], connectors: [] })
    expect(news.changes).toEqual([])
  })

  it('Pilot brings the reviewer agent with what is inside it, and takes the connector Build to Review away', () => {
    const news = newsOf(phasesFixture(), PILOT)
    expect(news.comes.shapes).toEqual([
      { id: 'n_reviewer_agent', diagram: null, name: 'Reviewer agent' },
      { id: 'n_reviewer_agent_read', diagram: FIXTURE_INSIDE, name: 'Read the change' },
      { id: 'n_reviewer_agent_checklist', diagram: FIXTURE_INSIDE, name: 'Checklist' },
    ])
    expect(names(news.comes.connectors)).toEqual(['Build to Reviewer agent', 'Reviewer agent to Review', 'Read the change to Checklist'])
    expect(news.leaves).toEqual({ shapes: [], connectors: [{ id: 'e_build_review', diagram: null, name: 'Build to Review' }] })
  })

  it('Scale takes the manual deploy away with its connectors, and says its change by the name of what it changes', () => {
    const news = newsOf(phasesFixture(), SCALE)
    expect(names(news.leaves.shapes)).toEqual(['Manual deploy', 'Checklist'])
    expect(names(news.leaves.connectors)).toEqual(['Review to Manual deploy', 'Manual deploy to Production', 'Read the change to Checklist'])
    expect(names(news.comes.shapes)).toEqual(['Deploy pipeline', 'Learned rules'])
    expect(news.changes).toEqual([{ change: { target: { node: 'n_review' }, set: { workers: 6 }, say: 'Review: 6 at once' }, name: 'Review' }])
  })

  it('reads the same with the diagram inside open, and nothing for a word that is no phase', () => {
    expect(newsOf(insideOpen(phasesFixture()), PILOT).comes.shapes).toHaveLength(3)
    expect(newsOf(phasesFixture(), 'p_none')).toEqual({ comes: { shapes: [], connectors: [] }, leaves: { shapes: [], connectors: [] }, changes: [], reshaped: [], resized: [], renamed: [] })
  })

  describe('the shapes that change shape in it', () => {
    const REVIEW = FIXTURE_TURNED.shape
    const DATABASE = { concept: 'database' }
    const ELSEWHERE = FIXTURE_MOVED.later[0].position
    const DIAGRAMS = [null, FIXTURE_INSIDE] as const
    const nodesOf = (doc: ArchDocument, diagram: ID | null): ArchDocument['nodes'] => (diagram === null ? doc.nodes : doc.diagrams![diagram].nodes)

    /** The drawing in three phases in which one shape, of the main diagram or of the one inside, says these entries, whatever they are. */
    function saying(later: unknown, id: ID = REVIEW, diagram: ID | null = null, marks: Phased = {}): ArchDocument {
      const doc = phasesFixture()
      Object.assign(nodesOf(doc, diagram)[id], marks, { later })
      return doc
    }

    const DRAWINGS: ReadonlyArray<[name: string, drawing: () => ArchDocument]> = [
      ['no shape says anything of later phases', phasesFixture],
      ['Review is a database from Pilot on', phasesFixtureTurned],
      ['Review stands elsewhere from Pilot on', phasesFixtureMoved],
      ['Review says a place from Scale on alone', phasesFixtureScaleSays],
      ['Review is a database from Pilot on and moves from Scale on', () => saying([{ from: PILOT, ...DATABASE }, { from: SCALE, position: { ...SCALE_SAYS } }])],
      ['Review is a database from Pilot on and Scale makes it what the file has again', () => saying([{ from: PILOT, ...DATABASE }, { from: SCALE, concept: 'reviewer' }])],
      ['a shape comes in with Pilot and says a change of shape from Pilot on', () => saying([{ from: PILOT, ...DATABASE }], 'n_reviewer_agent')],
      ['a shape is gone from Pilot and says a change of shape from Pilot on', () => saying([{ from: PILOT, ...DATABASE }], 'n_manual_deploy', null, { until: PILOT })],
      ['a shape of the diagram inside is a database from Scale on', () => saying([{ from: SCALE, ...DATABASE }], 'n_reviewer_agent_read', FIXTURE_INSIDE)],
    ]

    /** What memory may hold under what a shape says of later phases, beside what a file can. */
    const HELD: ReadonlyArray<[name: string, later: unknown]> = [
      ['text', 'from Pilot on'],
      ['a list of lists', [[{ from: PILOT, ...DATABASE }]]],
      ['two entries of one phase', [{ from: PILOT, position: ELSEWHERE }, { from: PILOT, ...DATABASE }]],
      ['an entry of a phase that is not there', [{ from: 'p_none', ...DATABASE }]],
      ['a sort that no shape can be from a later phase on', [{ from: PILOT, kind: 'zone' }, { from: SCALE, concept: 'no-such-shape' }]],
    ]

    /** THE LAW, worked out from who is there and from the shape as of two neighbouring phases. */
    function byTheLaw(doc: ArchDocument, at: number): unknown[] {
      if (at === 0) return []
      const [before, now] = [phasesOf(doc)[at - 1].id, phasesOf(doc)[at].id]
      return DIAGRAMS.flatMap((diagram) => {
        const stood = thereIn(doc, before, diagram).shapes
        return thereIn(doc, now, diagram)
          .shapes.filter((id) => stood.includes(id))
          .flatMap((id) => {
            const shape = nodesOf(doc, diagram)[id]
            const [was, is] = [shapeAsOf(doc, shape, before), shapeAsOf(doc, shape, now)]
            return was.kind !== is.kind || was.concept !== is.concept ? [{ id, diagram, name: shape.label, drawn: is }] : []
          })
      })
    }

    it.each([...DRAWINGS, ...HELD.map(([name, later]): [string, () => ArchDocument] => [`Review holds ${name}`, () => saying(later)])])(
      'lists, for every phase, each shape that is there as of it and as of the phase before and is another sort of shape in the two, and agrees with what the shape says it changes: %s',
      (_name, drawing) => {
        const doc = drawing()
        phasesOf(doc).forEach((phase, at) => {
          const { reshaped } = newsOf(doc, phase.id)
          expect(reshaped).toEqual(byTheLaw(doc, at))
          const stood = at === 0 ? [] : thereIn(doc, phasesOf(doc)[at - 1].id, null).shapes
          for (const id of thereIn(doc, phase.id, null).shapes.filter((one) => stood.includes(one))) {
            const said = changesFrom(doc, id).find((change) => change.phase.id === phase.id)?.sort
            expect(reshaped.find((one) => one.diagram === null && one.id === id)?.drawn).toBe(said)
          }
        })
      },
    )

    const listed = (doc: ArchDocument): unknown[] => EACH.map((phase) => newsOf(doc, phase).reshaped.map(({ drawn, ...item }) => ({ ...item, concept: drawn.concept })))
    const review = (concept: string): unknown => ({ id: REVIEW, diagram: null, name: 'Review', concept })

    it('lists a shape for the phase from which on it is another shape, and not again for a later phase in which it stays that shape', () => {
      expect(listed(phasesFixtureTurned())).toEqual([[], [review('database')], []])
      expect(listed(DRAWINGS[4][1]())).toEqual([[], [review('database')], []])
    })

    it('lists a shape again for the phase that makes it what the file has again', () => {
      expect(listed(DRAWINGS[5][1]())).toEqual([[], [review('database')], [review('reviewer')]])
    })

    it('lists none for a shape that only stands elsewhere, for one that comes in with the phase and for one that is gone from it', () => {
      for (const drawing of [phasesFixtureMoved, phasesFixtureScaleSays, DRAWINGS[6][1], DRAWINGS[7][1]]) expect(listed(drawing())).toEqual([[], [], []])
    })

    it('lists a shape of the diagram inside a shape by its diagram, whichever diagram is open', () => {
      const inside = [[], [], [{ id: 'n_reviewer_agent_read', diagram: FIXTURE_INSIDE, name: 'Read the change', concept: 'database' }]]
      expect(listed(DRAWINGS[8][1]())).toEqual(inside)
      expect(listed(insideOpen(DRAWINGS[8][1]()))).toEqual(inside)
    })

    it('lists none for a word that is no phase, on a drawing with no phases and for a zone', () => {
      expect(newsOf(phasesFixtureTurned(), 'p_none').reshaped).toEqual([])
      expect(newsOf({ ...phasesFixtureTurned(), phases: [] }, PILOT).reshaped).toEqual([])
      const zone = phasesFixtureTurned()
      Object.assign(zone.nodes[REVIEW], { kind: 'zone', concept: undefined })
      expect(listed(zone)).toEqual([[], [], []])
    })
  })
})

describe('a word for a phase', () => {
  it('finds a phase by its id, then by its name, letter case aside', () => {
    const doc = phasesFixture()
    expect(phaseNamed(doc, PILOT)?.name).toBe('Pilot')
    expect(phaseNamed(doc, 'Pilot')?.id).toBe(PILOT)
    expect(phaseNamed(doc, ' pILOT ')?.id).toBe(PILOT)
    expect(phaseNamed(doc, 'Pilto')).toBeUndefined()
  })

  it('finds a phase by its name as the outline says it: every run of blanks in the kept name as one plain blank', () => {
    for (const kept of ['Pilot  two', 'Pilot\u00a0two', 'Pilot\u3000two', 'Pilot \u2003 two']) {
      const doc = phasesFixture()
      doc.phases = doc.phases?.map((phase) => (phase.id === PILOT ? { ...phase, name: kept } : phase))
      expect(phaseNamed(doc, 'Pilot two')?.id, JSON.stringify(kept)).toBe(PILOT)
      expect(phaseNamed(doc, 'pilot   TWO')?.id, JSON.stringify(kept)).toBe(PILOT)
      expect(phaseNamed(doc, 'Pilottwo'), JSON.stringify(kept)).toBeUndefined()
    }
  })

  it('takes the phase that is called exactly so before one whose name only reads so, and of two that read alike the first', () => {
    // A plan lets two names stand that differ in their blanks alone, and the outline says both alike.
    const plan = planSetPhases(createDocument(), [{ name: 'Pilot  two' }, { name: 'Pilot two' }])
    if (!plan.ok) throw new Error(plan.why)
    const [twoBlanks, oneBlank] = plan.ids
    expect(plan.phases.map((phase) => phase.name)).toEqual(['Pilot  two', 'Pilot two'])
    expect(phaseNamed(plan, 'Pilot two')?.id).toBe(oneBlank)
    expect(phaseNamed(plan, ' pilot  TWO ')?.id).toBe(twoBlanks)
    expect(phaseNamed(plan, 'Pilot\ttwo')?.id).toBe(twoBlanks)
  })

  it('refuses a word that is none in one sentence that names the phases', () => {
    expect(noSuchPhase(phasesFixture(), 'Pilto')).toBe('No phase “Pilto”. The phases are “Today”, “Pilot”, “Scale”.')
    expect(noSuchPhase(createDocument(), 'Pilot')).toBe('No phase “Pilot”. This drawing has no phases.')
  })
})

describe('a file with phases', () => {
  /** The fixture as a file has it, to be changed by hand. */
  function written(): { phases: Array<Record<string, unknown>>; nodes: Record<string, Record<string, unknown>>; edges: Record<string, Record<string, unknown>> } {
    return JSON.parse(serializeDocument(phasesFixture()))
  }

  it('is read back with nothing repaired, its phases and the two fields in every diagram as they were saved', () => {
    const doc = phasesFixture()
    const read = parseDocument(serializeDocument(doc))
    expect(read.warnings).toEqual([])
    expect(read.repairs).toBe(0)
    expect(read.doc).toEqual(doc)
    expect(read.doc.nodes.n_reviewer_agent.phase).toBe(PILOT)
    expect(read.doc.nodes.n_manual_deploy.until).toBe(SCALE)
    expect(read.doc.edges.e_build_review.until).toBe(PILOT)
    expect(read.doc.edges.e_build_reviewer_agent.phase).toBe(PILOT)
    const inside = read.doc.diagrams![FIXTURE_INSIDE]
    expect(inside.nodes.n_reviewer_agent_checklist).toMatchObject({ phase: PILOT, until: SCALE })
    expect(inside.edges.e_reviewer_agent_read_rules.phase).toBe(SCALE)
    expect(inside.edges.e_reviewer_agent_read_checklist.until).toBe(SCALE)
  })

  it('a document with no phases is written with no word of them', () => {
    expect(serializeDocument(createDocument())).not.toMatch(/phase/)
  })

  it('drops a phase and an until that name no phase, and says so', () => {
    const file = written()
    file.nodes.n_build.phase = 'p_gone'
    file.edges.e_ticket_build.until = 'p_gone'
    const read = parseDocument(file)
    expect(read.doc.nodes.n_build.phase).toBeUndefined()
    expect(read.doc.edges.e_ticket_build.until).toBeUndefined()
    expect(read.warnings).toEqual([
      'Shape "n_build": it comes in with a phase that does not exist; removed "phase".',
      'Connector "e_ticket_build": it is gone from a phase that does not exist; removed "until".',
    ])
  })

  it('drops a phase that names the first, and an until that is not after its phase', () => {
    const file = written()
    file.nodes.n_build.phase = TODAY
    file.nodes.n_reviewer_agent.until = PILOT
    file.nodes.n_review.until = TODAY
    const read = parseDocument(file)
    expect(read.doc.nodes.n_build.phase).toBeUndefined()
    expect(read.doc.nodes.n_reviewer_agent).toMatchObject({ phase: PILOT })
    expect(read.doc.nodes.n_reviewer_agent.until).toBeUndefined()
    expect(read.doc.nodes.n_review.until).toBeUndefined()
    expect(read.repairs).toBe(3)
    expect(read.warnings[0]).toBe('Shape "n_build": it comes in with the first phase, which is said by no "phase" at all; removed it.')
    expect(read.warnings[1]).toBe('Shape "n_reviewer_agent": it would be gone before it comes in; removed "until".')
  })

  it('says which diagram a repaired shape is in, and repairs nothing else', () => {
    const file = JSON.parse(serializeDocument(phasesFixture()))
    file.diagrams[FIXTURE_INSIDE].nodes.n_reviewer_agent_rules.phase = 'p_gone'
    const read = parseDocument(file)
    expect(read.warnings).toEqual([`Shape "n_reviewer_agent_rules" in diagram "${FIXTURE_INSIDE}": it comes in with a phase that does not exist; removed "phase".`])
    const expected = phasesFixture()
    delete expected.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_rules.phase
    expect({ ...read.doc, id: expected.id }).toEqual(expected)
  })

  it('gives a second name alike a number, and a phase with no name one', () => {
    const file = written()
    file.phases[2].name = 'pilot'
    delete file.phases[0].name
    const read = parseDocument(file)
    expect(phasesOf(read.doc).map((phase) => phase.name)).toEqual(['Phase 1', 'Pilot', 'pilot 2'])
    expect(read.warnings).toEqual([
      'Phase "p_today": "name" was not a name of 1 to 40 characters that no earlier phase has; named it "Phase 1".',
      'Phase "p_scale": "name" was not a name of 1 to 40 characters that no earlier phase has; named it "pilot 2".',
    ])
  })

  it('cuts a long name at a whole character: an emoji at the cut leaves no half of it behind', () => {
    const file = written()
    file.phases = [{ id: 'p_long', name: `${'n'.repeat(LIMITS.phaseName - 1)}${String.fromCodePoint(0x1f600)}` }]
    expect(phasesOf(parseDocument(file).doc)[0].name).toBe('n'.repeat(LIMITS.phaseName - 1))
  })

  it('keeps the first twelve of too many phases', () => {
    const file = written()
    file.phases = Array.from({ length: 14 }, (_, index) => ({ id: `p_${index}`, name: `Phase number ${index}` }))
    const read = parseDocument(file)
    expect(phasesOf(read.doc)).toHaveLength(12)
    expect(read.warnings[0]).toBe('There were 14 phases, more than the 12 Superglass keeps; kept the first 12.')
  })

  it('drops a change that is none by the scenario\'s own reader, and the "from" and "until" of one that is', () => {
    const file = written()
    file.phases[2].changes = [
      { target: { node: 'n_nowhere' }, set: { workers: 2 } },
      { target: { node: 'n_review' }, set: { workers: 6 }, from: 60, until: 120 },
    ]
    const read = parseDocument(file)
    expect(phasesOf(read.doc)[2].changes).toEqual([{ target: { node: 'n_review' }, set: { workers: 6 } }])
    expect(read.warnings).toEqual([
      'Phase "p_scale": change 1 was removed: the shape "n_nowhere" does not exist.',
      'Phase "p_scale": change 2 holds for the whole run, as every change of a phase does; dropped its "from" and "until".',
    ])
  })
})

describe('changing the list of phases', () => {
  it('makes a phase last, or where its index says, and answers its id', () => {
    const doc = phasesFixture()
    const plan = planSetPhases(doc, [{ name: 'Later' }, { name: 'Soon', index: 1 }])
    if (!plan.ok) throw new Error(plan.why)
    expect(plan.phases.map((phase) => phase.name)).toEqual(['Today', 'Soon', 'Pilot', 'Scale', 'Later'])
    expect(plan.ids).toEqual([plan.phases[4].id, plan.phases[1].id])
    expect(plan.marks).toEqual([])
  })

  it('changes only the fields given of a phase that is named by its id or by its name', () => {
    const plan = planSetPhases(phasesFixture(), [{ id: PILOT, name: 'Trial' }, { name: 'scale', about: '' }])
    if (!plan.ok) throw new Error(plan.why)
    expect(plan.phases[1]).toEqual({ id: PILOT, name: 'Trial', about: 'A reviewer agent reads every change before a person does.' })
    expect(plan.phases[2]).toEqual({ id: SCALE, name: 'Scale', changes: phasesFixture().phases![2].changes })
    expect(plan.ids).toEqual([PILOT, SCALE])
  })

  it('a name that is there finds its phase and makes no second one', () => {
    const doc = phasesFixture()
    const plan = planSetPhases(doc, [{ name: 'pilot' }])
    expect(plan).toMatchObject({ ok: true, ids: [PILOT], marks: [] })
    expect(laid(doc, plan as PhasePlan)).toEqual(doc)
  })

  it('refuses in words: a name alike, no name, a name too long, a thirteenth phase, an id that is none', () => {
    const doc = phasesFixture()
    expect(planSetPhases(doc, [{ id: PILOT, name: 'TODAY' }])).toEqual({ ok: false, why: 'There is a phase “TODAY” already: no two phases have the same name.' })
    expect(planSetPhases(doc, [{ name: '  ' }])).toEqual({ ok: false, why: 'A phase needs a name.' })
    expect(planSetPhases(doc, [{ name: 'x'.repeat(41) }])).toEqual({ ok: false, why: "A phase's name has at most 40 characters." })
    expect(planSetPhases(doc, [{ id: 'p_none', name: 'Later' }])).toEqual({ ok: false, why: noSuchPhase(doc, 'p_none') })
    const many = Array.from({ length: 10 }, (_, index) => ({ name: `Phase ${index}` }))
    expect(planSetPhases(doc, many)).toEqual({ ok: false, why: 'A drawing has at most 12 phases.' })
  })

  it('refuses a change that says when it holds', () => {
    const change = { target: { node: 'n_review' }, set: { workers: 2 }, from: 60 }
    expect(planSetPhases(phasesFixture(), [{ name: 'Pilot', changes: [change] }])).toEqual({ ok: false, why: 'A phase\'s change holds for the whole run: take out "from" and "until".' })
  })

  it('refuses a move by which a thing would be gone before it comes in', () => {
    const doc = phasesFixture()
    expect(planSetPhases(doc, [{ name: 'Scale', index: 1 }])).toEqual({ ok: false, why: '1 shape and 1 connector come in with “Pilot” and are gone from “Scale”: “Scale” cannot go before “Pilot”.' })
    expect(planSetPhases(doc, [{ name: 'Pilot', index: 0 }])).toEqual({ ok: false, why: '1 connector is gone from “Pilot”: “Pilot” cannot be the first phase.' })
  })

  it('a phase that becomes the first is no longer written on what comes in with it', () => {
    const doc = phasesFixture()
    delete doc.edges.e_build_review.until
    const plan = planSetPhases(doc, [{ id: PILOT, index: 0 }])
    if (!plan.ok) throw new Error(plan.why)
    const after = laid(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Pilot', 'Today', 'Scale'])
    expect(after.nodes.n_reviewer_agent.phase).toBeUndefined()
    expect(after.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist).toMatchObject({ until: SCALE })
    expect(after.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist.phase).toBeUndefined()
    expect(countOfThings(after)).toBe(countOfThings(doc))
  })

  it('removing a middle phase leaves the drawing as of the first and the last as it was, but for what it counts', () => {
    const doc = phasesFixture()
    const plan = planRemovePhase(doc, PILOT)
    if (!plan.ok) throw new Error(plan.why)
    expect(plan).toMatchObject({ comeLater: 5, comeSooner: 0, leaveLater: 1, noLongerLeave: 2, changesGone: 0 })
    const after = laid(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    // The checklist was there in Pilot alone: it is there from Scale on now, and is counted.
    const counted = ['n_reviewer_agent_checklist', 'e_reviewer_agent_read_checklist']
    expect(after.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist).toMatchObject({ phase: SCALE })
    expect(after.diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist.until).toBeUndefined()
    for (const phase of [TODAY, SCALE]) expect(drawnAsOf(after, phase, counted)).toEqual(drawnAsOf(doc, phase, counted))
    expect(after.edges.e_build_review.until).toBe(SCALE)
    expect(countOfThings(after)).toBe(countOfThings(doc))
  })

  it('removing the last phase: what came in with it comes in with the one before, what was gone from it stays, its changes go', () => {
    const doc = phasesFixture()
    const plan = planRemovePhase(doc, SCALE)
    if (!plan.ok) throw new Error(plan.why)
    expect(plan).toMatchObject({ comeLater: 0, comeSooner: 5, leaveLater: 0, noLongerLeave: 3, changesGone: 1 })
    const after = laid(doc, plan)
    expect(after.nodes.n_deploy_pipeline.phase).toBe(PILOT)
    expect(after.nodes.n_manual_deploy.until).toBeUndefined()
    expect(docAsOf(after, PILOT).nodes.n_review.factory?.workers).toBeUndefined()
    const counted = ['n_deploy_pipeline', 'e_review_deploy_pipeline', 'e_deploy_pipeline_production', 'n_reviewer_agent_rules', 'e_reviewer_agent_read_rules']
    for (const phase of [TODAY, PILOT]) expect(drawnAsOf(after, phase, counted)).toEqual(drawnAsOf(doc, phase, counted))
    expect(countOfThings(after)).toBe(countOfThings(doc))
  })

  it('removing the first phase: what the second took away is there in every phase, and is counted', () => {
    const doc = phasesFixture()
    const plan = planRemovePhase(doc, TODAY)
    if (!plan.ok) throw new Error(plan.why)
    expect(plan).toMatchObject({ comeLater: 0, comeSooner: 0, leaveLater: 0, noLongerLeave: 1, changesGone: 0 })
    const after = laid(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Pilot', 'Scale'])
    expect(after.edges.e_build_review.until).toBeUndefined()
    expect(after.nodes.n_reviewer_agent.phase).toBeUndefined()
    for (const phase of [PILOT, SCALE]) expect(drawnAsOf(after, phase, ['e_build_review'])).toEqual(drawnAsOf(doc, phase, ['e_build_review']))
    expect(thereIn(after, PILOT, null).connectors).toContain('e_build_review')
    expect(countOfThings(after)).toBe(countOfThings(doc))
  })

  it('the changes of a removed phase go in front of the next phase\'s', () => {
    const doc = phasesFixture()
    doc.phases![1].changes = [{ target: { node: 'n_review' }, set: { workers: 2 } }, { target: { node: 'n_build' }, set: { workers: 4 } }]
    const plan = planRemovePhase(doc, PILOT)
    if (!plan.ok) throw new Error(plan.why)
    const after = laid(doc, plan)
    expect(phasesOf(after)[1].changes).toHaveLength(3)
    expect(docAsOf(after, SCALE).nodes.n_review.factory?.workers).toBe(6)
    expect(docAsOf(after, SCALE).nodes.n_build.factory?.workers).toBe(4)
  })

  it('merged into the phase before, a middle phase makes that phase the picture it was, and what was in that phase alone is deleted', () => {
    const doc = phasesFixture()
    const plan = wayPlanned(doc, PILOT, 'before')
    expect(plan).toMatchObject({ comeLater: 0, comeSooner: 5, leaveLater: 0, leaveSooner: 0, noLongerLeave: 0, changesGone: 0 })
    // Pilot took the connector from Build to Review away: it was in Today alone, and Today is now what Pilot was.
    expect(plan.deleted).toEqual({ shapes: [], connectors: [{ id: 'e_build_review', diagram: null, name: 'Build to Review' }] })
    const after = removed(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(after.nodes.n_reviewer_agent.phase).toBeUndefined()
    expect(after.edges.e_build_review).toBeUndefined()
    expect(drawnAsOf(after, TODAY)).toEqual(drawnAsOf(doc, PILOT))
    expect(drawnAsOf(after, SCALE)).toEqual(drawnAsOf(doc, SCALE))
    expect(countOfThings(after)).toBe(countOfThings(doc) - 1)
  })

  it('merged into the phase before, the last phase makes that phase the picture it was, and every earlier phase is drawn as it was', () => {
    const doc = phasesFixture()
    const plan = wayPlanned(doc, SCALE, 'before')
    expect(plan).toMatchObject({ comeLater: 0, comeSooner: 5, leaveLater: 0, leaveSooner: 1, noLongerLeave: 0, changesGone: 0 })
    // The checklist came in with Pilot and Scale took it away: it was in Pilot alone.
    expect(plan.deleted.shapes).toEqual([{ id: 'n_reviewer_agent_checklist', diagram: FIXTURE_INSIDE, name: 'Checklist' }])
    expect(plan.deleted.connectors.map((connector) => connector.id)).toEqual(['e_reviewer_agent_read_checklist'])
    const after = removed(doc, plan)
    expect(after.nodes.n_deploy_pipeline.phase).toBe(PILOT)
    expect(after.nodes.n_manual_deploy.until).toBe(PILOT)
    expect(docAsOf(after, PILOT).nodes.n_review.factory?.workers).toBe(6)
    expect(drawnAsOf(after, PILOT)).toEqual(drawnAsOf(doc, SCALE))
    expect(drawnAsOf(after, TODAY)).toEqual(drawnAsOf(doc, TODAY))
    expect(countOfThings(after)).toBe(countOfThings(doc) - 2)
  })

  it('merged into the phase after, a middle phase leaves every phase that stays as it was drawn, and what was in it alone is deleted', () => {
    const doc = phasesFixture()
    const plan = wayPlanned(doc, PILOT, 'after')
    expect(plan).toMatchObject({ comeLater: 3, comeSooner: 0, leaveLater: 1, leaveSooner: 0, noLongerLeave: 0, changesGone: 0 })
    expect(plan.deleted.shapes.map((shape) => shape.id)).toEqual(['n_reviewer_agent_checklist'])
    expect(plan.deleted.connectors.map((connector) => connector.id)).toEqual(['e_reviewer_agent_read_checklist'])
    const after = removed(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(after.nodes.n_reviewer_agent.phase).toBe(SCALE)
    expect(after.edges.e_build_review.until).toBe(SCALE)
    for (const phase of [TODAY, SCALE]) expect(drawnAsOf(after, phase)).toEqual(drawnAsOf(doc, phase))
  })

  it('the first phase removed leaves every later phase as it was drawn: what the second took away is deleted', () => {
    const doc = phasesFixture()
    const plan = wayPlanned(doc, TODAY, 'after')
    expect(plan).toMatchObject({ comeLater: 0, comeSooner: 0, leaveLater: 0, leaveSooner: 0, noLongerLeave: 0, changesGone: 0 })
    expect(plan.deleted).toEqual({ shapes: [], connectors: [{ id: 'e_build_review', diagram: null, name: 'Build to Review' }] })
    const after = removed(doc, plan)
    expect(phasesOf(after).map((phase) => phase.name)).toEqual(['Pilot', 'Scale'])
    expect(after.nodes.n_reviewer_agent.phase).toBeUndefined()
    for (const phase of [PILOT, SCALE]) expect(drawnAsOf(after, phase)).toEqual(drawnAsOf(doc, phase))
  })

  /** The fixture with a fourth phase and things that are in one phase alone: by their own marks, by their ends, and with a diagram inside. */
  function fourPhases(): ArchDocument {
    const doc = phasesFixture()
    doc.phases!.push({ id: 'p_later', name: 'Later', changes: [{ target: { node: 'n_build' }, set: { workers: 3 } }] })
    const shape = (id: ID, marks: { phase?: ID; until?: ID }): void => {
      doc.nodes[id] = { ...createNode({ id, layerId: doc.groundLayerId, label: id }), ...marks }
    }
    const link = (id: ID, from: ID, to: ID): void => {
      doc.edges[id] = createEdge({ id, source: from, target: to })
    }
    shape('n_scale_only', { phase: SCALE, until: 'p_later' })
    shape('n_from_later', { phase: 'p_later' })
    shape('n_until_pilot', { until: PILOT })
    // Each says nothing itself: its two ends are there together in Pilot alone, and in Scale alone.
    link('e_pilot_only_by_ends', 'n_reviewer_agent', 'n_until_pilot_2')
    shape('n_until_pilot_2', { until: SCALE })
    link('e_scale_only_by_ends', 'n_scale_only', 'n_build')
    return doc
  }

  it('each way of removing each phase keeps the picture of every phase that stays, shape by shape and connector by connector', () => {
    const doc = fourPhases()
    const ids = phasesOf(doc).map((phase) => phase.id)
    const tried: string[] = []
    for (const [at, id] of ids.entries()) {
      for (const into of ['before', 'after'] as const) {
        const heir = ids[at + (into === 'before' ? -1 : 1)]
        if (heir === undefined) continue
        const after = removed(doc, wayPlanned(doc, id, into))
        // Merged into the phase before, that phase is what the removed one was; every other phase is what it was.
        for (const stays of ids.filter((other) => other !== id)) expect(drawnAsOf(after, stays), `${id} into ${heir}: ${stays}`).toEqual(drawnAsOf(doc, into === 'before' && stays === heir ? id : stays))
        tried.push(`${id} ${into}`)
      }
    }
    expect(tried).toEqual(['p_today after', 'p_pilot before', 'p_pilot after', 'p_scale before', 'p_scale after', 'p_later before'])
  })

  it('a connector that says nothing itself goes when its two ends were together in the lost phase alone, and one drawn in no phase is left', () => {
    const doc = fourPhases()
    doc.edges.e_never = createEdge({ id: 'e_never', source: 'n_until_pilot', target: 'n_from_later' })
    const middle = wayPlanned(doc, PILOT, 'after')
    expect(middle.deleted.connectors.map((connector) => connector.id)).toContain('e_pilot_only_by_ends')
    expect(middle.deleted.connectors.map((connector) => connector.id)).not.toContain('e_never')
    expect(removed(doc, middle).edges.e_never).toBeDefined()
    const scale = wayPlanned(doc, SCALE, 'after')
    expect(scale.deleted.shapes.map((shape) => shape.id)).toContain('n_scale_only')
    expect(scale.deleted.connectors.map((connector) => connector.id)).toContain('e_scale_only_by_ends')
  })

  it('a shape with a diagram inside that is in the removed phase alone is deleted with what is drawn inside it', () => {
    const doc = phasesFixture()
    doc.nodes.n_reviewer_agent.until = SCALE
    const plan = wayPlanned(doc, PILOT, 'after')
    expect(plan.deleted.shapes.map((shape) => shape.id).sort()).toEqual(['n_reviewer_agent', 'n_reviewer_agent_checklist', 'n_reviewer_agent_read'])
    expect(plan.deleted.connectors.map((connector) => connector.id).sort()).toEqual(['e_build_reviewer_agent', 'e_reviewer_agent_read_checklist', 'e_reviewer_agent_read_rules', 'e_reviewer_agent_review'])
    const after = removed(doc, plan)
    expect(after.nodes.n_reviewer_agent).toBeUndefined()
    for (const phase of [TODAY, SCALE]) expect(drawnAsOf(after, phase)).toEqual(drawnAsOf(doc, phase))
  })

  it('what a removal deletes goes out of the stories too, in whichever diagram it is', () => {
    const doc = phasesFixture()
    doc.factory!.scenarios[1].steps[1].hops.push({ edge: 'e_reviewer_agent_read_checklist', diagram: FIXTURE_INSIDE })
    const told = (after: ArchDocument, id: ID): boolean => JSON.stringify(after.factory).includes(`"${id}"`)
    expect([told(doc, 'e_build_review'), told(doc, 'e_reviewer_agent_read_checklist')]).toEqual([true, true])
    expect(told(removed(doc, wayPlanned(doc, PILOT, 'before')), 'e_build_review')).toBe(false)
    expect(told(removed(doc, wayPlanned(doc, PILOT, 'after')), 'e_reviewer_agent_read_checklist')).toBe(false)
  })

  it('a way is refused while a shape it would delete is the way into the open diagram', () => {
    const doc = phasesFixture()
    doc.nodes.n_reviewer_agent.until = SCALE
    expect(planRemovePhase(insideOpen(doc), PILOT, 'after')).toEqual({ ok: false, why: '“Reviewer agent” is in no other phase and would be deleted, and its diagram is open. Go back out of it first.' })
    expect(planRemovePhase(insideOpen(doc), SCALE, 'before')).toMatchObject({ ok: false })
    expect(planRemovePhase(insideOpen(doc), TODAY, 'after')).toMatchObject({ ok: true })
  })

  it('the changes of a phase merged into the one after go in front of that phase\'s own', () => {
    const doc = phasesFixture()
    doc.phases![1].changes = [{ target: { node: 'n_review' }, set: { workers: 2 } }, { target: { node: 'n_build' }, set: { workers: 4 } }]
    const after = removed(doc, wayPlanned(doc, PILOT, 'after'))
    expect(phasesOf(after)[1].changes).toHaveLength(3)
    expect(docAsOf(after, SCALE).nodes.n_review.factory?.workers).toBe(6)
    expect(docAsOf(after, SCALE).nodes.n_build.factory?.workers).toBe(4)
  })

  it('the changes of a phase merged into the one before go after that phase\'s own, and those past its limit are counted', () => {
    const doc = phasesFixture()
    const own = { target: { node: 'n_review' }, set: { workers: 2 } }
    doc.phases![1].changes = [own]
    const plan = planRemovePhase(doc, SCALE, 'before')
    if (!plan.ok) throw new Error(plan.why)
    const after = laid(doc, plan)
    expect(phasesOf(after)[1].changes).toEqual([own, ...doc.phases![2].changes!])
    expect(docAsOf(after, PILOT).nodes.n_review.factory?.workers).toBe(6)
    doc.phases![1].changes = Array.from({ length: LIMITS.phaseChanges }, () => own)
    expect(planRemovePhase(doc, SCALE, 'before')).toMatchObject({ ok: true, changesGone: 1 })
  })

  it('a way that names a phase that is not there is as no way given', () => {
    const doc = phasesFixture()
    expect(planRemovePhase(doc, TODAY, 'before')).toEqual(planRemovePhase(doc, TODAY))
    expect(planRemovePhase(doc, SCALE, 'after')).toEqual(planRemovePhase(doc, SCALE))
  })

  it('removing the only phase takes every field with it, and a word that is no phase is refused', () => {
    const doc = createDocument()
    doc.phases = [{ id: 'p_only', name: 'Now' }]
    doc.nodes.n_a = { ...createNode({ id: 'n_a', layerId: doc.groundLayerId }), until: 'p_only' }
    const plan = planRemovePhase(doc, 'p_only')
    if (!plan.ok) throw new Error(plan.why)
    const after = laid(doc, plan)
    expect(after.phases).toBeUndefined()
    expect(after.nodes.n_a.until).toBeUndefined()
    expect(planRemovePhase(doc, 'p_none')).toEqual({ ok: false, why: 'No phase “p_none”. The phases are “Now”.' })
  })
})

describe('what a deletion takes out of several phases at once', () => {
  it('says whether a thing of the open diagram is drawn as of more than one phase', () => {
    const doc = phasesFixture()
    expect(inSeveralPhases(doc, { nodes: ['n_ticket'], edges: [] })).toBe(true)
    expect(inSeveralPhases(doc, { nodes: [], edges: ['e_ticket_build'] })).toBe(true)
    // The deploy pipeline is in Scale alone, the connector from Build to Review in Today alone.
    expect(inSeveralPhases(doc, { nodes: ['n_deploy_pipeline'], edges: ['e_build_review'] })).toBe(false)
    expect(inSeveralPhases(doc, { nodes: ['n_deploy_pipeline', 'n_ticket'], edges: [] })).toBe(true)
    expect(inSeveralPhases(doc, { nodes: [], edges: [] })).toBe(false)
  })

  it('a drawing with no phases, and one with a single phase, has no such thing', () => {
    const none = phasesFixture()
    delete none.phases
    expect(inSeveralPhases(none, { nodes: ['n_ticket'], edges: [] })).toBe(false)
    const one = phasesFixture()
    one.phases = [one.phases![0]]
    expect(inSeveralPhases(one, { nodes: ['n_ticket'], edges: [] })).toBe(false)
  })
})

describe('giving shapes and connectors a phase', () => {
  const some = { nodes: ['n_build', 'n_review'], edges: ['e_ticket_build'] }

  it('writes the phase on each, and no field for the first phase or for none', () => {
    const doc = phasesFixture()
    const plan = planSetPhaseOf(doc, some, { phase: PILOT })
    if (!plan.ok) throw new Error(plan.why)
    expect(plan.changed).toBe(3)
    const after = laid(doc, plan)
    expect([after.nodes.n_build.phase, after.nodes.n_review.phase, after.edges.e_ticket_build.phase]).toEqual([PILOT, PILOT, PILOT])
    for (const first of [TODAY, null]) {
      const back = planSetPhaseOf(after, some, { phase: first })
      if (!back.ok) throw new Error(back.why)
      expect(laid(after, back)).toEqual(doc)
    }
  })

  it('writes "gone from", takes it back with null, and changes nothing where it stands already', () => {
    const doc = phasesFixture()
    const plan = planSetPhaseOf(doc, some, { until: SCALE })
    if (!plan.ok) throw new Error(plan.why)
    const after = laid(doc, plan)
    expect(after.nodes.n_build.until).toBe(SCALE)
    expect(planSetPhaseOf(after, some, { until: SCALE })).toMatchObject({ ok: true, changed: 0, marks: [] })
    const back = planSetPhaseOf(after, some, { until: null })
    if (!back.ok) throw new Error(back.why)
    expect(laid(after, back)).toEqual(doc)
  })

  it('changes nothing, and says so, where a thing would be gone from a phase that is not after the one it comes in with', () => {
    const doc = phasesFixture()
    expect(planSetPhaseOf(doc, { nodes: ['n_reviewer_agent', 'n_build'], edges: [] }, { until: PILOT })).toEqual({
      ok: false,
      why: 'Nothing changed: 1 shape comes in with “Pilot” and cannot be gone from “Pilot”. “Gone from” takes a later phase than “Comes in with”.',
    })
    expect(planSetPhaseOf(doc, some, { phase: SCALE, until: PILOT })).toMatchObject({ ok: false })
    expect(planSetPhaseOf(doc, some, { until: TODAY })).toEqual({
      ok: false,
      why: 'Nothing changed: 2 shapes and 1 connector come in with “Today” and cannot be gone from “Today”. “Gone from” takes a later phase than “Comes in with”.',
    })
    expect(planSetPhaseOf(doc, some, { phase: 'p_none' })).toEqual({ ok: false, why: noSuchPhase(doc, 'p_none') })
  })
})

describe('what is made while a phase is in hand', () => {
  it('a new thing comes in with what its maker asks, else with the phase in hand, never with the first', () => {
    const doc = phasesFixture()
    expect(phaseOfNew(doc, undefined, PILOT)).toBe(PILOT)
    expect(phaseOfNew(doc, SCALE, PILOT)).toBe(SCALE)
    expect(phaseOfNew(doc, null, PILOT)).toBeUndefined()
    expect(phaseOfNew(doc, undefined, TODAY)).toBeUndefined()
    expect(phaseOfNew(doc, undefined, null)).toBeUndefined()
    expect(phaseOfNew(doc, 'p_none', null)).toBeUndefined()
    expect(phaseOfNew(createDocument(), undefined, PILOT)).toBeUndefined()
  })

  it('a shape made to hold others comes in with the earliest of them', () => {
    const doc = phasesFixture()
    expect(earliestOf(doc, ['n_reviewer_agent', 'n_deploy_pipeline'])).toBe(PILOT)
    expect(earliestOf(doc, ['n_deploy_pipeline'])).toBe(SCALE)
    expect(earliestOf(doc, ['n_reviewer_agent', 'n_build'])).toBeUndefined()
    expect(earliestOf(doc, [])).toBeUndefined()
  })

  it('a connector made by hand keeps a phase as a shape does', () => {
    expect(createEdge({ source: 'n_a', target: 'n_b', phase: PILOT }).phase).toBe(PILOT)
    expect(createEdge({ source: 'n_a', target: 'n_b', phase: null })).not.toHaveProperty('phase')
    expect(createNode({ layerId: 'l', phase: PILOT }).phase).toBe(PILOT)
    expect(createNode({ layerId: 'l' })).not.toHaveProperty('phase')
  })

  /** What a copy of a thing that says these two fields says, laid in the fixture with this phase in hand. */
  const copied = (marks: { phase?: ID; until?: ID }, inHand: ID | null): { phase?: ID; until?: ID } => {
    const copy = { ...marks }
    copyMarks(phasesFixture(), copy, inHand)
    return copy
  }

  it('a copy comes in with a later phase in hand and keeps a "gone from" that is still later', () => {
    expect(copied({}, PILOT)).toEqual({ phase: PILOT })
    expect(copied({ phase: SCALE }, PILOT)).toEqual({ phase: PILOT })
    expect(copied({ until: SCALE }, PILOT)).toEqual({ phase: PILOT, until: SCALE })
  })

  it('a copy laid with the first phase in hand is there from the first', () => {
    expect(copied({ phase: PILOT, until: SCALE }, TODAY)).toEqual({ until: SCALE })
  })

  it('a copy keeps what its original says with no phase in hand, and with a word that is no phase of the drawing', () => {
    for (const inHand of [null, 'p_none']) {
      expect(copied({ phase: PILOT, until: SCALE }, inHand)).toEqual({ phase: PILOT, until: SCALE })
      expect(copied({}, inHand)).toEqual({})
    }
  })

  it('a copy is no longer gone from a phase that is not after the one it comes in with', () => {
    expect(copied({ until: PILOT }, PILOT)).toEqual({ phase: PILOT })
    expect(copied({ until: PILOT }, SCALE)).toEqual({ phase: SCALE })
  })

  it('a copy takes along the connectors that are drawn as of the phase in hand, and every one with no phase of the drawing in hand', () => {
    const doc = phasesFixture()
    // From Build a connector leads to Review until Pilot, and one to the reviewer agent from Pilot on.
    const taken = (inHand: ID | null) => drawnInHand(doc, [doc.edges.e_build_review, doc.edges.e_build_reviewer_agent], inHand).map((edge) => edge.id)
    expect(taken(TODAY)).toEqual(['e_build_review'])
    expect(taken(PILOT)).toEqual(['e_build_reviewer_agent'])
    expect(taken(SCALE)).toEqual(['e_build_reviewer_agent'])
    for (const inHand of [null, 'p_none']) expect(taken(inHand)).toEqual(['e_build_review', 'e_build_reviewer_agent'])
  })

  it('a copy from another drawing loses a phase this drawing has not, whatever is in hand', () => {
    expect(copied({ phase: 'p_elsewhere', until: 'p_other' }, null)).toEqual({})
    expect(copied({ phase: 'p_elsewhere', until: 'p_other' }, PILOT)).toEqual({ phase: PILOT })
  })
})

describe('said to an agent', () => {
  it('says a phase that is added, removed, renamed and moved', () => {
    const doc = phasesFixture()
    const say = (inputs: Parameters<typeof planSetPhases>[1]): string[] => describeChanges(doc, laid(doc, planSetPhases(doc, inputs) as PhasePlan))
    expect(describeChanges(doc, { ...doc, phases: [...doc.phases!, { id: 'p_later', name: 'Later' }] })).toEqual(['added phase p_later "Later"'])
    expect(say([{ id: PILOT, name: 'Trial' }])).toEqual(['renamed phase p_pilot "Pilot" to "Trial"'])
    expect(say([{ id: SCALE, about: 'More of everything.' }])).toEqual(['changed what phase p_scale "Scale" is about'])
    expect(say([{ id: SCALE, changes: [] }])).toEqual(['phase p_scale "Scale" now holds 0 changes'])
    const growing = { ...doc, edges: { ...doc.edges, e_build_review: { ...doc.edges.e_build_review, until: undefined } } }
    delete growing.edges.e_build_review.until
    expect(describeChanges(growing, laid(growing, planSetPhases(growing, [{ id: PILOT, index: 0 }]) as PhasePlan))[0]).toBe('moved phase p_pilot "Pilot": the phases are now "Pilot", "Today", "Scale"')
  })

  it('says what removing a phase did to the things that named it', () => {
    const doc = phasesFixture()
    expect(describeChanges(doc, laid(doc, planRemovePhase(doc, TODAY) as PhasePlan))).toEqual([
      'removed phase p_today "Today"',
      'n_reviewer_agent "Reviewer agent" is there in every phase',
      'connector e_build_review is there in every phase',
      'connector e_build_reviewer_agent is there in every phase',
      'connector e_reviewer_agent_review is there in every phase',
      `in sub-diagram ${FIXTURE_INSIDE} "Inside Reviewer agent": n_reviewer_agent_checklist "Checklist" now comes in with "Pilot"`,
      `in sub-diagram ${FIXTURE_INSIDE} "Inside Reviewer agent": connector e_reviewer_agent_read_checklist now comes in with "Pilot"`,
    ])
  })

  it('says a shape and a connector that now come in with a phase, are gone from one, or are there in every phase', () => {
    const doc = phasesFixture()
    const say = (items: { nodes: ID[]; edges: ID[] }, marks: Parameters<typeof planSetPhaseOf>[2]): string[] => describeChanges(doc, laid(doc, planSetPhaseOf(doc, items, marks) as PhasePlan))
    expect(say({ nodes: ['n_build'], edges: ['e_ticket_build'] }, { phase: PILOT })).toEqual(['n_build "Build" now comes in with "Pilot"', 'connector e_ticket_build now comes in with "Pilot"'])
    expect(say({ nodes: ['n_build'], edges: [] }, { until: SCALE })).toEqual(['n_build "Build" is now gone from "Scale"'])
    expect(say({ nodes: ['n_reviewer_agent'], edges: [] }, { phase: null })).toEqual(['n_reviewer_agent "Reviewer agent" is there in every phase'])
    expect(say({ nodes: ['n_ticket', 'n_build', 'n_review', 'n_production'], edges: [] }, { phase: SCALE })).toEqual(['changed the phase 4 shapes come in with'])
  })

  it('says with which phase a new shape and a new connector come in, and from which they are gone', () => {
    const doc = phasesFixture()
    const after = structuredClone(doc)
    after.nodes.n_new = { ...createNode({ id: 'n_new', concept: 'reviewer', label: 'Second reviewer', layerId: doc.nodes.n_build.layerId, x: 0, z: 480 }), phase: PILOT, until: SCALE }
    after.edges.e_new = { ...createEdge({ id: 'e_new', source: 'n_build', target: 'n_new' }), phase: SCALE }
    expect(describeChanges(doc, after).filter((line) => !line.startsWith('added '))).toEqual([
      'n_new "Second reviewer" comes in with "Pilot"',
      'n_new "Second reviewer" is gone from "Scale"',
      'connector e_new comes in with "Scale"',
    ])
  })

  it('counts more than three new shapes that come in with a later phase', () => {
    const doc = phasesFixture()
    const after = structuredClone(doc)
    for (const id of ['n_a', 'n_b', 'n_c', 'n_d']) after.nodes[id] = { ...createNode({ id, layerId: doc.nodes.n_build.layerId, x: 0, z: 480 }), phase: SCALE }
    expect(describeChanges(doc, after)).toContain('4 new shapes come in with a later phase')
  })

  it('agrees with the flags on whether a shape or a connector says its phases another way, and on a change of the list alone', () => {
    const doc = phasesFixture()
    const pairs: Array<[ArchDocument, boolean]> = [
      [laid(doc, planSetPhases(doc, [{ name: 'pilot' }]) as PhasePlan), false],
      [laid(doc, planRemovePhase(doc, PILOT) as PhasePlan), true],
      [laid(doc, planSetPhaseOf(doc, { nodes: ['n_build'], edges: ['e_ticket_build'] }, { until: SCALE }) as PhasePlan), true],
      [{ ...doc, phases: [...doc.phases!, { id: 'p_later', name: 'Later' }] }, true],
    ]
    for (const [after, changes] of pairs) {
      expect(describeChanges(doc, after).length > 0).toBe(changes)
      expect(whatChanged(doc, after).length > 0).toBe(changes)
    }
  })
})

describe('the id of a new phase', () => {
  it('is its maker’s where one is passed, and a phase that is there keeps its own', () => {
    let made = 0
    const plan = planSetPhases(phasesFixture(), [{ name: 'Later' }, { name: 'pilot', about: 'Ten customers.' }, { name: 'Last' }], () => `p${++made}`)
    expect(plan).toMatchObject({ ok: true, ids: ['p1', PILOT, 'p2'] })
  })
})

describe('marks asked for by a diagram’s id, in the asker’s words for the two marks', () => {
  const CHECKLIST = { nodes: ['n_reviewer_agent_checklist'], edges: [] }
  const asked = { diagram: FIXTURE_INSIDE, says: { comes: '"phase"', goes: '"until"' } }

  it('are written on a shape of that diagram, which is not found where nobody says the diagram', () => {
    const doc = phasesFixture()
    expect(planSetPhaseOf(doc, CHECKLIST, { until: null })).toMatchObject({ ok: true, changed: 0 })
    const plan = planSetPhaseOf(doc, CHECKLIST, { until: null }, asked)
    expect(plan).toMatchObject({ ok: true, changed: 1 })
    expect(laid(doc, plan as PhasePlan).diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist.until).toBeUndefined()
    expect(planSetPhaseOf(doc, { nodes: ['n_build'], edges: [] }, { until: SCALE }, { ...asked, diagram: null })).toMatchObject({ ok: true, changed: 1 })
  })

  it('are refused in those words, and in the page’s where nobody asks', () => {
    const doc = phasesFixture()
    expect(planSetPhaseOf(doc, CHECKLIST, { until: PILOT }, asked)).toEqual({ ok: false, why: 'Nothing changed: 1 shape comes in with “Pilot” and cannot be gone from “Pilot”. "until" takes a later phase than "phase".' })
    expect(planSetPhaseOf(doc, { nodes: ['n_build'], edges: [] }, { until: TODAY })).toMatchObject({ ok: false, why: expect.stringContaining('“Gone from” takes a later phase than “Comes in with”.') })
  })
})
