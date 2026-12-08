// @vitest-environment jsdom
import { produce } from 'immer'
import { beforeEach, describe, expect, it } from 'vitest'
import { styleCommands } from '../../../commands/defs/style'
import { buildFragment, parseFragment, serializeFragment } from '../../../commands/fragment'
import { reversedEdge } from '../../../model/reverse'
import { renderSvg } from '../../../export/svg'
import { adviseFactory } from '../../../factory/advice/advice'
import { roleChange } from '../../../factory/build'
import { readFactory } from '../../../factory/engine/graph'
import { factoryDoc } from '../../../factory/engine/testkit'
import { getRoutes } from '../../../geometry/routing'
import { createEdge, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument, EdgeItem, EdgeRouting, Vec2, Vec3 } from '../../../model/types'
import { parseDocument, serializeDocument } from '../../../model/validate'
import { loadSample } from '../../../samples'
import { tiny } from '../../../samples/testing'
import { commitLabel, keepLabel } from '../../../scene/overlay/labelCommit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { reverseEdges, setEdgeLabel } from '../../inspector/edits'
import {
  appLabelPlace,
  clearShares,
  draggedShare,
  heldFast,
  LABEL_CLEAR,
  LABEL_MAGNET_PX,
  LABEL_SAYS,
  nothingClear,
  placedShare,
  seenClearShares,
  shareNearest,
  tidyShare,
  widerClear,
} from './labelPlace'

/**
 * The label's place along its line (`EdgeItem.labelAlong`), wherever it is read and written but for the drag
 * itself (scene/handles/labelDrag.test.ts): the file, the router's one expression, a new connector, copy and
 * paste, Reverse direction, the emptied text, and an SVG.
 */

const KINDS_OF_LINE: readonly EdgeRouting[] = ['orthogonal', 'straight', 'curved']
const SHARES = [0, 0.08, 0.25, 0.5, 0.8, 0.92, 1]

/** The tiny example with a text on its first connector, and whatever else a test wants of it. */
function labelled(share?: number, change: (edge: EdgeItem, doc: ArchDocument) => void = () => {}): ArchDocument {
  const doc = tiny()
  const edge = doc.edges.e_ab
  edge.label = 'checks'
  if (share !== undefined) edge.labelAlong = share
  change(edge, doc)
  return doc
}

/** The same with a second layer above, a shape on it, and a connector that rises to it. */
function onTwoLayers(share: number): ArchDocument {
  const doc = labelled()
  doc.layers.push(createLayer('Upper', 1, 'l_up'))
  doc.nodes.n_up = createNode({ id: 'n_up', layerId: 'l_up', x: 60, z: 220, label: 'Above' })
  doc.edges.e_up = { ...createEdge({ id: 'e_up', source: 'n_a', target: 'n_up', label: 'rises' }), labelAlong: share }
  return doc
}

const route = (doc: ArchDocument, id = 'e_ab') => getRoutes(doc).get(id)!
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
const edge = (id = 'e_ab'): EdgeItem => useDoc.getState().doc.edges[id]
const past = (): number => useDoc.getState().past.length
/** Two bend points between the two shapes, a little below the level the line runs at. */
const BENDS: Vec2[] = [{ x: -86, z: 70 }, { x: -66, z: 70 }]
/** Two more, the second 15 units from the side of Route: inside the stub a right-angled line arrives with. */
const BENDS_BY_AN_END: Vec2[] = [{ x: -90, z: 70 }, { x: -50, z: 70 }]

beforeEach(() => {
  useDoc.getState().setDocument(labelled())
  useUI.setState({ selection: { nodeIds: [], edgeIds: ['e_ab'] } })
})

