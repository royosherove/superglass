import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopHeadsAndPlates, homeLoopLabelsDrawn, homeLoopSeenClear, openApp, settled, ui, viewAtRest } from './helpers.ts'
import type { PageBox } from './helpers.ts'

/**
 * The two texts of a loop, on the example of loops in the 3D view: a double click on the arch of a loop opens the
 * field that types a text there, a double click on the dashed line under it opens the field for another text,
 * Undo takes the last one back, and the drawing that the browser keeps still says both after a reload. What is
 * read is what the stage draws: the texts of each loop by its id in the stage's own table, with the trip of each.
 */

/** In Basic, where no card of a first visit stands on the stage after a reload. */
const INTERFACES = { classic: 'app=basic&sample=loops&mode=3d', simple: 'app=basic&sample=loops&mode=3d&shell=lean' }

/** What the field is called for each trip (`TEXT_FIELD` of src/commands/defs/homeLoopWords.ts, whose own row holds the two names to the letter). */
const TEXT_FIELD = { out: 'Loop text, way out', back: 'Loop text, way back' }

type Point = { x: number; y: number }
const field = (page: Page) => page.getByTestId('label-editor')
const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/** The ids of the loops that the stage draws, from its own table. */
const loopIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const all = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): { userData: { homeLoopsDrawn?: Map<string, unknown> } } | undefined }).getObjectByName('home-loops')
    return [...(all?.userData.homeLoopsDrawn?.keys() ?? [])]
  })

/** The texts that the stage draws for one loop once two looks in a row find the same: `trip text`, the way out first. */
async function textsAtRest(page: Page, id: string): Promise<string[]> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = (await homeLoopLabelsDrawn(page)).filter((one) => one.id === id).map((one) => `${one.trip} ${one.text}`).sort().reverse()
    const said = JSON.stringify(now)
    if (said === was) return now
    was = said
    await settled(page)
  }
  throw new Error('The texts that the stage draws on its loops did not come to rest.')
}

/**
 * A loop of the stage with a point of its arch and a point of its dashed line that are each seen clear of every
 * shape, more than 24 pixels from the other part of the loop and from every other loop: a press there is on that part alone.
 */
async function loopSeenApart(page: Page): Promise<{ id: string; onArch: Point; onShadow: Point }> {
  const ids = await loopIds(page)
  const seen = new Map<string, { arch: Point[]; shadow: Point[] }>()
  for (const id of ids) seen.set(id, { arch: await homeLoopSeenClear(page, id, 'line'), shadow: await homeLoopSeenClear(page, id, 'dashes') })
  for (const id of ids) {
    const { arch, shadow } = seen.get(id)!
    const others = ids.filter((other) => other !== id).flatMap((other) => [...seen.get(other)!.arch, ...seen.get(other)!.shadow])
    const alone = (points: Point[], rest: Point[]) => points.find((point) => [...rest, ...others].every((other) => apart(point, other) > 24))
    const [onArch, onShadow] = [alone(arch, shadow), alone(shadow, arch)]
    if (onArch && onShadow) return { id, onArch, onShadow }
  }
  throw new Error('No loop shows a point of its arch and a point of its dashed line apart from everything else.')
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a double click on the arch of a loop and on the dashed line under it types a text on each, a reload keeps both, and Undo takes the last one back (the ${name} interface)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const { id, onArch, onShadow } = await loopSeenApart(page)
    const shapes = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)
    const before = await shapes()
    expect(await textsAtRest(page, id)).toEqual([])

    /** Two clicks there open the field of this name; a word typed and Enter closes it. Answers where the middle of the field was on the page. */
    const typeAt = async (at: Point, named: string, word: string): Promise<Point> => {
      await page.mouse.dblclick(at.x, at.y)
      await expect(field(page)).toBeVisible()
      await expect(field(page).getByRole('textbox')).toHaveAccessibleName(named)
      await expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
      await page.keyboard.type(word)
      const box = (await field(page).boundingBox())!
      await page.keyboard.press('Enter')
      await expect(field(page)).toBeHidden()
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    }

    await test.step('a double click on the arch picks the loop and opens the field over the arch: the word typed there is drawn on the way out, and no box was dropped', async () => {
      const fieldAt = await typeAt(onArch, TEXT_FIELD.out, 'asks')
      expect(await textsAtRest(page, id)).toEqual(['out asks'])
      expect(await shapes()).toBe(before)
      const [drawn] = (await homeLoopLabelsDrawn(page)).filter((one) => one.id === id)
      expect(apart(fieldAt, drawn.onPage)).toBeLessThan(8)
    })

    await test.step('a double click on the dashed line opens the field there for another text: it is drawn on the floor, and the loop says both', async () => {
      const fieldAt = await typeAt(onShadow, TEXT_FIELD.back, 'answers')
      expect(await textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
      expect(await shapes()).toBe(before)
      const drawn = (await homeLoopLabelsDrawn(page)).filter((one) => one.id === id)
      const [out, back] = [drawn.find((one) => one.trip === 'out')!, drawn.find((one) => one.trip === 'back')!]
      expect(apart(fieldAt, back.onPage)).toBeLessThan(8)
      expect(back.at.y).toBeLessThan(out.at.y)
    })

    await test.step('Undo once takes the second text back and leaves the first; Redo lays it again', async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => textsAtRest(page, id)).toEqual(['out asks'])
      await page.keyboard.press('ControlOrMeta+Shift+z')
      await expect.poll(() => textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
    })

    await test.step('the page loaded again with the drawing that the browser kept: both texts stand as before', async () => {
      // An example opened from a link is not kept, by the app's own rule: its drawing is laid into a page of the
      // browser's own, which keeps it.
      const said = await page.evaluate(() => window.__app.useDoc.getState().doc)
      await openApp(page, query)
      await page.evaluate((doc) => {
        window.__app.useDoc.getState().setDocument(doc)
        window.__app.runCommand('view.fit')
      }, said)
      await viewAtRest(page)
      await expect.poll(() => textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
      await page.waitForTimeout(1500)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
      await viewAtRest(page)
      await expect.poll(() => textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
    })

    await test.step('in the 2D view each text lies on its own half of the flat line: two clicks on a text open the field of its trip with its word', async () => {
      await page.evaluate(() => window.__app.useUI.getState().setViewMode('2d'))
      // The camera begins its way to the flat view a frame after it is asked.
      await settled(page)
      await viewAtRest(page)
      await expect.poll(() => textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
      const drawn = (await homeLoopLabelsDrawn(page)).filter((one) => one.id === id)
      expect(drawn[0].at.y).toBe(drawn[1].at.y)
      for (const { trip, text } of drawn) {
        await viewAtRest(page)
        const { onPage } = (await homeLoopLabelsDrawn(page)).find((one) => one.id === id && one.trip === trip)!
        await page.mouse.dblclick(onPage.x, onPage.y)
        await expect(field(page).getByRole('textbox')).toHaveAccessibleName(TEXT_FIELD[trip])
        await expect(field(page).getByRole('textbox')).toHaveValue(text)
        await page.keyboard.press('Enter')
        await expect(field(page)).toBeHidden()
      }
      expect(await textsAtRest(page, id)).toEqual(['out asks', 'back answers'])
    })

    expect(errors).toEqual([])
  })
}

