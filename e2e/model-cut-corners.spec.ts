import { expect, test } from '@playwright/test'
import { openApp } from './helpers.ts'

/*
 * Three pairs of one size, a box, a rounded box and a zone that say cut corners, each beside its round twin of the
 * same radius, saved by the page itself as a 3D model file. The points of the six bodies are read out of the file.
 */

const PAIRS = [
  { kind: 'box', cut: 'Gable', round: 'Dome', z: 0 },
  { kind: 'roundedBox', cut: 'Hip', round: 'Vault', z: 260 },
  { kind: 'zone', cut: 'Court', round: 'Rotunda', z: 520 },
] as const
const SIZE = { width: 180, depth: 120 }
const RADIUS = 44
/** A 3D model file is in metres, a hundred units of the drawing each. */
const UNITS_A_METRE = 100

test('a 3D model file that the page saves holds a box, a rounded box and a zone that say cut with their corners cut straight, and their round twins round', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await page.evaluate(
    ({ pairs, size, radius }) => {
      const store = window.__app.useDoc.getState()
      store.newDocument('Roofs')
      const layerId = window.__app.useDoc.getState().doc.layers[0].id
      for (const { kind, cut, round, z } of pairs) {
        store.addNode({ kind, layerId, x: 0, z, size, label: cut, style: { radius, corner: 'cut' } })
        store.addNode({ kind, layerId, x: 300, z, size, label: round, style: { radius } })
      }
    },
    { pairs: PAIRS, size: SIZE, radius: RADIUS },
  )

  /** How far the body of each named shape reaches past the straight line across its corners, in units of the drawing; null where the file holds no such body. */
  const pastLine = await page.evaluate(
    async ({ names, size, radius, unitsAMetre }) => {
      const result = await window.__app.exportApi.exportDiagram('glb', {})
      const bytes = new Uint8Array(await result.blob.arrayBuffer())
      const view = new DataView(bytes.buffer)
      const jsonLength = view.getUint32(12, true)
      const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)))
      const binaryAt = 28 + jsonLength
      return names.map((name) => {
        const node = json.nodes.find((candidate: { name?: string; mesh?: number }) => candidate.name === `${name} shape` && candidate.mesh !== undefined)
        if (!node) return null
        let most = -Infinity
        for (const primitive of json.meshes[node.mesh].primitives) {
          const accessor = json.accessors[primitive.attributes.POSITION]
          const held = json.bufferViews[accessor.bufferView]
          const at = binaryAt + (held.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
          const step = held.byteStride ?? 12
          for (let point = 0; point < accessor.count; point++) {
            const x = Math.abs(view.getFloat32(at + point * step, true)) * unitsAMetre
            const z = Math.abs(view.getFloat32(at + point * step + 8, true)) * unitsAMetre
            most = Math.max(most, (x + z - (size.width / 2 + size.depth / 2 - radius)) * Math.SQRT1_2)
          }
        }
        return Math.round(most * 100) / 100
      })
    },
    { names: PAIRS.flatMap(({ cut, round }) => [cut, round]), size: SIZE, radius: RADIUS, unitsAMetre: UNITS_A_METRE },
  )

  PAIRS.forEach(({ cut, round }, pair) => {
    const [ofCut, ofRound] = pastLine.slice(pair * 2, pair * 2 + 2)
    expect(ofCut, cut).not.toBeNull()
    expect(Math.abs(ofCut as number), cut).toBeLessThanOrEqual(0.01)
    expect(ofRound, round).not.toBeNull()
    expect(ofRound as number, round).toBeGreaterThan(RADIUS * 0.25)
  })
  expect(errors).toEqual([])
})
