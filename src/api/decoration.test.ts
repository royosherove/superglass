import { describe, expect, it } from 'vitest'
import { resolveEdgeFactory, resolveNodeFactory } from '../model/factory'
import { madeToSayWork } from '../model/testing/madeToSayWork'
import type { ArchDocument, DiagramContent, NodeItem } from '../model/types'
import { loadSample, SAMPLES } from '../samples'
import { factoryReport, runScenario } from './factory'
import type { FactoryReport } from './factory'
import { applyOps, createFromOps } from './ops'

const SIGN_ART = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 60'><rect x='2' y='2' width='236' height='56' rx='6' fill='#0b1020'/><rect x='12' y='22' width='216' height='16' fill='#35f0c0'/></svg>"
/** A title sign: a picture of one's own, no concept, at the top left of everything (first in reading order). */
const SIGN = { op: 'addShape', id: 'title', label: 'TITLE SIGN', artSvg: SIGN_ART, position: { x: -300, z: -300 } }
const SIGN_LINE = 'Take no part: title "TITLE SIGN"'
const NOW = '2026-11-26T18:00:00.000Z'

/** An architecture drawing in which nothing starts work: the first shape in reading order stands in as the start. */
const NO_START = [
  { op: 'addShape', concept: 'gateway', label: 'Gateway', id: 'gw', position: { x: 0, z: 0 } },
  { op: 'addShape', concept: 'service', label: 'Orders', id: 'orders', position: { x: 300, z: 0 } },
  { op: 'addShape', concept: 'database', label: 'Orders DB', id: 'db', position: { x: 600, z: 0 } },
  { op: 'connect', from: 'gw', to: 'orders' },
  { op: 'connect', from: 'orders', to: 'db' },
]
/** A drawing with a start of its own: a schedule hands work to an agent, which keeps it in a store. */
const WITH_TRIGGER = [
  { op: 'addShape', concept: 'schedule', label: 'Nightly', id: 'gw', position: { x: 0, z: 0 } },
  { op: 'addShape', concept: 'claude-code', label: 'Agent', id: 'orders', position: { x: 300, z: 0 } },
  { op: 'addShape', concept: 'database', label: 'Ledger', id: 'db', position: { x: 600, z: 0 } },
  { op: 'connect', from: 'gw', to: 'orders' },
  { op: 'connect', from: 'orders', to: 'db' },
]
const DRAWINGS: Array<[string, unknown[]]> = [
  ['a drawing in which nothing starts work', NO_START],
  ['a drawing with a trigger', WITH_TRIGGER],
]
/** A plain box in the sign's place: drawn to mean a thing. */
const BOX = { op: 'addShape', id: 'title', label: 'TITLE SIGN', kind: 'box', position: SIGN.position }
/** The sign with an arrow to the drawing's first shape: a callout. */
const ARROW = { op: 'connect', id: 'arrow', from: 'title', to: 'gw' }

const drawn = (ops: unknown[]): ArchDocument => createFromOps('Drawing', ops).doc
/** A finding as its code and the shape it is about. */
const found = (problem: FactoryReport['problems'][number]): string => `${problem.code} ${'node' in problem.at ? problem.at.node : ''}`
/** What an agent reads of a drawing in a run: each shape's role and numbers, where work starts, what is left to fix, a working day's figures. */
function inARun(doc: ArchDocument) {
  const report = factoryReport(doc)
  return {
    shapes: report.shapes.map(({ id, role, every, takes }) => ({ id, role, every, takes })),
    entries: report.entries,
    problems: report.problems.map((problem) => `${found(problem)}: ${problem.say}`),
    day: runScenario(doc, { scenario: 'A working day' }, NOW).headline,
  }
}
const withoutLine = (text: string, line: string): string => text.split('\n').filter((said) => said.trim() !== line).join('\n')
const roleOf = (report: FactoryReport, id: string) => report.shapes.find((shape) => shape.id === id)?.role

