import { describe, expect, it } from 'vitest'
import { searchSteps } from '../geometry/path'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkDiagram, checkDocument, checkReport, describeCheck, LAYOUT_NOT_CHECKED, loopsLeft } from './check'
import type { LoopsKept } from './check'
import { bandSteps, CHECK_STEPS_AT_MOST, checkSteps, findingSteps, labelSteps, LETTERS_OF_A_USUAL_FINDING, routeSteps, STEPS_OF_A_BEND_POINT, STEPS_OF_A_FINDING, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_LETTER, STEPS_OF_A_LETTER_OUTSIDE_ASCII, STEPS_OF_A_LETTER_SAID, STEPS_OF_A_ROUTE_AT_A_CONNECTOR, STEPS_OF_A_SANKEY_AT_A_SHAPE, STEPS_OF_A_SEARCH_STEP, STEPS_OF_A_ZONE, STEPS_OF_A_ZONE_EDGE, STEPS_OF_TWO_BEND_POINTS, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS, TOO_LARGE } from './checkBound'
import { createFromOps } from './ops'
import { opened } from './pictureNames'

/**
 * The check of a very large drawing stays within a bound: it counts its steps, and past the bound it says one
 * sentence and what it found until then. The rows count steps and findings; none reads a clock.
 */

/** Shapes of the usual size in rows of 300, `pitch` apart (at 9 each lies on hundreds of others, at 200 none does), and connectors from each to the ones after it. */
function drawing(shapes: number, pitch: number, connectors = 0): ArchDocument {
  const doc = createDocument('Large')
  for (let at = 0; at < shapes; at++) doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.groundLayerId, x: (at % 300) * pitch, z: Math.floor(at / 300) * pitch, label: `s${at}` })
  for (let at = 0; at < connectors; at++) {
    const from = at % shapes
    doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `s${from}`, target: `s${(from + 1 + Math.floor(at / shapes)) % shapes}` })
  }
  return doc
}

/** So many bend points up and down beside the shapes, for a connector of `drawing`. */
const zigzag = (count: number): Array<{ x: number; z: number }> => Array.from({ length: count }, (_, at) => ({ x: 37 + at * 13, z: -400 - (at % 2) * 300 }))

/** `drawing` with the same bend points on each of its connectors. */
function bentDrawing(shapes: number, pitch: number, connectors: number, bendPoints: number): ArchDocument {
  const doc = drawing(shapes, pitch, connectors)
  for (const edge of Object.values(doc.edges)) edge.waypoints = zigzag(bendPoints)
  return doc
}

/** `drawing` with a label of so many letters on each of its shapes, `word` over and over. */
function labelledDrawing(shapes: number, letters: number, word = 'word '): ArchDocument {
  const doc = drawing(shapes, 200)
  for (const node of Object.values(doc.nodes)) node.label = word.repeat(letters / word.length)
  return doc
}

/** `drawing` with so many zones round all its shapes, each a little larger than the one before. */
function zonedDrawing(shapes: number, zones: number): ArchDocument {
  const doc = drawing(shapes, 200)
  const rows = Math.ceil(shapes / 300)
  for (let at = 0; at < zones; at++) {
    doc.nodes[`z${at}`] = createNode({ id: `z${at}`, kind: 'zone', layerId: doc.groundLayerId, x: 29_900, z: (rows - 1) * 100, label: `Zone ${at}`, size: { width: 61_000 + at, depth: rows * 200 + 1000 + at, height: 4 } })
  }
  return doc
}

/** Shapes laid as bricks, so many across and so many rows down: a route across them is found by a long search. */
function bricks(across: number, down: number): ArchDocument {
  const doc = createDocument('Bricks')
  for (let at = 0; at < across * down; at++) {
    const row = Math.floor(at / across)
    doc.nodes[`s${at}`] = createNode({ id: `s${at}`, layerId: doc.groundLayerId, x: (at % across) * 200 + (row % 2) * 100, z: row * 110, label: `s${at}` })
  }
  return doc
}

/** Three bend points beside the first shape of a drawing, by which a connector from it crosses itself. */
const CROSSING_ITSELF = [
  { x: 290, z: -120 },
  { x: 290, z: -160 },
  { x: 110, z: -140 },
]

