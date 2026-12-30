import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { ENGINE_LIMITS, readFactory, readRun, simulate } from '../factory/engine'
import { decisionsOf, orderedDecision } from './decisions'
import type { DecisionAbout, DecisionFields } from './decisions'
import { createDocument, createEdge, createNode } from './defaults'
import { newSubDiagram } from './diagrams'
import { createScenario, DEFAULT_FACTORY_DOC, factoryOf } from './factory'
import { layInsideCopy } from './insideCopy'
import type { InsideAt, InsideCopied, InsideWays } from './insideCopy'
import type { ArchDocument, DiagramContent, ID, Scenario, ScenarioStep } from './types'
import { FACTORY_LIMITS, LIMITS, parseDocument, serializeDocument } from './validate'

const put = (content: DiagramContent, id: ID, label: string, concept: string, explodesTo?: ID): void => {
  content.nodes[id] = { ...createNode({ id, layerId: content.layers[0].id, concept, label, x: Object.keys(content.nodes).length * 200, z: 0 }), ...(explodesTo && { explodesTo }) }
}
const join = (content: DiagramContent, id: ID, source: ID, target: ID): void => {
  content.edges[id] = createEdge({ id, source, target })
}

/** A bakery: an order goes from the Till to the Oven, where Knead and Bake are, and on to the Shelf. */
function bakery(stories: Array<Partial<Scenario>> = [], decisions: Array<Partial<DecisionFields>> = []): ArchDocument {
  const doc = createDocument('Our bakery')
  put(doc, 'n1', 'Till', 'user')
  put(doc, 'n2', 'Oven', 'code-step', 'g1')
  put(doc, 'n3', 'Shelf', 'code-step')
  join(doc, 'e1', 'n1', 'n2')
  join(doc, 'e2', 'n2', 'n3')
  const oven = newSubDiagram('In the oven', 'g1')
  put(oven, 'n1', 'Knead', 'code-step')
  put(oven, 'n2', 'Bake', 'code-step')
  join(oven, 'e1', 'n1', 'n2')
  doc.diagrams = { g1: oven }
  doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), scenarios: stories.map((story, at) => ({ ...createScenario(story), id: `s${at + 1}` })) }
  if (decisions.length > 0) doc.decisions = { given: decisions.length, records: decisions.map((one, at) => orderedDecision(`dec${at + 1}`, at + 1, { title: `Decision ${at + 1}`, state: 'decided', about: [], ...one })) }
  return doc
}

/** A town with a shape Bread that opens nothing and a shape Mill that opens a diagram under the id g1. */
function town(): ArchDocument {
  const doc = createDocument('Town')
  put(doc, 'n1', 'Guest', 'user')
  put(doc, 'n2', 'Bread', 'code-step')
  put(doc, 'n3', 'Mill', 'code-step', 'g1')
  join(doc, 'e1', 'n1', 'n2')
  const mill = newSubDiagram('In the mill', 'g1')
  put(mill, 'n1', 'Stone', 'code-step')
  doc.diagrams = { g1: mill }
  return doc
}

const BREAD: InsideAt = { diagram: null, shape: 'n2' }
const BOTH: InsideWays['with'] = ['stories', 'decisions']

function laid(doc: ArchDocument, original: ArchDocument, ways: InsideWays = {}, at = BREAD): InsideCopied {
  let next = 50
  const answer = layInsideCopy(doc, at, original, { with: BOTH, id: (prefix) => `${prefix}${(next += 1)}`, ...ways })
  if (!answer.ok) throw new Error(JSON.stringify(answer))
  return answer
}

const step = (id: ID, more: Partial<ScenarioStep>): ScenarioStep => ({ id, hops: [], say: '', ...more })
const MORNING: Partial<Scenario> = {
  name: 'Morning',
  steps: [
    step('st1', { say: 'The shop opens.' }),
    step('st2', { say: 'An order comes in.', hops: [{ edge: 'e1' }] }),
    step('st3', { say: 'The dough goes into the oven.', hops: [{ edge: 'e1', diagram: 'g1' }] }),
    step('st4', { say: 'The bread is ready.', hops: [{ edge: 'e2' }] }),
  ],
}
const storiesOf = (doc: ArchDocument): Scenario[] => factoryOf(doc).scenarios
const readsBack = (doc: ArchDocument): void => {
  const read = parseDocument(serializeDocument(doc))
  expect([read.warnings, serializeDocument(read.doc)]).toEqual([[], serializeDocument(doc)])
}

