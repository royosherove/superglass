import type { Page } from '@playwright/test'

/** A bakery of 100 ovens on three floors, made up for the browser files that arrange a large drawing. */
export const OVENS = 100

/** Lays the bakery on the page: each oven hands on to the next, and most to one further on too. */
export const layBakery = (page: Page) =>
  page.evaluate((count) => {
    const { useDoc } = window.__app
    const doc = structuredClone(useDoc.getState().doc) as {
      name: string
      layers: Array<{ id: string; name: string }>
      nodes: Record<string, { id: string; layerId: string; label: string; kind: string; position: { x: number; z: number } }>
      edges: Record<string, { id: string; label: string; source: object; target: object }>
    }
    const oven = Object.values(doc.nodes).find((node) => node.kind !== 'zone')!
    const joint = Object.values(doc.edges)[0]
    const [ground] = doc.layers
    doc.name = 'Bakery'
    doc.layers = [0, 1, 2].map((floor) => ({ ...ground, id: floor === 0 ? ground.id : `floor${floor}`, name: `Floor ${floor + 1}` }))
    doc.nodes = Object.fromEntries(Array.from({ length: count }, (_, n) => [`oven${n}`, { ...oven, id: `oven${n}`, label: `Oven ${n}`, layerId: doc.layers[n % 3].id, position: { x: ((n * 7) % 10) * 220, z: Math.floor(n / 10) * 200 } }]))
    const joined = (from: number, to: number) => [`e${from}-${to}`, { ...joint, id: `e${from}-${to}`, label: '', source: { nodeId: `oven${from}`, side: 'auto' }, target: { nodeId: `oven${to}`, side: 'auto' } }] as const
    doc.edges = Object.fromEntries(Array.from({ length: count }, (_, n) => [n + 1 < count ? [joined(n, n + 1)] : [], n % 3 && n + 5 < count ? [joined(n, n + 5)] : []].flat()).flat())
    useDoc.getState().setDocument(doc as never)
  }, OVENS)

/**
 * Keeps every plan of Arrange and Tidy at work from here on: its worker is made and is never told what to plan, so
 * that a test has all the time it needs while the plan is under way. Called before the app is opened.
 */
export const keepPlansAtWork = (page: Page) =>
  page.addInitScript(() => {
    const Real = window.Worker
    window.Worker = class extends Real {
      private readonly plans: boolean
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        this.plans = String(url).includes('arrange.worker')
      }
      postMessage(...told: [unknown]): void {
        if (!this.plans) super.postMessage(...told)
      }
    }
  })
