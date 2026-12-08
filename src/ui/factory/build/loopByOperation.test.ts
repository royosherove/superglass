import { describe, expect, it } from 'vitest'
import { applyOps } from '../../../api/ops'
import { factoryDoc } from '../../../factory/engine/testkit'
import type { ShapeSpec } from '../../../factory/engine/testkit'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { connectDefaults } from '../../../model/factory'
import type { LoopLogic } from '../../../model/loopLogic'
import type { ArchDocument, EdgeItem, NodeFactory } from '../../../model/types'
import { serializeDocument } from '../../../model/validate'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { sayLoop } from './loopRuns'

/**
 * An operation of the API that says a loop's logic lays what a person's own choice "Loop" lays: for each
 * drawing here and each choice, the document after the operation is the document after the choice, connector
 * by connector and shape by shape in memory, and to the letter in the file.
 */

const start: ShapeSpec = { id: 'start', label: 'Start', role: 'source', by: 'system' }

/** Work starts at "Start", comes to "Tests" and goes on to "Merge"; a loop stands on `on` as a pull out of a dot leaves it, with `loop` over it. */
function drawing(on: 'tests' | 'merge', tests: Partial<NodeFactory> = {}, loop: Partial<EdgeItem> = {}, onward = true): ArchDocument {
  const doc = factoryDoc(
    [start, { id: 'tests', label: 'Tests', takes: 60, outcomes: { passed: 0.5, failed: 0.5 }, ...tests }, { id: 'merge', label: 'Merge', takes: 60 }],
    [{ id: 'in', from: 'start', to: 'tests' }, ...(onward ? [{ id: 'onward', from: 'tests', to: 'merge' }] : [])],
  )
  // Every connector with the look it is made with, so that one whose kind is read anew takes the look of what it is then.
  for (const edge of Object.values(doc.edges)) Object.assign(edge, connectDefaults(doc, edge))
  const pulled = createEdge({ id: 'loop', source: on, target: on })
  doc.edges.loop = { ...pulled, ...connectDefaults(doc, pulled), ...loop }
  return doc
}

/**
 * A ticket, an agent and a gateway drawn left to right, each connector with the look it is made with, and a
 * loop on the gateway: the agent asks the gateway (a call) for as long as the gateway hands no work on.
 */
function asked(): ArchDocument {
  const doc = createDocument('A line')
  const layerId = doc.layers[0].id
  const shapes = [
    ['ticket', 'new-ticket'],
    ['agent', 'ephemeral-agent'],
    ['gateway', 'llm-gateway'],
  ]
  shapes.forEach(([id, concept], column) => {
    doc.nodes[id] = createNode({ id, concept, layerId, x: column * 240, z: 0 })
  })
  for (const [id, source, target] of [
    ['a', 'ticket', 'agent'],
    ['b', 'agent', 'gateway'],
    ['loop', 'gateway', 'gateway'],
  ]) {
    const edge = createEdge({ id, source, target })
    doc.edges[id] = edge
    doc.edges[id] = { ...edge, ...connectDefaults(doc, edge) }
  }
  return doc
}

/** The drawings: each is a loop as a person may have left it before the choice. */
const DRAWINGS: Record<string, () => ArchDocument> = {
  'a loop as pulled, on a shape that can say no': () => drawing('tests'),
  'on a shape that has a number of laps': () => drawing('tests', { laps: 5 }),
  'on a shape that cannot say no': () => drawing('merge'),
  'on a shape whose first way to end that says no has no share': () => drawing('tests', { outcomes: { passed: 1, rejected: 0, failed: 0 } }),
  'a hand-off by hand for another outcome, weighed, with a text of its own': () => drawing('tests', {}, { label: 'again', factory: { role: 'flow', on: 'passed', share: 2 } }),
  'a hand-off by hand that already asks for a way that says no': () => drawing('tests', {}, { label: 'failed', factory: { role: 'flow', on: 'failed' } }),
  'a call by hand, made several times': () => drawing('tests', {}, { factory: { role: 'call', times: 3 } }),
  'on a shape with no other way on': () => drawing('tests', {}, {}, false),
  'on a shape that takes no part in a run': () => drawing('tests', { role: 'none' }),
  'on a shape that another asks, which hands work on once the loop is a hand-off': asked,
}

type Interface = 'factory' | 'basic'

