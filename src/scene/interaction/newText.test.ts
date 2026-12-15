// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../../commands/defs/testkit'
import { dropArmedShape } from '../../commands/place'
import { FONT_STEPS } from '../../commands/styleOps'
import { createNode } from '../../model/defaults'
import { scaledFontSize, SHAPE_TEXT_SIZE } from '../../model/textSize'
import type { NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { FONT_SIZE_MAX } from '../../ui/inspector/quickActions'
import { addShapeAt } from '../overlay/contextMenu'
import { MIN_FONT_PX } from '../overlay/labelPlacement'
import { placeShape } from './create'
import { grownToRead, NEW_TEXT_MOST, NEW_TEXT_PX } from './newText'

/**
 * A new free text is as large as its words read where it is dropped: the rule by itself, and the three ways a
 * person drops a text (a press with the text in the hand, Enter with it in the hand, the stage's own menu),
 * against a stand-in view that looks straight down and shows the drawing at `view.zoom` px a unit.
 */
const view = vi.hoisted(() => ({ zoom: 1 }))
vi.mock('../bridge', async (original) => ({
  ...(await original<typeof import('../bridge')>()),
  worldToScreen: (p: { x: number; z: number }) => ({ x: p.x * view.zoom, y: p.z * view.zoom, behind: false }),
  screenToPlane: (x: number, y: number, planeY: number) => ({ x: x / view.zoom, y: planeY, z: y / view.zoom }),
  stagePoint: (planeY: number) => ({ x: 0, y: planeY, z: 0 }),
}))

/** A free text as it is made: 200 by 44, its words 20 tall. */
const made = (): NodeItem => createNode({ kind: 'text', layerId: 'layer' })
/** How tall the words of a text stand on the page in the stand-in view, in px. */
const onPage = (text: Pick<NodeItem, 'style'>): number => text.style.fontSize * view.zoom
/** The shape that was added last. */
const last = (): NodeItem => Object.values(useDoc.getState().doc.nodes).at(-1)!

describe('the size at which a new free text reads', () => {
  it('is the size it is made at where its words stand 16 px or more: at 100 and at 80 per cent nothing is changed', () => {
    expect([made().style.fontSize, made().size.width, made().size.depth, NEW_TEXT_PX]).toEqual([20, 200, 44, 16])
    for (const scale of [4, 1, 0.8]) expect(grownToRead(made(), scale), `at ${scale}`).toBeUndefined()
  })

  it('is the first step of the ladder of text sizes at which the words stand 16 px, and the box grows by as much', () => {
    expect(grownToRead(made(), 0.79)).toMatchObject({ style: { fontSize: 24 }, size: { width: 240, depth: 53 } })
    expect(grownToRead(made(), 0.5)).toMatchObject({ style: { fontSize: 32 }, size: { width: 320, depth: 70 } })
    expect(grownToRead(made(), 0.32)).toMatchObject({ style: { fontSize: 64 }, size: { width: 640, depth: 141 } })
    // A drawing seen whole at 17 per cent: the example as a first visit opens it.
    expect(grownToRead(made(), 0.17)).toMatchObject({ style: { fontSize: 96 }, size: { width: 960, depth: 211 } })
    for (const scale of [0.79, 0.5, 0.32, 0.17, 0.125]) {
      const { fontSize } = grownToRead(made(), scale)!.style
      expect(FONT_STEPS, `at ${scale}`).toContain(fontSize)
      expect(fontSize * scale, `at ${scale}`).toBeGreaterThanOrEqual(NEW_TEXT_PX)
    }
  })

  it('past the ladder it is the whole number at which the words stand 16 px, and never more than the field of a text’s size takes', () => {
    expect(FONT_STEPS.at(-1)).toBe(128)
    expect(grownToRead(made(), 0.1)).toMatchObject({ style: { fontSize: 160 }, size: { width: 1600, depth: 352 } })
    expect(grownToRead(made(), 0.09)).toMatchObject({ style: { fontSize: 178 }, size: { width: 1780, depth: 392 } })
    expect(grownToRead(made(), 0.01)).toMatchObject({ style: { fontSize: 200 }, size: { width: 2000, depth: 440 } })
    expect(NEW_TEXT_MOST).toBe(FONT_SIZE_MAX)
  })

  it('keeps everything else of the text: what it answers is the text’s whole size and whole style, and the text it was asked of is untouched', () => {
    const text = made()
    const grown = grownToRead(text, 0.5)!
    expect(grown.style).toEqual({ ...text.style, fontSize: 32 })
    expect(grown.size).toEqual({ ...text.size, width: 320, depth: 70 })
    expect([text.style.fontSize, text.size.width]).toEqual([20, 200])
  })

  it('is the size it is made at where the view gives no scale', () => {
    for (const scale of [null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(grownToRead(made(), scale), `at ${scale}`).toBeUndefined()
  })

  it('is never under the least letters of the field the words are typed in: the field of a new text is the text’s own size', () => {
    expect(NEW_TEXT_PX).toBeGreaterThanOrEqual(MIN_FONT_PX)
  })
})

describe('a drop on a drawing that says 20 for the text on its shapes', () => {
  /** The size of a free text in the share of that drawing. */
  const SHARE = scaledFontSize(made().style.fontSize, SHAPE_TEXT_SIZE, 20)
  beforeEach(() => {
    resetApp()
    useDoc.getState().setShapeTextSize(20)
  })
  /** The sizes of what a press, Enter and the stage’s own menu drop, each with that kind in the hand. */
  const dropped = (kind: 'text' | 'box'): number[] => {
    placeShape({ kind }, { x: 400, z: 300 }, false)
    const pressed = last().style.fontSize
    useUI.getState().startPlacing({ kind })
    dropArmedShape()
    const entered = last().style.fontSize
    addShapeAt(kind, { x: 40, y: 30 })
    return [pressed, entered, last().style.fontSize]
  }

  it('a box comes at 20 by each of the three', () => {
    view.zoom = 1
    expect(dropped('box')).toEqual([20, 20, 20])
  })

  it('a free text comes in the share of the drawing where its words read so: at 100 per cent, and at 75 per cent, where a text of the usual size is given a smaller step', () => {
    view.zoom = 1
    expect(dropped('text')).toEqual([SHARE, SHARE, SHARE])
    view.zoom = 0.75
    expect(grownToRead(made(), view.zoom)?.style.fontSize).toBeLessThan(SHARE)
    expect(dropped('text')).toEqual([SHARE, SHARE, SHARE])
  })

  it('a free text is larger than the share where its words would not read: at 17 per cent it comes at the step at which they do', () => {
    view.zoom = 0.17
    expect(dropped('text')).toEqual([96, 96, 96])
  })
})

describe('a free text dropped on a drawing that is seen whole, at 17 per cent', () => {
  beforeEach(() => {
    resetApp()
    view.zoom = 0.17
  })

  it('by a press with the text in the hand: its words stand 16 px or more on the page, it is selected and open for typing, and one Undo takes it', () => {
    const shapes = Object.keys(useDoc.getState().doc.nodes).length
    const id = placeShape({ kind: 'text' }, { x: 400, z: 300 }, false)!
    const text = useDoc.getState().doc.nodes[id]
    expect(text).toMatchObject({ kind: 'text', position: { x: 400, z: 300 }, style: { fontSize: 96, bold: true }, size: { width: 960, depth: 211 } })
    expect(onPage(text)).toBeGreaterThanOrEqual(NEW_TEXT_PX)
    expect([useUI.getState().selection.nodeIds, useUI.getState().editing]).toEqual([[id], { type: 'node', id }])
    useDoc.getState().undo()
    expect(Object.keys(useDoc.getState().doc.nodes)).toHaveLength(shapes)
  })

  it('by Enter with the text in the hand', () => {
    useUI.getState().startPlacing({ kind: 'text' })
    expect(dropArmedShape()).toBe(true)
    expect(last()).toMatchObject({ kind: 'text', style: { fontSize: 96 }, size: { width: 960, depth: 211 } })
    expect(useUI.getState().editing).toEqual({ type: 'node', id: last().id })
  })

  it('by the stage’s own menu', () => {
    const id = addShapeAt('text', { x: 40, y: 30 })!
    expect(useDoc.getState().doc.nodes[id]).toMatchObject({ kind: 'text', style: { fontSize: 96 }, size: { width: 960, depth: 211 } })
  })

  it('at 100 per cent each of the three drops it as it is made', () => {
    view.zoom = 1
    placeShape({ kind: 'text' }, { x: 400, z: 300 }, false)
    expect(last()).toMatchObject({ style: { fontSize: 20 }, size: { width: 200, depth: 44 } })
    useUI.getState().startPlacing({ kind: 'text' })
    dropArmedShape()
    expect(last()).toMatchObject({ style: { fontSize: 20 }, size: { width: 200, depth: 44 } })
    addShapeAt('text', { x: 40, y: 30 })
    expect(last()).toMatchObject({ style: { fontSize: 20 }, size: { width: 200, depth: 44 } })
  })

  it('every other kind lands as it is made, a sticky note too, and a text of a person’s own as it was kept', () => {
    for (const kind of ['roundedBox', 'note', 'zone'] as const) {
      const as = createNode({ kind, layerId: 'layer' })
      placeShape({ kind }, { x: 0, z: 0 }, false)
      expect([last().kind, last().size, last().style], kind).toEqual([kind, as.size, as.style])
    }
    const own = { kind: 'text' as const, label: 'Kept', size: { width: 120, depth: 30, height: 0 }, style: { ...made().style, fontSize: 12 } }
    placeShape({ own }, { x: 0, z: 0 }, false)
    expect(last()).toMatchObject({ kind: 'text', label: 'Kept', size: { width: 120, depth: 30 }, style: { fontSize: 12 } })
  })
})
