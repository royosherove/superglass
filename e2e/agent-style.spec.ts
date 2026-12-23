import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { MOST_STYLE, OWN_STYLE, STYLE_CHANGED } from '../src/api/agentStyle.ts'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { AGENT_STYLE_PART_ID, AGENT_STYLE_TITLE, PUT_BACK, PUT_BACK_OWN, STYLE_CHANGED_SINCE, STYLE_GUIDE_ROW, STYLE_IS_BACK, WAS_PUT_BACK } from '../src/ui/settings/agentStyleWords.ts'
import { AGENT_VOICE_TITLE } from '../src/ui/settings/agentVoiceWords.ts'
import { DONE } from '../src/ui/settings/words.ts'
import { CONNECTIONS_TITLE } from '../src/ui/settings/connectionsWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, openSettingsHeading, servedByTheServer, toSettingsTab, viewAtRest } from './helpers.ts'
import { answerTo, standInServer } from './voice/standIn.ts'
import type { StandIn } from './voice/standIn.ts'

/*
 * THE AGENT's STYLE GUIDE IS SET IN SETTINGS: the instructions the agent starts with (its system prompt) can be
 * changed in the Settings dialog and as a file on disk. Settings has a part "Agent's style guide": behind its
 * heading, a field of several lines with the text the server holds, kept when the field is left or the heading
 * closes over it, and its own way back to the app's text; the chat's menu leads to it and opens the heading.
 * Nothing of it is always shown. And where the agent changed it because the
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
 * the page sent, and what the file held before the agent's tool changed it in a turn, for "Put back". While it
 * is `down` it answers no change and keeps none; `asked` counts every change that the page asked for, answered
 * or not, and `read` every time the page asked what it holds. With a `problem` the file is one that the server
 * cannot tell whole: it tells the app's own text and names the problem, until a change takes the file's place.
 */
interface StyleServer {
  text: string | null
  problem?: 'not-text'
  sent: unknown[]
  asked: number
  read: number
  was: string | null
  down: boolean
}

