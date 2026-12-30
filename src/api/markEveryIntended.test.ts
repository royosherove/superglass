import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nodeOf } from '../factory/advice'
import { NONE_CAN_BE_LEFT } from '../factory/words/allIntended'
import { quietMeans } from '../factory/whileQuiet'
import { createDocument, createEdge, createNode } from '../model/defaults'
import { CONCEPT_DEFAULTS } from '../model/factory'
import type { ArchDocument, ID, SubDiagram } from '../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { factoryProblems } from './factoryText'
import { OpError } from './fields'
import { GLAZE_FACTS, kilnYardDoc, RUSH, THROWING } from './markEveryIntended.testkit'
import { applyOps, INTENDED_WORK_AT_MOST, TOO_MUCH_MARKING } from './ops'
import type { OpResult } from './ops'

// Every asking of the engine's reading is counted; the reading itself is the real one.
const readings = vi.hoisted(() => ({ count: 0 }))
vi.mock('../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine')>()
  const readFactory: typeof real.readFactory = (...given) => {
    readings.count += 1
    return real.readFactory(...given)
  }
  return { ...real, readFactory }
})

const MARK = { op: 'markIntended' }
const BAD_END = 'intended.badEndsHere'
const NO_WAY_IN = 'intended.unreached'

/** What stays under To fix on the drawing with its story: the call that will not run, and the step of the story. */
const STAYS = [
  { code: 'callIntoNothing', at: { edge: 'wheel-tongs' } },
  { code: 'stepWithoutConnector', at: { scenario: 's1', step: 'st1' } },
]
const NONE_OF_TWO = `${NONE_CAN_BE_LEFT} (2 findings: 1 will not run, 1 about a scenario), so nothing was marked.`

/** "Kiln yard" with its story: seven findings under To fix, five of which can be left as they are. */
const told = (): ArchDocument => applyOps(kilnYardDoc(), [RUSH]).doc

/** "Kiln yard" without the call that will not run: every finding under To fix can be left as it is. */
function withoutCall(): ArchDocument {
  const doc = kilnYardDoc()
  delete doc.edges['wheel-tongs']
  return doc
}

/** What stands under To fix, as an agent reads it: each finding by its code and its place. */
const toFix = (doc: ArchDocument): Array<{ code: string; at: unknown }> =>
  factoryProblems(doc)
    .filter((finding) => finding.level !== 'hint')
    .map(({ code, at }) => ({ code, at }))

const factsOf = (doc: ArchDocument, node: ID, diagram?: ID): Record<string, string> | undefined => nodeOf(doc, diagram === undefined ? { node } : { node, diagram })?.factory?.facts

/** So many facts that a person wrote. */
const written = (count: number): Record<string, string> => Object.fromEntries(Array.from({ length: count }, (_, place) => [`tray${place}`, 'full']))

/** The drawing with so many facts on Drying rack, inside Wheel agent. */
function withFactsOnRack(count: number): ArchDocument {
  const doc = told()
  const rack = nodeOf(doc, { node: 'rack', diagram: THROWING })
  if (rack) rack.factory = { facts: written(count) }
  return doc
}

/** What the one operation answers on a drawing, and the drawing it leaves. */
function marked(doc: ArchDocument): { answer: OpResult; after: ArchDocument } {
  const { doc: after, results, warnings } = applyOps(doc, [MARK])
  expect(warnings).toEqual([])
  expect(results).toHaveLength(1)
  return { answer: results[0], after }
}

/** How many times one batch on a drawing asks for the reading of the factory. */
function readingsOf(doc: ArchDocument, ops: object[]): number {
  readings.count = 0
  applyOps(doc, ops)
  return readings.count
}

