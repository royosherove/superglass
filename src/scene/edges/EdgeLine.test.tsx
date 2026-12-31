// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Color } from '../../model/types'
import { EdgeLine } from './EdgeLine'
import { FADED_ORDER, LAID_DOWN, laidOrder, STEPPED_BACK_BIAS } from './fade'
import type { EdgeFade } from './fade'
import { GLOW_WIDEN, HALO_OPACITY, haloWidth } from './glow'
import type { LineRamp } from './layout'
import type { EdgeLineObject } from './lineMaterial'
import { dashPattern, eachOfTwo, leastLinePx, MIN_LINE_PX, THIN_LINE_PX } from './look'
import type { DashPattern, TwoLines } from './look'
import { drawsStageAt } from './pictureLine'
import { worldPerPixel } from './screen'

/**
 * The line of a connector and the halo of its glow (docs/design/ai-factory-core.md 5.2), in the colour of its
 * lens (docs/design/ai-factory-spec.md 6.2) and at the width it keeps on screen: the real component in a
 * react-three-fiber scene with no graphics card behind it. What is checked is what the two lines are painted
 * with on a frame; how that looks is checked against the running app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'
const INK = '#f5f7fb'
const SEGMENTS = [
  { x: 0, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
]
const ANCHOR = { x: 50, y: 0, z: 0 }

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let glow = 0
let emphasis = 1
/** What the lens gives the line and its halo this frame, as the connector hands it down (EdgeMesh.tsx). */
let tint: Color | null = null
let haloTint: Color | null = null

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Every fat line in the scene, the halo first when there is one. */
function lines(): EdgeLineObject[] {
  const found: EdgeLineObject[] = []
  state().scene.traverse((object) => {
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) found.push(object as unknown as EdgeLineObject)
  })
  return found
}

function onScreen(color: THREE.Color): number[] {
  const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

/** A see-through layer of `top` at `opacity` over `under`, as the screen has it. */
function seeThrough(top: Color, under: Color, opacity: number): number[] {
  const a = onScreen(new THREE.Color(top))
  const b = onScreen(new THREE.Color(under))
  return a.map((value, i) => Math.round(b[i] + (value - b[i]) * opacity))
}

/** What else a line may be given: a width of its own, dashes, and the interface it is drawn in. */
interface Given {
  /** The width the line is drawn at: the connector's own, or its mark's when it is selected. */
  width?: number
  /** The connector's own width when the line is its mark and so drawn heavier; `width` otherwise. */
  own?: number
  dash?: DashPattern | null
  /** AI factory: a line thinner than the usual one stays thinner under the least width. */
  factory?: boolean
  /** The line fades along its length: one end of its connector is shown. */
  ramp?: LineRamp
  dashOffset?: number
  /** The route the line follows: the one every other row draws unless told. */
  segments?: typeof SEGMENTS
  /** The pair it is drawn as: a connector that means trust. */
  two?: TwoLines
  /** What else makes the connector faint: its style, or being out of focus. */
  faint?: Partial<Pick<EdgeFade, 'faintByStyle' | 'opacity'>>
}

function mount(halo: Color | null, color: Color = INK, glowColor: Color | null = null, given: Given = {}): void {
  const fade: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => emphasis, ...given.faint }
  act(() => {
    store = root.render(
      <EdgeLine
        segments={given.segments ?? SEGMENTS}
        color={color}
        width={given.width ?? 2.5}
        dash={given.dash ?? null}
        anchor={ANCHOR}
        depthBias={-2}
        fade={fade}
        glow={() => glow}
        glowColor={glowColor}
        halo={halo}
        tint={() => tint}
        haloTint={() => haloTint}
        least={leastLinePx(given.own ?? given.width ?? 2.5, given.factory ?? false)}
        ramp={given.ramp}
        dashOffset={given.dashOffset}
        two={given.two}
      />,
    )
  })
  state().scene.background = new THREE.Color(NIGHT)
  frame()
}

