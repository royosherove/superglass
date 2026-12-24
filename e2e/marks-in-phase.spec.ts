import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnAt, nodePosition, onPage, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'
import { selected, stageBox, win } from './phasesWindow.ts'
import { shapeMenu } from './shape-menu.ts'

/**
 * The marker on what is selected and a start flag stand at a shape where the phase shown draws it. On the
 * example "Ticket to pull request in three phases", in the view "Phases", in both interfaces, flat and in 3D,
 * with a real pointer: "Review" is made a start through the document, then dragged south of its row with
 * "Pilot" shown, so it stands there from "Pilot" on and stays selected. Both marks are read from the scene, in
 * pixels of the page, after each press on a phase, with no key and no move of the pointer in between. The card
 * of a hover, the card that a walk by keys brings, the open card and a menu beside the shape are measured flat,
 * with "Review" carried north of its row, where the stage has room under it.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const EXAMPLE = 'sample=ticket-in-three-phases&view=phases&mode=2d'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const REVIEW = 'n_review'
/** How far south of its row the pointer carries "Review", on the page. */
const SOUTH_PX = 130
/** How far north of its row the pointer carries "Review" for what hangs under a shape: there the stage has room under it in both interfaces. */
const NORTH_PX = 130
/** How far west the pointer carries "Review" as well for the menu by its key: the menu slides along its upright edge to stay in the stage, so the place of that edge says where its point is. */
const WEST_PX = 130
/** The tip of the marker stands this near the middle of the upper edge of its shape, at every zoom: 8 px over the edge, or over the name where the name stands there. */
const MARKER_NEAR_PX = 50
/** The box of a flag stands this near the middle of its shape: a flag stands at a corner. */
const FLAG_NEAR_PX = 90
const AT_ITS_SHAPE = { marker: 'at its shape', flag: 'at its shape' }
const CLEAR_AND_TOLD = { bar: 'clear of its shape', room: 'told the shape as drawn' }
/** The open card hangs this far from its shape and the name under it, on a whole pixel. */
const OPEN_CARD_GAP_PX = 6 + 1
/** The card of a hover stands this near the pointer where a place beside it is free. */
const BESIDE_POINTER_PX = 40
/** A menu about shapes opens this far right of them. */
const MENU_BESIDE_PX = 8
/** A card stands this near its shape and the name under it at the most: 8 px from the room of the shape, which is taller than the shape by a line of numbers under it and by the bar over a selection. */
const AT_SHAPE_PX = 60
/** A card in a corner of the stage stands this far from the side edge, on a whole pixel. */
const CORNER_EDGE_PX = 8 + 1
/** How far outside the frame round a selection a right click still counts as one on its handles. */
const HANDLE_REACH_PX = 64
const HOVER_CARD = '.whatis'
const OPEN_CARD = '.whatis-open__card'
const STATE_MENU = '.state-menu'

type Spot = { x: number; y: number }
type Box = Spot & { width: number; height: number }
type Place = { x: number; z: number }
/** A flag as the stage has it: its box on the page (none where it has no room) and the corner of the drawing that its pole stands on. */
type Flag = { box: Box | null; pole: Place }

/** Both marks show as a person's browser shows them: `openApp` keeps them off where nothing is kept under their keys. */
const withBothMarks = (page: Page) =>
  page.addInitScript(() => {
    for (const [key, kept] of [
      ['superglass.marker', '{"shown":"always"}'],
      ['superglass.startEnd', '{}'],
    ]) {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, kept)
    }
  })

