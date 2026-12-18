// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EdgeLine } from './EdgeLine'
import type { EdgeFade } from './fade'
import { GLOW_WIDEN, haloWidth } from './glow'
import type { LineRamp } from './layout'
import { patchFragmentShader, patchVertexShader } from './lineMaterial'
import type { EdgeLineObject } from './lineMaterial'
import { dashPattern, MIN_LINE_PX, TWO_LINES, twoLines } from './look'
import type { DashPattern, TwoLines } from './look'
import { worldPerPixel } from './screen'

/**
 * The line of a connector that is drawn as two lines (look.ts, `TWO_LINES`): the real component in a
 * react-three-fiber scene with no graphics card behind it, as EdgeLine.test.tsx mounts it. What is checked is
 * what the one line is handed on a frame, and what a stage of such lines is made of; how the two lines look is
 * checked against the running app (e2e/line-trusts.spec.ts).
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const INK = '#f5f7fb'
const ANCHOR = { x: 50, y: 0, z: 0 }
const WIDTH = 2.5
const PAIR = twoLines({ means: 'trusts' }, WIDTH)!
const FADE: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => 1 }

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let glow = 0

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Every fat line in the scene, a halo before its line. */
function lines(): EdgeLineObject[] {
  const found: EdgeLineObject[] = []
  state().scene.traverse((object) => {
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) found.push(object as unknown as EdgeLineObject)
  })
  return found
}

interface Given {
  two?: TwoLines | null
  dash?: DashPattern | null
  ramp?: LineRamp
  halo?: boolean
}

/** One connector's line, bent once: from (0, 0) along x to row `at`, then down z. */
function line(at: number, given: Given) {
  const segments = [
    { x: 0, y: 0, z: at },
    { x: 100, y: 0, z: at },
    { x: 100, y: 0, z: at },
    { x: 100, y: 0, z: at + 40 },
  ]
  return (
    <EdgeLine
      key={at}
      segments={segments}
      color={INK}
      width={WIDTH}
      dash={given.dash ?? null}
      anchor={ANCHOR}
      depthBias={-2}
      fade={FADE}
      glow={() => glow}
      glowColor={null}
      halo={given.halo ? INK : null}
      tint={() => null}
      haloTint={() => null}
      least={MIN_LINE_PX}
      ramp={given.ramp}
      two={given.two}
    />
  )
}

function mount(given: Given, count = 1): void {
  act(() => {
    store = root.render(<>{Array.from({ length: count }, (_, i) => line(i * 50, given))}</>)
  })
  state().scene.background = new THREE.Color('#0f2440')
  frame()
}

/** Zooms the stage: at 0.4 one unit of the world is 0.4 pixels of the screen. */
function zoom(to: number): void {
  const camera = state().camera
  camera.zoom = to
  camera.updateProjectionMatrix()
  frame()
}

function pixel(): number {
  return worldPerPixel(state().camera, state().size.height, ANCHOR)
}

type Shaders = { vertexShader: string; fragmentShader: string }

/** What a line's material is handed when it is compiled. */
function compiled(material: EdgeLineObject['material']): Shaders {
  const shader = { vertexShader: material.vertexShader, fragmentShader: material.fragmentShader }
  ;(material.onBeforeCompile as unknown as (shader: Shaders, renderer: unknown) => void).call(material, shader, null)
  return shader
}

/** What a stage is made of: its objects, its geometries, its materials, and the programs that draw them. */
function made(): { objects: number; geometries: number; materials: number; programs: Set<string> } {
  let objects = 0
  state().scene.traverse(() => (objects += 1))
  const all = lines()
  const programs = new Set(all.map(({ material }) => JSON.stringify([material.defines, compiled(material)])))
  return { objects, geometries: new Set(all.map((one) => one.geometry)).size, materials: new Set(all.map((one) => one.material)).size, programs }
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

function fresh(): void {
  const canvas = document.createElement('canvas')
  root = createRoot(canvas)
  void root.configure(CONFIGURATION())
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  glow = 0
  fresh()
})

