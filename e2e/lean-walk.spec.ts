import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { backTo, CONNECT, landsConnected, MENU, MORE_ROWS, PLACE_SAYS, SHAPE, TEXT } from '../src/factory/words/leanLines.ts'
import { ALONE_KEY, edgeCount, ENTER_WORD, lastNodeIds, nodeCount, openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'

/*
 * WHAT THE RAIL OF TOOLS AND SHAPES GAVE, BY THE SIMPLE UI's OWN ROADS (UI-v2). The classic UI's rail at the
 * window's left gives a person the tools, the shapes, the library, the icon set and AWS's door. Here, for each
 * of those, the road that stands in the simple UI without the rail, in Build and in Basic: the tool line under
 * the drawing (“Shape…” with its list, “Connect”, “Text”), “Find” in the foot line, “More”, “Menu”, and the
 * keys. No line of the walk presses or reads a thing of the rail, so the walk holds while the rail stands beside
 * the tool line and where it does not. AWS's door is held by what a person meets, its field with the keyboard
 * and its panel in sight, wherever the door hangs.
 *
 * With the walk: a look in 3D (the two lines, the list beside the view cube, a row that lands connected), and a
 * lesson's page, which is the classic UI's with its rail whatever the browser keeps.
 *
 * By real keys and a real pointer, at 1280 x 720. The simple UI's words are read from their file, and a
 * command's title and key from the command.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/**
 * The two places of the walk: Build on an example, and Basic on a plain diagram with a few shapes; and the list
 * whose rows hold “My shapes…” and a picture from a file there: Build's “More” has them under its notes, pictures
 * and files; Basic's “More” has neither, so there it is “Menu”, Insert.
 */
const WALKS = [
  { where: 'Build', query: 'shell=lean&sample=ai-software-factory&mode=2d', rowsBy: 'More' },
  { where: 'Basic', query: 'shell=lean&app=basic&sample=tiny&mode=2d', rowsBy: 'Menu' },
] as const

const STAGE = '[data-testid="stage"]'
const TOP = '[data-testid="lean-top"]'
/** The status bar's cell, and in it the tool line over the foot line; “Shape…” by its word. */
const CELL = '.app__status'
const LINE = '[data-testid="lean-tools"]'
const FOOT = '[data-testid="lean-foot"]'
const SHAPE_BUTTON = `${LINE} button:has(.k-btn__label:text-is("${SHAPE}"))`
/** In the foot line: the button of the list of commands, and the sentence that says what the hand holds. */
const FIND_BUTTON = `${FOOT} .lean-foot__find`
const SENTENCE = `${CELL} .chrome-status__hint`
/** In the place line: “More”, and what the simple UI said last. */
const MORE_BUTTON = '[data-testid="lean-place"] [data-testid="lean-more"] button'
const SAID = '[data-testid="lean-place"] [data-testid="lean-said"] .lean-said__words'
/** The list of shapes that “Shape…” opens: its field, its rows, the line that says where a press lands, the families' names at its left and AWS's door under them. */
const LIST = '.lean-shapes'
const FIELD = `${LIST} input`
const ROWS = `${LIST} [role="option"]`
const LANDS = `${LIST} .lean-shapes__lands`
const NAMES = `${LIST} .lean-shapes__groups .lean-shapes__group`
const DOOR = `${LIST} .lean-shapes__door`
/** The field of a shape's name while it is open on the drawing. */
const NAME = '[data-testid="label-editor"] textarea'
/** A row of the list of commands; and a row of “More”, of “Menu” and of their smaller lists, which names the commands it leads to. */
const COMMAND_ROWS = '[role="option"]'
const MENU_ROW = '.k-menu__item'
/** AWS's door, wherever it hangs: its field by its name, and its panel. */
const AWS_FIELD = 'Search AWS services'
const AWS_PANEL = '.rail-library--aws'
/** The lesson's first step points at the rail's button of the list of commands (src/ui/tutorials/places.ts). */
const RAIL_FIND = '[data-rail="palette"]'
const RING = '[data-tutorial-ring][data-shown]'
/** The class of the simple UI on the window's root. */
const SIMPLE = /(^| )app--lean( |$)/
/** The view cube keeps the upper right corner of the stage, this many px each way. */
const CUBE = 120
/** An outline of the basic shapes, their row that adds a picture from a file, and a resource type of AWS CloudFormation. */
const OUTLINE = { command: 'insert.diamond', kind: 'diamond' }
const IMAGE = 'insert.image'
const TYPE = 'insert.concept.AWS::S3::Bucket'
/** A pack that a person copied into their workspace, with one shape of its own: what the server's two routes say of it, and the shape's row. */
const PACK = { id: 'walk', name: 'Walk pack', about: '', release: '1.0.0', from: null, mark: '1', icons: [], shapes: ['crate'], left: [], faults: [] }
const CRATE = JSON.stringify({ name: 'Crate', hint: 'A box of work that travels as one', group: 'Work and code', kind: 'box' })
const COPIED = 'insert.concept.x-walk.crate'

const isType = (command: string): boolean => command.includes('::')
const escaped = (words: string): string => words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const box = async (locator: Locator): Promise<number[]> => {
  const { x, y, width, height } = (await locator.boundingBox())!
  return [x, y, width, height].map((n) => Math.round(n * 10) / 10)
}
const middle = ([x, y, width, height]: number[]) => ({ x: x + width / 2, y: y + height / 2 })
const meet = (a: number[], b: number[]): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3]

