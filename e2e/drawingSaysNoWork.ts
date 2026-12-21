import type { Page } from '@playwright/test'

/**
 * Takes off the drawing on the page everything by which a drawing says how work runs (src/model/saysWork.ts), in
 * every diagram of the document: what a shape stores of a run but its role and its facts, what a connector stores
 * of one, which shape of the catalogue each shape is (one of a family that only a factory has would say work; the
 * shape stays with its name, its place and its size), and the kinds of work, the kept runs and the scenarios of
 * the drawing. The shapes, the connectors and the phases are the ones the drawing had. For a case that needs a
 * drawing in which nothing says how work runs with the lists of an example it knows. The unit rows have
 * src/model/testing/madeToSayNothing.ts, which a browser file cannot load.
 */
export const drawingSaysNoWork = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { doc: drawn, setDocument } = window.__app.useDoc.getState()
    const doc = structuredClone(drawn)
    for (const content of [doc, ...(doc.trail ?? []), ...Object.values(doc.diagrams ?? {})]) {
      for (const node of Object.values(content.nodes) as Array<{ factory?: Record<string, unknown>; concept?: string }>) {
        for (const key of Object.keys(node.factory ?? {})) if (key !== 'role' && key !== 'facts') delete node.factory![key]
        delete node.concept
      }
      for (const edge of Object.values(content.edges) as Array<{ factory?: unknown }>) delete edge.factory
    }
    if (doc.factory) doc.factory = { ...doc.factory, kinds: [], kept: [], scenarios: [] }
    setDocument(doc)
  })
