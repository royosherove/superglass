import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { madeUp } from '../src/voice/aloud/testing/kindsByWays.ts'
import { MADE_PROVIDER, MADE_VOICES, madeService, madeSound, noRealSound } from './voice/madeService.ts'
import { answerTo, madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'
import { ALBA, endLine, noRealVoice, standInVoice, voiceAsked } from './voice/standInVoice.ts'

/**
 * The last answer of the agent read once by the speech service of the server, at a press on its row of the list
 * of commands: in a window of 1280 x 720 in the classic interface, by real keys and a real pointer. NO SOUND, NO
 * SPEECH SERVICE AND NO REAL AGENT: the server and its two routes of speech are stood in for by routes, the
 * sound of the page and the voice of the computer are stand-ins that note what they are asked and make no sound.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROW = 'voice.answerOnce'
const sign = (page: Page): Locator => page.locator('[data-voice-sign]')
const head = (page: Page): Locator => sign(page).locator('.voice-sign__state')
const quiet = (page: Page): Locator => sign(page).locator('[data-voice-quiet]')
const box = (page: Page): Locator => page.locator('[data-agent-message]')
const dialog = (page: Page): Locator => page.locator('.k-dialog')
const row = (page: Page, id = ROW): Locator => page.locator(`.palette__row[data-command="${id}"]`)
const lastTurn = (page: Page): Locator => page.locator('[data-agent-turn]').last()
const messages = (page: Page): Promise<string[]> => page.evaluate(() => (window.__app.useUI.getState().toasts as Array<{ message: string }>).map((one) => one.message))

/** The sentences of the app, read from its own modules as the page has them: none is typed here. */
const words = (page: Page): Promise<{ title: string; hint: string; presenting: string; reading: string; quiet: string; aloudTitle: string; leftOut: string; secretNotRead: string }> =>
  page.evaluate(async ([ofVoice, ofCheck]) => {
    const voice = await import(/* @vite-ignore */ ofVoice)
    const check = await import(/* @vite-ignore */ ofCheck)
    return { title: voice.ANSWER_ONCE_TITLE, hint: voice.ANSWER_ONCE_HINT, presenting: voice.ANSWER_NOT_SENT.presenting, reading: voice.READING_ALOUD, quiet: voice.QUIET, aloudTitle: voice.ALOUD_TITLE, leftOut: check.LEFT_OUT, secretNotRead: check.SECRET_NOT_READ }
  }, ['/src/ui/voice/words.ts', '/src/voice/aloud/withoutSecrets.ts'])

/** A message typed into the box of the chat and sent by Enter; its lines are parted by Shift+Enter. The answer of the stand-in agent stands under it. */
async function ask(page: Page, ...lines: string[]): Promise<string> {
  await box(page).click()
  for (const [at, line] of lines.entries()) {
    if (at > 0) await page.keyboard.press('Shift+Enter')
    await page.keyboard.type(line)
  }
  await page.keyboard.press('Enter')
  const answer = answerTo(lines.join('\n'))
  await expect(lastTurn(page)).toContainText(answer.split('\n')[0], { timeout: 30_000 })
  return answer
}

/** The list of commands by its key, a few letters, and the row lit. */
async function listAt(page: Page, typed: string, id = ROW): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.type(typed)
  await expect(row(page, id)).toHaveAttribute('aria-selected', 'true')
}

/** A press on the row: the list, a few letters, Enter. */
async function pressTheRow(page: Page): Promise<void> {
  await listAt(page, 'eleven')
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
}