/** The tip of the marker, on the page, and the flag of a shape; null for one that is not drawn. */
const marksOf = (page: Page, shape: string): Promise<{ tip: Spot | null; flag: Flag | null }> =>
  page.evaluate((id) => {
    const root = window.__app.bridge.root!
    const stage = root.gl.domElement.getBoundingClientRect()
    const marker = root.scene.getObjectByName('here-marker') as { visible: boolean; userData: { tip: Spot } } | undefined
    let flag = null as Flag | null
    root.scene.traverse((object: { name: string; visible: boolean; userData: { standing: { shape: string; place: Place }; box: Box | null } }) => {
      if (!/^start-end:/.test(object.name) || !object.visible || object.userData.standing.shape !== id) return
      const { box, standing } = object.userData
      flag = { box: box && { ...box, x: stage.left + box.x, y: stage.top + box.y }, pole: { x: standing.place.x, z: standing.place.z } }
    })
    return { tip: marker?.visible ? { x: stage.left + marker.userData.tip.x, y: stage.top + marker.userData.tip.y } : null, flag }
  }, shape)

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y)
/** How far a box is from a spot: nothing where the spot is in it. */
const boxApart = (box: Box, spot: Spot): number => Math.hypot(Math.max(box.x - spot.x, 0, spot.x - box.x - box.width), Math.max(box.y - spot.y, 0, spot.y - box.y - box.height))

/** Where the two marks of "Review" stand against the place where the shape is drawn and the place it is not drawn at. */
async function marksStand(page: Page, drawn: Place, left: Place): Promise<{ marker: string; flag: string }> {
  const { width, depth } = await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].size as { width: number; depth: number }, REVIEW)
  const upperEdge = (of: Place): Promise<Spot> => onPage(page, { x: of.x, z: of.z - depth / 2 })
  const { tip, flag } = await marksOf(page, REVIEW)
  const fromEdge = tip && apart(tip, await upperEdge(drawn))
  const fromShape = flag?.box && boxApart(flag.box, await onPage(page, drawn))
  // A pole stands on a corner of its shape: the two places are further apart than the shape is deep.
  const poleOnShape = flag && Math.abs(flag.pole.x - drawn.x) <= width / 2 + 1 && Math.abs(flag.pole.z - drawn.z) <= depth / 2 + 1
  return {
    marker: tip === null || fromEdge === null ? 'none' : fromEdge < MARKER_NEAR_PX && fromEdge < apart(tip, await upperEdge(left)) ? 'at its shape' : `${Math.round(fromEdge)} px from its shape`,
    flag: !flag || fromShape === null || fromShape === undefined ? 'none' : poleOnShape && fromShape < FLAG_NEAR_PX ? 'at its shape' : `its pole at ${Math.round(flag.pole.x)}, ${Math.round(flag.pole.z)} of the drawing, its box ${Math.round(fromShape)} px from its shape`,
  }
}

/** A press on that phase in the window, and nothing after it. */
async function show(page: Page, name: string): Promise<void> {
  await win(page).getByRole('radio', { name, exact: true }).click()
  await viewAtRest(page)
}

/** "Review" carried that far down the page from its row, and that far across it, by the pointer with "Pilot" shown, selected still: where the file keeps it and where it is drawn from "Pilot" on. */
async function carriedBy(page: Page, down: number, across = 0): Promise<{ first: Place; drawn: Place }> {
  await show(page, 'Pilot')
  const grip = await shapeOnPage(page, REVIEW)
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x + across / 2, grip.y + down / 2, { steps: 4 })
  await page.mouse.move(grip.x + across, grip.y + down, { steps: 4 })
  await page.mouse.up()
  await viewAtRest(page)
  return { first: await nodePosition(page, REVIEW), drawn: (await drawnAt(page, REVIEW))! }
}

/** "Review" carried south of its row. */
const carriedSouth = (page: Page): Promise<{ first: Place; drawn: Place }> => carriedBy(page, SOUTH_PX)

/** The box round the body of "Review" on the page, at its base and at its top, with the body at that place of the drawing. */
const bodyOnPage = (page: Page, at: Place): Promise<Box> =>
  page.evaluate(
    async ({ id, place }) => {
      const { shapeCorners } = await import('/src/scene/hereMarker/corners.ts' as string)
      const { bridge, useDoc } = window.__app
      const { doc } = useDoc.getState()
      const { camera, gl } = bridge.root!
      camera.updateMatrixWorld()
      const stage = gl.domElement.getBoundingClientRect()
      const spots = (shapeCorners(doc, { ...doc.nodes[id], position: place }, 0) as { x: number; y: number; z: number }[]).map((corner) => {
        const drawn = camera.position.clone().set(corner.x, corner.y, corner.z).project(camera)
        return { x: stage.left + ((drawn.x + 1) / 2) * stage.width, y: stage.top + ((1 - drawn.y) / 2) * stage.height }
      })
      const left = Math.min(...spots.map((spot) => spot.x))
      const top = Math.min(...spots.map((spot) => spot.y))
      return { x: left, y: top, width: Math.max(...spots.map((spot) => spot.x)) - left, height: Math.max(...spots.map((spot) => spot.y)) - top }
    },
    { id: REVIEW, place: at },
  )