/** The width the line has at rest on this stage: its own, or the least a line is drawn at. */
function resting(): { width: number; pixel: number } {
  const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
  return { width: Math.max(2.5, MIN_LINE_PX * pixel), pixel }
}

/** Zooms the stage: at 0.4 one unit of the world is 0.4 pixels of the screen. */
function zoom(to: number): void {
  const camera = state().camera
  camera.zoom = to
  camera.updateProjectionMatrix()
  frame()
}

/** How wide the line is on the screen this frame, in pixels. */
function widthOnScreen(line: EdgeLineObject): number {
  return line.material.linewidth / worldPerPixel(state().camera, state().size.height, ANCHOR)
}

/** A stage with no graphics card behind it: a parallel camera straight above, one unit of the world a pixel. */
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  glow = 0
  emphasis = 1
  tint = null
  haloTint = null
  const canvas = document.createElement('canvas')
  root = createRoot(canvas)
  void root.configure(CONFIGURATION())
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a connector that has no halo to draw', () => {
  it('is one line, exactly as it is given, and stays one whatever glows: Basic, and a connector that has not glowed', () => {
    mount(null)
    expect(lines()).toHaveLength(1)
    const [line] = lines()
    expect(line.material.linewidth).toBe(resting().width)
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(INK)))
    expect(line.material.transparent).toBe(false)
    glow = 1
    frame()
    expect(lines()).toHaveLength(1)
    expect(line.material.linewidth).toBeCloseTo(resting().width * (1 + GLOW_WIDEN), 9)
  })
})

describe('the halo of a glow', () => {
  it('is made with the line and not drawn while nothing glows', () => {
    mount(INK)
    const [halo, line] = lines()
    expect(lines()).toHaveLength(2)
    expect(halo.visible).toBe(false)
    expect(line.visible).toBe(true)
    expect(line.material.linewidth).toBe(resting().width)
  })

  it('is drawn under the line while it glows: wider, in the connector\'s colour seen through by the glow, hiding nothing', () => {
    mount(INK)
    const [halo, line] = lines()
    glow = 1
    frame()
    const { width, pixel } = resting()
    expect(halo.visible).toBe(true)
    expect(halo.material.linewidth).toBeCloseTo(haloWidth(width * (1 + GLOW_WIDEN), width, pixel), 9)
    expect(halo.material.linewidth).toBeGreaterThan(line.material.linewidth)
    expect(onScreen(halo.material.color)).toEqual(seeThrough(INK, NIGHT, HALO_OPACITY))
    expect(halo.material.blendEquation).toBe(THREE.MaxEquation)
    expect(halo.material.depthWrite).toBe(false)
    expect(halo.renderOrder).toBe(FADED_ORDER.halo)
    // Behind the line of every connector, its own first of all.
    expect(halo.material.polygonOffsetUnits).toBeGreaterThan(line.material.polygonOffsetUnits)
    // The line keeps its colour: a connector's colour is the person's.
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(INK)))
    glow = 0.5
    frame()
    expect(onScreen(halo.material.color)).toEqual(seeThrough(INK, NIGHT, HALO_OPACITY / 2))
  })

  it('goes when the glow is over, and the line is exactly what it was', () => {
    mount('#2fc55e', '#2fc55e')
    const [halo, line] = lines()
    const before = { width: line.material.linewidth, color: line.material.color.clone() }
    glow = 1
    frame()
    expect(onScreen(halo.material.color)).toEqual(seeThrough('#2fc55e', NIGHT, HALO_OPACITY))
    expect(line.material.color.equals(before.color)).toBe(true)
    glow = 0
    frame()
    expect(halo.visible).toBe(false)
    expect(line.material.linewidth).toBe(before.width)
    expect(line.material.color.equals(before.color)).toBe(true)
  })

  it('is as faint as its connector: stepped back to a quarter, a quarter of the halo; not there, no halo', () => {
    mount(INK)
    const [halo, line] = lines()
    glow = 1
    emphasis = 0.25
    frame()
    expect(halo.visible).toBe(true)
    expect(onScreen(halo.material.color)).toEqual(seeThrough(INK, NIGHT, HALO_OPACITY / 4))
    expect(line.material.transparent).toBe(true)
    expect(halo.renderOrder).toBeLessThan(line.renderOrder)
    emphasis = 0
    frame()
    expect(line.visible).toBe(false)
    expect(halo.visible).toBe(false)
  })

  it('darkens on a light background, and is not drawn where the picture has no background to glow against', () => {
    mount('#16181d', '#16181d')
    const [halo] = lines()
    state().scene.background = new THREE.Color('#f3f5f9')
    glow = 1
    frame()
    expect(halo.material.blendEquation).toBe(THREE.MinEquation)
    expect(onScreen(halo.material.color)).toEqual(seeThrough('#16181d', '#f3f5f9', HALO_OPACITY))
    state().scene.background = null
    frame()
    expect(halo.visible).toBe(false)
  })

  it('brings a faint connector up to the full strength of its colour, and lets it down again', () => {
    mount(INK, '#6b788b', INK)
    const [, line] = lines()
    glow = 1
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(INK)))
    glow = 0
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color('#6b788b')))
  })
})

