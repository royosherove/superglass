import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { RESET } from '../src/ui/settings/words.ts'
import { nodeCount, openApp, openSettingsHeading, shapeOnPage } from './helpers.ts'

/**
 * The pointer's gestures: a right drag from an empty place of the canvas turns the diagram in the 3D view,
 * with a mouse as with a trackpad; a left drag from an empty place pans it; and Cmd or Ctrl with a left
 * drag draws the box that selects. By a real
 * pointer on the reference drawing at 1280 x 720. The table is src/pointer/gestures.ts.
 *
 * Every drag begins from the opening pose and the pose is read 600 ms after the button comes up. "Turns": the
 * target holds within 1 and the direction to the camera changes by more than 0.05. "The same pose": target and
 * position within 1, the direction within 0.01.
 */
test.use({ viewport: { width: 1280, height: 720 } })

const REFERENCE = 'sample=agent-platform-2027&mode=3d'
/** Outside every sheet. */
const BARE = { x: 396, y: 624 }
/** On a sheet's face, with no shape under it. */
const SHEET = { x: 570, y: 506 }
/** On the shape "Task board". */
const SHAPE = { x: 494, y: 328 }
/** On the view cube, at the stage's top right. */
const CUBE = { x: 915, y: 168 }
const BY = { x: 140, y: 60 }

interface Pose {
  position: number[]
  target: number[]
}

/** A quarter of `BY`: made in steps of 2 px it is the first 19 of that way's 76 steps, each the very same move. */
const QUARTER_BY = { x: 35, y: 15 }

/**
 * Where the RIGHT drag from the bare place left the camera when the right drag still panned: 140 px
 * right and 60 px down in one jump, and a quarter of
 * that way in steps of 2 px (both read on the last build before
 * the pointer's gestures; the jump read there again is the same pose). The left drag on an empty place must end
 * there now. The whole way in steps of 2 px was held here once (it ended at the position 2307.48,
 * 4763.68, 4963.47 and the target -412.82, 1442.81, 1078.49, on both builds): 76 moves, each of which waits for
 * a frame, took the test past its time where the screen is drawn in software.
 *
 * READ AGAIN ON 5 DECEMBER, with the row of the diagrams' tabs under the top bar: the stage is 30 px lower, the
 * drawing opens a little smaller on it, and the same two drags from the same place end at other poses. Until
 * that row came the left drag ended at the poses read on those two builds (the jump at 2296.96, 4767.53, 4967.55
 * looking at -423.34, 1446.66, 1082.56; the steps at 2906.95, 4544.49, 4731.08 looking at 186.65, 1223.62,
 * 846.09), and the row changed nothing of the pan: the poses held from here on are where that drag ends on the
 * stage as it is now.
 */
const MAINS_RIGHT_DRAG = {
  jump: { by: BY, position: [2280.09, 4833.45, 5037.88], target: [-479.27, 1464.89, 1097.1] },
  steps: { by: QUARTER_BY, position: [2930.63, 4595.59, 4785.69], target: [171.27, 1227.03, 844.91] },
}

const pose = (page: Page) => page.evaluate(() => window.__app.bridge.camera.getPose() as Pose)
const selected = (page: Page) => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds as string[])
const drawing = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))
const gesture = (page: Page) => page.evaluate(() => window.__app.useUI.getState().gesture as string | null)
const hint = (page: Page) => page.locator('.chrome-status__hint').innerText()
const menuRows = (page: Page) => page.locator('[role="menu"] [role="menuitem"]')
const boxDrawn = (page: Page) => page.evaluate(() => window.__app.useUI.getState().gesture === 'marquee')

const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]))

function direction(p: Pose): number[] {
  const d = p.position.map((v, i) => v - p.target[i])
  const length = Math.hypot(...d)
  return d.map((v) => v / length)
}

function expectTurned(before: Pose, after: Pose): void {
  expect(apart(before.target, after.target), 'the target holds').toBeLessThan(1)
  expect(apart(direction(before), direction(after)), 'the direction to the camera turns').toBeGreaterThan(0.05)
}

function expectPanned(before: Pose, after: Pose): void {
  expect(apart(before.target, after.target), 'the target moves').toBeGreaterThan(20)
  expect(apart(direction(before), direction(after)), 'the direction to the camera holds').toBeLessThan(0.01)
}

function expectSamePose(a: Pose, b: Pose): void {
  expect(apart(a.target, b.target), 'the target').toBeLessThan(1)
  expect(apart(a.position, b.position), 'the position').toBeLessThan(1)
  expect(apart(direction(a), direction(b)), 'the direction').toBeLessThan(0.01)
}