describe('the stories of a drawing that is laid inside a shape', () => {
  it('stay in the original where nobody asks for them, and are counted', () => {
    const doc = town()
    expect(laid(doc, bakery([MORNING], [{}]), { with: undefined }).leftOut).toEqual({ stories: 1, decisions: 1 })
    expect([storiesOf(doc), decisionsOf(doc)]).toEqual([[], []])
  })

  it('come along under ids and names of their own, and name the shapes and the connectors of the copy on every level', () => {
    const doc = town()
    const original = bakery([MORNING, { name: 'Evening', steps: [step('st1', { say: 'The shop closes.', at: { node: 'n1' } })] }])
    const before = serializeDocument(original)
    const answer = laid(doc, original)
    const [oven] = answer.inside
    expect(answer.stories).toEqual({ stories: [{ from: 's1', id: expect.any(String), name: 'Our bakery: Morning' }, { from: 's2', id: expect.any(String), name: 'Our bakery: Evening' }], lost: 0, again: 0 })
    expect(answer.leftOut).toEqual({})
    const [morning, evening] = storiesOf(doc)
    expect(new Set([morning.id, evening.id, 's1', 's2']).size).toBe(4)
    expect(morning.steps.map(({ hops }) => hops)).toEqual([[], [{ edge: 'e1', diagram: answer.id }], [{ edge: 'e1', diagram: oven.id }], [{ edge: 'e2', diagram: answer.id }]])
    expect(evening.steps[0].at).toEqual({ node: 'n1', diagram: answer.id })
    expect(serializeDocument(original)).toBe(before)
    readsBack(doc)
  })

  it('start at the shape, go on inside it, and every step happens', () => {
    const doc = town()
    laid(doc, bakery([MORNING]))
    const [story] = storiesOf(doc)
    expect(story.starts).toEqual([{ at: { node: 'n2' }, when: 0 }])
    const graph = readFactory(doc)
    const run = simulate(graph, story, { part: 'lead' })
    expect(run.stopped).toBe('finished')
    expect(run.spans.map(({ kind, at }) => `${kind} ${at}`)).toEqual(['work n2', 'work n2/n1', 'move n2/e1', 'work n2/n2', 'work n2/n2/n1', 'move n2/n2/e1', 'work n2/n2/n2', 'move n2/e2', 'work n2/n3'])
    expect(readRun(run, graph).beats().map(({ scope, say }) => [scope, say])).toEqual([['', 'The shop opens.'], ['n2', 'An order comes in.'], ['n2/n2', 'The dough goes into the oven.'], ['n2', 'The bread is ready.']])
  })

  it('that tell no path start at the shape too, and one that says its start keeps it, at the shape inside', () => {
    const doc = town()
    const answer = laid(doc, bakery([{ name: 'A day', load: 'stream' }, { name: 'Two orders', starts: [{ at: { node: 'n1' }, when: 60, count: 2, label: 'Rye' }] }]))
    expect(storiesOf(doc).map(({ starts }) => starts)).toEqual([[{ at: { node: 'n2' }, when: 0 }], [{ at: { node: 'n1', diagram: answer.id }, when: 60, count: 2, label: 'Rye' }]])
  })

  it('begin inside where the shape is one that work starts at, or a plain one that may become it: every step happens there too', () => {
    for (const [holder, leaves] of [['n1', true], ['n4', false], ['n4', true]] as const) {
      const doc = town()
      doc.nodes.n4 = { ...createNode({ id: 'n4', layerId: doc.layers[0].id, kind: 'box', label: 'Stall', x: 900, z: 0 }) }
      const answer = laid(doc, bakery([MORNING, { name: 'A day' }]), {}, { diagram: null, shape: holder })
      if (leaves) join(doc, 'e9', holder, 'n3')
      const [told, untold] = storiesOf(doc)
      expect([told.starts, untold.starts]).toEqual([[], [{ at: { node: 'n1', diagram: answer.id }, when: 0 }]])
      const run = simulate(readFactory(doc), told, { part: 'lead' })
      expect(run.spans.filter(({ kind }) => kind === 'move').map(({ at }) => at), holder).toEqual([`${holder}/e1`, `${holder}/n2/e1`, `${holder}/e2`])
    }
  })

  it('open with their captions at the shape, and with one that shows or lights something where that is; no camera of the original is kept there', () => {
    const doc = town()
    const shot = { position: [1, 2, 3], target: [0, 0, 0], zoom: 1 } as unknown as ScenarioStep['shot']
    const answer = laid(doc, bakery([
      { name: 'Tour', steps: [step('st1', { say: 'Welcome.', shot }), step('st2', { say: 'All of it.', shot: 'whole' }), step('st3', { say: 'The way in.', lights: [{ edge: 'e2' }] }), step('st4', { say: 'And so on.', shot })] },
    ]))
    const [tour] = storiesOf(doc)
    expect(tour.steps.map(({ at }) => at)).toEqual([{ node: 'n2' }, { node: 'n2' }, { node: 'n2', diagram: answer.id }, undefined])
    expect(tour.steps.map((one) => one.shot)).toEqual([undefined, 'whole', undefined, shot])
    // A tour sends no work: it has no start here either.
    expect(tour.starts).toEqual([])
  })

  it('turn whatever they name: changes, what-ifs, expectations, what a step brings, how it looks and what it lights', () => {
    const doc = town()
    const answer = laid(doc, bakery([{
      name: 'All',
      steps: [step('st1', { say: 'x', at: { node: 'n1' }, shows: [{ node: 'n2' }], looks: [{ node: 'n1', diagram: 'g1', label: 'Hot' }], lights: [{ edge: 'e1' }, { node: 'n3' }] })],
      changes: [{ target: { node: 'n2' }, set: { workers: 2 } }, { target: { concept: 'code-step' }, set: { workers: 3 } }],
      expects: [{ measure: 'waiting', at: { node: 'n3' }, is: 'under', value: 5 }],
      whatIfs: [{ id: 'w1', name: 'Two ovens', changes: [{ target: { edge: 'e1', diagram: 'g1' }, set: { share: 1 } }] }],
    }]))
    const [oven] = answer.inside
    const [{ steps: [first], changes, expects, whatIfs }] = storiesOf(doc)
    expect([first.shows, first.looks, first.lights]).toEqual([[{ node: 'n2', diagram: answer.id }], [{ node: 'n1', diagram: oven.id, label: 'Hot' }], [{ edge: 'e1', diagram: answer.id }, { node: 'n3', diagram: answer.id }]])
    expect(changes.map(({ target }) => target)).toEqual([{ node: 'n2', diagram: answer.id }, { concept: 'code-step' }])
    expect(expects[0].at).toEqual({ node: 'n3', diagram: answer.id })
    expect(whatIfs?.map(({ id, changes: [{ target }] }) => [id === 'w1', target])).toEqual([[false, { edge: 'e1', diagram: oven.id }]])
    readsBack(doc)
  })

  it('bring the kinds of work that they alone name, under a new id where theirs is taken', () => {
    const doc = town()
    doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), kinds: [{ id: 'kind1', name: 'Grain', color: '#aa8800', glyph: 'box' }] }
    const original = bakery([{ name: 'Rye day', starts: [{ at: { node: 'n1' }, when: 0, kind: 'kind1' }], changes: [{ target: { edge: 'e1' }, set: { carries: 'kind1' } }] }])
    original.factory!.kinds = [{ ...doc.factory.kinds[0], name: 'Loaf' }]
    laid(doc, original)
    const loaf = factoryOf(doc).kinds.find(({ name }) => name === 'Loaf')!
    expect(loaf.id).not.toBe('kind1')
    const [{ starts, changes }] = storiesOf(doc)
    expect([starts[0].kind, changes[0].set]).toEqual([loaf.id, { carries: loaf.id }])
  })

  it('say nothing of a shape that is not there as of the phase that is copied, and count what went', () => {
    const doc = town()
    const original = bakery([{ name: 'Later', steps: [step('st1', { say: 'The new shelf.', at: { node: 'n3' } }), step('st2', { say: 'Bread goes there.', hops: [{ edge: 'e2' }] }), step('st3', { say: 'An order.', hops: [{ edge: 'e1' }] })] }])
    original.phases = [{ id: 'p1', name: 'Today' }, { id: 'p2', name: 'After' }]
    original.nodes.n3.phase = 'p2'
    original.edges.e2.phase = 'p2'
    const answer = laid(doc, original)
    expect(answer.phase?.name).toBe('Today')
    expect(answer.stories?.lost).toBe(2)
    expect(storiesOf(doc)[0].steps.map(({ say, hops, at }) => [say, hops.length, at])).toEqual([['The new shelf.', 0, { node: 'n2' }], ['Bread goes there.', 0, { node: 'n2' }], ['An order.', 1, undefined]])
    readsBack(doc)
  })

  it('start the work again nowhere, because that is for the main diagram, and count the steps', () => {
    const doc = town()
    expect(laid(doc, bakery([{ name: 'Again', steps: [step('st1', { say: 'One.', hops: [{ edge: 'e1' }] }), step('st2', { say: 'Another.', hops: [{ edge: 'e1' }], startsAgain: true })] }])).stories?.again).toBe(1)
    expect(storiesOf(doc)[0].steps.some((one) => 'startsAgain' in one)).toBe(false)
  })

  it('come twice into one drawing, each time told in its own copy under a name of its own, and into a shape further in', () => {
    const doc = town()
    let next = 50
    const id: InsideWays['id'] = (prefix) => `${prefix}${(next += 1)}`
    const first = laid(doc, bakery([MORNING], [{}]), { id })
    const second = laid(doc, bakery([MORNING], [{}]), { id }, { diagram: 'g1', shape: 'n1' })
    expect(storiesOf(doc).map(({ name, starts }) => [name, starts[0].at])).toEqual([['Our bakery: Morning', { node: 'n2' }], ['Our bakery: Morning (2)', { node: 'n1', diagram: 'g1' }]])
    expect(storiesOf(doc).map(({ steps }) => steps[1].hops[0].diagram)).toEqual([first.id, second.id])
    expect(simulate(readFactory(doc), storiesOf(doc)[1], { part: 'lead' }).stopped).toBe('finished')
    expect(decisionsOf(doc).map(({ about }) => about)).toEqual([[{ node: 'n2', name: 'Bread' }], [{ node: 'n1', diagram: 'g1', name: 'Stone' }]])
    readsBack(doc)
  })

  it('keep the end of a long name, and bear no name longer than a file keeps', () => {
    const doc = town()
    const long = 'b'.repeat(LIMITS.name)
    laid(doc, bakery([{ name: 'Morning' }, { name: long }, { name: long }]), { name: long })
    const names = storiesOf(doc).map(({ name }) => name)
    expect(names[0].endsWith('b: Morning')).toBe(true)
    expect(names.every((name) => name.length <= LIMITS.name)).toBe(true)
    expect(new Set(names).size).toBe(3)
    readsBack(doc)
  })

  it('come as many as a drawing has room for, and the reason says what is full', () => {
    const doc = town()
    doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), scenarios: Array.from({ length: FACTORY_LIMITS.scenarios - 1 }, (_, at) => ({ ...createScenario({ name: `T${at}` }), id: `t${at}` })) }
    const answer = laid(doc, bakery([MORNING, MORNING, MORNING]))
    expect([answer.stories?.stories.length, answer.leftOut.stories, answer.stories?.noRoom]).toEqual([1, 2, 'A drawing holds 100 stories at the most.'])
    readsBack(doc)
  })

  it('leave out the one whose starts would be more than the stories of a drawing hold, and bring the next', () => {
    const doc = town()
    const many = (count: number): Scenario['starts'] => Array.from({ length: count }, () => ({ at: { node: 'n1' }, when: 0 }))
    doc.factory = { ...structuredClone(DEFAULT_FACTORY_DOC), scenarios: Array.from({ length: FACTORY_LIMITS.startsInAll / FACTORY_LIMITS.starts }, (_, at) => ({ ...createScenario({ name: `T${at}` }), id: `t${at}`, starts: many(FACTORY_LIMITS.starts - (at === 0 ? 5 : 0)) })) }
    const answer = laid(doc, bakery([{ name: 'Rush', starts: many(6) }, { name: 'Calm', starts: many(2) }]))
    expect(answer.stories?.stories.map(({ name }) => name)).toEqual(['Our bakery: Calm'])
    expect([answer.leftOut.stories, answer.stories?.noRoom]).toEqual([1, 'The stories of a drawing hold 200,000 starts at the most.'])
  })
})

