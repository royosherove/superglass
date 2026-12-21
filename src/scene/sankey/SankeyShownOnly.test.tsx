// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { Mesh, Object3D, WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawnAlone } from '../../export/shapesAlone'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { resetLiveChanges } from '../liveChanges'
import { BAND_ROOM, gapsDrawn } from './bandArrays'
import { barWords } from './labelPlace'
import { SankeyView } from './SankeyView'
import { quarry, QUARRY_WIDE } from './testing/quarry'

/**
 * A Sankey on the stage while only some of its bars are shown ("Show only", a phase, a picture of chosen
 * shapes): the real views on a stage with no graphics card behind it. What is held is which bands have an area
 * in the meshes, which lines and which words are mounted, and what is written when the shown bars change.
 */

/** A line of words as a group that says its text and lies where the line is put: no text renderer is asked. */
vi.mock('../nodes/NodeLabel', () => ({
  FlatText: ({ text, position }: { text: string; position: [number, number, number] }) => <group name={`words:${text}`} position={position} />,
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0

const scene = (): Object3D => store.getState().scene
const named = (name: string): Object3D | undefined => scene().getObjectByName(name)
const gapMeshes = (): Mesh[] =>
  named('sankeys')!
    .children.filter((child) => child.name.startsWith('sankey-bands:'))
    .map((child) => child as Mesh)
const frame = () => act(() => store.getState().advance((time += 1 / 60)))
const open = (doc: ArchDocument) => act(() => useDoc.getState().setDocument(doc))
const showOnly = (bars: readonly string[] | null) => act(() => useUI.getState().showOnly(bars))

const ROOM = BAND_ROOM.points * 3

/** Whether a room of a mesh holds a band with an area: its points are not all one point. */
function hasArea(mesh: Mesh, room: number): boolean {
  const points = mesh.geometry.getAttribute('position').array
  for (let at = room * ROOM + 3; at < (room + 1) * ROOM; at++) if (Math.abs(points[at] - points[room * ROOM + (at % 3)]) > 1e-6) return true
  return false
}

/** The bands of `sk1` that its meshes draw with an area, each once, sorted: a room of a mesh is that of the band that the gap names there. */
function areas(doc: ArchDocument): string[] {
  const meshes = gapMeshes()
  const gaps = gapsDrawn(doc, 'sk1')
  expect(meshes).toHaveLength(gaps.length)
  return [...new Set(gaps.flatMap((gap, nth) => gap.bands.filter((_, room) => hasArea(meshes[nth], room)).map((band) => band.id)))].sort()
}

const written = (): number[] => gapMeshes().map((mesh) => mesh.userData.written as number)
const handed = (): number[][] => gapMeshes().map((mesh) => [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('color'), mesh.geometry.getIndex()!].map((buffer) => (buffer as THREE.BufferAttribute).version))

const THREE_BARS = ['Quarry', 'Kiln', 'Depot']
const BETWEEN_THREE = ['e-Kiln-Depot', 'e-Quarry-Depot', 'e-Quarry-Kiln']

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useDoc.getState().newDocument('shown only')
  useUI.setState({ viewMode: '3d', focusLayerIds: [], shownNodeIds: null, shownBy: null, phaseHolds: null, hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } })
  root = createRoot(document.createElement('canvas'))
  const renderer = {
    render: () => {},
    setSize: () => {},
    setPixelRatio: () => {},
    getPixelRatio: () => 1,
    dispose: () => {},
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 1, needsUpdate: false },
    xr: { enabled: false, isPresenting: false, addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} },
  } as unknown as WebGLRenderer
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true })
  act(() => {
    store = root.render(<SankeyView />)
  })
})

