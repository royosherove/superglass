import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnAt, nodePosition, onPage, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { pressOrRun } from './keys.ts'
import { selected, win } from './phasesWindow.ts'

/**
 * The marker on what is selected and a start flag stand at a shape where the phase shown draws it. On the
 * example "Ticket to pull request in three phases", in the view "Phases", in both interfaces, flat and in 3D,
 * with a real pointer: "Review" is made a start through the document, then dragged south of its row with
 * "Pilot" shown, so it stands there from "Pilot" on and stays selected. Both marks are read from the scene, in
 * pixels of the page, after each press on a phase, with no key and no move of the pointer in between.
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
/** The tip of the marker stands this near the middle of the upper edge of its shape, at every zoom: 8 px over the edge, or over the name where the name stands there. */
const MARKER_NEAR_PX = 50
/** The box of a flag stands this near the middle of its shape: a flag stands at a corner. */
const FLAG_NEAR_PX = 90
const AT_ITS_SHAPE = { marker: 'at its shape', flag: 'at its shape' }
const CLEAR_AND_TOLD = { bar: 'clear of its shape', room: 'told the shape as drawn' }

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

/** "Review" carried south of its row by the pointer with "Pilot" shown, selected still: where the file keeps it and where it is drawn from "Pilot" on. */
async function carriedSouth(page: Page): Promise<{ first: Place; drawn: Place }> {
  await show(page, 'Pilot')
  const grip = await shapeOnPage(page, REVIEW)
  await page.mouse.move(grip.x, grip.y)
  await page.mouse.down()
  await page.mouse.move(grip.x, grip.y + SOUTH_PX / 2, { steps: 4 })
  await page.mouse.move(grip.x, grip.y + SOUTH_PX, { steps: 4 })
  await page.mouse.up()
  await viewAtRest(page)
  return { first: await nodePosition(page, REVIEW), drawn: (await drawnAt(page, REVIEW))! }
}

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
}