const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((wanted) => (window.__app.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === wanted)!.title, id)
/** The first key of a command, as its own list writes it: "D", "Shift+I". */
const keyOf = (page: Page, id: string): Promise<string> => page.evaluate((wanted) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === wanted)!.keys![0], id)
const inHand = (page: Page) => ui<string>(page, 'tool')
const placing = (page: Page) => ui<{ kind?: string; concept?: string } | null>(page, 'placing')
const dialog = (page: Page) => ui<string | null>(page, 'dialog')
/** A tool of the line by its word. */
const tool = (page: Page, word: string) => page.locator(LINE).getByRole('button', { name: word, exact: true })
const listIsOpen = (page: Page, open: boolean) => expect(page.locator(LIST)).toHaveCount(open ? 1 : 0)
const rowOf = (page: Page, command: string) => page.locator(`${ROWS}[data-command="${command}"]`)
const rowCommands = (page: Page) => page.locator(ROWS).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-command') ?? ''))
const familyNames = (page: Page) => page.locator(`${NAMES} .lean-shapes__group-name`).allInnerTexts()
/** A shape of the drawing: its outline, its kind of the catalogue where it has one, and the command that adds another of it, as a row of the list names it. */
const shape = (page: Page, id: string) =>
  page.evaluate((node) => {
    const { kind, concept } = window.__app.useDoc.getState().doc.nodes[node] as { kind: string; concept?: string }
    return { kind, concept, command: concept === undefined ? `insert.${kind}` : `insert.concept.${concept}` }
  }, id)
const connectors = (page: Page, from: string, to: string): Promise<number> =>
  page.evaluate(([source, target]) => Object.values(window.__app.useDoc.getState().doc.edges as Record<string, { source: { nodeId: string }; target: { nodeId: string } }>).filter((edge) => edge.source.nodeId === source && edge.target.nodeId === target).length, [from, to])

/** The page as it starts, once every view has said what it puts in its places and the view is at rest. */
async function opened(page: Page, query: string): Promise<string[]> {
  const errors = await openApp(page, query)
  await page.waitForFunction(() => {
    const ids = (window.__app.allCommands() as Array<{ id: string }>).map((command) => command.id)
    return ['build.', 'story.', 'simulate.', 'observe.', 'bottleneck.'].every((view) => ids.some((id) => id.startsWith(view)))
  })
  await viewAtRest(page)
  return errors
}

/** A new, empty drawing in the page that is open, by the command's own key. */
async function emptied(page: Page): Promise<void> {
  await page.keyboard.press('Alt+ControlOrMeta+n')
  await expect.poll(() => nodeCount(page), { message: 'the drawing is empty' }).toBe(0)
  await viewAtRest(page)
}

/** One press of the pointer on what the locator finds: it travels there, as a hand's does, and presses where it rests. */
async function press(page: Page, on: Locator): Promise<void> {
  const at = middle(await box(on))
  await page.mouse.move(at.x - 50, Math.max(4, at.y - 30), { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 5 })
  await page.mouse.down()
  await page.mouse.up()
  await settled(page)
}

