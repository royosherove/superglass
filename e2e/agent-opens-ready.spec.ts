import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TO_SIMPLE } from '../src/factory/words/shellSwitch.ts'
import { ASK_TO_DRAW } from '../src/ui/factory/build/buildWords.ts'
import { layerCount, nodeCount, openApp, savedToTheWorkspace, servedByTheServer, sideTab, ui, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'
import { standInServer } from './voice/standIn.ts'

/*
 * THE CHAT OPENS READY TO TYPE: a person who opens the chat wants to type at once, and a button "Save to
 * workspace" that must be pressed first stands in their way. So a drawing that lives only in the browser
 * is saved to the workspace as its chat opens: no state and no button in the way, the keyboard in the message box,
 * and the app says once where the drawing went. And wherever the chat's panel shows no message box (it waits; a state
 * with its way out), what is typed or pasted there is never the drawing's: "hello" typed at the old state took the
 * Hand tool, reckoned the run, added two layers and armed an ellipse.
 *
 * In the classic UI and in the simple UI at 1280 x 720, by real keys. The server is the voice files' stand-in
 * (./voice/standIn.ts): no agent is asked anything. `folders` in its list of agents is what a server says that
 * answers this computer alone; one that does not say it keeps the state with its button.
 *
 * AND WHATEVER THE SERVER's SPEED (with each answer 30 ms or more away, the first letters
 * of a message were lost and one armed a shape): from the key or the press that opens the chat until the message
 * box has the keyboard, the keyboard is never on the page; what is typed at a wait is in the box when it comes, a
 * space too; Delete there takes the last letter typed and nothing of the drawing; Return sends nothing. The cases
 * at the foot hold the page's own requests under /api for a time before they go on, from the door on.
 */

const PANEL = '[data-agent-panel]'
const BOX = '[data-agent-message]'
const WAIT = '[data-agent-wait]'
const SAVE = 'Save to the workspace and continue'
const SWITCH = 'button.chrome-status__shell'
/** The app's voice: a pop-up in the classic UI, the place line's own words in the simple UI. */
const VOICE = '.chrome-toast, [data-testid="lean-said"] .lean-said__words'
/** What a screen reader hears of the chat. */
const HEARD = '[data-agent-panel] .agent__sr[aria-live]'
/** Where the simple UI's foot says where the drawing lives. */
const KEPT = '[data-testid="lean-foot"] .lean-foot__kept'
const SHELLS = ['classic', 'simple'] as const
type Shell = (typeof SHELLS)[number]
/** What the app says in its own voice of a deletion that emptied layers. */
const REMOVED = 'Undo brings them back'

/** What stray keys would change: "h" takes the Hand tool, "l" adds a layer, "o" arms an ellipse, pasted words are a shape. */
const drawing = async (page: Page) => ({ layers: await layerCount(page), shapes: await nodeCount(page), tool: await ui<string>(page, 'tool') })

/** Every save of a drawing to the workspace that the page asked of its server. */
function savesOf(page: Page): unknown[] {
  const saves: unknown[] = []
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/diagrams') saves.push(request.postDataJSON())
  })
  return saves
}

/** The app on a drawing of the browser's own, in the interface asked for (the simple UI by a press on the switch in the status bar). */
async function open(page: Page, shell: Shell, query: string): Promise<string[]> {
  await servedByTheServer(page)
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, query)
  await viewAtRest(page)
  if (shell === 'simple') {
    await expect(page.locator(SWITCH)).toHaveText(TO_SIMPLE)
    await page.locator(SWITCH).click()
    await expect(page.locator('.app')).toHaveClass(/(^| )app--lean( |$)/)
    await viewAtRest(page)
  }
  return errors
}

/** Words pasted wherever the keyboard is, as a paste the page hears; answers whether the page took it for itself. */
const pasteWords = (page: Page, words: string): Promise<boolean> =>
  page.evaluate((pasted) => {
    const data = new DataTransfer()
    data.setData('text/plain', pasted)
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })
    ;(document.activeElement ?? document.body).dispatchEvent(event)
    return event.defaultPrevented
  }, words)

