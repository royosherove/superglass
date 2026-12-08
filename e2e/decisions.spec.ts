import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * Decision records on the diagram: why this choice was made and what else was considered, shown on hover and
 * exported. They are for a solutions architect who designs factories with a room and presents them.
 *
 * The moment the room agrees, the architect writes the decision at the shape WITHOUT LEAVING THE KEYBOARD: Ctrl+K,
 * "decision", a title, Tab, why, Ctrl+Enter. The shape then wears a small tag "D1" in Build, its card says the
 * decision in every view and in Basic, and "Decisions…" lists them all and goes to their shapes. Here a person
 * does it with real keys and a real pointer on the example "AI software factory", in a window of 1280 x 720.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SAMPLE = 'sample=ai-software-factory'
const TAG = '[data-decision-tag]'
const ROW = '[data-decisions="row"]'
const TITLE = 'Every model is reached through one gateway'

interface Shape {
  id: string
  label: string
}
interface Written {
  number: number
  title: string
  state: string
  why?: string
  considered?: Array<{ what: string; why?: string }>
  follows?: string
  by?: string
  on?: string
  about: Array<{ node?: string; name: string }>
}

const shapeNamed = (page: Page, name: string) =>
  page.evaluate((name) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Shape[]).find((node) => node.label.replace(/\s+/g, ' ').trim() === name)!.id, name)
const select = (page: Page, id: string) => page.evaluate((id) => window.__arch3d.useUI.getState().select({ nodeIds: [id], edgeIds: [] }), id)
const records = (page: Page) => page.evaluate(() => ((window.__arch3d.useDoc.getState().doc as { decisions?: { records: unknown[] } }).decisions?.records ?? null) as Written[] | null)
const inHand = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute('data-decisions') ?? document.activeElement?.textContent?.trim() ?? '')
const today = (page: Page) => page.evaluate(() => new Date().toLocaleDateString('en-CA'))
/** How many rows of the list are seen whole. */
const rowsSeen = (page: Page) =>
  page.evaluate((row) => {
    const list = document.querySelector('[data-decisions="list"]')!.getBoundingClientRect()
    return [...document.querySelectorAll(row)].map((el) => el.getBoundingClientRect()).filter((box) => box.top >= list.top - 0.5 && box.bottom <= list.bottom + 0.5).length
  }, ROW)
/** The head of a section of the Design tab that is shown. */
const sectionHead = (page: Page, title: string) => page.locator('[data-testid="inspector"] .k-section:not(.insp-off) .k-section__title').filter({ hasText: title }).first()

/** Opens the list of commands, types, and runs the row that begins with these words: by the arrows and Enter. Answers how many rows stood above it. */
async function runFromList(page: Page, typed: string, row: string): Promise<number> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type(typed)
  const rows = page.getByRole('option')
  await expect(rows.filter({ hasText: row }).first()).toBeVisible()
  const above = (await rows.allTextContents()).findIndex((text) => text.trim().startsWith(row))
  for (let n = 0; n < above; n++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  return above
}

/** Decisions written as a script writes them: one about each shape named, D1 with a why and what was considered. */
const decide = (page: Page, shapes: string[], many = 0) =>
  page.evaluate(
    ({ shapes, many, title }) => {
      window.__arch3d.useDoc.getState().apply((draft: { decisions?: unknown }) => {
        const about = (id: string) => [{ node: id, name: 'named anew by the store' }]
        const written = shapes.map((id, n) => ({
          id: `dec_e2e${n}`,
          number: n + 1,
          title: n === 0 ? title : `Decision ${n + 1} of the room`,
          state: 'decided',
          why: n === 0 ? 'Keys, limits and logs live in one place.' : `Because of reason${n + 1}.`,
          considered: n === 0 ? [{ what: 'Each agent calls its model directly', why: 'No one place to rotate a key' }, { what: 'A sidecar' }] : undefined,
          about: about(id),
        }))
        const more = Array.from({ length: many }, (_, n) => ({ id: `dec_more${n}`, number: shapes.length + n + 1, title: `One of many ${n + 1}`, state: 'proposed', about: [] }))
        draft.decisions = { given: written.length + more.length, records: [...written, ...more] }
      })
    },
    { shapes, many, title: TITLE },
  )

