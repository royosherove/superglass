import { expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'
import { connectSteps } from '../src/api/connect.ts'
import type { AgentKind, ConnectFacts } from '../src/api/connect.ts'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { DIALOG_TITLE } from '../src/ui/connect/words.ts'
import { layerCount, openApp, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'
import { standInServer } from './voice/standIn.ts'

/*
 * THE APP IS AGENT NATIVE, AND THE PAGE SAYS SO. In the Agent tab an empty chat starts with how to connect an
 * agent of the person's own: two rows for the agent in use, the skill and the tools (MCP), each a sentence and
 * one button that copies, which step back to one line once both are there or the person put them away. And the first
 * time the page loads, one short card says that an agent drives the app by the command line, the MCP server and
 * a skill.
 *
 * In the classic UI and in the simple UI at 1280 x 720, by real keys and a real pointer. Every answer of a server
 * is stood in: the chat's (./voice/standIn.ts: no agent is asked anything) and what a server says of how an agent
 * connects (`GET /api/connect`), laid after the chat's stand-in, which answers that address with 404. A script
 * is never shown the card by itself: the cases ask for it by the word of the address, `?agent=native`.
 */

const HOME = '/home/ada'
const ADDRESS = 'http://127.0.0.1:4317'
const SCRIPT = `${HOME}/superglass/cli/bin.js`
/** What a server on this computer says of itself, where it did not look for the skill or the entry of the tools. */
const FACTS: ConnectFacts = {
  address: ADDRESS,
  reach: 'this-computer',
  workspace: `${HOME}/diagrams`,
  home: HOME,
  command: { script: SCRIPT, built: true },
  entry: { mcpServers: { superglass: { command: 'node', args: [SCRIPT, 'mcp', '--server', ADDRESS] } } },
  skill: { folder: `${HOME}/superglass/skills/superglass`, address: `${ADDRESS}/api/skill` },
  open: [],
}
/** The agents of the chat's list: two that are kinds of their own, and one of the person's own. */
const AGENTS = [
  { id: 'claude', name: 'Claude Code', installed: true },
  { id: 'kiro', name: 'Kiro', installed: true },
  { id: 'mine', name: 'My own agent', installed: true },
]

const PANEL = '[data-agent-panel]'
const BOX = '[data-agent-message]'
const START = '.agent__start'
const PART = '[data-agent-own]'
const LINE = '[data-agent-own-line]'
const CARD = '[data-agent-native]'
const SWITCH = 'button.chrome-status__shell'
/** The status that says whether an agent can connect: on the top bar, and in the simple UI in the head of the chat. */
const STATUS = 'button.chrome-connect, [data-testid="lean-connects"] button'
const DOOR = 'Command line, other agents…'
const AWAY_KEY = 'superglass.agent.ownAgentAway'
const CARD_KEY = 'superglass.agent.nativeCard'
const SHELLS = ['classic', 'simple'] as const
type Shell = (typeof SHELLS)[number]

const row = (page: Page, step: 'skill' | 'tools') => page.locator(`${PART} [data-own-step="${step}"]`)
const stepLine = (kind: AgentKind, step: 'skill' | 'tools', facts: ConnectFacts = FACTS): string => connectSteps(facts, kind).find((one) => one.id === step)!.line
const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText())
const inFocus = (page: Page): Promise<string> => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '').trim())
/** The keys of the browser that this piece keeps. */
const kept = (page: Page): Promise<string[]> => page.evaluate((keys) => keys.filter((key) => window.localStorage.getItem(key) !== null), [AWAY_KEY, CARD_KEY])

/** The page as the Superglass server hands it out: with the mark that tells the app a server stands behind it. */
async function servedByTheServer(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-server" content="1">') })
    },
  )
}

/** The server stood in: the chat with its agents, then what the server says of how an agent connects. */
async function standIn(page: Page, facts: () => ConnectFacts = () => FACTS, agent = 'claude'): Promise<void> {
  await standInServer(page, { list: { folders: true, default: agent, harnesses: AGENTS } })
  await page.route(
    (url) => url.pathname === '/api/connect',
    (route) => route.fulfill({ json: facts() }),
  )
  await servedByTheServer(page)
}

/**
 * The app on the example of a first run, in the interface asked for (the simple UI by a press on the switch in the
 * status bar). `first`: what the page is waited for as it opens, before the switch is pressed.
 */
