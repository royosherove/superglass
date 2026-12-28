// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { extendPrompt } from '../../api/extendPrompt'
import { connectFacts } from '../../api/testing/connectFacts'
import { saidAlone } from '../../drop/words'
import { registerAllCommands } from '../../commands/defs'
import { getCommand, runCommand } from '../../commands/registry'
import { registerBuiltInKinds } from '../../extend/builtInKinds'
import { examples } from '../../extend/exampleTable'
import { exampleFile } from '../../extend/examples'
import { iconsKind } from '../../extend/icons/kind'
import { kindOf, kinds, registerKind } from '../../extend/kinds'
import type { KindRow } from '../../extend/kinds'
import { note, noteRow, noteWork, registerNoteKind } from '../../extend/testKind'
import { everyWay, kindsWithRow, PACK_WAY, ways } from '../../extend/ways'
import { NAME, TECH } from '../../name.mjs'
import { downloadSaid } from '../../persistence/files'
import { catchDownloads, diskFile, installPickers, removePickers } from '../../persistence/testing/app'
import { useUI } from '../../store/uiStore'
import { connect, useConnect } from '../connect/store'
import { COPY_PROMPT } from '../connect/words'
import { useExtendUi } from '../extend/open'
import { COPIED, NOT_COPIED } from '../kit/useCopy'
import { ExtendGuideDialog } from './ExtendGuideDialog'
import { EXTEND_GUIDE, EXTEND_GUIDE_TITLE } from './guideCommand'
import { EXAMPLES, exampleDownloadedAs, exampleDownloadedInstead, exampleNotChanged, exampleSavedAs, examplesOf, examplesOfSays, foundAt, pageSays, SAVE_EXAMPLE } from './guideWords'

/** The dialog that says what a person can add of their own, drawn in a page. */

const realRects = HTMLElement.prototype.getClientRects
let host: HTMLDivElement
let root: Root
let opener: HTMLButtonElement
let clipboard: string[]

beforeAll(async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  // The body is a chunk of its own, loaded with its first use: here it is at hand before a test asks.
  await import('./ExtendGuideBody')
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
  // jsdom lays nothing out: everything on the page counts as seen, as the kit's `tabbables` asks.
  HTMLElement.prototype.getClientRects = function rects(this: HTMLElement) {
    return (this.isConnected ? [{}] : []) as unknown as DOMRectList
  }
})
afterAll(() => {
  HTMLElement.prototype.getClientRects = realRects
})

beforeEach(async () => {
  registerBuiltInKinds()
  useUI.setState({ appMode: 'factory', dialog: null, toasts: [] })
  registerAllCommands()
  // No server is asked: what it says of itself is laid by a row, and a look is counted.
  vi.spyOn(connect, 'look').mockResolvedValue()
  useConnect.setState({ facts: null, known: true, checking: false })
  clipboard = []
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (written: string) => void clipboard.push(written) } })
  opener = document.body.appendChild(document.createElement('button'))
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<ExtendGuideDialog />))
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  opener.remove()
  useUI.setState({ dialog: null })
  useConnect.setState({ facts: null })
  removePickers()
  vi.restoreAllMocks()
})

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-extend-way]')]
const doors = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-door]')!)
const copies = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-copy]')!)
/** The title of the command that the row Pack leads to, as the registry says it: the tab's own rows spell it (../settings/commands.test.ts). */
const packsTitle = () => getCommand(PACK_WAY.door)!.title
const names = () => rows().map((row) => row.querySelector<HTMLElement>('[data-extend-opens]')!)
const opened = () => [...document.querySelectorAll<HTMLElement>('[data-extend-more]')]
/** The words of each line of an example: its button is no word of it. */
const shown = (row: Element) => [...row.querySelectorAll<HTMLElement>('[data-extend-example]')].map((line) => [...line.querySelectorAll(':scope > span')].map(text))
/** The buttons that save an example. */
const saves = (within: Element = document.body) => [...within.querySelectorAll<HTMLElement>('[data-extend-save]')]
/** The name of the example on whose line a button stands. */
const exampleAt = (button: Element) => text(button.closest('[data-extend-example]')?.querySelector('.xg__example-name'))
/** What the app said, oldest first. */
const said = () => useUI.getState().toasts.map((toast) => toast.message)
/** The examples of a kind that are a file of it, as the registry and the maker of the file answer them. */
const filesOf = async (kind: string) =>
  ((await kindOf(kind)?.examples?.()) ?? []).flatMap((example) => {
    const file = exampleFile(example)
    return file === null ? [] : [{ name: example.name, file }]
  })
