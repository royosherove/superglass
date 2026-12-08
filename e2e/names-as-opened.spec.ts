import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/*
 * The readable names at a view the app itself made: the same drawing at the
 * same view shows the same names in the same places, whichever way the view came there. Two looks saw names at
 * rest where the WAY had put them: over their shapes, across a connector, after "Add phases to this drawing" (a
 * bar passed over their place while the panel came, and the rest kept what the glide carried there), and after a
 * drawing was closed and opened again from "Recent" (its names came while its view was still on its way). And on
 * the way itself: while the stage still waited for its new size, a name went over its
 * shape for a bar that only passed, stood there whole for a tenth of a second and more, and went back at the rest.
 *
 * The names are read from the page's own record of each (`userData` of every plate, and of their group, in
 * src/scene/names/ShapeNames.tsx), in every frame: what a test asks a few times a second misses a name that
 * goes and comes between two asks.
 */

/** Each readable name the page draws, by its shape's name: the place it stands at and where, as `under@563,324`. */
type Names = Record<string, string>

/** A stretch of frames that showed the same thing. */
interface Stood {
  /** The names that are drawn whole. */
  names: Names
  /** None of the names is still coming or going. */
  whole: boolean
  /** How the camera stands. */
  pose: string
  /** How many layouts were made as an opening is because the camera came to rest where the app put it. */
  arrivals: number
  /** The first and the last frame of the stretch, in ms of the page's clock, and how many frames it has. */
  since: number
  until: number
  frames: number
}

/** From now on the page keeps what every frame shows of the names (`window.namesStood`), stretch by stretch. */
const watchNames = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const stood: Stood[] = []
    ;(window as unknown as { namesStood: Stood[] }).namesStood = stood
    const look = () => {
      const { bridge, useDoc } = window.__arch3d
      const group = bridge.root!.scene.getObjectByName('shape-names')
      const nodes = useDoc.getState().doc.nodes as Record<string, { label?: string }>
      const names: Names = {}
      let whole = true
      for (const plate of group?.children ?? []) {
        if (!plate.name.startsWith('name:') || !plate.visible || !plate.userData.box) continue
        if (plate.userData.shown < 1) whole = false
        else names[nodes[plate.name.slice(5)]?.label ?? plate.name] = `${plate.userData.place}@${Math.round(plate.userData.box.x)},${Math.round(plate.userData.box.y)}`
      }
      const now = { names, whole, pose: JSON.stringify(bridge.camera?.getPose() ?? null), arrivals: Number(group?.userData.arrivals ?? 0) }
      const last = stood.at(-1)
      const at = performance.now()
      if (last && JSON.stringify([last.names, last.whole, last.pose, last.arrivals]) === JSON.stringify([now.names, now.whole, now.pose, now.arrivals])) {
        last.until = at
        last.frames += 1
      } else stood.push({ ...now, since: at, until: at, frames: 1 })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

/** How long the names have to stand whole and unchanged before they are said to be at rest: longer than the 0.2 s after which the stage lays them out at rest and the 0.15 s a name takes to come. */
const AT_REST = { frames: 40, ms: 700 }

/** The names once they are at rest: whole and where they stood, with the camera where it stood, for forty frames in a row and no less than 0.7 s. */
async function namesAtRest(page: Page): Promise<Names> {
  const rested = await page.waitForFunction(
    ({ frames, ms }) => {
      const last = (window as unknown as { namesStood: Stood[] }).namesStood.at(-1)
      return last && last.whole && last.frames >= frames && last.until - last.since >= ms ? last.names : null
    },
    AT_REST,
    { timeout: 20_000 },
  )
  return (await rested.jsonValue()) as Names
}

/** What changed while the stage was left alone for so long: a name that left its place, a view that moved, one more layout made as an opening is. Nothing, on a stage that rests. */
async function changesIn(page: Page, ms: number): Promise<string[]> {
  const from = await stretchNow(page)
  await page.waitForTimeout(ms)
  return page.evaluate(
    (first) =>
      (window as unknown as { namesStood: Stood[] }).namesStood
        .slice(first)
        .slice(1)
        .map((now) => `${JSON.stringify(now.names)} with ${now.arrivals} layouts as opened, the camera at ${now.pose}`),
    from,
  )
}

/** The stretch the page's watch is in now: what comes after it came after this moment. */
const stretchNow = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { namesStood: Stood[] }).namesStood.length - 1)

