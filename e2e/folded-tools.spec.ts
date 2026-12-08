import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { NO_ROOM_BEGINS, at, holds, lieOn, outsideTheStage } from '../src/stageRoom/tries/judge.ts'
import type { Cell } from '../src/stageRoom/tries/axes.ts'
import type { Box, Room, Shape } from '../src/stageRoom/tries/room.ts'
import { nodeCount } from './helpers.ts'
import { arrange, open, settled, toPhase } from './stage-room/bring.ts'
import { readRoom } from './stage-room/read.ts'

/*
 * THE TOOLS OF A SELECTION FOLDED TO ONE BUTTON, by a real pointer and real
 * keys, the marker of a selection on: where the stage has no place for the tools at any of their sizes they
 * stand folded to one button that opens the selection's own menu, on nothing; the sentence of no room is nowhere
 * on the page while the button stands. The view "Phases" in 3D with its dock open is where a review of that view
 * met it, at 1280 x 720; since the phases are ONE window with no pin's room under it, it is met at 1280 x 600 (`LOW`),
 * where the view keeps no room and the window lies over the drawing's top. The boxes are read by the table of tries' one reader
 * (e2e/stage-room/read.ts); what stands in a drawing is read as each drawing begins, never after a wait.
 */

const DRAWING = 'ticket-in-three-phases'
const IN_3D: Partial<Cell> = { window: '1280 x 720', 'flat or 3D': '3D', view: 'Phases' }
const FLAT: Partial<Cell> = { ...IN_3D, 'flat or 3D': 'flat' }
/**
 * The window that brings the fold since the phases are ONE window: at
 * 1280 x 720 the tools have their place in 3D, the card's column being free and no pin's room kept under the window.
 * With the stage 120 px lower (this window, or the dock dragged that much taller) the
 * drawing would stand at 8 per cent with the view's room kept, under the view's floor of 20
 * (src/ui/factory/phases/roomFloor.ts): the view keeps none, the drawing stands at 29 per cent (Today: 32)
 * and the phases' window lies over its top: over "Ticket" and "Build", which a person reaches after the window's
 * x. Of the three shapes beside the window the tools of "Review" and "Manual deploy" have no place and fold;
 * "Production" has its tools whole. Measured on the graphics card on 29 November: "Manual deploy" folds so at
 * every window from 600 to 660 px tall; from 680 on the view keeps its room (21 per cent and more) and nothing folds.
 * With the window put away the tools of "Build" alone fold.
 */
const LOW = { width: 1280, height: 600 }
/** The shape whose tools fold at `LOW` while the phases' window is in sight. */
const FOLDS = 'Manual deploy'
/**
 * The shape whose tools fold at `LOW` once the window is put away. Its menu shows "Delete" without a scroll: the
 * menus of `FOLDS` and of "Review" are a line taller than that window (617 px in 584) and end under its foot.
 */
const FOLDS_AWAY = 'Build'
/** The window's x, by its name (`WINDOW.hide.title` of src/ui/phases/words.ts). */
const HIDE_WINDOW = 'Hide the phases’ window'
/** The one button's name (`FOLDED_TOOLS` of src/ui/stageRoom/FoldedTools.tsx, a file that takes a stylesheet in and so cannot be read here). */
const FOLDED = 'Tools for this selection'
const BAR = 'selection-bar'
/** Two seconds of drawings and more: a form that changes at rest is in them. */
const DRAWINGS = 120
/** So many drawings a press or a key may take to show on the page. */
const SHOWS_WITHIN = 12

type Point = { x: number; y: number }

interface Drawn {
  form: 'no bar' | 'folded' | 'whole'
  box: string
  /** Where the page says the sentence of no room in this drawing: nowhere, while the tools stand. */
  noRoom: string[]
}

/** Where the page keeps a reading that has begun, until the case has it. */
type Reads = { barDrawings?: Promise<Drawn[]> }

/**
 * The bar over a selection in each of the next drawings, as each begins: its form, its box, and every place of the
 * page that says the sentence of no room. THE READING HAS BEGUN ONCE THIS ANSWERS, so what the case does next (a
 * press, a key) falls inside it: begun and had in one call, the press could reach the page first, and the drawings
 * in which the tools first stood were then never read. It answers how to have the drawings once all are taken.
 */
