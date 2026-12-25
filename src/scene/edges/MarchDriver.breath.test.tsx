// @vitest-environment jsdom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { DOTS_UP_TO } from '../../hoverFlow/large'
import { HALOS_MOST } from '../../look/glow'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, EdgeStyle } from '../../model/types'
import { useSim } from '../../sim/simStore'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { haloWearersNow } from '../look/wearers'
import { marchedMs, marchStands, someHaloBreathes, someLineTravels } from './march'
import { MarchDriver } from './MarchDriver'
import { madeStage } from './marchTestkit'
import type { MadeStage } from './marchTestkit'

/**
 * The driver of the march where the glow of a connector breathes: it asks the stage for frames while a connector
 * that is drawn whole wears a halo that breathes, and for none where no such halo is worn. The component on a
 * stage with no graphics card behind it, whose asked frames are counted; no line is mounted.
 */

/** How often the wearers of the halos were chosen. */
const chosen = vi.hoisted(() => ({ times: 0 }))

vi.mock('../../look/glow', async (original) => {
  const real = await original<typeof import('../../look/glow')>()
  return {
    ...real,
    haloWearers: (...given: Parameters<typeof real.haloWearers>) => {
      chosen.times++
      return real.haloWearers(...given)
    },
  }
})

const NIGHT = '#0f2440'
const DAY = '#f3f5f9'
const INK = '#f5f7fb'
const DARK = '#1b2430'
const PULSES = { glow: 0.7, animate: 'pulse', color: INK } as const
const NONE: ReadonlySet<string> = new Set()

/** Two shapes on one layer of a dark canvas and the connector between them, its style as `given` changes it, among `more` connectors of the style `others`. */
function drawing(given: Partial<EdgeStyle>, more = 0, others: Partial<EdgeStyle> = {}): ArchDocument {
  const doc = createDocument('pair')
  doc.settings.background = NIGHT
  const layer = doc.layers[0].id
  doc.nodes.a = createNode({ id: 'a', x: 0, z: 0, layerId: layer })
  doc.nodes.b = createNode({ id: 'b', x: 600, z: 0, layerId: layer })
  const edge = createEdge({ id: 'ab', source: 'a', target: 'b' })
  for (let i = 0; i < more; i++) doc.edges[`more${i}`] = { ...edge, id: `more${i}`, style: { ...edge.style, ...others } }
  doc.edges.ab = { ...edge, style: { ...edge.style, ...given } }
  return doc
}

/** The drawing with as many glowing shapes more as a drawing shows halos. */
function amongGlowingShapes(doc: ArchDocument): { doc: ArchDocument; shapes: string[] } {
  const shapes = Array.from({ length: HALOS_MOST }, (_, at) => createNode({ id: `lamp${at}`, x: 0, z: 400 * (at + 1), layerId: doc.layers[0].id, style: { glow: 0.8 } }))
  return { doc: { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(shapes.map((node) => [node.id, node])) } }, shapes: shapes.map((node) => node.id) }
}

/** A Sankey of two bands, the first of which glows and says the word. */
function band(): ArchDocument {
  const doc = applyOps({ ...createDocument('Canal'), settings: { ...createDocument('Canal').settings, background: NIGHT } }, [{ op: 'setSankey', links: [{ from: 'Lock', to: 'Basin', value: 4 }, { from: 'Basin', to: 'Mill', value: 3 }] }]).doc
  const [first] = Object.keys(doc.edges)
  return { ...doc, edges: { ...doc.edges, [first]: { ...doc.edges[first], style: { ...doc.edges[first].style, ...PULSES } } } }
}

const STANDS: Record<string, () => ArchDocument> = {
  'has no glow': () => drawing({ animate: 'pulse', color: INK }),
  'has a glow of 0': () => drawing({ ...PULSES, glow: 0 }),
  'says the word with a capital': () => drawing({ ...PULSES, animate: 'Pulse' }),
  'is on a layer whose eye is closed': () => {
    const doc = drawing(PULSES)
    doc.layers[0].visible = false
    return doc
  },
  'has one end shown': () => {
    const doc = drawing(PULSES)
    const other = createLayer('Other', 1)
    doc.layers.push({ ...other, visible: false })
    doc.nodes.b.layerId = other.id
    return doc
  },
  'is a band of a Sankey': band,
  'is in dark ink with no hue on a light canvas': () => {
    const doc = drawing({ ...PULSES, color: DARK })
    doc.settings.background = DAY
    return doc
  },
  [`comes after ${HALOS_MOST} glowing connectors that say no word`]: () => {
    const doc = drawing(PULSES, HALOS_MOST, { glow: 0.7, color: INK })
    return doc
  },
}