describe('a line that has stepped back', () => {
  it('lies under every line that has not, and where it was once it is lit again', () => {
    mount(null)
    const [line] = lines()
    expect(line.material.polygonOffsetUnits).toBe(-2)
    emphasis = 0.25
    frame()
    expect(line.material.transparent).toBe(true)
    expect(line.material.polygonOffsetUnits).toBe(STEPPED_BACK_BIAS)
    // Behind the nearest of the slots connectors take turns in, and in front of what lies level with the line.
    expect(STEPPED_BACK_BIAS).toBeGreaterThan(-2)
    expect(STEPPED_BACK_BIAS).toBeLessThan(0)
    // Easing back in it is still see-through, and still under the others.
    emphasis = 0.9
    frame()
    expect(line.material.polygonOffsetUnits).toBe(STEPPED_BACK_BIAS)
    emphasis = 1
    frame()
    expect(line.material.transparent).toBe(false)
    expect(line.material.polygonOffsetUnits).toBe(-2)
  })

  it('is laid down once: it draws where no stepped-back connector has drawn and marks where it draws, until it is lit again', () => {
    mount(null)
    const [line] = lines()
    expect(line.material.stencilWrite).toBe(false)
    emphasis = 0.25
    frame()
    expect(line.material.stencilWrite).toBe(true)
    expect(line.material.stencilFunc).toBe(THREE.NotEqualStencilFunc)
    expect(line.material.stencilRef).toBe(LAID_DOWN)
    expect(line.material.stencilZPass).toBe(THREE.ReplaceStencilOp)
    // Still a quarter of itself, blended over what is behind it: only where it draws has changed.
    expect(line.material.blendAlpha).toBe(0.25)
    emphasis = 0.9
    frame()
    expect(line.material.stencilWrite).toBe(true)
    emphasis = 1
    frame()
    expect(line.material.stencilWrite).toBe(false)
  })

  it('takes its turn among the lines that are laid once by its depth: after every line that is blended by itself, before every plate', () => {
    mount(null)
    const [line] = lines()
    emphasis = 0.25
    frame()
    expect(line.renderOrder).toBe(laidOrder(FADED_ORDER.line, -2, true))
    expect(line.renderOrder).toBeGreaterThan(FADED_ORDER.line)
    expect(line.renderOrder).toBeLessThan(FADED_ORDER.plate)
    emphasis = 1
    frame()
    expect(line.renderOrder).toBe(0)
  })

  it.each<[string, Given['faint']]>([
    ['its style draws it under its full strength', { faintByStyle: true }],
    ['it is out of focus as well', { opacity: 0.22 }],
  ])('is blended by itself, at the turn of every see-through line, where %s', (_why, faint) => {
    mount(null, INK, null, { faint })
    emphasis = 0.25
    frame()
    const [line] = lines()
    expect(line.material.transparent).toBe(true)
    expect(line.material.stencilWrite).toBe(false)
    expect(line.renderOrder).toBe(FADED_ORDER.line)
    // And it still lies under every line that has not stepped back.
    expect(line.material.polygonOffsetUnits).toBe(STEPPED_BACK_BIAS)
  })

  it('glowing while stepped back, has a halo that is laid down as ever: the mark is the line\'s alone', () => {
    mount(INK)
    const [halo, line] = lines()
    glow = 1
    emphasis = 0.25
    frame()
    expect(line.material.stencilWrite).toBe(true)
    expect(halo.visible).toBe(true)
    expect(halo.material.stencilWrite).toBe(false)
  })

  it('keeps its place in depth when it is faint for another reason: out of focus, as in Basic', () => {
    const fade: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 0.22 }
    act(() => {
      store = root.render(
        <EdgeLine segments={SEGMENTS} color={INK} width={2.5} dash={null} anchor={ANCHOR} depthBias={-6} fade={fade} glow={() => 0} glowColor={null} halo={null} tint={() => null} haloTint={() => null} least={MIN_LINE_PX} />,
      )
    })
    frame()
    const [line] = lines()
    expect(line.material.transparent).toBe(true)
    expect(line.material.blendAlpha).toBeCloseTo(0.22, 9)
    expect(line.material.polygonOffsetUnits).toBe(-6)
    // And it is blended by itself, as it always was: nothing in Basic is laid down once.
    expect(line.material.stencilWrite).toBe(false)
  })
})

