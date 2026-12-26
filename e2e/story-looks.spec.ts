import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { LOOK_STAYS } from '../src/ui/factory/story/storyWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A story step gives a shape another look: as the story is told, the stage draws the shape with the
 * name and the fill colour that the steps told so far give it, and everywhere else as the drawing has it. On
 * the example "Ticket to merged pull request" in the view Story, on its story in which CI goes red once, with
 * looks laid on three of its steps through what the page hands a case: CI turns red with a new name, a later
 * step turns it grey and leaves the name, and the step after that puts it back. With real keys and a real
 * pointer; what the stage draws is read from the scene, once the view rests.
 *
 * And a person gives the looks: on the step in hand, in the Story tab, with no look laid beforehand.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const STORY = 's_told'
const SHAPE = 'n_ci'
const RED = '#d64545'
const GREY = '#8a8f98'
/** The looks, by the id of their step. */
const LOOKS = {
  s_told_9: [{ node: SHAPE, label: 'CI: red', style: { fill: RED } }],
  s_told_11: [{ node: SHAPE, style: { fill: GREY } }],
  s_told_12: [{ node: SHAPE, asDrawn: true }],
}

interface Drawn {
  traverse(visit: (child: { text?: unknown; isMesh?: boolean; visible: boolean; material?: { vertexColors?: boolean; color: { constructor: new () => { fromBufferAttribute(from: unknown, at: number): { getHexString(): string } } } }; geometry?: { attributes?: { color?: unknown } } }) => void): void
}

/** The name that the stage draws on the shape and the fill colour of its body, read from the scene. */
const drawn = (page: Page, shape = SHAPE) =>
  page.evaluate((id) => {
    const group = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): Drawn | undefined }).getObjectByName(`node:${id}`)
    const names: string[] = []
    const fills: string[] = []
    group?.traverse((child) => {
      if (typeof child.text === 'string' && child.text !== '') names.push(child.text)
      const colours = child.geometry?.attributes?.color
      if (child.isMesh && child.visible && child.material?.vertexColors && colours) fills.push(`#${new child.material.color.constructor().fromBufferAttribute(colours, 0).getHexString()}`)
    })
    return { name: names[0] ?? null, fill: fills[0] ?? null }
  }, shape)

/** The shape of the file: its name and its fill colour. */
const inFile = (page: Page) =>
  page.evaluate((id) => {
    const { label, style } = window.__app.useDoc.getState().doc.nodes[id] as { label: string; style: { fill: string } }
    return { name: label, fill: style.fill }
  }, SHAPE)

const beat = (page: Page) => page.evaluate(() => window.__app.factory.useRun.getState().beat as number)
const view = (page: Page) => page.evaluate(() => window.__app.useUI.getState().factoryView as string)
const file = (page: Page) => page.evaluate(() => ({ text: JSON.stringify(window.__app.useDoc.getState().doc), undo: window.__app.useDoc.getState().past.length as number }))
const rows = (page: Page) => page.getByTestId('story-tab').locator('.story-steps__list [role="option"]:not([data-folded])')

/** The stage at that step of the story, once the view rests: what it draws of the shape. */
async function reads(page: Page, at: number, want: { name: string; fill: string }): Promise<void> {
  await expect.poll(() => beat(page)).toBe(at)
  await viewAtRest(page)
  await expect.poll(() => drawn(page)).toEqual(want)
}