/** One Sankey of so many bands, from a bar of its own each to one of three. */
function sankey(bands: number): ArchDocument {
  return createFromOps('Sankey', [{ op: 'setSankey', links: Array.from({ length: bands }, (_, at) => ({ from: `in ${at}`, to: `mid ${at % 3}`, value: 1 + (at % 9) })) }]).doc
}

/** So many Sankeys of `bands` bands each between two bars and two more: each band is one of the four of its Sankey again, under an id of its own. */
function sankeysBetweenFewBars(sankeys: number, bands: number): ArchDocument {
  const four = (k: number) => [0, 1, 2, 3].map((at) => ({ from: `k${k} in ${at % 2}`, to: `k${k} out ${at >> 1}`, value: 1 + at }))
  const { doc } = createFromOps(
    'Few bars',
    Array.from({ length: sankeys }, (_, k) => ({ op: 'setSankey' as const, links: four(k) })),
  )
  for (const first of Object.values(doc.edges)) for (let at = 1; at < bands / 4; at++) doc.edges[`${first.id}-${at}`] = { ...structuredClone(first), id: `${first.id}-${at}` }
  return doc
}

/** `doc` with so many more shapes, far from what it holds and apart from each other, labelled as those of `drawing`. */
function withShapesFarAway(doc: ArchDocument, shapes: number): ArchDocument {
  for (let at = 0; at < shapes; at++) doc.nodes[`far${at}`] = createNode({ id: `far${at}`, layerId: doc.groundLayerId, x: -90_000 - (at % 300) * 200, z: -90_000 - Math.floor(at / 300) * 200, label: `s${at}` })
  return doc
}

const kindsOf = (doc: ArchDocument, steps = checkSteps()): string[] => [...new Set(checkReport(doc, {}, steps).findings.map((finding) => finding.kind))]

const pairs = (count: number): number => (count * (count - 1)) / 2

/** The steps of the labels of the first so many shapes of `drawing`. */
const labels = (shapes: number): number => Array.from({ length: shapes }, (_, at) => labelSteps(`s${at}`)).reduce((sum, steps) => sum + steps, 0)

/** The finding of a check that stopped in the main diagram, or in the one that is named. What its sentence says of each stop is in ./checkStopsSaid.test.ts. */
const STOPPED = { kind: 'too-large', message: expect.stringContaining(TOO_LARGE), shapes: [], connectors: [] }

