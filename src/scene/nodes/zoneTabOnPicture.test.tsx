// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { BufferGeometry, Material, Mesh, MeshBasicMaterial, Object3D, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The title of a zone over a picture on its floor, where the style of the zone says a tab: the real shape
 * components on the stage of ringStage.testkit.tsx, with a picture that loads. What is checked is what is
 * mounted, where it lies and how it is painted, by counts and numbers. How it looks is checked against the
 * running app.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import { createNode } from '../../model/defaults'
import type { NodeStyle } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { cornerTitle, TAG_PAD_X, TAG_PAD_Y, titleTab } from './labelLayout'
import { NAME_PLATE, TITLE_TAB } from './NodeLabel'
import { closeStage, frame, mount, node, openStage, shape, state } from './ringStage.testkit'
import { SHAPE_FACE } from './ShapeFace'
import { fontVariant, layoutText } from './textFit'

type Piece = Mesh<BufferGeometry, Material & { color: THREE.Color }>

/** A made picture of 64 by 32 with its bytes inside the drawing: the picture `f1` of the drawing of these rows. */
const WEAVE = entry('weave.png', factsOf(pngHead(64, 32)), { data: photoAddress(pngHead(64, 32)) })

interface Laid {
  id: string
  rotation?: number
  style?: Partial<NodeStyle>
}

/** Lays these zones into the drawing of the stage, each 440 by 300, named "Reed bed", with the picture `f1` on its floor unless its style says otherwise. */
function lay(zones: Laid[]): void {
  act(() =>
    useDoc.setState((s) => {
      const nodes = { ...s.doc.nodes }
      zones.forEach(({ id, rotation = 0, style }, order) => {
        const made = createNode({ id, kind: 'zone', layerId: s.doc.layers[0].id, x: order * 700, z: 3000, label: 'Reed bed', style: { picture: 'f1', ...style } })
        nodes[id] = { ...made, rotation, size: { ...made.size, width: 440, depth: 300 } }
      })
      return { doc: { ...s.doc, nodes, files: { f1: WEAVE } } }
    }),
  )
}

/** Draws frames until the load and the turn of a new picture have answered. */
async function frames(count = 8): Promise<void> {
  for (let n = 0; n < count; n++) {
    frame()
    await act(async () => {
      await Promise.resolve()
    })
  }
}

const meshesUnder = (root: Object3D): Mesh[] => {
  const found: Mesh[] = []
  root.traverse((object) => void ((object as Mesh).isMesh && found.push(object as Mesh)))
  return found
}
const named = (id: string, name: string): Piece[] => meshesUnder(shape(id)).filter((mesh): mesh is Piece => mesh.name === name)
const tabsUnder = (id: string): Piece[] => named(id, TITLE_TAB)
const platesUnder = (id: string): Piece[] => named(id, NAME_PLATE)
const canvas = (): string => useDoc.getState().doc.settings.background.slice(1).toLowerCase()
/** How high a piece lies in its zone. */
const heightOf = (id: string, piece: Object3D): number => {
  state().scene.updateMatrixWorld(true)
  return shape(id).worldToLocal(piece.getWorldPosition(new THREE.Vector3())).y
}
/** The sides of a piece that is drawn standing and laid down, from the middle of its zone, with its own place counted in: to a thousandth, as a piece keeps its corners in single precision. */
function sidesOf(id: string, piece: Piece) {
  piece.geometry.computeBoundingBox()
  const box = piece.geometry.boundingBox as THREE.Box3
  state().scene.updateMatrixWorld(true)
  const middle = shape(id).worldToLocal(piece.getWorldPosition(new THREE.Vector3()))
  const [west, east, north, south] = [middle.x + box.min.x, middle.x + box.max.x, middle.z - box.max.y, middle.z - box.min.y].map((side) => Math.round(side * 1000) / 1000)
  return { west, east, north, south }
}
/** The words of the title of a zone as the stage measures them. */
function wordsOf(id: string) {
  const { size, style, label } = node(id)
  return layoutText(label, style.fontSize, cornerTitle(size, style.fontSize).width, fontVariant(style.bold, style.italic), style.font)
}

beforeEach(async () => {
  await openStage()
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_address, loaded) => {
    const texture = new THREE.Texture()
    texture.image = { width: 64, height: 32 }
    queueMicrotask(() => loaded?.(texture as Texture<HTMLImageElement>))
    return texture as Texture<HTMLImageElement>
  })
  useRemote.setState({ connected: false })
  useUI.setState({ toasts: [] })
})

afterEach(() => {
  closeStage()
  vi.restoreAllMocks()
})

