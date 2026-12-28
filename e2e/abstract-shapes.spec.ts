import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { lastNodeIds, nodeCount, openApp, stageCentre } from './helpers.ts'

/**
 * The shapes of the pack "Abstract bindings" are found by "abstract" after "/" and in the Library, in both
 * interfaces. Each lands as a tile of its own in Icon tiles, shows the picture of a built-in shape in the other
 * sets that have pictures, and is its outline in Classic shapes.
 */

const INTERFACES = [
  { name: 'AI factory', query: 'sample=tiny&mode=2d' },
  { name: 'Basic', query: 'app=basic&sample=tiny&mode=2d' },
]
const SHELLS = [
  { name: 'the simple UI', shell: 'lean' },
  { name: 'the classic UI', shell: 'full' },
]
const ORANGE = '#ff9a3d'
/** The shapes of the pack in the catalogue's order, each with the title of its row. */
const SHAPES = [
  { concept: 'abstract-definition', title: 'Factory definition' },
  { concept: 'abstract-slot', title: 'Slot' },
  { concept: 'abstract-station-intake', title: 'Intake station' },
  { concept: 'abstract-station-specify', title: 'Specify station' },
  { concept: 'abstract-station-build', title: 'Build station' },
  { concept: 'abstract-station-verify', title: 'Verify station' },
  { concept: 'abstract-station-accept', title: 'Accept station' },
  { concept: 'abstract-station-release', title: 'Release station' },
  { concept: 'abstract-station-learn', title: 'Learn station' },
  { concept: 'abstract-gate-spec', title: 'Spec gate' },
  { concept: 'abstract-gate-merge', title: 'Merge gate' },
  { concept: 'abstract-gate-deploy', title: 'Deploy gate' },
  { concept: 'abstract-gate-binding-change', title: 'Binding-change gate' },
  { concept: 'abstract-gate-production-action', title: 'Production action gate' },
  { concept: 'abstract-intake-issue-tracker', title: 'Issue tracker intake' },
  { concept: 'abstract-intake-production-signal', title: 'Production alarm intake' },
  { concept: 'abstract-intake-customer-voice', title: 'Customer feedback intake' },
  { concept: 'abstract-intake-product-owner', title: 'Human request intake' },
  { concept: 'abstract-intake-test-finding', title: 'Failing check intake' },
  { concept: 'abstract-intake-schedule', title: 'Scheduled intake' },
  { concept: 'abstract-intake-review-comment', title: 'Review comment intake' },
  { concept: 'abstract-intake-dependency-feed', title: 'Package update intake' },
  { concept: 'abstract-intake-agent-handoff', title: 'Agent handoff intake' },
  { concept: 'abstract-platform-orchestration', title: 'Orchestration' },
  { concept: 'abstract-platform-context-memory', title: 'Context and memory' },
  { concept: 'abstract-platform-isolated-runtime', title: 'Isolated runtime' },
  { concept: 'abstract-platform-models-tools-identity', title: 'Access and identity' },
  { concept: 'abstract-platform-observability-cost', title: 'Observability and spend' },
  { concept: 'abstract-intake-direct-request', title: 'Direct request intake' },
  { concept: 'abstract-intake-outside-change', title: 'Contributed change intake' },
  { concept: 'abstract-release-service-rollout', title: 'Service release' },
  { concept: 'abstract-release-schema-change', title: 'Database change release' },
  { concept: 'abstract-release-client-build', title: 'App build release' },
  { concept: 'abstract-release-package-publish', title: 'Package release' },
  { concept: 'abstract-release-docs-publish', title: 'Docs release' },
  { concept: 'abstract-release-infrastructure-apply', title: 'Infrastructure release' },
  { concept: 'abstract-line-admission', title: 'Admission' },
  { concept: 'abstract-line-hydration', title: 'Briefing' },
  { concept: 'abstract-line-reply-in-place', title: 'Reply in place' },
  { concept: 'abstract-line-change-evidence', title: 'Change evidence' },
  { concept: 'abstract-line-mid-run-stop', title: 'Stop and ask' },
  { concept: 'abstract-line-standards-checkpoint', title: 'Rules checkpoint' },
  { concept: 'abstract-line-risk-router', title: 'Risk triage' },
]
const INTAKE = { concept: 'abstract-station-intake', label: 'Intake', kind: 'art', art: 'tiles/abstract-station-intake', fill: ORANGE }
const MERGE_GATE = { concept: 'abstract-gate-merge', label: 'Merge gate', kind: 'art', art: 'tiles/abstract-gate-merge', fill: ORANGE }