test('in the 2D view a text typed on each half of a loop stands before the arrowhead of its half: both arrowheads are still drawn where they were, no text lies on one, and the field opens over its text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'app=basic&sample=loops&mode=2d')
  await viewAtRest(page)
  const id = 'h_east'
  expect(await loopIds(page)).toContain(id)
  const middleOf = ({ left, right, top, bottom }: PageBox): Point => ({ x: (left + right) / 2, y: (top + bottom) / 2 })
  const meet = (a: PageBox, b: PageBox): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

  // The loop has an arrowhead about the middle of each half: of its way out, then of its way back.
  const before = (await homeLoopHeadsAndPlates(page, id)).heads
  expect(before).toHaveLength(2)
  const WORDS = { out: 'asks the planner', back: 'answers' } as const
  const TRIPS = ['out', 'back'] as const

  await test.step('two clicks on the line of each half, where its arrowhead lies, open the field of that half: a text is typed on each', async () => {
    for (const [at, trip] of TRIPS.entries()) {
      const onLine = middleOf(before[at])
      await page.mouse.dblclick(onLine.x, onLine.y)
      await expect(field(page).getByRole('textbox')).toHaveAccessibleName(TEXT_FIELD[trip])
      await page.keyboard.type(WORDS[trip])
      await page.keyboard.press('Enter')
      await expect(field(page)).toBeHidden()
      // Two clicks on the line of a loop that is picked bend it: the loop is let go, so that the next two open the text of the other half.
      await page.keyboard.press('Escape')
    }
    await expect.poll(() => textsAtRest(page, id)).toEqual([`out ${WORDS.out}`, `back ${WORDS.back}`])
  })

  await test.step('each arrowhead is drawn where it was, and the plate of neither text meets either: each half still says which way it runs', async () => {
    await viewAtRest(page)
    const { heads, plates } = await homeLoopHeadsAndPlates(page, id)
    expect(heads).toHaveLength(2)
    for (const [at, head] of heads.entries()) {
      for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(Math.abs(head[side] - before[at][side]), `arrowhead ${at} ${side}`).toBeLessThan(0.5)
    }
    expect(plates.map((plate) => plate.trip).sort()).toEqual(['back', 'out'])
    for (const plate of plates) {
      for (const [at, head] of heads.entries()) expect(meet(plate, head), `the text of the way ${plate.trip} on arrowhead ${at}: ${JSON.stringify({ plate, head })}`).toBe(false)
    }
    // Each text stands before its arrowhead as its trip runs: the way out runs east here, the way back west.
    const [out, back] = TRIPS.map((trip) => plates.find((plate) => plate.trip === trip)!)
    expect(out.right).toBeLessThan(heads[0].left)
    expect(back.left).toBeGreaterThan(heads[1].right)
  })

  await test.step('two clicks on a text open the field of its trip over the text, where it is drawn', async () => {
    for (const trip of TRIPS) {
      await viewAtRest(page)
      const plate = (await homeLoopHeadsAndPlates(page, id)).plates.find((one) => one.trip === trip)!
      const drawnAt = middleOf(plate)
      await page.mouse.dblclick(drawnAt.x, drawnAt.y)
      await expect(field(page).getByRole('textbox')).toHaveAccessibleName(TEXT_FIELD[trip])
      await expect(field(page).getByRole('textbox')).toHaveValue(WORDS[trip])
      const box = (await field(page).boundingBox())!
      expect(apart({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, drawnAt), `the field of the way ${trip}`).toBeLessThan(2)
      await page.keyboard.press('Enter')
      await expect(field(page)).toBeHidden()
    }
    expect(await textsAtRest(page, id)).toEqual([`out ${WORDS.out}`, `back ${WORDS.back}`])
  })

  expect(errors).toEqual([])
})