/**
 * How a drag is made. `jump`: in one move of the mouse. `steps`: in steps of 2 px, as a hand makes it.
 * `strides`: as a hand makes it, in few moves: a first move of 2 px, inside a click's travel, so the drag begins
 * at a later move as a hand's does, and the rest of the way in `STRIDES` moves.
 *
 * Every move waits for a frame, and a frame drawn in software takes up to half a second on a busy machine: a test
 * says `steps` only where the pose a drag in steps reaches is what it holds, and keeps that drag short.
 */
type Made = 'jump' | 'steps' | 'strides'

const STRIDES = 3

/** Where the pointer stands after each move of a drag, as parts of its way: `[part, of]`. */
function movesOf(made: Made, length: number): Array<[part: number, of: number]> {
  if (made === 'jump') return [[1, 1]]
  const count = made === 'steps' ? Math.round(length / 2) : STRIDES
  const even = Array.from({ length: count }, (_, n): [number, number] => [n + 1, count])
  return made === 'steps' ? even : [[2, length], ...even]
}

interface Drag {
  button?: 'left' | 'right' | 'middle'
  keys?: string[]
  made?: Made
  by?: { x: number; y: number }
  /** Asked while the button is still down. */
  held?: () => Promise<void>
}

/** One drag by the real pointer. Answers the pose 600 ms after the button came up. */
async function dragFrom(page: Page, from: { x: number; y: number }, { button = 'left', keys = [], made = 'strides', by = BY, held }: Drag = {}): Promise<Pose> {
  await page.mouse.move(from.x, from.y)
  for (const key of keys) await page.keyboard.down(key)
  await page.mouse.down({ button })
  for (const [part, of] of movesOf(made, Math.hypot(by.x, by.y))) await page.mouse.move(from.x + (by.x * part) / of, from.y + (by.y * part) / of)
  await held?.()
  await page.mouse.up({ button })
  for (const key of keys) await page.keyboard.up(key)
  await page.waitForTimeout(600)
  return pose(page)
}

/** Opens the reference in 3D and answers its opening pose, once the camera rests. */
async function openReference(page: Page, query = REFERENCE): Promise<Pose> {
  await openApp(page, query)
  let last = await pose(page)
  await expect
    .poll(async () => {
      const now = await pose(page)
      const still = apart(now.position, last.position) < 0.01
      last = now
      return still
    })
    .toBe(true)
  return last
}

async function backTo(page: Page, home: Pose): Promise<void> {
  await page.evaluate((to) => window.__app.bridge.camera.setPose(to, { animate: false }), home)
  await page.waitForTimeout(300)
}

test('in 3D a right drag turns the diagram wherever it begins, with the closed hand, and opens no menu', async ({ page }) => {
  const home = await openReference(page)
  for (const from of [BARE, SHEET, SHAPE]) {
    await backTo(page, home)
    const after = await dragFrom(page, from, {
      button: 'right',
      held: async () => {
        expect(await gesture(page)).toBe('orbit')
        await expect(page.getByTestId('stage')).toHaveCSS('cursor', 'grabbing')
      },
    })
    expectTurned(home, after)
    await expect(menuRows(page)).toHaveCount(0)
    expect(await selected(page)).toEqual([])
  }
})

test('in 3D a left drag on an empty place pans to the pose main’s right drag reached, in one jump and in steps of 2 px', async ({ page }) => {
  const home = await openReference(page)
  const before = await drawing(page)
  for (const made of ['jump', 'steps'] as const) {
    await backTo(page, home)
    const after = await dragFrom(page, BARE, {
      made,
      by: MAINS_RIGHT_DRAG[made].by,
      held: async () => {
        expect(await boxDrawn(page), 'no box is drawn').toBe(false)
        expect(await gesture(page)).toBe('pan')
      },
    })
    expectPanned(home, after)
    expectSamePose(after, MAINS_RIGHT_DRAG[made])
  }
  await backTo(page, home)
  expectPanned(home, await dragFrom(page, SHEET, { made: 'jump' }))
  expect(await drawing(page), 'the drawing is as it was').toBe(before)
})

test('a left drag keeps what was selected; a left click on an empty place clears it', async ({ page }) => {
  await openReference(page)
  await page.mouse.click(SHAPE.x, SHAPE.y)
  const picked = await selected(page)
  expect(picked).toHaveLength(1)
  await dragFrom(page, BARE)
  expect(await selected(page)).toEqual(picked)
  await page.mouse.click(BARE.x, BARE.y)
  expect(await selected(page)).toEqual([])
})

