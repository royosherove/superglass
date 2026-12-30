import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument, createLayer } from '../model/defaults'
import { contentOf, flattenToRoot, subDiagramsOf } from '../model/diagrams'
import { stageGapsOf, withStageGaps } from '../model/stageGaps'
import type { ArchDocument } from '../model/types'
import { easeInOut, glideFrame, landOn, movedShapes, openAlong, settled } from './glide'

function base(): ArchDocument {
  const doc = createDocument('Glide')
  doc.id = 'd_glide'
  doc.layers[0].id = 'l1'
  doc.groundLayerId = 'l1'
  return applyOps(doc, [
    { op: 'addShape', kind: 'roundedBox', label: 'A', position: { x: 0, z: 0 } },
    { op: 'addShape', kind: 'roundedBox', label: 'B', position: { x: 300, z: 0 } },
    { op: 'connect', from: 'A', to: 'B' },
    { op: 'createSubDiagram', shape: 'A', name: 'Inside A' },
    { op: 'addShape', kind: 'box', label: 'Inner', diagram: 'g1', position: { x: 0, z: 0 } },
  ]).doc
}

describe('movedShapes', () => {
  it('names the shapes that are somewhere else, or another size, in the newer version', () => {
    const from = base()
    const to = applyOps(from, [
      { op: 'updateShape', shape: 'B', position: { x: 300, z: 200 } },
      { op: 'addShape', kind: 'box', label: 'C', position: { x: 600, z: 0 } },
      { op: 'updateShape', shape: 'A', style: { fill: 'red' } },
    ]).doc
    expect(movedShapes(from, to)).toEqual(['n2'])
    expect(movedShapes(from, applyOps(from, [{ op: 'updateShape', shape: 'A', size: { height: 90 }, lift: 20 }]).doc)).toEqual(['n1'])
    expect(movedShapes(from, from)).toEqual([])
  })

  it('finds nothing to glide between different documents, different diagrams of one, or across layers', () => {
    const from = base()
    const to = applyOps(from, [{ op: 'updateShape', shape: 'B', position: { x: 0, z: 500 } }]).doc
    expect(movedShapes({ ...from, id: 'd_other' }, to)).toEqual([])
    expect(movedShapes(openAlong(from, ['n1']), to)).toEqual([])
    const lifted = applyOps(from, [{ op: 'addLayer', name: 'Above' }, { op: 'updateShape', shape: 'B', layer: 'Above', position: { x: 0, z: 500 } }]).doc
    expect(movedShapes(from, lifted)).toEqual([])
  })
})

describe('openAlong', () => {
  it('goes into the copy that took the place of the diagram inside, for a person who stands in there', () => {
    const from = base()
    const copied = applyOps(createDocument('Bakery'), [{ op: 'addShape', kind: 'box', label: 'Oven' }]).doc
    const to = applyOps(from, [{ op: 'insertDiagram', document: copied, shape: 'A', replace: true }]).doc
    const open = openAlong(to, ['n1'])
    expect([open.openDiagramId, open.trail?.length, Object.values(open.nodes).map(({ label }) => label)]).toEqual([to.nodes.n1.explodesTo, 1, ['Oven']])
    expect([to.nodes.n1.explodesTo === 'g1', Object.keys(to.diagrams ?? {})]).toEqual([false, [to.nodes.n1.explodesTo]])
  })
})

describe('glideFrame', () => {
  it('is the newer version with the moved shapes part of the way, and the newer version itself at the end', () => {
    const from = base()
    const to = applyOps(from, [{ op: 'updateShape', shape: 'B', position: { x: 500, z: 200 }, size: { width: 260 }, lift: 40 }, { op: 'addShape', kind: 'box', label: 'C' }]).doc
    const ids = movedShapes(from, to)
    const start = glideFrame(from, to, ids, 0)
    expect(start.nodes.n2.position).toEqual(from.nodes.n2.position)
    expect(Object.keys(start.nodes)).toEqual(Object.keys(to.nodes))
    expect(start.edges).toBe(to.edges)
    const half = glideFrame(from, to, ids, 0.5)
    expect(half.nodes.n2.position).toEqual({ x: 400, z: 100 })
    expect(half.nodes.n2.size.width).toBe((from.nodes.n2.size.width + 260) / 2)
    expect(half.nodes.n2.lift).toBe(20)
    // Shapes that did not move are the newer version's own objects: nothing else is redrawn.
    expect(half.nodes.n1).toBe(to.nodes.n1)
    expect(glideFrame(from, to, ids, 1)).toBe(to)
    expect(glideFrame(from, to, ids, 1.4)).toBe(to)
    expect(from.nodes.n2.position).toEqual({ x: 300, z: 0 })
  })

  it('eases: slow at both ends, half way in the middle', () => {
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(0.5)).toBe(0.5)
    expect(easeInOut(1)).toBe(1)
    expect(easeInOut(0.1)).toBeLessThan(0.05)
    expect(easeInOut(0.9)).toBeGreaterThan(0.95)
  })
})

