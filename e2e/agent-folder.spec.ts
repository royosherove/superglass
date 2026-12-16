import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { TAB_REQUEST } from '../src/api/describeRepo.ts'
import { STYLE_GUIDE_ROW } from '../src/ui/settings/agentStyleWords.ts'
import { openApp, sideTab } from './helpers.ts'

/*
 * The folder the chat's agent works in: a person names the directory on their own machine in which the agent
 * starts, so that they can ask it, for example, to document a codebase that is there. Tried with a real
 * pointer and real keys: the row "Folder" in the chat's header, the ways to its field, what a message is sent
 * with, the line of the app's own that says where the agent works, a folder the server refuses, and a server
 * that takes no folder. The browser tests run on the development server and start no Superglass server and no
 * program: the server's answers are stood in for here (as e2e/agent-chats.spec.ts does it), with a list of
 * agents that says "folders" and the "folder" of every posted turn kept beside its message. Where the agent's
 * program really stands is tried on a built app under the server's own stand-in (docs/agent.md, "The folder the
 * agent works in"; server/agent/folder.turns.test.ts).
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }
const AGENT = { id: 'stand-in', name: 'Stand-in agent' }
const SECOND = { id: 'second', name: 'Second stand-in agent' }
/** An agent that cannot answer as things stand: nobody is signed in to it. */
const SIGNED_OUT = { id: 'signed-out', name: 'Signed-out stand-in agent', signedOut: true, note: 'Not signed in yet: run "stand-in login" in a terminal, then try again.' }

const FIELD = 'Folder the agent works in'
/** An agent's own sentence on what it is given in a folder, at least as long as the longest a built-in agent has (Claude Code's, 167 letters). */
const GIVEN_IN_A_FOLDER = 'The stand-in agent is given tools that read files and none that changes one or runs a command. This is said from its documentation: nobody has tried it with a whole turn.'
const NO_SUCH_FOLDER = 'There is no folder at "~/code/shpo" on the computer this server runs on. Check the path, then send the message again.'
const NOT_HERE = 'This server starts the agent in no folder of yours: it is an older server, or one that other computers can reach.'
const note = (folder: string): string =>
  `Your next message asks to start the agent in ${folder}, if it is there and may be used. What it reads there is sent to its provider, as your messages are, and may be quoted in its answers, kept with this chat.`
const worksIn = (folder: string): string => `From this message on the agent works in ${folder}.`
const WORKS_IN_NONE = 'From this message on the agent works in no folder of yours. It is told the last part of this chat again.'

interface KeptTurn {
  turn: number
  message: string
  answer: string
}

interface KeptChat {
  chatId: string
  diagram: string
  turns: KeptTurn[]
}

/** What a posted turn held: its message, and its folder where it named one. */
interface Posted {
  message: string
  folder?: string
}

interface StandIn {
  /** Every turn that was posted, taken or refused, in the order they came. */
  posted: Posted[]
  /** While set, a posted turn is refused with this answer and no turn is made of it. */
  refusal: { status: number; code: string; error: string } | null
  /** What the server answers when it is asked for the computer's folder dialog: no dialog on this computer, until a case says otherwise. */
  dialog: { dialog: 'chosen'; folder: string } | { dialog: 'closed' } | { dialog: 'none' }
  /** How often it was asked for the dialog. */
  dialogsAsked: number
  /** While set, the list of agents says that the server tells how each turn begins, and every turn's stream begins with this word. */
  began: 'remembered' | 'told' | 'new' | null
}

const answerTo = (message: string): string => `The stand-in answers “${message}”.`

/**
 * A chat's stream as the server sends it: what it holds, then each turn's words and its end. `began`: the word
 * that leads every turn, where a case set one; the numbers of the two events after it follow it.
 */