describe('the decisions of a drawing that is laid inside a shape', () => {
  const about = (...entries: DecisionAbout[]): Partial<DecisionFields> => ({ about: entries })

  it('come along in their order under the next numbers, and point at the shapes of the copy', () => {
    const doc = town()
    doc.decisions = { given: 4, records: [orderedDecision('dec4', 4, { title: 'One street', state: 'decided', about: [{ node: 'n2', name: 'Bread' }] })] }
    const answer = laid(doc, bakery([], [about({ node: 'n1', name: 'Till' }, { edge: 'e1', diagram: 'g1', name: 'Knead to Bake' }), about()]))
    expect(answer.decisions).toEqual({ numbers: [5, 6] })
    expect(decisionsOf(doc).map(({ id, number, title, about: of }) => [id, number, title, of])).toEqual([
      ['dec4', 4, 'One street', [{ node: 'n2', name: 'Bread' }]],
      ['dec5', 5, 'Decision 1', [{ node: 'n1', diagram: answer.id, name: 'Till' }, { edge: 'e1', diagram: answer.inside[0].id, name: 'Knead to Bake' }]],
      // About the whole bakery: here that is the shape that opens it.
      ['dec6', 6, 'Decision 2', [{ node: 'n2', name: 'Bread' }]],
    ])
    readsBack(doc)
  })

  it('name the copy of the decision that took their place, wherever it stands in the list', () => {
    const doc = town()
    laid(doc, bakery([], [{ state: 'replaced', replacedBy: 'dec3' }, { state: 'replaced', replacedBy: 'dec1' }, {}]))
    laid(doc, bakery([], [{ state: 'replaced', replacedBy: 'dec2' }, {}]), {}, { diagram: 'g1', shape: 'n1' })
    expect(decisionsOf(doc).map(({ id, replacedBy }) => [id, replacedBy])).toEqual([['dec1', 'dec3'], ['dec2', 'dec1'], ['dec3', undefined], ['dec4', 'dec5'], ['dec5', undefined]])
    readsBack(doc)
  })

  it('never take a diagram of this drawing for one of the original that does not come', () => {
    const doc = town()
    // The original keeps a word of a diagram g9 that nothing in it opens; here g9 is another one.
    doc.diagrams!.g9 = newSubDiagram('Elsewhere', 'g9')
    laid(doc, bakery([], [about({ node: 'n1', diagram: 'g9', name: 'Old till' })]))
    expect(decisionsOf(doc)[0].about).toEqual([{ node: 'n2', name: 'Bread' }])
  })

  it('come as many as a drawing keeps', () => {
    const doc = town()
    doc.decisions = { given: 199, records: Array.from({ length: 199 }, (_, at) => orderedDecision(`dec${at + 1}`, at + 1, { title: `T${at}`, state: 'decided', about: [] })) }
    const answer = laid(doc, bakery([], [{}, {}, {}]))
    expect([answer.decisions?.numbers, answer.leftOut.decisions, answer.decisions?.noRoom]).toEqual([[200], 2, 'A drawing holds 200 decisions at most. Delete one you no longer need first.'])
  })
})

