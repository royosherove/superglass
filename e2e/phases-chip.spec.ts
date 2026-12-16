import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp, viewAtRest } from './helpers.ts'
import { pressChord } from './keys.ts'
import { stageBox, win } from './phasesWindow.ts'

/**
 * What stays while the phases' window is put away, the chip with "Show phases" and the arrows of the phases:
 * it stands in the bottom right corner of the stage, whole inside it, on nothing else that takes a press, and
 * nothing at the top of the stage starts lower for it. A drag takes it to another corner and one command takes
 * it one corner on; this browser keeps the corner. By a real pointer and real keys; every box is read from the
 * page once the view rests.
 */

const EXAMPLE = 'sample=ticket-in-three-phases'
const INTERFACES = [
  ['the classic UI', ''],
  ['the simple UI', '&shell=lean'],
] as const
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1024, height: 640 },
] as const
/** How far from the edges of its corner the chip may stand, in px: the air of its frame and its own border. */
const NEAR = 24

const chip = (page: Page) => page.getByTestId('phases-chip')
/** The tab of a view, in the classic UI and in the simple one. */
const place = (page: Page, name: string) => page.locator('.factory-tabs [role="tab"], .lean-places [role="tab"]').filter({ hasText: name }).first()

async function putAway(page: Page): Promise<void> {
  await win(page).getByRole('button', { name: 'Hide the phases’ window' }).click()
  await expect(win(page)).toHaveCount(0)
  await expect(chip(page)).toBeVisible()
  await viewAtRest(page)
}

/** The chip as the page has it: its seat's box and corner, what else takes a press under it, whether it is on top there, and where the app's floating bars start. */
const chipOnPage = (page: Page) =>
  page.evaluate(() => {
    const seat = document.querySelector<HTMLElement>('.ph-away')!
    const box = seat.getBoundingClientRect()
    const pressed = [...document.querySelectorAll<HTMLElement>('button, a, input, select, [role="button"], [role="radio"], [role="tab"], [role="toolbar"]')]
    const under = pressed
      .filter((one) => !seat.contains(one) && !one.contains(seat))
      .filter((one) => {
        const other = one.getBoundingClientRect()
        return other.width > 0 && other.height > 0 && other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top
      })
      .map((one) => `${one.tagName} ${one.className} ${one.textContent?.slice(0, 20)}`)
    const points = [
      [box.left + 2, box.top + 2],
      [box.right - 2, box.top + 2],
      [box.left + 2, box.bottom - 2],
      [box.right - 2, box.bottom - 2],
      [(box.left + box.right) / 2, (box.top + box.bottom) / 2],
    ]
    const footBars = [...document.querySelectorAll('.chrome-viewbar__stack, .factory-playback__bar')].map((bar) => bar.getBoundingClientRect()).filter((bar) => bar.height > 0)
    return {
      corner: seat.dataset.corner,
      box: { x: box.left, y: box.top, width: box.width, height: box.height },
      under,
      onTop: points.every(([x, y]) => seat.contains(document.elementFromPoint(x, y))),
      barsStartAt: [...document.querySelectorAll('.app__stage > .app__overlay')].map((layer) => Math.round(layer.getBoundingClientRect().top)),
      bands: document.querySelectorAll('.ph-band').length,
      footBarsTop: footBars.length > 0 ? Math.min(...footBars.map((bar) => bar.top)) : null,
    }
  })