/** The bar over the selection where the room has placed it, and the box of the one selected shape as the room was told it at its last pass: both on the page; null for none. */
const barAndTold = (page: Page): Promise<{ bar: Box | null; told: Box | null }> =>
  page.evaluate(() => {
    const stage = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const placed = document.querySelector('[data-testid="selection-toolbar"][data-placed="true"]')?.getBoundingClientRect()
    const shape = window.__app.stageRoom?.input.selection?.shape as Box | null | undefined
    return {
      bar: placed ? { x: placed.x, y: placed.y, width: placed.width, height: placed.height } : null,
      told: shape ? { ...shape, x: stage.left + shape.x, y: stage.top + shape.y } : null,
    }
  })

/** How much of the page two boxes share, each way: nothing one way where they share no pixel. */
const shared = (a: Box, b: Box): { width: number; height: number } => ({
  width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)),
  height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)),
})

/**
 * Where the bar over "Review" stands against the body of the shape as it is drawn, and which shape the room was
 * told: the box it was told holds the middle of the place where the shape is drawn. Flat it does not hold the
 * middle of the place where the shape is not drawn; in 3D that box is round the base and the top of the body.
 */
async function barStands(page: Page, drawn: Place, left: Place, flat: boolean): Promise<{ bar: string; room: string }> {
  const { bar, told } = await barAndTold(page)
  const across = bar && shared(bar, await bodyOnPage(page, drawn))
  const toldTheOtherPlace = told !== null && flat && boxApart(told, await onPage(page, left)) === 0
  return {
    bar: !across ? 'none' : across.width > 0 && across.height > 0 ? `${Math.round(across.width)} x ${Math.round(across.height)} px across its shape` : 'clear of its shape',
    room: !told ? 'told no shape' : boxApart(told, await onPage(page, drawn)) > 0 || toldTheOtherPlace ? 'told the place where the shape is not drawn' : 'told the shape as drawn',
  }
}

