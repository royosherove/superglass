// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileCommands } from '../../commands/defs/file'
import { press } from '../../commands/defs/testkit'
import { commandMeta, commandUnavailable, splitDefs } from '../../commands/meta'
import { heardWhilePresenting } from '../../commands/presentKeys'
import { getCommand, installHotkeys, keysOn, registerCommands, runCommand, unregisterCommands } from '../../commands/registry'
import { MAX_TABS, TABS_WITH_A_KEY } from '../../docTabs/tabs'
import { EVERY_TAB_TAKEN, LANDING_IN_PRACTICE, landingRule, WHY_NOT } from '../../docTabs/words'
import { serializeDocument } from '../../model/validate'
import { shutdownPersistence, startNewDocument } from '../../persistence'
import { diagram, diskFile, edit, installPickers, recordToasts, removePickers } from '../../persistence/testing/app'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { docTabCommands, goToId, MOD_KEY, TABS } from './commands'
import { useDocTabs } from './store'
import { freshPage, open, openChanged, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>
let unhear: () => void
const ids = docTabCommands().map((command) => command.id)
/** A switch is asked for by a command and made within the same turn: one moment later it has settled. */
const run = async (id: string): Promise<boolean> => {
  const ran = runCommand(id)
  await settled()
  return ran
}

beforeEach(() => {
  freshPage()
  registerCommands(splitDefs(docTabCommands()))
  unhear = installHotkeys(window)
  toasts = recordToasts()
})

afterEach(() => {
  unhear()
  unregisterCommands(ids)
  shutdownPersistence()
  toasts.stop()
})

describe('“New tab”', () => {
  it('makes an empty diagram in a tab of its own, in front, over an untouched diagram too, with Build open', () => {
    open(diagram('Plan'))
    useUI.setState({ factoryView: 'simulate' })
    expect(runCommand(TABS.new)).toBe(true)
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
    expect(Object.keys(useDoc.getState().doc.nodes)).toEqual([])
    expect(useUI.getState().factoryView).toBe('build')
  })

  it('says nothing at all', async () => {
    openChanged('Mine')
    toasts.clear()
    runCommand(TABS.new)
    await settled()
    expect(useUI.getState().toasts).toEqual([])
  })

  it('says where an opening lands as its hint', () => {
    const hint = commandMeta(TABS.new)?.hint
    expect(typeof hint === 'function' ? hint() : hint).toBe(landingRule(MOD_KEY))
  })

  it(`is greyed at ${MAX_TABS} tabs and says why`, () => {
    for (let n = 1; n < MAX_TABS; n++) runCommand(TABS.new)
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(runCommand(TABS.new)).toBe(false)
    expect(commandUnavailable(TABS.new)).toBe(WHY_NOT.full)
    expect(commandUnavailable(TABS.openInTab)).toBe(WHY_NOT.full)
  })

  it('does nothing while a label is typed', () => {
    open(diagram('Plan'))
    useUI.setState({ editing: { type: 'node', id: 'n_api' } })
    runCommand(TABS.new)
    expect(tabNames()).toEqual(['Plan*'])
  })
})

describe('going to a tab and closing one', () => {
  it('are greyed with one tab and say that only one diagram is open', () => {
    for (const id of [TABS.close, TABS.next, TABS.previous, goToId(1), goToId(2)]) {
      expect(runCommand(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(WHY_NOT.oneTab)
    }
  })

  it('go to the tab of a number, and say that there is none where there is none', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    expect(await run(goToId(1))).toBe(true)
    expect(tabNames()).toEqual(['Mine*', 'Example'])
    expect(runCommand(goToId(3))).toBe(false)
    expect(commandUnavailable(goToId(3))).toBe(WHY_NOT.noSuchTab(3))
  })

  it('walk to the next and the previous tab, round the ends', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    await run(TABS.next)
    expect(tabNames()).toEqual(['Mine*', 'Example'])
    await run(TABS.previous)
    expect(tabNames()).toEqual(['Mine', 'Example*'])
  })

  it('close the tab in front', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    await run(TABS.close)
    expect(tabNames()).toEqual(['Mine*'])
  })
})

