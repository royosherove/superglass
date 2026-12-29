// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { HEAD_IN_FLIGHT } from '../../geometry/shownStretch'
import { hoverColor, INK_DARK, mix, selectionColor } from '../../model/colors'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, Color, EdgeStyle } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LEAVE_MS, noteDocumentChange, resetLiveChanges } from '../liveChanges'
import { layoutEdge } from './layout'
import type { HalfView } from './layout'
import type { EdgeLineObject } from './lineMaterial'
import { MIN_LINE_PX } from './look'
import { GLOW_WIDEN } from './glow'
import { edgeAsItLeft, forgetEdgeLeft } from './run'
import { worldPerPixel } from './screen'
import { DEEPEN } from './tint'

/**
 * A whole connector (docs/design/ai-factory-spec.md 6.2): the real component in a react-three-fiber scene with
 * no graphics card behind it, on a stage contract that stands in. `EdgeMesh` is where it is decided which part
 * is drawn in which colour (the line, the arrowheads, the text of the label), what is done with the colour of a
 * lens on a light diagram, how thin a line may get, and what a connector that leaves is drawn with: what is
 * checked is what the parts are painted with on a frame. How that looks is checked against the running app.
 */

/** What the stage contract answers for a connector, and the colour the text of the label was last given. */
const stage = vi.hoisted(() => ({
  looks: new Map<string, { tint: unknown; emphasis: number; glow: number; lit?: number }>(),
  text: { color: '' },
  /** The run's picture: null for no run on the stage, which is what every test has unless it says otherwise. */
  picture: null as object | null,
}))

/** What the sheets over a connector's label let through of it; all of it unless a test says otherwise. */
const sheets = vi.hoisted(() => ({ through: 1 }))

vi.mock('../stage/sheets/floorView', async (original) => ({
  ...(await original<typeof import('../stage/sheets/floorView')>()),
  edgeThroughSheets: () => sheets.through,
}))

vi.mock('../../factory', async (original) => ({
  ...(await original<typeof import('../../factory')>()),
  // As the contract has it: a connector it knows nothing of has no colour of a lens.
  connectorLook: (id: string) => stage.looks.get(id) ?? { tint: null, emphasis: 1, glow: 0 },
  stagePicture: () => stage.picture,
}))

vi.mock('@react-three/drei', async (original) => {
  const { useImperativeHandle } = await import('react')
  return {
    ...(await original<typeof import('@react-three/drei')>()),
    // The text renderer's object, as far as a label touches it: it reads `color` every time it draws.
    Text: ({ ref, color }: { ref?: React.Ref<unknown>; color: string }) => {
      useImperativeHandle(ref, () => {
        let held = color
        stage.text.color = color
        return {
          fillOpacity: 1,
          renderOrder: 0,
          get color() {
            return held
          },
          set color(next: string) {
            held = next
            stage.text.color = next
          },
        }
      }, [color])
      return null
    },
  }
})

import { EdgeMesh, HEAD_IN_FLIGHT_PX } from './EdgeMesh'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'
const DAY = '#f3f5f9'
const INK = '#f5f7fb'
const READS = '#7fd6e8'
const WRITES = '#3d6dff'

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let doc: ArchDocument

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function onScreen(color: THREE.Color | Color): number[] {
  const { r, g, b } = new THREE.Color(color).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

/** Two shapes and the connector `ab` between them, a dot where it starts and an arrowhead where it ends. */
function diagram(background: Color, style: Partial<EdgeStyle> = {}): ArchDocument {
  const made = createDocument('mesh')
  made.settings.background = background
  made.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: made.layers[0].id })
  made.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: made.layers[0].id })
  made.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', label: 'reads', style: { arrowStart: 'dot', ...style } })
  return made
}

interface Given {
  background?: Color
  style?: Partial<EdgeStyle>
  /** AI factory (the default here) or Basic. */
  factory?: boolean
  /** A capture, or presenting: no marks. */
  plain?: boolean
  /** One end of the connector is shown: the stage hands this. */
  half?: HalfView
  /** The document lets the connector be pointed at. */
  interactive?: boolean
}

function connector(given: Given, departing: boolean) {
  const layer = doc.layers[0].id
  const route = getRoutes(doc).get('ab')
  if (!route) throw new Error('the connector has no route')
  return (
    <EdgeMesh
      // As the view has it: the one that leaves is another component than the one that was part of the diagram.
      key={departing ? 'gone:ab' : 'ab'}
      edge={doc.edges.ab}
      route={route}
      background={doc.settings.background}
      sheets={[]}
      sourceLayerId={layer}
      targetLayerId={layer}
      flat
      interactive={given.interactive ?? false}
      plain={given.plain ?? false}
      factory={given.factory ?? true}
      order={0}
      departing={departing}
      half={given.half}
    />
  )
}