type Laid = { concept?: string; label: string; kind: string; art?: string; fill: string }

const inHand = (page: Page): Promise<string | null> => page.evaluate(() => window.__app.useUI.getState().placing?.concept ?? null)
const lit = (page: Page) => page.locator('[role="dialog"] [role="option"][aria-selected="true"]')
/** The words of every row of the open list, read while it is scrolled from its head to its foot: the list draws the rows in sight alone. */
async function listedRows(page: Page): Promise<string[]> {
  const list = page.locator('[role="dialog"] .palette__list')
  const rows = new Set<string>()
  for (let turn = 0; turn < 60; turn++) {
    for (const row of await list.locator('[role="option"]').allTextContents()) rows.add(row)
    const moved = await list.evaluate((scroller) => {
      const before = scroller.scrollTop
      scroller.scrollTop += scroller.clientHeight / 2
      return scroller.scrollTop !== before
    })
    if (!moved) break
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  }
  return [...rows]
}
const laid = (page: Page, id: string): Promise<Laid> =>
  page.evaluate((nodeId) => {
    const node = window.__app.useDoc.getState().doc.nodes[nodeId]
    return { concept: node.concept, label: node.label, kind: node.kind, art: node.art, fill: node.style.fill }
  }, id)

/** Clicks the shape in hand onto the stage and answers the id of what landed; in the simple UI, the id of the shape that the list has just put on the drawing. */
async function layAt(page: Page, dx: number, dy: number): Promise<string> {
  // In the simple UI the list's Return has put the shape on the drawing already: nothing is in the hand to click down.
  if (!(await simple(page))) {
    const before = await nodeCount(page)
    const centre = await stageCentre(page)
    await page.mouse.click(centre.x + dx, centre.y + dy)
    await expect.poll(() => nodeCount(page)).toBe(before + 1)
  }
  const [id] = await lastNodeIds(page, 1)
  // The new shape's name is being edited: leave it as it is.
  await page.keyboard.press('Escape')
  return id
}

/** Whether the page is in the simple UI, where the list's Return puts a shape on the drawing. */
const simple = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector('.app--lean') !== null)

/**
 * Takes a shape by what is typed after "/". In the classic UI it waits in the hand (with a shape selected AI factory
 * would lay it at once, joined to it). In the simple UI the same Return puts it on the drawing as a shape of its own,
 * its name open.
 */
async function takeByTyping(page: Page, typed: string, title: string, concept: string): Promise<void> {
  await page.evaluate(() => window.__app.useUI.getState().clearSelection())
  const before = await nodeCount(page)
  await page.keyboard.press('/')
  await page.keyboard.type(typed)
  await expect(lit(page), typed).toContainText(title)
  await page.keyboard.press('Enter')
  if (!(await simple(page))) {
    await expect.poll(() => inHand(page), typed).toBe(concept)
    return
  }
  await expect.poll(() => nodeCount(page), typed).toBe(before + 1)
  await expect(page.locator('[data-testid="label-editor"] textarea'), typed).toBeFocused()
  const [id] = await lastNodeIds(page, 1)
  expect(await page.evaluate((nodeId) => window.__app.useDoc.getState().doc.nodes[nodeId].concept, id), typed).toBe(concept)
}