describe('closing several tabs', () => {
  const four = () => {
    open(diagram('One'))
    for (const name of ['Two', 'Three', 'Four']) {
      useDocTabs.setState({ next: 'tab' })
      open(diagram(name))
    }
    expect(tabNames()).toEqual(['One', 'Two', 'Three', 'Four*'])
  }

  it('“Close other tabs” closes every tab but the one in front', async () => {
    four()
    await run(goToId(3))
    expect(await run(TABS.closeOthers)).toBe(true)
    await settled()
    expect(tabNames()).toEqual(['Three*'])
  })

  it('“Close tabs to the right” closes the tabs right of the one in front, and is greyed with its reason on the last tab', async () => {
    four()
    expect(runCommand(TABS.closeRight)).toBe(false)
    expect(commandUnavailable(TABS.closeRight)).toBe(WHY_NOT.noneToRight)
    await run(goToId(2))
    expect(await run(TABS.closeRight)).toBe(true)
    await settled()
    expect(tabNames()).toEqual(['One', 'Two*'])
  })

  it('are greyed with one tab, and say that only one diagram is open', () => {
    for (const id of [TABS.closeOthers, TABS.closeRight]) {
      expect(runCommand(id), id).toBe(false)
      expect(commandUnavailable(id), id).toBe(WHY_NOT.oneTab)
    }
  })

  it('have no key, and are no row of the sheet of keys', () => {
    for (const id of [TABS.closeOthers, TABS.closeRight]) expect(getCommand(id)?.keys, id).toBeUndefined()
  })

  it('pass the pinned tabs by, and say that the other tabs are pinned where every other one is', async () => {
    four()
    for (const n of [1, 2, 3]) {
      await run(goToId(n))
      await run(TABS.pin)
    }
    await run(goToId(4))
    expect(runCommand(TABS.closeOthers)).toBe(false)
    expect(commandUnavailable(TABS.closeOthers)).toBe(WHY_NOT.othersPinned)
    await run(goToId(1))
    expect(await run(TABS.closeRight)).toBe(true)
    await settled()
    expect(tabNames()).toEqual(['One*', 'Two', 'Three'])
    expect(commandUnavailable(TABS.closeRight)).toBe(WHY_NOT.noneToRight)
  })
})

describe('“Pin tab” and “Unpin tab”', () => {
  const pinned = (): string[] => {
    const { strip, kept } = useDocTabs.getState()
    return strip.tabs.filter((tab) => tab.pinned).map((tab) => (tab.key === strip.front ? useDoc.getState().doc.name : kept[tab.key].doc.name))
  }
  beforeEach(() => {
    open(diagram('One'))
    for (const name of ['Two', 'Three']) {
      useDocTabs.setState({ next: 'tab' })
      open(diagram(name))
    }
  })

  it('pin the tab in front, which moves to the left and stays in front, and let it go again: the first of the tabs that are not pinned', async () => {
    expect(await run(TABS.pin)).toBe(true)
    expect(tabNames()).toEqual(['Three*', 'One', 'Two'])
    expect(pinned()).toEqual(['Three'])
    await run(goToId(3))
    await run(TABS.pin)
    expect(tabNames()).toEqual(['Three', 'Two*', 'One'])
    await run(goToId(1))
    expect(await run(TABS.unpin)).toBe(true)
    expect(tabNames()).toEqual(['Two', 'Three*', 'One'])
    expect(pinned()).toEqual(['Two'])
  })

  it('are greyed each where it cannot run, and say why: “Pin tab” on a pinned tab, “Unpin tab” on one that is not', async () => {
    expect(runCommand(TABS.unpin)).toBe(false)
    expect(commandUnavailable(TABS.unpin)).toBe(WHY_NOT.notPinned)
    await run(TABS.pin)
    expect(runCommand(TABS.pin)).toBe(false)
    expect(commandUnavailable(TABS.pin)).toBe(WHY_NOT.pinned)
    expect(commandUnavailable(TABS.unpin)).toBeUndefined()
  })

  it('change nothing of the diagram: no step of Undo, and no change that is not saved', async () => {
    await run(TABS.pin)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(useDoc.getState().dirty).toBe(false)
    expect(toasts.all).toEqual([])
  })

  it('do nothing while a label is typed', () => {
    useUI.setState({ editing: { type: 'node', id: 'any' } })
    runCommand(TABS.pin)
    useUI.setState({ editing: null })
    expect(pinned()).toEqual([])
  })

  it('work with one tab too: the only tab can be pinned', async () => {
    freshPage()
    expect(await run(TABS.pin)).toBe(true)
    expect(pinned()).toHaveLength(1)
  })
})

