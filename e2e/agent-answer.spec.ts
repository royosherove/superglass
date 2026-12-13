import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { noAnswerWords } from '../src/api/agentAnswer.ts'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { openApp, viewAtRest } from './helpers.ts'
import { standInServer } from './voice/standIn.ts'
import type { StandIn } from './voice/standIn.ts'

/*
 * A TURN THAT THE AGENT ENDS WITHOUT A WORD: the chat shows the steps, and under them the app's own sentence of
 * what the turn did, with "Try again". The server here is a stand-in that answers each message with the stream
 * the real one sends of such a turn (server/agent/answer.turns.test.ts holds the real one): no agent is asked.
 */

const BOX = '[data-agent-message]'
const SWITCH = 'button.chrome-status__shell'
const SHELLS = ['classic', 'simple'] as const
type Shell = (typeof SHELLS)[number]

const MESSAGE = 'Add the phases Build and Run'
/** The steps of the turn as the chat is sent them: five, of which three did not work and none changed anything. */
const STEPS = [
  { line: 'Read the diagram', kind: 'read' },
  { line: 'Tried without changing anything: added 1 phase', kind: 'read' },
  { line: 'This did not work: added 1 phase (there is no such operation)', kind: 'other' },
  { line: 'This did not work: changed 2 shapes (there is no field "phase")', kind: 'other' },
  { line: 'This did not work: added 1 connector (there is no shape called "Build")', kind: 'other' },
]
const SENTENCE = noAnswerWords({ steps: STEPS.length, failed: 3, changed: false })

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

/** A chat's stream as the server sends it of turns that ended with no word: for each message sent, its steps, the sentence as the turn's error, and the end. */
async function agentSaysNothing(page: Page, standIn: StandIn): Promise<void> {
  await page.route(
    (url) => /^\/api\/agent\/chats\/[^/]+\/events$/.test(url.pathname),
    (route) => {
      const chatId = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[4])
      const events = [`event: hello\ndata: ${JSON.stringify({ chatId, running: null, turns: standIn.asked.length })}\n\n`]
      standIn.asked.forEach((_message, at) => {
        const turn = at + 1
        STEPS.forEach((step, index) => events.push(`event: activity\ndata: ${JSON.stringify({ turn, seq: index + 1, ...step })}\n\n`))
        events.push(`event: error\ndata: ${JSON.stringify({ turn, seq: STEPS.length + 1, message: SENTENCE, cause: 'unknown' })}\n\n`)
        events.push(`event: done\ndata: ${JSON.stringify({ turn, seq: STEPS.length + 2, ok: false })}\n\n`)
      })
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
}

/** The app in the interface asked for, with the chat open, the keyboard in its message box and a server whose agent says nothing. */
async function openChat(page: Page, shell: Shell): Promise<{ standIn: StandIn; errors: string[] }> {
  // With a server that can start the agent in a folder, the chat opens on a drawing of the browser's own with nothing saved first.
  const standIn = await standInServer(page, { list: { folders: true } })
  await agentSaysNothing(page, standIn)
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
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  return { standIn, errors }
}

for (const shell of SHELLS) {
  test(`${shell} UI: a turn that ends with no words shows the app's sentence under its steps with Try again, and Try again sends the message once more`, async ({ page }) => {
    const { standIn, errors } = await openChat(page, shell)
    await page.keyboard.type(MESSAGE)
    await page.keyboard.press('Enter')

    const turn = page.locator('[data-agent-turn="failed"]')
    await expect(turn).toHaveCount(1)
    const end = turn.locator('.agent__end')
    const words = end.locator('.k-status__text')
    await expect(words).toHaveText(SENTENCE)
    await expect(words).toBeInViewport({ ratio: 1 })

    // The sentence is whole, above the message box, and nothing lies over it.
    const placed = await words.evaluate((said, box) => {
      const at = said.getBoundingClientRect()
      const onTop = document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)
      return { aboveTheBox: at.bottom <= (document.querySelector(box)?.getBoundingClientRect().top ?? 0), uncovered: said.contains(onTop), whole: said.scrollWidth <= said.clientWidth && said.scrollHeight <= said.clientHeight }
    }, BOX)
    expect(placed).toEqual({ aboveTheBox: true, uncovered: true, whole: true })

    // The steps stand above it, folded into one line; the agent's own words are nowhere in the turn.
    const steps = turn.locator('.agent__activity')
    await expect(steps.locator('.k-status__text')).toContainText(`${STEPS.length} steps`)
    await expect(steps.getByRole('button', { name: `Show all ${STEPS.length}` })).toHaveAttribute('aria-expanded', 'false')
    await expect(turn.locator('.agent__steps')).toHaveCount(0)
    expect((await steps.boundingBox())?.y ?? Infinity).toBeLessThan((await end.boundingBox())?.y ?? 0)
    await expect(turn.locator('.agent__text')).toHaveCount(0)

    // "Try again" stands in the sentence's line: one press sends the same message once more.
    const again = end.getByRole('button', { name: 'Try again' })
    await expect(again).toBeInViewport({ ratio: 1 })
    expect(standIn.asked).toEqual([MESSAGE])
    await again.click()
    await expect(turn).toHaveCount(2)
    expect(standIn.asked).toEqual([MESSAGE, MESSAGE])
    await expect(turn.last().locator('.agent__end .k-status__text')).toHaveText(SENTENCE)
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(1)
    expect(errors).toEqual([])
  })
}
