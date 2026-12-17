import { expect, test } from '@playwright/test'
import { CONNECTOR_HALO, CONNECTOR_HALO_WIDTHS, HALO_SHARE_WHILE_LIT, SHAPE_HALO } from '../src/look/glow.ts'
import { bandStrength, callsAtRest, connectorBands, framesDrawnAtRest, layGlow, shapeBands } from './glowKit.ts'
import { drag, nodePosition, openApp, shapeOnPage, viewAtRest } from './helpers.ts'

/**
 * A drawing whose file says glow, on the stage: a connector whose style says a glow has a soft halo under its
 * line, a shape has a soft band round its top, and a drawing with no glow is drawn as ever. The glow is laid on
 * the drawing in hand as a file brings it; what the stage draws is read from the objects of the scene, once the
 * view rests.
 */

const CONNECTOR = 'e_ab'
const SHAPE = 'n_a'
/** What one glowing connector and one glowing shape add to the draw calls of a frame at the most. */
const CALLS_MORE = CONNECTOR_HALO.bands.length + 1

for (const shell of ['full', 'lean']) {
  test(`a connector and a shape whose style says glow have a halo, and a drawing with no glow has none (the interface ${shell})`, async ({ page }) => {
    const errors = await openApp(page, `sample=tiny&mode=2d&shell=${shell}`)
    await viewAtRest(page)
    expect(await connectorBands(page)).toEqual([])
    expect(await shapeBands(page)).toEqual([])
    const without = await callsAtRest(page)

    await layGlow(page, 0.8, [CONNECTOR, SHAPE])
    await expect.poll(async () => (await connectorBands(page)).length).toBe(CONNECTOR_HALO.bands.length)
    await expect.poll(async () => (await shapeBands(page)).length).toBe(1)
    await viewAtRest(page)
    const drawn = await connectorBands(page)
    expect(drawn.map((band) => band.of)).toEqual(drawn.map(() => `edge:${CONNECTOR}`))
    expect(drawn.every((band) => band.visible && bandStrength(band) > 0)).toBe(true)
    const [round] = await shapeBands(page)
    expect(round).toMatchObject({ of: `node:${SHAPE}`, visible: true })
    expect(round.opacity).toBeCloseTo(0.8 * SHAPE_HALO.strength, 5)
    expect(await callsAtRest(page)).toBeLessThanOrEqual(without + CALLS_MORE)
    // A halo asks for no frame: once what the interface was still bringing has come, sixty frames pass and none is drawn.
    await expect.poll(() => framesDrawnAtRest(page)).toBe(0)

    // The shape dragged by a real pointer: its band is where the shape is.
    const stood = await nodePosition(page, SHAPE)
    const grab = await shapeOnPage(page, SHAPE)
    await drag(page, grab, { x: grab.x + 40, y: grab.y + 60 })
    const moved = await nodePosition(page, SHAPE)
    expect(Math.hypot(moved.x - stood.x, moved.z - stood.z)).toBeGreaterThan(20)
    await expect.poll(async () => (await shapeBands(page))[0]?.at).toEqual({ x: moved.x, z: moved.z })
    await page.keyboard.press('Escape')

    // Zoomed far out the halo of the connector is still no wider than its count of widths of the line as drawn.
    const stage = await page.evaluate(() => {
      const rect = window.__app.bridge.root.gl.domElement.getBoundingClientRect()
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })
    await page.mouse.move(stage.x, stage.y)
    for (let turn = 0; turn < 12; turn++) await page.mouse.wheel(0, 600)
    await viewAtRest(page)
    const far = await connectorBands(page)
    expect(far).toHaveLength(CONNECTOR_HALO.bands.length)
    for (const band of far) {
      expect(band.line).toBeGreaterThan(drawn[0].line)
      expect(band.width).toBeLessThanOrEqual(band.line * CONNECTOR_HALO_WIDTHS * 1.0001)
    }

    await layGlow(page, 0)
    await expect.poll(async () => (await connectorBands(page)).length + (await shapeBands(page)).length).toBe(0)
    expect(errors).toEqual([])
  })
}

test('in 3D the band of a glowing shape lies at its top', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d&shell=full')
  await viewAtRest(page)
  expect(await shapeBands(page)).toEqual([])
  await layGlow(page, 0.8, [SHAPE])
  await expect.poll(async () => (await shapeBands(page)).length).toBe(1)
  await viewAtRest(page)
  const height = await page.evaluate((id) => window.__app.useDoc.getState().doc.nodes[id].size.height as number, SHAPE)
  expect(height).toBeGreaterThan(1)
  const [band] = await shapeBands(page)
  expect(band).toMatchObject({ of: `node:${SHAPE}`, visible: true, level: height })
  expect(band.at).toEqual(await nodePosition(page, SHAPE))
  await expect.poll(() => framesDrawnAtRest(page)).toBe(0)
  expect(errors).toEqual([])
})

test('while a run plays the standing halos are drawn lower, and whole again when the run is paused', async ({ page }) => {
  const errors = await openApp(page, 'sample=ticket-to-pull-request&view=simulate&play=1&mode=2d&shell=full')
  await viewAtRest(page)
  await layGlow(page, 1)
  const playing = () => page.evaluate(() => window.__app.factory.useRun.getState().playing as boolean)
  await expect.poll(playing).toBe(true)
  /** The strongest near band of a connector on the stage, and the strongest band of a shape. */
  const strongest = async (): Promise<{ connector: number; shape: number }> => ({
    connector: Math.max(0, ...(await connectorBands(page)).filter((band, at) => band.visible && at % CONNECTOR_HALO.bands.length === 0).map(bandStrength)),
    shape: Math.max(0, ...(await shapeBands(page)).filter((band) => band.visible).map((band) => band.opacity)),
  })
  await expect.poll(async () => (await strongest()).connector).toBeGreaterThan(0)
  const lower = await strongest()
  expect(await playing()).toBe(true)
  expect(lower.shape).toBeGreaterThan(0)
  expect(lower.shape).toBeLessThanOrEqual(SHAPE_HALO.strength * HALO_SHARE_WHILE_LIT + 1e-6)

  await page.evaluate(() => window.__app.factory.useRun.getState().pause())
  await expect.poll(playing).toBe(false)
  await expect.poll(async () => (await strongest()).connector > lower.connector * 2).toBe(true)
  const whole = await strongest()
  expect(whole.shape).toBeCloseTo(SHAPE_HALO.strength, 5)
  // Lower by the one share, as near as a colour of the screen can say.
  expect(lower.connector / whole.connector).toBeGreaterThan(HALO_SHARE_WHILE_LIT * 0.6)
  expect(lower.connector / whole.connector).toBeLessThan(HALO_SHARE_WHILE_LIT * 1.4)
  expect(errors).toEqual([])
})
