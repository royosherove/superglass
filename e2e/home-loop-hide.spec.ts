import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { homeLoopCount, homeLoopSeenClear, openApp, settled, ui, viewAtRest } from './helpers.ts'

/**
 * One loop hides its arch or its shadow, on the example of loops in the 3D view: a right click on the loop opens
 * its menu, a row takes that part of that loop away and leaves every other loop as it was, Undo brings it back,
 * and the drawing that the browser keeps still hides it after a reload. What is read is what the stage draws: for
 * each loop, by its id in the stage's own table, how many pieces its line and its dashed line have.
 */

const INTERFACES = { advanced: 'app=basic', simple: 'app=basic&shell=lean' }

/** The loop of two shapes of the example, from "Approve" to "Answer". */
const LOOP = 'h_between'

interface DrawnLoops {
  userData: { homeLoopsDrawn?: Map<string, { pieces: number; shadows: number }> }
}

/** How many pieces the stage draws of each loop right now: of its line (`arch`) and of its dashed line (`shadow`). */
const drawn = (page: Page): Promise<Record<string, { arch: number; shadow: number }>> =>
  page.evaluate(() => {
    const loops = (window.__app.bridge.root!.scene as unknown as { getObjectByName(name: string): DrawnLoops | undefined }).getObjectByName('home-loops')
    return Object.fromEntries([...(loops?.userData.homeLoopsDrawn ?? [])].map(([id, { pieces, shadows }]) => [id, { arch: pieces, shadow: shadows }]))
  })

/** What the stage draws once two looks in a row find the same: the count of what a frame draws stands still. */
async function drawnAtRest(page: Page): Promise<Record<string, { arch: number; shadow: number }>> {
  let was = ''
  for (let look = 0; look < 100; look++) {
    const now = await drawn(page)
    const said = JSON.stringify(now)
    if (said === was && Object.keys(now).length > 0) return now
    was = said
    await settled(page)
  }
  throw new Error('What the stage draws of its loops did not come to rest.')
}

const menu = (page: Page) => page.getByRole('menu', { name: 'Loop menu' })
const row = (page: Page, name: string) => menu(page).getByRole('menuitemcheckbox', { name })

