import { describe, expect, it } from 'vitest'
import type { Offer } from '../../../factory/bottleneck'
import { AT_REVIEWER } from '../../../factory/bottleneck/testkit'
import { simulate } from '../../../factory/engine'
import { doorway } from '../../../factory/engine/testcases'
import { factory, HOUR, scenario as scenarioOf } from '../../../factory/engine/testkit'
import { describeChangeHere, whatIfPlate } from '../../../factory/simulate'
import { sayKind } from '../../../factory/waits'
import type { Constraint, Wait, Waiting } from '../../../factory/waits'
import { lineAtReviewer } from '../../../factory/waits/testkit'
import type { ScenarioChange, WhatIf } from '../../../model/types'
import { standsOn } from '../simulate/model/standsOn'
import { chainOf, platesOf } from './stageNotes'
import type { NotesInput } from './stageNotes'

/*
 * The plates and the spotlight of the Bottleneck view as lists (ai-factory-toc.md, T3.6), on a record the
 * product's engine makes: tickets arrive, one reviewer takes them, a line grows. When the stage is told, and
 * that leaving takes all of it off, is held in session.test.ts on the real stores.
 */

const KEEPS_UP: Constraint = { ...AT_REVIEWER, none: 'keepsUp', limits: 'leadTime' }
const SLOWER: ScenarioChange = { target: { node: 'tickets' }, set: { every: 600 } }
const WHAT_IF: WhatIf = { id: 'w', name: 'Fewer tickets', changes: [SLOWER] }

const offerAt = (at: Offer['at'], changes: ScenarioChange[]): Offer => ({ why: 'Why.', watch: 'Watch.', usual: false, at, makes: 'whatIf', button: 'Try', changes })

function input(over: Partial<NotesInput> = {}): NotesInput {
  const { run, graph } = lineAtReviewer()
  return { run, graph, scope: '', constraint: AT_REVIEWER, was: null, whatIf: null, offer: null, ...over }
}

