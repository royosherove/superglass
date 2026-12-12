import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { getRoutes } from './routing'

/**
 * `whileWorking`: the router asks a function that it is handed before each connector of each of its walks, ends
 * with what the function throws, and keeps nothing of a document that it did not route whole.
 */

const CONNECTORS = 20
/** The router walks the connectors of a document three times. */
const ASKINGS = 3 * CONNECTORS

/** Twelve shapes as a grid on one layer, with twenty connectors among them: some share a side, some go round a shape. */
function drawing(): ArchDocument {
  const doc = createDocument('Routed')
  for (let at = 0; at < 12; at++) doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: (at % 4) * 300, z: Math.floor(at / 4) * 240, label: `S${at}` })
  for (let at = 0; at < CONNECTORS; at++) doc.edges[`e_${at}`] = createEdge({ id: `e_${at}`, source: `n_${at % 12}`, target: `n_${(at * 5 + 1) % 12}` })
  return doc
}

const STOP = new Error('stop here')

/** A function that counts how often it is asked, and throws `STOP` at the asking `stopAt`. */
function asker(stopAt = 0): { asked: number; whileWorking: () => void } {
  const asker = {
    asked: 0,
    whileWorking: (): void => {
      asker.asked++
      if (asker.asked === stopAt) throw STOP
    },
  }
  return asker
}

/** Every route with its connector's id, as text: every point and every number of it. */
const written = (routes: ReturnType<typeof getRoutes>): string => JSON.stringify([...routes])

/** What the router throws when it is stopped at an asking. */
function stopped(doc: ArchDocument, at: number): unknown {
  try {
    getRoutes(doc, asker(at).whileWorking)
  } catch (thrown) {
    return thrown
  }
  return undefined
}

describe('whileWorking: the router asks before each connector that it works on', () => {
  it('asks before each connector of each of its three walks', () => {
    const counted = asker()
    expect(getRoutes(drawing(), counted.whileWorking).size).toBe(CONNECTORS)
    expect(counted.asked).toBe(ASKINGS)
  })

  it('asks nothing of a document whose routes it has', () => {
    const doc = drawing()
    const routes = getRoutes(doc)
    const counted = asker()
    expect(getRoutes(doc, counted.whileWorking)).toBe(routes)
    expect(counted.asked).toBe(0)
  })

  it.each([1, ASKINGS / 2, ASKINGS])('ends with what the function throws at asking %i', (at) => {
    expect(stopped(drawing(), at)).toBe(STOP)
  })

  it.each([1, CONNECTORS + 1, ASKINGS / 2, ASKINGS])('routes a document that was stopped at asking %i as one that never was', (at) => {
    const doc = drawing()
    const neverStopped = structuredClone(doc)
    expect(stopped(doc, at)).toBe(STOP)
    expect(written(getRoutes(doc))).toBe(written(getRoutes(neverStopped)))
  })

  it('keeps nothing of a document that was stopped: the next routing asks for every connector again', () => {
    const doc = drawing()
    expect(stopped(doc, ASKINGS)).toBe(STOP)
    const counted = asker()
    getRoutes(doc, counted.whileWorking)
    expect(counted.asked).toBe(ASKINGS)
  })

  it('keeps nothing however often a document is stopped', () => {
    const doc = drawing()
    const neverStopped = structuredClone(doc)
    for (let time = 0; time < 5; time++) expect(stopped(doc, 2 * CONNECTORS + 3)).toBe(STOP)
    expect(written(getRoutes(doc))).toBe(written(getRoutes(neverStopped)))
  })
})
