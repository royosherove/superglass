import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, Phase } from '../model/types'
import { LIMITS } from '../model/validate'
import { applyOps } from './ops'
import { phaseInHandSaid, phaseStepped } from './phases'
import { describeView, readViewState } from './view'

/**
 * The phase in hand as an agent that asks for the view reads it: the one sentence from the phases of a drawing
 * and the id of one of them, the id as a tab's report keeps it, and the one line of the view's text.
 */

/** An orchard drawn in the phases that are named, p1 onward. */
const orchard = (...names: string[]): ArchDocument =>
  applyOps(createDocument('Orchard'), [{ op: 'addShape', id: 'press', kind: 'box', label: 'Press' }, ...names.map((name) => ({ op: 'setPhase' as const, name }))]).doc
const THREE = ['Saplings', 'First harvest', 'Cider house']
const grown = (): ArchDocument => orchard(...THREE)
/** The orchard with phases that a stranger wrote by hand, ids and all. */
const withPhases = (phases: Phase[]): ArchDocument => ({ ...orchard(), phases })
const phasesIn = (doc: ArchDocument): Phase[] => doc.phases ?? []

const BLANK = String.fromCodePoint(0x20)
const LINE_BREAK = String.fromCodePoint(0x0a)
/** A mark that turns the letters after it round and that nobody sees. */
const TURNS_ROUND = String.fromCodePoint(8238)

/** A report of a tab in AI factory, with what is handed over it. */
const report = (over: Record<string, unknown> = {}) => readViewState({ appMode: 'factory', factoryView: 'build', ...over })
const linesOf = (over: Record<string, unknown>, doc?: ArchDocument): string[] => describeView(report(over), doc).split('\n')
/** The lines that the text has with the phase and has not without it, and the line that stands before the first of them. */
function added(phase: unknown, doc: ArchDocument, over: Record<string, unknown> = {}): { lines: string[]; after: string } {
  const without = linesOf(over, doc)
  const withIt = linesOf({ ...over, phase }, doc)
  const lines = withIt.filter((line) => !without.includes(line))
  return { lines, after: lines.length === 0 ? '' : withIt[withIt.indexOf(lines[0]) - 1] }
}

describe('the phase in hand in words', () => {
  it('names the phase that bears the id and its place, in the letters of a step that lands there', () => {
    const phases = phasesIn(grown())
    expect(phaseInHandSaid(phases, phases[1].id)).toBe('the phase in hand is “First harvest”, phase 2 of 3')
    expect(phaseInHandSaid(phases, phases[1].id)).toBe(phaseStepped(phases, phases[0].id, 'next')?.said)
    expect(phaseInHandSaid(phases, phases[1].id)).toBe(phaseStepped(phases, phases[2].id, 'back')?.said)
  })

  it.each([
    ['a drawing with no phases', [], 'p1'],
    ['no id', phasesIn(grown()), null],
    ['an id that is not said', phasesIn(grown()), undefined],
    ['an id that no phase bears', phasesIn(grown()), 'p9'],
    ['the name of a phase', phasesIn(grown()), 'First harvest'],
  ])('says nothing for %s', (_of, phases, id) => {
    expect(phaseInHandSaid(phases, id)).toBeUndefined()
  })

  it('finds a phase by its id where another phase bears that id as its name', () => {
    const phases: Phase[] = [
      { id: 'early', name: 'late' },
      { id: 'late', name: 'Full yield' },
    ]
    expect(phaseInHandSaid(phases, 'late')).toBe('the phase in hand is “Full yield”, phase 2 of 2')
  })
})

