import { expect, test } from '@playwright/test'
import { EXPLAIN_AND_PLAY } from '../src/scene/overlay/shapeMenuWords.ts'
import { openApp, shapeOnPage, viewAtRest } from './helpers.ts'
import { PLAY_KEY } from './keys.ts'
import { aRest, asGrouped, cornerAndWidth, dragBy, drawingAsText, GROUPS, hover, KEY, lieOn, messageInside, ontoMark, PAUSES, playToTheStop, reviewAgent, rowsOfList, runIsReady, said, stageBox, stopMark, toNextStop, toTheStop, toTheStopInside, typed, watchThisStop, win, winBox } from './run-watch-road.ts'
import { openUnder } from './shape-menu.ts'

/** The title of the command that puts the run at the next breakpoint without playing, as the list of commands shows it. */
const NEXT_TITLE = 'Jump to the next breakpoint'

/**
 * The watch window of a paused breakpoint: once a run is paused at a breakpoint, a window like a debugger's
 * "watch" window shows what the shape it stopped at holds. By real keys and a real
 * pointer that travels: on "AI software factory", in Observe, a breakpoint on "Review agent"; Cmd+K, "watch", Enter
 * brings the window, which stays, comes by itself at every later stop and is not on the page while the run plays.
 * No case pins a place of the window in px but "the same top left corner and width", "inside the stage" and "off
 * the stop's sign", and none pins its height. Where the list of commands is open the app's messages stand at the
 * stage's top (the list's own): what must not move for the window is held before the list and from the window's
 * first frame on.
 */

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: at the second pause Cmd+K, "watch", Enter brings the window: named for the shape, the piece of work in its head, every row under four names, whole in the stage and off the stop’s sign`, async ({ page }) => {
    const errors = await toTheStop(page, mode)
    await watchThisStop(page)
    await expect(win(page)).toHaveAttribute('aria-label', 'Watch: Review agent')
    await expect(win(page).locator('.k-window__held')).toHaveText('Pull request 10')
    expect(await said(page)).toEqual(asGrouped(PAUSES[1].rows))
    // Every row is in sight with no scroll.
    const body = await win(page).locator('.k-window__body').evaluate((part) => ({ whole: part.scrollHeight, inSight: part.clientHeight }))
    expect(body.whole, 'the body’s whole height against what is in sight').toBeLessThanOrEqual(body.inSight)
    // The stop is still said by its message: the window does not say why the run stopped.
    await expect(page.getByText(/^Paused at Review agent: pull request 10\./).first()).toBeVisible()
    await viewAtRest(page)
    const [box, stage, sign] = [await winBox(page), await stageBox(page), (await stopMark(page))!]
    expect(box.x >= stage.x && box.y >= stage.y && box.x + box.width <= stage.x + stage.width && box.y + box.height <= stage.y + stage.height, `the window ${JSON.stringify(box)} inside the stage ${JSON.stringify(stage)}`).toBe(true)
    expect(lieOn(box, sign), `the window ${JSON.stringify(box)} on the stop’s sign ${JSON.stringify(sign)}`).toBe(false)
    if (mode === '3d') {
      // The view cube's corner is the stage's upper right 120 x 120 px: no pixel of the window is on it, and a press on the cube turns the view.
      const corner = { x: stage.x + stage.width - 120, y: stage.y, width: 120, height: 120 }
      expect(lieOn(box, corner), 'the window on the view cube’s corner').toBe(false)
      const pose = () => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))
      const before = await pose()
      // On the cube's front face, under the selection's tools, which stand over the cube's top at this stop on main too.
      const face = { x: stage.x + stage.width - 87, y: stage.y + 80 }
      expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, face), 'what is on top at the view cube’s face').toBe('CANVAS')
      await page.mouse.click(face.x, face.y)
      await expect.poll(pose, 'the camera after a press on the view cube').not.toBe(before)
    }
    expect(errors).toEqual([])
  })
}

test('THE HOVER COMES WITH THE WINDOW UP: a rest on the red sign brings it with its four rows; with the window dragged onto the sign a rest at the sign’s place brings none', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const sign = await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  await expect(hover(page).locator('.watch-row')).toHaveText(PAUSES[1].rows.map((group) => group.join(' ')))
  await expect(win(page)).toBeVisible()
  // The pointer leaves, the hover goes; the window is carried onto the sign.
  await page.mouse.move(40, 300, { steps: 6 })
  await expect(hover(page)).toHaveCount(0, { timeout: 8000 })
  const box = await winBox(page)
  await dragBy(page, Math.round(sign.x + sign.width / 2 - (box.x + box.width / 2)), 0)
  await expect(win(page)).toHaveAttribute('data-moved', '')
  expect(lieOn(await winBox(page), sign), 'the window lies on the sign now').toBe(true)
  await page.mouse.move(sign.x + sign.width / 2 - 90, sign.y + sign.height / 2 + 70, { steps: 4 })
  await page.mouse.move(sign.x + sign.width / 2, sign.y + sign.height / 2, { steps: 8 })
  await page.waitForTimeout(await aRest(page))
  await expect(hover(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('EACH STOP IN TURN: from the first pause, Option+J twice: at each the window is in sight with no command, names the piece, says that stop’s rows, its top left corner and its width the same', async ({ page }) => {
  const errors = await toTheStop(page, '2d', 1)
  await watchThisStop(page)
  const first = cornerAndWidth(await winBox(page))
  for (const [index, pause] of PAUSES.entries()) {
    if (index > 0) await toNextStop(page, 'Alt+j')
    await expect(win(page).locator('.k-window__held')).toHaveText(pause.piece)
    expect(await said(page), pause.piece).toEqual(asGrouped(pause.rows))
    expect(cornerAndWidth(await winBox(page)), `the corner and the width at ${pause.piece}`).toEqual(first)
  }
  expect(errors).toEqual([])
})

test('WHILE THE RUN PLAYS THERE IS NO WINDOW, AND AT THE NEXT STOP IT IS BACK: from the second frame in which the run plays until it stands again no frame holds it; then it is in sight with the corner it had', async ({ page }) => {
  const errors = await toTheStop(page, '2d', 1)
  await watchThisStop(page)
  const first = cornerAndWidth(await winBox(page))
  // Watched in the page, in every frame from before Play: whether the run plays and whether the window is in the page.
  await page.evaluate(() => {
    const frames: Array<[boolean, boolean]> = []
    ;(window as unknown as { watchFrames: typeof frames }).watchFrames = frames
    const look = () => {
      frames.push([window.__app.factory.useRun.getState().playing as boolean, document.querySelector('.watch-window') !== null])
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.waitForTimeout(300)
  await toNextStop(page, PLAY_KEY)
  await expect(win(page)).toBeVisible()
  const frames = await page.evaluate(() => (window as unknown as { watchFrames: Array<[boolean, boolean]> }).watchFrames)
  const playing = frames.filter(([plays]) => plays)
  expect(playing.length, 'the frames in which the run played').toBeGreaterThan(10)
  expect(playing.slice(1).filter(([, shown]) => shown).length, `frames that held the window while the run played, of ${playing.length}`).toBe(0)
  expect(frames[0], 'before Space the run stood and the window was in the page').toEqual([false, true])
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[1].piece)
  expect(cornerAndWidth(await winBox(page)), 'the corner and the width at the next stop').toEqual(first)
  expect(errors).toEqual([])
})

test('ITS x PUTS IT AWAY UNTIL IT IS ASKED FOR: Escape changes nothing of it; after its x none at the next stop; the command brings it back where it stood; typed once more "watch" leads with "Put the watch window away"', async ({ page }) => {
  const errors = await toTheStop(page, '2d', 1)
  await watchThisStop(page)
  const first = cornerAndWidth(await winBox(page))
  await page.keyboard.press('Escape')
  await expect(win(page)).toBeVisible()
  expect(cornerAndWidth(await winBox(page)), 'after Escape').toEqual(first)
  await win(page).getByRole('button', { name: 'Put the watch window away' }).click()
  await expect(win(page)).toHaveCount(0)
  await toNextStop(page, 'Alt+j')
  await expect(page.getByText(/^Paused at Review agent: pull request 10\./).first()).toBeVisible()
  await expect(win(page)).toHaveCount(0)
  await watchThisStop(page)
  expect(cornerAndWidth(await winBox(page)), 'back where it stood').toEqual(first)
  await typed(page, 'watch')
  await expect(rowsOfList(page).first()).toContainText('Put the watch window away')
  await page.keyboard.press('Enter')
  await expect(win(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('MOVED AND KEPT: dragged by its head it follows; a press where it first stood reaches the drawing; its place holds at the next stop, after its x and the command, after a reload; a double press on its head puts it back; the drawing and Undo are as they were', async ({ page }) => {
  const errors = await toTheStop(page, '2d', 1)
  const before = await drawingAsText(page)
  await watchThisStop(page)
  const [first, stage] = [await winBox(page), await stageBox(page)]
  await dragBy(page, 200, 160)
  await expect(win(page)).toHaveAttribute('data-moved', '')
  const moved = await winBox(page)
  expect(Math.round(moved.x - first.x), 'it followed the hand to the right').toBe(200)
  expect(moved.y, 'and down, as far as the stage’s free part lets it').toBeGreaterThan(first.y + 60)
  expect(moved.x + moved.width <= stage.x + stage.width && moved.y + moved.height <= stage.y + stage.height, 'still inside the stage').toBe(true)
  // The seat it is drawn from stays at its first place, empty, and takes no press: the drawing is on top there and takes the press.
  const middle = { x: first.x + first.width / 2, y: first.y + first.height / 2 }
  expect(lieOn(moved, { ...middle, width: 1, height: 1 }), 'the middle of its first place is clear of the moved window').toBe(false)
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, middle), 'what is on top where the window’s middle first stood').toBe('CANVAS')
  await page.mouse.click(middle.x, middle.y)
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().selection.nodeIds.length), 'the press reached the drawing: the selected shape is let go').toBe(0)
  // At the next stop, and after its x and the command, it stands where it was put.
  const place = cornerAndWidth(moved)
  await toNextStop(page, 'Alt+j')
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[1].piece)
  expect(cornerAndWidth(await winBox(page)), 'at the next stop').toEqual(place)
  await win(page).getByRole('button', { name: 'Put the watch window away' }).click()
  await expect(win(page)).toHaveCount(0)
  await watchThisStop(page)
  expect(cornerAndWidth(await winBox(page)), 'after its x and the command').toEqual(place)
  expect(await drawingAsText(page), 'the drawing as text and Undo’s steps').toBe(before)
  // The browser keeps it: after a reload the window comes BY ITSELF at the first pause, where it was put.
  const kept = JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), KEY))!) as { away: boolean; at: { x: number; y: number } }
  expect(kept.away, `the key says ${JSON.stringify(kept)}`).toBe(false)
  expect([Math.round(kept.at.x), Math.round(kept.at.y)], 'the place kept, from the stage’s corner').toEqual([Math.round(moved.x - stage.x), Math.round(moved.y - stage.y)])
  await page.reload()
  await page.waitForFunction(() => !!window.__app?.bridge?.root)
  await playToTheStop(page, 1)
  await expect(win(page)).toBeVisible()
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[0].piece)
  expect(cornerAndWidth(await winBox(page)), 'after a reload').toEqual(place)
  // A double press on its head: its first place again.
  const name = (await win(page).locator('.k-window__title').boundingBox())!
  await page.mouse.dblclick(name.x + name.width / 2, name.y + name.height / 2)
  await expect(win(page)).not.toHaveAttribute('data-moved')
  expect(cornerAndWidth(await winBox(page)), 'at its first place again').toEqual(cornerAndWidth(first))
  expect(errors).toEqual([])
})

test('NOTHING STEPS FOR IT: as it comes and as its x takes it away the stop’s sign, the camera, the selection’s tools and the stop’s message keep one place, and the stage draws no more often with it up', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  // Watched in the page, in every frame from before the list is opened: where each thing stands, in which part of the road, and the stage's drawings.
  type Seen = { part: string; sign: string; pose: string; tools: string; message: string; drawn: number }
  await page.evaluate(() => {
    const seen = { part: 'before', frames: [] as Array<{ part: string; sign: string; pose: string; tools: string; message: string; drawn: number }> }
    ;(window as unknown as { nothingSteps: typeof seen }).nothingSteps = seen
    const box = (found: Element | null) => (found ? JSON.stringify(Object.values(found.getBoundingClientRect().toJSON()).slice(0, 4)) : 'none')
    const look = () => {
      const { bridge } = window.__app
      let sign = 'none'
      bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: unknown } }) => {
        if (object.name === 'break:stopped' && object.visible && object.userData.box) sign = JSON.stringify(object.userData.box)
      })
      const message = [...document.querySelectorAll('.chrome-toast')].find((toast) => toast.textContent?.includes('Paused at')) ?? null
      seen.frames.push({ part: seen.part, sign, pose: JSON.stringify(bridge.camera.getPose()), tools: box(document.querySelector('[data-testid="selection-toolbar"]')), message: box(message), drawn: bridge.root.gl.info.render.frame as number })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  /** The next part of the road begins, once the part before it has been watched for `drawings` frames more: a time said by what draws. */
  const part = (name: string, drawings: number) =>
    page.evaluate(
      ([now, more]) =>
        new Promise<void>((done) => {
          const seen = (window as unknown as { nothingSteps: { part: string; frames: unknown[] } }).nothingSteps
          const from = seen.frames.length
          const wait = () => (seen.frames.length >= from + more ? ((seen.part = now), done()) : requestAnimationFrame(wait))
          wait()
        }),
      [name, drawings] as const,
    )
  await part('list', 60)
  await watchThisStop(page)
  await part('up', 0)
  await part('going', 120)
  await win(page).getByRole('button', { name: 'Put the watch window away' }).click()
  await expect(win(page)).toHaveCount(0)
  await part('gone', 120)
  const frames = await page.evaluate(() => (window as unknown as { nothingSteps: { frames: Seen[] } }).nothingSteps.frames)
  const places = (what: 'sign' | 'pose' | 'tools' | 'message', of: readonly Seen[] = frames) => [...new Set(of.map((frame) => frame[what]))]
  expect(places('sign'), 'the places of the stop’s sign').toHaveLength(1)
  expect(places('sign')[0]).not.toBe('none')
  expect(places('pose'), 'the camera’s poses').toHaveLength(1)
  expect(places('tools'), 'the boxes of the selection’s tools').toHaveLength(1)
  expect(places('tools')[0]).not.toBe('none')
  // The stop's message: the same box before the list was opened, with the window up and after its x (while the list is open it stands at the stage's top: the list's own).
  const offTheList = frames.filter((frame) => frame.part !== 'list')
  expect(places('message', offTheList), 'the boxes of the stop’s message, off the list').toHaveLength(1)
  expect(places('message')[0]).not.toBe('none')
  const drawnIn = (of: readonly Seen[]) => of[of.length - 1].drawn - of[0].drawn
  const [before, up] = [frames.filter((frame) => frame.part === 'before').slice(-40), frames.filter((frame) => frame.part === 'up').slice(-40)]
  expect(before.length + up.length, 'forty frames before the list and forty with the window up').toBe(80)
  expect(drawnIn(up), `drawings of the stage in 40 frames with the window up (${drawnIn(up)}) against 40 frames before it (${drawnIn(before)})`).toBeLessThanOrEqual(drawnIn(before))
  expect(errors).toEqual([])
})

test('NEVER BEFORE A ROOM: Shift+5 at the stop takes the window away; Escape ends presenting and it is back', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const first = cornerAndWidth(await winBox(page))
  await page.keyboard.press('Shift+5')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting as boolean)).toBe(true)
  await expect(win(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => page.evaluate(() => window.__app.useUI.getState().presenting as boolean)).toBe(false)
  await expect(win(page)).toBeVisible()
  // At its first place the window stands in its frame's corner and goes with it: the card of the piece of work comes back a moment after presenting ends, and the frame with it.
  await expect.poll(async () => cornerAndWidth(await winBox(page)), 'back at the desk, where it stood').toEqual(first)
  expect(errors).toEqual([])
})

test('NEVER IN BASIC: its data flow stops at a breakpoint in a browser that wants the window, and none comes; "watch" finds the command greyed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.addInitScript((key) => window.localStorage.setItem(key, '{"away":false,"at":null}'), KEY)
  const errors = await openApp(page, 'sample=ai-software-factory&mode=2d&app=basic')
  const id = await reviewAgent(page)
  await page.evaluate((node) => window.__app.useUI.getState().select({ nodeIds: [node], edgeIds: [] }), id)
  await page.keyboard.press('Alt+p')
  await page.mouse.move(30, 300, { steps: 2 })
  await page.keyboard.press(PLAY_KEY)
  await expect(page.getByText('Paused at Review agent: a packet arrived.')).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(await aRest(page))
  await expect(win(page)).toHaveCount(0)
  await typed(page, 'watch')
  await expect(page.locator('.palette__rows').getByRole('option', { name: /Watch this stop/, disabled: true })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('A TELLING IN STEPS: a breakpoint set by the right click’s row on "Coding agent", Space: the window has no "The run so far" and its rows are the hover’s there', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const errors = await openApp(page, 'sample=ticket-to-pull-request&mode=2d&view=story')
  await runIsReady(page)
  await viewAtRest(page)
  const shape = await page.evaluate(() => (Object.values(window.__app.useDoc.getState().doc.nodes) as Array<{ id: string; label: string }>).find((one) => one.label === 'Coding agent')!.id)
  const at = await shapeOnPage(page, shape)
  await page.mouse.move(at.x, at.y)
  await page.mouse.click(at.x, at.y, { button: 'right' })
  await (await openUnder(page, EXPLAIN_AND_PLAY)).locator('.k-menu__item', { hasText: 'Set a breakpoint' }).click()
  await page.keyboard.press(PLAY_KEY)
  await expect(page.getByText(/^Paused at Coding agent/).first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => stopMark(page)).not.toBeNull()
  await viewAtRest(page)
  await page.waitForTimeout(2200)
  // The hover first: at its first place the window may lie on a stopped shape that stands in the drawing's upper left, and a pointer on the window is not on the sign.
  await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  const hoverSays = await hover(page).locator('.watch-row').allTextContents()
  await page.mouse.move(40, 600, { steps: 6 })
  await expect(hover(page)).toHaveCount(0, { timeout: 8000 })
  await watchThisStop(page)
  await expect(win(page)).toHaveAttribute('aria-label', 'Watch: Coding agent')
  const groups = await said(page)
  expect(groups.map(([name]) => name)).toEqual(GROUPS.slice(0, 3))
  const windowSays = groups.flatMap(([, rows]) => rows).join(' ')
  expect(hoverSays.length, 'the hover’s rows').toBeGreaterThan(0)
  for (const row of hoverSays) expect(windowSays, `the window says the hover’s row “${row}”`).toContain(row)
  expect(errors).toEqual([])
})

test('IT FOLDS BY ITS CONTROL, AND NOTHING STEPS FOR THAT: a press on “Fold the watch window” leaves its name and the piece of work at the same corner and width; “Unfold the watch window” brings every row back; folded it comes folded at the next stop; after its x the command brings it whole', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await watchThisStop(page)
  const first = cornerAndWidth(await winBox(page))
  // Watched in the page, in every frame from before the first press: where each thing stands that must not step for a fold.
  type Seen = { sign: string; pose: string; tools: string; message: string }
  await page.evaluate(() => {
    const frames: Array<{ sign: string; pose: string; tools: string; message: string }> = []
    ;(window as unknown as { foldSteps: typeof frames }).foldSteps = frames
    const box = (found: Element | null) => (found ? JSON.stringify(Object.values(found.getBoundingClientRect().toJSON()).slice(0, 4)) : 'none')
    const look = () => {
      const { bridge } = window.__app
      let sign = 'none'
      bridge.root.scene.traverse((object: { name: string; visible: boolean; userData: { box?: unknown } }) => {
        if (object.name === 'break:stopped' && object.visible && object.userData.box) sign = JSON.stringify(object.userData.box)
      })
      const message = [...document.querySelectorAll('.chrome-toast')].find((toast) => toast.textContent?.includes('Paused at')) ?? null
      frames.push({ sign, pose: JSON.stringify(bridge.camera.getPose()), tools: box(document.querySelector('[data-testid="selection-toolbar"]')), message: box(message) })
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  /** As many frames more are watched: a time said by what draws. */
  const watched = (drawings: number) =>
    page.evaluate(
      (more) =>
        new Promise<void>((done) => {
          const frames = (window as unknown as { foldSteps: unknown[] }).foldSteps
          const from = frames.length
          const wait = () => (frames.length >= from + more ? done() : requestAnimationFrame(wait))
          wait()
        }),
      drawings,
    )
  await watched(30)
  await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await expect(win(page).locator('.watch-group')).toHaveCount(0)
  await expect(win(page)).toHaveAttribute('aria-label', 'Watch: Review agent')
  await expect(win(page).locator('.k-window__body')).toHaveText('Pull request 10')
  expect(cornerAndWidth(await winBox(page)), 'the corner and the width, folded').toEqual(first)
  await watched(120)
  await win(page).getByRole('button', { name: 'Unfold the watch window' }).click()
  await expect(win(page)).not.toHaveAttribute('data-folded')
  expect(await said(page)).toEqual(asGrouped(PAUSES[1].rows))
  await expect(win(page).locator('.k-window__held')).toHaveText('Pull request 10')
  expect(cornerAndWidth(await winBox(page)), 'the corner and the width, unfolded').toEqual(first)
  await watched(120)
  const frames = await page.evaluate(() => (window as unknown as { foldSteps: Seen[] }).foldSteps)
  for (const what of ['sign', 'pose', 'tools', 'message'] as const) {
    const places = [...new Set(frames.map((frame) => frame[what]))]
    expect(places, `the places of the ${what} through both presses`).toHaveLength(1)
    if (what !== 'pose') expect(places[0], what).not.toBe('none')
  }
  // Folded is kept as its place is: at the next stop it comes folded, with no command.
  await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await toNextStop(page, 'Alt+j')
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await expect(win(page)).toHaveAttribute('aria-label', 'Watch: Review agent')
  await expect(win(page).locator('.k-window__body')).toHaveText(PAUSES[2].piece)
  expect(cornerAndWidth(await winBox(page)), 'the corner and the width at the next stop').toEqual(first)
  // Its x, then the command: who asks to watch a stop is shown its rows.
  await win(page).getByRole('button', { name: 'Put the watch window away' }).click()
  await expect(win(page)).toHaveCount(0)
  await watchThisStop(page)
  await expect(win(page)).not.toHaveAttribute('data-folded')
  expect(await said(page)).toEqual(asGrouped(PAUSES[2].rows))
  expect(errors).toEqual([])
})

test('INSIDE A DIAGRAM, WHERE THE WINDOW COMES OVER THE STOPPED SHAPE: at a stop at “Agent loop” inside “Review agent” the folded window is off the stop’s sign and not under the stop’s message, a rest on the sign brings the hover, and unfolded every row is back', async ({ page }) => {
  const errors = await toTheStopInside(page, '2d')
  const message = messageInside(page)
  await watchThisStop(page)
  await expect(win(page)).toHaveAttribute('aria-label', /^Watch: Agent loop/)
  const whole = await said(page)
  expect(whole.flatMap(([, rows]) => rows).length, 'the rows before the fold').toBeGreaterThan(0)
  await win(page).getByRole('button', { name: 'Fold the watch window' }).click()
  await expect(win(page)).toHaveAttribute('data-folded', '')
  await page.mouse.move(40, 600, { steps: 6 })
  await viewAtRest(page)
  const [box, sign, under] = [await winBox(page), (await stopMark(page))!, (await message.boundingBox())!]
  expect(lieOn(box, sign), `the folded window ${JSON.stringify(box)} on the stop’s sign ${JSON.stringify(sign)}`).toBe(false)
  expect(lieOn(box, under), `the folded window ${JSON.stringify(box)} under the stop’s message ${JSON.stringify(under)}`).toBe(false)
  await ontoMark(page)
  await expect(hover(page)).toBeVisible()
  await expect(hover(page).locator('.watch-row').first()).toBeVisible()
  await page.mouse.move(40, 600, { steps: 6 })
  await expect(hover(page)).toHaveCount(0, { timeout: 8000 })
  await win(page).getByRole('button', { name: 'Unfold the watch window' }).click()
  await expect(win(page)).not.toHaveAttribute('data-folded')
  expect(await said(page)).toEqual(whole)
  expect(errors).toEqual([])
})

test('“debug window” LEADS WITH THE COMMAND THAT CAN RUN: at the second pause with the window away its first row is “Watch this stop” and Enter brings the window; typed again its first row is “Put the watch window away” and Enter puts it away', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  await typed(page, 'debug window')
  await expect(rowsOfList(page).nth(0)).toContainText('Watch this stop')
  await expect(rowsOfList(page).nth(0)).not.toHaveAttribute('aria-disabled', 'true')
  await expect(rowsOfList(page).nth(1)).toContainText('Put the watch window away')
  await expect(rowsOfList(page).nth(1)).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(win(page)).toBeVisible()
  await typed(page, 'debug window')
  await expect(rowsOfList(page).nth(0)).toContainText('Put the watch window away')
  await expect(rowsOfList(page).nth(0)).not.toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Enter')
  await expect(win(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('“debug” AND Enter BRING THE WATCH WINDOW, AND THE BREAKPOINT STANDS: its sign, “Paused at …”, the drawing and Undo are as they were; typed again with the window in sight, “debug” leads with the way on to the next breakpoint', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  const drawn = await drawingAsText(page)
  expect(await stopMark(page), 'the stop’s sign before the list').not.toBeNull()
  // A debugger's word leads with the first command of its row that can run and takes nothing away: the watch window, and no clear.
  await typed(page, 'debug')
  await expect(rowsOfList(page).first().locator('.palette__title')).toHaveText('Watch this stop')
  await expect(rowsOfList(page).first()).not.toHaveAttribute('aria-disabled', 'true')
  await expect(rowsOfList(page).nth(1).locator('.palette__title')).toHaveText(NEXT_TITLE)
  await page.keyboard.press('Enter')
  await expect(win(page)).toBeVisible()
  await expect(win(page).locator('.k-window__held')).toHaveText(PAUSES[1].piece)
  expect(await stopMark(page), 'the stop’s sign stands').not.toBeNull()
  await expect(page.getByText(/^Paused at Review agent: pull request 10\./).first()).toBeVisible()
  expect(await drawingAsText(page), 'the drawing as text and Undo’s steps').toBe(drawn)
  // With the window in sight the same word goes on to the next breakpoint, and still clears nothing.
  await typed(page, 'debug')
  await expect(rowsOfList(page).first().locator('.palette__title')).toHaveText(NEXT_TITLE)
  await page.keyboard.press('Escape')
  await expect(rowsOfList(page)).toHaveCount(0)
  expect(await stopMark(page), 'the stop’s sign, after the list was closed').not.toBeNull()
  expect(errors).toEqual([])
})

test('A DEBUGGER’S WORDS AT THE STOP: “inspect”, “variables”, “locals”, “values”, “state” and “stop here” lead with “Watch this stop”, which can run; “breakpoint” leads with the way on to the next breakpoint and “step over” with the step of that name; “state” and Enter bring the window; the stop’s sign stands throughout', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  const first = rowsOfList(page).first()
  const closed = async () => {
    await page.keyboard.press('Escape')
    await expect(rowsOfList(page)).toHaveCount(0)
  }
  for (const words of ['inspect', 'variables', 'locals', 'values', 'state', 'stop here']) {
    await typed(page, words)
    await expect(first.locator('.palette__title'), words).toHaveText('Watch this stop')
    await expect(first, words).not.toHaveAttribute('aria-disabled', 'true')
    await closed()
    expect(await stopMark(page), `the stop’s sign after “${words}”`).not.toBeNull()
  }
  // The thing's name asks for no removal: on the paused shape “breakpoint” goes on to the next one, and its clear is no first row.
  await typed(page, 'breakpoint')
  await expect(first.locator('.palette__title')).toHaveText(NEXT_TITLE)
  await closed()
  await typed(page, 'step over')
  await expect(first.locator('.palette__title')).toHaveText('Step over')
  await closed()
  await typed(page, 'state')
  await page.keyboard.press('Enter')
  await expect(win(page)).toBeVisible()
  expect(await stopMark(page), 'the stop’s sign with the window in sight').not.toBeNull()
  expect(errors).toEqual([])
})

test('the list of commands finds the jump to the next breakpoint by leap, by jump and by next breakpoint under its one name; the simple UI calls it by the same name', async ({ page }) => {
  const errors = await toTheStop(page, '2d')
  const first = rowsOfList(page).first()
  const closed = async () => {
    await page.keyboard.press('Escape')
    await expect(rowsOfList(page)).toHaveCount(0)
  }
  await typed(page, 'leap')
  await expect(first.locator('.palette__title')).toHaveText(NEXT_TITLE)
  await expect(first).not.toHaveAttribute('aria-disabled', 'true')
  await closed()
  await typed(page, 'next breakpoint')
  await expect(first.locator('.palette__title')).toHaveText(NEXT_TITLE)
  await closed()
  await typed(page, 'jump')
  await expect(rowsOfList(page).locator('.palette__title').getByText(NEXT_TITLE, { exact: true })).toHaveCount(1)
  await closed()
  expect(errors).toEqual([])
  // The simple UI in a tab of its own, which has no run and no breakpoint: the same name, greyed.
  const simple = await page.context().newPage()
  await simple.setViewportSize({ width: 1280, height: 720 })
  const simpleErrors = await openApp(simple, 'shell=lean&sample=ai-software-factory&mode=2d')
  await typed(simple, 'leap')
  await expect(rowsOfList(simple).first().locator('.palette__title')).toHaveText(NEXT_TITLE)
  await expect(rowsOfList(simple).first()).toHaveAttribute('aria-disabled', 'true')
  expect(simpleErrors).toEqual([])
})
