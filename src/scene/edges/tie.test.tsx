// @vitest-environment jsdom
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The stage contract is tested where it lives (src/factory); here it says what the test tells it to.
const contract = vi.hoisted(() => ({ look: (_id: string): unknown => ({ emphasis: 1, role: 'flow', glow: 0, now: null }) }))
vi.mock('../../factory', () => ({
  connectorLook: (id: string) => contract.look(id),
  stagePicture: () => null,
}))

// The dive of the camera through the layers, as far as a connector asks about it: a layer is as present as the test says.
const dive = vi.hoisted(() => ({ presence: new Map<string, number>() }))
vi.mock('../layerDive', async (original) => ({
  ...(await original<typeof import('../layerDive')>()),
  layerPresence: (id: string) => dive.presence.get(id) ?? 1,
  presenceOpacity: (id: string) => {
    const there = dive.presence.get(id)
    return there === undefined ? 1 : 0.1 + 0.9 * there
  },
}))

import { INK_DARK, INK_LIGHT, mix } from '../../model/colors'
import { TONE_COLORS } from '../../model/factory'
import type { Color } from '../../model/types'
import { NAME_ORDER } from '../names/nameRules'
import { EdgeLine, TIE_NEAR_BIAS, TIE_NEAR_ORDER, TIE_ORDER } from './EdgeLine'
import type { EdgeLineTie } from './EdgeLine'
import { FADED_ORDER } from './fade'
import type { EdgeFade } from './fade'
import { GLOW_WIDEN, haloWidth } from './glow'
import { patchFragmentShader, setChevrons, tuneLineMaterial } from './lineMaterial'
import type { EdgeLineMaterial, EdgeLineObject } from './lineMaterial'
import { leastLinePx, MIN_LINE_PX, TIE_BAR, TIE_CHEVRON, TIE_DASH, TIE_DOT, TIE_GAP, TIE_HEAD, TIE_PAST_HALO_PX, TIE_PX, TIE_SLANT, tieDashes, tieEndRoom, tieInk, tieWidth } from './look'
import { edgeTie, legsOfWay, linesGlow, noteLineGlows, noteTieLegs, shortLastLeg, tieHeads, tieLegs } from './run'
import type { EdgeTie } from './run'
import { worldPerPixel } from './screen'
import { DEEPEN } from './tint'

/**
 * The tie of what work waits for along a connector (ai-factory-toc.md T2.2, T9.3): what
 * the run says of it (`edgeTie`), its sizes and its colour (look.ts), the chevrons of its dashes
 * (lineMaterial.ts), and the real component in a react-three-fiber scene with no graphics card behind it: a
 * third line under the halo and the line, with a glow, the colour of a lens and a tie all on one connector.
 * What is checked is what the lines are painted with on a frame; how it looks is checked in the running app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'
const PAPER = '#f6f7f9'

describe('the tie the run gives a connector', () => {
  beforeEach(() => {
    contract.look = () => ({ emphasis: 1, role: 'flow', glow: 0, now: null, tint: null, tags: [] })
  })

  it('is none in Basic, with no run on the stage and for a connector no chain runs along', () => {
    expect(edgeTie('e1')).toBeNull()
    contract.look = () => ({ emphasis: 1, glow: 0, tie: undefined })
    expect(edgeTie('e1')).toBeNull()
  })

  it('is the run\'s own, asked for its own connector, and the same object for as long as the look is', () => {
    const tie: EdgeTie = { toward: 'to', travel: 3.25, end: 'bar', never: false }
    contract.look = (id) => (id === 'tied' ? { emphasis: 0.25, glow: 1, tie } : { emphasis: 1, glow: 0 })
    expect(edgeTie('tied')).toBe(tie)
    expect(edgeTie('other')).toBeNull()
  })

  it('reads an answer that is no tie as none, and draws one that is half said as far as it says', () => {
    for (const odd of [null, 7, 'tie', true, {}, { toward: 'up', travel: 1, end: 'bar', never: false }]) {
      contract.look = () => ({ tie: odd })
      expect(edgeTie('e1')).toBeNull()
    }
    contract.look = () => ({ tie: { toward: 'from', travel: Number.NaN, end: 'arrow', never: 'yes' } })
    expect(edgeTie('e1')).toEqual({ toward: 'from', travel: 0, end: null, never: false })
    contract.look = () => ({ tie: { toward: 'to', travel: 2, end: 'dot' } })
    expect(edgeTie('e1')).toEqual({ toward: 'to', travel: 2, end: 'dot', never: false })
    contract.look = () => {
      throw new Error('no contract')
    }
    expect(edgeTie('e1')).toBeNull()
  })
})

describe('the sizes and the colour of a tie', () => {
  it('is 10 px wide on the screen at every zoom, and wider than the halo of the glow where that is wider', () => {
    // One unit of the world a pixel: the halo of a thin line at the height of its glow is under 8 px.
    expect(tieWidth(7.84, 1)).toBe(TIE_PX)
    // Zoomed far out, a pixel is four units of the world.
    expect(tieWidth(7.84 * 4, 4)).toBe(TIE_PX * 4)
    // Zoomed far in, the halo of a heavy line is wider than 10 px: the tie keeps a pixel past it either side.
    expect(tieWidth(3, 0.1)).toBeCloseTo(3 + 2 * TIE_PAST_HALO_PX * 0.1, 12)
    expect(tieWidth(Number.NaN, 1)).toBe(TIE_PX)
  })

  it('has dashes of 9 px and gaps of 7 px on a tie of 10, chevrons that point at what holds the work up', () => {
    expect(tieDashes(10, 'to', 0)).toEqual({ dash: 9, gap: 7, offset: -0, slant: TIE_SLANT })
    expect(tieDashes(10, 'from', 0)).toEqual({ dash: 9, gap: 7, offset: 0, slant: -TIE_SLANT })
    expect(TIE_DASH * TIE_PX).toBe(9)
    expect(TIE_GAP * TIE_PX).toBe(7)
    expect(TIE_BAR.across * TIE_PX).toBe(19)
    expect(TIE_BAR.along * TIE_PX).toBe(4)
    expect(TIE_DOT * TIE_PX).toBe(11)
  })

  it('travels toward what holds the work up: a dash further on for each dash of travel, and the same picture again', () => {
    // Toward the target the pattern begins further back, so it is seen further on.
    expect(tieDashes(10, 'to', 0.25).offset).toBeCloseTo(-4, 12)
    expect(tieDashes(10, 'to', 0.75).offset).toBeCloseTo(-12, 12)
    // Toward the source it moves the other way.
    expect(tieDashes(10, 'from', 0.25).offset).toBeCloseTo(4, 12)
    // A whole dash on is where it began; so is any number of them.
    expect(tieDashes(10, 'to', 1).offset).toBeCloseTo(0, 12)
    expect(tieDashes(10, 'to', 41.25).offset).toBeCloseTo(-4, 9)
    // A travel that is not a number stands still.
    expect(tieDashes(10, 'to', Number.NaN).offset).toBeCloseTo(0, 12)
    expect(tieDashes(10, 'to', Number.POSITIVE_INFINITY).offset).toBeCloseTo(0, 12)
  })

  it('is in the diagram\'s ink, and in the tone "bad" only for a wait that never ends, deepened on a light diagram', () => {
    expect(tieInk(NIGHT, false)).toBe(INK_LIGHT)
    expect(tieInk(PAPER, false)).toBe(INK_DARK)
    expect(tieInk(NIGHT, true)).toBe(TONE_COLORS.bad)
    expect(tieInk(PAPER, true)).toBe(mix(TONE_COLORS.bad, INK_DARK, DEEPEN))
  })
})

/** The fat-line material drei's <Line> uses, loaded from the copy of the library that drei itself resolves. */
async function stockMaterial(): Promise<EdgeLineMaterial> {
  const fromDrei = createRequire(createRequire(import.meta.url).resolve('@react-three/drei'))
  const library = path.dirname(fromDrei.resolve('three-stdlib'))
  const module = (await import(/* @vite-ignore */ pathToFileURL(path.join(library, 'lines', 'LineMaterial.js')).href)) as {
    LineMaterial: new () => EdgeLineMaterial
  }
  return new module.LineMaterial()
}

