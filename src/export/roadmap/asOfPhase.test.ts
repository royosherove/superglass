import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { exportDiagram } from '..'

/** The connector Build to Review is in Today and leaves with Pilot, between two shapes that both stay; Build to Reviewer agent comes with Pilot. */
const LEAVES_WITH_PILOT = 'data-id="e_build_review"'
const COMES_WITH_PILOT = 'data-id="e_build_reviewer_agent"'

const hold = (phase: ID | null): void => useUI.setState({ phaseHolds: phase === null ? null : { phase, shapes: [], gone: [] } })
const made = async (format: 'svg' | 'json'): Promise<string> => (await exportDiagram(format, { embedFont: false })).blob.text()

describe('an export drawn from the document, made with a phase on the stage', () => {
  beforeEach(() => useDoc.getState().setDocument(phasesFixture()))
  afterEach(() => hold(null))

  it('is of the drawing as of that phase: a connector that has left is not drawn, though both its shapes are', async () => {
    hold(FIXTURE_PHASES.pilot)
    const pilot = await made('svg')
    expect(pilot).not.toContain(LEAVES_WITH_PILOT)
    expect(pilot).toContain(COMES_WITH_PILOT)
    hold(FIXTURE_PHASES.today)
    const today = await made('svg')
    expect(today).toContain(LEAVES_WITH_PILOT)
    expect(today).not.toContain(COMES_WITH_PILOT)
  })

  it('draws every phase at once while no phase holds the stage', async () => {
    const all = await made('svg')
    expect(all).toContain(LEAVES_WITH_PILOT)
    expect(all).toContain(COMES_WITH_PILOT)
  })

  it('says the phase in the file’s name, and keeps the name with every phase at once', async () => {
    expect((await exportDiagram('svg', { embedFont: false })).filename).toBe('Ticket to pull request in three phases.svg')
    hold(FIXTURE_PHASES.pilot)
    expect((await exportDiagram('svg', { embedFont: false })).filename).toBe('Ticket to pull request in three phases, as of Pilot.svg')
  })

  it('claims no phase in the name of a file of a running view, which runs all phases at once', async () => {
    const named = (await exportDiagram('md', { what: 'results' })).filename
    hold(FIXTURE_PHASES.pilot)
    expect((await exportDiagram('md', { what: 'results' })).filename).toBe(named)
    expect(named).not.toContain('as of')
  })

  it('leaves the file whole: JSON is the document, whatever phase is on the stage', async () => {
    const named = (await exportDiagram('json', {})).filename
    hold(FIXTURE_PHASES.today)
    expect((await exportDiagram('json', {})).filename).toBe(named)
    expect(Object.keys(JSON.parse(await made('json')).edges)).toEqual(Object.keys(phasesFixture().edges))
  })
})