describe.each(DRAWINGS)('a picture of one\'s own with no concept takes no part in a run: on %s', (_, drawing) => {
  const before = drawn(drawing)

  it.each([
    ['with no connector', [SIGN]],
    ['with an arrow to the first shape', [SIGN, ARROW]],
  ])('%s, every role, start, finding and figure is the drawing\'s without it', (_, sign) => {
    const after = drawn([...drawing, ...sign])
    expect(inARun(after)).toEqual(inARun(before))
    expect(factoryReport(after).apart).toEqual([{ id: 'title', label: 'TITLE SIGN' }])
  })

  it('the report an agent reads is the drawing\'s with one line more', () => {
    const text = factoryReport(drawn([...drawing, SIGN])).text
    expect(text).toContain(`  ${SIGN_LINE}`)
    expect(withoutLine(text, SIGN_LINE)).toBe(factoryReport(before).text)
  })

  it('a connector at it is a relation, and what it points at still sends its own work', () => {
    const report = factoryReport(drawn([...drawing, SIGN, ARROW]))
    expect(report.connectors.find((connector) => connector.edge === 'arrow')).toMatchObject({ role: 'link', is: 'relation', set: false })
    expect(roleOf(report, 'gw')).toBe('source')
  })

  it.each([
    ['a role', { factory: { role: 'work' } }],
    ['a concept', { concept: 'queue' }],
  ])('it is told to take part by %s, connected or not', (_, told) => {
    for (const arrow of [[], [ARROW]]) {
      const report = factoryReport(drawn([...drawing, SIGN, ...arrow, { op: 'updateShape', shape: 'title', ...told }]))
      expect(report.apart).toEqual([])
      expect(report.shapes.map((shape) => shape.id)).toContain('title')
    }
  })
})

describe('a picture that is told', () => {
  const told = (...more: object[]) => factoryReport(drawn([...WITH_TRIGGER, SIGN, ARROW, ...more]))

  it('works by the role "work", waits by the concept of a queue, and takes no part again by "none"', () => {
    const work = { op: 'updateShape', shape: 'title', factory: { role: 'work' } }
    const queue = { op: 'updateShape', shape: 'title', concept: 'queue' }
    const unjoined = (say: object) => roleOf(factoryReport(drawn([...WITH_TRIGGER, SIGN, say])), 'title')
    expect([unjoined(work), unjoined(queue)]).toEqual(['work', 'wait'])
    // With an arrow that leaves it, and none that comes in, it is what it is where the arrow is drawn last: a start.
    for (const say of [work, queue]) {
      expect(roleOf(told(say), 'title')).toBe('source')
      expect(roleOf(factoryReport(drawn([...WITH_TRIGGER, SIGN, say, ARROW])), 'title')).toBe('source')
    }
    expect(told(work, { op: 'updateShape', shape: 'title', factory: { role: 'none' } }).apart).toEqual([{ id: 'title', label: 'TITLE SIGN' }])
  })

  it('is another factory than the picture that is not: a run kept before does not pass for a run of it', () => {
    expect(told({ op: 'updateShape', shape: 'title', factory: { role: 'work' } }).basis).not.toBe(told().basis)
  })
})