/** The line of the icon set on the row of the pack, with its own two buttons. */
const also = () => rows()[0].querySelector<HTMLElement>('[data-extend-also="icons"]')!
const alsoDoor = () => also().querySelector<HTMLElement>('[data-extend-door]')!
const alsoCopy = () => also().querySelector<HTMLElement>('[data-extend-copy]')!
/** The row of the table that the icon set stands on, as the table hands it. */
const iconsRow = () => ways()[0].madeAlone![0]
/** Where the examples of a way stand: the row of its own, or the row that carries it. */
const rowAt = (id: string) => rows().findIndex((row) => row.dataset.extendWay === id || row.querySelector(`[data-extend-also="${id}"]`) !== null)
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const press = async (el: Element) => act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
/** A press on the name of a row, and the turns in which its examples are read: those of every way, asked after the row asked its own. */
const pressName = async (at: number) => {
  await press(names()[at])
  await act(async () => void (await Promise.all(everyWay().map((way) => examplesOf(way.id)))))
}
/** A press on a button that saves, and the turns in which the file is placed and the message said. */
const pressSave = async (el: Element) => {
  await press(el)
  await act(async () => new Promise((done) => setTimeout(done, 0)))
}
/** The dialog with the row View open, and the first button there that saves: that of the first example of the kind. */
const openAtView = async () => {
  await openIt()
  await pressName(1)
  return saves(rows()[1])[0]
}
/** The dialog of the browser that stays open: each asking waits until a row answers it with a file, or ends it with the name of an error. */
type Waiting = { choose: (file: FileSystemFileHandle) => void; endWith: (error: string) => void }
const dialogKeptOpen = () => {
  const answers: Waiting[] = []
  const { save: asked } = installPickers({})
  asked.mockImplementation(() => new Promise((choose, refuse) => answers.push({ choose, endWith: (error) => refuse(new DOMException('Ended by a row.', error)) })))
  const answer = async (give: (waiting: Waiting) => void) => {
    give(answers.shift()!)
    await act(async () => new Promise((done) => setTimeout(done, 0)))
  }
  return { asked, answer }
}
/** A kind for these rows alone: its examples are the ones a row hands it. */
const ledgerRow = (examples: readonly { name: string; extension: unknown }[]): KindRow => ({ ...noteRow, id: 'ledger', name: 'Ledger', plural: 'Ledgers', examples: async () => examples })
const openIt = async () => {
  opener.focus()
  await act(async () => void runCommand(EXTEND_GUIDE))
  // The lazy body: one turn of the loop for the chunk that is at hand.
  await act(async () => new Promise((done) => setTimeout(done, 0)))
}