describe('the numbers of a label put along its line', () => {
  it('keep it clear of the first and the last 8% of the line, to five decimals', () => {
    expect(LABEL_CLEAR).toBe(0.08)
    expect(LABEL_MAGNET_PX).toBe(8)
    expect(placedShare(0)).toBe(0.08)
    expect(placedShare(0.0799)).toBe(0.08)
    expect(placedShare(0.5)).toBe(0.5)
    expect(placedShare(0.123456789)).toBe(0.12346)
    expect(placedShare(0.93)).toBe(0.92)
    expect(placedShare(7)).toBe(0.92)
    expect(placedShare(-3)).toBe(0.08)
    // No place at all is the middle, never a number that is none.
    expect(placedShare(Number.NaN)).toBe(0.5)
    expect(tidyShare(1 / 3)).toBe(0.33333)
  })

  it('keep the plate itself clear of the ends where 8% of the line is less than the plate reaches', () => {
    const plate = { halfWidth: 22, halfHeight: 9 }
    const level = (length: number) => ({ length, tangentAt: () => ({ x: 1, y: 0, z: 0 }) })
    const upright = (length: number) => ({ length, tangentAt: () => ({ x: 0, y: 0, z: 1 }) })
    // A long line: 8% is more than the plate's reach.
    expect(clearShares(level(500), plate)).toEqual({ start: 0.08, end: 0.08 })
    expect(clearShares(level(500), null)).toEqual({ start: 0.08, end: 0.08 })
    // A short level line: half the plate's width, as a share of the line.
    expect(clearShares(level(100), plate)).toEqual({ start: 0.22, end: 0.22 })
    // An upright one of the same length: half its height, which 8% of 100 units does not cover either.
    expect(clearShares(upright(100), plate)).toEqual({ start: 0.09, end: 0.09 })
    expect(clearShares(upright(200), plate)).toEqual({ start: 0.08, end: 0.08 })
    // A plate longer than its line: each end asks for more than half of it, and for the whole line at the most.
    expect(clearShares(level(30), plate)).toEqual({ start: 22 / 30, end: 22 / 30 })
    expect(clearShares(level(10), plate)).toEqual({ start: 1, end: 1 })
    // One end may ask for more than half where the other asks for less: each is said as it is.
    expect(clearShares(level(60), plate, { start: 0, end: 15 })).toEqual({ start: 22 / 60, end: 37 / 60 })
    expect(clearShares(level(0), plate)).toEqual({ start: 0.08, end: 0.08 })
    // The ends may run differently: each keeps what the plate reaches along it there.
    const turning = { length: 100, tangentAt: (t: number) => (t < 0.5 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 }) }
    expect(clearShares(turning, plate)).toEqual({ start: 0.22, end: 0.09 })
    // An arrowhead or a dot at an end takes its length of the line besides: the plate stays off it.
    expect(clearShares(level(100), plate, { start: 0, end: 15 })).toEqual({ start: 0.22, end: 0.37 })
    expect(clearShares(level(500), plate, { start: 15, end: 15 })).toEqual({ start: 0.08, end: 0.08 })
    expect(clearShares(level(400), plate, { start: 0, end: 15 })).toEqual({ start: 0.08, end: 0.0925 })

    expect(placedShare(0, { start: 0.22, end: 0.09 })).toBe(0.22)
    expect(placedShare(1, { start: 0.22, end: 0.09 })).toBe(0.91)
    expect(placedShare(0.5, { start: 0.22, end: 0.09 })).toBe(0.5)
    expect(placedShare(0.1, { start: 0.5, end: 0.5 })).toBe(0.5)
    // Where the two ends ask for the whole line between them, or more, nothing is clear of both.
    expect(nothingClear({ start: 0.5, end: 0.5 })).toBe(true)
    expect(nothingClear({ start: 22 / 30, end: 22 / 30 })).toBe(true)
    expect(nothingClear({ start: 0.62, end: 0.4 })).toBe(true)
    expect(nothingClear({ start: 0, end: 0.93 })).toBe(true)
    expect(nothingClear({ start: 22 / 60, end: 37 / 60 })).toBe(false)
    expect(nothingClear({ start: 0.22, end: 0.09 })).toBe(false)
    expect(nothingClear({ start: 0, end: 0 })).toBe(false)
    // Never less than 8%, whatever is asked.
    expect(placedShare(0, { start: 0, end: 0 })).toBe(0.08)
    expect(placedShare(1, { start: 0, end: 0 })).toBe(0.92)
  })

  it('keep the plate clear of what takes a press at an end of the line, measured on the screen', () => {
    // A level line of 400 units and an upright one, seen from straight above at `zoom` pixels a unit.
    const level = { pointAt: (t: number): Vec3 => ({ x: 400 * t, y: 0, z: 0 }) }
    const upright = { pointAt: (t: number): Vec3 => ({ x: 0, y: 0, z: 400 * t }) }
    const seen = (zoom: number) => (p: Vec3) => ({ x: p.x * zoom, y: p.z * zoom, unitsPerPixel: 1 / zoom })
    const plate = { halfWidth: 22, halfHeight: 9 }
    // The plate's near edge is 26 px from the end where its middle is half its width and 26 px along the line.
    for (const zoom of [0.5, 1, 1.34, 4]) {
      const clear = seenClearShares(level, plate, 26, seen(zoom))
      expect(clear.start, `zoom ${zoom}`).toBeCloseTo((22 + 26 / zoom) / 400, 4)
      expect(clear.end, `zoom ${zoom}`).toBeCloseTo((22 + 26 / zoom) / 400, 4)
      // Along an upright line the plate reaches by half its height.
      expect(seenClearShares(upright, plate, 26, seen(zoom)).start, `zoom ${zoom}`).toBeCloseTo((9 + 26 / zoom) / 400, 4)
    }
    // A line too short on the screen for the plate and the reach at both ends: each end asks for more than half
    // of it (half the plate and 26 px are 282 of its 400 units at a tenth of a pixel a unit): nothing is clear.
    const short = seenClearShares(level, plate, 26, seen(0.1))
    expect(short.start).toBeCloseTo((22 + 26 / 0.1) / 400, 4)
    expect(short.end).toBeCloseTo((22 + 26 / 0.1) / 400, 4)
    expect(nothingClear(short)).toBe(true)
    // Shorter still, the plate is clear of an end nowhere on the line: the whole of it.
    expect(seenClearShares(level, plate, 26, seen(0.05))).toEqual({ start: 1, end: 1 })
    // A short line of two legs, 50 px east and then 54 px south: the plate is clear of the start only well down
    // the second leg, past the middle of the line, and of the end only above that. Half the line for each was
    // the most once: the middle then counted as clear, with the plate 20 px from the line's start.
    const bent = { pointAt: (t: number): Vec3 => (t * 104 <= 50 ? { x: t * 104, y: 0, z: 0 } : { x: 50, y: 0, z: t * 104 - 50 }) }
    const wide = { halfWidth: 29.5, halfHeight: 12 }
    const corner = seenClearShares(bent, wide, 26, seen(1))
    expect(corner.start).toBeCloseTo((50 + 12 + Math.sqrt(26 ** 2 - 20.5 ** 2)) / 104, 3)
    expect(corner.start).toBeGreaterThan(0.7)
    expect(corner.end).toBeCloseTo((12 + 26) / 104, 3)
    expect(nothingClear(corner)).toBe(true)
    // Nothing is asked for no pixels, nor where the line is not seen.
    expect(seenClearShares(level, plate, 0, seen(1))).toEqual({ start: 0, end: 0 })
    expect(seenClearShares(level, plate, 26, () => null)).toEqual({ start: 0, end: 0 })
    // A label keeps clear of the wider of two askings at each end.
    expect(widerClear({ start: 0.08, end: 0.3 }, { start: 0.2, end: 0.1 })).toEqual({ start: 0.2, end: 0.3 })
    const both = widerClear(clearShares({ length: 400, tangentAt: () => ({ x: 1, y: 0, z: 0 }) }, plate), seenClearShares(level, plate, 26, seen(1)))
    expect(placedShare(0, both)).toBe(0.12)
    expect(placedShare(1, both)).toBe(0.88)
  })

  it('say how far along a route a point of it lies', () => {
    const line = route(labelled())
    expect(shareNearest(line, line.pointAt(0))).toBe(0)
    expect(shareNearest(line, line.pointAt(1))).toBe(1)
    expect(shareNearest(line, line.pointAt(0.3))).toBeCloseTo(0.3, 9)
    // A point beside the line is taken where the line comes nearest to it.
    const beside = line.pointAt(0.6)
    expect(shareNearest(line, { x: beside.x, y: beside.y + 40, z: beside.z + 25 })).toBeCloseTo(0.6, 9)
  })
})