for (const [name, query] of Object.entries(INTERFACES)) {
  test(`a right click on a loop opens its menu: Hide the shadow takes the dashed line of that loop away and leaves its arch, Undo brings it back, Hide the arch takes the arch away, and a reload keeps it (the ${name} UI)`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    const errors = await openApp(page, `${query}&sample=loops-through&mode=3d`)
    await viewAtRest(page)
    await expect.poll(() => homeLoopCount(page)).toBe(5)
    const picked = (id: string | null) => expect.poll(() => ui<string | null>(page, 'pickedHomeLoopId')).toBe(id)
    const whole = await drawnAtRest(page)
    const others = (all: Record<string, { arch: number; shadow: number }>) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== LOOP))
    expect(whole[LOOP].arch * whole[LOOP].shadow).toBeGreaterThan(0)
    const [archSeen, shadowSeen] = [await homeLoopSeenClear(page, LOOP, 'line'), await homeLoopSeenClear(page, LOOP, 'dashes')]
    const [onArch, onShadow] = [archSeen[0], shadowSeen[0]]
    if (!onArch || !onShadow) throw new Error('No point of the arch or of the dashed line is seen clear of every shape.')
    // Seen from here the arch passes close over its own dashed line: the point of the arch that is seen furthest from that line.
    const fromShadow = (at: { x: number; y: number }) => Math.min(...shadowSeen.map((point) => Math.hypot(at.x - point.x, at.y - point.y)))
    const onArchAlone = archSeen.reduce((far, point) => (fromShadow(point) > fromShadow(far) ? point : far))
    expect(fromShadow(onArchAlone)).toBeGreaterThan(20)
    /** A click of the other button there: the menu of the loop is open. */
    const openMenu = async (at: { x: number; y: number }): Promise<void> => {
      await page.mouse.click(at.x, at.y, { button: 'right' })
      await expect(menu(page)).toBeVisible()
    }

    await test.step('a right click on the arch picks the loop and opens a menu of Text, Colour, Reverse, Hide the arch, Hide the shadow, Add a point, Put back to its plain shape and Delete, neither of the two ticked', async () => {
      await picked(null)
      await openMenu(onArch)
      await picked(LOOP)
      await expect(menu(page).getByRole('menuitemcheckbox')).toHaveText(['Hide the arch', 'Hide the shadow'])
      await expect(menu(page).getByRole('menuitem')).toHaveText([/^Text/, /^Colour/, /^Reverse/, /^Add a point/, /^Put back to its plain shape/, /^Delete/])
      for (const part of ['Hide the arch', 'Hide the shadow']) await expect(row(page, part)).toHaveAttribute('aria-checked', 'false')
    })

    await test.step('Hide the shadow: the dashed line of that loop has no piece, its arch has the pieces that it had, and every other loop is as it was', async () => {
      await row(page, 'Hide the shadow').click()
      await expect.poll(async () => (await drawn(page))[LOOP]).toEqual({ arch: whole[LOOP].arch, shadow: 0 })
      expect(others(await drawnAtRest(page))).toEqual(others(whole))
      await picked(LOOP)
    })

    await test.step('the menu again: Hide the shadow is ticked and Hide the arch is grey with its reason', async () => {
      await openMenu(onArch)
      await expect(row(page, 'Hide the shadow')).toHaveAttribute('aria-checked', 'true')
      await expect(row(page, 'Hide the arch')).toBeDisabled()
      await expect(row(page, 'Hide the arch')).toContainText('The shadow is hidden: a loop shows at least one of the two.')
      await page.keyboard.press('Escape')
      await expect(menu(page)).toHaveCount(0)
    })

    await test.step('Undo brings the dashed line back, to the number', async () => {
      await page.keyboard.press('ControlOrMeta+z')
      await expect.poll(() => drawn(page)).toEqual(whole)
    })

    await test.step('Hide the arch: the arch has no piece and the dashed line has its pieces; a click on the dashed line picks the loop and a click where the arch stood picks nothing', async () => {
      await openMenu(onArch)
      await row(page, 'Hide the arch').click()
      await expect.poll(async () => (await drawn(page))[LOOP]).toEqual({ arch: 0, shadow: whole[LOOP].shadow })
      expect(others(await drawnAtRest(page))).toEqual(others(whole))
      await page.keyboard.press('Escape')
      await picked(null)
      await page.mouse.click(onShadow.x, onShadow.y)
      await picked(LOOP)
      await page.keyboard.press('Escape')
      await picked(null)
      await page.mouse.click(onArchAlone.x, onArchAlone.y)
      await settled(page)
      await picked(null)
    })

    await test.step('the page loaded again with the drawing that the browser kept: the arch of that loop is still away', async () => {
      // An example opened from a link is not kept, by the app's own rule: its drawing is laid into a page of the
      // browser's own, which keeps it.
      const hidden = await page.evaluate(() => window.__app.useDoc.getState().doc)
      await openApp(page, `${query}&mode=3d`)
      await page.evaluate((doc) => {
        window.__app.useDoc.getState().setDocument(doc)
        window.__app.runCommand('view.fit')
      }, hidden)
      await viewAtRest(page)
      await expect.poll(async () => (await drawn(page))[LOOP]).toEqual({ arch: 0, shadow: whole[LOOP].shadow })
      await page.waitForTimeout(1500)
      await page.reload()
      await page.waitForFunction(() => !!window.__app?.bridge?.root, null, { timeout: 75_000 })
      await viewAtRest(page)
      await expect.poll(async () => (await drawn(page))[LOOP]).toEqual({ arch: 0, shadow: whole[LOOP].shadow })
      expect(others(await drawnAtRest(page))).toEqual(others(whole))
    })

    expect(errors).toEqual([])
  })
}
