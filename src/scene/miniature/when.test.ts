import { describe, expect, it } from 'vitest'
import { loadSample } from '../../samples'
import type { ArchDocument, NodeItem } from '../../model/types'
import { answers } from './when'
import type { Facts } from './when'

const doc = loadSample('ai-software-factory') as ArchDocument
const shapes = Object.values(doc.nodes)
const holder = shapes.find((shape) => shape.explodesTo) as NodeItem
const plain = shapes.find((shape) => !shape.explodesTo && shape.kind !== 'zone') as NodeItem

/** Nothing else has the stage. */
const FREE = { presenting: false, exporting: false, swapping: false, gesture: false, typing: false, windowOpen: false, runPlays: false, makerBroken: false }
const atRest = (changed: Partial<Facts> = {}): Facts => ({ doc, viewMode: '3d', flat: 0, tool: 'select', selected: [], alone: null, cameAnew: false, film: false, pointer: 'mouse', readers: false, ...FREE, ...changed })

describe('when a small model may stand over a shape', () => {
  it('answers a pointer at rest on a shape that holds a diagram, in the 3D view alone', () => {
    expect(answers(atRest(), holder.id)).toBe(true)
    expect(answers(atRest({ pointer: 'pen' }), holder.id)).toBe(true)
    expect(answers(atRest({ viewMode: '2d', flat: 1 }), holder.id)).toBe(false)
    // While the view turns flat, or comes back from it, the stage is not the 3D view yet.
    expect(answers(atRest({ flat: 0.4 }), holder.id)).toBe(false)
  })

  it('answers no shape without a diagram inside, and no shape that is gone', () => {
    expect(answers(atRest(), plain.id)).toBe(false)
    expect(answers(atRest(), 'no-such-shape')).toBe(false)
  })

  it('answers no shape whose diagram is gone from the drawing', () => {
    const { [holder.explodesTo as string]: _gone, ...others } = doc.diagrams ?? {}
    expect(answers(atRest({ doc: { ...doc, diagrams: others } }), holder.id)).toBe(false)
  })

  it('answers the one selected thing once the pointer has left it and rested on it anew', () => {
    const selected = { selected: [holder.id], alone: holder.id }
    expect(answers(atRest({ ...selected, cameAnew: true }), holder.id)).toBe(true)
    expect(answers(atRest(selected), holder.id)).toBe(false)
    // Selected with another shape or with a connector it is not the one selected thing.
    expect(answers(atRest({ selected: [holder.id, plain.id], cameAnew: true }), holder.id)).toBe(false)
    expect(answers(atRest({ selected: [holder.id], cameAnew: true }), holder.id)).toBe(false)
  })

  it('answers no shape selected with others, no other tool than Select, no finger and no film', () => {
    expect(answers(atRest({ selected: [holder.id, plain.id] }), holder.id)).toBe(false)
    expect(answers(atRest({ selected: [plain.id] }), holder.id)).toBe(true)
    for (const tool of ['hand', 'connect', 'place'] as const) expect(answers(atRest({ tool }), holder.id)).toBe(false)
    expect(answers(atRest({ pointer: 'touch' }), holder.id)).toBe(false)
    expect(answers(atRest({ film: true }), holder.id)).toBe(false)
  })

  it('answers no shape while someone presents, while a picture or a clip is made, while one diagram is swapped for another or while a gesture is under way', () => {
    for (const fact of ['presenting', 'exporting', 'swapping', 'gesture'] as const) expect(answers(atRest({ [fact]: true }), holder.id)).toBe(false)
  })

  it('on the stage of a reader, which presents for good, a pointer at rest is answered; on the stage of the app nobody is while someone presents', () => {
    expect(answers(atRest({ presenting: true, readers: true }), holder.id)).toBe(true)
    expect(answers(atRest({ presenting: true }), holder.id)).toBe(false)
  })

  it.each([false, true])('the flat view, a finger, a selected shape and a picture being made get no model, on the stage of a reader (%s) as on the stage of the app', (readers) => {
    const presents = { readers, presenting: readers }
    expect(answers(atRest({ ...presents, viewMode: '2d', flat: 1 }), holder.id)).toBe(false)
    expect(answers(atRest({ ...presents, pointer: 'touch' }), holder.id)).toBe(false)
    expect(answers(atRest({ ...presents, selected: [holder.id], alone: holder.id }), holder.id)).toBe(false)
    expect(answers(atRest({ ...presents, exporting: true }), holder.id)).toBe(false)
    expect(answers(atRest(presents), plain.id)).toBe(false)
  })

  it('answers no shape while a name is typed or a menu, a dialog or the list of commands is open', () => {
    expect(answers(atRest({ typing: true }), holder.id)).toBe(false)
    expect(answers(atRest({ windowOpen: true }), holder.id)).toBe(false)
  })

  it('answers no shape while a run plays', () => {
    expect(answers(atRest({ runPlays: true }), holder.id)).toBe(false)
  })

  it('answers no shape whose diagram is empty, and none once the maker has failed', () => {
    const inside = (doc.diagrams ?? {})[holder.explodesTo as string]
    const emptied = { ...doc, diagrams: { ...doc.diagrams, [inside.id]: { ...inside, nodes: {}, edges: {} } } }
    expect(answers(atRest({ doc: emptied }), holder.id)).toBe(false)
    expect(answers(atRest({ makerBroken: true }), holder.id)).toBe(false)
  })
})