/** The box of the first thing of the page that answers `selector`, once it has stood still for two frames. */
const atRest = (page: Page, selector: string): Promise<Box> =>
  page.evaluate(
    (query) =>
      new Promise<Box>((resolve) => {
        let was = ''
        let still = 0
        const look = (): void => {
          const box = document.querySelector(query)?.getBoundingClientRect()
          const now = box ? [box.x, box.y, box.width, box.height].join() : ''
          still = now !== '' && now === was ? still + 1 : 0
          was = now
          if (box && still >= 2) resolve({ x: box.x, y: box.y, width: box.width, height: box.height })
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
    selector,
  )

/** "Review" with the name under it and its four connection dots as far as each reaches: boxes of the page, with the body at that place of the drawing. */
const wholeAndDots = (page: Page, at: Place): Promise<{ whole: Box; dots: Box[] }> =>
  page.evaluate(
    async ({ id, place }) => {
      const { selectionWorldPoints } = await import('/src/ui/inspector/anchor.ts' as string)
      const { placeDot } = await import('/src/scene/interaction/view/dotPlacement.ts' as string)
      const { DOT_SIDES } = await import('/src/scene/interaction/dots.ts' as string)
      const { DOT_REACH } = await import('/src/scene/factory/badgeRules.ts' as string)
      const { bridge, useDoc } = window.__app
      const { doc } = useDoc.getState()
      const { camera, gl, size } = bridge.root!
      camera.updateMatrixWorld()
      const stage = gl.domElement.getBoundingClientRect()
      const there = { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position: place } } }
      const seen = (point: { x: number; y: number; z: number }): Spot => {
        const drawn = camera.position.clone().set(point.x, point.y, point.z).project(camera)
        return { x: stage.left + ((drawn.x + 1) / 2) * stage.width, y: stage.top + ((1 - drawn.y) / 2) * stage.height }
      }
      const spots = (selectionWorldPoints(there, [id], [], new Map()) as { x: number; y: number; z: number }[]).map(seen)
      const left = Math.min(...spots.map((spot) => spot.x))
      const top = Math.min(...spots.map((spot) => spot.y))
      const dot = camera.position.clone()
      const dots = (DOT_SIDES as string[]).map((side) => {
        placeDot(there, there.nodes[id], side, camera, size, dot)
        const middle = seen(dot)
        return { x: middle.x - DOT_REACH, y: middle.y - DOT_REACH, width: 2 * DOT_REACH, height: 2 * DOT_REACH }
      })
      return { whole: { x: left, y: top, width: Math.max(...spots.map((spot) => spot.x)) - left, height: Math.max(...spots.map((spot) => spot.y)) - top }, dots }
    },
    { id: REVIEW, place: at },
  )

/** What "Review" shows of its own on the page with the body at that place of the drawing: the body, the room under it in which its name lies, the two together, and its dots. */
async function ownOnPage(page: Page, at: Place): Promise<{ body: Box; name: Box; whole: Box; dots: Box[] }> {
  const body = await bodyOnPage(page, at)
  const { whole, dots } = await wholeAndDots(page, at)
  const under = body.y + body.height
  return { body, name: { x: whole.x, y: under, width: whole.width, height: whole.y + whole.height - under }, whole, dots }
}

/** Runs a command that has no key in one of the interfaces, as a pick of it in the list of commands does. */
const run = async (page: Page, command: string): Promise<void> => expect(await page.evaluate((id) => window.__app.runCommand(id) as boolean, command), `${command} ran`).toBe(true)

const sharesPixels = (a: Box, b: Box): boolean => shared(a, b).width > 0 && shared(a, b).height > 0
/** How far two boxes are apart: nothing where they touch or share pixels. */
const gapOf = (a: Box, b: Box): number => Math.hypot(Math.max(0, a.x - b.x - b.width, b.x - a.x - a.width), Math.max(0, a.y - b.y - b.height, b.y - a.y - a.height))

/** Where the open card stands against "Review" and its name, with the body at that place of the drawing. */
async function openCardStands(page: Page, at: Place): Promise<string> {
  const card = await atRest(page, OPEN_CARD)
  const { body, name, whole } = await ownOnPage(page, at)
  if (sharesPixels(card, body) || sharesPixels(card, name)) return `${Math.round(shared(card, whole).width)} x ${Math.round(shared(card, whole).height)} px across its shape`
  const gap = gapOf(card, whole)
  if (gap > OPEN_CARD_GAP_PX) return `${Math.round(gap)} px from its shape`
  if (card.y >= whole.y + whole.height) return 'under its shape'
  // Beside its shape the card begins where the shape begins, or higher where the stage ends under it.
  return card.y <= whole.y + OPEN_CARD_GAP_PX ? 'beside its shape' : `beside its shape, ${Math.round(card.y - whole.y)} px lower than it begins`
}

/** Where the menu that opens beside shapes stands: by the upper right-hand corner of "Review" and its name where the shape is drawn, or by that corner at the place where it is not drawn. */
async function menuStands(page: Page, drawn: Place, left: Place): Promise<string> {
  const menu = await atRest(page, STATE_MENU)
  const corner = async (at: Place): Promise<Spot> => {
    const { whole } = await ownOnPage(page, at)
    return { x: whole.x + whole.width + MENU_BESIDE_PX, y: whole.y }
  }
  const [near, far] = [apart(menu, await corner(drawn)), apart(menu, await corner(left))]
  const carried = apart(await onPage(page, drawn), await onPage(page, left))
  return far - near > carried / 2 ? 'beside its shape' : `${Math.round(near)} px from the corner of its shape, ${Math.round(far)} px from that corner where the shape is not drawn`
}

/** Where the card of a hover stands against the name and the dots of "Review", with the body at that place of the drawing, and against the pointer that rests on it. */
async function hoverCardStands(page: Page, pointer: Spot, at: Place): Promise<string> {
  const card = await atRest(page, HOVER_CARD)
  const { body, name, whole, dots } = await ownOnPage(page, at)
  if (sharesPixels(card, name)) return 'across the name of its shape'
  if (dots.some((dot) => sharesPixels(card, dot))) return 'across a dot of its shape'
  if (boxApart(card, pointer) <= BESIDE_POINTER_PX) return 'beside the pointer'
  if (sharesPixels(card, body)) return 'across its shape'
  return gapOf(card, whole) <= AT_SHAPE_PX ? 'at its shape' : `${Math.round(gapOf(card, whole))} px from its shape`
}

/** Where the card that a walk by keys brings stands against "Review", its name and its dots, with the body at that place of the drawing. */
async function walkCardStands(page: Page, at: Place): Promise<string> {
  const card = await atRest(page, HOVER_CARD)
  const { body, name, whole, dots } = await ownOnPage(page, at)
  if ([body, name, ...dots].some((own) => sharesPixels(card, own))) return 'across its shape, its name or a dot'
  return gapOf(card, whole) <= AT_SHAPE_PX ? 'at its shape' : `${Math.round(gapOf(card, whole))} px from its shape`
}

/** Where the card of a hover that appears in the nearest corner stands against the stage and against the body and the dots of "Review", with the body at that place of the drawing. */
async function cornerCardStands(page: Page, at: Place): Promise<string> {
  const [card, stage] = [await atRest(page, HOVER_CARD), await stageBox(page)]
  const { body, dots } = await ownOnPage(page, at)
  if ([body, ...dots].some((own) => sharesPixels(card, own))) return 'across its shape or a dot'
  const fromSide = Math.min(card.x - stage.x, stage.x + stage.width - card.x - card.width)
  return fromSide <= CORNER_EDGE_PX ? 'in a corner, off its shape and its dots' : `${Math.round(fromSide)} px from the side edges of the stage`
}

/** The pointer leaves the stage, then comes to rest on that spot of it. */
async function restAt(page: Page, spot: Spot): Promise<void> {
  await page.mouse.move(2, 2)
  await page.mouse.move(spot.x - 40, spot.y - 30)
  await page.mouse.move(spot.x, spot.y, { steps: 6 })
}

/** How far across the page a spot is from the nearer upright edge of a box: a menu opens with such an edge at its point. */
const edgeApart = (box: Box, spot: Spot): number => Math.min(Math.abs(spot.x - box.x), Math.abs(spot.x - box.x - box.width))

/** How far outside a box a spot lies along the page's worse axis: a right click counts as one on a handle within a reach of the frame along both. */
const outside = (box: Box, spot: Spot): number => Math.max(box.x - spot.x, spot.x - box.x - box.width, box.y - spot.y, spot.y - box.y - box.height)

/** Whether a handle of the selection has the pointer: something of the scene is under it, and no shape is. */
const onHandle = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const { bridge, useUI } = window.__app
    return bridge.root!.internal.hovered.size > 0 && useUI.getState().hoveredNodeId === null
  })