describe("where a dragged label goes, and the app's own place (`draggedShare`)", () => {
  /** A line of 100 px: a place is within the magnet of the app's place when it is seen within 8 px of it. */
  const near = (home: number) => (share: number): boolean => Math.abs(share - home) * 100 <= LABEL_MAGNET_PX

  it("is the place nearest the pointer, kept clear of the ends, and the app's within 8 px of the app's place", () => {
    const clear = { start: 0.2, end: 0.3 }
    expect(draggedShare(0.4, clear, 0.5, near(0.5))).toBe(0.4)
    expect(draggedShare(0.05, clear, 0.5, near(0.5))).toBe(0.2)
    expect(draggedShare(0.95, clear, 0.5, near(0.5))).toBe(0.7)
    expect(draggedShare(0.43, clear, 0.5, near(0.5))).toBeUndefined()
    expect(draggedShare(0.58, clear, 0.5, near(0.5))).toBeUndefined()
    expect(draggedShare(0.41, clear, 0.5, near(0.5))).toBe(0.41)
    // A place that would be put within the magnet once it is kept clear is the app's too, as it always was.
    expect(draggedShare(0, { start: 0.45, end: 0.2 }, 0.5, near(0.5))).toBeUndefined()
    // With no place of the app's known there is no magnet: the place, kept clear.
    expect(draggedShare(0.5, clear, null, () => true)).toBe(0.5)
    expect(draggedShare(Number.NaN, clear, null, () => false)).toBe(0.5)
  })

  it("leaves the app's place to the app where it lies inside what a dragged text keeps clear of", () => {
    // The app put the text at 0.28, the middle of a longest leg that is a short one; a dragged text stands from
    // 0.35 to 0.75. On the app's side of that the text is the app's, wherever the pointer is there.
    const clear = { start: 0.35, end: 0.25 }
    const home = 0.28
    for (const wanted of [0.28, 0.22, 0.2, 0.19, 0.1, 0, 0.3, 0.34, 0.349]) {
      expect(draggedShare(wanted, clear, home, near(home)), `pointer at ${wanted}`).toBeUndefined()
    }
    // It leaves for the pointer's place once that place is clear, and is never thrown past the pointer.
    expect(draggedShare(0.35, clear, home, near(home))).toBeUndefined()
    expect(draggedShare(0.37, clear, home, near(home))).toBe(0.37)
    expect(draggedShare(0.6, clear, home, near(home))).toBe(0.6)
    // The far end is another matter: there it stops where it is clear, as any text does.
    expect(draggedShare(0.9, clear, home, near(home))).toBe(0.75)
    expect(draggedShare(1, clear, home, near(home))).toBe(0.75)
    // The same at the line's other end.
    const far = { start: 0.25, end: 0.35 }
    expect(draggedShare(0.78, far, 0.72, near(0.72))).toBeUndefined()
    expect(draggedShare(1, far, 0.72, near(0.72))).toBeUndefined()
    expect(draggedShare(0.66, far, 0.72, near(0.72))).toBeUndefined()
    expect(draggedShare(0.63, far, 0.72, near(0.72))).toBe(0.63)
    expect(draggedShare(0, far, 0.72, near(0.72))).toBe(0.25)
    // Where the two ends ask for the whole line between them nothing is clear, the middle neither: the text is
    // the app's wherever the pointer is.
    for (const none of [{ start: 0.5, end: 0.5 }, { start: 0.75, end: 0.37 }, { start: 1, end: 1 }]) {
      for (const wanted of [0, 0.28, 0.3, 0.45, 0.5, 0.8, 1]) {
        expect(draggedShare(wanted, none, home, near(home)), `pointer at ${wanted}`).toBeUndefined()
      }
    }
  })

  it("treats the place a person gave the text as it treats the app's: it stays there until the pointer's place is clear", () => {
    // A line of 500 px. A person put the text at 0.09 at a nearer zoom; at this one a dragged text stands from
    // 0.11 to 0.89, so its own place lies 10 px outside what is clear.
    const px = 500
    const nearOf = (place: number) => (share: number): boolean => Math.abs(share - place) * px <= LABEL_MAGNET_PX
    const clear = { start: 0.11, end: 0.11 }
    const own = { share: 0.09, near: nearOf(0.09) }
    // On its own side of what is clear it stays where it stood, whichever way the pointer goes: nothing to write.
    for (const wanted of [0.09, 0.082, 0.098, 0.1, 0.109, 0.05, 0]) {
      expect(draggedShare(wanted, clear, 0.5, nearOf(0.5), own), `pointer at ${wanted}`).toBe(0.09)
    }
    // With no place of its own the same pointer puts a text at the end of what is clear: that was the jump, 10 px
    // against a pointer that went 4 px towards the line's start.
    expect(draggedShare(0.082, clear, 0.5, nearOf(0.5))).toBe(0.11)
    // It leaves for the pointer's place once that place is clear, and stops at the far end as any text does.
    expect(draggedShare(0.11, clear, 0.5, nearOf(0.5), own)).toBe(0.11)
    expect(draggedShare(0.3, clear, 0.5, nearOf(0.5), own)).toBe(0.3)
    expect(draggedShare(0.97, clear, 0.5, nearOf(0.5), own)).toBe(0.89)
    // The app's place takes it within the magnet, as anywhere.
    expect(draggedShare(0.49, clear, 0.5, nearOf(0.5), own)).toBeUndefined()
    // The same at the line's other end.
    const far = { share: 0.91, near: nearOf(0.91) }
    expect(draggedShare(0.95, clear, 0.5, nearOf(0.5), far)).toBe(0.91)
    expect(draggedShare(0.9, clear, 0.5, nearOf(0.5), far)).toBe(0.91)
    expect(draggedShare(0.89, clear, 0.5, nearOf(0.5), far)).toBe(0.89)
    expect(draggedShare(0.02, clear, 0.5, nearOf(0.5), far)).toBe(0.11)
    // A place of its own that is clear holds nothing: the text follows the pointer everywhere, as it did.
    const inside = { share: 0.3, near: nearOf(0.3) }
    expect(draggedShare(0.31, clear, 0.5, nearOf(0.5), inside)).toBe(0.31)
    expect(draggedShare(0.05, clear, 0.5, nearOf(0.5), inside)).toBe(0.11)
    // The app's place and its own both outside what is clear, on the same side (a short leg at the line's start):
    // it stays where the person put it, and is the app's within the magnet of the app's place.
    const corner = { start: 0.35, end: 0.25 }
    const beside = { share: 0.32, near: nearOf(0.32) }
    expect(draggedShare(0.33, corner, 0.28, nearOf(0.28), beside)).toBe(0.32)
    expect(draggedShare(0.2, corner, 0.28, nearOf(0.28), beside)).toBe(0.32)
    expect(draggedShare(0.29, corner, 0.28, nearOf(0.28), beside)).toBeUndefined()
    expect(draggedShare(0.4, corner, 0.28, nearOf(0.28), beside)).toBe(0.4)
  })

  it('where nothing is clear, keeps the place a person gave the text through a press that travels a little', () => {
    // A line of 58 px with nothing clear of both ends. The app's place is its middle; a person put the text at
    // 0.3 at a nearer zoom, 11.6 px from it.
    const px = 58
    const nearOf = (place: number) => (share: number): boolean => Math.abs(share - place) * px <= LABEL_MAGNET_PX
    const none = { start: 0.7, end: 0.7 }
    const own = { share: 0.3, near: nearOf(0.3) }
    expect(heldFast(none, 0.5, nearOf(0.5))).toBe(true)
    // 4 px towards the app's place is within the magnet of it (7.6 px) and still within reach of where the text
    // stood: it stays. So it does anywhere else on the line.
    for (const wanted of [0.3, 0.3 + 4 / px, 0.3 - 4 / px, 0.3 + 7.5 / px, 0, 0.1, 0.8, 1]) {
      expect(draggedShare(wanted, none, 0.5, nearOf(0.5), own), `pointer at ${wanted}`).toBe(0.3)
    }
    // Carried out of that reach and onto the app's place it is the app's again.
    for (const wanted of [0.3 + 8.5 / px, 0.5, 0.55, 0.5 + 7.5 / px]) {
      expect(draggedShare(wanted, none, 0.5, nearOf(0.5), own), `pointer at ${wanted}`).toBeUndefined()
    }
    // And past the app's place, where the person put it again.
    expect(draggedShare(0.5 + 9 / px, none, 0.5, nearOf(0.5), own)).toBe(0.3)
    // A text with no place of its own is the app's wherever the pointer is.
    for (const wanted of [0, 0.3, 0.5, 1]) expect(draggedShare(wanted, none, 0.5, nearOf(0.5)), `pointer at ${wanted}`).toBeUndefined()
    // A place of its own that has come to lie within the magnet of the app's place (5 px from it, since a zoom
    // out) is held by its own reach first: only a drag through the app's place and on gives it back.
    const close = { share: 0.5 - 5 / px, near: nearOf(0.5 - 5 / px) }
    for (const wanted of [close.share, 0.5, close.share + 4 / px, close.share - 4 / px, close.share + 7.5 / px]) {
      expect(draggedShare(wanted, none, 0.5, nearOf(0.5), close), `pointer at ${wanted}`).toBe(close.share)
    }
    expect(draggedShare(close.share + 8.5 / px, none, 0.5, nearOf(0.5), close)).toBeUndefined()
    // The same where something is clear but all of it lies within the magnet of the app's place.
    const tight = { start: 0.45, end: 0.47 }
    expect(heldFast(tight, 0.5, nearOf(0.5))).toBe(true)
    expect(draggedShare(0.3 + 4 / px, tight, 0.5, nearOf(0.5), own)).toBe(0.3)
    expect(draggedShare(0.5, tight, 0.5, nearOf(0.5), own)).toBeUndefined()
  })

  it("says when a text can go nowhere but to the app's place (`heldFast`), in words a person reads", () => {
    // Everything that is clear lies within the magnet: a line that is short on the screen.
    expect(heldFast({ start: 0.5, end: 0.5 }, 0.5, near(0.5))).toBe(true)
    expect(heldFast({ start: 0.45, end: 0.47 }, 0.5, near(0.5))).toBe(true)
    // Room on one side, or on both; and a little room that is far from the app's place.
    expect(heldFast({ start: 0.45, end: 0.3 }, 0.5, near(0.5))).toBe(false)
    expect(heldFast({ start: 0.2, end: 0.2 }, 0.5, near(0.5))).toBe(false)
    expect(heldFast({ start: 0.5, end: 0.45 }, 0.28, near(0.28))).toBe(false)
    // Nothing clear of both ends at all: held, wherever the app's place is. (The middle counted as clear once.)
    expect(heldFast({ start: 0.5, end: 0.5 }, 0.28, near(0.28))).toBe(true)
    expect(heldFast({ start: 0.75, end: 0.37 }, 0.28, near(0.28))).toBe(true)
    expect(heldFast({ start: 0.5, end: 0.5 }, null, () => true)).toBe(false)
    for (const sentence of Object.values(LABEL_SAYS)) {
      expect(sentence).toMatch(/^[A-Z][^A-Z]*\.$/)
      expect(sentence).not.toMatch(/label|edge|waypoint|routing|share/i)
    }
    expect(LABEL_SAYS.zoomIn).toBe("Zoom in to move this text.")
  })
})

