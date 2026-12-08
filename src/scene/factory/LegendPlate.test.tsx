// @vitest-environment jsdom
import { createRoot, extend } from '@react-three/fiber'
import type { ReconcilerRoot, RootState, RootStore } from '@react-three/fiber'
import { act } from 'react'
import * as THREE from 'three'
import type { WebGLRenderer } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The stage contract and the signs' count are tested where they live; here they say what the test tells them to.
const stage = vi.hoisted(() => ({
  waits: { any: false, causes: [] as string[], shown: null as string | null, says: null as string | null, seen: ['waits', 'holds', 'tie'] },
  fails: false,
  hidden: false,
  signs: null as { shown: number; of: number } | null,
  /** The run's time at the playhead, in seconds. */
  time: 0,
}))
// The scene's own "draw a frame": counted here, so that a test can say when the plate asked for one.
vi.mock('../bridge', async (original) => ({ ...(await original<typeof import('../bridge')>()), invalidate: vi.fn() }))
vi.mock('./waitSource', () => ({ signsShown: () => stage.signs }))
vi.mock('../../factory/stage', () => ({
  stageWaits: () => {
    if (stage.fails) throw new Error('no contract')
    return stage.waits
  },
  runHidden: () => stage.hidden,
}))
vi.mock('../../factory', async () => {
  const { create } = await import('zustand')
  return { lensReading: () => null, playhead: () => ({ time: stage.time, cursor: null }), useRun: create(() => ({ run: null as unknown, lensGroups: null })) }
})

import { useRun } from '../../factory'
import { createDocument } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { noteGraphicsRestored } from '../stageSurface'
import { stageFrame } from './frame'
import { LegendPlate } from './LegendPlate'
import { newPlateHold, plateHoldDrawn, plateHoldLeast } from './plateLayout'
import { setLegendCorner, textBoxesOf } from './stageText'

/**
 * The legend's plate with its block of what work waits for (ai-factory-toc.md, T2.5 and T2.7):
 * the real component in a react-three-fiber scene with no graphics card behind it, on a stage
 * contract that stands in and a canvas that notes every word it is asked to print. What is checked is when the
 * plate is drawn, what it says and where it stands; how it looks is checked in the app, and what the block's
 * painter does line by line in `legendWaits.test.ts`.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}

extend(THREE as unknown as Parameters<typeof extend>[0])

const SAYS = 'Reviewers sets the pace: 403 wait, closed until Mon 09:00.'
const SIGNS = ['waits (blocked)', 'holds work up (blocking)', 'waits for']
/** What the stage has shown of the run in these cases, where a case does not say otherwise: all three signs. */
const SEEN = ['waits', 'holds', 'tie']
/** One row of the legend's text, in pixels of the stage. */
const ROW = 17

let root: ReconcilerRoot<HTMLCanvasElement>
let store: RootStore
let time = 0
let printed: string[] = []