test('Ctrl + left drag from an empty place selects with a box and the camera stands still; with Shift it adds; Shift alone pans', async ({ page }) => {
  const home = await openReference(page)
  // Shift alone no longer begins the adding box: it pans, and what is selected stays.
  await page.mouse.click(SHAPE.x, SHAPE.y)
  const one = await selected(page)
  expect(one).toHaveLength(1)
  expectPanned(home, await dragFrom(page, BARE, { keys: ['Shift'], held: async () => expect(await boxDrawn(page)).toBe(false) }))
  expect(await selected(page)).toEqual(one)
  await page.keyboard.press('Escape')
  await backTo(page, home)

  const boxed = await dragFrom(page, BARE, { keys: ['ControlOrMeta'], by: { x: 300, y: -200 }, held: async () => expect(await boxDrawn(page)).toBe(true) })
  expectSamePose(boxed, home)
  const first = await selected(page)
  expect(first.length).toBeGreaterThan(0)

  const more = await dragFrom(page, BARE, { keys: ['ControlOrMeta', 'Shift'], by: { x: 500, y: -330 } })
  expectSamePose(more, home)
  const both = await selected(page)
  expect(both.length).toBeGreaterThan(first.length)
  expect(both).toEqual(expect.arrayContaining(first))
})

test('the press decides: Ctrl pressed in the middle of a pan draws no box, and let go in the middle of a box the box goes on', async ({ page }) => {
  const home = await openReference(page)
  await page.mouse.move(BARE.x, BARE.y)
  await page.mouse.down()
  await page.mouse.move(BARE.x + 40, BARE.y + 20, { steps: 2 })
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.move(BARE.x + 140, BARE.y + 60, { steps: 3 })
  expect(await boxDrawn(page)).toBe(false)
  await page.mouse.up()
  await page.keyboard.up('ControlOrMeta')
  await page.waitForTimeout(600)
  expectPanned(home, await pose(page))

  await backTo(page, home)
  await page.mouse.move(BARE.x, BARE.y)
  await page.keyboard.down('ControlOrMeta')
  await page.mouse.down()
  await page.mouse.move(BARE.x + 100, BARE.y - 60, { steps: 2 })
  await page.keyboard.up('ControlOrMeta')
  await page.mouse.move(BARE.x + 300, BARE.y - 200, { steps: 3 })
  expect(await boxDrawn(page)).toBe(true)
  await page.mouse.up()
  expect((await selected(page)).length).toBeGreaterThan(0)
  expectSamePose(await pose(page), home)
})

test('a right drag begun on the view cube turns the diagram too, and a right click there still opens the canvas’s menu', async ({ page }) => {
  const home = await openReference(page)
  const after = await dragFrom(page, CUBE, { button: 'right', held: async () => expect(await gesture(page)).toBe('orbit') })
  expectTurned(home, after)
  await expect(menuRows(page)).toHaveCount(0)

  await backTo(page, home)
  await page.mouse.click(CUBE.x, CUBE.y, { button: 'right' })
  await expect(page.getByRole('menuitem', { name: /^Paste/ })).toBeVisible()
  expectSamePose(await pose(page), home)
})

test('a right click that travels no more than 4 px opens the menu and moves nothing; 5 px opens none', async ({ page }) => {
  const home = await openReference(page)
  for (const travel of [0, 3, 4]) {
    await page.mouse.move(BARE.x, BARE.y)
    await page.mouse.down({ button: 'right' })
    if (travel > 0) await page.mouse.move(BARE.x + travel, BARE.y)
    await expect(menuRows(page), 'no menu before the button comes up').toHaveCount(0)
    await page.mouse.up({ button: 'right' })
    await expect(menuRows(page).first(), `after ${travel} px`).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /^Paste/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(menuRows(page)).toHaveCount(0)
  }
  expectSamePose(await pose(page), home)

  await page.mouse.move(BARE.x, BARE.y)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(BARE.x + 5, BARE.y)
  await page.mouse.up({ button: 'right' })
  await page.waitForTimeout(500)
  await expect(menuRows(page)).toHaveCount(0)

  // On a shape the menu is the shape's (the 5 px of right drag turned the view a little: back first).
  await backTo(page, home)
  await page.mouse.click(SHAPE.x, SHAPE.y, { button: 'right' })
  await expect(menuRows(page).first()).toBeVisible()
  expect(await selected(page)).toHaveLength(1)
})

