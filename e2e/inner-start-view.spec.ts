import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, stageCentre, viewAtRest } from './helpers.ts'

/**
 * A diagram inside a shape has a start view of its own. A person sets it with the row that is there, "Set this
 * view as the start view", while that diagram is on the stage, and whoever goes inside by their own press is
 * shown the diagram from that view: the stage in the view's own mode (flat or 3D), the camera where it stood.
 * The drawing's own start view, the top diagram's, is another mark and is not touched.
 */

test.use({ viewport: { width: 1280, height: 720 } })

interface Pose {
  position: [number, number, number]
  target: [number, number, number]
  projection: string
  zoom: number
}

/** What the app says, in the classic UI and in the simple one. */
const VOICE = '.chrome-toast, [data-testid="lean-said"] .lean-said__words'

const pose = (page: Page) => page.evaluate(() => window.__arch3d.bridge.camera!.getPose() as Pose)
const viewMode = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().viewMode as string)
const openDiagram = (page: Page) => page.evaluate(() => (window.__arch3d.useDoc.getState().doc.openDiagramId ?? null) as string | null)
/** The camera of the start view of the diagram on the stage; null where it has none. */
const startPose = (page: Page) =>
  page.evaluate(() => ((window.__arch3d.useDoc.getState().doc.views as Array<{ start?: boolean; pose: unknown }>).find((view) => view.start === true)?.pose ?? null) as Pose | null)
/** The saved views of the diagram on the stage: each by its name and whether it carries the mark. */
const views = (page: Page) =>
  page.evaluate(() => (window.__arch3d.useDoc.getState().doc.views as Array<{ name: string; start?: boolean }>).map((view) => [view.name, view.start === true]))

/**
 * True where two poses show one picture: the eye in the same place, looking the same way, at the same zoom. The
 * point the camera turns about may lie elsewhere on the line of sight, and a flat view has no height to compare.
 */
function samePicture(a: Pose, b: Pose): boolean {
  if (a.projection !== b.projection || Math.abs(a.zoom - b.zoom) > 1e-3 * Math.max(1, Math.abs(b.zoom))) return false
  const way = (p: Pose) => {
    const line = p.position.map((n, axis) => n - p.target[axis])
    const reach = Math.hypot(...line)
    return line.map((n) => n / reach)
  }
  const [wayA, wayB] = [way(a), way(b)]
  if (wayA.some((n, axis) => Math.abs(n - wayB[axis]) > 1e-3)) return false
  const moved = a.position.map((n, axis) => n - b.position[axis])
  const along = moved.reduce((sum, n, axis) => sum + n * wayB[axis], 0)
  const across = Math.hypot(...moved.map((n, axis) => n - along * wayB[axis]))
  return across <= 1 && (b.projection !== 'perspective' || Math.abs(along) <= 1)
}

/** Gives the first shape of the drawing a diagram inside that holds two shapes, and answers the shape's id. The stage stays at the top. */
function shapeWithADiagramInside(page: Page): Promise<string> {
  return page.evaluate(() => {
    const store = () => window.__arch3d.useDoc.getState()
    const [id] = Object.keys(store().doc.nodes)
    store().createSubDiagram(id)
    store().enterDiagram(id)
    const layerId = store().doc.layers[0].id as string
    store().addNode({ layerId, label: 'Reads', x: 0, z: 0 })
    store().addNode({ layerId, label: 'Writes', x: 420, z: 180 })
    store().exitDiagram()
    return id as string
  })
}

/** A person's own press to go inside: with the shape selected, the command's own key (Cmd+Enter on a Mac). */
async function goInside(page: Page, id: string): Promise<void> {
  await page.evaluate((nodeId) => window.__arch3d.useUI.getState().select({ nodeIds: [nodeId] }), id)
  await page.keyboard.press('Control+Enter')
  await expect.poll(() => openDiagram(page)).not.toBeNull()
  await viewAtRest(page)
}

/** Back to the top diagram, by the command's own key. */
async function goBackUp(page: Page): Promise<void> {
  await page.keyboard.press('Shift+Control+Enter')
  await expect.poll(() => openDiagram(page)).toBeNull()
  await viewAtRest(page)
}

/** Runs the row "Set this view as the start view" from the list of commands, by the keyboard: the view kept is the camera as it stands, and the app says so. */
async function setThisViewAsTheStartView(page: Page): Promise<void> {
  const now = await pose(page)
  await page.keyboard.press('Control+K')
  await page.keyboard.type('Set this view as the start view')
  await page.keyboard.press('Enter')
  await expect.poll(async () => { const kept = await startPose(page); return kept !== null && samePicture(kept, now) }).toBe(true)
  await expect(page.locator(VOICE).filter({ hasText: 'This diagram now opens with this view. It is “Start view” under Saved views.' }).first()).toBeVisible()
}

