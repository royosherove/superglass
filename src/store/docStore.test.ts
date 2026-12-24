import { beforeEach, describe, expect, it } from 'vitest'
import { createNode } from '../model/defaults'
import { layerElevation } from '../model/layers'
import { serializeDocument } from '../model/validate'
import { historyStep, useDoc } from './docStore'

const s = () => useDoc.getState()

beforeEach(() => {
  s().newDocument('Test')
})

describe('document store: history', () => {
  it('records one undo step per action and can redo', () => {
    const layer = s().doc.layers[0].id
    const id = s().addNode({ layerId: layer, x: 10, z: 20 })
    expect(s().doc.nodes[id].position).toEqual({ x: 10, z: 20 })
    expect(s().past).toHaveLength(1)
    s().undo()
    expect(s().doc.nodes[id]).toBeUndefined()
    s().redo()
    expect(s().doc.nodes[id]).toBeDefined()
  })

  it('collapses a gesture into a single undo step', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    const before = s().past.length
    s().begin()
    for (let i = 1; i <= 25; i++) s().updateNode(id, { position: { x: i } })
    expect(s().past.length).toBe(before)
    s().commit()
    expect(s().past.length).toBe(before + 1)
    expect(s().doc.nodes[id].position.x).toBe(25)
    s().undo()
    expect(s().doc.nodes[id].position.x).toBe(0)
  })

  it('cancel restores the document from before the gesture and adds no history', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    const before = s().past.length
    s().begin()
    s().updateNode(id, { position: { x: 99 } })
    s().cancel()
    expect(s().doc.nodes[id].position.x).toBe(0)
    expect(s().past.length).toBe(before)
    expect(s().inGesture()).toBe(false)
  })

  it('a gesture that changes nothing adds no history', () => {
    const before = s().past.length
    s().begin()
    s().commit()
    expect(s().past.length).toBe(before)
  })

  it('a gesture that writes and writes back adds no history: the document is the very one of before and the steps to redo wait', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().updateNode(id, { label: 'Later' })
    s().undo()
    const { doc, past, future } = s()
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    s().updateNode(id, { position: { x: 0 } })
    expect(s().doc).not.toBe(doc)
    s().commit()
    expect(s().doc).toBe(doc)
    expect(s().past).toBe(past)
    expect(s().future).toBe(future)
    expect(future).toHaveLength(1)
    expect(s().inGesture()).toBe(false)
  })

  it('a gesture that ends one thousandth away is one step: undo gives the document of before, redo the one of after', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().updateNode(id, { label: 'Later' })
    s().undo()
    const [before, steps] = [s().doc, s().past.length]
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    s().updateNode(id, { position: { x: 0.001 } })
    s().commit()
    const after = s().doc
    expect(s().past.length).toBe(steps + 1)
    expect(s().future).toHaveLength(0)
    s().undo()
    expect(s().doc).toBe(before)
    s().redo()
    expect(s().doc).toBe(after)
  })

  it('a gesture that changes a setting of the drawing alone is one step', () => {
    const steps = s().past.length
    s().begin()
    s().updateSettings({ gridSize: s().doc.settings.gridSize + 5 })
    s().commit()
    expect(s().past.length).toBe(steps + 1)
  })

  it('a new edit clears the redo stack', () => {
    const layer = s().doc.layers[0].id
    s().addNode({ layerId: layer })
    s().undo()
    expect(s().future).toHaveLength(1)
    s().addNode({ layerId: layer })
    expect(s().future).toHaveLength(0)
  })

  it('history: false changes the document without an undo step', () => {
    const before = s().past.length
    s().apply(
      (d) => {
        d.settings.sim.speed = 2
      },
      { history: false },
    )
    expect(s().doc.settings.sim.speed).toBe(2)
    expect(s().past.length).toBe(before)
  })

  it('keeps unchanged nodes identical across edits (structural sharing)', () => {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer })
    const before = s().doc.nodes[a]
    s().updateNode(b, { label: 'changed' })
    expect(s().doc.nodes[a]).toBe(before)
  })
})

