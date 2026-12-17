// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The stage contract is tested where it lives; here every shape wears one line of numbers.
vi.mock('../../factory', async () => {
  const { create } = await import('zustand')
  return {
    runReader: () => null,
    stageScope: () => '',
    stationLook: () => ({ pulse: 0, emphasis: 1, now: null, badge: { text: '2 at once, 20 min', tone: 'plain' }, tint: null, mark: null }),
    useRun: create(() => ({ alone: true, advice: null, time: 0, followCase: null })),
  }
})

import { createDocument, createNode } from '../../model/defaults'
import { FIXTURE_MOVED, FIXTURE_PHASES, phasesFixture, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { captionBlock } from '../nodes/labelLayout'
import { setNameStep } from '../nodes/nameStep'
import { hold, moved } from '../stage/testing/laterPlace'
import { BADGE_UNDER } from './badgeRules'
import { stageFrame } from './frame'
import type { Box } from './plateLayout'
import { StationBadges } from './StationBadges'
import { textBoxesOf } from './stageText'

/**
 * The line of numbers under a shape as the stage lays it out (docs/design/ai-factory-spec.md 6.2): the real
 * component in a react-three-fiber scene with no graphics card behind it, on a stage contract that stands in.
 * What is checked is where the line hangs against its shape's name; which lines give way is checked in
 * `badgeRules.test.ts`, and how a line looks in the app.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

/** The look's window and zoom: "Review becomes the bottleneck" as it opens in Build at 1920 x 1080. */
const STAGE = { width: 1920, height: 1080 }
const ZOOM = 0.78

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let drawing = 0

/** One shape with its name under it, in the middle of the stage. */
function diagram(): ArchDocument {
  const doc = createDocument('lines')
  doc.nodes.reviewers = createNode({ id: 'reviewers', kind: 'person', label: 'Reviewers', x: 0, z: 0, layerId: doc.layers[0].id })
  return doc
}

function state(): RootState {
  return store.getState()
}

/** A 2D context that measures six pixels a letter, hands out empty pixels and takes every other call. */
function standIn(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 6, actualBoundingBoxAscent: 8 }),
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  }
  return new Proxy(own, {
    get: (target, name: string) => (name in target ? target[name] : () => {}),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D
}

/** One frame and its drawing: every `useFrame`, then the lines are laid out as the graphics card asks for the first of them. */
function draw(): Box[] {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
  const first = state().scene.getObjectByName('badges:first') as THREE.Mesh | undefined
  if (!first) throw new Error('the lines have no first mesh')
  const renderer = { info: { render: { frame: ++drawing } } } as unknown as WebGLRenderer
  if (first.visible) (first.onBeforeRender as unknown as (renderer: WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) => void)(renderer, state().scene, state().camera)
  return [...textBoxesOf('badges')]
}

describe('the line of numbers under a shape', () => {
  beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    const context = standIn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never)
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } })
    ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
    stageFrame.width = STAGE.width
    stageFrame.height = STAGE.height
    stageFrame.pixelRatio.value = 1
    useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', hoveredNodeId: null, selection: { nodeIds: [], edgeIds: [] }, presenting: false, exporting: false, diagramTransition: null })
    useDoc.getState().setDocument(diagram())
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
    root = createRoot(document.createElement('canvas'))
    // Straight from above, north up, a unit of the drawing 0.78 px wide.
    void root.configure({ gl: renderer, frameloop: 'never', dpr: 1, size: { ...STAGE, top: 0, left: 0 }, orthographic: true, camera: { position: [0, 500, 0], up: [0, 0, -1], zoom: ZOOM } })
    act(() => {
      store = root.render(<StationBadges />)
    })
    // The fonts are "loaded" at once, and every plate forgets what it painted before them.
    await act(async () => {
      await Promise.resolve()
    })
    act(() => {
      state().camera.lookAt(0, 0, 0)
      state().camera.updateMatrixWorld(true)
    })
  })

  afterEach(() => {
    hold(null)
    setNameStep('reviewers', 0)
    act(() => root.unmount())
    vi.restoreAllMocks()
    stageFrame.width = 1
    stageFrame.height = 1
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('hangs under the name where the name rests: its top 6 px under the last row of the name', () => {
    const node = useDoc.getState().doc.nodes.reviewers
    const name = captionBlock(node)!
    const [line] = draw()
    expect(line.y).toBe(Math.round(STAGE.height / 2 + (node.size.depth / 2 + name.gap + name.depth) * ZOOM + BADGE_UNDER))
  })

  it('hangs under the name where the name is: 12 px lower once the name of a lit shape has stepped 12 px out of its ring’s way, and back up when the name is back', () => {
    const [rest] = draw()
    // The look's own numbers: the letters went from rows 444..452 to 456..464 and the line stayed at 466..475.
    setNameStep('reviewers', 12 / ZOOM)
    const [out] = draw()
    expect(out.y - rest.y).toBe(12)
    expect(out.x).toBe(rest.x)
    expect({ width: out.width, height: out.height }).toEqual({ width: rest.width, height: rest.height })
    // Half way there, as the ring comes.
    setNameStep('reviewers', 6 / ZOOM)
    expect(draw()[0].y - rest.y).toBe(6)
    setNameStep('reviewers', 0)
    expect(draw()[0]).toEqual(rest)
  })

  describe('under a phase from which on a shape stands in another place', () => {
    /** The lines of that drawing with that phase shown, as the stage lays them out. */
    function linesOf(doc: ArchDocument, phase: ID | null): Box[] {
      act(() => {
        useDoc.getState().setDocument(doc)
        hold(phase)
      })
      return draw()
    }
    const inFile = (): ArchDocument => moved(FIXTURE_MOVED.shape, FIXTURE_MOVED.later[0].position, null)

    it('the line of that shape hangs where the shape is drawn, as under the drawing whose file has the shape there', () => {
      const drawn = linesOf(phasesFixtureMoved(), FIXTURE_PHASES.pilot)
      expect(drawn).toEqual(linesOf(inFile(), FIXTURE_PHASES.pilot))
      expect(drawn).not.toEqual(linesOf(phasesFixture(), FIXTURE_PHASES.pilot))
    })

    it.each([
      ['no phase', null],
      ['the first phase', FIXTURE_PHASES.today],
    ])('with %s shown it hangs where the file has the shape', (_, phase) => {
      expect(linesOf(phasesFixtureMoved(), phase)).toEqual(linesOf(phasesFixture(), phase))
    })
  })
})
