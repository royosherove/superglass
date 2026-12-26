import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { HEAR_IT, HEARD_SENTENCE } from '../src/ui/settings/agentVoiceWords.ts'
import { CONNECTIONS_PART_ID, FIRST_VOICE, HEAR_STOP, HEAR_WHAT, LIST_AGAIN, LIST_STOP, LIST_VOICES, LIST_WHAT, listVoicesOf, READS_CHOSEN, READS_FIRST, READS_WITH, SPEECH_HEADING, SPEECH_READY, SPEECH_WHAT, voicesOf } from '../src/ui/settings/connectionsWords.ts'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { sideTab, toSettingsTab } from './helpers.ts'
import { madeService, madeSound, noRealSound } from './voice/madeService.ts'
import type { MadeService } from './voice/madeService.ts'
import { answerTo, madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'
import type { OpensIn } from './voice/standIn.ts'
import { ALBA, noRealVoice, standInVoice } from './voice/standInVoice.ts'

/**
 * The speech services in the part "Connections" of Settings, in a window of 1280 x 720, by real keys: what the
 * rows say by what the server said that it was handed, what a press lists, what a choice keeps in this browser,
 * and that the command of the service then reads with the chosen voice. NO SOUND, NO SPEECH SERVICE AND NO
 * REAL AGENT: the server and its routes of speech are stood in for by routes, the sound of the page is a
 * stand-in, and every id, name and language of a voice is made up.
 */

const SIZE = { width: 1280, height: 720 }
test.use({ viewport: SIZE })

const CARTESIA = 'voice.answerOnce.cartesia'
/** The key of this browser that keeps the voice chosen for Cartesia. */
const KEPT = 'superglass.voice.service.cartesia'
const VOICES = [
  { id: 'made_alto_11', name: 'Alto of Tarn', language: 'en-GB' },
  { id: 'made_bass_22', name: 'Bass of Wick', language: 'fr-FR' },
  { id: 'made_cant_33', name: 'Cantor of Lune', language: 'de-DE' },
]
const MESSAGE = 'Put a gate after the builder'

const settings = (page: Page): Locator => page.locator('.k-dialog.settings')
const part = (page: Page): Locator => settings(page).locator(`[data-settings-part="${CONNECTIONS_PART_ID}"]`)
const row = (page: Page, service: string): Locator => part(page).locator(`.settings__speech-row[data-speech="${service}"]`)
const state = (page: Page, service: string): Locator => row(page, service).locator('.settings__speech-state')
/** The button that lists the voices of a service, by its words: under an open list its row has a second button. */
const lister = (page: Page, service: string): Locator => row(page, service).getByRole('button', { name: new RegExp(`^(${LIST_VOICES}|${LIST_AGAIN}|${LIST_STOP}): `) })
/** "Hear it" under the open list of Cartesia, by either of its words, and the sentence beside it. */
const hearer = (page: Page): Locator => row(page, 'cartesia').getByRole('button', { name: new RegExp(`^(${HEAR_IT}|${HEAR_STOP}): Cartesia$`) })
const hearSays = (page: Page): Locator => row(page, 'cartesia').locator('.settings__speech-hear > p')
const list = (page: Page): Locator => part(page).getByRole('listbox', { name: voicesOf('Cartesia') })
const sign = (page: Page): Locator => page.locator('[data-voice-sign]')
const kept = (page: Page): Promise<string[][]> => page.evaluate(() => Object.entries(window.localStorage).filter(([key]) => key.includes('.voice.')))
/** What a case measured, kept beside its pictures. */
const keep = (name: string, what: unknown): void => writeFileSync(test.info().outputPath(name), JSON.stringify(what, null, 1))

/** The sentences of the app that are made from its table, read from its own module as the page has it: none is typed here. */
const words = (page: Page): Promise<{ rests: string[]; gone: string }> =>
  page.evaluate(async (ofVoice) => {
    const voice = await import(/* @vite-ignore */ ofVoice)
    return { rests: (voice.SPEECH_SERVICES as unknown[]).map(voice.notHanded), gone: voice.chosenVoiceGone(voice.SPEECH_SERVICES[1]) }
  }, '/src/ui/voice/words.ts')

/** The routes of this file, laid behind the made service so that they are asked first: the pages of voices with made-up names, counted, and a line that is answered 404 where the case says so. */
async function madePages(page: Page, lineAnswers404 = false): Promise<{ pages: string[]; refused: number }> {
  const made = { pages: [] as string[], refused: 0 }
  await page.route(
    (url) => url.pathname === '/api/voice/voices' && url.searchParams.get('provider') !== null,
    (route) => {
      made.pages.push(new URL(route.request().url()).searchParams.get('provider') ?? '')
      return route.fulfill({ json: { voices: VOICES } })
    },
  )
  if (lineAnswers404)
    await page.route(
      (url) => url.pathname === '/api/voice/aloud',
      (route) => {
        made.refused++
        return route.fulfill({ status: 404, json: { error: 'The service has no such voice.' } })
      },
    )
  return made
}

/** The page on a diagram of the workspace, on a server that said it was handed these services (null: it said nothing of them). */
async function opened(page: Page, handed: string[] | null, { theme = 'dark' as 'dark' | 'light', opensIn = undefined as OpensIn | undefined, lineAnswers404 = false } = {}) {
  await madeMicrophone(page)
  await standInVoice(page, [ALBA])
  await madeSound(page)
  await standInServer(page)
  const service: MadeService | null = handed === null ? null : await madeService(page, handed)
  const made = await madePages(page, lineAnswers404)
  const errors = await openOnWorkspaceDiagram(page, SIZE, theme, undefined, opensIn)
  await noRealVoice(page)
  await noRealSound(page)
  if (service !== null) await expect.poll(() => service.told).toBe(1)
  return { service, made, errors }
}

/** One message to the stand-in agent, until its answer stands. */
async function asked(page: Page): Promise<string> {
  await page.locator('[data-agent-message]').click()
  await page.keyboard.type(MESSAGE)
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-agent-turn]').last()).toContainText(answerTo(MESSAGE), { timeout: 30_000 })
  return answerTo(MESSAGE)
}