describe('whether a connector that is drawn wears a halo that breathes', () => {
  const worn = (doc: ArchDocument) => {
    act(() => useDoc.getState().setDocument(doc))
    return haloWearersNow().connectors
  }

  it('does where a glowing connector says the word, and such a line does not travel', () => {
    const doc = drawing({ ...PULSES, dash: 'dashed' })
    expect([someHaloBreathes(doc, NONE, worn(doc)), someLineTravels(doc, NONE)]).toEqual([true, false])
  })

  it.each(Object.keys(STANDS))('does not where the connector %s', (name) => {
    const doc = STANDS[name]()
    expect(someHaloBreathes(doc, NONE, worn(doc))).toBe(false)
  })

  it('does not where a way of looking took the layer of one of its shapes away, or of both', () => {
    const doc = drawing(PULSES)
    const other = createLayer('Other', 1)
    doc.layers.push(other)
    doc.nodes.b.layerId = other.id
    const wearers = worn(doc)
    expect(someHaloBreathes(doc, NONE, wearers)).toBe(true)
    expect(someHaloBreathes(doc, new Set([other.id]), wearers)).toBe(false)
    expect(someHaloBreathes(doc, new Set([doc.layers[0].id, other.id]), wearers)).toBe(false)
  })

  it('does not for a line that marches, whatever it wears', () => {
    const doc = drawing({ glow: 0.7, color: INK, dash: 'dashed', animate: 'march' })
    expect([someHaloBreathes(doc, NONE, worn(doc)), someLineTravels(doc, NONE)]).toEqual([false, true])
  })
})

