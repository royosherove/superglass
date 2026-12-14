import { beforeEach, describe, expect, it, vi } from 'vitest'

// The store reads routes through the real router; the tests stand in straight ones so they only test the flow.
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

import { loadSample } from '../samples'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flowBeat, flowWorking } from './dwell'
import { THE_LOOPS } from './flowLines'
import { twoAbove } from './insideKit'
import { nodePulse } from './pulse'
import * as runtime from './runtime'
import { addOrTake, colourShown, lookAt, loopsShown, showAll, showExactly, shownOnStage, showOnly, someShownAlone, useShownAlone } from './shownAlone'
import { advanceFlow, flowEngine, linesWhileFlowing, reportPacketsNotShown, useSim } from './simStore'
import { docOf, snapshot } from './testkit'

const RIDER = '#9178ff'
const MECHANIC = '#ff4b00'
const DOCK = '#00e1a5'

const shown = () => [RIDER, MECHANIC, DOCK].filter((color) => colourShown(color))

beforeEach(() => showAll())

describe('the colours of the data flow that are shown alone', () => {
  it('shows every colour, and a dot that carries none, while nothing is picked', () => {
    expect(someShownAlone()).toBe(false)
    expect(shown()).toEqual([RIDER, MECHANIC, DOCK])
    expect(colourShown(null)).toBe(true)
  })

  it('shows exactly the colours it is handed, each once, whatever was picked before, and every colour for none', () => {
    showOnly(DOCK)
    showExactly([RIDER, MECHANIC, RIDER])
    expect(useShownAlone.getState().picked).toEqual([RIDER, MECHANIC])
    expect(shown()).toEqual([RIDER, MECHANIC])
    showExactly([RIDER])
    showExactly([RIDER])
    expect(shown()).toEqual([RIDER])
    showExactly([])
    expect(someShownAlone()).toBe(false)
  })

  it('shows one colour alone, moves to another, and shows all again at a second press on the only one shown', () => {
    showOnly(RIDER)
    expect(shown()).toEqual([RIDER])
    expect(someShownAlone()).toBe(true)
    showOnly(MECHANIC)
    expect(shown()).toEqual([MECHANIC])
    showOnly(MECHANIC)
    expect(shown()).toEqual([RIDER, MECHANIC, DOCK])
    expect(someShownAlone()).toBe(false)
  })

  it('adds a colour to the ones shown and takes it away; with nothing picked it shows that one alone, and with the last one gone all', () => {
    addOrTake(RIDER)
    expect(shown()).toEqual([RIDER])
    addOrTake(DOCK)
    expect(shown()).toEqual([RIDER, DOCK])
    addOrTake(RIDER)
    expect(shown()).toEqual([DOCK])
    addOrTake(DOCK)
    expect(someShownAlone()).toBe(false)
  })

  it('shows one colour alone at a plain press while several are shown, also where it is one of them', () => {
    addOrTake(RIDER)
    addOrTake(DOCK)
    showOnly(RIDER)
    expect(shown()).toEqual([RIDER])
  })

  it('looks at one colour while a press is held and then shows exactly what was shown before', () => {
    lookAt(MECHANIC)
    expect(shown()).toEqual([MECHANIC])
    expect(someShownAlone()).toBe(true)
    lookAt(null)
    expect(someShownAlone()).toBe(false)

    addOrTake(RIDER)
    addOrTake(DOCK)
    lookAt(MECHANIC)
    expect(shown()).toEqual([MECHANIC])
    lookAt(null)
    expect(shown()).toEqual([RIDER, DOCK])
  })

  it('does not draw a dot that carries no colour while some are shown alone, and draws it again with all', () => {
    showOnly(RIDER)
    expect(colourShown(null)).toBe(false)
    lookAt(MECHANIC)
    expect(colourShown(null)).toBe(false)
    showAll()
    expect(colourShown(null)).toBe(true)
  })

  it('lets the loops travel while nothing is shown alone, holds them while colours are, and lets them travel again where their line is picked with the colours', () => {
    expect(loopsShown()).toBe(true)
    showOnly(RIDER)
    expect(loopsShown()).toBe(false)
    addOrTake(THE_LOOPS)
    expect([loopsShown(), shown()]).toEqual([true, [RIDER]])
    addOrTake(THE_LOOPS)
    expect([loopsShown(), shown()]).toEqual([false, [RIDER]])
  })

  it('shows the loops alone at a plain press on their line: no colour is shown and no dot is drawn; a second press shows all', () => {
    showOnly(THE_LOOPS)
    expect([loopsShown(), shown(), colourShown(null)]).toEqual([true, [], false])
    showOnly(THE_LOOPS)
    expect(someShownAlone()).toBe(false)
  })

  it('looks at the loops alone while a press on their line is held, and at a colour without them', () => {
    showOnly(RIDER)
    lookAt(THE_LOOPS)
    expect([loopsShown(), shown()]).toEqual([true, []])
    lookAt(MECHANIC)
    expect([loopsShown(), shown()]).toEqual([false, [MECHANIC]])
    lookAt(null)
    expect([loopsShown(), shown()]).toEqual([false, [RIDER]])
  })

  it('ends a look and every pick at once with "show all"', () => {
    addOrTake(RIDER)
    lookAt(MECHANIC)
    showAll()
    expect(useShownAlone.getState()).toEqual({ picked: [], look: null })
  })

  it('asks the stage for a frame at every change, so that a paused run follows a press', () => {
    const woken = vi.spyOn(runtime, 'wakeScene')
    showOnly(RIDER)
    lookAt(DOCK)
    lookAt(null)
    showAll()
    expect(woken).toHaveBeenCalledTimes(4)
    woken.mockRestore()
  })
})