async function barRead(page: Page): Promise<() => Promise<Drawn[]>> {
  await page.evaluate(
    ([count, sentence]) => {
      ;(window as Reads).barDrawings = new Promise<Drawn[]>((done) => {
        const seen: Drawn[] = []
        const drawing = (): void => {
          const bar = document.querySelector<HTMLElement>('[data-testid="selection-toolbar"]')
          const inSight = !!bar && bar.dataset.placed === 'true' && bar.checkVisibility({ visibilityProperty: true, opacityProperty: true })
          const box = bar?.getBoundingClientRect()
          const says = document.body.textContent?.includes(sentence) ? [...document.querySelectorAll<HTMLElement>('body *')].filter((el) => el.children.length === 0 && el.textContent?.includes(sentence)).map((el) => el.className || el.tagName) : []
          seen.push({ form: !inSight ? 'no bar' : bar.dataset.folded === 'true' ? 'folded' : 'whole', box: inSight && box ? `${box.x},${box.y} ${box.width} x ${box.height}` : '', noRoom: says })
          if (seen.length < count) requestAnimationFrame(drawing)
          else done(seen)
        }
        requestAnimationFrame(drawing)
      })
    },
    [DRAWINGS, NO_ROOM_BEGINS] as const,
  )
  return () => page.evaluate(() => (window as Reads).barDrawings!)
}

/** The bar in each of the next drawings, with nothing done meanwhile. */
const barInDrawings = async (page: Page): Promise<Drawn[]> => (await barRead(page))()

/** A hand holds a button down for about a tenth of a second: so many drawings. */
const HELD_DRAWINGS = 6

/** So many drawings pass. */
const drawingsPass = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (left) =>
      new Promise<void>((done) => {
        const drawing = (): void => {
          left -= 1
          if (left > 0) requestAnimationFrame(drawing)
          else done()
        }
        requestAnimationFrame(drawing)
      }),
    count,
  )

/** What the bar is to a reader and to the eye: its role, and the name of each of its buttons in sight. */
const barNow = (page: Page): Promise<{ role: string | null; buttons: string[] }> =>
  page.evaluate(() => {
    const bar = document.querySelector<HTMLElement>('[data-testid="selection-toolbar"]')
    const buttons = [...(bar?.querySelectorAll('button') ?? [])].filter((button) => button.getClientRects().length > 0 && button.checkVisibility({ visibilityProperty: true }))
    return { role: bar?.getAttribute('role') ?? null, buttons: buttons.map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '') }
  })

/**
 * A thing's box once it stands: no motion of its own or of what holds it is still to run, and the box is the same
 * in two drawings in a row. A menu opens with a short motion, and a press aimed at a row on its way lands beside
 * it; in the two drawings BEFORE that motion begins the row stands in one box (the last row of this menu 15 px
 * over its place): taken for the row standing, that box sent the press meant for "Delete" to "Lock".
 */
const standing = (thing: Locator): Promise<Box> =>
  thing.evaluate(
    (el) =>
      new Promise<Box>((done) => {
        let was = ''
        const onItsWay = (): boolean => document.getAnimations().some((motion) => motion.effect instanceof KeyframeEffect && motion.effect.target?.contains(el))
        const drawing = (): void => {
          const { x, y, width, height } = el.getBoundingClientRect()
          const now = `${x},${y} ${width} x ${height}`
          if (now === was && !onItsWay()) done({ x, y, width, height })
          else requestAnimationFrame(drawing)
          was = now
        }
        requestAnimationFrame(drawing)
      }),
  )

const selected = (page: Page): Promise<string[]> => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)

/** The shapes and the connectors of the drawing, by their ids, and the connectors that end at a shape. */
const drawing = (page: Page, shape: string): Promise<{ shapes: string[]; connectors: string[]; ofShape: string[] }> =>
  page.evaluate((id) => {
    const { nodes, edges } = window.__arch3d.useDoc.getState().doc
    return { shapes: Object.keys(nodes).sort(), connectors: Object.keys(edges).sort(), ofShape: Object.keys(edges).filter((key) => JSON.stringify(edges[key]).includes(`"nodeId":"${id}"`)) }
  }, shape)

