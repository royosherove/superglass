import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { CONNECTOR_HALO_NAME } from '../src/scene/look/names.ts'
import { DASHES_MOVE, DASHES_STAND, MOVING_DASHES } from '../src/ui/inspector/movingDashesWords.ts'
import { NO_GLOW_TO_PULSE, PULSE_OFF, PULSE_ON, PULSING_GLOW } from '../src/ui/inspector/pulsingGlowWords.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { bandStrength, connectorBands } from './glowKit.ts'
import { openApp, settled, shapeOnPage, ui, viewAtRest } from './helpers.ts'

/**
 * The row "Pulsing glow" of a selected connector, pressed by a real pointer: where it stands beside the row of the
 * dashes, that On makes the glow fade and come back and Off makes it stand (read from what the first band of the
 * halo is painted with), that a line moves in one way at a time, what the row says of a line with no glow, and the
 * room its words take at the usual and at the largest text.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The names of the rows beside it, as the panel shows them. */
const DASHES = 'Dashes'
const TRUSTS = 'Trusts'
const TEXT_SIZE_KEY = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

/** A ferry landing after dark: four places in a row; a solid hawser and a dashed gangway that glow, and a solid railing with no glow. */
const PLACES = ['pier', 'ramp', 'deck', 'wheelhouse']
const HAWSER = 'hawser'
const GANGWAY = 'gangway'
const RAILING = 'railing'
const JOINS = [
  { id: HAWSER, from: 'pier', to: 'ramp', dash: 'solid', glow: 0.75 },
  { id: GANGWAY, from: 'ramp', to: 'deck', dash: 'dashed', glow: 0.75 },
  { id: RAILING, from: 'deck', to: 'wheelhouse', dash: 'solid', glow: 0 },
]
/** A dark canvas and a lively colour of the lines, so that every line that glows wears its halo. */
const NIGHT = '#0e2233'
const LAMPLIGHT = '#ffb454'

/** Opens the landing: the shapes are copies of a shape of the opened example, each at its own place. */
async function landing(page: Page): Promise<string[]> {
  const errors = await openApp(page, 'sample=tiny&mode=2d')
  await page.evaluate(
    ([places, joins, night, lamplight]) => {
      const { doc, setDocument } = window.__app.useDoc.getState()
      const like = Object.values(doc.nodes as Record<string, object>)[0]
      const nodes = Object.fromEntries(places.map((id, at) => [id, { ...like, id, label: id, position: { x: (at - 1.5) * 320, z: 0 }, lift: 0 }]))
      const edges = Object.fromEntries(
        joins.map(({ id, from, to, dash, glow }) => [
          id,
          {
            id,
            source: { nodeId: from, side: 'auto' },
            target: { nodeId: to, side: 'auto' },
            routing: 'straight',
            label: '',
            style: { color: lamplight, width: 2.5, dash, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1, ...(glow > 0 ? { glow } : {}) },
          },
        ]),
      )
      setDocument({ ...doc, name: 'The landing after dark', settings: { ...doc.settings, background: night }, nodes, edges, views: [] } as never)
    },
    [PLACES, JOINS, NIGHT, LAMPLIGHT] as const,
  )
  await page.waitForFunction((id) => window.__app.bridge.root!.scene.getObjectByName(`edge:${id}`) !== undefined, RAILING)
  await page.evaluate(() => window.__app.runCommand('view.fit'))
  await viewAtRest(page)
  return errors
}

const styleOf = (page: Page, id: string) => page.evaluate((edge) => window.__app.useDoc.getState().doc.edges[edge].style as { dash: string; glow?: number; animate?: string }, id)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)

/** How strongly the first band of the halo of a connector is painted now; -1 where it wears none. */
async function haloOf(page: Page, id: string): Promise<number> {
  const first = (await connectorBands(page)).find((band) => band.of === `edge:${id}`)
  return first?.visible ? Math.round(bandStrength(first) * 100) / 100 : -1
}

/**
 * Waits, looking in every frame, until the first band of the halo of a connector is painted as near the colour
 * behind the scene as `share` of its whole strength (`under`), or as far from it again (`over`).
 */