for (const shell of SHELLS) {
  test(`${shell} UI: the chat's key on a drawing of the browser saves it once, and what is typed from the first moment is the message`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    // The server takes its time over the save: what is typed meanwhile must not be lost, nor work the drawing.
    let answer: () => void = () => undefined
    const answered = new Promise<void>((done) => (answer = done))
    await page.route('**/api/diagrams', async (route) => {
      if (route.request().method() === 'POST') await answered
      await route.fallback()
    })
    const saves = savesOf(page)
    // The example the app opens with the first time: what a newcomer meets.
    const errors = await open(page, shell, 'mode=2d&theme=dark')
    const before = await drawing(page)
    if (shell === 'simple') await expect(page.locator(KEPT)).toHaveText('No changes yet')

    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator(WAIT)).toHaveText('Saving this diagram to the workspace')
    await expect(page.locator(WAIT)).toBeFocused()
    await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
    await page.keyboard.type('hel')
    answer()
    await expect(page.locator(BOX)).toBeFocused()
    await page.keyboard.type('lo')

    await expect(page.locator(BOX)).toHaveValue('hello')
    expect(await drawing(page)).toEqual(before)
    expect(saves).toHaveLength(1)
    // Said once, by the app's voice and to a screen reader; the empty chat is what it was.
    await expect(page.locator(VOICE).filter({ hasText: 'Saved to the workspace as “ticket-line”: your copy of the example.' }).first()).toBeVisible()
    await expect(page.locator(HEARD)).toHaveText('Saved to the workspace as “ticket-line”: your copy of the example.')
    await expect(page.locator(`${PANEL} [data-agent-app-line]`)).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Things to ask' })).toBeVisible()
    await expect(page.locator(`${PANEL} [data-agent-new-chat]`)).toBeDisabled()
    await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe('ticket-line')
    if (shell === 'simple') await expect(page.locator(KEPT)).toContainText('Saved to the workspace')
    expect(errors).toEqual([])
  })

  test(`${shell} UI: on a server that does not say it answers this computer alone the state stands, and what is typed or pasted on its button presses it and is the message`, async ({ page }) => {
    await standInServer(page)
    const saves = savesOf(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    const before = await drawing(page)

    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
    expect(saves).toHaveLength(0)
    await page.keyboard.type('hello')
    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('hello')
    expect(await drawing(page)).toEqual(before)
    expect(saves).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test(`${shell} UI: a path pasted on that button is the message too, and no shape on the drawing`, async ({ page }) => {
    await standInServer(page)
    const saves = savesOf(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    const before = await drawing(page)

    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
    expect(await pasteWords(page, '/Users/me/code/checkout')).toBe(true)
    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('/Users/me/code/checkout')
    expect(await drawing(page)).toEqual(before)
    expect(saves).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test(`${shell} UI: where no server answers, what is typed or pasted in the chat's panel is dropped and the drawing stays as it was`, async ({ page }) => {
    // No server at all behind the page: the state can only say so, and no message box can follow.
    await page.route((url) => url.pathname.startsWith('/api/'), (route) => route.abort())
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    const before = await drawing(page)

    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator(`${PANEL} button:focus`)).toBeVisible()
    await page.keyboard.type('hello')
    expect(await pasteWords(page, '/Users/me/code/checkout')).toBe(true)
    await expect(page.locator(`${PANEL} button:focus`)).toBeVisible()
    await expect(page.locator(BOX)).toHaveCount(0)
    expect(await drawing(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

test('simple UI: the foot line turns from "Kept in this browser" to "Saved to the workspace" at the save, and a drawing that was changed is not said to be a copy', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const errors = await open(page, 'simple', 'mode=2d&theme=dark')
  // A change of the person's own: a layer added by its command. The example is theirs from here, and the browser keeps it.
  const layers = await layerCount(page)
  await pressOrRun(page, 'layer.addAbove')
  await expect.poll(() => layerCount(page)).toBe(layers + 1)
  await expect(page.locator(KEPT)).toHaveText('Kept in this browser')

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  await savedToTheWorkspace(page)
  await expect(page.locator(HEARD)).toHaveText('Saved to the workspace as “ticket-line”.')
  expect(await layerCount(page)).toBe(layers + 1)
  expect(errors).toEqual([])
})

test('a new drawing made with the Agent tab in front is not saved by itself: the state stands, the link\'s own sentence stays true, and the chat\'s key saves it and brings the box', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  expect(saves).toHaveLength(1)

  // As someone who goes on drawing once the page has said where the drawing went: the keyboard back on the page,
  // then File's "New diagram" by its key.
  await savedToTheWorkspace(page)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect(page.getByRole('button', { name: SAVE })).toBeVisible()
  await expect(page.locator('.chrome-toast').filter({ hasText: 'Started a new diagram.' })).toBeVisible()
  await expect(page.locator('.chrome-toast').filter({ hasText: 'It is kept in this browser from here on.' })).toBeVisible()
  expect(await nodeCount(page)).toBe(0)
  expect(saves).toHaveLength(1)

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  expect(saves).toHaveLength(2)
  await page.keyboard.type('hi')
  await expect(page.locator(BOX)).toHaveValue('hi')
  expect(await nodeCount(page)).toBe(0)
  expect(errors).toEqual([])
})

test('the tab "Agent" pressed by the pointer saves the drawing as well, and the message box has the keyboard', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await sideTab(page, 'Agent').click()
  await expect(page.locator(BOX)).toBeFocused()
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
  expect(saves).toHaveLength(1)
  expect(errors).toEqual([])
})

/*
 * A SERVER THAT IS NOT BESIDE THE BROWSER. The page's requests under /api are held for a time before the stand-in
 * answers them, from the moment the case says (the door), and a person types: the first letter 220 ms after the
 * door, then 110 ms a letter; a slower one after 300 ms, then 220 ms a letter.
 */

/** Which answers come late, and by how much: each of them, or the save of the drawing alone. */
type Held = { each: number } | { save: number }
const HELD: [string, Held][] = [
  ['every answer 60 ms away', { each: 60 }],
  ['every answer 150 ms away', { each: 150 }],
  ['the save 800 ms away', { save: 800 }],
]
const A_PERSON = { first: 220, letter: 110 }
const A_SLOWER_PERSON = { first: 300, letter: 220 }
const DOORS = ["the chat's key", 'the top bar\'s "Agent"', 'the tab "Agent"'] as const
/** "Agent" in the top bar of either interface. */
const AGENT_IN_THE_BAR = 'button.chrome-agent[data-command="agent.chat"]'
type Door = (typeof DOORS)[number]
/**
 * The tab "Agent" is a door of the classic UI alone: in the simple UI (UI-v2, step 5) what stands at the right of the
 * drawing is one page under a head with its name, and no row of tabs. The other doors are held in both interfaces.
 */
const doorsOf = (shell: Shell): Door[] => DOORS.filter((door) => shell === 'classic' || door !== 'the tab "Agent"')
/** The plain J from the page is one more: in the simple UI a letter typed on the drawing starts the name of a shape, and the chat's key is Cmd+J (Ctrl+J). */
const THE_TAB = 'a press on the tab "Agent"'
const PLAIN_J = 'the plain J from the page'
const CLASSIC_ALONE = [THE_TAB, PLAIN_J]
const doorsThere = <T extends [door: string, ...rest: unknown[]]>(shell: Shell, doors: T[], classicAlone: readonly string[] = CLASSIC_ALONE): T[] =>
  doors.filter(([door]) => shell === 'classic' || !classicAlone.includes(door))

/** Holds the answers from the moment the function it resolves to is called. Laid after the stand-in, so that it is asked first. */
async function heldAnswers(page: Page, held: Held): Promise<() => void> {
  let holding = false
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request()
      const isTheSave = request.method() === 'POST' && new URL(request.url()).pathname === '/api/diagrams'
      const ms = !holding ? 0 : 'each' in held ? held.each : isTheSave ? held.save : 0
      if (ms > 0) await new Promise((later) => setTimeout(later, ms))
      await route.fallback()
    },
  )
  return () => {
    holding = true
  }
}

/** The side panel's tabs in sight: the simple UI shows the panel at its key. */
async function tabsInSight(page: Page, shell: Shell): Promise<void> {
  if (shell === 'simple') await page.keyboard.press('Alt+\\')
  await expect(sideTab(page, 'Agent')).toBeVisible()
}

/** Opens the chat by one of its three doors, with the real keyboard or the real pointer. */
async function openChatBy(page: Page, door: Door): Promise<void> {
  if (door === "the chat's key") await page.keyboard.press('ControlOrMeta+j')
  else if (door === 'the top bar\'s "Agent"') await page.locator(AGENT_IN_THE_BAR).click()
  else await sideTab(page, 'Agent').click()
}

/** Keys pressed as a person presses them after the door: a pause, then one after the other. */
async function typeAsAPerson(page: Page, keys: string[], speed = A_PERSON): Promise<void> {
  await page.waitForTimeout(speed.first)
  for (const key of keys) {
    await page.keyboard.press(key)
    await page.waitForTimeout(speed.letter)
  }
}
const lettersOf = (words: string): string[] => [...words].map((letter) => (letter === ' ' ? 'Space' : letter))

for (const shell of SHELLS) {
  for (const [how, held] of HELD) {
    for (const door of doorsOf(shell)) {
      test(`${shell} UI, ${how}, by ${door}: "add a database" typed at a person's speed is whole in the message box and the drawing is as it was`, async ({ page }) => {
        await standInServer(page, { list: { folders: true } })
        const fromNowOn = await heldAnswers(page, held)
        const errors = await open(page, shell, 'mode=2d&theme=dark')
        if (door === 'the tab "Agent"') await tabsInSight(page, shell)
        const before = await drawing(page)

        fromNowOn()
        await openChatBy(page, door)
        await typeAsAPerson(page, lettersOf('add a database'))

        await expect(page.locator(BOX)).toBeFocused()
        await expect(page.locator(BOX)).toHaveValue('add a database')
        expect(await drawing(page)).toEqual(before)
        expect(errors).toEqual([])
      })
    }
  }

  test(`${shell} UI, every answer 150 ms away: a slower person's "add a database" is whole as well`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const fromNowOn = await heldAnswers(page, { each: 150 })
    const errors = await open(page, shell, 'mode=2d&theme=dark')
    const before = await drawing(page)

    fromNowOn()
    await openChatBy(page, "the chat's key")
    await typeAsAPerson(page, lettersOf('add a database'), A_SLOWER_PERSON)

    await expect(page.locator(BOX)).toHaveValue('add a database')
    expect(await drawing(page)).toEqual(before)
    expect(errors).toEqual([])
  })

  test(`${shell} UI, every answer 150 ms away, a drawing that is in the workspace already: no save is on the road, and the first letter stands first`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const saves = savesOf(page)
    const fromNowOn = await heldAnswers(page, { each: 150 })
    // An earlier visit gave the drawing its place in the workspace; this visit opens on it there.
    await open(page, 'classic', 'mode=2d&theme=dark')
    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator(BOX)).toBeFocused()
    await expect.poll(() => new URL(page.url()).searchParams.get('doc')).toBe('ticket-line')
    const errors = await open(page, shell, 'doc=ticket-line&mode=2d&theme=dark')
    await expect(page.locator(BOX)).toHaveCount(0)
    const before = await drawing(page)

    fromNowOn()
    await openChatBy(page, "the chat's key")
    await typeAsAPerson(page, lettersOf('add a database'))

    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('add a database')
    expect(await drawing(page)).toEqual(before)
    expect(saves).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test(`${shell} UI, every answer 150 ms away: Delete at a wait takes the last letter typed and nothing of the drawing, and no deletion is said`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const fromNowOn = await heldAnswers(page, { each: 150 })
    const errors = await open(page, shell, 'mode=2d&theme=dark')
    await page.keyboard.press('ControlOrMeta+a')
    await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.length).toBeGreaterThan(0)
    const before = await drawing(page)

    fromNowOn()
    await openChatBy(page, "the chat's key")
    await typeAsAPerson(page, ['a', 'd', 'Backspace', 'd', 'd', 'Space', 'a'])

    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('add a')
    expect(await drawing(page)).toEqual(before)
    await expect(page.locator(VOICE).filter({ hasText: REMOVED })).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

test('every answer 150 ms away: Return in the same breath as the words sends nothing and is no key of the drawing; the words wait in the box', async ({ page }) => {
  const server = await standInServer(page, { list: { folders: true } })
  const fromNowOn = await heldAnswers(page, { each: 150 })
  const errors = await open(page, 'classic', 'mode=2d&theme=dark')
  const before = await drawing(page)

  fromNowOn()
  await openChatBy(page, "the chat's key")
  await typeAsAPerson(page, ['h', 'i', 'Enter'])

  await expect(page.locator(BOX)).toBeFocused()
  await expect(page.locator(BOX)).toHaveValue('hi')
  expect(server.turns).toHaveLength(0)
  expect(await drawing(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('every answer 60 ms away: "hello" typed at once after a press on the tab "Agent" is whole in the box as well', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const fromNowOn = await heldAnswers(page, { each: 60 })
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const before = await drawing(page)

  fromNowOn()
  await openChatBy(page, 'the tab "Agent"')
  await page.keyboard.type('hello')

  await expect(page.locator(BOX)).toBeFocused()
  await expect(page.locator(BOX)).toHaveValue('hello')
  expect(await drawing(page)).toEqual(before)
  expect(errors).toEqual([])
})

/*
 * THE CARD THAT STANDS IN THE BOX's PLACE. A new drawing made while the chat is in
 * front is not saved by itself: the state stands with its button where the message box stood, and someone who
 * was writing has the keyboard on that button. Every door of the chat brings the box there and none closes the
 * chat: its key wherever the keyboard stands, the plain J from the page, a press on the tab "Agent", a press on
 * the stage's offer to ask the agent. (Before, the chat's key pressed there closed the chat, and "hi there" armed
 * a shape, opened the legend and asked for a run on the new drawing.) And "Agent" in the top bar, the door most
 * in sight in the simple UI, whose page has no tabs (the walk of 5 December: it put the chat away there, and
 * "hi there" armed a shape and changed the zoom); from a chat with its box it still puts the chat away.
 */

/** A row of the File menu by the pointer, as someone takes it who is writing in the chat. */
async function fileRowByThePointer(page: Page, shell: Shell, row: RegExp): Promise<void> {
  if (shell === 'simple') await page.locator('.lean-top__menu button').click()
  await page.getByRole(shell === 'simple' ? 'menu' : 'menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: row }).click()
}
const newDiagramByThePointer = (page: Page, shell: Shell): Promise<void> => fileRowByThePointer(page, shell, /^New diagram/)

/**
 * Someone who is writing: the chat opened by `door`, words typed in its message box, then, once the page has said
 * where the drawing went, File's "New diagram" with the keyboard still in the box: the card stands in the box's
 * place with the keyboard on its button. The words are taken back before the menu is pressed: the stand-in gives
 * every drawing it saves the one name it knows, so words left in the first drawing's box would come back with the
 * second save, as on no real server.
 */
async function newDrawingWhileWriting(page: Page, shell: Shell, door: Door): Promise<void> {
  await openChatBy(page, door)
  await expect(page.locator(BOX)).toBeFocused()
  await page.keyboard.type('hello')
  await expect(page.locator(BOX)).toHaveValue('hello')
  for (let letters = 0; letters < 5; letters++) await page.keyboard.press('Backspace')
  await expect(page.locator(BOX)).toHaveValue('')
  await savedToTheWorkspace(page)
  await newDiagramByThePointer(page, shell)
  await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
}

/** The doors a person takes at that card beside the chat's key, each with what the box holds once "hi there" is typed in it. */
const AT_THE_CARD: Array<[door: string, take: (page: Page) => Promise<void>, holds: string]> = [
  [
    'the plain J from the page',
    async (page) => {
      await page.keyboard.press('Escape')
      await expect(page.locator('body')).toBeFocused()
      await page.keyboard.press('j')
    },
    'hi there',
  ],
  ['a press on the tab "Agent"', (page) => sideTab(page, 'Agent').click(), 'hi there'],
  ['a press on "Agent" in the top bar', (page) => page.locator(AGENT_IN_THE_BAR).click(), 'hi there'],
  // The offer leaves the start of a sentence for the box, as it does wherever a box stands.
  ["a press on the stage's offer to ask the agent", (page) => page.getByRole('button', { name: ASK_TO_DRAW }).click(), 'Draw a factory for: hi there'],
]

for (const shell of SHELLS) {
  for (const cameBy of [DOORS[0], DOORS[1]]) {
    test(`${shell} UI, someone who came by ${cameBy} and is writing: after File's "New diagram" the chat's key saves the new drawing, and "hi there" typed at once is whole in the message box`, async ({ page }) => {
      await standInServer(page, { list: { folders: true } })
      const saves = savesOf(page)
      const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
      await newDrawingWhileWriting(page, shell, cameBy)
      const before = await drawing(page)

      await page.keyboard.press('ControlOrMeta+j')
      await typeAsAPerson(page, lettersOf('hi there'))

      await expect(page.locator(BOX)).toBeFocused()
      await expect(page.locator(BOX)).toHaveValue('hi there')
      expect(saves).toHaveLength(2)
      expect(await drawing(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  }

  // Here the simple UI keeps the plain J: its case first gives the typed letters back to the shortcuts, by the simple UI's own command.
  for (const [door, take, holds] of doorsThere(shell, AT_THE_CARD, [THE_TAB])) {
    test(`${shell} UI, at the card that stands in the box's place: ${door} saves the new drawing and brings the box, and what is typed next is in it`, async ({ page }) => {
      await standInServer(page, { list: { folders: true } })
      const saves = savesOf(page)
      const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
      await newDrawingWhileWriting(page, shell, "the chat's key")
      if (shell === 'simple' && door === PLAIN_J) expect(await page.evaluate(() => window.__app.runCommand('view.shell.letters') as boolean)).toBe(true)
      const before = await drawing(page)

      await take(page)
      await expect(page.locator(BOX)).toBeFocused()
      expect(saves).toHaveLength(2)
      await page.keyboard.type('hi there')

      await expect(page.locator(BOX)).toHaveValue(holds)
      expect(await drawing(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  }

  test(`${shell} UI, from a chat with its message box: "Agent" in the top bar puts the chat away as it did, and saves nothing more`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const saves = savesOf(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    await openChatBy(page, "the chat's key")
    await expect(page.locator(BOX)).toBeFocused()

    await page.locator(AGENT_IN_THE_BAR).click()
    await expect(page.locator(BOX)).toBeHidden()
    expect(saves).toHaveLength(1)
    expect(errors).toEqual([])
  })

  // Someone who pressed in the chat has not left it: the pointer's way out of a wait is a press outside the panel.
  for (const door of doorsOf(shell)) {
    test(`${shell} UI, every answer 400 ms away, by ${door}: a press inside the chat's panel while it waits keeps the keyboard for the box, and "add a database" is whole in it`, async ({ page }) => {
      await standInServer(page, { list: { folders: true } })
      const fromNowOn = await heldAnswers(page, { each: 400 })
      const errors = await open(page, shell, 'mode=2d&theme=dark')
      if (door === 'the tab "Agent"') await tabsInSight(page, shell)
      const before = await drawing(page)

      fromNowOn()
      await openChatBy(page, door)
      await expect(page.locator(WAIT)).toBeFocused()
      // Where the message box will come: low in the panel, on nothing that can hold the keyboard.
      const panel = (await page.locator(PANEL).boundingBox())!
      await page.mouse.click(panel.x + panel.width / 2, panel.y + panel.height * 0.85)
      await typeAsAPerson(page, lettersOf('add a database'))

      await expect(page.locator(BOX)).toBeFocused()
      await expect(page.locator(BOX)).toHaveValue('add a database')
      expect(await drawing(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  }
}

/*
 * THAT CARD OVER A NETWORK. At the server's own speed every door brought the box
 * before a first letter could come. With each answer a round trip away, a press on the tab "Agent" or on the
 * stage's offer left the keyboard on the page until the box stood ("h", "i" and the space worked the new drawing
 * and the box held "there"), and a space typed while the card's button said that it saved pressed that button and
 * was lost ("hithere"). While the card saves, its place now shows the wait: the keyboard stands there from the
 * door's press or key until the box has it, and what is typed there is kept for the box, a space as a letter.
 */

/** Every door at the card: the chat's key, three more doors, and a press of the pointer on the card's own button. */
const DOORS_AT_THE_CARD: typeof AT_THE_CARD = [
  ["the chat's key", (page) => page.keyboard.press('ControlOrMeta+j'), 'hi there'],
  ...AT_THE_CARD,
  ["a press on the card's own button", (page) => page.getByRole('button', { name: SAVE }).click(), 'hi there'],
]

/** The keys of a sentence as a person presses them: a capital with Shift held. */
const keysOf = (words: string): string[] => [...words].map((letter) => (letter === ' ' ? 'Space' : /[A-Z]/.test(letter) ? `Shift+${letter}` : letter))

for (const shell of SHELLS) {
  for (const [how, held] of [HELD[1], HELD[2]]) {
    for (const [door, take, holds] of doorsThere(shell, DOORS_AT_THE_CARD)) {
      test(`${shell} UI, ${how}, at the card that stands in the box's place: "hi there" typed at a person's speed after ${door} is whole in the message box, and no key works the new drawing`, async ({ page }) => {
        await standInServer(page, { list: { folders: true } })
        const fromNowOn = await heldAnswers(page, held)
        const saves = savesOf(page)
        const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
        await newDrawingWhileWriting(page, shell, "the chat's key")
        const before = await drawing(page)

        fromNowOn()
        await take(page)
        await typeAsAPerson(page, lettersOf('hi there'))

        await expect(page.locator(BOX)).toBeFocused()
        await expect(page.locator(BOX)).toHaveValue(holds)
        expect(saves).toHaveLength(2)
        expect(await drawing(page)).toEqual(before)
        expect(errors).toEqual([])
      })
    }
  }

  for (const words of ['a b c d', 'Hi There']) {
    test(`${shell} UI, the save 800 ms away: every letter and every space typed while the card saves is in the message box in its order: "${words}"`, async ({ page }) => {
      await standInServer(page, { list: { folders: true } })
      const fromNowOn = await heldAnswers(page, { save: 800 })
      const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
      await newDrawingWhileWriting(page, shell, "the chat's key")
      const before = await drawing(page)

      fromNowOn()
      await page.keyboard.press('ControlOrMeta+j')
      await expect(page.locator(WAIT)).toBeFocused()
      await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
      await typeAsAPerson(page, keysOf(words))

      await expect(page.locator(BOX)).toBeFocused()
      await expect(page.locator(BOX)).toHaveValue(words)
      expect(await drawing(page)).toEqual(before)
      expect(errors).toEqual([])
    })
  }
}

/*
 * A SAVE THAT FAILS AT THAT CARD, AND THE WAY BACK. The reason stood in small letters under the
 * button alone, every key typed there asked the server again (8 requests for "hi there") and the space was lost;
 * after "Agent" in the top bar or the tab "Design" the way back showed the old reason and tried nothing ("Agent"
 * in the top bar is a door at the card since: the simple UI's way out there is "Close" in the page's head). And a
 * drawing brought back by File's "Reopen previous diagram" after another was saved became one more file by
 * itself each time; in the classic UI the pop-up "It is kept in this browser from here on." stood over the one
 * that said where the drawing had just been saved.
 */

const NOT_SAVED = 'The disk is full.'
const COULD_NOT_START = `The chat could not start on this diagram. ${NOT_SAVED}`

/** The server refuses the save of a drawing with its own words, from the first call of what this resolves to until the second. Laid after the stand-in, so that it is asked first. */
async function refusedSaves(page: Page): Promise<() => void> {
  let refusing = false
  await page.route(
    (url) => url.pathname === '/api/diagrams',
    (route) => (refusing && route.request().method() === 'POST' ? route.fulfill({ status: 500, json: { error: NOT_SAVED } }) : route.fallback()),
  )
  return () => {
    refusing = !refusing
  }
}

/** The card after a door whose save the server refused: the reason stands under its button, which has the keyboard. */
async function atTheCardWhoseSaveFailed(page: Page, shell: Shell, refuse: () => void): Promise<void> {
  await newDrawingWhileWriting(page, shell, "the chat's key")
  refuse()
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(`${PANEL} .agent__state`)).toContainText(NOT_SAVED)
  await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
}

/** How someone leaves the chat at that card with the pointer: by the tab "Design" beside the tab "Agent" in the classic UI, by "Close" in the head of the simple UI's page. */
const WAYS_OUT: Array<[shell: Shell, way: string, take: (page: Page) => Promise<void>]> = [
  ['classic', 'the tab "Design"', (page) => page.getByRole('tab', { name: 'Design' }).click()],
  ['simple', '"Close" in the page\'s head', (page) => page.locator('[data-testid="lean-sheet"] .lean-sheet__close button').click()],
]

for (const shell of SHELLS) {
  test(`${shell} UI: a save that fails at the card is said in the app's voice; "hi there" typed there is kept and asks the server nothing; the next door saves and the words are in the message box`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const refuseOrMend = await refusedSaves(page)
    const saves = savesOf(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    await atTheCardWhoseSaveFailed(page, shell, refuseOrMend)
    await expect(page.locator(VOICE).filter({ hasText: COULD_NOT_START })).toBeVisible()
    await expect(page.locator(HEARD)).toHaveText(COULD_NOT_START)
    const before = await drawing(page)

    await typeAsAPerson(page, lettersOf('hi there'))
    await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
    expect(saves).toHaveLength(2)

    refuseOrMend()
    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('hi there')
    expect(saves).toHaveLength(3)
    expect(await drawing(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

for (const [shell, way, take] of WAYS_OUT) {
  test(`${shell} UI: after a save that failed at the card, ${way} and the chat's key again try anew: the drawing is saved, no old reason stands, and what was typed at the card is in the message box`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const refuseOrMend = await refusedSaves(page)
    const saves = savesOf(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    await atTheCardWhoseSaveFailed(page, shell, refuseOrMend)
    await page.keyboard.type('hi')

    await take(page)
    await expect(page.getByRole('button', { name: SAVE })).toBeHidden()
    expect(saves).toHaveLength(2)
    refuseOrMend()
    await page.keyboard.press('ControlOrMeta+j')

    await expect(page.locator(BOX)).toBeFocused()
    await expect(page.locator(BOX)).toHaveValue('hi')
    await expect(page.locator(PANEL)).not.toContainText(NOT_SAVED)
    expect(saves).toHaveLength(3)
    expect(errors).toEqual([])
  })
}

for (const shell of SHELLS) {
  test(`${shell} UI: the save that comes through after one that failed takes down the saying that the chat could not start: an error's pop-up stood until it was closed, beside a chat that works`, async ({ page }) => {
    await standInServer(page, { list: { folders: true } })
    const refuseOrMend = await refusedSaves(page)
    const errors = await open(page, shell, 'sample=ticket-to-pull-request&mode=2d&theme=dark')
    await atTheCardWhoseSaveFailed(page, shell, refuseOrMend)
    const couldNotStart = page.locator(VOICE).filter({ hasText: COULD_NOT_START })
    await expect(couldNotStart).toBeVisible()

    refuseOrMend()
    await page.keyboard.press('ControlOrMeta+j')
    await expect(page.locator(VOICE).filter({ hasText: 'Saved to the workspace as' })).toBeVisible()
    await expect(couldNotStart).toHaveCount(0, { timeout: 1000 })
    await expect(page.locator(BOX)).toBeFocused()
    expect(errors).toEqual([])
  })
}

/** What Save to a file says of a drawing of one layer more than a file holds. */
const ONE_LAYER_TOO_MANY = 'This diagram has 201 layers, more than the 200 Superglass can open. Nothing was saved.'

test('a drawing of one layer more than a file holds is not sent to the workspace: the chat\'s key asks the server for no save, and the card says what Save to a file says', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await page.evaluate(() => {
    const { useDoc } = window.__app
    const { doc } = useDoc.getState()
    const more = Array.from({ length: 201 - doc.layers.length }, (_, index) => ({ ...doc.layers[0], id: `more-${index}`, name: `More ${index + 1}` }))
    useDoc.setState({ doc: { ...doc, layers: [...doc.layers, ...more] } })
  })
  expect(await layerCount(page)).toBe(201)

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(`${PANEL} .agent__state`)).toContainText(ONE_LAYER_TOO_MANY)
  await expect(page.getByRole('button', { name: SAVE })).toBeFocused()
  await expect(page.locator(HEARD)).toHaveText(`The chat could not start on this diagram. ${ONE_LAYER_TOO_MANY}`)
  expect(saves).toEqual([])
  expect(errors).toEqual([])
})

test('File\'s "Reopen previous diagram" after another drawing was saved brings the first one back and saves it no second time by itself: the card stands, and a door saves it once', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const shapes = await nodeCount(page)
  await newDrawingWhileWriting(page, 'classic', "the chat's key")
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  expect(saves).toHaveLength(2)

  await fileRowByThePointer(page, 'classic', /^Reopen previous diagram/)
  await expect.poll(() => nodeCount(page)).toBe(shapes)
  await expect(page.getByRole('button', { name: SAVE })).toBeVisible()
  expect(saves).toHaveLength(2)

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  expect(saves).toHaveLength(3)
  expect(errors).toEqual([])
})

test('classic UI: a save at the card leaves one saying of where the new drawing lives: the pop-up "It is kept in this browser from here on." is taken down as the app says where it was saved', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  await newDrawingWhileWriting(page, 'classic', "the chat's key")
  const keptInBrowser = page.locator('.chrome-toast').filter({ hasText: 'It is kept in this browser from here on.' })
  await expect(keptInBrowser).toBeVisible()

  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator('.chrome-toast').filter({ hasText: 'Saved to the workspace as' })).toBeVisible()
  // Well inside the time that pop-up would have stood for by itself.
  await expect(keptInBrowser).toHaveCount(0, { timeout: 1000 })
  expect(errors).toEqual([])
})

/** Holds the workspace's answer to the open of a diagram until the function it resolves to is called. Laid last, so that it is asked first. */
async function heldOpen(page: Page): Promise<() => void> {
  let comes = (): void => undefined
  const released = new Promise<void>((resolve) => {
    comes = resolve
  })
  await page.route(
    (url) => /^\/api\/diagrams\/[^/]+$/.test(url.pathname),
    async (route) => {
      if (route.request().method() === 'GET') await released
      // An ask that the page ended meanwhile has nothing to go on with.
      await route.fallback().catch(() => undefined)
    },
  )
  return comes
}

/** Where the tab's link to the workspace stands: "loading" while the answer to an open is on its way. */
const linkOf = (page: Page): Promise<string> => page.evaluate(() => window.__app.remote.useRemote.getState().state)

/** What the page shows of a new drawing that is the browser's own, after the chat's key saved the drawing before it: no shape, the tab linked to nothing, the chat's card, and where the earlier drawing went. */
async function expectTheNewDrawingOfTheBrowser(page: Page): Promise<void> {
  await expect.poll(() => linkOf(page)).toBe('idle')
  expect(await nodeCount(page)).toBe(0)
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('data-place', 'browser')
  await expect(page.getByRole('button', { name: SAVE })).toBeVisible()
  await expect(page.locator(BOX)).toHaveCount(0)
  await expect(page.locator('.chrome-toast').filter({ hasText: 'Saved to the workspace as “ticket-line”' })).toBeVisible()
}

test('every answer 150 ms away: a new diagram that is started while the workspace has not yet handed out the drawing that the chat\'s key saved keeps the stage: the saved drawing does not come back over it, the page says that the browser keeps it, and the chat shows its card for a drawing of the browser', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const fromNowOn = await heldAnswers(page, { each: 150 })
  const theSavedDrawingComes = await heldOpen(page)
  fromNowOn()
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()

  // The saved drawing is asked of the workspace and its answer is on its way: Escape, and File's "New diagram" by its key.
  // The page ends that ask when the new diagram takes the stage.
  const ended = page.waitForEvent('requestfailed', (asked) => asked.method() === 'GET' && /^\/api\/diagrams\/[^/]+$/.test(new URL(asked.url()).pathname))
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  // The answer is still held: the page shows what it shows for the drawing on the stage from this moment.
  await expectTheNewDrawingOfTheBrowser(page)

  await ended
  theSavedDrawingComes()
  // Two frames on: the workspace was let answer, and nothing of the saved drawing reached the stage.
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  await expectTheNewDrawingOfTheBrowser(page)
  expect(saves).toHaveLength(1)
  expect(errors).toEqual([])
})

test('every answer 150 ms away: a shape drawn while the workspace has not yet handed out the drawing that the chat\'s key saved stays on the stage, and is in the workspace\'s file after the next save', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const shapes = await nodeCount(page)
  const fromNowOn = await heldAnswers(page, { each: 150 })
  const theSavedDrawingComes = await heldOpen(page)
  fromNowOn()
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()

  // The saved drawing is asked of the workspace and its answer is on its way: Escape, and words pasted on the page, which are a shape.
  await page.keyboard.press('Escape')
  expect(await pasteWords(page, 'Drawn while the workspace answered')).toBe(true)
  await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
  expect(await linkOf(page)).toBe('loading')

  theSavedDrawingComes()
  await expect.poll(() => linkOf(page)).toBe('saved')
  expect(await nodeCount(page)).toBe(shapes + 1)
  const inTheFile = await page.evaluate(async () => {
    const answer = (await (await fetch('/api/diagrams/ticket-line')).json()) as { document: { nodes: Record<string, { label: string }> } }
    return Object.values(answer.document.nodes).map((shape) => shape.label)
  })
  expect(inTheFile).toHaveLength(shapes + 1)
  expect(inTheFile).toContain('Drawn while the workspace answered')
  // What the person is told of where the drawing is kept is what the file has.
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('aria-label', /^Saved to the workspace\./)
  expect(errors).toEqual([])
})

test('every answer 150 ms away: the drawing that the chat\'s key saved and that a new diagram took the stage from comes back from the workspace by File\'s "Reopen previous diagram": its chat has its message box, and it is saved no second time', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const saves = savesOf(page)
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const shapes = await nodeCount(page)
  const fromNowOn = await heldAnswers(page, { each: 150 })
  const theSavedDrawingComes = await heldOpen(page)
  fromNowOn()
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await expect.poll(() => linkOf(page)).toBe('idle')
  theSavedDrawingComes()

  await page.keyboard.press('Alt+ControlOrMeta+z')
  await expect.poll(() => linkOf(page)).toBe('saved')
  expect(await nodeCount(page)).toBe(shapes)
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('aria-label', /^Saved to the workspace\./)
  await expect(page.getByRole('button', { name: SAVE })).toHaveCount(0)
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  expect(saves).toHaveLength(1)
  expect(errors).toEqual([])
})

const DRAWN_AFTER_THE_KEY = 'Drawn after the chat’s key'
const OTHER_HAND = 'Written by another hand'
/** The app's sentence where a drawing is shown as the workspace has it and the person's own version is kept beside it. */
const AS_THE_WORKSPACE_HAS_IT = 'is shown as the workspace has it, and your own version, with the changes that were never saved there, is kept: File, Recent diagrams, the row marked “not saved”.'

/** The names of the shapes on the stage. */
const shapesOnStage = (page: Page): Promise<string[]> => page.evaluate(() => Object.values(window.__app.useDoc.getState().doc.nodes as Record<string, { label: string }>).map((shape) => shape.label))

/** The names of the shapes in the workspace's file of the drawing that the chat's key saved. */
const shapesInTheFile = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    const answer = (await (await fetch('/api/diagrams/ticket-line')).json()) as { document: { nodes: Record<string, { label: string }> } }
    return Object.values(answer.document.nodes).map((shape) => shape.label)
  })

/** A row of File, Recent diagrams by the pointer: the first whose words match. */
async function recentRowByThePointer(page: Page, row: RegExp): Promise<void> {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click()
  await page.getByRole('menuitem', { name: /^Recent diagrams/ }).hover()
  await page.getByRole('menu').last().getByRole('menuitem').filter({ hasText: row }).first().click()
}

/**
 * The chat's key on a drawing of the browser, a shape drawn while the workspace has not yet handed the saved
 * drawing out, and File's "New diagram" by its key before it does: the saved drawing waits in a tab behind with
 * the shape, which the workspace was never sent. Resolves with how many shapes the drawing was saved with.
 */
async function leftWithAShapeDrawnAfterTheKey(page: Page): Promise<number> {
  const saved = await nodeCount(page)
  const fromNowOn = await heldAnswers(page, { each: 150 })
  const theSavedDrawingComes = await heldOpen(page)
  fromNowOn()
  await page.keyboard.press('ControlOrMeta+j')
  await expect(page.locator(BOX)).toBeFocused()
  await page.keyboard.press('Escape')
  expect(await pasteWords(page, DRAWN_AFTER_THE_KEY)).toBe(true)
  await expect.poll(() => nodeCount(page)).toBe(saved + 1)
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page)).toBe(0)
  await expect.poll(() => linkOf(page)).toBe('idle')
  theSavedDrawingComes()
  expect(await shapesInTheFile(page)).not.toContain(DRAWN_AFTER_THE_KEY)
  return saved
}

test('every answer 150 ms away: a saved drawing that was left with a shape drawn after the chat\'s key comes back by its row "workspace" of File, Recent diagrams as the workspace has it where another hand wrote into its file meanwhile: that is not written over, the page says where the person\'s own version is kept, and its row "not saved" brings it back', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const saved = await leftWithAShapeDrawnAfterTheKey(page)
  // Another hand, as another client of the server: one shape of the saved file has another name.
  await page.evaluate(async (label) => {
    const answer = (await (await fetch('/api/diagrams/ticket-line')).json()) as { document: { nodes: Record<string, { label: string }> } }
    Object.values(answer.document.nodes)[0].label = label
    await fetch('/api/diagrams/ticket-line', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': 'mcp' }, body: JSON.stringify(answer.document) })
  }, OTHER_HAND)

  await recentRowByThePointer(page, /workspace ·/)
  await expect.poll(() => linkOf(page)).toBe('saved')
  await expect(page.locator('.chrome-toast').filter({ hasText: AS_THE_WORKSPACE_HAS_IT })).toBeVisible()
  const onStage = await shapesOnStage(page)
  expect(onStage).toHaveLength(saved)
  expect(onStage).toContain(OTHER_HAND)
  // The stage holds the file's version and no change of its own: the tab has nothing to send into the file.
  expect(await page.evaluate(() => [window.__app.useDoc.getState().dirty, window.__app.useDoc.getState().past.length])).toEqual([false, 0])
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('aria-label', /^Saved to the workspace\./)

  await recentRowByThePointer(page, /not saved ·/)
  await expect.poll(() => shapesOnStage(page)).toContain(DRAWN_AFTER_THE_KEY)
  await expect.poll(() => linkOf(page)).toBe('idle')
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('data-place', 'browser')
  const inTheFile = await shapesInTheFile(page)
  expect(inTheFile).toContain(OTHER_HAND)
  expect(inTheFile).not.toContain(DRAWN_AFTER_THE_KEY)
  expect(errors).toEqual([])
})

test('every answer 150 ms away: where nobody else wrote into its file, the same row brings the saved drawing back with the shape that was drawn after the chat\'s key, and the shape is in the workspace\'s file after the next save: nothing is said of another version', async ({ page }) => {
  await standInServer(page, { list: { folders: true } })
  const errors = await open(page, 'classic', 'sample=ticket-to-pull-request&mode=2d&theme=dark')
  const saved = await leftWithAShapeDrawnAfterTheKey(page)

  await recentRowByThePointer(page, /workspace ·/)
  await expect.poll(() => shapesOnStage(page)).toContain(DRAWN_AFTER_THE_KEY)
  expect(await nodeCount(page)).toBe(saved + 1)
  await expect.poll(() => shapesInTheFile(page)).toContain(DRAWN_AFTER_THE_KEY)
  await expect.poll(() => linkOf(page)).toBe('saved')
  await expect(page.locator('.chrome-keeping')).toHaveAttribute('aria-label', /^Saved to the workspace\./)
  await expect(page.locator('.chrome-toast').filter({ hasText: AS_THE_WORKSPACE_HAS_IT })).toHaveCount(0)
  expect(errors).toEqual([])
})
