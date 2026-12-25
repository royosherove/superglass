import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { DASHES_MOVE, DASHES_STAND, MOVEMENT_NOT_DRAWN, MOVING_DASHES, NO_DASHES_TO_MOVE } from '../src/ui/inspector/movingDashesWords.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * The row "Moving dashes" of a selected connector, pressed by a real pointer: where it stands, that On makes the
 * dashes travel and Off makes them stand (read from the offset that the stage hands the line), what it says of a
 * solid line that is set to move, and the room its words take at the usual and at the largest text.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The names of the rows beside it, as the panel shows them. */
const DASHES = 'Dashes'
const SOLID = 'Solid'
const TEXT_SIZE_KEY = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

/** A tram depot: four stops in a row, a dashed track, a dotted cable and a solid rail between them. */
const STOPS = ['shed', 'wash', 'siding', 'gate']
const TRACK = 'track'
const CABLE = 'cable'
const RAIL = 'rail'
const JOINS = [
  { id: TRACK, from: 'shed', to: 'wash', dash: 'dashed' },
  { id: CABLE, from: 'wash', to: 'siding', dash: 'dotted' },
  { id: RAIL, from: 'siding', to: 'gate', dash: 'solid' },
]

/** Opens the depot: the shapes are copies of a shape of the opened example, each at its own place. */
async function depot(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(
    ([stops, joins]) => {
      const { doc, setDocument } = window.__app.useDoc.getState()
      const like = Object.values(doc.nodes as Record<string, object>)[0]
      const nodes = Object.fromEntries(stops.map((id, at) => [id, { ...like, id, label: id, position: { x: (at - 1.5) * 320, z: 0 }, lift: 0 }]))
      const edges = Object.fromEntries(
        joins.map(({ id, from, to, dash }) => [
          id,
          { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'straight', label: '', style: { color: 'auto', width: 2.5, dash, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1 } },
        ]),
      )
      setDocument({ ...doc, name: 'The depot at night', nodes, edges, views: [] } as never)
    },
    [STOPS, JOINS] as const,
  )
  await page.waitForFunction((id) => window.__app.bridge.root!.scene.getObjectByName(`edge:${id}`) !== undefined, RAIL)
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  return errors
}

const styleOf = (page: Page, id: string) => page.evaluate((edge) => window.__app.useDoc.getState().doc.edges[edge].style as { dash: string; animate?: string }, id)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)

/** Where the dashes of a connector begin now, as the stage hands it to the line. */
const offsetOf = (page: Page, id: string): Promise<number> =>
  page.evaluate((edge) => {
    const line = window.__app.bridge.root!.scene.getObjectByName(`edge:${edge}`)!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any
    return line.material.dashOffset as number
  }, id)

/** Waits, looking in every frame, until the dashes of this connector begin elsewhere than at `from`. */
const travelsOn = (page: Page, id: string, from: number) =>
  page.waitForFunction(
    ([edge, was]) => {
      const line = window.__app.bridge.root!.scene.getObjectByName(`edge:${edge}`)!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any
      return line.material.dashOffset !== was
    },
    [id, from] as const,
  )

/** Lets this many frames of the page pass. */
const framesPass = (page: Page, frames: number) =>
  page.evaluate(
    (count) =>
      new Promise<void>((done) => {
        let left = count
        const next = () => (left-- > 0 ? requestAnimationFrame(next) : done())
        requestAnimationFrame(next)
      }),
    frames,
  )