/** A hand's pointer: it travels, a few px a step, and comes to a shape from above (a neighbour's connection dot may lie beside a shape drawn small). */
function hand(page: Page) {
  let rests: Point = { x: 30, y: 300 }
  const travel = async (to: Point): Promise<void> => {
    await page.mouse.move(to.x, to.y, { steps: Math.max(2, Math.ceil(Math.hypot(to.x - rests.x, to.y - rests.y) / 8)) })
    rests = to
  }
  const press = async (): Promise<void> => {
    await page.mouse.down()
    await page.mouse.up()
  }
  return {
    travel,
    press,
    /** The press as a hand makes it: the button is down for `HELD_DRAWINGS` drawings. The runner's own press is over inside one drawing, which no hand's is. */
    pressAsAHand: async (): Promise<void> => {
      await page.mouse.down()
      await drawingsPass(page, HELD_DRAWINGS)
      await page.mouse.up()
    },
    toShape: async (shape: Shape): Promise<void> => {
      await travel({ x: shape.middle.x, y: shape.middle.y - 40 })
      await travel(shape.middle)
    },
    toMiddleOf: (box: Box): Promise<void> => travel({ x: box.x + box.width / 2, y: box.y + box.height / 2 }),
  }
}

/** The example in three phases as of Today, in the view "Phases" with its dock open, at rest. Answers the page's errors and the shapes in sight. */
async function today(page: Page, cell: Partial<Cell>, low = false): Promise<{ errors: string[]; shapes: Shape[] }> {
  const errors = await open(page, cell, DRAWING)
  await arrange(page, cell)
  if (low) await page.setViewportSize(LOW)
  await toPhase(page, 'Today')
  await expect(page.getByTestId('phases-dock')).toBeVisible()
  // At the low window the view judges its room anew and the stage follows (src/ui/factory/phases/BarInRoom.tsx).
  if (low) {
    await expect(page.getByTestId('phases-bar-said')).toHaveAttribute('data-view-room', 'none')
    await settled(page)
  }
  const shapes = (await readRoom(page)).shapes.filter((shape) => !shape.zone)
  expect(shapes.map((shape) => shape.name)).toHaveLength(5)
  return { errors, shapes }
}

/** The shape of `FOLDS` among Today's. */
const folding = (shapes: Shape[]): Shape => shapes.find((shape) => shape.name.startsWith(FOLDS))!

/** The phases' window put away by its x, as a person reaches a shape it lay over: the shape of this name where it stands then. */
async function afterTheX(page: Page, name: string): Promise<Shape> {
  await page.getByRole('button', { name: HIDE_WINDOW }).click()
  await settled(page)
  return (await readRoom(page)).shapes.find((shape) => shape.name === name)!
}

/** One shape pressed by the hand, the bar read in every drawing from the press on; the room as it stands after them. */
async function pressed(page: Page, pointer: ReturnType<typeof hand>, shape: Shape): Promise<{ seen: Drawn[]; room: Room }> {
  const held = await nodeCount(page)
  await pointer.toShape(shape)
  const drawings = await barRead(page)
  await pointer.pressAsAHand()
  const seen = await drawings()
  expect(await selected(page), `the press on "${shape.name}" selects it`).toEqual([shape.id])
  expect(await nodeCount(page), `the press on "${shape.name}" adds no shape`).toBe(held)
  return { seen, room: await readRoom(page) }
}

const same = (a: Drawn, b: Drawn): boolean => a.form === b.form && a.box === b.box
const says = (one: Drawn): string => (one.form === 'no bar' ? one.form : `${one.form} at ${one.box}`)

/**
 * What a row of drawings holds against "one form in one box": from the first drawing in which the bar stands as
 * it stands in the last, every drawing shows it so; before it, for a few drawings, the page may show what stood
 * before the press (no bar, or the last selection's button), never the whole tools.
 */
function notInOneForm(seen: Drawn[], whose: string): string[] {
  const last = seen[seen.length - 1]
  const arrives = seen.findIndex((one) => same(one, last))
  const after = [...new Set(seen.slice(arrives).filter((one) => !same(one, last)).map(says))]
  const before = seen.slice(0, arrives)
  return [
    ...(after.length > 0 ? [`${whose}: the bar stands ${says(last)} and, after it first stood so, also: ${after.join('; ')}`] : []),
    ...(arrives > SHOWS_WITHIN ? [`${whose}: the bar stands ${says(last)} only from drawing ${arrives + 1} on`] : []),
    ...(before.some((one) => one.form === 'whole') ? [`${whose}: before the bar stood ${says(last)} the whole tools were in sight for ${before.filter((one) => one.form === 'whole').length} drawings`] : []),
  ]
}