describe('the chevrons of a dashed line', () => {
  it('are written into the dash test of the installed library\'s shader, once, and nowhere else', async () => {
    const material = await stockMaterial()
    const stock = 'mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize'
    expect(material.fragmentShader).toContain(stock)
    const fragment = patchFragmentShader(material.fragmentShader)
    expect(fragment).not.toContain(`if ( ${stock} ) discard;`)
    expect(fragment).toContain('if ( mod( vLineDistance + dashOffset + edgeChevron * abs( 0.5 * linewidth * vUv.x ), dashSize + gapSize ) > dashSize ) discard;')
    expect(fragment.match(/edgeChevron \*/g)).toHaveLength(1)
    expect(fragment.indexOf('uniform float edgeChevron;')).toBeLessThan(fragment.indexOf('void main()'))
    // The dots keep their own pattern, which no slant touches.
    expect(fragment).toContain('float edgeAlong = mod( vLineDistance + dashOffset, dashSize + gapSize ) - 0.5 * dashSize;')
    expect(fragment.match(/#if/g)!.length).toBe(fragment.match(/#endif/g)!.length)
  })

  it('are a uniform that is 0 on every line until one is given a slant: no recompile, plain dashes elsewhere', async () => {
    const material = await stockMaterial()
    tuneLineMaterial(material)
    expect(material.uniforms.edgeChevron).toEqual({ value: 0 })
    const version = material.version
    setChevrons(material, TIE_SLANT)
    expect(material.uniforms.edgeChevron.value).toBe(TIE_SLANT)
    setChevrons(material, -TIE_SLANT)
    expect(material.uniforms.edgeChevron.value).toBe(-TIE_SLANT)
    setChevrons(material, Number.NaN)
    expect(material.uniforms.edgeChevron.value).toBe(0)
    expect(material.version).toBe(version)
    // A material that was never tuned has no such uniform, and is left alone.
    const untouched = await stockMaterial()
    setChevrons(untouched, 1)
    expect(untouched.uniforms.edgeChevron).toBeUndefined()
  })

  it('leave a shader that words its dashes differently as it is: plain dashes', async () => {
    const material = await stockMaterial()
    const reworded = material.fragmentShader.replace('mod( vLineDistance + dashOffset,', 'mod( dashOffset + vLineDistance,')
    expect(reworded).not.toBe(material.fragmentShader)
    const fragment = patchFragmentShader(reworded)
    expect(fragment).toContain('mod( dashOffset + vLineDistance, dashSize + gapSize ) > dashSize')
    expect(fragment).not.toContain('edgeChevron *')
    expect(fragment).toContain('edgeRim')
  })
})

/* ------------------------------------------------------------------ the component */

const INK = INK_LIGHT
const OWN = '#c084fc'
const LENS = '#7fb2ff'
/** The connector runs east for 100 units, turns and runs south for 50: source first. */
const SEGMENTS = [
  { x: 0, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
  { x: 100, y: 0, z: 0 },
  { x: 100, y: 0, z: 50 },
]
const ANCHOR = { x: 50, y: 0, z: 0 }

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let glow = 0
let emphasis = 1
let tint: Color | null = null
let tied: EdgeTie | null = null

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

/** Every fat line in the scene, by what it is. */
function parts(): { tie: EdgeLineObject | null; mark: EdgeLineObject | null; head: EdgeLineObject | null; halo: EdgeLineObject | null; line: EdgeLineObject; all: EdgeLineObject[] } {
  const all: EdgeLineObject[] = []
  state().scene.traverse((object) => {
    if ((object as { isLineSegments2?: boolean }).isLineSegments2) all.push(object as unknown as EdgeLineObject)
  })
  const named = (name: string): EdgeLineObject | null => all.find((object) => object.name === name) ?? null
  const rest = all.filter((object) => object.name !== 'tie' && object.name !== 'tie-end' && object.name !== 'tie-head')
  return { tie: named('tie'), mark: named('tie-end'), head: named('tie-head'), halo: rest.length > 1 ? rest[0] : null, line: rest[rest.length - 1], all }
}

/** What of the tie's line is drawn: how many of its pieces, and how far they reach east and south and along the way. */
function drawnOf(tie: EdgeLineObject): { pieces: number; west: number; east: number; south: number; begins: number; stops: number } {
  const starts = tie.geometry.getAttribute('instanceStart')
  const ends = tie.geometry.getAttribute('instanceEnd')
  const from = tie.geometry.getAttribute('instanceDistanceStart')
  const to = tie.geometry.getAttribute('instanceDistanceEnd')
  const pieces = Math.min(tie.geometry.instanceCount, starts.count)
  const reach = { pieces, west: Infinity, east: -Infinity, south: -Infinity, begins: Infinity, stops: -Infinity }
  for (let i = 0; i < pieces; i++) {
    reach.west = Math.min(reach.west, starts.getX(i), ends.getX(i))
    reach.east = Math.max(reach.east, starts.getX(i), ends.getX(i))
    reach.south = Math.max(reach.south, starts.getZ(i), ends.getZ(i))
    reach.begins = Math.min(reach.begins, from.getX(i))
    reach.stops = Math.max(reach.stops, to.getX(i))
  }
  return reach
}

function onScreen(color: THREE.Color): number[] {
  const { r, g, b } = color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace)
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)]
}

