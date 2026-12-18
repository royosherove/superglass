// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint, commandMeta, commandUnavailable } from '../../commands/meta'
import { oldTitlesOf } from '../../commands/oldTitles'
import { paletteRows } from '../../commands/palette/model'
import { allCommands, getCommand, isEnabled, runCommand, setSingleKeysEnabled, shortcutLabel, unregisterCommands } from '../../commands/registry'
import { CLASSIC_BARS_SAYS, KEEPING_SAYS, LETTERS_RUN_SHORTCUTS } from '../../factory/words/leanLines'
import { PANEL_UNDER_DRAWING } from '../../factory/words/shellNames'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters, typedLetters } from '../../store/typedLetters'
import { useUI } from '../../store/uiStore'
import { classicBarsHere } from '../chrome/leanPlace'
import { asWhereNoFolderCame, folderHasCome } from '../chrome/leanStands'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { registerFactoryView } from '../factory/slots'
import { TYPED_LETTERS_PART } from '../settings/TypedLettersPart'
import { leanGivesSidePanelBack, leanStartsSidePanel } from '../sidePanel/away'
import { startLeanCommands } from './leanCommands'
import { keptOpen } from './placesKeep'

/*
 * The commands that exist only while the simple UI (UI-v2) is in use: the registry is the app's own, the choice
 * of interface is made as the page's start makes it, and the button that "More of this place" presses stands
 * in for the place line's.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const MORE = 'view.shell.more'
const [BARS, KEEP_SIDE, KEEP_UNDER] = ['view.shell.bars', 'view.shell.keepSide', 'view.shell.keepUnder']
const LETTERS = 'view.shell.letters'
/** The simple UI's own five, in the order of their letters. */
const OWN = [BARS, KEEP_SIDE, KEEP_UNDER, LETTERS, MORE]
/** The title of the command that keeps a panel: it names the panel by the app's one word for it. */
const KEEPS_THE_PANEL = `Keep the ${PANEL_UNDER_DRAWING} open here`
const ui = () => useUI.getState()
/** What was said since the last reading: each message is let go as it is read, as the page lets it go. */
function said(): string[] {
  const messages = ui().toasts.map((toast) => toast.message)
  for (const toast of ui().toasts) ui().dismissToast(toast.id)
  return messages
}
let takeBack: Array<() => void> = []
/** The ids of the simple UI's own commands that the registry holds now, in the order of their letters. */
const ownIds = () => allCommands().map((command) => command.id).filter((id) => id.startsWith('view.shell.') && id !== 'view.shell.lean' && id !== 'view.shell.full').sort()

// As the folder's file does, once in a page: from here on the commands follow the choice of interface.
beforeAll(() => startLeanCommands())

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetApp()
  registerAllCommands()
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false })
})

afterEach(() => {
  vi.useRealTimers()
  document.body.replaceChildren()
  for (const undo of takeBack.splice(0)) undo()
  // No later case meets the simple UI: the classic UI is in use, no folder has come, and none of its commands is registered.
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
})

