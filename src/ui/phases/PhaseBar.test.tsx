// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { getCommand, runCommand } from '../../commands/registry'
import { doc, resetApp, select, ui } from '../../commands/defs/testkit'
import { pressPhase } from '../../commands/phaseShownTestkit'
import { useRun } from '../../factory/runStore'
import type { RunState } from '../../factory/runStore'
import { createDocument } from '../../model/defaults'
import { takenBackFrom } from '../../model/laterSaid'
import { phasesOf } from '../../model/phases'
import { FIXTURE_INSIDE, FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { UNSEEN_NAME, UNSEEN_NAME_SAID } from '../../testing/namesSaid'
import { USUAL } from '../settings/textSizeChoice'
import { changeShapeTo } from '../turnInto/change'
import { entryOf, offered } from '../wrap/chooser'
import { phaseFactChanged, registerBarPart, registerPhaseFact, registerWindowSeat } from './barParts'
import { PhaseRows } from './marks'
import { PhaseBar } from './PhaseBar'
import { windowWidth } from './barMath'
import { Picker } from './Picker'
import { askRemoval, rename, showFirstCard, usePhaseBar } from './store'
import { putWindowAway, showWindow } from './windowKept'
import { atTheEnd, firstCard, firstCardFromTheFirst } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* The bar in a DOM without layout: when it is drawn, what it says, what a press and a key do. Where it stands is the running app's. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
let host: HTMLElement
let root: Root

const find = (testId: string) => host.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
const radios = () => [...host.querySelectorAll<HTMLElement>('[role="radio"]')]
/** The picker's two arrows: the phase before, the phase after. */
const arrows = () => [...host.querySelectorAll<HTMLElement>('.ph-step')]
const key = (target: Element, name: string) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })))
/** The field in which a phase's name is typed. */
const nameField = () => host.querySelector('input')!
/** Types into the name's field as a person does: the whole text in the place of what stood there. */
const typeName = (text: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nameField(), text)
    nameField().dispatchEvent(new Event('input', { bubbles: true }))
  })
const names = () => phasesOf(doc()).map((phase) => phase.name)

beforeAll(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  Element.prototype.scrollIntoView ??= () => {}
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

function mount(drawing = phasesFixture()): void {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, showUI: true, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, fresh: null, removing: null, keyboard: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root.render(<PhaseBar />))
}