describe('document store: a document put on the stage', () => {
  it('cannot be written in place: its shapes, one shape and its position are frozen', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id, x: 10, z: 20 })
    // As a file or an example hands it over: nothing in it is frozen.
    s().setDocument(structuredClone(s().doc))
    expect(Object.isFrozen(s().doc.nodes)).toBe(true)
    expect(Object.isFrozen(s().doc.nodes[id])).toBe(true)
    expect(Object.isFrozen(s().doc.nodes[id].position)).toBe(true)
  })
})

describe('document store: gestures, saving and the history', () => {
  it('a cancelled gesture leaves a saved diagram saved', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().markSaved()
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    expect(s().dirty).toBe(true)
    s().cancel()
    expect(s().doc.nodes[id].position.x).toBe(0)
    expect(s().dirty).toBe(false)
  })

  it('a cancelled gesture leaves unsaved changes unsaved', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    expect(s().dirty).toBe(true)
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    s().cancel()
    expect(s().dirty).toBe(true)
  })

  it('cancelling after a save in the middle of the gesture leaves unsaved changes: the file holds the middle', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().markSaved()
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    s().markSaved()
    s().cancel()
    expect(s().dirty).toBe(true)
  })

  it('a gesture that writes and writes back leaves a saved diagram saved and an unsaved one unsaved', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    for (const saved of [true, false]) {
      if (saved) s().markSaved()
      else s().updateNode(id, { label: 'Not saved' })
      s().begin()
      s().updateNode(id, { position: { x: 40 } })
      expect(s().dirty).toBe(true)
      s().updateNode(id, { position: { x: 0 } })
      s().commit()
      expect(s().dirty).toBe(!saved)
    }
  })

  it('a gesture that writes and writes back after a save in its middle leaves unsaved changes: the file holds the middle', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().markSaved()
    s().begin()
    s().updateNode(id, { position: { x: 40 } })
    s().markSaved()
    s().updateNode(id, { position: { x: 0 } })
    s().commit()
    expect(s().dirty).toBe(true)
  })

  it('a gesture that writes and writes back shows a listener what a cancelled one shows: the same changes in the same order', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().markSaved()
    const heard = (end: 'commit' | 'cancel'): string[] => {
      s().begin()
      s().updateNode(id, { position: { x: 40 } })
      s().updateNode(id, { position: { x: 0 } })
      const changes: string[] = []
      const stop = useDoc.subscribe((state, before) => changes.push((['doc', 'past', 'future', 'dirty'] as const).filter((key) => state[key] !== before[key]).join(' ')))
      s()[end]()
      stop()
      return changes
    }
    expect(heard('cancel')).toEqual(['doc', 'dirty'])
    expect(heard('commit')).toEqual(['doc', 'dirty'])
  })

  it('undo and redo wait while a gesture is open, so the gesture stays one step', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().updateNode(id, { position: { x: 10 } })
    const before = s().past.length
    s().begin()
    s().updateNode(id, { position: { x: 20 } })
    s().undo()
    expect(s().inGesture()).toBe(true)
    expect(s().past.length).toBe(before)
    expect(s().future).toHaveLength(0)
    expect(s().doc.nodes[id].position.x).toBe(20)
    s().redo()
    expect(s().inGesture()).toBe(true)
    // the drag carries on, and is still one step when it ends
    for (let x = 21; x <= 30; x++) s().updateNode(id, { position: { x } })
    s().commit()
    expect(s().past.length).toBe(before + 1)
    s().undo()
    expect(s().doc.nodes[id].position.x).toBe(10)
  })

  it('undo and redo keep the way the data flow is watched: its speed and the counters', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    s().updateNode(id, { position: { x: 10 } })
    s().apply(
      (d) => {
        d.settings.sim.speed = 4
        d.settings.sim.showCounters = true
      },
      { history: false },
    )
    s().undo()
    expect(s().doc.nodes[id].position.x).toBe(0)
    expect(s().doc.settings.sim.speed).toBe(4)
    expect(s().doc.settings.sim.showCounters).toBe(true)
    s().apply(
      (d) => {
        d.settings.sim.speed = 0.5
      },
      { history: false },
    )
    s().redo()
    expect(s().doc.nodes[id].position.x).toBe(10)
    expect(s().doc.settings.sim.speed).toBe(0.5)
    expect(s().doc.settings.sim.showCounters).toBe(true)
    // the other simulation settings are part of the diagram and do go back
    s().updateSettings({ sim: { maxPackets: 7 } })
    s().undo()
    expect(s().doc.settings.sim.maxPackets).not.toBe(7)
  })

  it('tells listeners when a change is a step through the history', () => {
    const seen: Array<string | null> = []
    const stop = useDoc.subscribe(() => seen.push(historyStep()))
    s().addNode({ layerId: s().doc.layers[0].id })
    s().undo()
    s().redo()
    stop()
    expect(seen).toEqual([null, 'undo', 'redo'])
    expect(historyStep()).toBeNull()
  })
})