describe('what is shown alone, beside the run', () => {
  const FRAME = 1 / 60
  const play = (seconds: number) => {
    useSim.getState().play()
    for (let i = 0; i < Math.round(seconds / FRAME); i++) advanceFlow(FRAME, true)
  }

  /** A and B each send to C: two starting points, so data flows in two colours. */
  const twoStarts = () => {
    const starts = [
      { id: 'a', x: 0, label: 'A', sim: { rate: 4 } },
      { id: 'b', x: 0, z: 240, label: 'B', sim: { rate: 3 } },
    ]
    return docOf([...starts, { id: 'c', x: 240, label: 'C' }], [{ id: 'ac', source: 'a', target: 'c' }, { id: 'bc', source: 'b', target: 'c' }])
  }

  beforeEach(() => {
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().setDocument(twoAbove())
    useSim.getState().stop()
  })

  it('is kept by Pause and by Play after it', () => {
    play(1)
    showOnly(RIDER)
    useSim.getState().pause()
    expect(shown()).toEqual([RIDER])
    useSim.getState().play()
    expect(shown()).toEqual([RIDER])
  })

  it('ends with Stop: the next Play shows every colour', () => {
    play(1)
    addOrTake(RIDER)
    lookAt(DOCK)
    useSim.getState().stop()
    expect(someShownAlone()).toBe(false)
  })

  it('ends with Stop where the loops were picked too: the next Play shows every colour and the loops travel', () => {
    play(1)
    showExactly([RIDER, THE_LOOPS])
    expect(someShownAlone()).toBe(true)
    useSim.getState().stop()
    useSim.getState().play()
    expect([someShownAlone(), loopsShown()]).toEqual([false, true])
  })

  it('lets the loops travel on the stage while a picture or a film is taken, whatever is shown alone', () => {
    showOnly(RIDER)
    expect(loopsShown(shownOnStage())).toBe(false)
    useUI.setState({ exporting: true })
    expect(loopsShown(shownOnStage())).toBe(true)
    useUI.setState({ exporting: false })
    expect(loopsShown(shownOnStage())).toBe(false)
  })

  it('names the line of the loops to whoever asks for the lines while data flows, on a drawing whose loop carries arrowheads, and not on one without a loop', () => {
    useDoc.getState().setDocument(loadSample('loops-two-flows')!)
    expect(linesWhileFlowing().map((line) => line.name)).toEqual(['Orders', 'Returns', 'Loops'])
    useDoc.getState().setDocument(twoStarts())
    expect(linesWhileFlowing().map((line) => line.name)).toEqual(['A', 'B'])
  })

  it('ends with another document, also where nothing had played', () => {
    showOnly(RIDER)
    useDoc.getState().setDocument(twoAbove())
    expect(someShownAlone()).toBe(false)
  })

  it('ends where the interface changes and the data flow stands down', () => {
    play(1)
    showOnly(RIDER)
    useUI.setState({ appMode: 'factory' })
    expect(someShownAlone()).toBe(false)
  })

  it('is kept into a diagram inside a shape and back out of it', () => {
    play(1)
    showOnly(RIDER)
    useDoc.getState().enterDiagram('v')
    expect(shown()).toEqual([RIDER])
    useDoc.getState().exitDiagram()
    expect(shown()).toEqual([RIDER])
  })

  it('gives way to every colour on the stage while a picture or a film is taken, and is back afterwards', () => {
    addOrTake(RIDER)
    addOrTake(DOCK)
    const picked = useShownAlone.getState()
    expect(shownOnStage()).toBe(picked)
    useUI.getState().setExporting(true)
    expect(someShownAlone(shownOnStage())).toBe(false)
    expect(colourShown(MECHANIC, shownOnStage())).toBe(true)
    useUI.getState().setExporting(false)
    expect(shownOnStage()).toBe(picked)
  })

  it('leaves the numbers whole and adds how many dots the stage left out, at once while paused; none: nothing is added', () => {
    useDoc.getState().setDocument(twoStarts())
    play(1)
    useSim.getState().pause()
    const before = useSim.getState().stats
    expect('notShown' in before).toBe(false)
    reportPacketsNotShown(flowEngine.inFlight + 5)
    expect(useSim.getState().stats).toEqual({ ...before, notShown: flowEngine.inFlight })
    reportPacketsNotShown(0)
    expect(useSim.getState().stats).toEqual(before)
  })

  it('changes nothing of what the run says of its shapes, with a colour and the loops picked and with the loops alone: the same pulses, the same dots that dwell, the same counts', () => {
    useDoc.getState().setDocument(twoStarts())
    const said = (pick: () => void) => {
      useSim.getState().stop()
      useSim.getState().play()
      pick()
      const frames: unknown[] = []
      for (let i = 0; i < Math.round(3 / FRAME); i++) {
        advanceFlow(FRAME, true)
        frames.push([['a', 'b', 'c'].map((id) => [flowEngine.pulse(id), flowEngine.arrivedAt(id)]), [...flowEngine.dwelling()]])
      }
      return { frames, stats: flowEngine.stats }
    }
    const all = said(() => {})
    expect(all.stats.delivered).toBeGreaterThan(0)
    expect(said(() => showExactly([runtime.syncFlowTopology().nodes.get('a')!.auto!, THE_LOOPS]))).toEqual(all)
    expect(said(() => showOnly(THE_LOOPS))).toEqual(all)
  })

  it('changes nothing of the run: the same dots at the same places and the same counts, whatever is shown', () => {
    useDoc.getState().setDocument(twoStarts())
    play(3)
    const all = { packets: snapshot(flowEngine.packets), stats: flowEngine.stats }
    useSim.getState().stop()
    useSim.getState().play()
    showOnly(RIDER)
    for (let i = 0; i < Math.round(3 / FRAME); i++) advanceFlow(FRAME, true)
    expect(all.packets.length).toBeGreaterThan(0)
    expect(snapshot(flowEngine.packets)).toEqual(all.packets)
    expect(flowEngine.stats).toEqual(all.stats)
  })
})

