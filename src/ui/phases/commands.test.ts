// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { doc, resetApp, sampleDocument, select, toasts, ui } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { allCommands, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { phasesOf } from '../../model/phases'
import { createDocument } from '../../model/defaults'
import { FIXTURE_PHASES, phasesFixture } from '../../model/phasesFixture'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { comeInWith } from './actions'
import { usePhaseBar } from './store'
import { atTheEnd, NO_PHASES } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/* The phases' commands as the app registers them: what each does, what it says when it cannot run, and that none has a key. */

const { today: TODAY, pilot: PILOT, scale: SCALE } = FIXTURE_PHASES
const IDS = ['phase.start', 'phase.next', 'phase.back', 'phase.everything', 'phase.add', 'phase.comesIn', 'phase.leaves', 'phase.always', 'phase.rename', 'phase.earlier', 'phase.later', 'phase.remove', 'phase.window', 'phase.windowHide', 'phase.windowMove', 'phase.windowHome', 'phase.chipCorner']
const names = () => phasesOf(doc()).map((phase) => phase.name)

beforeAll(() => {
  useUI.setState({ appMode: 'factory' })
  registerAllCommands()
})

function start(drawing = phasesFixture()): void {
  resetApp(drawing)
  useUI.setState({ appMode: 'factory', factoryView: 'phases', phaseAt: null, toasts: [] })
  usePhaseBar.setState({ card: null, renaming: null, removing: null, keyboard: null })
}

beforeEach(() => start())

