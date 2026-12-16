import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { handle, homeLoopCount, homeLoopPlaces, homeLoopPoint, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { OnPage } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * A loop whose file says points on a side, in the 2D view: a drawing of two loops of the same size side by side,
 * opened as a file. The loop `h_bent` says one point on its way out, a third of the way along, where its line
 * lies one and a half times as far out as a plain side; the loop `h_plain` says none. What is read is where the
 * stage draws the two lines, once they stand still, where the handles of the picked loop are on the page, and
 * what the plate beside a square says.
 */

const AT = 1 / 3
const BY = 1.5
/** How far east of the bent loop the plain one stands. */
const APART = 900
const BENT = { id: 'h_bent', home: 'm1', end: 'm2' }
const PLAIN = { id: 'h_plain', home: 'n1', end: 'n2' }

test.use({ viewport: { width: 1280, height: 800 } })

/** The drawing as a file: the page's own drawing with its shapes replaced by the four ends of the two loops. */
async function fileOfTwoLoops(page: Page) {
  const own = await page.evaluate(() => JSON.parse(JSON.stringify(window.__app.useDoc.getState().doc)) as Record<string, unknown> & { nodes: Record<string, object> })
  const [box] = Object.values(own.nodes)
  const shape = (id: string, x: number) => [id, { ...box, id, label: id, position: { x, z: 0 } }]
  const nodes = Object.fromEntries([shape(BENT.home, 0), shape(BENT.end, 560), shape(PLAIN.home, APART), shape(PLAIN.end, APART + 560)])
  const loop = (ends: typeof BENT, says: object) => [ends.id, { ...ends, color: '#41e0ff', ...says }]
  const { format, version, settings, layers, groundLayerId } = own
  const drawing = { format, version, id: 'd_bent_loop', name: 'A bent loop', settings, layers, groundLayerId, nodes, edges: {}, loops: Object.fromEntries([loop(BENT, { outBends: [{ at: AT, by: BY }] }), loop(PLAIN, {})]), views: [] }
  return { name: 'A bent loop.superglass.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(drawing)) }
}

/** Opens the drawing of the two loops by the file chooser of "Open" and waits until both are drawn and the view rests. */
async function openTwoLoops(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  const chooser = page.waitForEvent('filechooser')
  await viewAtRest(page)
  await pressChord(page, 'Mod+O', 'windows')
  await (await chooser).setFiles(await fileOfTwoLoops(page))
  await expect.poll(() => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))).toEqual([BENT.home, BENT.end, PLAIN.home, PLAIN.end])
  await expect.poll(() => homeLoopCount(page)).toBe(2)
  await viewAtRest(page)
  return errors
}

type Places = Awaited<ReturnType<typeof homeLoopPlaces>>

/** Where the stage draws its loops, once two looks in a row find the same: what a frame draws stands still. */
async function placesAtRest(page: Page): Promise<Places> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await homeLoopPlaces(page)
    const said = JSON.stringify(now)
    if (now[BENT.id]?.length && now[PLAIN.id]?.length && said === was) return now
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of the loops did not come to rest.')
}

/** How many pixels of the page a unit of the drawing is. */
const pixelsPerUnit = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const east = (x: number): number => ((camera.position.clone().set(x, 0, 0).project(camera).x + 1) / 2) * gl.domElement.getBoundingClientRect().width
    return (east(100) - east(0)) / 100
  })

/** A place of the drawing on the page. */
const onPage = (page: Page, places: { x: number; z: number }[]): Promise<OnPage[]> =>
  page.evaluate((all) => {
    const { camera, gl } = window.__app.bridge.root!
    camera.updateMatrixWorld()
    const rect = gl.domElement.getBoundingClientRect()
    return all.map(({ x, z }) => {
      const v = camera.position.clone().set(x, 0, z).project(camera)
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height }
    })
  }, places)

