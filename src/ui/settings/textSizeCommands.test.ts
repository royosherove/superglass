// @vitest-environment jsdom
import { act, createElement } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable } from '../../commands/meta'
import { listed } from '../../commands/palette/testkit'
import { allCommands, formatChord, getCommand, isEnabled, runCommand } from '../../commands/registry'
import { loadSample } from '../../samples'
import { useDoc } from '../../store/docStore'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import type { AppMode, DialogId } from '../../store/uiStore'
import { placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { askedPart } from './openAt'
import { SettingsDialog } from './SettingsDialog'
import { USUAL } from './textSizeChoice'
import type { TextStep } from './textSizeChoice'
import { chooseTextSize, resetTextSize, textSizeInUse } from './textSizeChoices'
import { OPEN_TEXT_SIZE, TEXT_LARGER, TEXT_SMALLER, TEXT_USUAL } from './textSizeCommands'
import { TEXT_SIZE_PART_ID, TEXT_SIZE_TITLE } from './TextSizePart'

/*
 * The interface text's four commands on the real registry: what each is called, what it does and says, when it
 * is greyed and why, that the drawing is left alone, and what finds them in the list of commands.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  resetApp(loadSample('ticket-to-pull-request')!)
  resetTextSize()
})

const ALL = [TEXT_LARGER, TEXT_SMALLER, TEXT_USUAL, OPEN_TEXT_SIZE]
const messages = () => useUI.getState().toasts.map((toast) => toast.message)
const greyed = (id: string) => (isEnabled(getCommand(id)!) ? null : commandUnavailable(id))
const hint = (id: string) => commandMeta(id)?.hint
const found = (typed: string): string[] => listed(allCommands().filter((command) => command.id !== FIND_A_COMMAND), typed).map((row) => row.command.id)

describe('the four commands', () => {
  it('are called by what they do to the interface text, three in View and the one that opens Settings in File, none with a key', () => {
    expect(ALL.map((id) => [getCommand(id)?.title, getCommand(id)?.group, getCommand(id)?.keys])).toEqual([
      ['Larger interface text', 'View', undefined],
      ['Smaller interface text', 'View', undefined],
      ['Usual interface text size', 'View', undefined],
      [`${TEXT_SIZE_TITLE}…`, 'File', undefined],
    ])
  })

  it('say on their second line what will happen', () => {
    expect(ALL.map(hint)).toEqual([
      'The words of menus, bars and panels, one step larger',
      'The words of menus, bars and panels, one step smaller',
      'The size this window opens with',
      'How large the window’s words are: Settings opens at that part',
    ])
  })
})

describe('"Larger interface text"', () => {
  it('goes one step larger at each run and says the size and that the drawing keeps its zoom', () => {
    runCommand(TEXT_LARGER)
    expect([textSizeInUse().step, messages().at(-1)]).toEqual(['115', 'Interface text: 115%. The drawing keeps its own zoom.'])
    runCommand(TEXT_LARGER)
    runCommand(TEXT_LARGER)
    expect([textSizeInUse().step, messages().at(-1)]).toEqual(['150', 'Interface text: 150%. The drawing keeps its own zoom.'])
    expect(localStorage.getItem('superglass.textSize')).toBe('{"step":"150"}')
  })

  it('is greyed at the largest size, says where more is found, and does nothing', () => {
    expect(greyed(TEXT_LARGER)).toBeNull()
    chooseTextSize('150')
    expect(greyed(TEXT_LARGER)).toBe('This is the largest size. For more, use your browser’s own zoom')
    runCommand(TEXT_LARGER)
    expect([textSizeInUse().step, messages()]).toEqual(['150', []])
  })
})

describe('"Smaller interface text"', () => {
  it('is greyed at the usual size and says there is none smaller', () => {
    expect(greyed(TEXT_SMALLER)).toBe('This is the usual size: there is none smaller')
  })

  it('goes one step smaller, and says so by the usual size’s name when it reaches it', () => {
    chooseTextSize('130')
    runCommand(TEXT_SMALLER)
    expect([textSizeInUse().step, messages().at(-1)]).toEqual(['115', 'Interface text: 115%. The drawing keeps its own zoom.'])
    runCommand(TEXT_SMALLER)
    expect([textSizeInUse(), messages().at(-1)]).toEqual([USUAL, 'Interface text: the usual size.'])
  })
})

describe('"Usual interface text size"', () => {
  it('is greyed at the usual size and says so', () => {
    expect(greyed(TEXT_USUAL)).toBe('The interface text is at its usual size')
  })

  it('puts the usual size back from any step, keeps nothing, leaves nothing on the page, and is greyed again', () => {
    chooseTextSize('150')
    expect(greyed(TEXT_USUAL)).toBeNull()
    runCommand(TEXT_USUAL)
    expect([textSizeInUse(), localStorage.getItem('superglass.textSize'), messages().at(-1)]).toEqual([USUAL, null, 'Interface text: the usual size.'])
    expect([document.documentElement.getAttribute('data-text-size'), document.documentElement.getAttribute('style')]).toEqual([null, null])
    expect(greyed(TEXT_USUAL)).not.toBeNull()
  })
})

describe('the message of the size', () => {
  it('is one after three runs, the newest: what was said of an earlier size is taken down', () => {
    runCommand(TEXT_LARGER)
    runCommand(TEXT_LARGER)
    runCommand(TEXT_LARGER)
    expect(messages()).toEqual(['Interface text: 150%. The drawing keeps its own zoom.'])
  })

  it('takes the place of the last of its kind whichever of the three says it, and of no other message', () => {
    useUI.getState().toast('Something else was said')
    runCommand(TEXT_LARGER)
    runCommand(TEXT_LARGER)
    runCommand(TEXT_SMALLER)
    expect(messages()).toEqual(['Something else was said', 'Interface text: 115%. The drawing keeps its own zoom.'])
    runCommand(TEXT_USUAL)
    expect(messages()).toEqual(['Something else was said', 'Interface text: the usual size.'])
  })
})

describe('the drawing', () => {
  it('is the same document after ten runs of the commands, with nothing new to undo', () => {
    const before = structuredClone(useDoc.getState().doc)
    const undo = useDoc.getState().past.length
    for (const id of [TEXT_LARGER, TEXT_LARGER, TEXT_LARGER, TEXT_SMALLER, TEXT_USUAL, TEXT_LARGER, TEXT_SMALLER, TEXT_LARGER, TEXT_LARGER, TEXT_USUAL]) runCommand(id)
    expect(useDoc.getState().doc).toEqual(before)
    expect(useDoc.getState().past.length).toBe(undo)
  })
})

describe('"Interface text size…"', () => {
  it('opens Settings at the part', () => {
    runCommand(OPEN_TEXT_SIZE)
    expect([useUI.getState().dialog, askedPart()]).toEqual(['settings', TEXT_SIZE_PART_ID])
  })

  it.each<[DialogId | null, boolean]>([
    [null, true],
    ['settings', true],
    ['palette', true],
    ['export', false],
  ])('with the dialog %s open, can run: %s', (dialog, can) => {
    useUI.getState().openDialog(dialog)
    expect(isEnabled(getCommand(OPEN_TEXT_SIZE)!)).toBe(can)
  })
})

describe('the part of Settings, with the drawing’s zoom commands registered', () => {
  it('names the drawing’s zoom by the keys a person pressed for it: the chords with Cmd or Ctrl and no Shift, in this machine’s words', () => {
    expect(getCommand('view.zoomIn')?.keys).toContain('Mod+=')
    expect(getCommand('view.zoomOut')?.keys).toContain('Mod+-')
    // The page this test runs in cannot scroll: Settings asks for the part it opens at in view.
    Element.prototype.scrollIntoView ??= () => {}
    const page = placeInPage()
    act(() => useUI.getState().openDialog('settings'))
    act(() => page.root.render(createElement(SettingsDialog)))
    const whose = document.querySelector(`[data-settings-part="${TEXT_SIZE_PART_ID}"] p`)?.textContent
    takeOutOfPage(page)
    expect(whose).toContain(`its zoom is its own (${formatChord('Mod+=')} and ${formatChord('Mod+-')}), and so are`)
    expect(whose).toContain('(Ctrl+= and Ctrl+-)')
  })
})

describe.each<AppMode>(['factory', 'basic'])('typed into the list of commands of %s', (appMode) => {
  beforeEach(() => useUI.getState().setAppMode(appMode))

  it.each<[string, string, TextStep]>([
    ['larger interface', TEXT_LARGER, '100'],
    ['smaller interface', TEXT_SMALLER, '115'],
    ['usual interface', TEXT_USUAL, '115'],
    ['interface text size', OPEN_TEXT_SIZE, '100'],
    ['interface text', OPEN_TEXT_SIZE, '100'],
  ])('“%s” leads with %s, which runs', (typed, id, at) => {
    chooseTextSize(at)
    expect(found(typed)[0]).toBe(id)
    expect(isEnabled(getCommand(id)!)).toBe(true)
  })

  it.each(['zoom', 'zoom in', 'magnify', 'bigger'])('“%s” still leads with the drawing’s “Zoom in”, and lists the text’s commands under it', (typed) => {
    const rows = found(typed)
    expect(rows[0]).toBe('view.zoomIn')
    expect(rows).toContain(TEXT_LARGER)
  })

  it('a step asked for in a sentence is found: “increase font size” and “make text bigger” list “Larger interface text”, “make text smaller” the smaller', () => {
    expect([found('increase font size'), found('make text bigger'), found('make text smaller')].map((rows) => rows.filter((id) => ALL.includes(id)))).toEqual([[TEXT_LARGER, OPEN_TEXT_SIZE], [TEXT_LARGER], [TEXT_SMALLER]])
  })

  it('“zoom” lists the text’s four under every command of the drawing’s zoom', () => {
    const rows = found('zoom')
    const zooms = rows.filter((id) => id.startsWith('view.zoom'))
    expect(zooms.length).toBeGreaterThanOrEqual(3)
    for (const id of ALL) expect(rows.indexOf(id), id).toBeGreaterThan(Math.max(...zooms.map((zoom) => rows.indexOf(zoom))))
  })
})
