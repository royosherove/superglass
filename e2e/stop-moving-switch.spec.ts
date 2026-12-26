import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { MENU as MENU_WORD } from '../src/factory/words/leanLines.ts'
import { MOTION_HELD_COMMAND, MOTION_HELD_HINT, MOTION_HELD_SWITCHED, MOTION_HELD_TITLE, SYSTEM_REDUCES_MOTION } from '../src/commands/defs/motionHeldWords.ts'
import { CONNECTOR_HALO_NAME } from '../src/scene/look/names.ts'
import { TEXT_STEPS, USUAL } from '../src/ui/settings/textSizeChoice.ts'
import { openApp, settled } from './helpers.ts'

/**
 * “Stop pulsing and moving”: one switch of the page, run from the list of commands by real keys and from View,
 * Canvas by a real pointer. Held, the dashes that travel keep their place, the glow that pulses keeps its strength
 * and the stage draws no frame; started, they move on. The drawing keeps every word. Where the system asks for
 * less motion the row is greyed in both places and says why. Every row by counts of frames and of places.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const TEXT_SIZE_KEY = 'superglass.textSize'
const LARGEST = TEXT_STEPS[TEXT_STEPS.length - 1].step

const PLACES: Record<string, { label: string; x: number; z: number }> = {
  gate: { label: 'Gate', x: -340, z: -120 },
  basin: { label: 'Basin', x: 0, z: -120 },
  winch: { label: 'Winch', x: 340, z: -120 },
}

const placeOf = ([id, { label, x, z }]: [string, (typeof PLACES)[string]]) => [
  id,
  { id, layerId: 'l_lock', kind: 'box', label, position: { x, z }, lift: 0, size: { width: 140, depth: 90, height: 60 }, rotation: 0, style: { fill: '#31586b', stroke: 'auto', strokeWidth: 2, textColor: 'auto', fontSize: 15, bold: true, italic: false, opacity: 1 } },
]

const joins = (id: string, from: string, to: string, style: object) => [
  id,
  { id, source: { nodeId: from, side: 'auto' }, target: { nodeId: to, side: 'auto' }, routing: 'orthogonal', label: '', style: { color: '#ffd166', width: 2.5, arrowStart: 'none', arrowEnd: 'arrow', opacity: 1, ...style } },
]

/** A canal lock: the dashed `rope` says that its dashes travel, the glowing `lantern` that its glow pulses. */
const canalLock = () => ({
  format: 'superglass',
  version: 1,
  id: 'd_canal_lock',
  name: 'The canal lock',
  settings: { background: '#10263f', layerSpacing: 240, showLayerPlanes: true, showGrid: true, showShadows: false, gridSize: 20, snapToGrid: true, labelMode: 'flat', shapeTheme: 'tiles', sim: { speed: 1, maxPackets: 400, seed: 1, showCounters: false } },
  layers: [{ id: 'l_lock', name: 'Lock', visible: true, locked: false, color: '#5b8cff' }],
  groundLayerId: 'l_lock',
  views: [],
  nodes: Object.fromEntries(Object.entries(PLACES).map(placeOf)),
  edges: Object.fromEntries([joins('rope', 'gate', 'basin', { dash: 'dashed', animate: 'march' }), joins('lantern', 'basin', 'winch', { dash: 'solid', glow: 0.8, animate: 'pulse' })]),
})

interface Look {
  /** Where the dashes of the rope begin. */
  dashes: number
  /** How far the first band of the halo of the lantern is painted from the colour behind the scene. */
  glow: number
  /** How many frames the stage has drawn. */
  frames: number
}

const look = (page: Page): Promise<Look> =>
  page.evaluate((halo) => {
    const { scene, gl } = window.__app.bridge.root!
    const rope = scene.getObjectByName('edge:rope')!.children.find((child: any) => child.isLineSegments2 && child.name === '') as any
    const band = scene.getObjectByName('edge:lantern')!.children.find((child: any) => child.name === halo) as any
    const rgb = (color: { getHexString(): string }) => (color.getHexString().match(/../g) ?? []).map((pair: string) => Number.parseInt(pair, 16))
    const behind = rgb(scene.background as any)
    return { dashes: rope.material.dashOffset, glow: Math.hypot(...rgb(band.material.color).map((value: number, at: number) => value - behind[at])), frames: gl.info.render.frame }
  }, CONNECTOR_HALO_NAME)

/** Ten looks at the stage, each after the stage has drawn a frame more than at the look before. */
async function looksWhileItDraws(page: Page): Promise<Look[]> {
  const looks = [await look(page)]
  while (looks.length < 10) {
    await page.waitForFunction((drawn) => window.__app.bridge.root!.gl.info.render.frame > drawn, looks.at(-1)!.frames)
    looks.push(await look(page))
  }
  return looks
}