/** A 2D context that measures six pixels a letter, notes the words printed and takes every other call. */
function standIn(): CanvasRenderingContext2D {
  const own: Record<string, unknown> = {
    measureText: (text: string) => ({ width: text.length * 6, actualBoundingBoxAscent: 8 }),
    fillText: (text: string) => printed.push(text),
  }
  return new Proxy(own, {
    get: (target, name: string) => (name in target ? target[name] : () => {}),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D
}

function state(): RootState {
  return store.getState()
}

/** One frame as far as every `useFrame` goes: the plate is painted and placed before the drawing. */
function frame(): void {
  act(() => {
    time += 1 / 60
    state().advance(time)
  })
}

function plateMesh(): THREE.Mesh {
  const mesh = state().scene.children.find((object) => (object as THREE.Mesh).isMesh) as THREE.Mesh | undefined
  if (!mesh) throw new Error('the legend has no plate')
  return mesh
}

/** The drawing itself, as far as the plate takes part in it: the graphics card asks it just before it is drawn. */
function draw(): void {
  const mesh = plateMesh()
  if (mesh.visible) act(() => (mesh.onBeforeRender as unknown as () => void)())
}

function size(): { width: number; height: number } {
  const uniforms = (plateMesh().material as THREE.ShaderMaterial).uniforms as unknown as { size: { value: THREE.Vector2 } }
  return { width: uniforms.size.value.x, height: uniforms.size.value.y }
}

async function mount(): Promise<void> {
  act(() => useDoc.getState().setDocument(createDocument('legend')))
  act(() => {
    store = root.render(<LegendPlate />)
  })
  // The fonts are "loaded" at once, and the plate forgets what it painted before them.
  await act(async () => {
    await Promise.resolve()
  })
  frame()
  printed = []
}

/** What the plate prints when it is painted anew: as after the drawing context has come back. */
async function paintedAnew(): Promise<string[]> {
  await act(async () => {
    noteGraphicsRestored()
    await Promise.resolve()
  })
  printed = []
  frame()
  return printed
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

describe('the legend\'s plate with what work waits for', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    time = 0
    printed = []
    stage.waits = { any: true, causes: ['closed', 'full'], shown: null, says: SAYS, seen: SEEN }
    stage.fails = false
    stage.hidden = false
    stage.signs = null
    stage.time = 0
    const context = standIn()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as never)
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => Promise.resolve([]) } })
    // The glyphs are stroked from SVG paths; the stand-in takes them as they come.
    ;(globalThis as { Path2D?: unknown }).Path2D ??= class {}
    stageFrame.width = 800
    stageFrame.height = 600
    stageFrame.pixelRatio.value = 1
    setLegendCorner('bottomLeft')
    useUI.getState().setWaits(true)
    useUI.getState().setPresenting(true)
    useUI.getState().setExporting(false)
    useRun.setState({ run: { items: [] } as never, lensGroups: null })
    const canvas = document.createElement('canvas')
    root = createRoot(canvas)
    void root.configure(CONFIGURATION())
    vi.mocked(invalidate).mockClear()
  })

  afterEach(() => {
    act(() => root.unmount())
    useUI.getState().setPresenting(false)
    useUI.getState().setExporting(false)
    useRun.setState({ run: null, lensGroups: null })
    vi.restoreAllMocks()
    globalThis.IS_REACT_ACT_ENVIRONMENT = undefined
  })

  it('says the three signs, each cause on the stage and the sentence, at the bottom left, for an audience', async () => {
    await mount()
    expect(plateMesh().visible).toBe(true)
    const words = await paintedAnew()
    expect(words.slice(0, 5)).toEqual([...SIGNS, 'closed', 'every place taken'])
    // The sentence only the plate has: whole, last, and never left out.
    expect(words.slice(5).join(' ')).toBe(SAYS)
    const { width, height } = size()
    expect(height).toBeGreaterThan(5 * ROW)
    expect(textBoxesOf('legend')).toEqual([{ x: 16, y: 600 - 16 - height, width, height }])
  })

  it('is in a picture too, and not on the stage a person works on', async () => {
    useUI.getState().setPresenting(false)
    await mount()
    expect(plateMesh().visible).toBe(false)
    expect(textBoxesOf('legend')).toEqual([])
    act(() => useUI.getState().setExporting(true))
    frame()
    expect(plateMesh().visible).toBe(true)
    expect(await paintedAnew()).toEqual(expect.arrayContaining(SIGNS))
  })

  it('has no block with the signs turned off, in a picture taken without the run, and with no run', async () => {
    await mount()
    act(() => useUI.getState().setWaits(false))
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    act(() => useUI.getState().setWaits(true))
    expect(await paintedAnew()).toEqual(expect.arrayContaining(SIGNS))
    // `hideRun`: nothing of the run is in the picture, so nothing of its key either.
    stage.hidden = true
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    expect(textBoxesOf('legend')).toEqual([])
    stage.hidden = false
    act(() => useRun.setState({ run: null }))
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
  })

  it('has no block while the stage has shown no sign in this run, paints a sign from its first time on the stage, and has no line for the ring of a shape at work', async () => {
    stage.waits = { any: false, causes: [], shown: null, says: null, seen: [] }
    await mount()
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    stage.waits = { any: false, causes: [], shown: null, says: null, seen: ['work'] }
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    stage.waits = { any: true, causes: ['closed'], shown: null, says: SAYS, seen: ['holds', 'work'] }
    const words = await paintedAnew()
    expect(words.slice(0, 2)).toEqual(['holds work up (blocking)', 'closed'])
    expect(words.join(' ')).not.toMatch(/waits \(blocked\)|waits for|at work/)
    expect(plateMesh().visible).toBe(true)
  })

  it('keeps its first line while nothing stands still, once its signs have been on the stage; a contract that fails says that none has, and the plate has no block', async () => {
    stage.waits = { any: false, causes: [], shown: null, says: null, seen: SEEN }
    await mount()
    expect(await paintedAnew()).toEqual(SIGNS)
    const first = size().height
    stage.waits = { any: true, causes: ['closed'], shown: null, says: SAYS, seen: SEEN }
    stage.fails = true
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    expect(first).toBeGreaterThan(0)
  })

  it('says how many signs and how many ties are shown in one line, as the shell words it', async () => {
    stage.waits = { ...stage.waits, shown: '5 of 14 shown' }
    stage.signs = { shown: 24, of: 31 }
    await mount()
    const words = await paintedAnew()
    expect(words.slice(3, 6)).toEqual(['closed', 'every place taken', '24 of 31 signs · 5 of 14 ties shown'])
    expect(words.slice(6).join(' ')).toBe(SAYS)
    const both = size().height
    // The ties alone, the signs alone: the same one line; nothing left out: none.
    stage.signs = null
    expect(await paintedAnew()).toContain('5 of 14 ties shown')
    expect(size().height).toBe(both)
    stage.waits = { ...stage.waits, shown: null }
    stage.signs = { shown: 24, of: 31 }
    expect(await paintedAnew()).toContain('24 of 31 signs shown')
    expect(size().height).toBe(both)
    stage.signs = null
    expect((await paintedAnew()).some((word) => /shown/.test(word))).toBe(false)
    expect(size().height).toBe(both - ROW)
  })

  it('says the count of the very drawing: painted once more as it is drawn where the signs were counted otherwise', async () => {
    await mount()
    await paintedAnew()
    const before = size().height
    // The signs are laid out from the drawing's own camera, after every `useFrame`: this drawing shows 24 of 31.
    printed = []
    vi.mocked(invalidate).mockClear()
    stage.signs = { shown: 24, of: 31 }
    draw()
    expect(printed).toContain('24 of 31 signs shown')
    expect(printed.slice(-3).join(' ')).toContain('closed until Mon 09:00.')
    expect(size().height).toBe(before + ROW)
    // The caption stands above the plate as it is now, from the drawing that is asked for.
    expect(textBoxesOf('legend')[0].height).toBe(before + ROW)
    expect(invalidate).toHaveBeenCalled()
    // The same count in the next drawing: nothing is painted and no drawing is asked for.
    frame()
    printed = []
    vi.mocked(invalidate).mockClear()
    draw()
    expect(printed).toEqual([])
    expect(invalidate).not.toHaveBeenCalled()
    // All of them drawn again: the line goes in the drawing that finds it so.
    stage.signs = null
    draw()
    expect(printed.some((word) => /shown/.test(word))).toBe(false)
    expect(printed).toEqual(expect.arrayContaining(SIGNS))
    expect(size().height).toBe(before)
  })

  it('keeps its size through a clip of a run that plays: what has gone leaves its rows blank, and the plate does not jump', async () => {
    useUI.getState().setPresenting(false)
    await mount()
    const nothing = { any: false, causes: [], shown: null, says: null, seen: SEEN }
    const waiting = { any: true, causes: ['closed', 'full'], shown: null, says: SAYS, seen: SEEN }
    // A clip from 25 minutes in: signs are on the stage in its first drawing.
    stage.time = 1500
    act(() => useUI.getState().setExporting(true))
    frame()
    draw()
    const tall = size()
    // The run moves on and the signs go: the first line alone is said, in a plate as large as it was.
    stage.time = 1500.8
    stage.waits = nothing
    printed = []
    frame()
    draw()
    expect(printed).toEqual(SIGNS)
    expect(size()).toEqual(tall)
    expect(textBoxesOf('legend')).toEqual([{ x: 16, y: 600 - 16 - tall.height, width: tall.width, height: tall.height }])
    // They come back, one row more with them: it grows, and keeps that.
    stage.time = 1501.6
    stage.waits = { ...waiting, shown: '5 of 14 shown' }
    frame()
    draw()
    expect(size().height).toBe(tall.height + ROW)
    stage.time = 1502.4
    stage.waits = nothing
    frame()
    draw()
    expect(size().height).toBe(tall.height + ROW)
    // The capture ends; the next one begins with nothing kept: a clip from the run's start, where nothing waits yet.
    act(() => useUI.getState().setExporting(false))
    frame()
    stage.time = 0
    act(() => useUI.getState().setExporting(true))
    frame()
    draw()
    const first = size()
    expect(first.height).toBeLessThan(tall.height)
    stage.time = 0.8
    stage.waits = waiting
    frame()
    draw()
    expect(size().height).toBe(tall.height)
    expect(size().width).toBeGreaterThanOrEqual(first.width)
  })

  it('is as large as what it says in a single picture, in the pictures of a story\'s slides and for an audience', async () => {
    useUI.getState().setPresenting(false)
    await mount()
    const nothing = { any: false, causes: [], shown: null, says: null, seen: SEEN }
    // One picture: the run does not move while it is taken, and a second drawing of it says less (the count of
    // the very drawing): the plate is that drawing's.
    stage.time = 1500
    stage.signs = { shown: 24, of: 31 }
    act(() => useUI.getState().setExporting(true))
    frame()
    draw()
    const counted = size().height
    stage.signs = null
    draw()
    expect(size().height).toBe(counted - ROW)
    frame()
    draw()
    expect(size().height).toBe(counted - ROW)
    // The slides of a story are pictures of their own, each of a later moment: none keeps the size of the one before.
    setLegendCorner('topRight')
    const slide = size().height
    stage.time = 1600
    frame()
    draw()
    stage.time = 1700
    stage.waits = nothing
    frame()
    draw()
    expect(size().height).toBeLessThan(slide)
    setLegendCorner('bottomLeft')
    act(() => useUI.getState().setExporting(false))
    // For an audience, while the run rests, the plate follows the stage (a seek, a step): as large as what it says.
    act(() => useUI.getState().setPresenting(true))
    stage.waits = { any: true, causes: ['closed', 'full'], shown: null, says: SAYS, seen: SEEN }
    stage.time = 1800
    frame()
    draw()
    const before = size().height
    stage.time = 1900
    stage.waits = nothing
    frame()
    draw()
    expect(size().height).toBeLessThan(before)
  })

  it('keeps its size for an audience while the run plays, and is as large as what it says again when the run rests', async () => {
    const nothing = { any: false, causes: [], shown: null, says: null, seen: SEEN }
    const waiting = { any: true, causes: ['closed', 'full'], shown: null, says: SAYS, seen: SEEN }
    // Presenting, the run at its start and at rest: nothing waits yet, the first line alone.
    stage.waits = nothing
    await mount()
    frame()
    draw()
    const small = size()
    // P: the run plays. The first sign comes and the plate grows, once (as in a clip).
    act(() => useRun.setState({ playing: true } as never))
    stage.time = 0.5
    frame()
    draw()
    expect(size()).toEqual(small)
    stage.time = 1
    stage.waits = waiting
    frame()
    draw()
    const tall = size()
    expect(tall.height).toBeGreaterThan(small.height)
    // The signs go while it plays: the first line alone is said, in a plate as large as it was (T2.5: "the legend
    // does not change height while a run plays").
    stage.time = 1.5
    stage.waits = nothing
    printed = []
    frame()
    draw()
    expect(printed).toEqual(SIGNS)
    expect(size()).toEqual(tall)
    expect(textBoxesOf('legend')).toEqual([{ x: 16, y: 600 - 16 - tall.height, width: tall.width, height: tall.height }])
    stage.time = 2
    frame()
    draw()
    expect(size()).toEqual(tall)
    // P again: the run rests, and the plate is the picture of that moment: as large as what it says.
    act(() => useRun.setState({ playing: false } as never))
    frame()
    draw()
    expect(size()).toEqual(small)
    // Played on from there, it begins with nothing kept.
    act(() => useRun.setState({ playing: true } as never))
    stage.time = 2.5
    frame()
    draw()
    expect(size()).toEqual(small)
    act(() => useRun.setState({ playing: false } as never))
  })

  it('does not ask for drawing after drawing when the count will not settle', async () => {
    await mount()
    await paintedAnew()
    vi.mocked(invalidate).mockClear()
    let asked = 0
    for (let turn = 0; turn < 8; turn++) {
      stage.signs = { shown: 24 - (turn % 2), of: 31 }
      vi.mocked(invalidate).mockClear()
      draw()
      if (vi.mocked(invalidate).mock.calls.length > 0) asked++
    }
    // Every drawing says its own count; only the first few ask for another.
    expect(printed).toContain('23 of 31 signs shown')
    expect(asked).toBeLessThanOrEqual(3)
  })

  it('stands at the top right while the pictures of a story\'s slides are taken', async () => {
    setLegendCorner('topRight')
    await mount()
    await paintedAnew()
    const { width, height } = size()
    expect(textBoxesOf('legend')).toEqual([{ x: 800 - 16 - width, y: 16, width, height }])
    setLegendCorner('bottomLeft')
  })

  it('is in no corner of a movie\'s film, which has no interface, and at the bottom left again in the next picture', async () => {
    useUI.getState().setPresenting(false)
    useUI.getState().setExporting(true)
    setLegendCorner('none')
    await mount()
    expect(await paintedAnew()).toEqual([])
    expect(plateMesh().visible).toBe(false)
    expect(textBoxesOf('legend')).toEqual([])
    setLegendCorner('bottomLeft')
    expect(await paintedAnew()).toEqual(expect.arrayContaining(SIGNS))
    expect(plateMesh().visible).toBe(true)
  })
})