function mount(given: Given = {}): void {
  doc = diagram(given.background ?? NIGHT, given.style)
  act(() => useDoc.getState().setDocument(doc))
  act(() => {
    store = root.render(connector(given, false))
  })
  state().scene.background = new THREE.Color(doc.settings.background)
  frame()
}

/** The parts of the connector as the scene has them this frame. */
function parts(): {
  name: string
  line: EdgeLineObject
  heads: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>
  plate: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
} {
  let name = ''
  const lines: EdgeLineObject[] = []
  const heads: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>> = []
  const plates: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>> = []
  state().scene.traverse((object) => {
    if (/^edge(-leaving)?:/.test(object.name)) name = object.name
    const mesh = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) lines.push(object as unknown as EdgeLineObject)
    else if (mesh.isMesh && (mesh.geometry.type === 'ConeGeometry' || mesh.geometry.type === 'SphereGeometry')) heads.push(mesh)
    else if (mesh.isMesh && mesh.geometry.type === 'ShapeGeometry') plates.push(mesh)
  })
  expect(lines).toHaveLength(1)
  expect(plates).toHaveLength(1)
  return { name, line: lines[0], heads, plate: plates[0] }
}

/** The colour of each part on the screen: the line, every arrowhead, the text of the label and its plate. */
function colours(): { line: number[]; heads: number[][]; text: number[]; plate: number[] } {
  const { line, heads, plate } = parts()
  return {
    line: onScreen(line.material.color),
    heads: heads.map((head) => onScreen(head.material.color)),
    text: onScreen(stage.text.color as Color),
    plate: onScreen(plate.material.color),
  }
}

/** Every part but the plate in one colour, and the plate in the background's. */
function allIn(color: Color, background: Color = NIGHT) {
  return { line: onScreen(color), heads: [onScreen(color), onScreen(color)], text: onScreen(color), plate: onScreen(background) }
}

function lens(tint: unknown, emphasis = 1): void {
  stage.looks.set('ab', { tint, emphasis, glow: 0 })
  frame()
}

/** How wide the line is on the screen this frame, in pixels, with the stage zoomed to `zoom`. */
function widthOnScreen(zoom: number): number {
  const camera = state().camera
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  frame()
  const { line } = parts()
  return line.material.linewidth / worldPerPixel(camera, state().size.height, { x: 300, y: 0, z: 0 })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  stage.looks.clear()
  stage.text.color = ''
  stage.picture = null
  useUI.getState().clearSelection()
  useUI.setState({ hoveredEdgeId: null })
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
  void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } })
})

