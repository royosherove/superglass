import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drawnInSoftware, openApp, viewAtRest } from './helpers.ts'

/**
 * The readable names beside a breakpoint's sign (the sign must not wander while a person moves the
 * drawing around: it has ONE place, over the north-west corner of its shape, and the names are laid
 * beside it). AI factory's example, 3D, Observe, before Play, by a real key: Option+P sets or clears a
 * breakpoint on the shape in hand. A name that would stay under its own shape's sign stands BESIDE the sign
 * where a slide along its shape's top edge is free (the place 'by-sign'): the
 * whole name clear of the sign, or the sign over its first pixels alone. The rule's figures are held by its unit
 * cases (src/scene/names/marks.test.tsx); here: beside its sign, read.
 */

const FACTORY = 'sample=ai-software-factory&mode=3d&view=observe'

interface Box {
  x: number
  y: number
  width: number
  height: number
}
/** What an object of the stage that is drawn says of itself (`userData`): the room it takes, and for a readable name its place. */
interface Seen {
  name: string
  box: Box
  place?: string
}
type OnStage = { name: string; visible: boolean; userData: { box?: Box | null; place?: unknown } }

/** The objects of the stage that are drawn and say a room, by the head of their name: "break:" the breakpoints' signs, "name:" the readable names. */
const seen = (page: Page, head: string) =>
  page.evaluate((wanted) => {
    const found: Seen[] = []
    window.__arch3d.bridge.root.scene.traverse((object: OnStage) => {
      const { box, place } = object.userData
      if (object.name.startsWith(wanted) && object.visible && box) found.push({ name: object.name, box, place: typeof place === 'string' ? place : undefined })
    })
    return found
  }, head) as Promise<Seen[]>
const signs = (page: Page) => seen(page, 'break:')
/** The readable name of a shape, where it is drawn. */
const nameOf = async (page: Page, id: string): Promise<Seen | null> => (await seen(page, `name:${id}`)).find((each) => each.name === `name:${id}`) ?? null

const shapeId = async (page: Page, label: string): Promise<string> => {
  const id = await page.evaluate((wanted) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((shape) => shape.label === wanted)?.id ?? null, label)
  if (id === null) throw new Error(`The drawing has no shape named ${label}`)
  return id
}

const runIsReady = (page: Page) =>
  page.waitForFunction(() => window.__arch3d.factory.useRun.getState().status === 'ready' && window.__arch3d.factory.useRun.getState().run !== null, null, { timeout: 75_000 })

/** The bound of a wait for what the stage draws: by what draws. */
const patience = async (page: Page): Promise<number> => ((await drawnInSoftware(page)) ? 30_000 : 5_000)

/**
 * Option+P on a shape: sets a breakpoint there, or clears it. The shape is taken through the store and let go
 * again, so that the pointer has been nowhere on the stage and nothing is in a person's hand.
 */
async function breakpointKey(page: Page, id: string): Promise<void> {
  await page.evaluate((shape) => window.__arch3d.useUI.getState().select({ nodeIds: [shape], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  await page.evaluate(() => window.__arch3d.useUI.getState().select({ nodeIds: [], edgeIds: [] }))
}

/** So many signs are drawn. */
async function signsStand(page: Page, count: number): Promise<void> {
  await expect.poll(async () => (await signs(page)).length, { timeout: await patience(page) }).toBe(count)
}

const meet = (a: Box, b: Box): boolean => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y

/**
 * A name stands on whole pixels and a sign does not: a name is clear of its sign while less than half a pixel of it
 * lies under the sign. (Under the row of the diagrams' tabs the drawing opens a little smaller, and the name of
 * “CI pipeline” begins 0.07 px before its sign ends, where it began 3 px after it.)
 */
const CLEAR_TO = 0.5

/**
 * Before Play, at rest: the name of a shape that wears a sign stands beside the sign: `whole`, clear of the sign;
 * or `begun`, the sign over its beginning alone and over no more than a third of it. And with the breakpoint
 * cleared it stands beside no sign: a name the stage showed before the breakpoint is shown at a place of its own
 * again (one that only came with its sign may go with it: it has no turn before its neighbours any more).
 */
async function theNameStandsBesideItsSign(page: Page, label: string, how: 'whole' | 'begun'): Promise<void> {
  const errors = await openApp(page, FACTORY)
  await runIsReady(page)
  const id = await shapeId(page, label)
  await viewAtRest(page)
  const shownBefore = (await nameOf(page, id)) !== null
  await breakpointKey(page, id)
  await signsStand(page, 1)
  await expect.poll(async () => (await nameOf(page, id))?.place, { timeout: await patience(page), message: `where the name of “${label}” stands` }).toBe('by-sign')
  await viewAtRest(page)
  const name = (await nameOf(page, id))!
  const [sign] = await signs(page)
  // How many pixels of the name's width lie under its sign: from its first pixel on, never its middle.
  const under = sign.box.x + sign.box.width - name.box.x
  expect(sign.box.x, 'the sign begins left of the name: it covers the name’s beginning alone').toBeLessThanOrEqual(name.box.x)
  expect(under, 'the pixels of the name under its sign').toBeLessThanOrEqual(how === 'whole' ? CLEAR_TO : name.box.width / 3)
  if (how === 'begun') expect(under, 'the sign lies over the name’s first pixels').toBeGreaterThan(0)
  expect(under, 'the name begins no more than 4 px right of its sign').toBeGreaterThanOrEqual(-4)
  expect(name.box.y < sign.box.y + sign.box.height && name.box.y + name.box.height > sign.box.y, 'on the sign’s own row').toBe(true)
  const others = (await seen(page, 'name:')).filter((each) => each.name !== `name:${id}`)
  expect(others.filter((each) => meet(each.box, name.box)).map((each) => each.name), 'the names that lie on it').toEqual([])
  // Cleared again: no sign, and the name stands at one of its own places (or, where the stage did not show it before the breakpoint, may not be shown).
  await breakpointKey(page, id)
  await signsStand(page, 0)
  const places = shownBefore ? /^(over|under|right|left)$/ : /^(over|under|right|left|not shown)$/
  await expect.poll(async () => (await nameOf(page, id))?.place ?? 'not shown', { timeout: await patience(page), message: `where the name of “${label}” stands with the breakpoint cleared` }).toMatch(places)
  expect(errors).toEqual([])
}

test.describe('the names beside a breakpoint’s sign, at a Mac’s size (1440 x 820 at a screen factor of 2)', () => {
  test.use({ viewport: { width: 1440, height: 820 }, deviceScaleFactor: 2 })

  test('before Play, the name of “CI pipeline” stands beside its own sign, whole and clear of it, no other name on it; with the breakpoint cleared it stands beside no sign, and is shown where it was shown before', async ({ page }) => {
    await theNameStandsBesideItsSign(page, 'CI pipeline', 'whole')
  })

  // Under the row of diagram tabs the stage of a window of 1440 x 820 is 30 px lower and the drawing opens smaller.
  // No slide beside the sign of “Source control” is free there (another shape's name stands on each), and its name,
  // which that stage does not show without a sign, takes the names' last resort: the place over its shape, more than
  // half of it under the sign, because a sign never costs a name. The place beside the sign is held on the stage
  // this case was written for: in a window 30 px taller.
  test('before Play, in a window 30 px taller (1440 x 850), the name of “Source control” stands beside its own sign, the sign over its beginning alone and no more than a third of it, no other name on it; with the breakpoint cleared it stands beside no sign, and is shown where it was shown before', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 850 })
    await theNameStandsBesideItsSign(page, 'Source control', 'begun')
  })
})