async function styleServer(page: Page): Promise<StyleServer> {
  const server: StyleServer = { text: null, sent: [], asked: 0, read: 0, was: null, down: false }
  await page.route(
    (url) => url.pathname === '/api/agent/style',
    (route) => {
      if (route.request().method() === 'PUT') {
        server.asked++
        if (server.down) return route.abort()
        const body = route.request().postDataJSON() as { text?: string | null; back?: unknown }
        server.sent.push(body)
        server.text = body.back !== undefined ? server.was : (body.text ?? null)
        server.problem = undefined
      } else server.read++
      const told = server.problem ? { text: OWN_STYLE, own: true, problem: server.problem } : { text: server.text ?? OWN_STYLE, own: server.text === null }
      return route.fulfill({ json: { ...told, most: MOST_STYLE, file: FILE } })
    },
  )
  return server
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
/** The field as the page holds it, in sight or behind the closed heading. */
const inPage = (page: Page) => page.locator(`${PART} textarea`)
/** The heading's line: the button that opens and closes the part's rows. */
const heading = (page: Page) => page.locator(PART).getByRole('button', { name: AGENT_STYLE_TITLE, exact: true })
const nothingScrolls = (page: Page): Promise<boolean> => page.locator('.k-dialog.settings [role="tabpanel"]:visible').evaluate((panel) => panel.scrollHeight <= panel.clientHeight)
/** The command that makes the words of the window one step larger. */
const TEXT_LARGER = 'settings.textLarger'

for (const shell of SHELLS) {
  test(`${shell} UI: “Agent” opens as four lines with the style guide closed, and nothing scrolls, at each of the four interface text sizes`, async ({ page }) => {
    const { errors } = await open(page, shell)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    for (const { step, said } of TEXT_STEPS) {
      // The page names its size only where it is not the usual one.
      await expect.poll(() => page.evaluate((usual) => document.documentElement.getAttribute('data-text-size') ?? usual, TEXT_STEPS[0].step), said).toBe(step)
      expect(await page.locator('.k-dialog.settings .settings__part-head:visible').allTextContents(), said).toEqual([CONNECTIONS_TITLE, 'How the app hears', AGENT_VOICE_TITLE, AGENT_STYLE_TITLE])
      await expect(inPage(page), said).toBeHidden()
      expect(await nothingScrolls(page), `${said}: the lines are no higher than their room`).toBe(true)
      if (step !== TEXT_STEPS[TEXT_STEPS.length - 1].step) await page.evaluate((larger) => window.__app.runCommand(larger), TEXT_LARGER)
    }
    expect(errors).toEqual([])
  })

  test(`${shell} UI: Settings holds the agent's style guide behind its heading; a change is kept when the field is left and when the heading closes over it, and "Put back the app's own" takes it away`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(page.locator(`${PART} .settings__part-head`)).toHaveText(AGENT_STYLE_TITLE)
    // Closed as Settings opens: the field is in the page, out of sight, with the app's own six lines, and no file is made of them by looking.
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(inPage(page)).toBeHidden()
    await expect(inPage(page)).toHaveValue(OWN_STYLE)
    await openSettingsHeading(page, AGENT_STYLE_TITLE)
    await expect(field(page)).toHaveValue(OWN_STYLE)
    // The field took its text while it was out of sight: in sight it is as tall as its six lines.
    await expect.poll(() => field(page).evaluate((area) => area.clientHeight / parseFloat(getComputedStyle(area).fontSize))).toBeGreaterThanOrEqual(6)
    await expect(page.locator(PART)).toContainText(`This is the app’s own text. Change it, and yours is kept as the file ${FILE}.`)
    await expect(page.locator(PART).getByRole('button', { name: PUT_BACK_OWN })).toHaveAttribute('aria-disabled', 'true')

    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Blue for every store.')
    expect(server.sent).toEqual([])
    await page.keyboard.press('Tab')
    await expect(page.locator(PART)).toContainText(`Yours, kept as the file ${FILE}.`)
    expect(server.sent).toEqual([{ text: 'Blue for every store.' }])

    // The heading pressed over a change that is not kept yet is the field left: the change is kept, the keyboard
    // is on the heading, and the field stays in the page with it. The closed heading says its own words alone.
    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Green for every store.')
    await heading(page).click()
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(heading(page)).toBeFocused()
    await expect.poll(() => server.sent).toEqual([{ text: 'Blue for every store.' }, { text: 'Green for every store.' }])
    await expect(inPage(page)).toBeHidden()
    await expect(inPage(page)).toHaveValue('Green for every store.')
    await expect(page.locator(`${PART} .settings__part-line`)).toHaveText(AGENT_STYLE_TITLE)

    // The heading pressed over a change while the server does not answer: the heading opens again, with the
    // sentence in sight and the typed text in the field. Changed and left once the server answers, it is kept.
    await openSettingsHeading(page, AGENT_STYLE_TITLE)
    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Red for every store.')
    server.down = true
    await heading(page).click()
    await expect(page.locator(PART).getByRole('status')).toContainText('Not kept.')
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(field(page)).toHaveValue('Red for every store.')
    server.down = false
    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Red for every queue.')
    await page.keyboard.press('Tab')
    await expect(page.locator(PART)).toContainText(`Yours, kept as the file ${FILE}.`)
    const KEPT = [{ text: 'Blue for every store.' }, { text: 'Green for every store.' }, { text: 'Red for every queue.' }]
    expect(server.sent).toEqual(KEPT)

    // Settings closed and opened again: the heading is closed, and the field behind it holds what the server keeps.
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(inPage(page)).toBeHidden()
    await openSettingsHeading(page, AGENT_STYLE_TITLE)
    await expect(field(page)).toHaveValue('Red for every queue.')

    await page.locator(PART).getByRole('button', { name: PUT_BACK_OWN }).click()
    await expect(field(page)).toHaveValue(OWN_STYLE)
    expect(server.sent).toEqual([...KEPT, { text: null }])
    expect(server.text).toBeNull()
    expect(errors).toEqual([])
  })

  test(`${shell} UI: the chat menu's "${STYLE_GUIDE_ROW}" opens Settings at the style guide, its heading open and the keyboard in its field; Esc under a change keeps it`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await page.keyboard.press('ControlOrMeta+j')
    await page.getByRole('button', { name: 'Chat menu' }).click()
    await page.getByRole('menuitem', { name: STYLE_GUIDE_ROW }).click()
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'true')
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

    // Settings holds what the server holds now, behind the heading: the app's own again.
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(inPage(page)).toHaveValue(OWN_STYLE)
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

/*
 * SETTINGS DOES NOT CLOSE OVER A STYLE GUIDE THAT IS NOT KEPT. Where the server does not take the text as
 * Settings closes, Settings stays with the text in the field, or comes back with it where it was closed by its
 * own chord; closed again over the same text it asks once, and a text closed without is in the field when
 * Settings opens next.
 */
// The words of every dialog over a field that does not take what was typed, as a person reads them: their file
// (src/ui/shapeOptions/words.ts) reads the inspector, which only the bundler can load.
const NOT_TAKEN = `“${AGENT_STYLE_TITLE}” does not take what you typed.`
const GO_BACK = 'Go back to it'
const CLOSE_WITHOUT = 'Close without it'
// The two choices over a text that was changed elsewhere, as the dialog "Explain" says them
// (src/ui/explain/words.ts, which reads the inspector as well).
const KEEP_MINE = 'Keep mine'
const KEEP_THERE = 'Keep what is there now'

for (const shell of SHELLS) {
  /** Settings on the style guide, opened, with a text typed over the app's own and the keyboard in the field. */
  const typeInto = async (page: Page, text: string): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await openSettingsHeading(page, AGENT_STYLE_TITLE)
    await field(page).click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type(text)
  }
  const notKeptLine = (page: Page) => page.locator(PART).getByRole('status')
  const asks = (page: Page) => page.locator('.k-dialog.settings .settings__asks')

  test(`${shell} UI: Esc over a style guide that the server does not keep leaves Settings open with the text; the next closing asks once, and a text closed without is in the field when Settings opens again`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await typeInto(page, 'Teal for every gate.')
    server.down = true
    await page.keyboard.press('Escape')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    await expect(field(page)).toHaveValue('Teal for every gate.')
    await expect(field(page)).toBeFocused()
    await expect(field(page)).toBeInViewport()
    await expect(asks(page)).toBeHidden()
    // The heading does not close over a text that is not kept.
    await heading(page).click()
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'true')
    await field(page).click()

    await page.keyboard.press('Escape')
    await expect(asks(page)).toContainText(NOT_TAKEN)
    await expect(asks(page)).toBeInViewport()
    await asks(page).getByRole('button', { name: GO_BACK }).click()
    await expect(asks(page)).toBeHidden()
    await expect(field(page)).toBeFocused()

    await page.locator('.k-dialog.settings').getByRole('button', { name: DONE, exact: true }).click()
    await asks(page).getByRole('button', { name: CLOSE_WITHOUT }).click()
    await expect(page.locator(PART)).toHaveCount(0)
    expect(server.sent).toEqual([])

    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(field(page)).toHaveValue('Teal for every gate.')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    // The server answers again: the text is kept as Settings closes.
    server.down = false
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await expect.poll(() => server.sent).toEqual([{ text: 'Teal for every gate.' }])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: Settings closed by its own chord over a style guide that the server does not keep comes back with the text, the keyboard in the field`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await typeInto(page, 'Teal for every gate.')
    server.down = true
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    await expect(heading(page)).toHaveAttribute('aria-expanded', 'true')
    await expect(field(page)).toHaveValue('Teal for every gate.')
    await expect(field(page)).toBeFocused()
    // Closed so again over the same text, Settings stays closed and holds it.
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.locator(PART)).toHaveCount(0)
    server.down = false
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Teal for every gate.')
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await expect.poll(() => server.sent).toEqual([{ text: 'Teal for every gate.' }])
    expect(errors).toEqual([])
  })

  /** A text typed over the app's own that the server did not keep, and Settings closed without it. */
  const closeWithout = async (page: Page, server: StyleServer, text: string): Promise<void> => {
    await typeInto(page, text)
    server.down = true
    await page.keyboard.press('Escape')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    await page.locator('.k-dialog.settings').getByRole('button', { name: DONE, exact: true }).click()
    await asks(page).getByRole('button', { name: CLOSE_WITHOUT }).click()
    await expect(page.locator(PART)).toHaveCount(0)
    expect([server.asked, server.sent]).toEqual([1, []])
    server.down = false
  }
  /** Settings opened by its chord, as it always opens: on its first tab, the style guide not in sight. */
  const openElsewhere = async (page: Page): Promise<void> => {
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.locator('.k-dialog.settings').getByRole('tab', { name: 'General', selected: true })).toBeVisible()
    await expect(inPage(page)).toBeHidden()
  }

  test(`${shell} UI: Settings opened on another tab and closed asks the server nothing about a style guide that was closed without; once the text was in sight on its tab, a closing sends it`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await closeWithout(page, server, 'Teal for every gate.')
    // By a door of the dialog, then by its chord: the server answers again, and is asked nothing.
    for (const way of ['Escape', 'ControlOrMeta+Comma']) {
      await openElsewhere(page)
      await page.keyboard.press(way)
      await expect(page.locator(PART)).toHaveCount(0)
    }
    await viewAtRest(page)
    expect([server.asked, server.sent, server.text]).toEqual([1, [], null])

    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Teal for every gate.')
    await expect(field(page)).toBeInViewport()
    await expect(notKeptLine(page)).toContainText('Not kept.')
    await expect(notKeptLine(page)).toBeInViewport()
    // Seen on its tab, it is sent by a closing from another tab as well.
    await toSettingsTab(page, 'General')
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.locator(PART)).toHaveCount(0)
    await expect.poll(() => server.sent).toEqual([{ text: 'Teal for every gate.' }])
    expect(server.asked).toBe(2)
    expect(errors).toEqual([])
  })

  for (const [choice, sent, kept] of [
    [KEEP_MINE, [{ text: 'Teal for every gate.' }], 'Teal for every gate.'],
    [KEEP_THERE, [], 'Purple for every store.'],
  ] as const) {
    test(`${shell} UI: a style guide that was changed while a typed one was held: Settings says so, no closing sends the typed text, and "${choice}" settles it`, async ({ page }) => {
      const { server, errors } = await open(page, shell)
      await closeWithout(page, server, 'Teal for every gate.')
      // Another hand writes the file meanwhile.
      server.text = 'Purple for every store.'
      const choices = page.locator(PART).getByRole('button', { name: /^Keep / })

      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Agent')
      await expect(notKeptLine(page)).toHaveText(`Not kept. ${STYLE_CHANGED_SINCE}`)
      await expect(field(page)).toHaveValue('Teal for every gate.')
      await expect(choices).toHaveText([KEEP_MINE, KEEP_THERE])
      await expect(choices.last()).toBeInViewport()
      // A closing stays over it, the next asks once, and "Close without it" leaves both texts where they are.
      await page.keyboard.press('Escape')
      await expect(field(page)).toBeFocused()
      await expect(asks(page)).toBeHidden()
      await page.keyboard.press('Escape')
      await expect(asks(page)).toContainText(NOT_TAKEN)
      await asks(page).getByRole('button', { name: CLOSE_WITHOUT }).click()
      await expect(page.locator(PART)).toHaveCount(0)
      // By its chord, with the text in sight, Settings closes and stays closed.
      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Agent')
      await expect(choices).toHaveCount(2)
      await page.keyboard.press('ControlOrMeta+Comma')
      await expect(page.locator(PART)).toHaveCount(0)
      await viewAtRest(page)
      expect([server.asked, server.sent, server.text]).toEqual([1, [], 'Purple for every store.'])

      await page.keyboard.press('ControlOrMeta+Comma')
      await toSettingsTab(page, 'Agent')
      await choices.filter({ hasText: choice }).click()
      await expect(choices).toHaveCount(0)
      await expect(field(page)).toHaveValue(kept)
      await expect(notKeptLine(page)).toHaveText(`Yours, kept as the file ${FILE}.`)
      await page.keyboard.press('Escape')
      await expect(page.locator(PART)).toHaveCount(0)
      expect([server.asked, server.sent, server.text]).toEqual([1 + sent.length, sent, kept])
      expect(errors).toEqual([])
    })
  }

  test(`${shell} UI: a style guide that was changed while Settings stood open over a typed one that was held: a closing asks the server first and sends nothing, Settings says so, and "${KEEP_MINE}" settles it`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await closeWithout(page, server, 'Amber for every queue.')
    const choices = page.locator(PART).getByRole('button', { name: /^Keep / })

    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Amber for every queue.')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    await expect(choices).toHaveCount(0)
    // Another hand writes the file while Settings stands open.
    server.text = 'Grey for every tool, by the platform team.'
    const read = server.read
    await page.keyboard.press('Escape')
    await expect(notKeptLine(page)).toHaveText(`Not kept. ${STYLE_CHANGED_SINCE}`)
    await expect(field(page)).toBeFocused()
    await expect(choices).toHaveText([KEEP_MINE, KEEP_THERE])
    await expect(choices.last()).toBeInViewport()
    expect([server.read, server.asked, server.sent]).toEqual([read + 1, 1, []])
    // By its chord Settings closes over it, and the next opening shows the two choices again.
    await page.keyboard.press('ControlOrMeta+Comma')
    await expect(page.locator(PART)).toHaveCount(0)
    await viewAtRest(page)
    expect([server.asked, server.sent, server.text]).toEqual([1, [], 'Grey for every tool, by the platform team.'])
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(choices).toHaveText([KEEP_MINE, KEEP_THERE])
    await choices.filter({ hasText: KEEP_MINE }).click()
    await expect(choices).toHaveCount(0)
    await expect(notKeptLine(page)).toHaveText(`Yours, kept as the file ${FILE}.`)
    expect([server.asked, server.sent, server.text]).toEqual([2, [{ text: 'Amber for every queue.' }], 'Amber for every queue.'])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: a style guide file that is no plain text, laid while Settings stood open over a typed text that was held: a closing asks the server first and sends nothing, and the text stays in its field`, async ({ page }) => {
    const { server, errors } = await open(page, shell)
    await closeWithout(page, server, 'Amber for every queue.')

    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Amber for every queue.')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    // Another hand saves the file in a form that is no plain text while Settings stands open.
    server.problem = 'not-text'
    const read = server.read
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await viewAtRest(page)
    expect([server.read, server.asked, server.sent, server.problem]).toEqual([read + 1, 1, [], 'not-text'])
    await page.keyboard.press('ControlOrMeta+Comma')
    await toSettingsTab(page, 'Agent')
    await expect(field(page)).toHaveValue('Amber for every queue.')
    await expect(notKeptLine(page)).toContainText('Not kept.')
    expect([server.asked, server.sent]).toEqual([1, []])
    expect(errors).toEqual([])
  })
}

test('at the largest interface text size the opened style guide comes into sight down to "Put back the app\'s own"', async ({ page }) => {
  const { server, errors } = await open(page, 'classic')
  server.text = 'Teal for every gate.\nOne layer for each team, named for the team.\nNames of two words at the most.'
  for (const _ of TEXT_STEPS.slice(1)) await page.evaluate((larger) => window.__app.runCommand(larger), TEXT_LARGER)
  await expect.poll(() => page.evaluate(() => document.documentElement.getAttribute('data-text-size'))).toBe(TEXT_STEPS[TEXT_STEPS.length - 1].step)
  await page.keyboard.press('ControlOrMeta+Comma')
  await toSettingsTab(page, 'Agent')
  await openSettingsHeading(page, AGENT_STYLE_TITLE)
  // The field is as tall as its six lines the moment the heading opens, so the part is brought into sight whole.
  await expect(page.locator(PART).getByRole('button', { name: PUT_BACK_OWN })).toBeInViewport({ ratio: 1 })
  expect(errors).toEqual([])
})