test('a double click on an empty place still drops a box; two pans begun at one place in quick succession drop none', async ({ page }) => {
  const home = await openReference(page)
  const before = await nodeCount(page)
  // The second press as a browser reports the second of two at one place: with a click count of two.
  for (const clickCount of [1, 2]) {
    await page.mouse.move(BARE.x, BARE.y)
    await page.mouse.down({ clickCount })
    await page.mouse.move(BARE.x + 80, BARE.y + 30, { steps: 8 })
    await page.mouse.up({ clickCount })
  }
  await page.waitForTimeout(400)
  expect(await nodeCount(page)).toBe(before)

  await backTo(page, home)
  await page.mouse.dblclick(SHEET.x, SHEET.y)
  await expect.poll(() => nodeCount(page)).toBe(before + 1)
})

test('a left drag on a shape moves the shape and not the view', async ({ page }) => {
  const home = await openReference(page)
  const before = await drawing(page)
  const after = await dragFrom(page, SHAPE, { by: { x: 60, y: 20 } })
  expectSamePose(after, home)
  expect(await drawing(page)).not.toBe(before)
})

test('every old way still works in 3D: Alt + drag, the middle button and Shift + right drag turn; the Hand tool pans', async ({ page }) => {
  const home = await openReference(page)
  const turns: Drag[] = [{ keys: ['Alt'] }, { button: 'middle' }, { button: 'right', keys: ['Shift'] }]
  for (const way of turns) {
    await backTo(page, home)
    expectTurned(home, await dragFrom(page, BARE, way))
  }
  await page.keyboard.press('h')
  await backTo(page, home)
  expectPanned(home, await dragFrom(page, SHAPE))
})

test('in the flat view a left drag on an empty place pans, a right drag pans too, and Ctrl + drag draws the box', async ({ page }) => {
  await openReference(page, 'sample=agent-platform-2027&mode=2d')
  const empty = { x: 640, y: 680 }
  for (const button of ['left', 'right'] as const) {
    const before = await pose(page)
    const after = await dragFrom(page, empty, { button, by: { x: 100, y: -40 } })
    expect(apart(before.target, after.target), `${button} drag`).toBeGreaterThan(20)
    expect(apart(direction(before), direction(after)), 'nothing turns in the flat view').toBeLessThan(0.001)
  }
  const still = await pose(page)
  const boxed = await dragFrom(page, empty, { keys: ['ControlOrMeta'], by: { x: -300, y: -300 }, held: async () => expect(await boxDrawn(page)).toBe(true) })
  expectSamePose(boxed, still)
  expect((await selected(page)).length).toBeGreaterThan(0)
})

test('the status bar says the new ways: at rest in Basic, and during a pan and a turn in AI factory', async ({ page }) => {
  await openReference(page, `app=basic&${REFERENCE}`)
  expect(await hint(page)).toBe('Drag on empty space to pan, right-drag to orbit, scroll to zoom.')
  await page.keyboard.press('2')
  await expect(page.locator('.chrome-status__hint')).toHaveText('Ctrl-drag on empty space to select several. Double-click to add a box.')

  await openReference(page)
  await dragFrom(page, BARE, { held: async () => expect(await hint(page)).toBe('Drag to pan the view. Ctrl-drag on empty space selects with a box.') })
  await dragFrom(page, BARE, { button: 'right', held: async () => expect(await hint(page)).toBe('Drag to orbit around the diagram. Drag on empty space pans.') })
})