/** One press on the drawing at a spot, the pointer travelling there. */
async function pressAt(page: Page, spot: { x: number; y: number }): Promise<void> {
  await page.mouse.move(spot.x, spot.y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
}

/** A spot of the drawing where nothing of the window lies over the stage, looked for from the stage's corner inwards. */
async function freeSpot(page: Page): Promise<{ x: number; y: number }> {
  const spot = await page.locator(STAGE).evaluate((stage) => {
    const canvas = stage.querySelector('canvas')
    const { left, top } = stage.getBoundingClientRect()
    for (let inwards = 40; inwards < 240; inwards += 20) if (document.elementFromPoint(left + inwards, top + inwards) === canvas) return { x: left + inwards, y: top + inwards }
    return null
  })
  expect(spot, 'a free spot of the drawing').not.toBeNull()
  return spot!
}

/**
 * The view as it stands at this moment, kept: answers where the middle of a shape is on the page of that view,
 * however the view has moved since.
 */
async function viewOfNow(page: Page): Promise<(id: string) => Promise<{ x: number; y: number }>> {
  const view = await page.evaluateHandle(() => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    return { camera: camera.clone(), rect: gl.domElement.getBoundingClientRect() as DOMRect }
  })
  return (id) =>
    page.evaluate(
      ({ view: { camera, rect }, id }) => {
        const { x, z } = (window.__app.useDoc.getState().doc.nodes[id] as { position: { x: number; z: number } }).position
        const seen = camera.position.clone().set(x, 0, z).project(camera)
        return { x: rect.left + ((seen.x + 1) / 2) * rect.width, y: rect.top + ((1 - seen.y) / 2) * rect.height }
      },
      { view, id },
    )
}

/** A spot of the drawing by its share of the stage's width and height, where nothing of the window lies over the drawing. */
async function spotOf(page: Page, across: number, down: number): Promise<{ x: number; y: number }> {
  const [x, y, width, height] = await box(page.locator(STAGE))
  const spot = { x: Math.round(x + width * across), y: Math.round(y + height * down) }
  expect(await page.evaluate((at) => document.elementFromPoint(at.x, at.y)?.tagName, spot), 'the spot is the drawing’s own').toBe('CANVAS')
  return spot
}

/** A press on “Shape…”: the list of shapes is open, the keyboard in its field. */
async function openList(page: Page): Promise<void> {
  await press(page, page.locator(SHAPE_BUTTON))
  await expect(page.locator(FIELD)).toBeFocused()
}

/** The list opened with letters typed: answers its first row, which is lit. */
async function rowFor(page: Page, letters: string): Promise<Locator> {
  await openList(page)
  await page.keyboard.type(letters)
  const row = page.locator(ROWS).first()
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

/** The shape that just landed: one more than there were, its name open for typing. Answers its id. */
async function landed(page: Page, before: number): Promise<string> {
  await expect.poll(() => nodeCount(page), { message: 'one shape lands' }).toBe(before + 1)
  await expect(page.locator(NAME)).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect((await ui<{ id: string } | null>(page, 'editing'))?.id, 'the name that is open is the new shape’s').toBe(id)
  return id
}

/** One shape by the list: a press on “Shape…”, the letters, Return, its name, Return. Answers the new shape's id. */
async function addByTheList(page: Page, letters: string, name: string): Promise<string> {
  const shapes = await nodeCount(page)
  await rowFor(page, letters)
  await page.keyboard.press('Enter')
  const id = await landed(page, shapes)
  await page.keyboard.type(name)
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate((node) => window.__app.useDoc.getState().doc.nodes[node].label as string, id)).toBe(name)
  return id
}

/** With the list open and nothing typed: the family of the basic shapes is shown. Its name is read from an outline's row under a typed word, which says its family. */
async function showBasicShapes(page: Page): Promise<void> {
  await page.keyboard.type(await titleOf(page, OUTLINE.command))
  const basics = await rowOf(page, OUTLINE.command).locator('.lean-shapes__family').innerText()
  await page.locator(FIELD).fill('')
  const name = page.locator(NAMES).filter({ hasText: basics })
  // On an AI factory the basic shapes stand after the packs: where their name is under the fold it is rolled into sight before its press.
  await name.scrollIntoViewIfNeeded()
  await press(page, name)
}

/**
 * With “More” or “Menu” open: a press on the row that leads to the command (which says the words, where they are
 * given), on the row that leads to it in each smaller list that opens, and then on the command's own row.
 */