describe('landOn', () => {
  /** A version, the version an agent made of it (B moved and grew), and a frame part of the way between the two. */
  function versions(): { from: ArchDocument; to: ArchDocument; mid: ArchDocument; ids: string[] } {
    const from = base()
    const to = applyOps(from, [{ op: 'updateShape', shape: 'B', position: { x: 500, z: 200 }, size: { width: 260 } }]).doc
    const ids = movedShapes(from, to)
    return { from, to, mid: glideFrame(from, to, ids, 0.4), ids }
  }

  it('puts the gliding shapes where they were going and keeps what the person changed meanwhile', () => {
    const { to, mid, ids } = versions()
    const edited: ArchDocument = { ...mid, nodes: { ...mid.nodes, n1: { ...mid.nodes.n1, label: 'Renamed meanwhile' } } }
    const landed = landOn(edited, mid, to, ids)
    expect(landed.nodes.n2.position).toEqual({ x: 500, z: 200 })
    // A shape nobody touched is the version's own object again.
    expect(landed.nodes.n2).toBe(to.nodes.n2)
    expect(landed.nodes.n1.label).toBe('Renamed meanwhile')
  })

  it('lands the very shape that was renamed while it was on its way, with its new name', () => {
    const { to, mid, ids } = versions()
    const renamed: ArchDocument = { ...mid, nodes: { ...mid.nodes, n2: { ...mid.nodes.n2, label: 'Named on the way' } } }
    const landed = landOn(renamed, mid, to, ids)
    expect(landed.nodes.n2.label).toBe('Named on the way')
    expect(landed.nodes.n2.position).toEqual({ x: 500, z: 200 })
    expect(landed.nodes.n2.size).toEqual(to.nodes.n2.size)
  })

  it('leaves a number the person set as it is and lands the others', () => {
    const { to, mid, ids } = versions()
    // Their x; the z, the lift and the size are still what the frame put there.
    const moved: ArchDocument = { ...mid, nodes: { ...mid.nodes, n2: { ...mid.nodes.n2, position: { x: 123, z: mid.nodes.n2.position.z } } } }
    const landed = landOn(moved, mid, to, ids)
    expect(landed.nodes.n2.position).toEqual({ x: 123, z: 200 })
    expect(landed.nodes.n2.size).toEqual(to.nodes.n2.size)
    // Both theirs: the shape stays where they put it.
    const dropped: ArchDocument = { ...mid, nodes: { ...mid.nodes, n2: { ...mid.nodes.n2, position: { x: 123, z: 45 }, size: to.nodes.n2.size } } }
    expect(landOn(dropped, mid, to, ids).nodes.n2.position).toEqual({ x: 123, z: 45 })
  })

  it('is the same object when nothing is left to land, and in another document', () => {
    const { to, mid, ids } = versions()
    expect(landOn(to, mid, to, ids)).toBe(to)
    const elsewhere: ArchDocument = { ...mid, id: 'd_other' }
    expect(landOn(elsewhere, mid, to, ids)).toBe(elsewhere)
    const inside = openAlong(to, ['n1'])
    expect(landOn(inside, mid, to, ids)).toBe(inside)
  })

  it('lands the shapes underneath when a diagram was opened from the gliding one (a view action is not a press)', () => {
    const { to, mid, ids } = versions()
    // The diagram inside A opened while B was on its way on the main diagram: B is half way underneath.
    const inside = openAlong(mid, ['n1'])
    expect(flattenToRoot(inside).nodes.n2.position).toEqual(mid.nodes.n2.position)
    const landed = landOn(inside, mid, to, ids)
    expect(landed.openDiagramId).toBe('g1')
    expect(landed.nodes).toBe(inside.nodes)
    expect(landed.trail?.[0].nodes.n2).toBe(to.nodes.n2)
    expect(flattenToRoot(landed).nodes).toEqual(to.nodes)
  })

  it('lands the shapes among the sub-diagrams when the gliding diagram was closed', () => {
    // An agent moved Inner inside A's diagram, which the person had open; it closed while Inner was on its way.
    const from = openAlong(base(), ['n1'])
    const moved = applyOps(base(), [{ op: 'updateShape', shape: 'Inner', diagram: 'g1', position: { x: 400, z: 120 } }]).doc
    const to = openAlong(moved, ['n1'])
    const ids = movedShapes(from, to)
    expect(ids).toHaveLength(1)
    const mid = glideFrame(from, to, ids, 0.4)
    // What the store's exitDiagram does: the open diagram's content goes back among the sub-diagrams.
    const level = (mid.trail ?? [])[0]
    const closed: ArchDocument = { ...mid, ...contentOf(level), diagrams: { ...mid.diagrams, g1: { ...subDiagramsOf(mid).g1, ...contentOf(mid) } }, openDiagramId: level.diagramId, trail: [] }
    expect(subDiagramsOf(closed).g1.nodes[ids[0]].position).toEqual(mid.nodes[ids[0]].position)
    const landed = landOn(closed, mid, to, ids)
    expect(subDiagramsOf(landed).g1.nodes[ids[0]].position).toEqual({ x: 400, z: 120 })
    expect(flattenToRoot(landed).diagrams).toEqual(moved.diagrams)
    expect(landed.nodes).toBe(closed.nodes)
  })
})