test.describe('an arrangement kept in this browser under superglass.pointer is honoured', () => {
  const KEPT = [
    { table: { pan: 'drag', orbit: 'rightDrag', box: 'modDrag' }, plain: 'pan', withCtrl: 'box', right: 'orbit' },
    { table: { pan: 'modDrag', orbit: 'rightDrag', box: 'drag' }, plain: 'box', withCtrl: 'pan', right: 'orbit' },
    { table: { pan: 'rightDrag', orbit: 'drag', box: 'modDrag' }, plain: 'orbit', withCtrl: 'box', right: 'pan' },
    { table: { pan: 'rightDrag', orbit: 'modDrag', box: 'drag' }, plain: 'box', withCtrl: 'orbit', right: 'pan' },
  ] as const

  async function expectDoes(page: Page, home: Pose, way: Drag, does: 'pan' | 'orbit' | 'box'): Promise<void> {
    await backTo(page, home)
    await page.keyboard.press('Escape')
    const after = await dragFrom(page, BARE, { by: { x: 300, y: -200 }, ...way, held: async () => expect(await boxDrawn(page)).toBe(does === 'box') })
    if (does === 'pan') expectPanned(home, after)
    else if (does === 'orbit') expectTurned(home, after)
    else {
      expectSamePose(after, home)
      expect((await selected(page)).length).toBeGreaterThan(0)
    }
  }

  for (const { table, plain, withCtrl, right } of KEPT) {
    test(`${JSON.stringify(table)}: a plain drag is the ${plain}, Ctrl + drag the ${withCtrl}, a right drag the ${right}`, async ({ page }) => {
      await page.addInitScript((kept) => localStorage.setItem('superglass.pointer', kept), JSON.stringify(table))
      const home = await openReference(page)
      await expectDoes(page, home, {}, plain)
      await expectDoes(page, home, { keys: ['ControlOrMeta'] }, withCtrl)
      await expectDoes(page, home, { button: 'right' }, right)
    })
  }

  test('where the box is kept on the plain drag, the bar names no gesture for the pan while the view pans', async ({ page }) => {
    await page.addInitScript((kept) => localStorage.setItem('superglass.pointer', kept), JSON.stringify(KEPT[1].table))
    await openReference(page)
    await dragFrom(page, BARE, {
      keys: ['ControlOrMeta'],
      held: async () => expect(await hint(page)).toBe('Panning the view. Drag on empty space selects with a box.'),
    })
  })

  test('what is kept there and is no arrangement is the defaults whole, and nothing of the page’s API reads or sets the table', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('superglass.pointer', '{"pan":"drag","orbit":"drag","box":"rightDrag"}'))
    const home = await openReference(page)
    await expectDoes(page, home, {}, 'pan')
    await expectDoes(page, home, { button: 'right' }, 'orbit')
    expect(await page.evaluate(() => window.__app.bridge.camera.leftDragMoves?.('pan') ?? null), 'the hand-over answers nothing').toBeNull()
    await page.mouse.click(BARE.x, BARE.y)
  })
})

test.describe('while presenting', () => {
  /** Presents by a real click on the top bar's button and waits for the stage that is laid out anew to rest. */
  async function present(page: Page, query: string): Promise<void> {
    await openReference(page, query)
    await page.locator('.chrome-top button[data-command="factory.present"]').click()
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    await page.waitForTimeout(1500)
  }

  /**
   * Places on the canvas where the page's own hover names a shape, each on another shape, found with the pointer
   * as the stage stands NOW: presenting lays the stage out anew, and a point that was on a shape before is not.
   * The pointer goes to where the page draws the middle of each shape, and the hover says what lies there (a shape
   * of a layer above is drawn elsewhere, and another shape may stand in front).
   */
  async function shapesUnderThePointer(page: Page, most: number): Promise<Array<{ x: number; y: number; id: string }>> {
    const found: Array<{ x: number; y: number; id: string }> = []
    for (const shape of await page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes))) {
      if (found.length === most) break
      const { x, y } = await shapeOnPage(page, shape)
      // Clear of the window's bars and cards, with room for the drag.
      if (x < 250 || x >= 1000 || y < 150 || y >= 600) continue
      await page.mouse.move(x, y)
      await page.waitForTimeout(25)
      const id = await page.evaluate(
        ([px, py]) => (document.elementFromPoint(px, py) instanceof HTMLCanvasElement ? (window.__app.useUI.getState().hoveredNodeId as string | null) : null),
        [x, y],
      )
      if (id && !found.some((other) => other.id === id)) found.push({ x, y, id })
    }
    return found
  }

  const hovered = (page: Page) => page.evaluate(() => window.__app.useUI.getState().hoveredNodeId as string | null)
  /** Which slide the page says it shows ("2 of 12"), or nothing before the first. */
  const slide = (page: Page) => page.evaluate(() => (document.body.innerText.match(/\b\d+ of \d+\b/) ?? [''])[0])

  for (const [app, query] of [
    ['the AI factory', REFERENCE],
    ['Basic', 'app=basic&sample=ticket-to-pull-request&mode=3d'],
  ]) {
    test(`in ${app} a left drag begun ON A SHAPE pans, in steps and in one jump, and changes nothing; a click on it does nothing and a right click is the next slide`, async ({ page }) => {
      // Four drags by a real pointer over a stage that draws every frame anew: three times the usual time when the machine is busy.
      test.slow()
      await present(page, query)
      const before = await drawing(page)
      const home = await pose(page)
      const atFirst = await slide(page)
      const shapes = await shapesUnderThePointer(page, 2)
      expect(shapes, 'two shapes lie under the pointer somewhere on the stage').toHaveLength(2)
      for (const shape of shapes) {
        for (const made of ['strides', 'jump'] as const) {
          await backTo(page, home)
          await page.mouse.move(shape.x - 3, shape.y)
          await page.mouse.move(shape.x, shape.y)
          await expect.poll(() => hovered(page), 'the press goes down on the shape').toBe(shape.id)
          expectPanned(home, await dragFrom(page, shape, { made, held: async () => expect(await gesture(page)).toBe('pan') }))
          expect(await selected(page)).toEqual([])
        }
      }
      await backTo(page, home)
      await page.mouse.click(shapes[0].x, shapes[0].y)
      await page.waitForTimeout(600)
      expectSamePose(home, await pose(page))
      expect(await selected(page)).toEqual([])
      expectTurned(home, await dragFrom(page, shapes[0], { button: 'right' }))
      expect(await drawing(page), 'the drawing is as it was').toBe(before)
      expect(await slide(page), 'neither the drags nor the click turned a slide').toBe(atFirst)
      await page.mouse.click(shapes[0].x, shapes[0].y, { button: 'right' })
      await expect.poll(() => slide(page), 'a right click on the shape is the next slide').not.toBe(atFirst)
      await expect(menuRows(page)).toHaveCount(0)
      expect(await page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    })
  }

  test('a left drag from a bare place pans and changes nothing; a right drag turns', async ({ page }) => {
    await present(page, REFERENCE)
    const before = await drawing(page)
    const stood = await pose(page)
    expectPanned(stood, await dragFrom(page, BARE, { made: 'jump' }))
    expect(await selected(page)).toEqual([])
    const panned = await pose(page)
    const after = await dragFrom(page, BARE, { button: 'right' })
    expect(apart(direction(panned), direction(after)), 'the right drag turns').toBeGreaterThan(0.05)
    expect(await drawing(page), 'the drawing is as it was').toBe(before)
    expect(await page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
  })
})