describe('where the router puts a label', () => {
  it('is where it always was for a connector that says no place: the middle of its one leg', () => {
    const doc = labelled()
    expect(doc.edges.e_ab).not.toHaveProperty('labelAlong')
    // Client > Route runs level from (-120, 0) to (-35, 0).
    expect(route(doc).labelAt).toMatchObject({ x: -77.5, z: 0 })
    expect(appLabelPlace(doc, 'e_ab')).toEqual(route(doc).labelAt)
  })

  it('is the point at that share of the line for every kind of line, with and without bend points', () => {
    for (const routing of KINDS_OF_LINE) {
      for (const waypoints of [undefined, BENDS]) {
        for (const share of SHARES) {
          const doc = labelled(share, (e) => {
            e.routing = routing
            if (waypoints) e.waypoints = waypoints.map((p) => ({ ...p }))
          })
          const line = route(doc)
          const where = `${routing}, ${waypoints ? 'two bend points' : 'no bend point'}, ${share}`
          expect(line.labelAt, where).toEqual(line.pointAt(share))
          // On the drawn line, that far along it.
          expect(shareNearest(line, line.labelAt), where).toBeCloseTo(share, 6)
        }
      }
    }
  })

  it('is measured along the line as it rises between two layers', () => {
    for (const share of [0.1, 0.5, 0.9]) {
      const doc = onTwoLayers(share)
      const line = route(doc, 'e_up')
      expect(line.labelAt).toEqual(line.pointAt(share))
      const [from, to] = [line.pointAt(0).y, line.pointAt(1).y]
      expect(to).toBeGreaterThan(from)
      expect(line.labelAt.y).toBeGreaterThanOrEqual(from)
      expect(line.labelAt.y).toBeLessThanOrEqual(to)
    }
    // Further along is further up, or as far up: the share runs with the line.
    expect(route(onTwoLayers(0.9), 'e_up').labelAt.y).toBeGreaterThan(route(onTwoLayers(0.1), 'e_up').labelAt.y)
  })

  it('takes what is no share in memory for no place at all', () => {
    const usual = route(labelled()).labelAt
    for (const wrong of [Number.NaN, 2, -0.5, Number.POSITIVE_INFINITY, '0.5' as unknown as number]) {
      expect(route(labelled(wrong)).labelAt, String(wrong)).toEqual(usual)
    }
  })

  it('keeps the label at its share when a shape moves and the line is routed anew', () => {
    const doc = labelled(0.25, (e) => {
      e.routing = 'orthogonal'
    })
    useDoc.getState().setDocument(doc)
    const was = route(doc)
    useDoc.getState().updateNode('n_b', { position: { x: 40, z: 180 } })
    const now = route(useDoc.getState().doc)
    expect(edge().labelAlong).toBe(0.25)
    expect(now.length).toBeGreaterThan(was.length + 50)
    expect(now.labelAt).toEqual(now.pointAt(0.25))
    expect(apart(now.labelAt, was.labelAt)).toBeGreaterThan(5)
  })

  it('says where the app would put a label that a person put elsewhere: lane and all', () => {
    // Two connectors between the same two shapes run in lanes beside each other.
    const doc = labelled(0.2, (_e, d) => {
      d.edges.e_twin = createEdge({ id: 'e_twin', source: 'n_a', target: 'n_b', label: 'again' })
    })
    const plain = labelled(undefined, (_e, d) => {
      d.edges.e_twin = createEdge({ id: 'e_twin', source: 'n_a', target: 'n_b', label: 'again' })
    })
    expect(route(doc).labelAt).not.toEqual(route(plain).labelAt)
    expect(appLabelPlace(doc, 'e_ab')).toEqual(route(plain).labelAt)
    // The lane is off the line a connector would take alone.
    expect(route(plain).labelAt.z).not.toBe(0)
    expect(route(doc).points).toEqual(route(plain).points)
    expect(appLabelPlace(doc, 'nothing')).toBeNull()
  })
})

