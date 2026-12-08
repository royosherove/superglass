import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'
import { openApp, sideTab } from './helpers.ts'

/*
 * The agent's chat has "New chat" and "History": a person can clear the chat or start a new one, and can go
 * back to an earlier chat with the agent. Tried here with a real pointer and real keys. The browser
 * tests run on the development server and start no Superglass server: its answers are stood in for here, with ONE
 * agent that answers every question in one sentence, and with chats that are kept for as long as a test runs (a
 * reload of the page loses none). What a real server writes into the workspace's folder, and what the real
 * stand-in agent is started with, is not tried here: that needs a built app with its server
 * behind it.
 */

const DIAGRAM = { id: 'ticket-line', name: 'Ticket to merged pull request' }
const AGENT = { id: 'stand-in', name: 'Stand-in agent' }

interface KeptTurn {
  turn: number
  message: string
  answer: string
}

interface KeptChat {
  chatId: string
  diagram: string
  turns: KeptTurn[]
  /** Counts up with every turn of any chat: the chat touched last is listed first. */
  touched: number
}

const answerTo = (message: string): string => `The stand-in answers “${message}”.`

/** A chat's stream as the server sends it: what it holds, then each turn's words and its end. */
function streamOf(chat: KeptChat | undefined, chatId: string): string {
  const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: chat?.turns.length ?? 0 })}\n\n`]
  for (const { turn, answer } of chat?.turns ?? []) {
    events.push(`event: text\ndata: ${JSON.stringify({ turn, seq: 1, delta: answer })}\n\n`)
    events.push(`event: done\ndata: ${JSON.stringify({ turn, seq: 2, ok: true })}\n\n`)
  }
  return events.join('')
}

/**
 * Stands in for a Superglass server on every address under /api: a workspace that takes the diagram the page saves
 * into it, and the agent's chat. Answers what it keeps, for a test to read: the chats, and every question asked
 * with the chat it was asked in.
 */
async function standInServer(page: Page): Promise<{ chats: Map<string, KeptChat>; asked: { chatId: string; message: string }[] }> {
  const diagrams = new Map<string, { document: unknown; revision: number }>()
  const chats = new Map<string, KeptChat>()
  const asked: { chatId: string; message: string }[] = []
  let touched = 0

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
      const { message, diagram } = route.request().postDataJSON() as { message: string; diagram: string }
      const kept = chat ?? { chatId, diagram, turns: [], touched: 0 }
      kept.turns.push({ turn: kept.turns.length + 1, message, answer: answerTo(message) })
      kept.touched = ++touched
      chats.set(chatId, kept)
      asked.push({ chatId, message })
      return route.fulfill({ status: 202, json: { chatId, turn: kept.turns.length } })
    }
    if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: streamOf(chat, chatId) })
    if (rest === '/turn' && method === 'DELETE') return route.fulfill({ json: { chatId, turn: null, stopped: false } })
    if (rest === '' && method === 'DELETE') return route.fulfill({ json: { chatId, deleted: chats.delete(chatId) } })
    if (rest !== '' || method !== 'GET' || !chat) return route.fulfill({ status: 404, json: { error: 'The server knows no such chat.' } })
    const turns = chat.turns.map(({ turn, message, answer }) => ({ turn, message, items: [{ type: 'text', text: answer }], done: true, ok: true, harness: AGENT.id, harnessName: AGENT.name }))
    return route.fulfill({ json: { chatId, diagram: chat.diagram, harness: AGENT.id, running: null, turns, remembers: AGENT.id } })
  }

  const listOfChats = () =>
    [...chats.values()]
      .sort((a, b) => b.touched - a.touched)
      .map((chat) => ({ chatId: chat.chatId, diagram: chat.diagram, diagramName: DIAGRAM.name, first: chat.turns[0].message, startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), turns: chat.turns.length, harnessName: AGENT.name, running: false }))

  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      if (pathname === '/api/health') return route.fulfill({ json: { ok: true, name: 'arch3d', api: 1 } })
      if (pathname === '/api/agent/harnesses') return route.fulfill({ json: { default: AGENT.id, harnesses: [{ ...AGENT, installed: true }], keepsChats: true } })
      if (pathname === '/api/agent/chats') return route.fulfill({ json: { chats: listOfChats(), most: 200, folder: '/work/.chats' } })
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
  return { chats, asked }
}

/** A press of the real pointer in the middle of what the selector names. */
async function press(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).first().boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

/** The conversation in the Agent tab: each question with its answer. */
const conversation = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-agent-turn]')].map((turn) => ({
      asked: turn.querySelector('.agent__said-text')?.textContent ?? '',
      status: turn.getAttribute('data-agent-turn'),
      answered: (turn.querySelector('.agent__answer')?.textContent ?? '').includes('The stand-in answers'),
    })),
  )

const messages = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.chrome-toast__text')].map((toast) => toast.textContent))
const appLines = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-agent-app-line]')].map((line) => (line.textContent ?? '').replace(/^The app: /, '')))
const boxHasKeyboard = (page: Page) => page.evaluate(() => document.activeElement?.matches('[data-agent-message]') === true)

/** The rows of "Chat history": each chat's first words and what stands at its row's end. */
const historyRows = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('.k-dialog [role="option"][data-chat]')].map((row) => `${row.querySelector('.chats__first')?.textContent}${row.querySelector('.chats__mark') ? ` (${row.querySelector('.chats__mark')?.textContent})` : ''}`))

/** Types a question into the message box, sends it with Enter and waits for its answer. */
async function ask(page: Page, question: string): Promise<void> {
  await page.locator('[data-agent-message]').click()
  await page.keyboard.type(question)
  await page.keyboard.press('Enter')
  // The stand-in's stream ends with each answer, and the browser comes back to it in its own time.
  await expect.poll(async () => (await conversation(page)).at(-1), { timeout: 20_000 }).toEqual({ asked: question, status: 'done', answered: true })
}

/** The example in the workspace, by the Agent tab's own button, with the chat ready for a question. */
async function openChatOnWorkspaceDiagram(page: Page): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await sideTab(page, 'Agent').click()
  await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  await expect(page.locator('[data-agent-message]')).toBeVisible()
  await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe(DIAGRAM.id)
  return errors
}

test('"New chat" clears the chat at one press, and "History" finds the chat again and goes on with it', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await ask(page, 'Which shape is the slowest?')
  const first = server.asked[0].chatId

  // ONE press on the worded button, and it asks nothing: the chat is empty, the keyboard is in the box, the app says where the chat went.
  await expect(page.locator('[data-agent-new-chat]')).toHaveText('New chat')
  await press(page, '[data-agent-new-chat]')
  await expect.poll(() => conversation(page)).toEqual([])
  await expect.poll(() => messages(page)).toContain('New chat. The last one is in History.')
  expect(await boxHasKeyboard(page)).toBe(true)
  // The chat that was left is kept: the server was asked to delete nothing.
  expect([...server.chats.keys()]).toEqual([first])

  await ask(page, 'And the cheapest?')
  expect(server.asked[1].chatId).not.toBe(first)

  // "History": the chat that was left is there with its first words; a press reads it, "Go on with this chat" is back in it.
  await expect(page.locator('[data-agent-history]')).toHaveText('History')
  await press(page, '[data-agent-history]')
  await expect(page.locator('.k-dialog__title')).toHaveText('Chat history')
  await expect.poll(() => historyRows(page)).toEqual(['And the cheapest? (open now)', 'Which shape is the slowest?'])
  await press(page, `.k-dialog [data-chat="${first}"]`)
  await expect(page.locator('[data-chats-read]')).toHaveText('You: Which shape is the slowest?The stand-in answers “Which shape is the slowest?”.')
  await press(page, '[data-chats-go-on]')
  await expect(page.locator('.k-dialog')).toHaveCount(0)
  await expect.poll(() => conversation(page)).toEqual([{ asked: 'Which shape is the slowest?', status: 'done', answered: true }])
  expect(await appLines(page)).toEqual([`You are back in this chat. ${AGENT.name} remembers it.`])
  expect(await boxHasKeyboard(page)).toBe(true)

  // The next question goes into that chat, not into a new one.
  await ask(page, 'Why is it slow?')
  expect(server.asked.at(-1)).toEqual({ chatId: first, message: 'Why is it slow?' })
  expect(server.chats.get(first)?.turns.map((turn) => turn.message)).toEqual(['Which shape is the slowest?', 'Why is it slow?'])
  expect(errors).toEqual([])
})

test('a chat is back after the page is loaded again, and History has it as the chat that is open', async ({ page }) => {
  const server = await standInServer(page)
  const errors = await openChatOnWorkspaceDiagram(page)
  await ask(page, 'What comes after review?')
  const chatId = server.asked[0].chatId

  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await sideTab(page, 'Agent').click()
  // The chat of this diagram is on the page again, question and answer, from what the server keeps.
  await expect.poll(() => conversation(page)).toEqual([{ asked: 'What comes after review?', status: 'done', answered: true }])
  await press(page, '[data-agent-history]')
  await expect.poll(() => historyRows(page)).toEqual(['What comes after review? (open now)'])
  await page.keyboard.press('Escape')
  await expect(page.locator('.k-dialog')).toHaveCount(0)

  // And it is gone on with: the next question is the same chat's second.
  await ask(page, 'And after that?')
  expect(server.asked.at(-1)).toEqual({ chatId, message: 'And after that?' })
  expect(errors).toEqual([])
})
