// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../../commands/defs'
import { doc, resetApp, sampleDocument } from '../../../commands/defs/testkit'
import { getCommand, runCommand, shortcutLabel } from '../../../commands/registry'
import { createDocument } from '../../../model/defaults'
import { phasesOf } from '../../../model/phases'
import { FIXTURE_PHASES, phasesFixture } from '../../../model/phasesFixture'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { KEYBOARD_ENTRY } from '../../kit'
import { usePhaseBar } from '../../phases/store'
import { putWindowAway, showWindow, usePhasesWindow } from '../../phases/windowKept'
import { Card } from './Card'
import { Chip } from './Chip'

vi.mock('../../../export', async () => (await import('../../../commands/defs/standIns')).exportStandIn())
vi.mock('../../../persistence', async () => (await import('../../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../../scene/interaction', async () => (await import('../../../commands/defs/standIns')).interactionStandIn())

/* The card of the view "Phases" on the real stores and the app's own commands. */

let host: HTMLDivElement
let root: Root
const card = () => host.querySelector<HTMLElement>('[data-testid="phases-card"]')!
const lines = () => [...card().querySelectorAll('p')].map((line) => line.textContent)
const chip = () => host.querySelector<HTMLElement>('[data-testid="phases-chip"]')
const buttons = () => [...card().querySelectorAll('button')]

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

/** The view's card, and beside it the chip as the phases' host seats it while the window is put away. */
function InView() {
  const phases = useDoc((s) => phasesOf(s.doc))
  const away = usePhasesWindow((s) => s.away)
  return (
    <>
      <Card />
      {away && phases.length > 0 && <Chip phases={phases} />}
    </>
  )
}

async function draw(drawing = phasesFixture(), drawn = <InView />): Promise<void> {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, removing: null, keyboard: null })
  showWindow()
  await act(async () => root.render(drawn))
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the card of the view “Phases” on a drawing with no phases', () => {
  it('says what phases are and holds ONE button, named by the command that makes them; the undo key under it is the command’s own', async () => {
    await draw(sampleDocument())
    expect(card().querySelector('h2')?.textContent).toBe('Phases')
    expect(buttons().map((button) => button.textContent)).toEqual([getCommand('phase.start')!.title])
    expect(lines()[1]).toBe(`Makes “Today” and “Next”. Everything drawn so far is in “Today”. ${shortcutLabel('edit.undo')} takes them back.`)
    expect(shortcutLabel('edit.undo')).toMatch(/Z$/)
  })

  it('says where what is drawn next will be, on a drawing with no shape', async () => {
    await draw(createDocument('Nothing drawn'))
    expect(lines()[1]).toBe('Makes “Today” and “Next”. What you draw then is in “Today”.')
  })

  it('gives its one button the keyboard when it comes up while the keyboard is on the page', async () => {
    ;(document.activeElement as HTMLElement | null)?.blur()
    await draw(sampleDocument())
    expect(document.activeElement).toBe(buttons()[0])
  })

  it('leaves the keyboard where a person put it', async () => {
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    await draw(sampleDocument())
    const kept = document.activeElement === field
    field.remove()
    expect(kept).toBe(true)
  })

  it('makes the two phases by the one press, as one undo step, and stays in the view', async () => {
    await draw(sampleDocument())
    const before = doc()
    await act(async () => buttons()[0].click())
    expect(phasesOf(doc()).map((phase) => phase.name)).toEqual(['Today', 'Next'])
    expect(useUI.getState().factoryView).toBe('phases')
    // The phases are in their window now (the phases' own host draws it, with the first card): the view's card draws nothing.
    expect(host.querySelector('[data-testid="phases-card"]')).toBeNull()
    expect(usePhaseBar.getState().card).toBe(doc().id)
    act(() => useDoc.getState().undo())
    expect(doc()).toEqual(before)
    expect(card().dataset.state).toBe('none')
  })
})

