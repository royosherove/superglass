// @vitest-environment jsdom
import { act } from 'react'
import * as THREE from 'three'
import type { BufferGeometry, Material, Mesh, Texture } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The share of the title of a zone on the stage of the rings' tests (ringStage.testkit.tsx): the real shape
 * components on the real stores. What is checked is how strong the words of a title are painted, lying and
 * standing, and what the title hands over to the readable names, by numbers and counts: with no word the
 * numbers of a zone without it, with a word the words alone at that share.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import { ZONE_WALL } from '../../geometry/zoneWall'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeStyle, ShapeKind } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls } from '../../ui/settings/zoneWallChoices'
import { smallName } from '../names'
import { DIMMED_OPACITY } from './constants'
import { NAME_PLATE, TITLE_TAB } from './NodeLabel'
import { closeStage, frame, mount, openStage, shape } from './ringStage.testkit'

const PLUM = '#7a4f8a'
const SIZE = { width: 420, depth: 280 }

/** What stands round a zone, each with the words of a style that draw it. */
const FRAMES = {
  wall: {},
  dashes: { dash: 'dashed' },
  dots: { dash: 'dotted' },
  brackets: { frame: 'brackets' },
  tab: { titleAs: 'tab' },
} as const satisfies Record<string, Partial<NodeStyle>>
type Frame = keyof typeof FRAMES
const EVERY_FRAME = Object.keys(FRAMES) as Frame[]

/** What a zone says of the share of its title, each with the share that its words are painted at. */
const SAYS = {
  none: { style: {}, share: 1 },
  whole: { style: { labelOpacity: 1 }, share: 1 },
  part: { style: { labelOpacity: 0.4 }, share: 0.4 },
  nought: { style: { labelOpacity: 0 }, share: 0 },
} as const satisfies Record<string, { style: Partial<NodeStyle>; share: number }>
type Says = keyof typeof SAYS
const EVERY_SAYING = Object.keys(SAYS) as Says[]

/** How a title is drawn: lying in its corner, or standing and facing the camera. */
const WAYS = { lying: {}, standing: { labelMode: 'billboard' } } as const satisfies Record<string, Partial<NodeStyle>>
type Way = keyof typeof WAYS
const EVERY_WAY = Object.keys(WAYS) as Way[]

const idOf = (way: Way, round: Frame, says: Says): string => `${way}-${round}-${says}`
const every = (way: Way, round: Frame): string[] => EVERY_SAYING.map((says) => idOf(way, round, says))

/** What a row may lay under the word straight into the memory of the app, each with the share that it paints. */
const IN_MEMORY: ReadonlyArray<[name: string, laid: unknown, share: number]> = [
  ['a text', 'faint', 1],
  ['what is no number', Number.NaN, 1],
  ['no end', Number.POSITIVE_INFINITY, 1],
  ['a list', [0.4], 1],
  ['nothing at all', null, 1],
  ['a number over the most', 7, 1],
  ['a number under the least', -3, 0],
]

/** A made picture of 48 by 24 with its bytes inside the drawing. */
const TWILL = entry('twill.png', factsOf(pngHead(48, 24)), { data: photoAddress(pngHead(48, 24)) })

/** Every zone of the rows, three shapes of another kind that keep the word, and the zones of a floor with a picture. */
function diagram(): ArchDocument {
  const doc = createDocument('Orchard rows')
  const layerId = doc.layers[0].id
  let at = 0
  const add = (id: string, kind: ShapeKind, style: Partial<NodeStyle>) => {
    doc.nodes[id] = createNode({ id, kind, layerId, x: at++ * 700, z: 0, label: 'Quince plot', ...(kind === 'zone' ? { size: SIZE } : null), style: { fill: PLUM, ...style } })
  }
  for (const way of EVERY_WAY) for (const round of EVERY_FRAME) for (const says of EVERY_SAYING) add(idOf(way, round, says), 'zone', { ...WAYS[way], ...FRAMES[round], ...SAYS[says].style })
  for (const kind of ['box', 'note', 'text'] as const) {
    add(`${kind}-plain`, kind, {})
    add(`${kind}-kept`, kind, { labelOpacity: 0.4 })
  }
  for (const says of EVERY_SAYING) add(`pictured-${says}`, 'zone', { picture: 'f1', ...SAYS[says].style })
  add('gone', 'zone', { fillOpacity: 0, strokeOpacity: 0, labelOpacity: 0 })
  add('kept', 'zone', {})
  IN_MEMORY.forEach(([, laid], order) => add(`memory-${order}`, 'zone', { labelOpacity: laid as number }))
  doc.files = { f1: TWILL }
  return doc
}