function hex(color: Color): number[] {
  return onScreen(new THREE.Color(color))
}

function mount(withTie: boolean, background: Color = NIGHT): void {
  const fade: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: 1, emphasis: () => emphasis }
  const tie: EdgeLineTie | null = withTie
    ? { now: () => tied, way: SEGMENTS, ink: { ink: tieInk(background, false), never: tieInk(background, true) }, fade: { ...fade, emphasis: undefined }, id: 'e1' }
    : null
  act(() => {
    store = root.render(
      <EdgeLine
        segments={SEGMENTS}
        color={OWN}
        width={2.5}
        dash={null}
        anchor={ANCHOR}
        depthBias={-2}
        fade={fade}
        glow={() => glow}
        glowColor={null}
        halo={OWN}
        tint={() => tint}
        haloTint={() => tint}
        least={leastLinePx(2.5, true)}
        tie={tie}
      />,
    )
  })
  state().scene.background = new THREE.Color(background)
  frame()
}

function zoom(to: number): void {
  const camera = state().camera
  camera.zoom = to
  camera.updateProjectionMatrix()
  frame()
}

/** What the line and its halo are painted with on this frame: every number a tie could have touched. */
function painted(): unknown {
  const { halo, line } = parts()
  const of = (object: EdgeLineObject | null): unknown =>
    object && {
      visible: object.visible,
      width: object.material.linewidth,
      colour: onScreen(object.material.color),
      dashed: object.material.dashed,
      transparent: object.material.transparent,
      depthWrite: object.material.depthWrite,
      blending: object.material.blending,
      equation: object.material.blendEquation,
      order: object.renderOrder,
      bias: object.material.polygonOffsetUnits,
      chevron: object.material.uniforms.edgeChevron?.value,
      square: object.material.uniforms.edgeSquare?.value,
    }
  return { halo: of(halo), line: of(line) }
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
  return { gl: renderer, frameloop: 'never', dpr: 1, size: { width: 800, height: 600, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], zoom: 1 } }
}