/** Settings by its key, and its tab Agent by the arrows. */
async function toAgentTab(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Comma')
  await expect(settings(page)).toBeVisible()
  await toSettingsTab(page, 'Agent')
  await expect(part(page)).toBeVisible()
}

/** Tab goes on until the keyboard is on the thing. */
async function tabTo(page: Page, one: Locator): Promise<void> {
  const onIt = () => one.evaluate((el) => el === document.activeElement)
  for (let tabs = 0; tabs < 60 && !(await onIt()); tabs++) await page.keyboard.press('Tab')
  await expect(one).toBeFocused()
}

/** The command of Cartesia from the list of commands, by keys. */
async function runCommand(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.locator('.k-dialog')).toBeVisible()
  await page.keyboard.type('cartesia')
  await expect(page.locator(`.palette__row[data-command="${CARTESIA}"]`)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
}

/** Every line of the list of speech services as the browser laid it: whole where what it takes is no wider than what it has. */
const measured = (page: Page): Promise<{ lines: { says: string; has: number; takes: number }[]; dialog: { has: number; takes: number }; window: { has: number; takes: number } }> =>
  part(page).evaluate((element) => {
    const dialog = element.closest('.k-dialog')!
    const lines = [...element.querySelectorAll<HTMLElement>('.settings__speech-head, .settings__speech-head + p, .settings__speech-name, .settings__speech-state, .settings__speech-hear > p, .settings__speech-hear > button')]
    return {
      lines: lines.map((line) => ({ says: line.textContent ?? '', has: line.clientWidth, takes: line.scrollWidth })),
      dialog: { has: dialog.clientWidth, takes: dialog.scrollWidth },
      window: { has: window.innerWidth, takes: document.documentElement.scrollWidth },
    }
  })

