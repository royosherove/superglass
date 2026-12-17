import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { WEB_IN_A_FOLDER, WEB_WITH_FILES, WEB_WORDS } from '../src/ui/agent/webWords.ts'
import { paste, WAITING as THUMBNAIL } from './agent/pictures.ts'
import { nodeCount, openApp, sideTab } from './helpers.ts'

/*
 * Files added to a message of the chat: "Add files to the message" in the chat's menu and in the list of
 * commands opens the browser's file chooser; each chosen file that the server finds in the chat's folder waits
 * above the message box as a chip, and Enter sends the message with their paths. Tried with a real pointer and
 * real keys on the development server. No Superglass server and no program is started: the server's answers
 * are stood in for here, with a list of agents that says "folders" and "files", a table of where files lie, and
 * what every posted turn held kept beside its message. The chooser is the browser's: a case takes it as it
 * opens and hands it files made in memory, which the page never reads. Files dragged onto the Agent tab are
 * made in the page and said to the node under a point as a browser says files that come from a folder.
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }
const AGENT = { id: 'stand-in', name: 'Stand-in agent', web: true }
const FOLDER = '~/code/shop'
const ROW = 'Add files to the message…'
const FIELD = 'Folder the agent works in'
const BOX = '[data-agent-message]'
const CHIP = '[data-agent-file]'
const SAID_ABOVE = '.agent__files-said .k-status__text'
const SAID_FILE = '.agent__said-file'
const LOOKING = '.agent__files-looking'
const SWITCH = 'button.chrome-status__shell'
const SHELLS = ['classic', 'simple'] as const
/** How many files a message takes (src/api/chatFiles.ts, whose module a browser file cannot load). */
const FILES_A_MESSAGE = 8

/** What the server says of a file that it stops a message for once: the place of the file in the list of the message, its size and the mark of what was read. */
interface SaidOfFile {
  file: number
  bytes: number
  hash: string
}

/** What a posted turn held. */
interface Posted {
  message: string
  folder?: string
  files?: string[]
  web?: string
  /** How many pictures the turn held. */
  pictures?: number
  /** What the turn said back of files that the server stopped once. */
  told?: SaidOfFile[]
}

interface StandIn {
  /** Every turn that was posted, in the order they came. */
  posted: Posted[]
  /** Where a file lies under the folder, by its name; a name that is not here is not in the folder. */
  places: Record<string, string>
  /** Every search that was asked for: the names, in the order asked. */
  searches: string[][]
  /** The sentence with which the next turns are refused; null: a turn is taken. */
  refuses: string | null
  /** The server's own word for that refusal, where it has one. */
  refusalCode: string | null
  /** What a refusal says of the file that it stops the turn for (it is answered 422 then): the place of the file and, where the same message sent again goes, what the server says of each such file. A turn that says those back is taken. Null: a refusal says nothing of a file. */
  stoppedFor: { file: number; judged?: SaidOfFile[] } | null
  /** What a search waits for before it answers; null: it answers at once. */
  held: Promise<void> | null
  /** What a posted turn waits for before it is answered as by a server that still works on an earlier message; null: it is answered at once. */
  stillWorking: Promise<void> | null
  /** The folder that each search was asked for, in the order they came. */
  searchedIn: string[]
  /** What the server answers when it is asked for the computer's folder dialog: no dialog on this computer, until a case says otherwise. */
  dialog: { dialog: 'chosen'; folder: string } | { dialog: 'closed' } | { dialog: 'none' }
  /** How often the folder dialog was asked for. */
  dialogsAsked: number
}

