// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { BufferGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The tab under the title of a zone, on the stage: the real shape components on the stage of
 * ringStage.testkit.tsx. What is checked is what is mounted, where it lies, how it is painted and when it is
 * drawn, by counts and numbers. How it looks is checked against the running app.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import { ZONE_TAB } from '../../geometry/zoneTab'
import { zoneWallStrength } from '../../geometry/zoneWall'
import { createNode } from '../../model/defaults'
import type { NodeStyle, ShapeKind } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls } from '../../ui/settings/zoneWallChoices'
import { cornerTitle, titleTab } from './labelLayout'
import { TITLE_TAB } from './NodeLabel'
import { closeStage, frame, mount, node, openStage, shape, state } from './ringStage.testkit'
import { fontVariant, layoutText } from './textFit'

type Plate = Mesh<BufferGeometry, MeshStandardMaterial>

/** A made picture, 64 by 32, with its bytes inside the drawing: the picture `f1` of the drawing of these rows. */
const WEAVE = entry('weave.png', factsOf(pngHead(64, 32)), { data: photoAddress(pngHead(64, 32)) })

interface Laid {
  id: string
  kind?: ShapeKind
  label?: string
  rotation?: number
  style?: Partial<NodeStyle>
}

/** Lays these shapes into the drawing of the stage, each 440 by 300, zones named "Drying room" unless they say otherwise. */
function lay(shapes: Laid[]): void {
  act(() =>
    useDoc.setState((s) => {
      const nodes = { ...s.doc.nodes }
      shapes.forEach(({ id, kind = 'zone', label = 'Drying room', rotation = 0, style }, order) => {
        const made = createNode({ id, kind, layerId: s.doc.layers[0].id, x: order * 700, z: 3000, label, style })
        nodes[id] = { ...made, rotation, size: { ...made.size, width: 440, depth: 300 } }
      })
      return { doc: { ...s.doc, nodes, files: { f1: WEAVE } } }
    }),
  )
}

const meshesUnder = (root: Object3D): Mesh[] => {
  const found: Mesh[] = []
  root.traverse((object) => void ((object as Mesh).isMesh && found.push(object as Mesh)))
  return found
}
const tabsUnder = (id: string): Plate[] => meshesUnder(shape(id)).filter((mesh): mesh is Plate => mesh.name === TITLE_TAB)

/** The sides of a plate as it is laid, from the middle of its zone: its piece is drawn standing, up looking north. */
function sidesOf(plate: Plate) {
  plate.geometry.computeBoundingBox()
  const box = plate.geometry.boundingBox as THREE.Box3
  return { west: box.min.x, east: box.max.x, north: -box.max.y, south: -box.min.y }
}

/** The plate that the one rule answers for a zone of the stage, with its words as the stage measures them. */
function ruled(id: string) {
  const { size, style, label, rotation } = node(id)
  const block = layoutText(label, style.fontSize, cornerTitle(size, style.fontSize).width, fontVariant(style.bold, style.italic), style.font)
  return titleTab({ size, rotation, fontSize: style.fontSize, signWidth: 0, radius: undefined, cut: false, lineWidth: style.strokeWidth, walls: 1, frame: style.frame === 'brackets' ? 'brackets' : style.dash }, block)!
}

beforeEach(async () => {
  await openStage()
  // No picture is fetched in these rows: a floor that wears one waits for it.
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
})

afterEach(() => {
  closeStage()
  act(() => resetZoneWalls())
  vi.restoreAllMocks()
})

