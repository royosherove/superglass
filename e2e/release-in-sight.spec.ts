import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { READ_AS_FIXED } from '../src/stageRoom/ranks.ts'
import { exampleCard } from './exampleCard.ts'
import { openApp, pressIsOver, viewAtRest } from './helpers.ts'
import { win } from './phasesWindow.ts'

/*
 * An example with phases shows every shape of every phase from the first press: in the view “Phases”, in the
 * flat view, a message stands under the drawing, just over the bars at the foot of the stage, so the row that
 * the next phase brings is in sight while the message of the opening still stands. By the page's own numbers,
 * at 1280 x 800, and only while the message stands: the pointer rests on it, which holds it, and the phases are
 * stepped by the keyboard. Where no message is drawn over the stage the pointer presses the arrow itself.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const RELEASE = 'A release, rolled out in steps'
const PHASES = ['Before', 'Canary', 'Midway', 'After']

/** What the stage's room reads from the page as fixed, but for the phases' window, which is read by itself. */
const FIXED = READ_AS_FIXED.flatMap((row) => ('selector' in row.read && !row.id.startsWith('phases-') ? [row.read.selector] : [])).join(', ')

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

const meet = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

interface Reading {
  /** The messages in sight, each as it is drawn. */
  messages: Box[]
  /** The phases' window. */
  window: Box
  /** The bars and cards that float on the stage, as the stage's room reads them. */
  bars: Box[]
  /** Every shape that the phase shows: its body, and its name where the stage wrote one. */
  shapes: Array<{ label: string; body: Box; name: Box | null }>
}

/** The page read once, in one call. */
const readingOf = (page: Page, fixed: string): Promise<Reading> =>
  page.evaluate((selector) => {
    const { bridge, useDoc, useUI } = window.__app
    const root = bridge.root!
    const stage = root.gl.domElement.getBoundingClientRect()
    const boxOf = (element: Element): Box => {
      const { left, top, right, bottom } = element.getBoundingClientRect()
      return { left, top, right, bottom }
    }
    const inSight = (element: Element): boolean => {
      const { width, height } = element.getBoundingClientRect()
      return width > 0 && height > 0 && getComputedStyle(element).visibility !== 'hidden'
    }
    const { doc } = useDoc.getState()
    const names = root.scene.getObjectByName('shape-names')
    const shapes = (useUI.getState().phaseHolds.shapes as string[]).map((id) => {
      const node = doc.nodes[id] as { label: string; position: { x: number; z: number }; size: { width: number; depth: number } }
      const corners = [-1, 1].flatMap((x) =>
        [-1, 1].map((z) => {
          const at = root.camera.position.clone().set(node.position.x + (x * node.size.width) / 2, 0, node.position.z + (z * node.size.depth) / 2).project(root.camera)
          return { x: stage.left + ((at.x + 1) / 2) * stage.width, y: stage.top + ((1 - at.y) / 2) * stage.height }
        }),
      )
      const body = { left: Math.min(...corners.map((c) => c.x)), right: Math.max(...corners.map((c) => c.x)), top: Math.min(...corners.map((c) => c.y)), bottom: Math.max(...corners.map((c) => c.y)) }
      const plate = names?.children.find((child: { name: string }) => child.name === `name:${id}`)
      const written = plate?.visible ? (plate.userData.box as { x: number; y: number; width: number; height: number } | undefined) : undefined
      const name = written ? { left: stage.left + written.x, top: stage.top + written.y, right: stage.left + written.x + written.width, bottom: stage.top + written.y + written.height } : null
      return { label: node.label.split('\n')[0], body, name }
    })
    return {
      messages: [...document.querySelectorAll('.chrome-toast:not([data-leaving])')].filter(inSight).map(boxOf),
      window: boxOf(document.querySelector('[data-testid="phase-bar"]')!),
      bars: [...document.querySelectorAll(selector)].filter(inSight).map(boxOf),
      shapes,
    }
  }, fixed)

/** The names of the shapes that lie under one of `boxes`, by their body or by their name. */
const under = (reading: Reading, boxes: readonly Box[]): string[] =>
  reading.shapes.filter((shape) => boxes.some((box) => meet(shape.body, box) || (shape.name !== null && meet(shape.name, box)))).map((shape) => shape.label)

/** The shapes of a reading that the stage has written no name for. */
const unnamed = (reading: Reading): string[] => reading.shapes.filter((shape) => shape.name === null).map((shape) => shape.label)

const STARTS = [
  // The message of the opening is a pop-up over the stage.
  { ui: 'classic', query: 'sample=tiny&mode=2d', popUp: true },
  // The simple UI draws no pop-up for it: the sentence stands at the right of the place line, off the stage.
  { ui: 'simple', query: 'sample=tiny&mode=2d&shell=lean', popUp: false },
] as const

for (const { ui, query, popUp } of STARTS) {
  test(`in the ${ui} UI the release rolled out in steps, opened by its card, shows every shape of every phase clear of the message that says where you are, of the phases’ window and of the bars, on Before and after each press on Next phase`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    await page.keyboard.press('ControlOrMeta+Alt+o')
    await page.locator('.ex-dialog').getByRole('tab', { name: 'Operations', exact: true }).click()
    await (await exampleCard(page, RELEASE)).click()
    await expect(page.locator('.ex-dialog')).toHaveCount(0)
    const inHand = win(page).locator('[role="radio"][aria-checked="true"]')
    await expect(inHand).toHaveText(PHASES[0])
    await viewAtRest(page)

    const next = win(page).getByRole('button', { name: 'Next phase', exact: true })
    if (popUp) {
      // The pointer at rest on the message holds it, as a person can: nothing below moves the pointer again.
      const message = (await page.locator('.chrome-toast:not([data-leaving])').first().boundingBox())!
      await page.mouse.move(message.x + message.width / 2, message.y + message.height / 2, { steps: 4 })
    } else {
      // The pointer goes where the next press is: where the card was it rests on a shape, whose name then stands in its card.
      await next.hover()
    }

    for (const phase of PHASES) {
      if (phase !== PHASES[0]) {
        if (popUp) {
          await pressIsOver(page)
          await next.focus()
          await page.keyboard.press('Enter')
        } else {
          await next.click()
        }
        await expect(inHand).toHaveText(phase)
        await viewAtRest(page)
      }
      // A shape that a phase brings is named once it has arrived: the page is read when every name stands.
      await expect.poll(async () => unnamed(await readingOf(page, FIXED)), { message: `on ${phase}, without a name`, timeout: 10_000 }).toEqual([])
      const reading = await readingOf(page, FIXED)
      expect(reading.messages.length > 0, `on ${phase} the message of the opening stands`).toBe(popUp)
      expect(reading.shapes.length, `on ${phase} the phase shows shapes`).toBeGreaterThan(0)
      expect(unnamed(reading), `on ${phase}, without a name`).toEqual([])
      expect(under(reading, reading.messages), `on ${phase}, under a message`).toEqual([])
      expect(under(reading, [reading.window]), `on ${phase}, under the phases’ window`).toEqual([])
      expect(under(reading, reading.bars), `on ${phase}, under a bar`).toEqual([])
      for (const message of reading.messages) {
        expect(reading.bars.filter((bar) => meet(message, bar)), `on ${phase} the message lies on no bar`).toEqual([])
        expect(meet(message, reading.window), `on ${phase} the message lies on the phases’ window`).toBe(false)
      }
    }
    expect(errors).toEqual([])
  })
}