describe('the tie along a connector', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    glow = 0
    emphasis = 1
    tint = null
    tied = null
    dive.presence.clear()
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
  })

  afterEach(() => {
    act(() => root.unmount())
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('is no line at all for a connector that is given none: Basic, and one that has carried none', () => {
    mount(false)
    expect(parts().all).toHaveLength(2)
    expect(parts().tie).toBeNull()
    expect(parts().mark).toBeNull()
  })

  it('is made and not drawn while the run says the connector carries none', () => {
    mount(true)
    const { tie, mark, head, all } = parts()
    // The line and its halo, and of the tie its line, the mark at its end and the arrowhead against a bar.
    expect(all).toHaveLength(5)
    expect(tie!.visible).toBe(false)
    expect(mark!.visible).toBe(false)
    expect(head!.visible).toBe(false)
  })

  it('leaves the glow and the colour of a lens exactly as they are: all three on one connector', () => {
    // The connector at the height of its glow, in the colour of its lens, with no tie to draw…
    glow = 1
    tint = LENS
    mount(false)
    const without = painted()
    expect(parts().halo!.visible).toBe(true)
    expect(onScreen(parts().line.material.color)).toEqual(hex(LENS))
    const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
    const resting = Math.max(2.5, MIN_LINE_PX * pixel)
    expect(parts().line.material.linewidth).toBeCloseTo(resting * (1 + GLOW_WIDEN), 9)
    act(() => root.unmount())

    // …and the same connector on the same frame with a tie: the line and the halo are painted with the very same numbers.
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
    time = 0
    tied = { toward: 'to', travel: 0.25, end: 'bar', never: false }
    mount(true)
    expect(painted()).toEqual(without)

    // The tie is a third line of its own, under both: laid down before every halo, at a halo's depth, hiding nothing.
    const { tie, mark, halo, line } = parts()
    expect(tie!.visible).toBe(true)
    expect(tie!.renderOrder).toBe(TIE_ORDER)
    expect(TIE_ORDER).toBeLessThan(FADED_ORDER.halo)
    // Under the names of the shapes too, as under the signs and their words: plates drawn later.
    expect(TIE_ORDER).toBeLessThan(NAME_ORDER)
    expect(halo!.renderOrder).toBe(FADED_ORDER.halo)
    expect(tie!.material.transparent).toBe(true)
    expect(tie!.material.depthWrite).toBe(false)
    expect(tie!.material.polygonOffsetUnits).toBe(halo!.material.polygonOffsetUnits)
    expect(tie!.material.polygonOffsetUnits).toBeGreaterThan(line.material.polygonOffsetUnits)
    // In the diagram's ink, not in the connector's colour and not in the lens's.
    expect(onScreen(tie!.material.color)).toEqual(hex(INK))
    // Wider than the halo at the height of the glow by a pixel either side: on this stage, where a line of
    // 2.5 px has a halo of 10 px, that is 12 px.
    const haloAtHeight = haloWidth(resting * (1 + GLOW_WIDEN), resting, pixel)
    expect(halo!.material.linewidth).toBeCloseTo(haloAtHeight, 9)
    const wide = tie!.material.linewidth
    expect(wide).toBeCloseTo(haloAtHeight + 2 * TIE_PAST_HALO_PX * pixel, 9)
    expect(wide / pixel).toBeCloseTo(12, 9)
    expect(wide).toBeGreaterThan(halo!.material.linewidth)
    // Dashed, in chevrons that point at the connector's target, a quarter of a dash on their way there.
    expect(tie!.material.dashed).toBe(true)
    expect(tie!.material.dashSize).toBeCloseTo(TIE_DASH * wide, 9)
    expect(tie!.material.gapSize).toBeCloseTo(TIE_GAP * wide, 9)
    expect(tie!.material.dashOffset).toBeCloseTo(-0.25 * (TIE_DASH + TIE_GAP) * wide, 9)
    expect(tie!.material.uniforms.edgeChevron.value).toBe(TIE_SLANT)
    // And the bar across its end: 1.9 widths across, 0.4 along, ending where the connector ends, square.
    expect(mark!.visible).toBe(true)
    expect(mark!.material.linewidth).toBeCloseTo(TIE_BAR.across * wide, 9)
    expect(mark!.scale.x).toBeCloseTo(TIE_BAR.along * wide, 9)
    expect(mark!.position.x).toBe(100)
    expect(mark!.position.z).toBeCloseTo(50 - TIE_BAR.along * wide, 9)
    const runs = new THREE.Vector3(1, 0, 0).applyQuaternion(mark!.quaternion)
    expect(runs.x).toBeCloseTo(0, 9)
    expect(runs.z).toBeCloseTo(1, 9)
    expect(mark!.material.uniforms.edgeSquare.value).toBe(1)
    expect(onScreen(mark!.material.color)).toEqual(hex(INK))
  })

  it('travels as the run says, and stands still when the run does', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    const { tie } = parts()
    const period = (TIE_DASH + TIE_GAP) * tie!.material.linewidth
    expect(tie!.material.dashOffset).toBeCloseTo(0, 9)
    tied = { ...tied, travel: 0.5 }
    frame()
    expect(tie!.material.dashOffset).toBeCloseTo(-0.5 * period, 9)
    // Paused: frame after frame the same picture.
    frame()
    frame()
    expect(tie!.material.dashOffset).toBeCloseTo(-0.5 * period, 9)
    // A whole dash further on is where it began.
    tied = { ...tied, travel: 7 }
    frame()
    expect(tie!.material.dashOffset).toBeCloseTo(0, 9)
  })

  it('points the other way, with its mark at the source, when what holds the work up is there', () => {
    tied = { toward: 'from', travel: 0.25, end: 'dot', never: false }
    mount(true)
    const { tie, mark } = parts()
    const wide = tie!.material.linewidth
    expect(tie!.material.uniforms.edgeChevron.value).toBe(-TIE_SLANT)
    expect(tie!.material.dashOffset).toBeCloseTo(0.25 * (TIE_DASH + TIE_GAP) * wide, 9)
    // A dot: 1.1 widths across, round, touching the point where the connector begins.
    expect(mark!.visible).toBe(true)
    expect(mark!.material.linewidth).toBeCloseTo(TIE_DOT * wide, 9)
    expect(mark!.material.uniforms.edgeSquare.value).toBe(0)
    const centre = mark!.position.x - mark!.scale.x / 2
    expect(centre).toBeCloseTo((TIE_DOT * wide) / 2, 9)
    const runs = new THREE.Vector3(1, 0, 0).applyQuaternion(mark!.quaternion)
    expect(runs.x).toBeCloseTo(-1, 9)
  })

  it('has no mark where the chain goes on along the next connector', () => {
    tied = { toward: 'to', travel: 0, end: null, never: false }
    mount(true)
    expect(parts().tie!.visible).toBe(true)
    expect(parts().mark!.visible).toBe(false)
    tied = { ...tied, end: 'bar' }
    frame()
    expect(parts().mark!.visible).toBe(true)
  })

  it('keeps 10 px on the screen however far the view is zoomed, in or out', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    const { tie, mark } = parts()
    // At the zooms the examples open at (15%, 28%) and down to where a line of 2.5 units is a pixel wide: 10 px,
    // in dashes of 9 px with gaps of 7 px, the bar 19 px by 4 px.
    for (const to of [0.15, 0.28, 0.4]) {
      zoom(to)
      const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
      expect(tie!.material.linewidth / pixel).toBeCloseTo(TIE_PX, 9)
      expect(tie!.material.dashSize / pixel).toBeCloseTo(9, 9)
      expect(tie!.material.gapSize / pixel).toBeCloseTo(7, 9)
      expect(mark!.material.linewidth / pixel).toBeCloseTo(19, 9)
      expect(mark!.scale.x / pixel).toBeCloseTo(4, 9)
    }
    // Zoomed in, the halo of the line is as wide as that and wider: the tie keeps a pixel past it either side.
    for (const to of [1, 2, 8]) {
      zoom(to)
      const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
      const halo = haloWidth(2.5 * (1 + GLOW_WIDEN), 2.5, pixel)
      expect(halo / pixel).toBeGreaterThanOrEqual(TIE_PX)
      expect(tie!.material.linewidth).toBeCloseTo(halo + 2 * TIE_PAST_HALO_PX * pixel, 9)
      expect(tie!.material.dashSize).toBeCloseTo(TIE_DASH * tie!.material.linewidth, 9)
    }
  })

  it('does not step back with its connector: at full strength while the line is at a quarter', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    emphasis = 0.25
    mount(true)
    const { tie, mark, line } = parts()
    expect(line.material.blendAlpha).toBeCloseTo(0.25, 9)
    expect(tie!.visible).toBe(true)
    expect(tie!.material.blending).toBe(THREE.NormalBlending)
    expect(mark!.material.blending).toBe(THREE.NormalBlending)
  })

  it('is in the tone "bad", bar and all, for a wait that never ends, and in ink again when it does', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: true }
    mount(true)
    const { tie, mark } = parts()
    expect(onScreen(tie!.material.color)).toEqual(hex(TONE_COLORS.bad))
    expect(onScreen(mark!.material.color)).toEqual(hex(TONE_COLORS.bad))
    tied = { ...tied, never: false }
    frame()
    expect(onScreen(tie!.material.color)).toEqual(hex(INK))
    expect(onScreen(mark!.material.color)).toEqual(hex(INK))
  })

  it('is near black on a light diagram, and the tone deepened there', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true, PAPER)
    expect(onScreen(parts().tie!.material.color)).toEqual(hex(INK_DARK))
    tied = { ...tied, never: true }
    frame()
    expect(onScreen(parts().tie!.material.color)).toEqual(hex(mix(TONE_COLORS.bad, INK_DARK, DEEPEN)))
  })

  it('fades with its layer and is gone by the time the layer is a ghost, while the connector stays as one', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    const { tie, mark, line } = parts()
    expect(tie!.material.blending).toBe(THREE.NormalBlending)
    // The camera dives through the layer: three quarters there, the tie is half gone on top of the layer's own fade.
    dive.presence.set('l', 0.75)
    frame()
    expect(tie!.visible).toBe(true)
    expect(tie!.material.blendAlpha).toBeCloseTo((0.1 + 0.9 * 0.75) * 0.5, 9)
    expect(mark!.material.blendAlpha).toBeCloseTo((0.1 + 0.9 * 0.75) * 0.5, 9)
    // A ghost: the connector is still drawn, faint; nothing of what work waits for is.
    dive.presence.set('l', 0.5)
    frame()
    expect(line.visible).toBe(true)
    expect(tie!.visible).toBe(false)
    expect(mark!.visible).toBe(false)
    dive.presence.set('l', 0)
    frame()
    expect(tie!.visible).toBe(false)
    // And back as the layer turns solid.
    dive.presence.clear()
    frame()
    expect(tie!.visible).toBe(true)
    expect(tie!.material.blending).toBe(THREE.NormalBlending)
  })

  it('says where it runs on the stage, leg by leg toward what holds the work up, for as long as it is drawn', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    // East for 100 and south for 50 under a camera straight above at a zoom of 1: two legs, a pixel a unit.
    const legs = tieLegs()
    expect(legs).toHaveLength(2)
    expect(legs.map((leg) => leg.edge)).toEqual(['e1', 'e1'])
    const long = (leg: { ax: number; ay: number; bx: number; by: number }): number => Math.hypot(leg.bx - leg.ax, leg.by - leg.ay)
    expect(long(legs[0])).toBeCloseTo(100, 6)
    expect(long(legs[1])).toBeCloseTo(50, 6)
    // They follow on, the first from the source (the middle of the stage), and are half the tie wide either side.
    const near = (leg: { x: number; y: number }, x: number, y: number): boolean => Math.hypot(leg.x - x, leg.y - y) < 0.1
    expect(near({ x: legs[0].ax, y: legs[0].ay }, 400, 300)).toBe(true)
    expect([legs[1].ax, legs[1].ay]).toEqual([legs[0].bx, legs[0].by])
    // As wide as the tie is drawn (wider than 10 px here, past the halo of this connector's glow), in pixels.
    const widePx = (): number => (parts().tie?.material.linewidth ?? 0) / worldPerPixel(state().camera, state().size.height, ANCHOR)
    expect(widePx()).toBeGreaterThanOrEqual(TIE_PX)
    expect(legs[0].half).toBeCloseTo(widePx() / 2, 6)
    // The last ends at the bar, which takes 1.9 times the tie's width across; the room of the mark is the bar's
    // and the arrowhead's before it: 1.6 widths of the leg before the tie's end.
    expect(legs.map((leg) => leg.last)).toEqual([false, true])
    expect(legs[0].mark).toBeNull()
    const mark = legs[1].mark
    expect(mark?.width).toBeCloseTo(widePx() * TIE_BAR.across, 6)
    expect((mark?.x ?? 0) + (mark?.width ?? 0) / 2).toBeCloseTo(legs[1].bx, 6)
    expect(mark?.height).toBeCloseTo(widePx() * (TIE_HEAD.along + TIE_BAR.along), 6)
    expect((mark?.y ?? 0) + (mark?.height ?? 0)).toBeCloseTo(legs[1].by, 6)
    // The same list while nothing moves; another when the view does.
    frame()
    expect(tieLegs()).toBe(legs)
    zoom(2)
    expect(long(tieLegs()[0])).toBeCloseTo(200, 6)
    expect(tieLegs()[0].half).toBeCloseTo(widePx() / 2, 6)
    // Toward the source the legs run the other way, and the mark stands there.
    tied = { toward: 'from', travel: 0, end: 'dot', never: false }
    zoom(1)
    const back = tieLegs()
    expect(back.map((leg) => leg.last)).toEqual([false, true])
    expect(near({ x: back[1].bx, y: back[1].by }, 400, 300)).toBe(true)
    expect(back[1].mark?.width).toBeCloseTo(widePx() * TIE_DOT, 6)
    // Where the chain goes on along the next connector no leg is the last.
    tied = { toward: 'to', travel: 0, end: null, never: false }
    frame()
    expect(tieLegs().map((leg) => leg.last)).toEqual([false, false])
    // The run lets go of it: nothing runs there in that frame; and nothing once the connector is taken away.
    tied = null
    frame()
    expect(tieLegs()).toHaveLength(0)
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    frame()
    expect(tieLegs()).toHaveLength(2)
    act(() => {
      root.render(<group />)
    })
    expect(tieLegs()).toHaveLength(0)
  })

  it('goes when the run lets go of it, on that frame', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    expect(parts().tie!.visible).toBe(true)
    expect(parts().head!.visible).toBe(true)
    tied = null
    frame()
    expect(parts().tie!.visible).toBe(false)
    expect(parts().mark!.visible).toBe(false)
    expect(parts().head!.visible).toBe(false)
  })

  it('ends in an arrowhead of its own ink whose point touches the bar, and its chevrons end where the arrowhead begins', () => {
    tied = { toward: 'to', travel: 0.25, end: 'bar', never: false }
    mount(true)
    const { tie, mark, head } = parts()
    const wide = tie!.material.linewidth
    // One piece of line 1.6 widths across and 1.2 along, running into the bar as the bar's own piece does…
    expect(head!.visible).toBe(true)
    expect(head!.material.linewidth).toBeCloseTo(TIE_HEAD.across * wide, 9)
    expect(head!.scale.x).toBeCloseTo(TIE_HEAD.along * wide, 9)
    expect(head!.position.x).toBe(100)
    expect(head!.position.z).toBeCloseTo(50 - (TIE_BAR.along + TIE_HEAD.along) * wide, 9)
    // …so its point is where the bar begins.
    expect(head!.position.z + head!.scale.x).toBeCloseTo(mark!.position.z, 9)
    expect(head!.quaternion.equals(mark!.quaternion)).toBe(true)
    // Cut to a triangle by the chevrons' own test: one dash that ends at the piece's end in the middle of the
    // line and a whole length further back at its rim; square at its back.
    expect(head!.material.dashed).toBe(true)
    expect(head!.material.dashSize).toBe(2)
    expect(head!.material.gapSize).toBe(2)
    expect(head!.material.dashOffset).toBe(1)
    expect(head!.material.uniforms.edgeChevron.value * (head!.material.linewidth / 2)).toBeCloseTo(1, 9)
    expect(head!.material.uniforms.edgeSquare.value).toBe(1)
    // In the tie's ink, where the tie lies: under the halo and the lines, hiding nothing.
    expect(onScreen(head!.material.color)).toEqual(hex(INK))
    expect(head!.renderOrder).toBe(TIE_ORDER)
    expect(head!.material.polygonOffsetUnits).toBe(tie!.material.polygonOffsetUnits)
    expect(head!.material.transparent).toBe(true)
    expect(head!.material.depthWrite).toBe(false)
    // The line of the tie stops where the arrowhead begins, its dashes with it: no chevron shows beside the point.
    const whole = 150
    const cut = (TIE_BAR.along + TIE_HEAD.along) * wide
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: expect.closeTo(50 - cut, 5), begins: 0, stops: expect.closeTo(whole - cut, 5) })
    // In the tone of a wait that never ends with the rest of the tie.
    tied = { ...tied, never: true }
    frame()
    expect(onScreen(head!.material.color)).toEqual(onScreen(mark!.material.color))
    expect(onScreen(head!.material.color)).not.toEqual(hex(INK))
    // A dot has no arrowhead, and the line runs under it to the tie's end as ever; so where the chain goes on.
    tied = { toward: 'to', travel: 0, end: 'dot', never: false }
    frame()
    expect(head!.visible).toBe(false)
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: 50, begins: 0, stops: whole })
    tied = { toward: 'to', travel: 0, end: null, never: false }
    frame()
    expect(head!.visible).toBe(false)
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: 50, begins: 0, stops: whole })
  })

  it('ends at the source the same way when what holds the work up is there, and is whole again when it is not', () => {
    tied = { toward: 'from', travel: 0, end: 'bar', never: false }
    mount(true)
    const { tie, mark, head } = parts()
    const wide = tie!.material.linewidth
    const cut = (TIE_BAR.along + TIE_HEAD.along) * wide
    // The arrowhead points west, at the connector's start, and the line begins where the arrowhead does.
    expect(head!.visible).toBe(true)
    expect(head!.position.x).toBeCloseTo(cut, 9)
    expect(head!.position.x - head!.scale.x).toBeCloseTo(mark!.position.x, 9)
    expect(new THREE.Vector3(1, 0, 0).applyQuaternion(head!.quaternion).x).toBeCloseTo(-1, 9)
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: expect.closeTo(cut, 5), east: 100, south: 50, begins: expect.closeTo(cut, 5), stops: 150 })
    // Turned round: every piece is back where the way has it, and the cut is at the other end.
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    frame()
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: expect.closeTo(50 - cut, 5), begins: 0, stops: expect.closeTo(150 - cut, 5) })
    tied = { toward: 'from', travel: 0, end: null, never: false }
    frame()
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: 50, begins: 0, stops: 150 })
  })

  it('does not draw a last leg that is too short for its mark and one whole chevron: the mark stands at the shape\'s edge', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    // Zoomed out to 40% the last leg, 50 units south, is 20 px: the mark alone takes 16 px of a tie of 10, and
    // a chevron beside it 13 more (17.5 px in the case that was reported).
    zoom(0.4)
    const { tie, mark, head } = parts()
    const pixel = worldPerPixel(state().camera, state().size.height, ANCHOR)
    const widePx = tie!.material.linewidth / pixel
    expect(widePx).toBeCloseTo(TIE_PX, 9)
    expect(tieEndRoom('bar', widePx)).toEqual({ along: expect.closeTo(16, 9), head: expect.closeTo(12, 9), least: expect.closeTo(29, 9) })
    expect(tieEndRoom('dot', widePx)).toEqual({ along: expect.closeTo(11, 9), head: expect.closeTo(11, 9), least: expect.closeTo(24, 9) })
    expect(TIE_CHEVRON * TIE_PX).toBeCloseTo(13, 9)
    // The line is its first leg alone, whole; the bar and the arrowhead stand at the end of the way all the same.
    expect(drawnOf(tie!)).toEqual({ pieces: 1, west: 0, east: 100, south: 0, begins: 0, stops: 100 })
    expect(mark!.visible).toBe(true)
    expect(head!.visible).toBe(true)
    expect(mark!.position.z + mark!.scale.x).toBeCloseTo(50, 9)
    // It is not in the list of legs: the leg before it is the last, and carries the room of the mark at the edge.
    const legs = tieLegs()
    expect(legs).toHaveLength(1)
    expect(Math.hypot(legs[0].bx - legs[0].ax, legs[0].by - legs[0].ay)).toBeCloseTo(40, 6)
    expect(legs[0].last).toBe(true)
    const room = legs[0].mark!
    expect(room.x + room.width / 2).toBeCloseTo(legs[0].bx, 6)
    expect(room.width).toBeCloseTo(widePx * TIE_BAR.across, 6)
    expect(room.y + room.height).toBeCloseTo(legs[0].by + 20, 6)
    expect(room.height).toBeCloseTo(16, 6)
    // The arrowhead stands there too: its middle line, 12 px from its back to its point against the bar, is what
    // a shape's readable name keeps off (the third check: "Cloud computers" stood on it).
    const point = legs[0].head!
    expect([point.x, point.width]).toEqual([expect.closeTo(legs[0].bx, 6), expect.closeTo(0, 6)])
    expect([point.y, point.height]).toEqual([expect.closeTo(room.y, 6), expect.closeTo(12, 6)])
    expect(tieHeads()).toEqual([point])
    // Long enough again, it is drawn as a leg up to its arrowhead.
    zoom(1)
    expect(tieLegs()).toHaveLength(2)
    expect(tieLegs()[0].head).toBeUndefined()
    expect(tieHeads()).toEqual([tieLegs()[1].head])
    const cut = (TIE_BAR.along + TIE_HEAD.along) * tie!.material.linewidth
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: expect.closeTo(50 - cut, 5), begins: 0, stops: expect.closeTo(150 - cut, 5) })
    // A dot needs less: 11 px and a chevron. At 40% the leg of 20 px is too short for that too; at 50% it is 25 px.
    tied = { toward: 'to', travel: 0, end: 'dot', never: false }
    zoom(0.4)
    expect(drawnOf(tie!).pieces).toBe(1)
    expect(tieLegs()).toHaveLength(1)
    zoom(0.5)
    expect(drawnOf(tie!)).toEqual({ pieces: 2, west: 0, east: 100, south: 50, begins: 0, stops: 150 })
    expect(tieLegs()).toHaveLength(2)
    // Where the chain goes on nothing ends here, and every leg is drawn however short.
    tied = { toward: 'to', travel: 0, end: null, never: false }
    zoom(0.1)
    expect(drawnOf(tie!).pieces).toBe(2)
    expect(tieLegs()).toHaveLength(2)
  })

  it('is nearer than the line of every connector while a line glows, and lies under them again when none does', () => {
    tied = { toward: 'to', travel: 0, end: 'bar', never: false }
    mount(true)
    const { tie, mark, head, halo, line } = parts()
    const other = {}
    expect(linesGlow()).toBe(false)
    // Some connector's line glows (its own or another's: EdgeMesh says so before any part is painted).
    noteLineGlows(other, true)
    expect(linesGlow()).toBe(true)
    frame()
    for (const part of [tie!, mark!, head!]) {
      // Past the lines and the arrowheads of all twelve depth slots, short of the labels; after every see-through line.
      expect(part.material.polygonOffsetUnits).toBe(TIE_NEAR_BIAS)
      expect(part.material.polygonOffsetUnits).toBeLessThan(line.material.polygonOffsetUnits)
      expect(part.material.polygonOffsetUnits).toBeLessThan(-2 * 12)
      expect(part.material.polygonOffsetUnits).toBeGreaterThan(-2 * 14)
      expect(part.renderOrder).toBe(TIE_NEAR_ORDER)
      expect(part.renderOrder).toBeGreaterThan(FADED_ORDER.line)
      expect(part.renderOrder).toBeLessThan(FADED_ORDER.plate)
      expect(part.renderOrder).toBeLessThan(NAME_ORDER)
      expect(part.material.depthWrite).toBe(false)
    }
    // Nothing glows any more: as ever, laid down before every halo, at a halo's depth.
    noteLineGlows(other, false)
    expect(linesGlow()).toBe(false)
    frame()
    for (const part of [tie!, mark!, head!]) {
      expect(part.material.polygonOffsetUnits).toBe(halo!.material.polygonOffsetUnits)
      expect(part.renderOrder).toBe(TIE_ORDER)
    }
  })
})