beforeEach(() => mount())
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('when the bar is drawn', () => {
  it('is not drawn on a drawing with no phases, in AI factory and in Basic: nothing of phases stands over it, nor the chip of a window that was put away', () => {
    const take = registerWindowSeat({ room: () => <i data-testid="seat-room" />, away: () => <b data-testid="seat-away" /> })
    act(() => putWindowAway())
    act(() => useDoc.getState().setDocument(createDocument()))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(host.innerHTML).toBe('')
    act(() => showWindow())
    take()
  })

  it('is drawn in Basic on a drawing with phases as in AI factory, whatever view AI factory was left in; not while the interface is hidden, nor while the stage is taken (`hidden`)', () => {
    act(() => useUI.setState({ appMode: 'basic', factoryView: 'bottleneck' }))
    expect(find('phase-bar')).not.toBeNull()
    expect(radios().map((radio) => radio.textContent)).toEqual(['Today', 'Pilot', 'Scale'])
    act(() => radios()[1].click())
    expect([ui().phaseAt, ui().appMode]).toEqual([PILOT, 'basic'])
    act(() => useUI.setState({ showUI: false }))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ appMode: 'factory', factoryView: 'phases' }))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ showUI: true }))
    act(() => root.render(<PhaseBar hidden />))
    expect(host.innerHTML).toBe('')
  })

  it('names the phase on the stage on a plate while presenting from the view Phases, with its place and what cannot happen as of it', () => {
    act(() => useUI.getState().showPhase(TODAY))
    act(() => useUI.setState({ showUI: false, presenting: true }))
    expect(find('phase-bar')).toBeNull()
    expect(find('phase-plate')?.querySelector('.ph-plate__name')?.textContent).toBe('Today')
    expect(find('phase-plate')?.querySelector('.ph-plate__at')?.textContent).toBe('1 of 3')
    const stop = registerPhaseFact(() => ({ say: '16 done a day', from: 'from “A day of tickets”' }))
    act(() => phaseFactChanged())
    expect(find('phase-plate')?.querySelector('.ph-plate__fact')?.textContent).toBe('16 done a day')
    expect(find('phase-plate')?.querySelector('.ph-plate__from')?.textContent).toBe('from “A day of tickets”')
    stop()
    expect(find('phase-plate')?.querySelector('.ph-plate__cannot')).toBeNull()
    act(() => useUI.getState().showPhase(PILOT))
    // The press took Pilot's story with it; a person takes Today's back while Pilot stays.
    act(() => useUI.getState().setScenario('s_ticket'))
    // A walk tells no story: what cannot happen is said once a step of the story is on the stage.
    expect(find('phase-plate')?.querySelector('.ph-plate__cannot')).toBeNull()
    act(() => useRun.setState({ run: {} as RunState['run'], beat: 0 }))
    expect(find('phase-plate')?.querySelector('.ph-plate__cannot')?.textContent).toBe(
      'The story “A ticket, from the board to production” has steps that cannot happen in “Pilot”. “Pilot: a reviewer agent reads it first” fits.',
    )
    act(() => useRun.setState({ run: null, beat: -1 }))
    act(() => useUI.getState().showPhase(null))
    expect(find('phase-plate')).toBeNull()
  })

  it('shows the phases by name in the view Phases, none in hand at first, with "All phases at once" pressed', () => {
    expect(radios().map((radio) => radio.textContent)).toEqual(['Today', 'Pilot', 'Scale'])
    expect(radios().filter((radio) => radio.getAttribute('aria-checked') === 'true')).toEqual([])
    expect(find('phase-all')?.getAttribute('aria-pressed')).toBe('true')
    expect(find('phase-news')?.textContent).toBe('Every phase is drawn and checked together. Press a phase to see it.')
  })

  it.each(['bottleneck', 'movie', 'x-added'] as const)('draws nothing of phases over the stage in the view %s: no bar, no chip, and no plate while presenting from it', (view) => {
    act(() => useUI.getState().showPhase(PILOT))
    act(() => useUI.setState({ factoryView: view }))
    expect(host.innerHTML).toBe('')
    act(() => useUI.setState({ showUI: false, presenting: true }))
    expect(host.innerHTML).toBe('')
  })

  it.each(['build', 'story', 'simulate', 'observe'] as const)('is drawn in the view %s as in the view Phases while the interface is shown, and presenting from it draws nothing of phases: no plate', (view) => {
    act(() => useUI.getState().showPhase(PILOT))
    act(() => useUI.setState({ factoryView: view }))
    expect(find('phase-bar')).not.toBeNull()
    expect(find('phase-named')?.textContent).toContain('Pilot')
    act(() => useUI.setState({ showUI: false, presenting: true }))
    expect(host.innerHTML).toBe('')
  })

  it('in Build draws what is registered as the window’s seat: its word to the stage’s room; while the window is put away the chip stands in its corner, in no band, there and in the view Phases, whose card says the word to the room', () => {
    const take = registerWindowSeat({ room: () => <i data-testid="seat-room" />, away: (phases) => <b data-testid="seat-away">{phases.length}</b> })
    act(() => useUI.setState({ factoryView: 'build' }))
    expect(find('seat-room')).not.toBeNull()
    expect(find('seat-away')).toBeNull()
    act(() => putWindowAway())
    expect(find('phase-bar')).toBeNull()
    expect(find('seat-away')?.textContent).toBe('3')
    expect(find('seat-away')?.closest<HTMLElement>('.ph-away')?.dataset.corner).toBe('bottomRight')
    expect(host.querySelector('.ph-band, [data-stage-bar]')).toBeNull()
    act(() => useUI.setState({ factoryView: 'phases' }))
    expect(find('seat-room')).toBeNull()
    expect(find('seat-away')?.closest<HTMLElement>('.ph-away')?.dataset.corner).toBe('bottomRight')
    expect(host.querySelectorAll('.ph-away')).toHaveLength(1)
    act(() => showWindow())
    take()
  })

  it('in Basic draws the window’s seat as in Build: its word to the stage’s room, and the chip in its corner, in no band, while the window is put away', () => {
    const take = registerWindowSeat({ room: () => <i data-testid="seat-room" />, away: (phases) => <b data-testid="seat-away">{phases.length}</b> })
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(find('seat-room')).not.toBeNull()
    expect(find('seat-away')).toBeNull()
    act(() => putWindowAway())
    expect(find('phase-bar')).toBeNull()
    expect(find('seat-away')?.closest<HTMLElement>('.ph-away')?.dataset.corner).toBe('bottomRight')
    expect(host.querySelector('.ph-band, [data-stage-bar]')).toBeNull()
    act(() => showWindow())
    expect(find('phase-bar')).not.toBeNull()
    take()
  })

  it('in the view Phases draws the bar with the interface shown, and the plate while presenting from it', () => {
    act(() => useUI.getState().showPhase(PILOT))
    expect(find('phase-bar')).not.toBeNull()
    expect(find('phase-plate')).toBeNull()
    act(() => useUI.setState({ showUI: false, presenting: true }))
    expect(find('phase-bar')).toBeNull()
    expect(find('phase-plate')).not.toBeNull()
  })
})