describe('the steps of a check are counted', () => {
  it('shapes that stand apart: one step for every two of them and the steps of each label', () => {
    const steps = checkSteps()
    expect(checkReport(drawing(400, 200), {}, steps).findings).toEqual([])
    expect(steps.taken).toBe(pairs(400) + labels(400))
  })

  it('a connector counts as its route among the shapes with the steps of its searches, as every shape that it is held against, and as the connectors after it', () => {
    const [shapes, connectors] = [60, 90]
    const none = checkSteps()
    checkReport(drawing(shapes, 200), {}, none)
    const some = checkSteps()
    const before = searchSteps()
    // Its findings alone: what its notes try is searched for as well, and has a count of its own.
    expect(checkReport(drawing(shapes, 200, connectors), {}, some, { notes: false }).findings.filter((finding) => finding.kind === 'too-large')).toEqual([])
    const ofConnectors = some.taken - none.taken - STEPS_OF_A_SEARCH_STEP * (searchSteps() - before)
    expect(ofConnectors).toBeGreaterThanOrEqual(connectors * (routeSteps(shapes, connectors) + shapes) + STEPS_OF_TWO_CONNECTORS * pairs(connectors))
    // A route here has twenty legs at the most: the count grows with the legs of the routes and with nothing else.
    expect(ofConnectors).toBeLessThanOrEqual(connectors * (routeSteps(shapes, connectors) + shapes + STEPS_OF_A_LEG_AT_A_SHAPE * shapes * 20) + (STEPS_OF_TWO_CONNECTORS + STEPS_OF_TWO_LEGS * 20 * 20) * pairs(connectors))
  })

  it('a finding counts as its steps', () => {
    const steps = checkSteps()
    const found = checkReport(drawing(40, 1), {}, steps).findings
    expect(found.length).toBe(pairs(40))
    expect(steps.taken).toBe(pairs(40) + labels(40) + found.length * STEPS_OF_A_FINDING)
  })

  it('a label counts as its letters', () => {
    const steps = checkSteps()
    expect(kindsOf(labelledDrawing(1, 5000), steps)).toEqual(['tight-label'])
    expect(steps.taken).toBe(labelSteps('word '.repeat(1000)) + STEPS_OF_A_FINDING)
    expect(labelSteps('word '.repeat(1000)) - labelSteps('')).toBe(5000 * STEPS_OF_A_LETTER)
  })

  it('a letter outside ASCII counts as more', () => {
    expect(labelSteps(String.fromCodePoint(0x5b57).repeat(5000)) - labelSteps('')).toBe(5000 * STEPS_OF_A_LETTER_OUTSIDE_ASCII)
    expect(labelSteps(`caf${String.fromCodePoint(0xe9)}`) - labelSteps('')).toBe(3 * STEPS_OF_A_LETTER + STEPS_OF_A_LETTER_OUTSIDE_ASCII)
  })

  it('a bend point counts in the route of its connector, and every two of them where the connector is asked whether it loops', () => {
    const [plain, bent] = [checkSteps(), checkSteps()]
    checkReport(drawing(2, 400, 1), {}, plain)
    checkReport(bentDrawing(2, 400, 1, 12), {}, bent)
    expect(bent.taken - plain.taken).toBeGreaterThanOrEqual(12 * STEPS_OF_A_BEND_POINT + 12 * 12 * STEPS_OF_TWO_BEND_POINTS)
  })

  it('a band of a Sankey counts as the shapes of its diagram, and reading a Sankey as each of them', () => {
    const [bands, far] = [30, 400]
    const [alone, beside] = [checkSteps(), checkSteps()]
    const bars = Object.keys(sankey(bands).nodes).length
    checkReport(sankey(bands), {}, alone)
    checkReport(withShapesFarAway(sankey(bands), far), {}, beside)
    // What the shapes far away count as without the Sankey: every two shapes, their labels, and each band held against each of them.
    const ofTheShapes = pairs(bars + far) - pairs(bars) + labels(far) + bands * far
    expect(beside.taken - alone.taken).toBe(ofTheShapes + STEPS_OF_A_SANKEY_AT_A_SHAPE * far + bands * (bandSteps(bars + far, bands) - bandSteps(bars, bands)))
  })

  it('a zone counts as each shape and zone of its diagram, and as each shape once more where it holds something', () => {
    const [shapes, zones] = [40, 3]
    const [none, some] = [checkSteps(), checkSteps()]
    expect(checkReport(drawing(shapes, 200), {}, none).findings).toEqual([])
    expect(checkReport(zonedDrawing(shapes, zones), {}, some).findings).toEqual([])
    expect(some.taken - none.taken).toBe(zones * (STEPS_OF_A_ZONE * (shapes + zones) + STEPS_OF_A_ZONE_EDGE * shapes))
  })

  it('a connector that loops among shapes laid as bricks: the searches of its cures are counted too', () => {
    const doc = bricks(20, 15)
    doc.edges.e0 = createEdge({ id: 'e0', source: 's0', target: 's153', sourceSide: 'w', targetSide: 'e', waypoints: CROSSING_ITSELF })
    const steps = checkSteps()
    const before = searchSteps()
    expect(kindsOf(doc, steps)).toContain('loop')
    expect(steps.taken).toBeGreaterThan(STEPS_OF_A_SEARCH_STEP * (searchSteps() - before))
  })

  it('a finding counts as the letters of its sentence past the usual ones', () => {
    expect(findingSteps('w'.repeat(LETTERS_OF_A_USUAL_FINDING))).toBe(STEPS_OF_A_FINDING)
    expect(findingSteps('w'.repeat(LETTERS_OF_A_USUAL_FINDING + 1000))).toBe(STEPS_OF_A_FINDING + 1000 * STEPS_OF_A_LETTER_SAID)
  })

  it('no example comes near the bound', () => {
    const dearest = Math.max(
      ...SAMPLES.map((sample) => {
        const steps = checkSteps()
        const report = checkReport(loadSample(sample.id) as ArchDocument, {}, steps)
        expect(report.findings.filter((finding) => finding.kind === 'too-large')).toEqual([])
        return steps.taken
      }),
    )
    expect(dearest).toBeLessThan(CHECK_STEPS_AT_MOST / 50)
  })
})