beforeEach(async () => {
  await openStage()
  useDoc.getState().setDocument(diagram())
})
afterEach(() => {
  act(() => resetZoneWalls())
  closeStage()
  vi.restoreAllMocks()
})

const round = (value: number) => Math.round(value * 1000) / 1000

/** Everything under a shape that bears this name. */
function named(id: string, name: string): Mesh[] {
  const found: Mesh[] = []
  shape(id).traverse((object) => void (object.name === name && found.push(object as Mesh)))
  return found
}

/** How strong each text of a shape is painted: the stand-in of the text renderer keeps what its painter wrote. */
const words = (id: string): number[] => (named(id, 'text') as Array<Mesh & { fillOpacity: number }>).map((text) => round(text.fillOpacity))

/** The plate of a tab as it is painted: its material and what is written at each of its corners. */
function tab(id: string): { strength: number; corners: number[] } {
  const [plate] = named(id, TITLE_TAB) as Mesh<BufferGeometry, Material>[]
  const paint = plate.geometry.getAttribute('color')
  return { strength: round(plate.material.opacity), corners: Array.from({ length: paint.count }, (_none, corner) => round(paint.getW(corner))) }
}

/** How many objects a shape is drawn from. */
function count(id: string): number {
  let objects = 0
  shape(id).traverse(() => void objects++)
  return objects
}

const outOfFocus = (): void => {
  act(() => useUI.setState({ focusLayerIds: ['another-layer'] }))
  frame()
}