for (const [ui, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`in Story a shape wears the name and the fill colour that a step gives it from that step on, however the story came to the step, and is as drawn before it, after a step that puts it back and outside Story (the ${ui} UI)`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    // The story in hand, with its looks: one edit of the drawing, as a file or an agent brings them.
    const stops = await page.evaluate(
      ({ story, looks }) => {
        const app = window.__app
        app.useUI.getState().setScenario(story)
        app.useDoc.getState().apply((draft: { factory: { scenarios: Array<{ id: string; steps: Array<{ id: string; looks?: unknown }> }> } }) => {
          for (const step of draft.factory.scenarios.find((scenario) => scenario.id === story)!.steps) if (step.id in looks) step.looks = (looks as Record<string, unknown>)[step.id]
        })
        const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
        // A step with no caption of its own is told with the one before.
        return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
      },
      { story: STORY, looks: LOOKS },
    )
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    const before = await file(page)
    const asDrawn = await inFile(page)
    const [last, red, after, grey, back] = ['s_told_8', 's_told_9', 's_told_10', 's_told_11', 's_told_12'].map((id) => stops.indexOf(id))
    /** What the stage draws at each of the five steps, whichever way the story came there. */
    const AT: Array<[at: number, want: { name: string; fill: string }]> = [
      [last, asDrawn],
      [red, { name: 'CI: red', fill: RED }],
      [after, { name: 'CI: red', fill: RED }],
      [grey, { name: 'CI: red', fill: GREY }],
      [back, asDrawn],
    ]

    // Told forwards with the key, from the title.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    for (let at = 0; at < last; at++) {
      await page.keyboard.press("'")
      await expect.poll(() => beat(page)).toBe(at)
    }
    for (const [at, want] of AT) {
      await page.keyboard.press("'")
      await reads(page, at, want)
    }
    // Stepped back with the key: the same at each step.
    for (const [at, want] of AT.slice(0, -1).reverse()) {
      await page.keyboard.press(';')
      await reads(page, at, want)
    }
    // By a press on a row of the list of steps, in an order of its own. The simple UI keeps that list off the screen.
    if (ui === 'classic') {
      for (const [at, want] of [AT[3], AT[0], AT[4], AT[1]]) {
        await rows(page).nth(at).click()
        await reads(page, at, want)
      }
    } else {
      await page.keyboard.press("'")
      await reads(page, red, AT[1][1])
    }
    // In Build the drawing is as drawn while the step stays in hand, and Story wears the look again.
    await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
    await page.keyboard.press('Shift+Digit1')
    await expect.poll(() => view(page)).toBe('build')
    await reads(page, red, asDrawn)
    await page.keyboard.press('Shift+Digit2')
    await expect.poll(() => view(page)).toBe('story')
    await reads(page, red, AT[1][1])
    // Nothing was written: the drawing is the text that it was, and Undo gained no step.
    expect(await file(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

/** A swatch of the palette of a shape's colours, and its name there. */
const SLATE = { name: 'Slate', fill: '#8a94a6' }
/** The title of the command that leads to the hand, as the list of commands shows it. */
const LOOK_TITLE = 'Change how the selected shape looks from this step on'

const hand = (page: Page) => ({
  line: page.locator('.story-looks__names'),
  name: page.locator('.story-looks__name input'),
  fill: page.locator('.story-looks__hand [aria-label^="Fill from this step on"]'),
  asDrawn: page.locator('.story-looks').getByRole('button', { name: 'As drawn' }),
  command: page.locator('.story-looks').getByRole('button', { name: LOOK_TITLE }),
  stays: page.locator('.story-looks__stays'),
})

/**
 * The sentence under the names that says how long a look stays: its words, whole inside the tab, and nothing
 * scrolls sideways. Answers on how many lines it stands: the height of its box against the height of one line.
 */
async function staysWhole(page: Page): Promise<number> {
  const { stays } = hand(page)
  await expect(stays).toBeVisible()
  await expect(stays).toHaveText(LOOK_STAYS)
  const [tab, box] = [(await page.getByTestId('story-tab').boundingBox())!, (await stays.boundingBox())!]
  expect(box.x).toBeGreaterThanOrEqual(tab.x - 0.5)
  expect(box.x + box.width).toBeLessThanOrEqual(tab.x + tab.width + 0.5)
  expect(await page.evaluate(() => [...document.querySelectorAll('.story-looks__stays, .story-looks, [data-testid="story-tab"]')].map((el) => el.scrollWidth - el.clientWidth).concat(document.documentElement.scrollWidth - document.documentElement.clientWidth))).toEqual([0, 0, 0, 0])
  return stays.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)))
}

/** Runs the command by the list of commands, its whole title typed. */
async function byTheList(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(LOOK_TITLE)
  await page.keyboard.press('Enter')
}

