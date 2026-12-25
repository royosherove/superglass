import { describe, expect, it } from 'vitest'
import { describeChanges } from '../api/diff'
import { homeLoopsOf } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { after, asRead, idOf, ticketLine, withRecords, withSteps } from './testing'
import { whatChanged } from './whatChanged'

/**
 * `whatChanged` stands beside `describeChanges` of ../api/diff.ts and not in it. The price is two comparisons
 * that must agree on WHETHER something changed: both are fed the same pairs here, and neither may see a change
 * the other does not.
 */

const base = ticketLine()
const wrapped = after(base, [{ op: 'createSubDiagram', shape: 'CI', name: 'Inside CI' }, { op: 'addShape', kind: 'box', label: 'Lint', diagram: 'g1' }])
const decided = after(base, [{ op: 'setDecision', title: 'A person reviews every merge', shapes: ['Reviewer'] }])
const twice = after(decided, [{ op: 'setDecision', title: 'Nothing is merged while CI is red', shapes: ['CI', 'Reviewer'] }])
const looped = after(base, [{ op: 'addLoop', home: 'Coding agent', end: 'CI' }])
const loopedInside = after(wrapped, [{ op: 'addShape', kind: 'box', label: 'Format', diagram: 'g1' }])
const turn = (change: object): ArchDocument => after(looped, [{ op: 'updateLoop', loop: 'h1', ...change }])
const dark = after(wrapped, [{ op: 'setSettings', palette: 'dark' }])

/** The drawing with a word typed into its file under a name of the style of a connector, as it is written. */
function typed(doc: ArchDocument, connector: string, name: 'animate' | 'textPlate', word: string): ArchDocument {
  const file = JSON.parse(serializeDocument(doc)) as { edges: Record<string, { style: Record<string, unknown> }> }
  file.edges[idOf(doc, connector)].style[name] = word
  return parseDocument(file).doc
}
/** The drawing with a word typed into its file where the style of a connector says how its line moves: a file may say any short plain word. */
const moving = (doc: ArchDocument, connector: string, word: string): ArchDocument => typed(doc, connector, 'animate', word)

/** The drawing in memory with a colour laid on a connector as it is written, in either case of its letters. */
function coloured(doc: ArchDocument, connector: string, colour: string): ArchDocument {
  const copy = structuredClone(doc)
  copy.edges[idOf(doc, connector)].style.color = colour
  return copy
}

