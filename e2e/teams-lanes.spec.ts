import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * Lanes by team (swimlanes, one for each team, with the hand-offs between them): Ctrl+K, "lanes",
 * Enter moves the shapes into one lane a team, each with its name on the stage; Ctrl+K, "lanes back",
 * Enter puts the drawing back as it was, also after edits and after a reload. At 1280 x 720, with real keys and
 * a real pointer; the teams are given through the store (giving them by keys is e2e/teams.spec.ts), and what
 * the stage draws is read from the scene.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const PRESS = 'Arrange in lanes by team'
const BACK = 'Put the shapes back as before the lanes'
/** The words that lead the list of commands to the way back ("back as before" keeps "Step back" first: it led before the lanes came). */
const BACK_TYPED = 'lanes back'
const TEAMS = ['Platform', 'Security', 'Data']

interface Shape {
  id: string
  kind: string
  label: string
  position: { x: number; z: number }
  size: { depth: number }
  factory?: { facts?: Record<string, string> }
}

const shapes = (page: Page): Promise<Shape[]> => page.evaluate(() => Object.values(window.__arch3d.useDoc.getState().doc.nodes) as Shape[])

const whole = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(window.__arch3d.useDoc.getState().doc))

/** Where every shape stands, by its id. */
const places = async (page: Page): Promise<Record<string, { x: number; z: number }>> => Object.fromEntries((await shapes(page)).map((shape) => [shape.id, shape.position]))

const toasts = (page: Page): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.chrome-toast__text')].map((toast) => toast.textContent ?? ''))

const legend = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (document.querySelector<HTMLElement>('[data-testid="legend"]')?.innerText ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
  )

/** Every shape but the zones gets one of three teams, a third of the drawing each from left to right. */
const giveTeams = (page: Page): Promise<void> =>
  page.evaluate((teams) => {
    const { useDoc } = window.__arch3d
    const free = (Object.values(useDoc.getState().doc.nodes) as Shape[]).filter((node) => node.kind !== 'zone').sort((a, b) => a.position.x - b.position.x || a.id.localeCompare(b.id))
    useDoc.getState().apply((draft: { nodes: Record<string, Shape> }) => {
      free.forEach((node, i) => {
        const shape = draft.nodes[node.id]
        shape.factory = { ...shape.factory, facts: { ...shape.factory?.facts, team: teams[Math.floor((i * teams.length) / free.length)] } }
      })
    })
  }, TEAMS)

/** Across the flow, from where to where the shapes of each team stand, the strips from the top of the page down. */
async function strips(page: Page): Promise<Array<{ team: string; from: number; to: number }>> {
  const byTeam = new Map<string, { team: string; from: number; to: number }>()
  for (const shape of await shapes(page)) {
    const team = shape.factory?.facts?.team
    if (shape.kind === 'zone' || team === undefined) continue
    const strip = byTeam.get(team) ?? { team, from: Infinity, to: -Infinity }
    strip.from = Math.min(strip.from, shape.position.z - shape.size.depth / 2)
    strip.to = Math.max(strip.to, shape.position.z + shape.size.depth / 2)
    byTeam.set(team, strip)
  }
  return [...byTeam.values()].sort((a, b) => a.from - b.from)
}

/** The lanes' titles as the stage draws them, from the top down: the name, and how high its first line is on the screen. */
const titles = (page: Page): Promise<Array<{ title: string; x: number; y: number; firstLine: number }>> =>
  page.evaluate(() => {
    const group = window.__arch3d.bridge.root.scene.getObjectByName('lanes')
    type Title = { name: string; visible: boolean; userData: { title: string; seen?: { x: number; y: number; firstLine: number } } }
    return ((group?.children ?? []) as Title[])
      .filter((mesh) => mesh.name.startsWith('lane-title:') && mesh.visible && mesh.userData.seen !== undefined)
      .map((mesh) => ({ title: mesh.userData.title, x: mesh.userData.seen!.x, y: mesh.userData.seen!.y, firstLine: mesh.userData.seen!.firstLine }))
      .sort((a, b) => a.y - b.y)
  })

/** Ctrl+K, the words a person would type, Enter: the row that leads is the command meant. */
async function choose(page: Page, typed: string, title: string): Promise<void> {
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toBeFocused()
  await page.keyboard.type(typed)
  await expect(page.locator('.palette__rows [role="option"]').first()).toContainText(title)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('combobox', { name: 'Find a command' })).toHaveCount(0)
}

async function drag(page: Page, id: string, to: { x: number; y: number }): Promise<void> {
  const from = await shapeOnPage(page, id)
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2)
  await page.mouse.move(to.x, to.y)
  await page.mouse.up()
}