describe('a file', () => {
  it('keeps a number from 0 to 1 as written, after the text, and reads it back with no repair', () => {
    for (const share of [0, 0.08, 0.31416, 0.92, 1]) {
      const text = serializeDocument(labelled(share))
      expect(text).toMatch(new RegExp(`"label": "checks",\\s+"labelAlong": ${share},\\s+"style"`))
      const read = parseDocument(text)
      expect(read.warnings).toEqual([])
      expect(read.repairs).toBe(0)
      expect(read.doc.edges.e_ab.labelAlong).toBe(share)
      expect(serializeDocument(read.doc)).toBe(text)
    }
  })

  it('drops anything else with one warning, and leaves no key behind', () => {
    for (const wrong of [1.5, -0.1, 12345, '0.5', 'garbage', '', true, false, [], [0.5], {}, { at: 0.5 }]) {
      const input = JSON.parse(serializeDocument(labelled(0.5)))
      input.edges.e_ab.labelAlong = wrong
      const read = parseDocument(input)
      const where = JSON.stringify(wrong)
      expect(read.warnings, where).toHaveLength(1)
      expect(read.warnings[0], where).toMatch(/^Connector "e_ab": "labelAlong" was .+, not a number from 0 to 1; ignored\.$/)
      expect(Object.hasOwn(read.doc.edges.e_ab, 'labelAlong'), where).toBe(false)
      // What is left is a sound document that says nothing more when it is read again.
      expect(parseDocument(serializeDocument(read.doc)).warnings, where).toEqual([])
    }
  })

  it('reads an empty place as no place, without a word, and negative zero as zero', () => {
    const empty = JSON.parse(serializeDocument(labelled(0.5)))
    empty.edges.e_ab.labelAlong = null
    const read = parseDocument(empty)
    expect(read.warnings).toEqual([])
    expect(Object.hasOwn(read.doc.edges.e_ab, 'labelAlong')).toBe(false)
    const zero = labelled(-0)
    expect(Object.is(parseDocument(zero).doc.edges.e_ab.labelAlong, 0)).toBe(true)
  })

  it('of before opens as it was: no place anywhere, and none is written', () => {
    for (const id of ['tiny', 'dev-workflow', 'ticket-to-pull-request', 'agent-platform-2027']) {
      const doc = loadSample(id)!
      const text = serializeDocument(doc)
      expect(text, id).not.toContain('labelAlong')
      const read = parseDocument(text)
      expect(read.warnings, id).toEqual([])
      for (const one of Object.values(read.doc.edges)) expect(Object.hasOwn(one, 'labelAlong'), `${id} ${one.id}`).toBe(false)
    }
  })
})

