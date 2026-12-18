import { describe, expect, it } from 'vitest'
import { searchSteps } from '../geometry/path'
import { exactRoutes } from '../geometry/routing'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { checkDiagram, checkDocument, checkReport, describeCheck } from './check'
import { CHECK_STEPS_AT_MOST, checkSteps, findingSteps, labelSteps, LETTERS_OF_A_USUAL_FINDING, routeSteps, STEPS_OF_A_BEND_POINT, STEPS_OF_A_FINDING, STEPS_OF_A_LEG_AT_A_SHAPE, STEPS_OF_A_LETTER, STEPS_OF_A_LETTER_SAID, STEPS_OF_A_SEARCH_STEP, STEPS_OF_TWO_BEND_POINTS, STEPS_OF_TWO_CONNECTORS, STEPS_OF_TWO_LEGS, TOO_LARGE } from './checkBound'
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

/** `drawing` with a label of so many letters on each of its shapes. */
function labelledDrawing(shapes: number, letters: number): ArchDocument {
  const doc = drawing(shapes, 200)
  for (const node of Object.values(doc.nodes)) node.label = 'word '.repeat(letters / 5)
  return doc
}

const kindsOf = (doc: ArchDocument, steps = checkSteps()): string[] => [...new Set(checkReport(doc, {}, steps).findings.map((finding) => finding.kind))]

const pairs = (count: number): number => (count * (count - 1)) / 2

/** The steps of the labels of the first so many shapes of `drawing`. */
const labels = (shapes: number): number => Array.from({ length: shapes }, (_, at) => labelSteps(`s${at}`)).reduce((sum, steps) => sum + steps, 0)

const STOPPED = { kind: 'too-large', message: TOO_LARGE, shapes: [], connectors: [] }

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
    expect(checkReport(drawing(shapes, 200, connectors), {}, some).findings.filter((finding) => finding.kind === 'too-large')).toEqual([])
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

  it('a bend point counts in the route of its connector, and every two of them where the connector is asked whether it loops', () => {
    const [plain, bent] = [checkSteps(), checkSteps()]
    checkReport(drawing(2, 400, 1), {}, plain)
    checkReport(bentDrawing(2, 400, 1, 12), {}, bent)
    expect(bent.taken - plain.taken).toBeGreaterThanOrEqual(12 * STEPS_OF_A_BEND_POINT + 12 * 12 * STEPS_OF_TWO_BEND_POINTS)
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
    expect(said[0]).toContain('1 drawing is too large to check whole')
    expect(said[1]).toBe(`- ${TOO_LARGE}`)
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

  it('connectors of many bend points: the check stops while it counts their routes, before one is worked out', () => {
    const steps = checkSteps()
    expect(checkReport(bentDrawing(60, 300, 300, 200), {}, steps).findings).toEqual([STOPPED])
    expect(steps.taken).toBeLessThanOrEqual(CHECK_STEPS_AT_MOST + routeSteps(60, 300) + 200 * STEPS_OF_A_BEND_POINT)
  })

  it('connectors with labels of ten thousand letters that share a line: the list of findings stays within a bound of letters', () => {
    const doc = drawing(40, 200, 400)
    for (const edge of Object.values(doc.edges)) edge.label = 'word '.repeat(2000)
    const found = checkReport(doc).findings
    expect(found[0]).toEqual(STOPPED)
    expect(found.reduce((letters, finding) => letters + finding.message.length, 0)).toBeLessThan(CHECK_STEPS_AT_MOST / STEPS_OF_A_LETTER_SAID + (CHECK_STEPS_AT_MOST / STEPS_OF_A_FINDING) * LETTERS_OF_A_USUAL_FINDING)
  })

  it('labels of ten thousand letters: the check stops among them', () => {
    const found = checkReport(labelledDrawing(200, 10_000)).findings
    expect(found[0]).toEqual(STOPPED)
    expect(found.length).toBeLessThan(200)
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
    const { doc: sankey } = createFromOps('Sankey', [{ op: 'setSankey', links: Array.from({ length: 300 }, (_, at) => ({ from: `in ${at}`, to: `mid ${at % 3}`, value: 1 + (at % 9) })) }])
    expect(kindsOf(sankey)).toEqual(['sankey-crowded'])
    expect(kindsOf(sankey, checkSteps(0))).toEqual(['too-large', 'sankey-crowded'])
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
    expect(describeCheck(report)).toContain('Not checked: g1 "Inside Front".\n')
    const inside = checkReport(doc, { diagram: 'g1' }, checkSteps(0))
    expect(inside.findings).toEqual([{ ...STOPPED, diagram: 'g1' }])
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
    const { doc } = createFromOps('Sankey', [{ op: 'setSankey', links: Array.from({ length: 2000 }, (_, at) => ({ from: `in ${at}`, to: `mid ${at % 3}`, value: 1 + (at % 9) })) }])
    expect(kindsOf(doc)).toEqual(['sankey-crowded'])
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
    const doc = drawing(40, 200, 80)
    const before = searchSteps()
    exactRoutes(opened(doc, null) as ArchDocument)
    const once = searchSteps() - before
    expect(once).toBeGreaterThan(0)
    checkReport(doc)
    expect(searchSteps() - before - once).toBe(once)
  })
})
