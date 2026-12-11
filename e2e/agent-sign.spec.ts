import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { DISMISS, SIGN_SAYS } from '../src/ui/agentSign/words.ts'
import { openApp, sideTab, viewAtRest } from './helpers.ts'
import { madeMicrophone, noRealRecogniser, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'

/*
 * The sign of an agent at work over the diagram, on a person's road: a message sent in the Agent tab, the side
 * panel hidden, the sign at the bottom right until the answer is there. NO REAL AGENT: the server is the voice
 * cases' stand-in (routes), and one route more leaves the chat's turn open until a case lets it end. For an
 * agent that this tab did not start (the command line's), the stand-in's stream of the diagram says who is at
 * work, as the server's does.
 */

const SIGN = '[data-testid="agent-sign"]'
const CHIP = '[data-testid="lean-chip-agent"]'
/** What the sign must never lie on: the view bars, the card that steps a piece of work, Basic's readout, the legend. */
const KEEPS_OFF = ['.chrome-viewbar__bar', '.run-debug__card', '.flowbar__readout', '.factory-legend']
const WIDE = { width: 1280, height: 720 }
const PHONE = { width: 390, height: 844 }

test.beforeEach(async ({ page }) => {
  await madeMicrophone(page)
})

interface Held {
  /** How many messages the agent was sent. */
  sent: () => number
  /** The turn at work ends: well, or with a failure. */
  end: (ok: boolean) => void
}

/** The stand-in server, with the chat's turn left open (the stand-in ends every turn at once) until the case ends it. */
async function agentHeldAtWork(page: Page): Promise<Held> {
  await standInServer(page)
  let sent = 0
  let ended: { turn: number; ok: boolean } | null = null
  await page.route(
    (url) => /^\/api\/agent\/chats\/[^/]+\/(turns|events)$/.test(url.pathname),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const [, chatId, what] = /^\/api\/agent\/chats\/([^/]+)\/(turns|events)$/.exec(pathname)!
      if (what === 'turns') {
        if (route.request().method() === 'POST') sent += 1
        return route.fallback()
      }
      if (sent === 0) return route.fallback()
      const over = ended !== null && ended.turn === sent
      const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ chatId, running: over ? null : sent, turns: sent })}\n\n`]
      if (over) events.push(`event: done\ndata: ${JSON.stringify({ turn: sent, seq: 2, ok: ended!.ok, stopped: false })}\n\n`)
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
  return { sent: () => sent, end: (ok) => void (ended = { turn: sent, ok }) }
}

/** The example in the stand-in's workspace by the Agent tab's own button, in the interface the query names, and one message sent. */
async function messageSent(page: Page, app: 'factory' | 'basic', held: Held): Promise<string[]> {
  await page.setViewportSize(WIDE)
  const errors = await openApp(page, `sample=ticket-to-pull-request&mode=2d&theme=dark&app=${app}`)
  await noRealRecogniser(page)
  await sideTab(page, 'Agent').click()
  await page.getByRole('button', { name: 'Save to the workspace and continue' }).click()
  await expect(page.locator('[data-agent-message]')).toBeVisible()
  await page.locator('[data-agent-message]').fill('Add a gate after the builder.')
  await page.keyboard.press('Enter')
  await expect.poll(held.sent).toBe(1)
  return errors
}

async function hideTheSidePanel(page: Page): Promise<void> {
  // By the chord that also runs where a key types: the keyboard is in the message box.
  await page.keyboard.press('ControlOrMeta+Alt+\\')
  await expect(page.locator('.app')).toHaveClass(/(^| )app--no-side( |$)/)
  await viewAtRest(page)
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The sign's box, the stage's, and every box in sight of what the sign keeps off, each with its selector. */
async function measured(page: Page): Promise<{ sign: Box; stage: Box; others: { selector: string; box: Box }[] }> {
  const sign = (await page.locator(SIGN).boundingBox())!
  // The sign's own parent: the layer over the drawing in which it stands.
  const stage = (await page.locator(SIGN).locator('xpath=..').boundingBox())!
  const others: { selector: string; box: Box }[] = []
  for (const selector of KEEPS_OFF) {
    for (const one of await page.locator(selector).all()) {
      const box = await one.boundingBox()
      if (box && box.width > 0 && box.height > 0) others.push({ selector, box })
    }
  }
  return { sign, stage, others }
}

/** What takes a press at the middle of the sign: the drawing, where the sign lets the pointer through. */
const pressedAtTheSign = (page: Page) =>
  page.locator(SIGN).evaluate((sign) => {
    const { left, top, width, height } = sign.getBoundingClientRect()
    const under = document.elementFromPoint(left + width / 2, top + height / 2)
    return under === null ? 'nothing' : sign.contains(under) ? 'the sign' : under.tagName.toLowerCase()
  })

for (const app of ['factory', 'basic'] as const) {
  const where = app === 'factory' ? 'AI factory' : 'Basic'

  test(`a person sends a message, hides the side panel and still sees that the agent works: the sign above the zoom’s buttons until the answer is there (the classic interface, ${where}, 1280 x 720)`, async ({ page }) => {
    const held = await agentHeldAtWork(page)
    const errors = await messageSent(page, app, held)
    // With the Agent tab in front the sign stands too.
    await expect(page.locator(SIGN)).toHaveAttribute('data-state', 'working')
    await hideTheSidePanel(page)

    const sign = page.locator(SIGN)
    await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.working)
    await expect(sign.locator('.agent-sign__clock')).toHaveText(/^\d+:\d\d$/)
    const { sign: box, stage, others } = await measured(page)
    expect(others.filter((other) => meet(box, other.box)).map((other) => other.selector)).toEqual([])
    expect(others.map((other) => other.selector)).toContain('.chrome-viewbar__bar')
    // At the bottom right: 12 px from the stage's right edge, 8 px above the view bars, at most 258 px wide and one control high.
    const bars = (await page.locator('.chrome-viewbar__stack').boundingBox())!
    expect(Math.abs(stage.x + stage.width - (box.x + box.width) - 12)).toBeLessThanOrEqual(1)
    expect(Math.abs(bars.y - (box.y + box.height) - 8)).toBeLessThanOrEqual(1)
    expect([box.width <= 258, Math.round(box.height)]).toEqual([true, 28])
    // It takes no press that is meant for the drawing under it.
    expect(await pressedAtTheSign(page)).toBe('canvas')

    held.end(true)
    await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.done, { timeout: 20_000 })
    await expect(sign).toHaveAttribute('data-state', 'done')
    await expect(sign).toHaveCount(0, { timeout: 20_000 })
    expect(errors).toEqual([])
  })

  test(`on a phone’s width the sign is its dot and its clock, clear of the legend and the zoom’s buttons, and it is not drawn while the side panel floats over the diagram (the classic interface, ${where}, 390 x 844)`, async ({ page }) => {
    const held = await agentHeldAtWork(page)
    const errors = await messageSent(page, app, held)
    await expect(page.locator(SIGN)).toHaveAttribute('data-state', 'working')
    // The window becomes narrow: the app puts the side panel away by itself.
    await page.setViewportSize(PHONE)
    await expect(page.locator('.app')).toHaveClass(/(^| )app--no-side( |$)/)
    await viewAtRest(page)

    const sign = page.locator(SIGN)
    await expect(sign).toHaveAttribute('data-narrow', '')
    await expect(sign.locator('.agent-sign__words')).toBeHidden()
    await expect(sign.locator('.agent-sign__clock')).toHaveText(/^\d+:\d\d$/)
    const { sign: box, stage, others } = await measured(page)
    expect(others.filter((other) => meet(box, other.box)).map((other) => other.selector)).toEqual([])
    expect(box.x >= stage.x && box.x + box.width <= stage.x + stage.width).toBe(true)
    expect(box.width).toBeLessThanOrEqual(70)

    // The side panel comes back and floats over the stage: under 88 px of the diagram are left, and no sign.
    await page.keyboard.press('ControlOrMeta+Alt+\\')
    await expect(page.locator('.app')).not.toHaveClass(/(^| )app--no-side( |$)/)
    await expect(sign).toBeHidden()
    await page.keyboard.press('ControlOrMeta+Alt+\\')
    await expect(sign).toBeVisible()

    held.end(true)
    await expect(sign).toHaveCount(0, { timeout: 20_000 })
    expect(errors).toEqual([])
  })
}

test('an agent that did not finish is said until the sign is pressed: the sign stays, is a button named “Agent did not finish. Dismiss”, and a press lets it go (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const held = await agentHeldAtWork(page)
  const errors = await messageSent(page, 'factory', held)
  await hideTheSidePanel(page)
  const sign = page.locator(SIGN)
  await expect(sign).toHaveAttribute('data-state', 'working')

  held.end(false)
  await expect(sign).toHaveAttribute('data-state', 'failed', { timeout: 20_000 })
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.failed)
  await expect(page.getByRole('button', { name: `${SIGN_SAYS.failed}. ${DISMISS}` })).toBeVisible()
  // It is there still after more than the four seconds of the other ends.
  await page.waitForTimeout(6000)
  await expect(sign).toHaveAttribute('data-state', 'failed')
  const box = (await sign.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(sign).toHaveCount(0)
  expect(errors).toEqual([])
})

test('in the simple interface the line above the diagram says “Agent at work” for the run, and the sign over the diagram is not drawn a second time (1280 x 720)', async ({ page }) => {
  const held = await agentHeldAtWork(page)
  const errors = await messageSent(page, 'factory', held)
  await expect(page.locator(SIGN)).toHaveAttribute('data-state', 'working')
  // The switch at the foot of the window: to the simple interface, whose line says the run.
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await expect(page.locator(`${CHIP} .lean-chip__words`)).toHaveText(SIGN_SAYS.working)
  await expect(page.locator(SIGN)).toHaveCount(0)
  held.end(true)
  await expect(page.locator(CHIP)).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

interface Told {
  /** The server says that an agent has worked on the diagram for so long, in a chat that is not this tab's. */
  begins: (agoMs: number) => void
  /** The server says that nobody is at work. */
  ends: () => void
}

/**
 * The stand-in server, whose stream of the diagram says who is at work as the server's does: after `hello`
 * while an agent works, and once when it has ended. The stream ends after it and the page asks again 0.3 s
 * later, so a change is heard within that time.
 */
async function serverSaysWhoIsAtWork(page: Page): Promise<Told> {
  await standInServer(page)
  let began: number | null = null
  let endToSay = false
  let revision = 0
  await page.route(
    (url) => url.pathname.startsWith('/api/diagrams'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      const stream = /^\/api\/diagrams\/([^/]+)\/events$/.exec(pathname)
      if (!stream) {
        // The stand-in's count of the diagram's revisions, kept beside it: `hello` says the true one.
        if (method === 'POST' && pathname === '/api/diagrams') revision = 1
        else if (method === 'PUT' && /^\/api\/diagrams\/[^/]+$/.test(pathname)) revision += 1
        return route.fallback()
      }
      const id = decodeURIComponent(stream[1])
      const at = began === null ? [] : [{ chat: 'describe-1a2b', diagram: id, from: 'command', for: Date.now() - began }]
      const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ id, revision })}\n\n`]
      if (began !== null || endToSay) events.push(`event: agents\ndata: ${JSON.stringify({ at })}\n\n`)
      endToSay = false
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
  return {
    begins: (agoMs) => void (began = Date.now() - agoMs),
    ends: () => {
      began = null
      endToSay = true
    },
  }
}

