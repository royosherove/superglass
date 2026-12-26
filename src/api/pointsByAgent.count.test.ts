import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

/**
 * The work of a word that 20,000 shapes take at once: held by counts, never by a clock. Each shape is asked once
 * whether it takes a point, and the word adds no reading of the drawing as a factory to its batch.
 */

const counts = vi.hoisted(() => ({ asked: 0, readings: 0 }))

vi.mock('../startEnd/points', async (importOriginal) => {
  const real = await importOriginal<typeof import('../startEnd/points')>()
  return {
    ...real,
    takesPoint: (node: Parameters<typeof real.takesPoint>[0]) => {
      counts.asked += 1
      return real.takesPoint(node)
    },
  }
})

vi.mock('../factory/engine', async (importOriginal) => {
  const real = await importOriginal<typeof import('../factory/engine')>()
  return {
    ...real,
    readFactory: (...given: Parameters<typeof real.readFactory>) => {
      counts.readings += 1
      return real.readFactory(...given)
    },
  }
})

const SHAPES = 20_000
const TEXTS = 100

/** 20,000 shapes in rows of 200, the first hundred of them texts. */
function quay(): ArchDocument {
  const doc = applyOps(createDocument('Quay'), [{ op: 'addShape', id: 'crate', label: 'Crate' }]).doc
  const crate = doc.nodes.crate
  delete doc.nodes.crate
  for (let at = 0; at < SHAPES; at += 1) {
    const id = `crate${at}`
    doc.nodes[id] = { ...structuredClone(crate), id, label: `Crate ${at}`, position: { x: (at % 200) * 300, z: Math.floor(at / 200) * 300 }, ...(at < TEXTS ? { kind: 'text' as const } : {}) }
  }
  return doc
}

describe('20,000 shapes take a word by shapes all', { timeout: 120_000 }, () => {
  const drawing = quay()
  beforeEach(() => {
    counts.asked = 0
    counts.readings = 0
  })

  it('asks each shape once whether it takes a point, and counts the texts in one line', () => {
    const { doc, warnings } = applyOps(drawing, [{ op: 'updateShape', shapes: 'all', startPoint: true }])
    expect(counts.asked).toBe(SHAPES)
    expect(Object.values(doc.nodes).filter((node) => node.startPoint === true)).toHaveLength(SHAPES - TEXTS)
    expect(warnings).toEqual([`ops[0] (updateShape): "startPoint" is not for a text or a note: ${TEXTS} of these shapes are left without it, "Crate 0" (crate0) first.`])
  })

  it('reads the drawing as a factory no more often than the same batch without the word', () => {
    applyOps(drawing, [{ op: 'updateShape', shapes: 'all', state: 'stacked' }])
    const without = { ...counts }
    counts.asked = 0
    counts.readings = 0
    applyOps(drawing, [{ op: 'updateShape', shapes: 'all', state: 'stacked', endPoint: false }])
    expect(without.asked).toBe(0)
    expect(counts.readings).toBe(without.readings)
    expect(counts.asked).toBe(SHAPES)
  })
})