describe('openAlong', () => {
  it('opens the same inner diagrams in a newer version, in one piece', () => {
    const doc = base()
    const inside = openAlong(doc, ['n1'])
    expect(inside.openDiagramId).toBe('g1')
    expect(Object.values(inside.nodes).map((n) => n.label)).toEqual(['Inner'])
    expect(inside.trail).toHaveLength(1)
    expect(flattenToRoot(inside).nodes).toEqual(doc.nodes)
    expect(openAlong(doc, [])).toBe(doc)
  })

  it('stops where the way no longer exists', () => {
    const doc = applyOps(base(), [{ op: 'linkSubDiagram', shape: 'A', to: null }]).doc
    expect(openAlong(doc, ['n1'])).toBe(doc)
    expect(openAlong(base(), ['n99'])).toEqual(base())
  })
})

describe('settled', () => {
  /** A version, the version an agent made of it (B moved), a frame half way between the two, and the history there was. */
  function versions(t = 0.5): { from: ArchDocument; to: ArchDocument; frame: ArchDocument; ids: string[]; older: Set<ArchDocument> } {
    const from = base()
    const to = applyOps(from, [{ op: 'updateShape', shape: 'B', position: { x: 700, z: 0 } }]).doc
    const ids = movedShapes(from, to)
    return { from, to, frame: glideFrame(from, to, ids, t), ids, older: new Set([from]) }
  }

  it('puts the version the shapes were heading for on the stage when nothing else happened', () => {
    const { from, to, frame, ids, older } = versions()
    expect(settled({ doc: frame, past: [from], future: [] }, frame, to, ids, older)).toEqual({ doc: to, past: [from], future: [] })
    expect(settled({ doc: to, past: [from], future: [] }, frame, to, ids, older)).toBeNull()
  })

  it('makes an undo step of the version, never of the frame, and keeps what the person changed', () => {
    const { from, to, frame, ids, older } = versions()
    // A was changed while B was on its way: the frame is that change's undo step, and B is still half way.
    const dragged: ArchDocument = { ...frame, nodes: { ...frame.nodes, n1: { ...frame.nodes.n1, position: { x: 40, z: 90 } } } }
    const next = settled({ doc: dragged, past: [from, frame], future: [] }, frame, to, ids, older)
    expect(next?.past).toEqual([from, to])
    expect(next?.past[1]).toBe(to)
    expect(next?.doc.nodes.n1.position).toEqual({ x: 40, z: 90 })
    expect(next?.doc.nodes.n2.position).toEqual({ x: 700, z: 0 })
  })

  it('leaves a shape the person moved while it was on its way where they put it', () => {
    const { from, to, frame, ids, older } = versions()
    const grabbed: ArchDocument = { ...frame, nodes: { ...frame.nodes, n2: { ...frame.nodes.n2, position: { x: 520, z: 60 } } } }
    const next = settled({ doc: grabbed, past: [from, frame], future: [] }, frame, to, ids, older)
    expect(next?.doc.nodes.n2.position).toEqual({ x: 520, z: 60 })
    expect(next?.past).toEqual([from, to])
  })

  it('lands the very shape the person renamed while it was on its way (Enter in a name field is not a press)', () => {
    const { from, to, frame, ids, older } = versions()
    const renamed: ArchDocument = { ...frame, nodes: { ...frame.nodes, n2: { ...frame.nodes.n2, label: 'Billing' } } }
    const next = settled({ doc: renamed, past: [from, frame], future: [] }, frame, to, ids, older)
    expect(next?.doc.nodes.n2.label).toBe('Billing')
    expect(next?.doc.nodes.n2.position).toEqual({ x: 700, z: 0 })
    expect(next?.past[1]).toBe(to)
  })

  it('lands a step that was made from the frame, not only the frame itself', () => {
    const { from, to, frame, ids, older } = versions()
    // A name typed on the stage: the text kept so far is put back without a step, then the name is written as
    // one. The step is the frame with the old name: not the frame, and B half way in it all the same.
    const putBack: ArchDocument = { ...frame, nodes: { ...frame.nodes, n2: { ...frame.nodes.n2, label: 'B' } } }
    const written: ArchDocument = { ...putBack, nodes: { ...putBack.nodes, n2: { ...putBack.nodes.n2, label: 'Billing' } } }
    const next = settled({ doc: written, past: [from, putBack], future: [] }, frame, to, ids, older)
    expect(next?.doc.nodes.n2).toMatchObject({ label: 'Billing', position: { x: 700, z: 0 } })
    expect(next?.past[0]).toBe(from)
    expect(next?.past[1].nodes.n2).toMatchObject({ label: 'B', position: { x: 700, z: 0 } })
    // And as a redo step, after Undo took that name back.
    const undone = settled({ doc: putBack, past: [from], future: [written] }, frame, to, ids, older)
    expect(undone?.doc.nodes.n2).toMatchObject({ label: 'B', position: { x: 700, z: 0 } })
    expect(undone?.future[0].nodes.n2).toMatchObject({ label: 'Billing', position: { x: 700, z: 0 } })
  })

  it('leaves the stage alone after Undo and makes the redo step the version', () => {
    const { from, to, frame, ids, older } = versions()
    const next = settled({ doc: from, past: [], future: [frame] }, frame, to, ids, older)
    expect(next?.doc).toBe(from)
    expect(next?.future).toEqual([to])
    expect(next?.future[0]).toBe(to)
  })

  it('leaves the versions from before the glide as they are, also at its first frame, which has their numbers', () => {
    const { from, to, frame, ids, older } = versions(0)
    expect(frame.nodes.n2.position).toEqual(from.nodes.n2.position)
    // Undo at the first frame: the stage shows the version before, and stays there.
    const undone = settled({ doc: from, past: [], future: [frame] }, frame, to, ids, older)
    expect(undone?.doc).toBe(from)
    expect(undone?.future[0]).toBe(to)
    // A change made on the first frame: the step before it is still the version before, not the agent's.
    const renamed: ArchDocument = { ...frame, nodes: { ...frame.nodes, n1: { ...frame.nodes.n1, label: 'Renamed' } } }
    const next = settled({ doc: renamed, past: [from, frame], future: [] }, frame, to, ids, older)
    expect(next?.past[0]).toBe(from)
    expect(next?.past[1]).toBe(to)
    expect(next?.doc.nodes.n2.position).toEqual({ x: 700, z: 0 })
  })

  it('takes the frame, and a version from before the glide, for what it is where room stands under its layers', () => {
    const from: ArchDocument = { ...base(), layers: [...base().layers, createLayer('Upper', 1, 'upper')] }
    const to = applyOps(from, [{ op: 'updateShape', shape: 'B', position: { x: 700, z: 0 } }]).doc
    const ids = movedShapes(from, to)
    const frame = glideFrame(from, to, ids, 0.5)
    const older = new Set([from])
    const withRoom = (doc: ArchDocument): ArchDocument => {
      const laid = withStageGaps(doc, { upper: 120 })
      expect(laid).not.toBe(doc)
      expect(stageGapsOf(laid).upper).toBe(120)
      return laid
    }

    // The frame on the stage and as a step: the version takes its place, as it does for the frame itself.
    expect(settled({ doc: withRoom(frame), past: [from], future: [] }, frame, to, ids, older)).toEqual({ doc: to, past: [from], future: [] })
    const stepped = settled({ doc: from, past: [], future: [withRoom(frame)] }, frame, to, ids, older)
    expect(stepped?.future[0]).toBe(to)
    // Undo put the version from before the glide on the stage: with room under it, it stays as it stands.
    const before = withRoom(from)
    const undone = settled({ doc: before, past: [], future: [frame] }, frame, to, ids, older)
    expect(undone?.doc).toBe(before)
    expect(undone?.future[0]).toBe(to)
  })
})