describe('the phases’ commands', () => {
  it('are seventeen, in AI factory, each with no key of its own', () => {
    const mine = allCommands().filter((command) => command.id.startsWith('phase.'))
    expect(mine.map((command) => command.id)).toEqual(IDS)
    expect(mine.filter((command) => (command.keys ?? []).length > 0)).toEqual([])
  })

  it('are the same seventeen in Basic, each with the title, the hint and the keywords that it has in AI factory', () => {
    const said = () => allCommands().flatMap((command) => (command.id.startsWith('phase.') ? [[command.id, command.title, command.keywords, commandHint(command.id)]] : []))
    const inFactory = said()
    useUI.setState({ appMode: 'basic' })
    expect(said()).toEqual(inFactory)
    expect(said().map(([id]) => id)).toEqual(IDS)
  })

  it('in Basic on a drawing with no phases only “Add phases to this drawing” can run: the other sixteen are grey and say that the drawing has no phases yet', () => {
    start(sampleDocument())
    useUI.setState({ appMode: 'basic' })
    const mine = allCommands().filter((command) => command.id.startsWith('phase.'))
    expect(mine.filter((command) => isEnabled(command)).map((command) => [command.id, command.title])).toEqual([['phase.start', 'Add phases to this drawing']])
    for (const id of IDS.filter((one) => one !== 'phase.start')) expect(commandUnavailable(id), id).toBe(NO_PHASES)
  })

  it('“Add phases to this drawing” in Basic makes Today and Next as ONE undo step, takes Next in hand, puts the first card up and stays in Basic, in the view that AI factory was left in', () => {
    start(sampleDocument())
    useUI.setState({ appMode: 'basic', factoryView: 'build' })
    const before = doc()
    const steps = useDoc.getState().past.length
    runCommand('phase.start')
    expect(names()).toEqual(['Today', 'Next'])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect([ui().appMode, ui().factoryView]).toEqual(['basic', 'build'])
    expect(ui().phaseAt).toBe(phasesOf(doc())[1].id)
    expect(ui().phaseHolds?.phase).toBe(phasesOf(doc())[1].id)
    expect(usePhaseBar.getState().card).toBe(doc().id)
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect([ui().appMode, ui().factoryView]).toEqual(['basic', 'build'])
  })

  it('the commands of the window and of the phase in hand run where the person is in Basic: none changes the interface or the view that AI factory was left in', () => {
    useUI.setState({ appMode: 'basic', factoryView: 'bottleneck' })
    for (const id of ['phase.next', 'phase.next', 'phase.back', 'phase.everything', 'phase.windowHide', 'phase.window', 'phase.windowMove', 'phase.start']) {
      expect(runCommand(id), id).toBe(true)
      expect([id, ui().appMode, ui().factoryView]).toEqual([id, 'basic', 'bottleneck'])
    }
    runCommand('phase.next')
    expect(ui().phaseHolds?.phase).toBe(TODAY)
  })

  it('“Add phases to this drawing” makes Today and Next as ONE undo step, takes Next in hand and puts the first card up', () => {
    start(sampleDocument())
    const before = doc()
    const steps = useDoc.getState().past.length
    expect(getCommand('phase.start')?.title).toBe('Add phases to this drawing')
    runCommand('phase.start')
    expect(names()).toEqual(['Today', 'Next'])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(ui().phaseAt).toBe(phasesOf(doc())[1].id)
    expect(usePhaseBar.getState().card).toBe(doc().id)
    // On a drawing that has phases the same command is named by what it does there and makes none: it puts the keyboard on the bar.
    expect(getCommand('phase.start')?.title).toBe('Choose a phase with the arrow keys')
    usePhaseBar.setState({ keyboard: null })
    runCommand('phase.start')
    expect(names()).toEqual(['Today', 'Next'])
    expect(usePhaseBar.getState().keyboard).toBe('phases')
    useDoc.getState().undo()
    expect(doc()).toEqual(before)
    expect(getCommand('phase.start')?.title).toBe('Add phases to this drawing')
  })

  it('on a drawing with no shape “Add phases to this drawing” takes Today in hand, so that today’s factory is drawn into it', () => {
    start(createDocument('Nothing drawn'))
    runCommand('phase.start')
    expect(names()).toEqual(['Today', 'Next'])
    expect(ui().phaseAt).toBe(phasesOf(doc())[0].id)
    expect(useDoc.getState().phaseForNew).toBe(phasesOf(doc())[0].id)
  })

  it('“Add phases to this drawing” makes them where the person is when a phase holds there, and goes to Phases first from a view that shows every phase', () => {
    start(sampleDocument())
    useUI.setState({ factoryView: 'phases' })
    runCommand('phase.start')
    expect([names(), ui().factoryView]).toEqual([['Today', 'Next'], 'phases'])
    for (const view of ['build', 'simulate'] as const) {
      start(sampleDocument())
      useUI.setState({ factoryView: view })
      runCommand('phase.start')
      expect([names(), ui().factoryView], view).toEqual([['Today', 'Next'], 'phases'])
    }
    runCommand('phase.next')
    expect(ui().factoryView).toBe('phases')
  })

  it('say why they cannot run on a drawing with no phases', () => {
    start(sampleDocument())
    for (const id of IDS.slice(1)) {
      expect(isEnabled(getCommand(id)!), id).toBe(false)
      expect(commandUnavailable(id), id).toBe('This drawing has no phases yet')
    }
  })

  it('say what is missing: a phase in hand, a selection, a view in which a phase holds the stage', () => {
    expect(commandUnavailable('phase.rename')).toBe('Choose a phase first')
    expect(commandUnavailable('phase.always')).toBe('Select shapes or connectors first')
    ui().showPhase(TODAY)
    expect(commandUnavailable('phase.earlier')).toBe('This is the first phase')
    ui().showPhase(SCALE)
    expect(commandUnavailable('phase.later')).toBe('This is the last phase')
    for (const view of ['bottleneck', 'movie'] as const) {
      useUI.setState({ factoryView: view })
      for (const id of ['phase.rename', 'phase.earlier', 'phase.later', 'phase.remove']) expect(commandUnavailable(id), `${id} in ${view}`).toBe('Open the tab “Phases” first')
    }
    for (const view of ['phases', 'build'] as const) {
      useUI.setState({ factoryView: view })
      expect(commandUnavailable('phase.remove'), view).toBeUndefined()
    }
  })

  it('the three commands of the selected shapes run in every view: outside the view the options hold the two fields', () => {
    select(['n_reviewer_agent'])
    for (const view of ['build', 'story', 'simulate', 'phases'] as const) {
      useUI.setState({ factoryView: view })
      for (const id of ['phase.comesIn', 'phase.leaves', 'phase.always']) expect(commandUnavailable(id), `${id} in ${view}`).toBeUndefined()
    }
    useUI.setState({ factoryView: 'build' })
    runCommand('phase.always')
    expect(doc().nodes.n_reviewer_agent.phase).toBeUndefined()
  })

  it('where no window of phases is in sight the two commands that end in “…” open the options and put the keyboard on their row there, not on a bar', () => {
    useUI.setState({ factoryView: 'bottleneck', showUI: true, sidePanel: 'agent' })
    select(['n_ticket'])
    const side = document.createElement('div')
    side.className = 'side'
    side.innerHTML = '<div class="insp"><div class="ph-mark-comes-in"><button id="comes">Today</button></div><div class="ph-mark-gone-from"><button id="gone">it stays</button></div></div>'
    document.body.append(side)
    runCommand('phase.comesIn')
    expect(usePhaseBar.getState().keyboard).toBeNull()
    expect(ui().sidePanel).toBe('design')
    expect(document.activeElement?.id).toBe('comes')
    ;(document.activeElement as HTMLElement).blur()
    runCommand('phase.leaves')
    expect(document.activeElement?.id).toBe('gone')
    side.remove()
  })

  it('“Next phase” goes to the first phase from all phases at once, “Previous phase” to the last, and both put the keyboard on the bar', () => {
    runCommand('phase.next')
    expect(ui().phaseAt).toBe(TODAY)
    expect(usePhaseBar.getState().keyboard).toBe('phases')
    runCommand('phase.next')
    expect(ui().phaseAt).toBe(PILOT)
    runCommand('phase.everything')
    expect(ui().phaseAt).toBeNull()
    runCommand('phase.back')
    expect(ui().phaseAt).toBe(SCALE)
    runCommand('phase.next')
    expect(ui().phaseAt).toBe(SCALE)
  })

  it('“Next phase” on the last phase stays there, says that it is the last and what makes the next one, and makes no phase; “Previous phase” on the first says that it is the first', () => {
    useUI.getState().showPhase(SCALE)
    runCommand('phase.next')
    expect(ui().phaseAt).toBe(SCALE)
    expect(toasts().at(-1)).toBe(atTheEnd('Scale', 1))
    expect(names()).toEqual(['Today', 'Pilot', 'Scale'])
    expect(usePhaseBar.getState().keyboard).toBe('phases')
    useUI.getState().showPhase(TODAY)
    runCommand('phase.back')
    expect(ui().phaseAt).toBe(TODAY)
    expect(toasts().at(-1)).toBe(atTheEnd('Today', -1))
    // Said once while it stands, however often the key is pressed.
    runCommand('phase.back')
    expect(toasts().filter((said) => said === atTheEnd('Today', -1))).toHaveLength(1)
  })

  it('“Add a phase” puts a new phase last, takes it in hand and asks for its name', () => {
    runCommand('phase.add')
    expect(names()).toEqual(['Today', 'Pilot', 'Scale', 'Phase 4'])
    expect(ui().phaseAt).toBe(phasesOf(doc())[3].id)
    expect(usePhaseBar.getState().renaming).toBe(ui().phaseAt)
  })

  it('moves the phase in hand, and says the model’s sentence when the move is refused', () => {
    runCommand('phase.add')
    runCommand('phase.earlier')
    expect(names()).toEqual(['Today', 'Pilot', 'Phase 4', 'Scale'])
    runCommand('phase.later')
    expect(names()).toEqual(['Today', 'Pilot', 'Scale', 'Phase 4'])
    ui().showPhase(SCALE)
    runCommand('phase.earlier')
    expect(names()).toEqual(['Today', 'Pilot', 'Scale', 'Phase 4'])
    expect(toasts().at(-1)).toMatch(/cannot go before/)
  })

  it('“Remove this phase…” asks first and removes nothing by itself', () => {
    ui().showPhase(PILOT)
    runCommand('phase.remove')
    expect(usePhaseBar.getState().removing).toBe(PILOT)
    expect(names()).toEqual(['Today', 'Pilot', 'Scale'])
  })

  it('“… are there in every phase” takes both marks off the selection in one undo step, and says so', () => {
    ui().showPhase(SCALE)
    select(['n_deploy_pipeline', 'n_reviewer_agent'])
    const steps = useDoc.getState().past.length
    runCommand('phase.always')
    expect(doc().nodes.n_deploy_pipeline.phase).toBeUndefined()
    expect(doc().nodes.n_reviewer_agent.phase).toBeUndefined()
    expect(useDoc.getState().past.length).toBe(steps + 1)
    expect(toasts().at(-1)).toBe('2 shapes are now there in every phase.')
  })

  it('leaves “Show only the selection” unchecked while only the phase holds the set, and “Show everything” then gives the set back to the phase', () => {
    ui().showPhase(TODAY)
    expect(getCommand('view.showOnlySelection')!.checked!()).toBe(false)
    expect(isEnabled(getCommand('view.showAll')!)).toBe(false)
    select(['n_ticket', 'n_build'])
    runCommand('view.showOnlySelection')
    expect(getCommand('view.showOnlySelection')!.checked!()).toBe(true)
    expect(toasts().at(-1)).toContain('Showing only 2 of 5 shapes.')
    runCommand('view.showAll')
    expect(toasts().at(-1)).toBe('Showing everything of “Today”.')
    expect(ui().shownBy).toBe('phase')
    expect(ui().shownNodeIds?.length).toBe(5)
  })

  it('the two commands that end in “…” put the keyboard on their field of the bar', () => {
    ui().showPhase(TODAY)
    select(['n_ticket'])
    runCommand('phase.comesIn')
    expect(usePhaseBar.getState().keyboard).toBe('comesIn')
    runCommand('phase.leaves')
    expect(usePhaseBar.getState().keyboard).toBe('goneFrom')
  })

  it('“Show everything” says the phase’s own reason while a phase holds the stage alone', () => {
    expect(commandUnavailable('view.showAll')).toBe('Everything is showing')
    ui().showPhase(TODAY)
    expect(commandUnavailable('view.showAll')).toBe('Everything of “Today” is showing')
  })
})