describe('document store: a gesture begun on a document that was only passing through', () => {
  /** Someone else's change moving a shape to x = 100, and the frame half way there that the stage holds meanwhile. */
  function gliding() {
    const id = s().addNode({ layerId: s().doc.layers[0].id })
    const at = (x: number) => {
      const doc = s().doc
      return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position: { x, z: 0 } } } }
    }
    const target = at(100)
    const frame = at(50)
    useDoc.setState((state) => ({ doc: frame, revision: state.revision + 1 }))
    return { id, target, frame }
  }

  it('goes back to the document it is given: its undo step holds that, not the frame', () => {
    const { id, target, frame } = gliding()
    const steps = s().past.length
    s().begin()
    expect(s().rebaseGesture(target)).toBe(true)
    s().updateNode(id, { position: { z: 7 } })
    s().commit()
    expect(s().past.length).toBe(steps + 1)
    expect(s().past).not.toContain(frame)
    s().undo()
    expect(s().doc).toBe(target)
  })

  it('a cancel goes back to the document it is given too', () => {
    const { id, target } = gliding()
    s().begin()
    s().updateNode(id, { position: { z: 7 } })
    s().rebaseGesture(target)
    s().cancel()
    expect(s().doc).toBe(target)
    expect(s().inGesture()).toBe(false)
  })

  it('does nothing when no gesture is open', () => {
    const { id, target, frame } = gliding()
    expect(s().rebaseGesture(target)).toBe(false)
    expect(s().inGesture()).toBe(false)
    // the next gesture begins where the stage is, as always
    s().begin()
    s().updateNode(id, { position: { z: 7 } })
    s().cancel()
    expect(s().doc).toBe(frame)
  })
})

