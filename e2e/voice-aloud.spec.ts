import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { answerTo, madeMicrophone, microphone, noRealRecogniser, openOnWorkspaceDiagram, press, say, standInServer, turnOn } from './voice/standIn.ts'
import { ALBA, BRUNO, CHIARA, REMOTE, endLine, noRealVoice, standInVoice, voiceAsked } from './voice/standInVoice.ts'
import type { ListedVoice } from './voice/standInVoice.ts'

/**
 * An agent's answer read aloud, in a window of 1280 x 720 in the classic interface, by real keys and a real
 * pointer. NO SOUND, NO SPEECH SERVICE AND NO REAL AGENT: the server is stood in for by routes, the microphone
 * is a made tone, and the browser's own voice is a stand-in that notes what it is asked to say and says nothing.
 *
 * The stand-in voice ends a line only when the case says so, and the app silences a line that has not ended ten
 * seconds and a fifth of a second a letter after it began. So the sentences are long: each answer is one line of
 * more than half a minute, and nothing between its beginning and the step that ends it waits longer than it must.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The browser's default is a remote voice that bears a name of its own; no voice of this machine is the default. */
const VOICES: ListedVoice[] = [{ ...REMOTE, default: true }, { ...ALBA, default: false }, BRUNO, CHIARA]
const OF_THIS_MACHINE = VOICES.filter((voice) => voice.localService).map((voice) => voice.voiceURI)

/** What is said, in the order of the case: plain words with no mark and no digit, so each answer is read whole as one sentence. */
const SAID = {
  read: 'put one more reviewer between the builder and the gate so that every change is read by a second pair of eyes before anybody merges it into the line',
  meanwhile: 'and while you are there give the gate a rule that sends a change back to the builder whenever the second reviewer finds a fault in what was written',
  afterQuiet: 'now draw a small store of notes beside the reviewer where each finding is kept so that the builder can read all of them again on a later day',
  afterTheLine: 'then join the store of notes to the builder with a dashed line that says when the notes are read and name that line with a few friendly words',
  switchOff: 'last of all move the whole row a little to the right so that the new shapes stand clear of the left edge and nothing lies on anything else',
}

/** The key of this browser that keeps the switch. */
const ALOUD_KEPT = 'superglass.voice.aloud'

const sign = (page: Page): Locator => page.locator('[data-voice-sign]')
const head = (page: Page): Locator => sign(page).locator('.voice-sign__state')
const quiet = (page: Page): Locator => sign(page).locator('[data-voice-quiet]')
const box = (page: Page): Locator => page.locator('[data-agent-message]')
const dialog = (page: Page): Locator => page.locator('.k-dialog')
const row = (page: Page): Locator => page.locator('.palette__row[data-command="voice.aloud"]')
const lastTurn = (page: Page): Locator => page.locator('[data-agent-turn]').last()
const kept = (page: Page): Promise<string | null> => page.evaluate((key) => window.localStorage.getItem(key), ALOUD_KEPT)
/** The title of the command that the switch is, read from the command. */
const aloudTitle = (page: Page): Promise<string> => page.evaluate(() => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === 'voice.aloud')!.title)

/** The words of the sign, read from the app's own module as the page has it: no sentence of the app is typed here. */
const signWords = (page: Page): Promise<{ LISTENING: string; READING_ALOUD: string; QUIET: string; NOT_HEARD_ALOUD: string }> =>
  page.evaluate(async (words) => {
    const { LISTENING, READING_ALOUD, QUIET, NOT_HEARD_ALOUD } = await import(/* @vite-ignore */ words)
    return { LISTENING, READING_ALOUD, QUIET, NOT_HEARD_ALOUD }
  }, '/src/ui/voice/words.ts')

/** What the stand-in voice was asked so far: the lines in their order, the voice of the last one, how often it was silenced. */
async function asked(page: Page): Promise<{ lines: string[]; voice: string | null; silenced: number }> {
  const noted = await voiceAsked(page)
  return { lines: noted.asked.map((line) => line.text), voice: noted.asked.at(-1)?.voice ?? null, silenced: noted.cancelled }
}

/** The list of commands by its key, with the row of the switch lit by its title. */
async function listAtTheSwitch(page: Page, title: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(dialog(page)).toBeVisible()
  await page.keyboard.type(title)
  await expect(row(page)).toHaveAttribute('aria-selected', 'true')
}

/** Turns the switch by its row of the list of commands: Enter. */
async function turnTheSwitch(page: Page, title: string): Promise<void> {
  await listAtTheSwitch(page, title)
  await page.keyboard.press('Enter')
  await expect(dialog(page)).toHaveCount(0)
}

/** Opens the list again and reads whether the row of the switch is ticked; Esc leaves it. */
async function rowIsTicked(page: Page, title: string, ticked: boolean): Promise<void> {
  await listAtTheSwitch(page, title)
  await expect(row(page).locator('.palette__lead svg')).toHaveCount(ticked ? 1 : 0)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
}

/** The answer to `words` stands in the chat and its turn has ended. */
async function answered(page: Page, words: string): Promise<void> {
  await expect(lastTurn(page).locator('.agent__answer')).toContainText(answerTo(words), { timeout: 20_000 })
  await expect(lastTurn(page)).not.toHaveAttribute('data-agent-turn', 'working')
}