test.beforeEach(async ({ page }) => {
  await withBothMarks(page)
})

for (const [said, shell] of INTERFACES) {
  test(`${said}: the marker on a selected shape and its start flag stand where the phase shown draws the shape, flat and in 3D, and go with it at each press on a phase`, async ({ page }) => {
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    // "Review" starts nothing by itself: a person's word makes it a start, before a later phase is shown.
    await page.evaluate((id) => window.__app.useDoc.getState().updateNode(id, { startPoint: true }), REVIEW)
    await show(page, 'Pilot')

    // "Review" is carried south of its row: it stands there from "Pilot" on, the file keeps its first place, and it stays selected.
    const grip = await shapeOnPage(page, REVIEW)
    await page.mouse.move(grip.x, grip.y)
    await page.mouse.down()
    await page.mouse.move(grip.x, grip.y + SOUTH_PX / 2, { steps: 4 })
    await page.mouse.move(grip.x, grip.y + SOUTH_PX, { steps: 4 })
    await page.mouse.up()
    await viewAtRest(page)
    const first = await nodePosition(page, REVIEW)
    const drawn = (await drawnAt(page, REVIEW))!
    expect(apart(await onPage(page, drawn), await onPage(page, first)), 'it stands well south of its first place').toBeGreaterThan(2 * MARKER_NEAR_PX)
    expect(drawn.z - first.z, 'further than the shape is deep').toBeGreaterThan((await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].size.depth as number, REVIEW)) + 2)
    expect(await selected(page)).toEqual([REVIEW])

    for (const view of ['flat', 'in 3D']) {
      if (view === 'in 3D') await pressOrRun(page, 'view.3d')
      // The whole drawing in sight: at the lower edge of the stage the name of a shape stands over it, and the marker over the name.
      await pressOrRun(page, 'view.fit')
      await viewAtRest(page)
      await expect.poll(() => marksStand(page, drawn, first), `${view}, with "Pilot" shown`).toEqual(AT_ITS_SHAPE)
      await show(page, 'Today')
      await expect.poll(() => marksStand(page, first, drawn), `${view}, after a press on "Today"`).toEqual(AT_ITS_SHAPE)
      await show(page, 'Pilot')
      await expect.poll(() => marksStand(page, drawn, first), `${view}, after a press on "Pilot"`).toEqual(AT_ITS_SHAPE)
    }
    expect(await selected(page)).toEqual([REVIEW])
    expect(errors).toEqual([])
  })

  test(`${said}: the bar over a selected shape stands clear of the shape where the phase shown draws it and the room is told that shape, flat and in 3D, at each press on a phase`, async ({ page }) => {
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    const { first, drawn } = await carriedSouth(page)
    expect(await selected(page)).toEqual([REVIEW])

    for (const view of ['flat', 'in 3D']) {
      const flat = view === 'flat'
      if (!flat) await pressOrRun(page, 'view.3d')
      await pressOrRun(page, 'view.fit')
      await viewAtRest(page)
      await expect.poll(() => barStands(page, drawn, first, flat), `${view}, with "Pilot" shown`).toEqual(CLEAR_AND_TOLD)
      await show(page, 'Today')
      await expect.poll(() => barStands(page, first, drawn, flat), `${view}, after a press on "Today"`).toEqual(CLEAR_AND_TOLD)
      await show(page, 'Pilot')
      await expect.poll(() => barStands(page, drawn, first, flat), `${view}, after a press on "Pilot"`).toEqual(CLEAR_AND_TOLD)
    }
    expect(await selected(page)).toEqual([REVIEW])
    expect(errors).toEqual([])
  })

  test(`${said}: the card of a hover, the open card and a menu beside a shape stand at the shape where the phase shown draws it, flat, at each press on a phase`, async ({ page }) => {
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    const { first, drawn } = await carriedBy(page, -NORTH_PX)
    await pressOrRun(page, 'view.fit')
    await viewAtRest(page)

    for (const [phase, at, left] of [
      ['Pilot', drawn, first],
      ['Today', first, drawn],
    ] as const) {
      const shown = `with "${phase}" shown`
      await show(page, phase)
      expect(await selected(page)).toEqual([REVIEW])

      await run(page, 'whatIs.open')
      await expect.poll(() => openCardStands(page, at), `the open card, ${shown}`).toMatch(/^(under|beside) its shape$/)
      await page.keyboard.press('Escape')
      await expect(page.locator(OPEN_CARD)).toHaveCount(0)

      await run(page, 'shape.setState')
      await expect.poll(() => menuStands(page, at, left), `the menu Set state, ${shown}`).toBe('beside its shape')
      await page.keyboard.press('Escape')
      await expect(page.locator(STATE_MENU)).toHaveCount(0)

      // A right click on the shape where it is drawn opens the menu of that shape at the pointer.
      const middle = await onPage(page, at)
      await page.mouse.click(middle.x, middle.y, { button: 'right' })
      await expect(shapeMenu(page)).toBeVisible()
      const menu = (await shapeMenu(page).boundingBox())!
      expect(boxApart(menu, middle), `the menu of the shape opens at the pointer, ${shown}`).toBeLessThanOrEqual(MENU_BESIDE_PX)
      await page.keyboard.press('Escape')
      await expect(shapeMenu(page)).toHaveCount(0)

      await restAt(page, middle)
      await expect.poll(() => hoverCardStands(page, middle, at), `the card of a hover, ${shown}`).toMatch(/^(beside the pointer|at its shape)$/)
      await page.mouse.move(2, 2)
      await expect(page.locator(HOVER_CARD)).toHaveCount(0)

      // A walk by keys from no selection arrives at the shape: its card stands at the shape, with the pointer off the stage.
      await run(page, 'select.none')
      await expect
        .poll(async () => {
          await pressOrRun(page, 'select.next')
          return selected(page)
        }, `the walk arrives at the shape, ${shown}`)
        .toEqual([REVIEW])
      await expect.poll(() => walkCardStands(page, at), `the card that the keys bring, ${shown}`).toBe('at its shape')
      await run(page, 'select.none')
      await expect(page.locator(HOVER_CARD)).toHaveCount(0)
      await page.mouse.click(middle.x, middle.y)
      await page.mouse.move(2, 2)
      await expect(page.locator(HOVER_CARD)).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })

  test(`${said}: the card of a hover that appears in the nearest corner lies on no part of the shape where the phase shown draws it, flat`, async ({ page }) => {
    // The choice of a new browser: `openApp` keeps "Beside the shape" where nothing is kept under this key.
    await page.addInitScript(() => {
      if (window === window.top && window.localStorage.getItem('superglass.cardAppears') === null) window.localStorage.setItem('superglass.cardAppears', '{"appears":"corner"}')
    })
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    const { drawn } = await carriedBy(page, -NORTH_PX)
    await pressOrRun(page, 'view.fit')
    await viewAtRest(page)

    await restAt(page, await onPage(page, drawn))
    await expect.poll(() => cornerCardStands(page, drawn), 'with "Pilot" shown').toBe('in a corner, off its shape and its dots')
    expect(errors).toEqual([])
  })

  test(`${said}: the menu asked by its key and a right click on a handle of the selection go by the shape where the phase shown draws it, flat, at each press on a phase`, async ({ page }) => {
    const errors = await openApp(page, EXAMPLE + shell)
    await viewAtRest(page)
    const { first, drawn } = await carriedBy(page, -NORTH_PX, -WEST_PX)
    await pressOrRun(page, 'view.fit')
    await viewAtRest(page)

    for (const [phase, at, left] of [
      ['Pilot', drawn, first],
      ['Today', first, drawn],
    ] as const) {
      const shown = `with "${phase}" shown`
      await show(page, phase)
      expect(await selected(page)).toEqual([REVIEW])
      await page.mouse.move(2, 2)

      // The menu by its key opens with its point at the middle of the shape where it is drawn: an upright edge of it stands there.
      const [middle, away] = [await onPage(page, at), await onPage(page, left)]
      await pressOrRun(page, 'stage.menu')
      await expect(shapeMenu(page)).toBeVisible()
      const byKey = (await shapeMenu(page).boundingBox())!
      expect(edgeApart(byKey, away) - edgeApart(byKey, middle), `the menu by its key stands at the shape as drawn, ${shown}`).toBeGreaterThan(Math.abs(middle.x - away.x) / 2)
      await page.keyboard.press('Escape')
      await expect(shapeMenu(page)).toHaveCount(0)

      // The corner handle on the sides away from the place where the shape is not drawn: out of the reach of a frame there.
      const body = await bodyOnPage(page, at)
      const handle = { x: middle.x < away.x ? body.x : body.x + body.width, y: middle.y < away.y ? body.y : body.y + body.height }
      expect(outside(await bodyOnPage(page, left), handle), `the handle lies out of the reach of a frame at the other place, ${shown}`).toBeGreaterThan(HANDLE_REACH_PX)
      await restAt(page, handle)
      await expect.poll(() => onHandle(page), `a handle has the pointer, ${shown}`).toBe(true)
      await page.mouse.click(handle.x, handle.y, { button: 'right' })
      await expect(shapeMenu(page), `a right click on a handle opens the menu of the shape, ${shown}`).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(shapeMenu(page)).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })
}