/** Stands in for a Superglass server on every address under /api: a workspace that takes the diagram, the agent's chat, and the search for files. */
async function standInServer(page: Page, pictures = false): Promise<StandIn> {
  const diagrams = new Map<string, { document: unknown; revision: number }>()
  const chats = new Map<string, { chatId: string; diagram: string; turns: { turn: number; message: string; fileNames?: string[] }[] }>()
  const server: StandIn = { posted: [], places: {}, searches: [], refuses: null, refusalCode: null, stoppedFor: null, held: null, stillWorking: null, searchedIn: [], dialog: { dialog: 'none' }, dialogsAsked: 0 }
  const answerTo = (message: string): string => `The stand-in answers “${message}”.`

  const diagramAsked = (route: Route, id: string, rest: string): Promise<void> | void => {
    const held = diagrams.get(id)
    const method = route.request().method()
    if (!held) return route.fulfill({ status: 404, json: { error: `There is no diagram called "${id}" in the workspace.` } })
    if (rest === '/events') return
    if (method === 'PUT' && rest === '') {
      held.document = route.request().postDataJSON()
      held.revision += 1
      return route.fulfill({ json: { id, revision: held.revision } })
    }
    if (method === 'PUT') return route.fulfill({ json: { ok: true } })
    return route.fulfill({ json: { id, name: DIAGRAM.name, document: held.document, revision: held.revision } })
  }

  const chatAsked = (route: Route, chatId: string, rest: string): Promise<void> => {
    const method = route.request().method()
    const chat = chats.get(chatId)
    if (rest === '/turns' && method === 'POST') {
      const { message, diagram, folder, files, web, pictures, told } = route.request().postDataJSON() as Omit<Posted, 'pictures'> & { diagram: string; pictures?: unknown[] }
      server.posted.push({ message, ...(folder === undefined ? {} : { folder }), ...(files === undefined ? {} : { files }), ...(web === undefined ? {} : { web }), ...(pictures === undefined ? {} : { pictures: pictures.length }), ...(told === undefined ? {} : { told }) })
      if (server.stillWorking !== null) return server.stillWorking.then(() => route.fulfill({ status: 409, json: { error: 'The agent is still working on the last message in this chat.' } }))
      const saidBack = server.stoppedFor?.judged !== undefined && JSON.stringify(told) === JSON.stringify(server.stoppedFor.judged)
      if (server.refuses !== null && !saidBack) return route.fulfill({ status: server.stoppedFor === null ? 403 : 422, json: { error: server.refuses, ...(server.refusalCode === null ? {} : { code: server.refusalCode }), ...server.stoppedFor } })
      const kept = chat ?? { chatId, diagram, turns: [] }
      // The record names the files of a message and never where they lie, as the server's does.
      kept.turns.push({ turn: kept.turns.length + 1, message, ...(files === undefined ? {} : { fileNames: files.map((path) => path.split('/').at(-1)!) }) })
      chats.set(chatId, kept)
      return route.fulfill({ status: 202, json: { chatId, turn: kept.turns.length } })
    }
    if (rest === '/events') {
      const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: chat?.turns.length ?? 0 })}\n\n`]
      for (const { turn, message } of chat?.turns ?? []) {
        events.push(`event: text\ndata: ${JSON.stringify({ turn, seq: 1, delta: answerTo(message) })}\n\n`)
        events.push(`event: done\ndata: ${JSON.stringify({ turn, seq: 2, ok: true })}\n\n`)
      }
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    }
    if (rest === '/turn' && method === 'DELETE') return route.fulfill({ json: { chatId, turn: null, stopped: false } })
    if (rest !== '' || method !== 'GET' || !chat) return route.fulfill({ status: 404, json: { error: 'The server knows no such chat.' } })
    const turns = chat.turns.map(({ turn, message, fileNames }) => ({ turn, message, ...(fileNames === undefined ? {} : { fileNames }), items: [{ type: 'text', text: answerTo(message) }], done: true, ok: true, harness: AGENT.id, harnessName: AGENT.name }))
    return route.fulfill({ json: { chatId, diagram: chat.diagram, harness: AGENT.id, running: null, turns, remembers: AGENT.id } })
  }

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/agent/harnesses') return route.fulfill({ json: { default: AGENT.id, harnesses: [{ ...AGENT, installed: true, inFolder: true }], keepsChats: true, folders: true, files: true, ...(pictures ? { pictures: true } : {}) } })
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: [], most: 200, folder: '/work/.chats' } })
      if (pathname === '/api/agent/file-places' && method === 'POST') {
        const { files, folder } = route.request().postDataJSON() as { files: { name: string }[]; folder: string }
        server.searches.push(files.map((file) => file.name))
        server.searchedIn.push(folder)
        if (server.held !== null) await server.held
        return route.fulfill({ json: { files: files.map(({ name }) => (name in server.places ? { place: server.places[name] } : { place: null, look: 'whole' })) } })
      }
      if (pathname === '/api/agent/folder-dialog' && method === 'POST') {
        server.dialogsAsked += 1
        return route.fulfill({ json: server.dialog })
      }
      if (pathname === '/api/diagrams' && method === 'POST') {
        diagrams.set(DIAGRAM.id, { document: route.request().postDataJSON(), revision: 1 })
        return route.fulfill({ status: 201, json: { id: DIAGRAM.id, revision: 1 } })
      }
      if (pathname === '/api/diagrams') return route.fulfill({ json: { diagrams: [...diagrams.keys()].map((id) => ({ id, name: DIAGRAM.name })) } })
      const diagram = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(pathname)
      if (diagram) return diagramAsked(route, decodeURIComponent(diagram[1]), diagram[2] ?? '')
      const chat = /^\/api\/agent\/chats\/([^/]+)(\/.*)?$/.exec(pathname)
      if (chat) return chatAsked(route, decodeURIComponent(chat[1]), chat[2] ?? '')
      return route.fulfill({ status: 404, json: { error: `The stand-in server has no ${method} ${pathname}.` } })
    },
  )
  return server
}

const field = (page: Page) => page.getByRole('textbox', { name: FIELD })
const messageBox = (page: Page) => page.locator(BOX)
const chipNames = (page: Page) => page.locator(`${CHIP} .agent__file-name`)
/** What the app says in its own line: a toast, or the simple interface's line. */
const said = (page: Page, words: string) => page.locator('.chrome-toast, [data-testid="lean-said"] .lean-said__words').filter({ hasText: words })
/** A file as the chooser hands it over, made in memory. */
const file = (name: string) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(`what ${name} holds`) })

/** The example in the workspace of a server that takes files, with the chat ready; in the simple interface where the case says so. */
async function openChat(page: Page, shell: (typeof SHELLS)[number] = 'classic', folder: string | null = FOLDER, pictures = false): Promise<{ server: StandIn; errors: string[] }> {
  const server = await standInServer(page, pictures)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await sideTab(page, 'Agent').click()
  await expect(messageBox(page)).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe(DIAGRAM.id)
  if (folder !== null) await setFolder(page, folder)
  if (shell === 'simple') {
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  }
  return { server, errors }
}

/** Writes a folder into the field with real keys and hands it over with Enter: the keyboard is then in the message box. */
async function setFolder(page: Page, folder: string): Promise<void> {
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(folder)
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
}

/** Runs the press that opens the browser's file chooser and hands it these files. The chooser is waited for before the press. */
async function choose(page: Page, press: () => Promise<void>, names: string[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser')
  await press()
  await (await chooser).setFiles(names.map(file))
}

/** Opens the list of commands by its key, types "add files" and presses Enter on the command that leads. */
async function addFilesByKeys(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('add files')
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText(ROW)
  await page.keyboard.press('Enter')
}

/** Opens the chat's menu and presses the row with the pointer. */
async function addFilesByTheMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Chat menu' }).click()
  await page.getByRole('menuitem', { name: ROW }).click()
}

/** Where the message box, the line under it and Send stand. */
const foot = (page: Page) =>
  page.evaluate((box) => {
    const at = (selector: string) => {
      const { x, y, width, height } = document.querySelector(selector)!.getBoundingClientRect()
      return [x, y, width, height].map((n) => Math.round(n))
    }
    return { box: at(box), hint: at('#agent-composer-hint'), send: at('[data-agent-send]') }
  }, BOX)

for (const shell of SHELLS) {
  test(`in the ${shell} interface, by keys alone: "add files" adds two files of the chat's folder as chips, the x of one takes it off, and Enter sends the message with the other's path`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    server.places = { 'index.html': 'site/index.html', 'notes.md': 'notes.md' }

    await choose(page, () => addFilesByKeys(page), ['index.html', 'notes.md'])
    await expect(chipNames(page)).toHaveText(['index.html', 'notes.md'])
    await expect(messageBox(page)).toHaveValue('')
    await expect(messageBox(page)).toBeFocused()
    expect(server.posted).toEqual([])
    expect(server.searches).toEqual([['index.html', 'notes.md']])

    // The chips stand before the box: back through them to the x of the first.
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: 'Remove "index.html"' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(chipNames(page)).toHaveText(['notes.md'])
    await expect(messageBox(page)).toBeFocused()

    await page.keyboard.type('Draw what these notes describe')
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted).toEqual([{ message: 'Draw what these notes describe', folder: FOLDER, files: [`${FOLDER}/notes.md`], web: 'links' }])
    await expect(page.locator(CHIP)).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

/** The page loaded again, with the chat in front: it comes back from the record of the server. The simple interface opens the chat by its own button. */
async function loadAgain(page: Page, shell: (typeof SHELLS)[number] = 'classic'): Promise<void> {
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await (shell === 'simple' ? page.getByRole('button', { name: 'Agent chat' }) : sideTab(page, 'Agent')).click()
  await expect(messageBox(page)).toBeVisible()
}

for (const shell of SHELLS) {
  test(`in the ${shell} interface, by keys alone: a message that is sent with two files shows their names above its words and no path, and shows them again after the page is loaded again`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    server.places = { 'index.html': 'site/index.html', 'notes.md': 'notes.md' }
    await choose(page, () => addFilesByKeys(page), ['index.html', 'notes.md'])
    await expect(chipNames(page)).toHaveText(['index.html', 'notes.md'])
    await page.keyboard.type('Draw what these show')
    await page.keyboard.press('Enter')

    const message = page.locator('.agent__said').first()
    const shown = async (): Promise<void> => {
      await expect(message.locator(SAID_FILE)).toHaveText(['index.html', 'notes.md'])
      await expect(message.locator('.agent__said-text')).toHaveText('Draw what these show')
      await expect(message).not.toContainText('code/shop')
      // Text alone: nothing of the names is a button or a stop of Tab.
      await expect(message.locator('.agent__said-files :is(button, a, [tabindex])')).toHaveCount(0)
      const [names, words] = [(await message.locator('.agent__said-files').boundingBox())!, (await message.locator('.agent__said-text').boundingBox())!]
      expect(names.y + names.height).toBeLessThanOrEqual(words.y)
    }
    await shown()
    await expect.poll(() => server.posted.map(({ files }) => files)).toEqual([[`${FOLDER}/site/index.html`, `${FOLDER}/notes.md`]])
    await expect(page.locator(CHIP)).toHaveCount(0)

    // A message with no file shows no names.
    await expect(page.locator('.agent__answer').first()).toContainText('The stand-in answers')
    await messageBox(page).focus()
    await page.keyboard.type('And now a cache')
    await page.keyboard.press('Enter')
    await expect(page.locator('.agent__said')).toHaveCount(2)
    await expect(page.locator('.agent__said').nth(1).locator('.agent__said-files')).toHaveCount(0)

    await loadAgain(page, shell)
    await shown()
    await expect(page.locator('.agent__said').nth(1).locator('.agent__said-files')).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('"Try again" under a message that went with a file and was refused: with the field Folder emptied nothing is sent and a sentence above the box says why; with the folder typed again the message goes with the same file', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'notes.md': 'docs/notes.md' }
  server.refuses = 'The stand-in takes no message now.'
  await choose(page, () => addFilesByTheMenu(page), ['notes.md'])
  await messageBox(page).click()
  await page.keyboard.type('Draw these notes')
  await page.keyboard.press('Enter')
  const again = page.getByRole('button', { name: 'Try again' })
  await expect(again).toBeVisible()
  await expect(page.locator(`.agent__said ${SAID_FILE}`)).toHaveText(['notes.md'])
  server.refuses = null

  await field(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Enter')
  // Pressed with a key: the button stands at the foot of a conversation that scrolls.
  await again.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(SAID_ABOVE)).toHaveText('This message went with files. Choose the folder they are in, then try again.')
  // Nothing goes: a bound, then the count.
  await page.waitForTimeout(5000)
  expect(server.posted).toHaveLength(1)
  await expect(page.locator('.agent__said')).toHaveCount(1)

  await setFolder(page, FOLDER)
  await again.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.length).toBe(2)
  expect(server.posted[1]).toEqual({ message: 'Draw these notes', folder: FOLDER, files: [`${FOLDER}/docs/notes.md`], web: 'links' })
  await expect(page.locator(`.agent__said ${SAID_FILE}`)).toHaveText(['notes.md', 'notes.md'])
  // The press that went takes the sentence of the press that could not go down.
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('while the server looks for a file a waiting line with an x stands above the box and Enter sends nothing; the x, and Esc in the box, stop the search, and its late answer adds nothing', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'notes.md': 'notes.md' }
  const line = page.locator(LOOKING)
  const hint = page.locator('#agent-composer-hint')
  /** A search that the server holds back until the case lets it go. */
  const heldSearch = async (): Promise<() => void> => {
    let letGo: () => void = () => undefined
    server.held = new Promise<void>((resolve) => (letGo = resolve))
    await choose(page, () => addFilesByTheMenu(page), ['notes.md'])
    await expect(line).toContainText('Looking for the files in the folder…')
    await expect(hint).toHaveText('Esc stops looking for the files.')
    return letGo
  }
  /** After a search was stopped: no line, the keyboard in the box, and Enter sends the words with no file. */
  const stoppedAndSent = async (sent: number): Promise<void> => {
    await expect(line).toHaveCount(0)
    await expect(messageBox(page)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted.map(({ message, files }) => [message, files])).toEqual(Array.from({ length: sent }, () => ['Draw this', undefined]))
  }

  const first = await heldSearch()
  await messageBox(page).click()
  await page.keyboard.type('Draw this')
  await page.keyboard.press('Enter')
  // Nothing goes while the server looks: a bound, then the count.
  await page.waitForTimeout(5000)
  expect(server.posted).toEqual([])
  await page.getByRole('button', { name: 'Stop looking for the files' }).click()
  await stoppedAndSent(1)
  await expect(page.locator('.agent__answer').first()).toContainText('The stand-in answers')

  const second = await heldSearch()
  await messageBox(page).click()
  await page.keyboard.type('Draw this')
  await page.keyboard.press('Escape')
  await stoppedAndSent(2)

  // The answers that were held come late: no chip and no sentence.
  first()
  second()
  server.held = null
  await page.waitForTimeout(5000)
  await expect(page.locator(CHIP)).toHaveCount(0)
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
  expect(server.searches).toEqual([['notes.md'], ['notes.md']])
  expect(errors).toEqual([])
})

test('by the pointer: the row of the chat menu opens the chooser; a file that is not in the folder waits as a chip beside the line that names it, and its x takes both off', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'notes.md': 'docs/notes.md' }

  await choose(page, () => addFilesByTheMenu(page), ['notes.md', 'elsewhere.pdf'])
  await expect(chipNames(page)).toHaveText(['notes.md'])
  const waits = page.locator('[data-agent-file-waits]')
  const line = page.locator('.agent__files-ask')
  await expect(waits.locator('.agent__file-name')).toHaveText(['elsewhere.pdf'])
  await expect(line.locator('.k-status__text')).toHaveText('"elsewhere.pdf" is not in the folder of this chat. Choose the folder it is in.')
  await expect(line.getByRole('button', { name: 'Choose its folder…' })).toBeVisible()
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
  await waits.getByRole('button').click()
  await expect(line).toHaveCount(0)
  await expect(waits).toHaveCount(0)
  await expect(chipNames(page)).toHaveText(['notes.md'])
  // A pointer at rest on the chip is told where the file lies.
  await chipNames(page).hover()
  await expect(page.getByRole('tooltip')).toHaveText(`${FOLDER}/docs/notes.md`)
  expect(server.posted).toEqual([])
  expect(errors).toEqual([])
})

test('with no folder in the field no chooser opens: the app says to choose the folder first, and the keyboard is in the field', async ({ page }) => {
  const { server, errors } = await openChat(page, 'classic', null)
  let choosers = 0
  page.on('filechooser', () => (choosers += 1))
  await addFilesByTheMenu(page)
  await expect(said(page, 'First choose the folder your files are in: type or paste it here.')).toBeVisible()
  await expect(field(page)).toBeFocused()
  // Nothing comes: a bound, then the count.
  await page.waitForTimeout(5000)
  expect([choosers, server.searches]).toEqual([0, []])
  expect(errors).toEqual([])
})

/** The elements of the chat's panel that scroll sideways, each by its tag, its class and its widths. Not what is one px wide: that is said to a screen reader and drawn for nobody. */
const scrollingSideways = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-agent-panel], [data-agent-panel] *')]
      .filter((one) => one.clientWidth > 1 && one.scrollWidth > one.clientWidth + 1 && !['hidden', 'clip'].includes(getComputedStyle(one).overflowX))
      .map((one) => `${one.tagName} ${one.getAttribute('class')} ${one.scrollWidth} > ${one.clientWidth}`),
  )

test('nine files: eight chips and a sentence, and the same file again is no ninth', async ({ page }) => {
  const { server, errors } = await openChat(page)
  const nine = Array.from({ length: FILES_A_MESSAGE + 1 }, (_, n) => `file-${n + 1}.md`)
  server.places = Object.fromEntries(nine.map((name) => [name, name]))
  const sideways = await scrollingSideways(page)

  await choose(page, () => addFilesByTheMenu(page), nine)
  await expect(page.locator(CHIP)).toHaveCount(FILES_A_MESSAGE)
  await expect(page.locator(SAID_ABOVE)).toHaveText(`A message takes ${FILES_A_MESSAGE} files: 1 more was not added.`)
  expect(server.searches).toEqual([nine.slice(0, FILES_A_MESSAGE)])
  await choose(page, () => addFilesByTheMenu(page), ['file-1.md'])
  await expect(page.locator(SAID_ABOVE)).toHaveText(`A message takes ${FILES_A_MESSAGE} files: 1 more was not added.`)
  await expect(page.locator(CHIP)).toHaveCount(FILES_A_MESSAGE)
  expect(server.searches).toHaveLength(1)
  // The chips wrap inside the panel, two rows of them in sight, and the message box and Send stay in the window.
  expect(await scrollingSideways(page)).toEqual(sideways)
  const strip = (await page.locator('.agent__files-wait').boundingBox())!
  expect(strip.height).toBeLessThanOrEqual(2 * 32 + 4)
  await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
  await expect(page.locator('[data-agent-send]')).toBeInViewport({ ratio: 1 })
  // The last chip is reached by the keyboard: its x comes into sight as it takes it.
  await page.getByRole('button', { name: 'Remove "file-8.md"' }).focus()
  await expect(page.getByRole('button', { name: 'Remove "file-8.md"' })).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})

test('sixteen files dropped in two goes while the server still looks for the first eight, none of them in the folder: eight wait above the message box and one sentence says that 8 more were not added; Put away takes the sentence off and the line of the files that wait is back', async ({ page }) => {
  const { server, errors } = await openChat(page)
  const goes = [1, 2].map((go) => Array.from({ length: FILES_A_MESSAGE }, (_, n) => `go-${go}-file-${n + 1}.md`))
  const sideways = await scrollingSideways(page)
  let answer: () => void = () => undefined
  server.held = new Promise<void>((resolve) => (answer = resolve))
  for (const go of goes) expect(await tellOfFiles(page, go, await overTheBox(page), ['dragenter', 'dragover', 'drop'])).toEqual([true, true, true])
  await expect.poll(() => server.searches).toEqual(goes)
  answer()

  // Read once what stands above the box stands still: two readings in a row that agree.
  const above = async () => JSON.stringify([await page.locator(WAITS).count(), await page.locator(CHIP).count(), await page.locator(SAID_ABOVE).allTextContents()])
  let last = ''
  await expect
    .poll(async () => {
      const [now, before] = [await above(), last]
      last = now
      return now === before && (await page.locator(LOOKING).count()) === 0
    })
    .toBe(true)
  expect(JSON.parse(last)).toEqual([FILES_A_MESSAGE, 0, [`A message takes ${FILES_A_MESSAGE} files: ${FILES_A_MESSAGE} more were not added.`]])
  await expect(page.locator(`${WAITS} .agent__file-name`)).toHaveText(goes[0])
  expect([server.searches, server.posted]).toEqual([goes, []])
  expect(await scrollingSideways(page)).toEqual(sideways)

  await page.locator('.agent__files-said').getByRole('button', { name: 'Put away' }).click()
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
  await expect(page.locator(ASK)).toBeVisible()
  await expect(page.locator(ASK).getByRole('button')).toBeVisible()
  await expect(page.locator(WAITS)).toHaveCount(FILES_A_MESSAGE)
  expect(errors).toEqual([])
})

for (const { step } of [TEXT_STEPS[0], TEXT_STEPS.at(-1)!]) {
  test(`a name of 200 letters at a text size of ${step}%, the side panel at its narrowest: the chip is cut inside the panel, nothing scrolls sideways, and the box and Send stand where they stood`, async ({ page }) => {
    const { server, errors } = await openChat(page)
    const long = `${'a'.repeat(196)}.txt`
    server.places = { [long]: long }
    // The page loaded again at the text size: the folder is the browser's to keep, a chip is not.
    await page.evaluate((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), step)
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    await page.evaluate(() => document.fonts.ready)
    await sideTab(page, 'Agent').click()
    await expect(field(page)).toHaveValue(FOLDER)
    const panel = (await page.locator('[data-agent-panel]').boundingBox())!
    expect(panel.width).toBeLessThanOrEqual(296)
    const before = { foot: await foot(page), sideways: await scrollingSideways(page) }

    await choose(page, () => addFilesByTheMenu(page), [long])
    await expect(chipNames(page)).toHaveText([long])
    expect(await scrollingSideways(page)).toEqual(before.sideways)
    const chip = (await page.locator(CHIP).boundingBox())!
    expect(chip.x + chip.width).toBeLessThanOrEqual(panel.x + panel.width)
    const now = await foot(page)
    expect([now.box, now.send, Math.round(chip.height)]).toEqual([before.foot.box, before.foot.send, Math.round(chip.height)])
    expect(errors).toEqual([])
  })
}

for (const { step } of [TEXT_STEPS[0], TEXT_STEPS.at(-1)!]) {
  test(`eight names of 200 letters in a sent message at a text size of ${step}%, the side panel at its narrowest: each is cut inside the message, nothing scrolls sideways, and the words stand under the names`, async ({ page }) => {
    const { server, errors } = await openChat(page)
    const long = Array.from({ length: FILES_A_MESSAGE }, (_, n) => `${String(n).repeat(196)}.txt`)
    server.places = Object.fromEntries(long.map((name) => [name, name]))
    await page.evaluate((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), step)
    await loadAgain(page)
    await page.evaluate(() => document.fonts.ready)
    await expect(field(page)).toHaveValue(FOLDER)
    const panel = (await page.locator('[data-agent-panel]').boundingBox())!
    expect(panel.width).toBeLessThanOrEqual(296)
    const sideways = await scrollingSideways(page)

    await choose(page, () => addFilesByTheMenu(page), long)
    await expect(page.locator(CHIP)).toHaveCount(FILES_A_MESSAGE)
    await messageBox(page).click()
    await page.keyboard.type('Draw what these show')
    await page.keyboard.press('Enter')
    const message = page.locator('.agent__said').first()
    await expect(message.locator(SAID_FILE)).toHaveText(long)
    // While the agent works the things to ask under the box are away, and they reach past the box: the list is read once Send stands again in place of Stop.
    await expect(page.locator('[data-agent-send]')).toBeVisible()
    expect(await scrollingSideways(page)).toEqual(sideways)
    const plates = await message.locator(SAID_FILE).evaluateAll((all) => all.map((one) => one.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })))
    const words = (await message.locator('.agent__said-text').boundingBox())!
    for (const plate of plates) {
      expect(plate.x).toBeGreaterThanOrEqual(panel.x)
      expect(plate.x + plate.width).toBeLessThanOrEqual(panel.x + panel.width)
      expect(plate.y + plate.height).toBeLessThanOrEqual(words.y)
    }
    expect(errors).toEqual([])
  })
}

test('a file whose name reads as a file of settings for a program gets no chip: one sentence says why, and the server is not asked about it', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'prod.env': 'prod.env' }
  await choose(page, () => addFilesByTheMenu(page), ['prod.env'])
  await expect(page.locator(SAID_ABOVE)).toHaveText('"prod.env" seems to hold a secret (its name: a file of settings for a program), so it was not added to the message.')
  await expect(page.locator(CHIP)).toHaveCount(0)
  expect([server.searches, server.posted]).toEqual([[], []])
  expect(errors).toEqual([])
})

test('with the whole web chosen and a file waiting, the line under the row Web says that the message goes with its links alone, and so it does; with the file taken off the line is as before', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'notes.md': 'notes.md' }
  await page.locator('[data-agent-setting="web"] .k-select').click()
  await page.getByRole('option', { name: WEB_WORDS.web.name }).click()
  const cost = page.locator('[data-agent-web-cost]')
  await expect(cost).toHaveText(WEB_IN_A_FOLDER.web)

  await choose(page, () => addFilesByTheMenu(page), ['notes.md'])
  await expect(cost).toHaveText(`${WEB_WITH_FILES} ${WEB_IN_A_FOLDER.links}`)
  await page.getByRole('button', { name: 'Remove "notes.md"' }).click()
  await expect(cost).toHaveText(WEB_IN_A_FOLDER.web)

  await choose(page, () => addFilesByTheMenu(page), ['notes.md'])
  await messageBox(page).click()
  await page.keyboard.type('Draw these notes')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted).toEqual([{ message: 'Draw these notes', folder: FOLDER, files: [`${FOLDER}/notes.md`], web: 'links' }])
  await expect(cost).toHaveText(WEB_IN_A_FOLDER.web)
  expect(errors).toEqual([])
})

const TAB_FRAME = '[data-testid="agent-drop-hint"]'
const DRAWING_FRAME = '[data-testid="drop-hint"]'

/**
 * Says to the node under a point what a browser says of files dragged from a folder: that they come over it, are
 * held there, or are let go. The files are made in the page. Answers, for each thing said, whether the page took it.
 */
const tellOfFiles = (page: Page, names: string[], at: { x: number; y: number }, events: Array<'dragenter' | 'dragover' | 'drop'>) =>
  page.evaluate(
    ({ names, at, events }) => {
      const carried = new DataTransfer()
      for (const name of names) carried.items.add(new File([`what ${name} holds`], name, { type: 'text/plain' }))
      const under = document.elementFromPoint(at.x, at.y)!
      return events.map((type) => !under.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, dataTransfer: carried })))
    },
    { names, at, events },
  )

/** The middle of a thing on the page. */
async function middleOf(page: Page, selector: string): Promise<{ x: number; y: number }> {
  const box = (await page.locator(selector).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const overTheBox = (page: Page) => middleOf(page, BOX)

for (const shell of SHELLS) {
  test(`in the ${shell} interface: files dragged over the Agent tab show a dashed frame and "Drop to add 2 files to your message"; let go, they stand as chips above the message box with the keyboard in the box, the drawing has no new shape and nothing was refused; held over the drawing the tab shows no frame`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    // The simple interface opens the chat by its own button.
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
    const names = ['index.html', 'notes.md']
    server.places = { 'index.html': 'site/index.html', 'notes.md': 'notes.md' }
    const shapes = await nodeCount(page)
    const tab = (await page.locator('[data-agent-panel]').boundingBox())!
    const overTheDrawing = { x: tab.x / 2, y: tab.y + tab.height / 2 }
    const refused = said(page, 'Nothing was added.')

    await tellOfFiles(page, names, await overTheBox(page), ['dragenter', 'dragover'])
    await expect(page.locator(TAB_FRAME)).toHaveText('Drop to add 2 files to your message')
    await expect(page.locator(TAB_FRAME)).toHaveCSS('border-top-style', 'dashed')
    await expect(page.locator(DRAWING_FRAME)).toHaveCount(0)

    expect(await tellOfFiles(page, names, await overTheBox(page), ['drop'])).toEqual([true])
    await expect(chipNames(page)).toHaveText(names)
    await expect(page.locator(TAB_FRAME)).toHaveCount(0)
    await expect(messageBox(page)).toBeFocused()
    await expect(messageBox(page)).toHaveValue('')
    await expect(refused).toHaveCount(0)
    // Nothing comes: a bound, then the count.
    await page.waitForTimeout(5000)
    expect([server.searches, server.posted, await nodeCount(page), await refused.count()]).toEqual([[names], [], shapes, 0])

    await tellOfFiles(page, names, overTheDrawing, ['dragenter', 'dragover'])
    await expect(page.locator(DRAWING_FRAME)).toBeVisible()
    await expect(page.locator(TAB_FRAME)).toHaveCount(0)
    // Carried back over the tab.
    await tellOfFiles(page, names, await overTheBox(page), ['dragenter', 'dragover'])
    await expect(page.locator(TAB_FRAME)).toBeVisible()
    await expect(page.locator(DRAWING_FRAME)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(page.locator(TAB_FRAME)).toHaveCount(0)
    await expect(page.locator(DRAWING_FRAME)).toHaveCount(0)

    await messageBox(page).click()
    await page.keyboard.type('Draw what these describe')
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted).toEqual([{ message: 'Draw what these describe', folder: FOLDER, files: [`${FOLDER}/site/index.html`, `${FOLDER}/notes.md`], web: 'links' }])
    expect([server.searches, await nodeCount(page)]).toEqual([[names], shapes])
    expect(errors).toEqual([])
  })
}

test('the sentence of the frame with the side panel at its narrowest and the text at its largest stands inside the tab, nothing scrolls sideways, and the box and Send stand where they stood', async ({ page }) => {
  // The text size is the browser's to keep: it stands there before the page loads.
  await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
  const { errors } = await openChat(page)
  await page.evaluate(() => document.fonts.ready)
  const tab = (await page.locator('[data-agent-panel]').boundingBox())!
  expect(tab.width).toBeLessThanOrEqual(296)
  expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(String(TEXT_STEPS.at(-1)!.step))
  const before = { foot: await foot(page), sideways: await scrollingSideways(page) }

  await tellOfFiles(page, ['a.md', 'b.md', 'c.md'], await middleOf(page, '[data-agent-panel]'), ['dragenter', 'dragover'])
  const sentence = page.locator(`${TAB_FRAME} .so-drop__note`)
  await expect(sentence).toHaveText('Drop to add 3 files to your message')
  const frame = (await page.locator(TAB_FRAME).boundingBox())!
  const words = (await sentence.boundingBox())!
  expect(frame.x).toBeGreaterThanOrEqual(tab.x)
  expect(frame.x + frame.width).toBeLessThanOrEqual(tab.x + tab.width)
  expect(words.x).toBeGreaterThanOrEqual(frame.x)
  expect(words.x + words.width).toBeLessThanOrEqual(frame.x + frame.width)
  expect({ foot: await foot(page), sideways: await scrollingSideways(page) }).toEqual(before)
  expect(errors).toEqual([])
})

const WAITS = '[data-agent-file-waits]'
const ASK = '.agent__files-ask'
const CHOSEN_FOLDER = '/Users/you/Downloads'

for (const shell of SHELLS) {
  test(`in the ${shell} interface: a file dropped on a chat with no folder waits above the message box with Choose its folder; Enter sends nothing; the button sets the folder that the dialog answers, the file stands with its place, and Enter sends the message with that folder and that path`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell, null)
    // The simple interface opens the chat by its own button.
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
    server.places = { 'report.html': 'site/report.html' }
    server.dialog = { dialog: 'chosen', folder: CHOSEN_FOLDER }
    const button = page.locator(ASK).getByRole('button', { name: 'Choose its folder…' })

    expect(await tellOfFiles(page, ['report.html'], await overTheBox(page), ['drop'])).toEqual([true])
    await expect(page.locator(`${WAITS} .agent__file-name`)).toHaveText(['report.html'])
    await expect(page.locator(`${ASK} .k-status__text`)).toHaveText('Choose the folder "report.html" is in.')
    await expect(button).toBeVisible()
    await expect(messageBox(page)).toBeFocused()

    await page.keyboard.type('Draw what this page shows')
    await page.keyboard.press('Enter')
    await expect(page.locator('#agent-composer-hint')).toHaveText('Choose the folder first, or take the file off (its x).')
    // Nothing comes: a bound, then the count.
    await page.waitForTimeout(5000)
    expect([server.searches, server.posted, server.dialogsAsked, await said(page, 'First choose the folder').count()]).toEqual([[], [], 0, 0])

    // The button is the last stop before the message box.
    await page.keyboard.press('Shift+Tab')
    await expect(button).toBeFocused()
    await page.keyboard.press('Space')
    await expect(chipNames(page)).toHaveText(['report.html'])
    await expect(page.locator(WAITS)).toHaveCount(0)
    await expect(page.locator(ASK)).toHaveCount(0)
    await expect(messageBox(page)).toBeFocused()
    await expect(messageBox(page)).toHaveValue('Draw what this page shows')
    if (shell === 'classic') await expect(field(page)).toHaveValue(CHOSEN_FOLDER)
    expect([server.dialogsAsked, server.searches, server.searchedIn]).toEqual([1, [['report.html']], [CHOSEN_FOLDER]])

    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted).toEqual([{ message: 'Draw what this page shows', folder: CHOSEN_FOLDER, files: [`${CHOSEN_FOLDER}/site/report.html`], web: 'links' }])
    expect([server.dialogsAsked, server.searches]).toEqual([1, [['report.html']]])
    expect(errors).toEqual([])
  })
}

test('the line of a file that waits and its button, with the side panel at its narrowest and the text at its largest, stand inside the tab and nothing scrolls sideways', async ({ page }) => {
  // The text size is the browser's to keep: it stands there before the page loads.
  await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
  const { errors } = await openChat(page)
  // A window high enough for the header of the chat and its foot at this text size.
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.evaluate(() => document.fonts.ready)
  const tab = (await page.locator('[data-agent-panel]').boundingBox())!
  expect(tab.width).toBeLessThanOrEqual(296)
  const sideways = await scrollingSideways(page)

  expect(await tellOfFiles(page, ['quarterly-report-of-the-whole-shop.html', 'b.md', 'c.md'], await middleOf(page, '[data-agent-panel]'), ['drop'])).toEqual([true])
  await expect(page.locator(`${ASK} .k-status__text`)).toHaveText('"quarterly-report-of-the-whole-shop.html" and 2 more are not in the folder of this chat. Choose the folder they are in.')
  const button = page.locator(ASK).getByRole('button', { name: 'Choose their folder…' })
  for (const one of [page.locator(ASK), page.locator(`${ASK} .k-status__text`), button]) {
    const box = (await one.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(tab.x)
    expect(box.x + box.width).toBeLessThanOrEqual(tab.x + tab.width)
  }
  for (const one of [page.locator(WAITS).last(), button, messageBox(page)]) await expect(one).toBeInViewport({ ratio: 1 })
  expect(await scrollingSideways(page)).toEqual(sideways)
  expect(errors).toEqual([])
})

/** Small pictures made in the page, said to the node under a point as a browser says files that come from a folder: the door reads them. Answers whether the page took them. */
const dropPictures = (page: Page, names: string[], at: { x: number; y: number }) =>
  page.evaluate(
    async ({ names, x, y }) => {
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = [48, 32]
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#22aa77'
      pen.fillRect(0, 0, 48, 32)
      const made = await new Promise<Blob>((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
      const carried = new DataTransfer()
      for (const name of names) carried.items.add(new File([made], name, { type: 'image/png' }))
      return !document.elementFromPoint(x, y)!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: carried }))
    },
    { names, ...at },
  )

test('a picture dropped on a chat with no folder stands as a picture above the message box, no folder is asked for, and Enter sends the message with the picture and no file', async ({ page }) => {
  const { server, errors } = await openChat(page, 'classic', null, true)
  expect(await dropPictures(page, ['photo.png'], await overTheBox(page))).toBe(true)
  await expect(page.locator(THUMBNAIL)).toHaveCount(1)
  await expect(messageBox(page)).toBeFocused()
  for (const none of [CHIP, WAITS, ASK, SAID_ABOVE]) await expect(page.locator(none)).toHaveCount(0)

  await page.keyboard.type('What does this picture show?')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.map(({ message, folder, files, pictures }) => ({ message, folder, files, pictures }))).toEqual([{ message: 'What does this picture show?', folder: undefined, files: undefined, pictures: 1 }])
  expect([server.searches, server.dialogsAsked, await field(page).inputValue()]).toEqual([[], 0, ''])
  expect(errors).toEqual([])
})

for (const shell of SHELLS) {
  test(`in the ${shell} interface: a picture dropped on a chat with no folder has Use its path beside it; the press opens the folder dialog, the chosen folder becomes the folder of the chat, the picture is gone and its file is a chip with its path; Enter sends the message with the file and no picture`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell, null, true)
    // The simple interface opens the chat by its own button.
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
    server.places = { 'photo.png': 'img/photo.png' }
    server.dialog = { dialog: 'chosen', folder: CHOSEN_FOLDER }
    const button = page.getByRole('button', { name: 'Use its path… "photo.png"' })

    expect(await dropPictures(page, ['photo.png'], await overTheBox(page))).toBe(true)
    await expect(page.locator(THUMBNAIL)).toHaveCount(1)
    await expect(button).toHaveText('Use its path…')
    await expect(messageBox(page)).toBeFocused()

    // From the message box backward: the x of the picture, then the button; the pointer presses it in the other interface.
    if (shell === 'classic') {
      await page.keyboard.press('Shift+Tab')
      await expect(page.getByRole('button', { name: 'Remove picture 1' })).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(button).toBeFocused()
      await page.keyboard.press('Space')
    } else await button.click()
    await expect(page.locator(THUMBNAIL)).toHaveCount(0)
    await expect(chipNames(page)).toHaveText(['photo.png'])
    await expect(page.locator(WAITS)).toHaveCount(0)
    await expect(messageBox(page)).toBeFocused()
    if (shell === 'classic') await expect(field(page)).toHaveValue(CHOSEN_FOLDER)
    expect([server.dialogsAsked, server.searches, server.searchedIn]).toEqual([1, [['photo.png']], [CHOSEN_FOLDER]])

    await page.keyboard.type('What does this picture show?')
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted).toEqual([{ message: 'What does this picture show?', folder: CHOSEN_FOLDER, files: [`${CHOSEN_FOLDER}/img/photo.png`], web: 'links' }])
    expect([server.dialogsAsked, server.searches]).toEqual([1, [['photo.png']]])
    expect(errors).toEqual([])
  })
}

test('Use its path beside a picture whose file the folder of the chat does not hold: the picture stays, no file waits, the line above the box names the file, and Enter sends the message with the picture and no file', async ({ page }) => {
  const { server, errors } = await openChat(page, 'classic', FOLDER, true)
  expect(await dropPictures(page, ['photo.png'], await overTheBox(page))).toBe(true)
  await expect(page.locator(THUMBNAIL)).toHaveCount(1)
  await page.getByRole('button', { name: 'Use its path… "photo.png"' }).click()
  await expect(page.locator(SAID_ABOVE)).toHaveText('"photo.png" is not in the folder of this chat. Choose the folder it is in.')
  await expect(page.locator(THUMBNAIL)).toHaveCount(1)
  for (const none of [CHIP, WAITS, ASK]) await expect(page.locator(none)).toHaveCount(0)
  await expect(messageBox(page)).toBeFocused()
  expect([server.searches, server.dialogsAsked]).toEqual([[['photo.png'], ['photo.png']], 0])

  await page.keyboard.type('What does this picture show?')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.map(({ message, files, pictures }) => ({ message, files, pictures }))).toEqual([{ message: 'What does this picture show?', files: undefined, pictures: 1 }])
  expect(errors).toEqual([])
})

test('two dropped pictures, each with Use its path, and a pasted one that has none, with the side panel at its narrowest and the text at its largest: every button stands whole inside the tab and nothing scrolls sideways', async ({ page }) => {
  // The text size is the browser's to keep: it stands there before the page loads.
  await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
  const { errors } = await openChat(page, 'classic', null, true)
  // A window high enough for the header of the chat and its foot at this text size.
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.evaluate(() => document.fonts.ready)
  const tab = (await page.locator('[data-agent-panel]').boundingBox())!
  expect(tab.width).toBeLessThanOrEqual(296)
  const sideways = await scrollingSideways(page)

  expect(await paste(page)).toBe(true)
  await expect(page.locator(THUMBNAIL)).toHaveCount(1)
  expect(await dropPictures(page, ['a.png', 'b.png'], await overTheBox(page))).toBe(true)
  await expect(page.locator(THUMBNAIL)).toHaveCount(3)
  const buttons = page.getByRole('button', { name: /^Use its path… / })
  await expect(buttons).toHaveText(['Use its path…', 'Use its path…'])
  for (const one of await page.locator('.agent__pictures-wait button').all()) {
    const box = (await one.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(tab.x)
    expect(box.x + box.width).toBeLessThanOrEqual(tab.x + tab.width)
    await expect(one).toBeInViewport({ ratio: 1 })
  }
  // No letter of a button is cut.
  expect(await buttons.evaluateAll((all) => all.map((one) => one.scrollWidth <= one.clientWidth))).toEqual([true, true])
  for (const one of [messageBox(page), page.locator('[data-agent-send]')]) await expect(one).toBeInViewport({ ratio: 1 })
  expect(await scrollingSideways(page)).toEqual(sideways)
  expect(errors).toEqual([])
})

test('a message whose file is not in the folder of the chat comes back to the message box with its file and the reason above it; with the file taken off, Enter sends the message', async ({ page }) => {
  const { server, errors } = await openChat(page)
  const elsewhere = '~/code/site'
  const sentence = `"${FOLDER}/docs/notes.md" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
  server.places = { 'notes.md': 'docs/notes.md' }
  expect(await tellOfFiles(page, ['notes.md'], await overTheBox(page), ['drop'])).toEqual([true])
  await expect(chipNames(page)).toHaveText(['notes.md'])
  await setFolder(page, elsewhere)
  server.refuses = sentence
  server.refusalCode = 'file-outside-folder'
  await page.keyboard.type('Draw these notes')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted).toEqual([{ message: 'Draw these notes', folder: elsewhere, files: [`${FOLDER}/docs/notes.md`], web: 'links' }])

  await expect(messageBox(page)).toHaveValue('Draw these notes')
  await expect(chipNames(page)).toHaveText(['notes.md'])
  await expect(page.locator(SAID_ABOVE)).toHaveText(sentence)
  await expect(page.locator('.agent__files-said').getByRole('button', { name: 'Put away' })).toBeVisible()
  await expect(page.locator('.agent__said')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
  await expect(messageBox(page)).toBeFocused()

  server.refuses = null
  // The x of the chip, pressed with a key: the sentence goes with the file.
  await page.locator(`${CHIP} button`).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator(CHIP)).toHaveCount(0)
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
  await expect(messageBox(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.length).toBe(2)
  expect([server.posted[1].message, server.posted[1].folder, server.posted[1].files]).toEqual(['Draw these notes', elsewhere, undefined])
  expect(errors).toEqual([])
})