describe('a new connector, and a copy', () => {
  it('createEdge keeps a share from 0 to 1 when it is given, and nothing else', () => {
    expect(createEdge({ source: 'a', target: 'b', labelAlong: 0.4 }).labelAlong).toBe(0.4)
    expect(createEdge({ source: 'a', target: 'b', labelAlong: 0 }).labelAlong).toBe(0)
    for (const wrong of [undefined, 1.2, -0.01, Number.NaN]) {
      expect(Object.hasOwn(createEdge({ source: 'a', target: 'b', labelAlong: wrong }), 'labelAlong'), String(wrong)).toBe(false)
    }
  })

  it('copy and paste keep the place: through the clipboard text and into the document', () => {
    const doc = labelled(0.3)
    const copied = buildFragment(doc, ['n_a', 'n_b'], doc.layers[0].id)!
    expect(copied.edges.map((e) => e.labelAlong)).toEqual([0.3])
    const pasted = parseFragment(serializeFragment(copied))!
    expect(pasted.edges).toHaveLength(1)
    expect(pasted.edges[0].labelAlong).toBe(0.3)
    expect(pasted.edges[0].label).toBe('checks')

    useDoc.getState().setDocument(doc)
    const made = useDoc.getState().insertFragment({ nodes: pasted.nodes, edges: pasted.edges }, { offset: { x: 0, z: 300 }, fallbackLayerId: doc.layers[0].id })
    expect(made.edgeIds).toHaveLength(1)
    const copy = edge(made.edgeIds[0])
    expect(copy.labelAlong).toBe(0.3)
    // The copy's label stands at the same share of its own line.
    const line = route(useDoc.getState().doc, copy.id)
    expect(line.labelAt).toEqual(line.pointAt(0.3))
  })

  it('a clipboard text that says no usable place pastes a connector without one', () => {
    const doc = labelled(0.3)
    for (const wrong of [1.7, -1, '0.3', null, [0.3]]) {
      const text = JSON.parse(serializeFragment(buildFragment(doc, ['n_a', 'n_b'], doc.layers[0].id)!))
      text.edges[0].labelAlong = wrong
      const pasted = parseFragment(JSON.stringify(text))!
      expect(Object.hasOwn(pasted.edges[0], 'labelAlong'), JSON.stringify(wrong)).toBe(false)
    }
  })
})

