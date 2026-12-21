import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { openApp, packSentence } from './helpers.ts'

/**
 * The small card of a button that adds a shape (a little help for each shape of the toolbar, shown while
 * the pointer hovers on it): a pointer at rest on one of the 23 shape buttons of the toolbar down the
 * left edge is told what the shape is, what it usually goes with and how it is added. With a real pointer and
 * real keys at 1280 x 720, every test in a browser whose storage is empty (the shape a button shows follows use).
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ticket-to-pull-request'
const INTERFACES = [
  { name: 'AI factory', query: SAMPLE },
  { name: 'Basic', query: `app=basic&${SAMPLE}` },
]

const ADD = 'Click it, then click where it goes, or drag it onto the stage.'
const KEYS = 'With the keyboard on the button: Enter picks the shape up, the Right arrow opens the group.'
const WITH = 'Usually goes with: Memory, Sandbox, Trigger, Model, Tools.'

const groupButton = (page: Page, group: string) => page.locator(`[data-rail="family"][data-family="${group}"]`)
const basicButton = (page: Page) => page.locator('[data-rail="basic"]')
const bubbles = (page: Page) => page.locator('[role="tooltip"]')
const card = (page: Page) => page.locator('[role="tooltip"] [data-tool-help]')
const line = (page: Page, name: string) => page.locator(`[data-tool-help] [data-help-line="${name}"]`)
/** The card's lines that have a box, top to bottom, as "name: words". */
const shownLines = (page: Page): Promise<string[]> =>
  page.locator('[data-tool-help] [data-help-line]').evaluateAll((lines) =>
    lines.filter((one) => one.getBoundingClientRect().height > 0).map((one) => `${(one as HTMLElement).dataset.helpLine}: ${one.textContent}`),
  )
const inHand = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const placing = window.__app.useUI.getState().placing as { concept?: string; kind?: string } | null
    return placing?.concept ?? placing?.kind ?? null
  })
/** What the keyboard is on: the control's name, or null while it is on no control (the stage has it). */
const focusName = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const on = document.activeElement
    return on === null || on === document.body ? null : (on.getAttribute('aria-label') ?? on.textContent)
  })

/** A rest: small moves onto the button, then still. */
async function rest(page: Page, button: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await button.boundingBox())!
  await page.mouse.move(box.x + box.width / 2 - 5, box.y + box.height / 2 - 5, { steps: 2 })
  await page.mouse.move(box.x + box.width / 2 - 1, box.y + box.height / 2 - 2, { steps: 2 })
  return box
}

/**
 * Puts the keyboard on the first shape button of the rail by keys alone: F6 to the menus, F6 to the rail, then
 * the Down arrow. The rail gives the keyboard back to the button it last had: "Select" the first time (three
 * arrows down from there), the shape button itself the next time.
 */
async function keysToAgents(page: Page): Promise<void> {
  await page.keyboard.press('F6')
  await expect.poll(() => focusName(page)).toBe('File')
  await page.keyboard.press('F6')
  await expect.poll(() => focusName(page)).not.toBe('File')
  for (let step = 0; step < 3 && !(await focusName(page))?.startsWith('Agents.'); step++) await page.keyboard.press('ArrowDown')
  await expect.poll(() => focusName(page)).toContain('Agents.')
}

/** Counts the bubbles on the page whenever the page changes, and keeps the most it ever saw at once. */
async function watchBubbles(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const seen = window as unknown as { __mostBubbles: number }
    seen.__mostBubbles = 0
    new MutationObserver(() => {
      seen.__mostBubbles = Math.max(seen.__mostBubbles, document.querySelectorAll('[role="tooltip"]').length)
    }).observe(document.body, { childList: true, subtree: true })
  })
  return () => page.evaluate(() => (window as unknown as { __mostBubbles: number }).__mostBubbles)
}