describe('the arrow of a picture that is told', () => {
  const WORK = { op: 'updateShape', shape: 'title', factory: { role: 'work' } }
  const arrowIs = (doc: ArchDocument) => resolveEdgeFactory(doc, doc.edges.arrow).role
  // A role alone says nothing of work: with a kind of work of its own the report lists what it finds.
  const findings = (doc: ArchDocument) => factoryReport(madeToSayWork(doc)).problems.map(found)

  it('drawn after the picture was told, it is a hand-off at once and the work goes on from the picture', () => {
    const doc = drawn([...NO_START, SIGN, WORK, ARROW])
    expect(arrowIs(doc)).toBe('flow')
    expect(findings(doc)).toEqual(['noSource title'])
  })

  it('drawn before the picture was told, it carries work from then on, as one that is drawn after', () => {
    const toldLater = drawn([...NO_START, SIGN, ARROW, WORK])
    expect(arrowIs(toldLater)).toBe('flow')
    expect(inARun(madeToSayWork(toldLater))).toEqual(inARun(madeToSayWork(drawn([...NO_START, SIGN, WORK, ARROW]))))
  })

  it('with dots that somebody chose, it stays a relation until it is said to be a hand-off', () => {
    const toldLater = [...NO_START, SIGN, { ...ARROW, style: { dash: 'dotted' } }, WORK]
    const stays = drawn(toldLater)
    expect(arrowIs(stays)).toBe('link')
    expect(findings(stays)).toEqual(['noSource title', 'unreached gw'])

    const handed = drawn([...toldLater, { op: 'updateConnector', connector: 'arrow', factory: { role: 'hand-off' } }])
    expect(inARun(madeToSayWork(handed))).toEqual(inARun(madeToSayWork(drawn([...NO_START, SIGN, WORK, ARROW]))))
  })

  it('at a picture that takes no part it is stored as a relation is drawn, and with the head the call sends', () => {
    const plain = drawn([...NO_START, SIGN, ARROW]).edges.arrow
    expect(plain.style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
    expect(plain.flow?.enabled).toBe(false)

    const pointing = drawn([...NO_START, SIGN, { ...ARROW, style: { arrowEnd: 'arrow' } }]).edges.arrow
    expect(pointing.style).toMatchObject({ dash: 'dotted', arrowEnd: 'arrow' })
  })
})

describe('what stays as it was', () => {
  it('a plain box in the sign\'s place still stands in as the start', () => {
    const report = factoryReport(drawn([...NO_START, BOX]))
    expect(roleOf(report, 'title')).toBe('source')
    expect(roleOf(report, 'gw')).toBe('work')
  })

  it('a text in the sign\'s place takes no part', () => {
    const report = factoryReport(drawn([...NO_START, { ...BOX, kind: 'text' }]))
    expect(report.apart).toEqual([{ id: 'title', label: 'TITLE SIGN' }])
  })
})

/** Every diagram of every example, the diagrams inside shapes too. */
function everyDiagram(): Array<{ sample: string; content: DiagramContent }> {
  return SAMPLES.flatMap(({ id }) => {
    const doc = loadSample(id)
    return doc ? [doc, ...Object.values(doc.diagrams ?? {})].map((content) => ({ sample: id, content })) : []
  })
}
const isOwnPicture = (node: NodeItem): boolean => node.kind === 'art' && !node.concept

describe('no stored drawing changes its run in silence: the examples', () => {
  const diagrams = everyDiagram()

  it('the pictures of one\'s own with no stored role are the eight of art-test, and each takes no part', () => {
    const turned = diagrams.flatMap(({ sample, content }) =>
      Object.values(content.nodes)
        .filter((node) => isOwnPicture(node) && node.factory?.role === undefined)
        .map((node) => `${sample} ${node.id} ${resolveNodeFactory(content, node).role}`),
    )
    expect(turned).toEqual([
      'art-test n_robot none',
      'art-test n_big_robot none',
      'art-test n_small_robot none',
      'art-test n_wide_robot none',
      'art-test n_blue_robot none',
      'art-test n_lifted_robot none',
      'art-test n_inside_robot_head none',
      'art-test n_inside_robot_arm none',
    ])
  })

  it('a shape the theme draws from a concept is what its concept is, whatever draws it', () => {
    const themed = diagrams.flatMap(({ content }) => Object.values(content.nodes).filter((node) => node.kind === 'art' && node.concept).map((node) => ({ content, node })))
    expect(themed.length).toBeGreaterThan(0)
    for (const { content, node } of themed) {
      expect(resolveNodeFactory(content, node), node.id).toEqual(resolveNodeFactory(content, { ...node, kind: 'roundedBox' }))
    }
  })

  it('art-test: the six of the main diagram stand under "Take no part", their connectors are relations, and the plain box alone is left in a run', () => {
    const report = factoryReport(loadSample('art-test')!)
    expect(report.apart.map((shape) => shape.label)).toEqual(['Robot', 'Big robot', 'Small and turned', 'Stretched and turned', 'Blue robot', 'Lifted and turned'])
    expect(report.connectors.map((connector) => connector.is)).toEqual(Array.from({ length: 7 }, () => 'relation'))
    // The diagram inside "Big robot" (the battery, the head, the arm) is in no run: no work gets into a shape that takes no part.
    expect(report.shapes.map((shape) => shape.id)).toEqual(['n_plain'])
    // Nothing in it says how work runs: the report lists that only once the drawing has a kind of work of its own.
    expect(report.problems).toEqual([])
    expect(factoryReport(madeToSayWork(loadSample('art-test')!)).problems.map(found)).toEqual(['noSource n_plain'])
  })

  it('art-test: a role on each of the six brings its stored connectors back as the hand-offs they were', () => {
    const six = ['n_robot', 'n_big_robot', 'n_small_robot', 'n_wide_robot', 'n_blue_robot', 'n_lifted_robot']
    const told = applyOps(loadSample('art-test')!, six.map((shape) => ({ op: 'updateShape', shape, factory: { role: 'work' } }))).doc
    const report = factoryReport(told)
    // Work gets into "Big robot" again, so the two pictures inside it are listed now; their two connectors are relations.
    expect(report.apart.map((shape) => shape.label)).toEqual(['Head', 'Arm, upside down'])
    expect(report.connectors.map((connector) => connector.role).sort()).toEqual([...Array.from({ length: 7 }, () => 'flow'), 'link', 'link'])
  })
})