/** Ten looks at the stage, two frames of the browser apart, once the count of its frames stands still over three looks. */
async function looksAtRest(page: Page): Promise<Look[]> {
  const counts: number[] = []
  while (counts.length < 120 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
    await settled(page)
    counts.push((await look(page)).frames)
  }
  const looks: Look[] = []
  while (looks.length < 10) {
    await settled(page)
    looks.push(await look(page))
  }
  return looks
}

const distinct = (values: number[]): number => new Set(values).size

async function opened(page: Page, more = ''): Promise<string[]> {
  const errors = await openApp(page, `sample=tiny&mode=2d&app=basic${more}`)
  await page.evaluate((drawing) => window.__app.useDoc.getState().setDocument(drawing as never), canalLock())
  await page.waitForFunction(() => window.__app.bridge.root!.scene.getObjectByName('edge:lantern') !== undefined)
  return errors
}

/** The whole drawing as the page keeps it, as one text, and how many steps Undo holds. */
const kept = (page: Page): Promise<{ text: string; steps: number }> =>
  page.evaluate(() => {
    const { doc, past } = window.__app.useDoc.getState()
    return { text: JSON.stringify(doc), steps: past.length }
  })

const field = (page: Page) => page.getByRole('combobox', { name: 'Find a command' })
const listRow = (page: Page): Locator => page.locator(`.palette__row[data-command="${MOTION_HELD_COMMAND}"]`)
const menuRow = (page: Page): Locator => page.locator(`.k-menu [data-menu-command="${MOTION_HELD_COMMAND}"]`)
/** The tick of a row of the list. */
const tick = (row: Locator): Locator => row.locator('.palette__lead svg')

/** Opens the list of commands by its key and types the words: the row of the command leads. */
async function listedBy(page: Page, typed: string): Promise<Locator> {
  await page.keyboard.press('ControlOrMeta+K')
  await expect(field(page)).toBeFocused()
  await page.keyboard.type(typed)
  await expect(listRow(page)).toHaveAttribute('aria-selected', 'true')
  return listRow(page)
}

/** Opens View, Canvas with the pointer: where the bar has no room for its menus they stand under the button of the menu. */
async function canvasOfView(page: Page): Promise<Locator> {
  const view = page.getByRole('menubar').getByRole('menuitem', { name: 'View', exact: true })
  if (await view.isVisible()) await view.click()
  else {
    await page.getByRole('button', { name: MENU_WORD, exact: true }).click()
    await page.locator('.k-menu').getByRole('menuitem', { name: 'View', exact: true }).hover()
  }
  await page.locator('.k-menu').getByRole('menuitem', { name: 'Canvas', exact: true }).hover()
  await expect(menuRow(page)).toBeVisible()
  return menuRow(page)
}

/** Closes every menu that stands open, by the key. */
async function menusClosed(page: Page): Promise<void> {
  for (let press = 0; press < 4 && (await page.locator('.k-menu').count()) > 0; press++) await page.keyboard.press('Escape')
  await expect(page.locator('.k-menu')).toHaveCount(0)
}

/** Whether every letter of what this part of a row says has its room: nothing is cut and nothing runs over. */
const whole = (part: Locator): Promise<{ needs: number; has: number }> => part.evaluate((within) => ({ needs: within.scrollWidth, has: within.clientWidth }))

test('held from the list by keys, the dashes keep their place, the glow its strength and the stage draws no frame; started from the menu by the pointer, they move on; the drawing keeps every word', async ({ page }, info) => {
  const errors = await opened(page)
  const before = await kept(page)
  const moving = await looksWhileItDraws(page)
  expect(distinct(moving.map((seen) => seen.dashes))).toBeGreaterThan(1)
  expect(distinct(moving.map((seen) => seen.glow))).toBeGreaterThan(1)

  await listedBy(page, 'stop moving')
  await expect(tick(listRow(page))).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toBeVisible()
  const held = await looksAtRest(page)
  expect([distinct(held.map((seen) => seen.dashes)), distinct(held.map((seen) => seen.glow)), distinct(held.map((seen) => seen.frames))]).toEqual([1, 1, 1])
  expect(await kept(page)).toEqual(before)

  // The tick stands in the list and in View, Canvas.
  await expect(tick(await listedBy(page, MOTION_HELD_TITLE.toLowerCase()))).toHaveCount(1)
  await page.keyboard.press('Escape')
  const row = await canvasOfView(page)
  await expect(row).toHaveAttribute('aria-checked', 'true')
  await expect(row.locator('.k-menu__label')).toHaveText(MOTION_HELD_TITLE)
  // Neither an open list nor an open menu moved a dash.
  expect((await look(page)).dashes).toBe(held[0].dashes)

  await row.click()
  await expect(page.getByText(MOTION_HELD_SWITCHED.moving, { exact: true })).toBeVisible()
  await expect(page.getByText(MOTION_HELD_SWITCHED.held, { exact: true })).toHaveCount(0)
  const again = await looksWhileItDraws(page)
  expect(distinct(again.map((seen) => seen.dashes))).toBeGreaterThan(1)
  expect(again.at(-1)!.frames - again[0].frames).toBeGreaterThanOrEqual(9)
  expect(await kept(page)).toEqual(before)
  await expect(await canvasOfView(page)).toHaveAttribute('aria-checked', 'false')
  await menusClosed(page)

  info.annotations.push({ type: 'frames', description: `while held, over ten looks: ${held.at(-1)!.frames - held[0].frames}; after the start, over ten looks: ${again.at(-1)!.frames - again[0].frames}` })
  expect(errors).toEqual([])
})