/** The sides of its shape each name stood whole at, one after the other, in the frames since a stretch: `['under', 'over', 'under']` for a name that went over its shape and back. */
const sidesSince = (page: Page, from: number): Promise<Record<string, string[]>> =>
  page.evaluate((first) => {
    const sides: Record<string, string[]> = {}
    for (const stretch of (window as unknown as { namesStood: Stood[] }).namesStood.slice(first)) {
      for (const [name, at] of Object.entries(stretch.names)) {
        const side = at.split('@')[0]
        const stood = (sides[name] ??= [])
        if (stood.at(-1) !== side) stood.push(side)
      }
    }
    return sides
  }, from)

/** The names that changed sides more often than `most` times, each with its sides: `Slack: over, under`. */
const changedMoreThan = (sides: Record<string, string[]>, most: number): string[] =>
  Object.entries(sides)
    .filter(([, stood]) => stood.length - 1 > most)
    .map(([name, stood]) => `${name}: ${stood.join(', ')}`)

const titleOf = (page: Page, id: string) =>
  page.evaluate((command) => (window.__arch3d.allCommands() as Array<{ id: string; title: string }>).find((one) => one.id === command)!.title, id)

/** A command by the list of commands, as a person asks for it: Cmd+K, its title typed, Return. */
async function ask(page: Page, id: string): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await page.keyboard.type(await titleOf(page, id))
  await expect(page.locator('.palette__rows [role="option"]').first()).toHaveAttribute('data-command', id)
  await page.keyboard.press('Enter')
}

/** "Add phases to this drawing", and the view "Phases" at its place: the glide over, and the second framing where the view makes one. */
async function addPhases(page: Page): Promise<void> {
  await ask(page, 'phase.start')
  await expect(page.getByTestId('phase-card').first()).toBeVisible()
  await viewAtRest(page)
  await viewAtRest(page)
}

/** The names of a drawing that has just come onto the stage, once they are drawn whole: what a person sees before their first move. */
const namesWhole = (page: Page) =>
  page.waitForFunction(
    () => {
      const last = (window as unknown as { namesStood: Stood[] }).namesStood.at(-1)
      return last !== undefined && last.whole && Object.keys(last.names).length > 0
    },
    null,
    { timeout: 15_000 },
  )

/** The opening is over once the names' group says that the next drawing keeps what this one laid out. */
const openingOver = (page: Page) =>
  page.waitForFunction(() => window.__arch3d.bridge.root!.scene.getObjectByName('shape-names')?.userData.fresh === false, null, { timeout: 15_000 })

/** The names as a page that has shown nothing lays them out at the view it stands at: flat and 3D are two stages to the names, so there and back nothing is kept. */
async function namesAsOpened(page: Page): Promise<Names> {
  const back = await page.evaluate(() => window.__arch3d.useUI.getState().viewMode)
  await page.evaluate((mode) => window.__arch3d.runCommand(mode === '2d' ? 'view.3d' : 'view.2d'), back)
  await viewAtRest(page)
  await page.evaluate((mode) => window.__arch3d.runCommand(mode === '2d' ? 'view.2d' : 'view.3d'), back)
  await viewAtRest(page)
  await openingOver(page)
  return namesAtRest(page)
}

const zoom = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().zoomPercent)

test.describe('at 1280 x 720', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('after "Add phases to this drawing" the thirteen names rest where they stand when the same drawing is opened at that view', async ({ page }) => {
    await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
    await watchNames(page)
    await addPhases(page)
    const rested = await namesAtRest(page)
    const at = await zoom(page)

    const opened = await namesAsOpened(page)
    expect(await zoom(page), 'flat again, the view is the one the names rested at').toBe(at)
    expect(Object.keys(opened)).toHaveLength(13)
    expect(rested).toEqual(opened)
  })

  for (const mode of ['2d', '3d']) {
    test(`${mode}: on the way to that rest no name goes to another side of its shape and back`, async ({ page }) => {
      await openApp(page, `sample=ticket-to-pull-request&mode=${mode}`)
      await watchNames(page)
      await openingOver(page)
      await namesAtRest(page)
      const asked = await stretchNow(page)
      await addPhases(page)
      await namesAtRest(page)
      // As the panel comes, the bars at the stage's foot pass over the names of the row above them: such a name gives way and comes again.
      expect(changedMoreThan(await sidesSince(page, asked), 1), 'a name that changed sides twice on its way').toEqual([])
    })
  }
})

