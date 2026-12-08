import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A business case on one page: lead time, throughput and cost per change before and after, from the simulation,
 * as a PDF or a slide. It is for a solutions architect who designs factories with a room.
 *
 * In the workshop the architect asks what a change takes today, how many are done a day and what one costs,
 * types the numbers, and the page stands. Here a person does it with real keys on the examples, in a window of
 * 1280 x 720: through the real list of commands, through the dialog, and from Simulate's card.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SOFTWARE = 'sample=ai-software-factory&view=simulate'
const REVIEW = 'sample=review-bottleneck&view=simulate'

type Shown = { __arch3d: { useDoc: { getState: () => { doc: { factory?: { today?: unknown } } } }; runCommand: (id: string) => void } }
const today = (page: Page) => page.evaluate(() => (window as unknown as Shown).__arch3d.useDoc.getState().doc.factory?.today ?? null)

/** Opens the dialog through the list of commands, as a person who knows no key does. */
async function open(page: Page): Promise<void> {
  await page.keyboard.press('Control+k')
  await page.keyboard.type('business case')
  await expect(page.getByRole('option').first()).toContainText('Business case…')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-case="leadTime"]')).toBeFocused()
}

/** Types the four numbers of today and who gave them, by the keyboard alone: the cursor starts in "A change takes". */
async function typeToday(page: Page, numbers: readonly string[] = ['9 days', '3', '410', '6 h']): Promise<void> {
  for (const words of numbers) {
    await page.keyboard.type(words)
    await page.keyboard.press('Tab')
  }
}

/** The page as its plain lines, once it stands. */
async function lines(page: Page): Promise<string[]> {
  const picture = page.locator('[data-case="picture"]')
  await expect(picture).toBeVisible({ timeout: 30_000 })
  return ((await picture.getAttribute('aria-label')) ?? '').split('\n')
}

test('Ctrl+K, "business case": with nothing typed it says what is missing; four numbers by keys alone and the page stands; Enter saves one PDF; one undo takes today back', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  await expect(page.locator('[data-case="missing"]')).toHaveText('Type what a change takes today, or choose a kept run.')
  await expect(page.locator('[data-case="pdf"]')).toBeDisabled()

  await typeToday(page)
  const said = await lines(page)
  expect(said[0]).toBe('Business case: AI software factory')
  expect(said).toContain('Lead time of a change: today 9 days (given); with the factory 1 h (1.4 h when slow) (simulated): about 9 days sooner.')
  // The factory kept up with what was sent: no gain is printed, and the load is said as the assumption it is.
  expect(said).toContain('Changes done a day: today 3 (given); with the factory 11 of 13 sent (simulated): it kept up with what was sent.')
  expect(said).toContain('- Assumed: 13 changes are sent a working day. The factory kept up; it was not asked for more.')
  // People are priced on no shape: machines' money beside people's time, and no difference in money.
  expect(said.find((line) => line.startsWith('Cost of a change'))).toMatch(/with the factory \$1\.52 of machines and .* of people \(simulated\)\.$/)
  expect(said).toContain("- Today's numbers were typed; nobody is named as their source.")

  // It reads from the back of a room: on the page of 960 x 540 every figure is 34 px, the names 20, the lines 14.
  const sizes = await page.locator('[data-case="picture"] text').evaluateAll((all) => all.map((one) => [one.getAttribute('data-case-part'), Number(one.getAttribute('font-size'))] as const))
  const of = (part: string): number[] => sizes.filter(([name]) => name === part).map(([, size]) => size)
  expect(Math.min(...of('figure'))).toBeGreaterThanOrEqual(34)
  expect(Math.min(...of('name'))).toBeGreaterThanOrEqual(20)
  expect(Math.min(...of('line'))).toBeGreaterThanOrEqual(14)

  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  expect(download.suggestedFilename()).toBe('AI software factory - business case.pdf')
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
  expect(await today(page)).toEqual({ leadTime: 777_600, perDay: 3, costPerDone: 410, peopleTime: 21_600 })
  await page.keyboard.press('Control+z')
  await expect.poll(() => today(page)).toBeNull()
})

