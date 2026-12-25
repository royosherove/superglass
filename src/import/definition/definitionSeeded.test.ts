import { describe, expect, it, vi } from 'vitest'
import { quoted } from '../../api/labelSaid'
import { applyOps } from '../../api/ops'
import { MADE_UP_MAP, madeDrawing, madeScopedDrawing, seeded } from '../../definition/testing'
import { writeDefinition } from '../../definition/write'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import { createDocument } from '../../model/defaults'
import { parseDocument } from '../../model/validate'
import { importer } from './index'

/* Drawings of a made-up map, saved and handed to the reader of the row, which is handed that map here. */

vi.mock('../../definition/map', async (original) => {
  const actual = await original<typeof import('../../definition/map')>()
  return { ...actual, loadMap: async () => (await import('../../definition/testing')).MADE_UP_MAP }
})

const HANDED = { say: quoted, inReadingOrder }

describe('a file that the app wrote, through the reader of the row', () => {
  it.each([
    ['made drawings', madeDrawing, 2781],
    ['made drawings with scopes, constraints, preferences and standing checks', madeScopedDrawing, 2973],
  ] as const)('opens 200 %s from their files with nothing left out and no repair, and each is saved again as its file to the byte', async (_name, maker, seed) => {
    const random = seeded(seed)
    let differ = 0
    let repaired = 0
    for (let made = 0; made < 200; made += 1) {
      const first = writeDefinition(applyOps(createDocument('Made'), maker(random)).doc, MADE_UP_MAP, HANDED)
      if ('refused' in first) throw new Error(first.refused)
      const read = await importer.read(new TextEncoder().encode(first.text), `made-${made}.definition.yaml`)
      if ('refused' in read) throw new Error(JSON.stringify(read.refused))
      const again = writeDefinition(read.doc, MADE_UP_MAP, HANDED)
      if (read.leftOut.length > 0 || 'refused' in again || again.text !== first.text) differ += 1
      repaired += parseDocument(JSON.parse(JSON.stringify(read.doc))).repairs
    }
    expect([differ, repaired]).toEqual([0, 0])
  })
})