async function open(page: Page, shell: Shell, query = 'mode=2d&theme=dark', first: () => Promise<void> = async () => {}): Promise<string[]> {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, query)
  await viewAtRest(page)
  await first()
  if (shell === 'simple') {
    await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
    await viewAtRest(page)
  }
  return errors
}

/** The chat with the keyboard in its message box: by its key, or by a press on the box where the tab is in front already (the key would put it away). */
async function openChat(page: Page): Promise<void> {
  if (await page.locator(PANEL).isVisible()) await page.locator(BOX).click()
  else await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
}

/**
 * The chat open with what it says of connecting an agent of one's own. The status looks for the server once as
 * the page starts and gives up after 2.5 s, which a busy machine can take over a stood-in answer: a press on the
 * status looks again, as a person's would.
 */
async function openChatOnPart(page: Page): Promise<void> {
  await openChat(page)
  const said = page.locator(`${PART}, ${LINE}`).first()
  for (let tries = 0; tries < 3 && !(await said.waitFor({ timeout: 6_000 }).then(() => true, () => false)); tries++) {
    await page.locator(STATUS).first().click()
    await expect(page.locator('.k-dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.k-dialog')).toHaveCount(0)
  }
  await expect(said).toBeVisible()
  await page.locator(BOX).click()
  await expect(page.locator(BOX)).toBeFocused()
}

/** Whether something of the empty chat is whole in sight inside its block, with no scroll. */
const inSight = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate(
    ([block, one]) => {
      const room = document.querySelector(block)!.getBoundingClientRect()
      const box = document.querySelector(one)!.getBoundingClientRect()
      return box.height > 0 && box.top >= room.top - 0.5 && box.bottom <= room.bottom + 0.5
    },
    [START, selector],
  )

const grantClipboard = (context: BrowserContext): Promise<void> => context.grantPermissions(['clipboard-read', 'clipboard-write'])

