// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { roadmapHtml, roadmapMarkdown } from '../../api/roadmapText'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import type { ArchDocument } from '../../model/types'
import { expectNameSaidSafely } from '../../testing/namesSaid'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keyboardServed, usePhaseBar } from '../phases/store'
import { readNumbersNow, roadmapStanding } from './numbers'
import { RoadmapSheet } from './RoadmapSheet'
import { showOnStage } from './words'

/** The sheet "Roadmap" on the real stores, with the drawing in three phases. */

let host: HTMLDivElement
let root: Root

const all = (what: string) => [...document.querySelectorAll<HTMLElement>(`[data-roadmap="${what}"]`)]
const one = (what: string) => all(what)[0]
const rowOf = (phase: string) => all('row').find((row) => row.dataset.phase === phase)!
const cells = (row: HTMLElement) => [...row.children].map((cell) => cell.textContent)
const press = (el: Element, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))

async function open(doc: ArchDocument = phasesFixture()): Promise<void> {
  useDoc.getState().setDocument(doc)
  await readNumbersNow()
  await act(async () => {
    useUI.getState().openDialog('roadmap')
    root.render(<RoadmapSheet />)
  })
  await act(() => readNumbersNow())
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory', factoryView: 'simulate', scenarioId: null, dialog: null, phaseAt: null, phaseHolds: null, presenting: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('the sheet “Roadmap”', () => {
  it('is mounted only while it is open', async () => {
    useDoc.getState().setDocument(phasesFixture())
    await act(async () => root.render(<RoadmapSheet />))
    expect(all('row')).toEqual([])
  })

  it('says of which drawing and which scenario it is, and has a row for each phase', async () => {
    await open()
    expect(one('head').textContent).toBe('Roadmap of Ticket to pull request in three phases: 3 phases. Numbers from “A ticket, from the board to production”, simulated.')
    expect(all('row').map((row) => row.dataset.phase)).toEqual(Object.values(FIXTURE_PHASES))
  })

  it('offers a scenario of the drawing that bears the name of the built-in one once in its chooser', async () => {
    const doc = phasesFixture()
    doc.factory!.scenarios.push({ ...structuredClone(BUILT_IN_SCENARIOS[0]), id: 's_copy' })
    await open(doc)
    // The open list brings its chosen row into view, which this test's page cannot do.
    Element.prototype.scrollIntoView ??= () => {}
    await act(async () => document.querySelector<HTMLElement>('.roadmap__scenario button')!.click())
    const options = [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((option) => option.textContent ?? '')
    expect(options.filter((name) => name.includes(BUILT_IN_SCENARIOS[0].name))).toHaveLength(1)
    expect(options.length).toBe(doc.factory!.scenarios.length)
  })

  it('shows what each phase brings and its four measures, with what each was under it', async () => {
    await open()
    expect(cells(rowOf(FIXTURE_PHASES.today))).toEqual(['Today', '5 shapes and 4 connectors', 'Nothing', 'Nothing', '16 a day', '1.5 days', '$2.69', 'Review'])
    expect(cells(rowOf(FIXTURE_PHASES.scale)).slice(2)).toEqual(['1 change', '2 shapes and 3 connectors', '42 a daywas 16 a day (better)', '6 hwas 1.5 days (better)', '$1.36was $3.58 (better)', 'Review'])
  })

  it('says in one sentence under the row of a phase that keeps its numbers that the scenario does not fit it', async () => {
    await open()
    expect(all('under').map((row) => row.textContent)).toEqual(['“A ticket, from the board to production” does not fit “Pilot” in 3 places.', '“A ticket, from the board to production” does not fit “Scale” in 3 places.'])
    expect(all('under').map((row) => row.previousElementSibling)).toEqual([rowOf(FIXTURE_PHASES.pilot), rowOf(FIXTURE_PHASES.scale)])
  })

  it('opens on the phase on the stage and lists its three lists whole under the table, then where the scenario does not fit', async () => {
    useUI.setState({ phaseAt: FIXTURE_PHASES.pilot })
    await open()
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.pilot))
    expect(one('lists').textContent).toBe('PilotA reviewer agent reads every change before a person does.NewReviewer agentRead the changeChecklistBuild to Reviewer agentReviewer agent to ReviewRead the change to ChecklistChangedNothingTaken awayBuild to ReviewWhere it does not fitStep 2 names a connector that is not in the drawing.Step 3 starts at Review, but the work is at Build then.Step 4 starts at Manual deploy, but the work is at Build then.')
  })

  it('walks the rows by the arrows, Home and End', async () => {
    await open()
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.today))
    press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.pilot))
    press(document.activeElement!, 'End')
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.scale))
    press(document.activeElement!, 'ArrowDown')
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.scale))
    expect(one('lists').textContent).toContain('Review: 6 at once (drawn: 1)')
    press(document.activeElement!, 'Home')
    expect(document.activeElement).toBe(rowOf(FIXTURE_PHASES.today))
  })

  it('shows the phase in hand on the stage and closes, by Enter (which view it is shown in: ./onBar.test.tsx)', async () => {
    await open()
    press(document.activeElement!, 'ArrowDown')
    press(document.activeElement!, 'Enter')
    expect(useUI.getState()).toMatchObject({ phaseAt: FIXTURE_PHASES.pilot, dialog: null })
  })

  it('sends the keyboard to the phases’ bar once it has shown a phase, so that the arrows go on from it', async () => {
    keyboardServed()
    await open()
    press(document.activeElement!, 'Enter')
    expect(usePhaseBar.getState().keyboard).toBe('phases')
  })

  it('shows a phase by a press on its row, and by the button that names it', async () => {
    await open()
    act(() => rowOf(FIXTURE_PHASES.scale).click())
    expect(useUI.getState()).toMatchObject({ phaseAt: FIXTURE_PHASES.scale, dialog: null })
    await open()
    expect(one('show').textContent).toBe('Show “Scale” on the stage')
    press(document.activeElement!, 'ArrowUp')
    expect(one('show').textContent).toBe('Show “Pilot” on the stage')
    act(() => one('show').click())
    expect(useUI.getState()).toMatchObject({ phaseAt: FIXTURE_PHASES.pilot, dialog: null })
  })

  it('says one sentence in the row of a phase with no numbers, and the next row has nothing before it', async () => {
    const doc = phasesFixture()
    for (const node of Object.values(doc.nodes)) node.phase ??= FIXTURE_PHASES.pilot
    await open(doc)
    const today = cells(rowOf(FIXTURE_PHASES.today))
    expect(today).toHaveLength(5)
    expect(roadmapStanding()!.rows[0].problems.length).toBeGreaterThan(0)
    expect(today[4]).toBe('Nothing was done in this phase.')
    expect(rowOf(FIXTURE_PHASES.pilot).textContent).not.toContain('was ')
  })

  it('has the lists and no measure for a drawing marked as a picture, and says so once', async () => {
    const doc = phasesFixture()
    markNotMeantToRun(doc.factory!, true)
    await open(doc)
    expect(one('head').textContent).toBe('Roadmap of Ticket to pull request in three phases: 3 phases. This drawing is marked as a picture: nothing is simulated.')
    expect(cells(rowOf(FIXTURE_PHASES.pilot))).toHaveLength(4)
    expect(document.body.textContent!.split('nothing is simulated').length - 1).toBe(1)
  })

  it('copies the roadmap in one write of two kinds: the Markdown and a real table', async () => {
    const written: Array<Record<string, Blob>> = []
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(kinds: Record<string, Blob>) {
          written.push(kinds)
        }
      },
    )
    const write = vi.fn(async () => undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { write } })
    await open()
    await act(async () => one('copy').click())
    expect(write).toHaveBeenCalledTimes(1)
    expect(Object.keys(written[0])).toEqual(['text/plain', 'text/html'])
    expect(await written[0]['text/plain'].text()).toBe(roadmapMarkdown(roadmapStanding()!))
    expect(await written[0]['text/html'].text()).toBe(roadmapHtml(roadmapStanding()!))
  })
})

describe('the button that shows the phase in hand on the stage', () => {
  it('says the phase on one line between one pair of marks that the name cannot close, a mark that is not seen by its number', () => {
    expectNameSaidSafely(showOnStage)
  })
})