describe('“Open diagram”', () => {
  const OPEN = 'file.open'

  beforeEach(() => registerCommands(splitDefs(fileCommands().filter((command) => command.id === OPEN))))

  afterEach(() => {
    unregisterCommands([OPEN])
    removePickers()
  })

  /** A diagram in a file on the disk, as “Save” writes one. */
  const onDisk = (name: string) => diskFile(`${name}.superglass.json`, serializeDocument(diagram(name)))

  /** Runs the command, and the person picks `file` in the dialog. */
  const pick = async (file: ReturnType<typeof onDisk>): Promise<void> => {
    installPickers({ open: file.handle })
    await getCommand(OPEN)?.run()
    await settled()
  }

  it('opens the file a person picks in a tab of its own, beside an untouched diagram too, which stays as it was', async () => {
    open(diagram('Plan'))
    toasts.clear()
    await pick(onDisk('From a file'))
    expect(tabNames()).toEqual(['Plan', 'From a file*'])
    expect(toasts.messages()).toEqual(['Opened “From a file.superglass.json”.'])
  })

  it('goes to the tab of a file that is open already: no second tab of it is made', async () => {
    open(diagram('Plan'))
    const file = onDisk('From a file')
    await pick(file)
    await pick(onDisk('Another'))
    await pick(file)
    expect(tabNames()).toEqual(['Plan', 'From a file*', 'Another'])
  })

  it('takes the place of a practice drawing, which keeps no tab', async () => {
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    open(diagram('Lesson'))
    await pick(onDisk('From a file'))
    vi.restoreAllMocks()
    expect(tabNames()).toEqual(['From a file*'])
  })

  it('takes the tab of a blank diagram, as the app opens with: no empty tab is left beside the file’s', async () => {
    startNewDocument()
    toasts.clear()
    await pick(onDisk('From a file'))
    expect(tabNames()).toEqual(['From a file*'])
    expect(toasts.messages()).toEqual(['Opened “From a file.superglass.json”.'])
  })

  it(`lands in front where ${MAX_TABS} tabs are open, and says why after its own message`, async () => {
    for (let n = 1; n < MAX_TABS; n++) runCommand(TABS.new)
    // The first tab's diagram has shapes: a blank tab in front would be taken without a word.
    await run(goToId(1))
    toasts.clear()
    await pick(onDisk('From a file'))
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(tabNames()[0]).toBe('From a file*')
    expect(toasts.messages()).toEqual(['Opened “From a file.superglass.json”.', `${EVERY_TAB_TAKEN} The one that was there is kept: File, Reopen previous.`])
  })

  it('still runs from a text field, and leaves no word behind where the dialog is closed with no file', async () => {
    expect(getCommand(OPEN)?.allowInInputs).toBe(true)
    installPickers({ open: null })
    await getCommand(OPEN)?.run()
    open(diagram('Example'))
    expect(tabNames()).toEqual(['Example*'])
  })
})

