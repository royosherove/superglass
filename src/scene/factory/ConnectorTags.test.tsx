// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ID } from '../../model/types'
import type { ArchDocument, EdgeFactory } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { ConnectorTags } from './ConnectorTags'
import { stageFrame } from './frame'
import type { PlateUniforms } from './plate'
import type { Box } from './plateLayout'
import { LINE_SIGN_ORDER } from './signRules'
import { signsDrawn } from './signsDrawn'

/**
 * The signs of a connector on the stage: the real component in a react-three-fiber scene with no graphics card
 * behind it, on a drawing of two shapes and one hand-off. What is checked is which plates are there, what a
 * test and a checker read from them (the mesh's name, its order, `userData`), that a sign keeps off the
 * tags, that a word a sign prints is in no tag, and what the drawing says it drew; where a sign stands is
 * `signRules.test.ts`, how it looks is checked in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const STAGE = { width: 800, height: 600 }

/** How wide the stand-in context measures a letter: six pixels, until a test paints the words in other letters. */
let letter = 6

/** A context that takes every call and measures every word as `letter` pixels a letter. */
function standIn(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = { measureText: (text: string) => ({ width: text.length * letter, actualBoundingBoxAscent: 7 }) }
  return new Proxy(own, {
    get: (target, name: string) => (name in target ? target[name] : () => {}),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D
}

/** Two shapes, 160 wide and 400 apart unless said otherwise, on one layer, and a hand-off from the first to the second. */
function diagram(set: Partial<EdgeFactory>, label = '', apart = 400): ArchDocument {
  const doc = createDocument('signs')
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: -apart / 2, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: apart / 2, z: 0, layerId: layer })
  const edge = createEdge({ id: 'way', source: 'a', target: 'b' })
  edge.factory = set
  edge.label = label
  doc.edges.way = edge
  return doc
}

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let drawing = 0

function state(): RootState {
  return store.getState()
}

interface Worn {
  mesh: THREE.Mesh
  uniforms: PlateUniforms
}