describe('the title of a zone whose style says a tab', () => {
  it('lies on one plate between the floor and the words; a zone without the word mounts no new object', () => {
    lay([{ id: 'plain' }, { id: 'tabbed', style: { titleAs: 'tab' } }])
    mount(['plain', 'tabbed'])
    expect(tabsUnder('plain')).toEqual([])
    const [plate, ...more] = tabsUnder('tabbed')
    expect(more).toEqual([])
    expect(meshesUnder(shape('tabbed')).length).toBe(meshesUnder(shape('plain')).length + 1)
    state().scene.updateMatrixWorld(true)
    const height = (piece: Object3D): number => shape('tabbed').worldToLocal(piece.getWorldPosition(new THREE.Vector3())).y
    const words = shape('tabbed').getObjectByName('text') as Object3D
    expect(height(plate)).toBeGreaterThan(node('tabbed').size.height)
    expect(height(plate)).toBeLessThan(height(words))
    expect(plate.raycast(new THREE.Raycaster(), [])).toBeNull()
  })

  /** How see-through the piece of a plate is: what is written at each of its corners. */
  const strengthsOf = (plate: Plate): number[] => {
    const paint = plate.geometry.getAttribute('color')
    return [...new Set(Array.from({ length: paint.count }, (_none, at) => Number(paint.getW(at).toFixed(6))))]
  }

  it('is in the colour of the zone at the strength of its wall, see-through, writes no depth, and is drawn after every wall and before every line', () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', fill: '#3a7d5c' } }, { id: 'strong', style: { titleAs: 'tab', opacity: 0.5 } }])
    mount(['tabbed', 'strong'])
    const [plate] = tabsUnder('tabbed')
    expect(plate.material.color.getHexString()).toBe('3a7d5c')
    expect(strengthsOf(plate)).toEqual([Number(zoneWallStrength(node('tabbed').style.opacity).toFixed(6))])
    expect([plate.material.transparent, plate.material.depthWrite, plate.material.vertexColors]).toEqual([true, false, true])
    expect(plate.renderOrder).toBe(ZONE_TAB.order)
    const [stronger] = tabsUnder('strong')
    expect(strengthsOf(stronger)).toEqual([Number(zoneWallStrength(0.5).toFixed(6))])
    expect(strengthsOf(stronger)[0]).toBeGreaterThan(strengthsOf(plate)[0])
  })

  it('carries the strength of the wall in its piece: its material is as strong as the name, so whoever fades the name fades the plate and the wall\'s strength stays', () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab' } }])
    mount(['tabbed'])
    const [plate] = tabsUnder('tabbed')
    const words = shape('tabbed').getObjectByName('text') as Object3D & { fillOpacity: number }
    expect(plate.material.opacity).toBe(1)
    expect(plate.material.opacity).toBe(words.fillOpacity)
    // The readable names write how much of a name is left into every see-through material of it: the plate takes it and stays see-through.
    plate.material.opacity = 0.25
    frame()
    expect([plate.material.transparent, plate.material.depthWrite]).toEqual([true, false])
    expect(strengthsOf(plate)).toEqual([Number(zoneWallStrength(node('tabbed').style.opacity).toFixed(6))])
  })

  it.each([
    ['its wall', {}, 16],
    ['dashes', { dash: 'dashed' }, 6],
    ['dots', { dash: 'dotted' }, 6],
    ['brackets', { frame: 'brackets' }, 6],
  ] as [string, Partial<NodeStyle>, number][])('begins where the floor is free of %s and is as large as the one rule says for the words as the stage measures them', (_what, words, inset) => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', ...words } }])
    mount(['tabbed'])
    const sides = sidesOf(tabsUnder('tabbed')[0])
    const rule = ruled('tabbed')
    expect(sides.west).toBeCloseTo(-220 + inset, 6)
    expect(sides.north).toBeCloseTo(-150 + inset, 6)
    expect(sides.east).toBeCloseTo(rule.east, 6)
    expect(sides.south).toBeCloseTo(rule.south, 6)
    // Past the words by 12 and under them by 6: the title begins 12 in from both edges.
    const { style, label, size } = node('tabbed')
    const block = layoutText(label, style.fontSize, cornerTitle(size, style.fontSize).width, fontVariant(style.bold, style.italic), style.font)
    expect(sides.east).toBeCloseTo(-220 + 12 + block.width + 12, 6)
    expect(sides.south).toBeCloseTo(-150 + 12 + block.height + 6, 6)
  })

  it('with walls not shown it begins inside the line of the zone', () => {
    act(() => chooseZoneWalls('shown', 'never'))
    lay([{ id: 'tabbed', style: { titleAs: 'tab', frame: 'brackets', strokeWidth: 3 } }])
    mount(['tabbed'])
    const sides = sidesOf(tabsUnder('tabbed')[0])
    expect([sides.west, sides.north]).toEqual([-220 + 3, -150 + 3])
  })

  it('is there in the flat view as in 3D, and on a zone turned by a quarter, laid by the zone as it stands', () => {
    lay([{ id: 'tabbed', style: { titleAs: 'tab', frame: 'brackets' } }, { id: 'quarter', rotation: 90, style: { titleAs: 'tab', frame: 'brackets' } }])
    act(() => useUI.setState({ viewMode: '2d' }))
    mount(['tabbed', 'quarter'])
    expect(tabsUnder('tabbed').length).toBe(1)
    const sides = sidesOf(tabsUnder('quarter')[0])
    // Turned a quarter the zone stands 300 wide and 440 deep.
    expect([sides.west, sides.north]).toEqual([-150 + 6, -220 + 6])
  })

  it.each([
    ['says a word of a newer build', { style: { titleAs: 'tab-above' } }],
    ['says the word that takes the tab off', { style: { titleAs: 'corner' } }],
    ['is a box that says the word', { kind: 'box', style: { titleAs: 'tab' } }],
    ['has an empty name', { label: '', style: { titleAs: 'tab' } }],
    ['is turned by no quarter turn', { rotation: 30, style: { titleAs: 'tab' } }],
    ['has cut corners', { style: { titleAs: 'tab', corner: 'cut', radius: 20 } }],
    ['shows its own name facing the camera', { style: { titleAs: 'tab', labelMode: 'billboard' } }],
  ] as [string, Partial<Laid>][])('a shape that %s has no tab, and mounts what the same shape mounts without the word', (_what, laid) => {
    const { titleAs: _word, ...rest } = laid.style ?? {}
    lay([{ id: 'said', ...laid }, { id: 'unsaid', ...laid, style: rest }])
    mount(['said', 'unsaid'])
    expect(tabsUnder('said')).toEqual([])
    expect(meshesUnder(shape('said')).length).toBe(meshesUnder(shape('unsaid')).length)
  })

  it.each([
    ['a radius of 60, in 3D', 60, '3d'],
    ['a radius of 60, in the flat view', 60, '2d'],
    ['the round ends of a pill, in 3D', 150, '3d'],
  ] as const)('on a zone with %s it is one plate cut to the round floor: no corner of its piece leaves the floor inside the brackets', (_what, radius, viewMode) => {
    lay([{ id: 'round', style: { titleAs: 'tab', frame: 'brackets', radius } }])
    act(() => useUI.setState({ viewMode }))
    mount(['round'])
    const [plate, ...more] = tabsUnder('round')
    expect(more).toEqual([])
    const piece = plate.geometry.getAttribute('position')
    expect(piece.count).toBeGreaterThan(8)
    const sides = sidesOf(plate)
    expect(sides.north).toBeCloseTo(-150 + 6, 4)
    expect(sides.west).toBeGreaterThan(-220 + 6)
    // The floor inside the brackets is round by the radius less their 6, about a point as far in from both edges as the radius.
    for (let corner = 0; corner < piece.count; corner++) {
      const fromWest = piece.getX(corner) + 220
      const fromNorth = 150 - piece.getY(corner)
      expect(Math.hypot(Math.max(0, radius - fromWest), Math.max(0, radius - fromNorth))).toBeLessThan(radius - 6 + 1e-3)
    }
  })

  it('a zone whose floor names a picture that is not drawn has the tab of a floor with none', () => {
    lay([{ id: 'waits', style: { titleAs: 'tab', picture: 'f1', fill: '#3a7d5c' } }, { id: 'bare', style: { titleAs: 'tab', fill: '#3a7d5c' } }])
    mount(['waits', 'bare'])
    const [plate, ...more] = tabsUnder('waits')
    expect(more).toEqual([])
    expect(plate.material.type).toBe('MeshStandardMaterial')
    expect(plate.material.color.getHexString()).toBe('3a7d5c')
    expect(sidesOf(plate)).toEqual(sidesOf(tabsUnder('bare')[0]))
  })

  it('comes and goes with the word, and the title does not move by a unit', () => {
    lay([{ id: 'zone' }])
    mount(['zone'])
    state().scene.updateMatrixWorld(true)
    const placeOfWords = (): THREE.Vector3 => (shape('zone').getObjectByName('text') as Object3D).getWorldPosition(new THREE.Vector3())
    const before = placeOfWords()
    const say = (titleAs: string | undefined): void =>
      act(() => useDoc.setState((s) => ({ doc: { ...s.doc, nodes: { ...s.doc.nodes, zone: { ...s.doc.nodes.zone, style: { ...s.doc.nodes.zone.style, titleAs } } } } })))
    say('tab')
    state().scene.updateMatrixWorld(true)
    expect(tabsUnder('zone').length).toBe(1)
    expect(placeOfWords().toArray()).toEqual(before.toArray())
    say(undefined)
    expect(tabsUnder('zone')).toEqual([])
  })
})
