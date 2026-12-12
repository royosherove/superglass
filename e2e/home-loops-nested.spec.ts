import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, homeLoopCount, homeLoopReach, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * Loops at one shape give way to each other, in the flat view: the testing example of one home ("Coding agent")
 * with three ends in a row to its east, "Checks", "CI" and "Review". Their loops lie inside each other, and the one
 * whose end is further away is the longer and the wider. What is read is what the stage draws.
 */

/** How far the drawn line of each of the three loops reaches, by its end. */
async function reaches(page: Page): Promise<Record<'checks' | 'ci' | 'review', { width: number; depth: number }>> {
  const [checks, ci, review] = await Promise.all(['h_checks', 'h_ci', 'h_review'].map((id) => homeLoopReach(page, id)))
  expect([checks, ci, review].every((reach) => reach !== null)).toBe(true)
  return { checks: checks!, ci: ci!, review: review! }
}

/** The second loop is longer and wider than the first, by more than a line's width. */
function expectBigger(bigger: { width: number; depth: number }, smaller: { width: number; depth: number }, what: string): void {
  expect(bigger.width, `${what}: longer`).toBeGreaterThan(smaller.width + 5)
  expect(bigger.depth, `${what}: wider`).toBeGreaterThan(smaller.depth + 5)
}

test('the further end has the bigger loop, before and after a shape is moved', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const errors = await openApp(page, 'mode=2d&sample=loops-nested')
  await viewAtRest(page)
  expect(await homeLoopCount(page)).toBe(5)
  const before = await reaches(page)
  expectBigger(before.ci, before.checks, 'the loop to CI round the loop to Checks')
  expectBigger(before.review, before.ci, 'the loop to Review round the loop to CI')

  // Review is dragged west to between Checks and CI: now CI is the furthest end, and Review's loop lies inside CI's.
  const [review, checks, ci] = await Promise.all(['n_review', 'n_checks', 'n_ci'].map((id) => shapeOnPage(page, id)))
  await drag(page, review, { x: (checks.x + ci.x) / 2, y: review.y })
  const [moved, west, east] = await Promise.all(['n_review', 'n_checks', 'n_ci'].map((id) => nodePosition(page, id)))
  expect(moved.x).toBeGreaterThan(west.x)
  expect(moved.x).toBeLessThan(east.x)
  await viewAtRest(page)
  const after = await reaches(page)
  expectBigger(after.review, after.checks, 'the loop to Review round the loop to Checks')
  expectBigger(after.ci, after.review, 'the loop to CI round the loop to Review')
  expect(errors).toEqual([])
})