/** The sentence of a server that stops a message once for its second file, and what it says of that file. */
const STOPPED_ONCE = '"ci-db.yml" seems to hold a secret (line 13: a password set to a plain value), so nothing was sent. Send the message again to send it all the same.'
const SAID_OF_SECOND: SaidOfFile[] = [{ file: 1, bytes: 2048, hash: 'a'.repeat(64) }]
const TWO_FILES = { 'index.html': 'site/index.html', 'ci-db.yml': 'ci-db.yml' }

for (const shell of SHELLS) {
  test(`in the ${shell} interface: a message that is stopped for a file that seems to hold a secret is back in the message box with its files and the reason above it; Enter right after sends nothing and the box stays as it is; Enter a second later sends it again and it goes; a file that is never sent is taken off the message`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    const both = [`${FOLDER}/site/index.html`, `${FOLDER}/ci-db.yml`]
    const never = '"notes.txt" seems to hold a secret (line 1: a private key), so nothing was sent.'
    server.places = { ...TWO_FILES, 'notes.txt': 'notes.txt' }

    await choose(page, () => addFilesByKeys(page), ['index.html', 'ci-db.yml'])
    await expect(chipNames(page)).toHaveText(['index.html', 'ci-db.yml'])
    server.refuses = STOPPED_ONCE
    server.refusalCode = 'file-seems-secret'
    server.stoppedFor = { file: 1, judged: SAID_OF_SECOND }
    await page.keyboard.type('Draw what these show')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveText(STOPPED_ONCE)
    // A second Enter that follows the first: for a second after the server stopped the message the box takes no send.
    await page.keyboard.press('Enter')
    await expect(messageBox(page)).toHaveValue('Draw what these show')
    await expect(messageBox(page)).toBeFocused()
    await expect(chipNames(page)).toHaveText(['index.html', 'ci-db.yml'])
    await expect(page.locator(SAID_ABOVE)).toHaveText(STOPPED_ONCE)
    await expect(page.locator('.agent__said')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    expect(server.posted).toEqual([{ message: 'Draw what these show', folder: FOLDER, files: both, web: 'links' }])

    // That second (READ_BEFORE_SEND_MS of src/ui/agent/store.ts, whose module a browser file cannot load) is over.
    await page.waitForTimeout(1_000)
    expect(server.posted).toHaveLength(1)
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted[1]).toEqual({ message: 'Draw what these show', folder: FOLDER, files: both, web: 'links', told: SAID_OF_SECOND })
    await expect(page.locator(CHIP)).toHaveCount(0)
    await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
    await expect(page.getByText('The stand-in answers “Draw what these show”.', { exact: true })).toBeVisible()

    // A file that is never sent: the answer says where it stands in the message and nothing that sends it.
    await choose(page, () => addFilesByKeys(page), ['notes.txt'])
    await expect(chipNames(page)).toHaveText(['notes.txt'])
    server.refuses = never
    server.stoppedFor = { file: 0 }
    await page.keyboard.type('And these notes')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveText(never)
    await expect(messageBox(page)).toHaveValue('And these notes')
    await expect(messageBox(page)).toBeFocused()
    await expect(page.locator(CHIP)).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    server.refuses = null
    server.stoppedFor = null
    await page.keyboard.press('Enter')
    await expect.poll(() => server.posted.length).toBe(4)
    expect(server.posted.slice(2).map(({ message, files, told }) => [message, files, told])).toEqual([['And these notes', [`${FOLDER}/notes.txt`], undefined], ['And these notes', undefined, undefined]])
    expect(errors).toEqual([])
  })
}

