import { beforeEach, describe, expect, it, vi } from 'vitest'

// The store reads routes through the real router; the tests stand in straight ones so they only test the flow.
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { twoAbove } from './insideKit'
import * as runtime from './runtime'
import { addOrTake, colourShown, lookAt, showAll, showExactly, shownOnStage, showOnly, someShownAlone, useShownAlone } from './shownAlone'
import { advanceFlow, flowEngine, reportPacketsNotShown, useSim } from './simStore'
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