/** The chip stands in the bottom right corner of the stage: whole inside, near its right edge, and near its foot or, where bars stand along the foot (the camera's row and the zoom's buttons, the run's controls), near their top. */
async function standsInFirstCorner(page: Page): Promise<void> {
  const stage = await stageBox(page)
  const said = await chipOnPage(page)
  expect(said.corner).toBe('bottomRight')
  expect(said.box.x).toBeGreaterThanOrEqual(stage.x)
  expect(said.box.y).toBeGreaterThanOrEqual(stage.y)
  const right = stage.x + stage.width - (said.box.x + said.box.width)
  expect(right).toBeGreaterThanOrEqual(0)
  expect(right).toBeLessThanOrEqual(NEAR)
  const floor = Math.min(stage.y + stage.height, said.footBarsTop ?? Infinity)
  const foot = floor - (said.box.y + said.box.height)
  expect(foot).toBeGreaterThanOrEqual(0)
  expect(foot).toBeLessThanOrEqual(NEAR)
  expect(said.under, 'what else takes a press under the chip').toEqual([])
  expect(said.onTop, 'the chip is on top at its corners and its middle').toBe(true)
  // Nothing at the top of the stage starts lower for the chip: no band, and the app's floating bars start at the stage's top.
  expect(said.bands).toBe(0)
  expect(said.barsStartAt.length).toBeGreaterThan(0)
  for (const top of said.barsStartAt) expect(top).toBe(Math.round(stage.y))
}

