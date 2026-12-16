import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { landsInTheMiddle, landsWhereThePointerIs, SHAPE } from '../src/factory/words/leanLines.ts'
import { ENTER_WORD, lastNodeIds, nodeCount, nodePosition, openApp, settled, shapeOnPage, stageCentre, stageKnowsOfPointer, viewAtRest } from './helpers.ts'

/*
 * WHERE Return LANDS A SHAPE FROM THE LIST OF SHAPES OF THE SIMPLE UI, AND WHAT THE LINE UNDER ITS FIELD SAYS OF
 * IT, while the list is opened by the keys and the pointer rests on the drawing: on a plain diagram with a few
 * shapes, at 1280 x 720, by real keys and a real pointer. The pointer rests on one of two spots, each clear of
 * every shape: one that the open list leaves in sight, and one that the list covers. A landing is read on the
 * drawing, in its own units: the view glides once a shape has landed, so its place on the page moves. The
 * line's words are read from their file, never typed here.
 */

test.use({ viewport: { width: 1280, height: 720 } })

type Spot = { x: number; y: number }
/** A place on the drawing's ground, in the drawing's own units. */
type Ground = { x: number; z: number }

/** A plain diagram in the simple UI, with a few shapes on it. */
const PLAIN_WITH_SHAPES = 'shell=lean&app=basic&sample=tiny&mode=2d'
const STAGE = '[data-testid="stage"]'
const LINE = '[data-testid="lean-tools"]'
/** The list of shapes: its panel, its field, its rows, and the line under the field that says where Return lands the lit kind. */
const LIST = '.lean-shapes'
const FIELD = `${LIST} input`
const ROWS = `${LIST} [role="option"]`
const LANDS = `${LIST} .lean-shapes__lands`
/** The field of a shape's name while it is open on the drawing. */
const NAME = '[data-testid="label-editor"] textarea'
/** The middle of every shape of the drawing, on the page. */
const shapesOnPage = async (page: Page): Promise<Spot[]> => {
  const ids = await lastNodeIds(page, await nodeCount(page))
  return Promise.all(ids.map((id) => shapeOnPage(page, id)))
}

/** One step of the drawing's grid, in the drawing's own units: a shape that lands is snapped to it. */
const gridStep = (page: Page): Promise<number> => page.evaluate(() => window.__app.useDoc.getState().doc.settings.gridSize as number)

/** Where a spot of the page is on the drawing's ground, in the drawing's own units. */
const onDrawing = (page: Page, spot: Spot): Promise<Ground> =>
  page.evaluate(({ x, y }) => {
    const camera = window.__app.bridge.root!.camera
    camera.updateMatrixWorld()
    const rect = window.__app.bridge.root!.gl.domElement.getBoundingClientRect()
    const through = camera.position.clone().set(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2, 0.5).unproject(camera)
    const flat = 'isOrthographicCamera' in camera
    const from = flat ? through : camera.position.clone()
    const along = flat ? camera.getWorldDirection(camera.position.clone()) : through.clone().sub(from)
    const reach = -from.y / along.y
    return { x: from.x + along.x * reach, z: from.z + along.z * reach }
  }, spot)

/** The spot of a box that is farthest from every place in `clearOf`, `inside` px inside its edges. */
function clearSpot(box: { left: number; top: number; right: number; bottom: number }, clearOf: Spot[], inside: number): Spot {
  let best = { x: box.left + inside, y: box.top + inside }
  let room = -1
  for (let x = box.left + inside; x <= box.right - inside; x += 20) {
    for (let y = box.top + inside; y <= box.bottom - inside; y += 20) {
      const least = Math.min(...clearOf.map((one) => Math.hypot(one.x - x, one.y - y)))
      if (least > room) [best, room] = [{ x, y }, least]
    }
  }
  return best
}

/** The pointer comes to rest on a spot of the drawing, and the stage knows of it. */
async function restsOn(page: Page, spot: Spot): Promise<void> {
  await page.mouse.move(spot.x + 30, spot.y + 10)
  await page.mouse.move(spot.x, spot.y)
  await stageKnowsOfPointer(page)
}

