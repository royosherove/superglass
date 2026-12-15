import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { BRING_BACK, HEADING, HIDE_HERE } from '../src/ui/layersHidden/words.ts'
import { openApp, settled, ui, viewAtRest } from './helpers.ts'
import { pressChord, tellPlatform } from './keys.ts'

/**
 * The list "Layers hidden here": while a layer is hidden in this window with nothing saved, the stage lists it
 * at its top right, and a press on a row brings that layer back alone. A layer is hidden as an agent hides it:
 * the page takes the list of actions exactly as the server relays it, and no server stands behind these cases.
 */

test.use({ viewport: { width: 1280, height: 800 } })

const REFERENCE = 'sample=agent-platform-2027&mode=3d'
const INTERFACES = [
  { name: 'the advanced UI', query: REFERENCE },
  { name: 'the simple UI', query: `${REFERENCE}&shell=lean` },
] as const
const [PEOPLE, RECORDS] = ['People and surfaces', 'Systems of record']
/** How far down the view cube keeps the top right corner of the stage (`CUBE_CORNER` of src/scene/stage/constants.ts, which a browser file cannot import). */
const CUBE_CORNER = { height: 120 }
/** The list stands this near the right edge of the stage, at the most, and this near its top in the flat view. */
const MARGIN = 16

/** Sends a list to the page as the server relays it, and waits until the page is done with it. */
async function agentSends(page: Page, actions: unknown[]): Promise<void> {
  await page.evaluate((list) => window.__app.remote.applyUiActions(list), actions)
}
const layerId = (page: Page, name: string) => page.evaluate((text) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.name === text)!.id, name)
const hiddenHere = (page: Page): Promise<string[]> => page.evaluate(() => window.__app.remote.currentViewState().hiddenHere)
const pose = (page: Page) => page.evaluate(() => JSON.stringify(window.__app.bridge.camera.getPose()))
/** The key of a command as the app registers it. */
const keyOf = (page: Page, id: string) => page.evaluate((command) => (window.__app.allCommands() as Array<{ id: string; keys?: string[] }>).find((one) => one.id === command)!.keys![0], id)
/** What a press must leave as it was: the drawing to the letter, the steps of Undo, and the keys that the browser keeps. */
const kept = (page: Page) =>
  page.evaluate(() => ({
    drawing: JSON.stringify(window.__app.useDoc.getState().doc),
    undo: window.__app.useDoc.getState().past.length,
    keys: [...Object.keys(window.localStorage), ...Object.keys(window.sessionStorage)].sort(),
  }))
const boxOf = async (part: Locator) => {
  const box = (await part.boundingBox())!
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height }
}
/** Hides the named layers as an agent does, and waits for the view to rest. */
async function hide(page: Page, names: string[]): Promise<string[]> {
  const ids = await Promise.all(names.map((name) => layerId(page, name)))
  await agentSends(page, [{ type: 'focusLayers', hide: ids }])
  await expect.poll(async () => (await hiddenHere(page)).sort()).toEqual([...ids].sort())
  await viewAtRest(page)
  return ids
}

