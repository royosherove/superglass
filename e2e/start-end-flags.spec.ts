import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { RESET } from '../src/ui/settings/words.ts'
import { openApp, toSettingsTab } from './helpers.ts'

/**
 * The start flag and the end flag on the stage. In a real browser: which shapes wear one, where its pole
 * stands and how large it is, that it flutters and then lets the stage rest, and Settings' part by real keys.
 * Which shapes are a start or an end is held by `start-end.spec.ts`: here a shape is set through the document.
 */

const KEY = 'superglass.startEnd'

/** The flags show as a person's browser shows them: `openApp` keeps them off where nothing is kept under the key. */
const withFlags = (page: Page) =>
  page.addInitScript((key) => {
    if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, '{}')
  }, KEY)

interface Flag {
  shape: string
  label: string
  kind: 'start' | 'end' | 'both'
  size: 'small' | 'medium' | 'large'
  frame: number
  plain: boolean
  seat: number
  box: { x: number; y: number; width: number; height: number }
}

/** The flags the stage draws, in the order they were placed. */
const flags = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__app
    const { nodes } = useDoc.getState().doc
    const found: unknown[] = []
    bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { standing: { shape: string; seat: number }; shows: object; box: object } }) => {
      if (!/^start-end:/.test(object.name) || !object.visible) return
      const { shape, seat } = object.userData.standing
      found.push({ shape, label: nodes[shape]?.label, seat, ...object.userData.shows, box: object.userData.box })
    })
    return found
  }) as Promise<Flag[]>

const labelsOf = (list: Flag[], kind: Flag['kind']): string[] => list.filter((flag) => flag.kind === kind).map((flag) => flag.label).sort()

/** Every picture of the wave the flags show while `ms` pass, read at each frame of the browser. */
const picturesSeenIn = (page: Page, ms: number) =>
  page.evaluate(
    (ms) =>
      new Promise<number[]>((done) => {
        const seen = new Set<number>()
        const until = performance.now() + ms
        const look = (): void => {
          window.__app.bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { shows: { frame: number } } }) => {
            if (/^start-end:/.test(object.name) && object.visible) seen.add(object.userData.shows.frame)
          })
          if (performance.now() < until) requestAnimationFrame(look)
          else done([...seen].sort())
        }
        look()
      }),
    ms,
  )

/** How many times the stage was drawn while `ms` pass. */
const drawingsIn = (page: Page, ms: number) =>
  page.evaluate(async (ms) => {
    const { gl } = window.__app.bridge.root
    const from = gl.info.render.frame
    await new Promise((done) => setTimeout(done, ms))
    return gl.info.render.frame - from
  }, ms)

/** A new drawing at 100 per cent with an agent and a reviewer, the agent a start point by a person's word. */
async function newDrawingWithAStart(page: Page, also: Record<string, boolean> = {}): Promise<{ agent: string; reviewer: string }> {
  return page.evaluate((also) => {
    const { useDoc, bridge } = window.__app
    useDoc.getState().newDocument('Flags')
    const layerId = useDoc.getState().doc.layers[0].id
    const agent = useDoc.getState().addNode({ concept: 'agent', layerId, x: -160, z: 0 })
    const reviewer = useDoc.getState().addNode({ concept: 'reviewer', layerId, x: 160, z: 0 })
    bridge.camera.zoomBy(100 / bridge.camera.getZoomPercent())
    useDoc.getState().updateNode(agent, { startPoint: true, ...also })
    return { agent, reviewer }
  }, also)
}

test.beforeEach(async ({ page }) => {
  await withFlags(page)
})

test('"AI software factory" wears its flags without being told: a start flag where work starts, a chequered one where it ends, and the stage rests', async ({ page }) => {
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d')
  await expect.poll(async () => (await flags(page)).length).toBe(6)
  const shown = await flags(page)
  expect(labelsOf(shown, 'start')).toEqual(['Chat message', 'Product', 'Schedule', 'Webhook'])
  expect(labelsOf(shown, 'end')).toEqual(['Developer', 'Production'])
  // At the drawing's own scale: the example opens zoomed out, and each flag is its table's size made smaller by the view's zoom: a little flag still, 8 px across at the least.
  const zoom = await page.evaluate(() => window.__app.bridge.root.camera.zoom as number)
  expect(zoom).toBeLessThan(1)
  for (const flag of shown) {
    const [width, height] = flag.size === 'large' ? [38, 46] : [26, 32]
    const across = Math.max(8, Math.round(width * zoom))
    expect([flag.plain, flag.box.width, flag.box.height], flag.label).toEqual([false, across, Math.round((height * across) / width)])
  }
  // The flutter of the opening ends, every flag stands on picture one, and nothing is drawn any more.
  await expect.poll(async () => (await flags(page)).map((flag) => flag.frame).join(''), { timeout: 10_000 }).toBe('000000')
  await page.waitForTimeout(1000)
  expect(await drawingsIn(page, 2000)).toBe(0)
  expect(errors).toEqual([])
})

