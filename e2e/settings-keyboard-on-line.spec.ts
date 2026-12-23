import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AGENT_VOICE_TITLE } from '../src/ui/settings/agentVoiceWords.ts'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'

/*
 * A command that opens Settings at a part leaves the keyboard on the line of that part, wherever the keyboard
 * was when the list of commands opened: in the message box of the chat or on the drawing. Escape gives the
 * keyboard back to where it was. On the stand-ins of the voice cases alone (e2e/voice/standIn.ts).
 */

/** The heading of the part of Settings, and the two commands as the list of commands titles them. */
const HEARS_TITLE = 'How the app hears'
const HEARING_TITLE = 'How the app hears…'
const CHOOSE_VOICE_TITLE = 'Choose a voice…'

const dialog = (page: Page): Locator => page.locator('.k-dialog.settings')
const box = (page: Page): Locator => page.locator('[data-agent-message]')
/** The line of a part: the button of its heading, by its exact name. */
const line = (page: Page, name: string): Locator => dialog(page).getByRole('button', { name, exact: true })

async function open(page: Page): Promise<void> {
  await madeMicrophone(page)
  await standInServer(page)
  await openOnWorkspaceDiagram(page)
}

/** The most rows that a person walks down for a command that the typed words found. */
const ROWS_WALKED = 8

/** Runs a command by the words a person types into the list of commands: the row that leads, or one a few arrows under it. */
async function runTyped(page: Page, typed: string, row: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+K')
  await page.keyboard.type(typed)
  const chosen = page.getByRole('option', { selected: true })
  await expect(chosen).toBeVisible()
  for (let walked = 0; walked < ROWS_WALKED && !(await chosen.textContent())?.includes(row); walked++) await page.keyboard.press('ArrowDown')
  await expect(chosen).toContainText(row)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toBeVisible()
}

test('“How the app hears…” run from the message box opens the line and leaves the keyboard on it; Escape gives the keyboard back to the box', async ({ page }) => {
  await open(page)
  await box(page).click()
  await expect(box(page)).toBeFocused()

  await runTyped(page, 'how the app hears', HEARING_TITLE)

  await expect(line(page, HEARS_TITLE)).toHaveAttribute('aria-expanded', 'true')
  await expect(line(page, HEARS_TITLE)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
  await expect(box(page)).toBeFocused()
})

test('“How the app hears…” run from the drawing leaves the keyboard on the line too', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Escape')
  await expect(box(page)).not.toBeFocused()

  await runTyped(page, 'how the app hears', HEARING_TITLE)

  await expect(line(page, HEARS_TITLE)).toHaveAttribute('aria-expanded', 'true')
  await expect(line(page, HEARS_TITLE)).toBeFocused()
})

test('the typed word “voice” finds the command that opens the choice of a voice: its line is open with the keyboard on it', async ({ page }) => {
  await open(page)
  await box(page).click()

  await runTyped(page, 'voice', CHOOSE_VOICE_TITLE)

  await expect(dialog(page).getByRole('tab', { selected: true })).toHaveText('Agent')
  await expect(line(page, AGENT_VOICE_TITLE)).toHaveAttribute('aria-expanded', 'true')
  await expect(line(page, AGENT_VOICE_TITLE)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(box(page)).toBeFocused()
})
