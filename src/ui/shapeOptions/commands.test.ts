// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { shortcutSections } from '../../commands/cheatsheet/model'
import { press, resetApp, toasts } from '../../commands/defs/testkit'
import { commandUnavailable } from '../../commands/meta'
import { paletteRows } from '../../commands/palette/model'
import { heardWhilePresenting } from '../../commands/presentKeys'
import { allCommands, commandsForChord, getCommand, installHotkeys, isEnabled, liveChord, runCommand } from '../../commands/registry'
import { twinChords, withTwins } from '../../commands/twins'
import { loadSample } from '../../samples'
import { buildContextMenu } from '../../scene/overlay/contextMenu'
import { rowNamed } from '../../scene/overlay/menuTestkit'
import { useDoc } from '../../store/docStore'
import { startShell } from '../../store/shellChoice'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'
import { pressedMoreList } from '../lean/moreRows'
import { EDIT_OPTIONS } from './commands'
import { forgetShapeOptions, OPTIONS } from './store'
import { NEEDS_SELECTION, ONE_CONNECTOR_AT_A_TIME, OPTIONS_TITLE } from './words'

/* The command "Options…" on the real registry: its one chord, when it can run, and what it opens for which selection. */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

const ui = () => useUI.getState()
const shapes = () => Object.keys(useDoc.getState().doc.nodes)
const connectors = () => Object.keys(useDoc.getState().doc.edges)
const select = (nodeIds: string[], edgeIds: string[] = []) => ui().select({ nodeIds, edgeIds })
/** The hidden command that answers Enter where "Options…" is greyed for several connectors. */
const SAYS_WHY = `${EDIT_OPTIONS}.several`

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  resetApp(loadSample('ticket-to-pull-request')!)
  forgetShapeOptions()
})

