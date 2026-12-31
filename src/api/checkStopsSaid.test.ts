import { describe, expect, it } from 'vitest'
import type { ArchDocument } from '../model/types'
import { checkReport, checkContent, describeCheck, LAYOUT_NOT_CHECKED, loopsLeft } from './check'
import type { Finding } from './check'
import { checkSteps, PICTURE_OF_A_PART, TOO_LARGE } from './checkBound'
import { curesOfLayout } from './layoutCures'
import { fixingSteps } from './fixOperation'
import { applyOps, createFromOps } from './ops'

/**
 * What a check that stops at its bound says: what it had looked for to the end, what not, and one next step.
 * The rows end a small drawing at bounds of their own; none reads a clock.
 */

type Raw = Record<string, unknown>
const box = (id: string, x: number, z: number, more: Raw = {}): Raw => ({ op: 'addShape', id, label: id, kind: 'roundedBox', position: { x, z }, ...more })
const join = (id: string, from: string, to: string, more: Raw = {}): Raw => ({ op: 'connect', id, from, to, routing: 'straight', ...more })
const made = (...ops: Raw[]): ArchDocument => createFromOps('Bakery', ops as never).doc

/** One fault of each sort that a stop may come before. */
const faulty = (): ArchDocument =>
  made(
    box('oven', 0, 0),
    box('mixer', 20, 20),
    { op: 'addShape', id: 'yard', label: 'Yard', kind: 'zone', position: { x: 0, z: 2000 }, size: { width: 300, depth: 300 } },
    box('shelf', 800, 0, { label: 'flour '.repeat(60) }),
    box('mill', 0, 600),
    box('sieve', 400, 600),
    box('scale', 800, 600),
    join('flour', 'mill', 'scale'),
    box('till', 0, 1000),
    box('door', 1600, 1000),
    box('bench', 400, 1000, { size: { width: 40, depth: 40, height: 20 } }),
    box('hook', 1200, 1000, { size: { width: 40, depth: 40, height: 20 } }),
    join('sale', 'till', 'door'),
    join('apron', 'bench', 'hook'),
    box('sign', 1200, 0, { style: { fill: '#ffffff', textColor: '#ffffff' } }),
    { op: 'setSettings', shapeTheme: 'tiles' },
    ...[0, 100].map((z) => ({ op: 'addShape', id: `rack${z}`, label: `Rack ${z}`, concept: 'service', position: { x: 2000, z }, size: { width: 96, depth: 96, height: 14 } })),
  )

/** What the sentence says was looked for to the end, by a kind of finding that this drawing has of it. */
const KINDS: ReadonlyArray<[said: string, kind: Finding['kind']]> = [
  ['shapes that overlap', 'overlap'],
  ['empty zones', 'empty-zone'],
  ['labels that do not fit their shapes', 'tight-label'],
  ['names that a shape covers', 'name-covered'],
  ['connectors through shapes', 'through'],
  ['connectors along one line', 'shared'],
  ['names that cannot be read', 'name-unread'],
]

const endedAt = (doc: ArchDocument, bound: number, diagram?: string): Finding[] => checkReport(doc, diagram === undefined ? {} : { diagram }, checkSteps(bound)).findings
const listAfter = (words: string, sentence: string): string => new RegExp(`${words}: ([^.]*)\\.`).exec(sentence)?.[1] ?? ''

/** Two shapes on each other and one apart, in the main diagram or inside a shape. */
const overlapping = (more: Raw = {}): Raw[] => [box('plates', 0, 0, more), box('cups', 20, 20, more), box('spoons', 600, 0, more)]