/** The document after a person's choices on the loop, one after the other, and the messages the app showed. */
function chosen(before: ArchDocument, choices: ReadonlyArray<LoopLogic | undefined>, appMode: Interface): { doc: ArchDocument; said: string[] } {
  useDoc.getState().setDocument(structuredClone(before))
  useUI.setState({ appMode, toasts: [] })
  for (const logic of choices) sayLoop(['loop'], logic)
  return { doc: useDoc.getState().doc, said: useUI.getState().toasts.map((toast) => toast.message) }
}

/** The document after the same said by operations, one batch each, and what each answer said. */
function operated(before: ArchDocument, choices: ReadonlyArray<LoopLogic | undefined>, appMode: Interface): { doc: ArchDocument; said: Array<string | undefined> } {
  let doc = before
  const said: Array<string | undefined> = []
  for (const logic of choices) {
    const applied = applyOps(doc, [{ op: 'updateConnector', connector: 'loop', logic: logic ?? null }], { interface: appMode })
    doc = applied.doc
    said.push(applied.results[0].say)
  }
  return { doc, said }
}

const CHOICES: ReadonlyArray<ReadonlyArray<LoopLogic | undefined>> = [['while'], ['recursive'], [undefined], ['while', undefined], ['while', 'recursive'], ['while', 'while'], ['recursive', 'while'], ['while', undefined, 'while']]

describe('an operation that says the logic of a loop, held against the choice "Loop" of a person', () => {
  for (const appMode of ['factory', 'basic'] as const) {
    for (const [name, make] of Object.entries(DRAWINGS)) {
      it(`leaves the same document in ${appMode === 'factory' ? 'AI factory' : 'Basic'}: ${name}`, () => {
        for (const choices of CHOICES) {
          const before = make()
          const person = chosen(before, choices, appMode).doc
          const operation = operated(before, choices, appMode).doc
          const what = choices.map((logic) => logic ?? 'nothing').join(', then ')
          expect(operation.edges, what).toEqual(person.edges)
          expect(operation.nodes, what).toEqual(person.nodes)
          expect(serializeDocument(operation), what).toBe(serializeDocument(person))
        }
      })
    }
  }

  it('lays more than the word where the choice does: the drawings here are not all left as they were', () => {
    const changed = Object.values(DRAWINGS).filter((make) => {
      const before = make()
      const after = operated(before, ['while'], 'factory').doc
      return JSON.stringify({ ...after.edges.loop, logic: undefined }) !== JSON.stringify(before.edges.loop) || JSON.stringify(after.nodes) !== JSON.stringify(before.nodes)
    })
    expect(changed).toHaveLength(Object.keys(DRAWINGS).length - 1)
  })

  it('takes the look of another connector along where its kind is read anew, as the choice does', () => {
    const before = asked()
    const after = operated(before, ['while'], 'factory').doc
    expect(after.edges.b.style).not.toEqual(before.edges.b.style)
    expect(after.edges.b).toEqual(chosen(before, ['while'], 'factory').doc.edges.b)
    // And back: with the hand-off taken off, the other connector is drawn as the call it is again.
    expect(operated(after, [undefined], 'factory').doc.edges.b).toEqual(before.edges.b)
  })

  it('a text that a person placed along the loop goes with the hand-off, place and all, by both', () => {
    const before = drawing('tests', {}, { label: 'failed', labelAlong: 0.3, factory: { role: 'flow', on: 'failed' }, logic: 'while' })
    const operation = operated(before, [undefined], 'factory').doc
    expect(operation.edges.loop).toMatchObject({ label: '' })
    expect(Object.hasOwn(operation.edges.loop, 'labelAlong')).toBe(false)
    expect(operation.edges).toEqual(chosen(before, [undefined], 'factory').doc.edges)
  })

  it('answers the sentence that the choice shows as its message, with the shape named as an operation names one, after what the operation says of the loop', () => {
    for (const name of ['a loop as pulled, on a shape that can say no', 'on a shape that has a number of laps', 'on a shape that cannot say no']) {
      const before = DRAWINGS[name]()
      const [message] = chosen(before, ['while'], 'factory').said
      const { id, label } = before.nodes[before.edges.loop.source.nodeId]
      expect(message, name).toContain('The loop is a hand-off now')
      expect(operated(before, ['while'], 'factory').said, name).toEqual([`Updated loop ("${label}" to itself): a loop that says "while". ${message.replaceAll(label, `"${label}" (${id})`)}`])
    }
  })
})