describe('the command "Options…"', () => {
  it('is an Edit command on Enter and on no other chord, heard after the drop of a shape in the hand, and is found by "properties"', () => {
    const command = getCommand(EDIT_OPTIONS)!
    expect(command.title).toBe(OPTIONS_TITLE)
    expect(command.group).toBe('Edit')
    expect(command.keys).toEqual(['Enter'])
    expect(command.keywords).toContain('properties')
    const onEnter = commandsForChord('Enter').map((each) => each.id)
    expect(onEnter.slice(0, onEnter.indexOf(EDIT_OPTIONS))).toContain('edit.drop')
  })

  it('opens no second dialog from inside one and is silent before a room, where Enter is the next step', () => {
    expect(getCommand(EDIT_OPTIONS)!.allowInDialogs).toBeFalsy()
    expect(heardWhilePresenting(EDIT_OPTIONS)).toBe(false)
  })

  it('opens the options of one selected shape', () => {
    select([shapes()[0]])
    expect(runCommand(EDIT_OPTIONS)).toBe(true)
    expect(ui().dialog).toBe(OPTIONS)
    expect(ui().editing).toBeNull()
  })

  it('opens them for several shapes on Enter', () => {
    const stop = installHotkeys()
    select(shapes().slice(0, 3))
    press('Enter')
    stop()
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('lets the connectors go that were selected with the shapes, and opens for the shapes', () => {
    const stop = installHotkeys()
    const three = shapes().slice(0, 3)
    select(three, connectors().slice(0, 2))
    press('Enter')
    stop()
    expect(ui().selection).toEqual({ nodeIds: three, edgeIds: [] })
    expect(ui().dialog).toBe(OPTIONS)
  })

  it('opens the options of one connector that is selected alone, and its text is not opened in place', () => {
    const [line] = connectors()
    select([], [line])
    expect(runCommand(EDIT_OPTIONS)).toBe(true)
    expect(ui().dialog).toBe(OPTIONS)
    expect(ui().editing).toBeNull()
    expect(ui().selection).toEqual({ nodeIds: [], edgeIds: [line] })
  })

  it('says nothing where it opens: a shape selected, and two connectors with it', () => {
    const stop = installHotkeys()
    select(shapes().slice(0, 1), connectors().slice(0, 2))
    press('Enter')
    stop()
    expect(ui().dialog).toBe(OPTIONS)
    expect(toasts()).toEqual([])
  })

  it('is greyed with nothing selected, says what it waits for, and Enter then does nothing', () => {
    const stop = installHotkeys()
    select([])
    expect(isEnabled(getCommand(EDIT_OPTIONS)!)).toBe(false)
    expect(commandUnavailable(EDIT_OPTIONS)).toBe(NEEDS_SELECTION)
    press('Enter')
    stop()
    expect(ui().dialog).toBeNull()
    expect(ui().editing).toBeNull()
    expect(toasts()).toEqual([])
  })

  describe.each([2, 3])('with %i connectors selected and no shape', (count) => {
    beforeEach(() => select([], connectors().slice(0, count)))

    it('is greyed and says that the options open for one connector at a time', () => {
      expect(isEnabled(getCommand(EDIT_OPTIONS)!)).toBe(false)
      expect(commandUnavailable(EDIT_OPTIONS)).toBe(ONE_CONNECTOR_AT_A_TIME)
      expect(ONE_CONNECTOR_AT_A_TIME).toBe('Options open for one connector at a time')
    })

    it('says the same sentence as the app’s message on Enter, opens nothing and keeps the selection', () => {
      const stop = installHotkeys()
      press('Enter')
      stop()
      expect(toasts()).toEqual([ONE_CONNECTOR_AT_A_TIME])
      expect(ui().dialog).toBeNull()
      expect(ui().editing).toBeNull()
      expect(ui().selection).toEqual({ nodeIds: [], edgeIds: connectors().slice(0, count) })
    })

    it('wears that sentence on its greyed row of the right click’s menu on one of them', () => {
      const menu = buildContextMenu({ type: 'edge', id: connectors()[0] }, { x: 0, y: 0 })
      expect(rowNamed(menu, OPTIONS_TITLE)).toMatchObject({ disabled: true, description: ONE_CONNECTOR_AT_A_TIME })
    })

    it('stands in the list of commands under "options" as a greyed row with that sentence', () => {
      const row = paletteRows(allCommands(), 'options').find((each) => each.type === 'command' && each.command.id === EDIT_OPTIONS)
      expect(row).toMatchObject({ enabled: false, blocked: true, hint: ONE_CONNECTOR_AT_A_TIME })
    })
  })

  /*
   * The simple UI (UI-v2): where a drawing is made, in Build and on a plain diagram, Enter opens the name of the
   * one selected thing, so there the key of "Options…" rests: it opens the options of several things still, and
   * nothing prints it. In the places where a run is read, and in the classic UI, it is printed as before.
   */
  describe('where Enter opens a name in place', () => {
    const DRAWN_IN = [{ appMode: 'factory', factoryView: 'build' }, { appMode: 'basic' }] as const
    const RUN_READ_IN = FACTORY_VIEWS.filter((view) => view !== 'build').map((factoryView) => ({ appMode: 'factory', factoryView }) as const)
    /** The key beside "Options…" where a row, a button or a tip prints one: by the registry, in "More" of a pressed shape (a menu's row), and in a right click on the shape. */
    const onARow = () => ({
      tip: liveChord(EDIT_OPTIONS),
      more: rowNamed(pressedMoreList('A shape'), OPTIONS_TITLE)?.shortcut,
      rightClick: rowNamed(buildContextMenu({ type: 'node', id: shapes()[0] }, { x: 0, y: 0 }), OPTIONS_TITLE)?.shortcut,
    })
    /** The keys of "Options…" in the list of commands, and on its row of the sheet of keys; no row where it has none. */
    const listed = () => {
      const { appMode, factoryView } = ui()
      const commands = allCommands()
      const sheet = shortcutSections(commands, true, { appMode, factoryView }).flatMap((section) => section.rows)
      return { list: withTwins(getCommand(EDIT_OPTIONS)!, twinChords(commands)), sheet: sheet.find((row) => row.key === EDIT_OPTIONS)?.chords }
    }
    /** What `reads` answers in each of the places, by the place. */
    const inEach = <T,>(places: ReadonlyArray<Partial<Pick<UIState, 'appMode' | 'factoryView'>>>, reads: () => T): T[] =>
      places.map((place) => {
        useUI.setState(place)
        return reads()
      })

    beforeEach(() => select([shapes()[0]]))
    afterEach(() => startShell(null))

    it('"Options…" shows no key where Return opens the name, in the simple UI in Build and on a plain diagram; in the six other places and in the classic UI it shows Enter (a guard)', () => {
      const NONE = { tip: undefined, more: undefined, rightClick: undefined }
      const ENTER = { tip: 'Enter', more: 'Enter', rightClick: 'Enter' }
      startShell('lean')
      expect(inEach(DRAWN_IN, onARow)).toEqual([NONE, NONE])
      expect(inEach(RUN_READ_IN, onARow)).toEqual(Array(6).fill(ENTER))
      startShell(null)
      expect(inEach(DRAWN_IN, onARow)).toEqual([ENTER, ENTER])
    })

    it('the sheet of keys and the list print none there', () => {
      const NONE = { list: [], sheet: undefined }
      const ENTER = { list: ['Enter'], sheet: ['Enter'] }
      startShell('lean')
      expect(inEach(DRAWN_IN, listed)).toEqual([NONE, NONE])
      expect(inEach(RUN_READ_IN, listed)).toEqual(Array(6).fill(ENTER))
      startShell(null)
      expect(inEach(DRAWN_IN, listed)).toEqual([ENTER, ENTER])
    })

    it('the key that is not printed there still opens the options of several shapes', () => {
      startShell('lean')
      select(shapes().slice(0, 2))
      const stop = installHotkeys()
      press('Enter')
      stop()
      expect([ui().dialog, ui().editing]).toEqual([OPTIONS, null])
    })
  })

  it('answers Enter by a hidden twin right behind it, which is silent before a room as the command is', () => {
    const onEnter = commandsForChord('Enter').map((each) => each.id)
    expect(onEnter[onEnter.indexOf(EDIT_OPTIONS) + 1]).toBe(SAYS_WHY)
    expect(getCommand(SAYS_WHY)).toMatchObject({ hidden: true, title: ONE_CONNECTOR_AT_A_TIME })
    expect(getCommand(SAYS_WHY)!.allowInDialogs).toBeFalsy()
    expect(heardWhilePresenting(SAYS_WHY)).toBe(false)
  })

  it('never runs with a shape in the hand: Enter drops that one', () => {
    select([shapes()[0]])
    useUI.setState({ tool: 'place', placing: { kind: 'box' } })
    expect(isEnabled(getCommand(EDIT_OPTIONS)!)).toBe(false)
  })
})
