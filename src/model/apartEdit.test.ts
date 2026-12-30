import { describe, expect, it } from 'vitest'
import { apartEdit } from './apartEdit'
import type { Shown } from './apartEdit'
import { layersDown, openLaidApart } from './layersApart'
import { bakeryStack } from './testing/bakeryStack'
import { withSankeyOf } from './testing/sankeys'
import type { ArchDocument } from './types'
import { WORLD } from './validate'

/*
 * What a hand does on the flat view of the bakery, whose kitchen is drawn 440 and whose stores are drawn 880 further
 * down the page than the file has them, and what the file says after it.
 */

/** The bakery with a bent connector inside the kitchen and one between two layers. */
function bakery(change: (doc: ArchDocument) => void = () => {}): Shown {
  const file = bakeryStack()
  file.edges.inside = { ...structuredClone(file.edges['Shop1-Kitchen1']), id: 'inside', source: { nodeId: 'Kitchen1', side: 'auto' }, target: { nodeId: 'Kitchen2', side: 'auto' }, waypoints: [{ x: 150, z: 40 }] }
  file.edges['Shop1-Kitchen1'].waypoints = [{ x: -100, z: 30 }]
  change(file)
  return { file, drawn: openLaidApart(file) }
}

/** What the file says after `act` on a copy of what the view shows. */
function after(shown: Shown, act: (drawn: ArchDocument) => void, began?: Shown): ArchDocument {
  const nodes = { ...shown.drawn.nodes }
  const edges = { ...shown.drawn.edges }
  const edited: ArchDocument = { ...shown.drawn, nodes, edges }
  act(edited)
  return apartEdit(shown, layersDown((began ?? shown).file), edited, began)
}
const moved = (doc: ArchDocument, id: string, x: number, z: number): void => {
  const { position } = doc.nodes[id]
  doc.nodes[id] = { ...doc.nodes[id], position: { x: position.x + x, z: position.z + z } }
}