const breathesTo = (page: Page, id: string, whole: number, share: number, side: 'under' | 'over') =>
  page.waitForFunction(
    ([name, edge, whole, share, side]) => {
      const { scene } = window.__app.bridge.root!
      const band = scene.getObjectByName(`edge:${edge}`)?.children.find((child: any) => child.name === name) as any
      if (!band?.visible) return false
      const rgb = (color: { getHexString(): string }) => (color.getHexString().match(/../g) ?? []).map((pair: string) => Number.parseInt(pair, 16))
      const behind = rgb(scene.background as any)
      const strength = Math.hypot(...rgb(band.material.color).map((value: number, at: number) => value - behind[at]))
      return side === 'under' ? strength < whole * share : strength > whole * share
    },
    [CONNECTOR_HALO_NAME, id, whole, share, side] as const,
  )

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
const choice = (page: Page, of: string, name: string) => row(page, of).getByRole('radio', { name, exact: true })
const isLit = (page: Page, of: string, name: string) => expect(choice(page, of, name)).toHaveAttribute('aria-checked', 'true')

/** The look of the pressed connector is in sight: its fold is opened where it is closed. */
async function lookOpen(page: Page): Promise<void> {
  const fold = bar(page).locator('.k-section__toggle:visible', { hasText: /^Look$/ }).last()
  await expect(fold).toBeVisible()
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
  await expect(row(page, DASHES)).toHaveCount(1)
}

/** The names of the rows of the panel from Dashes on, as many as asked. */
async function fromDashes(page: Page, count: number): Promise<string[]> {
  const names = await bar(page).locator('.k-field__label').allTextContents()
  return names.slice(names.indexOf(DASHES), names.indexOf(DASHES) + count)
}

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

test('Pulsing glow stands under Dashes of a pressed connector that glows; On makes its glow fade and come back in one step of Undo and Off makes it stand; a dashed line moves in one way at a time; a line with no glow has no such row and says why nothing pulses when it is set to', async ({ page }) => {
  const errors = await landing(page)

  // A real press on the solid connector that glows: the row stands straight under Dashes, Off lit, and it has no row of dashes.
  await press(page, HAWSER)
  await lookOpen(page)
  expect(await fromDashes(page, 3)).toEqual([DASHES, PULSING_GLOW, TRUSTS])
  await expect(row(page, MOVING_DASHES)).toHaveCount(0)
  await isLit(page, PULSING_GLOW, PULSE_OFF)
  await expect(row(page, PULSING_GLOW).locator('.k-field__hint')).toHaveCount(0)
  const whole = await haloOf(page, HAWSER)
  expect(whole).toBeGreaterThan(20)

  // On: the drawing says the word in one step of Undo, and the halo of the connector, still selected, fades and comes back.
  const steps = await undoSteps(page)
  await choice(page, PULSING_GLOW, PULSE_ON).click()
  await isLit(page, PULSING_GLOW, PULSE_ON)
  expect([(await styleOf(page, HAWSER)).animate, await undoSteps(page)]).toEqual(['pulse', steps + 1])
  await breathesTo(page, HAWSER, whole, 0.6, 'under')
  await breathesTo(page, HAWSER, whole, 0.95, 'over')

  // Off: the key is gone and the halo is whole over the frames of a rest.
  await choice(page, PULSING_GLOW, PULSE_OFF).click()
  await isLit(page, PULSING_GLOW, PULSE_OFF)
  expect(['animate' in (await styleOf(page, HAWSER)), await undoSteps(page)]).toEqual([false, steps + 2])
  await settled(page)
  expect(await haloOf(page, HAWSER)).toBe(whole)
  await framesPass(page, 40)
  expect(await haloOf(page, HAWSER)).toBe(whole)

  // The dashed connector that glows has both rows, in their order.
  await press(page, GANGWAY)
  expect(await fromDashes(page, 4)).toEqual([DASHES, MOVING_DASHES, PULSING_GLOW, TRUSTS])
  const wholeOfDashed = await haloOf(page, GANGWAY)
  expect(wholeOfDashed).toBeGreaterThan(20)
  await choice(page, PULSING_GLOW, PULSE_ON).click()
  await isLit(page, MOVING_DASHES, DASHES_STAND)
  await breathesTo(page, GANGWAY, wholeOfDashed, 0.6, 'under')

  // On of the dashes over the pulse: one word in one step, the row of the glow reads Off, the dashes travel and the halo stands whole.
  const [before, stood] = [await undoSteps(page), await offsetOf(page, GANGWAY)]
  await choice(page, MOVING_DASHES, DASHES_MOVE).click()
  await isLit(page, MOVING_DASHES, DASHES_MOVE)
  await isLit(page, PULSING_GLOW, PULSE_OFF)
  expect([(await styleOf(page, GANGWAY)).animate, await undoSteps(page)]).toEqual(['march', before + 1])
  await travelsOn(page, GANGWAY, stood)
  expect(await haloOf(page, GANGWAY)).toBe(wholeOfDashed)
  await travelsOn(page, GANGWAY, await offsetOf(page, GANGWAY))
  expect(await haloOf(page, GANGWAY)).toBe(wholeOfDashed)

  // The solid connector with no glow has neither row.
  await press(page, RAILING)
  await expect(row(page, DASHES)).toHaveCount(1)
  await expect(row(page, PULSING_GLOW)).toHaveCount(0)
  await expect(row(page, MOVING_DASHES)).toHaveCount(0)

  // Set to pulse by a file or an agent (laid here through the store), it has the row, On lit, and says whole why nothing pulses.
  await page.evaluate((id) => window.__app.useDoc.getState().updateEdges([id], { style: { animate: 'pulse' } }), RAILING)
  expect(await fromDashes(page, 3)).toEqual([DASHES, PULSING_GLOW, TRUSTS])
  await isLit(page, PULSING_GLOW, PULSE_ON)
  const hint = row(page, PULSING_GLOW).locator('.k-field__hint')
  await expect(hint).toHaveText(NO_GLOW_TO_PULSE)
  await hint.scrollIntoViewIfNeeded()
  await expect(hint).toBeInViewport({ ratio: 1 })
  expect((await roomOf(row(page, PULSING_GLOW))).wordsWhole).toBe(true)
  expect(await haloOf(page, RAILING)).toBe(-1)

  expect(errors).toEqual([])
})