/** A side of a drawn loop: how far from the straight way between its two shapes (which lies at z = 0) its line lies at a place along it, between the two points of the line that the place lies between. `north`: the side that lies north of that way. */
function sideOf(places: Places, id: string, north: boolean, east = 0): (x: number) => number {
  const side = places[id].filter(({ z }) => (north ? z < -1 : z > 1)).map(({ x, z }) => ({ x: x - east, far: Math.abs(z) })).sort((one, other) => one.x - other.x)
  return (x) => {
    const next = side.findIndex((point) => point.x >= x)
    if (next <= 0) throw new Error(`The line of ${id} is not drawn at ${x}.`)
    const [from, to] = [side[next - 1], side[next]]
    return from.far + ((to.far - from.far) * (x - from.x)) / (to.x - from.x)
  }
}

/** Half the length of the plain loop, tip to tip, and half its width, read off its drawn line: its widest place, and one more place of its ellipse. */
function frameOf(places: Places): { rx: number; ry: number; middle: number } {
  const middle = 280
  const north = sideOf(places, PLAIN.id, true, APART)
  const ry = north(middle)
  const across = north(middle + 150)
  return { rx: 150 / Math.sqrt(1 - (across / ry) ** 2), ry, middle }
}

/** How many times as far out as its plain side the bent side lies at its middle: between the point and the far tip the width goes evenly back to 1. */
function factorAtMiddle(): number {
  const point = Math.acos(1 - 2 * AT)
  const share = (Math.PI / 2 - point) / (Math.PI - point)
  return BY + (1 - BY) * share * share * (3 - 2 * share)
}

/** Holds the drawn lines to the file: the bent side at its point and at its middle, and its other side, against the plain loop beside it, to 2 px. `north`: the bent side lies north. */
async function expectBentSide(page: Page, north: boolean): Promise<void> {
  const places = await placesAtRest(page)
  const within = 2 / (await pixelsPerUnit(page))
  const { rx, ry, middle } = frameOf(places)
  const [bent, plain, other, otherPlain] = [sideOf(places, BENT.id, north), sideOf(places, PLAIN.id, north, APART), sideOf(places, BENT.id, !north), sideOf(places, PLAIN.id, !north, APART)]
  // The point stands a third of the way from the tip at `m1` to the tip at `m2`.
  const point = middle - rx + AT * 2 * rx
  expect(Math.abs(bent(point) - BY * plain(point)), 'at the point').toBeLessThan(within)
  expect(Math.abs(bent(middle) - factorAtMiddle() * ry), 'at the middle').toBeLessThan(within)
  expect(bent(middle) - plain(middle), 'the bent side lies further out').toBeGreaterThan(10 * within)
  for (const x of [middle - 150, point, middle, middle + 150]) expect(Math.abs(other(x) - otherPlain(x)), `the other side at ${x}`).toBeLessThan(within)
}

test('a side of a loop that says points is drawn through them as one line, the other side lies where the plain loop lies, and a loop turned round keeps the bend on its side', async ({ page }) => {
  const errors = await openTwoLoops(page)
  // A loop that runs east goes out along the north: the bent side is the north one.
  await expectBentSide(page, true)

  // Both loops turned round, as an agent or a command turns one: one step each. The bend stays on the north side, at the same place.
  const steps = await page.evaluate(() => window.__app.useDoc.getState().past.length)
  await page.evaluate((loops) => {
    for (const { id, home, end } of loops) window.__app.useDoc.getState().updateHomeLoop(id, { home: end, end: home })
  }, [BENT, PLAIN])
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().past.length)).toBe(steps + 2)
  await viewAtRest(page)
  await expectBentSide(page, true)
  expect(errors).toEqual([])
})

/** The command that puts a picked loop back to its plain shape, and the title that the app's list of commands has for a command. */
const PLAIN_SHAPE = 'edit.homeLoop.plainShape'
const titleOf = (page: Page, id: string): Promise<string> => page.evaluate((command) => (window.__app.allCommands().find((one: { id: string }) => one.id === command)?.title as string | undefined) ?? '', id)

/** The plate beside a square: the one thing on the page that begins with the word of the width. */
const plate = (page: Page) => page.getByText(/^Width \d+/)

