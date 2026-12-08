// @vitest-environment jsdom
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { press, resetApp, ui } from '../../commands/defs/testkit'
import { commandHint, commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import type { PaletteItem } from '../../commands/palette/model'
import { allCommands, getCommand, installHotkeys, runCommand } from '../../commands/registry'
import { showProperties } from '../../scene/overlay/showProperties'
import { useUI } from '../../store/uiStore'
import { setStage } from '../../tutorials/freshStage'
import { editRunFields } from '../factory/build/actions'
import { registerFactoryView } from '../factory/slots'
import { sidePanelIsPointedAt, sidePanelOnScreen } from './away'
import { BOTH, hideSidePanel } from './testing'
import { SIDE_PANEL } from './words'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})

afterAll(() => uninstall())

beforeEach(() => {
  resetApp()
})

const command = () => getCommand(SIDE_PANEL.command)!
/** A person hides the panel that is on the screen, by the command. */
const hideByCommand = (): void => hideSidePanel(() => runCommand(SIDE_PANEL.command))

describe('the command "Show side panel"', () => {
  it('has the form of the two panel commands beside it: a row of View, ticked while the panel is on the screen', () => {
    expect(command()).toMatchObject({ id: 'view.panel.side', title: 'Show side panel', group: 'View' })
    expect(commandHint(SIDE_PANEL.command)).toBe('Design, Agent and the view’s own panel, at the right of the window')
    const ids = allCommands().map((one) => one.id)
    // Before its two parts, with its hidden twin for a text field between.
    expect(ids.slice(ids.indexOf('view.panel.side'), ids.indexOf('view.panel.layers') + 1)).toEqual(['view.panel.side', 'view.panel.side.fromField', 'view.panel.layers'])
    expect(command().checked?.()).toBe(true)
    runCommand(SIDE_PANEL.command)
    expect(command().checked?.()).toBe(false)
  })

  it('hides the panel and brings it back by its key', () => {
    press('Alt+\\')
    expect(sidePanelOnScreen()).toBe(false)
    press('Alt+\\')
    expect([ui().panels, ui().sidePanel]).toEqual([BOTH, 'design'])
  })

  const answers = (typed: string): string[] =>
    paletteRows(allCommands(), typed)
      .filter((row): row is PaletteItem => row.type === 'command')
      .map((row) => row.command.id)

  it.each(['hide side', 'sidebar', 'side bars', 'hide design', 'hide agent', 'close panel', 'show side panel', 'hide sidebar', 'toggle sidebar'])('is what the list of commands answers first for "%s"', (typed) => {
    expect(answers(typed)[0]).toBe(SIDE_PANEL.command)
  })

  it('is heard from a text field by its second key, which has Mod: the first may type a character there', () => {
    const box = document.body.appendChild(document.createElement('textarea'))
    box.focus()
    press('Alt+\\', box)
    expect(sidePanelOnScreen(), 'Alt+\\ is the field’s').toBe(true)
    press('Alt+Mod+\\', box)
    expect(sidePanelOnScreen()).toBe(false)
    press('Alt+Mod+\\', box)
    expect([ui().panels, ui().sidePanel]).toEqual([BOTH, 'design'])
    box.remove()
  })

  it('does not run while presenting, which it would end, and says so', () => {
    hideByCommand()
    useUI.setState({ presenting: true, showUI: false })
    press('Alt+\\')
    press('Alt+Mod+\\')
    expect([ui().presenting, ui().showUI, sidePanelOnScreen()]).toEqual([true, false, false])
    expect(commandUnavailable(SIDE_PANEL.command)).toBe('Presenting shows the stage alone: Esc ends it')
  })
})

describe('everything that needs the side panel still brings it, after a person hid it', () => {
  beforeEach(() => hideByCommand())

  it('the chat’s key, which is also the top bar’s "Agent", shows the chat', () => {
    press('J')
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels]).toEqual([true, 'agent', BOTH])
  })

  it('Shift+Q in Build shows the properties, in the Design tab', () => {
    editRunFields()
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels.inspector]).toEqual([true, 'design', true])
  })

  it('"Properties" of the right-click menu shows them too', () => {
    showProperties()
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels.inspector]).toEqual([true, 'design', true])
  })

  it('a view’s own panel shows its tab', () => {
    registerFactoryView('simulate', { Panel: () => null })
    ui().setFactoryView('simulate')
    expect(sidePanelOnScreen(), 'opening the view in a test brings nothing by itself').toBe(false)
    runCommand('factory.panel')
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels]).toEqual([true, 'view', BOTH])
  })

  it('in Build, which has no tab of its own, "Show this view’s panel" brings Design as it was', () => {
    runCommand('factory.panel')
    expect([sidePanelOnScreen(), ui().panels]).toEqual([true, BOTH])
  })

  it('"Rename layer" (F2) shows the layers, with the name’s field asked for', () => {
    press('F2')
    expect([sidePanelOnScreen(), ui().panels.layers, ui().renamingLayerId]).toEqual([true, true, ui().activeLayerId])
  })

  it('"Show layers panel" and "Show properties panel" each show the Design tab with their part', () => {
    runCommand('view.panel.layers')
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels.layers]).toEqual([true, 'design', true])
    hideByCommand()
    runCommand('view.panel.inspector')
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels.inspector]).toEqual([true, 'design', true])
  })

  it('a tutorial starts on a stage as a page starts it, the panel there', () => {
    setStage({ app: 'factory' })
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels]).toEqual([true, 'design', BOTH])
  })

  it('a tutorial’s task whose place is the side panel brings it as it was', () => {
    sidePanelIsPointedAt()
    expect([sidePanelOnScreen(), ui().sidePanel, ui().panels]).toEqual([true, 'design', BOTH])
  })
})