test('Ctrl+K, "lanes", Enter: one lane a team with its name on it, the lens Teams, a message that counts, and one Undo', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await giveTeams(page)
  const before = await whole(page)
  expect(await titles(page)).toEqual([])
  await choose(page, 'lanes', PRESS)

  const lanes = await strips(page)
  expect(lanes.map((lane) => lane.team).sort()).toEqual([...TEAMS].sort())
  for (let i = 1; i < lanes.length; i++) expect(lanes[i - 1].to, `${lanes[i - 1].team} above ${lanes[i].team}`).toBeLessThan(lanes[i].from)

  const said = await legend(page)
  expect(said[0]).toBe('Shapes show: Teams')
  const [message] = await toasts(page)
  const counted = /^Arranged (\d+) shapes in 3 lanes by team\. (?:(\d+) hand-offs? between teams cross(?:es)? a lane|No hand-off goes from one team to another)\. Shapes show: Teams\. Saved views keep looking where they looked\. Ctrl\+Z puts everything back; the places from before are kept on this computer\.$/.exec(message)
  expect(counted, message).not.toBeNull()
  // The message's count of hand-offs between teams is the legend's.
  const inLegend = /on (\d+) hand-off/.exec(said.join(' '))
  expect(counted![2] ?? '0').toBe(inLegend?.[1] ?? '0')

  // A title a lane, in the lanes' order down the page, each read at 28 px at the least.
  await expect.poll(async () => (await titles(page)).map((title) => title.title)).toEqual(lanes.map((lane) => lane.team))
  for (const title of await titles(page)) expect(title.firstLine, title.title).toBeGreaterThanOrEqual(28)

  await page.keyboard.press('Control+z')
  expect(await whole(page)).toBe(before)
  await expect.poll(() => titles(page)).toEqual([])
})

test('Ctrl+K, "lanes back", Enter after three edits: every shape where it stood, the edits kept, one Undo for it', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await giveTeams(page)
  const before = await places(page)
  await choose(page, 'lanes', PRESS)
  const [first, second] = Object.keys(before)
  await page.evaluate(
    ([renamed, moved]) => {
      window.__arch3d.useDoc.getState().apply((draft: { nodes: Record<string, Shape> }) => {
        draft.nodes[renamed].label = 'Renamed in the lanes'
        draft.nodes[moved].position = { x: draft.nodes[moved].position.x + 40, z: draft.nodes[moved].position.z }
        draft.nodes.made = { ...structuredClone(JSON.parse(JSON.stringify(draft.nodes[moved]))), id: 'made', label: 'Made since', position: { x: 6000, z: 6000 } }
      })
    },
    [first, second],
  )
  const edited = await whole(page)
  await choose(page, BACK_TYPED, BACK)

  const after = await places(page)
  for (const id of Object.keys(before)) expect(after[id], id).toEqual(before[id])
  expect(after.made).toEqual({ x: 6000, z: 6000 })
  expect((await shapes(page)).find((shape) => shape.id === first)?.label).toBe('Renamed in the lanes')
  expect((await toasts(page)).at(-1)).toMatch(/^Put \d+ shapes back where they stood before the lanes\. Ctrl\+Z brings the lanes back\.$/)

  // The shapes are back: the command is greyed and says why.
  await page.keyboard.press('Control+k')
  await page.keyboard.type(BACK_TYPED)
  const row = page.locator('.palette__rows [role="option"]').first()
  await expect(row).toContainText(BACK)
  await expect(row).toContainText('The shapes no longer stand in the lanes: there is nothing to put back.')
  await page.keyboard.press('Escape')

  await page.keyboard.press('Control+z')
  expect(await whole(page)).toBe(edited)
})

test('never losing work: press, Undo, two shapes moved by hand, press, back: the two stand where the hand put them', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await giveTeams(page)
  await choose(page, 'lanes', PRESS)
  await page.keyboard.press('Control+z')
  const [one, two] = (await shapes(page)).filter((shape) => shape.kind !== 'zone').map((shape) => shape.id)
  const start = await places(page)
  await viewAtRest(page)
  for (const id of [one, two]) {
    const at = await shapeOnPage(page, id)
    await drag(page, id, { x: at.x + 46, y: at.y - 64 })
  }
  const byHand = await places(page)
  expect(byHand[one]).not.toEqual(start[one])
  expect(byHand[two]).not.toEqual(start[two])
  await page.keyboard.press('Escape')
  await choose(page, 'lanes', PRESS)
  expect(await places(page)).not.toEqual(byHand)
  await choose(page, BACK_TYPED, BACK)
  expect(await places(page)).toEqual(byHand)
})

