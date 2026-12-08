import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage } from './helpers.ts'

/**
 * Hand-offs between teams in a run (swimlanes and teams with their hand-offs; what a presenter says to a
 * room: "here work crosses to security, and waits two days"). With a run made and the lens Teams
 * on, the legend says how often work crossed from one team to another and the typical wait, the receiving shape
 * wears a badge, Observe's look "Hand-offs between teams" holds a table, and Simulate's text names the pairs.
 * At 1280 x 720, with a real pointer and real keys; the figures are held against the run's own spans. The
 * legend's figures are read as a person reads them, and at 1600 x 1000 too, where the list has its room.
 */

test.use({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] })

const PLATFORM = ['New ticket', 'Coding agents', 'Pull request', 'CI pipeline', 'Risk router']

/**
 * What the legend says of the lens, as a person reads it: the lines of its list that are whole in sight (never
 * the card's text, which holds what is scrolled away); and where the room has no list (beside Simulate's card
 * at 1280 x 720 the groups are counted on the title's line), what that count lists under the pointer.
 */
async function legend(page: Page): Promise<string[]> {
  const count = page.getByTestId('legend-groups-count')
  if ((await count.count()) === 0) {
    return page.evaluate(() => {
      const list = document.querySelector<HTMLElement>('[data-testid="legend"] .factory-legend__body')
      if (list === null) return []
      const room = list.getBoundingClientRect()
      return [...list.querySelectorAll<HTMLElement>('.factory-legend__line, .factory-legend__says, .factory-legend__found')]
        .filter((line) => line.getBoundingClientRect().top >= room.top - 0.5 && line.getBoundingClientRect().bottom <= room.bottom + 0.5)
        .map((line) => line.innerText.replace(/\s+/g, ' ').trim())
    })
  }
  return underCount(page)
}