test('a decision is written at a shape by the keyboard alone, shows as a tag, and is one undo step', async ({ page }) => {
  const errors = await openApp(page, SAMPLE)
  const gateway = await shapeNamed(page, 'LLM gateway')
  await select(page, gateway)

  // "Add a decision…" stands among the first three rows for "decision" (a shape named "Decision" and a kind lead today).
  expect(await runFromList(page, 'decision', 'Add a decision…')).toBeLessThanOrEqual(2)
  await expect(page.locator('[data-decisions="title"]')).toBeFocused()
  await expect(page.locator('[data-decisions="about"]')).toContainText('LLM gateway')
  await page.keyboard.type(TITLE)
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-decisions="why"]')).toBeFocused()
  await page.keyboard.type('Keys, limits and logs live in one place.')
  await page.keyboard.press('Control+Enter')

  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
  expect(await records(page)).toEqual([expect.objectContaining({ number: 1, title: TITLE, state: 'decided', why: 'Keys, limits and logs live in one place.', on: await today(page), about: [{ node: gateway, name: 'LLM gateway' }] })])
  // Seen from as far as the drawing opens, the tag is a plain plate: a reader hears what it stands for.
  await expect(page.locator(TAG)).toHaveAccessibleName(`D1 Decided: ${TITLE}. Press to open the decision.`)
  expect(await page.locator(TAG).getAttribute('data-decision-tag')).toBe(gateway)

  await page.keyboard.press('Control+z')
  expect(await records(page)).toBeNull()
  await expect(page.locator(TAG)).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  expect((await records(page))?.map((record) => record.number)).toEqual([1])
  await expect(page.locator(TAG)).toHaveCount(1)
  expect(errors).toEqual([])
})

test('the tag is a small plain plate while the drawing is seen from far and says "D1" at 100 per cent and nearer; a press on it opens the list at its record', async ({ page }) => {
  const errors = await openApp(page, `${SAMPLE}&mode=2d`)
  const gateway = await shapeNamed(page, 'LLM gateway')
  await decide(page, [gateway])
  // Brought to the middle of the stage as the list goes to it, then let go: it stays in sight at every zoom.
  await runFromList(page, 'Decisions…', 'Decisions…')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([gateway])
  await page.keyboard.press('Escape')
  await viewAtRest(page)

  /**
   * Sets the zoom by the camera's own call and waits until the stage shows it: what is held is the tag at a zoom,
   * not the wheel. The camera has its zoom at once, but a tag takes its room in the drawing after: a width read
   * before the read-out says the zoom and the view rests is the width the tag had at the zoom before.
   */
  const zoomTo = async (percent: number) => {
    await page.evaluate((percent) => {
      const { camera } = window.__arch3d.bridge
      camera.zoomBy(percent / camera.getZoomPercent(), { animate: false })
    }, percent)
    await expect.poll(() => ui<number>(page, 'zoomPercent')).toBe(percent)
    await viewAtRest(page)
  }
  const tag = page.locator(TAG)
  const across = async () => Math.round((await tag.boundingBox())!.width)

  await zoomTo(100)
  await expect(tag).toHaveText('D1')
  const full = await across()
  await zoomTo(200)
  await expect(tag).toHaveText('D1')
  expect(await across(), 'never larger than at 100 per cent').toBe(full)

  await zoomTo(25)
  await expect(tag, 'its letters could not be read: a plain plate').toHaveText('')
  await expect(tag, 'a reader still hears the decision').toHaveAccessibleName(`D1 Decided: ${TITLE}. Press to open the decision.`)
  await expect.poll(across).toBeLessThanOrEqual(full / 2)
  expect(await across()).toBeGreaterThanOrEqual(8)

  await zoomTo(100)
  await expect(tag).toHaveText('D1')
  await tag.click()
  await expect.poll(() => ui<string | null>(page, 'dialog')).toBe('decisions')
  await expect(page.locator(`${ROW}[aria-selected="true"]`)).toContainText(TITLE)
  await page.keyboard.press('Escape')
  expect(errors).toEqual([])
})