describe('what “Present” says it will do', () => {
  it('walks the phases from the view Phases on a drawing with two phases or more, and is the bare stage everywhere else, Build too', () => {
    expect(commandHint('factory.present')).toBe('Walks the phases. Again: stops')
    useUI.setState({ factoryView: 'build' })
    expect(commandHint('factory.present')).toBe('On a bare stage. Again: stops')
    useUI.setState({ factoryView: 'story' })
    expect(commandHint('factory.present')).toBe('On a bare stage. Again: stops')
    start(sampleDocument())
    expect(commandHint('factory.present')).toBe('On a bare stage. Again: stops')
  })
})

describe('one choice for a whole selection', () => {
  const gonePilot = () => Object.values(doc().edges).filter((edge) => edge.until === PILOT).map((edge) => edge.id)

  it('a connector that cannot take the phase is left, said and selected; the others take it as one undo step', () => {
    const before = JSON.stringify(doc())
    const stuck = gonePilot()
    expect(stuck).toHaveLength(1)
    select(Object.keys(doc().nodes), Object.keys(doc().edges))
    comeInWith(PILOT)
    expect(toasts().at(-1)).toMatch(/ now come in with “Pilot”\. 1 connector is left as it was and is selected now: /)
    expect(ui().selection).toMatchObject({ nodeIds: [], edgeIds: stuck })
    expect(Object.values(doc().nodes).every((node) => node.phase === PILOT)).toBe(true)
    expect(doc().edges[stuck[0]].phase).toBeUndefined()
    useDoc.getState().undo()
    expect(JSON.stringify(doc())).toBe(before)
  })

  it('where nothing of the selection can take it, the model says why and nothing changes', () => {
    const before = JSON.stringify(doc())
    select([], gonePilot())
    comeInWith(PILOT)
    expect(toasts().at(-1)).toMatch(/^Nothing changed: 1 connector /)
    expect(ui().selection.edgeIds).toEqual(gonePilot())
    expect(JSON.stringify(doc())).toBe(before)
  })
})
