// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import { commandHint } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, canonicalChord, commandsForChord, getCommand, installHotkeys, isEnabled, runCommand } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { AppMode, DialogId } from '../../store/uiStore'
import { CARD_STAY_PART, CARD_STAY_TITLE } from './CardStayPart'
import { OPEN_CARD_STAY, OPEN_CONNECTIONS, OPEN_DRAWING_TEXT_SIZES, OPEN_ICON_PACKS, OPEN_SETTINGS, OPEN_THIS_DRAWING } from './commands'
import { CONNECTIONS_PART_ID, CONNECTIONS_TITLE } from './connectionsWords'
import { LINE_TEXT_SIZE_PART_ID } from './LineTextSizePart'
import { askedPart, askedTab, forgetAskedPart } from './openAt'
import { PACKS_TAB, THIS_DRAWING_HEADING } from './tabs'
import { SETTINGS_FOR_THIS_DRAWING, SETTINGS_TITLE, TAB_PACKS, TEXT_SIZES_IN_DRAWING } from './words'

/*
 * The command "Settings…" on the real registry: its key, what finds it in the list of commands in both
 * interfaces, when its key opens the dialog and that the chord is the app's wherever it is pressed.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => resetApp(loadSample('ticket-to-pull-request')!))

const found = (typed: string): string[] => listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).map((row) => row.command.id)

describe('the command', () => {
  it('is File’s, titled as a row that opens a dialog, alone on the chord the owner named', () => {
    const command = getCommand(OPEN_SETTINGS)!
    expect(command.title).toBe(SETTINGS_TITLE)
    expect(command.title).toBe('Settings…')
    expect(command.group).toBe('File')
    expect(commandsForChord(canonicalChord('Mod+,')).map((one) => one.id)).toEqual([OPEN_SETTINGS])
  })

  it('says on its second line what Settings holds, and nothing of where that is kept', () => {
    expect(commandHint(OPEN_SETTINGS)).toBe('Mouse gestures, zone walls, start and end flags, text size')
  })

  it('opens the dialog, and closes it when run again', () => {
    runCommand(OPEN_SETTINGS)
    expect(useUI.getState().dialog).toBe('settings')
    runCommand(OPEN_SETTINGS)
    expect(useUI.getState().dialog).toBeNull()
  })

  it.each<[DialogId | null, boolean]>([
    [null, true],
    ['settings', true],
    ['palette', true],
    ['shortcuts', true],
    ['export', false],
    ['explain', false],
  ])('with the dialog %s open, can run: %s', (dialog, can) => {
    useUI.getState().openDialog(dialog)
    expect(isEnabled(getCommand(OPEN_SETTINGS)!)).toBe(can)
  })
})

describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
  beforeEach(() => useUI.getState().setAppMode(appMode))

  it.each(['settings', 'preferences', 'options', 'mouse', 'gestures', 'track pad', 'trackpad'])('“%s” leads with it', (typed) => {
    expect(found(typed)[0]).toBe(OPEN_SETTINGS)
  })

  it('“pointer” lists it, after the Select tool, which that word always found', () => {
    const rows = found('pointer')
    expect(rows).toContain(OPEN_SETTINGS)
    expect(rows.indexOf('tool.select')).toBeLessThan(rows.indexOf(OPEN_SETTINGS))
  })

  it.each(['pan', 'rotate', 'turn', 'drag', 'reset'])('“%s”, another command’s word, does not find it', (typed) => {
    expect(found(typed)).not.toContain(OPEN_SETTINGS)
  })
})

describe('the command that opens Settings at “Card of a shape”', () => {
  beforeEach(() => forgetAskedPart())

  it('is File’s, titled by the part’s heading as a row that opens a dialog', () => {
    const command = getCommand(OPEN_CARD_STAY)!
    expect(command.title).toBe(`${CARD_STAY_TITLE}…`)
    expect(command.title).toBe('Card of a shape…')
    expect(command.group).toBe('File')
  })

  it('opens Settings at that part', () => {
    runCommand(OPEN_CARD_STAY)

    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(CARD_STAY_PART.id)
  })

  it('cannot run under another dialog', () => {
    useUI.getState().openDialog('export')

    expect(isEnabled(getCommand(OPEN_CARD_STAY)!)).toBe(false)
  })

  describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
    beforeEach(() => useUI.getState().setAppMode(appMode))

    it.each(['card', 'hover', 'minimap', 'small map', 'tooltip', 'stays'])('“%s” lists it', (typed) => {
      expect(found(typed)).toContain(OPEN_CARD_STAY)
    })
  })
})

describe('the command that opens Settings at the text sizes of a drawing', () => {
  beforeEach(() => forgetAskedPart())

  it('is File’s, titled by what it leads to, the text sizes of the drawing, as a row that opens a dialog, with no key', () => {
    const command = getCommand(OPEN_DRAWING_TEXT_SIZES)!
    expect(command.title).toBe(`${TEXT_SIZES_IN_DRAWING}…`)
    expect(command.group).toBe('File')
    expect(command.keys ?? []).toEqual([])
  })

  it('says on its second line what the part sets and where the row leads', () => {
    expect(commandHint(OPEN_DRAWING_TEXT_SIZES)).toBe('How large the text on lines and shapes is: Settings opens there')
  })

  it('opens Settings at the text size on lines, behind the heading of what is saved with the drawing, and says nothing', () => {
    const said = useUI.getState().toasts.length
    runCommand(OPEN_DRAWING_TEXT_SIZES)

    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(LINE_TEXT_SIZE_PART_ID)
    expect(useUI.getState().toasts).toHaveLength(said)
  })

  it('cannot run under another dialog', () => {
    useUI.getState().openDialog('export')

    expect(isEnabled(getCommand(OPEN_DRAWING_TEXT_SIZES)!)).toBe(false)
  })

  describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
    beforeEach(() => useUI.getState().setAppMode(appMode))

    it.each(['text size', 'line text size', 'shape text size'])('“%s” lists it', (typed) => {
      expect(found(typed)).toContain(OPEN_DRAWING_TEXT_SIZES)
    })

    it('its own title typed whole leads with it', () => {
      expect(found(TEXT_SIZES_IN_DRAWING)[0]).toBe(OPEN_DRAWING_TEXT_SIZES)
    })
  })
})

describe('the command that opens Settings at what is saved with the drawing', () => {
  beforeEach(() => forgetAskedPart())

  it('is File’s, titled as a second row of Settings that opens a dialog, in thirty letters at the most and with no key', () => {
    const command = getCommand(OPEN_THIS_DRAWING)!
    expect(command.title).toBe(`${SETTINGS_FOR_THIS_DRAWING}…`)
    expect(command.title.startsWith(SETTINGS_TITLE.slice(0, -1))).toBe(true)
    expect(command.title.length).toBeLessThanOrEqual(30)
    expect(command.group).toBe('File')
    expect(command.keys ?? []).toEqual([])
  })

  it('says on its second line what is saved with the drawing and where the row leads', () => {
    expect(commandHint(OPEN_THIS_DRAWING)).toBe('Look and text sizes saved with this drawing: Settings opens there')
  })

  it('opens Settings at the heading of what is saved with the drawing, says nothing and leaves the drawing with its steps of Undo', () => {
    const said = useUI.getState().toasts.length
    const drawing = useDoc.getState().doc
    const steps = useDoc.getState().past.length
    runCommand(OPEN_THIS_DRAWING)

    expect(useUI.getState().dialog).toBe('settings')
    expect([askedPart(), askedTab()]).toEqual([THIS_DRAWING_HEADING, 'look'])
    expect(useUI.getState().toasts).toHaveLength(said)
    expect(useDoc.getState().doc).toBe(drawing)
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('cannot run under another dialog', () => {
    useUI.getState().openDialog('export')

    expect(isEnabled(getCommand(OPEN_THIS_DRAWING)!)).toBe(false)
  })

  describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
    beforeEach(() => useUI.getState().setAppMode(appMode))

    it('its own title typed whole leads with it, with and without the sign that ends it', () => {
      expect(found(SETTINGS_FOR_THIS_DRAWING)[0]).toBe(OPEN_THIS_DRAWING)
      expect(found(getCommand(OPEN_THIS_DRAWING)!.title)[0]).toBe(OPEN_THIS_DRAWING)
    })

    it.each(['settings', 'set', 'drawing', 'draw', 'dra', 'this', 'look', 'saved', 'text size'])('stands under the rows that led “%s” before it came: after the third row, or out of the list', (typed) => {
      const at = found(typed).indexOf(OPEN_THIS_DRAWING)
      expect(at === -1 || at > 2).toBe(true)
    })

    it('“settings” leads with “Settings…” as before', () => {
      expect(found('settings')[0]).toBe(OPEN_SETTINGS)
    })
  })
})

describe('the command that opens Settings at “Connections”', () => {
  beforeEach(() => forgetAskedPart())

  it('is File’s, titled by the part’s heading as a row that opens a dialog', () => {
    const command = getCommand(OPEN_CONNECTIONS)!
    expect(command.title).toBe(`${CONNECTIONS_TITLE}…`)
    expect(command.title).toBe('Connections…')
    expect(command.group).toBe('File')
  })

  it('opens Settings at that part', () => {
    runCommand(OPEN_CONNECTIONS)

    expect(useUI.getState().dialog).toBe('settings')
    expect(askedPart()).toBe(CONNECTIONS_PART_ID)
  })

  it('cannot run under another dialog', () => {
    useUI.getState().openDialog('export')

    expect(isEnabled(getCommand(OPEN_CONNECTIONS)!)).toBe(false)
  })

  describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
    beforeEach(() => useUI.getState().setAppMode(appMode))

    it.each(['connections', 'connection'])('“%s”, the part’s name, leads with it', (typed) => {
      expect(found(typed)[0]).toBe(OPEN_CONNECTIONS)
    })

    it.each(['conn', 'conne', 'connec', 'connect'])('“%s”, on its way to the connector’s tool, leads with that tool', (typed) => {
      expect(found(typed)[0]).toBe('tool.connect')
    })

    it('“what answers”, the words of its second line, leads with the shape that led them, the command under it', () => {
      expect(found('what answers')).toEqual(['insert.concept.aws-bedrock-guardrails', OPEN_CONNECTIONS])
    })
  })
})

describe('the command that opens Settings at its tab “Packs”', () => {
  beforeEach(() => forgetAskedPart())

  it('is File’s, titled by the tab’s name as a row that opens a dialog', () => {
    const command = getCommand(OPEN_ICON_PACKS)!
    expect(command.title).toBe(`${TAB_PACKS}…`)
    expect(command.title).toBe('Packs…')
    expect(command.group).toBe('File')
  })

  it('says on its second line what the tab shows', () => {
    expect(commandHint(OPEN_ICON_PACKS)).toBe('What is installed, where it is kept and how to add more: Settings opens at that tab')
  })

  it('opens Settings at that tab', () => {
    runCommand(OPEN_ICON_PACKS)

    expect(useUI.getState().dialog).toBe('settings')
    expect(askedTab()).toBe(PACKS_TAB)
  })

  it.each<[DialogId | null, boolean]>([
    [null, true],
    ['settings', true],
    ['palette', true],
    ['shortcuts', true],
    ['export', false],
    ['explain', false],
  ])('with the dialog %s open, can run: %s', (dialog, can) => {
    useUI.getState().openDialog(dialog)
    expect(isEnabled(getCommand(OPEN_ICON_PACKS)!)).toBe(can)
  })

  describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
    beforeEach(() => useUI.getState().setAppMode(appMode))

    it.each(['icon pack', 'pack', 'packs'])('“%s” leads with it, and “My shapes…” stands right under it', (typed) => {
      expect(found(typed).slice(0, 2)).toEqual([OPEN_ICON_PACKS, 'insert.myShapes'])
    })

    it.each(['icon pack', 'pack', 'packs'])('“%s” after “/”, the key that adds a shape, leads with “My shapes…”, and the command stands right under it', (typed) => {
      const afterSlash = listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed, [], true).map((row) => row.command.id)
      expect(afterSlash.slice(0, 2)).toEqual(['insert.myShapes', OPEN_ICON_PACKS])
    })

    it('“icon packs”, the title it had, leads with it by either door, and “My shapes…” stands right under it', () => {
      const afterSlash = listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), 'icon packs', [], true).map((row) => row.command.id)
      expect(found('icon packs').slice(0, 2)).toEqual([OPEN_ICON_PACKS, 'insert.myShapes'])
      expect(afterSlash.slice(0, 2)).toEqual([OPEN_ICON_PACKS, 'insert.myShapes'])
    })

    it.each(['icons', 'my icons'])('“%s” leads with “My shapes…”, as it did', (typed) => {
      expect(found(typed)[0]).toBe('insert.myShapes')
    })

    it.each(['pac', 'ico'])('“%s”, on its way to a word, lists the command behind the row that led, and every row that it lists without the command in the same order', (typed) => {
      const without = listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND && command.id !== OPEN_ICON_PACKS), typed).map((row) => row.command.id)
      const rows = found(typed)
      expect(rows.indexOf(OPEN_ICON_PACKS)).toBeGreaterThan(0)
      expect(rows.filter((id) => id !== OPEN_ICON_PACKS)).toEqual(without)
    })
  })
})

describe('the chord', () => {
  /** Presses Ctrl+, (Cmd on a Mac is the same chord to the registry) on an element and says whether the browser was kept from it. */
  function press(on: HTMLElement): boolean {
    const uninstall = installHotkeys(window)
    const event = new KeyboardEvent('keydown', { key: ',', code: 'Comma', ctrlKey: true, bubbles: true, cancelable: true })
    on.dispatchEvent(event)
    uninstall()
    return event.defaultPrevented
  }

  it('opens Settings from the page and is kept from the browser', () => {
    expect(press(document.body)).toBe(true)
    expect(useUI.getState().dialog).toBe('settings')
  })

  it('is the app’s while a name is typed in a field', () => {
    const field = document.body.appendChild(document.createElement('input'))
    expect(press(field)).toBe(true)
    expect(useUI.getState().dialog).toBe('settings')
    field.remove()
  })

  it('opens Settings in place of the shortcuts sheet, whose button leads here', () => {
    useUI.getState().openDialog('shortcuts')
    expect(press(document.body)).toBe(true)
    expect(useUI.getState().dialog).toBe('settings')
  })

  it('under another dialog does nothing, and is still kept from the browser', () => {
    useUI.getState().openDialog('export')
    expect(press(document.body)).toBe(true)
    expect(useUI.getState().dialog).toBe('export')
  })

  it('while presenting opens nothing, and is still kept from the browser', () => {
    useUI.setState({ presenting: true })
    expect(press(document.body)).toBe(true)
    expect(useUI.getState().dialog).toBeNull()
    useUI.setState({ presenting: false })
  })
})
