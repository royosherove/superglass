import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/**
 * Teams (the ground for swimlanes and for the hand-offs between teams): a shape is given a team
 * by keys alone, "Shapes show: Teams" rings the drawing by team, and the legend counts the teams and the
 * hand-offs between them with no run. At 1280 x 720, with a real pointer and real keys; what the stage draws is
 * read from the app, the legend, the menu and the message from the page.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const BETWEEN = '#ff2b2b'

/** The legend's lines, as a person reads them from top to bottom. */
const legend = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (document.querySelector<HTMLElement>('[data-testid="legend"]')?.innerText ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  )

const toasts = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.chrome-toast__text')].map((toast) => toast.textContent ?? ''))

const whole = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__app.useDoc.getState().doc))

const idOf = (page: Page, label: string): Promise<string> =>
  page.evaluate((name) => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)

/** The ring each named shape wears (null: none), as the stage draws it. */
const rings = (page: Page, labels: string[]): Promise<Array<string | null>> =>
  page.evaluate((names) => {
    const { useDoc, factory } = window.__app
    const nodes = Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>
    return names.map((name) => factory.stage.stationLook(nodes.find((node) => node.label === name)!.id).tint ?? null)
  }, labels)

/** The connectors drawn in the colour of a hand-off between teams, as "From > To". */
const crossings = (page: Page): Promise<string[]> =>
  page.evaluate((colour) => {
    const { useDoc, factory } = window.__app
    const { nodes, edges } = useDoc.getState().doc
    return (Object.values(edges) as Array<{ id: string; source: { nodeId: string }; target: { nodeId: string } }>)
      .filter((edge) => factory.stage.connectorLook(edge.id).tint === colour)
      .map((edge) => `${nodes[edge.source.nodeId].label} > ${nodes[edge.target.nodeId].label}`)
  }, BETWEEN)

async function click(page: Page, label: string, shift = false): Promise<void> {
  const at = await shapeOnPage(page, await idOf(page, label))
  if (shift) await page.keyboard.down('Shift')
  await page.mouse.click(at.x, at.y)
  if (shift) await page.keyboard.up('Shift')
}

/** Ctrl+K, the command's title, Enter: the menu "Set the team…" has the keyboard. */
async function openTeamMenu(page: Page, typed = 'set the team'): Promise<void> {
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText('Set the team…')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Set the team' })).toBeFocused()
}

async function give(page: Page, team: string): Promise<void> {
  await openTeamMenu(page)
  await page.keyboard.type(team)
  await page.keyboard.press('Enter')
  await expect(page.locator('.team-menu')).toHaveCount(0)
}

test('the lens Teams says where to begin on a drawing with no team, and rings nothing', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d&lens=teams')
  expect(await legend(page)).toEqual(['Shapes show: Teams', 'No shape has a team yet. Select shapes, then Set the team…'])
  // The legend can stand before the part of the app that says what the stage draws has loaded: the rings are read from it.
  await page.waitForFunction(() => !!window.__app.factory?.stage)
  expect(await rings(page, ['Coding agents', 'Reviewers', 'Main branch'])).toEqual([null, null, null])
})

test('two shapes get a team by keys: one ring, a row of the legend, a message, and one Undo takes it back', { tag: '@smoke' }, async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d&lens=teams')
  const before = await whole(page)
  await click(page, 'Coding agents')
  await click(page, 'Pull request', true)
  // "team" alone finds the command: it is its first row on this drawing.
  await openTeamMenu(page, 'team')
  await page.keyboard.type('Platform')
  await expect(page.locator('.team-menu [role="option"]')).toHaveText(['New team “Platform”'])
  await page.keyboard.press('Enter')

  const [agents, pullRequest, reviewers] = await rings(page, ['Coding agents', 'Pull request', 'Reviewers'])
  expect(agents).not.toBeNull()
  expect(pullRequest).toBe(agents)
  expect(reviewers).not.toBe(agents)
  const lines = await legend(page)
  expect(lines.slice(0, 5)).toEqual(['Shapes show: Teams', 'Platform', '2', 'No team yet', '11'])
  expect(lines).toContain('1 team. No work crosses between teams.')
  expect(await toasts(page)).toEqual(['2 shapes are of Platform now. Ctrl+Z takes it back.'])

  await page.keyboard.press('Control+z')
  expect(await whole(page)).toBe(before)
  expect(await rings(page, ['Coding agents', 'Pull request'])).toEqual([null, null])
})

