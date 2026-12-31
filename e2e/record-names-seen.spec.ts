import { copyFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { PAUSE, PLAY, RECORD, RECORD_CORNER, SAVE, STOP } from '../src/ui/record/recordWords.ts'
import { chordOf, openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { forgetKeptTakes, heldAfterStop } from './record-kept.ts'

/*
 * The readable names of the shapes and of the zones come to rest at the same places in Play and in a video of a
 * recording. Two videos of it show them alike in every picture, each whole from the first, wherever the person has
 * moved the view in between, and the page has its names back as they stood. Where the names stand is read from the
 * stage as each picture is drawn, at 1280 x 720, in 3D.
 */

test.use({ viewport: { width: 1280, height: 720 } })

const SHAPE = 'Coding agent'

const corner = (page: Page) => page.getByRole('group', { name: RECORD_CORNER, exact: true })
const exportWindow = (page: Page) => page.getByRole('dialog', { name: 'Export', exact: true })
let held: string[] = []
test.beforeEach(async ({ request }) => void (held = await heldAfterStop(request)))
test.afterEach(({ page }) => forgetKeptTakes(page))
const takeIsHeld = (page: Page) => expect(page.locator('.record-corner').locator('button')).toHaveCount(held.length)

/** A readable name as it is drawn: at which side of its shape, where on the stage, and how much of it is there. */
interface NameDrawn {
  place: string
  x: number
  y: number
  shown: number
}
interface Picture {
  /** The seconds of the video at this drawing; 0 before its first picture. */
  time: number
  /** The recording was shown: Play, or a video. */
  shows: boolean
  names: Record<string, NameDrawn>
}

async function layWatch(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = window.__app.bridge.root!
    const { scene } = root
    const drawn: unknown[] = []
    const after = scene.onAfterRender
    scene.onAfterRender = (...told: unknown[]) => {
      ;(after as (...told: unknown[]) => void).apply(scene, told)
      const { nodes } = window.__app.useDoc.getState().doc
      const names: Record<string, unknown> = {}
      for (const mesh of scene.getObjectByName('shape-names')?.children ?? []) {
        const { box, place, shown } = mesh.userData
        const strength = (mesh as unknown as { material: { uniforms?: { opacity?: { value: number } } } }).material.uniforms?.opacity?.value
        if (box && strength) names[nodes[mesh.name.slice('name:'.length)]?.label ?? mesh.name] = { place, x: Math.round(box.x), y: Math.round(box.y), shown: Math.round(shown * 100) / 100 }
      }
      drawn.push({ time: window.__app.bridge.root!.frameloop === 'never' ? Math.round(root.clock.elapsedTime * 1000) / 1000 : 0, shows: window.__app.useUI.getState().exporting, names })
    }
    Object.assign(window, { caseNames: drawn })
  })
}
/** The drawings since the last asking. */
const pictures = (page: Page) => page.evaluate(() => (window as unknown as { caseNames: Picture[] }).caseNames.splice(0))
const last = (drawn: Picture[]) => drawn.at(-1)!.names
/** The names of the page as it stands. */
async function namesNow(page: Page): Promise<Record<string, NameDrawn>> {
  await page.evaluate(() => window.__app.bridge.root!.invalidate())
  await page.waitForTimeout(200)
  return last(await pictures(page))
}
/** The pictures that a video kept: the last drawing of each of its moments. */
const kept = (drawn: Picture[]) => drawn.filter(({ time }, at) => time > 0 && drawn[at + 1]?.time !== time).map(({ names }) => names)

const look = async (page: Page, name: string): Promise<void> => {
  if (process.env.RECORD_KINDS_LOOK) await page.screenshot({ path: join(process.env.RECORD_KINDS_LOOK, name) })
}

async function film(page: Page, name: string): Promise<Picture[]> {
  await corner(page).getByRole('button', { name: SAVE }).click()
  await exportWindow(page).locator('[role="option"][data-format="gif"]').click()
  await pictures(page)
  const coming = page.waitForEvent('download')
  await exportWindow(page).getByRole('button', { name: /^Export / }).click()
  const path = await (await coming).path()
  await expect(exportWindow(page)).toBeHidden()
  await takeIsHeld(page)
  if (process.env.RECORD_KINDS_LOOK) copyFileSync(path, join(process.env.RECORD_KINDS_LOOK, name))
  return pictures(page)
}

/** The view close to the shape, or as far from it again, at once. */
const nearer = async (page: Page, share: number): Promise<void> => {
  await page.evaluate((by) => {
    const { camera } = window.__app.bridge
    const pose = camera.getPose()
    void camera.setPose({ ...pose, position: pose.position.map((value: number, axis: number) => pose.target[axis] + (value - pose.target[axis]) * by) }, { duration: 0 })
  }, share)
  await viewAtRest(page)
}
const select = (page: Page) =>
  page.evaluate((label) => {
    const shape = Object.values<{ id: string; label: string }>(window.__app.useDoc.getState().doc.nodes).find((node) => node.label === label)!
    window.__app.useUI.getState().select({ nodeIds: [shape.id] })
    return shape.id
  }, SHAPE)
const fitted = (page: Page) => page.evaluate(() => void window.__app.runCommand('view.fitSelection'))

interface Way {
  name: string
  before: (page: Page) => Promise<void>
  /** What the person does while the recording is made. */
  does: (page: Page) => Promise<void>
}

