// @vitest-environment jsdom
import { act } from 'react'
import type { Root } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConnectFacts } from '../../api/connect'
import { SHIPPED_SETS } from '../../art/shippedSets'
import { customCommands } from '../../commands/defs/custom'
import { splitDefs } from '../../commands/meta'
import { registerCommands, unregisterCommands } from '../../commands/registry'
import type { Extension } from '../../extend/format'
import { setKnown } from '../../extend/known'
import { CARD_SAYS } from '../../extend/packs/card'
import { EVERY_SHIPPED_PACK } from '../../model/defaults'
import { NAME } from '../../name.mjs'
import { useUI } from '../../store/uiStore'
import { memoryStorage } from '../../store/testkit'
import { countWhatIsInThePageAsOnScreen, placeInPage, takeOutOfPage } from '../agent/testing/panelDom'
import { useConnect } from '../connect/store'
import { extendCommands } from '../extend/commands'
import { EXTEND_GUIDE_TITLE, extendGuideCommands } from '../extendGuide/guideCommand'
import { useExtendUi } from '../extend/open'
import { SETTINGS_PARTS } from './parts'
import { SettingsDialog } from './SettingsDialog'
import { RESET } from './words'

/**
 * The tab "Packs" of the dialog "Settings" as the app draws it: what comes with the app, each row read
 * from the app's own lists; the packs of the workspace as a stood-in server answers them; the icon sets that a
 * person added, as the app's list of extensions holds them; how to add more; and a foot that has nothing of it
 * to reset.
 */

/** Whether the page says that a server which reads packs handed it out. */
const mark = vi.hoisted(() => ({ laid: false }))
vi.mock('../../extend/packs/marked', () => ({ packsAreMarked: () => mark.laid }))

/** The label that the tab has once the workspace's shelf of extensions has answered: none while the page keeps what was added itself. */
const shelf = vi.hoisted(() => ({ label: null as string | null }))
vi.mock('../../extend/workspace', async (original) => ({ ...(await original<object>()), workspaceLabel: () => shelf.label }))

/** The laying of a list's shapes into the list of commands: its own rows hold what it does. */
const laying = vi.hoisted(() => ({ layCopiedShapes: vi.fn(async (_list: unknown) => undefined) }))
vi.mock('../myShapes/copiedShapes', async (original) => ({ ...(await original<object>()), ...laying }))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let page: { host: HTMLDivElement; root: Root }

const press = (el: HTMLElement): void => act(() => el.click())
const tab = (name: string) => [...document.querySelectorAll<HTMLElement>('.k-dialog [role="tab"]')].find((one) => one.textContent === name)!
/** The tab's one section, which is in the page whether or not the tab shows. */
const packs = () => document.querySelector<HTMLElement>('[data-settings-part="packs"]')!
/** The rows of a list, each as its words with one space between them. */
const rowsOf = (list: Element | null | undefined) => [...(list?.querySelectorAll('.settings-packs__row') ?? [])].map((row) => [...row.children].map((cell) => cell.textContent).join(' '))
/** The list that a heading of the tab names. */
const listUnder = (heading: string) => document.querySelector(`[aria-labelledby="${[...packs().querySelectorAll('h3, h4')].find((head) => head.textContent === heading)?.id}"]`)
/** The line that folds the packs of shapes, and the rows behind it. */
const fold = () => packs().querySelector<HTMLButtonElement>('button[aria-expanded]')!
const folded = () => document.getElementById(fold().getAttribute('aria-controls')!)!
const foot = () => [...document.querySelectorAll('.k-dialog__foot > *')].map((one) => one.textContent)
/** The sentences of the tab that are no row's, and its lines that end in a button, each with that button's words last. */
const says = () => [...packs().querySelectorAll('.settings-packs__says')].map((one) => one.textContent)
const steps = () => [...packs().querySelectorAll('.settings-packs__step')].map((one) => [...one.children].map((part) => part.textContent).join(' | '))
const button = (name: string) => [...packs().querySelectorAll<HTMLButtonElement>('button')].find((one) => one.textContent === name)!
/** The folder's line: what is drawn, and the name of the button that copies it. */
const folderLine = () => [packs().querySelector('.k-copyline__text')?.textContent, packs().querySelector('.k-copyline button')?.getAttribute('aria-label')]
/** Every folder's line of the tab, in the tab's order: what each draws. */
const folderLines = () => [...packs().querySelectorAll('.k-copyline__text')].map((line) => line.textContent)
/** Lets what the page asked be answered and drawn. */
const answered = (): Promise<void> => act(async () => void (await new Promise((turn) => setTimeout(turn))))

