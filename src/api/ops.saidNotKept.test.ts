import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, DiagramContent } from '../model/types'
import { applyOps } from './ops'

/**
 * Where an operation's answer is a sentence that the app says too, the operation hands that sentence the
 * drawing's names as an answer may say them: short, on one line, their unseen marks written out. What is turned
 * for the sentence never reaches what is kept: after the operation every name of the drawing is to the unit
 * what it was.
 */

/** A name longer than a sentence says, with curly marks, a turn of the line's direction and a mark of no width. */
const NAME = `“Pay”\u202ements\u200b${'m'.repeat(70)}`

/** Every name that a diagram's content holds, by the thing that has it. */
function namesOf(content: DiagramContent, where: string): Array<[string, string]> {
  return [
    ...content.layers.map((layer): [string, string] => [`${where} layer ${layer.id}`, layer.name]),
    ...Object.values(content.nodes).map((node): [string, string] => [`${where} shape ${node.id}`, node.label]),
    ...Object.values(content.edges).map((edge): [string, string] => [`${where} connector ${edge.id}`, edge.label]),
    ...content.views.map((view): [string, string] => [`${where} view ${view.id}`, view.name]),
  ]
}

/** Every name that a drawing holds: of its diagrams' things, and of its scenarios with their steps and what-ifs. */
function names(doc: ArchDocument): Record<string, string> {
  const inner = Object.values(doc.diagrams ?? {})
  const scenarios = doc.factory?.scenarios ?? []
  return Object.fromEntries([
    ['the drawing', doc.name],
    ...namesOf(doc, 'main'),
    ...inner.flatMap((sub) => [[`diagram ${sub.id}`, sub.name] as [string, string], ...namesOf(sub, sub.id)]),
    ...scenarios.flatMap((scenario) => [
      [`scenario ${scenario.id}`, scenario.name] as [string, string],
      ...scenario.steps.flatMap((step): Array<[string, string]> => [[`step ${step.id} caption`, step.say], [`step ${step.id} title`, step.title ?? '']]),
      ...(scenario.whatIfs ?? []).map((whatIf): [string, string] => [`what-if ${whatIf.id}`, whatIf.name]),
    ]),
  ])
}

/**
 * A drawing whose every name is the long marked one, with a number before it: two layers (the upper one, top,
 * holds the shape c alone), the shapes a and b with a connector, and a scenario (s1) of one step with a what-if
 * (w1) that gives b two workers.
 */
function drawing(): ArchDocument {
  const doc = applyOps(createDocument('Plain'), [
    { op: 'addLayer', id: 'top', name: 'Top' },
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'addShape', id: 'c', label: 'C', layer: 'top' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b', label: 'on' },
    { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one', title: 'One' }], whatIfs: [{ name: 'Two at B', changes: [{ shape: 'b', set: { workers: 2 } }] }] },
  ]).doc
  const [scenario] = doc.factory?.scenarios ?? []
  const named: Array<{ name: string }> = [doc, ...doc.layers, scenario, ...(scenario.whatIfs ?? [])]
  named.forEach((one, number) => (one.name = `${number} ${NAME}`))
  Object.values(doc.nodes).forEach((node, number) => (node.label = `shape ${number} ${NAME}`))
  scenario.steps[0].say = `caption ${NAME}`
  scenario.steps[0].title = `title ${NAME}`
  return doc
}

/** The names that the drawing held before and holds after one operation, of the things that are there after it; and what the operation said. */
function through(op: Record<string, unknown>): { before: Record<string, string>; after: Record<string, string>; said: string } {
  const doc = drawing()
  const held = names(doc)
  const { doc: next, results, warnings } = applyOps(doc, [op])
  const after = names(next)
  const before = Object.fromEntries(Object.keys(after).filter((thing) => thing in held).map((thing) => [thing, held[thing]]))
  return { before, after: Object.fromEntries(Object.keys(before).map((thing) => [thing, after[thing]])), said: [...results.map((result) => result.say ?? ''), ...warnings].join(' ') }
}

describe('what an operation turns for a sentence', () => {
  it('is the sentence\'s alone where a layer that lost its last shape is told: every name that is left is what it was', () => {
    const { before, after, said } = through({ op: 'removeShape', shape: 'c' })
    // Forty-eight units of the name, its curly marks the single ones.
    expect(said).toContain(`The layer “2 ‘Pay’\\u202ements\\u200b${'m'.repeat(34)}…” had nothing left on it and was removed.`)
    expect(after).toEqual(before)
    expect(Object.keys(after)).not.toContain('main layer top')
  })

  it('is the sentence\'s alone where a locked layer that lost its last shape stays: the layer keeps its name', () => {
    const doc = applyOps(drawing(), [{ op: 'updateLayer', layer: 'top', locked: true }]).doc
    const { doc: next, results, warnings } = applyOps(doc, [{ op: 'removeShape', shape: 'c' }])
    expect([...results.map((result) => result.say ?? ''), ...warnings].join(' ')).toContain('…” has nothing left on it; it is locked, so it stays.')
    expect(names(next)).toEqual({ ...names(doc), 'main shape c': undefined })
  })

  it('is the sentence\'s alone where a what-if is written into the drawing: the shape that it names keeps its label, and gets its two workers', () => {
    const doc = drawing()
    const { doc: next, results } = applyOps(doc, [{ op: 'adoptWhatIf', scenario: 's1', whatIf: 'w1' }])
    expect(results[0].say).toContain('Written into the drawing: shape 1 “Pay”\\u202ements\\u200bmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm')
    expect(results[0].say).not.toContain('m'.repeat(61))
    expect(names(next)).toEqual({ ...names(doc), 'what-if w1': undefined })
    expect(next.nodes.b.factory?.workers).toBe(2)
  })

  it('is the sentence\'s alone where a step is added: the shapes that the step names keep their labels', () => {
    const { before, after, said } = through({ op: 'setScenario', scenario: 's1', addStep: { say: 'last', hops: [{ from: 'a', to: 'b' }], at: { node: 'a' } } })
    expect(said).toContain(', along shape 0 “Pay”\\u202ements\\u200b')
    expect(said).not.toContain('m'.repeat(61))
    expect(after).toEqual(before)
  })

  it('is the sentence\'s alone where a title that will be cut is warned of: the title is kept as it was sent', () => {
    const title = `again ${NAME}`
    const { before, after, said } = through({ op: 'setScenario', scenario: 's1', setStep: { step: 1, title } })
    expect(said).toContain('title will be cut: ')
    expect(said).not.toContain('\u202e')
    expect({ ...after, 'step st1 title': before['step st1 title'] }).toEqual(before)
    expect(after['step st1 title']).toBe(title)
  })
})