afterEach(() => {
  act(() => root.unmount())
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('the line of a connector that is drawn as two lines', () => {
  it('is the one line, as wide as the pair, with the share of its width that is the gap handed to its material', () => {
    mount({ two: PAIR })
    expect(lines()).toHaveLength(1)
    const [one] = lines()
    expect(one.material.linewidth).toBe(PAIR.whole)
    expect(one.material.defines).toHaveProperty('EDGE_TWO')
    expect(one.material.uniforms.edgeTwo.value).toBe(PAIR.gap / PAIR.whole)
    expect(one.material.uniforms.edgePixel.value).toBe(pixel())
    // Each piece knows the piece before it and the piece after it: the gap stays open round the bend.
    expect(Array.from(one.geometry.getAttribute('edgeBefore').array)).toEqual([-100, 0, 0, 0, 0, 0])
    expect(Array.from(one.geometry.getAttribute('edgeAfter').array)).toEqual([100, 0, 40, 100, 0, 80])
  })

  it('lit, grows as a line grows, the gap with it, and its halo lies under the whole pair', () => {
    mount({ two: PAIR, halo: true })
    glow = 1
    frame()
    const [halo, one] = lines()
    expect(one.material.linewidth).toBeCloseTo(PAIR.whole * (1 + GLOW_WIDEN), 9)
    expect(one.material.uniforms.edgeTwo.value).toBe(PAIR.gap / PAIR.whole)
    expect(halo.visible).toBe(true)
    expect(halo.material.linewidth).toBeCloseTo(haloWidth(one.material.linewidth, PAIR.whole, pixel()), 9)
  })

  it('zoomed out keeps the pixels that read as two, is one line under a quarter of the size exactly as a line that says nothing is there, and two again zoomed in', () => {
    mount({ two: PAIR })
    const [one] = lines()
    const share = PAIR.gap / PAIR.whole
    for (const to of [0.5, TWO_LINES.heldDownTo]) {
      zoom(to)
      expect(one.material.linewidth / pixel()).toBeCloseTo(TWO_LINES.heldPx, 9)
      expect(one.material.uniforms.edgeTwo.value).toBeCloseTo(share, 9)
    }
    zoom(0.2)
    expect(one.material.uniforms.edgeTwo.value).toBe(0)
    expect(one.material.linewidth).toBe(Math.max(WIDTH, MIN_LINE_PX * pixel()))
    // Half way between the two the gap is half open: nothing jumps.
    zoom((TWO_LINES.heldDownTo + TWO_LINES.oneUnder) / 2)
    expect(one.material.uniforms.edgeTwo.value).toBeCloseTo(share / 2, 6)
    zoom(1)
    expect(one.material.uniforms.edgeTwo.value).toBe(share)
    expect(one.material.linewidth).toBe(PAIR.whole)
  })

  it('dotted, is two rows of short marks as long and as far apart as the dots of its one line, never rings; whole, its dots are discs again', () => {
    const dash = dashPattern('dotted', WIDTH, 100)!
    mount({ two: PAIR, dash })
    const [one] = lines()
    expect(one.material.defines).not.toHaveProperty('EDGE_ROUND_DOTS')
    expect(one.material.dashSize).toBeCloseTo(WIDTH, 9)
    expect(one.material.dashSize + one.material.gapSize).toBeCloseTo(dash.dash + dash.gap, 9)
    zoom(0.2)
    expect(one.material.defines).toHaveProperty('EDGE_ROUND_DOTS')
  })

  it('is one line while it fades along its length, and one line again when the word is gone', () => {
    mount({ two: PAIR, ramp: { full: 10, foot: 60, gone: 120, atFoot: 0.45 } })
    expect(lines()[0].material.defines).not.toHaveProperty('EDGE_TWO')
    expect(lines()[0].material.linewidth).toBe(WIDTH)
    act(() => root.unmount())
    fresh()
    mount({ two: PAIR })
    const [one] = lines()
    mount({ two: null })
    expect(lines()).toEqual([one])
    expect(one.material.defines).not.toHaveProperty('EDGE_TWO')
    expect(one.material.uniforms).not.toHaveProperty('edgeTwo')
    expect(one.material.linewidth).toBe(WIDTH)
  })
})

describe('what a stage of 2,000 connectors is made of', () => {
  const COUNT = 2000

  it('is the same with the word on every one: as many objects, geometries and materials, and one program for all the pairs', () => {
    mount({}, COUNT)
    const plain = made()
    expect(plain.materials).toBe(COUNT)
    expect(plain.programs.size).toBe(1)
    act(() => root.unmount())
    fresh()
    mount({ two: PAIR }, COUNT)
    const pairs = made()
    expect({ ...pairs, programs: pairs.programs.size }).toEqual({ ...plain, programs: 1 })
    // One program more for the whole stage, not one for a connector.
    expect(new Set([...plain.programs, ...pairs.programs]).size).toBe(2)
  })

  it('with no word on any hands every line the shader, the defines and the uniforms it has without the pair, and no attribute more', () => {
    mount({}, 3)
    for (const one of lines()) {
      expect(compiled(one.material)).toEqual({ vertexShader: patchVertexShader(one.material.vertexShader), fragmentShader: patchFragmentShader(one.material.fragmentShader) })
      expect(Object.keys(one.material.defines).join(' ')).not.toMatch(/EDGE_TWO/)
      expect(Object.keys(one.material.uniforms).sort()).toEqual(
        Object.keys(lines()[0].material.uniforms)
          .filter((name) => name !== 'edgeTwo')
          .sort(),
      )
      expect(one.material.uniforms).not.toHaveProperty('edgeTwo')
      expect(Object.keys(one.geometry.attributes).join(' ')).not.toMatch(/edgeBefore|edgeAfter/)
    }
  })
})