describe('the words of the title of a zone are painted at the share that its style says', () => {
  describe.each(EVERY_WAY)('%s', (way) => {
    it.each(EVERY_FRAME)('with %s: whole with no word and with 1, at 0.4 of it with 0.4, not at all with a nought', (frameOf) => {
      mount(every(way, frameOf))
      expect(EVERY_SAYING.map((says) => words(idOf(way, frameOf, says)))).toEqual(EVERY_SAYING.map((says) => [SAYS[says].share]))
    })

    it.each(EVERY_FRAME)('with %s on a layer out of focus: the same times the dimming', (frameOf) => {
      mount(every(way, frameOf))
      outOfFocus()
      expect(EVERY_SAYING.map((says) => words(idOf(way, frameOf, says)))).toEqual(EVERY_SAYING.map((says) => [round(SAYS[says].share * DIMMED_OPACITY)]))
    })

    it('what the title hands over to the readable names: the strength of a zone that says none, and the share of its words beside it', () => {
      mount(every(way, 'tab'))
      const handed = (says: Says) => smallName(idOf(way, 'tab', says))!
      expect(EVERY_SAYING.map((says) => handed(says).strength)).toEqual([1, 1, 1, 1])
      expect(EVERY_SAYING.map((says) => handed(says).words)).toEqual([undefined, undefined, 0.4, 0])
      expect(Object.keys(handed('none')).sort()).toEqual(['drawnAt', 'lies', 'object', 'strength'])
      outOfFocus()
      expect(EVERY_SAYING.map((says) => round(handed(says).strength))).toEqual([DIMMED_OPACITY, DIMMED_OPACITY, DIMMED_OPACITY, DIMMED_OPACITY])
      expect(EVERY_SAYING.map((says) => handed(says).words)).toEqual([undefined, undefined, 0.4, 0])
    })

    it.each(EVERY_FRAME)('with %s a zone is drawn from as many objects whatever it says of its title', (frameOf) => {
      mount(every(way, frameOf))
      const plain = count(idOf(way, frameOf, 'none'))
      expect(EVERY_SAYING.map((says) => count(idOf(way, frameOf, says)))).toEqual([plain, plain, plain, plain])
    })
  })

  it('the plate of a tab under a lying title is painted corner for corner as on the zone that says no share, in focus and out of it', () => {
    mount(every('lying', 'tab'))
    const plain = tab(idOf('lying', 'tab', 'none'))
    expect(plain.strength).toBeGreaterThan(0)
    for (const says of EVERY_SAYING) expect(tab(idOf('lying', 'tab', says))).toEqual(plain)
    outOfFocus()
    const dimmed = tab(idOf('lying', 'tab', 'none'))
    expect(dimmed.strength).toBe(round(plain.strength * DIMMED_OPACITY))
    for (const says of EVERY_SAYING) expect(tab(idOf('lying', 'tab', says))).toEqual(dimmed)
  })

  it('a box, a note and a text that keep the word paint their names as their twins without it', () => {
    const kinds = ['box', 'note', 'text'] as const
    mount(kinds.flatMap((kind) => [`${kind}-plain`, `${kind}-kept`]))
    for (const kind of kinds) {
      expect(words(`${kind}-plain`).length).toBeGreaterThan(0)
      expect(words(`${kind}-kept`)).toEqual(words(`${kind}-plain`))
      expect(count(`${kind}-kept`)).toBe(count(`${kind}-plain`))
    }
    expect(words('box-kept')).toEqual([1])
    expect(smallName('box-kept')).not.toHaveProperty('words')
  })

  it.each(IN_MEMORY.map(([name, , share], order) => [name, order, share] as const))('%s under the word in memory throws nothing and paints the title inside the bounds', (_name, order, share) => {
    expect(() => mount([`memory-${order}`])).not.toThrow()
    expect(words(`memory-${order}`)).toEqual([share])
  })

  it('over a picture on the floor the plate under the title stays at every share but a nought: no plate without words', async () => {
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_address, loaded) => {
      const texture = new THREE.Texture()
      texture.image = { width: 48, height: 24 }
      queueMicrotask(() => loaded?.(texture as Texture<HTMLImageElement>))
      return texture as Texture<HTMLImageElement>
    })
    useRemote.setState({ connected: false })
    mount(EVERY_SAYING.map((says) => `pictured-${says}`))
    // Frames until the load of the picture has answered.
    for (let drawn = 0; drawn < 8; drawn++) {
      frame()
      await act(async () => {
        await Promise.resolve()
      })
    }
    const plates = (says: Says) => named(`pictured-${says}`, NAME_PLATE) as Mesh<BufferGeometry, Material>[]
    expect(EVERY_SAYING.map((says) => plates(says).length)).toEqual([1, 1, 1, 0])
    expect(round(plates('part')[0].material.opacity)).toBe(round(plates('none')[0].material.opacity))
    expect(EVERY_SAYING.map((says) => words(`pictured-${says}`))).toEqual(EVERY_SAYING.map((says) => [SAYS[says].share]))
  })
})

describe('a zone whose floor, frame and title are all at nought', () => {
  const mark = (ids: string[], hovered: string | null = null): void => {
    act(() => useUI.setState({ selection: { nodeIds: ids, edgeIds: [] }, hoveredNodeId: hovered }))
    frame()
  }
  /** The meshes of the body of a zone that are drawn, each with its kind of material and its strength: the floor, the line, the wall. */
  const paint = (id: string) =>
    (shape(id).children as Mesh<BufferGeometry, Material>[]).filter((mesh) => mesh.isMesh && mesh.visible && mesh.name === '').map((mesh) => [mesh.material.type, round(mesh.material.opacity)])
  const lineOf = (id: string) => paint(id).find(([type]) => type === 'MeshBasicMaterial')

  it.each([
    ['always', ZONE_WALL.line],
    ['never', 1],
  ] as const)('walls %s: nothing of it is painted at rest; selected or under the pointer its outline is as strong as on the zone beside it', (walls, line) => {
    act(() => chooseZoneWalls('shown', walls))
    mount(['gone', 'kept'])
    expect(paint('gone').map(([, strength]) => strength)).toEqual(paint('gone').map(() => 0))
    expect(words('gone')).toEqual([0])
    mark(['gone', 'kept'])
    expect(lineOf('kept')).toEqual(['MeshBasicMaterial', line])
    expect(lineOf('gone')).toEqual(lineOf('kept'))
    mark([], 'gone')
    expect(lineOf('gone')).toEqual(['MeshBasicMaterial', line])
    // The title of a zone keeps one strength whether the zone is marked or not.
    expect(words('gone')).toEqual([0])
    mark([])
    expect(paint('gone').map(([, strength]) => strength)).toEqual(paint('gone').map(() => 0))
  })
})