test('where less motion is asked of the browser the row is greyed in the list and in the menu with its reason, and a press turns nothing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors = await opened(page)
  const before = await kept(page)
  const stood = await looksAtRest(page)

  const row = await listedBy(page, 'stop moving')
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row.locator('.palette__hint')).toHaveText(SYSTEM_REDUCES_MOTION)
  await page.keyboard.press('Enter')
  await expect(tick(listRow(page))).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(field(page)).toHaveCount(0)

  const inMenu = await canvasOfView(page)
  await expect(inMenu).toHaveAttribute('aria-disabled', 'true')
  await expect(inMenu.locator('.k-menu__desc')).toHaveText(SYSTEM_REDUCES_MOTION)
  await inMenu.click({ force: true })
  await expect(menuRow(page)).toHaveAttribute('aria-checked', 'false')
  await menusClosed(page)

  for (const said of Object.values(MOTION_HELD_SWITCHED)) await expect(page.getByText(said, { exact: true })).toHaveCount(0)
  expect((await looksAtRest(page)).map((seen) => seen.dashes)).toEqual(stood.map((seen) => seen.dashes))
  expect(await kept(page)).toEqual(before)
  expect(errors).toEqual([])
})

const ROOMS = [USUAL.step, LARGEST].flatMap((text) => (['dark', 'light'] as const).map((theme) => ({ text, theme })))

for (const { text, theme } of ROOMS) {
  test(`the room of its words at the text size ${text}, ${theme}: its name, its second line and its reason whole in the list and in the menu`, async ({ page }, info) => {
    if (text !== USUAL.step) await page.addInitScript(([key, step]) => window.localStorage.setItem(key, JSON.stringify({ step })), [TEXT_SIZE_KEY, text] as const)
    const errors = await opened(page, `&theme=${theme}`)
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-text-size') ?? '100')).toBe(text)
    const measured: Record<string, { needs: number; has: number }> = {}

    const row = await listedBy(page, 'stop moving')
    await expect(row.locator('.palette__hint')).toHaveText(MOTION_HELD_HINT)
    measured['the name in the list'] = await whole(row.locator('.palette__title'))
    measured['the second line in the list'] = await whole(row.locator('.palette__hint'))
    await page.keyboard.press('Escape')
    const inMenuNow = await canvasOfView(page)
    await expect(inMenuNow.locator('.k-menu__desc')).toHaveText(MOTION_HELD_HINT)
    measured['the name in the menu'] = await whole(inMenuNow.locator('.k-menu__label'))
    measured['the second line in the menu'] = await whole(inMenuNow.locator('.k-menu__desc'))
    // The list of the canvas, a row of two lines longer, stands inside the window.
    const list = (await inMenuNow.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " k-menu ")][1]').boundingBox())!
    expect([list.y >= 0, list.y + list.height <= 720, list.x + list.width <= 1280], `the list of the canvas at ${JSON.stringify(list)}`).toEqual([true, true, true])
    await menusClosed(page)

    await page.emulateMedia({ reducedMotion: 'reduce' })
    const greyed = await listedBy(page, 'stop moving')
    await expect(greyed.locator('.palette__hint')).toHaveText(SYSTEM_REDUCES_MOTION)
    measured['the reason in the list'] = await whole(greyed.locator('.palette__hint'))
    await page.keyboard.press('Escape')
    const inMenu = await canvasOfView(page)
    await expect(inMenu.locator('.k-menu__desc')).toHaveText(SYSTEM_REDUCES_MOTION)
    measured['the reason in the menu'] = await whole(inMenu.locator('.k-menu__desc'))

    for (const [part, { needs, has }] of Object.entries(measured)) expect(needs, part).toBeLessThanOrEqual(has)
    info.annotations.push({ type: 'room', description: `${Object.entries(measured).map(([part, { needs, has }]) => `${part} ${needs} of ${has}`).join('; ')}; the list of the canvas from ${Math.round(list.y)} to ${Math.round(list.y + list.height)} of 720` })
    expect(errors).toEqual([])
  })
}