describe('the keys', () => {
  it('are the browser’s own for its tabs with Alt, a digit for each of the first nine, and Alt+Shift+W for “Close tab” on both keyboards', () => {
    expect(getCommand(TABS.new)?.keys).toEqual(['Alt+Mod+T'])
    expect(getCommand(TABS.openInTab)?.keys).toEqual(['Shift+Mod+O'])
    expect(getCommand(TABS.next)?.keys).toEqual(['Alt+Mod+PageDown'])
    expect(getCommand(TABS.previous)?.keys).toEqual(['Alt+Mod+PageUp'])
    expect(keysOn(TABS.close, 'mac')).toEqual(['Alt+Shift+W'])
    expect(keysOn(TABS.close, 'other')).toEqual(['Alt+Shift+W'])
    for (let n = 1; n <= TABS_WITH_A_KEY; n++) expect(getCommand(goToId(n))?.keys).toEqual([`Alt+Mod+${n}`])
  })

  it('reach their commands: Alt+Mod+T makes a tab, Alt+Mod+1 and Alt+Mod+PageDown go to one', async () => {
    open(diagram('Plan'))
    press('Alt+Mod+T')
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
    press('Alt+Mod+1')
    await settled()
    expect(tabNames()).toEqual(['Plan*', 'Untitled diagram'])
    press('Alt+Mod+PageDown')
    await settled()
    expect(tabNames()).toEqual(['Plan', 'Untitled diagram*'])
  })

  it('close the tab in front by the key of “Close tab”: one press, one tab, and none from a text field, where a Mac types a sign with it', async () => {
    for (const name of ['One', 'Two', 'Three']) {
      useDocTabs.setState({ next: 'tab' })
      open(diagram(name))
    }
    const field = document.body.appendChild(document.createElement('input'))
    press('Alt+Shift+W', field)
    await settled()
    field.remove()
    expect(tabNames()).toHaveLength(4)
    press('Alt+Shift+W')
    await settled()
    expect(tabNames().at(-1)).toBe('Two*')
    // What the keyboard repeats of a key that is held closes no second tab.
    press('Alt+Shift+W', document.body, { repeat: true })
    await settled()
    expect(tabNames()).toHaveLength(3)
  })

  it('never switch tabs from a text field: AltGr and a digit types a bracket there', async () => {
    openChanged('Mine')
    open(diagram('Example'))
    const field = document.body.appendChild(document.createElement('input'))
    field.focus()
    press('Alt+Mod+1', field)
    await settled()
    field.remove()
    expect(tabNames()).toEqual(['Mine', 'Example*'])
    for (const id of ids) expect(getCommand(id)?.allowInInputs ?? false, id).toBe(false)
  })

  it('are silent while presenting: none of them is on the list of what a room hears', () => {
    for (const id of ids) expect(heardWhilePresenting(id), id).toBe(false)
  })
})

describe('a practice drawing', () => {
  it('has no tabs: every command of the tabs is greyed and says so', async () => {
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    edit()
    open(diagram('Next lesson'))
    expect(tabNames()).toEqual(['Next lesson*'])
    for (const id of [TABS.new, TABS.openInTab, TABS.close, TABS.closeOthers, TABS.closeRight, TABS.pin, TABS.unpin, TABS.next, goToId(1)]) expect(commandUnavailable(id), id).toBe(WHY_NOT.practice)
    vi.restoreAllMocks()
  })

  it('is not promised a tab by the rule of where an opening lands: “New tab” says that what is opened takes its place', async () => {
    const practice = await import('../../persistence/practice')
    vi.spyOn(practice, 'inPractice').mockReturnValue(true)
    const hint = commandMeta(TABS.new)?.hint
    expect(typeof hint === 'function' ? hint() : hint).toBe(LANDING_IN_PRACTICE)
    vi.restoreAllMocks()
    expect(typeof hint === 'function' ? hint() : hint).toBe(landingRule(MOD_KEY))
  })
})