test('the reason of a message that is stopped for a file, with the side panel at its narrowest and the text at its largest, stands inside the tab, nothing scrolls sideways, and the box and Send stand inside the panel', async ({ page }) => {
  // The text size is the browser's to keep: it stands there before the page loads.
  await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
  const { server, errors } = await openChat(page)
  // A window high enough for the header of the chat and its foot at this text size.
  await page.setViewportSize({ width: 1280, height: 1000 })
  await page.evaluate(() => document.fonts.ready)
  const tab = (await page.locator('[data-agent-panel]').boundingBox())!
  expect(tab.width).toBeLessThanOrEqual(296)
  const sideways = await scrollingSideways(page)
  server.places = TWO_FILES
  expect(await tellOfFiles(page, ['index.html', 'ci-db.yml'], await overTheBox(page), ['drop'])).toEqual([true])
  await expect(chipNames(page)).toHaveText(['index.html', 'ci-db.yml'])
  server.refuses = STOPPED_ONCE
  server.refusalCode = 'file-seems-secret'
  server.stoppedFor = { file: 1, judged: SAID_OF_SECOND }
  await page.keyboard.type('Draw what these show')
  await page.keyboard.press('Enter')
  await expect(page.locator(SAID_ABOVE)).toHaveText(STOPPED_ONCE)

  const line = page.locator('.agent__files-said')
  for (const one of [line, page.locator(SAID_ABOVE), line.getByRole('button', { name: 'Put away' }), messageBox(page), page.locator('[data-agent-send]')]) {
    const box = (await one.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(tab.x)
    expect(box.x + box.width).toBeLessThanOrEqual(tab.x + tab.width)
    await expect(one).toBeInViewport({ ratio: 1 })
  }
  expect(await scrollingSideways(page)).toEqual(sideways)
  expect(errors).toEqual([])
})

test('"Try again" stays under a message that could not be sent after the next message was sent, and sends it again as the newest message', async ({ page }) => {
  const { server, errors } = await openChat(page)
  const turns = page.locator('.agent__turn')
  const asked = page.locator('.agent__turn .agent__said-text')
  const again = page.getByRole('button', { name: 'Try again' })
  server.refuses = 'The stand-in takes no message now.'
  await messageBox(page).click()
  await page.keyboard.type('Draw the first')
  await page.keyboard.press('Enter')
  await expect(again).toHaveCount(1)
  server.refuses = null
  await messageBox(page).click()
  await page.keyboard.type('Draw the second')
  await page.keyboard.press('Enter')
  await expect(turns.nth(1)).toHaveAttribute('data-agent-turn', 'done')
  expect(server.posted.map((turn) => turn.message)).toEqual(['Draw the first', 'Draw the second'])

  // The button stands under the first message, which did not go, and under no other.
  await expect(again).toHaveCount(1)
  await expect(turns.first().getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(asked).toHaveText(['Draw the first', 'Draw the second'])

  // Pressed with a key: one turn more is posted, with the words of the first, and it is the last row.
  await again.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.length).toBe(3)
  expect(server.posted[2].message).toBe('Draw the first')
  await expect(asked).toHaveText(['Draw the first', 'Draw the second', 'Draw the first'])
  await expect(turns.first()).toHaveAttribute('data-agent-turn', 'failed')
  await expect(messageBox(page)).toBeFocused()

  // The server took the copy, and the agent is done with it: the first row has no button, and a press on its last line, where the button stood, sends nothing more.
  await expect(turns.nth(2)).toHaveAttribute('data-agent-turn', 'done')
  await expect(again).toHaveCount(0)
  await turns.first().locator('.agent__end').click()
  await expect(turns.first()).toHaveAttribute('data-agent-turn', 'failed')
  expect(server.posted.length).toBe(3)
  expect(errors).toEqual([])
})

test('a message with a file that the server does not take because it is still working comes back to the message box in front of the words typed meanwhile, with its file above the box in front of a file added meanwhile; Send then sends all of it once', async ({ page }) => {
  const { server, errors } = await openChat(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  server.places = { 'notes.md': 'docs/notes.md', 'plan.md': 'docs/plan.md' }
  expect(await tellOfFiles(page, ['notes.md'], await overTheBox(page), ['drop'])).toEqual([true])
  await expect(chipNames(page)).toHaveText(['notes.md'])
  let letGo: () => void = () => undefined
  server.stillWorking = new Promise<void>((resolve) => (letGo = resolve))
  await messageBox(page).click()
  await page.keyboard.type('Draw these notes')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.length).toBe(1)

  // While the server holds its answer: other words in the box and a second file above it.
  await expect(messageBox(page)).toHaveValue('')
  await page.keyboard.type('and the plan')
  expect(await tellOfFiles(page, ['plan.md'], await overTheBox(page), ['drop'])).toEqual([true])
  await expect(chipNames(page)).toHaveText(['plan.md'])
  letGo()

  await expect(messageBox(page)).toHaveValue('Draw these notes\nand the plan')
  await expect(chipNames(page)).toHaveText(['notes.md', 'plan.md'])
  await expect(page.locator('.agent__turn .agent__said-text')).toHaveCount(0)
  await expect(said(page, 'Your message is back in the message box.')).toBeVisible()
  expect(server.posted).toHaveLength(1)
  const { box, hint, send } = await foot(page)
  for (const [, top, , height] of [box, hint, send]) expect([top >= 0, top + height <= 800]).toEqual([true, true])

  server.stillWorking = null
  await messageBox(page).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted.length).toBe(2)
  expect([server.posted[1].message, server.posted[1].files]).toEqual(['Draw these notes\nand the plan', [`${FOLDER}/docs/notes.md`, `${FOLDER}/docs/plan.md`]])
  await expect(page.locator('.agent__turn .agent__said-text')).toHaveText(['Draw these notes\nand the plan'])
  expect(server.posted).toHaveLength(2)
  expect(errors).toEqual([])
})