const FOLDER = '/home/me/diagrams/packs'
const aPack = (id: string, name: string, icons: string[], shapes: string[], more: { faults?: string[]; left?: string[] } = {}) => ({ id, name, about: '', release: '1.0.0', from: null, mark: '1', icons, shapes, left: more.left ?? [], faults: more.faults ?? [] })
const HELLO = aPack('hello', 'Hello pack', ['router', 'trap', 'gate'], ['crate', 'lambda'])
/** What a server says of a pack whose small file it could not read: one sentence, whose first clause the row says. */
const NOT_JSON = 'Its small file is not JSON: line 3.'
const BROKEN = aPack('broken', 'Broken', [], [], { faults: [NOT_JSON] })
const listOf = (listed: unknown[], more: { left?: string[]; unread?: string | null } = {}) => ({ folder: FOLDER, packs: listed, left: more.left ?? [], unread: more.unread ?? null })

/** Something that the app's list of extensions holds: an icon set that was added and is on, but for what `more` says. */
const onShelf = (id: string, name: string, more: Partial<Extension> = {}) => ({ id, extension: { id, kind: 'icons', name, accepted: true, on: true, ...more } as Extension })
const BLUEPRINT = onShelf('x-blueprint', 'Blueprint')
const COSTS = onShelf('x-costs', 'Costs', { kind: 'view' })
/** The tab's headings, in its order. */
const heads = () => [...packs().querySelectorAll('h3')].map((head) => head.textContent)

/** Every request for the packs that the page made of the stood-in server, and what that server answers them. Nothing else is answered. */
let asked: string[]
let answer: () => Promise<Response>
const answers = (list: unknown) => (): Promise<Response> => Promise.resolve(new Response(JSON.stringify(list)))
/** The tab shown on a page that a server which reads packs handed out, once that server has answered. */
async function shownWith(list: unknown): Promise<void> {
  mark.laid = true
  answer = answers(list)
  press(tab('Packs'))
  await answered()
}

const COMMANDS = [...customCommands(), ...extendCommands(), ...extendGuideCommands()]

/** The line of “Add more” that leads to how the app is extended: its button is named as that command. */
const MAKE_YOUR_OWN = `Make your own: | ${EXTEND_GUIDE_TITLE}`

beforeAll(async () => {
  // The dialog is a chunk of its own, loaded when the tab first stands: here it is at hand before a row asks.
  await import('../packs/InstallDialog')
  // So is the line that says where a pack is from, loaded when a pack first carries what the server said of it.
  await import('../myShapes/PackFromLine')
})

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  mark.laid = false
  shelf.label = null
  asked = []
  answer = answers(listOf([]))
  vi.stubGlobal('fetch', (address: string) => {
    if (!address.startsWith('/api/packs')) return Promise.reject(new Error('not stood in'))
    asked.push(address)
    return answer()
  })
  laying.layCopiedShapes.mockClear()
  registerCommands(splitDefs(COMMANDS))
  useConnect.setState({ facts: { home: '/home/me' } as ConnectFacts })
  countWhatIsInThePageAsOnScreen()
  page = placeInPage()
  act(() => useUI.getState().openDialog('settings'))
  act(() => page.root.render(<SettingsDialog />))
})

afterEach(() => {
  takeOutOfPage(page)
  act(() => setKnown([]))
  act(() => useUI.getState().openDialog(null))
  unregisterCommands(COMMANDS.map((command) => command.id))
  useConnect.setState({ facts: null })
  vi.unstubAllGlobals()
})