describe('a check that passes its bound', () => {
  it('shapes that lie on each other by the hundred: the one sentence first, then the findings in their order, a hundred thousand at the most', () => {
    const report = checkReport(drawing(1500, 9))
    expect(report.findings[0]).toEqual(STOPPED)
    expect(report.findings.length).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST / STEPS_OF_A_FINDING + 1)
    expect(report.findings.length).toBeGreaterThan(90_000)
    expect(report.findings.slice(1, 3).map((finding) => finding.shapes)).toEqual([
      ['s0', 's1'],
      ['s0', 's2'],
    ])
    expect(report.checked).toEqual([{ diagram: null, shapes: 1500, connectors: 0, findings: report.findings.length }])
    const said = describeCheck(report).split('\n')
    expect(said[0]).toContain('1 drawing was not checked whole')
    expect(said[1].startsWith(`- ${TOO_LARGE} Nothing was looked for to the end. What follows was found until then. Next: arrange the shapes`)).toBe(true)
  })

  it('a drawing as large as a file holds: an answer, and the steps stand at the bound', () => {
    const steps = checkSteps()
    const report = checkReport(drawing(19_690, 9, 40_000), {}, steps)
    expect(report.findings[0]).toEqual(STOPPED)
    expect(report.findings.length).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST / STEPS_OF_A_FINDING + 1)
    expect(steps.taken).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST + STEPS_OF_A_FINDING)
  })

  it('connectors among shapes that stand apart: the routing ends at the bound, and the shapes were looked at whole', () => {
    const bound = pairs(300) + labels(300) + 100 * routeSteps(300, 600)
    const steps = checkSteps(bound)
    const report = checkReport(drawing(300, 200, 600), {}, steps)
    expect(report.findings).toEqual([STOPPED])
    expect(steps.taken).toBe(bound + routeSteps(300, 600))
  })

  it('the bands of a Sankey beside shapes: the routing ends at the bound, and the Sankey was read', () => {
    const doc = withShapesFarAway(sankey(200), 3000)
    const shapes = Object.keys(doc.nodes).length
    const bound = pairs(shapes) + labels(3000) + STEPS_OF_A_SANKEY_AT_A_SHAPE * shapes + 100 * bandSteps(shapes, 200)
    const steps = checkSteps(bound)
    expect(kindsOf(doc, steps)).toEqual(['too-large', 'sankey-crowded'])
    expect(steps.taken).toBe(bound + bandSteps(shapes, 200))
  })

  it('bands between a few bars: each counts as every connector of its diagram too, and the routing ends at the bound', () => {
    const doc = sankeysBetweenFewBars(3, 400)
    const [shapes, connectors] = [Object.keys(doc.nodes).length, Object.keys(doc.edges).length]
    expect([shapes, connectors]).toEqual([12, 1200])
    const bound = pairs(shapes) + STEPS_OF_A_SANKEY_AT_A_SHAPE * 3 * shapes + 100 * bandSteps(shapes, connectors)
    const steps = checkSteps(bound)
    expect(kindsOf(doc, steps)).toEqual(['too-large'])
    expect(steps.taken).toBe(bound + bandSteps(shapes, connectors))
    expect(bandSteps(shapes, connectors) - bandSteps(shapes, 0)).toBe(STEPS_OF_A_ROUTE_AT_A_CONNECTOR * connectors)
  })

  it('ten Sankeys of 1,000 bands between four bars each: the check stops among their bands', () => {
    const steps = checkSteps()
    expect(kindsOf(sankeysBetweenFewBars(10, 1000), steps)).toEqual(['too-large'])
    expect(steps.taken - bandSteps(40, 10_000)).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST)
  })

  it('1,500 zones round 8,000 shapes: the check stops among the zones', () => {
    expect(kindsOf(zonedDrawing(8000, 1500))).toEqual(['too-large'])
  })

  it('200 shapes with labels of ten thousand letters outside ASCII: the check stops among them', () => {
    const found = checkReport(labelledDrawing(200, 10_000, String.fromCodePoint(0x5b57))).findings
    expect(found[0]).toEqual(STOPPED)
    expect(new Set(found.slice(1).map((finding) => finding.kind))).toEqual(new Set(['tight-label']))
    expect(found.length).toBeLessThan(200)
  })

  it('a Sankey of 2,000 bands beside 6,000 shapes: the check stops among its bands', () => {
    expect(kindsOf(withShapesFarAway(sankey(2000), 6000))).toEqual(['too-large', 'sankey-crowded'])
  })

  it('300 shapes laid as bricks with 300 connectors across them: the check stops before the router has searched 25 million steps', () => {
    const doc = bricks(20, 15)
    for (let at = 0; at < 300; at++) {
      const from = (at * 31) % 300
      doc.edges[`e${at}`] = createEdge({ id: `e${at}`, source: `s${from}`, target: `s${(from + 150 + 7 * (at % 13) + 3) % 300}` })
    }
    const before = searchSteps()
    expect(checkReport(doc).findings[0]).toEqual(STOPPED)
    expect(searchSteps() - before).toBeLessThan(25_000_000)
  })

  it('connectors of many bend points: the check stops while it counts their routes, before one is worked out', () => {
    const steps = checkSteps()
    expect(checkReport(bentDrawing(60, 300, 300, 200), {}, steps).findings).toEqual([STOPPED])
    expect(steps.taken).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST + routeSteps(60, 300) + 200 * STEPS_OF_A_BEND_POINT)
  })

  it('connectors with labels of ten thousand letters that share a line: the list of findings stays within a bound of letters', () => {
    const doc = drawing(40, 200, 400)
    for (const edge of Object.values(doc.edges)) edge.label = 'word '.repeat(2000)
    const found = checkReport(doc).findings
    // So much of a label is said that the sentences are of the usual length, and the check comes to its end.
    expect(found).not.toContainEqual(STOPPED)
    expect(new Set(found.map(({ kind }) => kind))).toContain('shared')
    expect(Math.max(...found.map(({ message }) => message.length))).toBeLessThan(LETTERS_OF_A_USUAL_FINDING)
    expect(found.reduce((letters, finding) => letters + finding.message.length, 0)).toBeLessThan(CHECK_STEPS_AT_MOST / STEPS_OF_A_LETTER_SAID + (CHECK_STEPS_AT_MOST / STEPS_OF_A_FINDING) * LETTERS_OF_A_USUAL_FINDING)
  })

  it('labels of ten thousand letters on 300 shapes: the check stops among them', () => {
    const found = checkReport(labelledDrawing(300, 10_000)).findings
    expect(found[0]).toEqual(STOPPED)
    expect(found.length).toBeLessThan(300)
    expect(new Set(found.slice(1).map((finding) => finding.kind))).toEqual(new Set(['tight-label']))
  })

  it('the loops and the Sankeys of the diagram where it stopped are looked at all the same', () => {
    const { doc: loops } = createFromOps('Loops', [
      { op: 'addShape', kind: 'roundedBox', label: 'Coding agent', id: 'n1', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Checks', id: 'n4', position: { x: 400, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Lint', id: 'n7', position: { x: 386, z: 104 } },
      { op: 'addLoop', home: 'n1', end: 'n4' },
      { op: 'addLoop', home: 'n1', end: 'n7' },
    ])
    expect(kindsOf(loops)).toEqual(['crowded-loop'])
    expect(kindsOf(loops, checkSteps(0))).toEqual(['too-large', 'crowded-loop'])
    expect(kindsOf(sankey(300))).toEqual(['sankey-crowded'])
    expect(kindsOf(sankey(300), checkSteps(0))).toEqual(['too-large', 'sankey-crowded'])
  })

  it('says the sentence at every door of the check, with the diagram where it stopped', () => {
    const large = drawing(1500, 9)
    expect(checkDocument(large)[0]).toEqual(STOPPED)
    expect(checkDiagram(large)[0]).toEqual(STOPPED)
  })

  it('the diagrams after the one where it stopped are not checked, and the text does not send the reader to check them all', () => {
    const { doc } = createFromOps('Two', [
      { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 0 } },
      { op: 'addShape', kind: 'roundedBox', label: 'Back', position: { x: 400, z: 0 } },
      { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
      { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'F one', position: { x: 0, z: 0 } },
    ])
    const report = checkReport(doc, {}, checkSteps(0))
    expect(report.findings).toEqual([STOPPED])
    expect(report.checked.map((row) => [row.diagram, row.findings])).toEqual([[null, 1]])
    expect(report.notChecked.map((row) => row.diagram)).toEqual(['g1'])
    expect(describeCheck(report)).toContain('Not checked: g1 "Inside Front". Check each of them alone.\n')
    const inside = checkReport(doc, { diagram: 'g1' }, checkSteps(0))
    expect(inside.findings).toEqual([{ ...STOPPED, diagram: 'g1' }])
  })
})