for (const [ui, shell] of INTERFACES) {
  for (const size of SIZES) {
    test(`in ${ui} in Basic at ${size.width} x ${size.height} the x leaves “Show phases” in the bottom right corner of the stage, on nothing else that takes a press, and nothing at the stage’s top starts lower`, async ({ page }) => {
      await page.setViewportSize(size)
      const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=2d${shell}`)
      await putAway(page)
      await standsInFirstCorner(page)
      // A press that does not move is the press of today: an arrow steps the phase, “Show phases” brings the window back.
      await chip(page).getByRole('button', { name: 'Next phase' }).click()
      await expect(chip(page)).toContainText('Today, 1 of 3')
      await viewAtRest(page)
      await standsInFirstCorner(page)
      await chip(page).getByRole('button', { name: 'Show the phases’ window' }).click()
      await expect(win(page)).toBeVisible()
      await expect(chip(page)).toHaveCount(0)
      expect(errors).toEqual([])
    })
  }

  test(`in ${ui} the chip stands in the same corner in Build, in Simulate and in the view Phases, in the dark theme too`, async ({ page }) => {
    await page.setViewportSize(SIZES[0])
    await openApp(page, `${EXAMPLE}&mode=2d&theme=dark${shell}`)
    await putAway(page)
    await standsInFirstCorner(page)
    for (const view of ['Simulate', 'Phases']) {
      await place(page, view).click()
      await expect(chip(page)).toBeVisible()
      await viewAtRest(page)
      // The chip is looked at again a few times a second: its place is read once it has stood still.
      await expect.poll(async () => (await chipOnPage(page)).under).toEqual([])
      await standsInFirstCorner(page)
      await expect(page.locator('.ph-away')).toHaveCount(1)
    }
  })
}

test('in the classic UI in 3D, in the view Phases, the chip in the bottom right corner stands over the camera’s row and the zoom’s buttons, on neither', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  await openApp(page, `${EXAMPLE}&mode=3d&view=phases`)
  await putAway(page)
  const said = await chipOnPage(page)
  expect(said.footBarsTop).not.toBeNull()
  await standsInFirstCorner(page)
})

/** What this browser keeps of the phases' window, whole. */
const kept = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('superglass.phasesWindow.v1') ?? 'null') as unknown)
const seat = (page: Page) => page.locator('.ph-away')

/**
 * How often the camera has left its rest since this was asked. The fit that the window's leaving may begin is
 * waited out first: the stage looks at its room a few times a second.
 */
async function watchCamera(page: Page): Promise<() => Promise<number>> {
  await page.waitForTimeout(700)
  await viewAtRest(page)
  await page.evaluate(() => {
    const seen = ((window as unknown as { __cameraLeft: { times: number } }).__cameraLeft = { times: 0 })
    const pose = () => JSON.stringify(window.__app.bridge.camera!.getPose())
    let was = pose()
    let moving = false
    let still = 0
    const look = () => {
      const now = pose()
      if (now !== was) {
        if (!moving) seen.times += 1
        moving = true
        still = 0
      } else if (++still >= 12) moving = false
      was = now
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  return () => page.evaluate(() => (window as unknown as { __cameraLeft: { times: number } }).__cameraLeft.times)
}

/** The title of the command that takes the chip one corner on, as the app's own list has it. */
const theTitle = (page: Page) => page.evaluate(() => window.__app.allCommands().find((one: { id: string }) => one.id === 'phase.chipCorner')!.title as string)

/** That command found in the list of commands by keys alone: the row it is found in. */
async function typeTheCommand(page: Page) {
  const title = await theTitle(page)
  await pressChord(page, 'Mod+K', 'windows')
  await page.keyboard.type(title)
  const row = page.locator('[role="option"]').first()
  await expect(row).toContainText(title)
  return row
}

/** The chip stands in `corner`, whole inside the stage, on nothing else that takes a press. */
async function standsIn(page: Page, corner: string): Promise<void> {
  await expect(seat(page)).toHaveAttribute('data-corner', corner)
  await expect.poll(async () => (await chipOnPage(page)).under, `what else takes a press under the chip in ${corner}`).toEqual([])
  const stage = await stageBox(page)
  const said = await chipOnPage(page)
  expect(said.box.x).toBeGreaterThanOrEqual(stage.x)
  expect(said.box.y).toBeGreaterThanOrEqual(stage.y)
  expect(said.box.x + said.box.width).toBeLessThanOrEqual(stage.x + stage.width)
  expect(said.box.y + said.box.height).toBeLessThanOrEqual(stage.y + stage.height)
  const { right, foot } = { right: corner.endsWith('Right'), foot: corner.startsWith('bottom') }
  expect(said.box.x + said.box.width / 2 > stage.x + stage.width / 2, `the chip is in the ${right ? 'right' : 'left'} half`).toBe(right)
  expect(said.box.y + said.box.height / 2 > stage.y + stage.height / 2, `the chip is in the ${foot ? 'lower' : 'upper'} half`).toBe(foot)
  expect(said.onTop, `the chip is on top in ${corner}`).toBe(true)
}

test('by keys alone in the simple UI: the command from the list takes the chip round the four corners and back to the first; this browser keeps the corner through a reload, the window shown and hidden again, and a narrower window; with the window in sight the command waits and says why', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=2d&shell=lean`)
  await putAway(page)
  await standsIn(page, 'bottomRight')
  expect(await kept(page)).toEqual({ away: true, at: null })
  const cameraLeft = await watchCamera(page)

  for (const corner of ['bottomLeft', 'topLeft', 'topRight']) {
    await typeTheCommand(page)
    await page.keyboard.press('Enter')
    await standsIn(page, corner)
    expect(await kept(page)).toEqual({ away: true, at: null, corner })
  }
  // A move from corner to corner frames nothing.
  expect(await cameraLeft()).toBe(0)

  // Kept: after a reload, and after “Show phases” and the x again.
  await page.reload()
  await expect(chip(page)).toBeVisible()
  await viewAtRest(page)
  await standsIn(page, 'topRight')
  await chip(page).getByRole('button', { name: 'Show the phases’ window' }).click()
  await expect(win(page)).toBeVisible()
  // With the window in sight the command waits: its row is greyed and says why, and Enter moves nothing.
  const row = await typeTheCommand(page)
  await expect(row).toHaveAttribute('aria-disabled', 'true')
  await expect(row).toContainText('The phases’ window is in sight: hide it first')
  await page.keyboard.press('Escape')
  await putAway(page)
  await standsIn(page, 'topRight')

  // A browser window 400 px narrower: the same corner of the smaller stage, and the key as it was.
  await page.setViewportSize({ width: SIZES[0].width - 400, height: SIZES[0].height })
  await viewAtRest(page)
  await standsIn(page, 'topRight')
  expect(await kept(page)).toEqual({ away: true, at: null, corner: 'topRight' })
  await page.setViewportSize(SIZES[0])
  await viewAtRest(page)

  // The fourth run: the first corner again, and nothing of a corner in the key.
  await typeTheCommand(page)
  await page.keyboard.press('Enter')
  await standsIn(page, 'bottomRight')
  expect(await kept(page)).toEqual({ away: true, at: null })
  expect(errors).toEqual([])
})

test('in the classic UI in 3D, in the view Phases, the chip asked into the top right corner stands clear of the view cube, in the next corner round that is free, and the next run takes it on from where it stands', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  await openApp(page, `${EXAMPLE}&mode=3d&view=phases`)
  await putAway(page)
  for (const asked of ['bottomLeft', 'topLeft', 'topRight']) {
    await typeTheCommand(page)
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await kept(page)) as { corner?: string }).toMatchObject({ corner: asked })
  }
  // The view cube stands in the top right corner in 3D.
  await expect(seat(page)).not.toHaveAttribute('data-corner', 'topRight')
  const stands = (await seat(page).getAttribute('data-corner'))!
  await standsIn(page, stands)
  expect(await kept(page)).toMatchObject({ corner: 'topRight' })
  await typeTheCommand(page)
  await page.keyboard.press('Enter')
  await expect(seat(page)).not.toHaveAttribute('data-corner', stands)
})