/** The list of shapes opened by the keys alone: the round of the window's parts until the keyboard is on “Shape…”, then Return. The pointer is not moved. */
async function openedByKeys(page: Page): Promise<void> {
  const onShape = () => page.evaluate((line) => (document.activeElement?.closest(line) ? document.activeElement.querySelector('.k-btn__label')?.textContent : null), LINE)
  for (let n = 0; n < 10 && (await onShape()) !== SHAPE; n++) {
    await page.keyboard.press('Alt+ControlOrMeta+.')
    await settled(page)
  }
  expect(await onShape(), 'the keyboard is on the tool line’s button').toBe(SHAPE)
  await page.keyboard.press('Enter')
}

/** The page as it opens, at rest, with the pointer resting on a spot of the drawing: the list is then opened by the keys. Answers where that spot is on the drawing. */
async function listOpenedOver(page: Page, spot: Spot): Promise<Ground> {
  await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  await restsOn(page, spot)
  const ground = await onDrawing(page, spot)
  await openedByKeys(page)
  return ground
}

/** A word is typed and Return lands the lit kind: one shape more, its name open. Answers where it stands on the drawing. */
async function landed(page: Page): Promise<Ground> {
  const before = await nodeCount(page)
  await page.keyboard.type('person')
  await expect(page.locator(ROWS).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator(NAME)).toBeVisible()
  expect(await nodeCount(page)).toBe(before + 1)
  return nodePosition(page, (await lastNodeIds(page, 1))[0])
}

test('the list of shapes, opened by the keys while the pointer rests on the drawing, says where Return lands the shape, and it lands there: where the pointer is while the list leaves that spot in sight, in the middle of what is in sight while the list covers it or the pointer has gone onto the list', async ({ page }) => {
  const errors = await openApp(page, PLAIN_WITH_SHAPES)
  await viewAtRest(page)
  // The two spots, by the box of the list at a first opening: A at its right, B under it.
  const centre = await stageCentre(page)
  await restsOn(page, centre)
  await openedByKeys(page)
  const list = (await page.locator(LIST).boundingBox())!
  const stage = (await page.locator(STAGE).boundingBox())!
  const taken = [...(await shapesOnPage(page)), centre]
  const A = clearSpot({ left: list.x + list.width + 20, top: stage.y, right: stage.x + stage.width, bottom: stage.y + stage.height }, taken, 120)
  const B = clearSpot({ left: Math.max(list.x, stage.x), top: Math.max(list.y, stage.y), right: list.x + list.width, bottom: Math.min(list.y + list.height, stage.y + stage.height) }, taken, 60)
  const step = await gridStep(page)
  const [underThePointer, inTheMiddle] = [landsWhereThePointerIs(ENTER_WORD), landsInTheMiddle(ENTER_WORD)]
  /** Onto the field of the list, with no press. */
  const ontoTheField = async (): Promise<void> => {
    const field = (await page.locator(FIELD).boundingBox())!
    await page.mouse.move(field.x + field.width / 2, field.y + field.height / 2)
  }

  // A, which the list leaves in sight: the line follows the pointer onto the list and back, and Return lands the shape at A.
  const groundA = await listOpenedOver(page, A)
  await expect(page.locator(LANDS)).toHaveText(underThePointer)
  await ontoTheField()
  await expect(page.locator(LANDS)).toHaveText(inTheMiddle)
  await page.mouse.move(A.x, A.y)
  await expect(page.locator(LANDS)).toHaveText(underThePointer)
  const atA = await landed(page)
  expect([Math.abs(atA.x - groundA.x) <= step, Math.abs(atA.z - groundA.z) <= step], `at A ${JSON.stringify([groundA, atA])}`).toEqual([true, true])

  // A again, the pointer gone onto the field before the Return: the shape lands in the middle of what is in sight.
  await listOpenedOver(page, A)
  await expect(page.locator(LANDS)).toHaveText(underThePointer)
  await ontoTheField()
  await expect(page.locator(LANDS)).toHaveText(inTheMiddle)
  const middle = await landed(page)
  expect(Math.hypot(middle.x - groundA.x, middle.z - groundA.z), 'clear of A').toBeGreaterThan(2 * step)

  // B, which the list covers: the line says the middle, and the shape lands at that same place, clear of B.
  const groundB = await listOpenedOver(page, B)
  await expect(page.locator(LANDS)).toHaveText(inTheMiddle)
  const atB = await landed(page)
  expect(atB, 'the middle of what is in sight is one place').toEqual(middle)
  expect(Math.hypot(atB.x - groundB.x, atB.z - groundB.z), 'clear of B').toBeGreaterThan(2 * step)
  expect(errors).toEqual([])
})