/**
 * The example of loops with East moved beside Home, their middles this far apart, and a text on each trip of
 * their loop. On a loop so short a text has no room on its line: it stands across the line in the 2D view and
 * over its place in the 3D view.
 */
async function openShortLoop(page: Page, apartBy: number, mode: '2d' | '3d'): Promise<string[]> {
  const errors = await openApp(page, `app=basic&sample=loops&mode=${mode}`)
  await viewAtRest(page)
  await page.evaluate((x) => {
    const { useDoc, runCommand } = window.__app
    const doc = structuredClone(useDoc.getState().doc)
    doc.nodes.n_east.position = { x, z: 0 }
    useDoc.getState().setDocument(doc)
    useDoc.getState().updateHomeLoop('h_east', { outLabel: 'asks', backLabel: 'answers' })
    runCommand('view.fit')
  }, apartBy)
  await settled(page)
  await viewAtRest(page)
  await expect.poll(() => textsAtRest(page, 'h_east')).toEqual(['out asks', 'back answers'])
  return errors
}

test('two clicks on a text of a loop between near shapes open the field of that text where it is drawn and make no shape: across the line in the 2D view, over the arch and over the dashed line in the 3D view', async ({ page }) => {
  test.setTimeout(180_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  const id = 'h_east'
  const WORDS = { out: 'asks', back: 'answers' } as const
  const middleOf = ({ left, right, top, bottom }: PageBox): Point => ({ x: (left + right) / 2, y: (top + bottom) / 2 })
  const shapes = () => page.evaluate(() => Object.keys(window.__app.useDoc.getState().doc.nodes).length)

  /** Two clicks at the middle of each text as it is drawn: the field of its trip opens over it with its word, the loop is picked, no shape is made and none is selected. */
  const eachTextOpens = async (within: number): Promise<void> => {
    for (const trip of ['out', 'back'] as const) {
      await viewAtRest(page)
      await expect.poll(() => textsAtRest(page, id)).toEqual([`out ${WORDS.out}`, `back ${WORDS.back}`])
      const plate = (await homeLoopHeadsAndPlates(page, id)).plates.find((one) => one.trip === trip)!
      const drawnAt = middleOf(plate)
      await page.mouse.dblclick(drawnAt.x, drawnAt.y)
      await expect(field(page).getByRole('textbox'), `the text of the way ${trip}`).toHaveAccessibleName(TEXT_FIELD[trip])
      await expect(field(page).getByRole('textbox')).toHaveValue(WORDS[trip])
      expect(await shapes(), `shapes after two clicks on the text of the way ${trip}`).toBe(4)
      expect(await ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
      expect(await ui<{ nodeIds: string[] }>(page, 'selection')).toMatchObject({ nodeIds: [] })
      expect(await ui<string | null>(page, 'dialog')).toBeNull()
      const box = (await field(page).boundingBox())!
      expect(apart({ x: box.x + box.width / 2, y: box.y + box.height / 2 }, drawnAt), `the field of the way ${trip}`).toBeLessThan(within)
      await page.keyboard.press('Enter')
      await expect(field(page)).toBeHidden()
      expect(await shapes()).toBe(4)
    }
  }

  const errors: string[] = []
  for (const apartBy of [190, 230, 280]) {
    await test.step(`in the 2D view, the middles of the two shapes ${apartBy} apart`, async () => {
      errors.push(...(await openShortLoop(page, apartBy, '2d')))
      await eachTextOpens(2)
    })
  }

  await test.step('in the 3D view, 190 apart: the text over the arch and the text over the dashed line, which is seen in front of a shape', async () => {
    errors.push(...(await openShortLoop(page, 190, '3d')))
    await eachTextOpens(8)
  })

  expect(errors).toEqual([])
})