describe('a line in the colour of its lens', () => {
  const READS = '#7fd6e8'
  const WRITES = '#3d6dff'
  const RED = '#e5484d'

  it('takes the colour on the frame the lens gives it, and its own back, exactly, on the frame the lens lets go', () => {
    mount(null, RED, RED)
    const [line] = lines()
    const own = line.material.color.clone()
    const before = { width: line.material.linewidth, transparent: line.material.transparent, dashed: line.material.dashed }
    tint = WRITES
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(WRITES)))
    // The next lens: its colour within the frame, and nothing left of the last.
    tint = READS
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(READS)))
    tint = null
    frame()
    expect(line.material.color.equals(own)).toBe(true)
    // Only the colour ever changed: one line, as wide, as solid.
    expect(lines()).toHaveLength(1)
    expect({ width: line.material.linewidth, transparent: line.material.transparent, dashed: line.material.dashed }).toEqual(before)
  })

  it('is one line with one material, lens or no lens: nothing is made for a colour', () => {
    mount(null, RED, RED)
    const [line] = lines()
    const material = line.material
    tint = READS
    frame()
    tint = null
    frame()
    expect(lines()).toEqual([line])
    expect(line.material).toBe(material)
  })

  it('glows in the colour of the lens: heavier, with a halo in that colour, and still in it when the glow is over', () => {
    mount(RED, RED, RED)
    const [halo, line] = lines()
    tint = WRITES
    haloTint = WRITES
    glow = 1
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(WRITES)))
    expect(line.material.linewidth).toBeCloseTo(resting().width * (1 + GLOW_WIDEN), 9)
    expect(halo.visible).toBe(true)
    expect(onScreen(halo.material.color)).toEqual(seeThrough(WRITES, NIGHT, HALO_OPACITY))
    glow = 0
    frame()
    expect(halo.visible).toBe(false)
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(WRITES)))
    // The lens lets go while the connector glows: the halo is the connector's own again on that frame.
    tint = null
    haloTint = null
    glow = 1
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(RED)))
    expect(onScreen(halo.material.color)).toEqual(seeThrough(RED, NIGHT, HALO_OPACITY))
  })

  it('leaves a faint connector nothing to come up to: in the lens it is the lens\'s colour, at rest and glowing', () => {
    mount(INK, '#6b788b', INK)
    const [, line] = lines()
    tint = READS
    haloTint = READS
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(READS)))
    glow = 1
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(READS)))
    tint = null
    haloTint = null
    frame()
    // Still glowing, and out of the lens: up to the full strength of its own colour, as without a lens.
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(INK)))
    glow = 0
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color('#6b788b')))
  })

  it('keeps the mark on a line that is one, and has the halo in the colour of the lens', () => {
    // A selected connector: its line is given the mark's colour, by React and by the lens alike (tint.ts).
    const MARK = '#4d9fff'
    mount(RED, MARK, null)
    const [halo, line] = lines()
    tint = MARK
    haloTint = READS
    glow = 1
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(MARK)))
    expect(onScreen(halo.material.color)).toEqual(seeThrough(READS, NIGHT, HALO_OPACITY))
  })

  it('stays dotted, with its dots where they stand, and stepped back as far as it was', () => {
    const dots = dashPattern('dotted', 3.25, 100)
    mount(null, INK, INK, { width: 3.25, dash: dots })
    const [line] = lines()
    emphasis = 0.25
    frame()
    const before = { dash: line.material.dashSize, gap: line.material.gapSize, width: line.material.linewidth, alpha: line.material.blendAlpha, dashed: line.material.dashed }
    expect(before.dashed).toBe(true)
    expect(before.alpha).toBe(0.25)
    tint = WRITES
    frame()
    expect(onScreen(line.material.color)).toEqual(onScreen(new THREE.Color(WRITES)))
    expect({ dash: line.material.dashSize, gap: line.material.gapSize, width: line.material.linewidth, alpha: line.material.blendAlpha, dashed: line.material.dashed }).toEqual(before)
    expect('EDGE_ROUND_DOTS' in line.material.defines).toBe(true)
  })
})