/** The plates that are shown, a sign's and the tags' alike. */
function plates(): Worn[] {
  const found: Worn[] = []
  state().scene.traverse((object) => {
    const uniforms = ((object as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms as unknown as PlateUniforms | undefined
    if (uniforms?.pinned && object.visible) found.push({ mesh: object as THREE.Mesh, uniforms })
  })
  return found
}

/** One frame: every `useFrame`, then the layout the first plate of a drawing asks for, with that drawing's camera. */
function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
  const renderer = { info: { render: { frame: ++drawing } } } as unknown as WebGLRenderer
  const first = plates()[0]
  if (first) (first.mesh.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void)(renderer, state().scene, state().camera)
}

function show(doc: ArchDocument): void {
  act(() => useDoc.getState().setDocument(doc))
  frame()
  frame()
}

/** What a block's plate says of itself, for a test and a checker. */
interface Said {
  box: Box
  at: { x: number; y: number }
  words: Box | null
}

const sign = (): Worn | undefined => plates().find(({ mesh }) => mesh.name.startsWith('line-sign:'))
const said = (part: 'carries' | 'only', id: ID = 'way'): Said => state().scene.getObjectByName(`line-sign:${id}:${part}`)!.userData as Said
const named = (name: string): Worn | undefined => plates().find(({ mesh }) => mesh.name === name)
const tags = (): Worn | undefined => plates().find(({ mesh }) => !mesh.name.startsWith('line-sign:'))

/** Where a plate is drawn, in pixels of the stage: its anchor as it is seen, and its shift from there. */
function boxOf({ uniforms }: Worn): Box {
  const seen = uniforms.anchor.value.clone().project(state().camera)
  const x = (seen.x * 0.5 + 0.5) * STAGE.width + uniforms.shiftPixels.value.x
  const y = (0.5 - seen.y * 0.5) * STAGE.height - uniforms.shiftPixels.value.y
  const { x: width, y: height } = uniforms.size.value
  return { x: x - width / 2, y: y - height / 2, width, height }
}

function CONFIGURATION(): Parameters<ReconcilerRoot<HTMLCanvasElement>['configure']>[0] {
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { ...STAGE, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

describe('the sign of a connector on the stage', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    letter = 6
    const context = standIn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never)
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } })
    ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
    stageFrame.width = STAGE.width
    stageFrame.height = STAGE.height
    stageFrame.pixelRatio.value = 1
    useUI.setState({ appMode: 'factory', factoryView: 'build', selection: { nodeIds: [], edgeIds: [] }, hoveredEdgeId: null, shownNodeIds: null })
    useUI.getState().setViewMode('2d')
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    act(() => {
      store = root.render(<ConnectorTags />)
    })
  })

  afterEach(() => {
    act(() => root.unmount())
    vi.restoreAllMocks()
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('a hand-off that asks for an outcome wears a plate named for it, under the work, on its own line', () => {
    // Its text says the word, as the panel writes it: the outcome is no tag, and the sign is there all the same.
    show(diagram({ role: 'flow', on: 'failed' }, 'failed'))
    const worn = sign()
    expect(worn?.mesh.name).toBe('line-sign:way:when')
    expect(worn?.mesh.renderOrder).toBe(LINE_SIGN_ORDER)
    expect(worn?.uniforms.opacity.value).toBe(1)
    // 22 px on a stage of 600 px, with its 2 px of paper all round; nothing else on the stage wears a plate.
    expect([worn?.uniforms.size.value.x, worn?.uniforms.size.value.y]).toEqual([26, 26])
    expect(plates()).toHaveLength(1)
    expect(worn?.mesh.userData).toMatchObject({ stands: 'line', crossed: 0, box: { width: 26, height: 26 } })
    // Where it is drawn is the box it says, and its middle is on the point of the line it names.
    const drawn = boxOf(worn!)
    const { box, at } = worn!.mesh.userData as { box: Box; at: { x: number; y: number } }
    expect(drawn.x).toBeCloseTo(box.x, 3)
    expect(drawn.y).toBeCloseTo(box.y, 3)
    expect(Math.abs(box.x + 13 - at.x)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(box.y + 13 - at.y)).toBeLessThanOrEqual(0.5)
  })

  it('in every view of AI factory, whatever is selected; in Basic there is no such plate', () => {
    show(diagram({ role: 'flow', on: 'failed' }))
    for (const view of ['story', 'simulate', 'observe', 'bottleneck'] as const) {
      act(() => useUI.getState().setFactoryView(view))
      frame()
      expect(sign()?.mesh.name, view).toBe('line-sign:way:when')
    }
    act(() => useUI.setState({ appMode: 'basic' }))
    frame()
    expect(sign()).toBeUndefined()
    expect(state().scene.getObjectByName('line-sign:way:when')).toBeUndefined()
  })

  it('"any way" takes the plate away, and another outcome keeps the one plate', () => {
    show(diagram({ role: 'flow', on: 'failed' }))
    const first = sign()?.mesh
    const ask = (on: string): void => {
      act(() =>
        useDoc.getState().apply((draft) => {
          draft.edges.way.factory = { role: 'flow', on }
        }),
      )
      frame()
      frame()
    }
    ask('passed')
    expect(sign()?.mesh).toBe(first)
    ask('')
    expect(state().scene.getObjectByName('line-sign:way:when')).toBeUndefined()
    ask('gaveUp')
    expect(sign()?.mesh.name).toBe('line-sign:way:when')
  })

  it('a connector that asks for nothing wears nothing', () => {
    show(diagram({ role: 'flow' }))
    expect(plates()).toHaveLength(0)
  })

  it('a ring with no room for 22 px between two shapes is worn 14 px across: its plate is the smaller painting', () => {
    // 24 px between the two shapes: a box of 26 beside the line would lie on both pictures, one of 18 stands between them.
    show(diagram({ role: 'flow', on: 'failed' }, '', 184))
    const worn = sign()
    expect(worn?.uniforms.opacity.value).toBe(1)
    expect([worn?.uniforms.size.value.x, worn?.uniforms.size.value.y]).toEqual([18, 18])
    expect(worn?.mesh.userData).toMatchObject({ stands: 'beside', crossed: 0, box: { width: 18, height: 18 } })
  })

  it('the sign keeps off its connector’s tags, which are drawn: the two never lie on each other', () => {
    // The connector's own text says something else, so the outcome is a tag as well as a sign.
    show(diagram({ role: 'flow', on: 'failed' }, 'fix it'))
    const worn = sign()
    const words = tags()
    expect(worn?.uniforms.opacity.value).toBe(1)
    expect(words?.uniforms.opacity.value).toBe(1)
    const ring = boxOf(worn!)
    const tag = boxOf(words!)
    const apart = tag.x >= ring.x + ring.width || tag.x + tag.width <= ring.x || tag.y >= ring.y + ring.height || tag.y + tag.height <= ring.y
    expect(apart).toBe(true)
  })

  it('a hand-off set to carry a kind wears a plate named for it: the kind’s word over its tile, beside the line, and the word in no tag', () => {
    show(diagram({ role: 'flow', carries: 'request' }))
    const worn = named('line-sign:way:carries')
    expect(worn?.mesh.renderOrder).toBe(LINE_SIGN_ORDER)
    expect(worn?.uniforms.opacity.value).toBe(1)
    // "request" measures 42 px here: a wash of 50 over a tile of 22 on its paper. The word stands once: the
    // plate of tags has nothing left to say and is drawn as nothing.
    expect([worn?.uniforms.size.value.x, worn?.uniforms.size.value.y]).toEqual([50, 40])
    expect(tags()?.uniforms.opacity.value ?? 0).toBe(0)
    const { box, at, tile, words, stands } = worn!.mesh.userData as { box: Box; at: { x: number; y: number }; tile: Box; words: Box; stands: string }
    expect(stands).toBe('beside')
    expect(boxOf(worn!).x).toBeCloseTo(box.x, 3)
    expect(boxOf(worn!).y).toBeCloseTo(box.y, 3)
    // Above a level line, its nearest edge 6 px off it; the tile 22 px across with its frame, under the words.
    expect(Math.abs(at.y - (box.y + box.height) - 6)).toBeLessThanOrEqual(0.5)
    expect(tile).toMatchObject({ width: 22, height: 22 })
    expect(words).toMatchObject({ x: box.x, y: box.y, width: 50, height: 14 })
    expect(tile.y).toBe(words.y + 16)
    expect(tile.x + 11).toBe(box.x + 25)
  })

  it('beside an outcome: the ring on the line, the block two thirds along, and the tags hold the outcome alone', () => {
    show(diagram({ role: 'flow', on: 'failed', carries: 'request' }, 'fix it'))
    const ring = named('line-sign:way:when')
    const block = named('line-sign:way:carries')
    expect(ring?.mesh.userData.stands).toBe('line')
    expect(block?.mesh.userData.stands).toBe('beside')
    // The block stands further along the line than the ring.
    expect((block!.mesh.userData.at as { x: number }).x).toBeGreaterThan((ring!.mesh.userData.at as { x: number }).x)
    // One tag, "failed" (36 px of letters and 4 px either side): "request" is printed by the block.
    expect(tags()?.uniforms.size.value.x).toBe(44)
  })

  it('a line too short for the words: the tile stands alone, and its word is the tags’ to say again', () => {
    // 40 px between the two shapes, which stand 40 px to either side of the line: the tile fits, the 42 px of its word do not.
    show(diagram({ role: 'flow', carries: 'request' }, '', 200))
    const worn = named('line-sign:way:carries')
    expect([worn?.uniforms.size.value.x, worn?.uniforms.size.value.y]).toEqual([26, 26])
    const { tile, words } = worn!.mesh.userData as { tile: Box; words: Box | null }
    expect(words).toBeNull()
    expect(tile).toMatchObject({ width: 22, height: 22 })
    // The plate of tags is painted with the word (42 px of letters and 4 px either side) and drawn: the tile
    // stands on the line's other side and leaves the tag its place.
    expect(tags()?.uniforms.size.value.x).toBe(50)
    expect(tags()?.uniforms.opacity.value).toBe(1)
    expect(boxOf(tags()!).y + 14).toBeLessThanOrEqual(tile.y)
  })

  it('a tile that stood alone is placed anew once its words are painted another size: with the room they need now, it stands under them', () => {
    // 40 px between the shapes and 42 px of letters: the tile stands alone.
    show(diagram({ role: 'flow', carries: 'request' }, '', 200))
    expect(said('carries').words).toBeNull()
    // The same words painted again in narrower letters, as when the label font arrives after its stand-in; the stage is seen as it was.
    letter = 4
    stageFrame.pixelRatio.value = 2
    frame()
    frame()
    expect(said('carries').words).toMatchObject({ width: 36, height: 14 })
  })

  it('"Takes only" wears a plate of its own, a third of the way along; with "Carries" beside it both are there', () => {
    show(diagram({ role: 'flow', carries: 'request', only: 'pull-request' }))
    const only = named('line-sign:way:only')
    const carries = named('line-sign:way:carries')
    expect(only?.uniforms.opacity.value).toBe(1)
    expect(carries?.uniforms.opacity.value).toBe(1)
    expect((only!.mesh.userData.at as { x: number }).x).toBeLessThan((carries!.mesh.userData.at as { x: number }).x)
    expect([only, carries].map((block) => (block!.mesh.userData as { words: Box | null }).words !== null)).toEqual([true, true])
    // Both words are printed by their blocks: the plate of tags has nothing left to say and is drawn as nothing.
    expect(tags()?.uniforms.opacity.value ?? 0).toBe(0)
  })

  it('a line too short for its two blocks side by side: the wider is placed first, and each stands whole on its own side of the line', () => {
    // 56 px between two shapes that stand 20 px to either side of the line: the words "only pull requests" (a wash
    // of 116) have room above the shapes alone, "request" (50) between them.
    const doc = diagram({ role: 'flow', carries: 'request', only: 'pull-request' }, '', 216)
    for (const id of ['a', 'b']) doc.nodes[id].size.depth = 40
    show(doc)
    expect([said('only').words !== null, said('carries').words !== null]).toEqual([true, true])
    // One above the line, one under it; each word once, so no tag is left to draw.
    expect(said('only').box.y + 40).toBeLessThanOrEqual(said('only').at.y)
    expect(said('carries').box.y).toBeGreaterThanOrEqual(said('carries').at.y)
    expect(tags()?.uniforms.opacity.value ?? 0).toBe(0)
  })

  it('a tile that stands alone keeps off its word’s tag: the tag is drawn, and the tile stands where it lies on nothing', () => {
    // 100 px between the shapes: no room for the words "only pull requests". A third shape stands under the line
    // where the tile would stand first; the next place that is free of shapes is the tag's own, above the line.
    const doc = diagram({ role: 'flow', only: 'pull-request' }, '', 260)
    doc.nodes.c = createNode({ id: 'c', x: -17, z: 25, layerId: doc.layers[0].id, label: '', size: { width: 30, depth: 30 } })
    show(doc)
    expect(said('only').words).toBeNull()
    expect(tags()?.uniforms.size.value.x).toBe(116)
    expect(tags()?.uniforms.opacity.value).toBe(1)
    const word = boxOf(tags()!)
    const icon = said('only').box
    const apart = word.x >= icon.x + icon.width || word.x + word.width <= icon.x || word.y >= icon.y + icon.height || word.y + word.height <= icon.y
    expect(apart).toBe(true)
  })

  it('in Basic no connector wears a block', () => {
    show(diagram({ role: 'flow', carries: 'request' }))
    act(() => useUI.setState({ appMode: 'basic' }))
    frame()
    expect(named('line-sign:way:carries')).toBeUndefined()
    act(() => useUI.setState({ appMode: 'factory' }))
    frame()
    expect(named('line-sign:way:carries')?.mesh.name).toBe('line-sign:way:carries')
  })

  it('a kind that is no longer set takes its plate away', () => {
    show(diagram({ role: 'flow', carries: 'request' }))
    act(() =>
      useDoc.getState().apply((draft) => {
        draft.edges.way.factory = { role: 'flow' }
      }),
    )
    frame()
    frame()
    expect(state().scene.getObjectByName('line-sign:way:carries')).toBeUndefined()
  })

  it('says which outcomes’ rings the drawing drew', () => {
    show(diagram({ role: 'flow', on: 'failed', carries: 'request' }))
    expect(signsDrawn()).toEqual(['failed'])
  })

  it('says that a drawing of Basic drew no ring', () => {
    show(diagram({ role: 'flow', on: 'failed', carries: 'request' }))
    act(() => useUI.setState({ appMode: 'basic' }))
    frame()
    expect(signsDrawn()).toEqual([])
  })

  it('says no ring for a block: a tile is named by the word over it', () => {
    show(diagram({ role: 'flow', carries: 'request' }))
    expect(signsDrawn()).toEqual([])
  })
})