test('Tab walks the form in the order of the page, and a form with no title says why it is not saved', async ({ page }) => {
  await openApp(page, SAMPLE)
  await runFromList(page, 'add a decision', 'Add a decision…')
  await expect(page.locator('[data-decisions="title"]')).toBeFocused()
  await expect(page.locator('[data-decisions="about"]')).toContainText('The whole drawing')

  const stops = [await inHand(page)]
  for (let n = 0; n < 9; n++) {
    await page.keyboard.press('Tab')
    stops.push(await inHand(page))
  }
  // Fields alone: no button stands between two of them ("Add another" and an option's "x" have keys of their own).
  expect(stops).toEqual(['title', 'why', 'considered-what', 'considered-why', 'follows', 'Decided', 'by', 'on', 'on'].concat(stops[9]))

  await page.keyboard.press('Control+Enter')
  await expect(page.locator('[data-decisions="says"]')).toContainText('A decision needs "What was decided".')
  expect(await ui<string | null>(page, 'dialog')).toBe('decisions')
  await page.keyboard.press('Escape')
  expect(await records(page)).toBeNull()
})

test('the blind road: two things considered, then ONE Tab and typing on: every sentence lands in its field and is saved', async ({ page }) => {
  await openApp(page, SAMPLE)
  await runFromList(page, 'add a decision', 'Add a decision…')
  const typedThen = async (words: string, key = 'Tab') => {
    await page.keyboard.type(words)
    await page.keyboard.press(key)
  }
  await typedThen(TITLE)
  await typedThen('Keys, limits and logs live in one place.')
  await typedThen('Each agent calls its model directly')
  // Enter in an option hands the keys to a new row.
  await typedThen('No one place to rotate a key', 'Enter')
  await expect(page.locator('[data-decisions="considered-what"]').nth(1)).toBeFocused()
  await typedThen('A sidecar beside every agent')
  await typedThen('Twelve things to patch')
  await typedThen('Every team asks the gateway for a key')
  expect(await inHand(page)).toBe('Decided')
  await page.keyboard.press('Tab')
  await page.keyboard.type('Ann')
  await page.keyboard.press('Control+Enter')

  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
  const [written] = (await records(page)) ?? []
  expect(written.considered).toEqual([
    { what: 'Each agent calls its model directly', why: 'No one place to rotate a key' },
    { what: 'A sidecar beside every agent', why: 'Twelve things to patch' },
  ])
  expect(written.follows).toBe('Every team asks the gateway for a key')
  expect(written.by).toBe('Ann')
})

test('"Decisions…" lists them: a word of a why narrows the list, Enter goes to the shape, and 200 records still scroll under the keys', async ({ page }) => {
  await openApp(page, SAMPLE)
  const gateway = await shapeNamed(page, 'LLM gateway')
  const bedrock = await shapeNamed(page, 'AWS Bedrock')
  await decide(page, [gateway, bedrock], 198)

  expect(await runFromList(page, 'Decisions…', 'Decisions…')).toBe(0)
  await expect(page.locator('[data-decisions="search"]')).toBeFocused()
  await expect(page.locator(ROW)).toHaveCount(200)
  await expect(page.locator(ROW).first()).toContainText('LLM gateway')
  // Opened as the list, no form is open and the list takes the dialog's height: three rows only beside an open form.
  await expect(page.locator('[data-decisions="form"]')).toHaveCount(0)
  expect(await rowsSeen(page)).toBeGreaterThanOrEqual(12)

  // The arrows keep the row in hand in view, under a head that does not move.
  for (let n = 0; n < 30; n++) await page.keyboard.press('ArrowDown')
  const row = page.locator(`${ROW}[aria-selected="true"]`)
  await expect(row).toContainText('D31')
  const list = (await page.locator('[data-decisions="list"]').boundingBox())!
  const shown = (await row.boundingBox())!
  expect(shown.y).toBeGreaterThanOrEqual(list.y)
  expect(shown.y + shown.height).toBeLessThanOrEqual(list.y + list.height + 1)

  await page.keyboard.type('reason2')
  await expect(page.locator(ROW)).toHaveCount(1)
  await expect(page.locator(ROW)).toContainText('AWS Bedrock')
  await page.keyboard.press('Enter')
  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([bedrock])
})

