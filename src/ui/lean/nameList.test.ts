// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { KEPT } from '../../docTabs/words'
import { NAME_LIST, THE_NAME } from '../../factory/words/leanLines'
import { shutdownPersistence } from '../../persistence'
import { removeRecent } from '../../persistence/recent'
import { diagram, edit } from '../../persistence/testing/app'
import { useUI } from '../../store/uiStore'
import { CASE_OPEN } from '../case/commands'
import { itemsOf } from '../chrome/AppMenus'
import { MENUS } from '../chrome/menuSpec'
import { DOCUMENT_OPEN } from '../deliver/commands'
import { docTabCommands, goToId, TABS } from '../docTabs/commands'
import { freshPage, open, openChanged, settled, tabNames } from '../docTabs/testkit'
import type { MenuActionItem, MenuItem } from '../kit'
import { gravestBehind, nameInFront, nameList, openDrawings } from './nameList'

/*
 * The list that the drawing's name opens in the simple UI (UI-v2), and what the name's button wears: eight rows
 * over commands of the classic UI, then every other open drawing, by the strip's own names and sentences. The
 * registry, the tabs' store and the keeper are the app's own; the commands of the eight rows are stand-ins.
 */

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

const ran: string[] = []
const NOT_NOW = 'Nothing to send yet'
const stoodIn = (id: string, title: string, more: Partial<Command> = {}): Command => ({ id, title, group: 'File', run: () => void ran.push(id), ...more })
const inFactory = () => useUI.getState().appMode === 'factory'
/** The commands of the eight rows as the app has them, but for "Save as…", which nothing registers here. */
const EIGHT: Command[] = [
  stoodIn('file.rename', 'Rename diagram'),
  stoodIn('file.new', 'New diagram', { keys: ['Alt+Mod+N'] }),
  stoodIn('file.open', 'Open diagram', { keys: ['Mod+O'] }),
  stoodIn('file.examples', 'Browse examples', { keys: ['Alt+Mod+O'] }),
  ...splitDefs([{ ...stoodIn('file.export', 'Export', { keys: ['Mod+E'], enabled: () => false }), meta: { unavailable: NOT_NOW } }]),
  stoodIn(DOCUMENT_OPEN, 'Design document…'),
  stoodIn(CASE_OPEN, 'Business case…', { enabled: inFactory }),
  stoodIn('roadmap.show', 'Show the roadmap', { enabled: inFactory }),
]
const ids = [...EIGHT, ...docTabCommands()].map((command) => command.id)
/** The words of the eight rows, which stand whatever is open; and the word of the row that closes a drawing, which stands only while another is open. */
const { close: CLOSE, ...ALWAYS } = NAME_LIST
/** The strip's sentence of changes that this browser keeps, by the simple UI's road: the drawing's name and its row "Recent". */
const ON_LIST = KEPT.onList.replace('File, Recent diagrams', `${THE_NAME}, ${NAME_LIST.recent}`)

const rows = (list: MenuItem[] = nameList()): MenuActionItem[] => list.filter((row): row is MenuActionItem => row.type !== 'separator' && row.type !== 'label')
const row = (label: string): MenuActionItem => rows().find((one) => one.label === label)!
/** The rows after the last rule: the other open drawings. None where the list has no rule. */
const others = (): MenuActionItem[] => {
  const list = nameList()
  const rule = list.map((one) => one.type).lastIndexOf('separator')
  return rule < 0 ? [] : rows(list.slice(rule + 1))
}
const shape = (list: MenuItem[] | undefined): Array<string | undefined> => (list ?? []).map((one) => (one.type === 'separator' ? '—' : one.label))
/** A person's act and the switch of drawings it asks for. */
const doing = async (what: () => void): Promise<void> => {
  what()
  await settled()
  await settled()
}

beforeEach(() => {
  ran.length = 0
  freshPage()
  useUI.setState({ appMode: 'factory' })
  registerCommands([...EIGHT, ...splitDefs(docTabCommands())])
})

afterEach(() => {
  unregisterCommands(ids)
  shutdownPersistence()
})

