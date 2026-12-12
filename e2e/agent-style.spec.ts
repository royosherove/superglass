import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MOST_STYLE, OWN_STYLE, STYLE_CHANGED } from '../src/api/agentStyle.ts'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, PUT_BACK, PUT_BACK_OWN, STYLE_GUIDE_ROW, STYLE_IS_BACK, WAS_PUT_BACK } from '../src/ui/settings/agentStyleWords.ts'
import { openApp, toSettingsTab, viewAtRest } from './helpers.ts'
import { answerTo, standInServer } from './voice/standIn.ts'
import type { StandIn } from './voice/standIn.ts'

/*
 * THE AGENT's STYLE GUIDE IS SET IN SETTINGS: the instructions the agent starts with (its system prompt) can be
 * changed in the Settings dialog and as a file on disk. Settings has a part "Agent's style guide": a field of
 * several lines with the text the server holds, kept when the field is left, and its own way back to the app's
 * text; the chat's menu leads to it. Nothing of it is always shown. And where the agent changed it because the
 * person's message asked for it (a person can tell the agent to change its own instructions),
 * the chat says the deed in a line with "Put back" beside it: one press, and it is what it was before that turn.
 *
 * In the classic UI and in the simple UI at 1280 x 720, by real keys and presses. The server is the voice
 * files' stand-in (./voice/standIn.ts) with one address more, the style guide's, which keeps what the page
 * sends as the real one keeps a file: no agent is asked anything. What the real server does with the file, and
 * when it lets the agent's tool change it, is held by server/agent/style.test.ts and mcp/style.test.ts.
 */

const SWITCH = 'button.chrome-status__shell'
const PART = `section[data-settings-part="${AGENT_STYLE_PART_ID}"]`
const FILE = '/work/agent-style.md'
const SHELLS = ['classic', 'simple'] as const
type Shell = (typeof SHELLS)[number]

/** The app's voice: a pop-up in the classic UI, the place line's own words in the simple UI. */
const VOICE = '.chrome-toast, [data-testid="lean-said"] .lean-said__words'

/**
 * The style guide's address as the server keeps it: the text of the person's file (null: no file), every body
 * the page sent, and what the file held before the agent's tool changed it in a turn, for "Put back".
 */
interface StyleServer {
  text: string | null
  sent: unknown[]
  was: string | null
}

async function styleServer(page: Page): Promise<StyleServer> {
  const server: StyleServer = { text: null, sent: [], was: null }
  await page.route(
    (url) => url.pathname === '/api/agent/style',
    (route) => {
      if (route.request().method() === 'PUT') {
        const body = route.request().postDataJSON() as { text?: string | null; back?: unknown }
        server.sent.push(body)
        server.text = body.back !== undefined ? server.was : (body.text ?? null)
      }
      return route.fulfill({ json: { text: server.text ?? OWN_STYLE, own: server.text === null, most: MOST_STYLE, file: FILE } })
    },
  )
  return server
}

/** The page as the Superglass server hands it out, with the mark that a server stands behind it (as e2e/agent-opens-ready.spec.ts lays it). */
async function servedByTheServer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
}

/**
 * A chat's stream as the server sends it of turns in which the agent changed the style guide: for each message
 * sent, the deed's line, a word of the agent's and the end.
 */