const ROOMS = [
  { text: USUAL.step, told: 'the usual text', labelLines: 1, sentenceLines: 2 },
  { text: LARGEST, told: 'the largest text', labelLines: 2, sentenceLines: 4 },
]

for (const { text, told, labelLines, sentenceLines } of ROOMS) {
  test(`the room of Pulsing glow at ${told}: no word of its label, its choices or its sentence is cut, the label takes ${labelLines} line(s) at the most and the sentence ${sentenceLines}, and the panel grows no wider`, async ({ page }, info) => {
    if (text !== USUAL.step) {
      await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE_KEY, text] as const)
    }
    const errors = await landing(page)
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')).toBe(text)
    // How wide the panel's content is without the row: on the solid connector with no glow, which has none.
    await press(page, RAILING)
    await lookOpen(page)
    const reach = await bar(page).evaluate((panel) => panel.scrollWidth)
    await press(page, GANGWAY)
    const field = row(page, PULSING_GLOW)
    await expect(field).toHaveCount(1)

    const rooms: Record<string, Room> = { [PULSE_OFF]: await roomOf(field) }
    await choice(page, PULSING_GLOW, PULSE_ON).click()
    await isLit(page, PULSING_GLOW, PULSE_ON)
    rooms[PULSE_ON] = await roomOf(field)
    // A line that is set to pulse and has no glow comes from a file or an agent: laid here through the store.
    await press(page, RAILING)
    await page.evaluate((id) => window.__app.useDoc.getState().updateEdges([id], { style: { animate: 'pulse' } }), RAILING)
    await expect(field.locator('.k-field__hint')).toHaveText(NO_GLOW_TO_PULSE)
    rooms[NO_GLOW_TO_PULSE] = await roomOf(field)
    info.annotations.push({ type: 'room', description: JSON.stringify({ text, rooms }) })

    for (const [state, room] of Object.entries(rooms)) {
      expect([room.wordsWhole, room.within, room.reach, room.labelLines <= labelLines, room.hintLines <= sentenceLines], `${state}: ${JSON.stringify(room)}`).toEqual([true, true, reach, true, true])
    }
    expect(errors).toEqual([])
  })
}