/** What the count on the legend's title line lists under the pointer: every group and every sentence of the lens. */
async function underCount(page: Page): Promise<string[]> {
  await page.getByTestId('legend-groups-count').hover()
  const listed = page.locator('.k-tooltip .legend-marks__all')
  await expect(listed).toBeVisible()
  return (await listed.innerText())
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

const idOf = (page: Page, label: string): Promise<string> =>
  page.evaluate((name) => (Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((node) => node.label === name)!.id, label)

/** Ctrl+K, words, Enter: the first row must hold `title`. */
async function command(page: Page, typed: string, title: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText(title)
  await page.keyboard.press('Enter')
}

/** Selects the shapes by a real pointer and gives them a team by keys alone. */
async function give(page: Page, labels: string[], team: string): Promise<void> {
  for (const [index, label] of labels.entries()) {
    const at = await shapeOnPage(page, await idOf(page, label))
    if (index > 0) await page.keyboard.down('Shift')
    await page.mouse.click(at.x, at.y)
    if (index > 0) await page.keyboard.up('Shift')
  }
  await command(page, 'set the team', 'Set the team…')
  await expect(page.getByRole('combobox', { name: 'Set the team' })).toBeFocused()
  await page.keyboard.type(team)
  await page.keyboard.press('Enter')
  await expect(page.locator('.team-menu')).toHaveCount(0)
}

/** review-bottleneck with Platform and Security given, the lens Teams on, and Simulate's run of the whole load made. */
async function withTeamsAndARun(page: Page): Promise<void> {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await give(page, PLATFORM, 'Platform')
  await give(page, ['Reviewers'], 'Security')
  await page.keyboard.press('Shift+3')
  await page.waitForFunction(() => {
    const run = window.__arch3d.factory.useRun.getState().run
    return run !== null && run.part === 'load' && Number.isFinite(run.ended) && run.items.length > 1
  })
  await command(page, 'show teams', 'Shapes show: teams')
}

/** Puts the playhead at a share of the run and lets the stage draw it. */
async function seek(page: Page, share: number): Promise<void> {
  await page.evaluate((part) => {
    const state = window.__arch3d.factory.useRun.getState()
    state.seek(state.run!.ended * part)
  }, share)
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

const badgeAt = (page: Page, label: string): Promise<string | null> =>
  page.evaluate((name) => {
    const { useDoc, factory } = window.__arch3d
    const node = (Object.values(useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((one) => one.label === name)!
    return factory.stage.stationLook(node.id).badge?.text ?? null
  }, label)

/** How often work arrived at Reviewers from a shape of Platform, worked out from the run's own moves. */
const arrivalsFromPlatform = (page: Page): Promise<number> =>
  page.evaluate((platform) => {
    const { useDoc, factory } = window.__arch3d
    const { nodes, edges } = useDoc.getState().doc as { nodes: Record<string, { id: string; label: string }>; edges: Record<string, { id: string; source: { nodeId: string }; target: { nodeId: string } }> }
    const reviewers = Object.values(nodes).find((node) => node.label === 'Reviewers')!.id
    const into = new Set(Object.values(edges).filter((edge) => edge.target.nodeId === reviewers && platform.includes(nodes[edge.source.nodeId].label)).map((edge) => edge.id))
    return factory.useRun.getState().run!.spans.filter((span: { kind: string; back?: boolean; at: string; via?: string }) => span.kind === 'move' && !span.back && span.via === undefined && into.has(span.at)).length
  }, PLATFORM)

const count = (text: string): number => Number(text.replace(/,/g, ''))

/** The rows of the legend's list that its box cuts through: in sight, and not whole. */
const rowsCutThrough = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const list = document.querySelector<HTMLElement>('[data-testid="legend"] .factory-legend__body')
    if (list === null) return []
    const room = list.getBoundingClientRect()
    return [...list.querySelectorAll<HTMLElement>('.factory-legend__line, .factory-legend__says, .factory-legend__found')]
      .filter((line) => line.getBoundingClientRect().top < room.bottom - 0.5 && line.getBoundingClientRect().bottom > room.bottom + 0.5)
      .map((line) => line.innerText.replace(/\s+/g, ' ').trim())
  })

/** The teams of the factory sample: one for the first seven shapes of each of three layers. */
const BY_LAYER = { Product: 'People and channels', 'Agent platform': 'Agents', Delivery: 'Delivery' }

test('on "AI software factory" with three teams and a run, no row of the legend is cut through and the count holds the hand-offs that are out of sight', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d')
  // Given by the store: the case holds what the legend shows of eight lines in the room it has, not the giving.
  await page.evaluate((byLayer) => {
    type Shape = { layerId: string; factory?: { facts?: Record<string, unknown> } }
    window.__arch3d.useDoc.getState().apply((draft: { nodes: Record<string, Shape>; layers: Array<{ id: string; name: string }> }) => {
      for (const [team, name] of Object.entries(byLayer)) {
        const layer = draft.layers.find((one) => one.name === name)!.id
        const shapes = Object.values(draft.nodes).filter((one) => one.layerId === layer)
        for (const shape of shapes.slice(0, 7)) shape.factory = { ...shape.factory, facts: { ...shape.factory?.facts, team } }
      }
    })
  }, BY_LAYER)
  await page.keyboard.press('Shift+3')
  await page.waitForFunction(() => {
    const run = window.__arch3d.factory.useRun.getState().run
    return run !== null && run.part === 'load' && Number.isFinite(run.ended) && run.items.length > 1
  })
  await command(page, 'show teams', 'Shapes show: teams')
  await seek(page, 1)
  // Eight lines for a list of 64 px: whole rows of it are in sight, and the count says that there are more.
  await expect(page.getByTestId('legend-groups-count')).toBeVisible()
  expect(await rowsCutThrough(page)).toEqual([])
  const listed = await underCount(page)
  expect(listed.some((line) => /^Work crossed between teams [\d,]+ times? in this run/.test(line))).toBe(true)
  expect(listed.some((line) => /^Product to Agent platform: [\d,]+ times?/.test(line))).toBe(true)
  expect(listed.some((line) => line.endsWith('The counts are of the whole drawing. Not in this diagram: Agent platform 17, Delivery 21, No team yet 17.'))).toBe(true)
})

/** Beside Simulate's card the legend has no room for its list in the first window and has it in the second. */
const WINDOWS = [
  { width: 1280, height: 720, list: false },
  { width: 1600, height: 1000, list: true },
]

for (const { list, ...size } of WINDOWS) test(`with a run the legend says how often work crossed between teams and the typical wait, and the receiving shape wears a badge (${size.width} x ${size.height})`, async ({ page }) => {
  await page.setViewportSize(size)
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await give(page, PLATFORM, 'Platform')
  await give(page, ['Reviewers'], 'Security')
  await command(page, 'show teams', 'Shapes show: teams')
  // Before the run: the drawing's own counts.
  await expect.poll(() => legend(page)).toContain('Platform to Security: 2 hand-offs')
  expect(await badgeAt(page, 'Reviewers')).toBeNull()

  await page.keyboard.press('Shift+3')
  await page.waitForFunction(() => {
    const run = window.__arch3d.factory.useRun.getState().run
    return run !== null && run.part === 'load' && Number.isFinite(run.ended) && run.items.length > 1
  })
  await command(page, 'show teams', 'Shapes show: teams')
  await seek(page, 1)
  const times = await arrivalsFromPlatform(page)
  expect(times).toBeGreaterThan(10)

  // Where the list has its room the figures stand in it; where it has none, in the count on the title's line.
  await expect(page.getByTestId('legend-groups-count')).toHaveCount(list ? 0 : 1)
  const lines = await legend(page)
  expect(lines.some((line) => /^Work crossed between teams [\d,]+ times in this run and waited .+ in all\.$/.test(line))).toBe(true)
  const pair = lines.find((line) => line.startsWith('Platform to Security: '))
  expect(pair).toMatch(/^Platform to Security: [\d,]+ times(, of them [\d,]+ came back)?, waits \S+ \S+$/)
  // ONE number: the legend's, the badge's and the run's own arrivals.
  expect(count(pair!.match(/: ([\d,]+) times/)![1])).toBe(times)
  const badge = await badgeAt(page, 'Reviewers')
  expect(badge).toMatch(/^from Platform: [\d,]+ · waits \S+ \S+$/)
  expect(count(badge!.match(/: ([\d,]+) /)![1])).toBe(times)

  // The badge counts up with the playhead.
  await seek(page, 1 / 3)
  const early = await badgeAt(page, 'Reviewers')
  expect(count(early!.match(/: ([\d,]+) /)![1])).toBeLessThan(times)

  // Simulate's text: the two blocks after "Waited most:".
  await seek(page, 1)
  await command(page, 'copy the results as text', 'Copy the results as text')
  const text = await page.evaluate(() => navigator.clipboard.readText())
  const blocks = text.split('\n\n').map((block) => block.split('\n')[0])
  expect(blocks.indexOf('Waited most between teams:')).toBe(blocks.indexOf('Waited most:') + 1)
  expect(blocks.indexOf('By team:')).toBe(blocks.indexOf('Waited most:') + 2)
  expect(text).toMatch(new RegExp(`- Platform to Security at Reviewers: ${times.toLocaleString('en-US')} times \\(`))
})

test('Observe, "Highlight hand-offs between teams": the table counts the run’s arrivals, plates stand at the receiving shapes, and a row goes to its shape', async ({ page }) => {
  await withTeamsAndARun(page)
  // With a shape selected the side tab is about that shape: Esc lets go of the one that was given its team.
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds.length)).toBe(0)
  await page.keyboard.press('Shift+4')
  await command(page, 'hand-offs between teams', 'Highlight hand-offs between teams')
  await seek(page, 1)
  const times = await arrivalsFromPlatform(page)

  const table = page.getByTestId('observe-look-table')
  await expect(table).toContainText('Work crossed between teams')
  await expect(table.locator('thead th')).toHaveText(['Shape', 'From', 'To', 'Work', 'Times', 'Typical wait', 'Slow wait', 'Waited in all'])
  const row = table.locator('tbody tr', { hasText: 'Reviewers' }).first()
  const cells = await row.locator('td').allInnerTexts()
  expect(cells.slice(0, 3)).toEqual(['Platform', 'Security', 'pull request'])
  expect(count(cells[3])).toBe(times)
  // The card on the stage says what the look counts so far.
  await expect(page.getByTestId('observe-card').first()).toContainText('Hand-offs between teams:')
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().lens.observe)).toBe('teams')

  // At a third of the run the count is lower.
  await seek(page, 1 / 3)
  await expect.poll(async () => count((await row.locator('td').allInnerTexts())[3])).toBeLessThan(times)

  // A press on the row selects the receiving shape.
  await seek(page, 1)
  await row.locator('th').click()
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().selection.nodeIds)).toEqual([await idOf(page, 'Reviewers')])
})