for (const { name, query } of INTERFACES) {
  for (const { name: ui, shell } of SHELLS) {
    test(`${name}, ${ui}: "abstract" after "/" lists every shape of the pack, and "intake" and Enter lays the Intake station as its own tile in Icon tiles`, async ({ page }) => {
      const errors = await openApp(page, `${query}&shell=${shell}`)
      await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))

      await page.keyboard.press('/')
      await page.keyboard.type('abstract')
      // The list after "/" puts the shortest name first: the plain Slot.
      await expect(lit(page)).toContainText('Slot')
      const listed = await listedRows(page)
      expect(SHAPES.map((shape) => shape.title).filter((title) => !listed.some((row) => row.includes(title)))).toEqual([])
      await page.keyboard.press('Escape')

      await takeByTyping(page, 'intake', 'Intake station', 'abstract-station-intake')
      expect(await laid(page, await layAt(page, 260, 220))).toEqual(INTAKE)
      expect(errors).toEqual([])
    })
  }

  test(`${name}: the Library of the classic UI finds every shape of the pack by "abstract", the card "Factory definition" first, and the Merge gate picked there lands as its own tile`, async ({ page }) => {
    const errors = await openApp(page, `${query}&shell=full`)
    await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
    await page.locator('[data-rail="library"]').click()
    const field = page.getByRole('combobox', { name: 'Search concepts' })
    await expect(field).toBeFocused()
    await field.fill('abstract')

    const library = page.locator('.rail-library')
    await expect(library.locator('[data-pick][data-active]')).toHaveAttribute('data-pick', 'abstract-definition')
    expect(await library.locator('[data-pick]').evaluateAll((tiles) => tiles.map((tile) => tile.getAttribute('data-pick')))).toEqual(SHAPES.map((shape) => shape.concept))

    await library.locator('[data-pick="abstract-gate-merge"]').click()
    await expect.poll(() => inHand(page)).toBe('abstract-gate-merge')
    expect(await laid(page, await layAt(page, 260, 220))).toEqual(MERGE_GATE)
    expect(errors).toEqual([])
  })
}

test('a station and a gate that are laid are their own tiles in Icon tiles, show another shape\'s picture in the other sets with pictures, and are their outlines in Classic shapes', async ({ page }) => {
  const errors = await openApp(page)
  await page.evaluate(() => window.__app.useDoc.getState().setShapeTheme('tiles'))
  await takeByTyping(page, 'verify station', 'Verify station', 'abstract-station-verify')
  const station = await layAt(page, 260, 220)
  await takeByTyping(page, 'deploy gate', 'Deploy gate', 'abstract-gate-deploy')
  const gate = await layAt(page, -320, 250)

  const sets = await page.evaluate(() => (window.__app.art.shapeThemes() as Array<{ id: string }>).map((set) => set.id))
  expect(sets).toContain('classic')
  expect(sets).toContain('tiles')
  expect(sets.length).toBeGreaterThan(2)
  for (const set of sets) {
    await page.evaluate((theme) => window.__app.useDoc.getState().setShapeTheme(theme), set)
    await expect.poll(() => page.evaluate(() => window.__app.useDoc.getState().doc.settings.shapeTheme), set).toBe(set)
    const [asStation, asGate] = [await laid(page, station), await laid(page, gate)]
    if (set === 'classic') {
      expect(asStation, set).toEqual({ concept: 'abstract-station-verify', label: 'Verify', kind: 'roundedBox', art: undefined, fill: ORANGE })
      expect(asGate, set).toEqual({ concept: 'abstract-gate-deploy', label: 'Deploy gate', kind: 'diamond', art: undefined, fill: ORANGE })
    } else {
      expect(asStation, set).toMatchObject({ concept: 'abstract-station-verify', label: 'Verify', kind: 'art', art: `${set}/abstract-station-verify` })
      expect(asGate, set).toMatchObject({ concept: 'abstract-gate-deploy', label: 'Deploy gate', kind: 'art', art: `${set}/abstract-gate-deploy` })
    }
    if (set === 'tiles') expect([asStation.fill, asGate.fill], set).toEqual([ORANGE, ORANGE])
  }
  expect(errors).toEqual([])
})
