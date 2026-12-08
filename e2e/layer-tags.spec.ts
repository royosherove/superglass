import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { drag, lastNodeIds, nodeCount, openApp } from './helpers.ts'

/**
 * In the 3D view a layer is hidden, shown and focused on from its own name tag on the canvas, and a hidden layer
 * keeps its tag. Real presses of a real pointer on "Layered system": bottom to top Data,
 * Services and Experience; "API gateway" stands on Services, under the top layer.
 */

const EXAMPLE = 'sample=layered-system&mode=3d'

interface Tag {
  id: string
  name: string
  /** Its layer is hidden: the tag is all the stage draws of it (the group `layer-tag`, where a shown layer has `layer-sheet`). */
  hidden: boolean
  /** The middle of the name on the page. */
  x: number
  y: number
}

/** The name tags the stage draws, with where each is on the page. */
const tags = (page: Page) =>
  page.evaluate(() => {
    const { bridge, useDoc } = window.__arch3d
    const { scene, camera, gl } = bridge.root
    const box = gl.domElement.getBoundingClientRect()
    const names: Record<string, string> = Object.fromEntries(useDoc.getState().doc.layers.map((l: { id: string; name: string }) => [l.id, l.name]))
    const found: Tag[] = []
    // oxlint-disable-next-line typescript/no-explicit-any
    scene.traverse((o: any) => {
      if (o.name !== 'sheet-tab') return
      for (let up = o; up; up = up.parent) if (!up.visible) return
      o.updateWorldMatrix(true, false)
      const p = o.position.clone().set(o.userData.width / 2, o.userData.height / 2, 0).applyMatrix4(o.matrixWorld).project(camera)
      found.push({
        id: o.userData.layerId,
        name: names[o.userData.layerId],
        hidden: o.parent.name === 'layer-tag',
        x: box.left + ((p.x + 1) / 2) * box.width,
        y: box.top + ((1 - p.y) / 2) * box.height,
      })
    })
    return found
  }) as Promise<Tag[]>

/**
 * The tag of the layer of that name, once the stage has drawn it. The scene is there before its tags are (they
 * come with the layers' sheets, a few frames later, and much later where the scene is drawn in software on a
 * busy machine), so the first reading after the app opens waits for the tag it asks for.
 */
const tagOf = async (page: Page, name: string): Promise<Tag> => {
  let tag: Tag | undefined
  await expect
    .poll(async () => (tag = (await tags(page)).find((one) => one.name === name)) !== undefined, { message: `the tag of "${name}" is on the stage` })
    .toBe(true)
  return tag!
}

/** The eye at the end of a layer's tag. */
const eyeOf = (page: Page, tag: Tag) => page.locator(`[data-layer-eye="${tag.id}"]`)

/** The names of the layers that show, bottom to top. */
const showing = (page: Page) =>
  page.evaluate(() => window.__arch3d.useDoc.getState().doc.layers.filter((l: { visible: boolean }) => l.visible).map((l: { name: string }) => l.name)) as Promise<string[]>

/** The words of the selected shapes. */
const selected = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    return useUI.getState().selection.nodeIds.map((id: string) => useDoc.getState().doc.nodes[id].label)
  }) as Promise<string[]>

const undoSteps = (page: Page) => page.evaluate(() => window.__arch3d.useDoc.getState().past.length) as Promise<number>

/** How many shapes of a layer the scene holds: none of a hidden layer is there to draw or to point at. */
const shapesDrawn = (page: Page, layerName: string) =>
  page.evaluate((name) => {
    const { bridge, useDoc } = window.__arch3d
    const doc = useDoc.getState().doc
    const layer = doc.layers.find((l: { name: string }) => l.name === name)
    // oxlint-disable-next-line typescript/no-explicit-any
    return Object.values(doc.nodes).filter((n: any) => n.layerId === layer.id && bridge.root.scene.getObjectByName(`node:${n.id}`)).length
  }, layerName) as Promise<number>