test.describe('a Mac, as far as it can be told here (the page is told it is one before it loads)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }))
  })

  test('the words say Cmd, Cmd + drag draws the box, and Ctrl + press is a right press: dragged it turns, let go in place it opens the menu once', async ({ page }) => {
    const home = await openReference(page, `app=basic&${REFERENCE}`)
    await dragFrom(page, BARE, { held: async () => expect(await hint(page)).toBe('Drag to pan the view. Cmd-drag on empty space selects with a box.') })

    await backTo(page, home)
    const boxed = await dragFrom(page, BARE, { keys: ['Meta'], by: { x: 300, y: -200 }, held: async () => expect(await boxDrawn(page)).toBe(true) })
    expectSamePose(boxed, home)
    await page.keyboard.press('Escape')

    const turned = await dragFrom(page, BARE, { keys: ['Control'] })
    expectTurned(home, turned)
    await expect(menuRows(page)).toHaveCount(0)

    await page.mouse.move(BARE.x, BARE.y)
    await page.keyboard.down('Control')
    await page.mouse.down()
    await expect(menuRows(page), 'no menu before the button comes up').toHaveCount(0)
    await page.mouse.up()
    await page.keyboard.up('Control')
    await expect(page.getByRole('menuitem', { name: /^Paste/ })).toBeVisible()
    await expect(page.locator('[role="menu"]')).toHaveCount(1)
  })
})

/*
 * The dialog "Settings" (opened by Cmd+comma: every gesture of the pointer can be set there, and one button
 * puts them all back as they were), and a
 * locked shape, which is ground to a drag and a shape to a tap.
 */
