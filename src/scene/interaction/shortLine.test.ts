// @vitest-environment jsdom
import type { ThreeEvent } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { startEndDrag, startLinePull } from '../handles/edgeDrags'
import { startLabelDrag } from '../handles/labelDrag'
import { attachInteraction, edgePointerDown, edgePointerEnter, edgePointerLeave } from './controller'
import { useVisuals } from './visuals'

/**
 * A connector so short on the screen that the plate of its text lies within reach of its ends: what a person
 * sees on top takes the press. The plate is drawn over the line, so a press on it is the text's, also on the
 * last pixels of the line, where a press takes hold of the end of a connector that is not selected; and no end
 * is lit there. Against real DOM events and a stand-in camera that looks straight down with one pixel per world
 * unit; the drags themselves are stood in for (handles/labelDrag.test.ts and linePull.test.ts have them).
 */
vi.mock('../bridge', () => ({
  bridge: { camera: null, root: null, store: null, pointer: { clientX: 0, clientY: 0, overStage: false } },
  pointerRay: (x: number, y: number) => ({ origin: { x, y: 5000, z: y }, direction: { x: 0, y: -1, z: 0 } }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x, y: planeY, z: y }),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x, y: p.z, behind: false }),
  invalidate: () => {},
}))
vi.mock('../diagramTransition', () => ({ openDiagramOf: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../handles/edgeDrags', () => ({
  startEndDrag: vi.fn(() => true),
  startLinePull: vi.fn(() => false),
  pullAt: vi.fn(() => null),
  pullCursor: () => null,
}))
vi.mock('../handles/labelDrag', () => ({ startLabelDrag: vi.fn(() => true) }))

let stage: HTMLElement
let canvas: HTMLElement
let detach = () => {}

function fire(type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number, init: PointerEventInit = {}): void {
  canvas.dispatchEvent(
    new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, ...init }),
  )
}

const ui = () => useUI.getState()

/** Two shapes `gap` units apart, 'ab' between them along z = 0 from x = 80, with this text on it. */
function open(gap: number, label: string): void {
  const doc: ArchDocument = createDocument('Test')
  doc.layers[0].id = 'base'
  doc.groundLayerId = 'base'
  doc.nodes.a = createNode({ id: 'a', layerId: 'base', x: 0, z: 0 })
  doc.nodes.b = createNode({ id: 'b', layerId: 'base', x: 160 + gap, z: 0 })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label })
  useDoc.getState().setDocument(doc)
}

beforeEach(() => {
  useUI.setState({
    tool: 'select',
    placing: null,
    selection: { nodeIds: [], edgeIds: [] },
    hoveredNodeId: null,
    hoveredEdgeId: null,
    activeLayerId: 'base',
    focusLayerIds: [],
    ghostLayerIds: [],
    shownNodeIds: null,
    viewMode: '2d',
    diagramTransition: null,
    editing: null,
    gesture: null,
    panHeld: false,
    exporting: false,
    toasts: [],
  })
  stage = document.createElement('div')
  canvas = document.createElement('canvas')
  stage.append(canvas)
  document.body.append(stage)
  canvas.addEventListener('pointerdown', (e) => edgePointerDown({ nativeEvent: e, stopPropagation: vi.fn() } as unknown as ThreeEvent<PointerEvent>, 'ab'))
  detach = attachInteraction(stage)
  vi.mocked(startLabelDrag).mockReset()
  vi.mocked(startLabelDrag).mockReturnValue(true)
  vi.mocked(startEndDrag).mockReset()
  vi.mocked(startEndDrag).mockReturnValue(true)
  vi.mocked(startLinePull).mockReset()
  vi.mocked(startLinePull).mockReturnValue(false)
})

afterEach(() => {
  detach()
  stage.remove()
})

describe('a press on the text of a very short connector that is not selected', () => {
  // The line runs from x = 80 to x = 104: 24 px. Its text "kept" stands at x = 92 on a plate that a press is asked
  // of from x = 72 to x = 112 and 11 px either side of the line: the plate covers the line whole.
  it('is the text\'s on the last pixels of the line too, where an end would be taken hold of: the plate is what is seen', () => {
    open(24, 'kept')
    // 3 px from the end at the first shape, 5 px from the one at the second: a third of the line (8 px) is an end's.
    for (const x of [83, 99]) {
      fire('pointerdown', x, 2)
      fire('pointerup', x, 2)
    }
    expect(startEndDrag).not.toHaveBeenCalled()
    expect(startLabelDrag).toHaveBeenCalledTimes(2)
    expect(vi.mocked(startLabelDrag).mock.calls[0][1]).toBe('ab')
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: ['ab'] })
  })

  it('lights no end under the plate: nothing there says that a press would take hold of one', () => {
    open(24, 'kept')
    edgePointerEnter('ab')
    fire('pointermove', 83, 2)
    expect(ui().hoveredEdgeId).toBe('ab')
    expect(useVisuals.getState().hotEnd).toBeNull()
    edgePointerLeave('ab')
  })

  it('takes hold of the end as ever where no text is: the same line with no text, and a long line beside its text', () => {
    open(24, '')
    edgePointerEnter('ab')
    fire('pointermove', 83, 2)
    expect(useVisuals.getState().hotEnd).toEqual({ edgeId: 'ab', end: 'source' })
    fire('pointerdown', 83, 2)
    expect(vi.mocked(startEndDrag).mock.calls[0].slice(1)).toEqual(['ab', 'source'])
    expect(startLabelDrag).not.toHaveBeenCalled()
    fire('pointerup', 83, 2)
    edgePointerLeave('ab')
    // 140 px of line, "checks" in its middle on a plate from x = 123 to x = 177: the ends are 40 px clear of it.
    open(140, 'checks')
    ui().clearSelection()
    fire('pointerdown', 214, 1)
    expect(vi.mocked(startEndDrag).mock.calls[1].slice(1)).toEqual(['ab', 'target'])
    expect(startLabelDrag).not.toHaveBeenCalled()
    fire('pointerup', 214, 1)
  })
})