describe('the list that the drawing’s name opens', () => {
  it('has the eight rows in their order with the simple UI’s words, each over its command: its chord, its grey and its reason are the registry’s, and a command that is not registered leaves its word greyed', () => {
    expect(rows().map((one) => one.label)).toEqual(Object.values(ALWAYS))
    expect(rows().map((one) => one.command)).toEqual(['file.rename', 'file.new', 'file.open', undefined, 'file.examples', 'file.saveAs', 'file.export', undefined])
    expect([row(NAME_LIST.newDrawing).shortcut, row(NAME_LIST.open).shortcut, row(NAME_LIST.examples).shortcut, row(NAME_LIST.export).shortcut]).toEqual(['Alt+Mod+N', 'Mod+O', 'Alt+Mod+O', 'Mod+E'])
    expect([row(NAME_LIST.rename).disabled, row(NAME_LIST.saveAs).disabled, row(NAME_LIST.export).disabled, row(NAME_LIST.export).description]).toEqual([false, true, true, NOT_NOW])
    row(NAME_LIST.rename).onSelect?.()
    expect(ran).toEqual(['file.rename'])
  })

  it('holds under “Recent” what File, Recent diagrams holds, row for row; and under “Hand over a document…” the three by their own titles in AI factory, the first alone in Basic', async () => {
    await doing(() => {
      openChanged('Mine')
      open(diagram('Example'))
    })
    const file = itemsOf(MENUS.find((menu) => menu.id === 'file')!).find((one) => one.type !== 'separator' && one.label === 'Recent diagrams') as MenuActionItem
    expect(shape(file.submenu).length).toBeGreaterThan(1)
    expect(shape(row(NAME_LIST.recent).submenu)).toEqual(shape(file.submenu))
    expect(shape(row(NAME_LIST.handOver).submenu)).toEqual(['Design document…', 'Business case…', 'Show the roadmap'])
    useUI.setState({ appMode: 'basic' })
    expect(shape(row(NAME_LIST.handOver).submenu)).toEqual(['Design document…'])
  })

  it('holds every open drawing: with one open no row and no rule more; with two, three and four a row for each but the one in front, in the strip’s order and by the strip’s names, each with the key of its “Go to tab”; a row’s press brings its drawing to the front, and the list then holds the one that left', async () => {
    expect([nameList().length, others()]).toEqual([8, []])
    await doing(() => {
      open(diagram('Plan'))
      edit()
      open(diagram('Plan'))
    })
    expect(tabNames()).toEqual(['Plan', 'Plan*'])
    expect(others().map((one) => [one.label, one.shortcut, one.command])).toEqual([['Plan', 'Alt+Mod+1', goToId(1)]])
    await doing(() => {
      edit()
      open(diagram('Costs'))
    })
    await doing(() => {
      edit()
      open(diagram('Roadmap'))
    })
    expect(others().map((one) => [one.label, one.shortcut])).toEqual([
      ['Plan', 'Alt+Mod+1'],
      ['Plan 2', 'Alt+Mod+2'],
      ['Costs', 'Alt+Mod+3'],
    ])
    await doing(() => others()[1].onSelect?.())
    expect(tabNames()).toEqual(['Plan', 'Plan*', 'Costs', 'Roadmap'])
    expect(others().map((one) => one.label)).toEqual(['Plan', 'Costs', 'Roadmap'])
  })

  it('holds “Close this drawing” only while another drawing is open, between two rules of its own, the first parting it from “Hand over a document…”, over the command of “Close tab” with that command’s key: a press closes the drawing in front, the other comes to the front, and the row has gone with both rules', async () => {
    expect(shape(nameList())).toEqual(Object.values(ALWAYS))
    await doing(() => {
      open(diagram('Plan'))
      edit()
      open(diagram('Costs'))
    })
    expect(tabNames()).toEqual(['Plan', 'Costs*'])
    expect(shape(nameList())).toEqual([...Object.values(ALWAYS), '—', CLOSE, '—', 'Plan'])
    expect([row(CLOSE).command, row(CLOSE).shortcut, row(CLOSE).disabled]).toEqual([TABS.close, 'Alt+Shift+W', false])
    await doing(() => row(CLOSE).onSelect?.())
    expect(tabNames()).toEqual(['Plan*'])
    expect(shape(nameList())).toEqual(Object.values(ALWAYS))
  })

  it('says under a drawing’s name where its changes are kept, in the strip’s own words by the simple UI’s road: in the page alone, or by this browser, under the drawing’s name and “Recent”; and nothing under one that has none', async () => {
    let mine = ''
    await doing(() => {
      mine = openChanged('Mine').id
      open(diagram('Example'))
    })
    await doing(() => {
      edit()
      open(diagram('Plain'))
    })
    await doing(() => open(diagram('Last')))
    expect(others().map((one) => [one.label, one.description])).toEqual([
      ['Mine', ON_LIST],
      ['Example', ON_LIST],
    ])
    await doing(() => removeRecent(mine))
    expect(others().map((one) => [one.label, one.description])).toEqual([
      ['Mine', KEPT.pageOnly],
      ['Example', ON_LIST],
    ])
  })
})

describe('what the name’s button wears', () => {
  it('is no mark with no drawing behind, nor with one behind that has no changes; the quiet mark and its sentence with one behind whose changes this browser keeps; the warning’s mark and its sentence with one behind that the page alone keeps, also where another behind it is kept by the browser; and with two of one name open the name in front is the strip’s', async () => {
    expect([gravestBehind(openDrawings()), nameInFront(openDrawings())]).toEqual([undefined, undefined])
    await doing(() => open(diagram('Plan')))
    await doing(() => {
      edit()
      open(diagram('Plan'))
    })
    expect([gravestBehind(openDrawings())?.mark, gravestBehind(openDrawings())?.kept, nameInFront(openDrawings())]).toEqual(['changes', ON_LIST, 'Plan 2'])
    let mine = ''
    await doing(() => {
      edit()
      mine = openChanged('Mine').id
    })
    await doing(() => {
      edit()
      open(diagram('Last'))
    })
    await doing(() => removeRecent(mine))
    const gravest = gravestBehind(openDrawings())
    expect([gravest?.name, gravest?.mark, gravest?.kept]).toEqual(['Mine', 'pageOnly', KEPT.pageOnly])
    expect(openDrawings().map((one) => one.mark)).toEqual(['changes', 'changes', 'pageOnly', 'none'])
  })
})