describe('Reverse direction', () => {
  const reverse = styleCommands().find((def) => def.id === 'style.reverse')!
  const ways: Array<[string, () => void]> = [
    ['the command', () => void reverse.run()],
    ["this seat's fallback", () => reverseEdges(['e_ab'])],
  ]

  it('hands the place on as 1 minus what it was, and no place where there was none', () => {
    const turned = reversedEdge({ ...createEdge({ source: 'a', target: 'b' }), labelAlong: 0.25 })
    expect(turned.labelAlong).toBe(0.75)
    expect(Object.hasOwn(reversedEdge(createEdge({ source: 'a', target: 'b' })), 'labelAlong')).toBe(false)
  })

  it('keeps the label where it stands, for every kind of line, in one undo step', () => {
    for (const [name, run] of ways) {
      for (const routing of KINDS_OF_LINE) {
        for (const waypoints of [undefined, BENDS]) {
          const where = `${name}: ${routing}, ${waypoints ? 'two bend points' : 'no bend point'}`
          const before = labelled(0.25, (e) => {
            e.routing = routing
            if (waypoints) e.waypoints = waypoints.map((p) => ({ ...p }))
          })
          useDoc.getState().setDocument(before)
          const stood = route(before).labelAt
          run()
          expect(edge().source.nodeId, where).toBe('n_b')
          expect(edge().labelAlong, where).toBe(0.75)
          expect(past(), where).toBe(1)
          // The line is the same line the other way round, for a right-angled line through bend points too
          // (the model's `reversedInPlace`): the label is on the spot it was on.
          const turned = route(useDoc.getState().doc)
          expect(turned.length, where).toBeCloseTo(route(before).length, 6)
          expect(turned.labelAt, where).toEqual(turned.pointAt(0.75))
          expect(apart(turned.labelAt, stood), where).toBeLessThan(0.01)
          useDoc.getState().undo()
          expect(useDoc.getState().doc, where).toEqual(before)
          // And round again: the very number it had.
          run()
          run()
          expect(edge().labelAlong, where).toBe(0.25)
        }
      }
    }
  })

  it('keeps the label on its spot where the walk from the other end would put a corner elsewhere', () => {
    // Walked from its other end, the corner by the shape the line now ends on would stand 2 units off (at the
    // stub's 28), and the label with it: the turn holds the line where it is drawn.
    const before = labelled(0.25, (e) => {
      e.waypoints = BENDS_BY_AN_END.map((p) => ({ ...p }))
    })
    useDoc.getState().setDocument(before)
    const stood = route(before).labelAt
    reverse.run()
    const turned = route(useDoc.getState().doc)
    expect(edge().labelAlong).toBe(0.75)
    expect(turned.labelAt).toEqual(turned.pointAt(0.75))
    expect(apart(turned.labelAt, stood)).toBeLessThan(0.01)
  })

  it('stands on the very spot on every connector of the examples that ship', () => {
    let tried = 0
    for (const id of ['ticket-to-pull-request', 'agent-platform-2027', 'dev-workflow', 'ai-software-factory']) {
      const doc = loadSample(id)!
      for (const one of Object.values(doc.edges)) {
        for (const share of [0.25, 0.7]) {
          const put = { ...one, labelAlong: share }
          const was = getRoutes({ ...doc, edges: { ...doc.edges, [one.id]: put } }).get(one.id)
          const now = getRoutes({ ...doc, edges: { ...doc.edges, [one.id]: { ...put, ...reversedEdge(put) } } }).get(one.id)
          if (!was || !now) continue
          tried++
          expect(apart(now.labelAt, was.labelAt), `${id} ${one.id} at ${share}`).toBeLessThan(0.01)
        }
      }
    }
    expect(tried).toBeGreaterThan(280)
  })

  it('leaves a connector with no place of its own without one', () => {
    for (const [name, run] of ways) {
      useDoc.getState().setDocument(labelled())
      run()
      expect(edge().source.nodeId, name).toBe('n_b')
      expect(Object.hasOwn(edge(), 'labelAlong'), name).toBe(false)
    }
  })
})