async function byItsRows(page: Page, command: string, words?: string): Promise<void> {
  const own = page.locator(`${MENU_ROW}[data-menu-command="${command}"]`)
  const leads = page.locator(`${MENU_ROW}[data-menu-command~="${command}"]:not([data-menu-command="${command}"])`)
  if (words !== undefined) await expect(leads.locator('.k-menu__label')).toHaveText(words)
  for (let list = 0; (await own.count()) === 0; list++) {
    await leads.nth(list).click()
    await expect(own.or(leads.nth(list + 1)).first()).toBeVisible()
  }
  await own.click()
  await expect(page.locator(MENU_ROW)).toHaveCount(0)
}

/** The dialog of a command is in sight under the command's own title, less the dots that say it asks first; Esc closes it. */
async function dialogStands(page: Page, command: string, name: string): Promise<void> {
  await expect.poll(() => dialog(page)).toBe(name)
  await expect(page.getByRole('dialog', { name: (await titleOf(page, command)).replace(/…$/, '') })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect.poll(() => dialog(page)).toBeNull()
}

/** AWS's door is open, wherever it hangs: its field has the keyboard and its panel is in sight. Esc closes it. */
async function awsDoorStands(page: Page): Promise<void> {
  await expect(page.getByRole('combobox', { name: AWS_FIELD })).toBeFocused()
  await expect(page.locator(AWS_PANEL)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator(AWS_PANEL)).toHaveCount(0)
}

/** The server's two routes of the packs stood in for one copied pack, and the page handed out with the mark of a server that reads packs (server/static.ts), as e2e/packs-my-shapes.spec.ts lays them. */
async function aCopiedPack(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/api/packs') return route.fulfill({ json: { folder: '/home/me/diagrams/packs', packs: [PACK], left: [], unread: null } })
      return route.fulfill({ json: { shapes: [{ id: 'crate', text: CRATE, svg: null }] }, headers: { 'X-Content-Type-Options': 'nosniff' } })
    },
  )
}

/**
 * The requests of the simple UI's folder, counted and let through, as e2e/lean-more.spec.ts counts them: a file is
 * the folder's by its address on the development server, by what it holds on a built copy (the place line's
 * words, the top line's class).
 */