/** A shape by its words: where the middle of its body is on the page, and its place on its layer. */
const shape = (page: Page, label: string) =>
  page.evaluate((label) => {
    const { bridge, useDoc } = window.__arch3d
    const doc = useDoc.getState().doc
    // oxlint-disable-next-line typescript/no-explicit-any
    const node: any = Object.values(doc.nodes).find((one: any) => one.label === label)
    const { camera, gl, scene } = bridge.root
    const p = scene.getObjectByName(`node:${node.id}`).getWorldPosition(camera.position.clone()).project(camera)
    const box = gl.domElement.getBoundingClientRect()
    return { x: box.left + ((p.x + 1) / 2) * box.width, y: box.top + ((1 - p.y) / 2) * box.height, at: { x: node.position.x, z: node.position.z } }
  }, label) as Promise<{ x: number; y: number; at: { x: number; z: number } }>

/** The name of the layer in hand: the one a new shape goes to. */
const inHand = (page: Page) =>
  page.evaluate(() => {
    const { useDoc, useUI } = window.__arch3d
    return useDoc.getState().doc.layers.find((l: { id: string }) => l.id === useUI.getState().activeLayerId).name
  }) as Promise<string>

/** The title of a command, read from the command: the row of a menu that runs it carries the same words. */
const titleOf = (page: Page, id: string) =>
  page.evaluate((id) => window.__arch3d.allCommands().find((command: { id: string }) => command.id === id).title, id) as Promise<string>

/** A click of the other button on a tag, held as long as a hand holds it. */
async function rightClick(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x - 4, at.y, { steps: 3 })
  await page.mouse.move(at.x, at.y, { steps: 2 })
  await page.waitForTimeout(200)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'right' })
}

