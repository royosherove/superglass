import type { Page } from '@playwright/test'

/** The key under which the browser keeps what a layer sheet fits in the 3D view, and what it keeps there for "The whole drawing". */
export const SHEET_FIT_KEY = 'superglass.sheetFit'
export const WHOLE_DRAWING = '{"fit":"whole"}'

/**
 * Before `openApp`: "The whole drawing" kept as what a layer sheet fits (Settings, "Look"), so every sheet is as
 * large as the whole drawing: for a case that holds the drawing with sheets of one size.
 */
export async function sheetsOfOneSize(page: Page): Promise<void> {
  await page.addInitScript(([key, whole]) => window.localStorage.setItem(key, whole), [SHEET_FIT_KEY, WHOLE_DRAWING])
}
