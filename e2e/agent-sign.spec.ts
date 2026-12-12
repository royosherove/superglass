import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { atWorkIn, DISMISS, HIDE_WORK, nameAlone, OPEN_DIAGRAM, SHOW_WAY, SHOW_WHY, SHOW_WORK, SIGN_SAYS } from '../src/ui/agentSign/words.ts'
import { openApp, sideTab, viewAtRest } from './helpers.ts'
import { madeMicrophone, noRealRecogniser, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'

/*
 * The sign of an agent at work over the diagram, on a person's road: a message sent in the Agent tab, the side
 * panel hidden, the sign at the bottom right until the answer is there. NO REAL AGENT: the server is the voice
 * cases' stand-in (routes), and one route more leaves the chat's turn open until a case lets it end. For an
 * agent that this tab did not start (the command line's), the stand-in's stream of the diagram says who is at
 * work, as the server's does, and the stream of that agent's chat says what it did, a line each. For an agent
 * that works in another diagram, the stand-in's workspace has that diagram too, and every stream says who is at
 * work in it: a diagram's stream and the workspace's own, which a page with no workspace diagram listens to.
 */

const SIGN = '[data-testid="agent-sign"]'
/** The lines of the sign's card: the last things that the agent did. */
const LINES = `${SIGN} .agent-sign__lines > li`
/** The chat of the agent that the command line started. */
const ITS_CHAT = 'describe-1a2b'
/** The card's button that stops the agent of this tab. */
const STOP = `${SIGN} .agent-sign__stop button`
/** The chips of the simple interface's line above the diagram. */
const CHIPS = '[data-testid="lean-place"] .lean-chip'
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
  /** The agent at work does a thing: its chat's stream says the line. */
  does: (line: string) => void
  /** The turn at work ends: well, or with a failure. */
  end: (ok: boolean) => void
}