describe('document store: taking back a stray explode', () => {
  /** A saved document with two shapes; the first is given an empty diagram, visited and left. */
  function strayVisit() {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer })
    s().markSaved()
    const steps = s().past.length
    const diagram = s().createSubDiagram(a)!
    return { a, b, diagram, steps }
  }

  it('removes the untouched diagram, its undo step and the unsaved mark', () => {
    const { a, diagram, steps } = strayVisit()
    s().enterDiagram(a)
    expect(s().exitDiagram()).toBe(a)
    expect(s().past.length).toBe(steps + 1)
    expect(s().dirty).toBe(true)
    expect(s().discardEmptySubDiagram(a)).toBe(true)
    expect(s().doc.diagrams?.[diagram]).toBeUndefined()
    expect(s().doc.diagrams).toBeUndefined()
    expect(s().doc.nodes[a].explodesTo).toBeUndefined()
    expect(s().past.length).toBe(steps)
    expect(s().dirty).toBe(false)
    // and only once
    expect(s().discardEmptySubDiagram(a)).toBe(false)
  })

  it('keeps unsaved changes unsaved, and marks them when the diagram was saved meanwhile', () => {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer })
    s().createSubDiagram(a)
    expect(s().discardEmptySubDiagram(a)).toBe(true)
    expect(s().dirty).toBe(true)

    s().markSaved()
    s().createSubDiagram(a)
    s().markSaved()
    expect(s().discardEmptySubDiagram(a)).toBe(true)
    expect(s().dirty).toBe(true)
  })

  it('puts back the steps that were waiting to be redone before the look inside', () => {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer })
    s().updateNode(b, { position: { x: 40 } })
    s().updateNode(b, { position: { x: 80 } })
    s().undo()
    const steps = s().past.length
    const waiting = s().future
    expect(waiting).toHaveLength(1)

    // giving the shape its diagram is a new step, which throws the redo away…
    s().createSubDiagram(a)
    expect(s().future).toHaveLength(0)
    s().enterDiagram(a)
    s().exitDiagram()
    // …and taking it back brings the history back as it was
    expect(s().discardEmptySubDiagram(a)).toBe(true)
    expect(s().past.length).toBe(steps)
    expect(s().future).toBe(waiting)
    s().redo()
    expect(s().doc.nodes[b].position.x).toBe(80)
    expect(s().doc.nodes[a].explodesTo).toBeUndefined()
    expect(s().doc.diagrams).toBeUndefined()
  })

  it('keeps a diagram that something was drawn in, even when it is empty again', () => {
    const { a, diagram } = strayVisit()
    s().enterDiagram(a)
    const inside = s().addNode({ layerId: s().doc.layers[0].id })
    s().exitDiagram()
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    expect(Object.keys(s().doc.diagrams![diagram].nodes)).toEqual([inside])

    s().enterDiagram(a)
    s().removeNodes([inside])
    s().exitDiagram()
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    expect(s().doc.diagrams![diagram]).toBeDefined()
  })

  it('keeps a diagram when anything was done after it was created, or undone since', () => {
    const { a, b, diagram } = strayVisit()
    s().updateNode(b, { label: 'Later' })
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    s().undo()
    // the step is the latest again, but there is something to redo that was made with the diagram in place
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    expect(s().doc.diagrams![diagram]).toBeDefined()
  })

  it('keeps a diagram that another shape opens too, and one that is open', () => {
    const { a, b, diagram } = strayVisit()
    s().apply(
      (d) => {
        d.nodes[b].explodesTo = diagram
      },
      { history: false },
    )
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    s().apply(
      (d) => {
        delete d.nodes[b].explodesTo
      },
      { history: false },
    )
    s().enterDiagram(a)
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    s().exitDiagram()
    expect(s().discardEmptySubDiagram(b)).toBe(false)
    expect(s().discardEmptySubDiagram(a)).toBe(true)
  })

  it('does nothing for a diagram the shape already had', () => {
    const { a, diagram } = strayVisit()
    s().updateNode(a, { label: 'Kept' })
    expect(s().createSubDiagram(a)).toBe(diagram)
    expect(s().discardEmptySubDiagram(a)).toBe(false)
    expect(s().doc.diagrams![diagram]).toBeDefined()
  })
})