test('with one service told: by keys alone its row says Ready, a press lists its voices, the arrows choose one, this browser keeps its id alone, and the command of the service then reads with it and asks no page', async ({ page }) => {
  // The page loads twice and the agent answers twice.
  test.slow()
  const { service, made, errors } = await opened(page, ['cartesia'])
  const answer = await asked(page)
  const before = await kept(page)

  await toAgentTab(page)
  await expect(part(page).locator('.settings__speech-head')).toHaveText(SPEECH_HEADING)
  await expect(part(page).locator('.settings__speech-head + p')).toHaveText(SPEECH_WHAT)
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_FIRST}`)
  await expect(state(page, 'elevenlabs')).toHaveText((await words(page)).rests[0])
  await expect(lister(page, 'elevenlabs')).toHaveCount(0)
  await expect(part(page)).toContainText(LIST_WHAT)
  expect([made.pages, service!.lines]).toEqual([[], []])

  await tabTo(page, lister(page, 'cartesia'))
  await expect(lister(page, 'cartesia')).toHaveText(LIST_VOICES)
  await page.keyboard.press('Enter')
  await expect(list(page).getByRole('option')).toHaveText([`${FIRST_VOICE}${VOICES[0].name}`, ...VOICES.map((voice) => `${voice.name}${voice.language}`)])
  await expect(lister(page, 'cartesia')).toBeFocused()
  await expect(lister(page, 'cartesia')).toHaveText(LIST_AGAIN)
  await tabTo(page, list(page))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(list(page).getByRole('option').nth(2)).toHaveAttribute('aria-selected', 'true')
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_WITH} ${VOICES[1].name}.`)
  await expect(list(page)).toBeFocused()
  expect([await kept(page), made.pages, service!.lines]).toEqual([[...before, [KEPT, VOICES[1].id]], ['cartesia'], []])
  keep('one-ready.json', await measured(page))
  await page.screenshot({ path: test.info().outputPath('one-ready-dark.png') })
  await page.keyboard.press('Escape')
  await expect(settings(page)).toHaveCount(0)

  // The command of the service: one line with the chosen voice, and no page of voices.
  await runCommand(page)
  await expect.poll(() => service!.lines.length).toBe(1)
  expect([made.pages, service!.lines]).toEqual([['cartesia'], [{ keys: ['provider', 'text', 'voice'], provider: 'cartesia', voice: VOICES[1].id, text: answer }]])
  await sign(page).locator('[data-voice-quiet]').click()
  await expect(sign(page)).toHaveCount(0)

  // After a reload the same: the choice is read from this browser, and no page is asked.
  await page.reload()
  await sideTab(page, 'Agent').click()
  await expect(page.locator('[data-agent-message]')).toBeVisible()
  await expect.poll(() => service!.told).toBe(2)
  await noRealSound(page)
  await asked(page)
  await runCommand(page)
  await expect.poll(() => service!.lines.length).toBe(2)
  expect([made.pages, service!.lines[1].voice]).toEqual([['cartesia'], VOICES[1].id])
  await sign(page).locator('[data-voice-quiet]').click()
  await expect(sign(page)).toHaveCount(0)

  // The first row takes the choice back: nothing is kept, and the command asks one page again and reads with its first voice.
  await toAgentTab(page)
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_CHOSEN}`)
  await tabTo(page, lister(page, 'cartesia'))
  await page.keyboard.press('Enter')
  await tabTo(page, list(page))
  await page.keyboard.press('Home')
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_FIRST}`)
  expect([await kept(page), made.pages]).toEqual([before, ['cartesia', 'cartesia']])
  await page.keyboard.press('Escape')
  await runCommand(page)
  await expect.poll(() => service!.lines.length).toBe(3)
  expect([made.pages, service!.lines[2].voice, service!.lists, errors]).toEqual([['cartesia', 'cartesia', 'cartesia'], VOICES[0].id, 0, []])
})