test('a shape a person made a start wears a Large flag on its north-west corner at 100 per cent, which flutters through its four pictures and then stands', async ({ page }) => {
  await openApp(page, 'sample=tiny&mode=2d')
  const pictures = picturesSeenIn(page, 2600)
  const { agent } = await newDrawingWithAStart(page)
  expect(await pictures).toEqual([0, 1, 2, 3])
  await expect.poll(async () => (await flags(page)).map((flag) => flag.frame).join('')).toBe('0')
  const [flag] = await flags(page)
  expect([flag.shape, flag.kind, flag.size, flag.seat]).toEqual([agent, 'start', 'large', 0])
  expect([flag.box.width, flag.box.height]).toEqual([38, 46])
  await page.waitForTimeout(600)
  expect(await drawingsIn(page, 2000)).toBe(0)
  // Both a start and an end: one pole, two cloths.
  await page.evaluate((id) => window.__app.useDoc.getState().updateNode(id, { endPoint: true }), agent)
  await expect.poll(async () => (await flags(page)).map((one) => `${one.kind} ${one.box.width} x ${one.box.height}`)).toEqual(['both 38 x 70'])
})

test('in Basic only what a person set wears a flag', async ({ page }) => {
  await openApp(page, 'sample=ai-software-factory&mode=2d&app=basic')
  await page.waitForTimeout(1500)
  expect(await flags(page)).toEqual([])
  const production = await page.evaluate(() => {
    const { useDoc } = window.__app
    const node = Object.values(useDoc.getState().doc.nodes as Record<string, { id: string; label: string }>).find((one) => one.label === 'Production')!
    useDoc.getState().updateNode(node.id, { endPoint: true })
    return node.id
  })
  await expect.poll(async () => (await flags(page)).map((flag) => `${flag.shape} ${flag.kind}`)).toEqual([`${production} end`])
})

test('Settings, by keys alone: "Start and end flags" is reached with Tab, Space on its switch takes the flags off at once and holds after a reload, the reset brings them back', async ({ page }) => {
  // As in a new browser: a shape's card is a choice of "General", and this case holds what the foot shows where no choice of that tab differs.
  await page.addInitScript(() => window.localStorage.setItem('superglass.cardAppears', '{"appears":"corner"}'))
  await openApp(page, 'sample=ticket-to-pull-request&mode=2d')
  await expect.poll(async () => (await flags(page)).length).toBe(2)
  await page.keyboard.press('ControlOrMeta+,')
  await toSettingsTab(page, 'Look')
  await expect(page.getByRole('heading', { name: 'Start and end flags' })).toBeVisible()
  // Tab goes from stop to stop until the heading of the flags holds the keyboard, whatever stands before it; the next stop is its switch.
  const part = page.locator('section[data-settings-part="startEnd"]')
  const heading = part.getByRole('button', { name: 'Start and end flags', exact: true })
  const shown = part.getByRole('switch', { name: 'Start and end flags: shown' })
  for (let tabs = 0; tabs < 40 && !(await heading.evaluate((line) => line === document.activeElement)); tabs++) await page.keyboard.press('Tab')
  await expect(heading).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(shown).toBeFocused()
  // Space turns the switch: the flags leave the stage, and the part's rows stay closed behind its heading.
  await page.keyboard.press('Space')
  await expect(shown).not.toBeChecked()
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await flags(page)).length).toBe(0)
  await page.keyboard.press('Escape')
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await page.waitForTimeout(1500)
  expect(await flags(page)).toEqual([])
  await page.keyboard.press('ControlOrMeta+,')
  // The reset is the tab's own: where Settings opens nothing differs, so it is greyed there; the flags' tab has them to bring back.
  const reset = page.getByRole('button', { name: RESET })
  await expect(reset).toHaveAttribute('aria-disabled', 'true')
  await toSettingsTab(page, 'Look')
  await reset.click()
  await expect.poll(async () => (await flags(page)).length).toBe(2)
  expect(await page.evaluate((key) => window.localStorage.getItem(key), KEY)).toBeNull()
})

test('with less motion asked of the system a new flag stands still from its first picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openApp(page, 'sample=tiny&mode=2d')
  const pictures = picturesSeenIn(page, 2000)
  await newDrawingWithAStart(page)
  expect(await pictures).toEqual([0])
  await expect.poll(async () => (await flags(page)).length).toBe(1)
})