test.describe('a layer hidden, shown and focused on from its name tag on the canvas, in the 3D view', () => {
  test('the eye at the tag’s end hides the layer, its tag stays, the layer beneath is worked on, and the same eye shows it again', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const top = await tagOf(page, 'Experience')
    // A shape of the layer beneath is in hand before the layer above goes: it stays in hand.
    const gateway = await shape(page, 'API gateway')
    await page.mouse.click(gateway.x, gateway.y)
    await expect.poll(() => selected(page)).toEqual(['API gateway'])
    const steps = await undoSteps(page)

    // Pointing at the name brings the eye to its end; one click on it hides the layer.
    await page.mouse.move(top.x - 4, top.y, { steps: 3 })
    await page.mouse.move(top.x, top.y, { steps: 2 })
    await expect(eyeOf(page, top)).toHaveAccessibleName('Hide the layer Experience')
    await eyeOf(page, top).click()
    expect(await showing(page)).toEqual(['Data', 'Services'])
    expect(await undoSteps(page)).toBe(steps + 1)

    // The tag stays where the layer was, marked as hidden, with the way back on it; nothing else of the layer is there.
    await expect.poll(async () => (await tags(page)).find((tag) => tag.name === 'Experience')?.hidden).toBe(true)
    expect(await shapesDrawn(page, 'Experience')).toBe(0)
    await page.mouse.move(8, 8)
    await expect(eyeOf(page, top)).toHaveAccessibleName('Show the layer Experience')

    // The shape of the layer beneath is still selected, and is dragged.
    expect(await selected(page)).toEqual(['API gateway'])
    await drag(page, gateway, { x: gateway.x + 60, y: gateway.y + 10 })
    const moved = await shape(page, 'API gateway')
    expect(Math.hypot(moved.at.x - gateway.at.x, moved.at.z - gateway.at.z)).toBeGreaterThan(5)

    // The same eye shows the layer again.
    await eyeOf(page, top).click()
    expect(await showing(page)).toEqual(['Data', 'Services', 'Experience'])
    await expect.poll(async () => (await tags(page)).find((tag) => tag.name === 'Experience')?.hidden).toBe(false)
    expect(await undoSteps(page)).toBe(steps + 3)
    expect(errors).toEqual([])
  })

  test('a right click on a tag opens the layer’s menu: "Focus on this layer" hides the others, their tags stay, and "Show all layers" on any tag brings them back', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const showAll = await titleOf(page, 'layer.showAll')
    const steps = await undoSteps(page)

    await rightClick(page, await tagOf(page, 'Services'))
    const menu = page.getByRole('menu', { name: 'Layer menu' })
    await expect(menu.getByRole('menuitem').first()).toContainText('Hide this layer')
    await menu.getByRole('menuitem', { name: /^Focus on this layer/ }).click()
    expect(await showing(page)).toEqual(['Services'])
    // A way of looking, not an edit: no undo step.
    expect(await undoSteps(page)).toBe(steps)
    await expect.poll(async () => (await tags(page)).map((tag) => `${tag.name}${tag.hidden ? ' (hidden)' : ''}`).sort()).toEqual(['Data (hidden)', 'Experience (hidden)', 'Services'])

    // On the tag of a layer that is hidden now: the way back for all of them.
    await rightClick(page, await tagOf(page, 'Data'))
    await expect(page.getByRole('menu', { name: 'Layer menu' }).getByRole('menuitem').first()).toContainText('Show this layer')
    await page.getByRole('menu', { name: 'Layer menu' }).getByRole('menuitem', { name: new RegExp(`^${showAll}`) }).click()
    expect(await showing(page)).toEqual(['Data', 'Services', 'Experience'])
    expect(errors).toEqual([])
  })

  test('"Hide this layer" from a tag’s menu leaves the work on the layer it was on, and the other button on the hidden tag’s eye opens the same menu', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const worked = await inHand(page)
    expect(worked).not.toBe('Experience')
    const top = await tagOf(page, 'Experience')

    await rightClick(page, top)
    await page.getByRole('menu', { name: 'Layer menu' }).getByRole('menuitem', { name: /^Hide this layer/ }).click()
    expect(await showing(page)).toEqual(['Data', 'Services'])
    // The layer was hidden to work on what lies beneath: the hidden one in hand would refuse the next shape.
    expect(await inHand(page)).toBe(worked)

    // The eye is part of the tag, and on a hidden layer the plainest part of it.
    await eyeOf(page, top).click({ button: 'right' })
    const menu = page.getByRole('menu', { name: 'Layer menu' })
    await expect(menu.getByRole('menuitem').first()).toContainText('Show this layer')
    await menu.getByRole('menuitem').first().click()
    expect(await showing(page)).toEqual(['Data', 'Services', 'Experience'])
    expect(errors).toEqual([])
  })

  test('one order of two clicks (a click on the name, a click on its eye) leaves the work on the layer beneath, where the next new shape lands', async ({ page }) => {
    const errors = await openApp(page, EXAMPLE)
    const top = await tagOf(page, 'Experience')
    const shapes = await nodeCount(page)

    // A click on the name takes the layer in hand; the eye at its end then hides it.
    await page.mouse.click(top.x, top.y)
    await expect.poll(() => inHand(page)).toBe('Experience')
    await eyeOf(page, top).click()
    expect(await showing(page)).toEqual(['Data', 'Services'])
    // A hidden layer in hand would refuse the next shape: the work went to the layer beneath, and the app says so.
    expect(await inHand(page)).toBe('Services')
    await expect(page.getByText('Now on layer “Services”.')).toBeVisible()

    // The next new shape, picked from the list of commands and dropped with Enter, lands on the layer beneath.
    await page.mouse.move(8, 8)
    await page.keyboard.press('/')
    await page.waitForTimeout(300)
    await page.keyboard.type('queue')
    await page.waitForTimeout(300)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await page.keyboard.press('Enter')
    await expect.poll(() => nodeCount(page)).toBe(shapes + 1)
    const [added] = await lastNodeIds(page, 1)
    const landedOn = await page.evaluate((id) => {
      const { doc } = window.__arch3d.useDoc.getState()
      return doc.layers.find((l: { id: string }) => l.id === doc.nodes[id].layerId).name
    }, added)
    expect(landedOn).toBe('Services')
    await page.keyboard.press('Escape')

    // The struck eye shows the layer again, and the work stays where it is.
    await eyeOf(page, top).click()
    expect(await showing(page)).toEqual(['Data', 'Services', 'Experience'])
    expect(await inHand(page)).toBe('Services')
    expect(errors).toEqual([])
  })
})
