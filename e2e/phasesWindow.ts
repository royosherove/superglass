import type { Page } from '@playwright/test'

/*
 * What the browser files of the phases' window both read of the page (phases-window.spec.ts: its x and its chip;
 * phases-window-move.spec.ts: the move).
 */

/** The phases' window. */
export const win = (page: Page) => page.getByTestId('phase-bar')

/** The stage's box on the page. */
export const stageBox = async (page: Page) => (await page.getByTestId('stage').boundingBox())!

/** The ids of the selected shapes. */
export const selected = (page: Page) => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)

/** The zoom as the page says it ("39%"), as a number. */
export const zoomSaid = async (page: Page) => parseInt(await page.locator('button, span, output').filter({ hasText: /^\d+\s?%$/ }).first().innerText(), 10)