describe('what comes with the app', () => {
  it('stands under a heading that says the app’s name: the shipped icon sets in the order of the chooser of icon sets, each with its folder’s name', () => {
    press(tab('Packs'))
    expect([...packs().querySelectorAll('h3')].map((head) => head.textContent)).toEqual([`Comes with ${NAME.display}`, 'Your packs', 'Add more'])
    expect(rowsOf(listUnder('Icon sets'))).toEqual(SHIPPED_SETS.map((set) => `${set.name} ${set.id}/`))
  })

  it('a fold says how many shapes stand in how many packs and is closed at first, its rows in the page; a press opens it to a row for each pack, whose shapes sum to the count of its line', () => {
    press(tab('Packs'))
    const [, shapes, inPacks] = /^([\d,]+) shapes in (\d+) packs$/.exec(fold().textContent ?? '')?.map((count) => count.replace(',', '')) ?? []
    expect(fold().getAttribute('aria-expanded')).toBe('false')
    expect(folded().hidden).toBe(true)

    press(fold())
    expect(fold().getAttribute('aria-expanded')).toBe('true')
    expect(folded().hidden).toBe(false)
    const holding = EVERY_SHIPPED_PACK.filter((pack) => pack.shapes.length > 0)
    // A pack of one shape says "1 shape".
    expect(rowsOf(folded())).toEqual(holding.map((pack) => `${pack.name} ${pack.shapes.length} ${pack.shapes.length === 1 ? 'shape' : 'shapes'} ${pack.id}/`))
    expect(rowsOf(folded())).toContain('Kiro 9 shapes kiro/')
    expect(rowsOf(folded())).toHaveLength(Number(inPacks))
    expect(holding.reduce((sum, pack) => sum + pack.shapes.length, 0)).toBe(Number(shapes))

    press(fold())
    expect(folded().hidden).toBe(true)
  })

  it('the fold names AWS services with its 762 shapes and its folder right behind Architecture, and its line says the sum of its rows, past 999 with a comma', () => {
    press(tab('Packs'))
    press(fold())
    const rows = rowsOf(folded())
    expect(rows[rows.findIndex((row) => row.startsWith('Architecture ')) + 1]).toBe('AWS services 762 shapes aws/')
    const sum = rows.reduce((shapes, row) => shapes + Number(/ (\d+) shapes? /.exec(row)?.[1]), 0)
    expect(sum).toBeGreaterThan(999)
    expect(fold().textContent).toBe(`${String(sum).replace(/\B(?=\d{3}$)/, ',')} shapes in ${rows.length} packs`)
  })

  it('stands under the folder that it lies in where the server says it: a line to copy right under the heading, drawn from the home folder’s sign and copied whole; a folder outside the home folder is drawn whole', async () => {
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (written: string) => void copied.push(written) } })
    await shownWith({ ...listOf([HELLO]), shipped: '/home/me/app/builtin' })
    const comesWith = packs().querySelector('.settings-packs__block')!
    expect([...comesWith.children].slice(0, 3).map((part) => part.querySelector('.k-copyline__text')?.textContent ?? part.textContent)).toEqual([`Comes with ${NAME.display}`, '~/app/builtin', 'Icon sets'])
    expect(comesWith.querySelector('.k-copyline button')?.getAttribute('aria-label')).toBe('Copy this folder’s path')
    expect(folderLines()).toEqual(['~/app/builtin', '~/diagrams/packs'])
    await act(async () => comesWith.querySelector<HTMLButtonElement>('.k-copyline button')!.click())
    expect(copied).toEqual(['/home/me/app/builtin'])

    answer = answers({ ...listOf([HELLO]), shipped: '/opt/app/builtin' })
    press(button('Look again'))
    await answered()
    expect(folderLines()).toEqual(['/opt/app/builtin', '~/diagrams/packs'])
  })

  it('has no such line where the server says no folder for it: an older server’s answer, and one that says the folder is not on the disk', async () => {
    await shownWith({ ...listOf([HELLO]), shipped: '/home/me/app/builtin' })
    expect(folderLines()).toHaveLength(2)

    for (const says of [listOf([HELLO]), { ...listOf([HELLO]), shipped: null }]) {
      answer = answers(says)
      press(button('Look again'))
      await answered()
      expect(folderLines()).toEqual(['~/diagrams/packs'])
    }
  })
})

