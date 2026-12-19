import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TEXT_STEPS } from '../src/ui/settings/textSizeChoice.ts'
import { openApp } from './helpers.ts'
import { tellPlatform } from './keys.ts'
import { nameAtRest } from './layerNameOnStage.ts'

/*
 * At the largest text the foot line of the simple UI, in a window of 1280 px, keeps whole the first clause of
 * what it says of the layers in the 3D view: of a layer that is moved by its name, and of ticked layers. That
 * clause teaches the next step, and in the 3D view the line's button "Sheets" takes its room out of the
 * sentence. On "Layered system" with a real pointer; the size is the key the browser keeps, set before the page
 * loads. No unit test can see this: vitest lays nothing out.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const KEY = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step
const EXAMPLE = 'sample=layered-system&mode=3d&shell=lean'

/** What the foot line says: its first clause with the mark of the cut, how wide that clause is drawn in the line's own letters, and the room that the words have. */
const said = (page: Page) =>
  page.evaluate(() => {
    const says = document.querySelector<HTMLElement>('.lean-foot__says')!
    const words = says.firstElementChild as HTMLElement
    const letters = getComputedStyle(words)
    // Measured outside the line: the line fits itself again whenever its own words change.
    const probe = document.body.appendChild(document.createElement('span'))
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', whiteSpace: 'nowrap', font: letters.font, letterSpacing: letters.letterSpacing })
    probe.textContent = says.getAttribute('data-claim')
    const clause = probe.getBoundingClientRect().width
    probe.remove()
    return { claim: says.getAttribute('data-claim'), clause: Math.ceil(clause), room: words.clientWidth, size: document.documentElement.getAttribute('data-text-size') }
  })

/** Opens the example in the simple UI at the largest text, with the keys of Windows, and waits for the names of the layers. */
async function openLargest(page: Page): Promise<string[]> {
  await tellPlatform(page, 'windows')
  await page.addInitScript(([key, size]) => window.localStorage.setItem(key, JSON.stringify({ step: size })), [KEY, LARGEST] as const)
  const errors = await openApp(page, EXAMPLE)
  await nameAtRest(page, 'Services')
  return errors
}

/** The line has said this clause first and has the room to draw it whole. */
async function keepsWhole(page: Page, claim: string): Promise<void> {
  await expect.poll(async () => (await said(page)).claim, { message: 'the first clause of the line' }).toBe(claim)
  const { clause, room, size } = await said(page)
  expect(size, 'the largest text').toBe(LARGEST)
  expect(clause, `“${claim}” is ${clause} px wide and the words have ${room} px`).toBeLessThanOrEqual(room)
}

test('at the largest text the simple UI keeps whole that Shift raises, while a layer is moved by its name', async ({ page }) => {
  const errors = await openLargest(page)
  const at = await nameAtRest(page, 'Services')
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x + 140, at.y + 50, { steps: 6 })
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().gesture)).toBe('layerMove')
  await keepsWhole(page, 'Hold Shift and drag to raise;…')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('at the largest text the simple UI keeps whole how a second layer is ticked, and then how the ticked layers are merged', async ({ page }) => {
  const errors = await openLargest(page)
  for (const [layer, claim] of [
    ['Services', 'Ctrl-click a name to tick it too;…'],
    ['Data', 'Right-click a tick to merge them;…'],
  ]) {
    const at = await nameAtRest(page, layer)
    await page.mouse.move(at.x, at.y, { steps: 3 })
    await page.keyboard.down('Control')
    await page.mouse.down()
    await page.mouse.up()
    await page.keyboard.up('Control')
    await keepsWhole(page, claim)
  }
  expect(errors).toEqual([])
})