const WAYS: Way[] = [
  { name: 'the view fitted to the selected shape', before: async (page) => void (await select(page)), does: fitted },
  {
    name: 'a saved view close in',
    before: async (page) => {
      await nearer(page, 0.45)
      await page.keyboard.press(await chordOf(page, 'view.saveView'))
      await page.keyboard.press(await chordOf(page, 'view.fit'))
    },
    does: async (page) => page.keyboard.press(await chordOf(page, `view.saved.${await page.evaluate(() => window.__app.useDoc.getState().doc.views.length)}`)),
  },
  {
    name: 'a zoom by the wheel at a shape',
    before: async (page) => {
      const id = await select(page)
      await page.keyboard.press('Escape')
      const at = await shapeOnPage(page, id)
      await page.mouse.move(at.x, at.y)
    },
    does: async (page) => {
      for (let turn = 0; turn < 12; turn += 1) {
        await page.mouse.wheel(0, -160)
        await page.waitForTimeout(60)
      }
    },
  },
  {
    name: 'a view that was moved about before the press, and then stands',
    before: async (page) => {
      await select(page)
      await fitted(page)
      await viewAtRest(page)
      await nearer(page, 1.6)
      await nearer(page, 0.7)
    },
    does: async () => {},
  },
]

for (const [at, way] of WAYS.entries())
  test(`the names come to rest alike in Play and in every video of a recording: ${way.name}`, async ({ page }) => {
    test.setTimeout(150_000)
    const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=3d&shell=lean')
    await viewAtRest(page)
    await layWatch(page)
    await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
    await way.before(page)
    await viewAtRest(page)
    const press = await namesNow(page)
    await corner(page).getByRole('button', { name: RECORD }).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await way.does(page)
    await viewAtRest(page)
    await page.waitForTimeout(700)
    await look(page, `names-${at}-page.png`)
    await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).focus()
    await page.keyboard.press('Enter')
    await takeIsHeld(page)
    // With nothing selected: the toolbar of a selected shape may come back at another place after Play, and a name that
    // stands under it moves aside (the next case). It is read twice a second.
    await page.evaluate(() => window.__app.useUI.getState().select({ nodeIds: [] }))
    await namesNow(page)
    await page.waitForTimeout(600)
    await namesNow(page)
    await page.waitForTimeout(300)
    const end = await namesNow(page)

    await corner(page).getByRole('button', { name: PLAY }).click()
    // The recording runs to its end and is over by itself.
    await expect(corner(page).getByRole('slider')).toBeHidden()
    const played = (await pictures(page)).filter(({ shows }) => shows)
    expect(await namesNow(page), 'the names of the page after Play').toEqual(end)
    await corner(page).getByRole('button', { name: PLAY }).click()
    await corner(page).getByRole('button', { name: PAUSE }).click()
    await corner(page).getByRole('slider').focus()
    await page.keyboard.press('End')
    await page.waitForTimeout(600)
    await look(page, `names-${at}-play.png`)
    const pulled = last(await pictures(page))
    await page.keyboard.press('Escape')
    await takeIsHeld(page)

    const first = kept(await film(page, `names-${at}-1.gif`))
    expect(await namesNow(page), 'the names of the page after a video').toEqual(end)
    // The person looks elsewhere, and saves the recording once more.
    await nearer(page, 1.7)
    const second = kept(await film(page, `names-${at}-2.gif`))
    if (process.env.RECORD_KINDS_LOOK) writeFileSync(join(process.env.RECORD_KINDS_LOOK, `names-${at}.json`), JSON.stringify({ press, end, played, pulled, first, second }))

    expect(first.length).toBeGreaterThan(10)
    expect(Object.keys(first[0]).length).toBeGreaterThan(0)
    expect(Object.values(first[0]).filter(({ shown }) => shown < 1), 'each name of the first picture is whole').toEqual([])
    expect(second, 'the second video').toEqual(first)
    expect(first.at(-1), 'the end of the video and of Play').toEqual(last(played))
    expect(errors).toEqual([])
  })

test('no name lies under the toolbar of the selected shape after Play', async ({ page }) => {
  test.setTimeout(150_000)
  const errors = await openApp(page, 'app=basic&sample=ai-software-factory&mode=3d&shell=lean')
  await viewAtRest(page)
  await layWatch(page)
  await page.getByRole('tablist', { name: 'Interface', exact: true }).getByRole('tab', { name: RECORD, exact: true }).click()
  await select(page)
  await fitted(page)
  await viewAtRest(page)
  // At rest with nothing selected, and with the camera to the last digit where Play will put it back.
  await nearer(page, 1)
  await page.keyboard.press('Escape')
  // The names count as those of a view just opened for two and a half seconds; Play keeps no place of such names.
  await page.waitForTimeout(3000)
  const alone = await namesNow(page)
  await select(page)
  await page.waitForTimeout(1200)
  const end = await namesNow(page)
  expect(end, 'the title of the zone makes room for the toolbar').not.toEqual(alone)

  await corner(page).getByRole('button', { name: RECORD }).focus()
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
  await corner(page).getByRole('button', { name: new RegExp(`^${STOP}`) }).focus()
  await page.keyboard.press('Enter')
  await takeIsHeld(page)
  expect(await namesNow(page)).toEqual(end)
  await corner(page).getByRole('button', { name: PLAY }).click()
  await expect(corner(page).getByRole('slider')).toBeHidden()
  // As the stage is left, with no drawing of the case's own.
  await page.waitForTimeout(600)
  const drawn = await pictures(page)
  const back = drawn.slice(drawn.findLastIndex(({ shows }) => shows) + 1)
  const places = (names: Picture['names']) => Object.entries(names).map(([name, { place }]) => `${name}: ${place}`)
  expect(new Set(back.flatMap(({ names }) => places(names))), 'no name leaves for another place and comes back').toEqual(new Set(places(end)))
  expect(last(drawn), 'the names of the page after Play').toEqual(end)
  expect(errors).toEqual([])
})