describe('the commands of the simple UI', () => {
  it('holds “More of this place” while the simple UI is in use: in the group View, in sentence case, with no key; it presses “More” after the current event, as a key does, so the list opens with its first row lit; where the place line is away it cannot run and says why, with the interface hidden too', () => {
    startShell('lean')
    folderHasCome()
    const command = getCommand(MORE)!
    expect([command.title, command.group, command.keys, shortcutLabel(MORE)]).toEqual(['More of this place', 'View', undefined, undefined])
    expect(command.title).toMatch(/^[A-Z][^A-Z]*$/)
    expect(isEnabled(command)).toBe(true)
    // The button of the place line, stood in: a scripted press is how the kit tells a key from a pointer.
    const holder = document.createElement('span')
    holder.setAttribute('data-testid', 'lean-more')
    const button = document.createElement('button')
    const presses: number[] = []
    button.addEventListener('click', (event) => presses.push(event.detail))
    holder.append(button)
    document.body.append(holder)
    expect(runCommand(MORE)).toBe(true)
    expect(presses).toEqual([])
    vi.advanceTimersByTime(1)
    expect(presses).toEqual([0])

    // The distraction-free build has the place line off the screen: the mode's own sentence.
    useUI.setState({ buildOnly: true })
    expect([isEnabled(command), commandUnavailable(MORE)]).toEqual([false, commandUnavailable('scenario.pick')])
    expect(commandUnavailable(MORE)).toMatch(/\w/)
    // The interface hidden: the way to bring it back, with its key.
    useUI.setState({ buildOnly: false, showUI: false })
    expect([isEnabled(command), commandUnavailable(MORE)]).toEqual([false, `Show the interface first (${shortcutLabel('view.ui')})`])
    expect(runCommand(MORE)).toBe(false)
  })

  it('forgets it at the switch back to the classic UI, with what it says of itself, and has it again at the next switch there', () => {
    startShell('lean')
    folderHasCome()
    expect([ownIds(), commandMeta(MORE) !== undefined]).toEqual([OWN, true])
    startShell('full')
    expect([ownIds(), getCommand(MORE), commandMeta(MORE), commandUnavailable(MORE)]).toEqual([[], undefined, undefined, undefined])
    expect([BARS, KEEP_SIDE, KEEP_UNDER].map((id) => [getCommand(id), commandMeta(id)])).toEqual([[undefined, undefined], [undefined, undefined], [undefined, undefined]])
    startShell('lean')
    expect([ownIds(), getCommand(MORE)?.title]).toEqual([OWN, 'More of this place'])
  })

  it('holds the three that keep, each in the group View, in sentence case, with no key and a second line: “Use the advanced bars here” runs always, is ticked while on and says which; “Keep the side panel open here” runs while a page that is no chat stands at the right, else says what to open first, is ticked while that page is kept and says what stays; “Keep the panel under the drawing open here” the same for the open place’s panel', () => {
    startShell('lean')
    folderHasCome()
    leanStartsSidePanel()
    takeBack.push(registerFactoryView('observe', { Panel: () => null, Dock: () => null }))
    const [bars, side, under] = [BARS, KEEP_SIDE, KEEP_UNDER].map((id) => getCommand(id)!)
    expect([bars, side, under].map((command) => [command.title, command.group, command.keys])).toEqual([
      ['Use the advanced bars here', 'View', undefined],
      ['Keep the side panel open here', 'View', undefined],
      [KEEPS_THE_PANEL, 'View', undefined],
    ])
    for (const command of [bars, side, under]) expect(command.title).toMatch(/^[A-Z][^A-Z]*$/)
    expect([BARS, KEEP_SIDE, KEEP_UNDER].map((id) => commandMeta(id)?.hint)).toEqual([CLASSIC_BARS_SAYS, KEEPING_SAYS, KEEPING_SAYS])

    // The classic bars: for the open place alone.
    expect([isEnabled(bars), bars.checked?.()]).toEqual([true, false])
    runCommand(BARS)
    expect([said(), bars.checked?.(), classicBarsHere('build'), classicBarsHere('observe')]).toEqual([['Advanced bars are on in Build. “Advanced bars here” in More takes them off.'], true, true, false])
    runCommand(BARS)
    expect([said(), bars.checked?.(), classicBarsHere('build')]).toEqual([['Advanced bars are off in Build.'], false, false])

    // The page at the right: nothing stands, so nothing can be kept, and it says what to open first.
    expect([isEnabled(side), commandUnavailable(KEEP_SIDE), runCommand(KEEP_SIDE)]).toEqual([false, 'Open Layers, Properties or this view’s panel first', false])
    ui().togglePanel('layers')
    expect([isEnabled(side), side.checked?.()]).toEqual([true, false])
    runCommand(KEEP_SIDE)
    expect([said(), side.checked?.(), keptOpen('build'), keptOpen('observe')]).toEqual([['Layers stays open in Build, after a reload too.'], true, { side: 'layers' }, {}])
    // Properties in the same place is not the kept page: kept in its turn it takes the place of Layers.
    ui().togglePanel('inspector')
    expect(side.checked?.()).toBe(false)
    runCommand(KEEP_SIDE)
    expect([said(), keptOpen('build')]).toEqual([['Properties stays open in Build, after a reload too.'], { side: 'properties' }])
    runCommand(KEEP_SIDE)
    expect([said(), side.checked?.(), keptOpen('build')]).toEqual([['Properties is no longer kept open in Build.'], false, {}])
    // The chat is no place's page.
    useUI.setState({ sidePanel: 'agent' })
    expect([isEnabled(side), side.checked?.()]).toEqual([false, false])

    // The panel under the drawing: while the open place's own is on the screen.
    ui().setFactoryView('observe')
    expect([isEnabled(under), commandUnavailable(KEEP_UNDER), runCommand(KEEP_UNDER)]).toEqual([false, `Open the ${PANEL_UNDER_DRAWING} first`, false])
    ui().setDock({ open: true })
    expect([isEnabled(under), under.checked?.()]).toEqual([true, false])
    runCommand(KEEP_UNDER)
    expect([said(), under.checked?.(), keptOpen('observe')]).toEqual([['The record stays open in Observe, after a reload too.'], true, { under: true }])
    runCommand(KEEP_UNDER)
    expect([said(), under.checked?.(), keptOpen('observe')]).toEqual([['The record is no longer kept open in Observe.'], false, {}])
    expect(said()).toEqual([])
  })

  it('leaves the words a person types into the list of commands leading with the row they led with: “here”, “keep”, “panel”, “classic”, “bars”, “legend” and “side panel” lead with the same row with the three that keep registered as with “More of this place” alone: the three stand behind what leads (src/commands/palette/stepsAside.ts)', () => {
    const TYPED = ['here', 'keep', 'panel', 'classic', 'advanced', 'bars', 'legend', 'side panel']
    const leads = () => TYPED.map((words) => paletteRows(allCommands(), words).find((row) => row.type === 'command')?.command.id)
    startShell('lean')
    expect(ownIds()).toEqual(OWN)
    const withThem = leads()
    unregisterCommands([BARS, KEEP_SIDE, KEEP_UNDER])
    const without = leads()
    const other = TYPED.flatMap((words, at) => (withThem[at] === without[at] ? [] : [`“${words}” leads with ${withThem[at]} where it led with ${without[at]}`]))
    expect(other, other.join('; ')).toEqual([])
    // Their own phrases find them all the same.
    startShell('full')
    startShell('lean')
    expect(['classic bars', 'keep open'].map((words) => paletteRows(allCommands(), words).find((row) => row.type === 'command')?.command.id)).toEqual([BARS, KEEP_SIDE])
  })

  it('is found by what its classic bars bring back at the window’s left: “rail”, “tools”, “shapes” and “left” typed into the list of commands each find “Use the advanced bars here”, whose title names none of them', () => {
    startShell('lean')
    const finds = (words: string): boolean => paletteRows(allCommands(), words).some((row) => row.type === 'command' && row.command.id === BARS)
    expect(['rail', 'tools', 'shapes', 'left'].map(finds)).toEqual([true, true, true, true])
  })

  it('is still found by the title it had: “Use the classic bars here” typed whole answers it among the first three rows, and “classic bars” leads with it as “advanced bars” does; its title, its second line and what a press says name the bars by today’s word alone', () => {
    startShell('lean')
    const rows = (words: string): string[] => paletteRows(allCommands(), words).flatMap((row) => (row.type === 'command' ? [row.command.id] : []))
    expect(oldTitlesOf(BARS)).toEqual(['Use the classic bars here'])
    expect(rows('use the classic bars here').slice(0, 3)).toContain(BARS)
    expect([rows('classic bars')[0], rows('advanced bars')[0]]).toEqual([BARS, BARS])
    runCommand(BARS)
    runCommand(BARS)
    expect([getCommand(BARS)!.title, commandHint(BARS) ?? '', ...said()].filter((words) => /classic/i.test(words))).toEqual([])
  })

  it('holds “Typed letters run shortcuts”, in the group View, with no key and no second line: it gives the typed letters to the shortcuts, is ticked while they are theirs and says what a letter does now; run again it gives them back to the names of shapes; where letters find a shape it is not ticked, gives them to the shortcuts, and run again gives them to the names of shapes to add; with single-key shortcuts off it turns the choice and says that a letter does nothing, with the way to turn them on', () => {
    startShell('lean')
    const find = shortcutLabel('help.palette')
    const ticked = () => getCommand(LETTERS)?.checked?.()
    expect([getCommand(LETTERS)?.title, getCommand(LETTERS)?.group, shortcutLabel(LETTERS), commandHint(LETTERS)]).toEqual([LETTERS_RUN_SHORTCUTS, 'View', undefined, undefined])
    expect([typedLetters(), ticked()]).toEqual(['shape', false])

    runCommand(LETTERS)
    expect([typedLetters(), ticked(), said()]).toEqual(['shortcuts', true, [`A letter runs its shortcut, as in the advanced UI. ${find} adds a shape by its name.`]])
    runCommand(LETTERS)
    expect([typedLetters(), ticked(), said()]).toEqual(['shape', false, ['Type on the drawing and the list of shapes opens with what you typed. Shift with a letter is still a shortcut.']])

    chooseTypedLetters('find')
    expect([typedLetters(), ticked()]).toEqual(['find', false])
    runCommand(LETTERS)
    expect([typedLetters(), ticked(), said().length]).toEqual(['shortcuts', true, 1])
    runCommand(LETTERS)
    expect([typedLetters(), ticked(), said().length]).toEqual(['shape', false, 1])

    setSingleKeysEnabled(false)
    runCommand(LETTERS)
    expect([typedLetters(), said()]).toEqual(['shortcuts', [`Single-key shortcuts are off, so a typed letter does nothing. To turn them on, press ${shortcutLabel('help.palette')} and choose “${getCommand('help.singleKeys')?.title}”.`]])
    setSingleKeysEnabled(true)
    resetTypedLetters()
  })

  it('says the sentence of the line “Typing on the drawing” of Settings from the moment the folder starts: after each run of the command the line says what the command said, with the letters given to the shortcuts, given back, and with single-key shortcuts off; where letters find a shape it says that “Go to” opens with what is typed, and the key of the list that adds a shape by its name', () => {
    startShell('lean')
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    takeBack.push(() => {
      act(() => root.unmount())
      setSingleKeysEnabled(true)
      resetTypedLetters()
    })
    act(() => root.render(createElement(TYPED_LETTERS_PART.Body)))
    /** The command run once: what the line says then, and what the command said. */
    const afterARun = (): [string | null, string[]] => {
      act(() => void runCommand(LETTERS))
      return [document.body.textContent, said()]
    }
    const seen = [afterARun(), afterARun()]
    setSingleKeysEnabled(false)
    seen.push(afterARun())
    for (const [line, command] of seen) expect([line]).toEqual(command)
    expect(new Set(seen.map(([line]) => line)).size).toBe(3)
    setSingleKeysEnabled(true)
    act(() => chooseTypedLetters('find'))
    expect(document.body.textContent).toBe(`Type on the drawing and “Go to” opens with what you typed. ${shortcutLabel('help.palette')} adds a shape by its name.`)
  })

  it('leaves the registry without any of them while the classic UI is in use (a guard)', () => {
    expect(ownIds()).toEqual([])
    expect(allCommands().filter((command) => ['More of this place', 'Use the advanced bars here', 'Keep the side panel open here', KEEPS_THE_PANEL].includes(command.title))).toEqual([])
  })
})