for (const [ui, query] of [
  ['classic', ''],
  ['simple', '&shell=lean'],
] as const) {
  test(`a person gives a shape another name and another fill colour from the step in hand on and puts it back as drawn; each is one Undo, the stage follows at once and the drawing is not written (the ${ui} UI)`, async ({ page }) => {
    const errors = await openApp(page, `sample=ticket-to-pull-request&view=story&mode=2d${query}`)
    await page.waitForFunction(() => !!window.__app.factory?.useRun)
    const stops = await page.evaluate((story) => {
      const app = window.__app
      app.useUI.getState().setScenario(story)
      const told = app.useDoc.getState().doc.factory.scenarios.find((scenario: { id: string }) => scenario.id === story) as { steps: Array<{ id: string; say: string; hops: unknown[] }> }
      return told.steps.filter((step) => !(step.hops.length > 0 && step.say.trim() === '')).map((step) => step.id)
    }, STORY)
    await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe(STORY)
    const before = await file(page)
    const asDrawn = await inFile(page)
    // The shape of the document, kept by the page: an act of the hand must leave it the object that it is.
    await page.evaluate((id) => void ((window as unknown as { shapeWas: unknown }).shapeWas = window.__app.useDoc.getState().doc.nodes[id]), SHAPE)
    const sameShape = () => page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id] === (window as unknown as { shapeWas: unknown }).shapeWas, SHAPE)
    const [last, red, after] = ['s_told_8', 's_told_9', 's_told_10'].map((id) => stops.indexOf(id))
    const { line, name, fill, asDrawn: back, command, stays } = hand(page)

    // To the step: by a press on its row of the list of steps; the simple UI keeps that list off the screen, so by the key.
    if (ui === 'classic') {
      await rows(page).nth(red).click()
    } else {
      await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
      for (let at = 0; at <= red; at++) {
        await page.keyboard.press("'")
        await expect.poll(() => beat(page)).toBe(at)
      }
    }
    await reads(page, red, asDrawn)
    // A click on the shape selects it. The simple UI shows the Story tab when the command asks for it.
    const at = await shapeOnPage(page, SHAPE)
    await page.mouse.click(at.x, at.y)
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([SHAPE])
    if (ui === 'simple') await byTheList(page)
    await expect(line).toHaveText('none')
    await expect(name).toHaveValue(asDrawn.name)
    await expect(command).toHaveCount(0)
    await expect(back).toHaveCount(0)
    await expect(stays).toHaveCount(0)

    // A name, typed and kept with Enter: worn at this step and at the next, not at the step before.
    await name.click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('CI: red')
    expect((await file(page)).undo).toBe(before.undo)
    await page.keyboard.press('Enter')
    await reads(page, red, { name: 'CI: red', fill: asDrawn.fill })
    await expect(line).toHaveText(`from this step: ${asDrawn.name}`)
    // Under the names one sentence now says how long the look stays, on one line of the tab at its usual width.
    expect(await staysWhole(page)).toBe(1)
    expect((await file(page)).undo).toBe(before.undo + 1)
    expect(await sameShape()).toBe(true)
    await page.keyboard.press("'")
    await reads(page, after, { name: 'CI: red', fill: asDrawn.fill })
    await expect(line).toHaveText(`from earlier steps: ${asDrawn.name}`)
    await expect(stays).toHaveText(LOOK_STAYS)
    await page.keyboard.press(';')
    await page.keyboard.press(';')
    await reads(page, last, asDrawn)
    await expect(line).toHaveText('none')
    await expect(stays).toHaveCount(0)
    await page.keyboard.press("'")
    await reads(page, red, { name: 'CI: red', fill: asDrawn.fill })

    // A colour, chosen from the palette of the chip: one step more.
    await fill.click()
    await page.locator(`.k-colorpop [aria-label="${SLATE.name}"]`).click()
    await reads(page, red, { name: 'CI: red', fill: SLATE.fill })
    if (await page.locator('.k-colorpop').isVisible()) await page.keyboard.press('Escape')
    expect((await file(page)).undo).toBe(before.undo + 2)
    expect(await sameShape()).toBe(true)

    // In Build the drawing is as drawn while the step wears the look, and Story wears it again.
    await page.keyboard.press('Shift+Digit1')
    await expect.poll(() => view(page)).toBe('build')
    await reads(page, red, asDrawn)
    await page.keyboard.press('Shift+Digit2')
    await expect.poll(() => view(page)).toBe('story')
    await reads(page, red, { name: 'CI: red', fill: SLATE.fill })

    // The step after it, and "As drawn": the drawing again from there on, and the step before still wears the look.
    await page.keyboard.press("'")
    await reads(page, after, { name: 'CI: red', fill: SLATE.fill })
    await back.click()
    await reads(page, after, asDrawn)
    await expect(line).toHaveText(`from this step: ${asDrawn.name}`)
    // A step that only puts the shape back wears no look: the sentence is gone there, and stands at the step before.
    await expect(stays).toHaveCount(0)
    expect((await file(page)).undo).toBe(before.undo + 3)
    expect(await sameShape()).toBe(true)
    await page.keyboard.press(';')
    await reads(page, red, { name: 'CI: red', fill: SLATE.fill })
    await expect(stays).toHaveCount(1)

    // The list of commands puts the keyboard into the name field; Escape leaves it and writes nothing.
    await byTheList(page)
    await expect(name).toBeFocused()
    await page.keyboard.type('never kept')
    await page.keyboard.press('Escape')
    await expect(name).toHaveValue('CI: red')
    expect((await file(page)).undo).toBe(before.undo + 3)

    // Undo three times: the stage and the drawing are those of the beginning.
    for (const want of [{ name: 'CI: red', fill: SLATE.fill }, { name: 'CI: red', fill: asDrawn.fill }, asDrawn]) {
      await page.keyboard.press('ControlOrMeta+z')
      await reads(page, red, want)
    }
    expect(await file(page)).toEqual(before)
    expect(await inFile(page)).toEqual(asDrawn)
    await expect(stays).toHaveCount(0)

    // With nothing selected the place of the hand holds the one button of the command, off, and its tip says why.
    await page.keyboard.press('Escape')
    await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds)).toEqual([])
    await expect(command).toBeDisabled()
    await expect(command).toHaveAttribute('title', 'Select one shape first')
    await expect(name).toHaveCount(0)
    expect(errors).toEqual([])
  })
}

