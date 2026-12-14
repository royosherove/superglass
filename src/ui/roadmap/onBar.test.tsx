// @vitest-environment jsdom
import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commandMeta } from '../../commands/meta'
import { getCommand } from '../../commands/registry'
import { registerAllCommands } from '../../commands/defs'
import { planRoadmap } from '../../api/roadmap'
import { createDocument } from '../../model/defaults'
import { markNotMeantToRun } from '../../model/notMeantToRun'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { barParts, closingSlide, onPhaseFactChanged, phaseFact } from '../phases/barParts'
import { useRoadmapChoice } from './choice'
import { readNumbersNow, useRoadmapNumbers } from './numbers'
import { showPhaseOnStage } from './show'
import { NO_PHASES_SAID } from './words'

/** What the roadmap mounts through the slot of the phases' bar, and its one command, on the real stores. */

const { pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
let host: HTMLDivElement
let root: Root

const part = (id: string) => barParts().find((one) => one.id === id)!
const draw = (node: ReactNode) => act(async () => root.render(node))
const number = () => host.querySelector<HTMLElement>('[data-roadmap="number"]')
const hold = (phase: string | null) => act(() => useUI.setState({ phaseHolds: phase === null ? null : { phase, shapes: [], gone: [] } }))
/** The model's fixture of three phases, marked as a picture: it has no numbers. */
function markedFixture() {
  const marked = phasesFixture()
  markNotMeantToRun(marked.factory!, true)
  return marked
}

beforeEach(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  registerAllCommands()
  useUI.setState({ appMode: 'factory', scenarioId: null, dialog: null, phaseAt: null, phaseHolds: null, presenting: false, toasts: [] })
  useRoadmapChoice.getState().choose('leadTime')
  useDoc.getState().setDocument(phasesFixture())
  await readNumbersNow()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the roadmap on the phases’ bar', () => {
  it('mounts the number, then the button', () => {
    expect(barParts().map((one) => one.id)).toEqual(['roadmap.number', 'roadmap.open'])
  })

  it('says the one number of the phase on the stage, with what it was and a word for better or worse', async () => {
    hold(SCALE)
    await draw(part('roadmap.number').render())
    expect(number()!.textContent).toBe('Lead time 6 h, was 1.5 days (better)')
  })

  it('says under the number, in words and with no pointer, which scenario it is from', async () => {
    hold(SCALE)
    await draw(part('roadmap.number').render())
    expect(host.querySelector('[data-roadmap="from"]')!.textContent).toBe('from “A ticket, from the board to production”, simulated')
    act(() => useRoadmapNumbers.setState({ working: true }))
    expect(host.querySelector('[data-roadmap="from"]')).toBeNull()
  })

  it('keeps the line of what the number is from while the plan in work is known: the bar loses no line', async () => {
    hold(SCALE)
    await draw(part('roadmap.number').render())
    act(() => useRoadmapNumbers.setState({ working: true, asked: planRoadmap(useDoc.getState().doc, {}) }))
    expect(number()!.textContent).toBe('Working out…')
    expect(host.querySelector('[data-roadmap="from"]')!.textContent).toBe('from “A ticket, from the board to production”, simulated')
  })

  it('shows done a day until a person chooses another number', async () => {
    localStorage.removeItem('superglass.phaseNumber')
    vi.resetModules()
    const fresh = await import('./choice')
    expect(fresh.useRoadmapChoice.getState().which).toBe('done')
  })

  it('shows no number while every phase is drawn at once', async () => {
    await draw(part('roadmap.number').render())
    expect(number()).toBeNull()
  })

  it('says that it is working the number out, never an old one, and why a phase has none', async () => {
    hold(PILOT)
    await draw(part('roadmap.number').render())
    act(() => useRoadmapNumbers.setState({ working: true }))
    expect(number()!.textContent).toBe('Working out…')
    const empty = phasesFixture()
    for (const node of Object.values(empty.nodes)) node.phase ??= PILOT
    useDoc.getState().setDocument(empty)
    await act(() => readNumbersNow())
    hold(FIXTURE_PHASES.today)
    expect(number()!.textContent).toBe('No number: nothing can start in “Today”.')
  })

  it('says the number chosen, and keeps the choice in the browser', async () => {
    hold(SCALE)
    await draw(part('roadmap.number').render())
    act(() => useRoadmapChoice.getState().choose('done'))
    expect(number()!.textContent).toBe('Done 42 a day, was 16 a day (better)')
    expect(localStorage.getItem('superglass.phaseNumber')).toBe('done')
  })

  it('draws nothing in the number’s place for a drawing marked as a picture, from the moment it is marked', async () => {
    useDoc.getState().setDocument(markedFixture())
    hold(PILOT)
    await draw(part('roadmap.number').render())
    expect(number()).toBeNull()
    await act(() => readNumbersNow())
    expect(number()).toBeNull()
  })

  it('still tells the plate before a room why a drawing marked as a picture has no number', async () => {
    useDoc.getState().setDocument(markedFixture())
    await readNumbersNow()
    expect(phaseFact(PILOT)).toEqual({ say: 'No number: this drawing is marked as a picture.' })
  })

  it('tells the same sentence as the fact of a phase, with what the number is from', () => {
    expect(phaseFact(SCALE)).toEqual({ say: 'Lead time 6 h, was 1.5 days (better)', from: 'from “A ticket, from the board to production”, simulated' })
    useRoadmapNumbers.setState({ working: true })
    expect(phaseFact(SCALE)).toEqual({ say: 'Working out…', stood: 'Lead time 6 h, was 1.5 days (better)' })
    useRoadmapNumbers.setState({ working: false })
    expect(phaseFact('p_new')).toEqual({ say: 'Working out…' })
  })

  it('says through the slot that the fact has changed: when the numbers stand, and when another number is chosen', async () => {
    let heard = 0
    const stop = onPhaseFactChanged(() => heard++)
    useDoc.getState().setDocument(phasesFixture())
    await readNumbersNow()
    expect(heard).toBeGreaterThan(0)
    heard = 0
    useRoadmapChoice.getState().choose('costEach')
    expect(heard).toBe(1)
    expect(phaseFact(SCALE)?.say).toBe('Cost each $1.36, was $3.58 (better)')
    stop()
  })

  it('opens the sheet by the button “Roadmap”', async () => {
    await draw(part('roadmap.open').render())
    const button = host.querySelector<HTMLElement>('[data-roadmap="open"]')!
    expect(button.textContent).toBe('Roadmap')
    act(() => button.click())
    expect(useUI.getState().dialog).toBe('roadmap')
  })
})

