// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectorTextSize } from '../../model/textSize'
import type { Color, ShapeFont } from '../../model/types'
import { LABEL_FONTS, labelFont } from '../fonts'
import type { EdgeFade } from './fade'

/**
 * The label of a connector in the colour of its lens (docs/design/ai-factory-spec.md 6.2): the real component
 * in a react-three-fiber scene with no graphics card behind it. The two things that draw text stand in as
 * recorders: what is checked is what they are asked to draw, and how often. How it looks is checked against
 * the running app.
 */

/** What the two text renderers were handed: every painting of a system-font text, the glyphs' object, and the font file of each drawing of glyphs. */
const seen = vi.hoisted(() => ({
  fonts: [] as string[],
  painted: [] as Array<{ text: string; color: string }>,
  glyphs: { fillOpacity: 1, color: '', renderOrder: 0, writes: 0 },
}))

vi.mock('../nodes/systemText', () => ({
  SystemText: (props: { text: string; color: string }) => {
    seen.painted.push({ text: props.text, color: props.color })
    return null
  },
}))

vi.mock('@react-three/drei', async () => {
  const { useImperativeHandle } = await import('react')
  return {
    // The text renderer's object, as far as a label touches it: it reads `color` every time it draws.
    Text: ({ ref, color, font }: { ref?: React.Ref<unknown>; color: string; font: string }) => {
      seen.fonts.push(font)
      useImperativeHandle(ref, () => {
        let held = color
        return {
          fillOpacity: 1,
          renderOrder: 0,
          get color() {
            return held
          },
          set color(next: string) {
            held = next
            seen.glyphs.color = next
            seen.glyphs.writes++
          },
        }
      }, [color])
      return null
    },
  }
})

import { EdgeLabel } from './EdgeLabel'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const NIGHT = '#0f2440'
const INK = '#f5f7fb'
const READS = '#7fd6e8'
const WRITES = '#3d6dff'
const OWN_PLATE = '#ffe066'

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
/** What the lens gives the label this frame, as the connector hands it down (EdgeMesh.tsx). */
let tint: Color | null = null

function state(): RootState {
  return store.getState()
}

function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function mount(text: string, color: Color = INK, ownPlate?: Color, font?: ShapeFont, bare: { noPlate?: boolean; opacity?: number } = {}): void {
  const fade: EdgeFade = { layers: { source: 'l', target: 'l' }, opacity: bare.opacity ?? 1 }
  act(() => {
    store = root.render(
      <EdgeLabel
        text={text}
        at={{ x: 0, y: 0, z: 0 }}
        color={color}
        background={NIGHT}
        plate={ownPlate}
        noPlate={bare.noPlate}
        fontSize={connectorTextSize(undefined, {})}
        font={font}
        flat
        halfWidth={30}
        halfHeight={10}
        depthBias={-28}
        fade={fade}
        tint={() => tint}
        onMeasure={() => {}}
      />,
    )
  })
  state().scene.background = new THREE.Color(NIGHT)
  frame()
}

/** The plate behind the text: the one mesh the label itself draws. */
function plate(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  let found: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null
  state().scene.traverse((object) => {
    if ((object as THREE.Mesh).isMesh) found = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  })
  if (!found) throw new Error('the label has no plate')
  return found
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  time = 0
  tint = null
  seen.painted.length = 0
  seen.fonts.length = 0
  seen.glyphs.color = ''
  seen.glyphs.writes = 0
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
  globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
})

describe('a label the bundled font draws, in the colour of its lens', () => {
  it('is written in nothing while the lens has no colour for it: the text is React\'s', () => {
    mount('reads')
    for (let i = 0; i < 4; i++) frame()
    expect(seen.glyphs.writes).toBe(0)
    expect(seen.painted).toEqual([])
  })

  it('takes the colour on the frame the lens gives it, and its own back on the frame the lens lets go', () => {
    mount('reads')
    tint = READS
    frame()
    expect(seen.glyphs.color).toBe(READS)
    // Written when it changes, not on every frame.
    for (let i = 0; i < 4; i++) frame()
    expect(seen.glyphs.writes).toBe(1)
    tint = WRITES
    frame()
    expect(seen.glyphs.color).toBe(WRITES)
    tint = null
    frame()
    expect(seen.glyphs.color).toBe(INK)
    expect(seen.glyphs.writes).toBe(3)
  })

  it('leaves the plate behind the text the background\'s', () => {
    mount('reads')
    const before = plate().material.color.clone()
    tint = WRITES
    frame()
    expect(plate().material.color.equals(before)).toBe(true)
    expect(plate().material.color.equals(new THREE.Color(NIGHT))).toBe(true)
  })
})

describe('a label painted with the system\'s fonts, in the colour of its lens', () => {
  const ARROW = 'reads → store'

  it('is painted in the connector\'s own colour with no lens, once', () => {
    mount(ARROW)
    for (let i = 0; i < 4; i++) frame()
    expect(seen.painted).toEqual([{ text: ARROW, color: INK }])
  })

  it('is painted again once when the lens gives it a colour, not every frame, and once more when the lens lets go', () => {
    mount(ARROW)
    tint = READS
    frame()
    expect(seen.painted.at(-1)).toEqual({ text: ARROW, color: READS })
    expect(seen.painted).toHaveLength(2)
    for (let i = 0; i < 6; i++) frame()
    expect(seen.painted).toHaveLength(2)
    // The next lens: its colour, painted once.
    tint = WRITES
    frame()
    expect(seen.painted.at(-1)?.color).toBe(WRITES)
    expect(seen.painted).toHaveLength(3)
    tint = null
    frame()
    for (let i = 0; i < 3; i++) frame()
    expect(seen.painted.at(-1)?.color).toBe(INK)
    expect(seen.painted).toHaveLength(4)
  })
})