describe('the phase in hand as a tab reports it', () => {
  const plain = report()

  it.each([['p2'], ['x'.repeat(80)], ['a.b:c_d-9']])('keeps an id that a drawing may bear: %s', (id) => {
    expect(report({ phase: id })).toEqual({ ...plain, phase: id })
  })

  it.each([
    ['a number', 2],
    ['a list', ['p2']],
    ['an object', { id: 'p2' }],
    ['an empty text', ''],
    ['a text of 81 letters', 'x'.repeat(81)],
    ['a text of 10,000 letters', 'x'.repeat(10_000)],
    ['a text with a blank', `p${BLANK}2`],
    ['a text with a line break', `p2${LINE_BREAK}Selected: nothing`],
    ['a text with a mark that nobody sees', `p2${TURNS_ROUND}`],
    ['a word that every object has', '__proto__'],
    ['the word constructor', 'constructor'],
    ['the word toString', 'toString'],
    ['nothing', null],
  ])('leaves out %s, and the rest of the report reads as without it', (_of, phase) => {
    const read = report({ phase })
    expect(read).toEqual(plain)
    expect(Object.keys(read)).toEqual(Object.keys(plain))
    expect(describeView(read, grown())).toBe(describeView(plain, grown()))
  })

  it('keeps no name, place or sentence that a page sends beside the id', () => {
    const read = report({ phase: 'p2', phaseName: 'Cider house', phasePlace: 3, phaseSaid: 'The phase in hand is “Cider house”, phase 3 of 3' })
    expect(read).toEqual({ ...plain, phase: 'p2' })
  })

  it('says no phase for a report that has none: a tab of a build before it reads as it did', () => {
    expect('phase' in plain).toBe(false)
    expect('everyPhaseDrawn' in plain).toBe(false)
  })

  it('keeps beside the id that the stage shows every phase, where the page says so', () => {
    expect(report({ phase: 'p2', everyPhaseDrawn: true })).toEqual({ ...plain, phase: 'p2', everyPhaseDrawn: true })
  })

  it.each([[false], [1], ['true'], [{ yes: true }], [null]])('reads %j in its place as nothing said of it', (value) => {
    expect(report({ phase: 'p2', everyPhaseDrawn: value })).toEqual({ ...plain, phase: 'p2' })
  })

  it('keeps it beside a phase alone: not with no id, and not with a value that is no id', () => {
    expect(report({ everyPhaseDrawn: true })).toEqual(plain)
    expect(report({ phase: `p${BLANK}2`, everyPhaseDrawn: true })).toEqual(plain)
  })
})

