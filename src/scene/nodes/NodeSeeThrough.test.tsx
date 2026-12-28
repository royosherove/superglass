// @vitest-environment jsdom
import { act, createElement } from 'react'
import type { Color, Material, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The wireframe of the 3D view under a set that draws lines by hand (src/freehand/wireframe.ts): the real shape
 * components on the stage of ringStage.testkit.tsx. What is checked is which materials turn see-through and that
 * every other material stays as it is painted with the switch off. How it looks is checked against the running
 * app (e2e/hand-drawn-wireframe.spec.ts).
 */

/** The ink that each text of the stage was asked in, in the order of the asking. */
const inks = vi.hoisted((): { text: string; color?: string }[] => [])

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => {
  const { drei } = await import('./ringLooks.testkit')
  type TextAsked = Parameters<typeof drei.Text>[0] & { color?: string }
  // The stand-in of a text, which also keeps the ink that each text was asked in.
  const Text = (asked: TextAsked) => {
    inks.push({ text: String(asked.children), color: asked.color })
    return createElement(drei.Text, asked)
  }
  return { ...drei, Text }
})
// A name by the pen is asked in an ink too, and stands in the same list.
vi.mock('./penText', async (original) => {
  const real = await original<typeof import('./penText')>()
  const PenText = (asked: Parameters<typeof real.PenText>[0]) => {
    inks.push({ text: asked.text, color: asked.color })
    return createElement(real.PenText, asked)
  }
  return { ...real, PenText }
})

import { lineColor } from '../../freehand/ink'
import { freehandSet } from '../../freehand/on'
import { WIREFRAME_WASH } from '../../freehand/wireframe'
import { INK_DARK, INK_LIGHT, inkFor, resolveTextColor } from '../../model/colors'
import { createDocument, createNode } from '../../model/defaults'
import { SHAPE_KINDS } from '../../model/shapeFilter'
import type { NodeItem, ShapeKind } from '../../model/types'
import { FIRST_RUN_SAMPLE, loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useWireframe } from '../../store/wireframeOn'
import { LINE_BY_HAND } from './freehandLine'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'
import { WIRE_BY_HAND } from './wireLine'

/** The kinds that wear a wire by hand in 3D. */
const WIRED: readonly ShapeKind[] = ['box', 'roundedBox', 'diamond', 'ellipse', 'hexagon', 'parallelogram', 'cloud', 'cylinder']

/** One shape of each kind on one layer, a row apart, each named by its kind. */
function sixteenKinds(): void {
  const drawing = createDocument('Sixteen')
  const layerId = drawing.layers[0].id
  SHAPE_KINDS.forEach((kind, at) => {
    const made = createNode({ id: kind, kind, layerId, x: 320 * (at % 4), z: 320 * Math.floor(at / 4), label: `Kind ${at}`, ...(kind === 'art' && { art: 'tiles/planning' }) })
    drawing.nodes[made.id] = made
  })
  act(() => useDoc.getState().setDocument(drawing))
}

const byHand = (): void => act(() => useDoc.getState().setShapeTheme(freehandSet()!))
const flat = (): void => act(() => useUI.setState({ viewMode: '2d' }))
const wireframe = (on: boolean): void => act(() => useWireframe.setState({ on }))

/** How a material is painted: blended or not, how strong, and whether it writes the depth of the stage. */
type Painted = [blended: boolean, opacity: number, writesDepth: boolean]
const painted = (material: Material): Painted => [material.transparent, material.opacity, material.depthWrite]
const materialOf = (object: Object3D): Material | undefined => (object as Object3D & { material?: Material }).material

/** Every material of a shape as it is painted, in the order of its pieces: `piece name: blended opacity depth`. */
function materialsOf(id: string): string[] {
  const rows: string[] = []
  shape(id).traverse((piece) => {
    const material = materialOf(piece)
    if (material) rows.push(`${id} ${rows.length} ${piece.name}: ${painted(material).join(' ')}`)
  })
  return rows
}
/** The same for all sixteen kinds: one table. */
const table = (): string[] => SHAPE_KINDS.flatMap(materialsOf)

