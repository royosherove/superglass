import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import type { Object3D } from 'three'
import { PART_TITLE } from '../src/ui/inspector/partNames.ts'
import { openApp, shapeOnPage, ui, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'

/**
 * The colours of the text on a line: a person picks one for the text and one for the background behind it in the
 * row "Text colours" of the line's look, by a real pointer and real keys, in the classic and in the simple
 * interface. The drawing is read from the app, and the colour of the text from the stage: the text object of the
 * line, once the view rests and the stage draws no more.
 */

test.use({ viewport: { width: 1280, height: 720 } })

/** The example whose lines wear texts, seen from above. */
const EXAMPLE = 'sample=ai-software-factory&mode=2d'
const INTERFACES = { classic: EXAMPLE, simple: `${EXAMPLE}&shell=lean` }
/** The text of the line that gets colours of its own. */
const LOADS = 'loads'
/** The swatch pressed for the text, and the code typed for the background behind it. */
const RED = 'Red'
const TYPED = 'DFE5EE'
const UNDO = 'Mod+Z'

interface Line {
  id: string
  label: string
  source: { nodeId: string }
  target: { nodeId: string }
  style: { opacity: number; textColor?: string; textBackground?: string }
}

const lines = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().doc.edges as Record<string, Line>)
const undoSteps = (page: Page) => page.evaluate(() => window.__app.useDoc.getState().past.length)
const pressed = (page: Page) => ui<{ nodeIds: string[]; edgeIds: string[] }>(page, 'selection')
/** The colours that the drawing says for the text of a line: a property that is not there reads null. */
const said = async (page: Page, id: string) => {
  const { style } = (await lines(page))[id]
  return [style.textColor ?? null, style.textBackground ?? null]
}

/** The colour of the text that the stage draws on a line, once the view rests and the count of what a frame draws stands still. */
async function textOnStage(page: Page, id: string): Promise<string | null> {
  await viewAtRest(page)
  return page.evaluate(async (line) => {
    const root = window.__app.bridge.root!
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((calls) => calls === counts.at(-1)))) {
      root.invalidate()
      await frame()
      await frame()
      counts.push(root.gl.info.render.calls)
    }
    let colour: string | null = null
    root.scene.getObjectByName(`edge:${line}`)?.traverse((object: Object3D) => {
      const words = object as Object3D & { text?: unknown; color?: unknown; textRenderInfo?: unknown }
      if (typeof words.text === 'string' && typeof words.color === 'string' && words.textRenderInfo) colour = words.color.toLowerCase()
    })
    return colour
  }, id)
}

/** Where a pointer meets a line: it goes from the line's first shape towards its second until the stage says that it is on the line. */
async function pointerOn(page: Page, { id, source, target }: Line): Promise<boolean> {
  const [from, to] = [await shapeOnPage(page, source.nodeId), await shapeOnPage(page, target.nodeId)]
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4)
  for (let step = 1; step < steps; step++) {
    await page.mouse.move(from.x + ((to.x - from.x) * step) / steps, from.y + ((to.y - from.y) * step) / steps)
    if ((await ui<string | null>(page, 'hoveredEdgeId')) === id) return true
  }
  return false
}

/** A press on a line where the pointer meets it: the line is the one thing in hand. */
async function press(page: Page, line: Line): Promise<void> {
  expect(await pointerOn(page, line), `the pointer meets the line ${line.id} between its two shapes`).toBe(true)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => pressed(page)).toEqual({ nodeIds: [], edgeIds: [line.id] })
}

/** The look of the line in hand: in the classic interface the part "Look" of the right bar, opened where it is shut; in the simple one the panel that the word "Look" opens. */
async function lookOfPressed(page: Page, simple: boolean): Promise<Locator> {
  if (simple) {
    const panel = page.locator('.lean-part')
    if (!(await panel.isVisible())) await page.locator('[data-testid="lean-tools"] [data-testid="lean-pressed"]').getByRole('button', { name: PART_TITLE.colours, exact: true }).click()
    await expect(panel).toBeVisible()
    return panel
  }
  const bar = page.locator('.insp__scroll')
  const fold = bar.locator('.k-section__toggle:visible', { hasText: /^Look$/ }).last()
  await expect(fold).toBeVisible()
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  return bar
}

