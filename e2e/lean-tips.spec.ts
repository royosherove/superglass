import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { CONNECT, TEXT } from '../src/factory/words/leanLines.ts'
import { nodeCount, openApp, viewAtRest } from './helpers.ts'

/*
 * THE KEY THAT A BUTTON SHOWS, in its tip or as a key cap, at 1280 x 720, by a real pointer at rest on each button
 * and real keys: a button shows a key only where a press of that key runs its command now. In the simple UI a typed
 * letter starts the name of a shape, so a button whose command sits on a bare letter shows its other key or none;
 * one command gives the letters back to the shortcuts, and every button then shows its letter again at once.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
const ADVANCED_WITH_SHAPES = 'shell=full&app=basic&sample=tiny&mode=2d'
const EMPTY_BUILD = 'shell=lean&app=factory&view=build&mode=2d'
const OBSERVE = 'shell=lean&sample=ai-software-factory&mode=2d&view=observe'

const LETTERS = 'view.shell.letters'
const BURST = 'flow.burst'
const PLAY = 'flow.toggle'
const CHAT = 'agent.chat'
const PANEL = 'factory.dock'

const LINE = '[data-testid="lean-tools"]'
const BAR = '[data-testid="flow-bar"]'
const LIST = '.lean-shapes'
const TIP = '.k-tooltip'
const CHAT_BUTTON = `[data-testid="build-start"] [data-command="${CHAT}"]`
const PANEL_X = `[data-command="${PANEL}"]`

/** The caps of the key that a tip or a row of a list prints. */
const caps = (page: Page, within: string): Promise<string[]> => page.locator(`${within} .k-kbd__key`).allTextContents()

interface Registered {
  id: string
  title: string
  keys?: string[]
}

/** A command as the page has it: its title and its keys are read here and typed nowhere. */
const command = (page: Page, id: string): Promise<Registered> =>
  page.evaluate((asked) => (window.__app.allCommands() as Registered[]).find((one) => one.id === asked)!, id)

const run = (page: Page, id: string): Promise<boolean> => page.evaluate((asked) => window.__app.runCommand(asked) as boolean, id)

/** The key caps in the tip of a button, read once the pointer rests on the button and its tip stands. */
async function capsOfTip(page: Page, button: Locator): Promise<string[]> {
  await page.mouse.move(2, 2)
  await expect(page.locator(TIP)).toBeHidden()
  await button.hover()
  await expect(page.locator(TIP)).toBeVisible()
  return caps(page, TIP)
}

test('where a typed letter starts a name the tip of a button shows no single letter; after the command that gives the letters to the shortcuts it shows its letter again, and the advanced UI shows it as before', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)

  // A small letter typed on the drawing opens the list of shapes: a letter starts a name here.
  await page.keyboard.press('r')
  await expect(page.locator(LIST)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator(LIST)).toHaveCount(0)

  const connect = page.locator(LINE).getByRole('button', { name: new RegExp(`^${CONNECT}`) })
  const text = page.locator(LINE).getByRole('button', { name: new RegExp(`^${TEXT}`) })
  const burst = page.locator(BAR).getByRole('button', { name: (await command(page, BURST)).title })
  const play = page.locator(BAR).getByRole('button', { name: (await command(page, PLAY)).title })
  const connectTool = await command(page, (await connect.getAttribute('data-command'))!)
  const letters = [connectTool, await command(page, (await text.getAttribute('data-command'))!), await command(page, BURST)].map(({ keys }) => keys!)
  for (const keys of letters) expect(keys, 'the command has one key, a letter').toEqual([expect.stringMatching(/^[A-Z]$/)])

  const shown = async () => [await capsOfTip(page, connect), await capsOfTip(page, text), await capsOfTip(page, burst)]
  expect(await shown(), 'a letter starts a name').toEqual([[], [], []])
  expect(await capsOfTip(page, play), 'a key that still runs its command').toEqual((await command(page, PLAY)).keys!.slice(0, 1))

  expect(await run(page, LETTERS)).toBe(true)
  expect(await shown(), `after “${(await command(page, LETTERS)).title}”`).toEqual(letters)
  expect(await run(page, LETTERS)).toBe(true)
  expect(await shown(), 'the letters start names again').toEqual([[], [], []])

  await openApp(page, ADVANCED_WITH_SHAPES)
  await viewAtRest(page)
  const tool = page.locator('.app__rail').getByRole('button', { name: new RegExp(`^${CONNECT}\\.`) })
  expect(await capsOfTip(page, tool), 'the advanced UI').toEqual(connectTool.keys)
  expect(errors).toEqual([])
})

test('the button of the chat on the card of an empty drawing shows the chord of the chat and no single letter, and the x of the panel under the drawing shows no key, where a typed letter starts a name; after the command that gives the letters to the shortcuts each shows its letter', async ({ page }) => {
  const errors = await openApp(page, EMPTY_BUILD)
  await viewAtRest(page)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page), { message: 'the drawing is empty' }).toBe(0)
  await expect(page.locator(CHAT_BUTTON)).toBeVisible()
  const chat = (await command(page, CHAT)).keys!
  const letterOfChat = chat.find((key) => key.length === 1)!

  await expect.poll(async () => (await caps(page, CHAT_BUTTON)).length, { message: 'the chord of the chat: more than one cap' }).toBeGreaterThan(1)
  expect((await caps(page, CHAT_BUTTON)).at(-1)).toBe(letterOfChat)
  expect(await run(page, LETTERS)).toBe(true)
  await expect.poll(() => caps(page, CHAT_BUTTON), { message: 'the letter alone' }).toEqual([letterOfChat])
  expect(await run(page, LETTERS)).toBe(true)
  await expect.poll(async () => (await caps(page, CHAT_BUTTON)).length).toBeGreaterThan(1)

  await openApp(page, OBSERVE)
  await viewAtRest(page)
  const x = page.locator(PANEL_X).first()
  if (!(await x.isVisible())) expect(await run(page, PANEL)).toBe(true)
  await expect(x).toBeVisible()
  expect(await capsOfTip(page, x), 'a letter starts a name').toEqual([])
  expect(await run(page, LETTERS)).toBe(true)
  expect(await capsOfTip(page, x), 'the letter of the panel').toEqual((await command(page, PANEL)).keys)
  expect(errors).toEqual([])
})