/** What the folded button lies on: any other thing the reader reads (the bars of the page, the card, the pin, a readable name, an icon on a line), another shape's middle, or the stage's edge (the dock and the status line stand outside the stage). */
function buttonLiesOn(room: Room, whose: string): string[] {
  const bar = room.things.find((thing) => thing.id === BAR)
  if (!bar) return [`${whose}: the reader finds no bar over the selection`]
  return [
    ...room.things.filter((thing) => thing !== bar && lieOn(bar.box, thing.box)).map((thing) => `${whose}: the button (${at(bar.box)}) lies on ${thing.name} (${at(thing.box)})`),
    ...room.shapes.filter((shape) => !shape.selected && holds(bar.box, shape.middle)).map((shape) => `${whose}: the button (${at(bar.box)}) lies on the middle of "${shape.name}"`),
    ...outsideTheStage({ ...room, things: [bar] }).map((found) => `${whose}: ${found.says}`),
  ]
}

test('in 3D at 1280 x 600 with the dock open the view keeps no room and the phases’ window lies over “Ticket”; each of Today’s shapes beside the window, pressed in turn, has its tools whole or folded to ONE button that lies on nothing, in one form and one box in every drawing, “Manual deploy” folded; the page says the sentence of no room nowhere; after the window’s x “Ticket” is reached', async ({ page }) => {
  test.slow()
  const { errors, shapes } = await today(page, IN_3D, true)
  const pointer = hand(page)
  const wrong: string[] = []
  const hidden = shapes.filter((shape) => shape.under !== null)
  expect(hidden.map((shape) => shape.name), 'the shapes whose middle the window lies over').toContain('Ticket')
  const folded: string[] = []
  for (const shape of shapes.filter((one) => one.under === null)) {
    const whose = `"${shape.name}"`
    const { seen, room } = await pressed(page, pointer, shape)
    const last = seen[seen.length - 1]
    const bar = await barNow(page)
    if (last.form === 'folded') {
      folded.push(shape.name)
      if (bar.role !== 'toolbar' || bar.buttons.join('|') !== FOLDED) wrong.push(`${whose}: the bar stands ${says(last)}, a ${bar.role}, with in sight: ${bar.buttons.join(' | ')}`)
      wrong.push(...buttonLiesOn(room, whose))
    } else if (last.form !== 'whole' || bar.buttons.length < 2 || bar.buttons.includes(FOLDED)) wrong.push(`${whose}: the bar stands ${says(last)} with in sight: ${bar.buttons.join(' | ')}`)
    const said = [...new Set(seen.flatMap((one) => one.noRoom))]
    if (said.length > 0) wrong.push(`${whose}: the page says the sentence of no room in ${seen.filter((one) => one.noRoom.length > 0).length} drawings, in: ${said.join(', ')}`)
    wrong.push(...notInOneForm(seen, whose))
  }
  expect(wrong).toEqual([])
  expect(folded, 'the shapes whose tools stand folded').toContain(FOLDS)

  await page.keyboard.press('Escape')
  const ticket = await afterTheX(page, 'Ticket')
  expect(ticket.under, 'what a press on “Ticket” meets once the window is put away').toBeNull()
  await pressed(page, pointer, ticket)
  expect(errors).toEqual([])
})

test('a press on the folded button opens the selection’s own menu at the button, with “Options…” and “Delete”; Escape closes it; “Delete” from it takes the shape and its connectors and one Ctrl+Z gives them back', async ({ page }) => {
  const { errors } = await today(page, IN_3D, true)
  const pointer = hand(page)
  const shape = await afterTheX(page, FOLDS_AWAY)
  const { room } = await pressed(page, pointer, shape)
  const button = room.things.find((thing) => thing.id === BAR)!.box
  const menu = page.getByRole('menu')
  const before = await drawing(page, shape.id)
  expect(before.ofShape.length).toBeGreaterThan(0)

  await pointer.toMiddleOf(button)
  await pointer.press()
  await expect(menu.getByRole('menuitem', { name: /^Options…/ })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /^Delete/ })).toBeVisible()
  // At the button: the menu touches it or lies on it (a menu as tall as this one is laid over its button).
  const near = { x: button.x - 8, y: button.y - 8, width: button.width + 16, height: button.height + 16 }
  const opened = await standing(menu)
  expect(lieOn(near, opened), `the menu (${at(opened)}) opens at the button (${at(button)})`).not.toBeNull()

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  expect(await selected(page)).toEqual([shape.id])
  expect((await barNow(page)).buttons).toEqual([FOLDED])

  await pointer.press()
  const toDelete = menu.getByRole('menuitem', { name: /^Delete/ })
  await pointer.toMiddleOf(await standing(toDelete))
  // As a hand does: the row under the pointer is lit before it is pressed (a press on its way to another row is said here, not by what the drawing holds after).
  await expect(toDelete).toHaveAttribute('data-active', 'true')
  await pointer.press()
  await expect(menu).toHaveCount(0)
  const after = await drawing(page, shape.id)
  expect(after.shapes).toEqual(before.shapes.filter((id) => id !== shape.id))
  expect(after.connectors).toEqual(before.connectors.filter((id) => !before.ofShape.includes(id)))
  await page.keyboard.press('Control+z')
  expect(await drawing(page, shape.id)).toEqual(before)
  expect(errors).toEqual([])
})

