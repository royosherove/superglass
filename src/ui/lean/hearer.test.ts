// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast, untoast } from '../../commands/context'
import { registerAllCommands } from '../../commands/defs'
import { resetApp } from '../../commands/defs/testkit'
import { endPresenting, PRESENTING, startPresenting } from '../../commands/present'
import { runCommand, shortcutLabel } from '../../commands/registry'
import { SHELL_FULL, SHELL_LEAN } from '../../commands/shellSwitch'
import { closedWithChanges } from '../../docTabs/words'
import { bringsItBack, NAME_LIST, THE_NAME } from '../../factory/words/leanLines'
import { NOW_CLASSIC, NOW_SIMPLE, NOW_SIMPLE_AGAIN } from '../../factory/words/shellSwitch'
import { messageLeft, sayTogether } from '../../persistence/replace'
import { startShell } from '../../store/shellChoice'
import { useUI } from '../../store/uiStore'
import { asWhereNoFolderCame, folderHasCome, lineSpeaks } from '../chrome/leanStands'
import { leanGivesDocksBack } from '../factory/leanDocks'
import { BUILD_ONLY_ENDED } from '../modes/words'
import { leanGivesSidePanelBack } from '../sidePanel/away'
import '../modes/buildOnly'
import { MIN_READING_MS } from '../chrome/toastTiming'
import { showSaidEarlier, startHearer, useSaid } from './hearer'
import { notRead, NOTHING_SAID } from './lineSays'

/*
 * The hearer of the simple UI's (UI-v2's) place line, with the app's own stores, commands and clock: what it
 * hears of the store's one deed, who has the voice at the instant of each saying, what it forgets in the store
 * and what it tells persistence. Each case ends with the classic UI in use, no folder come and no door laid.
 */

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())
vi.mock('../../persistence/replace', async (original) => {
  const real = await original<typeof import('../../persistence/replace')>()
  return { ...real, messageLeft: vi.fn(real.messageLeft) }
})

const said = () => useSaid.getState().said
const rows = () => said().rows.map((row) => `${row.asSaid}${row.times > 1 ? ` x${row.times}` : ''}`)
/** The words that stand at the right of the place line, as the simple UI words them; null where nothing stands. */
const right = () => said().rows.find((row) => row.key === said().standing?.key)?.shown ?? null
const held = () => useUI.getState().toasts.map((one) => one.message)
/** The sentence of a close as the simple UI says it: by its road, with the key that brings the drawing back as the registry prints it. */
const closedSays = (name: string): string => `“${name}” is closed. Its changes are kept: ${THE_NAME}, ${NAME_LIST.recent}. ${bringsItBack(shortcutLabel('file.reopenPrevious')!)}`
/** The end of the turn that runs: the hearer's own count moves on. */
const turn = () => new Promise<void>((resolve) => queueMicrotask(resolve))

/** The place line speaks: the simple UI in use in AI factory's Build, its folder come and the hearer started. */
function speaking(): void {
  useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
  startShell('lean')
  startHearer()
  folderHasCome()
}

beforeEach(() => {
  localStorage.clear()
  resetApp()
  registerAllCommands()
  vi.mocked(messageLeft).mockClear()
})

afterEach(async () => {
  await turn()
  endPresenting()
  startShell(null)
  asWhereNoFolderCame()
  leanGivesSidePanelBack()
  leanGivesDocksBack()
  for (const one of useUI.getState().toasts) useUI.getState().dismissToast(one.id)
  useUI.setState({ showUI: true, buildOnly: false, dialog: null })
  useSaid.setState({ said: NOTHING_SAID, open: false, delivered: 0 })
})

