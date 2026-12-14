import { Group } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEdge, createNode } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { isEdgeShown, isNodeShown } from '../store/selectors'
import { startStoreSync } from '../store/sync'
import { useUI } from '../store/uiStore'
import { ALONE_LEAST_SIDE, ALONE_MARGIN, aloneSize, drawnAlone, SHEETS_GROUP } from './shapesAlone'

const ui = () => useUI.getState()
let stop: () => void

/** Three shapes in a row, each connected to the next. */
function threeInARow(): void {
  useDoc.getState().newDocument('Three in a row')
  useDoc.getState().apply((draft) => {
    const layerId = draft.layers[0].id
    for (const id of ['first', 'second', 'third']) draft.nodes[id] = createNode({ id, layerId, label: id })
    draft.edges.one = createEdge({ id: 'one', source: 'first', target: 'second' })
    draft.edges.two = createEdge({ id: 'two', source: 'second', target: 'third' })
  })
}

/** A scene with the group of the sheets in it. */
function sceneWithSheets(): { scene: Group; sheets: Group } {
  const scene = new Group()
  const sheets = new Group()
  sheets.name = SHEETS_GROUP
  scene.add(sheets)
  return { scene, sheets }
}

beforeEach(() => {
  threeInARow()
  useUI.setState({ shownNodeIds: null, shownBy: null, selection: { nodeIds: [], edgeIds: [] }, hoveredNodeId: null, hoveredEdgeId: null, editing: null, pickedHomeLoopId: null })
  stop = startStoreSync()
})
afterEach(() => {
  stop()
  vi.useRealTimers()
})

describe('the size of a picture of chosen shapes', () => {
  it('is the shapes at their scale with the same margin on its four sides', () => {
    const size = aloneSize({ width: 800, height: 200 }, 2)
    const margin = size.width * ALONE_MARGIN
    expect(size.width - 2 * margin).toBeCloseTo(1600)
    expect(size.height - 2 * margin).toBeCloseTo(400)
  })

  it('is never under the least side on its longer side, and keeps its shape there', () => {
    const wide = aloneSize({ width: 100, height: 40 }, 2)
    expect(wide.width).toBeCloseTo(ALONE_LEAST_SIDE)
    const tall = aloneSize({ width: 40, height: 100 }, 2)
    expect(tall.height).toBeCloseTo(ALONE_LEAST_SIDE)
    expect(tall.width / tall.height).toBeCloseTo(wide.height / wide.width)
    // The margin is the same part of the longer side however much the picture grew.
    const margin = wide.width * ALONE_MARGIN
    expect((wide.width - 2 * margin) / (wide.height - 2 * margin)).toBeCloseTo(100 / 40)
  })
})

describe('drawing chosen shapes alone', () => {
  it('draws the chosen shapes and the connectors between them, without the sheets, and nothing else', () => {
    const { scene, sheets } = sceneWithSheets()
    const drawn = { shapes: [] as boolean[], connectors: [] as boolean[], sheets: true }
    drawnAlone(['first', 'second'], scene, () => {
      drawn.shapes = ['first', 'second', 'third'].map(isNodeShown)
      drawn.connectors = ['one', 'two'].map((id) => isEdgeShown(useDoc.getState().doc.edges[id]))
      drawn.sheets = sheets.visible
    })
    expect(drawn).toEqual({ shapes: [true, true, false], connectors: [true, false], sheets: false })
    expect(sheets.visible).toBe(true)
  })

  it('leaves the stage as it was found: what is shown and who holds it, the selection, the hover, the open name and the picked loop', () => {
    const shown = ['first', 'second', 'third']
    ui().showOnly(shown)
    // A selected connector with an end at a shape that is not chosen, the pointer over that shape, its name open,
    // and a picked loop that ends at a shape that is not chosen.
    const loop = useDoc.getState().addHomeLoop({ home: 'first', end: 'second' })!
    const selection = { nodeIds: ['first'], edgeIds: ['two'] }
    const editing = { type: 'node' as const, id: 'third' }
    useUI.setState({ selection, hoveredNodeId: 'third', hoveredEdgeId: 'two', editing, pickedHomeLoopId: loop })
    const held = ui().shownNodeIds

    drawnAlone(['first'], sceneWithSheets().scene, () => {
      // Out of sight, the store lets go of them: that is the rule of "show only", and the drawing is made under it.
      expect(ui().selection.edgeIds).toEqual([])
      expect(ui().hoveredNodeId).toBeNull()
      expect(ui().pickedHomeLoopId).toBeNull()
    })

    expect(ui().shownNodeIds).toBe(held)
    expect(ui().shownBy).toBe('person')
    expect(ui().selection).toBe(selection)
    expect(ui().hoveredNodeId).toBe('third')
    expect(ui().hoveredEdgeId).toBe('two')
    expect(ui().editing).toBe(editing)
    expect(ui().pickedHomeLoopId).toBe(loop)
  })

  it('leaves the stage as it was found when the drawing fails', () => {
    const { scene, sheets } = sceneWithSheets()
    const selection = { nodeIds: ['first', 'second'], edgeIds: [] }
    useUI.setState({ selection })
    expect(() =>
      drawnAlone(['first', 'second'], scene, () => {
        throw new Error('The graphics were interrupted.')
      }),
    ).toThrow('The graphics were interrupted.')
    expect(ui().shownNodeIds).toBeNull()
    expect(ui().shownBy).toBeNull()
    expect(ui().selection).toBe(selection)
    expect(sheets.visible).toBe(true)
  })

  it('is over before anything that waits can look: a reader on a timer finds what a person holds, and never the chosen shapes', () => {
    vi.useFakeTimers()
    ui().showOnly(['first', 'second', 'third'])
    const held = ui().shownNodeIds
    // As the status line, the screen reader's sentence and the report of the view read: a moment after a change.
    const read: Array<readonly string[] | null> = []
    const stopReading = useUI.subscribe((state, before) => {
      if (state.shownNodeIds !== before.shownNodeIds) setTimeout(() => read.push(ui().shownBy === 'person' ? ui().shownNodeIds : null), 0)
    })
    drawnAlone(['first'], sceneWithSheets().scene, () => {})
    vi.runAllTimers()
    stopReading()
    expect(read.length).toBeGreaterThan(0)
    expect(read.every((ids) => ids === held)).toBe(true)
  })
})