test.describe('Settings: which gesture pans, rotates and selects with a box', () => {
  const dialog = (page: Page) => page.getByRole('dialog', { name: 'Settings' })
  const rows = (page: Page) =>
    page.evaluate(() => [...document.querySelectorAll('.settings__row')].map((row) => `${row.querySelector('.k-field__label')?.textContent}: ${row.querySelector('.k-select__value')?.textContent}`))
  const keptTable = (page: Page) => page.evaluate(() => localStorage.getItem('superglass.pointer'))
  /** The heading of the part, which is the line that shows and hides its rows. */
  const MOUSE = 'Mouse and track pad'
  const mouseLine = (page: Page) => dialog(page).getByRole('button', { name: MOUSE, exact: true })
  const DEFAULTS = ['Pan the view: Left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Ctrl + left-drag on empty space']
  const BOX_ON_DRAG = ['Pan the view: Ctrl + left-drag on empty space', 'Rotate the 3D view: Right-drag', 'Select with a box: Left-drag on empty space']

  /** Gives a row a gesture by the keyboard: the row's list, the choice by the words it is offered with. */
  async function give(page: Page, row: string, offered: string): Promise<void> {
    await page.getByRole('combobox', { name: row }).press('Enter')
    await page.getByRole('option', { name: offered, exact: true }).click()
  }

  /** Hears Ctrl+, after the app has, and answers whether the browser was kept from it at each press. */
  async function watchComma(page: Page): Promise<() => Promise<boolean[]>> {
    await page.evaluate(() => {
      const heard: boolean[] = []
      ;(window as unknown as { commaHeard: boolean[] }).commaHeard = heard
      window.addEventListener('keydown', (e) => e.key === ',' && heard.push(e.defaultPrevented))
    })
    return () => page.evaluate(() => (window as unknown as { commaHeard: boolean[] }).commaHeard)
  }

  test('Ctrl+, opens it with the rows of the mouse behind their heading; the box takes the plain left drag and one line names what moved; the stage, the sheet and the bar follow; kept after a reload; "Reset this tab to defaults" brings the three back', async ({ page }) => {
    // `openApp` keeps the start and end flags and the marker off the stage and a shape's card beside its shape, which
    // are not their defaults, and this case holds what the foot shows with every part at its defaults: it keeps each
    // of those parts' own default first.
    await page.addInitScript(() => {
      window.localStorage.setItem('superglass.startEnd', '{"shown":"always"}')
      window.localStorage.setItem('superglass.marker', '{"shown":"always"}')
      window.localStorage.setItem('superglass.cardAppears', '{"appears":"corner"}')
    })
    const home = await openReference(page)
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toBeVisible()
    await expect(dialog(page).getByRole('heading', { name: MOUSE })).toBeVisible()
    expect(await rows(page)).toEqual(DEFAULTS)
    await expect(dialog(page).getByRole('button', { name: RESET })).toHaveAttribute('aria-disabled', 'true')
    await expect(dialog(page).locator('.settings__defaults')).toHaveText('')
    // A plain opening shows the part closed: its rows and what never changes come by one press on its heading.
    await expect(mouseLine(page)).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('combobox', { name: 'Select with a box' })).toBeHidden()
    await expect(dialog(page).getByText('A pinch zooms.', { exact: true })).toBeHidden()
    await openSettingsHeading(page, MOUSE)
    await expect(dialog(page).getByText('A pinch zooms.', { exact: true })).toBeVisible()
    await expect(dialog(page).getByText('On a track pad, the right button is a press with two fingers, or Ctrl + press on a Mac.')).toBeVisible()

    await page.getByRole('combobox', { name: 'Select with a box' }).press('Enter')
    await expect(page.getByRole('option')).toHaveText(['Left-drag on empty space (now: Pan the view)', 'Ctrl + left-drag on empty space'])
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    expect(await rows(page)).toEqual(BOX_ON_DRAG)
    await expect(dialog(page).getByRole('status').filter({ hasText: 'now has' })).toHaveText('“Pan the view” now has Ctrl + left-drag on empty space.')
    await page.keyboard.press('Escape')
    await expect(dialog(page)).toHaveCount(0)

    const boxed = await dragFrom(page, BARE, { by: { x: 300, y: -200 }, held: async () => expect(await boxDrawn(page)).toBe(true) })
    expectSamePose(boxed, home)
    await page.keyboard.press('Escape')
    const panned = await dragFrom(page, BARE, {
      keys: ['ControlOrMeta'],
      held: async () => expect(await hint(page)).toBe('Panning the view. Drag on empty space selects with a box.'),
    })
    expectPanned(home, panned)

    await page.keyboard.press('Shift+/')
    await page.getByRole('textbox', { name: 'Filter shortcuts' }).fill('pans the view')
    await expect(page.locator('.cheatsheet__row--pointer .cheatsheet__input').first()).toHaveText('Ctrl-drag on empty space')
    await page.keyboard.press('Escape')

    await page.reload()
    const again = await openReference(page)
    await page.keyboard.press('ControlOrMeta+,')
    expect(await rows(page)).toEqual(BOX_ON_DRAG)
    await dialog(page).getByRole('button', { name: RESET }).press('Enter')
    expect(await rows(page)).toEqual(DEFAULTS)
    await expect(dialog(page).getByText('The defaults are back.')).toBeVisible()
    expect(await keptTable(page)).toBeNull()
    await dialog(page).getByRole('button', { name: 'Done' }).press('Enter')
    await expect(dialog(page)).toHaveCount(0)
    expectPanned(again, await dragFrom(page, BARE))
    await backTo(page, again)
    expectTurned(again, await dragFrom(page, BARE, { button: 'right' }))
  })

  test('the first right drag after a change in the dialog, made in one jump, does what the table says now; the drawing and the saved file carry no trace of it', async ({ page }) => {
    const home = await openReference(page)
    const before = await drawing(page)
    await page.keyboard.press('ControlOrMeta+,')
    await openSettingsHeading(page, MOUSE)
    await give(page, 'Pan the view', 'Right-drag (now: Rotate the 3D view)')
    await expect(dialog(page).getByRole('status').filter({ hasText: 'now has' })).toHaveText('“Rotate the 3D view” now has Left-drag on empty space.')
    await page.keyboard.press('Escape')
    expectPanned(home, await dragFrom(page, BARE, { button: 'right', made: 'jump' }))
    await backTo(page, home)
    expectTurned(home, await dragFrom(page, BARE, { made: 'jump' }))

    expect(await keptTable(page)).toBe('{"pan":"rightDrag","orbit":"drag","box":"modDrag"}')
    expect(await drawing(page)).toBe(before)
    const saved = await page.evaluate(async () => (await window.__app.exportApi.exportDiagram('json', {})).blob.text())
    expect(Object.keys(JSON.parse(saved).nodes), 'what is read is the saved file: every shape of the drawing is in it').toHaveLength(await nodeCount(page))
    expect(saved).not.toMatch(/rightDrag|modDrag/)
    expect(saved).not.toContain(`${TECH.browserPrefix.written}pointer`)
  })

  test('the chord is the app’s wherever it is pressed: on the stage, in a name being typed, over the shortcuts sheet; pressed again it closes; under another dialog and while presenting nothing opens', async ({ page }) => {
    await openReference(page)
    const heard = await watchComma(page)

    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toHaveCount(0)

    await page.mouse.click(SHAPE.x, SHAPE.y)
    await page.keyboard.press('Shift+Enter')
    await expect(page.locator('textarea:focus')).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    await page.keyboard.press('Shift+/')
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toBeVisible()
    await page.keyboard.press('Escape')

    await page.keyboard.press('ControlOrMeta+e')
    await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+,')
    await expect(page.getByRole('dialog', { name: 'Export' })).toBeVisible()
    await expect(dialog(page)).toHaveCount(0)
    await page.keyboard.press('Escape')

    await page.evaluate(() => window.__app.runCommand('factory.present'))
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting)).toBe(true)
    await page.keyboard.press('ControlOrMeta+,')
    await expect(dialog(page)).toHaveCount(0)

    expect(await heard(), 'the browser was kept from every press').toEqual([true, true, true, true, true, true, true])
  })

  for (const app of ['factory', 'basic'] as const) {
    test(`in ${app}: File’s last row, the list of commands and the button on the shortcuts sheet each open it`, async ({ page }) => {
      await openReference(page, `app=${app}&${REFERENCE}`)

      await page.locator('[data-menu="file"]').click()
      await expect(menuRows(page).last()).toContainText('Settings…')
      await page.keyboard.press('End')
      await page.keyboard.press('Enter')
      await expect(dialog(page)).toBeVisible()
      await page.keyboard.press('Escape')

      await page.keyboard.press('/')
      await page.keyboard.type('preferences')
      await page.keyboard.press('Enter')
      await expect(dialog(page)).toBeVisible()
      await page.keyboard.press('Escape')

      await page.keyboard.press('Shift+/')
      await page.getByRole('button', { name: /^Change these in Settings/ }).click()
      await expect(dialog(page)).toBeVisible()
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toHaveCount(0)
      // The button asks for the mouse: its part is open with the keyboard on its heading, and its rows show.
      await expect(mouseLine(page)).toBeFocused()
      await expect(mouseLine(page)).toHaveAttribute('aria-expanded', 'true')
      await expect(page.getByRole('combobox', { name: 'Pan the view' })).toBeVisible()
    })
  }
})

test('a shape that is itself locked is ground to a drag and a shape to a tap: a left drag from it pans and moves nothing, a tap selects it', async ({ page }) => {
  const home = await openReference(page)
  const id = await page.evaluate(() => {
    const doc = window.__app.useDoc.getState()
    const shape = (Object.values(doc.doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === 'Task board')!
    doc.updateNode(shape.id, { locked: true })
    return shape.id
  })
  const before = await drawing(page)

  const panned = await dragFrom(page, SHAPE, { held: async () => expect(await boxDrawn(page)).toBe(false) })
  expectPanned(home, panned)
  expect(await drawing(page), 'nothing in the drawing moved').toBe(before)
  expect(await selected(page)).toEqual([])

  await backTo(page, home)
  await page.mouse.click(SHAPE.x, SHAPE.y)
  expect(await selected(page)).toEqual([id])
  expect(await drawing(page), 'the tap added nothing: no dot of a neighbour the view carried by took it').toBe(before)

  await page.keyboard.press('Escape')
  expectTurned(home, await dragFrom(page, SHAPE, { button: 'right' }))
})
