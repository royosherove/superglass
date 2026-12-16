// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { BASIC_PLACE } from '../../ui/chrome/leanPlace'
import type { Place } from '../../ui/chrome/leanPlace'
import { legendTitle } from '../../ui/factory/legendContent'
import { registerFactoryView } from '../../ui/factory/slots'
import type { FactoryViewParts } from '../../ui/factory/slots'
import type { MenuItem } from '../../ui/kit'
import { startLeanCommands } from '../../ui/lean/leanCommands'
import { moreList, moreRows } from '../../ui/lean/moreRows'
import type { CommandRow, MoreRow } from '../../ui/lean/moreRows'
import toastsSource from '../../ui/Toasts.tsx?raw'
import { commandUnavailable } from '../meta'
import { allCommands, getCommand, isEnabled, runCommand, unregisterCommands } from '../registry'
import { registerViewCommands, viewOfCommand } from './factory'
import type { ViewCommandDef } from './factory'
import { registerAllCommands } from './index'
import { resetApp } from './testkit'

/*
 * NO DEAD ROW IN "MORE", the list that ends the simple UI's (UI-v2's) place line: its one table
 * (src/ui/lean/moreRows.ts) held against the commands as the app has them: its own, and the views' own lists as
 * the views register them, with a page and a panel under the drawing registered for each view that has one (a
 * row over "Show or hide the panel under the drawing" would else be held on a reason that is untrue in the app).
 * The views' lists are loaded as ./views.test.ts loads them, whose loader is that file's own: written here a
 * second time.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** Each view's `commands.ts`, loaded on its own. */
const MODULES = import.meta.glob<Record<string, unknown>>('../../ui/factory/{build,story,simulate,observe,bottleneck}/commands.ts')
const WITH_COMMANDS: readonly FactoryView[] = ['build', 'story', 'simulate', 'observe', 'bottleneck']
const Nothing = (): null => null
/** What each view brings beside its commands: its page at the right and its panel under the drawing, where it has one. */
const PARTS: Record<FactoryView, FactoryViewParts> = {
  build: { Dock: Nothing },
  observe: { Panel: Nothing, Dock: Nothing },
  story: { Panel: Nothing, Dock: Nothing },
  simulate: { Panel: Nothing, Dock: Nothing },
  bottleneck: { Panel: Nothing, Dock: Nothing, Card: Nothing },
  phases: { Dock: Nothing },
  movie: {},
}
const EIGHT: readonly Place[] = [...FACTORY_VIEWS, BASIC_PLACE]
/** "Show recent messages": the one command of the table that the app does not register as it starts: the pop-ups' part does as it mounts (./registration.test.ts holds the same of it). */
const BY_ITS_PART = 'help.messages'

const lists = new Map<FactoryView, ViewCommandDef[]>()
const parts = new Map<FactoryView, () => void>()

function bring(view: FactoryView): void {
  parts.set(view, registerFactoryView(view, PARTS[view]))
  const list = lists.get(view)
  if (list) registerViewCommands(view, list)
}

/** The view as it is before its file has come: none of its commands, no page and no panel of its own. */
function takeAway(view: FactoryView): void {
  parts.get(view)?.()
  unregisterCommands((lists.get(view) ?? []).map((def) => def.id))
}

beforeAll(async () => {
  registerAllCommands()
  // The list is the simple UI's, and its last rows are that interface's own commands: registered as its folder's file registers them.
  startShell('lean')
  startLeanCommands()
  for (const view of WITH_COMMANDS) {
    const path = Object.keys(MODULES).find((key) => key.includes(`/${view}/commands.ts`))!
    const make = (await MODULES[path]())[`${view}Commands`] as () => ViewCommandDef[]
    lists.set(view, make())
  }
  for (const view of FACTORY_VIEWS) bring(view)
}, 120_000)

beforeEach(() => {
  resetApp()
})

const isCommand = (row: MoreRow): row is CommandRow => 'command' in row
/** Every row of a place's list that is a command, those of its small lists among them. */
function commandRows(place: Place): CommandRow[] {
  const { pages, own, breakpoints, last } = moreRows(place)
  const of = (rows: readonly MoreRow[]): CommandRow[] => rows.flatMap((row) => ('rows' in row ? of(row.rows) : isCommand(row) ? [row] : []))
  return of([...pages, ...own, ...breakpoints, ...last])
}
function open(place: Place): void {
  useUI.setState(place === BASIC_PLACE ? { appMode: 'basic' } : { appMode: 'factory', factoryView: place })
}
type Pressable = Exclude<MenuItem, { type: 'separator' } | { type: 'label' }>
/** Every row of a list that a press can choose, those of its small lists among them. */
function pressable(items: readonly MenuItem[]): Pressable[] {
  return items.flatMap((item) => (item.type === 'separator' || item.type === 'label' ? [] : [item, ...pressable(item.submenu ?? [])]))
}
/** The rows of a drawn list whose command cannot run and that say why neither under their words nor at a rest. (A line of the menus' own that runs nothing, "No saved views yet", is no row.) */
const greyAndSilent = (items: readonly MenuItem[]): string[] => pressable(items).filter((item) => item.command !== undefined && item.disabled && !/\w/.test(item.description ?? (item as { title?: string }).title ?? '')).map((item) => item.label)