describe('a label on a plate of its own colour', () => {
  const shows = (colour: Color) => plate().material.visible && plate().material.color.equals(new THREE.Color(colour))

  it('keeps the plate in that colour under a lens and whatever colour is behind the scene', () => {
    mount('reads', INK, OWN_PLATE)
    expect(shows(OWN_PLATE)).toBe(true)
    tint = WRITES
    frame()
    expect(shows(OWN_PLATE)).toBe(true)
    state().scene.background = new THREE.Color('#ffffff')
    frame()
    expect(shows(OWN_PLATE)).toBe(true)
  })

  it('draws the plate where nothing is behind the scene, where a plate that follows the page is not drawn', () => {
    mount('reads')
    state().scene.background = null
    frame()
    expect(plate().material.visible).toBe(false)
    mount('reads', INK, OWN_PLATE)
    state().scene.background = null
    frame()
    expect(shows(OWN_PLATE)).toBe(true)
  })
})

describe('a label whose connector says that no plate is drawn', () => {
  /** How many meshes the label itself draws: its plate, or nothing. */
  function meshes(): number {
    let count = 0
    state().scene.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) count++
    })
    return count
  }
  const LETTERS = 'reads'
  const PAINTED = 'reads ' + String.fromCodePoint(0x2192) + ' store'

  it.each([
    ['at rest', () => {}],
    ['under a lens', () => void (tint = WRITES)],
    ['with another colour behind the scene', () => void (state().scene.background = new THREE.Color('#ffffff'))],
    ['with nothing behind the scene', () => void (state().scene.background = null)],
  ])('draws no plate %s, and its text as ever', (_, enter) => {
    for (const text of [LETTERS, PAINTED]) {
      mount(text)
      expect(meshes()).toBe(1)
      mount(text, INK, undefined, undefined, { noPlate: true })
      enter()
      for (let i = 0; i < 3; i++) frame()
      expect(meshes()).toBe(0)
    }
    expect(seen.fonts.length).toBeGreaterThan(0)
    expect(seen.painted.at(-1)?.text).toBe(PAINTED)
  })

  it('draws no plate while it fades, where a label with nothing said draws its plate see-through', () => {
    mount(LETTERS, INK, undefined, undefined, { opacity: 0.4 })
    expect([plate().material.transparent, plate().material.blendAlpha]).toEqual([true, 0.4])
    mount(LETTERS, INK, undefined, undefined, { noPlate: true, opacity: 0.4 })
    for (let i = 0; i < 3; i++) frame()
    expect(meshes()).toBe(0)
  })

  it('draws no plate though its connector also hands it a colour for one', () => {
    mount(LETTERS, INK, OWN_PLATE, undefined, { noPlate: true })
    expect(meshes()).toBe(0)
  })

  it('draws the plate again on the frame after the word is taken away', () => {
    mount(LETTERS, INK, undefined, undefined, { noPlate: true })
    expect(meshes()).toBe(0)
    mount(LETTERS)
    expect(plate().material.visible).toBe(true)
    expect(plate().material.color.equals(new THREE.Color(NIGHT))).toBe(true)
  })
})

describe('a label in the font that its connector says', () => {
  /** A letter that neither font of the app draws, and a sign that the monospace font alone draws. */
  const ALEF = String.fromCodePoint(0x05d0)
  const ARROW = String.fromCodePoint(0x2192)

  it('asks the text renderer for the regular file of the monospace font, and for the usual file where no font is said', () => {
    mount('reads', INK, undefined, 'mono')
    expect(new Set(seen.fonts)).toEqual(new Set([labelFont(false, false, 'mono')]))
    seen.fonts.length = 0
    mount('reads')
    expect(new Set(seen.fonts)).toEqual(new Set([LABEL_FONTS.regular]))
    expect(labelFont(false, false, 'mono')).not.toBe(LABEL_FONTS.regular)
  })

  it('is painted by the system where it holds a letter that the monospace font does not draw', () => {
    mount(`reads ${ALEF}`, INK, undefined, 'mono')
    expect(seen.painted.map((one) => one.text)).toContain(`reads ${ALEF}`)
    expect(seen.fonts).toEqual([])
  })

  it('is drawn in glyphs where the monospace font draws a sign that the usual font leaves to the system', () => {
    mount(`in ${ARROW} out`)
    expect(seen.fonts).toEqual([])
    expect(seen.painted.length).toBeGreaterThan(0)
    seen.painted.length = 0
    mount(`in ${ARROW} out`, INK, undefined, 'mono')
    expect(seen.painted).toEqual([])
    expect(new Set(seen.fonts)).toEqual(new Set([labelFont(false, false, 'mono')]))
  })
})
