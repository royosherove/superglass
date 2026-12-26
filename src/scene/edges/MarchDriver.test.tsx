// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOTS_UP_TO } from '../../hoverFlow/large'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { switchMotionHeld } from '../../store/motionHeld'
import { useUI } from '../../store/uiStore'
import { SLOW_FRAME_MS } from '../miniature/measures'
import { marchedMs, marchStepIn, marchSteps, someLineTravels } from './march'
import { MarchDriver } from './MarchDriver'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'

/**
 * The driver of the march: when it asks the stage for a frame, and that it asks for none while the lines stand.
 * Its steps on a made stage with a clock and a timer of the row's own; the component on a stage of
 * react-three-fiber with no graphics card behind it, whose asked frames are counted.
 */

/** A stage, a clock and a timer of the row's own. */
function made(moves: boolean) {
  const stage = { moves, asked: 0, at: 1000, timers: new Map<number, { run: () => void; ms: number }>(), made: 0 }
  const steps = marchSteps({
    invalidate: () => void stage.asked++,
    moves: () => stage.moves,
    now: () => stage.at,
    setTimer: (run, ms) => {
      stage.timers.set(++stage.made, { run, ms })
      return stage.made
    },
    clearTimer: (timer) => void stage.timers.delete(timer),
  })
  return {
    stage,
    steps,
    /** One frame of the stage that takes `took` milliseconds. */
    frame(took = 4) {
      steps.began()
      steps.frame()
      stage.at += took
      steps.ended()
    },
    /** The time of the one timer comes. */
    due() {
      const [[timer, { run, ms }]] = [...stage.timers]
      stage.timers.delete(timer)
      stage.at += ms
      run()
    },
  }
}

describe('the steps of the march', () => {
  it('asks no frame and runs no timer over a hundred turns while the lines stand', () => {
    const { stage, steps, frame } = made(false)
    const before = marchedMs()
    for (let turn = 0; turn < 100; turn++) {
      steps.heard()
      frame()
    }
    expect([stage.asked, stage.timers.size, stage.made, marchedMs() - before]).toEqual([0, 0, 0, 0])
  })

  it('asks one frame a step by one timer, at the pace of the small model', () => {
    const { stage, steps, frame, due } = made(true)
    const before = marchedMs()
    steps.heard()
    expect(stage.asked).toBe(1)
    for (let step = 1; step <= 100; step++) {
      frame(4)
      expect([...stage.timers.values()].map((timer) => timer.ms)).toEqual([marchStepIn(4)])
      due()
      expect(stage.asked).toBe(1 + step)
    }
    // The first step travels nothing; each later one what passed since the step before it.
    expect(marchedMs() - before).toBe(99 * (4 + marchStepIn(4)))
  })

  it('never has two timers alive, and asks nothing while one is', () => {
    const { stage, steps, frame } = made(true)
    frame()
    frame()
    steps.heard()
    expect([stage.timers.size, stage.asked]).toEqual([1, 0])
  })

  it('asks a frame once however often it hears before the frame is drawn', () => {
    const { stage, steps, frame } = made(true)
    steps.heard()
    steps.heard()
    expect(stage.asked).toBe(1)
    stage.moves = false
    frame()
    stage.moves = true
    steps.heard()
    steps.heard()
    expect(stage.asked).toBe(2)
  })

  it('takes no step while the lines stand, and travels on from where they stood', () => {
    const { stage, steps, frame } = made(true)
    frame(20)
    frame(20)
    const stood = marchedMs()
    stage.moves = false
    frame(60_000)
    expect([marchedMs(), stage.timers.size, stage.asked]).toEqual([stood, 0, 0])
    stage.moves = true
    steps.heard()
    expect(stage.asked).toBe(1)
    frame(20)
    expect(marchedMs()).toBe(stood)
    frame(20)
    expect(marchedMs()).toBe(stood + 20)
  })

  it('travels a slow frame at the most for a step that comes late', () => {
    const { frame } = made(true)
    frame(20)
    const before = marchedMs()
    frame(60_000)
    frame(20)
    expect(marchedMs() - before).toBe(20 + SLOW_FRAME_MS)
  })

  it('asks one frame where what held the lines ended while a frame was drawn', () => {
    const { stage, steps } = made(false)
    steps.began()
    steps.frame()
    stage.moves = true
    steps.ended()
    expect([stage.asked, stage.timers.size]).toEqual([1, 0])
  })

  it('leaves no timer when the driver goes', () => {
    const { stage, steps, frame } = made(true)
    frame()
    steps.end()
    expect(stage.timers.size).toBe(0)
  })
})

