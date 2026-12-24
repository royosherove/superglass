import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nodeOf } from '../factory/advice'
import { NONE_CAN_BE_LEFT } from '../factory/words/allIntended'
import { QUIET_MEANS } from '../factory/whileQuiet'
import { createDocument } from '../model/defaults'
import { CONCEPT_DEFAULTS } from '../model/factory'
import type { ArchDocument, ID } from '../model/types'
import { FACTORY_LIMITS, parseDocument, serializeDocument } from '../model/validate'
import { factoryProblems } from './factoryText'
import { OpError } from './fields'
import { GLAZE_FACTS, kilnYardDoc, RUSH, THROWING } from './markEveryIntended.testkit'
import { applyOps } from './ops'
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
    expect(QUIET_MEANS.startsWith('Nothing in this drawing says how work runs: the findings about running it are not listed, ')).toBe(true)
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