describe('what a shape shows of the dots while some colours are shown alone', () => {
  const FRAME = 1 / 60
  const SHAPES = ['a', 'p', 'q', 'b', 'r', 's'] as const
  type Shape = (typeof SHAPES)[number]

  /** A sends to P and on to Q, B sends to R and on to S: two starting points whose data never meets; a dot dwells in P and in R. */
  const twoRows = () => {
    const row = (ids: readonly string[], z: number, rate: number) => ids.map((id, at) => ({ id, x: at * 240, z, label: id.toUpperCase(), ...(at === 0 && { sim: { rate } }), ...(at === 1 && { sim: { delay: 0.3 } }) }))
    const link = (source: string, target: string) => ({ id: source + target, source, target })
    return docOf([...row(['a', 'p', 'q'], 0, 4), ...row(['b', 'r', 's'], 240, 3)], [link('a', 'p'), link('p', 'q'), link('b', 'r'), link('r', 's')])
  }
  /** The colour that Auto gave the data of a starting point. */
  const colourOf = (start: string): string => runtime.syncFlowTopology().nodes.get(start)!.auto!

  /** One frame as the scene draws it: the flow takes its step, then every shape asks for its flash and its ring. */
  const frame = () => {
    advanceFlow(FRAME, true)
    return Object.fromEntries(SHAPES.map((id) => [id, { pulse: nodePulse(id), ring: flowWorking(id) }])) as Record<Shape, { pulse: number; ring: ReturnType<typeof flowWorking> }>
  }
  /** The highest flash of each shape and in how many frames it wore a ring, over three seconds of frames. */
  const watched = () => {
    const seen = Object.fromEntries(SHAPES.map((id) => [id, { flash: 0, ringed: 0 }])) as Record<Shape, { flash: number; ringed: number }>
    for (let i = 0; i < Math.round(3 / FRAME); i++) {
      const now = frame()
      for (const id of SHAPES) {
        seen[id].flash = Math.max(seen[id].flash, now[id].pulse)
        if (now[id].ring) seen[id].ringed++
      }
    }
    return seen
  }
  /** Plays on, frame by frame, until something is so. */
  const until = (what: string, so: () => boolean) => {
    for (let i = 0; i < 1200; i++) {
      if (so()) return
      frame()
    }
    throw new Error(`Never: ${what}`)
  }

  beforeEach(() => {
    useUI.setState({ appMode: 'basic', exporting: false })
    useDoc.getState().setDocument(twoRows())
    useSim.getState().stop()
    useSim.getState().play()
  })

  it('flashes a shape only for dots of a colour that is shown, where a dot arrives and where one leaves; the shapes that only hidden dots reach lie still', () => {
    showOnly(colourOf('a'))
    const seen = watched()
    expect(seen.a.flash).toBeGreaterThan(0)
    expect([seen.p.flash, seen.q.flash]).toEqual([1, 1])
    expect([seen.b.flash, seen.r.flash, seen.s.flash]).toEqual([0, 0, 0])
    // The run itself flashed them all.
    expect(SHAPES.every((id) => flowEngine.stats.perNode[id] > 0)).toBe(true)
  })

  it('rings a shape only for dots of a colour that is shown: while such a dot dwells in it and after one was delivered to it', () => {
    showOnly(colourOf('a'))
    const seen = watched()
    expect(seen.p.ringed).toBeGreaterThan(0)
    expect(seen.q.ringed).toBeGreaterThan(0)
    expect([seen.b.ringed, seen.r.ringed, seen.s.ringed]).toEqual([0, 0, 0])
  })

  it('flashes and rings every shape as the run says, frame for frame, while every colour is shown: also in a picture taken while one is shown alone', () => {
    const all: unknown[] = []
    for (let i = 0; i < Math.round(3 / FRAME); i++) {
      const now = frame()
      for (const id of SHAPES) expect(now[id].pulse).toBe(flowEngine.pulse(id))
      all.push(now)
    }
    useSim.getState().stop()
    useSim.getState().play()
    showOnly(colourOf('a'))
    useUI.setState({ exporting: true })
    const pictured: unknown[] = []
    for (let i = 0; i < Math.round(3 / FRAME); i++) pictured.push(frame())
    expect(pictured).toEqual(all)
    expect(watched().r.ringed).toBeGreaterThan(0)
  })

  it('follows a press at once while the run is paused: the flash and the ring of a hidden dot are gone, and are back for what is left of them when its colour is shown again', () => {
    until('R holds a dot and still flashes', () => flowEngine.dwelling().has('r') && flowEngine.pulse('r') > 0.2)
    useSim.getState().pause()
    const left = flowEngine.pulse('r')
    expect([nodePulse('r'), flowWorking('r')?.strength]).toEqual([left, 1])
    showOnly(colourOf('a'))
    expect([nodePulse('r'), flowWorking('r')]).toEqual([0, undefined])
    addOrTake(colourOf('b'))
    expect([nodePulse('r'), flowWorking('r')?.strength]).toEqual([left, 1])
  })

  it('begins the beat of the rings anew at rest for a dot that is shown, and never by a press on the list', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(10_000)
    until('R holds a dot', () => flowEngine.dwelling().has('r'))
    useSim.getState().pause()
    flowBeat()
    clock.mockReturnValue(10_400)
    const along = flowBeat()
    showOnly(colourOf('a'))
    addOrTake(colourOf('b'))
    expect(flowWorking('r')?.strength).toBe(1)
    expect(flowBeat()).toBe(along)
    clock.mockRestore()
  })

  it('flashes for a dot that carries no colour, and for a poke of a shape that can send nothing, only while every colour is shown', () => {
    useSim.getState().pause()
    for (let i = 0; i < 60; i++) frame()
    flowEngine.inject('q')
    const poked = flowEngine.pulse('q')
    expect(poked).toBeGreaterThan(0)
    expect(nodePulse('q')).toBe(poked)
    showOnly(colourOf('a'))
    expect(nodePulse('q')).toBe(0)
  })
})