describe('what the bar does', () => {
  it('takes the pressed phase in hand and says what it brings', () => {
    act(() => radios()[1].click())
    expect(ui().phaseAt).toBe(PILOT)
    expect(radios()[1].getAttribute('aria-checked')).toBe('true')
    expect(find('phase-all')?.getAttribute('aria-pressed')).toBe('false')
    expect(find('phase-news')?.textContent).toMatch(/^Pilot: \d+ new, 1 taken away$/)
    act(() => find('phase-all')!.click())
    expect(ui().phaseAt).toBeNull()
  })

  it('counts a shape as changed the moment it is made another shape with the phase shown, and no longer after Undo or once that is taken back', () => {
    const REVIEW = 'n_review'
    const line = () => find('phase-news')?.textContent
    /** "Review" made a database by its row of "Change shape…", and let go: the line stands where nothing is selected. */
    const change = () =>
      act(() => {
        select([REVIEW])
        const theme = doc().settings.shapeTheme
        const row = entryOf(offered(theme, false, []), { concept: 'database' }, theme)
        if (row) changeShapeTo(row)
        select([])
      })
    act(() => pressPhase(PILOT))
    const before = line()
    expect(before).toMatch(/^Pilot: \d+ new, 1 taken away$/)
    change()
    expect(line()).toBe(`${before}, 1 changed`)
    act(() => useDoc.getState().undo())
    expect(line()).toBe(before)
    change()
    expect(line()).toBe(`${before}, 1 changed`)
    act(() => useDoc.getState().apply(takenBackFrom([REVIEW], PILOT)))
    expect(line()).toBe(before)
    act(() => pressPhase(null))
  })

  it('has a “+” straight after the names, named by the command that adds a phase: one press adds a phase after the last, takes it in hand and asks for its name where the names stood', () => {
    const add = find('phase-add')!
    expect(add.textContent).toBe('+')
    expect(add.getAttribute('aria-label')).toBe(getCommand('phase.add')!.title)
    expect(add.previousElementSibling?.className).toBe('ph-picker')
    act(() => add.click())
    const phases = phasesOf(doc())
    expect(phases.map((phase) => phase.name)).toEqual(['Today', 'Pilot', 'Scale', 'Phase 4'])
    expect(ui().phaseAt).toBe(phases[3].id)
    expect(usePhaseBar.getState().renaming).toBe(phases[3].id)
    const field = host.querySelector('input')!
    expect(field.value).toBe('Phase 4')
    // The "+" stays where it stood, after the field that took the names' place.
    expect(find('phase-add')!.previousElementSibling!.contains(field)).toBe(true)
  })

  it('has an arrow before the first name and one after the last, named by the commands of the phase before and the phase after: a press goes there, and neither is a tab stop', () => {
    const [back, next] = arrows()
    expect([back.textContent, next.textContent]).toEqual(['‹', '›'])
    expect([back.getAttribute('aria-label'), next.getAttribute('aria-label')]).toEqual([getCommand('phase.back')!.title, getCommand('phase.next')!.title])
    expect([back.tabIndex, next.tabIndex]).toEqual([-1, -1])
    expect(back.nextElementSibling!.contains(radios()[0])).toBe(true)
    expect(next.previousElementSibling!.contains(radios()[2])).toBe(true)
    act(() => radios()[1].click())
    act(() => next.click())
    expect(ui().phaseAt).toBe(SCALE)
    act(() => back.click())
    act(() => back.click())
    expect(ui().phaseAt).toBe(TODAY)
    expect(find('phase-add')!.previousElementSibling!.contains(next)).toBe(true)
  })

  it.each([
    ['where the names stand side by side', true],
    ['where one name stands with its place (the chip’s form)', false],
  ])('renames nothing on a double press on an arrow %s: two quick presses are two steps', (_, fits) => {
    act(() => useUI.getState().showPhase(TODAY))
    if (!fits) act(() => root.render(<Picker phases={phasesOf(doc())} inHand={phasesOf(doc())[0]} fits={false} />))
    const [, next] = arrows()
    act(() => next.click())
    act(() => next.click())
    act(() => void next.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    expect(ui().phaseAt).toBe(SCALE)
    expect(usePhaseBar.getState().renaming).toBeNull()
  })

  it('stops at the ends and says so: the arrow after the last name on the last phase, the arrow before the first on the first; no phase is made and the names do not go round', () => {
    const [back, next] = arrows()
    act(() => radios()[2].click())
    act(() => next.click())
    expect(ui().phaseAt).toBe(SCALE)
    expect(ui().toasts.at(-1)?.message).toBe(atTheEnd('Scale', 1))
    expect(phasesOf(doc())).toHaveLength(3)
    act(() => radios()[0].click())
    act(() => back.click())
    expect(ui().phaseAt).toBe(TODAY)
    expect(ui().toasts.at(-1)?.message).toBe(atTheEnd('Today', -1))
  })

  it('where one name stands with its place (the chip’s form) the arrows and the arrow keys stop at the ends and say so', () => {
    const phases = phasesOf(doc())
    act(() => useUI.getState().showPhase(SCALE))
    act(() => root.render(<Picker phases={phases} inHand={phases[2]} fits={false} />))
    act(() => arrows()[1].click())
    expect(ui().phaseAt).toBe(SCALE)
    expect(ui().toasts.at(-1)?.message).toBe(atTheEnd('Scale', 1))
    act(() => useUI.setState({ toasts: [] }))
    key(find('phase-compact')!, 'ArrowRight')
    expect(ui().phaseAt).toBe(SCALE)
    expect(ui().toasts.at(-1)?.message).toBe(atTheEnd('Scale', 1))
    act(() => useUI.getState().showPhase(TODAY))
    act(() => root.render(<Picker phases={phases} inHand={phases[0]} fits={false} />))
    key(find('phase-compact')!, 'ArrowLeft')
    expect(ui().phaseAt).toBe(TODAY)
    expect(ui().toasts.at(-1)?.message).toBe(atTheEnd('Today', -1))
  })

  it('keeps both arrows in the picker at every phase, in both forms: at the first phase the arrow to the phase before rests and at the last the arrow to the phase after; with all phases at once neither rests', () => {
    const phases = phasesOf(doc())
    const resting = () => arrows().map((arrow) => arrow.hasAttribute('data-resting'))
    for (const fits of [true, false]) {
      const shown = (inHand: (typeof phases)[number] | undefined) => act(() => root.render(<Picker phases={phases} inHand={inHand} fits={fits} />))
      expect([phases[0], phases[1], phases[2], undefined].map((inHand) => (shown(inHand), resting()))).toEqual([
        [true, false],
        [false, false],
        [false, true],
        [false, false],
      ])
    }
  })

  it('where one name stands with its place the name keeps the room of every line these phases can say, one a line: each phase with its place, and all of them at once', () => {
    const phases = phasesOf(doc())
    act(() => root.render(<Picker phases={phases} inHand={phases[1]} fits={false} />))
    const name = find('phase-compact')!.querySelector('.ph-compact__at')!
    expect(name.textContent).toBe('Pilot, 2 of 3')
    expect(name.getAttribute('data-room')?.split('\n')).toEqual(['Today, 1 of 3', 'Pilot, 2 of 3', 'Scale, 3 of 3', 'All 3 phases'])
  })

  it('stands three long names side by side, whole where the row has room, each cut to the letters it has room for where it has not, and told whole to a screen reader; a press on each picks its phase', () => {
    const long = ['Today as the teams work it now', 'Pilot with two teams in Europe', 'Scale to every team everywhere']
    const ids = [TODAY, PILOT, SCALE]
    act(() => void useDoc.getState().setPhases(ids.map((id, at) => ({ id, name: long[at] }))))
    // No layout: the row has all the room.
    expect(radios().map((radio) => radio.textContent)).toEqual(long)
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual(long)
    for (const at of [2, 1, 0]) {
      act(() => radios()[at].click())
      expect(ui().phaseAt).toBe(ids[at])
    }
    // Six letters and the mark, the fewest the window hands a name: the cut does not end on a space.
    const phases = phasesOf(doc())
    act(() => root.render(<Picker phases={phases} inHand={phases[0]} fits letters={7} />))
    expect(radios().map((radio) => radio.textContent)).toEqual(['Today…', 'Pilot…', 'Scale…'])
    expect(radios().map((radio) => radio.getAttribute('aria-label'))).toEqual(long)
  })

  it('says that nothing is there yet where the phase in hand has no shape of the open diagram', () => {
    act(() => void useDoc.getState().setPhaseOf({ nodes: Object.keys(doc().nodes), edges: [] }, { phase: PILOT, until: null }))
    act(() => radios()[0].click())
    expect(find('phase-news')?.textContent).toBe('Nothing is there yet in “Today”.')
  })

  it('says in one line when the story in hand cannot be told as of the phase, and names the one that fits', () => {
    act(() => useUI.setState({ scenarioId: 's_ticket' }))
    act(() => radios()[0].click())
    expect(find('phase-story')).toBeNull()
    act(() => radios()[2].click())
    // The press took Scale's story with it: the line is for the story a person chooses while the phase stays.
    expect(find('phase-story')).toBeNull()
    act(() => useUI.getState().setScenario('s_ticket'))
    expect(find('phase-story')?.textContent).toBe('The story “A ticket, from the board to production” has steps that cannot happen in “Scale”. “Scale: a pipeline deploys the change” fits.')
  })

  it('says no line about a story in Basic, which shows none, and the line again back in AI factory', () => {
    act(() => radios()[2].click())
    act(() => useUI.getState().setScenario('s_ticket'))
    expect(find('phase-story')).not.toBeNull()
    act(() => useUI.setState({ appMode: 'basic' }))
    expect(find('phase-bar')).not.toBeNull()
    expect([find('phase-story'), find('phase-story-fits')]).toEqual([null, null])
    act(() => useUI.setState({ appMode: 'factory' }))
    expect(find('phase-story')).not.toBeNull()
  })

  it('takes the story that fits in hand by one press beside that line, and the line goes', () => {
    act(() => radios()[2].click())
    act(() => useUI.getState().setScenario('s_ticket'))
    expect(find('phase-story-fits')?.textContent).toBe('Switch to that story')
    act(() => find('phase-story-fits')?.click())
    expect(ui().scenarioId).toBe('s_ticket_scale')
    expect(usePhaseBar.getState().keyboard).toBe('phases')
    expect(find('phase-story')).toBeNull()
    expect(find('phase-story-fits')).toBeNull()
  })

  it('shows a long name whole on the bar where the row has room; where it is cut, it stays whole for its tooltip and for a screen reader', () => {
    const long = 'Scale to every team in Europe'
    act(() => void useDoc.getState().setPhases([{ id: SCALE, name: long }]))
    expect(radios()[2].textContent).toBe(long)
    const phases = phasesOf(doc())
    act(() => root.render(<Picker phases={phases} inHand={phases[0]} fits letters={16} />))
    expect(radios()[2].textContent).toBe('Scale to every…')
    expect(radios()[2].getAttribute('aria-label')).toBe(long)
  })

  it('is as wide as its names need whole and never narrower than 640 px: the same with a phase in hand, with a selection and while a name is typed, and wider once a longer name is taken', () => {
    const width = () => find('phase-bar')!.style.width
    expect(width()).toBe('640px')
    act(() => radios()[1].click())
    act(() => select(['n_reviewer_agent']))
    expect(width()).toBe('640px')
    act(() => rename(SCALE))
    typeName('Scale to every team in every country')
    expect(width()).toBe('640px')
    key(nameField(), 'Enter')
    const asked = windowWidth(names(), USUAL.step)
    expect(asked).toBeGreaterThan(640)
    expect(width()).toBe(`${asked}px`)
    act(() => radios()[0].click())
    expect(width()).toBe(`${asked}px`)
  })

  it('renames on Shift+Enter, on F2 and on a double click on a name; Enter takes the name, Escape leaves it', () => {
    act(() => radios()[1].click())
    key(radios()[1], 'Enter')
    expect(usePhaseBar.getState().renaming).toBeNull()
    act(() => void radios()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })))
    expect(usePhaseBar.getState().renaming).toBe(PILOT)
    key(host.querySelector('input')!, 'Escape')
    expect(usePhaseBar.getState().renaming).toBeNull()
    key(radios()[1], 'F2')
    expect(usePhaseBar.getState().renaming).toBe(PILOT)
    const field = host.querySelector('input')!
    expect(field.value).toBe('Pilot')
    key(field, 'Escape')
    expect(usePhaseBar.getState().renaming).toBeNull()
    expect(phasesOf(doc())[1].name).toBe('Pilot')
    act(() => void radios()[2].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    expect(usePhaseBar.getState().renaming).toBe(SCALE)
  })

  describe('when the phase is given another name while its field is open', () => {
    const givenAnother = () => act(() => void useDoc.getState().setPhases([{ id: PILOT, name: 'Trial' }]))

    it.each([
      ['Return', () => key(nameField(), 'Enter')],
      ['a press elsewhere', () => act(() => nameField().blur())],
    ])('shows that name, whole selected, and keeps it on %s with nothing typed: no step of Undo is made', (_, leave) => {
      act(() => rename(PILOT))
      givenAnother()
      expect([nameField().value, nameField().selectionStart, nameField().selectionEnd]).toEqual(['Trial', 0, 5])
      const steps = useDoc.getState().past.length
      leave()
      expect(usePhaseBar.getState().renaming).toBeNull()
      expect(names()[1]).toBe('Trial')
      expect(useDoc.getState().past).toHaveLength(steps)
    })

    it('keeps that name on Escape, whatever was typed', () => {
      act(() => rename(PILOT))
      typeName('Half a na')
      givenAnother()
      expect(nameField().value).toBe('Half a na')
      key(nameField(), 'Escape')
      expect(names()[1]).toBe('Trial')
    })

    it('takes the first name again where a person typed it', () => {
      act(() => rename(PILOT))
      givenAnother()
      typeName('Pilot')
      key(nameField(), 'Enter')
      expect(names()[1]).toBe('Pilot')
    })

    it('closes with the phase when that is removed, writes nothing, and opens on none when Undo brings the phase back', () => {
      act(() => rename(PILOT))
      typeName('Half a na')
      act(() => void useDoc.getState().removePhase(PILOT, 'before'))
      expect([host.querySelector('input'), names()]).toEqual([null, ['Today', 'Scale']])
      act(() => useDoc.getState().undo())
      expect([host.querySelector('input'), names()]).toEqual([null, ['Today', 'Pilot', 'Scale']])
    })
  })

  it('keeps the field open, and says why, when a typed name is another phase’s', () => {
    act(() => rename(PILOT))
    typeName('today')
    key(nameField(), 'Enter')
    expect(usePhaseBar.getState().renaming).toBe(PILOT)
    expect(phasesOf(doc())[1].name).toBe('Pilot')
    expect(ui().toasts.at(-1)?.tone).toBe('error')
  })

  it('says why in the model’s own sentence, with a mark that is not seen written out by its number', () => {
    act(() => void useDoc.getState().setPhases([{ id: TODAY, name: UNSEEN_NAME }]))
    act(() => rename(PILOT))
    typeName(UNSEEN_NAME)
    key(nameField(), 'Enter')
    expect(phasesOf(doc())[1].name).toBe('Pilot')
    expect(ui().toasts.at(-1)?.message).toBe(`There is a phase “${UNSEEN_NAME_SAID}” already: no two phases have the same name.`)
  })

  it('shows "Comes in with" and "Gone from" while something is selected, with what the selection has in common', () => {
    expect(find('phase-marks')).toBeNull()
    act(() => select(['n_reviewer_agent']))
    expect(find('phase-marks')?.textContent).toContain('Comes in with')
    expect(host.querySelector('#phase-comes-in')?.textContent).toContain('Pilot')
    expect(host.querySelector('#phase-gone-from')?.textContent).toContain('it stays')
    act(() => select(['n_reviewer_agent', 'n_ticket']))
    expect(host.querySelector('#phase-comes-in')?.textContent).toContain('several')
  })

  it('the options have the same two fields as rows, with what the bar shows, and nothing on a drawing with no phases', () => {
    act(() => select(['n_reviewer_agent']))
    act(() => root.render(<PhaseRows />))
    expect(host.textContent).toBe('Comes in withPilotGone fromit stays')
    // Each row is found by its class: the road of “Selected shapes come in with a phase…” outside the view.
    expect([...host.querySelectorAll('.k-field')].map((row) => row.className.split(' ').at(-1))).toEqual(['ph-mark-comes-in', 'ph-mark-gone-from'])
    act(() => resetApp(createDocument()))
    expect(host.textContent).toBe('')
  })

  it('shows the first card until "Got it"', () => {
    act(() => useUI.getState().showPhase(PILOT))
    act(() => showFirstCard(doc().id))
    expect(find('phase-card')?.textContent).toContain('Everything drawn so far is in “Today”. What you draw now comes in with “Pilot”.')
    act(() => find('phase-card')!.querySelector('button')!.click())
    expect(find('phase-card')).toBeNull()
  })

  it('the first card names the phase in hand at every moment: after a press on a name, an arrow, a new phase and its name’s Return, a rename and a removal; with the first phase in hand or none it says where to draw first', () => {
    const says = () => find('phase-card')!.querySelector('p')!.textContent
    act(() => useUI.getState().showPhase(PILOT))
    act(() => showFirstCard(doc().id))
    expect(says()).toBe(firstCard('Today', 'Pilot'))
    act(() => radios()[2].click())
    expect(says()).toBe(firstCard('Today', 'Scale'))
    act(() => arrows()[0].click())
    expect(says()).toBe(firstCard('Today', 'Pilot'))
    act(() => find('phase-add')!.click())
    const added = ui().phaseAt!
    key(host.querySelector('input')!, 'Enter')
    expect(says()).toBe(firstCard('Today', 'Phase 4'))
    act(() => void useDoc.getState().setPhases([{ id: added, name: 'Later' }]))
    expect(says()).toBe(firstCard('Today', 'Later'))
    // Its phase removed, the phase that took its changes is in hand; with the first in hand what is drawn is there from the first.
    act(() => askRemoval(added))
    act(() => document.querySelector<HTMLElement>('[data-testid="phase-merge-before"]')!.click())
    expect(ui().phaseAt).toBe(SCALE)
    expect(says()).toBe(firstCard('Today', 'Scale'))
    act(() => radios()[0].click())
    expect(says()).toBe(firstCardFromTheFirst('Today', 'Pilot'))
    act(() => useUI.getState().showPhase(null))
    expect(says()).toBe(firstCardFromTheFirst('Today', 'Pilot'))
  })

  it('offers, on the first card, to have the shapes marked planned come in with the second phase: one undo step, and the marks stay', () => {
    act(() => useDoc.getState().updateNodes(['n_ticket', 'n_build'], (node) => ({ factory: { ...node.factory, facts: { status: 'planned' } } })))
    act(() => showFirstCard(doc().id))
    const offer = find('phase-planned')!
    expect(offer.textContent).toBe('2 shapes are marked planned: have them come in with “Pilot”')
    const steps = useDoc.getState().past.length
    act(() => offer.click())
    expect(doc().nodes.n_ticket.phase).toBe(PILOT)
    expect(doc().nodes.n_build.phase).toBe(PILOT)
    expect(doc().nodes.n_ticket.factory?.facts?.status).toBe('planned')
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(find('phase-planned')).toBeNull()
  })

  it('asks before a phase is removed where its changes go, each way in the model’s counts with what it will delete, and removes it only on the press', () => {
    act(() => askRemoval(PILOT))
    const question = document.querySelector('[data-testid="phase-question"]')!
    const way = (into: string) => question.querySelector(`[data-testid="phase-way-${into}"]`)!.textContent
    expect(way('before')).toContain('Merge into “Today”')
    expect(way('before')).toContain('“Pilot” holds 3 shapes and 3 connectors. They will come in with “Today”.')
    expect(way('before')).toContain('1 connector is in no other phase and will be deleted: “Build to Review”.')
    expect(way('after')).toContain('Merge into “Scale”')
    expect(way('after')).toContain('“Pilot” holds 3 shapes and 3 connectors. 2 shapes and 2 connectors of them will come in with “Scale”.')
    expect(way('after')).toContain('1 connector is gone from “Pilot”. It will be gone from “Scale”.')
    expect(way('after')).toContain('1 shape and 1 connector are in no other phase and will be deleted: “Checklist”')
    expect(question.textContent).not.toContain('No shape and no connector is deleted.')
    expect(question.textContent).toContain('brings the phase back, and everything that was deleted with it.')
    expect(phasesOf(doc()).length).toBe(3)
    const shapes = Object.keys(doc().nodes).length
    act(() => document.querySelector<HTMLElement>('[data-testid="phase-merge-after"]')!.click())
    expect(phasesOf(doc()).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(doc().nodes.n_reviewer_agent.phase).toBe(SCALE)
    expect(Object.keys(doc().nodes).length).toBe(shapes)
    expect(doc().diagrams![FIXTURE_INSIDE].nodes.n_reviewer_agent_checklist).toBeUndefined()
    // The window stands on the phase that took the changes.
    expect(ui().phaseAt).toBe(SCALE)
    expect(document.querySelector('[data-testid="phase-question"]')).toBeNull()
  })

  it('says under each way what becomes of a size that counts from the removed phase on: from the phase that the way merges into', () => {
    act(() => useDoc.getState().apply((draft) => void (draft.nodes.n_build.later = [{ from: PILOT, size: { width: 222 } }])))
    act(() => askRemoval(PILOT))
    const way = (into: string) => document.querySelector(`[data-testid="phase-way-${into}"]`)!.textContent
    expect(way('before')).toContain('1 shape resized from “Pilot” on will be resized from “Today” on: “Build”.')
    expect(way('after')).toContain('1 shape resized from “Pilot” on will be resized from “Scale” on: “Build”.')
    act(() => document.querySelector<HTMLElement>('[data-testid="phase-merge-after"]')!.click())
    expect(doc().nodes.n_build.later).toEqual([{ from: SCALE, size: { width: 222 } }])
  })

  it('puts the keyboard on the phase before, the first way: its press merges into it; a way is offered only where its phase is there', () => {
    const ways = () => [...document.querySelectorAll('[data-testid^="phase-merge-"], [data-testid="phase-remove-now"]')].map((button) => button.getAttribute('data-testid'))
    act(() => askRemoval(PILOT))
    expect(ways()).toEqual(['phase-merge-before', 'phase-merge-after'])
    const before = document.querySelector<HTMLElement>('[data-testid="phase-merge-before"]')!
    expect(document.activeElement).toBe(before)
    act(() => before.click())
    expect(phasesOf(doc()).map((phase) => phase.name)).toEqual(['Today', 'Scale'])
    expect(doc().nodes.n_reviewer_agent.phase).toBeUndefined()
    expect(ui().phaseAt).toBe(TODAY)
    // Of the two that are left the first has no phase before it and the last none after it; the only phase has neither.
    act(() => askRemoval(TODAY))
    expect(ways()).toEqual(['phase-merge-after'])
    act(() => askRemoval(SCALE))
    expect(ways()).toEqual(['phase-merge-before'])
    act(() => document.querySelector<HTMLElement>('[data-testid="phase-merge-before"]')!.click())
    act(() => askRemoval(TODAY))
    expect(ways()).toEqual(['phase-remove-now'])
  })

  it('mounts the parts other seats register on the bar, and none of them where no phase holds the stage', () => {
    const takes = [registerBarPart({ id: 'number', order: 1, render: () => <span data-testid="part-number">Lead time 3 days</span> }), registerBarPart({ id: 'roadmap', order: 2, render: () => <span data-testid="part-roadmap">Roadmap</span> })]
    act(() => radios()[0].click())
    expect(find('part-number')).not.toBeNull()
    expect(find('part-roadmap')).not.toBeNull()
    act(() => useUI.setState({ factoryView: 'bottleneck' }))
    expect(find('part-number')).toBeNull()
    expect(find('part-roadmap')).toBeNull()
    act(() => useUI.setState({ factoryView: 'phases' }))
    act(() => takes.forEach((take) => take()))
    expect(find('part-roadmap')).toBeNull()
    expect(ui().phaseAt).toBe(TODAY)
  })
})

