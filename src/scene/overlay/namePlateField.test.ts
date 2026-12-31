// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { createNode } from '../../model/defaults'
import type { NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { bridge } from '../bridge'
import { sayNamesOnPlates } from '../names'
import type { NamePlace } from '../names/nameRules'
import { runEditorSession } from './editorSession'
import { editorMetrics } from './labelPlacement'
import type { EditorBox, Projector } from './labelPlacement'
import { nodeLabelFrame } from './labelFrame'
import { fieldOnPlate } from './namePlateField'
import { mountFakeStage } from './testing/fakeStage'

/** A box of 100 by 60 in the middle of the drawing, flat enough to be seen as its footprint. */
const crate = (more: Partial<NodeItem> = {}): NodeItem => ({ ...createNode({ kind: 'box', layerId: 'l', label: 'Flour' }), position: { x: 0, z: 0 }, size: { width: 100, depth: 60, height: 10 }, ...more })
/** Seen from straight above, `zoom` pixels a unit, the origin at 500, 400. */
const above = (zoom = 1, behind = false): Projector => (p: Vec3) => ({ x: 500 + p.x * zoom, y: 400 + p.z * zoom, behind })
const sized = (width: number, height: number): EditorBox => ({ width, height, padX: 8, padY: 5 })
const SMALL = sized(40, 20)

/** Plates of 40 by 16, three pixels clear of the crate as it is seen at a zoom of 1. */
const PLATES: Partial<Record<NamePlace, { x: number; y: number }>> = {
  over: { x: 480, y: 351 },
  under: { x: 480, y: 433 },
  right: { x: 553, y: 392 },
  left: { x: 407, y: 392 },
}
const onPlate = (place: NamePlace, node = crate(), project = above()) => fieldOnPlate({ place, box: { ...PLATES[place]!, width: 40, height: 16 }, size: 11 }, node, 0, 22, project)!

describe('the field over the plate of a name', () => {
  it.each(Object.keys(PLATES) as NamePlace[])('opens over the middle of a plate %s its shape, at the size of the plate’s letters', (place) => {
    const field = onPlate(place)
    const { x, y } = PLATES[place]!
    expect(field.place(crate(), 0, above(), SMALL)).toEqual({ x: x + 20, y: y + 8, scale: 0.5, angle: 0, inView: true })
    expect(field.scale * 22).toBe(11)
  })

  it.each([
    ['over', 0, -10],
    ['under', 0, 10],
    ['right', 30, 0],
    ['left', -30, 0],
  ] as const)('grows away from its shape with what is typed: %s', (place, x, y) => {
    const field = onPlate(place)
    const first = field.place(crate(), 0, above(), SMALL)!
    const longer = field.place(crate(), 0, above(), sized(100, 40))!
    expect([longer.x - first.x, longer.y - first.y]).toEqual([x, y])
  })

  it('keeps as many pixels from the side of its shape as the shape is seen larger, moved or turned', () => {
    const field = onPlate('right')
    // The right side is seen at 550, then at 600; moved 30 to the right at 580; turned by a quarter at 530.
    const at = (node: NodeItem, project: Projector) => field.place(node, 0, project, SMALL)!.x
    expect(at(crate(), above())).toBe(573)
    expect(at(crate(), above(2))).toBe(623)
    expect(at(crate({ position: { x: 30, z: 0 } }), above())).toBe(603)
    expect(at(crate({ rotation: 90 }), above())).toBeCloseTo(553)
  })

  it('goes by its own corner of a zone', () => {
    const zone = { ...crate(), kind: 'zone' as const }
    const field = fieldOnPlate({ place: 'south-west', box: { x: 454, y: 433, width: 40, height: 16 }, size: 11 }, zone, 0, 22, above())!
    // The south-west corner is seen at 450, 430, then at 400, 460.
    expect(field.place(zone, 0, above(), SMALL)).toMatchObject({ x: 474, y: 441 })
    expect(field.place(zone, 0, above(2), SMALL)).toMatchObject({ x: 424, y: 471 })
  })

  it('has no place while its shape is behind the eye', () => {
    expect(onPlate('over').place(crate(), 0, above(1, true), SMALL)).toBeNull()
    expect(fieldOnPlate({ place: 'over', box: { x: 0, y: 0, width: 1, height: 1 }, size: 11 }, crate(), 0, 22, () => null)).toBeNull()
  })

  it('is a small field of its own whose lines break where the plate’s do, at any size of its letters', () => {
    const { doc } = useDoc.getState()
    const frame = nodeLabelFrame(doc, crate({ layerId: doc.layers[0].id }), { in3d: true })
    const metrics = editorMetrics(frame, 16 / frame.fontSize, true)
    expect(metrics).toMatchObject({ fontSize: 16, width: null, cramped: true })
    expect(metrics.maxWidth! - metrics.padX * 2).toBeCloseTo((frame.wrapWidth! * 16) / frame.fontSize)
    expect(editorMetrics(frame, 2)).toMatchObject({ cramped: false })
  })
})

describe('a rename on the stage', () => {
  let end = (): void => {}
  let takeBack = (): void => {}
  afterEach(() => {
    end()
    takeBack()
    bridge.store = null
    useUI.setState({ editing: null, viewMode: '3d' })
  })

  /** Opens the field of a name whose plate stands at 520, 180, 40 by 16, and answers how the field is moved and whether it is one of its own. */
  function rename(viewMode: '2d' | '3d', plate: boolean): { move: string; own: boolean } {
    useDoc.getState().newDocument('Bakery')
    const id = useDoc.getState().addNode({ kind: 'box', layerId: useDoc.getState().doc.layers[0].id, x: 0, z: 0, label: 'Flour' })
    mountFakeStage()
    useUI.setState({ viewMode })
    takeBack = sayNamesOnPlates((asked) => (plate && asked === id ? { place: 'over', box: { x: 520, y: 180, width: 40, height: 16 }, size: 11 } : null))
    const [box, input, host] = [document.createElement('div'), document.createElement('textarea'), document.createElement('div')]
    input.value = 'Flour'
    box.append(input)
    host.append(box)
    document.body.append(host)
    Object.defineProperty(box, 'offsetParent', { value: host })
    useUI.getState().setEditing({ type: 'node', id })
    end = runEditorSession({ type: 'node', id }, box, input)
    return { move: box.style.transform, own: box.hasAttribute('data-cramped') }
  }

  it('opens the field over the plate in the 3D view', () => {
    expect(rename('3d', true)).toEqual({ move: 'translate(540px, 188px) rotate(0deg)', own: true })
  })

  it('opens it on the name in the flat view, and where the name is on no plate', () => {
    const there = { move: 'translate(400px, 300px) rotate(0deg)', own: false }
    expect(rename('2d', true)).toEqual(there)
    end()
    expect(rename('3d', false)).toEqual(there)
  })
})