/** Whether the message box, the line under it and Send stand inside the tab. */
const footInside = ({ panel, box, hint, send }: Awaited<ReturnType<typeof footAtRest>>) => box[0] >= panel[0] && Math.max(box[1], hint[1], send[1]) <= panel[1]

/** Where the panel, the box, the line under it and Send stand, and how much of the sentence above the box is in sight, once two readings a frame apart agree. */
async function footAtRest(page: Page) {
  const read = () =>
    page.evaluate((box) => {
      const span = (selector: string) => {
        const { top, bottom } = document.querySelector(selector)!.getBoundingClientRect()
        return [Math.round(top), Math.round(bottom)]
      }
      const words = document.querySelector<HTMLElement>('.agent__files-said .k-status__text')
      const said = words === null ? null : { lines: words.clientHeight / Number.parseFloat(getComputedStyle(words).lineHeight), cut: words.scrollHeight - words.clientHeight }
      return new Promise<string>((done) => requestAnimationFrame(() => done(JSON.stringify({ panel: span('[data-agent-panel]'), box: span(box), hint: span('#agent-composer-hint'), send: span('[data-agent-send]'), said }))))
    }, BOX)
  let last = ''
  await expect
    .poll(async () => {
      const now = await read()
      const still = now === last
      last = now
      return still
    })
    .toBe(true)
  return JSON.parse(last) as { panel: number[]; box: number[]; hint: number[]; send: number[]; said: { lines: number; cut: number } | null }
}

