import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { WEB_IN_A_FOLDER, WEB_WITH_FILES, WEB_WORDS } from '../src/ui/agent/webWords.ts'
import { openApp, sideTab } from './helpers.ts'

/*
 * Files added to a message of the chat: "Add files to the message" in the chat's menu and in the list of
 * commands opens the browser's file chooser; each chosen file that the server finds in the chat's folder waits
 * above the message box as a chip, and Enter sends the message with their paths. Tried with a real pointer and
 * real keys on the development server. No Superglass server and no program is started: the server's answers
 * are stood in for here, with a list of agents that says "folders" and "files", a table of where files lie, and
 * what every posted turn held kept beside its message. The chooser is the browser's: a case takes it as it
 * opens and hands it files made in memory, which the page never reads.
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }
const AGENT = { id: 'stand-in', name: 'Stand-in agent', web: true }
const FOLDER = '~/code/shop'
const ROW = 'Add files to the message…'
const FIELD = 'Folder the agent works in'
const BOX = '[data-agent-message]'
const CHIP = '[data-agent-file]'
const SAID_ABOVE = '.agent__files-said .k-status__text'
const SWITCH = 'button.chrome-status__shell'
const SHELLS = ['classic', 'simple'] as const
/** How many files a message takes (src/api/chatFiles.ts, whose module a browser file cannot load). */
const FILES_A_MESSAGE = 8

/** What a posted turn held. */
interface Posted {
  message: string
  folder?: string
  files?: string[]
  web?: string
}

interface StandIn {
  /** Every turn that was posted, in the order they came. */
  posted: Posted[]
  /** Where a file lies under the folder, by its name; a name that is not here is not in the folder. */
  places: Record<string, string>
  /** Every search that was asked for: the names, in the order asked. */
  searches: string[][]
}

/** Stands in for a Superglass server on every address under /api: a workspace that takes the diagram, the agent's chat, and the search for files. */
async function standInServer(page: Page): Promise<StandIn> {
  const diagrams = new Map<string, { document: unknown; revision: number }>()
  const chats = new Map<string, { chatId: string; diagram: string; turns: { turn: number; message: string }[] }>()
  const server: StandIn = { posted: [], places: {}, searches: [] }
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
      const { message, diagram, folder, files, web } = route.request().postDataJSON() as Posted & { diagram: string }
      server.posted.push({ message, ...(folder === undefined ? {} : { folder }), ...(files === undefined ? {} : { files }), ...(web === undefined ? {} : { web }) })
      const kept = chat ?? { chatId, diagram, turns: [] }
      kept.turns.push({ turn: kept.turns.length + 1, message })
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
    const turns = chat.turns.map(({ turn, message }) => ({ turn, message, items: [{ type: 'text', text: answerTo(message) }], done: true, ok: true, harness: AGENT.id, harnessName: AGENT.name }))
    return route.fulfill({ json: { chatId, diagram: chat.diagram, harness: AGENT.id, running: null, turns, remembers: AGENT.id } })
  }

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/agent/harnesses') return route.fulfill({ json: { default: AGENT.id, harnesses: [{ ...AGENT, installed: true, inFolder: true }], keepsChats: true, folders: true, files: true } })
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: [], most: 200, folder: '/work/.chats' } })
      if (pathname === '/api/agent/file-places' && method === 'POST') {
        const { files } = route.request().postDataJSON() as { files: { name: string }[] }
        server.searches.push(files.map((file) => file.name))
        return route.fulfill({ json: { files: files.map(({ name }) => (name in server.places ? { place: server.places[name] } : { place: null, look: 'whole' })) } })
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
async function openChat(page: Page, shell: (typeof SHELLS)[number] = 'classic', folder: string | null = FOLDER): Promise<{ server: StandIn; errors: string[] }> {
  const server = await standInServer(page)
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
    await expect(page.getByRole('button', { name: 'Remove index.html' })).toBeFocused()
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

test('by the pointer: the row of the chat menu opens the chooser; a file that is not in the folder gets no chip and one sentence, which "Put away" takes off', async ({ page }) => {
  const { server, errors } = await openChat(page)
  server.places = { 'notes.md': 'docs/notes.md' }

  await choose(page, () => addFilesByTheMenu(page), ['notes.md', 'elsewhere.pdf'])
  await expect(chipNames(page)).toHaveText(['notes.md'])
  await expect(page.locator(SAID_ABOVE)).toHaveText('"elsewhere.pdf" is not in the folder of this chat. Choose the folder it is in, then add it again.')
  await page.locator('.agent__files').getByRole('button', { name: 'Put away' }).click()
  await expect(page.locator(SAID_ABOVE)).toHaveCount(0)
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
  await page.getByRole('button', { name: 'Remove file-8.md' }).focus()
  await expect(page.getByRole('button', { name: 'Remove file-8.md' })).toBeInViewport({ ratio: 1 })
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
  await page.getByRole('button', { name: 'Remove notes.md' }).click()
  await expect(cost).toHaveText(WEB_IN_A_FOLDER.web)

  await choose(page, () => addFilesByTheMenu(page), ['notes.md'])
  await messageBox(page).click()
  await page.keyboard.type('Draw these notes')
  await page.keyboard.press('Enter')
  await expect.poll(() => server.posted).toEqual([{ message: 'Draw these notes', folder: FOLDER, files: [`${FOLDER}/notes.md`], web: 'links' }])
  await expect(cost).toHaveText(WEB_IN_A_FOLDER.web)
  expect(errors).toEqual([])
})