async function folderAsked(page: Page): Promise<string[]> {
  const seen: string[] = []
  await page.route(/\.(js|css|ts|tsx)(\?.*)?$/, async (route) => {
    const url = route.request().url()
    if (/\/src\/ui\/lean\//.test(url)) {
      seen.push(url)
      return route.continue()
    }
    if (!/\/assets\//.test(url)) return route.continue()
    const response = await route.fetch()
    const body = await response.text()
    if (body.includes(PLACE_SAYS.observe) || body.includes('.lean-top')) seen.push(url)
    return route.fulfill({ response })
  })
  return seen
}

for (const { where, query, rowsBy } of WALKS) {
  test(`what the rail gave, in ${where}, the tools: Esc goes back to Select and the place line says so, and so do a second press on lit “Connect” and the command of Select; the command of the Hand takes it, which the foot names with Esc as its way back, and so does “Find”; “Connect” by a press and by its command; “Text” by a press and by its command, and a press on the drawing lands the text there with its name open`, async ({ page }) => {
    const errors = await opened(page, query)
    const [select, hand] = [await titleOf(page, 'tool.select'), await titleOf(page, 'tool.hand')]
    const [connect, text] = [tool(page, CONNECT), tool(page, TEXT)]

    // Connect by its command (a letter typed on the drawing here starts the name of a shape): the button is lit. Esc goes back to Select, and the place line says so.
    await pressOrRun(page, 'tool.connect')
    await expect(connect).toHaveAttribute('aria-pressed', 'true')
    expect(await inHand(page)).toBe('connect')
    await page.keyboard.press('Escape')
    await expect(page.locator(SAID)).toHaveText(backTo(select))
    expect([await inHand(page), await connect.getAttribute('aria-pressed')]).toEqual(['select', 'false'])

    // Connect by a press; a second press on the lit button is Select.
    await press(page, connect)
    await expect(connect).toHaveAttribute('aria-pressed', 'true')
    expect(await inHand(page)).toBe('connect')
    await press(page, connect)
    await expect(connect).toHaveAttribute('aria-pressed', 'false')
    expect(await inHand(page)).toBe('select')

    // The Hand has no button: its command takes it, the foot names it by that command's own title with Esc as its way back, and the command of Select goes back.
    await pressOrRun(page, 'tool.hand')
    await expect(page.locator(SENTENCE)).toHaveText(new RegExp(`^${escaped(hand)}: .+\\bEsc\\b`))
    expect(await inHand(page)).toBe('hand')
    await pressOrRun(page, 'tool.select')
    await expect.poll(() => inHand(page)).toBe('select')

    // The Hand by “Find”: its title typed, Return. Esc puts it down.
    await press(page, page.locator(FIND_BUTTON))
    await expect.poll(() => dialog(page)).toBe('palette')
    await page.keyboard.type(hand)
    await expect(page.locator(COMMAND_ROWS).first()).toHaveAttribute('data-command', 'tool.hand')
    await page.keyboard.press('Enter')
    await expect.poll(() => inHand(page)).toBe('hand')
    await page.keyboard.press('Escape')
    await expect.poll(() => inHand(page)).toBe('select')

    // Text by a press: lit, a text in the hand; a press on the drawing lands it there, its name open, and nothing is lit.
    const shapes = await nodeCount(page)
    await press(page, text)
    await expect(text).toHaveAttribute('aria-pressed', 'true')
    expect(await placing(page)).toEqual({ kind: 'text' })
    const spot = await freeSpot(page)
    // Once the text has landed the view moves to show its open name whole: where the text landed is asked of the view of the press.
    const atThePress = await viewOfNow(page)
    await pressAt(page, spot)
    const added = await landed(page, shapes)
    const at = await atThePress(added)
    expect([(await shape(page, added)).kind, Math.abs(at.x - spot.x) < 60 && Math.abs(at.y - spot.y) < 60, await text.getAttribute('aria-pressed'), await inHand(page)], 'a text, where the press was; the button is lit no longer and the hand is empty').toEqual(['text', true, 'false', 'select'])
    await viewAtRest(page)
    const [name, stage] = [await box(page.locator(NAME)), await box(page.locator(STAGE))]
    expect(name[0] >= stage[0] && name[1] >= stage[1] && name[0] + name[2] <= stage[0] + stage[2] && name[1] + name[3] <= stage[1] + stage[3], 'the view at rest shows the text whole on the stage').toBe(true)
    // Its words typed, Return: the text stays (a new text whose words were left untouched is taken back).
    await page.keyboard.type('A note')
    await page.keyboard.press('Enter')
    await expect.poll(() => ui<unknown>(page, 'editing'), { message: 'the name is closed' }).toBeNull()

    // Text by its command; Esc puts it down and adds nothing.
    await pressOrRun(page, 'insert.text')
    await expect(text).toHaveAttribute('aria-pressed', 'true')
    expect(await placing(page)).toEqual({ kind: 'text' })
    await page.keyboard.press('Escape')
    await expect.poll(() => placing(page)).toBeNull()
    expect(await nodeCount(page)).toBe(shapes + 1)
    expect(errors).toEqual([])
  })

  test(`what the rail gave, in ${where}, the shapes: “Shape…”, a family’s name and a row land a kind with its name open, and the list then opens on the kinds used last, that kind first; a basic shape by its family’s row and by its command, “Shape…” lit while it is in the hand; typed words find a kind of the catalogue, a service of AWS, a resource type after the other rows, and a copied pack’s shape, which a press lands`, async ({ page }) => {
    await aCopiedPack(page)
    const errors = await opened(page, query)
    await page.waitForFunction((id) => (window.__app.allCommands() as Array<{ id: string }>).some((one) => one.id === id), COPIED)
    const shapes = await nodeCount(page)

    // A family's kind: “Shape…”, the family's name, the row.
    await openList(page)
    const families = await familyNames(page)
    await press(page, page.locator(NAMES).nth(2))
    const row = page.locator(ROWS).nth(1)
    const used = (await row.getAttribute('data-command'))!
    await press(page, row)
    await listIsOpen(page, false)
    expect((await shape(page, await landed(page, shapes))).command, 'the row’s kind stands on the drawing').toBe(used)
    await page.keyboard.press('Enter')

    // The kinds used last: the list now opens on a name that was not there, lit, before the families, and the kind just landed leads it.
    await openList(page)
    const names = await familyNames(page)
    expect([names.slice(1), families.includes(names[0])], 'one name more, before the families').toEqual([families, false])
    await expect(page.locator(`${NAMES}[aria-current="true"] .lean-shapes__group-name`)).toHaveText(names[0])
    await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', used)

    // A basic shape: its row under a typed word says its family; that family's name, the outline's row.
    await showBasicShapes(page)
    await press(page, rowOf(page, OUTLINE.command))
    expect((await shape(page, await landed(page, shapes + 1))).kind).toBe(OUTLINE.kind)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')

    // Its command puts the outline in the hand, “Shape…” lit for as long; a press on the drawing lands it.
    await pressOrRun(page, OUTLINE.command)
    await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('aria-pressed', 'true')
    expect(await placing(page)).toEqual({ kind: OUTLINE.kind })
    await pressAt(page, await freeSpot(page))
    await expect.poll(() => nodeCount(page), { message: 'the press lands the outline' }).toBe(shapes + 3)
    await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('aria-pressed', 'false')
    expect((await shape(page, (await lastNodeIds(page, 1))[0])).kind).toBe(OUTLINE.kind)
    await page.keyboard.press('Escape')

    // Typed words: a kind of the catalogue; a service of AWS as a row; a resource type after every other row; a copied pack's shape, whose row says whose it is.
    await openList(page)
    await page.keyboard.type('agent')
    await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', 'insert.concept.agent')
    await page.locator(FIELD).fill('lambda')
    await expect(page.locator(ROWS).first()).toHaveAttribute('data-command', 'insert.concept.aws-lambda')
    await page.locator(FIELD).fill('s3 bucket')
    await expect(rowOf(page, TYPE)).toBeVisible()
    const found = await rowCommands(page)
    const types = found.findIndex(isType)
    expect([types > 0, found.slice(types).every(isType)], 'the resource types stand after every other row').toEqual([true, true])
    await page.locator(FIELD).fill('crate')
    await expect(rowOf(page, COPIED).locator('.lean-shapes__whose').first()).not.toBeEmpty()
    await press(page, rowOf(page, COPIED))
    expect((await shape(page, await landed(page, shapes + 3))).command, 'the pack’s shape stands on the drawing').toBe(COPIED)
    expect(errors).toEqual([])
  })

  test(`what the rail gave, in ${where}, a chosen spot and several of one kind: a row carried onto the drawing lands where it is let go, its name open; Shift at a press on a row keeps the kind in the hand, “Shape…” lit, for three presses on the drawing, and Esc ends it`, async ({ page }) => {
    const errors = await opened(page, query)
    await emptied(page)
    await addByTheList(page, 'agent', 'Planner')
    const shapes = await nodeCount(page)

    // A kind at a chosen spot: the pointer goes down on the row and carries it there in steps; by then the list is closed and the kind is in the hand.
    const spot = await spotOf(page, 0.75, 0.3)
    const row = await rowFor(page, 'queue')
    const kind = (await row.getAttribute('data-command'))!
    const from = middle(await box(row))
    await page.mouse.move(from.x, from.y, { steps: 4 })
    await page.mouse.down()
    await page.mouse.move(spot.x, spot.y, { steps: 12 })
    await listIsOpen(page, false)
    await expect.poll(async () => `insert.concept.${(await placing(page))?.concept}`, { message: 'the row’s kind is in the hand while it is carried' }).toBe(kind)
    await page.mouse.up()
    const there = await landed(page, shapes)
    await viewAtRest(page)
    const at = await shapeOnPage(page, there)
    expect([(await shape(page, there)).command, Math.abs(at.x - spot.x) < 40 && Math.abs(at.y - spot.y) < 40], 'the row’s kind, under the pointer').toEqual([kind, true])
    await page.keyboard.press('Enter')

    // Several of one kind: Shift at the press on a row lands nothing and keeps the kind in the hand, press after press on the drawing.
    const again = await rowFor(page, 'agent')
    const several = (await again.getAttribute('data-command'))!
    await page.keyboard.down('Shift')
    await press(page, again)
    await page.keyboard.up('Shift')
    await listIsOpen(page, false)
    await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('aria-pressed', 'true')
    expect([await nodeCount(page), await inHand(page), `insert.concept.${(await placing(page))?.concept}`], 'nothing landed at that press and the kind is in the hand').toEqual([shapes + 1, 'place', several])
    for (const [presses, [across, down]] of [
      [0.25, 0.25],
      [0.25, 0.75],
      [0.75, 0.75],
    ].entries()) {
      await pressAt(page, await spotOf(page, across, down))
      await expect.poll(() => nodeCount(page), { message: `press ${presses + 1} on the drawing lands one more` }).toBe(shapes + 2 + presses)
    }
    expect([`insert.concept.${(await placing(page))?.concept}`, await page.locator(SHAPE_BUTTON).getAttribute('aria-pressed')], 'the kind is still in the hand and “Shape…” is lit').toEqual([several, 'true'])
    await page.keyboard.press('Escape')
    await expect.poll(() => placing(page), { message: 'Esc ends it' }).toBeNull()
    await expect(page.locator(SHAPE_BUTTON)).toHaveAttribute('aria-pressed', 'false')
    expect(await nodeCount(page)).toBe(shapes + 4)
    expect(errors).toEqual([])
  })

  test(`what the rail gave, in ${where}, the doors and the lists: the icon set by “More”; AWS’s door by its row in the list of shapes and by Option+A, its field with the keyboard and its panel in sight; the list of commands by “Find”, by Cmd+K and by “/”; the card of keyboard shortcuts by “Menu”, Help and by Shift+/; “My shapes…” by “${rowsBy}”`, async ({ page }) => {
    const errors = await opened(page, query)
    const menu = page.locator(TOP).getByRole('button', { name: MENU, exact: true })
    const more = async (): Promise<void> => {
      await press(page, page.locator(MORE_BUTTON))
      await expect(page.locator(MENU_ROW).first()).toBeVisible()
    }

    // The icon set: “More”, its row, a set that is not the drawing's: the drawing wears it.
    await more()
    const sets = page.locator(`${MENU_ROW}[data-menu-command~="theme.next"]:not([data-menu-command="theme.next"])`)
    await expect(sets.locator('.k-menu__label')).toHaveText(MORE_ROWS.iconSet)
    await sets.click()
    const another = page.locator(`${MENU_ROW}[data-menu-command^="theme."][aria-checked="false"]`).first()
    const set = ((await another.getAttribute('data-menu-command')) ?? '').slice('theme.'.length)
    await another.click()
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme as string), { message: 'the drawing’s icon set' }).toBe(set)
    await expect(page.locator(MENU_ROW)).toHaveCount(0)

    // AWS's door: by its row under the names of the list of shapes, and by its key.
    await openList(page)
    await press(page, page.locator(DOOR))
    await awsDoorStands(page)
    await page.keyboard.press('Alt+a')
    await awsDoorStands(page)

    // The list of commands: “Find” in the foot line, and its two keys.
    for (const open of [() => press(page, page.locator(FIND_BUTTON)), () => page.keyboard.press('ControlOrMeta+k'), () => page.keyboard.press('/')]) {
      await open()
      await expect.poll(() => dialog(page)).toBe('palette')
      await page.keyboard.press('Escape')
      await expect.poll(() => dialog(page)).toBeNull()
    }

    // The card of keyboard shortcuts: “Menu”, Help, its row; and its key.
    await menu.click()
    await byItsRows(page, 'help.shortcuts')
    await dialogStands(page, 'help.shortcuts', 'shortcuts')
    await page.keyboard.press('Shift+/')
    await dialogStands(page, 'help.shortcuts', 'shortcuts')

    // “My shapes…”: in Build a row of “More”, under its notes, pictures and files; in Basic a row of “Menu”, Insert.
    if (rowsBy === 'More') {
      await more()
      await byItsRows(page, 'insert.myShapes', MORE_ROWS.notes)
    } else {
      await menu.click()
      await byItsRows(page, 'insert.myShapes')
    }
    await dialogStands(page, 'insert.myShapes', 'myShapes')
    expect(errors).toEqual([])
  })

  test(`what the rail gave, in ${where}, a picture from a file: the file chooser opens from the row of the basic shapes in the list of shapes, by Shift+I, and by “${rowsBy}”`, async ({ page }) => {
    const errors = await opened(page, query)
    const shapes = await nodeCount(page)
    /** The file chooser that a road opens; no file is given to it, so nothing lands. */
    const opensTheChooser = async (road: () => Promise<unknown>): Promise<void> => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), road()])
      await chooser.setFiles([])
    }

    // The row of the basic shapes, under their name in the list of shapes: it is their last row, and the rows roll to it.
    await openList(page)
    await showBasicShapes(page)
    await rowOf(page, IMAGE).scrollIntoViewIfNeeded()
    await opensTheChooser(() => press(page, rowOf(page, IMAGE)))
    await listIsOpen(page, false)

    // Its key.
    await opensTheChooser(async () => page.keyboard.press(await keyOf(page, IMAGE)))

    // In Build a row of “More”, under its notes, pictures and files; in Basic a row of “Menu”, Insert, in its smaller list of what comes from a file.
    if (rowsBy === 'More') {
      await press(page, page.locator(MORE_BUTTON))
      await opensTheChooser(() => byItsRows(page, IMAGE, MORE_ROWS.notes))
    } else {
      await page.locator(TOP).getByRole('button', { name: MENU, exact: true }).click()
      await opensTheChooser(() => byItsRows(page, IMAGE))
    }
    expect([await nodeCount(page), await placing(page)], 'nothing landed and nothing is in the hand').toEqual([shapes, null])
    expect(errors).toEqual([])
  })
}