describe('what arranging says of the connectors that loop over themselves, past the bound', () => {
  const keeping = (): LoopsKept => ({ found: new Map(), looking: () => {} })

  it('a drawing that is too large to look through whole: the one sentence, and nothing is kept of it', () => {
    const kept = keeping()
    expect(loopsLeft(drawing(1500, 9), null, kept)).toBe(LAYOUT_NOT_CHECKED)
    expect([...kept.found.keys()]).toEqual([])
  })

  it('a diagram inside that is too large: the one sentence, and the diagram before it is kept whole', () => {
    const { doc } = createFromOps('Two', [
      { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 0 } },
      { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
    ])
    const inside = doc.diagrams?.g1
    if (!inside) throw new Error('no diagram inside')
    inside.nodes = drawing(1500, 9).nodes
    for (const node of Object.values(inside.nodes)) node.layerId = inside.groundLayerId
    const kept = keeping()
    expect(loopsLeft(doc, null, kept)).toBe(LAYOUT_NOT_CHECKED)
    expect([...kept.found.keys()]).toEqual([null])
  })

  it('diagrams that are too large together, a connector that loops in each: every layout of a batch says the loops seen before the stop and that there may be more, in the same words', () => {
    const { doc } = createFromOps('Three', [
      { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 2000 } },
      { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
      { op: 'addShape', kind: 'roundedBox', label: 'Back', position: { x: 400, z: 2000 } },
      { op: 'createSubDiagram', shape: 'Back', name: 'Inside Back' },
    ])
    const loops = (nodes: ArchDocument['nodes'], layerId: string): Pick<ArchDocument, 'nodes' | 'edges'> => {
      for (const node of Object.values(nodes)) node.layerId = layerId
      return { nodes, edges: { e0: createEdge({ id: 'e0', source: 's0', target: 's1', routing: 'straight', waypoints: CROSSING_ITSELF }) } }
    }
    Object.assign(doc.nodes, loops(drawing(2, 400).nodes, doc.groundLayerId).nodes)
    doc.edges.e0 = loops({}, doc.groundLayerId).edges.e0
    Object.values(doc.diagrams ?? {}).forEach((inside, at) => Object.assign(inside, loops(labelledDrawing(150 + at, 10_000).nodes, inside.groundLayerId)))
    const looked: number[] = []
    const kept: LoopsKept = { found: new Map(), looking: (open) => looked.push(Object.keys(open.nodes).length) }
    const said = 'arranging does not straighten the 2 connectors that loop over themselves (1 in main, 1 in g1), and this drawing is too large or too crowded to look through whole for more: the check names those it finds and says what to do for each.'
    expect(loopsLeft(doc, null)).toBe(said)
    expect(loopsLeft(doc, null, kept)).toBe(said)
    expect(loopsLeft(doc, null, kept)).toBe(said)
    expect(loopsLeft(doc, 'g2', kept)).toBe(said)
    // By their shapes: the main diagram (4) and the first one inside (150) are opened once and then taken as they were kept, with what they counted.
    expect(looked).toEqual([4, 150, 151, 4, 151, 151])
  })
})