/** Fifty-six pairs: what an agent or a file does to a drawing, one sort each, and ten that change nothing. */
const PAIRS: ReadonlyArray<readonly [what: string, before: ArchDocument, now: ArchDocument, changes: boolean]> = [
  ['the same file read again', base, asRead(base), false],
  ['a decision given the title it has', decided, after(decided, [{ op: 'setDecision', decision: 'D1', title: 'A person reviews every merge' }]), false],
  ['a shape given the name it has', base, after(base, [{ op: 'updateShape', shape: 'CI', label: 'CI' }]), false],
  ['a layer shown that is shown', base, after(base, [{ op: 'updateLayer', layer: base.layers[0].name, visible: true }]), false],
  ['a connector given the words it has', base, after(base, [{ op: 'updateConnector', connector: 'green', label: 'green' }]), false],
  ['a shape renamed', base, after(base, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }]), true],
  ['a shape moved', base, after(base, [{ op: 'updateShape', shape: 'CI', position: { x: 900, z: 400 } }]), true],
  ['a shape resized', base, after(base, [{ op: 'updateShape', shape: 'CI', size: { width: 300 } }]), true],
  ['a shape restyled', base, after(base, [{ op: 'updateShape', shape: 'CI', style: { fill: '#112233' } }]), true],
  ['a shape’s run properties', base, after(base, [{ op: 'updateShape', shape: 'CI', factory: { workers: 4 } }]), true],
  ['a shape added', base, after(base, [{ op: 'addShape', kind: 'box', label: 'Deploy' }]), true],
  ['a shape removed', base, after(base, [{ op: 'removeShape', shapes: ['Ticket'] }]), true],
  ['a shape sent to a new layer', base, after(base, [{ op: 'addLayer', name: 'People' }, { op: 'moveToLayer', shapes: ['Reviewer'], layer: 'People' }]), true],
  ['a connector added', base, after(base, [{ op: 'connect', from: 'Merged', to: 'Ticket' }]), true],
  ['a connector rerouted', base, after(base, [{ op: 'updateConnector', connector: 'green', routing: 'straight' }]), true],
  ['a connector’s movement set', base, moving(base, 'green', 'march'), true],
  ['a connector’s movement written in capitals', moving(base, 'green', 'march'), moving(base, 'green', 'MARCH'), true],
  ['a connector’s movement written in small letters again', moving(base, 'green', 'MARCH'), moving(base, 'green', 'march'), true],
  ['a connector’s movement in capitals taken off', moving(base, 'green', 'MARCH'), base, true],
  ['a connector’s colour written in capitals', coloured(base, 'green', '#3355aa'), coloured(base, 'green', '#3355AA'), false],
  ['a connector’s text plate taken away', base, typed(base, 'green', 'textPlate', 'none'), true],
  ['a connector’s word for its text plate written with a capital', typed(base, 'green', 'textPlate', 'none'), typed(base, 'green', 'textPlate', 'None'), true],
  ['a connector’s word for its text plate written in small letters again', typed(base, 'green', 'textPlate', 'None'), typed(base, 'green', 'textPlate', 'none'), true],
  ['a connector’s word for its text plate with a capital taken off', typed(base, 'green', 'textPlate', 'None'), base, true],
  ['a connector’s run properties', base, after(base, [{ op: 'updateConnector', connector: 'green', factory: { on: 'failed' } }]), true],
  ['a layer hidden', base, after(base, [{ op: 'updateLayer', layer: base.layers[0].name, visible: false }]), true],
  ['the shape theme switched', base, after(base, [{ op: 'setSettings', shapeTheme: 'classic' }]), true],
  ['a step reworded', base, withSteps(base, (steps) => steps.map((step, at) => (at === 0 ? { ...step, say: 'Picked up.' } : step))), true],
  ['a what-if added', base, after(base, [{ op: 'setScenario', scenario: 'Ticket to merge', addWhatIf: { name: 'Two reviewers', changes: [{ shape: 'Reviewer', set: { workers: 2 } }] } }]), true],
  ['a shape of a diagram inside renamed', wrapped, after(wrapped, [{ op: 'updateShape', shape: 'Lint', diagram: 'g1', label: 'Linter' }]), true],
  ['a decision recorded', base, decided, true],
  ['a decision’s state changed', decided, after(decided, [{ op: 'setDecision', decision: 'D1', state: 'proposed' }]), true],
  ['a decision removed', decided, after(decided, [{ op: 'removeDecision', decision: 'D1' }]), true],
  ['a shape that a decision is about renamed', decided, after(decided, [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }]), true],
  ['the name that a decision keeps of its shape, alone', decided, withRecords(decided, ([record]) => [{ ...record, about: [{ ...record.about[0], name: 'Senior reviewer' }] }]), false],
  ['what a decision is about, in another order', twice, after(twice, [{ op: 'setDecision', decision: 'D2', shapes: ['Reviewer', 'CI'] }]), true],
  ['a decision that takes another number under its id', decided, withRecords(decided, ([record]) => [{ ...record, number: 7 }]), true],
  ['two decisions that swap their tags', twice, withRecords(twice, ([first, second]) => [{ ...first, number: second.number }, { ...second, number: first.number }]), true],
  ['the same file with a loop read again', looped, asRead(looped), false],
  ['a loop given the colour it has', looped, turn({ color: homeLoopsOf(looped)[0].color }), false],
  ['a loop added', base, looped, true],
  ['a loop removed', looped, after(looped, [{ op: 'removeLoop', loop: 'h1' }]), true],
  ['a loop turned round', looped, turn({ reverse: true }), true],
  ['a loop led to another end', looped, turn({ end: 'Reviewer' }), true],
  ['a loop that passes one shape more', looped, turn({ out: ['Ticket'] }), true],
  ['a loop of another colour', looped, turn({ color: '#ff8fb1' }), true],
  ['a loop that says a text', looped, turn({ outLabel: 'retry' }), true],
  ['a loop that hides a trip', looped, turn({ hidden: 'back' }), true],
  ['a shape removed with its loop', looped, after(looped, [{ op: 'removeShape', shapes: ['CI'] }]), true],
  ['a loop of a diagram inside added', loopedInside, after(loopedInside, [{ op: 'addLoop', home: 'Lint', end: 'Format', diagram: 'g1' }]), true],
  ['a drawing turned to a look', wrapped, dark, true],
  ['a drawing turned from one look to the other', dark, after(dark, [{ op: 'setSettings', palette: 'neon' }]), true],
  ['a drawing turned back to as it was drawn', dark, after(dark, [{ op: 'setSettings', palette: 'none' }]), true],
  ['a drawing turned to a look with a shape moved and a fill set by hand', wrapped, after(dark, [{ op: 'updateShape', shape: 'CI', position: { x: 900, z: 400 } }, { op: 'updateShape', shape: 'Lint', diagram: 'g1', style: { fill: '#123456' } }]), true],
  ['a look laid with a canvas colour of its own', wrapped, after(wrapped, [{ op: 'setSettings', palette: 'dark', background: '#102030' }]), true],
  ['a drawing in a look given the look it has', dark, after(dark, [{ op: 'setSettings', palette: 'dark' }]), false],
]

describe('the flags’ comparison and the one that says changes in lines', () => {
  it('holds fifty-six pairs', () => {
    expect(PAIRS).toHaveLength(56)
  })

  it.each(PAIRS)('agree on %s', (_what, before, now, changes) => {
    expect(whatChanged(before, now).length > 0).toBe(changes)
    expect(describeChanges(before, now).length > 0).toBe(changes)
  })

  it.each(PAIRS)('agree on whether a decision changed in %s', (_what, before, now) => {
    const flagged = whatChanged(before, now).some((changed) => changed.kind === 'decision')
    expect(describeChanges(before, now).some((line) => /^(added|changed|removed) (\d+ )?decisions?\b/.test(line))).toBe(flagged)
  })
})

describe('the flags’ comparison and the list’s, of a loop', () => {
  it.each(PAIRS)('agree on whether a loop changed in %s', (_what, before, now) => {
    const flagged = whatChanged(before, now).some((changed) => changed.kind === 'loop')
    expect(describeChanges(before, now).some((line) => /(^|: )(added|changed|removed) (\d+ )?loops?\b/.test(line))).toBe(flagged)
  })
})