/** A press on a connector where the pointer meets it between its two shapes. */
async function press(page: Page, id: string): Promise<void> {
  const { from: source, to: target } = JOINS.find((join) => join.id === id)!
  const [from, to] = [await shapeOnPage(page, source), await shapeOnPage(page, target)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  let met = false
  for (let step = 1; step < steps && !met; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    met = (await ui<string | null>(page, 'hoveredEdgeId')) === id
  }
  expect(met, `the pointer meets the connector ${id} between its two shapes`).toBe(true)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')).toEqual({ nodeIds: [], edgeIds: [id] })
}

const bar = (page: Page) => page.locator('.insp__scroll')
/** The row of this name in the panel of what is selected. */
const row = (page: Page, name: string) => bar(page).locator('.k-field', { has: page.locator('.k-field__label', { hasText: new RegExp(`^${name}$`) }) })
const choice = (page: Page, name: string) => row(page, MOVING_DASHES).getByRole('radio', { name, exact: true })

/** The look of the pressed connector is in sight: its fold is opened where it is closed. */
async function lookOpen(page: Page): Promise<void> {
  const fold = bar(page).locator('.k-section__toggle:visible', { hasText: /^Look$/ }).last()
  await expect(fold).toBeVisible()
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
  await expect(row(page, DASHES)).toHaveCount(1)
}

/** The names of the rows of the panel, in their order. */
const rowNames = (page: Page) => bar(page).locator('.k-field__label').allTextContents()

interface Room {
  bar: number
  row: number
  label: number
  hint: number | null
  labelLines: number
  hintLines: number
  wordsWhole: boolean
  /** The row lies between the two edges of the panel. */
  within: boolean
  /** How wide the panel's content is, which is what a sideways scroll would show. */
  reach: number
}

/** What the row takes of the panel, in px and in lines, and whether each of its words stands whole on one line. */
const roomOf = (field: Locator): Promise<Room> =>
  field.evaluate((element) => {
    const tops = (range: Range) => new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size
    const linesOf = (within: Element) => {
      const range = document.createRange()
      range.selectNodeContents(within)
      return tops(range)
    }
    /** No word is broken over two lines and none runs out of its box. */
    const whole = (within: Element) => {
      const texts = document.createTreeWalker(within, NodeFilter.SHOW_TEXT)
      for (let text = texts.nextNode(); text; text = texts.nextNode()) {
        for (const word of text.textContent!.matchAll(/\S+/g)) {
          const range = document.createRange()
          range.setStart(text, word.index)
          range.setEnd(text, word.index + word[0].length)
          if (tops(range) !== 1) return false
        }
      }
      return within.scrollWidth <= within.clientWidth
    }
    const label = element.querySelector('.k-field__label')!
    const hint = element.querySelector('.k-field__hint')
    const panel = element.closest('.insp__scroll')!
    const said = [label, ...element.querySelectorAll('[role="radio"]'), ...(hint ? [hint] : [])]
    const px = (of: Element) => Math.round(of.getBoundingClientRect().width)
    const [box, around] = [element.getBoundingClientRect(), panel.getBoundingClientRect()]
    return {
      bar: px(panel),
      row: px(element),
      label: px(label),
      hint: hint ? px(hint) : null,
      labelLines: linesOf(label),
      hintLines: hint ? linesOf(hint) : 0,
      wordsWhole: said.every(whole),
      within: box.left >= around.left && box.right <= around.right,
      reach: panel.scrollWidth,
    }
  })

test('Moving dashes stands under Dashes of a pressed dashed connector; On makes its dashes travel in one step of Undo and Off makes them stand; a solid connector has no such row, and a moving line made solid says why it stands', async ({ page }) => {
  const errors = await depot(page)

  // A real press on the dashed connector: the row stands straight under Dashes, Off lit, with no sentence.
  await press(page, TRACK)
  await lookOpen(page)
  await expect(row(page, MOVING_DASHES)).toHaveCount(1)
  const names = await rowNames(page)
  expect(names[names.indexOf(DASHES) + 1]).toBe(MOVING_DASHES)
  await expect(choice(page, DASHES_STAND)).toHaveAttribute('aria-checked', 'true')
  await expect(row(page, MOVING_DASHES).locator('.k-field__hint')).toHaveCount(0)

  // On: the drawing says the word in one step of Undo, and the dashes of the connector, still selected, travel.
  const steps = await undoSteps(page)
  const stood = await offsetOf(page, TRACK)
  await choice(page, DASHES_MOVE).click()
  await expect(choice(page, DASHES_MOVE)).toHaveAttribute('aria-checked', 'true')
  expect([(await styleOf(page, TRACK)).animate, await undoSteps(page)]).toEqual(['march', steps + 1])
  await travelsOn(page, TRACK, stood)
  await travelsOn(page, TRACK, await offsetOf(page, TRACK))

  // Off: the key is gone and the dashes begin at the same place over the frames of a rest.
  await choice(page, DASHES_STAND).click()
  await expect(choice(page, DASHES_STAND)).toHaveAttribute('aria-checked', 'true')
  expect(['animate' in (await styleOf(page, TRACK)), await undoSteps(page)]).toEqual([false, steps + 2])
  await settled(page)
  const resting = await offsetOf(page, TRACK)
  await framesPass(page, 40)
  expect(await offsetOf(page, TRACK)).toBe(resting)

  // The dotted connector has the row; the solid one, which says nothing, has none.
  await press(page, CABLE)
  await expect(row(page, MOVING_DASHES)).toHaveCount(1)
  await press(page, RAIL)
  await expect(row(page, DASHES)).toHaveCount(1)
  await expect(row(page, MOVING_DASHES)).toHaveCount(0)

  // A line that is set to move and is then made solid keeps the row, On lit, and says whole why it stands.
  await press(page, TRACK)
  await choice(page, DASHES_MOVE).click()
  await row(page, DASHES).getByRole('radio', { name: SOLID, exact: true }).click()
  expect(await styleOf(page, TRACK)).toMatchObject({ dash: 'solid', animate: 'march' })
  await expect(choice(page, DASHES_MOVE)).toHaveAttribute('aria-checked', 'true')
  const hint = row(page, MOVING_DASHES).locator('.k-field__hint')
  await expect(hint).toHaveText(NO_DASHES_TO_MOVE)
  await hint.scrollIntoViewIfNeeded()
  await expect(hint).toBeInViewport({ ratio: 1 })
  expect((await roomOf(row(page, MOVING_DASHES))).wordsWhole).toBe(true)

  expect(errors).toEqual([])
})

const ROOMS = [
  { text: USUAL.step, told: 'the usual text', labelLines: 1, sentenceLines: 2 },
  { text: LARGEST, told: 'the largest text', labelLines: 2, sentenceLines: 4 },
]

for (const { text, told, labelLines, sentenceLines } of ROOMS) {
  test(`the room of Moving dashes at ${told}: no word of its label, its choices or its sentences is cut, the label takes ${labelLines} line(s) at the most and a sentence ${sentenceLines}, and the panel grows no wider`, async ({ page }, info) => {
    if (text !== USUAL.step) {
      await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE_KEY, text] as const)
    }
    const errors = await depot(page)
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')).toBe(text)
    // How wide the panel's content is without the row: on the solid connector, which has none.
    await press(page, RAIL)
    await lookOpen(page)
    const reach = await bar(page).evaluate((panel) => panel.scrollWidth)
    await press(page, TRACK)
    const field = row(page, MOVING_DASHES)
    await expect(field).toHaveCount(1)

    const rooms: Record<string, Room> = { [DASHES_STAND]: await roomOf(field) }
    await choice(page, DASHES_MOVE).click()
    await row(page, DASHES).getByRole('radio', { name: SOLID, exact: true }).click()
    await expect(field.locator('.k-field__hint')).toHaveText(NO_DASHES_TO_MOVE)
    rooms[NO_DASHES_TO_MOVE] = await roomOf(field)
    // A movement that this build draws for no line comes from a file or an agent: laid here through the store.
    await page.evaluate((id) => window.__app.useDoc.getState().updateEdges([id], { style: { animate: 'drift' } }), TRACK)
    await expect(field.locator('.k-field__hint')).toHaveText(MOVEMENT_NOT_DRAWN)
    rooms[MOVEMENT_NOT_DRAWN] = await roomOf(field)
    info.annotations.push({ type: 'room', description: JSON.stringify({ text, rooms }) })

    for (const [state, room] of Object.entries(rooms)) {
      expect([room.wordsWhole, room.within, room.reach, room.labelLines <= labelLines, room.hintLines <= sentenceLines], `${state}: ${JSON.stringify(room)}`).toEqual([true, true, reach, true, true])
    }
    expect(errors).toEqual([])
  })
}
