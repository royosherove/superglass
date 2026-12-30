import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFromOps, type Op } from '../src/api/ops'
import type { ArchDocument } from '../src/model/types'
import { Exporter } from './render'
import type { ExportRequestOptions } from './render'

const SMALL_WORDS_SAID = /^The words of \d+ connectors? are too small to read in this picture \(about \d+ px high\): /

/** What the server says beside a picture whose connectors have words too small to read. The browser is a stand-in that hands back a picture of a size. */
const page = vi.hoisted(() => ({ width: 1600, height: 1000 }))

vi.mock('playwright-core', () => {
  const picture = (): string => {
    const head = Buffer.alloc(33)
    head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    head.writeUInt32BE(13, 8)
    head.write('IHDR', 12, 'latin1')
    head.writeUInt32BE(page.width, 16)
    head.writeUInt32BE(page.height, 20)
    head.set([8, 6, 0, 0, 0], 24)
    return head.toString('base64')
  }
  const standIn = { on: () => undefined, goto: async () => undefined, waitForFunction: async () => undefined, evaluate: async () => ({ base64: picture(), filename: 'picture' }) }
  const context = { newPage: async () => standIn, close: async () => undefined }
  return { chromium: { launch: async () => ({ newContext: async () => context, close: async () => undefined }) } }
})

/** Shelves in a row, on two layers, each joined to the next with a word on the line. */
function shelves(count: number): ArchDocument {
  return createFromOps('Shop', [
    { op: 'addLayer', id: 'low', name: 'Cellar', where: 'below' },
    ...Array.from({ length: count }, (_, at): Op => ({ op: 'addShape', id: `s${at}`, label: `Shelf ${at}`, layer: at < 3 ? 'low' : 'l1', position: { x: at * 300, z: 0 } })),
    ...Array.from({ length: count - 1 }, (_, at): Op => ({ op: 'connect', from: `s${at}`, to: `s${at + 1}`, label: 'fills' })),
  ]).doc
}

async function said(doc: ArchDocument, options: ExportRequestOptions = {}): Promise<string | undefined> {
  const exporter = new Exporter({ appUrl: () => 'http://app.test' })
  return exporter.export(doc, 'png', { settle: 0, ...options }).then((file) => file.said).finally(() => exporter.close())
}

beforeEach(() => {
  Object.assign(page, { width: 1600, height: 1000 })
})

describe('a picture whose connectors have words', () => {
  it('says the words that are too small to read, in both views, and nothing where all can be read', async () => {
    for (const mode of ['2d', '3d'] as const) {
      expect(await said(shelves(14), { mode }), mode).toMatch(SMALL_WORDS_SAID)
      expect(await said(shelves(3), { mode }), mode).toBeUndefined()
    }
  })

  it('reckons with the size of the file that was made', async () => {
    expect(await said(shelves(3), { mode: '2d' })).toBeUndefined()
    Object.assign(page, { width: 320, height: 200 })
    expect(await said(shelves(3), { mode: '2d' })).toMatch(SMALL_WORDS_SAID)
  })

  it('counts a layer alone and the shapes shown alone, and says nothing of a camera or a part that it cannot reckon', async () => {
    const doc = shelves(14)
    const low = doc.layers.find((layer) => layer.name === 'Cellar')!.id
    expect(await said(doc, { mode: '2d', layer: low })).toBeUndefined()
    expect(await said(doc, { mode: '2d', only: ['s0', 's1'] })).toMatch(/^The words of 1 connector are/)
    for (const part of [{ shapes: ['s0', 's1'] }, { framing: 'view' }, { view: 'top' }]) expect(await said(doc, part), JSON.stringify(part)).toBeUndefined()
  })
})