afterEach(() => {
  act(() => root.unmount())
  act(() => useUI.setState({ shownNodeIds: null, shownBy: null, phaseHolds: null, hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] } }))
  resetLiveChanges()
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the bands of a Sankey while only some of its bars are shown', () => {
  it('have an area between two shown bars and nowhere else, and all of them again once everything is shown', () => {
    const doc = quarry()
    open(doc)
    expect(areas(doc)).toEqual(QUARRY_WIDE)
    showOnly(THREE_BARS)
    expect(areas(doc)).toEqual(BETWEEN_THREE)
    showOnly(null)
    expect(areas(doc)).toEqual(QUARRY_WIDE)
  })

  it('do so in every gap of a Sankey that steps down, each band where it lay', () => {
    const doc = quarry(40)
    open(doc)
    expect(gapMeshes()).toHaveLength(2)
    const before = gapMeshes().map((mesh) => [...mesh.geometry.getAttribute('position').array])
    const passing = gapsDrawn(doc, 'sk1').map((gap) => gap.bands.findIndex((band) => band.id === 'e-Quarry-Depot'))
    showOnly(THREE_BARS)
    expect(gapMeshes()).toHaveLength(2)
    expect(areas(doc)).toEqual(BETWEEN_THREE)
    gapMeshes().forEach((mesh, nth) => {
      const room = passing[nth]
      expect([...mesh.geometry.getAttribute('position').array.slice(room * ROOM, (room + 1) * ROOM)]).toEqual(before[nth].slice(room * ROOM, (room + 1) * ROOM))
    })
    showOnly(null)
    expect(areas(doc)).toEqual(QUARRY_WIDE)
  })

  it('are drawn as lines for the thin bands between shown bars alone, and the mesh of lines is not mounted where none is left', () => {
    open(quarry())
    const thin = () => named('sankey-thin:sk1')?.userData
    expect(thin()).toMatchObject({ hairlines: 1, noughts: 1 })
    showOnly(['Kiln', 'Dust', 'Quarry'])
    expect(thin()).toMatchObject({ hairlines: 1, noughts: 0 })
    showOnly(['Yard', 'Spill'])
    expect(thin()).toMatchObject({ hairlines: 0, noughts: 1 })
    showOnly(THREE_BARS)
    expect(named('sankey-thin:sk1')).toBeUndefined()
    showOnly(null)
    expect(thin()).toMatchObject({ hairlines: 1, noughts: 1 })
  })

  it('are not drawn for a connector that the phase on the stage took away, though both its bars are shown', () => {
    const doc = quarry()
    open(doc)
    act(() => useUI.setState({ phaseHolds: { phase: 'later', shapes: Object.keys(doc.nodes), gone: ['e-Quarry-Kiln', 'e-Kiln-Dust'] } }))
    expect(areas(doc)).toEqual(QUARRY_WIDE.filter((id) => id !== 'e-Quarry-Kiln'))
    expect(named('sankey-thin:sk1')?.userData).toMatchObject({ hairlines: 0, noughts: 1 })
    act(() => useUI.setState({ phaseHolds: null }))
    expect(areas(doc)).toEqual(QUARRY_WIDE)
  })

  it('write the rooms of the bands that went or came and no other when the shown bars change, into the buffers that the mesh held', () => {
    open(quarry())
    const [mesh] = gapMeshes()
    const geometry = mesh.geometry
    const went = QUARRY_WIDE.length - BETWEEN_THREE.length
    expect(written()).toEqual([14])
    showOnly(THREE_BARS)
    expect(written()).toEqual([14 + went])
    const shownOnly = handed()
    for (let n = 0; n < 5; n++) frame()
    expect(written()).toEqual([14 + went])
    expect(handed()).toEqual(shownOnly)
    showOnly(['Quarry', 'Kiln'])
    expect(written()).toEqual([14 + went + 2])
    showOnly(null)
    expect(written()).toEqual([14 + went + 2 + QUARRY_WIDE.length - 1])
    expect(gapMeshes()).toEqual([mesh])
    expect(mesh.geometry).toBe(geometry)
  })
})