/**
 * A bakery of this case's own (story-looks/bakery.json): an order goes into the oven, through the
 * diagram inside it, to the shelf and the counter, and back into the oven. Its story has six steps. Story
 * writes the caption of four of them: the second gives the oven another name and the fourth puts it back.
 */
const bakery = (): unknown => JSON.parse(readFileSync(new URL('./story-looks/bakery.json', import.meta.url), 'utf8'))

test('in Story the caption under the stage and the row of the list say the name that a shape wears at the step, and its name as drawn before that step and after a step that puts it back', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&view=story&mode=2d')
  await page.waitForFunction(() => !!window.__app.factory?.useRun)
  await page.evaluate((doc) => {
    const app = window.__app
    app.useDoc.getState().setDocument(doc)
    app.useUI.getState().setScenario('s_day')
    app.runCommand('view.fit')
  }, bakery())
  await expect.poll(() => page.evaluate(() => window.__app.factory.openScenario().id)).toBe('s_day')
  const caption = () => page.evaluate(() => (window.__app.factory.useRun.getState().caption?.text as string | undefined) ?? null)
  const folded = page.getByTestId('story-tab').locator('.story-steps__list [role="option"][data-folded]')
  /** At each stop: the caption under the stage, the words of its row, and the name that the stage draws on the oven (null inside it). */
  const STOPS: Array<[caption: string, row: string, oven: string | null]> = [
    ['A request comes in at Order desk and goes to Oven cold.', 'A request comes in at Order', 'Oven cold'],
    ['Inside Oven hot: Rack hands the request to Timer.', 'Inside Oven hot: Rack hands', null],
    ['Oven hot hands the request to Shelf.', 'Oven hot hands the request to', 'Oven hot'],
    ['The loaf waits at the counter.', 'The loaf waits at the counter.', 'Oven cold'],
    ['Inside Oven cold: Rack hands the request to Timer.', 'Inside Oven cold: Rack hands', null],
  ]
  const stands = async (at: number): Promise<void> => {
    const [words, row, oven] = STOPS[at]
    await expect.poll(() => beat(page)).toBe(at)
    await viewAtRest(page)
    await expect.poll(caption).toBe(words)
    await expect(rows(page).nth(at)).toContainText(row)
    if (oven !== null) await expect.poll(async () => (await drawn(page, 'n_oven')).name).toBe(oven)
  }

  await expect(rows(page)).toHaveCount(STOPS.length)
  // The step that is told with the fourth names the oven as drawn again: the fourth put it back.
  await expect(folded).toHaveCount(1)
  await expect(folded).toContainText('Counter to Oven cold')
  await page.locator('[data-testid="stage"]').click({ position: { x: 8, y: 300 } })
  for (let at = 0; at < STOPS.length; at++) {
    await page.keyboard.press("'")
    await stands(at)
  }
  // Stepped back: each stop says what it said.
  for (let at = STOPS.length - 2; at >= 0; at--) {
    await page.keyboard.press(';')
    await stands(at)
  }
  expect(errors).toEqual([])
})
