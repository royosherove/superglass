import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { AGENT_PROMPT, MAC_SCRIPT } from '../src/ui/voice/hearing/steps.ts'
import { pressChord, tellPlatform } from './keys.ts'
import type { Platform } from './keys.ts'
import { madeMicrophone, openOnWorkspaceDiagram, standInServer } from './voice/standIn.ts'
import type { StandIn } from './voice/standIn.ts'

/*
 * "How the app hears" on a person's own computer while no Whisper answers: one script to copy, one prompt for a
 * coding agent, and the six steps under them. On the stand-ins of the voice cases alone (e2e/voice/standIn.ts):
 * no line of the script is run and nothing is fetched. A Copy is pressed by Enter or by the pointer.
 */

const rows = (page: Page) => page.locator('.k-dialog [data-hearing]')
const part = (page: Page) => rows(page).locator('[data-hearing-steps]')
const toCopy = (page: Page) => part(page).locator(':scope > .k-copyline')
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText())
/** What the part says in its own paragraphs, from its head down. */
const sentences = (page: Page) => part(page).locator(':scope > p').allTextContents()

const CHAT_AGENT = 'The agent in the Agent tab cannot do this for you: Superglass gives it tools that change diagrams, and none that installs a program on your computer.'

/** The app on a computer of this kind with no Whisper that answers, and Settings opened at the part by keys alone. */
async function openHearing(page: Page, platform: Platform): Promise<{ server: StandIn; errors: string[] }> {
  await madeMicrophone(page)
  await tellPlatform(page, platform)
  const server = await standInServer(page)
  server.answers = false
  const errors = await openOnWorkspaceDiagram(page)
  await pressChord(page, 'Mod+K', platform)
  await page.keyboard.type('how the app hears')
  await page.keyboard.press('Enter')
  await expect(rows(page)).toHaveAttribute('data-hearing', 'no-answer')
  return { server, errors }
}

test('on a Mac the part begins with the script for a Mac and Linux: Copy hands the clipboard that script to the letter, the prompt has its own Copy, the sentence says that the agent of the chat cannot install it, and the six steps stand under them as before', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { server, errors } = await openHearing(page, 'mac')
  await expect(part(page).locator('h3')).toHaveText('Start Whisper on this computer')

  // The script stands whole on the page: more than ten lines, each on a line of its own or wrapped, none cut.
  const script = toCopy(page).first().locator('code')
  const drawn = await script.evaluate((code) => ({
    text: code.textContent,
    cut: code.scrollWidth > code.clientWidth,
    rows: Math.floor(code.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(code).lineHeight)),
  }))
  expect(drawn.text).toBe(MAC_SCRIPT)
  expect(MAC_SCRIPT.split('\n').length).toBeGreaterThan(10)
  expect(drawn.cut).toBe(false)
  expect(drawn.rows).toBeGreaterThanOrEqual(MAC_SCRIPT.split('\n').length)
  // Copy by the keyboard: the clipboard holds the script, letter for letter.
  await toCopy(page).first().getByRole('button', { name: 'Copy the script for a Mac or Linux', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => clipboard(page)).toBe(MAC_SCRIPT)

  // The prompt, by the pointer.
  expect(await toCopy(page).nth(1).locator('code').evaluate((code) => code.textContent)).toBe(AGENT_PROMPT)
  await toCopy(page).nth(1).getByRole('button', { name: 'Copy the prompt for a coding agent', exact: true }).click()
  await expect.poll(() => clipboard(page)).toBe(AGENT_PROMPT)
  await expect(toCopy(page)).toHaveCount(2)

  // What the part says, in its order; then the six steps as before.
  expect((await sentences(page)).slice(0, 5)).toEqual([
    'One script does it all: copy it, paste it into the Terminal and run it. Read it first: nobody at Superglass has run it yet.',
    'It puts whisper.cpp into the folder whisper.cpp in your home folder, downloads the model (1.5 GiB), builds it and starts it. It asks for no password and removes nothing. Whisper runs in that window: leave it open.',
    'Or give this to a coding agent on your own computer:',
    CHAT_AGENT,
    'Or step by step, on a Mac:',
  ])
  await expect(part(page).locator('[data-hearing-step] h4')).toHaveText([
    'Step 0. Your Mac has git',
    'Step 0. Your Mac has CMake',
    'Step 1. Get whisper.cpp',
    'Step 2. Download the model: 1.5 GiB',
    'Step 3. Build it',
    'Step 4. Start Whisper, and leave it running',
  ])
  const under = await part(page).evaluate((own) => own.querySelector('[data-hearing-chat-agent]')!.getBoundingClientRect().bottom <= own.querySelector('[data-hearing-step]')!.getBoundingClientRect().top)
  expect(under).toBe(true)

  // Once a Whisper answers the whole part stands after "Send".
  server.answers = true
  await rows(page).getByRole('button', { name: 'Check again' }).click()
  await expect(rows(page)).toHaveAttribute('data-hearing', 'answers')
  await expect(rows(page).locator('h3')).toHaveText(['Try it', 'Send', 'Start Whisper on this computer', 'Good to know'])
  await expect(toCopy(page)).toHaveCount(2)
  expect(server.stretches).toEqual([])
  expect(server.asked).toEqual([])
  expect(errors).toEqual([])
})

test('on a Windows browser one sentence sends a person to the prompt for a coding agent: no script is drawn, and Copy hands the clipboard the prompt to the letter', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const { errors } = await openHearing(page, 'windows')
  await expect(part(page).locator('h3')).toHaveText('Start Whisper on this computer')
  expect((await sentences(page)).slice(0, 3)).toEqual(['On Windows, give the prompt below to a coding agent on your own computer.', CHAT_AGENT, 'Or step by step, on a Mac:'])
  await expect(toCopy(page)).toHaveCount(1)
  expect(await toCopy(page).locator('code').evaluate((code) => code.textContent)).toBe(AGENT_PROMPT)
  await toCopy(page).getByRole('button', { name: 'Copy the prompt for a coding agent', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => clipboard(page)).toBe(AGENT_PROMPT)
  expect(errors).toEqual([])
})