test('the list of voices of a service that is ready, in the light theme: the rows, the list and the choice stand whole', async ({ page }) => {
  const { service } = await opened(page, ['cartesia'], { theme: 'light' })
  await toAgentTab(page)
  await tabTo(page, lister(page, 'cartesia'))
  await page.keyboard.press('Enter')
  await tabTo(page, list(page))
  await page.keyboard.press('End')
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_WITH} ${VOICES[2].name}.`)
  const fits = await measured(page)
  expect(fits.lines.every((line) => line.takes <= line.has) && fits.dialog.takes <= fits.dialog.has && fits.window.takes <= fits.window.has, JSON.stringify(fits)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('one-ready-light.png') })
  expect(service!.lines).toEqual([])
})

for (const theme of ['dark', 'light'] as const)
  test(`a chosen voice that the service does not have: the message says so and where one is chosen, whole in its box, nothing follows and the choice stays (${theme})`, async ({ page }) => {
    const { made } = await opened(page, ['cartesia'], { theme, lineAnswers404: true })
    await asked(page)
    await page.evaluate(([key, voice]) => window.localStorage.setItem(key, voice), [KEPT, 'made_gone_44'])
    await runCommand(page)
    const { gone } = await words(page)
    const message = page.locator('.chrome-toast').filter({ hasText: gone })
    await expect(message).toBeVisible()
    await expect.poll(() => message.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
    const fits = await message.locator('.chrome-toast__text').evaluate((element) => ({ has: [element.clientWidth, element.clientHeight], takes: [element.scrollWidth, element.scrollHeight] }))
    const place = (await message.boundingBox())!
    keep(`gone-${theme}.json`, { letters: gone.length, fits, place })
    expect([fits.takes[0] <= fits.has[0], fits.takes[1] <= fits.has[1], place.x >= 0 && place.y >= 0 && place.x + place.width <= SIZE.width && place.y + place.height <= SIZE.height], JSON.stringify({ fits, place })).toEqual([true, true, true])
    await page.screenshot({ path: test.info().outputPath(`gone-${theme}.png`) })
    await expect(sign(page)).toHaveCount(0)
    expect([made.pages, made.refused, await page.evaluate((key) => window.localStorage.getItem(key), KEPT)]).toEqual([[], 1, 'made_gone_44'])
  })

/** The list of Cartesia opened by keys and its row at this place marked: the keyboard is on the list. */
async function listedAndMarked(page: Page, key: 'ArrowDown' | 'End', presses: number): Promise<void> {
  await tabTo(page, lister(page, 'cartesia'))
  await page.keyboard.press('Enter')
  await expect(list(page).getByRole('option')).toHaveCount(VOICES.length + 1)
  await tabTo(page, list(page))
  for (let press = 0; press < presses; press++) await page.keyboard.press(key)
}

test('Hear it under the open list, by keys alone: Enter held is one line with the id of the marked voice and the one sentence, a second Enter ends the request, and Escape closes Settings with nothing on its way', async ({ page }) => {
  const { service, made, errors } = await opened(page, ['cartesia'])
  await toAgentTab(page)
  await expect(hearer(page)).toHaveCount(0)
  await listedAndMarked(page, 'ArrowDown', 2)
  await expect(state(page, 'cartesia')).toHaveText(`${SPEECH_READY}. ${READS_WITH} ${VOICES[1].name}.`)
  // For a screen reader the row is a group: its service names it and its state describes it, with no blank before a full stop.
  const group = part(page).getByRole('group', { name: 'Cartesia', exact: true })
  await expect(group).toHaveAccessibleDescription(`${SPEECH_READY}. ${READS_WITH} ${VOICES[1].name}`)
  await expect(part(page).getByRole('group', { name: 'ElevenLabs', exact: true })).toHaveAccessibleDescription((await words(page)).rests[0])
  await expect(hearSays(page)).toHaveText(HEAR_WHAT)
  await page.keyboard.press('Tab')
  await expect(hearer(page)).toBeFocused()
  await expect(hearer(page)).toHaveText(HEAR_IT)
  await hearer(page).scrollIntoViewIfNeeded()
  const fits = await measured(page)
  keep('hear-it.json', { letters: { [HEAR_WHAT]: HEAR_WHAT.length, [HEAR_STOP]: HEAR_STOP.length }, fits })
  expect(fits.lines.every((line) => line.takes <= line.has) && fits.dialog.takes <= fits.dialog.has && fits.window.takes <= fits.window.has, JSON.stringify(fits)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('hear-it-dark.png') })
  expect(service!.lines).toEqual([])

  // Thirteen key downs of one Enter: the repeats of a held key press nothing.
  for (let down = 0; down < 13; down++) await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')
  await expect(hearer(page)).toHaveText(HEAR_STOP)
  await expect(hearer(page)).toHaveAccessibleName(listVoicesOf('Cartesia', HEAR_STOP))
  expect([service!.lines, made.pages, service!.ended]).toEqual([[{ keys: ['provider', 'text', 'voice'], provider: 'cartesia', voice: VOICES[1].id, text: HEARD_SENTENCE }], ['cartesia'], 0])
  await page.screenshot({ path: test.info().outputPath('hear-it-sounding-dark.png') })

  await page.keyboard.press('Enter')
  await expect(hearer(page)).toHaveText(HEAR_IT)
  await expect.poll(() => service!.ended).toBe(1)
  expect(service!.lines).toHaveLength(1)

  // A press again is a second line; Escape closes Settings as it does, and the request ends with it.
  await page.keyboard.press('Enter')
  await expect(hearer(page)).toHaveText(HEAR_STOP)
  await expect.poll(() => service!.lines.length).toBe(2)
  await page.keyboard.press('Escape')
  await expect(settings(page)).toHaveCount(0)
  await expect.poll(() => service!.ended).toBe(2)
  expect([service!.lines.map((line) => line.voice), made.pages, service!.lists, errors]).toEqual([[VOICES[1].id, VOICES[1].id], ['cartesia'], 0, []])
})

for (const shell of ['full', 'lean'] as const)
  test(`Hear it and its sentence under the open list stand whole on their lines at the usual and at the largest text size, dark and light, in the ${shell} interface`, async ({ page }) => {
    test.slow()
    const all: Record<string, unknown> = {}
    for (const [size, step] of [['usual', null], ['largest', TEXT_STEPS.at(-1)!.step]] as const)
      for (const theme of ['dark', 'light'] as const) {
        if (step !== null) await page.addInitScript((kept) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: kept })), step)
        const first = size === 'usual' && theme === 'dark' ? await opened(page, ['cartesia'], { theme, opensIn: { app: 'factory', shell } }) : null
        if (first === null) {
          await page.goto(page.url().replace(/theme=(dark|light)/, `theme=${theme}`))
          await page.waitForFunction(() => '__app' in window)
        }
        await toAgentTab(page)
        await listedAndMarked(page, 'End', 1)
        await expect(hearer(page)).toHaveText(HEAR_IT)
        await expect(hearSays(page)).toHaveText(HEAR_WHAT)
        await hearer(page).scrollIntoViewIfNeeded()
        const fits = await measured(page)
        all[`${size} ${theme}`] = fits
        expect(fits.lines.every((line) => line.takes <= line.has) && fits.dialog.takes <= fits.dialog.has && fits.window.takes <= fits.window.has, JSON.stringify(fits)).toBe(true)
        await page.screenshot({ path: test.info().outputPath(`hear-${shell}-${size}-${theme}.png`) })
        await page.keyboard.press('Escape')
        await expect(settings(page)).toHaveCount(0)
      }
    keep(`hear-${shell}.json`, all)
  })

for (const shell of ['full', 'lean'] as const)
  test(`with no service told: two rows with their variables and no button, whole on their lines at the usual and at the largest text size, dark and light, in the ${shell} interface`, async ({ page }) => {
    test.slow()
    const all: Record<string, unknown> = {}
    for (const [size, step] of [['usual', null], ['largest', TEXT_STEPS.at(-1)!.step]] as const)
      for (const theme of ['dark', 'light'] as const) {
        if (step !== null) await page.addInitScript((kept) => window.localStorage.setItem('superglass.textSize', JSON.stringify({ step: kept })), step)
        const { service, made } = size === 'usual' && theme === 'dark' ? await opened(page, [], { theme, opensIn: { app: 'factory', shell } }) : { service: null, made: null }
        if (service === null) {
          await page.goto(page.url().replace(/theme=(dark|light)/, `theme=${theme}`))
          await page.waitForFunction(() => '__app' in window)
        }
        await toAgentTab(page)
        const { rests } = await words(page)
        await expect(part(page).locator('.settings__speech-state')).toHaveText(rests)
        await expect(part(page).locator('.settings__speech-row').getByRole('button')).toHaveCount(0)
        await expect(part(page)).not.toContainText(LIST_WHAT)
        const fits = await measured(page)
        all[`${size} ${theme}`] = fits
        expect(fits.lines.every((line) => line.takes <= line.has) && fits.dialog.takes <= fits.dialog.has && fits.window.takes <= fits.window.has, JSON.stringify(fits)).toBe(true)
        await part(page).locator('.settings__speech-row').last().scrollIntoViewIfNeeded()
        await page.screenshot({ path: test.info().outputPath(`none-${shell}-${size}-${theme}.png`) })
        if (made !== null) expect([made.pages, service!.lines]).toEqual([[], []])
        await page.keyboard.press('Escape')
        await expect(settings(page)).toHaveCount(0)
      }
    keep(`none-${shell}.json`, all)
  })

test('with a server that says nothing of speech services the part is as it was: no heading, no row and no button of them', async ({ page }) => {
  const { made } = await opened(page, null)
  await toAgentTab(page)
  await expect(part(page).getByRole('button')).toHaveCount(1)
  await expect(part(page).locator('.settings__speech-head, .settings__speech-row')).toHaveCount(0)
  expect(made.pages).toEqual([])
})
