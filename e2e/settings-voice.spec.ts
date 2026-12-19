import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { AGENT_VOICE_PART_ID, AGENT_VOICE_TITLE, BROWSER_DEFAULT, HEAR_IT, HEARD_SENTENCE, moreVoices, readsInstead, SEARCH_VOICES, VOICE_ROWS_MOST, VOICES_LIST } from '../src/ui/settings/agentVoiceWords.ts'
import { openApp, openSettingsHeading, toSettingsTab } from './helpers.ts'
import { ALBA, BRUNO, CHIARA, REMOTE, speechThatThrows, standInVoice, voiceAsked } from './voice/standInVoice.ts'
import type { ListedVoice } from './voice/standInVoice.ts'

/**
 * The part "Read the agent's answers aloud" of Settings, in a window of 1280 x 720, in the classic and in the simple
 * interface, by real keys and a real pointer. The browser's own voice is a stand-in that makes no sound.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const INTERFACES = { classic: 'sample=tiny&mode=2d', simple: 'sample=tiny&mode=2d&shell=lean' }
/** The key of this browser that keeps the chosen voice. */
const CHOSEN = 'superglass.voice.chosen'

const settings = (page: Page): Locator => page.locator('.k-dialog.settings')
const part = (page: Page): Locator => settings(page).locator(`[data-settings-part="${AGENT_VOICE_PART_ID}"]`)
const reads = (page: Page): Locator => part(page).locator('.settings__voice-reads')
/** The line under the heading's line that says which voice reads in place of the chosen one. */
const instead = (page: Page): Locator => part(page).locator('.settings__part-line').getByRole('status')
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

/**
 * The two sentences of a browser with no voice to read with, by words that only each has: this file reads them
 * whole where the app says them, and holds that every place says the same.
 */
const NO_VOICE_HERE = /^This browser has no voice on this computer/
const EVERY_VOICE_SHARES_ITS_NAME = /^Every voice of this computer shares its name with an online voice/

/** The reason that the greyed switch says as its title, once it is the sentence looked for. */
async function whyGreyed(page: Page, sentence: RegExp): Promise<string> {
  await expect(toggle(page)).toBeDisabled()
  await expect(toggle(page)).toHaveAttribute('title', sentence)
  return (await toggle(page).getAttribute('title'))!
}

/** An online voice that bears the name and the language of `voice`. */
const online = (voice: ListedVoice): ListedVoice => ({ ...voice, localService: false, default: false, voiceURI: `online ${voice.voiceURI}` })

test('where the chosen voice is no longer offered the part says which voice reads, and where every voice of this computer shares its name with an online voice it says why', async ({ page }) => {
  await standInVoice(page, [ALBA, BRUNO, online(BRUNO)])
  await page.addInitScript(([key, voice]) => window.localStorage.setItem(key, voice), [CHOSEN, BRUNO.voiceURI])
  const errors = await openApp(page, INTERFACES.classic)
  await openOnAgent(page)

  // With the heading closed: the name of the voice that reads, and one line under it that names both voices.
  await expect(list(page)).toBeHidden()
  await expect(reads(page)).toHaveText(ALBA.name)
  await expect(instead(page)).toHaveText(readsInstead(BRUNO.name, ALBA.name).join(''))
  await expect(instead(page)).toBeVisible()
  await expect(toggle(page)).toBeEnabled()
  expect(await toggle(page).getAttribute('title')).toBeNull()

  // An online voice takes the name of the last voice of this computer: asked anew as the rows open, the part says why none is offered.
  await page.evaluate((twin) => void window.speechSynthesis.getVoices().push(twin as unknown as SpeechSynthesisVoice), online(ALBA))
  await openSettingsHeading(page, AGENT_VOICE_TITLE)
  const why = await whyGreyed(page, EVERY_VOICE_SHARES_ITS_NAME)
  await expect(part(page).getByRole('status')).toHaveText([why])
  await expect(reads(page)).toHaveText('')
  await expect(list(page)).toHaveCount(0)
  expect(await keptVoice(page)).toBe(BRUNO.voiceURI)

  // The greyed row of the list of commands says the same.
  const title = await aloudTitle(page)
  await page.keyboard.press('Escape')
  await expect(settings(page)).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(title)
  await expect(page.locator('.palette__row[data-command="voice.aloud"]')).toContainText(why)
  await page.keyboard.press('Escape')

  expect(errors).toEqual([])
})