test('the square of a side that is bent by points stays under the pointer while it is dragged, the plate says the width of the loop and lies on no line of it, and Put the loop back to its plain shape takes the points and the width off in one step of Undo', async ({ page }) => {
  const errors = await openTwoLoops(page)
  const before = await placesAtRest(page)
  const { ry, middle } = frameOf(before)
  const scale = await pixelsPerUnit(page)

  // A click on its line picks the loop: it wears a square outside each side, the one of the bent side on the bent line.
  const line = (await homeLoopPoint(page, BENT.id)) as OnPage
  await page.mouse.click(line.x, line.y)
  await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(BENT.id)
  await expect.poll(() => handle(page, 'loopWidth:out')).not.toBeNull()
  const square = (await handle(page, 'loopWidth:out')) as OnPage
  const [onLine] = await onPage(page, [{ x: middle, z: -sideOf(before, BENT.id, true)(middle) }])
  expect(Math.abs(square.x - onLine.x)).toBeLessThan(3)
  expect(Math.abs(onLine.y - square.y - 12)).toBeLessThan(3)

  // Dragged away from the loop in three moves: after each the square is where the pointer is, and the plate says the width of the loop itself.
  await page.mouse.move(square.x, square.y)
  await page.mouse.down()
  for (const move of [1, 2, 3]) {
    const pointer = { x: square.x, y: square.y - move * 14 }
    await page.mouse.move(pointer.x, pointer.y)
    await expect.poll(async () => Math.abs(((await handle(page, 'loopWidth:out')) as OnPage).y - pointer.y), { message: `move ${move}` }).toBeLessThan(3)
    expect(Math.abs(((await handle(page, 'loopWidth:out')) as OnPage).x - pointer.x)).toBeLessThan(3)
  }
  // The line moved 42 px with the hand, so the loop itself is wider by that over the factor of the side, on each side.
  const dragged = await placesAtRest(page)
  const wider = sideOf(dragged, BENT.id, false)(middle)
  expect(Math.abs(wider - (ry + 42 / scale / factorAtMiddle()))).toBeLessThan(3 / scale)
  await expect(plate(page)).toHaveText(/^Width \d+$/)
  const said = Number(((await plate(page).textContent()) as string).match(/\d+/)?.[0])
  expect(Math.abs(said - 2 * wider)).toBeLessThanOrEqual(1)
  const box = (await plate(page).boundingBox()) as { x: number; y: number; width: number; height: number }
  const drawn = await onPage(page, dragged[BENT.id])
  expect(drawn.filter(({ x, y }) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height)).toEqual([])
  await page.mouse.up()
  // Let go, the loop says a width: the square at rest under the pointer says what a double click does.
  await expect(plate(page)).toHaveText(/Double-click for the plain width\.$/)
  await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(BENT.id)

  // The command of the list takes the points and the width off: the loop lies as the plain one beside it.
  const steps = await page.evaluate(() => window.__app.useDoc.getState().past.length)
  await pressChord(page, 'Mod+K', 'windows')
  await expect(page.locator('.palette__field input')).toBeFocused()
  await page.keyboard.type('plain shape')
  await expect(page.getByRole('option', { selected: true })).toContainText(await titleOf(page, PLAIN_SHAPE))
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().past.length)).toBe(steps + 1)
  await expect.poll(async () => Math.abs(sideOf(await placesAtRest(page), BENT.id, true)(middle) - ry)).toBeLessThan(2 / scale)
  const plain = await placesAtRest(page)
  for (const north of [true, false]) for (const x of [middle - 150, middle, middle + 150]) expect(Math.abs(sideOf(plain, BENT.id, north)(x) - sideOf(plain, PLAIN.id, north, APART)(x))).toBeLessThan(2 / scale)

  // One Undo brings the points and the width back.
  await pressChord(page, 'Mod+Z', 'windows')
  await expect.poll(async () => Math.abs(sideOf(await placesAtRest(page), BENT.id, false)(middle) - wider)).toBeLessThan(2 / scale)
  const back = await placesAtRest(page)
  expect(Math.abs(sideOf(back, BENT.id, true)(middle) - factorAtMiddle() * wider)).toBeLessThan(2 / scale)
  expect(errors).toEqual([])
})