describe('stories and decisions that come along', () => {
  it('go into a draft, from an original that is frozen, and into the very drawing they are of', () => {
    const original = parseDocument(serializeDocument(bakery([MORNING], [{}]))).doc
    const frozen = produce(original, () => undefined)
    expect(storiesOf(produce(town(), (draft) => void laid(draft, frozen)))).toHaveLength(1)
    const itself = bakery([MORNING], [{}])
    laid(itself, itself, {}, { diagram: null, shape: 'n3' })
    expect([storiesOf(itself).length, decisionsOf(itself).length]).toEqual([2, 2])
    readsBack(itself)
  })

  it('come twelve and twenty at a time, twice into one drawing', () => {
    const doc = town()
    const original = bakery(
      Array.from({ length: 12 }, (_, at) => ({ ...MORNING, name: `Day ${at}` })),
      Array.from({ length: 20 }, () => ({ about: [{ node: 'n1', name: 'Till' }] })),
    )
    let next = 50
    const id: InsideWays['id'] = (prefix) => `${prefix}${(next += 1)}`
    const copies = [laid(doc, original, { id }), laid(doc, original, { id }, { diagram: 'g1', shape: 'n1' })]
    expect(copies.map(({ stories, decisions, leftOut }) => [stories?.stories.length, decisions?.numbers.length, leftOut])).toEqual([[12, 20, {}], [12, 20, {}]])
    expect(new Set(storiesOf(doc).map(({ name }) => name)).size).toBe(24)
    expect(new Set(storiesOf(doc).map(({ id: one }) => one)).size).toBe(24)
    const graph = readFactory(doc)
    for (const story of storiesOf(doc)) expect(simulate(graph, story, { part: 'lead', limits: ENGINE_LIMITS }).stopped, story.name).toBe('finished')
    readsBack(doc)
  })
})
