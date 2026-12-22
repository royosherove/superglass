import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { openApp } from './helpers.ts'

/** The most shape bodies that are kept for the next shape of their size: read from the place that says it. */
const BODIES_KEPT = Number(/^const CACHE_LIMIT = (\d+)$/m.exec(readFileSync(new URL('../src/geometry/shapes3d.ts', import.meta.url), 'utf8'))![1])
/** A body is drawn from three geometries at the most: its fill, its border and its details. */
const PARTS_OF_A_BODY = 3
const SHAPES = 200
const ROUNDS = 10

/** The geometries the renderer holds, once three frames in a row agree. */
const geometriesAtRest = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const root = window.__app.bridge.root
    const frame = () => new Promise((done) => requestAnimationFrame(done))
    const counts: number[] = []
    while (counts.length < 60 && !(counts.length >= 3 && counts.slice(-3).every((count) => count === counts.at(-1)))) {
      root.invalidate()
      await frame()
      await frame()
      counts.push(root.gl.info.memory.geometries)
    }
    return counts.at(-1) ?? -1
  })

/** The open drawing holds `count` plain shapes with a border alone, each of the size that this round gives it, and is drawn. */
const layShapes = (page: Page, count: number, round: number): Promise<void> =>
  page.evaluate(
    async ([count, round]) => {
      const { useDoc, bridge } = window.__app
      useDoc.setState((state: { doc: { nodes: Record<string, { kind: string; style: object; position: object }> } }) => {
        const like = Object.values(state.doc.nodes).find((node) => node.kind !== 'zone')!
        const nodes: Record<string, object> = {}
        for (let at = 0; at < count; at++) {
          nodes[`body-${at}`] = {
            ...like,
            id: `body-${at}`,
            kind: 'roundedBox',
            label: '',
            rotation: 0,
            concept: undefined,
            art: undefined,
            size: { width: 60 + ((at * 7 + round * 13) % 400), depth: 40 + ((at * 11 + round * 5) % 300), height: 24 },
            position: { ...like.position, x: (at % 10) * 420, z: Math.floor(at / 10) * 360 },
            style: { ...like.style, strokeWidth: 2 },
          }
        }
        return { doc: { ...state.doc, nodes, edges: {} } }
      })
      for (let frames = 0; frames < 2; frames++) {
        bridge.root.invalidate()
        await new Promise((done) => requestAnimationFrame(done))
      }
    },
    [count, round],
  )

test('a large drawing that is laid anew with other sizes again and again keeps no more bodies than are kept for sharing', async ({ page }) => {
  const errors = await openApp(page, 'sample=tiny&mode=3d')
  await layShapes(page, 1, 0)
  const atTheStart = await geometriesAtRest(page)

  for (let round = 1; round <= ROUNDS; round++) await layShapes(page, SHAPES, round)
  const whileTheyStand = await geometriesAtRest(page)
  expect(whileTheyStand - atTheStart, 'the shapes are drawn: the count means something').toBeGreaterThan(SHAPES)

  await layShapes(page, 1, 0)
  expect((await geometriesAtRest(page)) - atTheStart).toBeLessThanOrEqual(PARTS_OF_A_BODY * BODIES_KEPT)
  expect(errors).toEqual([])
})
