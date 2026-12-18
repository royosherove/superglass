import { createDocument, createNode } from '../../model/defaults'
import { budget } from '../../model/testing/sankeys'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/**
 * The drawings that a hold takes out and brings back to where it pressed, within the slop of a press, for the rows of the drag of a shape
 * by its body (gestures/move.ts) and by the handles that move it (handles/nodeDrags.ts). The stage of those
 * rows shows one unit in one pixel, so a shape is pressed at the pixel of its own place.
 */
export interface HeldDrawing {
  name: string
  /** The drawing as it is opened: the shapes of `picked` are selected and `pressed` is the one in hand. */
  make: () => ArchDocument
  picked: readonly ID[]
  pressed: ID
}

/** How the snap stands while the hold lasts: the grid of the drawing, and a shape that lines up within reach of the pressed one. */
export interface SnapStands {
  grid: boolean
  near: boolean
}

/** How far the pointer of these rows goes before it comes back, in pixels. */
export const OUT: Vec2 = { x: 57, z: 33 }

/**
 * Where the pointer of these rows comes back to, in pixels from its press, for a mouse, whose slop is three
 * pixels on a shape and on a handle: on the press, inside the slop, and one pixel past it.
 */
export const ON_THE_PRESS: Vec2 = { x: 0, z: 0 }
export const IN_THE_SLOP: Vec2 = { x: 2, z: 0 }
export const PAST_THE_SLOP: Vec2 = { x: 4, z: 0 }

const plain = (shapes: ReadonlyArray<[id: ID, x: number, z: number]>): ArchDocument => {
  const doc = createDocument('Held')
  for (const [id, x, z] of shapes) doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, x, z })
  return doc
}

/** The budget with Rent moved by a hand, as a drawing that is opened with nothing to undo. */
const budgetWithRentByHand = (): ArchDocument => {
  const store = useDoc.getState()
  store.setDocument(budget())
  store.apply(
    (d) => {
      d.nodes.Rent.position.x += 3.37
      d.nodes.Rent.position.z += 11.21
    },
    { byHand: true },
  )
  return useDoc.getState().doc
}

const FIFTY: ReadonlyArray<[ID, number, number]> = Array.from({ length: 50 }, (_, i) => [`s${i}`, (i % 10) * 150 + 13.37, Math.floor(i / 10) * 150 + 27.21])

export const HELD_DRAWINGS: readonly HeldDrawing[] = [
  { name: 'a plain shape off the grid', make: () => plain([['a', 13.37, 27.21]]), picked: ['a'], pressed: 'a' },
  { name: 'a shape on the grid', make: () => plain([['a', 40, 60]]), picked: ['a'], pressed: 'a' },
  { name: 'a bar laid by its Sankey', make: budget, picked: ['Rent'], pressed: 'Rent' },
  { name: 'a bar by hand', make: budgetWithRentByHand, picked: ['Rent'], pressed: 'Rent' },
  {
    name: 'a zone with shapes',
    make: () => {
      const doc = plain([['p', 253.3, 207.9], ['q', 383.1, 247.6]])
      doc.nodes.zone = createNode({ id: 'zone', kind: 'zone', layerId: doc.layers[0].id, x: 313.37, z: 227.21, size: { width: 600, depth: 400 } })
      return doc
    },
    picked: ['zone'],
    pressed: 'zone',
  },
  { name: 'a selection of 50', make: () => plain(FIFTY), picked: FIFTY.map(([id]) => id), pressed: 's0' },
]

/**
 * Opens the drawing on the stage with its shapes selected, nothing to undo and nothing to save, and answers the
 * pixel of the pressed shape. With `near` a shape stands far below the pressed one, four units aside: within
 * the reach of the lines that shapes snap to.
 */
export function openHeld(drawing: HeldDrawing, { grid, near }: SnapStands): Vec2 {
  const made = drawing.make()
  const store = useDoc.getState()
  // Taken in first, so that a Sankey has laid its bars: the pressed shape is read where it then stands.
  store.setDocument({ ...made, settings: { ...made.settings, snapToGrid: grid } })
  const stands = useDoc.getState().doc
  const { layerId, position } = stands.nodes[drawing.pressed]
  if (near) store.setDocument({ ...stands, nodes: { ...stands.nodes, near: createNode({ id: 'near', layerId, x: position.x + 4, z: position.z + 900 }) } })
  useUI.setState({ tool: 'select', selection: { nodeIds: [...drawing.picked], edgeIds: [] }, activeLayerId: layerId, gesture: null, toasts: [] })
  return { ...position }
}

/** What the rows hold of the store: the drawing to the letter, how many steps Undo has, and whether there is something to save. */
export function storeSays(): { drawing: string; steps: number; dirty: boolean } {
  const { doc, past, dirty } = useDoc.getState()
  return { drawing: JSON.stringify(doc), steps: past.length, dirty }
}