test('the last answer is read once by the speech service at a press on its row; nothing is sent without the press, and Quiet ends the request', async ({ page }) => {
  // The microphone is never turned on here: its stand-in is laid for the guard of every case that opens the chat.
  await madeMicrophone(page)
  await standInVoice(page, [ALBA])
  await madeSound(page)
  await standInServer(page)
  const service = await madeService(page)
  const errors = await openOnWorkspaceDiagram(page)
  await noRealVoice(page)
  await noRealSound(page)
  const said = await words(page)

  // (1) A whole turn with the switch that reads every answer on, and one with it off: the speech service is asked nothing.
  await listAt(page, said.aloudTitle, 'voice.aloud')
  await page.keyboard.press('Enter')
  const first = await ask(page, 'Put a gate after the builder')
  await expect.poll(async () => (await voiceAsked(page)).asked.map((line) => line.text), { timeout: 20_000 }).toEqual([first])
  await endLine(page)
  await listAt(page, said.aloudTitle, 'voice.aloud')
  await page.keyboard.press('Enter')
  const second = await ask(page, 'Name the gate Review')
  expect([service.lists, service.pages, service.lines]).toEqual([0, 0, []])

  // (2) The list of commands, a few letters, the row with its second line, Enter: no list of the services, one page of voices, one line.
  await listAt(page, 'eleven')
  await expect(row(page).locator('.palette__title')).toHaveText(said.title)
  await expect(row(page).locator('.palette__hint')).toHaveText(said.hint)
  await page.screenshot({ path: test.info().outputPath('row.png') })
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
  await expect(head(page)).toHaveText(said.reading)
  await expect(quiet(page)).toHaveText(said.quiet)
  await expect.poll(() => service.lines.length).toBe(1)
  expect([service.lists, service.pages, service.lines]).toEqual([0, 1, [{ keys: ['provider', 'text', 'voice'], provider: MADE_PROVIDER, voice: MADE_VOICES[0], text: second }]])
  await page.screenshot({ path: test.info().outputPath('sign.png') })

  // (3) Quiet by the pointer: the request is ended and the sign is gone. A second press asks no page of voices again.
  await quiet(page).click()
  await expect(sign(page)).toHaveCount(0)
  await expect.poll(() => service.ended).toBe(1)
  await pressTheRow(page)
  await expect(head(page)).toHaveText(said.reading)
  await expect.poll(() => service.lines.length).toBe(2)
  expect([service.lists, service.pages]).toEqual([0, 1])
  // The key of the list of commands while the line is read: silence at once, the request is ended, and nothing is sent.
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await expect.poll(() => service.ended).toBe(2)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await expect(sign(page)).toHaveCount(0)
  expect(service.lines.length).toBe(2)

  // (4) An answer whose second line holds a made-up key: the line holds the sentence in its place and no eight signs
  // in a row of the value, and the page says once that part was not read.
  const value = madeUp(24, 98)
  await ask(page, 'Keep this in mind', `api_key: ${value}`)
  await pressTheRow(page)
  await expect.poll(() => service.lines.length).toBe(3)
  const { text } = service.lines[2]
  expect(text).toContain(said.leftOut)
  for (let at = 0; at + 8 <= value.length; at++) expect(text).not.toContain(value.slice(at, at + 8))
  expect((await messages(page)).filter((message) => message === said.secretNotRead)).toHaveLength(1)
  // The message has come in whole before its picture is taken.
  const message = page.locator('.chrome-toast').filter({ hasText: said.secretNotRead })
  await expect.poll(() => message.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
  await page.screenshot({ path: test.info().outputPath('message.png') })
  await quiet(page).click()
  await expect(sign(page)).toHaveCount(0)

  // (5) While a talk is presented the row is greyed with its reason, and a press of Enter on it sends nothing.
  await page.locator('canvas').first().click({ position: { x: 40, y: 400 } })
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
  await listAt(page, 'eleven')
  await expect(row(page)).toHaveAttribute('aria-disabled', 'true')
  await expect(row(page).locator('.palette__hint')).toHaveText(said.presenting)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  expect(service.lines.length).toBe(3)
  expect([service.lists, service.pages, errors]).toEqual([0, 1, []])
  expect(await page.evaluate(() => (window as unknown as { __soundMade: { started: number } }).__soundMade.started)).toBe(0)
})