/** The sign's clock, in seconds. */
const secondsSaid = async (page: Page): Promise<number> => {
  const [minutes, seconds] = ((await page.locator(`${SIGN} .agent-sign__clock`).textContent()) ?? '').split(':').map(Number)
  return minutes * 60 + seconds
}

test('a person opens the address the command printed while the agent draws: the sign stands, and leaves when the agent is done (the classic interface, then the simple one, AI factory, 1280 x 720)', async ({ page }) => {
  const told = await serverSaysWhoIsAtWork(page)
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  // This tab sends nothing, and its Agent tab is not in front.
  await sideTab(page, 'Design').click()
  const sign = page.locator(SIGN)
  await expect(sign).toHaveCount(0)

  told.begins(20_000)
  await expect(sign).toHaveAttribute('data-state', 'working', { timeout: 20_000 })
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.working)
  expect(await secondsSaid(page)).toBeGreaterThanOrEqual(20)
  // In the simple interface no line says a run that this tab did not start: the sign says it there too.
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await expect(sign).toHaveAttribute('data-state', 'working')
  await expect(page.locator(CHIP)).toHaveCount(0)

  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('a person reloads the page while an agent works on the diagram: the sign stands again and says how long the agent has worked, with the Agent tab not opened (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const told = await serverSaysWhoIsAtWork(page)
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  told.begins(20_000)
  const sign = page.locator(SIGN)
  await expect(sign).toHaveAttribute('data-state', 'working', { timeout: 20_000 })

  await page.reload()
  await expect(sign).toHaveAttribute('data-state', 'working', { timeout: 60_000 })
  await expect(page.locator('[data-agent-message]')).toHaveCount(0)
  expect(await secondsSaid(page)).toBeGreaterThanOrEqual(20)

  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})