describe('a line whose route changes', () => {
  it('keeps its material and the halo\'s set up from one route to the next: each is let go once, when the line goes', () => {
    mount(NIGHT)
    const materials = lines().map((line) => line.material)
    expect(materials).toHaveLength(2)
    let letGo = 0
    for (const material of materials) material.addEventListener('dispose', () => letGo++)
    // Ten steps of a drag: the same line with its far end somewhere else each time.
    for (let step = 1; step <= 10; step++) mount(NIGHT, INK, null, { segments: [SEGMENTS[0], { x: 100 + 5 * step, y: 0, z: 4 * step }] })
    expect(lines().map((line) => line.material)).toEqual(materials)
    expect(letGo).toBe(0)
    act(() => root.unmount())
    expect(letGo).toBe(2)
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
  })
})

describe('the width of a line on the screen', () => {
  /** The line of a connector of this width on a stage zoomed to each of these, in pixels of the screen. */
  function widths(width: number, factory: boolean, zooms: number[], own = width): number[] {
    mount(null, INK, null, { width, own, factory })
    const [line] = lines()
    return zooms.map((to) => {
      zoom(to)
      return widthOnScreen(line)
    })
  }
  /** The same on a fresh stage: one line at a time is mounted. */
  function again(width: number, factory: boolean, zooms: number[], own = width): number[] {
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    return widths(width, factory, zooms, own)
  }
  const ZOOMS = [0.25, 0.4, 1]

  it('in AI factory keeps a call thinner than a hand-off at 25%, at 40% and at 100%', () => {
    const handOff = widths(2.5, true, ZOOMS)
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    const call = widths(1.75, true, ZOOMS)
    // A hand-off is what it always was: held to the least width while it is under it, its own from there on.
    expect(handOff[0]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(handOff[1]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(handOff[2]).toBeCloseTo(2.5, 9)
    // A call keeps its share of that: seven tenths of a hand-off's line, whatever the zoom.
    for (let i = 0; i < ZOOMS.length; i++) {
      expect(call[i]).toBeLessThan(handOff[i])
      expect(call[i] / handOff[i]).toBeCloseTo(1.75 / 2.5, 9)
      expect(call[i]).toBeGreaterThanOrEqual(THIN_LINE_PX)
    }
  })

  it('in AI factory keeps a selected call thinner than a hand-off, selected or not, while they are under the least width', () => {
    // Selected, a line is its mark and a unit heavier (look.ts): a call 2.75 for its own 1.75, a hand-off 3.5.
    const call = widths(2.75, true, ZOOMS, 1.75)
    const handOff = again(3.5, true, ZOOMS, 2.5)
    const atRest = again(2.5, true, ZOOMS)
    for (let i = 0; i < ZOOMS.length; i++) expect(call[i]).toBeLessThan(handOff[i])
    // Zoomed out the mark adds no weight to either: the call keeps the least width of a call.
    expect(call[0]).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
    expect(handOff[0]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[0]).toBeLessThan(atRest[0])
    expect(call[1]).toBeLessThan(atRest[1])
    // Close up each is the width of its mark, as it always was.
    expect(call[2]).toBeCloseTo(2.75, 9)
    expect(handOff[2]).toBeCloseTo(3.5, 9)
  })

  it('in Basic holds a selected call to the least width every line has there, as it always did', () => {
    const call = widths(2.75, false, ZOOMS, 1.75)
    expect(call[0]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[1]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[2]).toBeCloseTo(2.75, 9)
  })

  it('in Basic holds every line to the same least width, as it always did: a call and a hand-off are one line zoomed out', () => {
    const handOff = widths(2.5, false, ZOOMS)
    act(() => root.unmount())
    root = createRoot(document.createElement('canvas'))
    void root.configure(CONFIGURATION())
    const call = widths(1.75, false, ZOOMS)
    expect(handOff[0]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[0]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[1]).toBeCloseTo(MIN_LINE_PX, 9)
    expect(call[2]).toBeCloseTo(1.75, 9)
  })

  it('never draws a line under the floor that still draws, however thin it was made', () => {
    const hair = widths(0.2, true, [0.05, 0.25, 1])
    expect(hair[0]).toBeCloseTo(THIN_LINE_PX, 9)
    expect(hair[1]).toBeCloseTo(THIN_LINE_PX, 9)
    expect(hair[2]).toBeCloseTo(THIN_LINE_PX, 9)
  })

  it('grows a glow and its halo from the width the line has at rest, thin or not', () => {
    mount(INK, INK, null, { width: 1.75, factory: true })
    const [halo, line] = lines()
    zoom(0.4)
    const rest = line.material.linewidth
    const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
    expect(rest / pixel).toBeCloseTo(MIN_LINE_PX * 0.7, 9)
    glow = 1
    frame()
    expect(line.material.linewidth).toBeCloseTo(rest * (1 + GLOW_WIDEN), 9)
    expect(halo.material.linewidth).toBeCloseTo(haloWidth(rest * (1 + GLOW_WIDEN), rest, pixel), 9)
  })
})

describe('a line in a picture that is smaller than the stage', () => {
  /** How wide the line is in pixels of a picture that draws the stage at that scale, on a stage zoomed far out. */
  function inPicture(line: EdgeLineObject, scale: number): number {
    drawsStageAt({ scale, stageHeight: state().size.height })
    frame()
    return widthOnScreen(line) * scale
  }
  afterEach(() => drawsStageAt(null))

  it('is one pixel of that picture wide, and as wide as on the stage again when the picture is made', () => {
    mount(null)
    const [line] = lines()
    zoom(0.25)
    const onStage = line.material.linewidth
    expect(inPicture(line, 0.5)).toBeCloseTo(1, 9)
    expect(inPicture(line, 0.2)).toBeCloseTo(1, 9)
    drawsStageAt(null)
    frame()
    expect(line.material.linewidth).toBe(onStage)
  })

  it('stays to the number as it is where the picture draws it wide enough', () => {
    mount(null, INK, null, { dash: dashPattern('dashed', 2.5, 100) })
    const [line] = lines()
    zoom(0.4)
    const drawn = () => [line.material.linewidth, line.material.dashSize, line.material.gapSize]
    const onStage = drawn()
    for (const scale of [0.9, 1, 2]) {
      inPicture(line, scale)
      expect(drawn()).toEqual(onStage)
    }
  })

  it('keeps its dashes apart by two pixels of the picture', () => {
    const dash = dashPattern('dashed', 2.5, 100)!
    mount(null, INK, null, { dash })
    const [line] = lines()
    zoom(0.25)
    inPicture(line, 0.5)
    const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR) / 0.5
    expect(line.material.gapSize / pixel).toBeCloseTo(2, 9)
    expect(line.material.dashSize / line.material.gapSize).toBeCloseTo(dash.dash / dash.gap, 9)
  })

  it('drawn as two lines, each of the two is a pixel wide at the least while there is room for two', () => {
    mount(null, INK, null, { two: { whole: 4.5, gap: 2 } })
    const [line] = lines()
    zoom(0.8)
    drawsStageAt({ scale: 0.5, stageHeight: state().size.height })
    frame()
    const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR) / 0.5
    const gap = (line.material.uniforms.edgeTwo as { value: number }).value
    expect(gap).toBeGreaterThan(0)
    expect(eachOfTwo({ width: line.material.linewidth, gap }) / pixel).toBeGreaterThanOrEqual(1)
  })
})

