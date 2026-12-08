import type { Page } from '@playwright/test'
import type { Finding } from '../../src/stageRoom/tries/judge.ts'
import type { Shape } from '../../src/stageRoom/tries/room.ts'
import type { WithReader } from './read.ts'
import { readRoom } from './read.ts'

/*
 * RULE 5: NO BUTTON UNDER THE POINTER THAT PRESSED THE DRAWING (once a bar arrived under the
 * pointer and the second press of a double press landed on "Larger text"). Real presses of the real pointer.
 */

/** For so long after a press the pointer's place is read in every frame (the brief's rule 5). */
const HELD_MS = 700
/** The two presses of a double press stand this far apart. */
const BETWEEN_MS = 180

/** What of the page a press at a point would meet: null for the drawing. */
const metAt = (page: Page, at: { x: number; y: number }): Promise<string | null> => page.evaluate(({ x, y }) => (window as WithReader).__roomTries!.metAt(x, y), at)

/**
 * Presses a shape once and looks, in every frame from the press for 700 ms, at what lies under the pointer:
 * anything but the drawing is a finding, with the moment it came.
 */
export async function pressWatched(page: Page, shape: Shape): Promise<Finding[]> {
  const { x, y } = shape.middle
  await page.mouse.move(x, y, { steps: 4 })
  await page.evaluate(([x, y, ms]) => (window as WithReader).__roomTries!.watchPress(x, y, ms), [x, y, HELD_MS] as const)
  await page.mouse.down()
  await page.mouse.up()
  const met = await page.evaluate(() => (window as WithReader).__roomTries!.held())
  return met ? [{ rule: 5, a: 'the pointer', b: met.met, says: `${Math.round(met.after)} ms after the press on "${shape.name}" the pointer that pressed it (${Math.round(x)},${Math.round(y)}) rests on ${met.met}, not on the drawing` }] : []
}

/** At rest: does a button lie where the pointer pressed the drawing, or let it go? */
export async function underThePointer(page: Page, at: { x: number; y: number }, how: string): Promise<Finding[]> {
  const met = await metAt(page, at)
  return met === null ? [] : [{ rule: 5, a: 'the pointer', b: met, says: `at rest ${met} lies where the pointer ${how} (${Math.round(at.x)},${Math.round(at.y)}), not the drawing` }]
}

/**
 * A DOUBLE PRESS on a shape, as a person opens its options: both presses land on the drawing, the shape's
 * options open, and its text is the size it was.
 */
export async function pressTwice(page: Page, shape: Shape): Promise<Finding[]> {
  const { x, y } = shape.middle
  await page.keyboard.press('Escape')
  await page.mouse.move(x, y, { steps: 4 })
  await page.waitForTimeout(400)
  await page.mouse.down()
  await page.mouse.up()
  await page.waitForTimeout(BETWEEN_MS)
  const second = await metAt(page, { x, y })
  // The second press of two says so, as a real pointer's does: without it the browser tells the page of no double press.
  await page.mouse.down({ clickCount: 2 })
  await page.mouse.up({ clickCount: 2 })
  const opened = await page
    .locator('[data-testid="shape-options"]')
    .waitFor({ timeout: 1500 })
    .then(() => true, () => false)
  const textSize = (await readRoom(page)).shapes.find((now) => now.id === shape.id)?.textSize
  const said = [
    ...(second === null ? [] : [`its second press landed on ${second}`]),
    ...(opened ? [] : ['the shape’s options did not open']),
    ...(textSize === shape.textSize ? [] : [`the shape’s text went from ${shape.textSize} to ${textSize}`]),
  ]
  if (opened) await page.keyboard.press('Escape')
  return said.length === 0 ? [] : [{ rule: 5, a: 'a double press', b: second ?? 'the drawing', says: `a double press on "${shape.name}" (${Math.round(x)},${Math.round(y)}): ${said.join('; ')}` }]
}
