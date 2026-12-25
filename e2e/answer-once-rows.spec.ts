import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MADE_VOICES, madeService, madeSound, noRealSound } from './voice/madeService.ts'
import { answerTo, madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'
import type { OpensIn } from './voice/standIn.ts'
import { ALBA, noRealVoice, standInVoice } from './voice/standInVoice.ts'

/**
 * The rows that have the last answer read once, one for each speech service: which are offered by what the
 * server said it was handed as the page loaded, what a row that rests says, and what a press of each asks. In a
 * window of 1280 x 720, by real keys and a real pointer. NO SOUND, NO SPEECH SERVICE AND NO REAL AGENT: the
 * server and its routes of speech are stood in for by routes, and the sound of the page is a stand-in.
 */

const SIZE = { width: 1280, height: 720 }
test.use({ viewport: SIZE })

const FIRST = 'voice.answerOnce'
const SECOND = 'voice.answerOnce.cartesia'
const sign = (page: Page): Locator => page.locator('[data-voice-sign]')
const quiet = (page: Page): Locator => sign(page).locator('[data-voice-quiet]')
const box = (page: Page): Locator => page.locator('[data-agent-message]')
const dialog = (page: Page): Locator => page.locator('.k-dialog')
const row = (page: Page, id: string): Locator => page.locator(`.palette__row[data-command="${id}"]`)
const hint = (page: Page, id: string): Locator => row(page, id).locator('.palette__hint')

/** The sentences of the app, read from its own module as the page has it: none is typed here. Each pair is of the first service, then of the second. */
const words = (page: Page): Promise<{ titles: string[]; hints: string[]; rests: string[]; noService: string; reading: string }> =>
  page.evaluate(async (ofVoice) => {
    const voice = await import(/* @vite-ignore */ ofVoice)
    const services = voice.SPEECH_SERVICES as unknown[]
    return { titles: services.map(voice.answerOnceTitle), hints: services.map(voice.answerOnceHint), rests: services.map(voice.notHanded), noService: voice.NO_SERVICE, reading: voice.READING_ALOUD }
  }, '/src/ui/voice/words.ts')

/** The page on a diagram of the workspace with one answer of the stand-in agent in its chat, on a server that was handed these services. */
async function opened(page: Page, handed: string[], { has = handed, theme = 'dark' as 'dark' | 'light', opensIn = undefined as OpensIn | undefined } = {}) {
  await madeMicrophone(page)
  await standInVoice(page, [ALBA])
  await madeSound(page)
  await standInServer(page)
  const service = await madeService(page, handed, has)
  const errors = await openOnWorkspaceDiagram(page, SIZE, theme, undefined, opensIn)
  await noRealVoice(page)
  await noRealSound(page)
  await box(page).click()
  await page.keyboard.type('Put a gate after the builder')
  await page.keyboard.press('Enter')
  const answer = answerTo('Put a gate after the builder')
  await expect(page.locator('[data-agent-turn]').last()).toContainText(answer, { timeout: 30_000 })
  await expect.poll(() => service.told).toBe(1)
  return { service, errors, answer, said: await words(page) }
}

/** The list of commands by its key, a few letters, and the row lit. */
async function listAt(page: Page, typed: string, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.type(typed)
  await expect(row(page, id)).toHaveAttribute('aria-selected', 'true')
}

/** The second line of a row as the browser laid it: its letters, the width that it has and the width that its words take. Whole where the two are one. */
const measured = (page: Page, id: string): Promise<{ letters: number; has: number; takes: number }> =>
  hint(page, id).evaluate((element) => ({ letters: (element.textContent ?? '').length, has: element.clientWidth, takes: element.scrollWidth }))

/** What a case measured, kept beside its pictures. */
const keep = (name: string, what: unknown): void => writeFileSync(test.info().outputPath(name), JSON.stringify(what, null, 1))

test('with both services handed both rows are offered, and each press asks one page of voices and one line of its own service alone', async ({ page }) => {
  const { service, errors, answer, said } = await opened(page, ['elevenlabs', 'cartesia'])
  expect([service.lists, service.pages, service.lines]).toEqual([0, 0, []])

  await listAt(page, 'last answer', SECOND)
  for (const [at, id] of [FIRST, SECOND].entries()) {
    await expect(row(page, id)).not.toHaveAttribute('aria-disabled', 'true')
    await expect(row(page, id).locator('.palette__title')).toHaveText(said.titles[at])
    await expect(hint(page, id)).toHaveText(said.hints[at])
  }
  await page.screenshot({ path: test.info().outputPath('both.png') })
  await page.keyboard.press('Enter')
  await expect(sign(page).locator('.voice-sign__state')).toHaveText(said.reading)
  await expect.poll(() => service.lines.length).toBe(1)
  expect([service.pagesOf, service.lines]).toEqual([['cartesia'], [{ keys: ['provider', 'text', 'voice'], provider: 'cartesia', voice: MADE_VOICES[0], text: answer }]])
  await quiet(page).click()
  await expect(sign(page)).toHaveCount(0)

  await listAt(page, 'eleven', FIRST)
  await page.keyboard.press('Enter')
  await expect.poll(() => service.lines.length).toBe(2)
  expect([service.pagesOf, service.lines[1].provider]).toEqual([['cartesia', 'elevenlabs'], 'elevenlabs'])
  await quiet(page).click()
  await expect(sign(page)).toHaveCount(0)

  // Each row has its voice for the visit: a second press of either asks no page again.
  for (const [typed, id, provider] of [['cartesia', SECOND, 'cartesia'], ['eleven', FIRST, 'elevenlabs']] as const) {
    const before = service.lines.length
    await listAt(page, typed, id)
    await page.keyboard.press('Enter')
    await expect.poll(() => service.lines.length).toBe(before + 1)
    expect(service.lines[before].provider).toBe(provider)
    await quiet(page).click()
    await expect(sign(page)).toHaveCount(0)
  }
  expect([service.told, service.lists, service.pages, service.lines.length, errors]).toEqual([1, 0, 2, 4, []])
  keep('asked.json', { atTheLoad: { told: service.told }, lists: service.lists, pagesOf: service.pagesOf, lines: service.lines.map((line) => line.provider) })
})

for (const shell of ['full', 'lean'] as const)
  test(`with Cartesia alone handed its row is offered and the row of ElevenLabs rests with the variable to set, whole, in the ${shell} interface`, async ({ page }) => {
    const { service, errors, said } = await opened(page, ['cartesia'], { opensIn: { app: 'factory', shell } })

    await listAt(page, 'last answer', SECOND)
    await expect(row(page, SECOND)).not.toHaveAttribute('aria-disabled', 'true')
    await expect(hint(page, SECOND)).toHaveText(said.hints[1])
    await expect(row(page, FIRST)).toHaveAttribute('aria-disabled', 'true')
    await expect(hint(page, FIRST)).toHaveText(said.rests[0])
    const widths = { resting: await measured(page, FIRST), offered: await measured(page, SECOND) }
    keep(`widths-${shell}.json`, widths)
    expect([widths.resting.takes <= widths.resting.has, widths.offered.takes <= widths.offered.has], JSON.stringify(widths)).toEqual([true, true])
    await page.screenshot({ path: test.info().outputPath(`one-rests-${shell}.png`) })
    await page.keyboard.press('Escape')

    // Enter on the row that rests sends nothing: no page of voices and no line.
    await listAt(page, 'eleven', FIRST)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)
    expect([service.pages, service.lines]).toEqual([0, []])

    await listAt(page, 'cartesia', SECOND)
    await page.keyboard.press('Enter')
    await expect.poll(() => service.lines.length).toBe(1)
    expect([service.told, service.lists, service.pagesOf, service.lines[0].provider, errors]).toEqual([1, 0, ['cartesia'], 'cartesia', []])
  })