test('two spellings are one team, and the hand-offs between teams are counted and drawn in one colour', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d&lens=teams')
  await click(page, 'Coding agents')
  await give(page, 'Platform')
  await click(page, 'Reviewers')
  await give(page, 'Security')
  await click(page, 'Main branch')
  await give(page, 'platform')

  const lines = await legend(page)
  expect(lines).toContain('2 teams. Work crosses between teams on 2 hand-offs.')
  expect(lines).toContain('Between teams')
  expect(await rings(page, ['Main branch'])).toEqual(await rings(page, ['Coding agents']))
  // The two connectors between Coding agents and Reviewers, and no other, wear the colour.
  expect((await crossings(page)).sort()).toEqual(['Coding agents > Reviewers', 'Reviewers > Coding agents'])

  // The row "Team" of the Design panel says the drawing's spelling, and a press on the legend's row lights that team alone.
  await expect(page.locator('.team-row__words')).toHaveText('Platform')
  // The row is the door a person finds without knowing a word: its button is on the screen before anything is scrolled.
  await expect(page.locator('.team-row button')).toBeInViewport({ ratio: 1 })
  await page.locator('[data-testid="legend"] .factory-legend__line', { hasText: 'Security' }).click()
  await expect.poll(() => page.evaluate(() => window.__app.factory.useRun.getState().lensGroups)).toEqual(['team:security'])
})

test('keys alone on a fresh page: a shape, the command, a name; Escape changes nothing', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  const before = await whole(page)
  await page.keyboard.press('Tab')
  await openTeamMenu(page)
  await page.keyboard.type('Platfrom')
  await page.keyboard.press('Escape')
  await expect(page.locator('.team-menu')).toHaveCount(0)
  expect(await whole(page)).toBe(before)

  await give(page, 'Platfrom')
  // The view showed nothing on its shapes: it shows the teams now, and the message says so.
  expect(await toasts(page)).toEqual(['1 shape is of Platfrom now. Ctrl+Z takes it back. Shapes show: Teams.'])
  expect((await legend(page))[0]).toBe('Shapes show: Teams')
})

test('a slip is cured by keys as the menu says them: the arrow Right, the name, Enter; no letter of the name reaches the drawing’s own keys', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await page.keyboard.press('Tab')
  await give(page, 'Platfrom')
  const slip = await whole(page)
  // What the letters of "Platform team" change when they reach the drawing: a layer is added, a tool armed, the zoom moved.
  const drawing = (): Promise<unknown> =>
    page.evaluate(() => {
      const { useDoc, useUI } = window.__app
      return { layers: useDoc.getState().doc.layers, tool: useUI.getState().tool, zoom: useUI.getState().zoomPercent }
    })
  const before = await drawing()

  await openTeamMenu(page)
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('textbox', { name: 'Rename Platfrom' })).toBeFocused()
  await page.keyboard.type('Platform team')
  await page.keyboard.press('Enter')
  await expect(page.locator('.team-menu [role="option"]').first()).toContainText('Platform team')
  await page.keyboard.press('Escape')
  expect(await legend(page)).toContain('Platform team')
  expect(await drawing()).toEqual(before)
  await page.keyboard.press('Control+z')
  expect(await whole(page)).toBe(slip)
})

test('while presenting, the words "by team" in the list of commands turn the lens Teams on', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d&present=1')
  const shown = (): Promise<{ presenting: boolean; lens: string }> =>
    page.evaluate(() => {
      const state = window.__app.useUI.getState()
      return { presenting: state.presenting, lens: state.lens[state.factoryView] }
    })
  // `?present=1` begins to present after the page's first frames: later than `openApp` answers where software draws.
  await expect.poll(shown).toEqual({ presenting: true, lens: 'none' })
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type('by team')
  await page.keyboard.press('Enter')
  await expect.poll(shown).toEqual({ presenting: true, lens: 'teams' })
})

test('with nothing selected, and in Basic, the command is greyed and says why', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('set the team')
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText('Select a shape first')
  await page.keyboard.press('Escape')

  await openApp(page, 'sample=review-bottleneck&mode=2d&app=basic')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Control+k')
  await page.keyboard.type('set the team')
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText('This belongs to the AI factory interface')
  await expect(page.locator('[data-testid="legend"]')).toHaveCount(0)
})