describe('the plates (T3.6)', () => {
  it('"The bottleneck" stands on the shape, with its kind in the short form of the one writer', () => {
    const asked = input()
    expect(platesOf(asked)).toEqual([{ id: 'bottleneck', at: { node: 'reviewer' }, title: 'The bottleneck', text: sayKind(AT_REVIEWER, asked.run, asked.graph, 'short') }])
  })

  it('is titled "Most of the waiting" where the run keeps up, and is not there where no shape is named', () => {
    expect(platesOf(input({ constraint: KEEPS_UP })).map((plate) => plate.title)).toEqual(['Most of the waiting'])
    for (const none of ['lead', 'nothing', 'unknown'] as const) expect(platesOf(input({ constraint: { ...AT_REVIEWER, none, at: null } }))).toEqual([])
    expect(platesOf(input({ constraint: { ...KEEPS_UP, at: null } }))).toEqual([])
    expect(platesOf(input({ constraint: null }))).toEqual([])
  })

  it('"To try here" stands on the shape or connector the thing in hand would change, when that is another one, in the words of a change read on its shape', () => {
    const asked = input({ offer: offerAt({ node: 'tickets' }, [SLOWER]) })
    expect(platesOf(asked)[1]).toEqual({ id: 'toTry', at: { node: 'tickets' }, title: 'To try here', text: describeChangeHere(SLOWER, asked.graph) })
    // On a connector of the open diagram it stands on the connector.
    const onLink: ScenarioChange = { target: { edge: 'to-review' }, set: { share: 10 } }
    expect(platesOf(input({ offer: offerAt({ edge: 'to-review' }, [onLink]) }))[1]).toMatchObject({ id: 'toTry', at: { edge: 'to-review' } })
    // On the bottleneck itself the first plate stands there already: the card says the thing in hand.
    const here: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
    expect(platesOf(input({ offer: offerAt({ node: 'reviewer' }, [here]) })).map((plate) => plate.id)).toEqual(['bottleneck'])
    // Something that makes no what-if has no change to show.
    expect(platesOf(input({ offer: { ...offerAt({ node: 'tickets' }, []), makes: 'idea', changes: undefined } })).map((plate) => plate.id)).toEqual(['bottleneck'])
  })

  it('"To try here" names the change a press makes where a what-if of the scenario stands in the thing’s place and holds another change (T5.4)', () => {
    // The bottleneck is the source here, and the thing in hand would give the reviewer one more at once.
    const atSource: Constraint = { ...AT_REVIEWER, at: 'tickets' }
    const offered: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 2 } }
    const offer = offerAt({ node: 'reviewer' }, [offered])
    const asked = input({ constraint: atSource, offer })
    const { graph } = asked
    expect(platesOf(asked)[1]).toMatchObject({ id: 'toTry', at: { node: 'reviewer' }, text: describeChangeHere(offered, graph) })
    // The example's own what-if gives it three: the press puts that one on the stage, and the plate says its change, at the same place.
    const held: ScenarioChange = { target: { node: 'reviewer' }, set: { workers: 3 } }
    expect(describeChangeHere(held, graph)).not.toBe(describeChangeHere(offered, graph))
    expect(platesOf({ ...asked, own: { changes: [held] } })[1]).toEqual({ id: 'toTry', at: { node: 'reviewer' }, title: 'To try here', text: describeChangeHere(held, graph) })
    // Everything it sets there in one line, as the plate "What if" says it once the press has put it on the stage.
    const own: WhatIf = { id: 'own', name: 'Three reviewers, all hours', changes: [held, { target: { node: 'tickets' }, set: { every: 600 } }, { target: { node: 'reviewer' }, set: { hours: 'always' } }] }
    const after = platesOf({ ...asked, whatIf: own, offer: null }).find((plate) => plate.id === 'whatIf')!
    expect(after.at).toEqual({ node: 'reviewer' })
    expect(after.text).not.toBe(describeChangeHere(held, graph))
    expect(platesOf({ ...asked, own })[1]).toMatchObject({ id: 'toTry', at: after.at, text: after.text })
    // One that holds exactly what the thing offers is said in the offer's own change, as with none.
    expect(platesOf({ ...asked, own: { changes: [{ target: { node: 'reviewer' }, set: { workers: 2 } }] } })).toEqual(platesOf(asked))
    // One that changes another place alone: the plate stands where it changes something, and says that change.
    const elsewhere: ScenarioChange = { target: { edge: 'to-review' }, set: { share: 10 } }
    expect(platesOf({ ...asked, own: { changes: [elsewhere] } })[1]).toEqual({ id: 'toTry', at: { edge: 'to-review' }, title: 'To try here', text: describeChangeHere(elsewhere, graph) })
    // Where that place is the bottleneck's own shape the first plate stands there already, and the card names the what-if.
    expect(platesOf({ ...asked, own: { changes: [{ target: { node: 'tickets' }, set: { every: 600 } }] } }).map((plate) => plate.id)).toEqual(['bottleneck'])
    // One that names no shape and no connector has no place: no plate, never a change the press does not make.
    expect(platesOf({ ...asked, own: { changes: [{ target: { concept: 'agent' }, set: { workers: 3 } }] } }).map((plate) => plate.id)).toEqual(['bottleneck'])
  })

  it('with a what-if on the stage "To try here" gives way to Simulate’s own plate "What if", made by Simulate’s own function', () => {
    const asked = input({ whatIf: WHAT_IF, offer: offerAt({ node: 'tickets' }, [SLOWER]) })
    const own = whatIfPlate({ run: asked.run, graph: asked.graph, whatIf: WHAT_IF, compared: null, scope: '', waitsMost: null })!
    expect(own).toMatchObject({ title: 'What if', at: { node: 'tickets' }, text: describeChangeHere(SLOWER, asked.graph) })
    expect(platesOf(asked)).toEqual([expect.objectContaining({ id: 'bottleneck' }), { ...own, id: 'whatIf' }])
  })

  it('"Was the bottleneck" stands, a title alone, on the shape it moved from; not while it is still there, and never with no what-if on the stage', () => {
    const moved = platesOf(input({ whatIf: WHAT_IF, was: AT_REVIEWER, constraint: { ...AT_REVIEWER, at: 'tickets' }, offer: offerAt({ node: 'tickets' }, [SLOWER]) }))
    expect(moved.map((plate) => [plate.id, plate.title])).toEqual([
      ['bottleneck', 'The bottleneck'],
      ['whatIf', 'What if'],
      ['was', 'Was the bottleneck'],
    ])
    expect(moved[2]).toMatchObject({ at: { node: 'reviewer' }, text: '' })
    // No bottleneck any more: the plate stands where it was.
    expect(platesOf(input({ whatIf: WHAT_IF, was: AT_REVIEWER, constraint: { ...KEEPS_UP, at: null } })).map((plate) => plate.id)).toEqual(['whatIf', 'was'])
    expect(platesOf(input({ whatIf: WHAT_IF, was: AT_REVIEWER })).map((plate) => plate.id)).toEqual(['bottleneck', 'whatIf'])
    expect(platesOf(input({ was: AT_REVIEWER, constraint: { ...AT_REVIEWER, at: 'tickets' } })).map((plate) => plate.id)).toEqual(['bottleneck'])
  })

  it('stands on the doorway of a closed shape as "The bottleneck, inside: {name}", and on the shape itself once the diagram inside is open', () => {
    // The engine's own drawing with a diagram inside a shape: Build holds Compile and Test.
    const spec = doorway()
    const graph = factory(spec.shapes, spec.connectors, spec.inner)
    const run = simulate(graph, scenarioOf({ load: 'stream', clock: { lasts: 2 * HOUR } }))
    const door = [...graph.stations.values()].find((station) => station.nodeId === 'first' && (station.parent ?? '') === '')!
    const inner = [...graph.stations.values()].find((station) => station.parent === door.id && station.nodeId === 'build')!
    expect(inner.label).toBe('Compile')
    const constraint: Constraint = { ...AT_REVIEWER, at: inner.id }
    const closed: NotesInput = { run, graph, scope: '', constraint, was: null, whatIf: null, offer: null }
    expect(standsOn(graph, inner.id, '')).toEqual({ node: 'first', inner: 'Compile' })
    expect(platesOf(closed)).toEqual([{ id: 'bottleneck', at: { node: 'first' }, title: 'The bottleneck, inside: Compile', text: sayKind(constraint, run, graph, 'short') }])
    // Where the run keeps up the plate is "Most of the waiting", on the doorway all the same.
    expect(platesOf({ ...closed, constraint: { ...constraint, none: 'keepsUp', limits: 'leadTime' } })).toMatchObject([{ at: { node: 'first' }, title: 'Most of the waiting' }])
    // The diagram inside is open: the plate stands on the shape, under its plain title.
    expect(platesOf({ ...closed, scope: door.id })).toMatchObject([{ at: { node: 'build' }, title: 'The bottleneck' }])
    // "Was the bottleneck" stands on the doorway too, and the spotlight lights the doorway.
    const moved = platesOf({ ...closed, whatIf: { id: 'w', name: 'Faster', changes: [] }, was: constraint, constraint: { ...constraint, none: 'keepsUp', at: null } })
    expect(moved.find((plate) => plate.id === 'was')).toMatchObject({ at: { node: 'first' }, title: 'Was the bottleneck', text: '' })
    expect(chainOf({ graph, scope: '', constraint, waiting: null })).toEqual({ nodes: ['first'], edges: [] })
    expect(chainOf({ graph, scope: door.id, constraint, waiting: null })).toEqual({ nodes: ['build'], edges: [] })
  })

  it('are three at the most', () => {
    for (const asked of [input(), input({ whatIf: WHAT_IF, was: AT_REVIEWER, constraint: { ...AT_REVIEWER, at: 'tickets' } }), input({ offer: offerAt({ node: 'tickets' }, [SLOWER]) })]) expect(platesOf(asked).length).toBeLessThanOrEqual(3)
  })

  it('stand on nothing for a shape the open diagram does not lead to', () => {
    const { graph } = lineAtReviewer()
    expect(standsOn(graph, 'reviewer', '')).toEqual({ node: 'reviewer', inner: null })
    expect(standsOn(graph, 'reviewer', 'elsewhere')).toBeNull()
    expect(standsOn(graph, 'nobody', '')).toBeNull()
    expect(platesOf(input({ scope: 'elsewhere' }))).toEqual([])
  })
})