for (const { name, query } of INTERFACES) {
  test(`T1 in ${name}: a pointer at rest on the first shape button is told what the shape is and how it is added; a click through the card picks the shape up`, async ({ page }) => {
    await openApp(page, query)
    const agents = groupButton(page, 'Agents')
    await expect(agents).toHaveAttribute('aria-label', 'Agents. Click to add Ephemeral agent. Hold, right-click or press Right for all 20')

    const box = await rest(page, agents)
    await expect(card(page)).toBeVisible()
    await expect(bubbles(page)).toHaveCount(1)
    expect(await shownLines(page)).toEqual([
      'name: Ephemeral agent',
      'is: Spins up for one task, then goes away.',
      `with: ${WITH}`,
      `add: ${ADD}`,
      'more: One of 20 in Agents. Hold or right-click for all.',
      `pack: ${packSentence('agents')}`,
    ])
    // No line about keys for a hand that rests a pointer: for it the Right arrow moves the selected shape.
    await expect(line(page, 'keys')).toBeHidden()
    await expect(line(page, 'name')).toHaveCSS('font-weight', '700')

    // Right of the button and off it, whole in the window.
    const at = (await bubbles(page).boundingBox())!
    expect(at.x).toBeGreaterThanOrEqual(box.x + box.width)
    expect(at.width).toBeLessThanOrEqual(280)
    expect(at.y).toBeGreaterThanOrEqual(0)
    expect(at.y + at.height).toBeLessThanOrEqual(720)

    // The next button's card comes almost at once: well inside the 450 ms a first rest takes.
    await rest(page, groupButton(page, 'Agent processes'))
    await page.waitForTimeout(250)
    expect(await shownLines(page)).toEqual([
      'name: Agent loop',
      'is: Think, act, look at the result, repeat until the job is done.',
      `add: ${ADD}`,
      'more: One of 13 in Agent processes. Hold or right-click for all.',
      `pack: ${packSentence('agent-processes')}`,
    ])
    await expect(bubbles(page)).toHaveCount(1)

    // A click while a card is up: the card goes, and the shape is in hand as it always was.
    await rest(page, agents)
    await expect(line(page, 'name')).toHaveText('Ephemeral agent')
    await page.mouse.down()
    await expect(bubbles(page)).toHaveCount(0)
    await page.mouse.up()
    expect(await inHand(page)).toBe('ephemeral-agent')
  })

  test(`T4 in ${name}: by keys alone the card stands at once, says the way by keys, goes at Escape, and stands again when Escape closes the open group`, async ({ page }) => {
    await openApp(page, query)
    await keysToAgents(page)

    await expect(card(page)).toBeVisible()
    await expect(bubbles(page)).toHaveCount(1)
    await expect(line(page, 'name')).toHaveText('Ephemeral agent')
    await expect(line(page, 'keys')).toBeVisible()
    await expect(line(page, 'keys')).toHaveText(KEYS)
    expect((await shownLines(page)).at(-1)).toBe(`keys: ${KEYS}`)

    // Escape puts the card away and, as before this card, hands the keyboard to the stage.
    await page.keyboard.press('Escape')
    await expect(bubbles(page)).toHaveCount(0)
    expect(await focusName(page)).toBeNull()

    // Again; the Right arrow opens the group with no card, and the line under the tiles follows the arrows.
    await keysToAgents(page)
    await expect(card(page)).toBeVisible()
    await page.keyboard.press('ArrowRight')
    const foot = page.locator('.rail-flyout [data-flyout-detail]')
    await expect(foot).toBeVisible()
    await expect(bubbles(page)).toHaveCount(0)
    await expect(foot.locator('.rail-flyout__foot-name')).toHaveText('Ephemeral agent')
    await expect(foot.locator('[data-help-line="with"]')).toHaveText(WITH)
    await page.keyboard.press('ArrowRight')
    await expect(foot.locator('.rail-flyout__foot-name')).toHaveText('Always-on agent')
    await expect(bubbles(page)).toHaveCount(0)

    // Escape closes the group: the keyboard is back on its button and the card stands again.
    await page.keyboard.press('Escape')
    await expect(foot).toHaveCount(0)
    await expect.poll(() => focusName(page)).toContain('Agents.')
    await expect(card(page)).toBeVisible()
    await expect(line(page, 'keys')).toBeVisible()

    // Enter picks the shape up.
    await page.keyboard.press('Enter')
    await expect(bubbles(page)).toHaveCount(0)
    expect(await inHand(page)).toBe('ephemeral-agent')
  })
}