/** The sentence a batch is refused with. */
function refusal(doc: ArchDocument, op: object): string {
  try {
    applyOps(doc, [op])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

beforeEach(() => {
  readings.count = 0
})

describe('markIntended on a drawing with five findings that can be left as they are', () => {
  it('marks the five at their four shapes, one of them inside a shape, and answers which two stay', () => {
    const { answer, after } = marked(told())
    expect(answer).toEqual({
      op: 'markIntended',
      ids: ['wheel', 'glaze', 'pack', 'rack'],
      marked: 5,
      left: STAYS,
      say: 'Marked 5 findings as intended on 4 shapes; 2 stay to fix: 1 will not run, 1 about a scenario.',
    })
    expect(toFix(after)).toEqual(STAYS)
  })

  it('says a sentence without what stays where nothing stays', () => {
    const { answer, after } = marked(withoutCall())
    expect(answer).toEqual({ op: 'markIntended', ids: ['wheel', 'glaze', 'pack', 'rack'], marked: 5, left: [], say: 'Marked 5 findings as intended on 4 shapes.' })
    expect(toFix(after)).toEqual([])
  })

  it('never marks an idea', () => {
    const ideas = (doc: ArchDocument): string[] => factoryProblems(doc).flatMap((finding) => (finding.level === 'hint' ? [finding.id] : []))
    const before = told()
    expect(ideas(before).length).toBeGreaterThan(0)
    expect(ideas(marked(before).after)).toEqual(ideas(before))
  })

  it('keeps every other fact of a shape, and the usual facts of its kind where the shape stored none', () => {
    const before = told()
    const { after } = marked(before)
    expect(factsOf(after, 'glaze')).toEqual({ ...GLAZE_FACTS, [BAD_END]: 'yes' })
    expect(after.nodes.glaze.factory?.outcomes).toEqual(before.nodes.glaze.factory?.outcomes)
    expect(before.nodes.wheel.factory?.facts).toBeUndefined()
    expect(factsOf(after, 'wheel')).toEqual({ ...CONCEPT_DEFAULTS['ephemeral-agent']?.facts, [BAD_END]: 'yes' })
    expect(factsOf(after, 'rack', THROWING)).toEqual({ ...CONCEPT_DEFAULTS.staging?.facts, [NO_WAY_IN]: 'yes' })
    // A shape that no finding is at is as it was.
    expect(after.nodes.shop).toEqual(before.nodes.shop)
    expect(after.nodes.tongs).toEqual(before.nodes.tongs)
  })

  it('leaves the drawing that was handed in untouched', () => {
    const before = told()
    const copy = structuredClone(before)
    marked(before)
    expect(before).toEqual(copy)
  })

  it('leaves a drawing that a file keeps: saved and opened again with every mark and no repair', () => {
    const { after } = marked(told())
    const opened = parseDocument(JSON.parse(serializeDocument(after)))
    expect(opened.repairs).toBe(0)
    expect(opened.warnings).toEqual([])
    expect(factsOf(opened.doc, 'rack', THROWING)?.[NO_WAY_IN]).toBe('yes')
    expect(factsOf(opened.doc, 'pack')?.[BAD_END]).toBe('yes')
    expect(toFix(opened.doc)).toEqual(STAYS)
  })
})

describe('markIntended where two diagrams hold a shape of one id', () => {
  /** The drawing with Drying rack, inside Wheel agent, under the id that Glaze check bears in the main diagram: as a file may hold it. */
  function sameIdTwice(): ArchDocument {
    const doc = told()
    const inside = doc.diagrams?.[THROWING]
    if (!inside) return doc
    inside.nodes.glaze = { ...inside.nodes.rack, id: 'glaze' }
    delete inside.nodes.rack
    const line = inside.edges['rack-door']
    line.source = { ...line.source, nodeId: 'glaze' }
    const opened = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(opened.warnings).toEqual([])
    return opened.doc
  }

  it('names the id once for each shape that it wrote, and each shape takes the mark of its own finding', () => {
    const { answer, after } = marked(sameIdTwice())
    expect(answer.ids).toEqual(['wheel', 'glaze', 'pack', 'glaze'])
    expect(answer.marked).toBe(5)
    expect(factsOf(after, 'glaze')).toEqual({ ...GLAZE_FACTS, [BAD_END]: 'yes' })
    expect(factsOf(after, 'glaze', THROWING)).toEqual({ ...CONCEPT_DEFAULTS.staging?.facts, [NO_WAY_IN]: 'yes' })
  })
})

describe('markIntended and the room of a shape for facts', () => {
  const most = FACTORY_LIMITS.facts

  it('writes nothing on a shape that holds as many facts as a file keeps, and says the sort of its finding', () => {
    const { answer, after } = marked(withFactsOnRack(most))
    expect(answer.ids).toEqual(['wheel', 'glaze', 'pack'])
    expect(answer.marked).toBe(4)
    expect(answer.left).toEqual([...STAYS, { code: 'unreached', at: { node: 'rack', diagram: THROWING } }])
    expect(answer.say).toBe(`Marked 4 findings as intended on 3 shapes; 3 stay to fix: 1 will not run, 1 about a scenario, 1 at a shape that holds ${most} facts, as many as a file keeps.`)
    expect(factsOf(after, 'rack', THROWING)).toEqual(written(most))
  })

  it('writes the mark on a shape that holds one fact fewer', () => {
    const { answer, after } = marked(withFactsOnRack(most - 1))
    expect(answer.ids).toEqual(['wheel', 'glaze', 'pack', 'rack'])
    expect(answer.marked).toBe(5)
    expect(factsOf(after, 'rack', THROWING)).toEqual({ ...written(most - 1), [NO_WAY_IN]: 'yes' })
  })

  it('counts a finding whose shapes took the same mark for another finding as marked: three at Glaze check, one fact', () => {
    const before = told()
    const atGlaze = factoryProblems(before).filter((finding) => finding.code === 'badEndsHere' && 'node' in finding.at && finding.at.node === 'glaze')
    expect(atGlaze.map((finding) => finding.outcome)).toEqual(['failed', 'rejected', 'denied'])
    const { after } = marked(before)
    expect(Object.keys(factsOf(after, 'glaze') ?? {})).toEqual([...Object.keys(GLAZE_FACTS), BAD_END])
  })
})

describe('markIntended where nothing can be marked', () => {
  it('answers that it marked nothing where nothing is listed to fix, and changes nothing', () => {
    const clean = marked(withoutCall()).after
    const { answer, after } = marked(clean)
    expect(answer).toEqual({ op: 'markIntended', ids: [], marked: 0, left: [], say: 'Nothing is listed to fix, so nothing was marked.' })
    expect(after).toEqual(applyOps(clean, []).doc)
  })

  it('answers the same on a drawing with no shape', () => {
    expect(marked(createDocument('Bare')).answer.say).toBe('Nothing is listed to fix, so nothing was marked.')
  })

  it('answers in the words of a drawing in which nothing says how work runs', () => {
    const plain = applyOps(createDocument('Sketch'), [{ op: 'addShape', label: 'A box' }, { op: 'addShape', label: 'Another' }]).doc
    const { answer, after } = marked(plain)
    expect(answer).toEqual({
      op: 'markIntended',
      ids: [],
      marked: 0,
      left: [],
      say: 'Nothing in this drawing says how work runs: the findings about running it are not listed, so nothing was marked.',
    })
    // The words are the head of what the factory says of such a drawing.
    expect(quietMeans(plain).startsWith('Nothing in this drawing says how work runs: the findings about running it are not listed, ')).toBe(true)
    expect(after).toEqual(applyOps(plain, []).doc)
  })

  it('answers how many are listed and that they are to fix where none of them can be left as it is', () => {
    const once = marked(told()).after
    const { answer, after } = marked(once)
    expect(answer).toEqual({ op: 'markIntended', ids: [], marked: 0, left: STAYS, say: NONE_OF_TWO })
    expect(after).toEqual(applyOps(once, []).doc)
  })
})

describe('markIntended refuses what it does not take before it reads the factory', () => {
  it('refuses "diagram": it is about the whole document', () => {
    const doc = told()
    readings.count = 0
    expect(refusal(doc, { ...MARK, diagram: THROWING })).toBe('ops[0] (markIntended): marks as intended belong to the whole document, not to one sub-diagram: remove "diagram".')
    expect(readings.count).toBe(0)
  })

  it('refuses a field that it does not know and says that it has none', () => {
    const doc = told()
    readings.count = 0
    expect(refusal(doc, { ...MARK, codes: ['unreached'] })).toBe('ops[0] (markIntended): unknown field "codes". Fields here: none.')
    expect(readings.count).toBe(0)
  })
})

describe('a slip of the name of markIntended', () => {
  /** What is said of a name that is no operation, before the list of the operations. */
  const meant = (op: string): string => {
    const said = refusal(told(), { op })
    return said.slice(0, said.indexOf(' Operations:'))
  }

  it.each(['markAllIntended', 'markAsIntended', 'markIntendedAll'])('%s is answered with the name', (op) => {
    expect(meant(op)).toBe(`ops[0] (${op}): there is no operation called "${op}". Did you mean "markIntended"?`)
  })

  it.each(['intendAll', 'markAll', 'setIntended'])('%s leads to no other operation: the list that follows names it', (op) => {
    expect(meant(op)).toBe(`ops[0] (${op}): there is no operation called "${op}".`)
  })
})

describe('markIntended among other operations of a batch', () => {
  /** Takes the mark off Wheel agent again: its finding is listed once more. */
  const UNMARK = { op: 'updateShape', shape: 'wheel', factory: { facts: { model: 'small' } } }

  it('marks a finding that an operation before it brought, and a second one right after it marks nothing', () => {
    const once = marked(told()).after
    const { doc, results } = applyOps(once, [UNMARK, MARK, MARK])
    expect(results[1]).toEqual({ op: 'markIntended', ids: ['wheel'], marked: 1, left: STAYS, say: 'Marked 1 finding as intended on 1 shape; 2 stay to fix: 1 will not run, 1 about a scenario.' })
    expect(results[2]).toEqual({ op: 'markIntended', ids: [], marked: 0, left: STAYS, say: NONE_OF_TWO })
    expect(factsOf(doc, 'wheel')).toEqual({ model: 'small', [BAD_END]: 'yes' })
    expect(doc).toEqual(applyOps(once, [UNMARK, MARK]).doc)
  })

  it('lists a finding that comes after it: nothing is remembered but the facts', () => {
    const { doc } = applyOps(told(), [MARK, UNMARK])
    expect(toFix(doc)).toEqual([...STAYS, { code: 'badEndsHere', at: { node: 'wheel' } }])
  })
})

describe('what markIntended does with marks that stand', () => {
  it('writes yes over a mark that says anything else', () => {
    const doc = told()
    doc.nodes.wheel.factory = { facts: { [BAD_END]: 'no', kiln: 'two' } }
    const { answer, after } = marked(doc)
    expect(answer.ids).toEqual(['wheel', 'glaze', 'pack', 'rack'])
    expect(factsOf(after, 'wheel')).toEqual({ [BAD_END]: 'yes', kiln: 'two' })
  })

  it('writes no mark twice: a shape that bears its mark is not written', () => {
    const doc = told()
    doc.nodes.glaze.factory = { ...doc.nodes.glaze.factory, facts: { [BAD_END]: 'yes', ...GLAZE_FACTS } }
    doc.nodes.pack.factory = { facts: { [BAD_END]: 'yes' } }
    const { answer, after } = marked(doc)
    expect(answer.ids).toEqual(['wheel', 'rack'])
    expect(answer.marked).toBe(2)
    expect(after.nodes.glaze).toEqual(doc.nodes.glaze)
    expect(after.nodes.pack).toEqual(doc.nodes.pack)
  })
})

describe('the readings of the factory that markIntended costs', () => {
  it('is one where nothing is listed: the fixes of no finding are tried', () => {
    const clean = marked(withoutCall()).after
    expect(readingsOf(clean, [MARK]) - readingsOf(clean, [])).toBe(1)
  })

  it('is one on the made drawing, where it marks five and where it marks none: no fix of its findings tries a copy of its own', () => {
    const doc = told()
    const none = readingsOf(doc, [])
    const taken = readingsOf(doc, [MARK]) - none
    const again = readingsOf(marked(doc).after, [MARK]) - none
    expect({ taken, again }).toEqual({ taken: 1, again: 1 })
  })
})

describe('the marking that one batch may do', () => {
  const marks = (count: number): object[] => Array.from({ length: count }, () => MARK)

  /** The diagram inside the first jar of "Seed store". */
  const DRAWER = 'drawer'

  /** "Seed store": so many shapes, every fourth of them in the diagram inside the first, each of the kind that is asked for. */
  function seedStore(shapes: number, concept?: string): ArchDocument {
    const doc = createDocument('Seed store')
    const inside: SubDiagram = { id: DRAWER, name: 'Drawer', layers: [{ ...doc.layers[0], id: 'drawer-layer' }], groundLayerId: 'drawer-layer', nodes: {}, edges: {}, views: [] }
    for (let at = 0; at < shapes; at += 1) {
      const within = at % 4 === 3
      const node = createNode({ id: `jar${at}`, concept, label: `Jar ${at}`, layerId: within ? inside.groundLayerId : doc.groundLayerId, theme: doc.settings.shapeTheme, x: (at % 40) * 260, z: Math.floor(at / 40) * 260 })
      ;(within ? inside : doc).nodes[node.id] = node
    }
    doc.diagrams = { [DRAWER]: inside }
    doc.nodes.jar0.explodesTo = DRAWER
    return doc
  }

  /** "Two sheds": two checks that hold every fact a file keeps, and so many flows between them, every second one back. */
  function twoSheds(connectors: number): ArchDocument {
    const doc = createDocument('Two sheds')
    for (const [at, id] of ['shed0', 'shed1'].entries()) {
      doc.nodes[id] = { ...createNode({ id, concept: 'unit-tests', label: `Shed ${at}`, layerId: doc.groundLayerId, theme: doc.settings.shapeTheme, x: at * 400, z: 0 }), factory: { facts: written(FACTORY_LIMITS.facts) } }
    }
    for (let at = 0; at < connectors; at += 1) {
      const [source, target] = at % 2 === 0 ? ['shed1', 'shed0'] : ['shed0', 'shed1']
      doc.edges[`path${at}`] = { ...createEdge({ id: `path${at}`, source, target }), factory: { role: 'flow' } }
    }
    return doc
  }

  /** "Kiln yard" with so many scenarios, each of so many steps along its one call. */
  function yardOfTales(scenarios: number, steps: number): ArchDocument {
    const step = { hop: 'Wheel agent -> Spare tongs', say: 'It asks.' }
    return applyOps(kilnYardDoc(), Array.from({ length: scenarios }, (_, at) => ({ op: 'setScenario', scenario: `Rush order ${at}`, steps: Array.from({ length: steps }, () => step) }))).doc
  }

  const SAID = 'this batch asks for more marking than one batch may do: a marking sent again with nothing changed in between marks nothing new. Send the operations before this one as one batch, and the rest after it.'

  /** What a batch is refused with, and how many readings of the factory it had asked for by then. */
  function refused(doc: ArchDocument, ops: object[]): { index?: number; said?: string; read: number } {
    readings.count = 0
    try {
      applyOps(doc, ops)
    } catch (error) {
      expect(error).toBeInstanceOf(OpError)
      return { index: (error as OpError).index, said: (error as OpError).message, read: readings.count }
    }
    return { read: readings.count }
  }

  it('carries out as many as one batch may and refuses the next before it reads the factory, with what to send instead', () => {
    // Plain shapes: nothing is listed, so each marking reads the factory once and writes nothing.
    const most = 16
    const doc = seedStore(INTENDED_WORK_AT_MOST / most)
    expect(Object.keys(doc.diagrams?.[DRAWER]?.nodes ?? {})).toHaveLength(INTENDED_WORK_AT_MOST / most / 4)
    const before = structuredClone(doc)

    readings.count = 0
    const { results } = applyOps(doc, marks(most))
    const read = readings.count
    expect(results.map((answer) => answer.marked)).toEqual(marks(most).map(() => 0))
    expect(read - readingsOf(doc, [])).toBe(most)

    // A batch asks for its own reading when its operations are done: a refused one has asked for those of its markings alone.
    expect(refused(doc, marks(most + 1))).toEqual({
      index: most,
      said: `ops[${most}] (markIntended): ${SAID}`,
      read: most,
    })
    expect(TOO_MUCH_MARKING).toBe(SAID)
    expect(doc).toEqual(before)
  })

  it('counts the shapes that stand when each marking begins: one shape more before the last is refused there', () => {
    const most = 16
    const doc = seedStore(INTENDED_WORK_AT_MOST / most)
    const oneMore = [...marks(most - 1), { op: 'addShape', label: 'One jar more' }, MARK]
    expect(refused(doc, oneMore)).toMatchObject({ index: most, read: most - 1 })
  })

  it('counts the connectors of every diagram: on two shapes with 20,000 connectors, half of them back, the second marking of a batch is refused', { timeout: 120_000 }, () => {
    const doc = twoSheds(20_000)
    const before = structuredClone(doc)
    expect(refused(doc, marks(2))).toEqual({ index: 1, said: `ops[1] (markIntended): ${SAID}`, read: 1 })
    expect(doc).toEqual(before)
  })

  it('counts the steps of every scenario: on eleven shapes with a hundred scenarios of four hundred steps the second marking of a batch is refused', { timeout: 120_000 }, () => {
    const doc = yardOfTales(100, 400)
    expect(doc.factory?.scenarios.reduce((sum, scenario) => sum + scenario.steps.length, 0)).toBe(40_000)
    const before = structuredClone(doc)
    expect(refused(doc, marks(2))).toEqual({ index: 1, said: `ops[1] (markIntended): ${SAID}`, read: 1 })
    expect(doc).toEqual(before)
  })

  it('counts a step once for each connector that it travels, and a caption once', () => {
    // 2,500 shapes, one connector, and a scenario of four steps along it a hundred times each and one caption: 2,902 a marking.
    const doc = seedStore(2_500)
    doc.edges.lane = createEdge({ id: 'lane', source: 'jar1', target: 'jar2' })
    const along = { hops: Array.from({ length: 100 }, () => 'Jar 1 -> Jar 2'), say: 'They go.' }
    const told = applyOps(doc, [{ op: 'setScenario', scenario: 'Long haul', steps: [along, along, along, along, { say: 'They rest.' }] }]).doc
    expect(told.factory?.scenarios[0].steps.map((step) => step.hops.length)).toEqual([100, 100, 100, 100, 0])
    const fits = Math.floor(INTENDED_WORK_AT_MOST / 2_902)
    expect(refused(told, marks(fits))).toEqual({ read: fits + readingsOf(told, []) })
    expect(refused(told, marks(fits + 1))).toMatchObject({ index: fits, read: fits })
  })

  it('carries out a hundred markings of one batch, each after another operation, on a drawing of forty shapes', () => {
    const doc = seedStore(40, 'ephemeral-agent')
    const steps = Array.from({ length: 100 }, (_, at) => [{ op: 'updateShape', shape: 'jar0', factory: { facts: { shelf: `row ${at}` } } }, MARK]).flat()
    const { results } = applyOps(doc, steps)
    expect(results).toHaveLength(200)
    expect(results.filter((answer) => answer.op === 'markIntended').map((answer) => answer.marked)).toEqual(Array.from({ length: 100 }, () => 1))
  })

  it('is said in docs/api.md with what is counted, the number of the bound and what the refusal says to send', () => {
    const page = readFileSync(new URL('../../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain('each counts the shapes and the connectors of the whole document and the steps of its scenarios, a step once for each connector that it travels; the first of a batch always runs')
    expect(page).toContain(`past ${INTENDED_WORK_AT_MOST.toLocaleString('en-US')} refuses the whole batch, changes nothing and says to send the operations before it as one batch, and the rest after it.`)
  })
})
