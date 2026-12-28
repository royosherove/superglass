import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

// A stand-in of the shipped sets: Slate and Pictograms say that their lines are drawn by hand. No set of the build says it yet.
vi.mock('../art/shippedSets', async (original) => ({ ...(await original<typeof import('../art/shippedSets')>()), FREEHAND_SETS: new Set(['slate', 'pictograms']) }))

const BY_HAND = 'Lines and names are now drawn by hand. Nothing of them changed in the file. A PowerPoint deck and a 3D model file keep printed names.'
const EXACT = 'Lines are exact and names are printed again.'

/** A drawing of two plain boxes, a concept shape and a connector, in that icon set. */
function drawing(shapeTheme: string): ArchDocument {
  return applyOps(createDocument(), [
    { op: 'setSettings', shapeTheme },
    { op: 'addShape', id: 'a', kind: 'box', label: 'A' },
    { op: 'addShape', id: 'b', kind: 'roundedBox', label: 'B' },
    { op: 'addShape', id: 'db', concept: 'database', label: 'Orders' },
    { op: 'connect', id: 'line', from: 'a', to: 'b' },
  ]).doc
}

const set = (doc: ArchDocument, settings: Record<string, unknown>) => {
  const { doc: after, results } = applyOps(doc, [{ op: 'setSettings', ...settings }])
  return { after, answer: results[0] as { op: string; say?: string } }
}

describe('what setSettings answers when a change of icon set turns the lines', () => {
  it('says that lines and names are now drawn by hand, and nothing of a plain shape or a connector changed in the file', () => {
    const before = drawing('classic')
    const { after, answer } = set(before, { shapeTheme: 'slate' })
    expect(answer).toEqual({ op: 'setSettings', say: BY_HAND })
    expect([after.nodes.a, after.nodes.b, after.edges]).toEqual([before.nodes.a, before.nodes.b, before.edges])
    expect(after.settings).toEqual({ ...before.settings, shapeTheme: 'slate' })
  })

  it('says that lines are exact and names printed again on the way back', () => {
    expect(set(drawing('pictograms'), { shapeTheme: 'classic' }).answer).toEqual({ op: 'setSettings', say: EXACT })
    expect(set(drawing('slate'), { shapeTheme: 'tiles' }).answer).toEqual({ op: 'setSettings', say: EXACT })
  })

  it('says nothing new from one set to another with the same lines, nor of a setting that is no icon set', () => {
    for (const [from, settings] of [
      ['slate', { shapeTheme: 'pictograms' }],
      ['slate', { shapeTheme: 'slate' }],
      ['classic', { shapeTheme: 'tiles' }],
      ['slate', { showGrid: false }],
    ] as const) {
      expect(set(drawing(from), settings).answer, `${from} ${JSON.stringify(settings)}`).toEqual({ op: 'setSettings' })
    }
  })

  it('says it before the sentence of a look that the same operation lays', () => {
    const look = set(drawing('slate'), { palette: 'dark' }).answer.say
    expect(look).toMatch(/^The drawing is in the dark look/)
    expect(set(drawing('classic'), { shapeTheme: 'slate', palette: 'dark' }).answer.say).toBe(`${BY_HAND} ${look}`)
    expect(set(drawing('slate'), { shapeTheme: 'classic', palette: 'dark' }).answer.say).toMatch(/^Lines are exact and names are printed again\. The drawing is in the dark look/)
  })
})