describe('the rows of “More” held against the app’s commands and the views’ own', () => {
  it('has no dead row: every command that the table names for a place is registered, but the one that brings back what was said, which the pop-ups’ part registers as it mounts', () => {
    expect(lists.size).toBe(WITH_COMMANDS.length)
    for (const place of EIGHT) {
      const missing = commandRows(place).map((row) => row.command).filter((id) => getCommand(id) === undefined)
      expect(missing, place).toEqual([BY_ITS_PART])
    }
    expect(toastsSource).toMatch(new RegExp(`\\bid: '${BY_ITS_PART.replace('.', '\\.')}'`))
    expect(toastsSource).toContain('registerCommands(')
    // Of the two rows that say their command's own title, the one that asks before it does anything ends in “…”, as the design's row does.
    expect([/…$/.test(getCommand('bottleneck.prove')!.title), /…$/.test(getCommand('bottleneck.play.new')!.title)]).toEqual([false, true])
  })

  it('lets each row run in its place, or say why it cannot, or be there only while it can: no row of a drawn list is grey and says nothing; and the two rows that show and hide a place’s panel under the drawing run', () => {
    for (const place of EIGHT) {
      open(place)
      for (const row of commandRows(place).filter((one) => one.command !== BY_ITS_PART)) {
        const command = getCommand(row.command)!
        const says = isEnabled(command) ? 'runs' : row.whileItCanRun ? 'is left out' : (commandUnavailable(row.command) ?? '')
        expect(says, `${place}: ${row.words ?? command.title}`).toMatch(/\w/)
      }
      expect(greyAndSilent(moreList(place)), place).toEqual([])
    }
    for (const place of ['story', 'simulate'] as const) {
      open(place)
      const under = pressable(moreList(place)).find((item) => item.command === 'factory.dock')
      expect([under?.disabled, under?.note], place).toEqual([false, 'under the drawing'])
    }
  })

  it('names no other view’s own command in a place’s list: no row says “Go to … first” (a guard)', () => {
    for (const place of EIGHT) expect(commandRows(place).map((row) => viewOfCommand(row.command)).filter((view) => view !== null && view !== place), place).toEqual([])
  })

  it('leaves a view’s rows out of the list until that view’s commands are there, and its page and its panel under the drawing until it has brought them; no row that is there meanwhile is grey without a reason', () => {
    for (const view of WITH_COMMANDS) {
      open(view)
      const whole = pressable(moreList(view)).map((item) => item.command)
      takeAway(view)
      try {
        const early = pressable(moreList(view))
        expect(early.map((item) => item.command).filter((id) => id !== undefined && (viewOfCommand(id) === view || id === 'factory.dock' || id === 'factory.panel')), view).toEqual([])
        expect(greyAndSilent(moreList(view)), view).toEqual([])
        expect(early.length, view).toBeLessThan(whole.length)
      } finally {
        bring(view)
      }
      expect(pressable(moreList(view)).map((item) => item.command), view).toEqual(whole)
    }
  })
})

describe('what the shapes show, said where the simple UI has the legend off the drawing', () => {
  /** The command that steps to the next lens, by its key: the lens's own cases spell its name and its title (./registration.test.ts). */
  const next = (): string => allCommands().find((command) => command.keys?.includes('9'))!.id
  const lensNow = () => useUI.getState().lens[useUI.getState().factoryView]
  /** What was said since the last reading: each message is let go as it is read, as the page lets it go. */
  function said(): string[] {
    const messages = useUI.getState().toasts.map((toast) => toast.message)
    for (const toast of useUI.getState().toasts) useUI.getState().dismissToast(toast.id)
    return messages
  }

  it('says nothing at the key 9 where the legend comes to say what the shapes show; and round to “nothing”, where the legend goes, the key says so in the legend’s own words', () => {
    open('build')
    useUI.setState({ showUI: true, buildOnly: false })
    expect(lensNow()).toBe('none')
    runCommand(next())
    expect([lensNow() === 'none', said()]).toEqual([false, []])
    for (let steps = 0; lensNow() !== 'none' && steps < 20; steps += 1) runCommand(next())
    expect([lensNow(), said()]).toEqual(['none', [legendTitle('none')]])
  })
})