test('with the switch on the answer to a spoken sentence is read by a voice of this machine while the sign says Reading aloud; Quiet silences it at once; a sentence heard meanwhile is not sent; a line that ends leaves the app listening; with the switch off the voice is asked for nothing', async ({ page }) => {
  // Five sentences are said, each sent after a breath, and the list of commands opens four times.
  test.slow()
  await madeMicrophone(page)
  await standInVoice(page, VOICES)
  const server = await standInServer(page)
  const errors = await openOnWorkspaceDiagram(page)
  await noRealVoice(page)
  await noRealRecogniser(page)

  // The switch by the list of commands: the browser keeps it, the row is ticked, and the voice was asked for nothing.
  const title = await aloudTitle(page)
  const { LISTENING, READING_ALOUD, QUIET, NOT_HEARD_ALOUD } = await signWords(page)
  expect(await kept(page)).toBeNull()
  await turnTheSwitch(page, title)
  await expect.poll(() => kept(page)).toBe('on')
  await rowIsTicked(page, title, true)
  expect(await asked(page)).toEqual({ lines: [], voice: null, silenced: 0 })

  // The microphone on and allowed by the browser, one sentence said: one message, and its answer is handed to
  // the voice once, with a voice of this machine, while the sign says so and its one button silences.
  await turnOn(page)
  await page.context().grantPermissions(['microphone'])
  await say(page, server, SAID.read)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID.read])
  await expect.poll(async () => (await asked(page)).lines, { timeout: 20_000 }).toEqual([answerTo(SAID.read)])
  await expect(head(page)).toHaveText(READING_ALOUD)
  await expect(quiet(page)).toHaveText(QUIET)
  const first = await asked(page)
  expect(OF_THIS_MACHINE).toContain(first.voice)
  expect(first.voice).not.toBe(REMOTE.voiceURI)
  expect(first.silenced).toBe(0)
  await answered(page, SAID.read)

  // A sentence heard while the line is read stands in no box and reaches no agent: the sign says why.
  await say(page, server, SAID.meanwhile)
  await expect(sign(page).locator('.voice-sign__says').filter({ hasText: NOT_HEARD_ALOUD })).toHaveText(NOT_HEARD_ALOUD, { timeout: 20_000 })
  await expect(box(page)).toHaveValue('')
  expect(server.asked).toEqual([SAID.read])

  // Quiet, by the pointer, while the button still says so: the voice is silenced once and the microphone stays on.
  await expect(quiet(page)).toHaveText(QUIET)
  await press(page, '[data-voice-quiet]')
  await expect.poll(async () => (await asked(page)).silenced).toBe(1)
  await expect(head(page)).toHaveText(LISTENING)
  expect(await microphone(page)).toEqual({ calls: 1, open: 1 })
  expect((await asked(page)).lines).toHaveLength(1)

  // The next sentence is a message again, and its answer is read: the sentence that was not taken never comes out as it.
  await say(page, server, SAID.afterQuiet)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID.read, SAID.afterQuiet])
  await expect.poll(async () => (await asked(page)).lines, { timeout: 20_000 }).toEqual([answerTo(SAID.read), answerTo(SAID.afterQuiet)])
  await expect(head(page)).toHaveText(READING_ALOUD)
  expect(OF_THIS_MACHINE).toContain((await asked(page)).voice)

  // The voice says that line to its end: the app listens again with no press and nothing was silenced.
  await endLine(page)
  await expect(head(page)).toHaveText(LISTENING)
  await expect(quiet(page)).toHaveCount(0)
  expect((await asked(page)).silenced).toBe(1)
  await say(page, server, SAID.afterTheLine)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID.read, SAID.afterQuiet, SAID.afterTheLine])
  await expect.poll(async () => (await asked(page)).lines, { timeout: 20_000 }).toHaveLength(3)
  await expect(head(page)).toHaveText(READING_ALOUD)

  // The switch off by its command: the list silences the line that is read, the browser keeps the switch off and
  // the row is no longer ticked. After each use of the list the app listens again by itself.
  await turnTheSwitch(page, title)
  await expect.poll(() => kept(page)).toBe('off')
  await expect(head(page)).toHaveText(LISTENING)
  expect((await asked(page)).silenced).toBe(2)
  await rowIsTicked(page, title, false)
  await expect(head(page)).toHaveText(LISTENING)

  // One more sentence is a message and is answered in the chat: the voice is asked for nothing.
  await say(page, server, SAID.switchOff)
  await expect.poll(() => server.asked, { timeout: 30_000 }).toEqual([SAID.read, SAID.afterQuiet, SAID.afterTheLine, SAID.switchOff])
  await answered(page, SAID.switchOff)
  expect(await asked(page)).toEqual({ lines: [answerTo(SAID.read), answerTo(SAID.afterQuiet), answerTo(SAID.afterTheLine)], voice: first.voice, silenced: 2 })

  expect(errors).toEqual([])
  await noRealVoice(page)
  await noRealRecogniser(page)
})