describe('an edit of the flat view with its layers apart, written into the file', () => {
  it('an edit that changes nothing gives the very file', () => {
    const shown = bakery()
    expect(apartEdit(shown, layersDown(shown.file), shown.drawn)).toBe(shown.file)
  })

  it('a shape that moves by a step on the page moves by that step in the file, and every other thing is the very one', () => {
    const shown = bakery()
    const file = after(shown, (doc) => moved(doc, 'Stores1', 40, -60))
    expect(file.nodes.Stores1.position).toEqual({ x: 40, z: -60 })
    expect(Object.keys(file.nodes).filter((id) => file.nodes[id] !== shown.file.nodes[id])).toEqual(['Stores1'])
    expect(file.edges).toEqual(shown.file.edges)
    expect(file.layers).toBe(shown.file.layers)
    expect(file.settings).toBe(shown.file.settings)
  })

  it('a place keeps its digits: a step from 0.1 is no longer number, and what did not move down the page is the number it was', () => {
    const shown = bakery((doc) => {
      doc.nodes.Kitchen1.position = { x: 0, z: 0.1 }
      doc.nodes.Kitchen2.position = { x: 300, z: 1 / 3 }
    })
    const file = after(shown, (doc) => {
      moved(doc, 'Kitchen1', 0, 20)
      moved(doc, 'Kitchen2', 20, 0)
    })
    expect(file.nodes.Kitchen1.position.z).toBe(20.1)
    expect(file.nodes.Kitchen2.position).toEqual({ x: 320, z: 1 / 3 })
  })

  it('what a hand puts back where it began is what it was, to the last digit', () => {
    const began = bakery((doc) => void (doc.nodes.Kitchen2.position = { x: 300, z: 1 / 3 }))
    const down = layersDown(began.file)
    const held = after(began, (doc) => moved(doc, 'Kitchen2', 0, 25))
    const back = after({ file: held, drawn: openLaidApart(held, down) }, (doc) => void (doc.nodes.Kitchen2 = { ...doc.nodes.Kitchen2, position: { ...began.drawn.nodes.Kitchen2.position } }), began)
    expect(back.nodes.Kitchen2.position).toEqual(began.file.nodes.Kitchen2.position)
  })

  it('the bends of a connector inside one layer go back with it', () => {
    const file = after(bakery(), (doc) => void (doc.edges.inside = { ...doc.edges.inside, waypoints: [{ x: 160, z: 500 }] }))
    expect(file.edges.inside.waypoints).toEqual([{ x: 160, z: 60 }])
  })

  it('the bends of a connector between two layers stay in the file, and go along where both its shapes do', () => {
    const named = after(bakery(), (doc) => void (doc.edges['Shop1-Kitchen1'] = { ...doc.edges['Shop1-Kitchen1'], label: 'bakes' }))
    expect(named.edges['Shop1-Kitchen1']).toMatchObject({ label: 'bakes', waypoints: [{ x: -100, z: 30 }] })
    const one = after(bakery(), (doc) => moved(doc, 'Shop1', 40, 20))
    expect(one.edges['Shop1-Kitchen1'].waypoints).toEqual([{ x: -100, z: 30 }])
    const both = after(bakery(), (doc) => ['Shop1', 'Kitchen1'].forEach((id) => moved(doc, id, 40, 20)))
    expect(both.edges['Shop1-Kitchen1'].waypoints).toEqual([{ x: -60, z: 50 }])
  })

  it('those bends go by the whole way of a hand and not step by step, and stay where one of its shapes is put back', () => {
    const began = bakery()
    const down = layersDown(began.file)
    const step = (from: Shown, act: (doc: ArchDocument) => void): Shown => {
      const file = after(from, act, began)
      return { file, drawn: openLaidApart(file, down) }
    }
    const together = (x: number) => (doc: ArchDocument) => ['Shop1', 'Kitchen1'].forEach((id) => moved(doc, id, x, 0))
    const far = step(step(began, together(20)), together(20))
    expect(far.file.edges['Shop1-Kitchen1'].waypoints).toEqual([{ x: -60, z: 30 }])
    const alone = step(far, (doc) => moved(doc, 'Kitchen1', -40, 0))
    expect(alone.file.edges['Shop1-Kitchen1'].waypoints).toEqual([{ x: -100, z: 30 }])
  })

  it('a place that a shape says of a later phase goes back too; an entry that the edit left is the very one', () => {
    const shown = bakery((doc) => {
      doc.phases = [
        { id: 'now', name: 'Now' },
        { id: 'spring', name: 'Spring' },
        { id: 'autumn', name: 'Autumn' },
      ]
      doc.nodes.Kitchen1.later = [
        { from: 'spring', position: { x: 40, z: 20 } },
        { from: 'autumn', label: 'Ovens' },
      ]
    })
    const file = after(shown, (doc) => {
      const [spring, autumn] = doc.nodes.Kitchen1.later!
      doc.nodes.Kitchen1 = { ...doc.nodes.Kitchen1, later: [{ ...spring, position: { x: 60, z: 480 } }, autumn] }
    })
    expect(file.nodes.Kitchen1.position).toEqual({ x: 0, z: 0 })
    expect(file.nodes.Kitchen1.later).toEqual([
      { from: 'spring', position: { x: 60, z: 40 } },
      { from: 'autumn', label: 'Ovens' },
    ])
  })

  it('a new shape gets the place that belongs to it on its layer, and a new Sankey goes with its bars', () => {
    const fresh = after(bakery(), (doc) => void (doc.nodes.Fridge = { ...doc.nodes.Kitchen1, id: 'Fridge', layerId: 'Stores', position: { x: 600, z: 900 } }))
    expect(fresh.nodes.Fridge.position).toEqual({ x: 600, z: 20 })
    const file = withSankeyOf(bakeryStack(), [['Flour', 'Bread', 60]])
    const shown = { file, drawn: openLaidApart(file) }
    const [sankey] = Object.values(shown.drawn.sankeys!)
    const down = sankey.at.z - Object.values(file.sankeys!)[0].at.z
    const at = after(shown, (doc) => void (doc.sankeys = { [sankey.id]: { ...sankey, at: { x: sankey.at.x + 20, z: sankey.at.z + 20 } } })).sankeys![sankey.id].at
    expect(at).toEqual({ x: file.sankeys![sankey.id].at.x + 20, z: sankey.at.z - down + 20 })
  })

  it('no place passes what a file may hold', () => {
    const far = after(bakery(), (doc) => void (doc.nodes.Stores1 = { ...doc.nodes.Stores1, position: { x: 0, z: -WORLD } }))
    expect(far.nodes.Stores1.position.z).toBe(-WORLD)
  })
})