test('the button "Business case…" stands in Simulate\'s card as it opens, folded, and opens the dialog; with nothing typed Esc closes at once, "Done" keeps what was typed', async ({ page }) => {
  await openApp(page, SOFTWARE)
  const card = page.getByTestId('simulate-card')
  await expect(card).toHaveAttribute('data-form', 'short')
  await card.locator('[data-part="case"]').click()
  await expect(page.locator('[data-case="leadTime"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
  expect(await today(page)).toBeNull()

  await card.locator('[data-part="case"]').click()
  await page.keyboard.type('9 days')
  await page.locator('[data-case="done"]').click()
  expect(await today(page)).toEqual({ leadTime: 777_600 })
})

test('three typed numbers are never dropped in silence: Esc, the "x" and a press beside the dialog each ask once and the numbers stand; "Discard them" empties the form; a second Esc closes without them', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  const numbers = ['9 days', '3', '410']
  await typeToday(page, numbers)
  const typed = () => Promise.all(['leadTime', 'perDay', 'costPerDone'].map((field) => page.locator(`[data-case="${field}"]`).inputValue()))
  const asks = page.locator('[data-case="asks"]')
  const ways = [() => page.keyboard.press('Escape'), () => page.locator('.k-dialog__head button').click(), () => page.mouse.click(12, 360)]
  for (const leave of ways) {
    await leave()
    await expect(asks).toContainText('What you typed is not kept yet.')
    await expect(asks.getByRole('button', { name: 'Discard them' })).toBeVisible()
    expect(await typed()).toEqual(numbers)
    // Going on typing answers the question: it is asked again at the next way out.
    await page.locator('[data-case="from"]').pressSequentially('N')
    await expect(asks).toBeHidden()
  }
  expect(await today(page)).toBeNull()

  // "Discard them" is the person's own word: the form is as the file has it, and Esc then closes at once.
  await page.keyboard.press('Escape')
  await page.locator('[data-case="discard"]').click()
  expect(await typed()).toEqual(['', '', ''])
  await expect(page.locator('[data-case="leadTime"]')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)

  // Asked, a second Esc closes without the numbers: nothing was written.
  await open(page)
  await typeToday(page, numbers)
  await page.keyboard.press('Escape')
  await expect(asks).toContainText('Esc again closes without it')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
  expect(await today(page)).toBeNull()
})

test('a kept number comes back as the number that was given: "40 h", a sum with cents and "100 min" open again as typed, the page says the same, Esc asks nothing and "Done" writes nothing', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  await typeToday(page, ['40 h', '3', '1250.75', '100 min'])
  const typed = await lines(page)
  await page.locator('[data-case="done"]').click()
  const kept = { leadTime: 144_000, perDay: 3, costPerDone: 1250.75, peopleTime: 6000 }
  expect(await today(page)).toEqual(kept)

  await open(page)
  for (const [field, words] of [['leadTime', '40 h'], ['costPerDone', '$1,250.75'], ['peopleTime', '100 min']]) await expect(page.locator(`[data-case="${field}"]`)).toHaveValue(words)
  expect(await lines(page)).toEqual(typed)
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
  expect(await today(page)).toEqual(kept)

  await open(page)
  await page.locator('[data-case="done"]').click()
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
  expect(await today(page)).toEqual(kept)
})

test('a number the page cannot take is refused at its field and never printed as given: a time over a year, a number alone in a time field; "2,5" changes a day are two and a half', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  await typeToday(page, ['400 days', '2,5', '410'])
  const reason = page.locator('[data-case="reason"]')
  await expect(reason).toHaveText('"A change takes" is not taken. The most this field takes is 366 days.')
  await expect(page.locator('[data-case="pdf"]')).toBeDisabled()
  const said = await lines(page)
  expect(said.join('\n')).not.toMatch(/366 days|400 days/)
  expect(said.find((line) => line.startsWith('Changes done a day'))).toContain('today 2.5 (given)')

  await page.locator('[data-case="leadTime"]').fill('9')
  await expect(reason).toHaveText('"A change takes" is not taken. Say the unit too, such as 9 days or 9 h.')
  await page.locator('[data-case="leadTime"]').fill('366 days')
  await expect(reason).toHaveText(/^Enter saves the PDF/)
  expect((await lines(page)).find((line) => line.startsWith('Lead time'))).toContain('today 366 days (given)')
})

test('a factory that falls behind: the page says what it can do a day, what was sent, and the difference from today', async ({ page }) => {
  await openApp(page, REVIEW)
  await open(page)
  await typeToday(page)
  const said = await lines(page)
  expect(said).toContain('Changes done a day: today 3 (given); with the factory 22 a day (108 of 704 sent) (simulated): about 19 more a day.')
  expect(said).toContain('- Assumed: 141 changes are sent a working day. More was sent than it finished: this is what the factory can do.')
})