for (const { name, query } of INTERFACES) {
  test(`a layer that an agent hid has a row in the list Layers hidden here at the top right of the stage; a press on the row brings that layer back alone; the list is gone when nothing is hidden (${name})`, async ({ page }) => {
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const list = page.locator('.layers-hidden')
    const rows = list.getByRole('button')
    await expect(list).toHaveCount(0)

    const [, records] = await hide(page, [PEOPLE, RECORDS])
    await expect(page.getByRole('group', { name: HEADING })).toBeVisible()
    await expect(list.locator('.layers-hidden__heading')).toHaveText(HEADING)
    // The top layer first.
    await expect(rows).toHaveText([PEOPLE, RECORDS])
    const [stage, box] = [await boxOf(page.locator('.scene-overlay')), await boxOf(list)]
    expect(box.left, 'whole inside the stage').toBeGreaterThanOrEqual(stage.left)
    expect(box.bottom, 'whole inside the stage').toBeLessThanOrEqual(stage.bottom)
    expect(stage.right - box.right, 'at the right of the stage').toBeGreaterThanOrEqual(0)
    expect(stage.right - box.right, 'at the right of the stage').toBeLessThanOrEqual(MARGIN)
    expect(box.top - stage.top, 'under the corner of the view cube').toBeGreaterThanOrEqual(CUBE_CORNER.height)
    // The list is the one sign of the state: neither the status bar nor the place line counts those layers.
    await expect(page.locator(name === 'the simple UI' ? '.lean-place' : '.chrome-status__counts')).toBeVisible()
    await expect(page.locator('.chrome-status__aside, [data-testid="lean-chip-not-shown"]')).toHaveCount(0)

    // A press of the pointer on a row: that layer comes back, and no other; nothing of the drawing changes.
    const before = await kept(page)
    await rows.filter({ hasText: PEOPLE }).click()
    await expect.poll(() => hiddenHere(page)).toEqual([records])
    await expect(rows).toHaveText([RECORDS])
    expect(await kept(page)).toEqual(before)

    // By keys: the chord that moves the keyboard to the next part of the window reaches the bars on the stage,
    // of which the list is one; Tab reaches the row from there; Enter presses it.
    const onRow = () => rows.first().evaluate((row) => row === document.activeElement)
    const next = await keyOf(page, 'focus.next')
    let presses = 0
    for (; presses < 12 && !(await page.evaluate(() => document.activeElement?.closest('.app__overlay') != null)); presses++) {
      await pressChord(page, next, 'windows')
      await settled(page)
    }
    for (; presses < 60 && !(await onRow()); presses++) await page.keyboard.press('Tab')
    expect(await onRow(), `the keyboard is on the row after ${presses} presses`).toBe(true)
    await page.keyboard.press('Enter')
    await expect.poll(() => hiddenHere(page)).toEqual([])
    await expect(list).toHaveCount(0)
    // The next key is the stage's own: Tab selects a shape.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    await page.keyboard.press('Tab')
    await expect.poll(async () => (await ui<{ nodeIds: string[] }>(page, 'selection')).nodeIds.length).toBe(1)
    expect(errors).toEqual([])
  })
}

test('the list does not move the view, is not drawn while presenting, with the interface off or in a picture of the stage, and stands in the corner in the flat view', async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  const list = page.locator('.layers-hidden')
  const opened = await pose(page)

  // The same hide with the list kept out of the page by a style of this case's own, then with the list: one pose.
  const out = await page.addStyleTag({ content: '.layers-hidden { display: none !important; }' })
  await hide(page, [PEOPLE])
  const without = await pose(page)
  await out.evaluate((style) => (style as HTMLStyleElement).remove())
  await expect(list).toBeVisible()
  await viewAtRest(page)
  expect([await pose(page), without]).toEqual([opened, opened])

  // The interface off, by the command's own key, and back.
  const interfaceKey = await keyOf(page, 'view.ui')
  await pressChord(page, interfaceKey, 'windows')
  await expect(list).toHaveCount(0)
  await pressChord(page, interfaceKey, 'windows')
  await expect(list).toBeVisible()

  // Presenting, by the command's own key; Escape ends it, and the layer is still hidden.
  await pressChord(page, await keyOf(page, 'factory.present'), 'windows')
  await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(true)
  await expect(list).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => ui<boolean>(page, 'presenting')).toBe(false)
  await expect(list).toBeVisible()
  expect(await hiddenHere(page)).toHaveLength(1)

  // A picture of the stage: the list leaves the page while it is made, and the hidden layer is not in it.
  const picture = await page.evaluate(async () => {
    let away = false
    const watch = new MutationObserver(() => {
      if (document.querySelector('.layers-hidden') === null) away = true
    })
    watch.observe(document.body, { childList: true, subtree: true })
    const pixels = async () => {
      const bitmap = await createImageBitmap((await window.__app.exportApi.exportDiagram('png', { width: 1280, height: 800, scale: 1 })).blob)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const pen = canvas.getContext('2d', { willReadFrequently: true })!
      pen.drawImage(bitmap, 0, 0)
      return pen.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const hidden = await pixels()
    watch.disconnect()
    // The same picture with every layer back, as an agent brings them back, and the layer hidden again after it.
    const frames = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    const set = window.__app.remote.currentViewState().hiddenHere
    await window.__app.remote.applyUiActions([{ type: 'focusLayers', hide: [] }])
    await frames()
    const whole = await pixels()
    await window.__app.remote.applyUiActions([{ type: 'focusLayers', hide: set }])
    await frames()
    let apart = 0
    for (let at = 0; at < hidden.length; at += 4) if ([0, 1, 2].some((channel) => Math.abs(hidden[at + channel] - whole[at + channel]) > 24)) apart++
    return { away, apart }
  })
  expect(picture.away, 'the list left the page while the picture was made').toBe(true)
  expect(picture.apart, 'pixels of the hidden layer that the picture does not hold').toBeGreaterThan(2000)
  await expect(list).toBeVisible()

  // "Show everything" by its key: every layer is back and the list is gone.
  await pressChord(page, await keyOf(page, 'view.showAll'), 'windows')
  await expect.poll(() => hiddenHere(page)).toEqual([])
  await expect(list).toHaveCount(0)

  // The flat view: no cube, and the list stands in the corner of the stage itself.
  await openApp(page, 'sample=agent-platform-2027&mode=2d')
  await viewAtRest(page)
  await hide(page, [PEOPLE])
  const [stage, box] = [await boxOf(page.locator('.scene-overlay')), await boxOf(list)]
  expect(box.top - stage.top, 'at the top of the stage').toBeGreaterThanOrEqual(0)
  expect(box.top - stage.top, 'at the top of the stage').toBeLessThanOrEqual(MARGIN)
  expect(stage.right - box.right, 'at the right of the stage').toBeLessThanOrEqual(MARGIN)
  expect(errors).toEqual([])
})

