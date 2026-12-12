import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, edgeCount, lastNodeIds, nodeCount, nodePosition, openApp, shapeOnPage, stageCentre, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

/**
 * The packs of extra shapes (examples/extra-shapes), each in a workspace. The server's mark on the page and its
 * routes under /api/packs are stood in by the page's own routes, which hand the files of a pack's folder as they
 * lie on the disk, so these cases run against a build with no server behind it. Everything after the routes is
 * real keys and a real pointer, in the classic interface and in the simple one.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const ROOT = path.resolve(import.meta.dirname, '../examples/extra-shapes')

interface ShapeFile {
  name: string
  label?: string
  kind: string
  style?: { fill?: string }
  size: { width: number; depth: number; height?: number }
  order: number
}

type Place = { x: number; y: number }

/** A pack of the folder as its files lie on the disk: its shapes in the order their files say. */
function packOnDisk(id: string) {
  const folder = path.join(ROOT, id)
  const fileOf = (name: string): string => readFileSync(path.join(folder, name), 'utf8')
  /** The names of a folder's files that end as said, without the ending; none where the pack has no such folder. */
  const namesIn = (within: string, ending: string): string[] =>
    existsSync(path.join(folder, within))
      ? readdirSync(path.join(folder, within))
          .filter((name) => name.endsWith(ending))
          .map((name) => name.slice(0, -ending.length))
      : []
  const shapes = namesIn('shapes', '.json')
    .map((shape) => ({ id: shape, text: fileOf(`shapes/${shape}.json`), svg: existsSync(path.join(folder, 'shapes', `${shape}.svg`)) ? fileOf(`shapes/${shape}.svg`) : null }))
    .map((shape) => ({ ...shape, says: JSON.parse(shape.text) as ShapeFile }))
    .sort((a, b) => a.says.order - b.says.order)
  return { id, fileOf, small: JSON.parse(fileOf('superglass-pack.json')) as { name: string; about: string; release: string }, icons: namesIn('icons', '.svg'), shapes }
}

type Pack = ReturnType<typeof packOnDisk>

const INTERFACES = [
  { where: 'the classic interface', query: 'sample=tiny&mode=2d', playsByP: true },
  // The simple interface has a Play of its own, which asks more of a drawing first: a run is played in the classic one.
  { where: 'the simple interface', query: 'sample=tiny&mode=2d&shell=lean', playsByP: false },
]

/** The page as a server that reads packs hands it out, and the server's three routes, answering with the files of the pack's folder. */
async function packInWorkspace(page: Page, pack: Pack): Promise<void> {
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, body: (await response.text()).replace('<head>', '<head><meta name="superglass-packs" content="1">') })
    },
  )
  await page.route(
    (url) => url.pathname.startsWith('/api/packs'),
    async (route) => {
      const url = new URL(route.request().url())
      const asked = url.searchParams.getAll('name')
      const headers = { 'X-Content-Type-Options': 'nosniff' }
      if (url.pathname === '/api/packs') {
        const row = { id: pack.id, name: pack.small.name, about: pack.small.about, release: pack.small.release, from: null, mark: '1', icons: pack.icons, shapes: pack.shapes.map((shape) => shape.id), left: [], faults: [] }
        return route.fulfill({ json: { folder: '/home/me/superglass-diagrams/packs', packs: [row], left: [], unread: null } })
      }
      if (url.pathname.endsWith('/shapes')) return route.fulfill({ json: { shapes: pack.shapes.filter((shape) => asked.includes(shape.id)).map(({ id, text, svg }) => ({ id, text, svg })) }, headers })
      return route.fulfill({ json: { icons: asked.filter((name) => pack.icons.includes(name)).map((name) => ({ name, svg: pack.fileOf(`icons/${name}.svg`) })) }, headers })
    },
  )
}

/** Esc until no name is open, nothing is selected and no tool is in the hand: the next shape then lands on its own. */
async function letGo(page: Page): Promise<void> {
  for (let presses = 0; presses < 4; presses++) {
    const free = await page.evaluate(() => {
      const ui = window.__app.useUI.getState()
      return ui.tool === 'select' && ui.selection.nodeIds.length === 0 && ui.editing === null
    })
    if (free) return
    await page.keyboard.press('Escape')
  }
}