describe('your packs', () => {
  it('are asked of the server when the tab comes to show and each time it shows again, never as Settings opens; each list that comes is handed on, so that its shapes stand in the list of commands', async () => {
    mark.laid = true
    answer = answers(listOf([HELLO]))
    await answered()
    expect(asked).toEqual([])

    press(tab('Packs'))
    await answered()
    expect(asked).toEqual(['/api/packs'])
    press(tab('General'))
    await answered()
    expect(asked).toEqual(['/api/packs'])
    press(tab('Packs'))
    await answered()
    expect(asked).toEqual(['/api/packs', '/api/packs'])
    expect(laying.layCopiedShapes.mock.calls.map(([list]) => (list as { folder: string }).folder)).toEqual([FOLDER, FOLDER])
  })

  it('stand under their folder, a line to copy that is drawn from the home folder’s sign and copied whole; a pack is a row: its name, what it holds, its folder’s name', async () => {
    const copied: string[] = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (written: string) => void copied.push(written) } })
    await shownWith(listOf([HELLO]))
    expect(folderLine()).toEqual(['~/diagrams/packs', 'Copy this folder’s path'])
    await act(async () => packs().querySelector<HTMLButtonElement>('.k-copyline button')!.click())
    expect(copied).toEqual([FOLDER])
    expect(rowsOf(listUnder('Your packs'))).toEqual(['Hello pack 3 pictures, 2 shapes hello/'])
    expect(says()).toEqual([])
  })

  it('a pack that is not read says so in its row, with the server’s sentence whole under it', async () => {
    await shownWith(listOf([HELLO, BROKEN]))
    expect(rowsOf(listUnder('Your packs'))).toEqual(['Hello pack 3 pictures, 2 shapes hello/', `Broken not read: Its small file is not JSON broken/ ${NOT_JSON}`])
  })

  it('a folder that holds the files of extensions and no pack says under its row, whole, where they go', async () => {
    const whereTheyGo = CARD_SAYS.extensionFiles(2)
    await shownWith(listOf([aPack('views', 'views', [], [], { faults: [whereTheyGo] })]))
    expect(rowsOf(listUnder('Your packs'))).toEqual([`views not read: This folder holds 2 extension files and no pack views/ ${whereTheyGo}`])
  })

  it('a pack whose icon set was taken says the set after what else it holds, in its row', async () => {
    await shownWith(listOf([{ ...aPack('look', 'Look pack', ['router', 'trap', 'gate'], ['crate', 'lambda']), iconSet: '12 pictures of its own, 178 from its grammar.' }]))
    expect(rowsOf(listUnder('Your packs'))).toEqual(['Look pack 3 pictures, 2 shapes, an icon set look/'])
  })

  it('say “None yet.” where the workspace has none, and offer “My shapes…” only while a pack is listed: it opens that dialog', async () => {
    await shownWith(listOf([]))
    expect(says()).toEqual(['None yet.'])
    expect(steps()).toEqual(['Packs from a folder on GitHub: | Install from an address…', 'A folder of pictures: copy it into the folder of your packs, then | Look again', 'An icon set: ask the agent “make me a set of icons like ...”, or | Add from a file…', MAKE_YOUR_OWN])

    answer = answers(listOf([HELLO]))
    press(button('Look again'))
    await answered()
    expect(says()).toEqual([])
    expect(steps()[0]).toBe('Place their pictures from | My shapes…')
    press(button('My shapes…'))
    expect(useUI.getState().dialog).toBe('myShapes')
  })

  it('say what the server says of the folder itself as it comes: why no pack is read in place of the rows, and under them what lies loose in it', async () => {
    const LOOSE = '2 pictures lie loose in "packs". Put them in a folder of their own.'
    await shownWith(listOf([HELLO], { left: [LOOSE] }))
    expect(says()).toEqual([LOOSE])
    expect(rowsOf(listUnder('Your packs'))).toHaveLength(1)

    const NO_FOLDER = '"packs" of this workspace is a link, not a folder of its own: no pack is read.'
    answer = answers(listOf([], { unread: NO_FOLDER }))
    press(button('Look again'))
    await answered()
    expect(says()).toEqual([NO_FOLDER])
    expect(listUnder('Your packs')).toBeNull()
  })

  it('with no server behind the page say so, with no folder line, ask nothing, and keep of “Add more” the icon set’s line and the line that leads to making your own', async () => {
    press(tab('Packs'))
    await answered()
    expect(says()).toEqual(['Packs are read by the app’s server, and this page has none behind it.'])
    expect(folderLine()).toEqual([undefined, undefined])
    expect(steps()).toEqual(['An icon set: ask the agent “make me a set of icons like ...”, or | Add from a file…', MAKE_YOUR_OWN])
    expect(asked).toEqual([])
  })

  it('where the server gives no answer say that the packs could not be read, with no folder line, and “Look again” asks once more', async () => {
    mark.laid = true
    answer = () => Promise.reject(new Error('no answer'))
    press(tab('Packs'))
    await answered()
    expect(says()).toEqual(['The packs of this workspace could not be read: the server did not answer.'])
    expect(folderLine()).toEqual([undefined, undefined])

    answer = answers(listOf([HELLO]))
    press(button('Look again'))
    await answered()
    expect(says()).toEqual([])
    expect(rowsOf(listUnder('Your packs'))).toEqual(['Hello pack 3 pictures, 2 shapes hello/'])
  })
})