describe('document store: taking something back is not a newly loaded document', () => {
  /**
   * persistence/replace.ts recognises a load by a single change that brings another document object and leaves
   * no unsaved changes and no history. Counts the changes that look like that.
   */
  function looksLoaded(run: () => void): number {
    let seen = 0
    const stop = useDoc.subscribe((state, prev) => {
      if (state.doc !== prev.doc && !state.dirty && state.past.length === 0 && state.future.length === 0) seen++
    })
    run()
    stop()
    return seen
  }

  it('a drag cancelled on a saved diagram', () => {
    s().newDocument('Clean')
    const layer = s().doc.layers[0].id
    s().setDocument({ ...s().doc, nodes: { n_1: { ...createNode({ layerId: layer }), id: 'n_1' } } })
    expect(s().dirty).toBe(false)
    expect(
      looksLoaded(() => {
        s().begin()
        s().updateNode('n_1', { position: { x: 40 } })
        s().cancel()
      }),
    ).toBe(0)
    expect(s().dirty).toBe(false)
    expect(s().doc.nodes.n_1.position.x).toBe(0)
  })

  it('a stray explode taken back on a saved diagram', () => {
    s().newDocument('Clean')
    const layer = s().doc.layers[0].id
    s().setDocument({ ...s().doc, nodes: { n_1: { ...createNode({ layerId: layer }), id: 'n_1' } } })
    expect(
      looksLoaded(() => {
        s().createSubDiagram('n_1')
        s().enterDiagram('n_1')
        s().exitDiagram()
        expect(s().discardEmptySubDiagram('n_1')).toBe(true)
      }),
    ).toBe(0)
    expect(s().dirty).toBe(false)
    expect(s().past).toHaveLength(0)
  })
})

describe('document store: nodes and edges', () => {
  it('removing a node removes the edges attached to it', () => {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer })
    const b = s().addNode({ layerId: layer })
    const c = s().addNode({ layerId: layer })
    const ab = s().addEdge({ source: a, target: b })!
    const bc = s().addEdge({ source: b, target: c })!
    s().removeNodes([a])
    expect(s().doc.edges[ab]).toBeUndefined()
    expect(s().doc.edges[bc]).toBeDefined()
  })

  it('takes a connector from a shape to itself, which goes with its shape, and rejects edges to missing nodes', () => {
    const a = s().addNode({ layerId: s().doc.layers[0].id })
    const loop = s().addEdge({ source: a, target: a, sourceSide: 'e' })!
    expect(s().doc.edges[loop]).toMatchObject({ source: { nodeId: a, side: 'e' }, target: { nodeId: a, side: 'auto' } })
    expect(s().addEdge({ source: a, target: 'nope' })).toBeNull()
    s().undo()
    expect(s().doc.edges[loop]).toBeUndefined()
    s().redo()
    expect(s().doc.edges[loop]).toBeDefined()
    s().removeNodes([a])
    expect(s().doc.edges).toEqual({})
  })

  it('patches nested style, size and position without replacing them', () => {
    const id = s().addNode({ layerId: s().doc.layers[0].id, x: 5, z: 6 })
    s().updateNode(id, { style: { fill: '#123456' }, size: { height: 99 }, position: { x: 7 } })
    const n = s().doc.nodes[id]
    expect(n.style.fill).toBe('#123456')
    expect(n.style.fontSize).toBeGreaterThan(0)
    expect(n.size.height).toBe(99)
    expect(n.size.width).toBeGreaterThan(0)
    expect(n.position).toEqual({ x: 7, z: 6 })
  })

  it('insertFragment copies with fresh ids, remaps edges and drops dangling ones', () => {
    const layer = s().doc.layers[0].id
    const a = s().addNode({ layerId: layer, x: 0 })
    const b = s().addNode({ layerId: layer, x: 100 })
    const c = s().addNode({ layerId: layer, x: 200 })
    const ab = s().addEdge({ source: a, target: b })!
    const bc = s().addEdge({ source: b, target: c })!
    const { doc } = s()
    const result = s().insertFragment(
      { nodes: [doc.nodes[a], doc.nodes[b]], edges: [doc.edges[ab], doc.edges[bc]] },
      { offset: { x: 20, z: 20 }, fallbackLayerId: layer },
    )
    expect(result.nodeIds).toHaveLength(2)
    expect(result.edgeIds).toHaveLength(1)
    const copy = s().doc.edges[result.edgeIds[0]]
    expect(result.nodeIds).toContain(copy.source.nodeId)
    expect(result.nodeIds).toContain(copy.target.nodeId)
    expect(s().doc.nodes[result.nodeIds[0]].position).toEqual({ x: 20, z: 20 })
    expect(Object.keys(s().doc.nodes)).toHaveLength(5)
  })
})