describe('the driver on the stage where a glow breathes', () => {
  let stage: MadeStage
  let timers: Map<number, () => void>

  /** The drawing is open and the driver mounted on a stage whose frames are asked for. */
  function open(doc: ArchDocument): void {
    act(() => useDoc.getState().setDocument(doc))
    stage = madeStage('demand')
    stage.draw(<MarchDriver />)
  }

  /** The time of the one timer comes. */
  function due(): void {
    const [[timer, run]] = [...timers]
    timers.delete(timer)
    run()
  }

  const select = (nodeIds: string[], edgeIds: string[]) => act(() => useUI.setState({ selection: { nodeIds, edgeIds } }))

  beforeEach(() => {
    useUI.setState({ appMode: 'basic', exporting: false, selection: { nodeIds: [], edgeIds: [] } })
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
    useUI.setState({ appMode: 'factory', selection: { nodeIds: [], edgeIds: [] } })
  })

  it('asks one frame a step by one timer where one glowing connector says the word, and leaves the drawing the same object', () => {
    open(drawing(PULSES))
    const held = useDoc.getState().doc
    expect(stage.asked()).toBe(1)
    for (let step = 1; step <= 100; step++) {
      stage.frame()
      expect(timers.size).toBe(1)
      due()
      expect(stage.asked()).toBe(1 + step)
    }
    expect(useDoc.getState().doc).toBe(held)
  })

  it.each(Object.keys(STANDS))('asks no frame and runs no timer over a hundred turns where the connector %s', (name) => {
    open(STANDS[name]())
    const before = marchedMs()
    for (let turn = 0; turn < 100; turn++) {
      act(() => useDoc.getState().setDocument(STANDS[name]()))
      stage.frame()
    }
    expect([stage.asked(), timers.size, marchedMs() - before]).toEqual([0, 0, 0])
  })

  it('asks no frame while as many selected shapes as the bound allows glow before the connector, and one when they are let go', () => {
    const { doc, shapes } = amongGlowingShapes(drawing(PULSES))
    act(() => useUI.setState({ selection: { nodeIds: shapes, edgeIds: [] } }))
    open(doc)
    for (let turn = 0; turn < 100; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([0, 0])
    select([], [])
    expect(stage.asked()).toBe(1)
    stage.frame()
    expect(timers.size).toBe(1)
  })

  it('begins when a glowing connector past the bound is selected, and leaves no timer when it is let go', () => {
    open(STANDS[`comes after ${HALOS_MOST} glowing connectors that say no word`]())
    for (let turn = 0; turn < 20; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([0, 0])
    select([], ['ab'])
    expect(stage.asked()).toBe(1)
    stage.frame()
    expect(timers.size).toBe(1)
    select([], [])
    expect(timers.size).toBe(0)
    const asked = stage.asked()
    for (let turn = 0; turn < 20; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([asked, 0])
  })

  it('leaves no timer when the last line that breathes goes', () => {
    open(drawing(PULSES))
    stage.frame()
    expect(timers.size).toBe(1)
    act(() => useDoc.getState().setDocument(drawing({ ...PULSES, glow: undefined })))
    expect(timers.size).toBe(0)
  })

  /** What holds the breath of the open drawing, by something that the driver hears, and what ends it with nothing pressed. */
  const HELD: Record<string, () => () => void> = {
    'Play stops': () => {
      useSim.setState({ playing: true })
      return () => useSim.setState({ playing: false })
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
      useDoc.getState().setDocument(drawing(PULSES, DOTS_UP_TO))
      return () => useDoc.getState().setDocument(drawing(PULSES, DOTS_UP_TO - 1))
    },
  }

  it.each(Object.keys(HELD))('takes no step while it is held, and asks one frame when %s', (name) => {
    let end = () => {}
    // Less motion is heard from the system's answer, which the driver asks for when it is mounted.
    if (name.includes('less motion')) end = HELD[name]()
    open(drawing(PULSES))
    if (!name.includes('less motion')) act(() => void (end = HELD[name]()))
    for (let turn = 0; turn < 5; turn++) stage.frame()
    const before = stage.asked()
    const stood = marchedMs()
    expect(timers.size).toBe(0)
    for (let turn = 0; turn < 5; turn++) stage.frame()
    expect([stage.asked(), timers.size, marchedMs()]).toEqual([before, 0, stood])
    act(end)
    expect(stage.asked()).toBe(before + 1)
    stage.frame()
    expect(timers.size).toBe(1)
  })

  // This row makes drawings of 20,000 connectors and walks them: it has a bound of its own, two minutes and a half.
  it('holds a drawing of 20,000 connectors that glow and say the word still: 50 halos, no frame, no timer, no step, and one choice of the wearers for a change', () => {
    const many = () => drawing(PULSES, 19_999, PULSES)
    const doc = many()
    expect(Object.keys(doc.edges)).toHaveLength(20_000)
    open(doc)
    expect(haloWearersNow().connectors.size).toBe(HALOS_MOST)
    expect(marchStands('demand', doc)).toBe('large')
    const before = { sum: marchedMs(), chosen: chosen.times }
    for (let turn = 0; turn < 100; turn++) stage.frame()
    expect([stage.asked(), timers.size, marchedMs() - before.sum, chosen.times - before.chosen]).toEqual([0, 0, 0, 0])
    // A change of the drawing: the wearers are chosen once, and not again for the turns after it.
    act(() => useDoc.getState().setDocument(many()))
    for (let turn = 0; turn < 100; turn++) stage.frame()
    expect([stage.asked(), timers.size, marchedMs() - before.sum, chosen.times - before.chosen]).toEqual([0, 0, 0, 1])
    // A change of the selection: once more.
    select([], ['more19998'])
    for (let turn = 0; turn < 100; turn++) stage.frame()
    expect([stage.asked(), timers.size, chosen.times - before.chosen]).toEqual([0, 0, 2])
    expect(haloWearersNow().connectors.has('more19998')).toBe(true)
  }, 150_000)

  it(`breathes at ${DOTS_UP_TO} connectors and stands at ${DOTS_UP_TO + 1}`, () => {
    open(drawing(PULSES, DOTS_UP_TO - 1, PULSES))
    expect(Object.keys(useDoc.getState().doc.edges)).toHaveLength(DOTS_UP_TO)
    expect(stage.asked()).toBe(1)
    stage.frame()
    expect(timers.size).toBe(1)
    stage.end()
    timers.clear()
    open(drawing(PULSES, DOTS_UP_TO, PULSES))
    for (let turn = 0; turn < 100; turn++) stage.frame()
    expect([stage.asked(), timers.size]).toEqual([0, 0])
  })
})