async function agentChangesIt(page: Page, standIn: StandIn): Promise<void> {
  await page.route(
    (url) => /^\/api\/agent\/chats\/[^/]+\/events$/.test(url.pathname),
    (route) => {
      const chatId = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[4])
      const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: standIn.asked.length })}\n\n`]
      standIn.asked.forEach((_message, at) => {
        const turn = at + 1
        events.push(`event: activity\ndata: ${JSON.stringify({ turn, seq: 1, line: STYLE_CHANGED, kind: 'change' })}\n\n`)
        events.push(`event: text\ndata: ${JSON.stringify({ turn, seq: 2, delta: 'It is purple for every store from now on.' })}\n\n`)
        events.push(`event: done\ndata: ${JSON.stringify({ turn, seq: 3, ok: true })}\n\n`)
      })
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
}

/** The app on the example, in the interface asked for, with the stand-in server and its style guide behind it. */
async function open(page: Page, shell: Shell): Promise<{ server: StyleServer; standIn: StandIn; errors: string[] }> {
  const standIn = await standInServer(page, { list: { folders: true } })
  const server = await styleServer(page)
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'mode=2d&theme=dark')
  await viewAtRest(page)
  if (shell === 'simple') {
    await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
    await viewAtRest(page)
  }
  return { server, standIn, errors }
}

const field = (page: Page) => page.locator(PART).getByRole('textbox', { name: AGENT_STYLE_TITLE })

for (const shell of SHELLS) {
  test(`${shell} UI: Settings holds the agent's style guide; a change is kept when the field is left, and "Put back the app's own" takes it away`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(page.locator(`${PART} .settings__part-head`)).toHaveText(AGENT_STYLE_TITLE)
    // The app's own six lines, and no file made of them by looking.
    await expect(field(page)).toHaveValue(OWN_STYLE)
    await expect(page.locator(PART)).toContainText(`This is the app’s own text. Change it, and yours is kept as the file ${FILE}.`)
    await expect(page.locator(PART).getByRole('button', { name: PUT_BACK_OWN })).toHaveAttribute('aria-disabled', 'true')

    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Blue for every store.')
    expect(server.sent).toEqual([])
    await page.keyboard.press('Tab')
    await expect(page.locator(PART)).toContainText(`Yours, kept as the file ${FILE}.`)
    expect(server.sent).toEqual([{ text: 'Blue for every store.' }])

    // Closed and opened again, the field holds what the server keeps.
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Blue for every store.')

    await page.locator(PART).getByRole('button', { name: PUT_BACK_OWN }).click()
    await expect(field(page)).toHaveValue(OWN_STYLE)
    expect(server.sent).toEqual([{ text: 'Blue for every store.' }, { text: null }])
    expect(server.text).toBeNull()
    expect(errors).toEqual([])
  })

  test(`${shell} UI: the chat menu's "${STYLE_GUIDE_ROW}" opens Settings at the style guide, the keyboard in its field; Esc under a change keeps it`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await page.keyboard.press('ControlOrMeta+j')
    await page.getByRole('button', { name: 'Chat menu' }).click()
    await page.getByRole('menuitem', { name: STYLE_GUIDE_ROW }).click()
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toBeInViewport()

    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('One layer for each team.')
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await expect.poll(() => server.sent).toEqual([{ text: 'One layer for each team.' }])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: where the agent changed the style guide the chat says so with "${PUT_BACK}" beside it; one press and it is as it was`, async ({ page }) => {
    const { server, standIn, errors } = await open(page, shell)
    await agentChangesIt(page, standIn)
    await page.keyboard.press('ControlOrMeta+j')
    await page.locator('[data-agent-message]').click()
    await page.keyboard.type('Change the style guide: purple for every store.')
    // What the agent's tool does in the turn, as the real server's file would hold it: no file before, the agent's text after.
    server.was = server.text
    server.text = 'Purple for every store.'
    await page.keyboard.press('Enter')

    const deed = page.locator('[data-agent-panel] .agent__activity .k-status').filter({ hasText: STYLE_CHANGED })
    await expect(deed).toHaveCount(1)
    const back = deed.locator('[data-agent-style-back]')
    await expect(back).toHaveText(PUT_BACK)
    await back.click()
    await expect(back).toHaveText(WAS_PUT_BACK)
    await expect(back).toHaveAttribute('aria-disabled', 'true')
    await expect(page.locator(VOICE).filter({ hasText: STYLE_IS_BACK }).first()).toBeVisible()
    expect(server.sent).toEqual([{ back: { chat: expect.any(String), turn: '1' } }])
    expect(server.text).toBeNull()

    // Settings shows what the server holds now: the app's own again.
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue(OWN_STYLE)
    expect(errors).toEqual([])
  })
}

test('a question the Bottleneck card writes for a drawing that is only in this browser is named as the app\'s words when it is sent as it stands', async ({ page }) => {
  const standIn = await standInServer(page, { list: { folders: true } })
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'view=bottleneck&mode=2d&theme=dark')
  await viewAtRest(page)
  // The first door to the chat: the tab saves the drawing to the workspace as it opens, and the box comes holding the question.
  await page.locator('button[data-part="ask"]').click()
  const box = page.locator('[data-agent-panel] [data-agent-message]:not(:disabled)')
  await expect(box).not.toHaveValue('')
  const question = await box.inputValue()
  await box.press('Enter')
  await expect.poll(() => standIn.turns.length).toBe(1)
  expect(standIn.turns[0]).toMatchObject({ message: question, suggested: [question] })
  expect(errors).toEqual([])
})

test('the card\'s question deleted from the message box and brought back by the box\'s own undo is still named as the app\'s words', async ({ page }) => {
  const standIn = await standInServer(page, { list: { folders: true } })
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'view=bottleneck&mode=2d&theme=dark')
  await viewAtRest(page)
  await page.locator('button[data-part="ask"]').click()
  const box = page.locator('[data-agent-panel] [data-agent-message]:not(:disabled)')
  await expect(box).not.toHaveValue('')
  const question = await box.inputValue()
  // As someone does who clears the box and then thinks again: no letter is typed.
  await box.press('ControlOrMeta+A')
  await box.press('Backspace')
  await expect(box).toHaveValue('')
  await box.press('ControlOrMeta+Z')
  await expect(box).toHaveValue(question)
  await box.press('Enter')
  await expect.poll(() => standIn.turns.length).toBe(1)
  expect(standIn.turns[0]).toMatchObject({ message: question, suggested: [question] })
  expect(errors).toEqual([])
})

test('the card\'s question that the box\'s own undo brings back after another message went from the box is named as the app\'s words', async ({ page }) => {
  const standIn = await standInServer(page, { list: { folders: true } })
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'view=bottleneck&mode=2d&theme=dark')
  await viewAtRest(page)
  await page.locator('button[data-part="ask"]').click()
  const box = page.locator('[data-agent-panel] [data-agent-message]:not(:disabled)')
  await expect(box).not.toHaveValue('')
  const question = await box.inputValue()
  await box.press('ControlOrMeta+A')
  await box.press('Backspace')
  await box.pressSequentially('hi')
  await box.press('Enter')
  await expect(page.locator('[data-agent-panel]')).toContainText(answerTo('hi'))
  // The browser's history reaches behind the message that went: the second undo puts the deleted question back.
  await box.press('ControlOrMeta+Z')
  await box.press('ControlOrMeta+Z')
  await expect(box).toHaveValue(question)
  await box.press('Enter')
  await expect.poll(() => standIn.turns.length).toBe(2)
  expect(standIn.turns[1]).toMatchObject({ message: question, suggested: [question] })
  expect(errors).toEqual([])
})
