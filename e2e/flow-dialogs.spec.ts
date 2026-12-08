import { expect, test } from '@playwright/test'
import { openApp, ui } from './helpers.ts'

test.describe('data flow and dialogs', () => {
  test('P plays the data flow and Shift+P stops it', async ({ page }) => {
    // Data flow belongs to the Basic interface; in AI factory the same keys play the scenario.
    const errors = await openApp(page, 'app=basic&sample=kitchen&mode=3d')
    await page.keyboard.press('p')
    await page.waitForTimeout(2500)
    const playing = await page.evaluate(() => {
      const s = window.__arch3d.sim.useSim.getState()
      return { playing: s.playing as boolean, emitted: s.stats.emitted as number }
    })
    expect(playing.playing).toBe(true)
    expect(playing.emitted).toBeGreaterThan(0)
    await page.keyboard.press('Shift+p')
    await page.waitForTimeout(200)
    expect(await page.evaluate(() => window.__arch3d.sim.useSim.getState().playing)).toBe(false)
    expect(errors).toEqual([])
  })

  test('the list of commands, the cheat sheet and the export dialog open from the keyboard', async ({ page }) => {
    await openApp(page)
    await page.keyboard.press('ControlOrMeta+k')
    await page.waitForTimeout(250)
    expect(await ui(page, 'dialog')).toBe('palette')
    await page.keyboard.type('diam')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(250)
    expect(await ui(page, 'dialog')).toBeNull()
    expect(await ui(page, 'tool')).toBe('place')
    await page.keyboard.press('Escape')

    await page.keyboard.press('Shift+/')
    await page.waitForTimeout(250)
    expect(await ui(page, 'dialog')).toBe('shortcuts')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(200)

    await page.keyboard.press('ControlOrMeta+e')
    await page.waitForTimeout(400)
    expect(await ui(page, 'dialog')).toBe('export')
  })
})