describe('a line that fades along its length (a connector of which one end is shown)', () => {
  const RAMP: LineRamp = { full: 28, foot: 101, gone: 280, atFoot: 0.45 }

  it('is see-through whatever its strength, blended by the alpha it writes and not by the canvas, its pieces end to end', () => {
    mount(null, INK, null, { ramp: RAMP })
    const [line] = lines()
    expect('EDGE_RAMP' in line.material.defines).toBe(true)
    expect(line.material.uniforms.edgeRamp.value.toArray()).toEqual([28, 101, 280, 0.45])
    expect(line.material.alphaToCoverage).toBe(false)
    expect(line.material.transparent).toBe(true)
    expect(line.material.blending).toBe(THREE.NormalBlending)
    expect(line.material.depthWrite).toBe(false)
    expect(line.material.opacity).toBe(1)
    expect(line.material.uniforms.edgeSquare.value).toBe(1)
    expect(line.renderOrder).toBe(FADED_ORDER.line)
  })

  it('tells each of its pieces where the piece before began, for the bends; a line that does not fade is told nothing', () => {
    mount(null)
    expect(lines()[0].geometry.getAttribute('edgeBefore')).toBeUndefined()
    mount(null, INK, null, { ramp: RAMP })
    expect(lines()[0].geometry.getAttribute('edgeBefore').count).toBe(SEGMENTS.length / 2)
  })

  it('carries what makes its connector faint in its own opacity: stepped back to a quarter, a quarter', () => {
    mount(null, INK, null, { ramp: RAMP })
    emphasis = 0.25
    frame()
    const [line] = lines()
    expect(line.material.opacity).toBe(0.25)
    expect(line.material.blending).toBe(THREE.NormalBlending)
    emphasis = 1
    frame()
    expect(line.material.opacity).toBe(1)
  })

  it('stepped back, is blended by itself: it leaves no mark where it shows nothing', () => {
    mount(null, INK, null, { ramp: RAMP })
    emphasis = 0.25
    frame()
    const [line] = lines()
    expect(line.material.stencilWrite).toBe(false)
    expect(line.renderOrder).toBe(FADED_ORDER.line)
  })

  it('is a line as every other again once its ramp goes', () => {
    mount(null, INK, null, { ramp: RAMP })
    mount(null)
    const [line] = lines()
    expect('EDGE_RAMP' in line.material.defines).toBe(false)
    expect(line.material.alphaToCoverage).toBe(true)
    expect(line.material.transparent).toBe(false)
    expect(line.material.depthWrite).toBe(true)
    expect(line.material.opacity).toBe(1)
    expect(line.material.uniforms.edgeSquare.value).toBe(0)
    expect(line.renderOrder).toBe(0)
  })

  it('begins its dashes where it is told, and at their beginning when it is told nothing', () => {
    const dash: DashPattern = { dash: 10, gap: 7.5, round: false }
    mount(null, INK, null, { dash, ramp: { full: 252, foot: 179, gone: 0, atFoot: 0.45 }, dashOffset: 160 })
    expect(lines()[0].material.dashOffset).toBe(160)
    mount(null, INK, null, { dash })
    expect(lines()[0].material.dashOffset).toBe(0)
  })
})