describe('what the view “Phases” stands in its card’s place on a drawing with phases', () => {
  it('draws nothing a person sees while the phases’ window is in sight: no card, no chip, no button', async () => {
    await draw()
    expect(host.textContent).toBe('')
    expect(host.querySelector('.phv-card, button')).toBeNull()
  })

  it('draws nothing a person sees while the window is put away either: the chip is not the card’s', async () => {
    await draw(phasesFixture(), <Card />)
    act(() => putWindowAway())
    expect(host.textContent).toBe('')
    expect(host.querySelector('.phv-card, button')).toBeNull()
  })

  it('the chip while the window is put away: “Show phases” in sight, named “Show the phases’ window”, beside the phase in hand with its place', async () => {
    await draw()
    act(() => putWindowAway())
    const show = chip()!.querySelector<HTMLElement>('[data-testid="phases-show"]')!
    expect(show.textContent).toBe('Show phases')
    expect(show.getAttribute('aria-label')).toBe(getCommand('phase.window')!.title)
    expect(show.getAttribute('aria-label')).toBe('Show the phases’ window')
    // The key that moves the keyboard to the next part of the window finds the chip: what a key hid a key brings back.
    expect(chip()!.matches(KEYBOARD_ENTRY)).toBe(true)
    expect(chip()!.querySelector('[data-testid="phase-compact"] .ph-compact__at')?.textContent).toBe('All 3 phases')
    act(() => useUI.getState().showPhase(FIXTURE_PHASES.pilot))
    expect(chip()!.querySelector('.ph-compact__at')?.textContent).toBe('Pilot, 2 of 3')
  })

  it('the chip’s arrows still step the phases, by pointer and by the arrow keys, and the window stays away', async () => {
    await draw()
    act(() => putWindowAway())
    const [back, next] = [...chip()!.querySelectorAll<HTMLElement>('.ph-compact button')]
    act(() => next.click())
    expect(useUI.getState().phaseAt).toBe(FIXTURE_PHASES.today)
    act(() => next.click())
    expect(useUI.getState().phaseAt).toBe(FIXTURE_PHASES.pilot)
    act(() => back.click())
    expect(useUI.getState().phaseAt).toBe(FIXTURE_PHASES.today)
    act(() => void chip()!.querySelector('.ph-compact')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true })))
    expect(useUI.getState().phaseAt).toBe(FIXTURE_PHASES.scale)
    expect(usePhasesWindow.getState().away).toBe(true)
  })

  it('“Next phase” from the list of commands puts the keyboard on the chip’s picker while the window is away', async () => {
    await draw()
    act(() => putWindowAway())
    act(() => void runCommand('phase.next'))
    // The keyboard is put there a moment later, once the list of commands has given focus back.
    await act(() => new Promise<void>((later) => void setTimeout(later, 5)))
    expect(document.activeElement).toBe(chip()!.querySelector('.ph-compact'))
    expect(usePhaseBar.getState().keyboard).toBeNull()
  })

  it('the keyboard asked onto “Show phases” (the x pressed by a key) lands on the chip’s button', async () => {
    await draw()
    act(() => putWindowAway())
    act(() => usePhaseBar.setState({ keyboard: 'show' }))
    await act(() => new Promise<void>((later) => void setTimeout(later, 5)))
    expect(document.activeElement).toBe(chip()!.querySelector('[data-testid="phases-show"]'))
    expect(usePhaseBar.getState().keyboard).toBeNull()
  })

  it('“Show phases” pressed by a key takes the keyboard with it, onto the window’s phases; pressed by a pointer it asks nothing', async () => {
    await draw()
    act(() => putWindowAway())
    const show = (): HTMLElement => chip()!.querySelector<HTMLElement>('[data-testid="phases-show"]')!
    act(() => void show().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(usePhasesWindow.getState().away).toBe(false)
    expect(usePhaseBar.getState().keyboard).toBeNull()
    act(() => putWindowAway())
    act(() => show().click())
    expect(usePhaseBar.getState().keyboard).toBe('phases')
    usePhaseBar.setState({ keyboard: null })
  })

  it('“Show phases” brings the window back: the chip goes', async () => {
    await draw()
    act(() => putWindowAway())
    act(() => chip()!.querySelector<HTMLElement>('[data-testid="phases-show"]')!.click())
    expect(usePhasesWindow.getState().away).toBe(false)
    expect(chip()).toBeNull()
  })

  it('“Rename this phase” from the list of commands brings a window that was away', async () => {
    await draw()
    act(() => useUI.getState().showPhase(FIXTURE_PHASES.pilot))
    act(() => putWindowAway())
    act(() => void runCommand('phase.rename'))
    expect(usePhasesWindow.getState().away).toBe(false)
    expect(usePhaseBar.getState().renaming).toBe(FIXTURE_PHASES.pilot)
  })

  it('changes no document by being drawn, in sight or away', async () => {
    const drawing = phasesFixture()
    await draw(drawing)
    act(() => putWindowAway())
    expect(doc()).toBe(useDoc.getState().doc)
    expect(useDoc.getState().past.length).toBe(0)
  })
})