afterEach(() => {
  act(() => root.unmount())
  vi.restoreAllMocks()
  resetLiveChanges()
  forgetEdgeLeft('ab')
  useUI.getState().clearSelection()
  useUI.setState({ hoveredEdgeId: null })
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a connector in the colour of its lens', () => {
  it('is its own colour with no lens: line, both arrowheads and the text of its label; the plate the background\'s', () => {
    mount()
    expect(parts().heads).toHaveLength(2)
    expect(colours()).toEqual(allIn(INK))
  })

  it('is drawn in the colour on the frame the lens gives it: line, both arrowheads and the text; the plate stays the background\'s', () => {
    mount()
    lens(READS)
    expect(colours()).toEqual(allIn(READS))
    // The next lens: its colour within the frame.
    lens(WRITES)
    expect(colours()).toEqual(allIn(WRITES))
  })

  it('has every part in its own colour again on the frame the lens lets go', () => {
    mount({ style: { color: '#e5484d' } })
    lens(READS)
    expect(colours()).toEqual(allIn(READS))
    lens(null)
    expect(colours()).toEqual(allIn('#e5484d'))
    // And for what is not a colour, as for none.
    lens(READS)
    lens('pale blue')
    expect(colours()).toEqual(allIn('#e5484d'))
  })

  it('selected, keeps the mark on its line and arrowheads and has the colour of the lens on its label', () => {
    mount()
    lens(READS)
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    frame()
    const mark = selectionColor(NIGHT)
    expect(colours()).toEqual({ line: onScreen(mark), heads: [onScreen(mark), onScreen(mark)], text: onScreen(READS), plate: onScreen(NIGHT) })
    // Let go: the colour of the lens is back on every part.
    act(() => useUI.getState().clearSelection())
    frame()
    expect(colours()).toEqual(allIn(READS))
  })

  it('under the pointer, the same: the mark on the line and arrowheads, the colour of the lens on the label', () => {
    mount()
    lens(WRITES)
    act(() => useUI.setState({ hoveredEdgeId: 'ab' }))
    frame()
    const mark = hoverColor(NIGHT)
    expect(colours()).toEqual({ line: onScreen(mark), heads: [onScreen(mark), onScreen(mark)], text: onScreen(WRITES), plate: onScreen(NIGHT) })
  })

  it.each([
    ['a capture', { exporting: true }, { exporting: false }],
    ['presenting', { presenting: true }, { presenting: false }],
  ])('in a capture and while presenting has no mark: selected or not, every part is in the colour of the lens (%s)', (_, bare, back) => {
    mount({ plain: true })
    lens(READS)
    act(() => useUI.setState(bare))
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    frame()
    const drawn = colours()
    act(() => useUI.setState(back))
    expect(drawn).toEqual(allIn(READS))
  })

  it.each([
    ['a capture', { exporting: true }, { exporting: false }],
    ['presenting', { presenting: true }, { presenting: false }],
  ])('in a capture and while presenting is not drawn as under the pointer, though the person points at it (%s)', (_, bare, back) => {
    mount({ plain: true })
    lens(READS)
    act(() => useUI.setState({ ...bare, hoveredEdgeId: 'ab' }))
    frame()
    const drawn = colours()
    act(() => useUI.setState({ ...back, hoveredEdgeId: null }))
    expect(drawn).toEqual(allIn(READS))
  })

  it('in the film of a recording that shows the hover wears the mark of the pointer where the film laid it, and never where the person points', () => {
    mount({ plain: true })
    lens(READS)
    const mark = hoverColor(NIGHT)
    const film = { exporting: true, filmShowsHover: true }
    act(() => useUI.setState({ ...film, filmHover: { nodeId: null, edgeId: 'ab', loopId: null }, hoveredEdgeId: null }))
    frame()
    const laid = colours()
    // The film laid another connector, a shape of the same id and a loop of the same id; the person points at this one.
    act(() => useUI.setState({ ...film, filmHover: { nodeId: 'ab', edgeId: 'elsewhere', loopId: 'ab' }, hoveredEdgeId: 'ab' }))
    frame()
    const notLaid = colours()
    // The film shows the tools of the canvas alone: a highlight is none of them.
    act(() => useUI.setState({ exporting: true, filmShowsTools: true, filmShowsHover: false, filmHover: { nodeId: null, edgeId: 'ab', loopId: null }, hoveredEdgeId: null }))
    frame()
    const toolsAlone = colours()
    act(() => useUI.setState({ exporting: false, filmShowsTools: false, filmShowsHover: false, filmHover: null, hoveredEdgeId: null }))
    expect(laid).toEqual({ line: onScreen(mark), heads: [onScreen(mark), onScreen(mark)], text: onScreen(READS), plate: onScreen(NIGHT) })
    expect([notLaid, toolsAlone]).toEqual([allIn(READS), allIn(READS)])
  })

  it('on a light diagram is drawn in the colour deepened toward ink, every part of it, and in the colour itself on a dark one', () => {
    mount({ background: DAY })
    lens(READS)
    const deep = mix(READS, INK_DARK, DEEPEN)
    expect(deep).toBe('#538693')
    expect(colours()).toEqual(allIn(deep, DAY))
    lens(WRITES)
    expect(colours()).toEqual(allIn('#2d49a0', DAY))
    // Selected on a light diagram: the mark, and the deepened colour on the label.
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    frame()
    expect(colours().line).toEqual(onScreen(selectionColor(DAY)))
    expect(colours().text).toEqual(onScreen('#2d49a0'))
  })
})

