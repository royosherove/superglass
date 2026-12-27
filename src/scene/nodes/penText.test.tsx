// @vitest-environment jsdom
import { act } from 'react'
import type { ReactElement } from 'react'
import { DoubleSide, Raycaster, Vector3 } from 'three'
import type { BufferGeometry, Mesh, MeshBasicMaterial } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The painter of a name in the letters of the pen, on the stage of the rings' tests: the mesh that it lays, the
 * block that it tells, what takes a ray, the opacity that it stands at, and how often it asks the pen for words.
 */

const asked = vi.hoisted(() => ({ pen: 0, frames: 0 }))

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)
vi.mock('../../freehand/penWords', async (original) => {
  const real = await original<typeof import('../../freehand/penWords')>()
  return { ...real, penWords: (...call: Parameters<typeof real.penWords>) => (asked.pen++, real.penWords(...call)) }
})
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: () => void asked.frames++ }))

import { PEN_TEXT, PenText } from './penText'
import type { PenTextProps } from './penText'
import { createPresence, PresenceContext, setPresence } from './presence'
import { closeStage, openStage, show, state } from './ringStage.testkit'
import { layoutText } from './textFit'

type Block = [number, number, number, number]

const USUAL = <group name="usual-letters" />
const NAME: Omit<PenTextProps, 'children'> = { text: 'Proof box', fontSize: 15, bold: false, italic: false, color: '#223344', opacity: 1, maxWidth: 200, anchorX: 'center', anchorY: 'middle', pickable: true, shapeId: 'shape-1' }

/** The blocks that the painter told since the stage opened. */
let told: Block[] = []
const hears: PenTextProps['onSync'] = (laid) => void told.push(laid.textRenderInfo.blockBounds)

const pen = (asks: Partial<PenTextProps> = {}): ReactElement => (
  <PenText {...NAME} onSync={hears} {...asks}>
    {USUAL}
  </PenText>
)

const ribbons = (): Mesh<BufferGeometry, MeshBasicMaterial>[] => state().scene.getObjectsByProperty('name', PEN_TEXT) as Mesh<BufferGeometry, MeshBasicMaterial>[]
const usual = (): number => state().scene.getObjectsByProperty('name', 'usual-letters').length

/** What a ray from the reader takes at a point of the plane of the text. */
function pointedAt(x: number, y: number): string[] {
  state().scene.updateMatrixWorld(true)
  return new Raycaster(new Vector3(x, y, 50), new Vector3(0, 0, -1)).intersectObjects(state().scene.children, true).map(({ object }) => object.name)
}

beforeEach(async () => {
  await openStage()
  told = []
  asked.pen = 0
  asked.frames = 0
})
afterEach(closeStage)

describe('the painter of a name in the letters of the pen', () => {
  it('lays one mesh in the colour that it is handed: flat, see-through from the first, never writing depth, in front of the face that it lies on', () => {
    show(pen())
    expect(ribbons()).toHaveLength(1)
    const [{ material, geometry }] = ribbons()
    expect(material.type).toBe('MeshBasicMaterial')
    expect(`#${material.color.getHexString()}`).toBe('#223344')
    expect([material.transparent, material.depthWrite, material.side, material.polygonOffset, material.polygonOffsetFactor]).toEqual([true, false, DoubleSide, true, -2])
    expect(geometry.index!.count).toBeGreaterThan(100)
    expect(usual()).toBe(0)
  })

  it('tells the block that the layout of the words reckons, by its anchors, before a frame is drawn', () => {
    show(pen({ anchorX: 'left', anchorY: 'top' }))
    const { width, height } = layoutText('Proof box', 15, 200, 'regular')
    expect(told).toHaveLength(1)
    told[0].forEach((edge, at) => expect(edge).toBeCloseTo([0, -height, width, 0][at], 6))
  })

  it('stands in the plane of the text: no corner of the ribbon leaves it', () => {
    show(pen())
    const [mesh] = ribbons()
    state().scene.updateMatrixWorld(true)
    const corner = new Vector3()
    const places = mesh.geometry.getAttribute('position')
    let off = 0
    for (let at = 0; at < places.count; at++) off = Math.max(off, Math.abs(corner.fromBufferAttribute(places, at).applyMatrix4(mesh.matrixWorld).z))
    expect(off).toBeLessThan(1e-6)
    const box = told[0]
    expect(corner.fromBufferAttribute(places, 0).applyMatrix4(mesh.matrixWorld).y).toBeGreaterThan(box[1] - 15)
    expect(corner.y).toBeLessThan(box[3] + 15)
  })

  it('is pointed at by its block where pointing at it counts: a ray between two words hits, and never the strokes', () => {
    show(pen({ text: 'l       l' }))
    // Beside the middle of the block: the two triangles of the unseen piece meet in its middle.
    expect(pointedAt(0.7, 0.2)).toEqual([''])
    const [left, bottom] = told[0]
    expect(pointedAt(left + 0.5, bottom + 0.2)).toEqual([''])
    expect(pointedAt(left - 1, 0)).toEqual([])
  })

  it('takes no ray where pointing at it does not count', () => {
    show(pen({ text: 'l       l', pickable: false }))
    const [left, , right] = told[0]
    for (let x = left; x <= right; x += 0.25) expect(pointedAt(x, 0)).toEqual([])
  })

  it('stands at its opacity times the presence of its shape after the presence changed, with no render', () => {
    const presence = createPresence()
    show(<PresenceContext.Provider value={presence}>{pen({ opacity: 0.8 })}</PresenceContext.Provider>)
    const [{ material }] = ribbons()
    expect(material.opacity).toBeCloseTo(0.8, 6)
    setPresence(presence, 0.5)
    expect(material.opacity).toBeCloseTo(0.4, 6)
    setPresence(presence, 0.5, 0.5)
    expect(material.opacity).toBeCloseTo(0.2, 6)
  })

  it('asks the pen for words once for words as they are: a second render with the same words asks it 0 times', () => {
    show(pen())
    expect(asked.pen).toBe(1)
    show(pen())
    show(pen({ color: '#445566', opacity: 0.5 }))
    expect(asked.pen).toBe(1)
    show(pen({ text: 'Proof box 2' }))
    expect(asked.pen).toBe(2)
  })

  it('lets the geometry of a ribbon go when another takes its place and when it leaves, and asks for a frame for a new one', () => {
    show(pen())
    const [{ geometry }] = ribbons()
    const gone = vi.fn()
    geometry.addEventListener('dispose', gone)
    const frames = asked.frames
    show(pen({ text: 'Cooling line' }))
    expect(gone).toHaveBeenCalledTimes(1)
    expect(asked.frames).toBeGreaterThan(frames)
    const [{ geometry: second }] = ribbons()
    second.addEventListener('dispose', gone)
    act(() => void 0)
    show(null)
    expect(gone).toHaveBeenCalledTimes(2)
  })

  it('tells the block of words without an inked sign and lays no mesh for them', () => {
    show(pen({ text: '   ' }))
    expect(told).toHaveLength(1)
    expect(ribbons()).toHaveLength(0)
    expect(usual()).toBe(0)
  })

  it('leaves words that the pen does not lay to the usual letters, whole: nothing of its own and no block told', () => {
    show(pen({ text: `Caf${String.fromCharCode(233)}` }))
    expect(ribbons()).toHaveLength(0)
    expect(usual()).toBe(1)
    expect(told).toEqual([])
    expect(pointedAt(0, 0)).toEqual([])
  })
})