describe('an emptied text forgets the place', () => {
  it("from the panel's field: the key goes with the text, in one undo step", () => {
    const before = labelled(0.3)
    useDoc.getState().setDocument(before)
    setEdgeLabel(['e_ab'], '')
    expect(edge().label).toBe('')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toEqual(before)
    expect(edge().labelAlong).toBe(0.3)
  })

  it('from the editor on the line, also when the text typed so far was kept along the way', () => {
    const before = labelled(0.3)
    useDoc.getState().setDocument(before)
    expect(commitLabel({ type: 'edge', id: 'e_ab' }, '   ')).toBe('changed')
    expect(edge().label).toBe('')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toEqual(before)

    // The editor keeps what is typed in the document while it is open, with no undo step; the end is one step.
    expect(keepLabel({ type: 'edge', id: 'e_ab' }, 'che')).toBe(true)
    expect(keepLabel({ type: 'edge', id: 'e_ab' }, '')).toBe(true)
    expect(edge().labelAlong).toBe(0.3)
    expect(commitLabel({ type: 'edge', id: 'e_ab' }, '', { from: 'checks' })).toBe('changed')
    expect(edge().label).toBe('')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(edge()).toEqual(before.edges.e_ab)
  })

  /** A hand-off that is taken for the outcome "risky" and wears that word, put a third of the way along by a person. */
  function risky(): ArchDocument {
    const doc = factoryDoc(
      [{ id: 'Chat', role: 'source' }, { id: 'Risk router', outcomes: { routine: 0.75, urgent: 0.25 } }, { id: 'Queue' }],
      [
        { id: 'e1', from: 'Chat', to: 'Risk router' },
        { id: 'e2', from: 'Risk router', to: 'Queue', on: 'risky' },
      ],
    )
    doc.edges.e2.label = 'risky'
    doc.edges.e2.labelAlong = 0.3
    return doc
  }

  it('by a patch of the store, whoever lays it: the key goes with the text, and any other patch keeps it', () => {
    const before = labelled(0.3)
    useDoc.getState().setDocument(before)
    useDoc.getState().updateEdge('e_ab', { routing: 'straight' })
    useDoc.getState().updateEdge('e_ab', { label: 'tests' })
    expect(edge()).toMatchObject({ label: 'tests', labelAlong: 0.3, routing: 'straight' })
    useDoc.getState().updateEdges(['e_ab'], { label: '' })
    expect(edge().label).toBe('')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(past()).toBe(3)
    useDoc.getState().undo()
    expect(edge()).toMatchObject({ label: 'tests', labelAlong: 0.3 })
  })

  it("in AI factory, when a connector stops being a hand-off and its outcome's word goes with the outcome (`roleChange`)", () => {
    const before = risky()
    useDoc.getState().setDocument(before)
    const patch = roleChange(before, before.edges.e2, 'uses')
    expect(patch.label).toBe('')
    useDoc.getState().updateEdge('e2', patch)
    expect(edge('e2').label).toBe('')
    expect(Object.hasOwn(edge('e2'), 'labelAlong')).toBe(false)
    expect(past()).toBe(1)
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toEqual(before)
    expect(edge('e2').labelAlong).toBe(0.3)
    // A word of the person's own is not the outcome's: it stays, and so does its place.
    const own = risky()
    own.edges.e2.label = 'to the queue'
    useDoc.getState().setDocument(own)
    useDoc.getState().updateEdge('e2', roleChange(own, own.edges.e2, 'uses'))
    expect(edge('e2')).toMatchObject({ label: 'to the queue', labelAlong: 0.3 })
  })

  it('in AI factory, by the fix "Take it for any outcome": the word goes, and its place with it', () => {
    const before = risky()
    const fix = adviseFactory(before, readFactory(before))
      .find((finding) => finding.code === 'outcomeNeverGiven')
      ?.fixes.find((one) => one.id === 'anyOutcome')
    expect(fix?.label).toBe('Take it for any outcome')
    const after = produce(before, (draft) => void fix!.apply(draft))
    expect(after.edges.e2.factory?.on).toBe('')
    expect(after.edges.e2.label).toBe('')
    expect(Object.hasOwn(after.edges.e2, 'labelAlong')).toBe(false)
    expect(before.edges.e2.labelAlong).toBe(0.3)
    // A word of the person's own stays where it was put.
    const own = risky()
    own.edges.e2.label = 'to the queue'
    const kept = produce(own, (draft) => void adviseFactory(own, readFactory(own)).find((finding) => finding.code === 'outcomeNeverGiven')!.fixes.find((one) => one.id === 'anyOutcome')!.apply(draft))
    expect(kept.edges.e2).toMatchObject({ label: 'to the queue', labelAlong: 0.3 })
  })

  it('a text typed after that stands where the app puts it', () => {
    useDoc.getState().setDocument(labelled(0.3))
    commitLabel({ type: 'edge', id: 'e_ab' }, '')
    commitLabel({ type: 'edge', id: 'e_ab' }, 'tests')
    expect(edge().label).toBe('tests')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(route(useDoc.getState().doc).labelAt).toMatchObject({ x: -77.5, z: 0 })
  })

  it('another text keeps the place, by either way', () => {
    useDoc.getState().setDocument(labelled(0.3))
    setEdgeLabel(['e_ab'], 'tests')
    expect(edge()).toMatchObject({ label: 'tests', labelAlong: 0.3 })
    expect(commitLabel({ type: 'edge', id: 'e_ab' }, 'lint')).toBe('changed')
    expect(edge()).toMatchObject({ label: 'lint', labelAlong: 0.3 })
  })

  it('emptying the text of a connector with no place of its own is the edit it always was', () => {
    setEdgeLabel(['e_ab'], '')
    expect(edge().label).toBe('')
    expect(Object.hasOwn(edge(), 'labelAlong')).toBe(false)
    expect(past()).toBe(1)
  })
})

describe('a run', () => {
  it('does not change with where a label stands: nothing a run depends on is touched', () => {
    const doc = loadSample('ticket-to-pull-request')!
    const basis = readFactory(doc).basis
    let moved = 0
    for (const one of Object.values(doc.edges)) {
      if (one.label.trim() === '') continue
      moved++
      for (const share of [0.08, 0.5, 0.92]) {
        const put: ArchDocument = { ...doc, edges: { ...doc.edges, [one.id]: { ...one, labelAlong: share } } }
        expect(readFactory(put).basis, `${one.id} at ${share}`).toBe(basis)
      }
    }
    expect(moved).toBe(8)
  })
})

describe('an SVG', () => {
  /** The middle of the plate the SVG draws under a connector's text. */
  function plateOf(svg: string, id: string): { x: number; y: number } {
    const group = svg.slice(svg.indexOf(`data-label-for="${id}"`))
    const rect = /<rect([^>]*)\/>/.exec(group)
    if (!rect) throw new Error(`no plate for ${id}`)
    const number = (name: string): number => Number(new RegExp(`\\b${name}="([^"]+)"`).exec(rect[1])![1])
    return { x: number('x') + number('width') / 2, y: number('y') + number('height') / 2 }
  }

  it('has the label where the stage has it', () => {
    const usual = plateOf(renderSvg(labelled()).svg, 'e_ab')
    expect(usual.x).toBeCloseTo(-77.5, 1)
    for (const share of [0.2, 0.85]) {
      const doc = labelled(share)
      const at = route(doc).labelAt
      const plate = plateOf(renderSvg(doc).svg, 'e_ab')
      expect(plate.x).toBeCloseTo(at.x, 1)
      expect(plate.y).toBeCloseTo(at.z, 1)
      expect(Math.abs(plate.x - usual.x)).toBeGreaterThan(20)
    }
  })
})