for (const shell of SHELLS) {
  test(`${shell} UI: in an empty chat the way to connect your own agent stands first: two rows for the agent in use, each button copies what the dialog copies, and Tab reaches them before the message box`, async ({ page, context }) => {
    await grantClipboard(context)
    await standIn(page)
    const errors = await open(page, shell)
    await openChatOnPart(page)

    // First in the empty chat, under the dialog's own title; its title, the first row's button and its sentence are in sight with no scroll.
    await expect(page.locator(PART)).toHaveAttribute('data-agent-own', 'claude')
    expect(await page.locator(START).evaluate((start) => start.firstElementChild?.hasAttribute('data-agent-own'))).toBe(true)
    await expect(page.locator(`${PART} h3`)).toHaveText(DIALOG_TITLE)
    await expect(page.locator(`${PART} h4`)).toHaveText(['The skill', 'The tools (MCP)Not tried yet.'])
    for (const seen of [`${PART} h3`, `${PART} [data-own-step="skill"] button`, `${PART} [data-own-step="skill"] p`]) expect(await inSight(page, seen), seen).toBe(true)
    await expect(row(page, 'skill').locator('p')).toHaveText('Teaches Claude Code when and how to use Superglass. If it is already installed, the command says so and changes nothing.')
    // No command is drawn in the narrow panel: the buttons say what they copy.
    await expect(page.locator(`${PART} code, ${PART} pre`)).toHaveCount(0)
    await expect(page.locator(`${PART} [data-own-step] button`)).toHaveText(['Copy the command', 'Copy the command'])

    // Shift+Tab from the message box walks back through the part's buttons in the order in which they are seen.
    const back: string[] = []
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Shift+Tab')
      back.push(await inFocus(page))
    }
    expect(back).toEqual(['Put away', DOOR, 'Copy the command', 'Copy the command'])
    // Space presses a button of the part and the keyboard stays on it; so does the key for a new line, on the next.
    await page.keyboard.press('Space')
    await expect.poll(() => clipboard(page)).toBe(stepLine('claude', 'skill'))
    await expect(row(page, 'skill').locator('button')).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect.poll(() => clipboard(page)).toBe(stepLine('claude', 'tools'))
    await expect(row(page, 'tools').locator('button')).toBeFocused()
    // A letter typed with the keyboard on a button of the part is the message's.
    await page.keyboard.type('h')
    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('h')
    await page.keyboard.press('Backspace')

    // Another agent chosen in the header: the part follows. Kiro's entry of several lines is copied whole.
    await page.locator(`${PANEL} [data-agent-setting="agent"] [role="combobox"]`).click()
    await page.getByRole('option', { name: 'Kiro' }).click()
    await expect(page.locator(PART)).toHaveAttribute('data-agent-own', 'kiro')
    await row(page, 'tools').getByRole('button', { name: 'Copy the entry' }).click()
    const entry = await clipboard(page)
    expect(entry).toBe(stepLine('kiro', 'tools'))
    expect(entry.split('\n').length).toBeGreaterThan(5)

    // The door opens the dialog that is there already, and its Copy for that kind copies the same.
    await page.locator(PART).getByRole('button', { name: DOOR }).click()
    const dialog = page.locator('.k-dialog')
    await expect(dialog).toContainText('Set it up once')
    await dialog.getByRole('radio', { name: 'Kiro', exact: true }).click()
    await page.evaluate(() => navigator.clipboard.writeText(''))
    await dialog.locator('[data-step="tools"] button').click()
    await expect.poll(() => clipboard(page)).toBe(entry)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // An agent of the person's own is "your agent".
    await page.locator(`${PANEL} [data-agent-setting="agent"] [role="combobox"]`).click()
    await page.getByRole('option', { name: 'My own agent' }).click()
    await expect(page.locator(PART)).toHaveAttribute('data-agent-own', 'agents')
    await expect(row(page, 'skill').locator('p')).toContainText('Teaches your agent when and how to use Superglass.')
    expect(await kept(page)).toEqual([])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: where the server says that the skill is there its row says so and offers nothing; where it says both, one line stands under the things to ask and opens the dialog`, async ({ page }) => {
    let found = { skill: true, tools: false }
    await standIn(page, () => ({ ...FACTS, skill: { ...FACTS.skill, found: { claude: found.skill } }, mcp: { found: { claude: found.tools } } }))
    const errors = await open(page, shell)
    await openChatOnPart(page)

    await expect(row(page, 'skill')).toHaveAttribute('data-own-face', 'there')
    await expect(row(page, 'skill').locator('p')).toHaveText('The skill is installed for Claude Code.')
    await expect(row(page, 'skill').locator('button')).toHaveCount(0)
    await expect(row(page, 'tools')).toHaveAttribute('data-own-face', 'notThere')
    await expect(row(page, 'tools').locator('p')).toHaveText('Gives Claude Code the Superglass tools while this app runs.')
    await expect(row(page, 'tools').locator('button')).toHaveCount(1)

    // The server now says both: asked again by the door of the dialog, which reads the installation afresh.
    found = { skill: true, tools: true }
    await page.locator(PART).getByRole('button', { name: DOOR }).click()
    await page.keyboard.press('Escape')
    await expect(page.locator(PART)).toHaveCount(0)
    await expect(page.locator(LINE)).toHaveText('Claude Code has the skill and the Superglass tools.')
    expect(await page.locator(START).evaluate((start) => start.lastElementChild?.hasAttribute('data-agent-own-line'))).toBe(true)
    expect(await inSight(page, LINE)).toBe(true)
    await page.locator(LINE).click()
    await expect(page.locator('.k-dialog')).toContainText('Set it up once')
    // Remembered nowhere: it is read from each answer.
    expect(await kept(page)).toEqual([])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: Put away takes the part off, the keyboard is in the message box, and after a reload the part is still away`, async ({ page }) => {
    // Two loads of the page.
    test.slow()
    await standIn(page)
    const errors = await open(page, shell)
    await openChatOnPart(page)
    await expect(page.locator(PART)).toBeVisible()
    const boxWith = await page.locator(BOX).boundingBox()

    await page.locator(PART).getByRole('button', { name: 'Put away' }).click()
    await expect(page.locator(PART)).toHaveCount(0)
    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(LINE)).toHaveText(DIALOG_TITLE)
    // The message box stands where it stood with the part above it.
    expect(await page.locator(BOX).boundingBox()).toEqual(boxWith)
    expect(await kept(page)).toEqual([AWAY_KEY])

    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    await viewAtRest(page)
    await openChatOnPart(page)
    await expect(page.locator(LINE)).toHaveText(DIALOG_TITLE)
    await expect(page.locator(PART)).toHaveCount(0)
    expect(await kept(page)).toEqual([AWAY_KEY])
    expect(errors).toEqual([])
  })

  test(`${shell} UI: the card at a first load: three lines, the keyboard stays where it was, Tab reaches its two buttons, Connect your agent opens the Agent tab with the part in sight and the keyboard in the message box, and a reload shows no card`, async ({ page }) => {
    // Two loads of the page.
    test.slow()
    await standIn(page)
    const errors = await open(page, shell, 'mode=2d&theme=dark&agent=native')
    const card = page.locator(CARD)
    await expect(card).toBeVisible()
    await expect(card.locator('h2')).toHaveText('Superglass is agent native')
    await expect(card.locator('p > span')).toHaveText(['Command line: your agent runs superglass commands.', 'MCP server: your agent gets the Superglass tools.', 'Skill: it teaches your agent when and how to use them.'])
    await expect(card.locator('button')).toHaveText(['Connect your agent', 'Close'])
    // The word leaves the address as the card appears, and the browser remembers the card.
    expect(new URL(page.url()).searchParams.has('agent')).toBe(false)
    expect(await kept(page)).toEqual([CARD_KEY])
    // It never takes the keyboard: Space still plays.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    if (shell === 'classic') {
      await page.keyboard.press('Space')
      await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === true)
      await page.keyboard.press('Space')
      await page.waitForFunction(() => window.__app.factory.useRun.getState().playing === false)
      await expect(card).toBeVisible()
    }
    // Tab reaches its two buttons, one after the other.
    await card.getByRole('button', { name: 'Connect your agent' }).focus()
    await page.keyboard.press('Tab')
    await expect(card.getByRole('button', { name: 'Close' })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')

    await expect(card).toHaveCount(0)
    await expect(page.locator(BOX)).toBeFocused()
    await openChatOnPart(page)
    expect(await inSight(page, `${PART} h3`)).toBe(true)

    await page.reload()
    await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
    await viewAtRest(page)
    await expect(page.locator(CARD)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  // Each in a browser of its own: after an edit or another diagram the next load starts on a drawing of the person's own.
  for (const way of ['Close', 'an edit of the drawing', 'another diagram on the stage'] as const) {
    test(`${shell} UI: ${way} closes the card for good`, async ({ page }) => {
      await standIn(page)
      const errors = await open(page, shell, 'mode=2d&theme=dark&agent=native')
      const card = page.locator(CARD)
      await expect(card).toBeVisible()
      if (way === 'Close') {
        await card.getByRole('button', { name: 'Close' }).click()
        // It opened nothing and moved no keyboard into the chat.
        await expect(page.locator(BOX)).toHaveCount(0)
      } else if (way === 'an edit of the drawing') {
        // A layer more, by its command.
        const layers = await layerCount(page)
        await pressOrRun(page, 'layer.addAbove')
        await expect.poll(() => layerCount(page)).toBe(layers + 1)
      } else {
        await page.keyboard.press('Alt+ControlOrMeta+n')
      }
      await expect(card).toHaveCount(0)
      // For good: undo brings the drawing back, and no card with it.
      if (way === 'an edit of the drawing') {
        await page.keyboard.press('ControlOrMeta+z')
        await viewAtRest(page)
        await expect(card).toHaveCount(0)
      }
      expect(await kept(page)).toEqual([CARD_KEY])
      expect(errors).toEqual([])
    })
  }
}

// Once, not in each interface: where the card is never due. The first is a script with no word in the address; the others ask for the card.
for (const [where, query] of [
  ['for a script', 'mode=2d'],
  ['at sample=', 'mode=2d&agent=native&sample=tiny'],
  ['at doc=', 'mode=2d&agent=native&doc=none'],
  ['at ui=0', 'mode=2d&agent=native&ui=0'],
  ['at present=1', 'mode=2d&agent=native&present=1'],
  ['in a practice session', 'mode=2d&agent=native&tutorial=firstSteps'],
] as const) {
  test(`no card ${where}`, async ({ page }) => {
    await standIn(page)
    await page.setViewportSize({ width: 1280, height: 720 })
    await openApp(page, query)
    await viewAtRest(page)
    // Long enough for a card that was due to have come: it comes with the open view's first word.
    await page.waitForTimeout(1_000)
    await expect(page.locator(CARD)).toHaveCount(0)
    expect(await kept(page)).toEqual([])
  })
}

/**
 * The drawing on the page beside the card: how many shapes have any of their footprint under the card's box, how
 * many reach past the stage, and how wide and high the footprints are together, in px.
 */
const drawingBesideCard = (page: Page): Promise<{ under: number; outside: number; wide: number; high: number }> =>
  page.evaluate((cardAt) => {
    const { useDoc, bridge } = window.__app
    const camera = bridge.root!.camera
    camera.updateMatrixWorld()
    const stage = bridge.root!.gl.domElement.getBoundingClientRect()
    const onPage = (x: number, z: number) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: stage.left + ((v.x + 1) / 2) * stage.width, y: stage.top + ((1 - v.y) / 2) * stage.height }
    }
    const shapes = Object.values(useDoc.getState().doc.nodes as unknown as Record<string, { position: { x: number; z: number }; size: { width: number; depth: number } }>)
    const boxes = shapes.map(({ position, size }) => {
      const corners = [-1, 1].flatMap((dx) => [-1, 1].map((dz) => onPage(position.x + (dx * size.width) / 2, position.z + (dz * size.depth) / 2)))
      const [xs, ys] = [corners.map((corner) => corner.x), corners.map((corner) => corner.y)]
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    })
    const card = document.querySelector(cardAt)?.getBoundingClientRect()
    const edge = (side: 'left' | 'right' | 'top' | 'bottom', pick: (...values: number[]) => number) => pick(...boxes.map((box) => box[side]))
    return {
      under: card ? boxes.filter((box) => box.left < card.right && box.right > card.left && box.top < card.bottom && box.bottom > card.top).length : 0,
      outside: boxes.filter((box) => box.left < stage.left || box.right > stage.right || box.top < stage.top || box.bottom > stage.bottom).length,
      wide: Math.round(edge('right', Math.max) - edge('left', Math.min)),
      high: Math.round(edge('bottom', Math.max) - edge('top', Math.min)),
    }
  }, CARD)