describe('the table that closes a walk through the phases before a room', () => {
  it('has a row for each phase: its name, how much it brings and takes away, the one number with what it was', async () => {
    await draw(closingSlide()!())
    const rows = [...host.querySelectorAll('[data-roadmap="plate"] tr')].map((row) => [...row.children].map((cell) => cell.textContent))
    expect(rows).toEqual([
      ['Today', '5 shapes and 4 connectors', 'Lead time 1.5 days'],
      ['Pilot', '6 new, 1 taken away', 'Lead time 1.5 days, was 1.5 days (the same)'],
      ['Scale', '5 new, 5 taken away, 1 changed', 'Lead time 6 h, was 1.5 days (better)'],
    ])
    expect(host.textContent).toContain('Numbers from “A ticket, from the board to production”, simulated.')
  })
})

describe('the command “Show the roadmap”', () => {
  const show = () => getCommand('roadmap.show')!

  it('has no chord and opens the sheet', async () => {
    expect(show()).toMatchObject({ title: 'Show the roadmap', group: 'View' })
    expect(show().keys ?? []).toEqual([])
    await act(async () => void show().run())
    expect(useUI.getState().dialog).toBe('roadmap')
  })

  it('shows a phase where the person is, in the view Phases and in Build, and goes to the view Phases from a view that shows every phase', () => {
    for (const view of ['phases', 'build'] as const) {
      useUI.setState({ factoryView: view })
      showPhaseOnStage(PILOT)
      expect(useUI.getState(), view).toMatchObject({ factoryView: view, phaseAt: PILOT, dialog: null })
    }
    for (const view of ['bottleneck', 'movie'] as const) {
      useUI.setState({ factoryView: view })
      showPhaseOnStage(SCALE)
      expect(useUI.getState(), view).toMatchObject({ factoryView: 'phases', phaseAt: SCALE })
    }
    expect(useUI.getState().phaseHolds?.phase).toBe(SCALE)
  })

  it('says that a drawing with no phases has none, and how to add them', async () => {
    useDoc.getState().setDocument(createDocument('Plain'))
    await act(async () => void show().run())
    expect(useUI.getState().dialog).toBeNull()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([NO_PHASES_SAID])
    expect(NO_PHASES_SAID.endsWith('Open the tab “Phases” to add them.')).toBe(true)
  })

  it('rests while presenting', () => {
    expect(show().enabled?.()).toBe(true)
    useUI.setState({ presenting: true })
    expect(show().enabled?.()).toBe(false)
  })

  it('is AI factory’s: in Basic it rests', () => {
    useUI.setState({ appMode: 'basic' })
    expect(show().enabled?.()).toBe(false)
    expect(commandMeta('roadmap.show')?.only).toBe('factory')
  })
})

describe('the roadmap’s parts of the phases’ window in Basic, where the roadmap rests', () => {
  const parts = () => (
    <>
      {part('roadmap.number').render()}
      {part('roadmap.open').render()}
    </>
  )

  it('draw no number and no button “Roadmap”, and both again back in AI factory', async () => {
    hold(SCALE)
    await draw(parts())
    expect(number()!.textContent).toBe('Lead time 6 h, was 1.5 days (better)')
    expect(host.querySelector('[data-roadmap="open"]')).not.toBeNull()
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ appMode: 'factory' }))
    hold(SCALE)
    expect(number()).not.toBeNull()
    expect(host.querySelector('[data-roadmap="open"]')).not.toBeNull()
  })

  it('tell no fact of a phase there, and say to whoever drew one that it reads otherwise when the interface changes', () => {
    const heard = vi.fn()
    const stop = onPhaseFactChanged(heard)
    expect(phaseFact(SCALE)?.say).toBe('Lead time 6 h, was 1.5 days (better)')
    useUI.setState({ appMode: 'basic' })
    expect(phaseFact(SCALE)).toBeNull()
    expect(heard).toHaveBeenCalledTimes(1)
    useUI.setState({ appMode: 'factory' })
    expect(phaseFact(SCALE)?.say).toBe('Lead time 6 h, was 1.5 days (better)')
    stop()
  })
})