test('a diagram inside a shape is shown from the start view a person set there, flat and in 3D, and the drawing keeps its own', async ({ page }) => {
  const errors = await openApp(page)
  const shape = await shapeWithADiagramInside(page)
  await viewAtRest(page)

  // Inside for the first time: everything in frame, as always. Nearer by the wheel, then the row.
  await goInside(page, shape)
  const framed = await pose(page)
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.wheel(0, -480)
  await viewAtRest(page)
  const flat = await pose(page)
  expect(samePicture(flat, framed), 'the wheel brought the stage nearer').toBe(false)
  await setThisViewAsTheStartView(page)
  expect(await views(page)).toEqual([['Start view', true]])

  // Back at the top: the drawing has no start view by that.
  await goBackUp(page)
  expect(await views(page)).toEqual([])

  // Inside again by a press: the flat view as it was set, not the framing.
  await goInside(page, shape)
  expect(await viewMode(page)).toBe('2d')
  expect(samePicture(await pose(page), flat), 'the diagram is shown from its start view').toBe(true)

  // Turned to 3D inside and set again: a press from a flat stage shows it in 3D, from there.
  await page.keyboard.press('3')
  await viewAtRest(page)
  expect(await viewMode(page)).toBe('3d')
  const deep = await pose(page)
  await setThisViewAsTheStartView(page)
  expect(await views(page)).toEqual([['Start view', true]])
  await goBackUp(page)
  await page.keyboard.press('2')
  await viewAtRest(page)
  expect(await viewMode(page)).toBe('2d')
  await goInside(page, shape)
  expect(await viewMode(page)).toBe('3d')
  expect(samePicture(await pose(page), deep), 'the diagram is shown from its start view in 3D').toBe(true)
  expect(errors).toEqual([])
})

/** Start views that an operation and the file's reader both take, of which the stage would show none of the two shapes inside, or both as a speck. */
const SHOWS_NOTHING: Array<[string, Pose]> = [
  ['in 3D, the camera and its target at the two ends of the bound', { position: [1e7, 1e7, 1e7], target: [-1e7, -1e7, -1e7], projection: 'perspective', zoom: 1 }],
  ['flat, nine million units away', { position: [9e6, 9e6 + 500, 9e6], target: [9e6, 9e6, 9e6], projection: 'orthographic', zoom: 1 }],
  ['flat, at the least zoom', { position: [0, 500, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 0.0001 }],
]

/** Makes a saved view at `at` the start view of the diagram on the stage, as an operation or a file leaves one there. */
const layStartView = (page: Page, at: Pose) =>
  page.evaluate((pose) => {
    const store = window.__arch3d.useDoc.getState()
    store.setStartView(store.saveView('Opens here', pose))
  }, at)

for (const [what, far] of SHOWS_NOTHING) {
  test(`a start view inside a shape that would show nothing of its diagram (${what}) is passed over at a person’s press: the diagram is framed whole, on a stage as flat as it was`, async ({ page }) => {
    const errors = await openApp(page)
    const shape = await shapeWithADiagramInside(page)
    await viewAtRest(page)
    await goInside(page, shape)
    const framed = await pose(page)
    await layStartView(page, far)
    await goBackUp(page)

    await goInside(page, shape)
    expect(await viewMode(page)).toBe('2d')
    expect(samePicture(await pose(page), framed), 'the diagram is framed whole').toBe(true)
    // Nothing is written: the saved view stands as it was laid and still carries the mark.
    expect(await startPose(page)).toEqual(far)
    expect(errors).toEqual([])
  })
}

test('going back up after a start view inside turned a flat stage to 3D puts the top back flat, at the zoom and the place where the person left it', async ({ page }) => {
  const errors = await openApp(page)
  const shape = await shapeWithADiagramInside(page)
  await viewAtRest(page)

  // Inside, turned to 3D and kept as the start view there; back at the top the person turns the stage flat themselves.
  await goInside(page, shape)
  await page.keyboard.press('3')
  await viewAtRest(page)
  await setThisViewAsTheStartView(page)
  await goBackUp(page)
  await page.keyboard.press('2')
  await viewAtRest(page)

  // The person comes nearer at the top, off the middle of the stage, and goes inside by their own press.
  const centre = await stageCentre(page)
  await page.mouse.move(centre.x - 180, centre.y - 60)
  await page.mouse.wheel(0, -360)
  await viewAtRest(page)
  const left = await pose(page)
  await goInside(page, shape)
  expect(await viewMode(page)).toBe('3d')

  // Back up by the command's own key: flat again, where they stood.
  await goBackUp(page)
  expect(await viewMode(page)).toBe('2d')
  expect(samePicture(await pose(page), left), 'the top stands where the person left it').toBe(true)
  expect(errors).toEqual([])
})