describe('the dialog that says what a person can add', () => {
  it('is not in the page until it is asked for', () => {
    expect(dialog()).toBeNull()
    expect(document.querySelector('[data-extend-guide]')).toBeNull()
  })

  it('says its title and its two lines: what can be added, from the registry, and that none of it is code', async () => {
    await openIt()
    expect(text(dialog())).toContain(`Extend ${NAME.display}`)
    expect(text(dialog())).toContain(`Add your own packs, views and rules. Each is data: ${NAME.display} runs no code from it.`)
  })

  it('has three rows, the pack first: each its name, which is a button, what it is, who makes it, one button to where it is added and one that copies', async () => {
    await openIt()
    expect(rows().map((row) => row.dataset.extendWay)).toEqual(['pack', 'view', 'rule'])
    for (const [at, way] of ways().entries()) {
      const row = rows()[at]
      expect(text(row.querySelector('.xg__name')), way.id).toBe(way.name)
      expect(text(row.querySelector('.xg__about')), way.id).toBe(way.about)
      expect([...row.querySelectorAll('button')], way.id).toEqual([names()[at], doors()[at], copies()[at], ...(at === 0 ? [alsoDoor(), alsoCopy()] : [])])
    }
    expect(text(rows()[0].querySelector('.xg__about'))).toBe('New shapes, pictures, an icon set, views and rules, in a folder that you install.')
    expect(doors().map(text)).toEqual([packsTitle(), 'Extensions', 'Extensions'])
    expect(doors().map((door) => door.getAttribute('aria-label'))).toEqual([`${packsTitle()}: Pack`, 'Extensions: View', 'Extensions: Rule'])
  })

  it('keeps on the row of the pack one line for an icon set by itself: what to ask in the chat, its own door to File, Extensions and its own button that copies', async () => {
    useConnect.setState({ facts: connectFacts() })
    await openIt()
    expect(rows()[0].querySelectorAll('[data-extend-also]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-extend-also]')).toHaveLength(1)
    expect(text(also().querySelector('p'))).toBe('An icon set by itself: ask in the chat “make me a set of icons like ...”')
    expect(text(also().querySelector('p'))).toContain(iconsKind.ask)
    expect([text(alsoDoor()), alsoDoor().getAttribute('aria-label'), text(alsoCopy()), alsoCopy().getAttribute('aria-label')]).toEqual(['Extensions', 'Extensions: Icon set', COPY_PROMPT, `${COPY_PROMPT}: Icon set`])
    await press(alsoCopy())
    expect(clipboard).toEqual([extendPrompt(iconsRow(), connectFacts())])
    expect(clipboard[0].split('\n')[2]).toMatch(/^Stop when you have offered the icon set\. Do not add it to the app/)
    expect(text(alsoCopy())).toBe(COPIED)
    await press(alsoDoor())
    expect([useUI.getState().dialog, document.querySelector('[data-extend-guide]')]).toEqual(['extensions', null])
  })

  it('sends a person to the chat for a kind, with the sentence of the registry, and never for the pack', async () => {
    await openIt()
    const who = rows().map((row) => text(row.querySelector('.xg__who')))
    expect(who[0]).toBe('Ask an agent of your own that has a terminal, or make it by hand.')
    // Of the pack itself no word names the chat: the line of the icon set under it does.
    expect(text(rows()[0].querySelector('.xg__text'))).not.toMatch(/\bchat\b/i)
    expect(who.slice(1)).toEqual(kindsWithRow().map((kind) => `Ask in the chat: “${kind.ask}”`))
  })

  it('shows no text of a prompt, no steps, no examples and no list of what is installed until a row is opened: the buttons are the three names, a door and one that copies for each row and for the line of the icon set, Close and the corner', async () => {
    await openIt()
    const buttons = [...dialog()!.querySelectorAll('button')].filter((button) => !names().includes(button)).map((button) => button.getAttribute('aria-label') ?? text(button))
    expect(buttons.filter((name) => !name.startsWith(`${packsTitle()}: `) && !/^(Close|Extensions: |Copy the prompt: )/.test(name))).toEqual([])
    expect(buttons).toHaveLength(10)
    expect(names().map(text)).toEqual(ways().map((way) => way.name))
    expect([opened(), document.querySelectorAll('[data-extend-example]').length]).toEqual([[], 0])
    for (const way of ways()) expect(text(dialog()), way.id).not.toContain(way.cannot)
    expect(dialog()!.querySelectorAll('input, textarea, select, a, pre, code, ol')).toHaveLength(0)
  })

  it('brings the row of a kind that is registered while it is open', async () => {
    await openIt()
    let back = () => {}
    await act(async () => void (back = registerNoteKind()))
    expect(rows().map((row) => row.dataset.extendWay)).toEqual(['pack', 'view', 'rule', 'note'])
    expect(text(rows()[3].querySelector('.xg__who'))).toBe(`Ask in the chat: “${noteRow.ask}”`)
    expect(text(dialog())).toContain('Add your own packs, views, rules and notes.')
    await act(async () => back())
    expect(rows()).toHaveLength(3)
  })

  it('says to a hearer that every row is closed when it opens, and closed again at the next opening', async () => {
    await openIt()
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false'])
    // No label stands over the name, and nothing says a popup: the name folds a part of the page.
    expect(names().map((name) => [name.getAttribute('aria-label'), name.getAttribute('aria-haspopup'), name.parentElement?.tagName])).toEqual(ways().map(() => [null, null, 'H3']))
    await pressName(1)
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'true', 'false'])
    expect(opened().map((part) => [part.id, part.closest<HTMLElement>('[data-extend-way]')?.dataset.extendWay])).toEqual([[names()[1].getAttribute('aria-controls'), 'view']])
    await press(document.querySelector('.k-dialog__foot button')!)
    await openIt()
    expect(names().map((name) => name.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false'])
    expect(opened()).toEqual([])
  })

  it('opens a row to every example of the table of examples that is of its way: its name, what it shows, where it is found', async () => {
    const table = await examples()
    await openIt()
    for (const [at, way] of ways().entries()) {
      await pressName(at)
      const ofWay = table.filter((example) => example.way === way.id)
      expect(ofWay.length, way.id).toBeGreaterThan(0)
      expect(shown(rows()[at].querySelector(`[data-extend-examples="${way.id}"]`)!), way.id).toEqual(ofWay.map((example) => [example.name, example.shows, foundAt(example)]))
      expect(text(rows()[at].querySelector('[data-extend-more] h4')), way.id).toBe(EXAMPLES)
    }
    // Each row opens by itself: the three stand open together.
    expect(opened()).toHaveLength(3)
  })

  it('lists under the open row of the pack the examples of an icon set too, under a heading that names them', async () => {
    const ofIcons = (await examples()).filter((example) => example.way === 'icons')
    await openIt()
    await pressName(0)
    expect(ofIcons.length).toBeGreaterThan(0)
    expect(shown(rows()[0].querySelector('[data-extend-examples="icons"]')!)).toEqual(ofIcons.map((example) => [example.name, example.shows, foundAt(example)]))
    expect([...rows()[0].querySelectorAll('[data-extend-more] h4')].map(text)).toEqual([EXAMPLES, examplesOfSays(iconsRow())])
    expect(examplesOfSays(iconsRow())).toBe('Examples of an icon set')
    expect(document.querySelectorAll('[data-extend-examples]')).toHaveLength(2)
  })

  it('names every example that the row of a kind answers, and says of one that the app offers where it is offered', async () => {
    await openIt()
    for (const way of everyWay()) {
      if (way.whoMakes !== 'chat') continue
      const at = rowAt(way.id)
      if (names()[at].getAttribute('aria-expanded') === 'false') await pressName(at)
      const listed = shown(rows()[at].querySelector(`[data-extend-examples="${way.id}"]`)!)
      const own = await way.examples()
      expect(own.length, way.id).toBeGreaterThan(0)
      for (const name of own) expect(listed.find((line) => line[0] === name)?.[2], `${way.id} ${name}`).toBe('In the app: File, Extensions, "Try an example".')
    }
    // A set that ships is found by its folder.
    expect(shown(rows()[rowAt('icons')]).filter((line) => /^builtin\/[a-z0-9-]+\/iconSet in the folder of /.test(line[2])).length).toBeGreaterThan(0)
  })

  it('says where the files of the pack to copy are, and that the page of the skill shows each: no other row names a page', async () => {
    await openIt()
    for (const at of [0, 1, 2]) await pressName(at)
    expect(shown(rows()[0].querySelector('[data-extend-examples="pack"]')!).map((line) => line[2])).toEqual([`examples/packs/chalk in the folder of ${NAME.display}`, `examples/packs/hello in the folder of ${NAME.display}`])
    const pages = rows().map((row) => text(row.querySelector('[data-extend-page]')))
    expect(pages).toEqual([pageSays(PACK_WAY), '', ''])
    expect(pages[0]).toBe(`How to make one, file by file: extend.md of the ${NAME.display} skill, the part “A pack”.`)
  })

  it('ends an open row with the one line of what it cannot be', async () => {
    await openIt()
    for (const [at, way] of ways().entries()) {
      await pressName(at)
      expect(text(rows()[at].querySelector('[data-extend-more]')?.lastElementChild), way.id).toBe(way.cannot)
    }
  })

  it('names the examples of a kind that code registers, which no folder of the app lists, by their names alone', async () => {
    await openIt()
    let back = () => {}
    await act(async () => void (back = registerNoteKind()))
    await pressName(3)
    expect(shown(rows()[3])).toEqual((await noteRow.examples!()).map((example) => [example.name]))
    expect(text(rows()[3].querySelector('[data-extend-more]')?.lastElementChild)).toBe(ways()[3].cannot)
    await act(async () => back())
  })

  it('adds to an open row one button for each example that is a file of a kind and nothing else, no link and no field; a second press closes it, the focus stays on the name and Escape still closes the dialog', async () => {
    await openIt()
    const before = [...dialog()!.querySelectorAll('button')]
    names()[2].focus()
    await pressName(2)
    const added = [...dialog()!.querySelectorAll('button')].filter((button) => !before.includes(button))
    expect(added).toEqual(saves(rows()[2]))
    expect(added.map(exampleAt)).toEqual((await filesOf(ways()[2].id)).map((one) => one.name))
    expect(added.length).toBeGreaterThan(0)
    expect(dialog()!.querySelectorAll('input, textarea, select, a, pre, code, ol')).toHaveLength(0)
    expect([useUI.getState().dialog, document.activeElement === names()[2], clipboard]).toEqual(['extendGuide', true, []])
    await pressName(2)
    expect([names()[2].getAttribute('aria-expanded'), opened(), document.activeElement === names()[2]]).toEqual(['false', [], true])
    await pressName(2)
    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([useUI.getState().dialog, dialog()]).toEqual([null, null])
  })

  it('gives the open row of the pack the buttons of the examples of an icon set that are files, under their heading: none beside a pack to copy and none beside a set that ships', async () => {
    const ofIcons = await filesOf('icons')
    await openIt()
    await pressName(0)
    expect(saves(rows()[0].querySelector('[data-extend-examples="pack"]')!)).toEqual([])
    const lines = [...rows()[0].querySelectorAll<HTMLElement>('[data-extend-examples="icons"] [data-extend-example]')]
    expect(ofIcons.length).toBeGreaterThan(0)
    expect(saves(rows()[0]).map(exampleAt).sort()).toEqual(ofIcons.map((one) => one.name).sort())
    expect(lines.filter((line) => /builtin\//.test(text(line))).flatMap((line) => saves(line))).toEqual([])
    expect(lines.filter((line) => saves(line).length > 1)).toEqual([])
  })

  it('names each button that saves by the same three words, and for a hearer with the name of its example', async () => {
    await openIt()
    for (const at of [0, 1, 2]) await pressName(at)
    const all = saves()
    expect(all.length).toBeGreaterThan(0)
    expect(all.map(text)).toEqual(all.map(() => 'Save as a file'))
    expect(all.map((button) => button.getAttribute('aria-label'))).toEqual(all.map((button) => `Save as a file: ${exampleAt(button)}`))
  })

  it('hands an example to the person as a download where the browser has no dialog: its file once, and one message that names it; the row stays open and the focus stays on the button', async () => {
    const downloads = catchDownloads()
    const [first] = await filesOf('view')
    const save = await openAtView()
    save.focus()
    await pressSave(save)
    expect(downloads.map((one) => one.name)).toEqual([first.file.fileName])
    expect(await downloads[0].text()).toBe(first.file.text)
    expect(said()).toEqual([exampleDownloadedAs(downloadSaid(first.file.fileName))])
    expect(said()[0]).toBe(`Downloaded the example as “${first.file.fileName}”: add your changed file with File, Extensions, “Add from a file”.`)
    expect([useUI.getState().dialog, names()[1].getAttribute('aria-expanded'), document.activeElement === save]).toEqual(['extendGuide', 'true', true])
  })

  it('saves again and says again at a second press, and never twice for one', async () => {
    const downloads = catchDownloads()
    const save = await openAtView()
    await pressSave(save)
    expect([downloads.length, said().length]).toEqual([1, 1])
    await act(async () => useUI.setState({ toasts: [] }))
    await pressSave(save)
    expect([downloads.length, said().length]).toEqual([2, 1])
  })

  it('saves at the place that the person chooses where the browser asks for one: the dialog is offered the name of the file, the file takes the text, and the message says the name that they chose', async () => {
    const downloads = catchDownloads()
    const disk = diskFile('my-tariffs.json')
    const { save: asked } = installPickers({ save: disk.handle })
    const [first] = await filesOf('view')
    await pressSave(await openAtView())
    expect(asked.mock.calls.map(([options]) => options.suggestedName)).toEqual([first.file.fileName])
    expect([disk.writes, downloads]).toEqual([[first.file.text], []])
    expect(said()).toEqual([exampleSavedAs(saidAlone('my-tariffs.json', 'a file'))])
  })

  it('says nothing and downloads nothing where the person closes the dialog of the browser', async () => {
    const downloads = catchDownloads()
    installPickers({ save: null })
    await pressSave(await openAtView())
    expect([said(), downloads]).toEqual([[], []])
    expect(useUI.getState().dialog).toBe('extendGuide')
  })

  it('starts no second save while the dialog of the browser is open, at a press on the same button or on that of another example: the buttons stay as they are and the focus where it was', async () => {
    const downloads = catchDownloads()
    const disk = diskFile('my-tariffs.json')
    const { asked, answer } = dialogKeptOpen()
    await openIt()
    for (const at of [0, 1, 2]) await pressName(at)
    const [first, other] = saves() as HTMLButtonElement[]
    first.focus()
    for (const button of [first, first, other]) await pressSave(button)
    expect([asked.mock.calls.length, disk.writes.length, downloads.length, said().length]).toEqual([1, 0, 0, 0])
    expect([first.disabled, first.getAttribute('aria-disabled'), text(first), document.activeElement === first]).toEqual([false, null, 'Save as a file', true])
    await answer((waiting) => waiting.choose(disk.handle))
    expect([asked.mock.calls.length, disk.writes.length, downloads.length, said().length]).toEqual([1, 1, 0, 1])
    expect(document.activeElement).toBe(first)
  })

  it('asks again at the first press after a save has ended, however it ended: written, closed, not allowed, or downloaded because the file took no text', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const downloads = catchDownloads()
    const taken = diskFile('my-tariffs.json')
    const kept = Object.assign(diskFile('my-rates.json'), { failWith: 'NotAllowedError' })
    const broken = Object.assign(diskFile('my-fees.json'), { failWith: 'InvalidStateError' })
    const ends: ((waiting: Waiting) => void)[] = [
      (waiting) => waiting.choose(taken.handle),
      (waiting) => waiting.endWith('AbortError'),
      (waiting) => waiting.choose(kept.handle),
      (waiting) => waiting.choose(broken.handle),
    ]
    const { asked, answer } = dialogKeptOpen()
    const save = await openAtView()
    for (const [at, end] of ends.entries()) {
      await pressSave(save)
      await pressSave(save)
      expect(asked.mock.calls.length, `the save ${at + 1}`).toBe(at + 1)
      await answer(end)
    }
    // One message for each end but the closing; one write; one download, of the text that its file did not take.
    expect([taken.writes.length, downloads.length, said().length]).toEqual([1, 1, ends.length - 1])
    await pressSave(save)
    expect(asked.mock.calls.length).toBe(ends.length + 1)
    await answer((waiting) => waiting.endWith('AbortError'))
  })

  it('asks again after an asking that the browser ended with an error: that example was downloaded once and said once', async () => {
    const downloads = catchDownloads()
    const { asked, answer } = dialogKeptOpen()
    const save = await openAtView()
    await pressSave(save)
    await pressSave(save)
    await answer((waiting) => waiting.endWith('SecurityError'))
    expect([asked.mock.calls.length, downloads.length, said().length]).toEqual([1, 1, 1])
    await pressSave(save)
    expect(asked.mock.calls.length).toBe(2)
    await answer((waiting) => waiting.endWith('AbortError'))
  })

  it('says that the file was not changed where the person does not let the page write it, and downloads nothing', async () => {
    const downloads = catchDownloads()
    const disk = diskFile('my-tariffs.json', 'as it was')
    disk.failWith = 'NotAllowedError'
    installPickers({ save: disk.handle })
    await pressSave(await openAtView())
    expect([said(), downloads, disk.contents]).toEqual([[exampleNotChanged(saidAlone('my-tariffs.json', 'The file'))], [], 'as it was'])
  })

  it('downloads the example where the chosen file cannot be written, and says both names', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const downloads = catchDownloads()
    const disk = diskFile('my-tariffs.json')
    disk.failWith = 'InvalidStateError'
    installPickers({ save: disk.handle })
    const [first] = await filesOf('view')
    await pressSave(await openAtView())
    expect(downloads.map((one) => one.name)).toEqual([first.file.fileName])
    expect(said()).toEqual([exampleDownloadedInstead(saidAlone('my-tariffs.json', 'The file'), downloadSaid(first.file.fileName))])
  })

  it('gives the example of a kind that code registers its button where it is a file of that kind, and names one that is not with no button', async () => {
    await openIt()
    let back = () => {}
    await act(async () => {
      const backNote = registerNoteKind()
      const backLedger = registerKind(ledgerRow([{ name: 'Harbour dues', extension: note('dues', 'Harbour dues', 'paid') }]), noteWork)
      back = () => (backNote(), backLedger())
    })
    try {
      await pressName(3)
      await pressName(4)
      expect(saves(rows()[3]).map(exampleAt)).toEqual((await noteRow.examples!()).map((example) => example.name))
      expect([shown(rows()[4]), saves(rows()[4])]).toEqual([[['Harbour dues']], []])
    } finally {
      await act(async () => back())
    }
  })

  it('opens File, Extensions from the row of a kind and from the line of the icon set, and Settings at its packs from the row of the pack: the dialog closes first', async () => {
    for (const [way, opens] of [['[data-extend-way="view"]', 'extensions'], ['[data-extend-also="icons"]', 'extensions'], ['[data-extend-way="rule"]', 'extensions'], ['[data-extend-way="pack"]', 'settings']] as const) {
      await openIt()
      await press(document.querySelector(`${way} [data-extend-door]`)!)
      expect(useUI.getState().dialog, way).toBe(opens)
      expect(document.querySelector('[data-extend-guide]'), way).toBeNull()
      await act(async () => useUI.getState().openDialog(null))
    }
    // The manager opens as its row of File opens it: with no file picker asked for.
    expect(useExtendUi.getState().pick).toBe(false)
  })

  it('copies from each row the three lines of that row, made of what the server says of itself: the button says so for a moment and keeps the focus', async () => {
    useConnect.setState({ facts: connectFacts() })
    await openIt()
    expect(copies().map(text)).toEqual(ways().map(() => COPY_PROMPT))
    expect(copies().map((copy) => copy.getAttribute('aria-label'))).toEqual(ways().map((way) => `${COPY_PROMPT}: ${way.name}`))
    for (const [at, way] of ways().entries()) {
      const copy = copies()[at]
      copy.focus()
      await press(copy)
      expect(clipboard[at], way.id).toBe(extendPrompt(way, connectFacts()))
      expect(clipboard[at].split('\n'), way.id).toHaveLength(3)
      // Its own words name it now: no label stands over them.
      expect([text(copy), copy.getAttribute('aria-label'), document.activeElement === copy], way.id).toEqual([COPIED, null, true])
    }
    expect(clipboard.join('\n')).not.toMatch(/--yes|--accept/)
    expect(rows()).toHaveLength(3)
    // The server was known of: nothing was asked.
    expect(connect.look).not.toHaveBeenCalled()
  })

  it('looks once for a server where none is known of, and copies the lines without an address until one answers', async () => {
    await openIt()
    expect(vi.mocked(connect.look).mock.calls).toEqual([[false]])
    await press(copies()[0])
    expect(clipboard).toEqual([extendPrompt(PACK_WAY, null)])
    await act(async () => useConnect.setState({ facts: connectFacts() }))
    await press(copies()[0])
    expect(clipboard[1]).toBe(extendPrompt(PACK_WAY, connectFacts()))
  })

  it('asks a server once where none is known of: no more while it stays open, and none after it is closed', async () => {
    vi.mocked(connect.look).mockRestore()
    const asked: string[] = []
    vi.stubGlobal('fetch', async (input: unknown) => {
      const address = String(input)
      asked.push(address)
      const body = address.startsWith('/api/health') ? { name: TECH.healthName.read[0], workspace: '/srv/diagrams' } : connectFacts()
      return { ok: true, status: 200, json: async () => body } as unknown as Response
    })
    vi.useFakeTimers()
    try {
      opener.focus()
      await act(async () => void runCommand(EXTEND_GUIDE))
      await act(async () => vi.advanceTimersByTimeAsync(0))
      expect(useConnect.getState().facts).toEqual(connectFacts())
      const atOpening = [...asked]
      expect(atOpening.map((address) => address.split('?')[0])).toEqual(['/api/health', '/api/connect'])
      await act(async () => vi.advanceTimersByTimeAsync(9000))
      await act(async () => useUI.getState().openDialog(null))
      await act(async () => vi.advanceTimersByTimeAsync(9000))
      expect(asked).toEqual(atOpening)
    } finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('says that nothing was copied on a page that has no clipboard, as one read from another computer', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    await openIt()
    await press(copies()[1])
    expect(text(copies()[1])).toBe(NOT_COPIED.refused)
    expect(copies()[0].getAttribute('aria-label')).toBe(`${COPY_PROMPT}: ${PACK_WAY.name}`)
  })

  it('takes the focus when it opens; Close and Escape close it and give the focus back to where it was', async () => {
    await openIt()
    expect(dialog()!.contains(document.activeElement)).toBe(true)
    expect(text(document.activeElement)).toBe('Close')
    await press(document.activeElement!)
    expect([useUI.getState().dialog, dialog(), document.activeElement === opener]).toEqual([null, null, true])
    await openIt()
    await act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect([useUI.getState().dialog, dialog(), document.activeElement === opener]).toEqual([null, null, true])
  })
})

describe('the examples of a row with their files', () => {
  it('gives every example that the registered kinds ship the file that is made of it, joined by its name, and no pack to copy and no set of builtin a file', async () => {
    for (const kind of kinds()) {
      const own = (await kind.examples?.()) ?? []
      expect(own.length, kind.id).toBeGreaterThan(0)
      const lines = await examplesOf(kind.id)
      for (const example of own) expect(lines.find((line) => line.name === example.name)?.file, `${kind.id} ${example.name}`).toEqual(exampleFile(example))
      expect(lines.filter((line) => line.file !== undefined), kind.id).toHaveLength(own.length)
    }
    expect((await examplesOf('pack')).map((line) => line.file)).toEqual((await examplesOf('pack')).map(() => undefined))
  })

  it('has the button for every example of which the page of examples says how it is saved as a file: under the row that the page names, in the words of the command and of the button', async () => {
    registerAllCommands()
    const kept = (await examples()).filter((example) => example.keep !== undefined)
    expect(kept.length).toBeGreaterThan(0)
    expect(getCommand(EXTEND_GUIDE)).toMatchObject({ group: 'Help', title: EXTEND_GUIDE_TITLE })
    for (const example of kept) {
      expect((await examplesOf(example.way)).find((line) => line.name === example.name)?.file, example.name).toBeDefined()
      const named = ways().filter((row) => example.keep === `To change it, the person saves it as a file: Help, ${EXTEND_GUIDE_TITLE}, the row "${row.name}", "${SAVE_EXAMPLE}".`)
      expect(named.map((row) => [row.id, ...(row.madeAlone ?? []).map((part) => part.id)].includes(example.way)), example.name).toEqual([true])
    }
  })

  it('gives the example of a kind that code registers its file, and of two of one name the first alone', async () => {
    const back = registerKind(ledgerRow([{ name: 'Harbour dues', extension: note('x-dues-first', 'Harbour dues', 'paid') }, { name: 'Harbour dues', extension: note('x-dues-second', 'Harbour dues', 'owed') }]), noteWork)
    try {
      expect((await examplesOf('ledger')).map((line) => [line.name, line.file?.fileName])).toEqual([['Harbour dues', exampleFile({ extension: note('x-dues-first', 'Harbour dues', 'paid') })!.fileName], ['Harbour dues', undefined]])
    } finally {
      back()
    }
  })

  it('names an example whose id is no id of an extension and gives it no file', async () => {
    const back = registerKind(ledgerRow([{ name: 'Harbour dues', extension: note('dues', 'Harbour dues', 'paid') }]), noteWork)
    try {
      expect(await examplesOf('ledger')).toEqual([{ name: 'Harbour dues' }])
    } finally {
      back()
    }
  })
})