describe('the title of a zone over a picture on its floor, where its style says a tab', () => {
  it('lies on ONE plate, the tab: solid, in the colour of the canvas, painted as the plate of a zone without the word, between the picture and the words', async () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', fill: '#3a7d5c', opacity: 0.12 } }, { id: 'plain', style: { fill: '#3a7d5c', opacity: 0.12 } }])
    mount(['tabbed', 'plain'])
    await frames()
    const [tab, ...more] = tabsUnder('tabbed')
    expect(more).toEqual([])
    expect(platesUnder('tabbed')).toEqual([])
    const [plate] = platesUnder('plain')
    // One plate each: the zone with the word mounts as many meshes as the same zone without it.
    expect(meshesUnder(shape('tabbed')).length).toBe(meshesUnder(shape('plain')).length)
    const paint = (piece: Piece) => {
      const { type, opacity, transparent, depthWrite, polygonOffset, polygonOffsetFactor, polygonOffsetUnits } = piece.material
      return { type, colour: piece.material.color.getHexString(), opacity, transparent, depthWrite, polygonOffset, polygonOffsetFactor, polygonOffsetUnits, order: piece.renderOrder }
    }
    expect(paint(tab)).toEqual(paint(plate))
    expect(paint(tab)).toMatchObject({ type: 'MeshBasicMaterial', colour: canvas(), opacity: 1, transparent: false })
    expect(tab.raycast(new THREE.Raycaster(), [])).toBeNull()
    const face = named('tabbed', SHAPE_FACE)[0]
    const words = shape('tabbed').getObjectByName('text') as Object3D
    expect(heightOf('tabbed', tab)).toBeGreaterThan(heightOf('tabbed', face))
    expect(heightOf('tabbed', tab)).toBeLessThan(heightOf('tabbed', words))
    expect(heightOf('tabbed', tab)).toBeCloseTo(heightOf('plain', plate), 6)
  })

  it('has the outline that the one rule of the tab says, not the size of the plate that it takes the place of', async () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', frame: 'brackets' } }, { id: 'round', style: { titleAs: 'tab', frame: 'brackets', radius: 150 } }])
    mount(['tabbed', 'round'])
    await frames()
    const { size, style, rotation } = node('tabbed')
    const rule = titleTab({ size, rotation, fontSize: style.fontSize, signWidth: 0, radius: undefined, cut: false, lineWidth: style.strokeWidth, walls: 1, frame: 'brackets' }, wordsOf('tabbed'))!
    const sides = sidesOf('tabbed', tabsUnder('tabbed')[0])
    expect([sides.west, sides.north]).toEqual([-220 + 6, -150 + 6])
    expect(sides.east).toBeCloseTo(rule.east, 3)
    expect(sides.south).toBeCloseTo(rule.south, 3)
    // On a pill the solid tab is cut to the round floor as the tab of a floor with no picture is.
    expect(tabsUnder('round').length).toBe(1)
    expect(platesUnder('round')).toEqual([])
    expect(sidesOf('round', tabsUnder('round')[0]).west).toBeGreaterThan(-220 + 6)
  })

  it('a zone without the word keeps its plate: as large as its words and their padding, where its title begins, in the colour of the canvas, and no tab', async () => {
    lay([{ id: 'plain' }])
    mount(['plain'])
    await frames()
    expect(tabsUnder('plain')).toEqual([])
    const [plate, ...more] = platesUnder('plain')
    expect(more).toEqual([])
    const { size, style } = node('plain')
    const corner = cornerTitle(size, style.fontSize)
    const block = wordsOf('plain')
    const sides = sidesOf('plain', plate)
    expect(sides.west).toBeCloseTo(corner.x - style.fontSize * TAG_PAD_X, 3)
    expect(sides.east).toBeCloseTo(corner.x + block.width + style.fontSize * TAG_PAD_X, 3)
    expect(sides.north).toBeCloseTo(corner.z - style.fontSize * TAG_PAD_Y, 3)
    expect(sides.south).toBeCloseTo(corner.z + block.height + style.fontSize * TAG_PAD_Y, 3)
    expect(plate.material.color.getHexString()).toBe(canvas())
    expect(plate.parent?.children).toEqual([plate])
  })

  it.each([
    ['has cut corners', { style: { titleAs: 'tab', corner: 'cut', radius: 20 } }],
    ['is turned by no quarter turn', { rotation: 30, style: { titleAs: 'tab' } }],
  ] as [string, Partial<Laid>][])('a zone that %s draws no tab and keeps the plate of a zone without the word under its title', async (_what, laid) => {
    const { titleAs: _word, ...rest } = laid.style ?? {}
    lay([{ id: 'said', ...laid }, { id: 'unsaid', ...laid, style: rest }])
    mount(['said', 'unsaid'])
    await frames()
    expect(tabsUnder('said')).toEqual([])
    expect(platesUnder('said').length).toBe(1)
    expect(sidesOf('said', platesUnder('said')[0])).toEqual(sidesOf('unsaid', platesUnder('unsaid')[0]))
    expect(meshesUnder(shape('said')).length).toBe(meshesUnder(shape('unsaid')).length)
  })

  it('until the picture is drawn, and when it leaves, the tab is that of a floor with no picture: see-through, in the colour of the zone', async () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', fill: '#3a7d5c' } }])
    mount(['tabbed'], false)
    expect(tabsUnder('tabbed').map((tab) => [tab.material.type, tab.material.color.getHexString()])).toEqual([['MeshStandardMaterial', '3a7d5c']])
    await frames()
    expect(tabsUnder('tabbed').map((tab) => [tab.material.type, tab.material.color.getHexString()])).toEqual([['MeshBasicMaterial', canvas()]])
    act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, tabbed: { ...s.doc.nodes.tabbed, style: { ...s.doc.nodes.tabbed.style, picture: undefined } } } } })))
    await frames()
    expect(tabsUnder('tabbed').map((tab) => [tab.material.type, tab.material.transparent])).toEqual([['MeshStandardMaterial', true]])
    expect(platesUnder('tabbed')).toEqual([])
  })

  it('fades with its zone as the plate does: as solid as the title times the presence of the zone', async () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab' } }])
    mount(['tabbed'])
    await frames()
    const tab = tabsUnder('tabbed')[0] as Mesh<BufferGeometry, MeshBasicMaterial>
    const words = shape('tabbed').getObjectByName('text') as Object3D & { fillOpacity: number }
    expect(tab.material.opacity).toBe(words.fillOpacity)
  })
})