test('Esc with typed words asks once before the dialog closes; with nothing typed it closes at once', async ({ page }) => {
  await openApp(page, SAMPLE)
  await runFromList(page, 'add a decision', 'Add a decision…')
  await expect(page.locator('[data-decisions="title"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()

  await runFromList(page, 'add a decision', 'Add a decision…')
  await expect(page.locator('[data-decisions="title"]')).toBeFocused()
  await page.keyboard.type(TITLE)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-decisions="says"]')).toContainText('Discard them')
  await expect(page.locator('.decisions__keys')).toContainText('Close without saving')
  expect(await ui<string | null>(page, 'dialog')).toBe('decisions')
  await expect(page.locator('[data-decisions="title"]')).toHaveValue(TITLE)
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<string | null>(page, 'dialog')).toBeNull()
  expect(await records(page)).toBeNull()
})

test('the fold of a selected shape that has a decision stands above "In a run", its head in view in a window 720 px high', async ({ page }) => {
  await openApp(page, SAMPLE)
  const gateway = await shapeNamed(page, 'LLM gateway')
  const bedrock = await shapeNamed(page, 'AWS Bedrock')
  await decide(page, [gateway])
  const top = async (title: string) => (await sectionHead(page, title).boundingBox())!.y

  await select(page, gateway)
  await expect(sectionHead(page, 'Decisions (1)')).toBeInViewport({ ratio: 1 })
  expect(await top('Decisions (1)')).toBeLessThan(await top('In a run'))
  // A shape with no decision: "In a run" keeps its place and the fold stands under it.
  await select(page, bedrock)
  await expect(sectionHead(page, 'Decisions (0)')).toBeVisible()
  expect(await top('Decisions (0)')).toBeGreaterThan(await top('In a run'))
})

test('the card of the shape says the decision in every view and in Basic; the tag is Build’s alone', async ({ page }) => {
  await openApp(page, SAMPLE)
  const gateway = await shapeNamed(page, 'LLM gateway')
  await decide(page, [gateway])
  // Brought onto the stage as the list goes to it, then let go.
  await runFromList(page, 'Decisions…', 'Decisions…')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([gateway])
  await page.waitForTimeout(1200)
  await page.keyboard.press('Escape')

  // A change of view or of interface moves the shape on the page for up to a second: its place is read at rest.
  const pointAtIt = async () => {
    await viewAtRest(page)
    const at = await shapeOnPage(page, gateway)
    await page.mouse.move(at.x - 60, at.y - 60)
    await page.mouse.move(at.x, at.y, { steps: 5 })
  }
  for (const [view, tags] of [['build', 1], ['story', 0], ['simulate', 0], ['observe', 0]] as const) {
    await page.evaluate((view) => window.__arch3d.useUI.getState().setFactoryView(view), view)
    await page.mouse.move(5, 400)
    await expect(page.locator(TAG)).toHaveCount(tags)
    await pointAtIt()
    const card = page.locator('.whatis')
    await expect(card, view).toContainText(`Decided: ${TITLE}`)
    await expect(card, view).toContainText('Keys, limits and logs live in one place.')
    await expect(card, view).toContainText('Considered: Each agent calls its model directly, A sidecar')
  }

  await page.mouse.move(5, 400)
  await page.evaluate(() => window.__arch3d.useUI.getState().setAppMode('basic'))
  await expect(page.locator(TAG)).toHaveCount(0)
  // Basic's stage takes its place first: the pointer goes to the shape where it stands then.
  await expect(async () => {
    await page.mouse.move(5, 400)
    await pointAtIt()
    await expect(page.locator('.whatis')).toContainText(`Decided: ${TITLE}`, { timeout: 1500 })
  }).toPass({ timeout: 20_000 })
})