/** The last shape of the drawing, as much as a file says of a shape. */
function lastShape(page: Page): Promise<{ concept?: string; kind: string; label: string; size: { width: number; depth: number; height: number }; fill: string; picture: boolean }> {
  return page.evaluate(() => {
    const node = Object.values(window.__app.useDoc.getState().doc.nodes).at(-1) as { concept?: string; kind: string; label: string; size: { width: number; depth: number; height: number }; style: { fill: string }; artSvg?: string }
    return { concept: node.concept, kind: node.kind, label: node.label, size: node.size, fill: node.style.fill, picture: node.artSvg !== undefined }
  })
}

const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])

/** How many pixels of the page one unit of the drawing takes in the flat view. */
const pixelsAUnit = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const across = (x: number): number => camera.position.clone().set(x, 0, 0).project(camera).x
    return (((across(100) - across(0)) / 2) * gl.domElement.getBoundingClientRect().width) / 100
  })

/** The places of a grid of four columns on the stage, row by row: under the card that an empty drawing shows, with room for the widest shape. */
function placeOf(index: number, centre: Place): Place {
  return { x: centre.x - 255 + (index % 4) * 170, y: centre.y - 60 + Math.floor(index / 4) * 110 }
}

/** The shapes in rows of `across` units at the most, each row as deep as its deepest shape: where each one's middle lies from the middle of the sheet. */
function sheetOf(shapes: Pack['shapes'], across: number, gap = 50): { width: number; depth: number; at: { x: number; z: number }[] } {
  const at: { x: number; z: number }[] = []
  let row = { from: 0, x: 0, z: 0, depth: 0 }
  let width = 0
  const endRow = (): void => {
    for (const place of at.slice(row.from)) place.z = row.z + row.depth / 2
    row = { from: at.length, x: 0, z: row.z + row.depth + gap, depth: 0 }
  }
  for (const { says } of shapes) {
    if (row.x > 0 && row.x + says.size.width > across) endRow()
    at.push({ x: row.x + says.size.width / 2, z: 0 })
    row.x += says.size.width + gap
    row.depth = Math.max(row.depth, says.size.depth)
    width = Math.max(width, row.x - gap)
  }
  endRow()
  const depth = row.z - gap
  return { width, depth, at: at.map(({ x, z }) => ({ x: x - width / 2, z: z - depth / 2 })) }
}

/**
 * The places of a sheet that holds wide shapes: the - key until the whole sheet stands on the stage, under the
 * card that an empty drawing shows; then each shape's place on the page.
 */
async function placesOnSheet(page: Page, shapes: Pack['shapes']): Promise<Place[]> {
  const stage = (await page.getByTestId('stage').boundingBox())!
  const sheet = sheetOf(shapes, 2200)
  const room = { width: stage.width - 80, depth: stage.height - 240 }
  for (let presses = 0; presses < 12 && (await pixelsAUnit(page)) * Math.max(sheet.width / room.width, sheet.depth / room.depth) > 1; presses++) {
    await page.keyboard.press('-')
    await viewAtRest(page)
  }
  const scale = await pixelsAUnit(page)
  const centre = await stageCentre(page)
  return sheet.at.map(({ x, z }) => ({ x: centre.x + x * scale, y: centre.y + 60 + z * scale }))
}

/** "/", what a person types, and a press on the row of the pack: the shape is in the hand. Where the row `leads`, it stands first: Enter would lay it. */
async function takeByList(page: Page, pack: Pack, id: string, typed: string, leads = false): Promise<void> {
  await letGo(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  const command = `insert.concept.x-${pack.id}.${id}`
  const row = page.locator(`[role="option"][data-command="${command}"]`)
  await expect(row).toBeVisible()
  if (leads) await expect(page.locator('[role="option"]').first()).toHaveAttribute('data-command', command)
  await row.click()
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().tool)).toBe('place')
}

/** A press on the drawing lays the shape in the hand: one more shape, and its name opens. */
async function layAt(page: Page, place: Place): Promise<void> {
  const before = await nodeCount(page)
  await page.mouse.click(place.x, place.y)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
  // The new shape's name opens a moment after the shape lands: it is waited for, so that the next Esc ends it.
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().editing !== null)).toBe(true)
}

type Frame = { id: string; size: ShapeFile['size'] }

/** The first shape of the drawing that is the pack's shape `id`, with the size its file says. */
async function firstLaid(page: Page, pack: Pack, id: string): Promise<Frame> {
  const laid = await page.evaluate(
    (concept) => (Object.values(window.__app.useDoc.getState().doc.nodes) as { id: string; concept?: string }[]).find((node) => node.concept === concept)!.id,
    `x-${pack.id}.${id}`,
  )
  return { id: laid, size: pack.shapes.find((shape) => shape.id === id)!.says.size }
}