/** A field of the row, by its name. */
const field = (look: Locator, name: string) => look.getByRole('button', { name: new RegExp(`^${name}: `) })
/** The palette of a field, opened by a press on the field where it is shut. */
async function paletteOf(page: Page, look: Locator, name: string): Promise<Locator> {
  const palette = page.getByRole('radiogroup', { name, exact: true })
  if (!(await palette.isVisible())) await field(look, name).click()
  await expect(palette).toBeVisible()
  return palette
}
/** Types a text into the code field of the open palette and presses Enter. */
async function typeCode(page: Page, text: string): Promise<void> {
  await page.locator('.k-colorpop input[aria-label="Hex colour"]').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(text)
  await page.keyboard.press('Enter')
}

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`in the ${name} interface the text of a line takes the colour picked in Text colours and its background the one picked there; Auto gives each back; a line with no text keeps the row`, async ({ page }) => {
    const simple = name === 'simple'
    const errors = await openApp(page, query)
    const all = Object.values(await lines(page))
    const loads = all.find((line) => line.label === LOADS)!
    expect(loads.style.opacity).toBe(1)
    await expect.poll(() => textOnStage(page, loads.id)).not.toBeNull()
    const asOpened = await textOnStage(page, loads.id)
    expect(await said(page, loads.id)).toEqual([null, null])

    // A press on the line: the row stands in its look, under "Text size", and both fields say Auto.
    await press(page, loads)
    const look = await lookOfPressed(page, simple)
    const names = await look.locator('.k-field__label:visible').allTextContents()
    expect(names.slice(names.indexOf('Text size'), names.indexOf('Opacity') + 1)).toEqual(['Text size', 'Text colours', 'Opacity'])
    await expect(field(look, 'Text colour')).toHaveAccessibleName('Text colour: Auto')
    await expect(field(look, 'Text background')).toHaveAccessibleName('Text background: Auto')
    const steps = await undoSteps(page)

    // Text colour, the swatch Red: this line says it and no other does, the stage draws its text in it, one step of Undo.
    const swatch = (await paletteOf(page, look, 'Text colour')).getByRole('radio', { name: RED, exact: true })
    const red = await swatch.evaluate((cell: HTMLElement) => cell.style.getPropertyValue('--k-swatch'))
    expect(red).toMatch(/^#[0-9a-f]{6}$/)
    await swatch.click()
    await expect.poll(() => said(page, loads.id)).toEqual([red, null])
    expect(Object.values(await lines(page)).filter((line) => 'textColor' in line.style).map((line) => line.id)).toEqual([loads.id])
    await expect.poll(() => textOnStage(page, loads.id)).toBe(red)
    expect(await undoSteps(page)).toBe(steps + 1)
    await page.keyboard.press('Escape')

    // Text background, a code typed by keys and Enter: the drawing says it with a hash and six small letters.
    await paletteOf(page, look, 'Text background')
    await typeCode(page, TYPED)
    await expect.poll(() => said(page, loads.id)).toEqual([red, `#${TYPED.toLowerCase()}`])
    expect(await undoSteps(page)).toBe(steps + 2)
    // A text that is no colour, typed there: nothing is laid and no step of Undo is added.
    await paletteOf(page, look, 'Text background')
    await typeCode(page, 'red;}')
    await typeCode(page, 'zzzzzz')
    expect(await said(page, loads.id)).toEqual([red, `#${TYPED.toLowerCase()}`])
    expect(await undoSteps(page)).toBe(steps + 2)

    // Auto in each: neither property stands, and the text is drawn as it was when the page opened.
    await page.keyboard.press('Escape')
    await (await paletteOf(page, look, 'Text colour')).getByRole('radio', { name: 'Auto', exact: true }).click()
    await page.keyboard.press('Escape')
    await (await paletteOf(page, look, 'Text background')).getByRole('radio', { name: 'Auto', exact: true }).click()
    await expect.poll(() => said(page, loads.id)).toEqual([null, null])
    expect(Object.keys((await lines(page))[loads.id].style).filter((key) => key.startsWith('text'))).toEqual([])
    await expect.poll(() => textOnStage(page, loads.id)).toBe(asOpened)
    expect(await undoSteps(page)).toBe(steps + 4)

    // Undo by its key: the background is back.
    await page.keyboard.press('Escape')
    await pressChord(page, UNDO, 'windows')
    await expect.poll(() => said(page, loads.id)).toEqual([null, `#${TYPED.toLowerCase()}`])

    // A press on a line with no text: its look keeps the row.
    if (simple) await page.keyboard.press('Escape')
    let bare: Line | undefined
    for (const line of all.filter((one) => one.label.trim() === '').slice(0, 8)) {
      if (!(await pointerOn(page, line))) continue
      bare = line
      break
    }
    expect(bare, 'a line with no text that the pointer meets between its two shapes').toBeDefined()
    await press(page, bare!)
    const ofBare = await lookOfPressed(page, simple)
    await expect(field(ofBare, 'Text colour')).toHaveAccessibleName('Text colour: Auto')
    await expect(field(ofBare, 'Text background')).toBeVisible()
    expect(errors).toEqual([])
  })
}
