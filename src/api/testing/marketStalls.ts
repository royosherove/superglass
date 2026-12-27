import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { applyOps } from '../ops'
import type { OpResult } from '../ops'
import { dealerBySeed } from './pairsCounted'

/** Made drawings for the rows of a tidy of the connectors alone: at the operation, at the three doors and beside the command by hand. */

/**
 * A market: stalls on a loose grid and lanes dealt between them, every fourth lane with a bend made by hand and
 * every fifth with a side given by hand. The same at every run.
 */
export function market(seed: number, stalls: number, lanes: number): ArchDocument {
  const deal = dealerBySeed(seed)
  const doc = createDocument('Market')
  const layerId = doc.layers[0].id
  for (let at = 0; at < stalls; at++) doc.nodes[`st${at}`] = createNode({ id: `st${at}`, layerId, x: (at % 4) * 300 + deal(80), z: Math.floor(at / 4) * 260 + deal(80), label: `Stall ${at}` })
  for (let at = 0; at < lanes; at++) {
    const from = deal(stalls)
    const to = (from + 1 + deal(stalls - 1)) % stalls
    doc.edges[`ln${at}`] = createEdge({
      id: `ln${at}`,
      source: `st${from}`,
      target: `st${to}`,
      ...(at % 5 === 0 ? { sourceSide: 'w' as const } : {}),
      ...(at % 4 === 1 ? { waypoints: [{ x: 40 + deal(900), z: 40 + deal(700) }] } : {}),
    })
  }
  return doc
}

/** The market with two stalls in a zone and one stall locked. */
export function wardedMarket(): ArchDocument {
  return applyOps(market(23, 10, 14), [
    { op: 'wrapShapes', shapes: ['st0', 'st1'], label: 'Ward' },
    { op: 'updateShape', shape: 'st5', locked: true },
  ]).doc
}

/** A drawing whose one stall holds a diagram, "Cellar", of six casks with pipes that cross. */
export function cellared(): ArchDocument {
  const casks = Array.from({ length: 6 }, (_, at) => ({ op: 'addShape', diagram: 'Cellar', id: `ck${at}`, label: `Cask ${at}`, position: { x: (at % 3) * 280, z: Math.floor(at / 3) * 240 } }))
  const pipes = [[0, 5], [2, 3], [1, 4], [0, 2], [3, 5], [5, 1]].map(([from, to], at) => ({ op: 'connect', diagram: 'Cellar', id: `pp${at}`, from: `ck${from}`, to: `ck${to}`, ...(at % 2 === 0 ? { fromSide: 'n' } : {}) }))
  return applyOps(market(5, 4, 3), [{ op: 'createSubDiagram', shape: 'st0', name: 'Cellar' }, ...casks, ...pipes]).doc
}

/** The operation that tidies the connectors alone. */
export const TIDY_ALONE = { op: 'layout', connectorsOnly: true }

/** The file of a seeded market, as the app writes it. */
export const marketFile = (): string => serializeDocument(market(11, 12, 18))

/** What the operation makes, in memory, of the drawing that a file holds: the file after it, and what it answers. */
export function tidiedInMemory(text: string): { text: string; result: OpResult } {
  const applied = applyOps(parseDocument(text).doc, [TIDY_ALONE])
  return { text: serializeDocument(applied.doc), result: applied.results[0] }
}