test('the titles claim no lanes a drawing does not have: a shape dragged into another strip, another lens, a press on a title', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await giveTeams(page)
  await choose(page, 'lanes', PRESS)
  await expect.poll(async () => (await titles(page)).length).toBe(3)
  await viewAtRest(page)

  // A press on a title goes through it: nothing is selected.
  const stage = (await page.getByTestId('stage').boundingBox())!
  const [top] = await titles(page)
  await page.mouse.click(stage.x + top.x + 24, stage.y + top.y)
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().selection)).toEqual({ nodeIds: [], edgeIds: [] })

  // A shape of the first lane dragged down into the last one: the strips are no longer apart.
  const lanes = await strips(page)
  const all = await shapes(page)
  const inLane = (team: string) => all.filter((shape) => shape.kind !== 'zone' && shape.factory?.facts?.team === team)
  const mover = inLane(lanes[0].team)[0]
  const target = await shapeOnPage(page, inLane(lanes[2].team)[0].id)
  const from = await shapeOnPage(page, mover.id)
  await drag(page, mover.id, { x: from.x + 30, y: target.y + 6 })
  await expect.poll(() => titles(page)).toEqual([])
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await titles(page)).length).toBe(3)

  // Under another lens the stage is as it was without lanes.
  await page.evaluate(() => window.__arch3d.useUI.getState().setLens('none'))
  await expect.poll(() => titles(page)).toEqual([])
})

test('the places from before outlive a reload: the drawing opens in lanes and "lanes back" restores it', async ({ page }) => {
  // No example in the address: the browser keeps this drawing, as it keeps a person's own.
  await openApp(page, 'mode=2d')
  await giveTeams(page)
  const before = await places(page)
  await choose(page, 'lanes', PRESS)
  const inLanes = await places(page)
  expect(inLanes).not.toEqual(before)
  // The open drawing is copied to the browser half a second after a change.
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForFunction(() => !!window.__arch3d?.bridge?.root, null, { timeout: 75_000 })
  await page.waitForTimeout(500)
  expect(await places(page)).toEqual(inLanes)
  // The lens starts as the view has it, so no title is on the stage: one passing message says it, with the way back.
  expect(await page.evaluate(() => window.__arch3d.useUI.getState().lens.build)).toBe('none')
  await expect.poll(() => toasts(page)).toContain(`This drawing stands in lanes by team. Ctrl+K, ${BACK_TYPED}, puts the shapes back.`)
  await page.evaluate(() => window.__arch3d.useUI.getState().setLens('teams'))
  await expect.poll(async () => (await titles(page)).length).toBe(3)
  await choose(page, BACK_TYPED, BACK)
  expect(await places(page)).toEqual(before)
})

test('a drawing that only looks like lanes (no places of a press are kept here) has no title, and the greyed way back claims no lanes made elsewhere', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d')
  await giveTeams(page)
  await choose(page, 'lanes', PRESS)
  await expect.poll(async () => (await titles(page)).length).toBe(3)
  // As a file from another computer, or teams that happen to stand in rows: the strips apart, nothing kept here.
  const [first] = Object.keys(await places(page))
  await page.evaluate((renamed) => {
    localStorage.removeItem('superglass.lanes.v1')
    window.__arch3d.useDoc.getState().apply((draft: { nodes: Record<string, Shape> }) => {
      draft.nodes[renamed].label = 'Renamed in the lanes'
    })
  }, first)
  await expect.poll(() => titles(page)).toEqual([])
  await page.keyboard.press('Control+k')
  await page.keyboard.type(BACK_TYPED)
  const row = page.locator('.palette__rows [role="option"]').first()
  await expect(row).toContainText(BACK)
  await expect(row).toContainText('The shapes were not laid in lanes here: this computer keeps no places from before.')
  await page.keyboard.press('Escape')
})

test('before a room: while presenting, Ctrl+K, "lanes", Enter arranges and the lanes are titled', async ({ page }) => {
  await openApp(page, 'sample=review-bottleneck&mode=2d&present=1')
  // `?present=1` begins to present after the page's first frames: later than `openApp` answers where software draws.
  await expect.poll(() => page.evaluate(() => window.__arch3d.useUI.getState().presenting)).toBe(true)
  await giveTeams(page)
  await choose(page, 'lanes', PRESS)
  await expect.poll(async () => (await titles(page)).length).toBe(3)
  expect((await strips(page)).length).toBe(3)
})