describe('the finding of a check that stopped', () => {
  it('names a kind as looked for to the end only where every finding of that kind is in the list, wherever the bound falls', () => {
    const doc = faulty()
    const steps = checkSteps()
    const whole = checkReport(doc, {}, steps).findings
    const all = (findings: readonly Finding[], kind: Finding['kind']): number => findings.filter((one) => one.kind === kind).length
    expect(KINDS.map(([, kind]) => all(whole, kind) > 0)).toEqual(KINDS.map(() => true))
    const lists = new Set<string>()
    for (let bound = 0; bound < steps.taken; bound += Math.ceil(steps.taken / 400)) {
      const [stop, ...found] = endedAt(doc, bound)
      expect(stop.kind).toBe('too-large')
      expect(stop.message.startsWith(TOO_LARGE)).toBe(true)
      const [done, open] = [listAfter('Looked for to the end', stop.message), listAfter('Not to the end', stop.message)]
      lists.add(done)
      for (const [said, kind] of KINDS) {
        if (done.includes(said)) expect(all(found, kind), `${kind} at ${bound}`).toBe(all(whole, kind))
        else if (done !== '') expect(open).toContain(said)
      }
    }
    // Every place that it may stop at was met: among the shapes, and after each kind.
    expect(lists.size).toBeGreaterThanOrEqual(6)
  })

  it('says that nothing was looked for to the end where it stopped among the shapes', () => {
    expect(endedAt(faulty(), 0)[0].message).toContain(' Nothing was looked for to the end. ')
  })

  it('says whether anything was found until then', () => {
    expect(endedAt(made(box('oven', 0, 0), box('till', 600, 0)), 0).map(({ message }) => message)).toEqual([expect.stringContaining(' Nothing was found until then. ')])
    expect(endedAt(made(...overlapping()), 5_010)[0].message).toContain(' What follows was found until then. ')
  })

  it('has the layout as the next step where shapes of that diagram overlap, with the diagram where it is inside a shape, and the layout clears them', () => {
    const doc = made(box('cupboard', 0, 0), { op: 'createSubDiagram', shape: 'cupboard', name: 'Inside' }, ...overlapping({ diagram: 'g1' }))
    expect(endedAt(made(...overlapping()), 5_010)[0].message).toMatch(/ Next: arrange the shapes with \{ "op": "layout" \}, then check again\.$/)
    const [stop, ...found] = endedAt(doc, 5_010, 'g1')
    expect(found.map(({ kind }) => kind)).toEqual(['overlap'])
    const sent = /with (\{.*\}), then check again\.$/.exec(stop.message)?.[1] ?? ''
    expect(JSON.parse(sent)).toEqual({ op: 'layout', diagram: 'g1' })
    expect(checkReport(applyOps(doc, [JSON.parse(sent)]).doc).findings).toEqual([])
  })

  it('has the check of that diagram alone where those before it took most of the steps, and that check goes further', () => {
    const doc = made(...Array.from({ length: 6 }, (_, at) => box(`jar${at}`, at * 400, 0)), join('lid', 'jar0', 'jar1'), join('rim', 'jar1', 'jar2'), { op: 'createSubDiagram', shape: 'jar0', name: 'Inside' }, box('jam', 0, 0, { diagram: 'g1' }), box('honey', 600, 0, { diagram: 'g1' }))
    const main = checkSteps()
    checkReport(doc, { diagram: 'main' }, main)
    const [stop] = endedAt(doc, main.taken)
    expect(stop).toMatchObject({ kind: 'too-large', diagram: 'g1' })
    expect(stop.message).toMatch(/ Next: check "g1" alone\.$/)
    expect(endedAt(doc, main.taken, 'g1')).toEqual([])
  })

  it('has a picture of a part else', () => {
    expect(endedAt(made(box('oven', 0, 0), box('till', 600, 0)), 0)[0].message.endsWith(` Next: ${PICTURE_OF_A_PART}.`)).toBe(true)
  })

  it('counts as a drawing that was not checked whole, and the diagrams after it are to be checked alone', () => {
    const doc = made(box('oven', 0, 0), box('till', 600, 0), { op: 'createSubDiagram', shape: 'oven', name: 'Inside' }, box('tray', 0, 0, { diagram: 'g1' }))
    const said = describeCheck(checkReport(doc, {}, checkSteps(0))).split('\n')
    expect(said[0]).toBe('1 thing to look at: 1 drawing was not checked whole.')
    expect(said).toContain('Not checked: g1 "Inside". Check each of them alone.')
  })
})

describe('a layout of a drawing that no check looks through', () => {
  const stopped = (doc: ArchDocument): Finding[] => [endedAt(doc, 5_010)[0], ...checkContent(doc, doc, null)]
  const shapes = (doc: ArchDocument): ReadonlySet<string> => new Set(Object.keys(doc.nodes))

  it('does not count the bound among what the arrangement leaves, and keeps the rest', () => {
    const doc = made(...overlapping())
    expect(curesOfLayout(doc, null, stopped(doc), shapes(doc), fixingSteps()).left.map(({ finding }) => finding.kind)).toEqual(['overlap'])
  })

  it('makes no cure and calls nothing fixable, since a fix stops at its bound there too', () => {
    const doc = made(box('mill', 0, 0), box('sieve', 400, 0), box('scale', 800, 0), join('flour', 'mill', 'scale'))
    const found = checkContent(doc, doc, null)
    expect(curesOfLayout(doc, null, found, shapes(doc), fixingSteps()).operations).not.toEqual([])
    expect(curesOfLayout(doc, null, stopped(doc), shapes(doc), fixingSteps())).toMatchObject({ operations: [], fixable: 0, left: [{ finding: { kind: 'through' }, why: 'bound' }] })
  })

  it('is told of in one sentence that names no check', () => {
    expect(LAYOUT_NOT_CHECKED).toContain(PICTURE_OF_A_PART)
    expect(LAYOUT_NOT_CHECKED).not.toMatch(/check_diagram|the check names/)
    expect(loopsLeft(made(...overlapping()), null)).toBeNull()
  })
})