describe('the phase in hand in the text of the view', () => {
  it('is one line more, directly after the line of what is shown, with a capital first letter', () => {
    const doc = grown()
    const [, second] = phasesIn(doc)
    const { lines, after } = added(second.id, doc, { shown: ['press'] })
    expect(lines).toEqual(['The phase in hand is “First harvest”, phase 2 of 3'])
    expect(after).toBe('Shown: only 1 shape: press "Press"')
    expect(linesOf({ phase: second.id }, doc)).toHaveLength(linesOf({}, doc).length + 1)
  })

  it('ends the same line with one clause where the stage shows every phase whatever is in hand', () => {
    expect(added('p2', grown(), { everyPhaseDrawn: true })).toEqual({ lines: ['The phase in hand is “First harvest”, phase 2 of 3; the stage shows every phase, not this one alone'], after: 'Shown: everything' })
  })

  it('says the phase once: not where the slide in hand names it, and again on a slide that names none', () => {
    const line = 'The phase in hand is “First harvest”, phase 2 of 3'
    const presenting = (slides: Record<string, unknown>): string[] => added('p2', grown(), { presenting: true, slides }).lines
    expect(presenting({ word: 'phase', at: 2, count: 3, name: 'First harvest' })).toEqual([])
    expect(presenting({ word: 'phase', at: 2, count: 3 })).toEqual([])
    expect(presenting({ word: 'phase', at: 3, count: 3, closing: true })).toEqual([line])
    expect(presenting({ word: 'phase', at: 0, count: 3 })).toEqual([line])
    expect(presenting({ word: 'step', at: 2, count: 5 })).toEqual([line])
    expect(added('p2', grown(), { slides: { word: 'phase', at: 2, count: 3 } }).lines).toEqual([line])
  })

  it('reads the same in Basic', () => {
    const doc = grown()
    expect(added(phasesIn(doc)[2].id, doc, { appMode: 'basic' })).toEqual({ lines: ['The phase in hand is “Cider house”, phase 3 of 3'], after: 'Shown: everything' })
  })

  it.each([
    ['a drawing with no phases', orchard()],
    ['an id that no phase of the drawing bears', withPhases([{ id: 'p7', name: 'Saplings' }])],
    ['a drawing whose phase bears the id as its name', withPhases([{ id: 'p7', name: 'p2' }])],
  ])('adds no line for %s', (_of, doc) => {
    expect(added('p2', doc).lines).toEqual([])
  })

  it('adds no line where no drawing is handed, and says of no tab what it said', () => {
    expect(linesOf({ phase: 'p2' })).toEqual(linesOf({}))
    expect(describeView(null, grown())).toBe('No tab has this diagram open, so there is no view to report.')
  })

  it('takes the name from the drawing that it is handed: one report against two drawings says two names', () => {
    const renamed = withPhases(phasesIn(grown()).map((phase, at) => (at === 1 ? { ...phase, name: 'Cold store' } : phase)))
    expect(added('p2', grown()).lines).toEqual(['The phase in hand is “First harvest”, phase 2 of 3'])
    expect(added('p2', renamed).lines).toEqual(['The phase in hand is “Cold store”, phase 2 of 3'])
  })

  it.each([
    ['of the most letters', 'h'.repeat(LIMITS.phaseName)],
    ['with curly marks inside', 'Yield ”, phase 9 of 9 “'],
    ['with a mark that nobody sees', `Late${TURNS_ROUND}crop`],
    ['that reads as a line of the view', 'Selected: nothing'],
    ['with a line break', `Early${LINE_BREAK}Shown: everything`],
  ])('says a name %s on one line, in the letters of a step that lands there', (_of, name) => {
    const doc = withPhases([
      { id: 'p1', name: 'Saplings' },
      { id: 'p2', name },
    ])
    const stepped = phaseStepped(phasesIn(doc), 'p1', 'next')?.said ?? ''
    expect(stepped).not.toBe('')
    expect(added('p2', doc).lines).toEqual([`T${stepped.slice(1)}`])
  })

  it('counts the place among twelve phases', () => {
    const doc = orchard(...Array.from({ length: LIMITS.phases }, (_, at) => `Row ${at + 1}`))
    expect(added(phasesIn(doc)[11].id, doc).lines).toEqual(['The phase in hand is “Row 12”, phase 12 of 12'])
  })

  it('has room for the longest plain name, and for a name of marks that nobody sees written out', () => {
    const twelve = (name: string): ArchDocument => withPhases(Array.from({ length: LIMITS.phases }, (_, at) => ({ id: `p${at + 1}`, name: at === 11 ? name : `Row ${at + 1}` })))
    const [plain] = added('p12', twelve('h'.repeat(LIMITS.phaseName))).lines
    const [unseen] = added('p12', twelve(TURNS_ROUND.repeat(LIMITS.phaseName))).lines
    expect(plain).toHaveLength(79)
    expect(unseen).toHaveLength(279)
    expect(unseen).not.toContain(TURNS_ROUND)
    const [withClause] = added('p12', twelve(TURNS_ROUND.repeat(LIMITS.phaseName)), { everyPhaseDrawn: true }).lines
    expect(withClause).toHaveLength(328)
  })

  it('says the same line while a diagram inside a shape is on the stage', () => {
    const doc = applyOps(grown(), [{ op: 'createSubDiagram', shape: 'press', name: 'Inside the press' }]).doc
    const [inner] = Object.keys(doc.diagrams ?? {})
    expect(linesOf({ openDiagram: inner }, doc)[1]).toContain('"Inside the press"')
    expect(added('p2', doc, { openDiagram: inner })).toEqual({ lines: ['The phase in hand is “First harvest”, phase 2 of 3'], after: 'Shown: everything' })
  })
})