describe('a connector that is lit while someone presents (2.8)', () => {
  type Head = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  /** The connector's own line, its halo (laid down, not blended: glow.ts) and its arrowheads, as the scene has them. */
  function drawn(): { line: EdgeLineObject; halo: EdgeLineObject | null; heads: Head[] } {
    const lines: EdgeLineObject[] = []
    const heads: Head[] = []
    state().scene.traverse((object) => {
      const mesh = object as Head
      if ((object as { isLineSegments2?: boolean }).isLineSegments2) lines.push(object as unknown as EdgeLineObject)
      else if (mesh.isMesh && (mesh.geometry.type === 'ConeGeometry' || mesh.geometry.type === 'SphereGeometry')) heads.push(mesh)
    })
    const laidDown = (line: EdgeLineObject) => line.material.blending === THREE.CustomBlending
    const line = lines.find((one) => !laidDown(one))
    if (!line) throw new Error('the connector has no line')
    return { line, halo: lines.find(laidDown) ?? null, heads }
  }
  /** Lit by this much, with or without a colour of a lens; two frames: the halo is made in the first and painted in the next. */
  function light(lit: number, tint: unknown = null): void {
    stage.looks.set('ab', { tint, emphasis: 1, glow: 0, lit })
    frame()
    frame()
  }

  it('glows, its line and both arrowheads in the colour of the ring; its label keeps its colour; and it is itself again when the light goes', () => {
    mount()
    const rest = drawn().line.material.linewidth
    light(1)
    const ring = onScreen(selectionColor(NIGHT))
    expect(onScreen(drawn().line.material.color)).toEqual(ring)
    expect(drawn().heads.map((head) => onScreen(head.material.color))).toEqual([ring, ring])
    expect(onScreen(stage.text.color as Color)).toEqual(onScreen(INK))
    expect(drawn().line.material.linewidth).toBeCloseTo(rest * (1 + GLOW_WIDEN), 9)
    expect(drawn().halo?.visible).toBe(true)
    stage.looks.delete('ab')
    frame()
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen(INK))
    expect(drawn().heads.map((head) => onScreen(head.material.color))).toEqual([onScreen(INK), onScreen(INK)])
    expect(drawn().line.material.linewidth).toBe(rest)
    expect(drawn().halo?.visible ?? false).toBe(false)
  })

  it('on a light diagram is in the ring’s colour as it is, where a lens’s colour is deepened', () => {
    mount({ background: DAY })
    light(1)
    expect(selectionColor(DAY)).toBe('#1f55e0')
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen('#1f55e0'))
  })

  it('half lit, is half way from its own colour to the ring’s, and glows half as wide', () => {
    mount()
    const rest = drawn().line.material.linewidth
    light(0.5)
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen(mix(INK, selectionColor(NIGHT), 0.5)))
    expect(drawn().line.material.linewidth).toBeCloseTo(rest * (1 + GLOW_WIDEN * 0.5), 9)
  })

  it('keeps the colour of its lens where a lens colours it, and glows all the same: a lens’s colour is a meaning', () => {
    mount()
    light(1, READS)
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen(READS))
    expect(onScreen(stage.text.color as Color)).toEqual(onScreen(READS))
    expect(drawn().halo?.visible).toBe(true)
  })

  it('shows nothing of the light in a frame drawn with no time gone by, as a capture draws, though a run is on the stage', () => {
    // With a run on the stage a glow settles, and a settling glow is held where no time goes by (glow.ts).
    stage.picture = {}
    mount()
    const rest = drawn().line.material.linewidth
    light(1)
    expect(drawn().line.material.linewidth).toBeCloseTo(rest * (1 + GLOW_WIDEN), 9)
    stage.looks.delete('ab')
    act(() => {
      state().advance(time)
    })
    expect(drawn().line.material.linewidth).toBe(rest)
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen(INK))
    expect(drawn().halo?.visible ?? false).toBe(false)
  })

  it('on its way out is lit no more: its line is as wide as at rest and in its own colour, with no halo', () => {
    mount()
    const rest = drawn().line.material.linewidth
    // A story's step takes it off the stage: it is still in the document, so the contract goes on answering for
    // it, and the step in hand lights it.
    stage.looks.set('ab', { tint: null, emphasis: 1, glow: 0, lit: 1 })
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    noteDocumentChange(doc, { ...doc, edges: {} }, { now: 1000, animate: true })
    act(() => {
      store = root.render(connector({}, true))
    })
    frame()
    frame()
    // The instant it leaves all of it is there to be seen.
    expect(drawn().line.visible).toBe(true)
    expect(drawn().line.material.linewidth).toBe(rest)
    expect(onScreen(drawn().line.material.color)).toEqual(onScreen(INK))
    expect(drawn().halo?.visible ?? false).toBe(false)
  })

  it('not lit, has nothing written to it: the connector is exactly what it is without a run', () => {
    mount()
    stage.looks.set('ab', { tint: null, emphasis: 1, glow: 0, lit: 0 })
    frame()
    expect(colours()).toEqual(allIn(INK))
    expect(parts().line.material.userData.arch3dEdgeTinted).toBeUndefined()
    expect(parts().line.material.userData.arch3dEdgeGlowing).toBeUndefined()
  })
})

