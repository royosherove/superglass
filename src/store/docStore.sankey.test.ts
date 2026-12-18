import { beforeEach, describe, expect, it } from 'vitest'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { useDoc } from './docStore'

/**
 * A Sankey in the store: after every step its bars and bands lie as its amounts say, a drag that is held waits
 * for its end, and Undo gives a step back whole.
 */

const s = () => useDoc.getState()
const doc = (): ArchDocument => s().doc
const steps = (): number => s().past.length
const depth = (id: ID): number => doc().nodes[id].size.depth
const place = (id: ID): Vec2 => ({ ...doc().nodes[id].position })

/** Moves shapes by a step, as a hand that drags them does. */
const drag = (ids: readonly ID[], step: Vec2): void =>
  s().apply((d) => {
    for (const id of ids) d.nodes[id].position = { x: d.nodes[id].position.x + step.x, z: d.nodes[id].position.z + step.z }
  })

beforeEach(() => s().setDocument(budget()))

describe('a Sankey in the store', () => {
  it('settles a drawing once as it is taken in, with no step to undo and nothing to save', () => {
    expect([depth('Budget'), depth('Salary'), depth('Spending')]).toEqual([340, 272, 17])
    expect(doc().edges['e-Salary-Budget']).toMatchObject({ routing: 'curved', source: { side: 'e' }, target: { side: 'w' } })
    expect(steps()).toBe(0)
    expect(s().dirty).toBe(false)
  })

  it('lets the bars and the bands follow a changed amount in one step, which Undo gives back whole', () => {
    const before = doc()
    s().apply((d) => {
      d.edges['e-Other-Budget'].value = 10
    })
    expect(depth('Other')).toBe(34)
    expect(doc().edges['e-Other-Budget'].target.offset).not.toBe(before.edges['e-Other-Budget'].target.offset)
    expect(steps()).toBe(1)
    s().undo()
    expect(doc()).toBe(before)
  })

  it('shortens nothing by itself while a drag is held, and settles once when it is let go', () => {
    const before = doc()
    const stood = place('Rent')
    s().begin()
    drag(['Rent'], { x: 40, z: 100 })
    drag(['Rent'], { x: 0, z: before.nodes.Spending.position.z - stood.z })
    expect(place('Rent')).toEqual({ x: stood.x + 40, z: before.nodes.Spending.position.z + 100 })
    expect(place('Food')).toEqual(before.nodes.Food.position)
    s().commit()
    expect(place('Rent').x).toBe(stood.x)
    expect(place('Rent').z).toBeGreaterThan(place('Spending').z)
    expect(place('Food').z).toBeLessThan(before.nodes.Food.position.z)
    expect(steps()).toBe(1)
    s().undo()
    expect(doc()).toBe(before)
  })

  it('leaves no step to undo for a drag that the Sankey puts back whole', () => {
    const before = doc()
    s().begin()
    drag(['Rent'], { x: 40, z: 0 })
    s().commit()
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(s().inGesture()).toBe(false)
  })

  it('carries the frame with a Sankey that is dragged whole', () => {
    const before = doc()
    const bars = Object.keys(before.nodes)
    s().begin()
    drag(bars, { x: 25, z: 0 })
    drag(bars, { x: 5, z: -40 })
    s().commit()
    expect(doc().sankeys!.sk1.at).toEqual({ x: 30, z: -40 })
    expect(place('Budget')).toEqual({ x: before.nodes.Budget.position.x + 30, z: before.nodes.Budget.position.z - 40 })
    expect(steps()).toBe(1)
  })

  it('keeps a group that holds some of the bars, and the bars of the group follow all the same', () => {
    s().apply((d) => {
      d.nodes.Salary.groupId = 'u1'
      d.nodes.Other.groupId = 'u1'
    })
    s().apply((d) => {
      d.edges['e-Other-Budget'].value = 10
    })
    expect(depth('Other')).toBe(34)
    expect([doc().nodes.Salary.groupId, doc().nodes.Other.groupId]).toEqual(['u1', 'u1'])
  })

  it('leaves the record out when its last band is removed', () => {
    s().removeEdges(Object.keys(doc().edges))
    expect('sankeys' in doc()).toBe(false)
    expect(Object.keys(doc().nodes)).toHaveLength(9)
    s().undo()
    expect(doc().sankeys!.sk1).toBeDefined()
  })
})