test('an agent brings back one of the layers that it hid: that layer is on the stage again and has no row in the list Layers hidden here, the other stays hidden with its row, and the drawing, the steps of Undo and what the browser keeps are as they were', async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  const list = page.locator('.layers-hidden')
  const rows = list.getByRole('button')
  const before = await kept(page)
  const [people, records] = await hide(page, [PEOPLE, RECORDS])
  await expect(rows).toHaveText([PEOPLE, RECORDS])
  const stood = await pose(page)

  // The first layer comes back alone, and the view stays where it stood.
  await agentSends(page, [{ type: 'focusLayers', show: [people] }])
  await expect.poll(() => hiddenHere(page)).toEqual([records])
  await viewAtRest(page)
  await expect(rows).toHaveText([RECORDS])
  expect(await pose(page), 'the view was moved').toBe(stood)

  // A layer that is on the stage: nothing changes.
  await agentSends(page, [{ type: 'focusLayers', show: [people] }])
  await viewAtRest(page)
  await expect.poll(() => hiddenHere(page)).toEqual([records])
  await expect(rows).toHaveText([RECORDS])

  // An empty hide: nothing is hidden and the list is gone.
  await agentSends(page, [{ type: 'focusLayers', hide: [] }])
  await expect.poll(() => hiddenHere(page)).toEqual([])
  await viewAtRest(page)
  await expect(list).toHaveCount(0)
  expect(await kept(page)).toEqual(before)
  expect(errors).toEqual([])
})

/** The key of "Hide layer here" is pressed once as each platform types it: as Windows in the one interface, as a Mac in the other. */
const KEY_AS = { 'the advanced UI': 'windows', 'the simple UI': 'mac' } as const