test('a look in 3D: in Build the tool line stands over the foot line, the open list of shapes and the view cube do not meet, and a press on a row lands the kind at the right of the selected shape, connected from it, its name open', async ({ page }) => {
  const errors = await opened(page, 'shell=lean&sample=ai-software-factory&mode=3d')
  expect(await ui<string>(page, 'viewMode')).toBe('3d')
  const [cell, line, foot] = [await box(page.locator(CELL)), await box(page.locator(LINE)), await box(page.locator(FOOT))]
  expect([cell[3], line[3], foot[3], line[1] + line[3], foot[1] + foot[3]], 'the cell is 66 px high: the tool line’s 40 over the foot line, which ends the window').toEqual([66, 40, 25, foot[1], 720])

  const first = await addByTheList(page, 'agent', 'Planner')
  const [shapes, lines] = [await nodeCount(page), await edgeCount(page)]
  const row = await rowFor(page, 'queue')
  // The line names the key that lands the kind on its own as the page says a chord, by the keyboard of the machine its browser runs on.
  await expect(page.locator(LANDS)).toHaveText(landsConnected('Planner', ALONE_KEY, ENTER_WORD))

  // The list has come to its place; the cube keeps its corner of the stage, and the drawing is what is on top at its face.
  await page.locator(LIST).evaluate((panel) => Promise.all(panel.getAnimations().map((one) => one.finished)))
  const [list, stage] = [await box(page.locator(LIST)), await box(page.locator(STAGE))]
  expect(meet(list, [stage[0] + stage[2] - CUBE, stage[1], CUBE, CUBE]), 'the list and the cube’s corner meet').toBe(false)
  const face = { x: stage[0] + stage[2] - 87, y: stage[1] + 80 }
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, face), 'what is on top at the cube’s face').toBe('CANVAS')

  await press(page, row)
  await listIsOpen(page, false)
  const second = await landed(page, shapes)
  expect([await connectors(page, first, second), await edgeCount(page), await ui<string>(page, 'viewMode')], 'one connector more, from the selected shape to the new one, in 3D').toEqual([1, lines + 1, '3d'])
  expect(errors).toEqual([])
})