test('all 23 shape buttons say a name and a sentence, and at no moment do two labels stand at once', async ({ page }) => {
  await openApp(page, SAMPLE)
  const most = await watchBubbles(page)
  // The 22 packs of the rail and the basic shapes.
  const buttons = page.locator('button.rail__group')
  await expect(buttons).toHaveCount(23)

  const said: string[] = []
  for (let at = 0; at < 23; at++) {
    const button = buttons.nth(at)
    // Sixteen of the packs are under the fold of the rail: the list is scrolled to them, as a wheel would.
    await button.scrollIntoViewIfNeeded()
    await rest(page, button)
    await expect(card(page)).toBeVisible()
    const shows = await button.getAttribute('data-shows')
    const pack = await button.getAttribute('data-family')
    const lines = await shownLines(page)
    // A pack's button ends with what the pack is; "Basic shapes" is no pack.
    const expected = pack === null ? ['name', 'is', 'add', 'more'] : ['name', 'is', 'add', 'more', 'pack']
    expect(lines.map((one) => one.split(':')[0]).filter((one) => one !== 'with' && one !== 'key'), shows ?? '').toEqual(expected)
    expect(lines[0].length, shows ?? '').toBeGreaterThan('name: '.length)
    expect(lines.find((one) => one.startsWith('is: '))!.length, shows ?? '').toBeGreaterThan('is: .'.length)
    if (lines.some((one) => one.startsWith('with: '))) said.push(pack ?? 'Basic shapes')
  }

  // Only the packs whose first shape is offered something beside it say what it goes with: one that runs as an agent, a channel, a trigger or a model.
  expect(said).toEqual(['Agents', 'Channels', 'Triggers', 'Workflows', 'Harnesses', 'Kiro', 'Strands', 'Models'])
  expect(await most()).toBe(1)
  // Nothing of the rail says anything through the browser's own tooltip.
  await expect(page.locator('.app__rail [title]')).toHaveCount(0)
})

test('T2: inside an open group the label over a tile stays, and the line under the tiles also says what the shape usually goes with', async ({ page }) => {
  await openApp(page, SAMPLE)
  await groupButton(page, 'Agents').click({ button: 'right' })
  const foot = page.locator('.rail-flyout [data-flyout-detail]')
  await expect(foot).toBeVisible()
  await expect(page.locator('.rail-flyout [title]')).toHaveCount(0)

  await rest(page, page.locator('.rail-flyout [data-pick="orchestrator"]'))
  await expect(foot.locator('.rail-flyout__foot-name')).toHaveText('Orchestrator')
  await expect(foot.locator('[data-help-line="with"]')).toHaveText(WITH)
  // The label over the tile, as it always was: the tile's sentence, and no card.
  await expect(bubbles(page)).toHaveCount(1)
  await expect(card(page)).toHaveCount(0)
  const height = (await foot.boundingBox())!.height
  // The line stands on one line of the foot.
  const lineBox = (await foot.locator('[data-help-line="with"]').boundingBox())!
  expect(lineBox.height).toBeLessThan(20)

  // A zone goes with nothing: its line is empty and the foot is as high, so nothing moves.
  await rest(page, page.locator('.rail-flyout [data-pick="agent-runtime"]'))
  await expect(foot.locator('.rail-flyout__foot-name')).toHaveText('Agent runtime')
  await expect(foot.locator('[data-help-line="with"]')).toHaveText('')
  expect((await foot.boundingBox())!.height).toBe(height)

  // As high while a search leaves the zone alone.
  await page.keyboard.type('runtime')
  await expect(page.locator('.rail-flyout [data-pick]')).toHaveCount(1)
  expect((await foot.boundingBox())!.height).toBe(height)
})