/** Two shapes on one layer and the connector between them, its style as `given` changes it, among `more` plain connectors. */
function drawing(given: Partial<EdgeStyle>, more = 0): ArchDocument {
  const doc = createDocument('pair')
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
  const edge = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.ab = { ...edge, style: { ...edge.style, ...given } }
  for (let i = 0; i < more; i++) doc.edges[`more${i}`] = createEdge({ id: `more${i}`, source: 'a', target: 'b' })
  return doc
}

const MARCHES = { dash: 'dashed', animate: 'march' } as const
const NONE: ReadonlySet<string> = new Set()

describe('whether a connector that is drawn travels', () => {
  it.each([
    [{ dash: 'dashed', animate: 'march' }, true],
    [{ dash: 'dotted', animate: 'march' }, true],
    [{ dash: 'solid', animate: 'march' }, false],
    [{ dash: 'dashed', animate: 'pulse' }, false],
    [{ dash: 'dashed' }, false],
  ] as const)('%j: %s', (given, travels) => {
    expect(someLineTravels(drawing(given), NONE)).toBe(travels)
  })

  it('does not count a connector on a layer whose eye is closed', () => {
    const doc = drawing(MARCHES)
    doc.layers[0].visible = false
    expect(someLineTravels(doc, NONE)).toBe(false)
  })

  it('counts a connector of which one end is shown, and not where a way of looking took that layer away too', () => {
    const doc = drawing(MARCHES)
    const other = createLayer('Other', 1)
    doc.layers.push({ ...other, visible: false })
    doc.nodes.b.layerId = other.id
    expect(someLineTravels(doc, NONE)).toBe(true)
    expect(someLineTravels(doc, new Set([doc.layers[0].id]))).toBe(false)
  })
})