test('with no service handed both rows rest, each with its own variable, whole, and Enter on either sends nothing', async ({ page }) => {
  const { service, errors, said } = await opened(page, [])
  await listAt(page, 'last answer', SECOND)
  for (const [at, id] of [FIRST, SECOND].entries()) {
    await expect(row(page, id)).toHaveAttribute('aria-disabled', 'true')
    await expect(hint(page, id)).toHaveText(said.rests[at])
  }
  const widths = { first: await measured(page, FIRST), second: await measured(page, SECOND) }
  keep('widths-none.json', widths)
  expect([widths.first.takes <= widths.first.has, widths.second.takes <= widths.second.has], JSON.stringify(widths)).toEqual([true, true])
  await page.screenshot({ path: test.info().outputPath('both-rest.png') })
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await listAt(page, 'eleven', FIRST)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect([service.told, service.lists, service.pages, service.lines, errors]).toEqual([1, 0, 0, [], []])
})

for (const theme of ['dark', 'light'] as const)
  test(`a server that named a service as the page loaded and has none at the press: the message names both variables, whole in its box, and nothing is sent (${theme})`, async ({ page }) => {
    const { service, said } = await opened(page, ['cartesia'], { has: [], theme })
    await listAt(page, 'cartesia', SECOND)
    await page.keyboard.press('Enter')
    const message = page.locator('.chrome-toast').filter({ hasText: said.noService })
    await expect(message).toBeVisible()
    await expect.poll(() => message.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
    const text = message.locator('.chrome-toast__text')
    const fits = await text.evaluate((element) => ({ has: [element.clientWidth, element.clientHeight], takes: [element.scrollWidth, element.scrollHeight] }))
    const place = (await message.boundingBox())!
    keep(`message-${theme}.json`, { letters: said.noService.length, fits, place })
    expect([fits.takes[0] <= fits.has[0], fits.takes[1] <= fits.has[1], place.x >= 0 && place.y >= 0 && place.x + place.width <= SIZE.width && place.y + place.height <= SIZE.height], JSON.stringify({ fits, place })).toEqual([true, true, true])
    await page.screenshot({ path: test.info().outputPath(`no-service-${theme}.png`) })
    expect([service.pagesOf, service.lines, service.lists]).toEqual([['cartesia'], [], 0])
  })