test('a lesson: the lesson of drawing in a browser that keeps the simple UI is the classic UI with its rail, the first step’s ring on the rail’s button of the list of commands; its page asks for no file of the simple UI’s folder, and the page after it is the simple UI again', async ({ page }) => {
  const asked = await folderAsked(page)
  const errors = await opened(page, 'shell=lean&sample=tiny&mode=2d')
  await expect(page.locator('.app')).toHaveClass(SIMPLE)
  expect(asked.length, 'the simple UI’s own page asks for its folder').toBeGreaterThan(0)
  await page.evaluate(() => window.localStorage.setItem('superglass.shell', 'lean'))

  asked.length = 0
  await page.goto('/?tutorial=drawing')
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  // A lesson that arrives closes every dialog: the page is read only once the lesson stands.
  await expect(page.locator('[data-tutorial-card="drawing"]')).toHaveAttribute('data-phase', 'task')
  await viewAtRest(page)
  await expect(page.locator('.app')).not.toHaveClass(SIMPLE)
  await expect(page.locator(LINE)).toHaveCount(0)
  await expect(page.locator(RAIL_FIND)).toBeVisible()
  await expect(page.locator(RING)).toHaveCount(1)
  await expect
    .poll(async () => {
      const [ring, button] = [middle(await box(page.locator(RING))), middle(await box(page.locator(RAIL_FIND)))]
      return Math.abs(ring.x - button.x) <= 3 && Math.abs(ring.y - button.y) <= 3
    }, { message: 'the ring stands on the rail’s button' })
    .toBe(true)
  expect(asked, 'what a lesson’s page asks of the simple UI’s folder').toEqual([])

  await page.goto('/?sample=tiny&mode=2d')
  await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
  await expect(page.locator('.app')).toHaveClass(SIMPLE)
  expect(errors).toEqual([])
})