/** The fill of a plain shape: the first material of its body. */
const fillOf = (id: string): Painted => painted(materialOf(shape(id).getObjectByProperty('type', 'Mesh')!)!)
const namedOf = (id: string, name: string): Painted => painted(materialOf(shape(id).getObjectByName(name)!)!)

beforeEach(async () => {
  await openStage()
  inks.length = 0
  sixteenKinds()
})
afterEach(() => {
  wireframe(false)
  closeStage()
})

describe('the wireframe of the 3D view under a set that draws lines by hand', () => {
  it('thins the fill of each kind that wears a wire to the wash, blended and writing no depth, and leaves its line and its wire whole', () => {
    mount(SHAPE_KINDS)
    byHand()
    frame()
    for (const kind of WIRED) expect([kind, ...fillOf(kind)]).toEqual([kind, false, 1, true])
    wireframe(true)
    frame()
    for (const kind of WIRED) {
      expect([kind, ...fillOf(kind)]).toEqual([kind, true, node(kind).style.opacity * WIREFRAME_WASH, false])
      expect([kind, ...namedOf(kind, LINE_BY_HAND)]).toEqual([kind, false, 1, true])
      expect([kind, ...namedOf(kind, WIRE_BY_HAND)]).toEqual([kind, false, 1, true])
    }
  })

  it('leaves every material of the eight kinds that wear no wire as it is with the switch off: a person and a zone among them', () => {
    const others = SHAPE_KINDS.filter((kind) => !WIRED.includes(kind))
    expect(others).toHaveLength(8)
    expect(others).toEqual(expect.arrayContaining(['person', 'zone']))
    mount(SHAPE_KINDS)
    byHand()
    frame()
    const off = others.flatMap(materialsOf)
    expect(off.length).toBeGreaterThan(8)
    wireframe(true)
    frame()
    expect(others.flatMap(materialsOf)).toEqual(off)
  })

  it.each([
    ['in the flat view', (): void => (byHand(), flat())],
    ['under a set that draws exact lines', (): void => {}],
  ])('%s every material of the sixteen kinds is painted as with the switch off', (_where, there) => {
    mount(SHAPE_KINDS)
    there()
    frame()
    const off = table()
    expect(off.length).toBeGreaterThan(16)
    wireframe(true)
    frame()
    expect(table()).toEqual(off)
  })

  it('switched off again every material of the sixteen kinds is painted as before it was switched on', () => {
    mount(SHAPE_KINDS)
    byHand()
    frame()
    const before = table()
    wireframe(true)
    frame()
    expect(table()).not.toEqual(before)
    wireframe(false)
    frame()
    expect(table()).toEqual(before)
  })
})

const DARK = '#1f2a44'
const LIGHT = '#f4e3a1'
const WHITE = '#ffffff'
const NIGHT = '#0b1f4d'
/** A colour that a person chose for a name or for a line: neither ink. */
const CHOSEN = '#c2185b'

/** Two boxes on a canvas under the set by hand, one of a dark fill and one of a light fill, each with a name on its face. */
function twoFills(canvas: string, style: Partial<NodeItem['style']> = {}): void {
  const drawing = createDocument('Two fills')
  drawing.settings.background = canvas
  const layerId = drawing.layers[0].id
  for (const [id, fill] of [
    ['dark', DARK],
    ['light', LIGHT],
  ]) {
    const made = createNode({ id, kind: 'box', layerId, x: 320 * Object.keys(drawing.nodes).length, z: 0, label: `Name ${id}` })
    made.style = { ...made.style, fill, ...style }
    drawing.nodes[made.id] = made
  }
  act(() => useDoc.getState().setDocument(drawing))
  mount(['dark', 'light'])
  byHand()
  frame()
}