describe('the legs of a tie as its way is seen', () => {
  const way = (...points: number[]): Float64Array => Float64Array.from(points)

  it('makes one leg of pieces that follow on in one line, and a new one at every bend', () => {
    // Three pieces east, then two south: pairs of points, x then y.
    const seen = way(0, 0, 10, 0, 10, 0, 25, 0, 25, 0, 40, 0.2, 40, 0.2, 40, 30, 40, 30, 40, 60)
    const legs = legsOfWay('e', seen, 10, 5, 'to', null)
    expect(legs.map((leg) => [leg.ax, leg.ay, leg.bx, leg.by])).toEqual([
      [0, 0, 40, 0.2],
      [40, 0.2, 40, 60],
    ])
    expect(legs.every((leg) => leg.edge === 'e' && leg.half === 5 && !leg.last && leg.mark === null)).toBe(true)
  })

  it('leaves out a piece that is a point on the stage or of which an end is not seen; what runs on in one line past a point is one leg', () => {
    // East, an upright stretch seen from straight above, east again on another sheet (the same line on the stage); then one behind the camera.
    const seen = way(0, 0, 10, 0, 10, 0, 10, 0, 10, 0, 30, 0, 30, 0, Number.NaN, Number.NaN, 50, 50, 60, 50)
    const legs = legsOfWay('e', seen, 10, 5, 'to', 9.5)
    expect(legs.map((leg) => [leg.ax, leg.ay, leg.bx, leg.by])).toEqual([
      [0, 0, 30, 0],
      [50, 50, 60, 50],
    ])
    // The last one ends at the mark: a box that reaches 9.5 px from the end, either way.
    expect(legs.map((leg) => leg.last)).toEqual([false, true])
    expect(legs[1].mark).toEqual({ x: 50.5, y: 40.5, width: 19, height: 19 })
  })

  it('runs toward what holds the work up: against the way when that is at its start', () => {
    const seen = way(0, 0, 10, 0, 10, 0, 10, 20)
    const legs = legsOfWay('e', seen, 4, 5, 'from', 0)
    expect(legs.map((leg) => [leg.ax, leg.ay, leg.bx, leg.by])).toEqual([
      [10, 20, 10, 0],
      [10, 0, 0, 0],
    ])
    // A stub's chevron is the tie itself: the last leg, with no room of a mark.
    expect(legs[1].last).toBe(true)
    expect(legs[1].mark).toBeNull()
    expect(legsOfWay('e', way(), 0, 5, 'to', 0)).toEqual([])
  })

  it('gives the mark the room it takes of the last leg, and leaves a last leg out that is too short for it', () => {
    // East for 100, then north for 40: the mark is 16 px long before the tie's end and reaches 9.5 px to either side.
    const seen = way(0, 100, 100, 100, 100, 100, 100, 60)
    const room = { along: 16, least: 29 }
    const legs = legsOfWay('e', seen, 4, 5, 'to', 9.5, room)
    expect(legs.map((leg) => leg.last)).toEqual([false, true])
    expect(legs[1].mark).toEqual({ x: 90.5, y: 60, width: 19, height: 16 })
    expect(shortLastLeg(seen, 4, 'to', room.least)).toBe(0)
    // The same way with 20 px to the north: no leg; the leg before it is the last, with the mark's room at the edge.
    const short = way(0, 100, 60, 100, 60, 100, 100, 100, 100, 100, 100, 80)
    const cut = legsOfWay('e', short, 6, 5, 'to', 9.5, room)
    expect(cut.map((leg) => [leg.ax, leg.ay, leg.bx, leg.by, leg.last])).toEqual([[0, 100, 100, 100, true]])
    expect(cut[0].mark).toEqual({ x: 90.5, y: 80, width: 19, height: 16 })
    // Its one piece is not drawn: counted from the end the tie runs to.
    expect(shortLastLeg(short, 6, 'to', room.least)).toBe(1)
    // Toward the start of the way the first leg is the last: two pieces in one line, 100 px, long enough.
    expect(shortLastLeg(short, 6, 'from', room.least)).toBe(0)
    expect(shortLastLeg(short, 6, 'from', 101)).toBe(2)
    // A tie that is one short leg and nothing else: the stretch its mark stands on is its one leg.
    const lone = legsOfWay('e', way(0, 0, 20, 0), 2, 5, 'to', 9.5, room)
    expect(lone).toEqual([{ edge: 'e', ax: 4, ay: 0, bx: 20, by: 0, half: 5, last: true, mark: { x: 4, y: -9.5, width: 16, height: 19 } }])
    expect(shortLastLeg(way(0, 0, 20, 0), 2, 'to', room.least)).toBe(1)
    // Where the chain goes on, and for a stub, nothing is left out.
    expect(legsOfWay('e', short, 6, 5, 'to', null, room)).toHaveLength(2)
    expect(legsOfWay('e', short, 6, 5, 'to', 0, room)).toHaveLength(2)
    expect(shortLastLeg(way(), 0, 'to', room.least)).toBe(0)
  })

  it('says the middle line of the arrowhead on the leg that carries the mark: what a readable name keeps off', () => {
    // The mark is 16 px long, of which the first 12 are the arrowhead and the last 4 the bar.
    const room = { along: 16, head: 12, least: 29 }
    // East for 100, then north for 40: the arrowhead runs north from y 76 to its point at 64, the bar on to 60.
    const legs = legsOfWay('e', way(0, 100, 100, 100, 100, 100, 100, 60), 4, 5, 'to', 9.5, room)
    expect(legs[0].head).toBeUndefined()
    expect(legs[1].mark).toEqual({ x: 90.5, y: 60, width: 19, height: 16 })
    expect(legs[1].head).toEqual({ x: 100, y: 64, width: 0, height: 12 })
    // A last leg too short to be drawn: the arrowhead stands at the shape's edge all the same, along the way it
    // would have run (north), not along the leg that carries its room (east).
    const cut = legsOfWay('e', way(0, 100, 60, 100, 60, 100, 100, 100, 100, 100, 100, 80), 6, 5, 'to', 9.5, room)
    expect(cut).toHaveLength(1)
    expect(cut[0].head).toEqual({ x: 100, y: 84, width: 0, height: 12 })
    // Toward the start of the way: west along the first leg, the arrowhead from x 16 to its point at 4.
    const back = legsOfWay('e', way(0, 0, 60, 0, 60, 0, 60, 40), 4, 5, 'from', 9.5, room)
    expect(back[1].head).toEqual({ x: 4, y: 0, width: 12, height: 0 })
    // On a slant it is the box about that stretch: 12 px along (3, 4) / 5 from where the mark begins.
    const slant = legsOfWay('e', way(0, 0, 60, 80), 2, 5, 'to', 9.5, room)[0]
    expect([slant.head!.x, slant.head!.y, slant.head!.width, slant.head!.height]).toEqual([expect.closeTo(50.4, 9), expect.closeTo(67.2, 9), expect.closeTo(7.2, 9), expect.closeTo(9.6, 9)])
    // A tie that is one short leg and nothing else, and a dot (all of it is what points).
    expect(legsOfWay('e', way(0, 0, 20, 0), 2, 5, 'to', 9.5, room)[0].head).toEqual({ x: 4, y: 0, width: 12, height: 0 })
    expect(legsOfWay('e', way(0, 0, 60, 0), 2, 5, 'to', 5.5, { along: 11, head: 11, least: 24 })[0].head).toEqual({ x: 49, y: 0, width: 11, height: 0 })
    // Where the mark's parts are not told, where the chain goes on and for a stub: none.
    expect(legsOfWay('e', way(0, 0, 60, 0), 2, 5, 'to', 9.5, { along: 16, least: 29 })[0].head).toBeUndefined()
    expect(legsOfWay('e', way(0, 0, 60, 0), 2, 5, 'to', null, room)[0].head).toBeUndefined()
    expect(legsOfWay('e', way(0, 0, 60, 0), 2, 5, 'to', 0, room)[0].head).toBeUndefined()
  })

  it('lists the arrowheads of the ties that are drawn, the same list while nothing has moved', () => {
    const room = { along: 16, head: 12, least: 29 }
    const one = {}
    const two = {}
    const before = tieHeads().length
    noteTieLegs(one, legsOfWay('a', way(0, 0, 60, 0), 2, 5, 'to', 9.5, room))
    // A tie whose chain goes on along the next connector ends in nothing here.
    noteTieLegs(two, legsOfWay('b', way(0, 5, 60, 5), 2, 5, 'to', null, room))
    expect(tieHeads().slice(before)).toEqual([{ x: 44, y: 0, width: 12, height: 0 }])
    const list = tieHeads()
    noteTieLegs(one, legsOfWay('a', way(0, 0, 60, 0), 2, 5, 'to', 9.5, room))
    expect(tieHeads()).toBe(list)
    // The arrowhead alone moves (the tie turns round on the same way): the list is another.
    noteTieLegs(one, legsOfWay('a', way(0, 0, 60, 0), 2, 5, 'to', 9.5, { along: 16, head: 8, least: 29 }))
    expect(tieHeads()).not.toBe(list)
    expect(tieHeads().slice(before)).toEqual([{ x: 44, y: 0, width: 8, height: 0 }])
    noteTieLegs(one, null)
    noteTieLegs(two, null)
    expect(tieHeads()).toHaveLength(before)
  })

  it('keeps the legs of each line that is drawn, and lets go of them when the line says none', () => {
    const one = {}
    const two = {}
    const before = tieLegs().length
    noteTieLegs(one, legsOfWay('a', way(0, 0, 10, 0), 2, 5, 'to', null))
    noteTieLegs(two, legsOfWay('b', way(0, 5, 10, 5), 2, 5, 'to', null))
    expect(tieLegs().slice(before).map((leg) => leg.edge)).toEqual(['a', 'b'])
    const list = tieLegs()
    // Said again as it was: the same list.
    noteTieLegs(one, legsOfWay('a', way(0, 0, 10, 0), 2, 5, 'to', null))
    expect(tieLegs()).toBe(list)
    noteTieLegs(one, null)
    expect(tieLegs().slice(before).map((leg) => leg.edge)).toEqual(['b'])
    noteTieLegs(two, [])
    expect(tieLegs()).toHaveLength(before)
  })
})