/** The stand-in server, with the chat's turn left open (the stand-in ends every turn at once) until the case ends it. */
async function agentHeldAtWork(page: Page): Promise<Held> {
  await standInServer(page)
  let sent = 0
  let ended: { turn: number; ok: boolean } | null = null
  const did: string[] = []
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
      // The stream ends after each answer and the page asks again: the turn is said from its start, as the server says it.
      for (const [at, line] of did.entries()) events.push(`event: activity\ndata: ${JSON.stringify({ turn: sent, seq: at + 1, line, kind: 'read' })}\n\n`)
      if (over) events.push(`event: done\ndata: ${JSON.stringify({ turn: sent, seq: did.length + 2, ok: ended!.ok, stopped: false })}\n\n`)
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
  return { sent: () => sent, does: (line) => void did.push(line), end: (ok) => void (ended = { turn: sent, ok }) }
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

/** What takes a press at the middle of the sign: the sign where it is a button, else what is under it. */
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
    // A press at the sign is the sign's own: it would unfold its card.
    expect(await pressedAtTheSign(page)).toBe('the sign')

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
    // Too narrow for its card: the sign is no button here, and a press at it goes to what is under it.
    await expect(sign.getByRole('button')).toHaveCount(0)
    expect(await pressedAtTheSign(page)).not.toBe('the sign')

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

test('an agent that did not finish is said until the sign is let go: the sign stays, a press on “Agent did not finish. Show why” shows the last thing done and the reason, and a second press lets it go (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const held = await agentHeldAtWork(page)
  const errors = await messageSent(page, 'factory', held)
  await hideTheSidePanel(page)
  const sign = page.locator(SIGN)
  await expect(sign).toHaveAttribute('data-state', 'working')
  held.does('Read package.json')

  held.end(false)
  await expect(sign).toHaveAttribute('data-state', 'failed', { timeout: 20_000 })
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.failed)
  await expect(page.getByRole('button', { name: `${SIGN_SAYS.failed}. ${SHOW_WHY}` })).toBeVisible()
  // It is there still after more than the four seconds of the other ends, and says nothing more until it is asked.
  await page.waitForTimeout(6000)
  await expect(sign).toHaveAttribute('data-state', 'failed')
  await expect(page.locator(LINES)).toHaveCount(0)
  const box = (await sign.boundingBox())!
  const onTheSign = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.click(onTheSign.x, onTheSign.y)
  // The last thing done, then the app's sentence of the failure: the chat's own line under the turn.
  await expect(page.locator(LINES)).toHaveCount(2)
  await expect(page.locator(LINES).first()).toHaveText('Read package.json')
  await expect(page.locator(LINES).last()).toHaveText(/\w+ \w+/)
  await expect(page.getByRole('button', { name: `${SIGN_SAYS.failed}. ${DISMISS}` })).toBeVisible()
  // The pointer has not moved: the row stayed under it.
  await page.mouse.click(onTheSign.x, onTheSign.y)
  await expect(sign).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the command “Show what the agent is doing” unfolds the card of this tab’s own agent, which is folded until asked (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const held = await agentHeldAtWork(page)
  const errors = await messageSent(page, 'factory', held)
  await hideTheSidePanel(page)
  const sign = page.locator(SIGN)
  await expect(sign).toHaveAttribute('data-state', 'working')
  held.does('Read package.json')
  held.does('Added a shape: Gate')
  await expect(page.getByRole('button', { name: `${SIGN_SAYS.working}. ${SHOW_WORK}` })).toBeVisible()
  await expect(page.locator(LINES)).toHaveCount(0)

  await page.keyboard.press('ControlOrMeta+K')
  await page.locator('.palette input').fill('Show what the agent is doing')
  await expect(page.locator('.palette [role="option"][aria-selected="true"]')).toContainText('Show what the agent is doing')
  await page.keyboard.press('Enter')
  await expect(page.locator(LINES)).toHaveText(['Read package.json', 'Added a shape: Gate'])
  await expect(page.getByRole('button', { name: `${SIGN_SAYS.working}. ${HIDE_WORK}` })).toBeVisible()

  held.end(true)
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.done, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('in the simple interface the sign over the diagram says “Agent at work” for a run of this tab, the line above the diagram has no chip of an agent, and the card holds “Stop the agent” (1280 x 720)', async ({ page }) => {
  const held = await agentHeldAtWork(page)
  const errors = await messageSent(page, 'factory', held)
  const sign = page.locator(SIGN)
  await expect(sign).toHaveAttribute('data-state', 'working')
  // The switch at the foot of the window: to the simple interface, where the same sign says the run.
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.working)
  await expect(sign.locator('.agent-sign__clock')).toHaveText(/^\d+:\d\d$/)
  await expect(page.locator('[data-testid="lean-place"]')).toBeVisible()
  await expect(page.locator(CHIPS)).toHaveCount(0)
  // Folded until asked: a press on the sign unfolds its card, which holds one button, under the command's own title.
  await expect(page.locator(STOP)).toHaveCount(0)
  await page.getByRole('button', { name: `${SIGN_SAYS.working}. ${SHOW_WORK}` }).click()
  const title = await page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'agent.stop')!.title)
  await expect(page.locator(`${SIGN} button:not(.agent-sign__row)`)).toHaveText([title])
  await expect(page.locator(STOP)).toBeEnabled()
  held.end(true)
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.done, { timeout: 20_000 })
  await expect(page.locator(STOP)).toHaveCount(0)
  expect(errors).toEqual([])
})

interface Told {
  /** The server says that an agent has worked on the diagram for so long, in a chat that is not this tab's. */
  begins: (agoMs: number) => void
  /** The agent at work does a thing: its chat's stream says the line. */
  does: (line: string) => void
  /** The server says that nobody is at work. */
  ends: () => void
}

/**
 * The stand-in server, whose stream of the diagram says who is at work as the server's does: after `hello`
 * while an agent works, and once when it has ended. The stream ends after it and the page asks again 0.3 s
 * later, so a change is heard within that time. The stream of the agent's chat says the running turn from its
 * start, a line for each thing done, and ends in the same way. The run came from the command line, or from a
 * page of the app in another tab.
 */