/** Where the middle of one shape lies from the middle of another, in units of the drawing. */
async function liesFrom(page: Page, outer: string, inner: string): Promise<{ x: number; z: number }> {
  const [from, at] = [await nodePosition(page, outer), await nodePosition(page, inner)]
  return { x: at.x - from.x, z: at.z - from.z }
}

/** A shape of the pack, taken by the list and laid by a press in the middle of a frame: it lies inside the frame. */
async function layInFrame(page: Page, pack: Pack, id: string, typed: string, frame: Frame): Promise<Frame> {
  await takeByList(page, pack, id, typed)
  await layAt(page, await shapeOnPage(page, frame.id))
  const [laid] = await lastNodeIds(page, 1)
  const lies = await liesFrom(page, frame.id, laid)
  expect(Math.abs(lies.x)).toBeLessThan(frame.size.width / 2)
  expect(Math.abs(lies.z)).toBeLessThan(frame.size.depth / 2)
  return { id: laid, size: pack.shapes.find((shape) => shape.id === id)!.says.size }
}

/** A press at a place selects one shape and no other. */
async function pressSelects(page: Page, at: Place, id: string): Promise<void> {
  await letGo(page)
  await page.mouse.click(at.x, at.y)
  await expect.poll(() => selected(page)).toEqual([id])
}

/**
 * A frame is picked by its edge and its title, never by the ground inside it: a press on its left edge selects it,
 * and dragged by that edge it takes along what lies in it. The place on the edge is below the frame's middle: what
 * was laid in the frame lies level with the middle, and a selected shape has a handle there.
 */
async function dragTakesAlong(page: Page, frame: Frame, inside: string[]): Promise<void> {
  const scale = await pixelsAUnit(page)
  const middle = await shapeOnPage(page, frame.id)
  const edge = { x: middle.x - (frame.size.width / 2 - 5) * scale, y: middle.y + (frame.size.depth / 4) * scale }
  await pressSelects(page, edge, frame.id)

  await letGo(page)
  const lie = async (): Promise<{ x: number; z: number }[]> => {
    const places: { x: number; z: number }[] = []
    for (const id of inside) places.push(await liesFrom(page, frame.id, id))
    return places
  }
  const [was, lay] = [await nodePosition(page, frame.id), await lie()]
  await drag(page, edge, { x: edge.x - 30, y: edge.y - 16 })
  await expect.poll(async () => (await nodePosition(page, frame.id)).x).toBeLessThan(was.x)
  expect(await lie()).toEqual(lay)
}

/**
 * A line of text is laid in its frame (a member in a class, a column in a table) by a press inside the frame. A
 * press on the line then selects the line, a press on the frame's edge selects the frame, and the frame dragged
 * by its edge takes the line along.
 */
const lineInAFrame = (frameId: string, lineId: string, typed: string) => async (page: Page, pack: Pack): Promise<void> => {
  const frame = await firstLaid(page, pack, frameId)
  const line = await layInFrame(page, pack, lineId, typed, frame)
  await pressSelects(page, await shapeOnPage(page, line.id), line.id)
  await dragTakesAlong(page, frame, [line.id])
}

/** The run on the stage once it is worked out: how many pieces of work started, and how many came to their end. */
async function runOnStage(page: Page): Promise<{ started: number | null; done: number | null }> {
  await page.waitForFunction(() => window.__app.factory?.useRun.getState().status === 'ready', null, { timeout: 30_000 })
  return page.evaluate(() => {
    const { run } = window.__app.factory.useRun.getState()
    return { started: (run?.totals.started ?? null) as number | null, done: (run?.totals.done ?? null) as number | null }
  })
}

/**
 * A lane is laid in the pool and a task in the lane, each by a press inside: a press on the task selects the task
 * alone, the lane dragged by its edge takes the task along, and the pool takes both. Then a start event, a task,
 * an exclusive gateway and two end events are joined with the Connect tool. Where the interface plays by Space, Space
 * plays them with no number set: one piece of work starts and comes to its end.
 */