function streamOf(chat: KeptChat | undefined, chatId: string, began: StandIn['began']): string {
  const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: chat?.turns.length ?? 0 })}\n\n`]
  for (const { turn, answer } of chat?.turns ?? []) {
    const led = began === null ? 0 : 1
    if (began !== null) events.push(`event: began\ndata: ${JSON.stringify({ turn, seq: 1, chat: began })}\n\n`)
    events.push(`event: text\ndata: ${JSON.stringify({ turn, seq: led + 1, delta: answer })}\n\n`)
    events.push(`event: done\ndata: ${JSON.stringify({ turn, seq: led + 2, ok: true })}\n\n`)
  }
  return events.join('')
}

/**
 * Stands in for a Superglass server on every address under /api: a workspace that takes the diagram the page saves
 * into it, and the agent's chat. `folders`: its list of agents says that it starts the agent in a folder a turn
 * names. `agents`: the agents it lists, the first the default.
 */
async function standInServer(page: Page, { folders = true, agents = [AGENT] }: { folders?: boolean; agents?: { id: string; name: string; folderNote?: string; signedOut?: boolean; note?: string }[] } = {}): Promise<StandIn> {
  const diagrams = new Map<string, { document: unknown; revision: number }>()
  const chats = new Map<string, KeptChat>()
  const server: StandIn = { posted: [], refusal: null, dialog: { dialog: 'none' }, dialogsAsked: 0, began: null }

  const diagramAsked = (route: Route, id: string, rest: string): Promise<void> | void => {
    const held = diagrams.get(id)
    const method = route.request().method()
    if (!held) return route.fulfill({ status: 404, json: { error: `There is no diagram called "${id}" in the workspace.` } })
    // The diagram's own stream says nothing in these tests: it stays open, as a quiet server's does.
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
      const { message, diagram, folder } = route.request().postDataJSON() as { message: string; diagram: string; folder?: string }
      server.posted.push(folder === undefined ? { message } : { message, folder })
      if (server.refusal) return route.fulfill({ status: server.refusal.status, json: { error: server.refusal.error, code: server.refusal.code } })
      const kept = chat ?? { chatId, diagram, turns: [] }
      kept.turns.push({ turn: kept.turns.length + 1, message, answer: answerTo(message) })
      chats.set(chatId, kept)
      return route.fulfill({ status: 202, json: { chatId, turn: kept.turns.length } })
    }
    if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: streamOf(chat, chatId, server.began) })
    if (rest === '/turn' && method === 'DELETE') return route.fulfill({ json: { chatId, turn: null, stopped: false } })
    if (rest === '' && method === 'DELETE') return route.fulfill({ json: { chatId, deleted: chats.delete(chatId) } })
    if (rest !== '' || method !== 'GET' || !chat) return route.fulfill({ status: 404, json: { error: 'The server knows no such chat.' } })
    const turns = chat.turns.map(({ turn, message, answer }) => ({ turn, message, items: [{ type: 'text', text: answer }], done: true, ok: true, harness: AGENT.id, harnessName: AGENT.name }))
    return route.fulfill({ json: { chatId, diagram: chat.diagram, harness: AGENT.id, running: null, turns, remembers: AGENT.id } })
  }

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/agent/harnesses') {
        return route.fulfill({ json: { default: agents[0].id, harnesses: agents.map((agent) => ({ ...agent, installed: true })), keepsChats: true, ...(folders ? { folders: true } : {}), ...(server.began === null ? {} : { began: true }) } })
      }
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: [], most: 200, folder: '/work/.chats' } })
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

/** The conversation in the Agent tab, in the order it is read: each line of the app's own, and each question with how it stands. */
const conversation = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-agent-app-line], [data-agent-turn]')].map((one) =>
      one.hasAttribute('data-agent-app-line') ? `the app: ${(one.textContent ?? '').replace(/^The app: /, '')}` : `${one.getAttribute('data-agent-turn')}: ${one.querySelector('.agent__said-text')?.textContent ?? ''}`,
    ),
  )

const field = (page: Page) => page.getByRole('textbox', { name: FIELD })
const messageBox = (page: Page) => page.locator('[data-agent-message]')
const header = (page: Page) => page.locator('[data-agent-panel] .agent__head')
const toast = (page: Page, text: string) => page.locator('.chrome-toast__text', { hasText: text })

/** Types a question into the message box, sends it with Enter and waits until the conversation holds it as `status`. */
async function ask(page: Page, question: string, status = 'done'): Promise<void> {
  await messageBox(page).click()
  await page.keyboard.type(question)
  await page.keyboard.press('Enter')
  // The stand-in's stream ends with each answer, and the browser comes back to it in its own time.
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe(`${status}: ${question}`)
}

/**
 * The example in the workspace, with the chat ready for a question: saved as the Agent tab opens, or by the tab's
 * own button where the case's server takes no folder (it does not say that it answers this computer alone, and
 * nothing is saved there by itself).
 */
async function openChatOnWorkspaceDiagram(page: Page, savedByItself = true): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await sideTab(page, 'Agent').click()
  if (!savedByItself) await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  await expect(messageBox(page)).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe(DIAGRAM.id)
  return errors
}

/** Opens the list of commands, types the words and presses Enter on what leads. */
async function runByWords(page: Page, words: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(words)
  await expect(page.locator('.palette__row[aria-selected="true"]')).toContainText('Agent: choose the folder')
  await page.keyboard.press('Enter')
}

/** Writes a folder into the field and hands it over with Enter: the keyboard is then in the message box. */
async function setFolder(page: Page, folder: string): Promise<void> {
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  if (folder === '') await page.keyboard.press('Delete')
  else await page.keyboard.type(folder)
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
}

test('by the keyboard alone: "choose folder" goes to the field, the folder travels with the message, and the conversation says where the agent works, and says it again above the next message after a reload', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)

  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await expect(field(page)).not.toHaveAttribute('placeholder')
  await expect(field(page)).toHaveValue('')

  await page.keyboard.type('~/code/shop')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await expect(field(page)).toHaveValue('~/code/shop')
  // What leaves the computer is said before the first message, and nothing is said of the folder in the conversation yet.
  await expect(page.locator('[data-agent-folder-note] .agent__sr')).toHaveText(note('~/code/shop'))
  await expect(page.locator('[data-agent-app-line]')).toHaveCount(0)

  await page.keyboard.type('Document this codebase')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe('done: Document this codebase')
  expect(server.posted).toEqual([{ message: 'Document this codebase', folder: '~/code/shop' }])
  // The line of the app's own stands above the question the server took with the folder.
  expect(await conversation(page)).toEqual([`the app: ${worksIn('~/code/shop')}`, 'done: Document this codebase'])

  // The next day: the field holds the diagram's folder.
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await sideTab(page, 'Agent').click()
  await expect(field(page)).toHaveValue('~/code/shop')
  // The chat came back with its question and without the line: the next message says again where the agent works.
  await expect.poll(() => conversation(page), { timeout: 20_000 }).toEqual(['done: Document this codebase'])
  await runByWords(page, 'choose folder')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await page.keyboard.type('And the tests?')
  await page.keyboard.press('Enter')
  await expect.poll(() => conversation(page), { timeout: 20_000 }).toEqual(['done: Document this codebase', `the app: ${worksIn('~/code/shop')}`, 'done: And the tests?'])
  expect(server.posted[1]).toEqual({ message: 'And the tests?', folder: '~/code/shop' })
  expect(errors).toEqual([])
})

test('after a reload a message in another folder: the line says the folder and that the agent is told the last part of the chat again', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await setFolder(page, '~/code/shop')
  await ask(page, 'Document this codebase')
  expect(await conversation(page)).toEqual([`the app: ${worksIn('~/code/shop')}`, 'done: Document this codebase'])

  // The page is loaded again, on a server that says how each turn begins: the agent is told the chat again.
  server.began = 'told'
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await sideTab(page, 'Agent').click()
  await expect.poll(() => conversation(page), { timeout: 20_000 }).toEqual(['done: Document this codebase'])
  await setFolder(page, '~/code/other')
  await ask(page, 'And the tests?')
  // One line above the second question, with both sentences.
  await expect
    .poll(() => conversation(page), { timeout: 20_000 })
    .toEqual(['done: Document this codebase', `the app: ${worksIn('~/code/other')} It is told the last part of this chat again.`, 'done: And the tests?'])
  expect(server.posted[1]).toEqual({ message: 'And the tests?', folder: '~/code/other' })
  expect(errors).toEqual([])
})

test('a folder the server refuses: its sentence stands under the message with "Try again", no line of the app\'s is written, and "Try again" sends what the field holds now', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await setFolder(page, '~/code/shpo')
  server.refusal = { status: 422, code: 'folder-not-found', error: NO_SUCH_FOLDER }
  await ask(page, 'Document this codebase', 'failed')

  const refused = page.locator('[data-agent-turn="failed"]')
  await expect(refused).toContainText(NO_SUCH_FOLDER)
  await expect(refused.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(page.locator('[data-agent-app-line]')).toHaveCount(0)

  // The field corrected; "Try again" sends the message with what the header shows now.
  server.refusal = null
  await setFolder(page, '~/code/shop')
  await refused.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe('done: Document this codebase')
  expect(server.posted).toEqual([
    { message: 'Document this codebase', folder: '~/code/shpo' },
    { message: 'Document this codebase', folder: '~/code/shop' },
  ])
  expect(await conversation(page)).toEqual(['failed: Document this codebase', `the app: ${worksIn('~/code/shop')}`, 'done: Document this codebase'])
  expect(errors).toEqual([])
})

/** Presses the pointer on the middle of something, says how high the header is while it is down, and lets it go there. */
async function clickSayingTheHeader(page: Page, on: ReturnType<Page['locator']>): Promise<number> {
  const box = await on.boundingBox()
  if (!box) throw new Error('What was to be pressed is not on the page.')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  const pressed = await header(page).evaluate((head) => head.getBoundingClientRect().height)
  await page.mouse.up()
  return pressed
}

test('after a refusal the field is corrected and "Try again" is clicked straight away: the one click sends the message with the new folder, and the header is as high while the pointer is down as before the press', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await setFolder(page, '~/code/shpo')
  server.refusal = { status: 422, code: 'folder-not-found', error: NO_SUCH_FOLDER }
  await ask(page, 'Document this codebase', 'failed')
  server.refusal = null

  // The field corrected, with the keyboard still in it: the press on "Try again" is what hands the text over.
  await field(page).click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('~/code/shop')
  await expect(field(page)).toBeFocused()
  const before = await header(page).evaluate((head) => head.getBoundingClientRect().height)
  const pressed = await clickSayingTheHeader(page, page.locator('[data-agent-turn="failed"]').getByRole('button', { name: 'Try again' }))

  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe('done: Document this codebase')
  expect(server.posted).toEqual([
    { message: 'Document this codebase', folder: '~/code/shpo' },
    { message: 'Document this codebase', folder: '~/code/shop' },
  ])
  expect(pressed).toBe(before)
  expect(errors).toEqual([])
})

test('in the empty chat a thing to ask is clicked straight after the field was written in: the one click puts it in the message box, and the note of the folder comes when the pointer is let go', async ({ page }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await field(page).click()
  await page.keyboard.type('~/code/shop')
  await expect(page.locator('[data-agent-folder-note]')).toHaveCount(0)
  const idea = page.locator('[data-agent-panel] .agent__idea, [data-agent-panel] [data-agent-ask]').first()
  const words = (await idea.textContent()) ?? ''
  const before = await header(page).evaluate((head) => head.getBoundingClientRect().height)
  const pressed = await clickSayingTheHeader(page, idea)

  await expect(messageBox(page)).toHaveValue(words)
  await expect(page.locator('[data-agent-folder-note] .agent__sr')).toHaveText(note('~/code/shop'))
  expect(words).not.toBe('')
  expect(pressed).toBe(before)
  expect(errors).toEqual([])
})

test('the field emptied: the next message names no folder, and the conversation says that the agent works in none', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await setFolder(page, '~/code/shop')
  await ask(page, 'Document this codebase')

  await setFolder(page, '')
  await expect(field(page)).toHaveValue('')
  await expect(page.locator('[data-agent-folder-note]')).toHaveCount(0)
  await ask(page, 'And the diagram alone?')
  expect(server.posted).toEqual([{ message: 'Document this codebase', folder: '~/code/shop' }, { message: 'And the diagram alone?' }])
  expect(await conversation(page)).toEqual([`the app: ${worksIn('~/code/shop')}`, 'done: Document this codebase', `the app: ${WORKS_IN_NONE}`, 'done: And the diagram alone?'])
  expect(errors).toEqual([])
})

/** How much of what a selector finds last is in view in the Agent tab: between the header's foot and the foot's top, and not under anything. */
const inView = (page: Page, selector: string) =>
  page.evaluate((found) => {
    const panel = document.querySelector('[data-agent-panel]')
    const el = [...(panel?.querySelectorAll<HTMLElement>(found) ?? [])].at(-1)
    const head = panel?.querySelector('.agent__head')?.getBoundingClientRect()
    const foot = panel?.querySelector('.agent__foot')?.getBoundingClientRect()
    if (!el || !head || !foot) return null
    const box = el.getBoundingClientRect()
    const shown = Math.max(0, Math.min(box.bottom, foot.top) - Math.max(box.top, head.bottom))
    const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return { whole: box.height > 0 && Math.abs(shown - box.height) < 0.5, uncovered: at !== null && (el.contains(at) || at.contains(el)) }
  }, selector)
const IN_VIEW = { whole: true, uncovered: true }

/** How many px of what a selector finds last stand above the conversation's top, behind the header: a scroll up brings them back. */
const hiddenAbove = (page: Page, selector: string) =>
  page.evaluate((found) => {
    const panel = document.querySelector('[data-agent-panel]')
    const el = [...(panel?.querySelectorAll<HTMLElement>(found) ?? [])].at(-1)
    const head = panel?.querySelector('.agent__head')?.getBoundingClientRect()
    if (!el || !head) return null
    const box = el.getBoundingClientRect()
    return Math.min(box.height, Math.max(0, head.bottom - box.top))
  }, selector)

/**
 * The row of the open diagrams' tabs. At 1280 x 720 with the side panel at its narrowest the chat is lower by it,
 * and the conversation, 155 px high there, lacks no more than this of what it held whole without the row.
 */
const TABS_ROW = 30

test('after a refusal the field is corrected by keys alone, at 1280 x 720 with the side panel at its narrowest: no note comes, the refusal and "Try again" stay in view, and one click where it stands sends with the new folder', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  expect((await page.locator('[data-agent-panel]').boundingBox())!.width).toBeLessThanOrEqual(296)
  const folderNote = page.locator('[data-agent-folder-note]')
  const row = page.locator('[data-agent-setting="folder"]')
  const refusal = '[data-agent-turn="failed"] .agent__end'
  const tryAgain = `${refusal} button`
  await setFolder(page, '~/code/shpo')
  server.refusal = { status: 422, code: 'folder-not-found', error: NO_SUCH_FOLDER }
  await ask(page, 'Document this codebase', 'failed')
  server.refusal = null
  // What a resting pointer is told on the row says nothing of starting for the text the server refused.
  await expect(row).toHaveAttribute('title', '~/code/shpo. The server did not take your last message with this folder: its sentence under the message says why. Nothing is started in it until a message is taken.')
  const high = await header(page).evaluate((head) => head.getBoundingClientRect().height)

  /**
   * With the corrected text handed over: no note, the header as high as before, the refusal and its button whole in
   * view, and no "Jump to latest". The turn ends in view: of its first line, the person's own words, no more is
   * above the conversation's top than the row of the diagrams' tabs took.
   */
  const refusalKeepsItsRoom = async (corrected: string): Promise<void> => {
    await expect(row).toHaveAttribute('title', `${corrected}. With your next message the agent is started in this folder, if it is there, and may read the files in it. What it reads is sent to its provider.`)
    await expect(folderNote).toHaveCount(0)
    expect(await header(page).evaluate((head) => head.getBoundingClientRect().height)).toBe(high)
    expect(await inView(page, refusal)).toEqual(IN_VIEW)
    expect(await inView(page, tryAgain)).toEqual(IN_VIEW)
    expect(await hiddenAbove(page, '[data-agent-turn="failed"]')).toBeLessThanOrEqual(TABS_ROW)
    await expect(page.getByRole('button', { name: 'Jump to latest' })).toHaveCount(0)
  }

  // The list of commands, the path, Enter: the keyboard is in the message box.
  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('~/code/shap')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await refusalKeepsItsRoom('~/code/shap')

  // Corrected once more, and the field left by Tab.
  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('~/code/shop')
  await page.keyboard.press('Tab')
  await expect(field(page)).not.toBeFocused()
  await refusalKeepsItsRoom('~/code/shop')

  // One click on "Try again" where it stands sends the message with what the field holds now; the server takes
  // it, the app's own line says where the agent works, and no note comes after it either.
  const pressed = await clickSayingTheHeader(page, page.locator(tryAgain))
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe('done: Document this codebase')
  expect(server.posted).toEqual([
    { message: 'Document this codebase', folder: '~/code/shpo' },
    { message: 'Document this codebase', folder: '~/code/shop' },
  ])
  expect(await conversation(page)).toEqual(['failed: Document this codebase', `the app: ${worksIn('~/code/shop')}`, 'done: Document this codebase'])
  await expect(folderNote).toHaveCount(0)
  expect(pressed).toBe(high)
  expect(errors).toEqual([])
})

test('the note never stands over the conversation: at 1280 x 720 with the panel at its narrowest the first message with a folder and its answer are in view under the app\'s line, and so is a refusal with "Try again"', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  expect((await page.locator('[data-agent-panel]').boundingBox())!.width).toBeLessThanOrEqual(296)
  const folderNote = page.locator('[data-agent-folder-note]')

  // A folder set: the note is in the header, and the empty chat begins under it.
  await setFolder(page, '~/code/shop')
  await expect(folderNote.locator('.agent__sr')).toHaveText(note('~/code/shop'))
  const head = (await header(page).boundingBox())!
  const noteBox = (await folderNote.boundingBox())!
  expect(noteBox.y + noteBox.height).toBeLessThanOrEqual(head.y + head.height)
  expect((await page.locator('[data-agent-panel] .agent__start').boundingBox())!.y).toBeGreaterThanOrEqual(head.y + head.height - 0.5)

  // The first message with the folder: the server takes it, the note goes by itself, and the question and the
  // answer are whole in view. The line of the app's own stands over them: of it no more is above the
  // conversation's top than the row of the diagrams' tabs took.
  await ask(page, 'Read it')
  await expect(folderNote).toHaveCount(0)
  expect(await conversation(page)).toEqual([`the app: ${worksIn('~/code/shop')}`, 'done: Read it'])
  expect(await inView(page, '.agent__said-text')).toEqual(IN_VIEW)
  expect(await inView(page, '.agent__answer')).toEqual(IN_VIEW)
  expect(await hiddenAbove(page, '[data-agent-app-line]')).toBeLessThanOrEqual(TABS_ROW)

  // It comes again with another folder. That one the server refuses: its sentence and "Try again" are in view,
  // and the note says nothing of starting any more.
  await setFolder(page, '~/code/shpo')
  await expect(folderNote.locator('.agent__sr')).toHaveText(note('~/code/shpo'))
  server.refusal = { status: 422, code: 'folder-not-found', error: NO_SUCH_FOLDER }
  await ask(page, 'And this one?', 'failed')
  await expect(folderNote).toHaveCount(0)
  expect(await inView(page, '[data-agent-turn="failed"] .agent__end')).toEqual(IN_VIEW)
  expect(await hiddenAbove(page, '[data-agent-turn="failed"]')).toBeLessThanOrEqual(TABS_ROW)
  await expect(page.locator('[data-agent-turn="failed"]').getByRole('button', { name: 'Try again' })).toBeInViewport({ ratio: 1 })

  // A long path: the app's own line says it cut in its middle, and whole to a resting pointer and a screen reader.
  server.refusal = null
  const long = '/home/ada/checkouts/customers/northwind/services/billing-and-invoices'
  await setFolder(page, long)
  await ask(page, 'Go on')
  const line = page.locator('[data-agent-app-line]').last()
  const whole = `${worksIn(long)} It is told the last part of this chat again.`
  await expect(line).toHaveAttribute('title', whole)
  await expect(line.locator('[aria-hidden="true"]')).toHaveText('From this message on the agent works in /home/ada/checkouts/…illing-and-invoices. It is told the last part of this chat again.')
  await expect(line.locator('.agent__sr').last()).toHaveText(whole)
  expect(errors).toEqual([])
})

test('Enter in the field hands the folder over and leaves no line break in the message box: it holds nothing and is as high as before, after four folders too', async ({ page }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await messageBox(page).click()
  const before = (await messageBox(page).boundingBox())!.height
  for (const folder of ['~/code/one', '~/code/two', '~/code/three', '~/code/four']) {
    await setFolder(page, folder)
    await expect(field(page)).toHaveValue(folder)
    await expect(messageBox(page)).toHaveValue('')
    expect((await messageBox(page).boundingBox())!.height, folder).toBe(before)
  }
  expect(errors).toEqual([])
})

test('the empty chat at 1280 x 720 with the side panel at its narrowest: where the agent can answer its sentences end it, whole in view; an agent that nobody is signed in to says so under them, whole in view once its note is put away', async ({ page }) => {
  await standInServer(page, { agents: [AGENT, SIGNED_OUT] })
  const errors = await openChatOnWorkspaceDiagram(page)
  expect((await page.locator('[data-agent-panel]').boundingBox())!.width).toBeLessThanOrEqual(296)
  const block = page.locator('[data-agent-panel] .agent__start')
  const sentences = block.locator('.agent__start-hint')
  const line = block.locator('[data-agent-who]')
  // Who answers is said by the three selects of the header: the block ends with its sentences, whole in view over
  // the foot, and the foot is whole in the window.
  await expect(page.locator('[data-agent-setting="agent"] .k-select__value')).toHaveText(AGENT.name)
  await expect(line).toHaveCount(0)
  await expect(sentences).toContainText('It reads a folder you name.')
  expect(await block.evaluate((el) => el.lastElementChild?.className)).toBe('agent__start-hint')
  expect(await block.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  expect(await inView(page, '.agent__start > :last-child')).toEqual(IN_VIEW)
  await expect(page.locator('[data-agent-panel] .agent__foot')).toBeInViewport({ ratio: 1 })

  // An agent that nobody is signed in to is chosen: its line comes under the sentences, which stand where they stood.
  const stood = await sentences.boundingBox()
  await page.locator('[data-agent-setting="agent"] [role="combobox"]').click()
  await page.locator('[role="option"] .k-menu__label', { hasText: new RegExp(`^${SIGNED_OUT.name}$`) }).click()
  await expect(line).toHaveText(`${SIGNED_OUT.name} cannot answer yet. Change the agent above.`)
  expect(await sentences.boundingBox()).toEqual(stood)
  // With that agent's note put away the block lacks at most the row's height of what its words need, and scrolls
  // by that; its last line ends above the foot.
  await page.locator('[data-agent-note]').getByRole('button', { name: 'Put away' }).click()
  await expect(page.locator('[data-agent-note]')).toHaveCount(0)
  expect(await block.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(TABS_ROW)
  expect(await inView(page, '.agent__start > :last-child')).toEqual(IN_VIEW)
  // Scrolled to its end, the block shows the end of its sentences over that line, which keeps its place.
  await block.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  const [sentencesEnd, whoBegins] = await block.evaluate((el) => [el.querySelector('.agent__start-hint')!.getBoundingClientRect().bottom, el.querySelector('.agent__start-who')!.getBoundingClientRect().top])
  expect(sentencesEnd).toBeLessThanOrEqual(whoBegins + 0.5)
  expect(await inView(page, '.agent__start > :last-child')).toEqual(IN_VIEW)
  expect(errors).toEqual([])
})

test('a path of two hundred letters, with the side panel at its narrowest: the note is whole with the path cut in its middle, the row is one line high, and with the note put away the header is as high as with the field empty', async ({ page }) => {
  // The longest note there is: the app's words, an agent's own sentence beside them, and this path.
  expect(GIVEN_IN_A_FOLDER.length).toBeGreaterThanOrEqual(167)
  await standInServer(page, { agents: [{ ...AGENT, folderNote: GIVEN_IN_A_FOLDER }] })
  const errors = await openChatOnWorkspaceDiagram(page)
  const panel = (await page.locator('[data-agent-panel]').boundingBox())!
  // The side panel starts at its narrowest.
  expect(panel.width).toBeLessThanOrEqual(296)
  const empty = (await header(page).boundingBox())!

  const long = `/Users/ada/code/${'a'.repeat(200)}`
  await setFolder(page, long)
  await expect(field(page)).toHaveValue(long)
  // The note stands in the header, whole: the path cut in its middle for the eyes, no word cut, nothing scrolling.
  const folderNote = page.locator('[data-agent-folder-note]')
  await folderNote.locator('button[aria-expanded]').click()
  await expect(folderNote).toHaveAttribute('title', `${note(long)} ${GIVEN_IN_A_FOLDER}`)
  await expect(folderNote.locator('.k-status__text [aria-hidden="true"]')).toHaveText(`${note(`${long.slice(0, 20)}…${long.slice(-19)}`)} ${GIVEN_IN_A_FOLDER}`)
  await expect(folderNote).toBeInViewport({ ratio: 1 })
  // And the foot keeps its place under it: the message box and "Send" are whole in the window, and the foot ends
  // where the panel ends, over nothing of the status bar. The header and the foot are taller than the panel
  // here, so the suggestions under the row give up the room: they scroll in what is left.
  await expect(messageBox(page)).toBeInViewport({ ratio: 1 })
  await expect(page.locator('[data-agent-panel] [data-agent-send]')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('[data-agent-panel] .agent__foot')).toBeInViewport({ ratio: 1 })
  const foot = (await page.locator('[data-agent-panel] .agent__foot').boundingBox())!
  expect(foot.y + foot.height).toBeLessThanOrEqual(panel.y + panel.height + 0.5)
  expect(await folderNote.evaluate((el) => ({ cut: el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth, inTheHeader: el.parentElement?.classList.contains('agent__head') }))).toEqual({ cut: false, inTheHeader: true })
  await expect(folderNote.getByRole('button', { name: 'Put away' })).toBeInViewport({ ratio: 1 })
  await folderNote.getByRole('button', { name: 'Put away' }).click()
  await expect(folderNote).toHaveCount(0)
  const set = (await header(page).boundingBox())!
  expect(set.height).toBe(empty.height)
  expect(set.width).toBe(empty.width)
  // One line, as high as the selects above it; the path scrolls inside the field.
  const row = (await page.locator('[data-agent-setting="folder"]').boundingBox())!
  const select = (await page.locator('[data-agent-setting="agent"]').boundingBox())!
  expect(row.height).toBe(select.height)
  await expect(page.locator('[data-agent-setting="folder"]')).toHaveAttribute(
    'title',
    `${long}. With your next message the agent is started in this folder, if it is there, and may read the files in it. What it reads is sent to its provider.`,
  )
  expect(errors).toEqual([])
})

test('from another tab: "choose folder" brings the Agent tab forward with the keyboard in the field, and says nothing of the server', async ({ page }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  // The chat was opened once and stays in the page while the Design tab shows.
  await page.getByRole('tab', { name: 'Design' }).click()
  await expect(messageBox(page)).toBeHidden()

  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await expect(sideTab(page, 'Agent')).toHaveAttribute('aria-selected', 'true')
  await expect(toast(page, NOT_HERE)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('two tabs of one browser: a folder set in one stands in the other\'s field, and emptied there it is gone from the first, after a reload too', async ({ page, context }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  const other = await context.newPage()
  await standInServer(other)
  const otherErrors = await openChatOnWorkspaceDiagram(other)

  await page.bringToFront()
  await setFolder(page, '~/code/shop')
  await expect(field(other)).toHaveValue('~/code/shop')
  await expect(other.locator('[data-agent-folder-note]')).toHaveCount(1)

  // Emptied in the second tab: the first holds none either, and a reload brings none back.
  await other.bringToFront()
  await setFolder(other, '')
  await expect(field(page)).toHaveValue('')
  await expect(page.locator('[data-agent-folder-note]')).toHaveCount(0)
  await page.bringToFront()
  await page.reload()
  await sideTab(page, 'Agent').click()
  await expect(field(page)).toHaveValue('')
  expect(await page.evaluate(() => window.localStorage.getItem('superglass.agent.folder'))).toBeNull()
  expect([...errors, ...otherErrors]).toEqual([])
})

test('a server that takes no folder: no row and no row of the chat\'s menu, and "choose folder" says why', async ({ page }) => {
  const server = await standInServer(page, { folders: false })
  const errors = await openChatOnWorkspaceDiagram(page, false)
  await expect(header(page).locator('[data-agent-answers]')).toBeVisible()
  await expect(page.locator('[data-agent-setting="folder"]')).toHaveCount(0)
  // The header is the three selects' row, the line of what answers and the line of the diagram, as it always was.
  expect(await header(page).evaluate((head) => [...head.children].map((child) => child.className))).toEqual(['agent__who-row', 'agent__answers', 'agent__diagram'])

  await page.getByRole('button', { name: 'Chat menu' }).click()
  await expect(page.locator('[role="menuitem"] .k-menu__label')).toHaveText(['Copy the conversation', 'New chat', 'Chat history…', 'Agent, model and effort…', STYLE_GUIDE_ROW])
  await page.keyboard.press('Escape')

  await runByWords(page, 'choose folder')
  await expect(toast(page, NOT_HERE)).toBeVisible()
  await expect(messageBox(page)).toBeFocused()
  await ask(page, 'Explain this diagram')
  expect(server.posted).toEqual([{ message: 'Explain this diagram' }])
  expect(errors).toEqual([])
})

test('choosing moves nothing: with a folder set and with none, the conversation stands where it stood when another agent is chosen', async ({ page }) => {
  await standInServer(page, { agents: [AGENT, SECOND] })
  const errors = await openChatOnWorkspaceDiagram(page)
  await ask(page, 'Explain this diagram')
  const log = page.locator('[data-agent-panel] .agent__log')
  // The conversation's top, the header and the row. (The message box is higher while it has the keyboard: it is not held here.)
  const places = async () => ({ top: (await log.boundingBox())?.y, header: await header(page).boundingBox(), row: await page.locator('[data-agent-setting="folder"]').boundingBox() })

  const choose = async (name: string): Promise<void> => {
    await page.locator('[data-agent-setting="agent"] [role="combobox"]').click()
    await page.locator('[role="option"] .k-menu__label', { hasText: new RegExp(`^${name}$`) }).click()
    await expect(header(page).locator('[data-agent-answers]')).toHaveText(new RegExp(`${name}, as it is set up$`))
  }

  // With no folder.
  const none = await places()
  await choose(SECOND.name)
  expect(await places()).toEqual(none)
  await choose(AGENT.name)
  expect(await places()).toEqual(none)

  // With a folder, the note put away: the same places as with none, and they stay through a choice.
  await setFolder(page, '~/code/shop')
  await page.locator('[data-agent-folder-note] button[aria-expanded]').click()
  await page.locator('[data-agent-folder-note]').getByRole('button', { name: 'Put away' }).click()
  await expect(page.locator('[data-agent-folder-note]')).toHaveCount(0)
  expect(await places()).toEqual(none)
  await choose(SECOND.name)
  expect(await places()).toEqual(none)

  // The chat's menu has its fifth row here, and it goes to the field.
  await page.getByRole('button', { name: 'Chat menu' }).click()
  await page.getByRole('menuitem', { name: 'Folder the agent works in…' }).click()
  await expect(field(page)).toBeFocused()
  expect(await field(page).evaluate((input: HTMLInputElement) => [input.selectionStart, input.selectionEnd])).toEqual([0, '~/code/shop'.length])
  expect(errors).toEqual([])
})

/** The rows of the list of recent folders that hangs under the field while it has the keyboard. */
const recentRows = (page: Page) => page.getByRole('listbox', { name: 'Recent folders' }).getByRole('option')

test('the folders chosen before hang under the field, the newest first: Down and Enter take one, a press takes one, and a folder the server refuses is offered no more', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  for (const folder of ['~/code/shop', '/Volumes/work/flow', '~/code/shpo']) await setFolder(page, folder)

  // By the keyboard alone: the command goes to the field, and the folders chosen before are there, but the one that is set.
  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await expect(recentRows(page)).toHaveText(['/Volumes/work/flow', '~/code/shop'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(recentRows(page).nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await expect(field(page)).toHaveValue('~/code/shop')
  await expect(recentRows(page)).toHaveCount(0)
  await ask(page, 'Document this codebase')
  expect(server.posted.at(-1)).toEqual({ message: 'Document this codebase', folder: '~/code/shop' })

  // With the pointer: the list hangs under the row, inside its width, and pushes nothing; a press on a row takes it.
  const high = (await header(page).boundingBox())?.height
  await field(page).click()
  await expect(recentRows(page)).toHaveText(['~/code/shpo', '/Volumes/work/flow'])
  expect((await header(page).boundingBox())?.height).toBe(high)
  const row = await page.locator('[data-agent-setting="folder"]').boundingBox()
  const list = await page.locator('[data-agent-recent-folders]').boundingBox()
  if (!row || !list) throw new Error('The row of the folder, or the list under it, is not drawn.')
  expect(list.y).toBeGreaterThanOrEqual(row.y + row.height)
  expect(list.x + list.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
  await recentRows(page).first().click()
  await expect(messageBox(page)).toBeFocused()
  await expect(field(page)).toHaveValue('~/code/shpo')

  // The server refuses that folder, as it always did: it is offered no more.
  server.refusal = { status: 422, code: 'folder-not-found', error: NO_SUCH_FOLDER }
  await ask(page, 'And its tests', 'failed')
  await field(page).click()
  await expect(recentRows(page)).toHaveText(['~/code/shop', '/Volumes/work/flow'])

  // What is typed narrows the rows, Esc puts them away with the keyboard left in the field, and Enter hands a typed path over as it always did.
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('/vol')
  await expect(recentRows(page)).toHaveText(['/Volumes/work/flow'])
  await page.keyboard.press('Escape')
  await expect(recentRows(page)).toHaveCount(0)
  await expect(field(page)).toBeFocused()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('~/code/new')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await expect(field(page)).toHaveValue('~/code/new')
  expect(errors).toEqual([])
})

test('in the simple UI the same list hangs under the same field: "choose folder", Down and Enter take the folder chosen before', async ({ page }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  for (const folder of ['~/code/shop', '/Volumes/work/flow']) await setFolder(page, folder)
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)

  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await expect(recentRows(page)).toHaveText(['~/code/shop'])
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(messageBox(page)).toBeFocused()
  await expect(field(page)).toHaveValue('~/code/shop')
  expect(errors).toEqual([])
})

/** The folder button beside the field. */
const chooseButton = (page: Page) => page.getByRole('button', { name: 'Choose a folder…' })

/** The folder button stands in the row at the field's right and is as high as the field: the row is one line high with it. */
async function theButtonStandsBesideTheField(page: Page): Promise<void> {
  const row = await page.locator('[data-agent-setting="folder"]').boundingBox()
  const input = await page.locator('[data-agent-setting="folder"] .k-input').boundingBox()
  const button = await chooseButton(page).boundingBox()
  if (!row || !input || !button) throw new Error('The row of the folder, its field or its button is not drawn.')
  expect(button.x).toBeGreaterThanOrEqual(input.x + input.width)
  expect(button.x + button.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
  expect(button.height).toBe(input.height)
  expect(row.height).toBe(input.height)
}

const NO_DIALOG = "This computer has no folder dialog that Superglass can open. Type or paste the folder's whole path, or take one chosen before."
/** The app's voice saying a sentence: a pop-up in the classic UI, the place line's own words in the simple UI. */
const said = (page: Page, words: string) => page.locator('.chrome-toast, [data-testid="lean-said"] .lean-said__words').filter({ hasText: words })

test('the folder button opens the computer\'s own folder dialog through the server: the folder chosen there stands in the field, goes with the next message and is offered again, and a dialog that is closed changes nothing', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await theButtonStandsBesideTheField(page)

  server.dialog = { dialog: 'chosen', folder: '/Users/you/code/shop' }
  await chooseButton(page).click()
  await expect(field(page)).toHaveValue('/Users/you/code/shop')
  await expect(messageBox(page)).toBeFocused()
  expect(server.dialogsAsked).toBe(1)
  await ask(page, 'Document this codebase')
  expect(server.posted.at(-1)).toEqual({ message: 'Document this codebase', folder: '/Users/you/code/shop' })

  server.dialog = { dialog: 'closed' }
  await chooseButton(page).click()
  await expect.poll(() => server.dialogsAsked).toBe(2)
  await expect(field(page)).toHaveValue('/Users/you/code/shop')
  await expect(said(page, NO_DIALOG)).toHaveCount(0)

  await setFolder(page, '~/code/other')
  await field(page).click()
  await expect(recentRows(page)).toHaveText(['/Users/you/code/shop'])
  expect(errors).toEqual([])
})

test('on a computer with no folder dialog the button says so and puts the keyboard in the field, with the folders chosen before open under it', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  for (const folder of ['~/code/shop', '/Volumes/work/flow']) await setFolder(page, folder)

  await chooseButton(page).click()
  await expect(said(page, NO_DIALOG).first()).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(recentRows(page)).toHaveText(['~/code/shop'])
  expect(server.dialogsAsked).toBe(1)
  expect(errors).toEqual([])
})

test('in the simple UI the same folder button stands at the same field\'s right: with no dialog the app says so in its own line, and a folder chosen in the dialog stands in the field', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  for (const folder of ['~/code/shop', '/Volumes/work/flow']) await setFolder(page, folder)
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await runByWords(page, 'choose folder')
  // The command puts the keyboard in the field, which opens the list of the folders chosen before: Escape is to put that list away.
  await expect(recentRows(page)).toHaveText(['~/code/shop'])
  await page.keyboard.press('Escape')
  await expect(recentRows(page)).toHaveCount(0)
  await theButtonStandsBesideTheField(page)

  await chooseButton(page).click()
  await expect(said(page, NO_DIALOG).first()).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(recentRows(page)).toHaveText(['~/code/shop'])

  server.dialog = { dialog: 'chosen', folder: '/Users/you/code/superglass' }
  await chooseButton(page).click()
  await expect(field(page)).toHaveValue('/Users/you/code/superglass')
  await expect(messageBox(page)).toBeFocused()
  expect(errors).toEqual([])
})

test('in the simple UI a letter pressed at once after "choose folder" stands in the folder\'s field and changes nothing of the drawing', async ({ page }) => {
  await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await setFolder(page, '~/code/shop')
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  const layers = (): Promise<number> => page.evaluate(() => (window.__app.useDoc.getState().doc.layers as unknown[]).length)
  const before = await layers()

  // On the drawing the key L adds a layer. The command selects the field's text, so the letter takes its place.
  await runByWords(page, 'choose folder')
  await page.keyboard.press('l')
  await expect(field(page)).toHaveValue('l')
  await expect(field(page)).toBeFocused()
  expect(await layers()).toBe(before)
  expect(errors).toEqual([])
})

/** The button at the row's right end. */
const describeButton = (page: Page) => page.getByRole('button', { name: 'Describe repo' })

/** "Describe repo" stands in the row after the folder button, as high as the field, and the field keeps room for a path. */
async function describeRepoStandsAtTheRowsEnd(page: Page): Promise<void> {
  const row = await page.locator('[data-agent-setting="folder"]').boundingBox()
  const input = await page.locator('[data-agent-setting="folder"] .k-input').boundingBox()
  const folderButton = await chooseButton(page).boundingBox()
  const button = await describeButton(page).boundingBox()
  if (!row || !input || !folderButton || !button) throw new Error('The row of the folder, its field or one of its buttons is not drawn.')
  expect(button.x).toBeGreaterThanOrEqual(folderButton.x + folderButton.width)
  expect(button.x + button.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
  expect(button.height).toBe(input.height)
  expect(row.height).toBe(input.height)
  expect(input.width).toBeGreaterThanOrEqual(80)
}

/** Presses Enter in the message box and answers what the page posts as the turn: its message, its folder, and the words it names as the app's own. */
async function turnSentByEnter(page: Page): Promise<{ message?: string; folder?: string; suggested?: string[] }> {
  const sent = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/turns'))
  await page.keyboard.press('Enter')
  const { message, folder, suggested } = (await sent).postDataJSON() as { message?: string; folder?: string; suggested?: string[] }
  return { message, folder, suggested }
}

test('the button "Describe repo" writes the request into the message box after what was typed there and sends nothing: Enter sends it with the folder, and names the request as the app\'s words', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  expect((await page.locator('[data-agent-panel]').boundingBox())!.width).toBeLessThanOrEqual(296)
  await describeRepoStandsAtTheRowsEnd(page)
  await setFolder(page, '~/code/shop')
  await page.keyboard.type('Keep it to two layers.')

  await describeButton(page).click()
  const message = `Keep it to two layers. ${TAB_REQUEST}`
  await expect(messageBox(page)).toHaveValue(message)
  await expect(messageBox(page)).toBeFocused()
  // The folder was set: no dialog was asked for. And the press sent nothing.
  expect(server.dialogsAsked).toBe(0)
  expect(server.posted).toEqual([])

  expect(await turnSentByEnter(page)).toEqual({ message, folder: '~/code/shop', suggested: [TAB_REQUEST] })
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe(`done: ${message}`)
  expect(server.posted).toEqual([{ message, folder: '~/code/shop' }])
  expect(errors).toEqual([])
})

test('in the simple UI the same button stands in the same row: with no folder it opens the computer\'s own folder dialog, and Enter sends the request with the folder chosen there', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await runByWords(page, 'choose folder')
  await expect(field(page)).toBeFocused()
  await describeRepoStandsAtTheRowsEnd(page)

  // A dialog that is closed: no folder is set and nothing is written.
  server.dialog = { dialog: 'closed' }
  await describeButton(page).click()
  await expect.poll(() => server.dialogsAsked).toBe(1)
  await expect(field(page)).toHaveValue('')
  await expect(messageBox(page)).toHaveValue('')

  // No dialog on this computer: the app says so in its own line, the keyboard is in the field, and nothing is written.
  server.dialog = { dialog: 'none' }
  await describeButton(page).click()
  await expect(said(page, NO_DIALOG).first()).toBeVisible()
  await expect(field(page)).toBeFocused()
  await expect(messageBox(page)).toHaveValue('')

  // A folder chosen in the dialog is the diagram's folder, and the request is written for Enter to send.
  server.dialog = { dialog: 'chosen', folder: '/Users/you/code/shop' }
  await describeButton(page).click()
  await expect(field(page)).toHaveValue('/Users/you/code/shop')
  await expect(messageBox(page)).toHaveValue(TAB_REQUEST)
  await expect(messageBox(page)).toBeFocused()
  expect(server.posted).toEqual([])

  expect(await turnSentByEnter(page)).toEqual({ message: TAB_REQUEST, folder: '/Users/you/code/shop', suggested: [TAB_REQUEST] })
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toBe(`done: ${TAB_REQUEST}`)
  expect(server.posted).toEqual([{ message: TAB_REQUEST, folder: '/Users/you/code/shop' }])
  expect(errors).toEqual([])
})