describe('a connector that has stepped back', () => {
  it('is laid down once, line and arrowheads: where another stepped-back connector has drawn it adds nothing; its label is drawn as ever', () => {
    mount()
    lens(null, 0.25)
    const { line, heads, plate } = parts()
    expect(line.material.blendAlpha).toBe(0.25)
    expect(line.material.stencilWrite).toBe(true)
    expect(heads).toHaveLength(2)
    for (const head of heads) {
      expect(head.material.blendAlpha).toBe(0.25)
      expect(head.material.stencilWrite).toBe(true)
      expect(head.material.stencilFunc).toBe(THREE.NotEqualStencilFunc)
      expect(head.material.stencilZPass).toBe(THREE.ReplaceStencilOp)
    }
    // The plate lies on its own line and the text on the plate: they are not held back by the mark.
    expect(plate.material.stencilWrite).toBe(false)
    lens(null, 1)
    expect(parts().line.material.stencilWrite).toBe(false)
    for (const head of parts().heads) expect(head.material.stencilWrite).toBe(false)
  })

  it('whose style draws it under its full strength is blended by itself, line and arrowheads: no stretch it shares is drawn that faint', () => {
    mount({ style: { opacity: 0.2 } })
    lens(null, 0.25)
    const { line, heads } = parts()
    expect(line.material.blendAlpha).toBe(0.25)
    expect(line.material.stencilWrite).toBe(false)
    expect(heads).toHaveLength(2)
    for (const head of heads) expect(head.material.stencilWrite).toBe(false)
  })

  it('selected, is the mark, whole: its line and arrowheads are drawn over whatever has stepped back', () => {
    mount()
    lens(null, 0.25)
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    frame()
    const { line, heads } = parts()
    expect(line.material.transparent).toBe(false)
    expect(line.material.stencilWrite).toBe(false)
    for (const head of heads) expect(head.material.stencilWrite).toBe(false)
  })

  it('in the colour of its lens steps back in that colour, laid down once like the others', () => {
    mount()
    lens(WRITES, 0.25)
    const { line } = parts()
    expect(onScreen(line.material.color)).toEqual(onScreen(WRITES))
    expect(line.material.blendAlpha).toBe(0.25)
    expect(line.material.stencilWrite).toBe(true)
  })
})

describe('a connector under a layer sheet that is partly solid', () => {
  it('draws its label, text and plate, by as much as the sheets over it let through, and whole again once they are glass; the line stays as it is', () => {
    mount()
    const whole = parts()
    expect(whole.plate.material.transparent).toBe(false)
    const line = { transparent: whole.line.material.transparent, opacity: whole.line.material.opacity }
    try {
      sheets.through = 0.25
      frame()
      const { plate } = parts()
      expect(plate.material.transparent).toBe(true)
      expect(plate.material.blendAlpha).toBeCloseTo(0.25, 9)
      expect(parts().line.material).toMatchObject(line)
      // Under a floor the label is not drawn at all.
      sheets.through = 0
      frame()
      expect(parts().plate.parent?.visible).toBe(false)
    } finally {
      sheets.through = 1
    }
    frame()
    expect(parts().plate.parent?.visible).toBe(true)
    expect(parts().plate.material.transparent).toBe(false)
  })
})

describe('the least width of a connector on the screen', () => {
  /** A call: thinner than a hand-off (docs/design/ai-factory-core.md 2.4). */
  const CALL = { width: 1.75 }

  it('in AI factory keeps a call thinner than a hand-off zoomed out, and as thin when it is selected', () => {
    mount({ style: CALL })
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
    // From where its mark is wider than that it is the width of its mark, as it always was: at 40% still
    // thinner than the least width of a hand-off, close up the 2.75 a selected call always had.
    expect(widthOnScreen(0.4)).toBeCloseTo(2.75 * 0.4, 9)
    expect(widthOnScreen(0.4)).toBeLessThan(MIN_LINE_PX)
    expect(widthOnScreen(1)).toBeCloseTo(2.75, 9)
  })

  it('in AI factory holds a hand-off to the least width it always had, selected or not', () => {
    mount()
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX, 9)
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX, 9)
  })

  it('in Basic holds a call to the least width every line has there, selected or not', () => {
    mount({ style: CALL, factory: false })
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX, 9)
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    expect(widthOnScreen(0.25)).toBeCloseTo(MIN_LINE_PX, 9)
  })
})

