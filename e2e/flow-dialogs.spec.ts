import { expect, test } from '@playwright/test'
import { TECH } from '../src/name.mjs'
import { openApp, ui } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'

test.describe('data flow and dialogs', () => {
  test('Space plays the data flow and Shift+P stops it', { tag: '@smoke' }, async ({ page }) => {
    // Data flow belongs to the Basic interface; in AI factory the same keys play the scenario.
    const errors = await openApp(page, 'app=basic&sample=kitchen&mode=3d')
    await page.keyboard.press(PLAY_KEY)
    await page.waitForTimeout(2500)
    const playing = await page.evaluate(() => {
      const s = window.__app.sim.useSim.getState()
      return { playing: s.playing as boolean, emitted: s.stats.emitted as number }
    })
    expect(playing.playing).toBe(true)
    expect(playing.emitted).toBeGreaterThan(0)
    await page.keyboard.press('Shift+p')
    await page.waitForTimeout(200)
    expect(await page.evaluate(() => window.__app.sim.useSim.getState().playing)).toBe(false)
    expect(errors).toEqual([])
  })

  test('the list of commands, the cheat sheet and the export dialog open from the keyboard', { tag: '@smoke' }, async ({ page }) => {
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

  test('a script reaches the data flow through the page’s handle under every name that the declaration reads, and the line that the panel gives to copy runs as it stands', async ({ page }) => {
    const errors = await openApp(page, 'app=basic&sample=kitchen&mode=3d')
    const names = [...TECH.pageHandle.read]
    expect(names.length).toBeGreaterThan(1)
    // One object under every name: what a script does under the last of them shows under the first.
    const reached = await page.evaluate((handles) => {
      const host = window as unknown as Record<string, { flow: { play(): void; status(): { playing: boolean } } } | undefined>
      const one = handles.every((name) => typeof host[name] === 'object' && host[name] === host[handles[0]])
      host[handles[handles.length - 1]]?.flow.play()
      return { one, playing: host[handles[0]]?.flow.status().playing }
    }, names)
    expect(reached).toEqual({ one: true, playing: true })

    await page.evaluate(() => window.__app.runCommand('flow.liveFeed'))
    const line = page.locator('.k-copyline', { has: page.getByRole('button', { name: 'Copy this line' }) }).locator('code')
    const script = (await line.textContent()) ?? ''
    expect(script.startsWith(`window.${TECH.pageHandle.written}.flow.emit(`)).toBe(true)
    // The line as it stands, as a person pastes it into the console: one event, shown.
    expect(await page.evaluate(script)).toBe(1)
    expect(errors).toEqual([])
  })
})