describe('the hearer of the place line', () => {
  it('takes in, as it starts, what the first download’s ear kept before the folder came: each is a row, and the newest that a pop-up would still show comes to the right as the folder comes, told by the line where no list of pop-ups was on the page', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'build', showUI: true, buildOnly: false, dialog: null })
    // The page's start speaks before the choice of the interface is read: the ear has nothing of that, and the store still holds it.
    useUI.getState().toast('Said as the page starts.')
    startShell('lean')
    useUI.getState().toast('Restored your diagram. 2 problems were repaired.')
    useUI.getState().toast('The diagram kept in this browser is damaged and could not be opened, so it was set aside.', 'error')
    expect(rows()).toEqual([])
    startHearer()
    expect([rows(), right()]).toEqual([['Said as the page starts.', 'Restored your diagram. 2 problems were repaired.', 'The diagram kept in this browser is damaged and could not be opened, so it was set aside.'], null])
    folderHasCome()
    expect(right()).toBe('The diagram kept in this browser is damaged and could not be opened, so it was set aside.')
    expect(said().told.map((one) => [one.words, one.alert])).toEqual([[right(), true]])
  })

  it('hears a message by each of the three doors once, with its tone, its words as said and its words through the table: the store’s deed, the commands’ own, and the taking back', async () => {
    speaking()
    useUI.getState().toast('The file could not be opened.', 'error')
    await turn()
    toast('“Checkout” is closed. Its changes are kept: File, Recent diagrams.')
    await turn()
    expect(said().rows.map((row) => [row.asSaid, row.shown, row.tone, row.times])).toEqual([
      ['The file could not be opened.', 'The file could not be opened.', 'error', 1],
      ['“Checkout” is closed. Its changes are kept: File, Recent diagrams.', closedSays('Checkout'), 'info', 1],
    ])
    expect([right(), notRead(said()).length]).toEqual([closedSays('Checkout'), 1])
    untoast('“Checkout” is closed. Its changes are kept: File, Recent diagrams.')
    // Taken back, it does not stand, and the place goes to the error that was not read.
    expect([right(), said().rows.length]).toEqual(['The file could not be opened.', 2])
  })

  it('compares the two lists the store hands it: the sentence of the mode’s end, said inside the store’s own change, is heard once, and it is the line’s', async () => {
    speaking()
    useUI.setState({ buildOnly: true })
    expect(lineSpeaks()).toBe(false)
    // Another hand ends the mode: the mode's own listener says so inside this change of the store, its flag already down.
    useUI.setState({ buildOnly: false })
    await turn()
    expect(rows()).toEqual([BUILD_ONLY_ENDED])
    expect(right()).toBe('Distraction-free build has ended.')
  })

  it('asks who has the voice at the instant of each deed, run for real: the hidden interface and presenting say theirs as pop-ups; the switch back says its sentence as a pop-up; a switch to the simple UI says its sentence at the line', async () => {
    speaking()
    runCommand('view.ui')
    await turn()
    expect([useUI.getState().showUI, rows().length, right(), said().told]).toEqual([false, 1, null, []])
    runCommand('view.ui')
    startPresenting()
    await turn()
    expect([rows().includes(PRESENTING), right(), said().told]).toEqual([true, null, []])
    endPresenting()
    useUI.getState().setShowUI(true)
    await turn()
    // The switch back lays the choice, then speaks: no line speaks then, and a pop-up shows it.
    expect(runCommand(SHELL_FULL)).toBe(true)
    await turn()
    expect([held().includes(NOW_CLASSIC), right(), said().popped.length]).toEqual([true, null, 1])
    // A switch to the simple UI in a page whose folder has come: the choice is laid first, and the sentence is the line's.
    expect(runCommand(SHELL_LEAN)).toBe(true)
    await turn()
    expect(right()?.startsWith(NOW_SIMPLE)).toBe(true)
    expect(said().told.at(-1)?.words).toBe(right())
    expect(runCommand(SHELL_FULL)).toBe(true)
    expect(runCommand(SHELL_LEAN)).toBe(true)
    await turn()
    expect(right()).toBe(NOW_SIMPLE_AGAIN)
  })

  it('forgets in the store what was replaced at the right, so that a refusal said again with another sentence between is heard again; its own forgetting is no taking back; persistence is told that a closed drawing’s sentence left in the words as said, and of an error only when the list was opened and closed', async () => {
    speaking()
    toast('Nothing to paste.')
    await turn()
    toast('Copied.')
    await turn()
    expect([held(), rows(), right()]).toEqual([['Copied.'], ['Nothing to paste.', 'Copied.'], 'Copied.'])
    toast('Nothing to paste.')
    await turn()
    expect([rows(), right(), said().rows[0].read]).toEqual([['Nothing to paste. x2', 'Copied.'], 'Nothing to paste.', true])
    // What is said together of closed drawings, which the table changes: persistence hears the classic UI's words, and begins anew.
    vi.mocked(messageLeft).mockClear()
    sayTogether((closed) => closedWithChanges('Checkout', closed))
    await turn()
    expect(right()).toBe(closedSays('Checkout'))
    toast('Copied.')
    await turn()
    expect(vi.mocked(messageLeft).mock.calls.map(([words]) => words)).toContain(closedWithChanges('Checkout', 1))
    sayTogether((closed) => closedWithChanges('Billing', closed))
    await turn()
    expect(right()).toBe(closedSays('Billing'))
    // An error that left the right part: persistence is told only once it was read.
    useUI.getState().toast('The file could not be opened.', 'error')
    await turn()
    toast('Copied.')
    await turn()
    expect(vi.mocked(messageLeft).mock.calls.map(([words]) => words)).not.toContain('The file could not be opened.')
    expect(notRead(said()).length).toBe(1)
    showSaidEarlier(true)
    showSaidEarlier(false)
    expect(vi.mocked(messageLeft).mock.calls.map(([words]) => words)).toContain('The file could not be opened.')
    expect(notRead(said()).length).toBe(0)
  })

  it('lists what is said with the classic UI in use, forgets nothing in the store and tells nothing (a guard)', async () => {
    speaking()
    startShell(null)
    toast('Nothing to paste.')
    await turn()
    useUI.getState().toast('The file could not be opened.', 'error')
    await turn()
    toast('Copied.')
    await turn()
    expect([rows(), right(), said().told, held()]).toEqual([['Nothing to paste.', 'The file could not be opened.', 'Copied.'], null, [], ['Nothing to paste.', 'The file could not be opened.', 'Copied.']])
    expect(vi.mocked(messageLeft)).not.toHaveBeenCalled()
  })

  it('brings a message that stays back when the later one was read, with its button, until the app takes it back', async () => {
    vi.useFakeTimers()
    try {
      speaking()
      const STAYS = 'Files were updated.'
      useUI.getState().toast(STAYS, 'info', { stays: true, action: 'page.reload' })
      await turn()
      toast('Copied.')
      await turn()
      expect(right()).toBe('Copied.')
      vi.advanceTimersByTime(MIN_READING_MS - 1)
      expect(right()).toBe('Copied.')
      vi.advanceTimersByTime(1)
      expect([right(), said().standing?.action, held()]).toEqual([STAYS, 'page.reload', [STAYS]])

      // The later one said again has its whole time again.
      toast('Copied.')
      await turn()
      vi.advanceTimersByTime(MIN_READING_MS - 1)
      expect(right()).toBe('Copied.')
      untoast(STAYS)
      vi.advanceTimersByTime(60_000)
      expect(right()).toBe('Copied.')
    } finally {
      vi.useRealTimers()
    }
  })
})