describe('a connector that is taken out of the diagram', () => {
  /** Takes `ab` out of the document at the clock's 1000 ms and draws the one that leaves in its place. */
  function remove(): void {
    const before = doc
    const after: ArchDocument = { ...before, edges: {} }
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    noteDocumentChange(before, after, { now: 1000, animate: true })
    act(() => useDoc.getState().setDocument(after))
    // The contract knows nothing of a connector that is gone: no colour, and outside every group of the lens.
    stage.looks.set('ab', { tint: null, emphasis: 0.25, glow: 0 })
    act(() => {
      store = root.render(connector({}, true))
    })
    frame()
  }

  it('leaves in the colour of its lens, line, arrowheads and label, and no further stepped back than it was', () => {
    mount()
    lens(READS)
    remove()
    expect(parts().name).toBe('edge-leaving:ab')
    expect(edgeAsItLeft('ab')).toEqual({ tint: READS, emphasis: 1 })
    // The instant it leaves all of it is there, in the colour it had.
    expect(colours()).toEqual(allIn(READS))
    expect(parts().line.material.transparent).toBe(false)
    // Halfway it is fading, by what is left of it alone, and still in that colour.
    vi.spyOn(performance, 'now').mockReturnValue(1000 + LEAVE_MS / 2)
    frame()
    const { line, heads } = parts()
    expect(line.material.transparent).toBe(true)
    expect(line.material.blendAlpha).toBeGreaterThan(0.004)
    expect(line.material.blendAlpha).toBeLessThan(0.5)
    expect(onScreen(line.material.color)).toEqual(onScreen(READS))
    for (const head of heads) expect(onScreen(head.material.color)).toEqual(onScreen(READS))
    expect(onScreen(stage.text.color as Color)).toEqual(onScreen(READS))
  })

  it('leaves as far stepped back as it was: a quarter of what is left of it, in the colour of its lens', () => {
    mount()
    lens(WRITES, 0.25)
    remove()
    expect(edgeAsItLeft('ab')).toEqual({ tint: WRITES, emphasis: 0.25 })
    const { line } = parts()
    expect(onScreen(line.material.color)).toEqual(onScreen(WRITES))
    expect(line.material.transparent).toBe(true)
    expect(line.material.blendAlpha).toBeCloseTo(0.25, 9)
  })

  it('leaves in its own colour, whole, when the lens had none for it', () => {
    mount({ style: { color: '#2fc55e' } })
    remove()
    expect(edgeAsItLeft('ab')).toEqual({ tint: null, emphasis: 1 })
    expect(colours()).toEqual(allIn('#2fc55e'))
    expect(parts().line.material.transparent).toBe(false)
  })

  it('is the contract\'s to answer for while it is still in the document: one a story\'s step took off the stage', () => {
    mount()
    lens(READS)
    // Drawn leaving, though nothing took it out of the document.
    stage.looks.set('ab', { tint: WRITES, emphasis: 1, glow: 0 })
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    noteDocumentChange(doc, { ...doc, edges: {} }, { now: 1000, animate: true })
    act(() => {
      store = root.render(connector({}, true))
    })
    frame()
    expect(edgeAsItLeft('ab')).toBeNull()
    expect(colours()).toEqual(allIn(WRITES))
  })

  it('keeps nothing of how it left once it is part of the diagram again', () => {
    mount()
    lens(READS)
    remove()
    expect(edgeAsItLeft('ab')).not.toBeNull()
    // The removal is undone: the connector is mounted afresh, and reads the contract again.
    act(() => useDoc.getState().setDocument(doc))
    stage.looks.set('ab', { tint: WRITES, emphasis: 1, glow: 0 })
    act(() => {
      store = root.render(connector({}, false))
    })
    frame()
    expect(edgeAsItLeft('ab')).toBeNull()
    expect(parts().name).toBe('edge:ab')
    expect(colours()).toEqual(allIn(WRITES))
  })
})