describe('the driver on the stage', () => {
  let stage: MadeStage
  let timers: Map<number, () => void>

  /** The drawing is open and the driver mounted on a stage whose frames are asked for. */
  function open(doc: ArchDocument): void {
    act(() => useDoc.getState().setDocument(doc))
    stage = madeStage('demand')
    stage.draw(<MarchDriver />)
  }

  beforeEach(() => {
    useUI.setState({ appMode: 'basic', exporting: false })
    timers = new Map()
    let made = 0
    // The clock of these rows stands still: no frame of a loaded machine is a slow step.
    vi.spyOn(performance, 'now').mockReturnValue(1000)
    vi.spyOn(window, 'setTimeout').mockImplementation(((run: () => void) => {
      timers.set(++made, run)
      return made
    }) as unknown as typeof window.setTimeout)
    vi.spyOn(window, 'clearTimeout').mockImplementation((timer) => void timers.delete(timer as number))
  })

  afterEach(() => {
    stage.end()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    useSim.setState({ playing: false })
    useUI.setState({ appMode: 'factory' })
  })

  it('asks no frame and runs no timer over a hundred turns where no connector says the word', () => {
    open(drawing({ dash: 'dashed' }))
    for (let turn = 0; turn < 100; turn++) {
      act(() => useDoc.getState().setDocument(drawing({ dash: 'dashed' })))
      stage.frame()
    }
    expect([stage.asked(), timers.size]).toEqual([0, 0])
  })

  it.each([
    ['a solid line that says the word', drawing({ dash: 'solid', animate: 'march' })],
    ['a dashed line with no glow that says pulse', drawing({ dash: 'dashed', animate: 'pulse' })],
    ['the word on a line among more connectors than the dots move on', drawing(MARCHES, DOTS_UP_TO)],
  ])('asks no frame and runs no timer for %s', (_, doc) => {
    open(doc)
    for (let turn = 0; turn < 20; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([0, 0])
  })

  it('asks one frame a step where a dashed line says the word, and leaves the drawing the same object', () => {
    const doc = drawing(MARCHES)
    open(doc)
    const held = useDoc.getState().doc
    const before = marchedMs()
    expect(stage.asked()).toBe(1)
    for (let step = 1; step <= 100; step++) {
      stage.frame()
      expect(timers.size).toBe(1)
      const [[timer, run]] = [...timers]
      timers.delete(timer)
      run()
      expect(stage.asked()).toBe(1 + step)
    }
    expect(useDoc.getState().doc).toBe(held)
    expect(marchedMs()).toBeGreaterThanOrEqual(before)
  })

  it('asks no frame and runs no timer on a page opened with no interface, and asks its address once, at the mount', () => {
    window.history.replaceState(null, '', '/?ui=0')
    const asked = vi.spyOn(URLSearchParams.prototype, 'get')
    const ofTheInterface = () => asked.mock.calls.filter(([name]) => name === 'ui').length
    try {
      open(drawing(MARCHES))
      expect(ofTheInterface()).toBe(1)
      const before = marchedMs()
      for (let turn = 0; turn < 100; turn++) {
        act(() => useDoc.getState().setDocument(drawing(MARCHES)))
        stage.frame()
      }
      expect([stage.asked(), timers.size, marchedMs() - before, ofTheInterface()]).toEqual([0, 0, 0, 1])
    } finally {
      window.history.replaceState(null, '', '/')
    }
  })

  it('leaves no timer when the last line that says the word goes', () => {
    open(drawing(MARCHES))
    stage.frame()
    expect(timers.size).toBe(1)
    act(() => useDoc.getState().setDocument(drawing({ dash: 'dashed' })))
    expect(timers.size).toBe(0)
  })

  /** What holds the lines of the open drawing, by something that the driver hears, and what ends it with nothing pressed. */
  const HELD: Record<string, () => () => void> = {
    'Play stops': () => {
      useSim.setState({ playing: true })
      return () => useSim.setState({ playing: false })
    },
    'the person starts what they stopped': () => {
      switchMotionHeld()
      return () => void switchMotionHeld()
    },
    'the tab shows again': () => {
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      document.dispatchEvent(new Event('visibilitychange'))
      return () => {
        hidden.mockReturnValue(false)
        document.dispatchEvent(new Event('visibilitychange'))
      }
    },
    'the system no longer asks for less motion': () => {
      const asked = { matches: true, hears: new Set<() => void>() }
      vi.stubGlobal('matchMedia', () => ({
        get matches() {
          return asked.matches
        },
        addEventListener: (_: string, reader: () => void) => void asked.hears.add(reader),
        removeEventListener: (_: string, reader: () => void) => void asked.hears.delete(reader),
      }))
      return () => {
        asked.matches = false
        for (const reader of asked.hears) reader()
      }
    },
    'the connector that made the drawing large goes': () => {
      useDoc.getState().setDocument(drawing(MARCHES, DOTS_UP_TO))
      return () => useDoc.getState().setDocument(drawing(MARCHES, DOTS_UP_TO - 1))
    },
  }

  it.each(Object.keys(HELD))('asks one frame when %s', (name) => {
    let end = () => {}
    // Less motion is heard from the system's answer, which the driver asks for when it is mounted.
    if (name.includes('less motion')) end = HELD[name]()
    open(drawing(MARCHES))
    if (!name.includes('less motion')) act(() => void (end = HELD[name]()))
    for (let turn = 0; turn < 5; turn++) stage.frame()
    const before = stage.asked()
    expect(timers.size).toBe(0)
    for (let turn = 0; turn < 5; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([before, 0])
    act(end)
    expect(stage.asked()).toBe(before + 1)
    stage.frame()
    expect(timers.size).toBe(1)
  })
})

describe('who mounts the driver', () => {
  it('is the stage of the app alone', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    const imports = files.filter((file) => /from '[^']*\/MarchDriver'/.test(readFileSync(join(src, file), 'utf8')))
    expect(imports.map((file) => file.split('\\').join('/'))).toEqual(['scene/SceneCanvas.tsx'])
  })
})
