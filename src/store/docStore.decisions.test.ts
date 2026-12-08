import { beforeEach, describe, expect, it } from 'vitest'
import { aboutReader, addDecision, decisionTable, decisionsOf, removeDecision, tagOf } from '../model/decisions'
import { about, drawing, fields } from '../model/decisions.testkit'
import { createNode } from '../model/defaults'
import { applyMoveInto, readyMoveInto } from '../model/moveInto'
import type { ArchDocument } from '../model/types'
import { applyUnwrap, planUnwrap } from '../model/unwrap'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from './docStore'

const store = () => useDoc.getState()
const doc = () => store().doc
const entry = (n = 0) => decisionsOf(doc())[0].about[n]
const live = (n = 0): boolean => aboutReader(doc())(entry(n)).live

/** D1 about the shape a and the connector a to b, saved as the dialog saves: one recipe of the pure edit. */
function decide(): void {
  store().apply((d) => void addDecision(d as ArchDocument, 'k1', fields('One gateway', { about: [about(d as ArchDocument, { node: 'a' }), about(d as ArchDocument, { edge: 'ab' })] })))
}

describe('decisions in the store', () => {
  beforeEach(() => store().setDocument(drawing()))

  it('one save is one undo step; Undo of the first record ever leaves no field, and Redo brings it back under its number', () => {
    decide()
    expect(store().past).toHaveLength(1)
    expect(decisionsOf(doc()).map(tagOf)).toEqual(['D1'])
    store().undo()
    expect('decisions' in doc()).toBe(false)
    expect(serializeDocument(doc())).not.toContain('decisions')
    store().redo()
    expect(decisionsOf(doc()).map(tagOf)).toEqual(['D1'])
  })

  it('a deleted shape leaves its entry with the name it had, and Undo makes it live again', () => {
    decide()
    store().removeNodes(['a'])
    expect(entry()).toEqual({ node: 'a', name: 'Gateway' })
    expect(live()).toBe(false)
    store().undo()
    expect(live()).toBe(true)
  })

  it('a rename shows in the entry, in the same undo step', () => {
    decide()
    store().updateNode('a', { label: 'LLM gateway' })
    expect(entry().name).toBe('LLM gateway')
    expect(store().past).toHaveLength(2)
    store().undo()
    expect(entry().name).toBe('Gateway')
  })

  it('an edit that touches nothing of a decision adds nothing to the step', () => {
    decide()
    const table = decisionTable(doc())
    store().updateNode('c', { label: 'Reviewer' })
    expect(decisionTable(doc())).toBe(table)
  })

  it('a wrap keeps the entries live inside the new shape, and an unwrap brings them out live', () => {
    decide()
    const holder = store().wrapNodes(['a', 'b'], { label: 'Model access' })
    expect(holder).not.toBeNull()
    const inner = doc().nodes[holder as string].explodesTo
    expect(entry()).toEqual({ node: 'a', diagram: inner, name: 'Gateway' })
    expect(entry(1)).toEqual({ edge: 'ab', diagram: inner, name: 'calls' })
    expect([live(0), live(1)]).toEqual([true, true])
    const plan = planUnwrap(doc(), doc(), holder as string)
    expect(plan).not.toBeNull()
    store().apply((d) => applyUnwrap(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan!))
    expect(entry()).toEqual({ node: 'a', name: 'Gateway' })
    expect([live(0), live(1)]).toEqual([true, true])
  })

  it('"Move into" takes the entry along into the diagram inside the shape', () => {
    decide()
    const ready = readyMoveInto(doc(), ['a'], 'c')
    expect(ready).not.toBeNull()
    store().apply((d) => applyMoveInto(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, ready!.plan, ready!.ids))
    expect(entry()).toEqual({ node: 'a', diagram: doc().nodes.c.explodesTo, name: 'Gateway' })
    expect(live()).toBe(true)
  })

  it('an unwrap that must give the shape a new id takes the entry along under that id', () => {
    decide()
    const holder = store().wrapNodes(['a', 'b'], { label: 'Model access' }) as string
    // The diagram above gains a shape of the id the decision's shape has inside.
    store().apply((d) => void (d.nodes.a = createNode({ layerId: d.nodes.c.layerId, id: 'a', label: 'Another' })))
    const plan = planUnwrap(doc(), doc(), holder)
    const under = plan?.shapes.find((one) => one.from === 'a')?.id
    expect(under).not.toBe('a')
    store().apply((d) => applyUnwrap(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, plan!))
    expect(entry()).toEqual({ node: under, name: 'Gateway' })
    expect([live(0), live(1)]).toEqual([true, true])
  })

  it('a "Move into" that must give the shape a new id takes the entry along under that id', () => {
    const holder = store().wrapNodes(['a', 'b'], { label: 'Model access' }) as string
    store().apply((d) => {
      d.nodes.a = createNode({ layerId: d.nodes.c.layerId, id: 'a', label: 'Another' })
      addDecision(d as ArchDocument, 'k1', fields('One gateway', { about: [about(d as ArchDocument, { node: 'a' })] }))
    })
    const ready = readyMoveInto(doc(), ['a'], holder)
    const under = ready?.ids.shapes.a
    expect(under).toBeDefined()
    store().apply((d) => applyMoveInto(d as ArchDocument, d as ArchDocument, d.openDiagramId ?? null, ready!.plan, ready!.ids))
    expect(entry()).toEqual({ node: under, diagram: doc().nodes[holder].explodesTo, name: 'Another' })
    expect(live()).toBe(true)
  })

  it('a saved drawing opens with the same records and numbers; every record removed, saved and opened, the next one takes a new number', () => {
    decide()
    store().apply((d) => void addDecision(d as ArchDocument, 'k2', fields('Second')))
    const opened = parseDocument(serializeDocument(doc()))
    expect(opened.repairs).toBe(0)
    expect(decisionTable(opened.doc)).toEqual(decisionTable(doc()))
    store().apply((d) => {
      removeDecision(d as ArchDocument, 'k1')
      removeDecision(d as ArchDocument, 'k2')
    })
    store().setDocument(parseDocument(serializeDocument(doc())).doc)
    store().apply((d) => void addDecision(d as ArchDocument, 'k3', fields('Third')))
    expect(decisionsOf(doc()).map(tagOf)).toEqual(['D3'])
  })
})