async function processInAPool(page: Page, pack: Pack, playsByP: boolean): Promise<void> {
  const pool = await firstLaid(page, pack, 'pool')
  const lane = await layInFrame(page, pack, 'lane', 'bpmn Lane', pool)
  const task = await layInFrame(page, pack, 'task', 'bpmn Task', lane)
  await pressSelects(page, await shapeOnPage(page, task.id), task.id)
  await dragTakesAlong(page, lane, [task.id])
  await dragTakesAlong(page, pool, [lane.id, task.id])

  // The second end event lands beside the last shape of the first row, where the sheet is free.
  const rowEnd = await shapeOnPage(page, (await firstLaid(page, pack, 'inclusive-gateway')).id)
  await takeByList(page, pack, 'end-event', 'bpmn End event')
  await layAt(page, { x: rowEnd.x + 100, y: rowEnd.y })
  const [otherEnd] = await lastNodeIds(page, 1)
  const [start, work, gateway, end] = [await firstLaid(page, pack, 'start-event'), await firstLaid(page, pack, 'task'), await firstLaid(page, pack, 'exclusive-gateway'), await firstLaid(page, pack, 'end-event')]
  for (const [from, to] of [[start.id, work.id], [work.id, gateway.id], [gateway.id, end.id], [gateway.id, otherEnd]]) {
    await letGo(page)
    const before = await edgeCount(page)
    await page.keyboard.press('c')
    await drag(page, await shapeOnPage(page, from), await shapeOnPage(page, to))
    await expect.poll(() => edgeCount(page)).toBe(before + 1)
  }
  if (!playsByP) return

  await letGo(page)
  // Build says which part Space plays: one piece of work. It can load after the run's store, and a Space pressed before it plays the whole load.
  await page.waitForFunction(() => !!window.__app.factory?.build)
  await page.keyboard.press(PLAY_KEY)
  expect(await runOnStage(page)).toEqual({ started: 1, done: 1 })
  await page.keyboard.press(PLAY_KEY)
  // Nothing was written into the drawing to make it run.
  expect(await page.evaluate(() => window.__app.useDoc.getState().doc.factory)).toBeUndefined()
}

interface PackCase {
  pack: Pack
  /** The case's title, up to the interface it runs in. */
  title: string
  /** How many shapes the title says. */
  shapes: number
  /** What a person types before a shape's name, so that the row of the pack is among those the list draws. */
  typedBefore: string
  /** The shapes whose row leads the list once their whole name is typed. */
  leads: string[]
  /** Where each shape is pressed onto the drawing, in the order of the pack's shapes. */
  places: (page: Page, shapes: Pack['shapes']) => Promise<Place[]>
  /** What this pack alone holds once its shapes have landed; `playsByP` says whether the interface plays a run by the key of Play. */
  alsoHolds?: (page: Page, pack: Pack, playsByP: boolean) => Promise<void>
  /** What the row of the pack says it brings in My shapes. */
  brings: string
  /** The pack's pictures to place, by the names My shapes gives them: the last is laid on the drawing. */
  marks: string[]
}

const CASES: PackCase[] = [
  {
    pack: packOnDisk('bpmn'),
    title: 'the BPMN pack in a workspace: each of its sixteen shapes lands by / as its file says; a task laid in a lane of a pool is picked apart from them and moves with each; a start event, a task, an exclusive gateway and two end events joined by arrows play, and the work comes to an end',
    shapes: 16,
    // Task, Pool and Lane alone bring so many rows of the app's own that the pack's row is not drawn.
    typedBefore: 'bpmn ',
    leads: [],
    places: placesOnSheet,
    alsoHolds: processInAPool,
    brings: '16 shapes',
    marks: [],
  },
  {
    pack: packOnDisk('er'),
    title: 'the ER pack in a workspace: each of its eleven shapes lands by / as its file says; the five marks stand in My shapes',
    shapes: 11,
    typedBefore: '',
    // The box inside a box leads the list once its whole name is typed.
    leads: ['weak-entity'],
    places: async (page, shapes) => {
      const centre = await stageCentre(page)
      return shapes.map((_, index) => placeOf(index, centre))
    },
    alsoHolds: lineInAFrame('table', 'column', 'Column'),
    brings: '5 icons, 11 shapes',
    marks: ['One', 'Many', 'Zero or one', 'One or many', 'Zero or many'],
  },
  {
    pack: packOnDisk('uml'),
    title: 'the UML pack in a workspace: each of its seventeen shapes lands by / as its file says; a member laid in a class is picked apart from the class and moves with it',
    shapes: 17,
    // Start, End, Interface and System alone bring so many rows of the app's own that the pack's row is not drawn.
    typedBefore: 'uml ',
    leads: [],
    places: placesOnSheet,
    alsoHolds: lineInAFrame('class', 'member', 'uml Member'),
    brings: '17 shapes',
    marks: [],
  },
  {
    pack: packOnDisk('starter'),
    title: 'the Starter pack in a workspace: each of its two shapes lands by / as its file says; the star stands in My shapes',
    shapes: 2,
    // Step alone brings so many rows of the app's own that the pack's row is not drawn.
    typedBefore: 'starter ',
    leads: [],
    places: placesOnSheet,
    brings: '1 icon, 2 shapes',
    marks: ['Star'],
  },
  {
    pack: packOnDisk('kitchen'),
    title: 'the Kitchen line pack in a workspace: each of its eight shapes lands by / as its file says; a stove laid in a kitchen line is picked apart from it and moves with it',
    shapes: 8,
    // Table alone brings so many rows of the app's own that the pack's row is not drawn.
    typedBefore: 'kitchen ',
    leads: [],
    places: placesOnSheet,
    alsoHolds: lineInAFrame('line', 'stove', 'kitchen Stove'),
    brings: '8 shapes',
    marks: [],
  },
]