for (const { name, query } of INTERFACES) {
  test(`a person hides the layer in hand by its key: the layer is gone from the stage and has a row in the list Layers hidden here, the drawing, the steps of Undo and what the browser keeps are as they were; the menu of a layer hides another, and Bring back in that menu and in the list of layers brings each back alone (${name})`, async ({ page }) => {
    await tellPlatform(page, KEY_AS[name])
    const errors = await openApp(page, query)
    await viewAtRest(page)
    const rows = page.locator('.layers-hidden').getByRole('button')
    const inHand = () => page.evaluate(() => window.__app.useUI.getState().activeLayerId as string)
    const nameOf = (id: string) => page.evaluate((layer) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; name: string }>).find((l) => l.id === layer)!.name, id)
    const eyeOpen = (id: string) => page.evaluate((layer) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; visible: boolean }>).find((l) => l.id === layer)!.visible, id)
    const messages = () => page.evaluate(() => (window.__app.useUI.getState().toasts as unknown[]).length)
    const before = await kept(page)
    const first = await inHand()

    // The key hides the layer in hand, in this window alone, and says nothing: another layer is in hand.
    await pressChord(page, await keyOf(page, 'layer.hideHere'), KEY_AS[name])
    await expect.poll(() => hiddenHere(page)).toEqual([first])
    await viewAtRest(page)
    await expect(rows).toHaveText([await nameOf(first)])
    expect(await messages()).toBe(0)
    expect(await inHand()).not.toBe(first)
    expect(await kept(page)).toEqual(before)

    if (name === 'the advanced UI') {
      // The options of another row of Layers: "Hide here" hides that layer too, and the same row brings it back alone.
      const people = await layerId(page, PEOPLE)
      expect(people).not.toBe(first)
      const options = page.locator(`[data-layer-row="${people}"]`).getByRole('button', { name: 'Layer options' })
      await options.click()
      await page.getByRole('menuitem', { name: HIDE_HERE }).click()
      await expect.poll(async () => (await hiddenHere(page)).sort()).toEqual([first, people].sort())
      await viewAtRest(page)
      await options.click()
      await expect(page.getByRole('menuitem', { name: HIDE_HERE })).toHaveCount(0)
      await page.getByRole('menuitem', { name: BRING_BACK }).click()
      await expect.poll(() => hiddenHere(page)).toEqual([first])
      await viewAtRest(page)
    } else {
      // The list of layers: the first button of the hidden layer's row brings it back and leaves its eye as it is.
      await page.locator('[data-testid="lean-layer"]').click()
      const row = page.locator('.lean-layers__row').filter({ hasText: await nameOf(first) })
      await expect(row.locator('.lean-layers__eye')).toHaveText(BRING_BACK)
      expect(await eyeOpen(first)).toBe(true)
      await row.locator('.lean-layers__eye').click()
      await expect.poll(() => hiddenHere(page)).toEqual([])
      await expect(row.locator('.lean-layers__eye')).not.toHaveText(BRING_BACK)
      expect(await eyeOpen(first)).toBe(true)
      await page.keyboard.press('Escape')
      await viewAtRest(page)
      // Hidden by hand once more, for the agent that follows.
      await page.evaluate((layer) => window.__app.useUI.getState().setActiveLayer(layer), first)
      await pressChord(page, await keyOf(page, 'layer.hideHere'), KEY_AS[name])
      await expect.poll(() => hiddenHere(page)).toEqual([first])
      await viewAtRest(page)
    }

    // An agent shows the layer that the person hid: it is back, and the answer says whose hide it was.
    const told = await page.evaluate((layer) => window.__app.remote.applyAndTell([{ type: 'focusLayers', show: [layer] }]) as Promise<Array<{ did: string }>>, first)
    expect(told[0].did).toContain('is back: the person had hidden it')
    await expect.poll(() => hiddenHere(page)).toEqual([])
    await viewAtRest(page)
    await expect(page.locator('.layers-hidden')).toHaveCount(0)
    expect(await kept(page)).toEqual(before)
    expect(errors).toEqual([])
  })
}