describe('the name on the face of a shape in the wireframe', () => {
  /** The ink that the name of a shape was asked in last. */
  const inkOf = (id: string): string | undefined => inks.filter(({ text }) => text === node(id).label).at(-1)?.color
  const bothInks = (): (string | undefined)[] => [inkOf('dark'), inkOf('light')]

  it('on a white canvas is the dark ink of the canvas on a dark fill too, where it is white on the solid shape', () => {
    twoFills(WHITE)
    expect(bothInks()).toEqual([INK_LIGHT, INK_DARK])
    wireframe(true)
    frame()
    expect(fillOf('dark')[0]).toBe(true)
    expect(bothInks()).toEqual([inkFor(WHITE), inkFor(WHITE)])
    expect(inkFor(WHITE)).toBe(INK_DARK)
  })

  it('on a dark canvas is the light ink of the canvas on a light fill too, where it is dark on the solid shape', () => {
    twoFills(NIGHT)
    expect(bothInks()).toEqual([INK_LIGHT, INK_DARK])
    wireframe(true)
    frame()
    expect(fillOf('light')[0]).toBe(true)
    expect(bothInks()).toEqual([inkFor(NIGHT), inkFor(NIGHT)])
    expect(inkFor(NIGHT)).toBe(INK_LIGHT)
  })

  it('keeps the colour that a person chose for it', () => {
    twoFills(WHITE, { textColor: CHOSEN })
    expect(bothInks()).toEqual([CHOSEN, CHOSEN])
    wireframe(true)
    frame()
    expect(fillOf('dark')[0]).toBe(true)
    expect(bothInks()).toEqual([CHOSEN, CHOSEN])
  })

  it('switched off again is the ink of the solid shape', () => {
    twoFills(WHITE)
    wireframe(true)
    frame()
    wireframe(false)
    frame()
    expect(bothInks()).toEqual([INK_LIGHT, INK_DARK])
  })

  /** Every name of the stage with the ink that it was asked in last. */
  const lastInks = (): Record<string, string | undefined> => Object.fromEntries(inks.map(({ text, color }) => [text, color]))

  it.each([
    ['with the switch off, under the set by hand in 3D', false, byHand],
    ['with the switch on in the flat view', true, (): void => (byHand(), flat())],
    ['with the switch on under a set that draws exact lines', true, (): void => {}],
  ])('%s every name of an example is asked in the ink that the rule of a text on its ground gives', (_where, on, there) => {
    const example = loadSample(FIRST_RUN_SAMPLE)!
    act(() => useDoc.getState().setDocument(example))
    wireframe(on)
    mount(Object.keys(example.nodes))
    there()
    frame()
    const { nodes, settings } = useDoc.getState().doc
    const asked = lastInks()
    const named = Object.values(nodes).filter(({ label }) => label in asked)
    expect(named.length).toBeGreaterThan(3)
    for (const shape of named) expect([shape.label, asked[shape.label]]).toEqual([shape.label, resolveTextColor(shape, settings.background)])
  })
})

describe('the pen of a shape in the wireframe', () => {
  /** The colour of the line round the top of a shape, as its material has it, and the colour that its wire is asked in. */
  const pens = (id: string): string[] => [
    `#${(materialOf(shape(id).getObjectByName(LINE_BY_HAND)!) as Material & { color: Color }).color.getHexString()}`,
    (shape(id).getObjectByName(WIRE_BY_HAND)!.userData.asked as { color: string }).color,
  ]

  it.each([
    ['a light fill on a dark canvas', 'light', NIGHT],
    ['a dark fill on a white canvas', 'dark', WHITE],
  ])('round %s is the ink of the canvas, where round the solid shape it is a shade of the fill', (_which, id, canvas) => {
    twoFills(canvas)
    const shade = lineColor(node(id), canvas, true)
    expect(shade).not.toBe(inkFor(canvas))
    expect(pens(id)).toEqual([shade, shade])
    wireframe(true)
    frame()
    expect(fillOf(id)[0]).toBe(true)
    expect(pens(id)).toEqual([inkFor(canvas), inkFor(canvas)])
    wireframe(false)
    frame()
    expect(pens(id)).toEqual([shade, shade])
  })

  it('keeps the colour that a person chose for the line', () => {
    twoFills(NIGHT, { stroke: CHOSEN })
    expect(pens('light')).toEqual([CHOSEN, CHOSEN])
    wireframe(true)
    frame()
    expect(fillOf('light')[0]).toBe(true)
    expect(pens('light')).toEqual([CHOSEN, CHOSEN])
  })
})