const showButton = (page: Page) => chip(page).getByRole('button', { name: 'Show the phases’ window' })
/** The phase the chip's picker says, as "Pilot, 2 of 3". */
const phaseSaid = (page: Page) => chip(page).getByTestId('phase-compact').innerText()

async function middleOf(of: ReturnType<typeof chip>): Promise<{ x: number; y: number }> {
  const box = (await of.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** A point well inside the quarter of the stage that ends in `corner`: let go there, the chip is nearest that corner. */
async function towards(page: Page, corner: string): Promise<{ x: number; y: number }> {
  const stage = await stageBox(page)
  return { x: stage.x + stage.width * (corner.endsWith('Right') ? 0.85 : 0.15), y: stage.y + stage.height * (corner.startsWith('bottom') ? 0.85 : 0.15) }
}

/** A drag by a real pointer, in a few moves; `held` is asked while the pointer is still down at the end of its way. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, held?: () => Promise<void>): Promise<void> {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 3 })
  await page.mouse.move(to.x, to.y, { steps: 3 })
  await held?.()
  await page.mouse.up()
}

for (const [ui, shell] of INTERFACES) {
  for (const size of SIZES) {
    test(`in ${ui} in Basic at ${size.width} x ${size.height} a drag begun on “Show phases” takes the chip to each corner in turn: it rests at once in the nearest corner that is free, the release presses nothing, the camera stays at rest, and this browser keeps the corner through a reload; a press that does not move still presses`, async ({ page }) => {
      await page.setViewportSize(size)
      const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=2d${shell}`)
      await putAway(page)
      const phaseWas = await phaseSaid(page)
      const cameraLeft = await watchCamera(page)
      // The open hand says that the chip can be taken, and nothing of its place glides.
      expect(await seat(page).evaluate((chip) => [getComputedStyle(chip).cursor, getComputedStyle(chip).transitionDuration])).toEqual(['grab', '0s'])

      const rested: string[] = []
      for (const corner of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']) {
        await drag(page, await middleOf(showButton(page)), await towards(page, corner), async () => {
          await expect(seat(page)).toHaveAttribute('data-held', '')
          expect(await seat(page).evaluate((chip) => getComputedStyle(chip).cursor)).toBe('grabbing')
          // Held in the air, the chip is under the pointer still.
          const [at, pointer] = [await middleOf(showButton(page)), await towards(page, corner)]
          expect(Math.hypot(at.x - pointer.x, at.y - pointer.y), `the chip follows the pointer towards ${corner}`).toBeLessThan(120)
        })
        await expect(page.locator('.ph-away[data-held]')).toHaveCount(0)
        const stood = (await seat(page).getAttribute('data-corner'))!
        await standsIn(page, stood)
        rested.push(stood)
        // The release pressed nothing: no window came back and no phase was stepped.
        await expect(win(page)).toHaveCount(0)
        expect(await phaseSaid(page)).toBe(phaseWas)
        expect(await kept(page)).toEqual(stood === 'bottomRight' ? { away: true, at: null } : { away: true, at: null, corner: stood })
      }
      // With nothing else in its corners the chip rests in the very corner it was let go nearest to.
      if (shell !== '' && size === SIZES[0]) expect(rested).toEqual(['topLeft', 'topRight', 'bottomLeft', 'bottomRight'])
      expect(new Set(rested).size, `the chip came to rest in ${rested.join(', ')}`).toBeGreaterThanOrEqual(3)
      expect(await cameraLeft()).toBe(0)

      // Kept: let go at the top left and loaded again, the chip stands where it rested.
      await drag(page, await middleOf(showButton(page)), await towards(page, 'topLeft'))
      await expect(page.locator('.ph-away[data-held]')).toHaveCount(0)
      const left = (await seat(page).getAttribute('data-corner'))!
      expect(left).not.toBe('bottomRight')
      await page.reload()
      await expect(chip(page)).toBeVisible()
      await viewAtRest(page)
      await standsIn(page, left)

      // A drag never begins on an arrow of the picker: the chip stays, and two quick presses are two steps.
      const next = chip(page).getByRole('button', { name: 'Next phase' })
      await drag(page, await middleOf(next), await towards(page, 'bottomRight'))
      await expect(seat(page)).toHaveAttribute('data-corner', left)
      await expect(chip(page)).toContainText('All 3 phases')
      await next.dblclick()
      await expect(chip(page)).toContainText('Pilot, 2 of 3')
      // A pointer that moves less than 6 px on “Show phases” presses it: the window comes back.
      const at = await middleOf(showButton(page))
      await page.mouse.move(at.x, at.y)
      await page.mouse.down()
      await page.mouse.move(at.x + 3, at.y + 3)
      await page.mouse.up()
      await expect(win(page)).toBeVisible()
      expect(errors).toEqual([])
    })
  }
}

test('in the simple UI Escape in the middle of a drag puts the chip back where it stood, and the release after it presses nothing; in a browser window 400 px narrower a chip that was dragged stands in its corner of the smaller stage', async ({ page }) => {
  await page.setViewportSize(SIZES[0])
  const errors = await openApp(page, `app=basic&${EXAMPLE}&mode=2d&shell=lean`)
  await putAway(page)
  await drag(page, await middleOf(showButton(page)), await towards(page, 'topLeft'), async () => {
    await expect(seat(page)).toHaveAttribute('data-held', '')
    await page.keyboard.press('Escape')
    await expect(page.locator('.ph-away[data-held]')).toHaveCount(0)
    await expect(seat(page)).toHaveAttribute('data-corner', 'bottomRight')
    // The pointer is still down and moves on: the chip stays where it was put back.
    await page.mouse.move(300, 300)
    await expect(page.locator('.ph-away[data-held]')).toHaveCount(0)
  })
  await expect(win(page)).toHaveCount(0)
  await standsIn(page, 'bottomRight')
  expect(await kept(page)).toEqual({ away: true, at: null })

  await drag(page, await middleOf(showButton(page)), await towards(page, 'topRight'))
  await standsIn(page, 'topRight')
  await page.setViewportSize({ width: SIZES[0].width - 400, height: SIZES[0].height })
  await viewAtRest(page)
  await standsIn(page, 'topRight')
  expect(await kept(page)).toEqual({ away: true, at: null, corner: 'topRight' })
  expect(errors).toEqual([])
})