test('the row of a layer that is hidden here says hidden here in Layers until the layer is back, its eye stays the eye of the drawing, and no eye stands on the stage for a layer in hand that is hidden here: the drawing, the steps of Undo and what the browser keeps are as they were', async ({ page }) => {
  await tellPlatform(page, 'mac')
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  const row = (id: string) => page.locator(`[data-layer-row="${id}"]`)
  /** The row says that its layer is hidden here: the attribute stands with the mark (the words are held where the row is mounted without a browser). */
  const says = (id: string) => page.locator(`[data-layer-row="${id}"][data-hidden-here]`)
  const inHand = () => ui<string>(page, 'activeLayerId')
  const eyeOpen = (id: string) => page.evaluate((layer) => (window.__app.useDoc.getState().doc.layers as Array<{ id: string; visible: boolean }>).find((l) => l.id === layer)!.visible, id)
  const before = await kept(page)
  const records = await layerId(page, RECORDS)
  await expect(says(records)).toHaveCount(0)

  // Hidden by its key: the row says so, and says nothing of a zoom.
  await page.evaluate((layer) => window.__app.useUI.getState().setActiveLayer(layer), records)
  await pressChord(page, await keyOf(page, 'layer.hideHere'), 'mac')
  await expect.poll(() => hiddenHere(page)).toEqual([records])
  await viewAtRest(page)
  await expect(says(records)).toHaveCount(1)
  await expect(row(records)).not.toHaveAttribute('data-dive')
  await expect(row(records).locator('.layers__eye')).toHaveAttribute('aria-label', /^Hide layer/)

  // A click on the row takes the layer in hand: no eye stands on the stage for it, where its name would be.
  await row(records).locator('.layers__name').click()
  await expect.poll(inHand).toBe(records)
  await viewAtRest(page)
  await expect(page.locator(`[data-layer-eye="${records}"]`)).toHaveCount(0)
  expect(await eyeOpen(records)).toBe(true)

  // Brought back by the options of its row: the row is the row of every day, and nothing of the drawing moved.
  await row(records).getByRole('button', { name: 'Layer options' }).click()
  await page.getByRole('menuitem', { name: BRING_BACK }).click()
  await expect.poll(() => hiddenHere(page)).toEqual([])
  await viewAtRest(page)
  await expect(says(records)).toHaveCount(0)
  await expect(page.locator(`[data-layer-eye="${records}"]`)).toHaveCount(1)
  expect(await eyeOpen(records)).toBe(true)
  expect(await kept(page)).toEqual(before)

  // Hidden as an agent hides: the row says the same, until the list on the stage brings the layer back.
  const [people] = await hide(page, [PEOPLE])
  await expect(says(people)).toHaveCount(1)
  await expect(row(people)).not.toHaveAttribute('data-dive')
  await page.locator('.layers-hidden').getByRole('button').click()
  await expect.poll(() => hiddenHere(page)).toEqual([])
  await viewAtRest(page)
  await expect(says(people)).toHaveCount(0)
  expect(await kept(page)).toEqual(before)
  expect(errors).toEqual([])
})

test('with a layer hidden here Export says that the layer is not in the picture, and says nothing of it for JSON or once the layer is back', async ({ page }) => {
  const errors = await openApp(page, REFERENCE)
  await viewAtRest(page)
  /** The sentence over the preview: it carries the count that it says. */
  const sentence = page.locator('.xd__options [data-hidden-here]')
  const openExport = async (format: string) => {
    await page.evaluate(() => window.__app.runCommand('file.export'))
    await page.locator(`[data-format="${format}"]`).click()
    await expect(page.locator(`[data-format="${format}"]`)).toHaveAttribute('aria-selected', 'true')
  }
  const closeExport = async () => {
    await page.keyboard.press('Escape')
    await expect(page.locator('.xd__options')).toHaveCount(0)
  }

  // One layer hidden here: the picture leaves it out, and the window says so.
  const [records] = await hide(page, [RECORDS])
  await openExport('png')
  await expect(sentence).toHaveAttribute('data-hidden-here', '1')
  await expect(sentence).toHaveText(/^One layer .* picture\.$/)
  await closeExport()

  // Two: the sentence counts them; the JSON holds the whole drawing, so nothing is said there.
  const both = await hide(page, [RECORDS, PEOPLE])
  await openExport('png')
  await expect(sentence).toHaveAttribute('data-hidden-here', '2')
  await expect(sentence).toHaveText(/^2 layers .* picture\.$/)
  await page.locator('[data-format="json"]').click()
  await expect(page.locator('[data-format="json"]')).toHaveAttribute('aria-selected', 'true')
  await expect(sentence).toHaveCount(0)
  await closeExport()

  // Both back: the window says nothing of hidden layers.
  expect(both).toContain(records)
  await agentSends(page, [{ type: 'focusLayers', show: both }])
  await expect.poll(() => hiddenHere(page)).toEqual([])
  await viewAtRest(page)
  await openExport('png')
  await expect(page.locator('.xd__options')).toHaveCount(1)
  await expect(sentence).toHaveCount(0)
  await closeExport()
  expect(errors).toEqual([])
})