test('no card stands beside an open group, and with the keyboard on one button a pointer at rest on another gets one card that says nothing of keys', async ({ page }) => {
  await openApp(page, SAMPLE)
  const people = groupButton(page, 'People')

  // "Agents" is open and the pointer rests on "People": its card would lie on the open group's first tiles.
  await groupButton(page, 'Agents').click({ button: 'right' })
  await expect(page.locator('.rail-flyout')).toBeVisible()
  await rest(page, people)
  await expect(card(page)).toHaveCount(1)
  await expect(card(page)).toBeHidden()
  expect(await shownLines(page)).toEqual([])

  // The group closed, the same rest shows the card.
  await page.keyboard.press('Escape')
  await expect(page.locator('.rail-flyout')).toHaveCount(0)
  await page.mouse.move(700, 300)
  await rest(page, people)
  await expect(line(page, 'name')).toHaveText('Developer')
  await expect(card(page)).toBeVisible()
  await page.mouse.move(700, 300)
  await expect(bubbles(page)).toHaveCount(0)

  // The keyboard on "Agents", its card up; the pointer comes to rest on "Channels".
  await keysToAgents(page)
  await expect(line(page, 'keys')).toBeVisible()
  await rest(page, groupButton(page, 'Channels'))
  await expect(line(page, 'name').filter({ hasText: 'Slack' })).toBeVisible()
  const shown = await shownLines(page)
  expect(shown.filter((one) => one.startsWith('name: '))).toEqual(['name: Slack'])
  expect(shown.filter((one) => one.startsWith('keys: '))).toEqual([])
})

test('T3: the button of "Basic shapes" names the shape it adds with its key, and follows the shape used last', async ({ page }) => {
  await openApp(page, SAMPLE)
  const basic = basicButton(page)
  await basic.scrollIntoViewIfNeeded()
  await rest(page, basic)
  await expect(card(page)).toBeVisible()
  expect(await shownLines(page)).toEqual([
    'name: Rounded box',
    'key: R',
    'is: A step, service or any generic thing.',
    `add: ${ADD}`,
    'more: One of 15 in Basic shapes. Hold or right-click for all.',
  ])

  // "Text" from the group, onto the stage: the button shows it from then on.
  await basic.click({ button: 'right' })
  await page.locator('.rail-flyout [data-pick="text"]').click()
  expect(await inHand(page)).toBe('text')
  await page.mouse.click(700, 420)
  await page.keyboard.press('Escape')
  await expect(basic).toHaveAttribute('data-shows', 'text')

  await page.mouse.move(700, 300)
  await rest(page, basic)
  await expect(card(page)).toBeVisible()
  expect((await shownLines(page)).slice(0, 3)).toEqual(['name: Text', 'key: T', 'is: Free text on the layer.'])
})

test('T6: the other buttons of the rail keep their plain label', async ({ page }) => {
  await openApp(page, SAMPLE)
  await rest(page, page.locator('[data-rail="select"]'))
  await expect(bubbles(page)).toHaveCount(1)
  await expect(bubbles(page)).toContainText('Select. Pick, move and resize things')
  await expect(card(page)).toHaveCount(0)
})

test('while presenting there is no rail and so no card', async ({ page }) => {
  await openApp(page, `${SAMPLE}&present=1`)
  await expect(groupButton(page, 'Agents')).toBeHidden()
  await page.mouse.move(22, 225, { steps: 2 })
  await page.mouse.move(26, 229, { steps: 2 })
  await page.waitForTimeout(700)
  await expect(bubbles(page)).toHaveCount(0)
})
