// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { numberSaid } from '../../../api/roadmapText'
import { registerAllCommands } from '../../../commands/defs'
import { resetApp, sampleDocument } from '../../../commands/defs/testkit'
import { getCommand, runCommand } from '../../../commands/registry'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { usePhaseBar } from '../../phases/store'
import { readNumbersNow, useRoadmapNumbers } from '../../roadmap/numbers'
import { RoadmapSheet } from '../../roadmap/RoadmapSheet'
import { HIDE_DOCK } from '../shellWords'
import { factoryViewParts } from '../slots'
import { Dock } from './Dock'
import './index'
import { DOCK_BEFORE } from './words'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())

/* The dock of the view "Phases" on the real stores, the roadmap's own numbers and the app's commands. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
let host: HTMLDivElement
let root: Root
const all = (what: string) => [...host.querySelectorAll<HTMLElement>(`[data-roadmap="${what}"]`)]
const rowOf = (phase: string) => all('row').find((row) => row.dataset.phase === phase)!
const cells = (row: HTMLElement) => [...row.children].map((cell) => cell.textContent)
const press = (el: Element, key: string) => act(() => void el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

async function draw(drawing = phasesFixture(), node = <Dock />): Promise<void> {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, dialog: null, toasts: [] })
  usePhaseBar.setState({ keyboard: null })
  await readNumbersNow()
  await act(async () => root.render(node))
  await act(() => readNumbersNow())
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  factoryViewParts('phases').leave?.()
})

describe('the dock of the view “Phases”', () => {
  it('says in one line what will stand there, on a drawing with no phases; its one button is the dock’s x', async () => {
    await draw(sampleDocument())
    expect(host.textContent).toBe(DOCK_BEFORE)
    expect([...host.querySelectorAll('button')].map((button) => button.getAttribute('aria-label'))).toEqual([HIDE_DOCK])
  })

  it('has the x every dock has, named by what it does with the dock’s own key, as the dock’s last thing: a press closes the dock, with phases and with none', async () => {
    for (const drawing of [phasesFixture(), sampleDocument()]) {
      await draw(drawing)
      act(() => useUI.getState().setDock({ open: true }))
      const x = host.querySelector<HTMLElement>('[data-testid="phases-dock-hide"]')!
      expect(x.getAttribute('aria-label')).toBe(HIDE_DOCK)
      expect(x.getAttribute('aria-keyshortcuts')).toBe(getCommand('factory.dock')!.keys![0])
      expect(host.querySelector('[data-testid="phases-dock"]')!.lastElementChild!.contains(x)).toBe(true)
      act(() => x.click())
      expect(useUI.getState().dock.phases.open).toBe(false)
      act(() => root.unmount())
      root = createRoot(host)
    }
  })

  it('holds a row for each phase, ONE LINE a row: a number with its verdict, and what it was in the cell’s tooltip', async () => {
    await draw()
    expect(all('row').map((row) => row.dataset.phase)).toEqual([TODAY, PILOT, SCALE])
    const roadmap = useRoadmapNumbers.getState().roadmap!
    const said = numberSaid(roadmap.rows[2], 'leadTime')!
    const cell = rowOf(SCALE).children[5]
    expect(cell.textContent).toBe(`${said.now} (${said.judged})`)
    expect(cell.getAttribute('title')).toBe(`${said.now}, was ${said.was} (${said.judged})`)
    expect(host.querySelector('.roadmap__was')).toBeNull()
  })

  it('says cell by cell what the sheet “Roadmap” says: the two mount ONE table', async () => {
    await draw()
    const inDock = all('row').map((row) => cells(row).map((cell) => cell?.replace(/ \((better|worse|the same)\)$/, '')))
    const head = all('head')[0].textContent
    await draw(phasesFixture(), <RoadmapSheet />)
    await act(async () => useUI.getState().openDialog('roadmap'))
    await act(() => readNumbersNow())
    const sheet = [...document.querySelectorAll<HTMLElement>('[data-roadmap="row"]')]
    expect(sheet.map((row) => cells(row).map((cell) => cell?.replace(/was .*$/, '')))).toEqual(inDock)
    expect(document.querySelector('[data-roadmap="head"]')?.textContent).toBe(head)
    await act(async () => useUI.getState().openDialog(null))
  })

  it('marks no row and stands no lists while no phase is in hand; the row in hand follows the bar, with its lists and the line under it alone', async () => {
    await draw()
    expect(all('row').filter((row) => row.getAttribute('aria-selected') === 'true')).toEqual([])
    expect(all('lists')).toEqual([])
    expect(all('under')).toEqual([])
    act(() => useUI.getState().showPhase(PILOT))
    expect(all('row').filter((row) => row.getAttribute('aria-selected') === 'true').map((row) => row.dataset.phase)).toEqual([PILOT])
    expect(all('lists')[0].getAttribute('aria-label')).toBe('Pilot')
    expect(all('under').length).toBe(1)
  })

  it('brings the row of a phase that was just added into sight once its row stands', async () => {
    await draw()
    const broughtIn: Element[] = []
    Element.prototype.scrollIntoView = function (this: Element) {
      broughtIn.push(this)
    }
    await act(async () => void runCommand('phase.add'))
    const added = useUI.getState().phaseAt!
    expect(rowOf(added)).toBeUndefined()
    await act(() => readNumbersNow())
    expect(broughtIn.at(-1)).toBe(rowOf(added))
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('shows the phase of a pressed row, and of a row Enter is pressed on, and stays in the view; the arrows, Home and End walk the rows', async () => {
    await draw()
    act(() => rowOf(PILOT).click())
    expect(useUI.getState()).toMatchObject({ phaseAt: PILOT, factoryView: 'phases', dialog: null })
    act(() => rowOf(PILOT).focus())
    press(rowOf(PILOT), 'ArrowDown')
    expect(document.activeElement).toBe(rowOf(SCALE))
    expect(useUI.getState().phaseAt).toBe(PILOT)
    press(rowOf(SCALE), 'Home')
    expect(document.activeElement).toBe(rowOf(TODAY))
    press(rowOf(TODAY), 'End')
    press(rowOf(SCALE), 'Enter')
    expect(useUI.getState()).toMatchObject({ phaseAt: SCALE, factoryView: 'phases' })
  })

  it('“Show the roadmap” in the view opens the dock and puts the keyboard on the row in hand, with no sheet; again, the same; Escape gives the keyboard to the bar', async () => {
    await draw()
    act(() => factoryViewParts('phases').enter?.())
    act(() => useUI.getState().showPhase(PILOT))
    act(() => useUI.getState().setDock({ open: false }))
    await act(async () => void runCommand('roadmap.show'))
    expect(useUI.getState().dock.phases.open).toBe(true)
    expect(useUI.getState().dialog).toBeNull()
    expect(document.activeElement).toBe(rowOf(PILOT))
    act(() => (document.activeElement as HTMLElement).blur())
    await act(async () => void runCommand('roadmap.show'))
    expect(document.activeElement).toBe(rowOf(PILOT))
    press(rowOf(PILOT), 'Escape')
    expect(usePhaseBar.getState().keyboard).toBe('phases')
  })

  it('leaves “Show the roadmap” to the sheet once the view is left', async () => {
    await draw()
    act(() => factoryViewParts('phases').enter?.())
    act(() => factoryViewParts('phases').leave?.())
    await act(async () => void runCommand('roadmap.show'))
    expect(useUI.getState().dialog).toBe('roadmap')
  })

  it('steps back while the numbers are worked out, as the sheet does', async () => {
    await draw()
    act(() => useRoadmapNumbers.setState({ working: true }))
    expect(host.querySelector('.roadmap__table')?.className).toContain('is-stale')
    expect(useDoc.getState().past.length).toBe(0)
  })

  it('says “Working out…” in the room of its head line while the numbers are worked out: the table under it keeps its place', async () => {
    await draw()
    const head = () => host.querySelector('[data-roadmap="head"]')!
    const stood = head().textContent
    expect(stood).toMatch(/^Roadmap of /)
    act(() => useRoadmapNumbers.setState({ working: true }))
    expect(head().textContent).toBe('Working out…')
    expect(head().querySelector('.ph-in-room')?.getAttribute('data-stood')).toBe(stood)
    act(() => useRoadmapNumbers.setState({ working: false }))
    expect(head().querySelector('.ph-in-room')).toBeNull()
  })
})