describe('the spotlight (T3.6)', () => {
  const wait = (over: Partial<Wait>): Wait => ({ at: 'tickets', cause: 'full', line: true, cases: [1], since: 0, keeps: [], end: 'reviewer', via: ['to-review'], through: [], ends: 'open', until: null, then: null, guess: false, ...over })
  const waiting = (waits: Wait[]): Waiting => ({ time: 0, waits, stops: [] })

  it('lights the bottleneck, every shape whose chain ends there with the connectors on the way, and what has room after it', () => {
    const { graph } = lineAtReviewer()
    expect(chainOf({ graph, scope: '', constraint: AT_REVIEWER, waiting: null })).toEqual({ nodes: ['reviewer'], edges: [] })
    expect(chainOf({ graph, scope: '', constraint: AT_REVIEWER, waiting: waiting([wait({})]) })).toEqual({ nodes: ['reviewer', 'tickets'], edges: ['to-review'] })
    // A chain that ends elsewhere is not this one's.
    expect(chainOf({ graph, scope: '', constraint: AT_REVIEWER, waiting: waiting([wait({ end: 'tickets' })]) })).toEqual({ nodes: ['reviewer'], edges: [] })
    expect(chainOf({ graph, scope: '', constraint: { ...AT_REVIEWER, room: ['tickets'] }, waiting: null })).toEqual({ nodes: ['reviewer', 'tickets'], edges: [] })
  })

  it('singles nothing out where no shape is named', () => {
    const { graph } = lineAtReviewer()
    expect(chainOf({ graph, scope: '', constraint: null, waiting: null })).toBeNull()
    expect(chainOf({ graph, scope: '', constraint: { ...AT_REVIEWER, none: 'unknown', at: null }, waiting: null })).toBeNull()
    expect(chainOf({ graph, scope: 'elsewhere', constraint: AT_REVIEWER, waiting: null })).toBeNull()
  })
})