describe('document store: layers', () => {
  it('adds layers above and below, keeping the ground layer at elevation 0', () => {
    const ground = s().doc.layers[0].id
    const above = s().addLayer({ relativeTo: ground, where: 'above' })
    const below = s().addLayer({ relativeTo: ground, where: 'below' })
    const { doc } = s()
    expect(doc.layers.map((l) => l.id)).toEqual([below, ground, above])
    expect(layerElevation(doc, ground)).toBe(0)
    expect(layerElevation(doc, above)).toBe(doc.settings.layerSpacing)
    expect(layerElevation(doc, below)).toBe(-doc.settings.layerSpacing)
  })

  it('removing a layer removes its nodes and their edges, but never the last layer', () => {
    const ground = s().doc.layers[0].id
    const top = s().addLayer({ where: 'above' })
    const a = s().addNode({ layerId: ground })
    const b = s().addNode({ layerId: top })
    const e = s().addEdge({ source: a, target: b })!
    s().removeLayer(top)
    expect(s().doc.layers).toHaveLength(1)
    expect(s().doc.nodes[b]).toBeUndefined()
    expect(s().doc.edges[e]).toBeUndefined()
    s().removeLayer(ground)
    expect(s().doc.layers).toHaveLength(1)
  })

  it('removing the ground layer picks a new ground layer', () => {
    const ground = s().doc.layers[0].id
    const top = s().addLayer({ where: 'above' })
    s().removeLayer(ground)
    expect(s().doc.groundLayerId).toBe(top)
  })

  it('duplicates a layer with its nodes and internal edges', () => {
    const ground = s().doc.layers[0].id
    const a = s().addNode({ layerId: ground })
    const b = s().addNode({ layerId: ground })
    s().addEdge({ source: a, target: b })
    const copy = s().duplicateLayer(ground)!
    const { doc } = s()
    expect(doc.layers).toHaveLength(2)
    expect(Object.values(doc.nodes).filter((n) => n.layerId === copy)).toHaveLength(2)
    expect(Object.keys(doc.edges)).toHaveLength(2)
  })

  it('gives new layers unique names', () => {
    s().addLayer()
    s().addLayer()
    const names = s().doc.layers.map((l) => l.name)
    expect(new Set(names).size).toBe(names.length)
  })
})

describe('document store: the colours of the text of a connector', () => {
  it('a patch that hands undefined for the colour of the text or of the plate under it leaves no such property', () => {
    const layerId = s().doc.layers[0].id
    const id = s().addEdge({ source: s().addNode({ layerId, x: 0 }), target: s().addNode({ layerId, x: 300 }) })!
    s().updateEdge(id, { style: { textColor: '#e5383b', textBackground: '#101820' } })
    expect(s().doc.edges[id].style).toMatchObject({ textColor: '#e5383b', textBackground: '#101820' })
    s().updateEdge(id, { style: { textColor: undefined, textBackground: undefined } })
    expect(['textColor', 'textBackground'].filter((key) => key in s().doc.edges[id].style)).toEqual([])
  })
})

describe('document store: the word for the moving line of a connector', () => {
  it('a patch that hands undefined for the word leaves no such property, and the saved text does not name it', () => {
    const layerId = s().doc.layers[0].id
    const id = s().addEdge({ source: s().addNode({ layerId, x: 0 }), target: s().addNode({ layerId, x: 300 }) })!
    s().updateEdge(id, { style: { animate: 'march' } })
    expect(s().doc.edges[id].style.animate).toBe('march')
    expect(serializeDocument(s().doc)).toContain('"animate": "march"')
    s().updateEdge(id, { style: { animate: undefined } })
    expect('animate' in s().doc.edges[id].style).toBe(false)
    expect(serializeDocument(s().doc)).not.toContain('animate')
  })
})