async function serverSaysWhoIsAtWork(page: Page, from: 'command' | 'page' = 'command'): Promise<Told> {
  await standInServer(page)
  let began: number | null = null
  let endToSay = false
  let revision = 0
  const did: string[] = []
  await page.route(
    (url) => url.pathname === `/api/agent/chats/${ITS_CHAT}/events`,
    (route) => {
      const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ chatId: ITS_CHAT, running: began === null ? null : 1, turns: 1 })}\n\n`]
      if (began !== null) for (const [at, line] of did.entries()) events.push(`event: activity\ndata: ${JSON.stringify({ turn: 1, seq: at + 1, line, kind: 'read' })}\n\n`)
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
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
      const at = began === null ? [] : [{ chat: ITS_CHAT, diagram: id, from, for: Date.now() - began }]
      const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ id, revision })}\n\n`]
      if (began !== null || endToSay) events.push(`event: agents\ndata: ${JSON.stringify({ at })}\n\n`)
      endToSay = false
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
  return {
    begins: (agoMs) => void (began = Date.now() - agoMs),
    does: (line) => void did.push(line),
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
  // In the simple interface the same sign says it.
  await page.locator('button.chrome-status__shell').click()
  await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
  await expect(sign).toHaveAttribute('data-state', 'working')
  await expect(page.locator(CHIPS)).toHaveCount(0)

  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('a person watches the command line’s agent in the web app: three lines that move on as it works, put away with a press and brought back with another, by pointer and by Enter (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const told = await serverSaysWhoIsAtWork(page)
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  // This tab sends nothing, and its Agent tab is not in front.
  await sideTab(page, 'Design').click()
  const sign = page.locator(SIGN)
  const lines = page.locator(LINES)
  const folds = page.getByRole('button', { name: `${SIGN_SAYS.working}. ${HIDE_WORK}` })
  const unfolds = page.getByRole('button', { name: `${SIGN_SAYS.working}. ${SHOW_WORK}` })

  // Unfolded as it comes, with nothing to show before the agent has done a thing.
  told.begins(20_000)
  await expect(folds).toBeVisible({ timeout: 20_000 })
  await expect(lines).toHaveCount(0)
  told.does('Read package.json')
  await expect(lines).toHaveText(['Read package.json'])
  // The card of an agent that this tab did not start holds no button that stops it.
  await expect(page.locator(STOP)).toHaveCount(0)
  told.does('Read src/server/routes/orders.ts')
  told.does('<img src=x onerror=alert(1)>')
  told.does('Added a shape: Orders service')
  // The last three, the newest last; a line with markup is shown as its letters.
  await expect(lines).toHaveText(['Read src/server/routes/orders.ts', '<img src=x onerror=alert(1)>', 'Added a shape: Orders service'])
  await expect(sign.locator('img')).toHaveCount(0)

  // The card stands inside the stage, 258 px wide, on nothing that it keeps off.
  await viewAtRest(page)
  const { sign: card, stage, others } = await measured(page)
  expect(Math.round(card.width)).toBe(258)
  expect(card.x >= stage.x && card.y >= stage.y && card.x + card.width <= stage.x + stage.width && card.y + card.height <= stage.y + stage.height).toBe(true)
  for (const other of others) expect(meet(card, other.box), `the card lies on ${other.selector}`).toBe(false)

  // By pointer, at the right of the row, where the folded sign stands too: the pointer need not move.
  const row = (await folds.boundingBox())!
  const onTheRow = { x: row.x + row.width - 24, y: row.y + row.height / 2 }
  await page.mouse.click(onTheRow.x, onTheRow.y)
  await expect(unfolds).toBeVisible()
  await expect(lines).toHaveCount(0)
  // It stays put away while the agent works on.
  told.does('Read README.md')
  await page.waitForTimeout(5000)
  await expect(lines).toHaveCount(0)
  await page.mouse.click(onTheRow.x, onTheRow.y)
  await expect(lines).toHaveText(['<img src=x onerror=alert(1)>', 'Added a shape: Orders service', 'Read README.md'])

  // By Enter, with the keyboard on the sign.
  await folds.focus()
  await page.keyboard.press('Enter')
  await expect(unfolds).toBeFocused()
  await expect(lines).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(lines).toHaveCount(3)

  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('a person sees that an agent of another tab works on the diagram: the sign stays folded, with a mark that it opens, until a press shows what the agent is doing, a long path cut once with its file’s name kept (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const told = await serverSaysWhoIsAtWork(page, 'page')
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  await sideTab(page, 'Design').click()
  const sign = page.locator(SIGN)
  const lines = page.locator(LINES)
  const unfolds = page.getByRole('button', { name: `${SIGN_SAYS.working}. ${SHOW_WORK}` })

  told.begins(20_000)
  told.does('Read package.json')
  told.does('Read src/very-long-folder-name/another-long-folder/orders.test.ts')
  await expect(unfolds).toBeVisible({ timeout: 20_000 })
  await expect(sign.locator('.agent-sign__mark')).toBeVisible()
  // Folded as it comes, and it stays so while the agent works on.
  await page.waitForTimeout(5000)
  await expect(lines).toHaveCount(0)

  await unfolds.click()
  await expect(lines).toHaveText(['Read package.json', 'Read src/very-lo…ong-folder/orders.test.ts'])
  await expect(sign.locator('.agent-sign__mark')).toBeVisible()
  // The cut line has room on the card: nothing of it is hidden at the card's edge.
  expect(await lines.last().evaluate((line) => line.scrollWidth <= line.clientWidth)).toBe(true)

  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('a person folds the card of the command line’s agent: it stays folded when the next agent of the command line starts, until a press on the sign (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const told = await serverSaysWhoIsAtWork(page)
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  await sideTab(page, 'Design').click()
  const sign = page.locator(SIGN)
  const lines = page.locator(LINES)
  const folds = page.getByRole('button', { name: `${SIGN_SAYS.working}. ${HIDE_WORK}` })
  const unfolds = page.getByRole('button', { name: `${SIGN_SAYS.working}. ${SHOW_WORK}` })

  told.begins(20_000)
  told.does('Read package.json')
  await expect(lines).toHaveText(['Read package.json'], { timeout: 20_000 })
  await folds.click()
  await expect(unfolds).toBeVisible()
  told.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })

  // The next run of the command line: its sign comes folded, and stays so.
  told.begins(1000)
  await expect(unfolds).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(5000)
  await expect(lines).toHaveCount(0)
  await unfolds.click()
  await expect(lines).toHaveText(['Read package.json'])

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

/** The diagram that the command line made and draws in, as the workspace lists it. */
const ITS_DIAGRAM = { id: 'shop', name: 'shop architecture' }

/**
 * The stand-in server with one diagram more, the one that the command line made, and its agent at work in it
 * for twenty seconds. The workspace lists that diagram by its name and gives it out when it is asked for. Every
 * diagram's stream and the workspace's own say who is at work, end, and are asked again 0.3 s later. The stream
 * of the agent's chat says the running turn from its start.
 */
async function agentDrawsElsewhere(page: Page): Promise<{ does: (line: string) => void; ends: () => void }> {
  await standInServer(page)
  const began = Date.now() - 20_000
  let atWork = true
  let saved: unknown = null
  const revisions = new Map<string, number>([[ITS_DIAGRAM.id, 1]])
  const did: string[] = []
  const agents = (): string => `event: agents\ndata: ${JSON.stringify({ at: atWork ? [{ chat: ITS_CHAT, diagram: ITS_DIAGRAM.id, from: 'command', for: Date.now() - began }] : [] })}\n\n`
  await page.route(
    (url) => url.pathname === `/api/agent/chats/${ITS_CHAT}/events`,
    (route) => {
      const events = ['retry: 300\n\n', `event: hello\ndata: ${JSON.stringify({ chatId: ITS_CHAT, running: atWork ? 1 : null, turns: 1 })}\n\n`]
      if (atWork) for (const [at, line] of did.entries()) events.push(`event: activity\ndata: ${JSON.stringify({ turn: 1, seq: at + 1, line, kind: 'read' })}\n\n`)
      return route.fulfill({ contentType: 'text/event-stream', body: events.join('') })
    },
  )
  await page.route(
    (url) => url.pathname === '/api/events',
    (route) => route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: {"api":1}\n\n${agents()}` }),
  )
  await page.route(
    (url) => url.pathname.startsWith('/api/diagrams'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      const [, asked, rest] = /^\/api\/diagrams(?:\/([^/]+)(\/.*)?)?$/.exec(pathname)!
      const id = asked === undefined ? null : decodeURIComponent(asked)
      if (id === null && method === 'GET') {
        const linked = new URL(page.url()).searchParams.get('doc')
        return route.fulfill({ json: { diagrams: [...(linked === null || linked === ITS_DIAGRAM.id ? [] : [{ id: linked, name: 'Ticket to merged pull request' }]), ITS_DIAGRAM] } })
      }
      if (id === null) {
        // The diagram that the page saves to the workspace is the stand-in's own; the command line's is made from it.
        saved = route.request().postDataJSON()
        return route.fallback()
      }
      if (rest === '/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id, revision: revisions.get(id) ?? 1 })}\n\n${agents()}` })
      if (method === 'PUT' && rest === undefined) revisions.set(id, (revisions.get(id) ?? 1) + 1)
      if (id !== ITS_DIAGRAM.id) return route.fallback()
      if (method === 'PUT') return route.fulfill({ json: rest === undefined ? { id, revision: revisions.get(id) } : { ok: true } })
      return route.fulfill({ json: { ...ITS_DIAGRAM, document: { ...(saved as object), id: 'shop-drawing', name: ITS_DIAGRAM.name }, revision: revisions.get(id) } })
    },
  )
  return { does: (line) => void did.push(line), ends: () => void (atWork = false) }
}