test.describe('the first move after a drawing opens', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  // For 2.5 s after a drawing has come onto the stage nothing is kept from one drawing to the next (it is still arriving): a move the
  // person made in those seconds ended with the new view laid out from the order alone, five names on another side of their shapes.
  // On a machine so slow that the notch comes after the opening, the row holds what stillness holds.
  test('one notch of the wheel as the first thing ends with every name on the side of its shape it had', async ({ page }) => {
    await openApp(page, 'sample=ai-software-factory&mode=2d')
    await watchNames(page)
    await namesWhole(page)
    const stage = (await page.getByTestId('stage').boundingBox())!
    await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2, { steps: 3 })
    const turned = await stretchNow(page)
    await page.mouse.wheel(0, -100)
    await viewAtRest(page)
    await namesAtRest(page)
    expect(changedMoreThan(await sidesSince(page, turned), 0), 'a name that changed sides as the person’s first move ended').toEqual([])
  })
})

test.describe('a drawing closed and opened again', () => {
  test.use({ viewport: { width: 1280, height: 720 } })

  test('from "Recent" shows its names where they stood before the close, each at its place from the moment it is drawn whole', async ({ page }) => {
    await openApp(page, 'sample=ai-software-factory&mode=2d')
    await watchNames(page)
    // One step of an arrow key: the drawing has a change, so "Recent" has it once its tab is closed.
    const moved = await page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.nodes as Record<string, { id: string; label?: string }>).find((node) => node.label === 'Review agent')!.id)
    const shape = await shapeOnPage(page, moved)
    await page.mouse.click(shape.x, shape.y)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
    const stage = (await page.getByTestId('stage').boundingBox())!
    await page.mouse.move(stage.x + 24, stage.y + 24, { steps: 4 })
    // A second drawing in a tab of its own, and back to the first: the strip of tabs stands, as it does when the drawing is
    // opened again. A tab keeps its view, so the drawing is fitted to the stage the strip leaves: the view it opens at.
    await ask(page, 'tabs.new')
    await ask(page, 'tabs.next')
    await ask(page, 'view.fit')
    await viewAtRest(page)
    const before = await namesAtRest(page)
    const at = await zoom(page)

    await ask(page, 'tabs.close')
    const closed = await stretchNow(page)
    await ask(page, 'file.recent.1')
    await expect.poll(() => page.evaluate(() => window.__arch3d.useDoc.getState().doc.name)).toBe('AI software factory')
    await viewAtRest(page)
    const after = await namesAtRest(page)
    expect(await zoom(page), 'the drawing is opened again at the view it was closed at').toBe(at)
    expect(after).toEqual(before)
    expect(changedMoreThan(await sidesSince(page, closed), 0), 'a name that stood on one side of its shape as the drawing came and rests on another').toEqual([])
  })
})

for (const [width, height] of [
  [1280, 720],
  [1440, 820],
] as const) {
  test.describe(`at ${width} x ${height}`, () => {
    test.use({ viewport: { width, height } })

    for (const sample of ['ticket-to-pull-request', 'ai-software-factory']) {
      for (const mode of ['2d', '3d']) {
        test(`${sample}, ${mode}: once the names rest after "Add phases to this drawing", no name changes place for three seconds, the view stays and no layout more is made as an opening is`, async ({ page }) => {
          await openApp(page, `sample=${sample}&mode=${mode}`)
          await watchNames(page)
          await addPhases(page)
          await namesAtRest(page)
          expect(await changesIn(page, 3000)).toEqual([])
        })
      }
    }
  })
}