describe('what the legend\'s plate keeps of its size through one capture', () => {
  /** Plays a capture: at each drawing the run's time and the height the plate would have by what it says. */
  function heights(drawings: Array<[time: number, says: number]>): number[] {
    const hold = newPlateHold()
    const drawn: number[] = []
    for (const [at, says] of drawings) {
      const least = plateHoldLeast(hold, true, at)
      const height = Math.max(says, least?.height ?? 0)
      plateHoldDrawn(hold, { width: 240, height })
      drawn.push(height)
    }
    return drawn
  }

  it('grows once when the first sign comes and never shrinks while the run moves on', () => {
    expect(heights([[0, 80], [10, 80], [20, 131], [30, 97], [40, 80], [50, 131]])).toEqual([80, 80, 131, 131, 131, 131])
  })

  it('is as large as what it says in every drawing of a single picture: the run stands still', () => {
    expect(heights([[1500, 131], [1500, 97], [1500, 80]])).toEqual([131, 97, 80])
  })

  it('keeps its size where the run\'s time steps back inside a clip: a scenario in steps whose parts are told out of time order', () => {
    expect(heights([[0, 80], [100, 131], [200, 131], [150, 80], [160, 80], [300, 80]])).toEqual([80, 131, 131, 131, 131, 131])
  })

  it('begins again where the run is taken back to where the capture began, or before it', () => {
    // The stage's own moment first, then the clip from the run's start; and a second pass over the same clip.
    expect(heights([[16467, 131], [16467, 131], [0, 80], [10, 80], [20, 131], [30, 80], [0, 80], [10, 80], [20, 131]])).toEqual([131, 131, 80, 80, 131, 131, 80, 80, 131])
  })

  it('keeps nothing outside a capture, and begins the next with nothing kept', () => {
    const hold = newPlateHold()
    plateHoldLeast(hold, true, 0)
    plateHoldDrawn(hold, { width: 240, height: 131 })
    expect(plateHoldLeast(hold, true, 1)).toEqual({ width: 240, height: 131 })
    expect(plateHoldLeast(hold, false, 2)).toBeNull()
    expect(plateHoldLeast(hold, true, 3)).toBeNull()
    expect(plateHoldLeast(hold, true, 4)).toBeNull()
  })
})