describe('your icon sets', () => {
  it('are no group of the tab while no icon set is added: an offer that nobody added makes none, nor does an added view', () => {
    act(() => setKnown([onShelf('x-offered', 'Offered', { accepted: false }), COSTS]))
    press(tab('Packs'))
    expect(heads()).toEqual([`Comes with ${NAME.display}`, 'Your packs', 'Add more'])
  })

  it('stand between “Your packs” and “Add more” once one is added, in the order of the app’s list: a row says the set’s name and its id, which its file’s name begins with, and “switched off” where it is; the group follows the list, and goes with its last set', () => {
    press(tab('Packs'))
    act(() => setKnown([BLUEPRINT, COSTS, onShelf('x-sketch', 'Sketch', { on: false })]))
    expect(heads()).toEqual([`Comes with ${NAME.display}`, 'Your packs', 'Your icon sets', 'Add more'])
    expect(rowsOf(listUnder('Your icon sets'))).toEqual(['Blueprint x-blueprint', 'Sketch switched off x-sketch'])

    act(() => setKnown([onShelf('x-sketch', 'Sketch')]))
    expect(rowsOf(listUnder('Your icon sets'))).toEqual(['Sketch x-sketch'])
    act(() => setKnown([COSTS]))
    expect(heads()).toEqual([`Comes with ${NAME.display}`, 'Your packs', 'Add more'])
  })

  it('stand under the folder that the workspace keeps them in, a line to copy drawn from the home folder’s sign, where the server says that folder and what was added is kept in the workspace; where the server says none, or the page keeps what was added itself, the rows stand with no folder', async () => {
    const EXTENSIONS = '/home/me/diagrams/extensions'
    act(() => setKnown([BLUEPRINT]))
    shelf.label = 'this tab'
    await shownWith({ ...listOf([]), extensions: EXTENSIONS })
    expect(folderLines()).toEqual(['~/diagrams/packs', '~/diagrams/extensions'])
    expect(listUnder('Your icon sets')?.previousElementSibling?.querySelector('.k-copyline__text')?.textContent).toBe('~/diagrams/extensions')

    answer = answers(listOf([]))
    press(button('Look again'))
    await answered()
    expect(folderLines()).toEqual(['~/diagrams/packs'])

    shelf.label = null
    answer = answers({ ...listOf([]), extensions: EXTENSIONS })
    press(button('Look again'))
    await answered()
    expect(folderLines()).toEqual(['~/diagrams/packs'])
    expect(rowsOf(listUnder('Your icon sets'))).toEqual(['Blueprint x-blueprint'])
  })

  it('stand on a page with no server behind it too, where the browser keeps what was added: the rows, and no folder', () => {
    act(() => setKnown([BLUEPRINT]))
    press(tab('Packs'))
    expect(heads()).toEqual([`Comes with ${NAME.display}`, 'Your packs', 'Your icon sets', 'Add more'])
    expect(rowsOf(listUnder('Your icon sets'))).toEqual(['Blueprint x-blueprint'])
    expect(folderLines()).toEqual([])
  })
})

describe('add more', () => {
  it('“Look again” reads “Looking” and is greyed, not switched off, while the server is asked: a press meanwhile asks nothing more, and the answer’s new pack is listed', async () => {
    await shownWith(listOf([]))
    let answerNow = (): void => {}
    answer = () => new Promise((resolve) => (answerNow = () => resolve(new Response(JSON.stringify(listOf([HELLO]))))))
    press(button('Look again'))
    expect(asked).toHaveLength(2)
    const looking = button('Looking')
    expect([looking.getAttribute('aria-disabled'), looking.disabled]).toEqual(['true', false])
    press(looking)
    expect(asked).toHaveLength(2)

    await act(async () => answerNow())
    await answered()
    expect(button('Look again').getAttribute('aria-disabled')).toBeNull()
    expect(rowsOf(listUnder('Your packs'))).toEqual(['Hello pack 3 pictures, 2 shapes hello/'])
  })

  it('“Install from an address…” opens the dialog “Install packs from GitHub” over Settings with the keyboard in its one field, asks the server nothing, and “Not now” hands the keyboard back to the button', async () => {
    await shownWith(listOf([]))
    const before = asked.length
    button('Install from an address…').focus()
    press(button('Install from an address…'))
    const dialog = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('.k-dialog.pack-install')
      expect(found).not.toBeNull()
      return found!
    })
    await answered()
    expect([dialog.querySelector('.k-dialog__title')?.textContent, document.activeElement?.getAttribute('aria-label'), (document.activeElement as HTMLInputElement).value]).toEqual(['Install packs from GitHub', 'Address on GitHub', ''])
    expect([...dialog.querySelectorAll('.k-dialog__foot button')].map((one) => one.textContent)).toEqual(['Not now', 'Look'])
    press([...dialog.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')][0])
    expect([document.querySelector('.k-dialog.pack-install'), document.activeElement?.textContent, useUI.getState().dialog, asked.length - before]).toEqual([null, 'Install from an address…', 'settings', 0])
  })

  it('“Add from a file…” runs the command that File, Extensions has for it: that dialog opens on the file chooser', async () => {
    press(tab('Packs'))
    press(button('Add from a file…'))
    expect(useUI.getState().dialog).toBe('extensions')
    expect(useExtendUi.getState().pick).toBe(true)
  })

  it('ends with the line “Make your own”, whose button runs the command that says how the app is extended: that dialog stands in place of Settings', () => {
    press(tab('Packs'))
    expect(steps().at(-1)).toBe(MAKE_YOUR_OWN)
    press(button(EXTEND_GUIDE_TITLE))
    expect(useUI.getState().dialog).toBe('extendGuide')
    expect(document.querySelector('.k-dialog.settings')).toBeNull()
  })
})