test('a team changed while a run stands: the legend and the badges count the same run anew, with the teams as they are', async ({ page }) => {
  await withTeamsAndARun(page)
  await seek(page, 1)
  expect(await badgeAt(page, 'Risk router')).toBeNull()
  const before = await badgeAt(page, 'Reviewers')

  await give(page, ['Risk router'], 'Security')
  await page.keyboard.press('Escape')
  await expect.poll(() => legend(page)).toContainEqual(expect.stringMatching(/^Platform to Security at Risk router: [\d,]+ times/))
  await seek(page, 1)
  expect(await badgeAt(page, 'Risk router')).toMatch(/^from Platform: [\d,]+/)
  // The router is the receiving team's now: only what comes round to Reviewers from Platform still crosses there.
  const after = await badgeAt(page, 'Reviewers')
  expect(count(after!.match(/: ([\d,]+) /)![1])).toBeLessThan(count(before!.match(/: ([\d,]+) /)![1]))
})

test('a team given while Observe is open: the look’s table follows it', async ({ page }) => {
  await withTeamsAndARun(page)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Shift+4')
  await command(page, 'hand-offs between teams', 'Highlight hand-offs between teams')
  await seek(page, 1)
  const rowOf = (shape: string) => page.getByTestId('observe-look-table').locator('tbody tr', { hasText: shape })
  await expect(rowOf('Reviewers')).toHaveCount(1)
  await expect(rowOf('Risk router')).toHaveCount(0)

  await give(page, ['Risk router'], 'Security')
  // With a shape selected the side tab is about that shape: Esc lets go of it.
  await page.keyboard.press('Escape')
  await expect(rowOf('Risk router')).toHaveCount(1)
})

test('a drawing with no team: the look says one sentence and no shape wears a badge', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await page.keyboard.press('Shift+4')
  await page.waitForFunction(() => window.__arch3d.factory.useRun.getState().run !== null)
  await command(page, 'hand-offs between teams', 'Highlight hand-offs between teams')
  const table = page.getByTestId('observe-look-table')
  await expect(table).toContainText('No shape has a team yet. Select shapes, then Set the team…')
  await expect(table.locator('tbody tr')).toHaveCount(0)
  expect(await badgeAt(page, 'Reviewers')).toBeNull()
})