describe('a phase that the “+” made', () => {
  const THREE = ['Today', 'Pilot', 'Scale']
  const press = () => act(() => find('phase-add')!.click())
  const store = () => useDoc.getState()

  it.each([
    ['a phase', PILOT],
    ['all phases at once', null],
  ])('is taken back by Escape in its name’s field, whatever was typed: the drawing is the one from before the press, nothing of the phase is left to undo or to redo, and what was in hand before (%s) is in hand again', (_, inHand) => {
    act(() => useUI.getState().showPhase(inHand))
    const { doc: before, past, dirty } = store()
    press()
    typeName('Later')
    key(nameField(), 'Escape')
    expect(store().doc).toBe(before)
    expect(store().past).toBe(past)
    expect(store().future).toEqual([])
    expect(store().dirty).toBe(dirty)
    expect(store().inGesture()).toBe(false)
    expect(ui().phaseAt).toBe(inHand)
    expect(usePhaseBar.getState()).toMatchObject({ renaming: null, fresh: null, keyboard: 'phases' })
    expect(radios().map((radio) => radio.textContent)).toEqual(THREE)
  })

  it.each([
    ['Return', () => key(nameField(), 'Enter')],
    ['a field that is left', () => act(() => nameField().blur())],
  ])('is one step of Undo with the name typed for it, on %s: Undo takes the phase and its name, Redo brings both back', (_, leave) => {
    const steps = store().past.length
    press()
    typeName('Later')
    leave()
    expect(names()).toEqual([...THREE, 'Later'])
    expect(store().past).toHaveLength(steps + 1)
    expect(store().inGesture()).toBe(false)
    act(() => store().undo())
    expect(names()).toEqual(THREE)
    act(() => store().redo())
    expect(names()).toEqual([...THREE, 'Later'])
  })

  it('stays to be named, its step open, while a typed name is another phase’s; Escape then takes it back', () => {
    press()
    typeName('today')
    key(nameField(), 'Enter')
    expect(ui().toasts.at(-1)?.tone).toBe('error')
    expect(usePhaseBar.getState().fresh?.phase).toBe(ui().phaseAt)
    key(nameField(), 'Escape')
    expect(names()).toEqual(THREE)
  })

  it.each([
    ['in a view that shows every phase', () => useUI.setState({ factoryView: 'bottleneck' })],
    ['while the interface is hidden', () => useUI.setState({ showUI: false })],
    ['while the stage is taken (`hidden`)', () => root.render(<PhaseBar hidden />)],
  ])('stands as it is, one step, where its name’s field is no longer drawn: %s', (_, go) => {
    const steps = store().past.length
    press()
    act(go)
    expect(usePhaseBar.getState().fresh).toBeNull()
    expect(store().inGesture()).toBe(false)
    expect(store().past).toHaveLength(steps + 1)
    expect(names()).toEqual([...THREE, 'Phase 4'])
  })

  it('stands as it is, one step, when the page is left while its name is open (the tab hidden): saving does not wait on a field that nobody is at', () => {
    const steps = store().past.length
    press()
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    try {
      act(() => void document.dispatchEvent(new Event('visibilitychange')))
    } finally {
      Reflect.deleteProperty(document, 'visibilityState')
    }
    expect(usePhaseBar.getState().fresh).toBeNull()
    expect(store().inGesture()).toBe(false)
    expect(store().past).toHaveLength(steps + 1)
    expect(names()).toEqual([...THREE, 'Phase 4'])
  })

  it('stands, a step of its own, when the “+” is pressed again while its name is open: Escape takes back the second alone, and the first is in hand again', () => {
    const steps = store().past.length
    press()
    const first = ui().phaseAt
    press()
    expect(names()).toEqual([...THREE, 'Phase 4', 'Phase 5'])
    expect(store().past).toHaveLength(steps + 1)
    key(nameField(), 'Escape')
    expect(names()).toEqual([...THREE, 'Phase 4'])
    expect(ui().phaseAt).toBe(first)
    expect(store().past).toHaveLength(steps + 1)
  })

  it('joins a step that is open already and is a phase like any other from the press: Escape keeps it, and the step is its holder’s to close', () => {
    const steps = store().past.length
    act(() => store().begin())
    press()
    expect(usePhaseBar.getState().fresh).toBeNull()
    key(nameField(), 'Escape')
    expect(names()).toEqual([...THREE, 'Phase 4'])
    expect(store().inGesture()).toBe(true)
    act(() => store().commit())
    expect(store().past).toHaveLength(steps + 1)
  })

  it('asked for from a view that shows every phase by “Add a phase”, is fresh in the view Phases as after the “+”: Escape takes it back', async () => {
    act(() => useUI.setState({ factoryView: 'bottleneck' }))
    await act(async () => void runCommand('phase.add'))
    expect(ui().factoryView).toBe('phases')
    expect(usePhaseBar.getState().fresh?.phase).toBe(ui().phaseAt)
    key(nameField(), 'Escape')
    expect(names()).toEqual(THREE)
  })
})
