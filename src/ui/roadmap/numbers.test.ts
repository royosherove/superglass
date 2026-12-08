import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readRoadmap } from '../../api/roadmap'
import * as engine from '../../factory/engine'
import { createDocument } from '../../model/defaults'
import { phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { holdRoadmapNumbers, readNumbersNow, roadmapStanding, SETTLE_MS, useRoadmapNumbers } from './numbers'

/** One call a run that is begun. */
const runsBegun = vi.spyOn(engine, 'startSimulation')

/** The fixture with Review's count at once from Scale on set to another figure: only Scale's run changes. */
function fixtureWithReviewers(workers: number) {
  const doc = phasesFixture()
  doc.phases![2].changes![0].set = { workers }
  return doc
}

beforeEach(async () => {
  useUI.setState({ appMode: 'factory', scenarioId: null, dialog: null })
  useDoc.getState().setDocument(createDocument('Plain'))
  await readNumbersNow()
  useDoc.getState().setDocument(phasesFixture())
  runsBegun.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the numbers of every phase, worked out off the frame', () => {
  it('are the roadmap of the document on the stage', async () => {
    await readNumbersNow()
    expect(roadmapStanding()).toEqual(readRoadmap(useDoc.getState().doc))
    expect(runsBegun).toHaveBeenCalledTimes(3)
  })

  it('do not run a phase again whose drawing, scenario and luck did not change', async () => {
    await readNumbersNow()
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    await readNumbersNow()
    expect(runsBegun).toHaveBeenCalledTimes(4)
    expect(roadmapStanding()).toEqual(readRoadmap(useDoc.getState().doc))
    await readNumbersNow()
    expect(runsBegun).toHaveBeenCalledTimes(4)
  })

  it('never show an old number as new: nothing stands while a run is worked out', async () => {
    await readNumbersNow()
    const old = roadmapStanding()
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    const reading = readNumbersNow()
    expect(useRoadmapNumbers.getState().working).toBe(true)
    expect(roadmapStanding()).toBeNull()
    await reading
    expect(roadmapStanding()?.rows[2].ran).not.toEqual(old?.rows[2].ran)
  })

  it('hold the plan in work while a run is worked out, and let it go when the numbers stand', async () => {
    await readNumbersNow()
    expect(useRoadmapNumbers.getState().asked).toBeNull()
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    const reading = readNumbersNow()
    expect(useRoadmapNumbers.getState().asked?.scenario?.name).toBe('A ticket, from the board to production')
    await reading
    expect(useRoadmapNumbers.getState()).toMatchObject({ working: false, asked: null })
  })

  it('let an older reading go when a newer one begins', async () => {
    const older = readNumbersNow()
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    await Promise.all([older, readNumbersNow()])
    expect(roadmapStanding()).toEqual(readRoadmap(useDoc.getState().doc))
  })

  it('are of the scenario in hand in the window', async () => {
    useUI.setState({ scenarioId: 's_ticket_scale' })
    await readNumbersNow()
    expect(roadmapStanding()?.scenario?.id).toBe('s_ticket_scale')
    useUI.setState({ scenarioId: 'not of this drawing' })
    await readNumbersNow()
    expect(roadmapStanding()?.scenario?.id).toBe('s_ticket')
  })

  it('write nothing into the document', async () => {
    const doc = useDoc.getState().doc
    const before = structuredClone(doc)
    await readNumbersNow()
    expect(useDoc.getState().doc).toBe(doc)
    expect(doc).toEqual(before)
  })
})

describe('keeping the numbers right', () => {
  it('reads the rows again once the drawing has rested, and not before', async () => {
    vi.useFakeTimers()
    const stop = holdRoadmapNumbers()
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1)
    expect(runsBegun).not.toHaveBeenCalled()
    useDoc.getState().setDocument(fixtureWithReviewers(5))
    await vi.advanceTimersByTimeAsync(SETTLE_MS - 1)
    expect(runsBegun).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(useRoadmapNumbers.getState().working).toBe(true)
    await vi.runAllTimersAsync()
    expect(roadmapStanding()).toEqual(readRoadmap(useDoc.getState().doc))
    stop()
  })

  it('reads them again when another scenario is taken in hand', async () => {
    vi.useFakeTimers()
    const stop = holdRoadmapNumbers()
    await vi.runAllTimersAsync()
    useUI.getState().setScenario('s_ticket_pilot')
    await vi.runAllTimersAsync()
    expect(roadmapStanding()?.scenario?.id).toBe('s_ticket_pilot')
    stop()
  })

  it('works nothing out in Basic, nor for a drawing with no phases', async () => {
    vi.useFakeTimers()
    const stop = holdRoadmapNumbers()
    useUI.setState({ appMode: 'basic' })
    useDoc.getState().setDocument(fixtureWithReviewers(4))
    useUI.setState({ appMode: 'factory' })
    useDoc.getState().setDocument(createDocument('Plain'))
    await vi.runAllTimersAsync()
    expect(runsBegun).not.toHaveBeenCalled()
    stop()
  })
})