test('a person at another diagram sees that the command line’s agent draws, and is there in one press (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const elsewhere = await agentDrawsElsewhere(page)
  const errors = await openOnWorkspaceDiagram(page, WIDE)
  await sideTab(page, 'Design').click()
  const here = new URL(page.url()).searchParams.get('doc')
  const sign = page.locator(SIGN)
  const lines = page.locator(LINES)
  const says = atWorkIn(ITS_DIAGRAM.name)
  const unfolds = page.getByRole('button', { name: `${says}. ${SHOW_WAY}` })
  elsewhere.does('Read package.json')

  await expect(unfolds).toBeVisible({ timeout: 20_000 })
  await expect(sign.locator('.agent-sign__words')).toHaveText(says)
  expect(await secondsSaid(page)).toBeGreaterThanOrEqual(20)
  // Nothing opens by itself: the card stays folded, no line of the agent is shown and the stage keeps its diagram.
  await page.waitForTimeout(5000)
  await expect(sign).not.toHaveAttribute('data-unfolded')
  await expect(lines).toHaveCount(0)
  expect(new URL(page.url()).searchParams.get('doc')).toBe(here)

  await unfolds.click()
  const open = sign.getByRole('button', { name: OPEN_DIAGRAM })
  await expect(open).toBeVisible()
  await expect(lines).toHaveCount(0)
  // The card says which diagram its button opens: the name alone, on a line above the button.
  const where = sign.locator('.agent-sign__where')
  await expect(where).toHaveText(nameAlone(ITS_DIAGRAM.name))
  expect((await where.boundingBox())!.y).toBeLessThan((await open.boundingBox())!.y)
  await open.click()
  // There, the sign is the one of an agent on this diagram: the card of the command line's agent is open with what it did.
  await expect.poll(() => new URL(page.url()).searchParams.get('doc'), { timeout: 20_000 }).toBe(ITS_DIAGRAM.id)
  await expect(sign.locator('.agent-sign__words')).toHaveText(SIGN_SAYS.working, { timeout: 20_000 })
  await expect(lines).toHaveText(['Read package.json'], { timeout: 20_000 })
  await expect(open).toHaveCount(0)

  elsewhere.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})

test('a person on a drawing of their own, saved to no workspace, sees that the command line’s agent draws and where (the classic interface, AI factory, 1280 x 720)', async ({ page }) => {
  const elsewhere = await agentDrawsElsewhere(page)
  // The page as the app's server hands it out: with the mark that makes it look for its server by itself.
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
  await page.setViewportSize(WIDE)
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const sign = page.locator(SIGN)
  const says = atWorkIn(ITS_DIAGRAM.name)

  await expect(sign.locator('.agent-sign__words')).toHaveText(says, { timeout: 20_000 })
  expect(new URL(page.url()).searchParams.get('doc')).toBeNull()
  await page.getByRole('button', { name: `${says}. ${SHOW_WAY}` }).click()
  await expect(sign.getByRole('button', { name: OPEN_DIAGRAM })).toBeVisible()

  elsewhere.ends()
  await expect(sign).toHaveCount(0, { timeout: 20_000 })
  expect(errors).toEqual([])
})