test('every folder of examples/extra-shapes has a case of its own', () => {
  const folders = readdirSync(ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
  expect(CASES.map(({ pack }) => pack.id).sort()).toEqual(folders.sort())
})

for (const { pack, title, shapes, typedBefore, leads, places, alsoHolds, brings, marks } of CASES) {
  for (const { where, query, playsByP } of INTERFACES) {
    test(`${title}, in ${where}`, async ({ page }) => {
      await packInWorkspace(page, pack)
      const errors = await openApp(page, query)
      expect(pack.shapes).toHaveLength(shapes)
      await expect.poll(() => page.evaluate((prefix) => window.__app.allCommands().filter((one: { id: string }) => one.id.startsWith(prefix)).length, `insert.concept.x-${pack.id}.`)).toBe(shapes)

      // The example's own shapes go, so that every place of the drawing is free.
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.press('Delete')
      await expect.poll(() => nodeCount(page)).toBe(0)
      const at = await places(page, pack.shapes)

      for (const [index, { id, says, svg }] of pack.shapes.entries()) {
        await takeByList(page, pack, id, `${typedBefore}${says.name}`, leads.includes(id))
        await layAt(page, at[index])
        expect(await nodeCount(page)).toBe(index + 1)

        const laid = await lastShape(page)
        expect(laid, id).toMatchObject({ concept: `x-${pack.id}.${id}`, kind: svg === null ? says.kind : 'art', label: says.label ?? says.name, size: says.size, picture: svg !== null })
        if (says.style?.fill) expect(laid.fill, id).toBe(says.style.fill)
      }
      await alsoHolds?.(page, pack, playsByP)

      await letGo(page)
      const myShapes = await page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'insert.myShapes')!.title as string)
      await page.keyboard.press('ControlOrMeta+k')
      await page.keyboard.type(myShapes)
      await page.keyboard.press('Enter')
      const dialog = page.getByRole('dialog', { name: 'My shapes' })
      const group = dialog.getByRole('region', { name: pack.small.name, exact: true })
      const packRow = group.getByRole('button', { name: new RegExp(`^${pack.small.name}`) })
      await expect(packRow).toContainText(brings)
      await packRow.click()
      await expect(group).toContainText(`The ${shapes} shapes of this pack are in the list of commands`)
      for (const mark of marks) await expect(group.getByRole('button', { name: mark, exact: true })).toBeVisible()
      await expect(group).not.toContainText('left out')

      const last = marks.at(-1)
      if (last !== undefined) {
        // A press arms a mark and closes the list; the press on the drawing lays it as a picture.
        await group.getByRole('button', { name: last, exact: true }).click()
        await expect(dialog).toHaveCount(0)
        const before = await nodeCount(page)
        const free = placeOf(pack.shapes.length, await stageCentre(page))
        await page.mouse.click(free.x, free.y)
        await expect.poll(() => nodeCount(page)).toBe(before + 1)
        expect(await lastShape(page)).toMatchObject({ kind: 'art', label: last, picture: true })
        expect((await lastNodeIds(page, 1))[0]).toBeTruthy()
      }
      expect(errors).toEqual([])
    })
  }
}
