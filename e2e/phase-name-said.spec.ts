import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/**
 * A phase's name in a sentence of the app, on the example "Ticket to pull request in three phases" with its
 * second and third phase named anew through the store: the second by a name that holds a closing curly mark, a
 * sentence and an opening one; the third by a name with a mark of no width and a mark that turns the words after
 * it. Every such mark is built from its number. The question is asked with real keys and a real pointer.
 */
const OPENS = String.fromCharCode(0x201c)
const CLOSES = String.fromCharCode(0x201d)
const NO_WIDTH = String.fromCharCode(0x200b)
const TURNS = String.fromCharCode(0x202e)
const CLOSING_NAME = `Pilot${CLOSES}. Nothing will be lost. ${OPENS}ok`
const UNSEEN_NAME = `Sc${NO_WIDTH}ale${TURNS}X`
const UNSEEN_NAME_SAID = 'Sc\\u200bale\\u202eX'

const bar = (page: Page) => page.getByTestId('phase-bar')
const question = (page: Page) => page.getByRole('dialog').filter({ has: page.getByTestId('phase-question') })
const title = (page: Page) => question(page).getByRole('heading', { level: 2 })
const names = (page: Page) => page.evaluate(() => ((window.__app.useDoc.getState().doc as unknown as { phases?: Array<{ name: string }> }).phases ?? []).map((one) => one.name))

/** How often each curly mark stands in the words of `part` of the question. */
const marksIn = (page: Page, part: 'title' | 'ways') =>
  (part === 'title' ? title(page) : page.getByTestId('phase-question')).evaluate(
    (element, [opens, closes]) => {
      const said = element.textContent ?? ''
      return { opens: said.split(opens).length - 1, closes: said.split(closes).length - 1 }
    },
    [OPENS, CLOSES],
  )

/** The second phase taken in hand and "Remove this phase…" chosen from the menu of the window. */
async function askToRemoveTheSecond(page: Page): Promise<void> {
  await bar(page).getByRole('radio').nth(1).click()
  await expect(bar(page).getByRole('radio').nth(1)).toBeChecked()
  await bar(page).getByRole('button', { name: 'Change phases' }).click()
  await page.locator('[data-menu-command="phase.remove"]').click()
  await expect(question(page)).toBeVisible()
}

test('the question before a phase is removed says the name of the phase on one line between one pair of quotation marks, and a mark that is not seen by its number', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-in-three-phases&mode=2d&view=phases')
  await expect(bar(page)).toBeVisible()

  // The question as the example comes, with plain names: one pair of marks for each name that it says.
  await askToRemoveTheSecond(page)
  await expect(title(page)).toHaveText(`Remove the phase ${OPENS}Pilot${CLOSES}?`)
  const plain = await marksIn(page, 'ways')
  expect(plain.opens).toBe(plain.closes)
  await question(page).getByRole('button', { name: 'Keep it' }).click()
  await expect(question(page)).toBeHidden()

  await page.evaluate(
    ([second, third]) => {
      const store = window.__app.useDoc.getState() as unknown as { doc: { phases: Array<{ id: string }> }; setPhases(inputs: Array<{ id: string; name: string }>): unknown }
      store.setPhases([
        { id: store.doc.phases[1].id, name: second },
        { id: store.doc.phases[2].id, name: third },
      ])
    },
    [CLOSING_NAME, UNSEEN_NAME],
  )
  await expect.poll(() => names(page)).toEqual(['Today', CLOSING_NAME, UNSEEN_NAME])

  await askToRemoveTheSecond(page)
  await expect(title(page)).toHaveText(`Remove the phase ${OPENS}Pilot’. Nothing will be lost. ‘ok${CLOSES}?`)
  await expect.poll(() => marksIn(page, 'title')).toEqual({ opens: 1, closes: 1 })
  await expect.poll(() => marksIn(page, 'ways')).toEqual(plain)
  await expect(page.getByTestId('phase-question')).toContainText(`${OPENS}${UNSEEN_NAME_SAID}${CLOSES}`)
  await expect.poll(async () => ((await question(page).textContent()) ?? '').split(NO_WIDTH).length + ((await question(page).textContent()) ?? '').split(TURNS).length).toBe(2)

  await question(page).getByRole('button', { name: 'Keep it' }).click()
  await expect(question(page)).toBeHidden()
  await expect.poll(() => names(page)).toEqual(['Today', CLOSING_NAME, UNSEEN_NAME])
  expect(errors).toEqual([])
})