/**
 * Whether the camera stands on a view that the drawing keeps. The first-run example opens on one in 3D, and the
 * card has the drawing framed for itself a moment after the camera has come to rest there: a stage that changes
 * size in that moment (the switch to the simple UI) keeps the view as it is, and nothing is framed for the card.
 */
const onKeptView = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const { useDoc, bridge } = window.__app
    const at: number[] = bridge.camera.getPose().position
    return (useDoc.getState().doc.views as { pose: { position: number[] } }[]).some(({ pose }) => pose.position.every((n, axis) => Math.abs(n - at[axis]) < 1))
  })

/** The ways the card of a first load comes to stand over Basic's stage: the address names Basic, flat and in 3D; or the simple UI is switched on under the card. */
const ROADS_TO_BASIC = [
  { road: 'flat', query: 'app=basic&mode=2d&theme=dark&agent=native', shells: SHELLS },
  { road: 'in 3D, on the view the example opens on', query: 'app=basic&theme=dark&agent=native', shells: SHELLS },
  { road: 'flat, after the switch pressed under the card', query: 'mode=2d&theme=dark&agent=native', shells: SHELLS.slice(1) },
] as const

for (const { road, query, shells } of ROADS_TO_BASIC) {
  for (const shell of shells) {
    test(`${shell} UI, ${road}: in Basic the card at a first load does not cover the drawing: the drawing is framed under it, and after Close it is framed as with no card`, async ({ page }) => {
      // Two loads of the page.
      test.slow()
      await standIn(page)
      // The card at a first load has had the drawing framed for itself before the interface is switched under it.
      const errors = await open(page, shell, query, () => expect.poll(() => onKeptView(page)).toBe(false))
      const card = page.locator(CARD)
      await expect(card).toBeVisible()
      // The stage frames the drawing anew once the card stands: no shape is under the card, and every shape is on the stage.
      const atRest = async () => {
        await viewAtRest(page)
        return drawingBesideCard(page)
      }
      await expect.poll(atRest).toMatchObject({ under: 0, outside: 0 })
      const size = () => atRest().then(({ wide, high }) => ({ wide, high }))
      const underCard = await size()

      await card.getByRole('button', { name: 'Close' }).click()
      await expect(card).toHaveCount(0)
      // The drawing was framed smaller for the card and is given its room back. A second load of this browser shows
      // no card: the drawing is as large there as it is here once the card has gone.
      await expect.poll(size).not.toEqual(underCard)
      const afterClose = await size()
      expect((await drawingBesideCard(page)).outside, 'shapes past the stage after Close').toBe(0)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
      await expect(page.locator(CARD)).toHaveCount(0)
      await expect.poll(size).toEqual(afterClose)
      expect(errors).toEqual([])
    })
  }
}