for (const [drawn, cell] of [['flat', FLAT], ['in 3D', IN_3D]] as const) {
  test(`${drawn} at 1280 x 720 the tools of each of Today’s five shapes stand whole and the folded button is not in sight`, async ({ page }) => {
    const { errors, shapes } = await today(page, cell)
    const pointer = hand(page)
    const wrong: string[] = []
    for (const shape of shapes) {
      await pointer.toShape(shape)
      await pointer.press()
      await settled(page)
      const [last] = (await barInDrawings(page)).slice(-1)
      const { buttons } = await barNow(page)
      if (last.form !== 'whole' || buttons.length < 2 || buttons.includes(FOLDED)) wrong.push(`"${shape.name}": the bar stands ${says(last)} with in sight: ${buttons.join(' | ')}`)
    }
    expect(wrong).toEqual([])
    expect(errors).toEqual([])
  })
}

test('Escape lets the selection go and the folded button is gone in the next drawings, for good', async ({ page }) => {
  const { errors, shapes } = await today(page, IN_3D, true)
  const pointer = hand(page)
  const { seen: stood } = await pressed(page, pointer, folding(shapes))
  expect(stood[stood.length - 1].form).toBe('folded')
  const drawings = await barRead(page)
  await page.keyboard.press('Escape')
  const seen = await drawings()
  expect(await selected(page)).toEqual([])
  expect(seen[seen.length - 1].form).toBe('no bar')
  expect(notInOneForm(seen, 'after Escape')).toEqual([])
  expect([...new Set(seen.flatMap((one) => one.noRoom))]).toEqual([])
  expect(errors).toEqual([])
})

/** So long the press on the folded button is held: longer than any hand's click, and than the 0.4 s after which the kit once took a press that had not moved for a drag. */
const HELD_MS = 500

/** The marks of breakpoints the stage draws now, by their names. */
const breakpointMarks = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const names: string[] = []
    window.__arch3d.bridge.root.scene.traverse((object: { name: string; visible: boolean }) => {
      if (/^break:/.test(object.name) && object.visible) names.push(object.name)
    })
    return names.sort()
  })

test('the folded button pressed, held half a second and let go where it was pressed leaves its menu open and the drawing as it was; pressed, carried to “Delete” and let go there, it deletes', async ({ page }) => {
  const { errors } = await today(page, IN_3D, true)
  const pointer = hand(page)
  const shape = await afterTheX(page, FOLDS_AWAY)
  const { room } = await pressed(page, pointer, shape)
  const button = room.things.find((thing) => thing.id === BAR)!.box
  const menu = page.getByRole('menu')
  const toDelete = menu.getByRole('menuitem', { name: /^Delete/ })
  const before = { ...(await drawing(page, shape.id)), breakpoints: await breakpointMarks(page) }

  await pointer.toMiddleOf(button)
  await page.mouse.down()
  await page.waitForTimeout(HELD_MS)
  await page.mouse.up()
  // A row that ran has closed the menu: what the drawing holds says which row it was.
  await settled(page)
  expect({ ...(await drawing(page, shape.id)), breakpoints: await breakpointMarks(page) }, 'a press let go where it was made chooses no row').toEqual(before)
  await expect(toDelete).toBeVisible()
  expect(await selected(page)).toEqual([shape.id])

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await page.mouse.down()
  await page.waitForTimeout(HELD_MS)
  await pointer.toMiddleOf(await standing(toDelete))
  await expect(toDelete).toHaveAttribute('data-active', 'true')
  await page.mouse.up()
  await expect(menu).toHaveCount(0)
  const after = await drawing(page, shape.id)
  expect(after.shapes).toEqual(before.shapes.filter((id) => id !== shape.id))
  expect(after.connectors).toEqual(before.connectors.filter((id) => !before.ofShape.includes(id)))
  expect(errors).toEqual([])
})