for (const shell of SHELLS) {
  test(`in the ${shell} interface, in a low window: the message box, the line under it and Send stay inside the panel with a long reason and a long message above and in the box, and with files that wait`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
    const inside = footInside
    await page.setViewportSize({ width: 1280, height: 1000 })
    const withRoom = await footAtRest(page)
    const sideways = await scrollingSideways(page)
    await page.setViewportSize({ width: 1280, height: 800 })

    // A message with a file comes back with the reason of the server above the box: six lines of it at this width.
    const place = 'reports-of-the-whole-year/quarterly-figures-of-the-shop/drafts-for-the-meeting/note.md'
    server.places = { 'note.md': place }
    expect(await tellOfFiles(page, ['note.md'], await overTheBox(page), ['drop'])).toEqual([true])
    await expect(chipNames(page)).toHaveText(['note.md'])
    server.refuses = `"${`${FOLDER}/${place}`.slice(0, 79)}…" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
    server.refusalCode = 'file-outside-folder'
    await messageBox(page).click()
    await page.keyboard.type('line 1')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveText(`${server.refuses} The file is "note.md".`)
    server.refuses = null
    await expect(messageBox(page)).toHaveValue('line 1')
    for (let line = 2; line <= 12; line += 1) {
      await page.keyboard.press('Shift+Enter')
      await page.keyboard.type(`line ${line}`)
    }

    // The reason keeps three of its lines and its end is reached by scrolling in it; the box shows fewer of its lines.
    const low = await footAtRest(page)
    expect(inside(low), JSON.stringify(low)).toBe(true)
    expect(low.said!.lines).toBeLessThanOrEqual(3.05)
    expect(low.said!.cut).toBeGreaterThan(0)
    expect(await page.locator(SAID_ABOVE).evaluate((words) => ((words.scrollTop = words.scrollHeight), Math.ceil(words.scrollTop + words.clientHeight) >= words.scrollHeight))).toBe(true)
    expect(await scrollingSideways(page)).toEqual(sideways)

    // "Put away" is the stop before the box, and takes the reason.
    await page.keyboard.press('Shift+Tab')
    await expect(page.locator('.agent__files-said').getByRole('button', { name: 'Put away' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
    await expect(messageBox(page)).toBeFocused()

    // Three files that the folder does not hold wait beside the first, in two rows, with their line and its button.
    await tellOfFiles(page, ['one.html', 'two.md', 'three.pdf'], await overTheBox(page), ['drop'])
    await expect(page.locator(WAITS)).toHaveCount(3)
    await expect(page.locator(ASK).getByRole('button')).toBeVisible()
    const full = await footAtRest(page)
    expect(inside(full), JSON.stringify(full)).toBe(true)
    expect(await scrollingSideways(page)).toEqual(sideways)

    // With everything taken off again, in a window with room, the box and Send stand where they stood.
    for (let chip = 0; chip < 4; chip += 1) {
      await page.locator(`${WAITS} button, ${CHIP} button`).first().focus()
      await page.keyboard.press('Enter')
    }
    await expect(page.locator(`${WAITS}, ${CHIP}`)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.press('Backspace')
    await page.setViewportSize({ width: 1280, height: 1000 })
    expect(await footAtRest(page)).toEqual(withRoom)
    expect(errors).toEqual([])
  })
}

/** The note about the folder in the head of the chat, and its sentences as the app says them (src/ui/agent/words.ts, whose module a browser file cannot load). */
const FOLDER_NOTE = '[data-agent-folder-note]'
const NOTE_WHOLE = `Your next message asks to start the agent in ${FOLDER}, if it is there and may be used. What it reads there is sent to its provider, as your messages are, and may be quoted in its answers, kept with this chat.`
const NOTE_LINE = `The agent's provider gets what the agent reads in ${FOLDER}.`

/** What has the keyboard: whether it is of the head, whether it is the first select, and whether it stands whole inside the tab and above what the lowest tab holds at its lower edge (the conversation and the foot). */
const keyboardAt = (page: Page) =>
  page.evaluate(() => {
    const has = document.activeElement!
    const at = has.getBoundingClientRect()
    const tab = document.querySelector('[data-agent-panel]')!
    const held = [...tab.querySelectorAll(':scope > .agent__log, :scope > .agent__start, :scope > .agent__foot')].map((thing) => thing.getBoundingClientRect().top)
    return { ofHead: has.closest('.agent__head') !== null, firstSelect: has.matches('[data-agent-setting="agent"] .k-select'), inSight: at.top >= tab.getBoundingClientRect().top - 0.5 && at.bottom <= Math.min(...held) + 0.5 }
  })

for (const shell of SHELLS) {
  test(`in the ${shell} interface, in a low window the note about the folder is one line that a press opens, and the message box and Send stay inside the tab`, async ({ page }) => {
    const { server, errors } = await openChat(page, shell)
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeVisible()
    const note = page.locator(FOLDER_NOTE)
    const line = note.locator('button[aria-expanded]')
    const putAway = note.getByRole('button', { name: 'Put away' })
    const headHeight = () => page.locator('.agent__head').evaluate((head) => Math.round(head.getBoundingClientRect().height))
    const inside = footInside
    // The two lines of words under the selects: what answers, and the drawing the chat is about.
    const answers = page.locator('.agent__head > [data-agent-answers]')
    const workingOn = page.locator('.agent__head > .agent__diagram')
    /** How high the head and each of the two lines are, and the gap between the things of the head. */
    const headRoom = () =>
      page.locator('.agent__head').evaluate((head) => {
        const high = (thing: Element) => thing.getBoundingClientRect().height
        return { head: high(head), answers: high(head.querySelector(':scope > [data-agent-answers]')!), workingOn: high(head.querySelector(':scope > .agent__diagram')!), gap: Number.parseFloat(getComputedStyle(head).rowGap) }
      })

    // In a window with room the note is whole with "Put away", and no part of it is a button that opens.
    await page.setViewportSize({ width: 1280, height: 1000 })
    await footAtRest(page)
    await expect(note.locator('.k-status')).toHaveText(NOTE_WHOLE)
    await expect(putAway).toBeInViewport({ ratio: 1 })
    await expect(line).toHaveCount(0)
    const withRoom = await headHeight()
    await page.setViewportSize({ width: 1280, height: 800 })
    await footAtRest(page)
    await expect(line).toHaveCount(0)
    await expect(putAway).toBeInViewport({ ratio: 1 })
    expect(await headHeight()).toBe(withRoom)

    // The window made low, with nothing loaded again: one line that is not open, with the whole note for a resting pointer and a screen reader.
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect(line).toHaveAttribute('aria-expanded', 'false')
    await expect(line.locator('.agent__note-words')).toHaveText(NOTE_LINE)
    await expect(line).toHaveAttribute('title', NOTE_WHOLE)
    await expect(line.locator('.agent__sr')).toHaveText(NOTE_WHOLE)
    await expect(putAway).toHaveCount(0)
    expect(await line.evaluate((button) => button.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(button).lineHeight))).toBeLessThan(1.2)
    const plain = await footAtRest(page)
    expect(inside(plain), JSON.stringify(plain)).toBe(true)
    // Both lines of words under the selects are in view.
    await expect(answers).toBeInViewport({ ratio: 1 })
    await expect(workingOn).toBeInViewport({ ratio: 1 })
    const low = await headRoom()

    // With a reason of the server above the box.
    const place = 'reports-of-the-whole-year/quarterly-figures-of-the-shop/drafts-for-the-meeting/note.md'
    server.places = { 'note.md': place }
    expect(await tellOfFiles(page, ['note.md'], await overTheBox(page), ['drop'])).toEqual([true])
    await expect(chipNames(page)).toHaveText(['note.md'])
    const refusal = `"${`${FOLDER}/${place}`.slice(0, 79)}…" is not in the folder of this chat. Choose the folder it is in, or take the file off the message.`
    server.refuses = refusal
    server.refusalCode = 'file-outside-folder'
    await messageBox(page).click()
    await page.keyboard.type('line 1')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveText(`${refusal} The file is "note.md".`)
    server.refuses = null
    const reason = await footAtRest(page)
    expect(inside(reason), JSON.stringify(reason)).toBe(true)

    // With the reason put away and three files that wait, with their line.
    await page.locator('.agent__files-said').getByRole('button', { name: 'Put away' }).click()
    await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
    await tellOfFiles(page, ['one.html', 'two.md', 'three.pdf'], await overTheBox(page), ['drop'])
    await expect(page.locator(WAITS)).toHaveCount(3)
    await expect(page.locator(ASK).getByRole('button')).toBeVisible()
    const waiting = await footAtRest(page)
    expect(inside(waiting), JSON.stringify(waiting)).toBe(true)

    // With twelve lines in the box.
    await messageBox(page).click()
    for (let more = 2; more <= 12; more += 1) {
      await page.keyboard.press('Shift+Enter')
      await page.keyboard.type(`line ${more}`)
    }
    const typed = await footAtRest(page)
    expect(inside(typed), JSON.stringify(typed)).toBe(true)

    // Everything taken off again. In a window of 1280 by 600 the two lines of words under the selects take no room: a screen reader has them, and the box and Send are inside the tab with nothing above the box.
    const takeAllOff = async () => {
      for (let chip = 0; chip < 4; chip += 1) {
        await page.locator(`${WAITS} button, ${CHIP} button`).first().focus()
        await page.keyboard.press('Enter')
      }
      await expect(page.locator(`${WAITS}, ${CHIP}`)).toHaveCount(0)
      await messageBox(page).click()
      await page.keyboard.press('ControlOrMeta+A')
      await page.keyboard.press('Backspace')
    }
    await takeAllOff()
    await page.setViewportSize({ width: 1280, height: 600 })
    const lowest = await footAtRest(page)
    expect(inside(lowest), JSON.stringify(lowest)).toBe(true)
    const least = await headRoom()
    expect([least.answers, least.workingOn]).toEqual([1, 1])
    expect(least.head).toBeCloseTo(low.head - low.answers - low.workingOn - 2 * low.gap, 1)
    await expect(answers).toHaveText(/^What will answer: \S/)
    await expect(workingOn).toHaveText(/^Working on \S/)

    // The lowest tab scrolls as a whole and holds its foot at its lower edge. With a reason of the server above the box, the box and Send are inside the tab.
    expect(await tellOfFiles(page, ['note.md'], await overTheBox(page), ['drop'])).toEqual([true])
    await expect(chipNames(page)).toHaveText(['note.md'])
    server.refuses = refusal
    await messageBox(page).click()
    await page.keyboard.type('line 1')
    await page.keyboard.press('Enter')
    await expect(page.locator(SAID_ABOVE)).toHaveText(`${refusal} The file is "note.md".`)
    server.refuses = null
    const reasonLowest = await footAtRest(page)
    expect(inside(reasonLowest), JSON.stringify(reasonLowest)).toBe(true)

    // With three files that wait they are inside it too. Shift+Tab from the box goes up through the head to its first select: whatever of the head takes the keyboard on the way is whole in sight, clear of what the tab holds.
    await page.locator('.agent__files-said').getByRole('button', { name: 'Put away' }).click()
    await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
    await tellOfFiles(page, ['one.html', 'two.md', 'three.pdf'], await overTheBox(page), ['drop'])
    await expect(page.locator(WAITS)).toHaveCount(3)
    const waitingLowest = await footAtRest(page)
    expect(inside(waitingLowest), JSON.stringify(waitingLowest)).toBe(true)
    await messageBox(page).click()
    const stops: Awaited<ReturnType<typeof keyboardAt>>[] = []
    for (let stop = 0; stop < 24 && stops.at(-1)?.firstSelect !== true; stop += 1) {
      await page.keyboard.press('Shift+Tab')
      const at = await keyboardAt(page)
      if (at.ofHead) stops.push(at)
    }
    expect(stops.length).toBeGreaterThan(3)
    expect(stops.at(-1)?.firstSelect).toBe(true)
    expect(stops.filter((at) => !at.inSight)).toEqual([])
    expect(inside(await footAtRest(page))).toBe(true)
    await takeAllOff()
    await footAtRest(page)

    // By keys: Tab from the field of the folder reaches the line, and Enter opens the note in the head, whole, with "Put away".
    await field(page).click()
    for (let stop = 0; stop < 6 && !(await line.evaluate((button) => button === document.activeElement)); stop += 1) await page.keyboard.press('Tab')
    await expect(line).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(line).toHaveAttribute('aria-expanded', 'true')
    await expect(line).toBeFocused()
    await expect(note.locator('.k-status')).toHaveText(NOTE_WHOLE)
    await expect(putAway).toBeInViewport({ ratio: 1 })
    const open = await page.evaluate((selector) => ({ head: document.querySelector('.agent__head')!.getBoundingClientRect().bottom, note: document.querySelector(selector)!.getBoundingClientRect().bottom }), FOLDER_NOTE)
    expect(open.note).toBeLessThanOrEqual(open.head)
    // The head with its opened note is higher than the room above the foot: it scrolls under what the tab holds. The box and Send stay inside the tab, and "Put away" takes the keyboard whole in sight.
    const opened = await footAtRest(page)
    expect(inside(opened), JSON.stringify(opened)).toBe(true)
    await page.keyboard.press('Tab')
    await expect(putAway).toBeFocused()
    expect(await keyboardAt(page)).toMatchObject({ ofHead: true, inSight: true })
    await page.keyboard.press('Shift+Tab')
    await expect(line).toBeFocused()

    // Space closes it to its line with the keyboard still on it; a press of the pointer opens it, and "Put away" takes the note for good.
    await page.keyboard.press('Space')
    await expect(line).toHaveAttribute('aria-expanded', 'false')
    await expect(line).toBeFocused()
    await line.click()
    await expect(line).toHaveAttribute('aria-expanded', 'true')
    await putAway.click()
    await expect(note).toHaveCount(0)
    await page.setViewportSize({ width: 1280, height: 1000 })
    await footAtRest(page)
    await expect(note).toHaveCount(0)
    await expect(answers).toBeInViewport({ ratio: 1 })
    await expect(workingOn).toBeInViewport({ ratio: 1 })
    expect(await headRoom()).toMatchObject({ answers: low.answers, workingOn: low.workingOn })
    expect(errors).toEqual([])
  })
}

for (const shell of SHELLS) {
  test(`in the ${shell} interface at the largest text, in a window of 1280 by 600 the message box and Send stay inside the tab, with three files that wait too`, async ({ page }) => {
    // The text size is the browser's to keep: it stands there before the page loads.
    await page.addInitScript((step) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step })), TEXT_STEPS.at(-1)!.step)
    const { errors } = await openChat(page, shell)
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 600 })
    const plain = await footAtRest(page)
    expect(footInside(plain), JSON.stringify(plain)).toBe(true)
    await tellOfFiles(page, ['one.html', 'two.md', 'three.pdf'], await overTheBox(page), ['drop'])
    await expect(page.locator(WAITS)).toHaveCount(3)
    const waiting = await footAtRest(page)
    expect(footInside(waiting), JSON.stringify(waiting)).toBe(true)
    expect(errors).toEqual([])
  })

  test(`in the ${shell} interface, in a window of 1280 by 600 the conversation follows its end as in a high one: the end of an answer is in sight above the box, and "Jump to latest" comes after a scroll upward`, async ({ page }) => {
    const { errors } = await openChat(page, shell)
    if (shell === 'simple') await page.getByRole('button', { name: 'Agent chat' }).click()
    await expect(messageBox(page)).toBeVisible()
    await page.setViewportSize({ width: 1280, height: 600 })
    const answers = page.locator('.agent__turn')
    for (const [at, said] of ['Draw a queue', 'Add a worker', 'Name the lines'].entries()) {
      await messageBox(page).click()
      await page.keyboard.type(said)
      await page.keyboard.press('Enter')
      await expect(answers).toHaveCount(at + 1)
      await expect(answers.last()).toContainText(`The stand-in answers “${said}”.`)
    }
    /** Where the list of messages stands: at its end or not, how high it is, and whether it is inside the tab and above the foot with the end of the last answer in it. */
    const list = () =>
      page.evaluate(() => {
        const tab = document.querySelector('[data-agent-panel]')!
        const scrolls = tab.querySelector('.agent__log .k-msglist__scroll')!
        const at = scrolls.getBoundingClientRect()
        const lastAnswer = [...tab.querySelectorAll('.agent__turn')].at(-1)!.getBoundingClientRect()
        return {
          atEnd: scrolls.scrollHeight - scrolls.scrollTop - scrolls.clientHeight <= 1,
          room: at.height,
          inTab: at.top >= tab.getBoundingClientRect().top - 0.5,
          aboveFoot: at.bottom <= tab.querySelector(':scope > .agent__foot')!.getBoundingClientRect().top + 0.5,
          endInSight: lastAnswer.bottom <= at.bottom + 0.5 && lastAnswer.bottom > at.top,
        }
      })
    const atItsEnd = { atEnd: true, inTab: true, aboveFoot: true, endInSight: true }
    await footAtRest(page)
    await expect.poll(list).toMatchObject(atItsEnd)
    expect((await list()).room).toBeGreaterThanOrEqual(38)
    const jump = page.getByRole('button', { name: 'Jump to latest' })
    await expect(jump).toBeHidden()
    const over = await middleOf(page, '.agent__log .k-msglist__scroll')
    await page.mouse.move(over.x, over.y)
    await page.mouse.wheel(0, -60)
    await expect(jump).toBeVisible()
    expect((await list()).atEnd).toBe(false)
    await jump.click()
    await expect.poll(list).toMatchObject(atItsEnd)
    expect(footInside(await footAtRest(page))).toBe(true)
    expect(errors).toEqual([])
  })
}