describe('a picture of chosen bars alone', () => {
  it('is drawn with the bands between the chosen bars and no other, wide or thin, and the stage holds all of them again after it', () => {
    const doc = quarry()
    open(doc)
    const drawn = { bands: [] as string[], lines: true }
    drawnAlone(['Quarry', 'Kiln'], scene(), () => {
      drawn.bands = areas(doc)
      drawn.lines = named('sankey-thin:sk1') !== undefined
    })
    expect(drawn).toEqual({ bands: ['e-Quarry-Kiln'], lines: false })
    frame()
    expect(areas(doc)).toEqual(QUARRY_WIDE)
    expect(named('sankey-thin:sk1')).toBeDefined()
  })
})

/** The bars whose words are mounted, and the bars whose words lie on a plate. */
const worded = (): string[] => named('sankey-words:sk1')!.children.map((child) => child.name.replace('sankey-words-of:', ''))
const plated = (doc: ArchDocument): string[] => barWords(doc, 'sk1').flatMap((one) => (named(`sankey-plate:${one.id}`) ? [one.id] : []))

/** Where each line of the words of a bar lies. */
const linesOf = (bar: string): number[][] =>
  named(`sankey-words-of:${bar}`)!
    .children.filter((child) => child.name.startsWith('words:'))
    .map((line) => line.position.toArray())

describe('the words beside the bars of a Sankey while only some of its bars are shown', () => {
  it('are mounted for the shown bars alone, each line where it lay with everything shown, on the plate it had', () => {
    const doc = quarry()
    open(doc)
    const all = worded()
    const plates = plated(doc)
    expect(all).toContain('Yard')
    expect(plates).toEqual(['Kiln', 'Yard'])
    const before = new Map(THREE_BARS.map((bar) => [bar, linesOf(bar)]))
    showOnly(THREE_BARS)
    expect(worded()).toEqual(all.filter((bar) => THREE_BARS.includes(bar)))
    expect(worded()).toEqual(THREE_BARS)
    expect(plated(doc)).toEqual(['Kiln'])
    for (const bar of THREE_BARS) expect(linesOf(bar)).toEqual(before.get(bar))
    showOnly(null)
    expect(worded()).toEqual(all)
    expect(plated(doc)).toEqual(plates)
  })

  it('are not drawn for a bar that is off the stage, also while it is pointed at or picked', () => {
    const doc = quarry()
    open(doc)
    const crowded = barWords(doc, 'sk1').find((one) => !one.fits)!.id
    act(() => useUI.setState({ hoveredNodeId: crowded, selection: { nodeIds: ['Yard'], edgeIds: [] } }))
    expect(worded()).toEqual(expect.arrayContaining([crowded, 'Yard']))
    act(() => useUI.setState({ shownNodeIds: THREE_BARS }))
    expect(worded()).toEqual(THREE_BARS)
    act(() => useUI.setState({ shownNodeIds: [...THREE_BARS, crowded] }))
    expect(worded()).toEqual([...THREE_BARS, crowded])
  })

  it('are those of the chosen bars alone in a picture of chosen bars, and all of them again after it', () => {
    open(quarry())
    const all = worded()
    let drawn: string[] = []
    drawnAlone(['Quarry', 'Kiln'], scene(), () => {
      drawn = worded()
    })
    expect(drawn).toEqual(['Quarry', 'Kiln'])
    frame()
    expect(worded()).toEqual(all)
  })
})

describe('the mark of a picked band while only some bars are shown', () => {
  it('is no outline and no plate for a band whose bar is off the stage', () => {
    open(quarry())
    act(() => useUI.setState({ selection: { nodeIds: [], edgeIds: ['e-Quarry-Yard', 'e-Quarry-Kiln'] } }))
    const marks = () => ['sankey-picked:e-Quarry-Yard', 'sankey-amount:e-Quarry-Yard', 'sankey-picked:e-Quarry-Kiln', 'sankey-amount:e-Quarry-Kiln'].map((name) => named(name) !== undefined)
    expect(marks()).toEqual([true, true, true, true])
    act(() => useUI.setState({ shownNodeIds: THREE_BARS }))
    expect(marks()).toEqual([false, false, true, true])
    act(() => useUI.setState({ shownNodeIds: null }))
    expect(marks()).toEqual([true, true, true, true])
  })
})
