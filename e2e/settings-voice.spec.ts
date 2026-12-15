import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AGENT_VOICE_PART_ID, AGENT_VOICE_TITLE, BROWSER_DEFAULT, HEAR_IT, HEARD_SENTENCE, SEARCH_VOICES, VOICES_LIST } from '../src/ui/settings/agentVoiceWords.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'
import { ALBA, BRUNO, CHIARA, REMOTE, standInVoice, voiceAsked } from './voice/standInVoice.ts'

/**
 * The part "The agent's voice" of Settings, in a window of 1280 x 720, in the classic and in the simple
 * interface, by real keys and a real pointer. The browser's own voice is a stand-in that makes no sound.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
/** The key of this browser that keeps the chosen voice. */
const CHOSEN = 'superglass.voice.chosen'

const settings = (page: Page): Locator => page.locator('.k-dialog.settings')
const part = (page: Page): Locator => settings(page).locator(`[data-settings-part="${AGENT_VOICE_PART_ID}"]`)
const reads = (page: Page): Locator => part(page).locator('.settings__voice-reads')
const toggle = (page: Page): Locator => part(page).getByRole('switch')
const list = (page: Page): Locator => part(page).getByRole('listbox', { name: VOICES_LIST })
const rows = (page: Page): Locator => list(page).getByRole('option')
const keptKeys = (page: Page): Promise<number> => page.evaluate(() => window.localStorage.length)
const keptVoice = (page: Page): Promise<string | null> => page.evaluate((key) => window.localStorage.getItem(key), CHOSEN)
/** The title of the command that the switch is, read from the command. */
const aloudTitle = (page: Page): Promise<string> => page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'voice.aloud')!.title)

/** Tab goes on until the keyboard is on the thing. */
async function tabTo(page: Page, one: Locator): Promise<void> {
  const onIt = () => one.evaluate((el) => el === document.activeElement)
  for (let tabs = 0; tabs < 40 && !(await onIt()); tabs++) await page.keyboard.press('Tab')
  await expect(one).toBeFocused()
}

async function openOnAgent(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(settings(page)).toBeVisible()
  await toSettingsTab(page, 'Agent')
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface: Settings, Agent: the voices of this computer are listed and searched, a pick is kept and heard, and the switch is the row of the list of commands; a remote voice is in no row`, async ({ page }) => {
    // The page loads twice and Settings opens three times.
    test.slow()
    await standInVoice(page, [REMOTE, ALBA, BRUNO, CHIARA])
    const errors = await openApp(page, query)
    await openOnAgent(page)

    // One line as the tab shows: the heading, the name of the browser's default voice, the switch, off.
    const title = await aloudTitle(page)
    await expect(reads(page)).toHaveText(ALBA.name)
    await expect(toggle(page)).toHaveAccessibleName(title)
    await expect(toggle(page)).not.toBeChecked()
    await expect(list(page)).toBeHidden()

    // Behind the heading: the default first, then the three voices of this machine, and no row of the remote one.
    await openSettingsHeading(page, AGENT_VOICE_TITLE)
    await expect(rows(page)).toHaveText([`${BROWSER_DEFAULT}${ALBA.name}`, `${ALBA.name}${ALBA.lang}`, `${BRUNO.name}${BRUNO.lang}`, `${CHIARA.name}${CHIARA.lang}`])
    await expect(rows(page).filter({ hasText: REMOTE.name })).toHaveCount(0)

    // Letters narrow the list, by a language too; an empty field shows all again.
    await tabTo(page, part(page).getByRole('textbox', { name: SEARCH_VOICES }))
    await page.keyboard.type('IT-it')
    await expect(rows(page)).toHaveText([`${CHIARA.name}${CHIARA.lang}`])
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    await expect(rows(page)).toHaveCount(4)

    // A row chosen by the keyboard: its name stands beside the heading, and this browser keeps one key more.
    const before = await keptKeys(page)
    await tabTo(page, list(page))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await expect(reads(page)).toHaveText(BRUNO.name)
    await expect(rows(page).nth(2)).toHaveAttribute('aria-selected', 'true')
    await expect.poll(() => keptVoice(page)).toBe(BRUNO.voiceURI)
    expect(await keptKeys(page)).toBe(before + 1)
    expect((await voiceAsked(page)).asked).toEqual([])

    // "Hear it" says one line with that voice; "Done" silences it.
    await tabTo(page, part(page).getByRole('button', { name: HEAR_IT }))
    await page.keyboard.press('Enter')
    await expect.poll(() => voiceAsked(page)).toEqual({ asked: [{ text: HEARD_SENTENCE, voice: BRUNO.voiceURI }], cancelled: 0 })
    await settings(page).getByRole('button', { name: 'Done' }).click()
    await expect(settings(page)).toHaveCount(0)
    await expect.poll(async () => (await voiceAsked(page)).cancelled).toBe(1)

    // The page loaded again reads what is kept: the same name stands beside the heading.
    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root)
    await openOnAgent(page)
    await expect(reads(page)).toHaveText(BRUNO.name)

    // The switch, turned by Space, is the row of the list of commands: it is ticked there.
    await tabTo(page, toggle(page))
    await page.keyboard.press('Space')
    await expect(toggle(page)).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(settings(page)).toHaveCount(0)
    await page.keyboard.press('ControlOrMeta+k')
    await page.keyboard.type(title)
    await expect(page.locator('.palette__row[data-command="voice.aloud"] .palette__lead svg')).toHaveCount(1)
    await page.keyboard.press('Escape')

    // The first row gives the choice back to the browser: nothing of it is kept.
    await openOnAgent(page)
    await openSettingsHeading(page, AGENT_VOICE_TITLE)
    await tabTo(page, list(page))
    await page.keyboard.press('Home')
    await expect(reads(page)).toHaveText(ALBA.name)
    await expect.poll(() => keptVoice(page)).toBeNull()

    expect(errors).toEqual([])
  })
}
