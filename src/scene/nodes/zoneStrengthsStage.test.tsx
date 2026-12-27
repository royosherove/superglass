// @vitest-environment jsdom
import { act } from 'react'
import type { BufferGeometry, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The three strengths of a zone on the stage of the rings' tests (ringStage.testkit.tsx): the real shape
 * components on the real stores. What is checked is how strong each part of a zone is painted, by numbers and
 * counts: with no word the numbers that the stage painted before the words, with a word those numbers at the
 * share that the word says, and the floor as strong as its own word says.
 */

vi.mock('../../factory/stage', async () => (await import('./ringLooks.testkit')).stage)
vi.mock('../../sim/pulse', async () => (await import('./ringLooks.testkit')).pulse)
vi.mock('../layerDive', async (original) => ({ ...(await original<typeof import('../layerDive')>()), ...(await import('./ringLooks.testkit')).layerDive }))
vi.mock('@react-three/drei', async () => (await import('./ringLooks.testkit')).drei)

import { freehandSet } from '../../freehand/on'
import { nodeParts } from '../../geometry/shapes3d'
import type { BodyPart } from '../../geometry/shapes3d'
import { ZONE_WALL, zoneDashPaint } from '../../geometry/zoneWall'
import { createDocument, createNode } from '../../model/defaults'
import { withFillRun } from '../../model/fillRun'
import type { ArchDocument, NodeStyle } from '../../model/types'
import { zoneFrame } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { chooseZoneWalls, resetZoneWalls, zoneWallsInUse } from '../../ui/settings/zoneWallChoices'
import { LINE_BY_HAND } from './freehandLine'
import { TITLE_TAB } from './NodeLabel'
import { closeStage, frame, mount, node, openStage, shape } from './ringStage.testkit'

const MOSS = '#3f7f5a'
const SIZE = { width: 440, depth: 300 }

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
const LINED: readonly Frame[] = ['dashes', 'dots', 'brackets']

/** What a zone says of its strengths. */
const SAYS = {
  plain: {},
  faint: { strokeOpacity: 0.3 },
  floored: { fillOpacity: 0.6 },
  titled: { labelOpacity: 0.4 },
  both: { fillOpacity: 0.6, strokeOpacity: 0.3 },
  bare: { fillOpacity: 0, strokeOpacity: 0 },
} as const satisfies Record<string, Partial<NodeStyle>>
type Says = keyof typeof SAYS
const EVERY_SAYING = Object.keys(SAYS) as Says[]

const idOf = (round: Frame, says: Says): string => `${round}-${says}`

/**
 * THE NUMBERS OF BEFORE: how strong the stage painted each part of a zone of the kind's own wash before a style
 * could say a strength, read there and pinned. A zone that says no word is painted by them to this day.
 */
const BEFORE: Record<Frame, Partial<Record<BodyPart, number>>> = {
  wall: { fill: 0.16, rim: 0.9, trim: 0.38 },
  dashes: { fill: 0.16, trim: 0.9 },
  dots: { fill: 0.16, trim: 0.9 },
  brackets: { fill: 0.16, trim: 0.9 },
  tab: { fill: 0.16, rim: 0.9, trim: 0.38 },
}
/** The same with walls not shown: the slab and its line, whole. */
const BEFORE_UNWALLED: Partial<Record<BodyPart, number>> = { fill: 0.16, rim: 1 }
/** How strong the plate of a tab was before: as the wall. */
const TAB_BEFORE = 0.38
/** How strong the floor of a zone was whose fill runs from one colour into another. */
const RUN_BEFORE = 0.5

/** One zone for each frame and each saying, and four whose floor runs. */
function diagram(): ArchDocument {
  const doc = createDocument('Allotments')
  const layerId = doc.layers[0].id
  let at = 0
  const add = (id: string, style: Partial<NodeStyle>) => {
    doc.nodes[id] = createNode({ id, kind: 'zone', layerId, x: at++ * 700, z: 0, label: 'Herb beds', size: SIZE, style: { fill: MOSS, ...style } })
  }
  for (const round of EVERY_FRAME) for (const says of EVERY_SAYING) add(idOf(round, says), { ...FRAMES[round], ...SAYS[says] })
  for (const [id, words] of Object.entries({ 'run-plain': {}, 'run-under': { fillOpacity: 0.2 }, 'run-nought': { fillOpacity: 0 }, 'run-over': { fillOpacity: 0.8 } })) {
    add(id, words)
    doc.nodes[id].style = withFillRun(doc.nodes[id].style, { from: '#204060', to: '#e0c080' })
  }
  return doc
}

beforeEach(async () => {
  await openStage()
  useDoc.getState().setDocument(diagram())
})
afterEach(() => {
  act(() => resetZoneWalls())
  closeStage()
})

const round = (value: number) => Math.round(value * 1000) / 1000
const PARTS: readonly BodyPart[] = ['fill', 'rim', 'trim']
type Painted = Mesh<BufferGeometry, Material & Partial<Pick<MeshStandardMaterial, 'color'>>>

/** The meshes of a zone that are drawn and are no line of the pen, no plate and no outline of a mark. */
const drawn = (id: string) => (shape(id).children as Painted[]).filter((mesh) => mesh.isMesh && mesh.visible && mesh.name === '')

/** The body of a zone as it is painted now: each mesh under the part of the parts that the zone is built from at a line of `width`. */
function body(id: string, width = node(id).style.strokeWidth): Partial<Record<BodyPart, Painted>> {
  const { kind, size, style } = node(id)
  const built = nodeParts(kind, size, width, zoneWallsInUse(), zoneFrame(kind, style))
  const found: Partial<Record<BodyPart, Painted>> = {}
  for (const mesh of drawn(id)) {
    const part = PARTS.find((name) => built[name] === mesh.geometry)
    if (part) found[part] = mesh
  }
  return found
}

/** How strong each part of the body of a zone is painted. */
const strengths = (id: string, width?: number): Partial<Record<BodyPart, number>> => Object.fromEntries(Object.entries(body(id, width)).map(([part, mesh]) => [part, round(mesh.material.opacity)]))

/** The numbers of before with every part that stands round the zone at a share, and the floor as said. */
const shared = (before: Partial<Record<BodyPart, number>>, share: number, floor = before.fill): Partial<Record<BodyPart, number>> =>
  Object.fromEntries(Object.entries(before).map(([part, strength]) => [part, part === 'fill' ? floor : round(strength * share)]))

/** How see-through the plate of a tab is: what is written at each of its corners. Nothing where the zone has no plate. */
function plateStrengths(id: string): number[] {
  const found: Object3D[] = []
  shape(id).traverse((object) => void (object.name === TITLE_TAB && found.push(object)))
  const paint = (found[0] as Mesh | undefined)?.geometry.getAttribute('color')
  return paint ? [...new Set(Array.from({ length: paint.count }, (_none, at) => round(paint.getW(at))))] : []
}

type Line = Mesh<BufferGeometry, MeshStandardMaterial | MeshBasicMaterial>
const lineOf = (id: string) => shape(id).getObjectByName(LINE_BY_HAND) as Line
const byHand = (): void => {
  act(() => useDoc.getState().setShapeTheme(freehandSet()!))
  frame()
}
const mark = (ids: string[], hovered: string | null = null): void => {
  act(() => useUI.setState({ selection: { nodeIds: ids, edgeIds: [] }, hoveredNodeId: hovered }))
  frame()
}
const every = (round: Frame): string[] => EVERY_SAYING.map((says) => idOf(round, says))

describe('how strong the parts of a zone are painted', () => {
  it.each(EVERY_FRAME)('with %s and no word: by the numbers of before', (round) => {
    mount(every(round))
    expect(strengths(idOf(round, 'plain'))).toEqual(BEFORE[round])
  })

  it.each(EVERY_FRAME)('with %s and a share for its frame: every part round it at that share of its number of before, the floor as before', (round) => {
    mount(every(round))
    expect(strengths(idOf(round, 'faint'))).toEqual(shared(BEFORE[round], 0.3))
  })

  it.each(EVERY_FRAME)('with %s and a strength for its floor alone: the floor as said, and its wall and its line as strong as without the word', (round) => {
    mount(every(round))
    expect(strengths(idOf(round, 'floored'))).toEqual(shared(BEFORE[round], 1, 0.6))
  })

  it.each(EVERY_FRAME)('with %s and both words: each part by its own word; with a nought twice: no floor and no frame', (round) => {
    mount(every(round))
    expect(strengths(idOf(round, 'both'))).toEqual(shared(BEFORE[round], 0.3, 0.6))
    expect(strengths(idOf(round, 'bare'))).toEqual(shared(BEFORE[round], 0, 0))
  })

  it.each(EVERY_FRAME)('with %s and a share for its title alone: part for part as the zone that says none', (round) => {
    mount(every(round))
    expect(strengths(idOf(round, 'titled'))).toEqual(BEFORE[round])
    expect(plateStrengths(idOf(round, 'titled'))).toEqual(plateStrengths(idOf(round, 'plain')))
  })

  it.each(EVERY_FRAME)('with %s a zone is built from the same pieces whatever it says: as many meshes, no new piece and no new kind of material', (round) => {
    mount(every(round))
    const plain = drawn(idOf(round, 'plain'))
    expect(plain).toHaveLength(Object.keys(BEFORE[round]).length)
    for (const says of EVERY_SAYING) {
      const other = drawn(idOf(round, says))
      expect(other.map((mesh) => mesh.material.type)).toEqual(plain.map((mesh) => mesh.material.type))
      other.forEach((mesh, order) => expect(mesh.geometry).toBe(plain[order].geometry))
    }
  })

  it.each(LINED)('the colour of %s is the colour that reads at their whole strength over the floor as it is drawn: a share turns no colour', (round) => {
    mount(every(round))
    const background = useDoc.getState().doc.settings.background
    const colourOf = (says: Says) => `#${body(idOf(round, says)).trim!.material.color!.getHexString()}`
    expect(colourOf('faint')).toBe(colourOf('plain'))
    expect(colourOf('plain')).toBe(zoneDashPaint(MOSS, 0.16, background).color.toLowerCase())
    expect(colourOf('floored')).toBe(zoneDashPaint(MOSS, 0.6, background).color.toLowerCase())
    expect(colourOf('both')).toBe(colourOf('floored'))
  })

  it('the plate of a tab is as strong as the wall: at the share of the frame, and not moved by the word of the floor', () => {
    mount(every('tab'))
    expect(EVERY_SAYING.map((says) => plateStrengths(idOf('tab', says)))).toEqual([[TAB_BEFORE], [round(TAB_BEFORE * 0.3)], [TAB_BEFORE], [TAB_BEFORE], [round(TAB_BEFORE * 0.3)], [0]])
  })

  it('a zone with no frame that is selected or under the pointer shows its outline as strong as any zone', () => {
    mount(['wall-plain', 'wall-bare'])
    // The outline of a marked zone is wider than its line: its parts are told by their order, the floor, the line, the wall.
    const paint = (id: string) => drawn(id).map((mesh) => [mesh.material.type, round(mesh.material.opacity)])
    mark(['wall-plain', 'wall-bare'])
    expect(paint('wall-plain')).toEqual([['MeshStandardMaterial', BEFORE.wall.fill], ['MeshBasicMaterial', ZONE_WALL.line], ['MeshStandardMaterial', BEFORE.wall.trim]])
    expect(paint('wall-bare')).toEqual([['MeshStandardMaterial', 0], ['MeshBasicMaterial', ZONE_WALL.line], ['MeshStandardMaterial', 0]])
    mark([], 'wall-bare')
    expect(paint('wall-bare')[1]).toEqual(['MeshBasicMaterial', ZONE_WALL.line])
    mark([])
    expect(strengths('wall-bare')).toEqual(shared(BEFORE.wall, 0, 0))
  })

  it('with walls not shown the line of the zone is whole with no word, and at its share with one', () => {
    act(() => chooseZoneWalls('shown', 'never'))
    mount(every('wall'))
    expect(strengths('wall-plain')).toEqual(BEFORE_UNWALLED)
    expect(strengths('wall-titled')).toEqual(BEFORE_UNWALLED)
    expect(strengths('wall-faint')).toEqual(shared(BEFORE_UNWALLED, 0.3))
    expect(strengths('wall-both')).toEqual(shared(BEFORE_UNWALLED, 0.3, 0.6))
    expect(strengths('wall-bare')).toEqual(shared(BEFORE_UNWALLED, 0, 0))
  })

  it('under the pen the line by hand is as strong as the exact line was, at the share of the frame, and whole under a mark', () => {
    mount([...every('wall'), ...every('dashes')])
    byHand()
    const lineStrength = (id: string) => round(lineOf(id).material.opacity)
    for (const drawnBy of ['wall', 'dashes'] as const) {
      expect(EVERY_SAYING.map((says) => lineStrength(idOf(drawnBy, says)))).toEqual([ZONE_WALL.line, round(ZONE_WALL.line * 0.3), ZONE_WALL.line, ZONE_WALL.line, round(ZONE_WALL.line * 0.3), 0])
    }
    // Under the pen the body of a zone has no line of its own: its floor and its wall, the wall at the share.
    expect(strengths('wall-faint', 0)).toEqual({ fill: BEFORE.wall.fill, trim: round(BEFORE.wall.trim! * 0.3) })
    mark(['wall-bare'], 'dashes-bare')
    expect([lineStrength('wall-bare'), lineStrength('dashes-bare')]).toEqual([ZONE_WALL.line, ZONE_WALL.line])
  })

  it('a floor that runs from one colour into another is never fainter than a half, whatever its word says, a nought too', () => {
    mount(['run-plain', 'run-under', 'run-nought', 'run-over'])
    const floor = (id: string) => round(drawn(id)[0].material.opacity)
    expect(['run-plain', 'run-under', 'run-nought', 'run-over'].map(floor)).toEqual([RUN_BEFORE, RUN_BEFORE, RUN_BEFORE, 0.8])
  })
})