describe('a drawing that a person may well draw is checked whole', () => {
  it('1,500 shapes that stand apart with as many connectors: nothing to fix', () => {
    expect(checkReport(drawing(1500, 200, 1500)).findings).toEqual([])
  })

  it('1,000 shapes with 2,000 curved connectors: what the connectors share is said, and no stop', () => {
    const doc = drawing(1000, 200, 2000)
    for (const edge of Object.values(doc.edges)) edge.routing = 'curved'
    expect(kindsOf(doc)).toEqual(['shared'])
  })

  it('a Sankey of 2,000 bands: that it is crowded is said, and no stop', () => {
    expect(kindsOf(sankey(2000))).toEqual(['sankey-crowded'])
  })

  it('a Sankey of 200 bands beside 15,000 shapes: that it is crowded is said, and no stop', () => {
    expect(kindsOf(withShapesFarAway(sankey(200), 15_000))).toEqual(['sankey-crowded'])
  })
})

describe('a drawing of one kind of thing by the thousand is checked whole', () => {
  it('2,500 zones with one shape inside each: nothing to fix', () => {
    const doc = createDocument('Zones')
    for (let at = 0; at < 2500; at++) {
      const place = { layerId: doc.groundLayerId, x: (at % 100) * 500, z: Math.floor(at / 100) * 500 }
      doc.nodes[`z${at}`] = createNode({ ...place, id: `z${at}`, kind: 'zone', label: `Zone ${at}`, size: { width: 400, depth: 400, height: 4 } })
      doc.nodes[`s${at}`] = createNode({ ...place, id: `s${at}`, label: `s${at}` })
    }
    expect(checkReport(doc).findings).toEqual([])
  })

  it('1,000 connectors of which 399 cross themselves by their bend points: each of the 399 is said, and no stop', () => {
    const doc = drawing(1000, 400, 1000)
    Object.values(doc.edges).forEach((edge, at) => {
      if (at >= 400 || at % 300 === 299) return
      const [x, z] = [(at % 300) * 400, Math.floor(at / 300) * 400]
      edge.routing = 'straight'
      edge.waypoints = [
        { x: x + 290, z: z - 120 },
        { x: x + 290, z: z - 160 },
        { x: x + 110, z: z - 140 },
      ]
    })
    const found = checkReport(doc).findings
    expect(new Set(found.map((finding) => finding.kind))).toEqual(new Set(['loop']))
    expect(found.length).toBe(399)
  })

  it('200 shapes with labels of ten thousand letters: each label is said, and no stop', () => {
    const found = checkReport(labelledDrawing(200, 10_000)).findings
    expect(new Set(found.map((finding) => finding.kind))).toEqual(new Set(['tight-label']))
    expect(found.length).toBe(200)
  })
})