describe('a connector of which one end is shown', () => {
  /** Its source is seen; nothing climbs between its two ends here, so it fades evenly to half its way. */
  const HALF: HalfView = { shown: 'source', flat: true, spread: 240, sheet: 0 }
  type Part = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>

  /** The connector as the scene has it: every line, the dot at its source, the arrowhead and the label's plate where there is one. */
  function drawn(): { lines: EdgeLineObject[]; dot: Part | null; arrow: Part | null; plate: Part | null } {
    const lines: EdgeLineObject[] = []
    let dot: Part | null = null
    let arrow: Part | null = null
    let plate: Part | null = null
    state().scene.traverse((object) => {
      const mesh = object as Part
      if ((object as { isLineSegments2?: boolean }).isLineSegments2) lines.push(object as unknown as EdgeLineObject)
      else if (mesh.isMesh && mesh.geometry.type === 'SphereGeometry') dot = mesh
      else if (mesh.isMesh && mesh.geometry.type === 'ConeGeometry') arrow = mesh
      else if (mesh.isMesh && mesh.geometry.type === 'ShapeGeometry') plate = mesh
    })
    return { lines, dot, arrow, plate }
  }

  /** The connector with its label a share of the way along it, as the stage hands it with one end shown or with both. */
  function mountWithLabelAt(labelAlong: number, half?: HalfView): void {
    doc = diagram(NIGHT)
    doc.edges.ab.labelAlong = labelAlong
    act(() => useDoc.getState().setDocument(doc))
    act(() => {
      store = root.render(connector({ half }, false))
    })
    state().scene.background = new THREE.Color(NIGHT)
    frame()
  }

  it('has a line that fades along its length, blended by the alpha it writes and not by the canvas', () => {
    mount({ half: HALF })
    const [line] = drawn().lines
    expect('EDGE_RAMP' in line.material.defines).toBe(true)
    expect(line.material.alphaToCoverage).toBe(false)
    expect(line.material.transparent).toBe(true)
    expect(line.material.blending).toBe(THREE.NormalBlending)
    expect(line.material.depthWrite).toBe(false)
    expect(line.material.opacity).toBe(1)
    // Whole for its lead and gone at its end, with nothing of a foot between: one even fall.
    const [full, foot, gone, atFoot] = line.material.uniforms.edgeRamp.value.toArray() as number[]
    expect(full).toBeGreaterThan(0)
    expect(foot).toBeGreaterThan(full)
    expect(gone).toBeCloseTo(foot, 2)
    expect(atFoot).toBe(0)
  })

  it('is whole again, and drawn as every whole connector is, once its other end is shown', () => {
    mount({ half: HALF })
    act(() => {
      store = root.render(connector({}, false))
    })
    frame()
    const [line] = drawn().lines
    expect('EDGE_RAMP' in line.material.defines).toBe(false)
    expect(line.material.alphaToCoverage).toBe(true)
    expect(line.material.transparent).toBe(false)
    expect(line.material.depthWrite).toBe(true)
    expect(line.material.opacity).toBe(1)
  })

  it('is never the selection’s mark, nor the interaction module’s hovered connector: it is drawn plain for both', () => {
    mount({ half: HALF })
    const own = { line: onScreen(INK), dot: onScreen(INK), arrow: onScreen(INK) }
    const now = () => ({ line: onScreen(drawn().lines[0].material.color), dot: onScreen(drawn().dot!.material.color), arrow: onScreen(drawn().arrow!.material.color) })
    const width = drawn().lines[0].material.linewidth
    act(() => useUI.getState().select({ edgeIds: ['ab'], nodeIds: [] }))
    frame()
    expect(now()).toEqual(own)
    expect(drawn().lines[0].material.linewidth).toBe(width)
    act(() => useUI.setState({ hoveredEdgeId: 'ab' }))
    frame()
    expect(now()).toEqual(own)
  })

  describe('under the pointer', () => {
    type Target = THREE.Object3D & { __r3f: { handlers: { onPointerEnter: () => void; onPointerLeave: () => void } } }

    /** The connector's target for the pointer, as the scene has it. */
    function target(): Target | null {
      let found: Target | null = null
      state().scene.traverse((object) => {
        if ((object as unknown as { __r3f?: { handlers?: { onPointerDown?: unknown } } }).__r3f?.handlers?.onPointerDown) found = object as Target
      })
      return found
    }

    /** Where a pointer can be on the connector, as the layout says it for one end shown: a level stretch that runs along x. */
    const reach = () => layoutEdge(getRoutes(doc).get('ab')!, doc.edges.ab.style, { sheets: [], label: null, half: HALF }).reach

    /** Whether the target answers a ray that comes straight down on the place `along` units from the connector's source end. */
    function answersAt(along: number): boolean {
      const [from] = reach()
      const ray = new THREE.Raycaster(new THREE.Vector3(from.x + along, 400, from.z), new THREE.Vector3(0, -1, 0))
      ray.camera = state().camera
      const hits: THREE.Intersection[] = []
      target()!.raycast(ray, hits)
      return hits.length > 0
    }

    const cursor = () => state().gl.domElement.style.cursor
    const lineColour = () => onScreen(drawn().lines[0].material.color)

    afterEach(() => act(() => useUI.setState({ hoveredNodeId: null })))

    it('has a target from the shape that is seen as far as its head in flight, and none beyond', () => {
      mount({ half: HALF, interactive: true })
      // Level all the way, it is drawn for half its way and its head flies at the end of that.
      const way = reach()
      const length = way[way.length - 1].x - way[0].x
      expect(length).toBeGreaterThan(100)
      expect(answersAt(length / 2)).toBe(true)
      expect(answersAt(length - 2)).toBe(true)
      // The connector runs on as far again, to the shape that is not shown: nothing answers there.
      expect(answersAt(length + 20)).toBe(false)
      expect(answersAt(1.5 * length)).toBe(false)
    })

    it('wears the pointer’s colour, line and heads, and the stage’s cursor says that a click does something', () => {
      mount({ half: HALF, interactive: true })
      expect(cursor()).toBe('')
      act(() => target()!.__r3f.handlers.onPointerEnter())
      frame()
      expect(lineColour()).toEqual(onScreen(hoverColor(NIGHT)))
      expect(onScreen(drawn().arrow!.material.color)).toEqual(onScreen(hoverColor(NIGHT)))
      expect(cursor()).toBe('pointer')
      act(() => target()!.__r3f.handlers.onPointerLeave())
      frame()
      expect(lineColour()).toEqual(onScreen(INK))
      expect(cursor()).toBe('')
    })

    it('is plain while a shape has the pointer: the click there is the shape’s', () => {
      mount({ half: HALF, interactive: true })
      act(() => target()!.__r3f.handlers.onPointerEnter())
      act(() => useUI.setState({ hoveredNodeId: 'a' }))
      frame()
      expect(lineColour()).toEqual(onScreen(INK))
      expect(cursor()).toBe('')
      act(() => target()!.__r3f.handlers.onPointerLeave())
    })

    it('has another target than the same connector whole: the scene forgets the one that went and enters the one that came', () => {
      mount({ half: HALF, interactive: true })
      const half = target()
      act(() => {
        store = root.render(connector({ interactive: true }, false))
      })
      const whole = target()
      expect(whole).not.toBeNull()
      expect(whole).not.toBe(half)
      // And back, as the undo of the click that showed its other end does it.
      act(() => {
        store = root.render(connector({ half: HALF, interactive: true }, false))
      })
      expect(target()).not.toBeNull()
      expect(target()).not.toBe(whole)
    })

    it('has no target where the stage hands none: while a picture is made or someone presents', () => {
      mount({ half: HALF, interactive: false })
      expect(target()).toBeNull()
    })
  })

  it('has no halo, lit or not', () => {
    stage.picture = {}
    mount({ half: HALF })
    stage.looks.set('ab', { tint: null, emphasis: 1, glow: 0, lit: 1 })
    frame()
    frame()
    expect(drawn().lines).toHaveLength(1)
  })

  it('keeps the head at the shown end whole and flies the other on the line, fainter, pointing at the end that is not shown', () => {
    mount({ half: HALF })
    const { dot, arrow } = drawn()
    expect(dot!.material.transparent).toBe(false)
    expect(arrow!.material.transparent).toBe(true)
    expect(arrow!.material.blendAlpha).toBe(HEAD_IN_FLIGHT)
    // On the line between the two shapes, at its very end (with nothing to climb: half the way), pointing on toward `b`.
    expect(arrow!.position.x).toBeGreaterThan(doc.nodes.a.position.x)
    expect(arrow!.position.x).toBeCloseTo((doc.nodes.a.position.x + doc.nodes.b.position.x) / 2, 6)
    expect(new THREE.Vector3(0, 1, 0).applyQuaternion(arrow!.quaternion).x).toBeCloseTo(1, 9)
  })

  it('never shows the head in flight smaller than nine pixels, where a head at a shape may go down to five', () => {
    mount({ half: HALF })
    const camera = state().camera
    camera.zoom = 0.1
    camera.updateProjectionMatrix()
    frame()
    expect(drawn().arrow!.scale.y * camera.zoom).toBeCloseTo(HEAD_IN_FLIGHT_PX, 6)
  })

  it('shows its label where the line has not left its sheet yet, as strong as the line is there', () => {
    mountWithLabelAt(0.25, HALF)
    const route = getRoutes(doc).get('ab')!
    const { labelShown, labelStrength } = layoutEdge(route, doc.edges.ab.style, { sheets: [], label: { halfWidth: 20, halfHeight: 8 }, half: HALF })
    expect(labelShown).toBe(true)
    expect(labelStrength).toBeGreaterThan(0.3)
    expect(labelStrength).toBeLessThan(0.9)
    const { plate } = drawn()
    expect(plate!.visible).toBe(true)
    expect(plate!.material.transparent).toBe(true)
    expect(plate!.material.blendAlpha).toBeCloseTo(labelStrength, 9)
    // The same label on the whole connector is drawn solid.
    mountWithLabelAt(0.25)
    expect(drawn().plate!.material.transparent).toBe(false)
  })

  it('does not draw a label that lies where the line is going out', () => {
    mountWithLabelAt(0.75, HALF)
    expect(drawn().plate).toBeNull()
  })
})