test('a page whose speech throws loads, and Settings, Agent says that there is no voice', async ({ page }) => {
  await speechThatThrows(page)
  const errors = await openApp(page, INTERFACES.classic)
  await openOnAgent(page)
  const why = await whyGreyed(page, NO_VOICE_HERE)
  await expect(reads(page)).toHaveText('')
  await openSettingsHeading(page, AGENT_VOICE_TITLE)
  await expect(part(page).getByRole('status')).toHaveText([why])
  await expect(list(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('with 5,000 voices the list holds 200 rows and says how many more there are, letters typed find a voice that had no row, the chosen voice has its row, and a long name is cut on one line and shown whole at the pointer', async ({ page }) => {
  // The voices are made from a count, the long name from code points: 300 letters, the second voice of the list.
  const long = String.fromCodePoint(86).concat(String.fromCodePoint(111).repeat(299))
  const voices: ListedVoice[] = Array.from({ length: 5000 }, (_, at) => ({ name: at === 1 ? long : `Voice ${at + 1}`, lang: 'en-GB', localService: true, default: at === 0, voiceURI: `voice-${at + 1}` }))
  const far = voices[4320]
  const more = part(page).getByText(moreVoices(voices.length - VOICE_ROWS_MOST), { exact: true })
  await standInVoice(page, voices)
  await page.addInitScript(([key, voice]) => window.localStorage.setItem(key, voice), [CHOSEN, far.voiceURI])
  const errors = await openApp(page, INTERFACES.classic)
  await openOnAgent(page)
  await openSettingsHeading(page, AGENT_VOICE_TITLE)

  // The browser's default, then 200 voices: the chosen one, far down the list, has the last row and is marked.
  await expect(rows(page)).toHaveCount(VOICE_ROWS_MOST + 1)
  await expect(rows(page).last()).toHaveText(`${far.name}${far.lang}`)
  await expect(rows(page).last()).toHaveAttribute('aria-selected', 'true')
  await expect(more).toBeVisible()
  await expect(more).toHaveRole('status')

  // Letters that only a voice with no row bears: its row comes and the line goes.
  await tabTo(page, part(page).getByRole('textbox', { name: SEARCH_VOICES }))
  await page.keyboard.type('voice 3210')
  await expect(rows(page)).toHaveText(['Voice 3210en-GB'])
  await expect(more).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.press('Backspace')
  await expect(rows(page)).toHaveCount(VOICE_ROWS_MOST + 1)
  await expect(more).toBeVisible()

  // The long name is cut inside its row, its language is in sight, and its row is as high as the row of a short name.
  await rows(page).nth(2).scrollIntoViewIfNeeded()
  const boxes = await list(page).evaluate(async (voicesList) => {
    const read = () =>
      [voicesList.children[1], voicesList.children[2]].map((row) => {
        const [name, lang] = [...row.children].map((one) => one.getBoundingClientRect())
        const box = row.getBoundingClientRect()
        const room = voicesList.getBoundingClientRect()
        return { high: box.height, nameInRow: name.left >= box.left && name.right <= box.right, langInSight: lang.width > 0 && lang.right <= box.right && box.right <= room.right, cut: row.children[0].scrollWidth > row.children[0].clientWidth }
      })
    // Read once the rows stand still for two frames.
    let last = ''
    for (let still = 0; still < 2; ) {
      await new Promise((frame) => requestAnimationFrame(frame))
      const now = JSON.stringify(read())
      still = now === last ? still + 1 : 0
      last = now
    }
    return read()
  })
  expect(boxes[1]).toEqual({ ...boxes[0], cut: true })
  expect(boxes[0]).toEqual({ high: boxes[0].high, nameInRow: true, langInSight: true, cut: false })

  // The pointer at rest on the cut name: the bubble holds the name to the letter and stands whole in the page.
  await rows(page).nth(2).locator('bdi').hover()
  const bubble = page.getByRole('tooltip')
  await expect(bubble).toHaveText(long)
  const box = (await bubble.boundingBox())!
  expect([box.x >= 0, box.y >= 0, box.x + box.width <= 1280, box.y + box.height <= 720]).toEqual([true, true, true, true])
  // No attribute of the part or of the bubble holds the name.
  const holding = await page.evaluate(
    ([id, name]) => [document.querySelector(`[data-settings-part="${id}"]`)!, document.querySelector('[role="tooltip"]')!].flatMap((root) => [root, ...root.querySelectorAll('*')]).filter((one) => one.getAttributeNames().some((attribute) => one.getAttribute(attribute)!.includes(name.slice(0, 4)))).length,
    [AGENT_VOICE_PART_ID, long],
  )
  expect(holding).toBe(0)

  expect(errors).toEqual([])
})