describe('a report opens each diagram once', () => {
  it('the view of a diagram inside a shape holds that diagram on objects of its own, no other diagram, and the rest of the document as it is', () => {
    const { doc } = createFromOps('Two', [
      { op: 'addShape', kind: 'roundedBox', label: 'Front', position: { x: 0, z: 0 } },
      { op: 'createSubDiagram', shape: 'Front', name: 'Inside Front' },
      { op: 'addShape', diagram: 'g1', kind: 'roundedBox', label: 'F one', position: { x: 0, z: 0 } },
    ])
    const view = opened(doc, 'g1')
    expect(view?.nodes).toEqual(doc.diagrams?.g1.nodes)
    expect(view?.nodes).not.toBe(doc.diagrams?.g1.nodes)
    expect(view?.diagrams).toBeUndefined()
    expect(view?.settings).toBe(doc.settings)
  })

  it('routes a diagram once: the names of its picture are told from the routes of the check', () => {
    // One connector for each shape: with more, two meet at a shape, and the check routes other sides to lead them apart.
    const doc = drawing(40, 200, 40)
    const before = searchSteps()
    exactRoutes(opened(doc, null) as ArchDocument)
    const once = searchSteps() - before
    expect(once).toBeGreaterThan(0)
    checkReport(doc)
    expect(searchSteps() - before - once).toBe(once)
  })
})