describe('the tab', () => {
  it('is no part of the list, so the foot has nothing of it to reset: “Done” stands alone there, and the reset with its line again on a tab of parts', () => {
    expect(SETTINGS_PARTS.map((part) => part.id)).not.toContain('packs')
    expect(foot()).toEqual(['', RESET, 'Done'])
    press(tab('Packs'))
    expect(foot()).toEqual(['Done'])
    press(tab('Look'))
    expect(foot()).toEqual(['', RESET, 'Done'])
  })

  it('is one stop of the Tab key, so that the keys that scroll work on its list: its panel takes the keyboard, and no other tab’s panel does', () => {
    expect([...document.querySelectorAll<HTMLElement>('[role="tabpanel"]')].map((panel) => panel.getAttribute('tabindex'))).toEqual([null, null, null, '0'])
    expect(packs().closest('[role="tabpanel"]')?.getAttribute('tabindex')).toBe('0')
  })
})

/** Where a pack was installed from, as a row of the server's list says it: a repository, folders, a commit and a day of this file's own. */
const FROM = { host: 'github.com', owner: 'harborworks', repo: 'crane-shapes', folder: 'kits/quay', asked: null, commit: 'c0de9a71'.repeat(5), at: '2026-11-03T09:30:00.000Z' }
const HELLO_FROM = (said: unknown) => ({ ...HELLO, from: said })
const fromLines = () => [...packs().querySelectorAll('[data-pack-from]')]
const chips = () => [...packs().querySelectorAll('.k-namechip')].map((chip) => chip.textContent)
const yourPacks = () => listUnder('Your packs')?.innerHTML
/** How many buttons, links and stops of the Tab key the dialog holds. */
const controls = () => ['button', 'a', 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'].map((query) => document.querySelectorAll(`.k-dialog ${query}`).length)

/** The tab shown again with another answer of the server; a second turn lets a line that was taken by `import()` come. */
async function shownAgainWith(list: unknown): Promise<void> {
  if (tab('Packs').getAttribute('aria-selected') === 'true') press(tab('General'))
  await shownWith(list)
  await answered()
}

describe('where an installed pack is from', () => {
  it('is said in one line more under the row of the pack, once, with one chip that holds the address as text', async () => {
    await shownAgainWith(listOf([HELLO_FROM(FROM), BROKEN]))
    expect(fromLines().map((line) => line.textContent)).toEqual(['From “harborworks/crane-shapes/kits/quay”, commit c0de9a7, installed on 2026-11-03.'])
    expect(chips()).toEqual(['harborworks/crane-shapes/kits/quay'])
    const [line] = fromLines()
    expect(line.closest('.settings-packs__row')?.querySelector('.settings-packs__name')?.textContent).toBe('Hello pack')
    // Nothing of the address is an attribute, and the line holds nothing to press.
    expect([line, ...line.querySelectorAll('*')].flatMap((part) => part.getAttributeNames())).toEqual(['class', 'data-pack-from', 'class', 'class', 'class'])
    expect(line.querySelectorAll('a, button, [tabindex]')).toHaveLength(0)
  })

  it('names the repository alone in the chip where the pack came from a whole repository', async () => {
    await shownAgainWith(listOf([HELLO_FROM({ ...FROM, folder: '' })]))
    expect(fromLines().map((line) => line.textContent)).toEqual(['From “harborworks/crane-shapes”, commit c0de9a7, installed on 2026-11-03.'])
  })

  it('ends the row of a pack with a note in exactly one button and one stop of the Tab key more than the same pack by hand has, and no link; the line itself holds none', async () => {
    await shownAgainWith(listOf([HELLO]))
    const [buttons, links, stops] = controls()
    await shownAgainWith(listOf([HELLO_FROM(FROM)]))
    expect(fromLines()).toHaveLength(1)
    expect(controls()).toEqual([buttons + 1, links, stops + 1])
    expect(fromLines()[0].querySelectorAll('a, button, [tabindex]')).toHaveLength(0)
    expect(fromLines()[0].nextElementSibling?.textContent).toBe('Update…')
  })

  it.each([
    ['a host that is not github.com', { ...FROM, host: 'example.org' }],
    ['a folder that climbs', { ...FROM, folder: '../kits' }],
    ['a text', 'harborworks/crane-shapes'],
    ['no part at all', {}],
  ])('leaves the row of a pack to the letter as a pack with no note has it where the server says %s', async (_, said) => {
    await shownAgainWith(listOf([HELLO, BROKEN]))
    const asToday = yourPacks()
    await shownAgainWith(listOf([HELLO_FROM(said), BROKEN]))
    expect(yourPacks()).toBe(asToday)
    expect(asToday).toContain('Hello pack')
  })

  it('holds the longest address that a note can say, 300 letters, whole in its one chip', async () => {
    const longest = { ...FROM, owner: 'h'.repeat(39), repo: 'c'.repeat(100), folder: `${'q'.repeat(79)}/${'y'.repeat(79)}` }
    await shownAgainWith(listOf([HELLO_FROM(longest)]))
    expect(chips()).toEqual([`${longest.owner}/${longest.repo}/${longest.folder}`])
    expect(chips()[0]).toHaveLength(300)
  })
})

/** Two packs that came from addresses of this file's own, and where: one from a folder at a tag, one from a repository alone. */
const AT_TAG = { host: 'github.com', owner: 'tidewater-labs', repo: 'lantern-shapes', folder: 'sets/harbour', asked: 'release/2.4', commit: '5eed0fab'.repeat(5), at: '2026-12-18T06:45:00.000Z' }
const LANTERN = { ...aPack('lantern', 'Lantern pack', ['wick'], ['lamp']), from: AT_TAG }
const BEACON = { ...aPack('beacon', 'Beacon pack', ['flare'], ['mast']), from: { ...AT_TAG, repo: 'beacon-shapes', folder: '', asked: null } }
const updates = () => [...packs().querySelectorAll<HTMLButtonElement>('button.settings-packs__update')]
const installWindow = () => document.querySelector<HTMLElement>('.k-dialog.pack-install')
const footOf = (dialog: HTMLElement) => [...dialog.querySelectorAll<HTMLButtonElement>('.k-dialog__foot button')]
/** The install window once it stands, with the keyboard where the window put it. */
async function opened(): Promise<HTMLElement> {
  const dialog = await vi.waitFor(() => {
    expect(installWindow()).not.toBeNull()
    return installWindow()!
  })
  await answered()
  return dialog
}

describe('“Update…” on the row of a pack that came from an address', () => {
  it('is named for a listener by its own word and the name of its row, through ids that the app makes: no text of a pack is an attribute, and a pack by hand keeps its name without an id', async () => {
    await shownAgainWith(listOf([LANTERN, BEACON, HELLO]))
    expect(updates().map((one) => one.getAttribute('aria-labelledby')!.split(' ').map((id) => document.getElementById(id)?.textContent))).toEqual([['Update…', 'Lantern pack'], ['Update…', 'Beacon pack']])
    const written = [...listUnder('Your packs')!.querySelectorAll('*')].flatMap((part) => part.getAttributeNames().map((name) => part.getAttribute(name)!))
    expect(written.filter((value) => /lantern|beacon|tidewater|harbour|release|5eed0fab/i.test(value))).toEqual([])
    expect([...listUnder('Your packs')!.querySelectorAll('.settings-packs__name')].map((name) => [name.textContent, name.id !== ''])).toEqual([['Lantern pack', true], ['Beacon pack', true], ['Hello pack', false]])
  })

  it('is not there where the address with what was asked would be past the bound of an address: the line stands alone', async () => {
    const pastTheBound = { ...AT_TAG, owner: 't'.repeat(39), repo: 'l'.repeat(100), folder: `${'s'.repeat(79)}/${'h'.repeat(79)}`, asked: 'next' }
    await shownAgainWith(listOf([{ ...LANTERN, from: pastTheBound }]))
    expect([fromLines().length, updates().length]).toEqual([1, 0])
  })

  it.each([
    ['in lower case: the line stands alone', 'a11ce5ed'.repeat(5), 1],
    ['in capitals: such a note says no line either', 'A11CE5ED'.repeat(5), 0],
  ])('is not there, and the name of the row bears no id, where the pack was installed at a commit by its 40 digits %s', async (_, asked, lines) => {
    await shownAgainWith(listOf([{ ...LANTERN, from: { ...AT_TAG, asked } }]))
    expect([fromLines().length, updates().length, listUnder('Your packs')!.querySelector('.settings-packs__name')!.id]).toEqual([lines, 0, ''])
  })

  it('opens the install window with the address that the pack came from in its field, the keyboard there and “Look” not greyed, and asks the server nothing; “Not now” hands the keyboard back to the button that was pressed', async () => {
    await shownAgainWith(listOf([LANTERN, BEACON]))
    const requests = vi.fn(() => Promise.reject(new Error('not stood in')))
    vi.stubGlobal('fetch', requests)
    for (const [at, address] of [[1, 'tidewater-labs/beacon-shapes'], [0, 'tidewater-labs/lantern-shapes/sets/harbour@release/2.4']] as const) {
      updates()[at].focus()
      press(updates()[at])
      const dialog = await opened()
      const field = document.activeElement as HTMLInputElement
      expect([field.getAttribute('aria-label'), field.value, footOf(dialog).map((one) => `${one.textContent}${one.getAttribute('aria-disabled') === 'true' ? ' (greyed)' : ''}`)]).toEqual(['Address on GitHub', address, ['Not now', 'Look']])
      press(footOf(dialog)[0])
      expect([installWindow(), document.activeElement === updates()[at], useUI.getState().dialog]).toEqual([null, true, 'settings'])
    }
    expect(requests).toHaveBeenCalledTimes(0)
  })

  it('leaves “Install from an address…” its empty window: pressed after an “Update…”, the field holds nothing', async () => {
    await shownAgainWith(listOf([LANTERN]))
    press(updates()[0])
    press(footOf(await opened())[0])
    press(button('Install from an address…'))
    await opened()
    expect((document.activeElement as HTMLInputElement).value).toBe('')
  })
})

describe('the list of the tab after an install through the window', () => {
  const LATER = { ...LANTERN, from: { ...AT_TAG, commit: 'b0a7ed9c'.repeat(5), at: '2026-12-23T10:05:00.000Z' } }
  const planned = (does: string, more: object = {}) => ({ id: 'lantern', name: 'Lantern pack', about: '', release: '1.0.0', shapes: 1, icons: 1, samples: [], left: [], notes: [], faults: [], does, ...more })
  const answerOf = (more: object) => ({ from: 'github.com/tidewater-labs/lantern-shapes@release/2.4', folder: 'sets/harbour', commit: 'b0a7ed9c'.repeat(5), into: FOLDER, ...more })
  const planOf = (pack: unknown) => answerOf({ said: [], notLookedAt: 0, packs: [pack], word: 'a-word-of-this-row' })

  /** The server stood in for one row: the list as it is at that moment, and the answers of the route that installs, in turn. Every address asked is kept. */
  function server(installs: unknown[]): { list: unknown; asked: string[] } {
    const state = { list: listOf([LANTERN]) as unknown, asked: [] as string[] }
    vi.stubGlobal('fetch', (address: string) => {
      state.asked.push(address)
      if (address.startsWith('/api/packs')) return Promise.resolve(new Response(JSON.stringify(state.list)))
      if (address === '/api/pack-install' && installs.length > 0) return Promise.resolve(new Response(JSON.stringify(installs.shift())))
      return Promise.reject(new Error('not stood in'))
    })
    return state
  }
  const count = (asked: string[], route: string): number => asked.filter((address) => address.startsWith(route)).length

  beforeAll(async () => {
    // What the look of the app loads before it asks: at hand before a row counts.
    await import('../packs/raise')
  })

  it('is asked for by the tab exactly once more after an install that replaced the pack, beside the one look of the app, and the row says the new commit and day', async () => {
    await shownAgainWith(listOf([LANTERN]))
    const state = server([planOf(planned('replace', { replaces: 'lantern' })), answerOf({ installed: ['lantern'], replaced: [{ id: 'lantern', to: `${FOLDER}/.removed/lantern` }], notInstalled: [] })])
    press(updates()[0])
    const dialog = await opened()
    press(footOf(dialog)[1])
    await answered()
    press(dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!)
    state.list = listOf([LATER])
    press(footOf(dialog)[2])
    // The look of the app asks once it has loaded what raises the card; then nothing more comes.
    await vi.waitFor(() => expect(count(state.asked, '/api/packs')).toBe(2), { timeout: 10_000 })
    await answered()
    await answered()
    expect([count(state.asked, '/api/packs'), count(state.asked, '/api/pack-install')]).toEqual([2, 2])
    expect(fromLines().map((line) => line.textContent)).toEqual(['From “tidewater-labs/lantern-shapes/sets/harbour”, commit b0a7ed9, installed on 2026-12-23.'])
    expect(updates().map((one) => one.textContent)).toEqual(['Update…'])
  })

  it('is not asked for after a look alone, nor when the window is then left with “Not now”', async () => {
    await shownAgainWith(listOf([LANTERN]))
    const state = server([planOf(planned('same'))])
    press(updates()[0])
    const dialog = await opened()
    press(footOf(dialog)[1])
    await answered()
    press(footOf(dialog)[0])
    await answered()
    expect([count(state.asked, '/api/packs'), count(state.asked, '/api/pack-install'), installWindow()]).toEqual([0, 1, null])
  })

  it('is asked for by the app alone after an install of a pack that is new: the window and Settings leave for the card, and the tab asks nothing as they go', async () => {
    await shownAgainWith(listOf([LANTERN]))
    const state = server([planOf({ ...planned('install'), id: 'skiff', name: 'Skiff pack' }), answerOf({ installed: ['skiff'], replaced: [], notInstalled: [] })])
    press(updates()[0])
    const dialog = await opened()
    press(footOf(dialog)[1])
    await answered()
    state.list = listOf([LANTERN, aPack('skiff', 'Skiff pack', ['oar'], [])])
    press(footOf(dialog)[2])
    await vi.waitFor(() => expect(count(state.asked, '/api/packs')).toBe(1), { timeout: 10_000 })
    await answered()
    await answered()
    expect([count(state.asked, '/api/packs'), count(state.asked, '/api/pack-install'), installWindow(), useUI.getState().dialog]).toEqual([1, 2, null, null])
  })
})
