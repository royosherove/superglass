import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'

/**
 * A story step gives a shape another look: as the story is told, the stage draws the shape with the
 * name and the fill colour that the steps told so far give it, and everywhere else as the drawing has it. On
 * the example "Ticket to merged pull request" in the view Story, on its story in which CI goes red once, with
 * looks laid on three of its steps through what the page hands a case: CI turns red with a new name, a later
 * step turns it grey and leaves the name, and the step after that puts it back. With real keys and a real
 * pointer; what the stage draws is read from the scene, once the view rests.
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
const drawn = (page: Page) =>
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
  }, SHAPE)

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