test('"An hour of a person costs" prices people\'s time on the page: one sum, its difference, of which people; emptied, the two stand side by side again', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  await typeToday(page)
  await page.keyboard.type('80')
  await expect.poll(async () => (await lines(page)).find((line) => line.startsWith('Cost of a change'))).toMatch(/with the factory \$\d+\.\d\d of which people \$\d+\.\d\d \(simulated\): about \$40\d less\.$/)
  expect(await lines(page)).toContain("- People's time is priced at $80 an hour, as typed.")
  await page.locator('[data-case="personHour"]').fill('')
  await expect.poll(async () => (await lines(page)).find((line) => line.startsWith('Cost of a change'))).toMatch(/of machines and .* of people \(simulated\)\.$/)
})

test('in Basic, which has no run, the command is greyed and opens nothing', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&app=basic')
  await page.evaluate(() => (window as unknown as Shown).__arch3d.runCommand('deliver.case'))
  await expect(page.locator('[data-case="page"]')).toHaveCount(0)
})

test('the kept way: a kept run chosen as today gives lead time, cost and people\'s time; the drawing was redrawn since, and nothing warns of it', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await expect(page.getByTestId('simulate-card')).toContainText('11 of 13')
  // Today's factory was run and kept; then the drawing was redrawn (here: a shape renamed).
  await page.evaluate(() => (window as unknown as Shown).__arch3d.runCommand('run.keep'))
  await page.evaluate(() => {
    const { useDoc } = (window as unknown as { __arch3d: { useDoc: { getState: () => { apply: (recipe: (draft: { nodes: Record<string, { label: string }> }) => void) => void } } } }).__arch3d
    useDoc.getState().apply((draft) => {
      const first = Object.values(draft.nodes)[0]
      first.label = `${first.label}, redrawn`
    })
  })
  await open(page)
  await page.locator('[data-case="perDay"]').fill('3')
  await page.getByLabel('or use a kept run as today').click()
  await page.getByRole('option').nth(1).click()
  const said = await lines(page)
  expect(said.find((line) => line.startsWith('- Lead time, cost'))).toMatch(/^- Lead time, cost and people's time: the run '.+', kept on \d+ \w+ \d{4}, of the drawing as it was then\. Changes a day: typed, nobody is named as their source\.$/)
  expect(said.find((line) => line.startsWith('Lead time of a change'))).toContain('today 1 h (a kept run)')
  expect(said.join('\n')).not.toMatch(/changed since|stale|no longer/i)
})

test('nothing is saved while it cannot be: the greyed buttons say why, a field that cannot be read saves neither a page nor the file; read again, the year multiplies what is printed', async ({ page }) => {
  await openApp(page, SOFTWARE)
  await open(page)
  const reason = page.locator('[data-case="reason"]')
  await expect(reason).toHaveText('Type what a change takes today, or choose a kept run.')
  await expect(page.locator('[data-case="pdf"]')).toHaveAttribute('title', 'Type what a change takes today, or choose a kept run.')
  await expect(page.locator('[data-case="pdf"]')).toHaveAttribute('aria-describedby', (await reason.getAttribute('id')) ?? '')

  await typeToday(page, ['9 days', 'three', '410', '36 h'])
  await expect(reason).toHaveText('"Changes done a day" is not taken. Type a number over 0.')
  for (const button of ['pdf', 'copy', 'done']) await expect(page.locator(`[data-case="${button}"]`)).toBeDisabled()
  await page.locator('[data-case="leadTime"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-case="page"]')).toBeVisible()
  expect(await today(page)).toBeNull()

  await page.locator('[data-case="perDay"]').fill('3')
  await page.locator('[data-case="workingDays"]').fill('220')
  await expect(reason).toHaveText(/^Enter saves the PDF/)
  await expect.poll(async () => (await lines(page)).find((line) => line.startsWith('- By the year'))).toBe("- By the year: 220 working days x 11 changes a day = 2,420 changes; 2,420 x 36 h of people's time less each = 87,120 h less.")
  // People's time of a day and more stays in hours: a person's "1.5 days" would read as working days.
  expect(await lines(page)).toContain("People's time a change: today 36 h (given); with the factory 4.6 min (simulated): about 36 h less.")

  // One piece of work, on shapes with no numbers: no gain is said in any row, people's time too.
  await page.getByLabel('With the factory: scenario').click()
  await page.getByRole('option', { name: 'A routine files its own task' }).click()
  await expect.poll(async () => (await lines(page)).find((line) => line.startsWith("People's time"))).toBe("People's time a change: today 36 h (given); with the factory 0 s (simulated): no gain is said: no time of people is set on the shapes this work passes.")
})
