import { beforeEach, describe, expect, it } from 'vitest'
import { budget } from '../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { useDoc } from './docStore'

/**
 * A Sankey in the store: after every step its bars and bands lie as its amounts say, a drag that is held waits
 * for its end, a bar stays where a hand put it, and Undo gives a step back whole.
 */

const s = () => useDoc.getState()
const doc = (): ArchDocument => s().doc
const steps = (): number => s().past.length
const depth = (id: ID): number => doc().nodes[id].size.depth
const place = (id: ID): Vec2 => ({ ...doc().nodes[id].position })

/** Moves shapes by a step: as a hand that drags them does, or with `byHand` off as a command does. */
const drag = (ids: readonly ID[], step: Vec2, byHand = true): void =>
  s().apply(
    (d) => {
      for (const id of ids) d.nodes[id].position = { x: d.nodes[id].position.x + step.x, z: d.nodes[id].position.z + step.z }
    },
    { byHand },
  )

/** Sets how tall shapes stand: as a hand does, or with `byHand` off as a command does. */
const tall = (ids: readonly ID[], height: number, byHand = true): void =>
  s().apply(
    (d) => {
      for (const id of ids) d.nodes[id].size.height = height
    },
    { byHand },
  )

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
    drag(['Rent'], { x: 0, z: 100 })
    drag(['Rent'], { x: 0, z: before.nodes.Spending.position.z - stood.z })
    expect(place('Rent')).toEqual({ x: stood.x, z: before.nodes.Spending.position.z + 100 })
    expect(place('Food')).toEqual(before.nodes.Food.position)
    s().commit()
    expect(place('Rent').x).toBe(stood.x)
    expect(place('Rent').z).toBeGreaterThan(place('Spending').z)
    expect(place('Food').z).toBeLessThan(before.nodes.Food.position.z)
    expect(steps()).toBe(1)
    s().undo()
    expect(doc()).toBe(before)
  })

  it.each([
    { what: 'a drag that puts a bar where it cannot be kept, past its neighbours', step: { x: -270, z: 300 }, byHand: true },
    { what: 'a bracket in which a command moved a bar', step: { x: 40, z: 0 }, byHand: false },
  ])('leaves no step to undo for $what: the Sankey puts it back whole', ({ step, byHand }) => {
    const before = doc()
    s().begin()
    drag(['Rent'], step, byHand)
    s().commit()
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(s().inGesture()).toBe(false)
  })

  it('keeps a bar where a held drag puts it: the record says it at every step, and one Undo gives it back', () => {
    const before = doc()
    const stood = place('Rent')
    s().begin()
    drag(['Rent'], { x: -100, z: 0 })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -100 } })
    drag(['Rent'], { x: -20, z: 60 })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -120, z: 60 } })
    expect(doc().nodes.Food).toBe(before.nodes.Food)
    s().commit()
    expect(place('Rent')).toEqual({ x: stood.x - 120, z: stood.z + 60 })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -120, z: 60 } })
    expect(steps()).toBe(1)
    s().undo()
    expect(doc()).toBe(before)
  })

  it('gives the place back where a held drag is called off, and says nothing of the next bracket', () => {
    const before = doc()
    s().begin()
    drag(['Rent'], { x: -100, z: 0 })
    s().cancel()
    expect(doc()).toBe(before)
    s().begin()
    drag(['Rent'], { x: 40, z: 0 }, false)
    expect(doc().sankeys).toBe(before.sankeys)
    s().commit()
    expect(doc()).toBe(before)
  })

  it.each([
    { what: 'one bar', held: () => ['Rent'] },
    { what: 'the whole Sankey', held: () => Object.keys(doc().nodes) },
  ])('ends where it stood, with no step to undo, where a held drag takes $what out and back', ({ held }) => {
    const before = doc()
    const ids = held()
    s().begin()
    drag(ids, { x: 60, z: 40 })
    expect(doc().sankeys!.sk1).not.toEqual(before.sankeys!.sk1)
    drag(ids, { x: -60, z: -40 })
    expect(doc().sankeys!.sk1).toEqual(before.sankeys!.sk1)
    s().commit()
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(s().dirty).toBe(false)
    expect(s().inGesture()).toBe(false)
  })

  it.each([
    ['the step by hand first', true],
    ['the step that is no hand\'s first', false],
  ])('keeps in one bracket the bar that a step by hand moved, and lays again the bar that a step without the word moved: %s', (_name, handFirst) => {
    // What the hand alone leaves: Rent by hand, and Food where the layout lays it beside that.
    s().begin()
    drag(['Rent'], { x: -120, z: 40 })
    s().commit()
    const byHandAlone = { hand: doc().sankeys!.sk1.hand, rent: place('Rent'), food: place('Food') }
    s().setDocument(budget())

    s().begin()
    const steps: ReadonlyArray<[bar: ID, byHand: boolean]> = handFirst ? [['Rent', true], ['Food', false]] : [['Food', false], ['Rent', true]]
    for (const [bar, byHand] of steps) drag([bar], { x: -120, z: 40 }, byHand)
    // Held: the record says the bar of the hand alone, and the other bar waits where its step put it.
    expect(Object.keys(doc().sankeys!.sk1.hand ?? {})).toEqual(['Rent'])
    expect(place('Food')).not.toEqual(byHandAlone.food)
    s().commit()
    expect({ hand: doc().sankeys!.sk1.hand, rent: place('Rent'), food: place('Food') }).toEqual(byHandAlone)
  })

  it('keeps a bar where a step by hand outside a bracket puts it, and lays it again after a step that is no hand\'s', () => {
    const stood = place('Rent')
    drag(['Rent'], { x: -20, z: 0 })
    expect(place('Rent')).toEqual({ x: stood.x - 20, z: stood.z })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -20 } })
    expect(steps()).toBe(1)
    drag(['Rent'], { x: 60, z: 0 }, false)
    expect(place('Rent')).toEqual({ x: stood.x - 20, z: stood.z })
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -20 } })
  })

  it('keeps the height that a step by hand gives a bar, beside its place by hand, and lays it again after a step that is no hand\'s', () => {
    const before = doc()
    drag(['Rent'], { x: -20, z: 0 })
    tall(['Rent'], 60)
    expect(doc().nodes.Rent.size.height).toBe(60)
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -20, height: 60 } })
    expect(steps()).toBe(2)
    tall(['Rent'], 90, false)
    expect(doc().nodes.Rent.size.height).toBe(60)
    tall(['Food'], 30, false)
    expect(doc().nodes.Food).toEqual(before.nodes.Food)
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { x: -20, height: 60 } })
  })

  it('keeps the height that a held hand gives a bar: the record says it at every step, and one Undo gives it back', () => {
    const before = doc()
    s().begin()
    tall(['Rent'], 40)
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { height: 40 } })
    tall(['Rent'], 70)
    s().commit()
    expect(doc().nodes.Rent.size.height).toBe(70)
    expect(doc().nodes.Rent.position).toEqual(before.nodes.Rent.position)
    expect(doc().sankeys!.sk1.hand).toEqual({ Rent: { height: 70 } })
    expect(steps()).toBe(1)
    s().undo()
    expect(doc()).toBe(before)
  })

  it('leaves no step to undo where a step by hand outside a bracket ends where it stood', () => {
    const before = doc()
    drag(['Rent'], { x: 4, z: -3 })
    expect(doc()).toBe(before)
    expect(steps()).toBe(0)
    expect(s().dirty).toBe(false)
  })

  it.each([
    { what: 'one bar', held: () => ['Rent'] },
    { what: 'the whole Sankey', held: () => Object.keys(doc().nodes) },
  ])('takes a step by hand back where a step that amends it brings $what back to where the first began', ({ held }) => {
    drag(['Fun'], { x: -40, z: 0 })
    const before = doc()
    const ids = held()
    const amend = (step: Vec2): void =>
      s().apply(
        (d) => {
          for (const id of ids) d.nodes[id].position = { x: d.nodes[id].position.x + step.x, z: d.nodes[id].position.z + step.z }
        },
        { byHand: true, history: false },
      )
    drag(ids, { x: 60, z: 0 })
    amend({ x: 20, z: 0 })
    expect(steps()).toBe(2)
    amend({ x: -80, z: 0 })
    expect(doc()).toBe(before)
    expect(steps()).toBe(1)
    amend({ x: 60, z: 0 })
    expect(steps()).toBe(1)
    s().undo()
    expect(doc().sankeys!.sk1.hand).toBeUndefined()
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

  it.each([
    { what: 'the bar is removed', remove: () => s().removeNodes(['Rent']) },
    { what: 'its last band is removed', remove: () => s().removeEdges(['e-Budget-Rent']) },
  ])('leaves no word by hand of a bar once $what, and Undo gives the bar and the word back together', ({ remove }) => {
    drag(['Rent'], { x: -100, z: 0 })
    drag(['Fun'], { x: -40, z: 0 })
    const byHand = doc()
    expect(byHand.sankeys!.sk1.hand).toEqual({ Rent: { x: -100 }, Fun: { x: -40 } })
    remove()
    expect(doc().sankeys!.sk1.hand).toEqual({ Fun: { x: -40 } })
    s().undo()
    expect(doc()).toBe(byHand)
  })

  it('leaves no column of a bar once the bar is removed, and Undo gives the bar and its column back together', () => {
    s().apply((d) => {
      d.sankeys!.sk1 = { ...d.sankeys!.sk1, columns: { Rent: 2, Fun: 2 } }
    })
    const set = doc()
    s().removeNodes(['Rent'])
    expect(doc().sankeys!.sk1.columns).toEqual({ Fun: 2 })
    s().undo()
    expect(doc()).toBe(set)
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
